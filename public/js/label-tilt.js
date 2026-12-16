// LabelTilt: shared by the viewer (window.LabelTilt) and admin (classic script).
// Tilted hover labels for hotspots: the label is a separate Marzipano perspective hotspot,
// so it sticks to ceiling / wall / floor while the icon stays a fixed-size, easy target.
// Angles in degrees. Pitch uses the stored convention: up = positive.
(function (root) {
  'use strict';

  const CEILING_PITCH = 35;
  const AUTO_TILT = 60;
  const MAX_TILT = 50;   // readability cap for rotateX
  const MAX_ROTATE = 45; // cap for rotateZ

  const isSet = v => v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v));
  const clamp = (v, lim) => Math.max(-lim, Math.min(lim, v));

  function autoTilt(pitchDeg) {
    const p = Number(pitchDeg) || 0;
    if (p > CEILING_PITCH) return -AUTO_TILT;
    if (p < -CEILING_PITCH) return AUTO_TILT;
    return 0;
  }

  function surfaceName(pitchDeg) {
    const t = autoTilt(pitchDeg);
    return t < 0 ? 'Trần' : t > 0 ? 'Sàn' : 'Tường';
  }

  function resolve(h) {
    const manualTilt = isSet(h.labelTilt);
    const manualRotate = isSet(h.labelRotate);
    const tilt = clamp(manualTilt ? Number(h.labelTilt) : autoTilt(h.pitch), MAX_TILT);
    const rotate = clamp(manualRotate ? Number(h.labelRotate) : 0, MAX_ROTATE);
    return { tilt: tilt + 0, rotate: rotate + 0, auto: !manualTilt && !manualRotate };
  }

  function extraTransforms(r) {
    return `rotateX(${r.tilt}deg) rotateZ(${r.rotate}deg)`;
  }

  // ---------------------------------------------------------------- DOM (browser only)
  const RADIUS = 450;       // ≈ 1:1 label size at the default 75° fov (measured)
  const CLOSE_DELAY = 120;  // ms grace to move the pointer from icon onto the label
  const DESTROY_DELAY = 220;
  const D2R = Math.PI / 180;

  const reducedMotion = () =>
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = () =>
    typeof matchMedia === 'function' && matchMedia('(hover: none)').matches;

  /**
   * Attach a tilted hover label to a hotspot icon.
   * opts.container   Marzipano HotspotContainer of the scene
   * opts.anchorEl    the icon element (already a hotspot)
   * opts.getData()   -> { yaw, pitch, labelTilt, labelRotate } (degrees, stored convention)
   * opts.theme       'media' | 'note' | 'sensor' | 'mail'
   * opts.text        label text, or
   * opts.borrowEl    an element moved into the label while open and returned on close
   * opts.offset      px from the anchor point to the label's left edge (default 28)
   * opts.clickTarget element whose click runs the hotspot action (default anchorEl)
   * opts.isOpenBlocked() -> true to skip opening (e.g. a note already showing its panel)
   */
  function attach(opts) {
    const { container, anchorEl } = opts;
    let hotspot = null;
    let labelEl = null;
    let borrowHome = null;
    let opened = false;
    let closeTimer = 0;

    function build() {
      const el = document.createElement('div');
      el.className = 'hs-label hs-theme-' + (opts.theme || 'media');
      const inner = document.createElement('div');
      inner.className = 'hs-label-inner';
      inner.style.left = (opts.offset != null ? opts.offset : 28) + 'px';
      if (opts.borrowEl) {
        borrowHome = { parent: opts.borrowEl.parentNode, next: opts.borrowEl.nextSibling };
        opts.borrowEl.classList.add('hs-borrowed');
        inner.appendChild(opts.borrowEl);
      } else {
        const text = document.createElement('span');
        text.className = 'hs-label-text';
        text.textContent = opts.text || '';
        inner.appendChild(text);
      }
      inner.addEventListener('mouseenter', () => clearTimeout(closeTimer));
      inner.addEventListener('mouseleave', scheduleClose);
      inner.addEventListener('click', e => { e.stopPropagation(); (opts.clickTarget || anchorEl).click(); });
      el.appendChild(inner);
      return el;
    }

    function open() {
      clearTimeout(closeTimer);
      if (opened || (opts.isOpenBlocked && opts.isOpenBlocked())) return;
      opened = true;
      const d = opts.getData();
      const r = resolve(d);
      labelEl = build();
      const pos = { yaw: Number(d.yaw) * D2R, pitch: -Number(d.pitch) * D2R };
      const flat = reducedMotion();
      if (flat) labelEl.classList.add('hs-flat');
      hotspot = container.createHotspot(labelEl, pos,
        flat ? {} : { perspective: { radius: RADIUS, extraTransforms: extraTransforms(r) } });
      anchorEl.classList.add('hs-anchor-active');
      void labelEl.offsetWidth; // commit the closed state so the transition runs
      labelEl.classList.add('open');
    }

    function close() {
      clearTimeout(closeTimer);
      if (!opened) return;
      opened = false;
      anchorEl.classList.remove('hs-anchor-active');
      const el = labelEl;
      const hs = hotspot;
      labelEl = null;
      hotspot = null;
      el.classList.remove('open');
      setTimeout(() => {
        if (opts.borrowEl && borrowHome && el.contains(opts.borrowEl)) {
          opts.borrowEl.classList.remove('hs-borrowed');
          borrowHome.parent.insertBefore(opts.borrowEl, borrowHome.next);
        }
        try { container.destroyHotspot(hs); } catch (e) { /* scene already cleared */ }
      }, reducedMotion() ? 0 : DESTROY_DELAY);
    }

    // Once the hotspot's own action runs (panel, modal, overlay), the label has done its job.
    // Capture phase (some hotspot handlers stop propagation), registered after onTouchClick,
    // so a touch first tap, which onTouchClick stops, never reaches here.
    function onAfterClick() {
      close();
    }

    function scheduleClose() {
      clearTimeout(closeTimer);
      closeTimer = setTimeout(close, CLOSE_DELAY);
    }

    // Touch: first tap opens the label, second tap runs the hotspot's own action.
    function onTouchClick(e) {
      if (!isTouch() || opened) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      open();
    }
    function onDocTouch(e) {
      if (!opened) return;
      if (anchorEl.contains(e.target) || (labelEl && labelEl.contains(e.target))) return;
      close();
    }

    anchorEl.classList.add('hs-labeled');
    anchorEl.addEventListener('mouseenter', open);
    anchorEl.addEventListener('mouseleave', scheduleClose);
    anchorEl.addEventListener('click', onTouchClick, true);
    anchorEl.addEventListener('click', onAfterClick, true);
    document.addEventListener('touchstart', onDocTouch, { passive: true });

    return {
      open,
      close,
      isOpen: () => opened,
      destroy() {
        close();
        anchorEl.classList.remove('hs-labeled');
        anchorEl.removeEventListener('mouseenter', open);
        anchorEl.removeEventListener('mouseleave', scheduleClose);
        anchorEl.removeEventListener('click', onTouchClick, true);
        anchorEl.removeEventListener('click', onAfterClick, true);
        document.removeEventListener('touchstart', onDocTouch);
      }
    };
  }

  /**
   * A label that stays open, for the admin form preview. Same DOM and themes as attach().
   * d: { yaw, pitch, labelTilt, labelRotate, text, theme, offset }
   * Returns { update(d), destroy() }; update changes the hotspot in place, so dragging a
   * slider does not make the label flicker.
   */
  function preview(container, d) {
    const el = document.createElement('div');
    const inner = document.createElement('div');
    inner.className = 'hs-label-inner';
    const text = document.createElement('span');
    text.className = 'hs-label-text';
    inner.appendChild(text);
    el.appendChild(inner);
    const pos = data => ({ yaw: Number(data.yaw) * D2R, pitch: -Number(data.pitch) * D2R });
    const persp = data => ({ radius: RADIUS, extraTransforms: extraTransforms(resolve(data)) });
    function paint(data) {
      el.className = 'hs-label hs-preview open hs-theme-' + (data.theme || 'media');
      inner.style.left = (data.offset != null ? data.offset : 28) + 'px';
      text.textContent = data.text || '';
    }
    paint(d);
    let hotspot = container.createHotspot(el, pos(d), { perspective: persp(d) });
    return {
      update(next) {
        if (!hotspot) return;
        d = Object.assign({}, d, next);
        paint(d);
        hotspot.setPosition(pos(d));
        hotspot.setPerspective(persp(d));
      },
      destroy() {
        if (!hotspot) return;
        try { container.destroyHotspot(hotspot); } catch (e) { /* scene already cleared */ }
        hotspot = null;
      }
    };
  }

  const api = {
    CEILING_PITCH, AUTO_TILT, MAX_TILT, MAX_ROTATE, RADIUS,
    autoTilt, surfaceName, resolve, extraTransforms, clamp, attach, preview
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LabelTilt = api;
})(typeof window !== 'undefined' ? window : this);
