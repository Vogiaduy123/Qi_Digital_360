// LabelTilt: shared by the viewer (window.LabelTilt) and admin (classic script).
// Tilted hover labels for hotspots: the label is a separate Marzipano perspective hotspot,
// so it sticks to ceiling / wall / floor while the icon stays a fixed-size, easy target.
// Angles in degrees. Pitch uses the stored convention: up = positive.
(function (root) {
  'use strict';

  const CEILING_PITCH = 35;
  const AUTO_TILT = 50;   // automatic tilt for ceiling / floor hotspots
  const MAX_TILT = 80;    // rotateX, custom
  const MAX_ROTATE = 180; // rotateZ (spin in the label's own plane), custom
  const MAX_TURN = 80;    // rotateY (turn left / right, e.g. a side wall), custom
  const R2D = 180 / Math.PI;

  const isSet = v => v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v));
  const clamp = (v, lim) => Math.max(-lim, Math.min(lim, v));
  const round1 = v => Math.round(v * 10) / 10 + 0; // + 0 turns -0 into 0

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

  // Custom as soon as any angle is set; the unset ones are 0 (tilt falls back to auto).
  function resolve(h) {
    const manualTilt = isSet(h.labelTilt);
    const manualRotate = isSet(h.labelRotate);
    const manualTurn = isSet(h.labelTurn);
    const tilt = clamp(manualTilt ? Number(h.labelTilt) : autoTilt(h.pitch), MAX_TILT);
    const rotate = clamp(manualRotate ? Number(h.labelRotate) : 0, MAX_ROTATE);
    const turn = clamp(manualTurn ? Number(h.labelTurn) : 0, MAX_TURN);
    return { tilt: tilt + 0, rotate: rotate + 0, turn: turn + 0, auto: !manualTilt && !manualRotate && !manualTurn };
  }

  function extraTransforms(r) {
    return `rotateY(${r.turn || 0}deg) rotateX(${r.tilt}deg) rotateZ(${r.rotate}deg)`;
  }

  /**
   * Angles that lay the label flat on a surface, from the surface normal.
   * n: unit normal in the hotspot's own frame, the frame Marzipano gives a perspective hotspot
   *    (CSS axes: x right, y down, z back toward the camera; the label starts facing +z).
   * The text stays upright as seen from the camera: its "down" is the screen's down
   * projected onto the surface. Returns { tilt, rotate, turn } in degrees, unclamped,
   * or null when the normal is unusable (zero or parallel to the line of sight is fine).
   */
  function fromNormal(n) {
    let [x, y, z] = n;
    const len = Math.hypot(x, y, z);
    if (!len) return null;
    x /= len; y /= len; z /= len;
    if (z < 0) { x = -x; y = -y; z = -z; } // face the camera
    // down = screen down (0,1,0) minus its part along n
    let dx = -y * x, dy = 1 - y * y, dz = -y * z;
    let dl = Math.hypot(dx, dy, dz);
    if (dl < 1e-6) { // surface seen edge-on from above / below: use screen right instead
      const rx = 1 - x * x, ry = -x * y, rz = -x * z;
      const rl = Math.hypot(rx, ry, rz);
      // down = n × right
      dx = (y * rz - z * ry) / rl; dy = (z * rx - x * rz) / rl; dz = (x * ry - y * rx) / rl;
      dl = 1;
    }
    dx /= dl; dy /= dl; dz /= dl;
    // right = down × normal; columns of M = [right down normal] = rotateY(a) rotateX(b) rotateZ(c)
    const m10 = dz * x - dx * z; // right.y
    const m11 = dy, m12 = y;     // down.y, normal.y
    const m02 = x, m22 = z;      // normal.x, normal.z
    const b = Math.asin(Math.max(-1, Math.min(1, -m12)));
    const a = Math.atan2(m02, m22);
    const c = Math.atan2(m10, m11);
    return { tilt: round1(b * R2D), rotate: round1(c * R2D), turn: round1(a * R2D) };
  }

  // ---------------------------------------------------------------- DOM (browser only)
  const RADIUS = 450;       // ≈ 1:1 label size at the default 75° fov (measured)
  const CLOSE_DELAY = 120;  // ms grace to move the pointer from icon onto the label
  const DESTROY_DELAY = 220;
  const D2R = Math.PI / 180;

  // Radius at which a perspective hotspot is drawn 1:1 with flat hotspots at the current zoom:
  // Marzipano scales it by focal / radius, focal = half the viewport height / tan(vfov / 2).
  // Falls back to RADIUS when the container's view is not reachable.
  function radiusFor(container) {
    const view = container && container._view;
    try {
      const h = view && view.size ? view.size().height : 0;
      const fov = view && view.fov ? view.fov() : 0;
      if (h > 0 && fov > 0) return 0.5 * h / Math.tan(fov / 2);
    } catch (e) { /* not a rectilinear view */ }
    return RADIUS;
  }

  // Properties that make a cloned icon look like the original outside its hotspot's CSS.
  const ICON_PROPS = ['width', 'height', 'display', 'align-items', 'justify-content', 'border-radius',
    'object-fit', 'color', 'font-size', 'line-height', 'font-family', 'filter', 'background',
    'border', 'box-shadow', 'overflow', 'flex-shrink'];

  // Copy of the hotspot's icon for inside the label, so an open label reads like the old flat
  // hover pill: [icon | title]. Inline styles carry the look the original gets from its context.
  function cloneIcon(src) {
    const copy = src.cloneNode(true);
    copy.removeAttribute('id');
    const a = [src, ...src.querySelectorAll('*')];
    const b = [copy, ...copy.querySelectorAll('*')];
    a.forEach((el, i) => {
      const cs = getComputedStyle(el);
      for (const p of ICON_PROPS) b[i].style.setProperty(p, cs.getPropertyValue(p));
      b[i].style.margin = '0';
      b[i].style.transform = 'none';
      b[i].style.position = 'static';
      b[i].removeAttribute('id');
      b[i].removeAttribute('class'); // no hover rules or hotspot styles from the original's classes
    });
    return copy;
  }

  const reducedMotion = () =>
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = () =>
    typeof matchMedia === 'function' && matchMedia('(hover: none)').matches;

  // Tour-wide switch (admin "Nhãn nghiêng" toggle). Off: hotspots behave as before the labels,
  // so the anchor loses .hs-labeled and the old hover effects come back.
  let enabled = true;
  const live = new Set(); // { anchorEl, close } of every attached label

  function setEnabled(on) {
    enabled = !!on;
    for (const item of live) {
      if (!item.anchorEl.isConnected) { live.delete(item); continue; } // scene already cleared
      item.anchorEl.classList.toggle('hs-labeled', enabled);
      if (!enabled) item.close();
    }
  }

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
    let iconCenter = null; // screen point of the anchor's icon, set by build() when it has one

    // Where the label hangs: the icon's center when the label carries the icon, else the
    // hotspot's own yaw / pitch.
    function labelPosition(d) {
      const view = container._view;
      const parent = container._parentDomElement;
      if (iconCenter && view && view.screenToCoordinates && parent) {
        const pr = parent.getBoundingClientRect();
        const c = view.screenToCoordinates({ x: iconCenter.x - pr.left, y: iconCenter.y - pr.top });
        if (c && Number.isFinite(c.yaw) && Number.isFinite(c.pitch)) return { yaw: c.yaw, pitch: c.pitch };
      }
      return { yaw: Number(d.yaw) * D2R, pitch: -Number(d.pitch) * D2R };
    }

    function build() {
      iconCenter = null;
      const el = document.createElement('div');
      el.className = 'hs-label hs-theme-' + (opts.theme || 'media');
      const inner = document.createElement('div');
      inner.className = 'hs-label-inner';
      inner.style.left = (opts.offset != null ? opts.offset : 28) + 'px';
      const iconSrc = !opts.borrowEl && opts.iconEl && opts.iconEl();
      if (iconSrc && iconSrc.offsetWidth) {
        // The pill starts under the icon, which sits exactly over the anchor's icon. The label
        // is centered on the icon, so tilting it pivots around the icon and the two stay together.
        const w = iconSrc.offsetWidth, h = iconSrc.offsetHeight;
        const ir = iconSrc.getBoundingClientRect();
        iconCenter = { x: ir.left + ir.width / 2, y: ir.top + ir.height / 2 };
        const box = document.createElement('span');
        box.className = 'hs-label-icon';
        box.style.width = w + 'px';
        box.style.height = h + 'px';
        box.appendChild(cloneIcon(iconSrc));
        inner.appendChild(box);
        inner.style.left = (-w / 2) + 'px';
        inner.style.top = (-h / 2) + 'px';
        inner.style.height = h + 'px';
        inner.style.setProperty('--hs-icon', w + 'px');
        el.classList.add('hs-with-icon');
      }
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
      if (!enabled || opened || (opts.isOpenBlocked && opts.isOpenBlocked())) return;
      opened = true;
      const d = opts.getData();
      const r = resolve(d);
      labelEl = build();
      const pos = labelPosition(d);
      const flat = reducedMotion();
      if (flat) labelEl.classList.add('hs-flat');
      hotspot = container.createHotspot(labelEl, pos,
        flat ? {} : { perspective: { radius: radiusFor(container), extraTransforms: extraTransforms(r) } });
      anchorEl.classList.add('hs-anchor-active');
      if (labelEl.classList.contains('hs-with-icon')) anchorEl.classList.add('hs-anchor-hidden');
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
      const delay = reducedMotion() ? 0 : DESTROY_DELAY;
      // The label's icon stands in for the anchor's until the pill has folded back into it.
      setTimeout(() => { if (!opened) anchorEl.classList.remove('hs-anchor-hidden'); }, delay);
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
      if (!enabled || !isTouch() || opened) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      open();
    }
    function onDocTouch(e) {
      if (!opened) return;
      if (anchorEl.contains(e.target) || (labelEl && labelEl.contains(e.target))) return;
      close();
    }

    for (const item of live) if (!item.anchorEl.isConnected) live.delete(item);
    const entry = { anchorEl, close };
    live.add(entry);
    if (enabled) anchorEl.classList.add('hs-labeled');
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
        live.delete(entry);
        anchorEl.classList.remove('hs-labeled', 'hs-anchor-hidden');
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
    CEILING_PITCH, AUTO_TILT, MAX_TILT, MAX_ROTATE, MAX_TURN, RADIUS,
    autoTilt, surfaceName, resolve, extraTransforms, fromNormal, clamp, attach, preview,
    setEnabled, isEnabled: () => enabled
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LabelTilt = api;
})(typeof window !== 'undefined' ? window : this);
