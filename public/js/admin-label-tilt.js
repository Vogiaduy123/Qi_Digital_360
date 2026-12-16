// AdminLabelTilt: the "Nghiêng nhãn" block for the media, mail and sensor forms in
// public/admin/rooms.html, plus the list badge. Needs LabelTilt (label-tilt.js).
// Values follow the API: labelTilt / labelRotate in degrees, null = automatic.
(function (root) {
  'use strict';

  const LT = root.LabelTilt;
  const VIEWER_VFOV_DEG = 75; // DEFAULT_FOV_DEG in src/core/viewer.js
  const num = v => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));

  function slider(key, label, max) {
    return `
      <div class="lt-row">
        <span class="lt-row-label">${label}</span>
        <input type="range" min="${-max}" max="${max}" step="1" value="0" data-lt="${key}Range">
        <input type="number" min="${-max}" max="${max}" step="1" value="0" data-lt="${key}">
        <span class="lt-unit">°</span>
      </div>`;
  }

  /**
   * Mount the block into a form, just before its submit button row.
   * opts.form         the <form>
   * opts.getPitch()   current hotspot pitch (degrees, stored convention)
   * opts.getPreview() -> { viewer, yaw, pitch, text, theme, offset } or null.
   *                   viewer is the AdminViewer showing the room; the label preview is drawn there
   *                   while the form's modal is open.
   */
  function mount(opts) {
    const form = opts.form;
    const block = document.createElement('div');
    block.className = 'form-group lt-block';
    block.innerHTML = `
      <label>🏷️ Nghiêng nhãn:</label>
      <select data-lt="mode">
        <option value="auto">Tự động (theo trần / tường / sàn)</option>
        <option value="custom">Tùy chỉnh</option>
      </select>
      <div data-lt="custom" hidden>
        ${slider('tilt', 'Nghiêng', LT.MAX_TILT)}
        ${slider('rotate', 'Xoay', LT.MAX_ROTATE)}
      </div>
      <div class="lt-hint" data-lt="hint"></div>`;
    const submitRow = form.querySelector('button[type="submit"]').parentElement;
    form.insertBefore(block, submitRow);

    const $ = k => block.querySelector(`[data-lt="${k}"]`);
    const mode = $('mode');
    const custom = $('custom');
    const hint = $('hint');
    const modal = form.closest('[id$="Modal"]') || form;
    let preview = null;
    let previewContainer = null;

    function values() {
      if (mode.value !== 'custom') return { labelTilt: null, labelRotate: null };
      return { labelTilt: num($('tilt').value) ?? 0, labelRotate: num($('rotate').value) ?? 0 };
    }

    function refresh() {
      const pitch = Number(opts.getPitch()) || 0;
      const surface = LT.surfaceName(pitch);
      const auto = LT.autoTilt(pitch);
      const shown = LT.resolve({ pitch, labelTilt: auto, labelRotate: 0 }).tilt;
      custom.hidden = mode.value !== 'custom';
      hint.textContent = mode.value === 'custom'
        ? `Mặt phẳng: ${surface}. Gợi ý nghiêng ${shown}°. Giới hạn ±${LT.MAX_TILT}° / ±${LT.MAX_ROTATE}°.`
        : `Tự động: ${surface} → nghiêng ${shown}°.`;
      renderPreview();
    }

    function renderPreview() {
      const p = modal.classList.contains('active') && opts.getPreview ? opts.getPreview() : null;
      const container = p && p.viewer && p.viewer.getHotspotContainer && p.viewer.getHotspotContainer();
      if (!container || !Number.isFinite(Number(p.yaw)) || !Number.isFinite(Number(p.pitch))) {
        stopPreview();
        return;
      }
      const data = Object.assign({}, p, values());
      if (preview && previewContainer === container) {
        preview.update(data);
      } else {
        stopPreview();
        preview = LT.preview(container, data);
        previewContainer = container;
      }
    }

    function stopPreview() {
      if (preview) preview.destroy();
      preview = null;
      previewContainer = null;
    }

    function syncPair(key) {
      const range = $(key + 'Range');
      const field = $(key);
      const max = key === 'tilt' ? LT.MAX_TILT : LT.MAX_ROTATE;
      range.addEventListener('input', () => { field.value = range.value; refresh(); });
      field.addEventListener('input', () => {
        const v = num(field.value);
        if (v !== null) range.value = LT.clamp(v, max);
        refresh();
      });
      field.addEventListener('change', () => {
        field.value = LT.clamp(num(field.value) ?? 0, max);
        range.value = field.value;
        refresh();
      });
    }

    function setPair(key, v) {
      $(key).value = v;
      $(key + 'Range').value = v;
    }

    mode.addEventListener('change', () => {
      if (mode.value === 'custom') {
        // Start from what the viewer shows now, so switching mode changes nothing by itself.
        const r = LT.resolve({ pitch: Number(opts.getPitch()) || 0 });
        setPair('tilt', r.tilt);
        setPair('rotate', r.rotate);
      }
      refresh();
    });
    syncPair('tilt');
    syncPair('rotate');
    // Peek: while the pointer or focus is in this block, the rest of the dialog and the backdrop
    // turn invisible (visibility only, so nothing moves under the pointer) and the view turns
    // to put the hotspot near the middle of the panorama, in the half the block leaves free.
    let peeking = false;
    function peek(on) {
      if (on === peeking) return;
      peeking = on;
      modal.classList.toggle('lt-peek', on);
      document.body.classList.toggle('lt-peeking', on); // hides the editor's flat tooltips
      if (on) aimAtHotspot();
    }
    function aimAtHotspot() {
      const p = opts.getPreview && opts.getPreview();
      const v = p && p.viewer;
      if (!v || !Number.isFinite(Number(p.yaw)) || !Number.isFinite(Number(p.pitch))) return;
      const box = v.getContainer().getBoundingClientRect();
      const blk = block.getBoundingClientRect();
      // Same zoom as the tour's default (vertical 75°), so the label shows at its real size.
      const AV = root.AdminViewer;
      if (AV && AV.math) v.setHfov(AV.math.vfovToHfov(VIEWER_VFOV_DEG * Math.PI / 180, box.width, box.height));
      const f = (box.height / 2) / Math.tan((VIEWER_VFOV_DEG * Math.PI / 180) / 2);
      // Left of centre leaves room for the label, which grows to the right of its icon.
      const tx = box.width / 2 - 120;
      const ty = (blk.top + blk.height / 2 - box.top) > box.height / 2 ? box.height * 0.3 : box.height * 0.7;
      const deg = r => r * 180 / Math.PI;
      v.setYaw(Number(p.yaw) - deg(Math.atan((tx - box.width / 2) / f)));
      v.setPitch(Number(p.pitch) + deg(Math.atan((ty - box.height / 2) / f)));
      const s = v.coordsToScreen(Number(p.yaw), Number(p.pitch));
      if (s.visible) {
        v.setYaw(v.getYaw() - deg(Math.atan((tx - s.x) / f)));
        v.setPitch(v.getPitch() + deg(Math.atan((ty - s.y) / f)));
      }
    }
    block.addEventListener('pointerenter', () => peek(true));
    block.addEventListener('pointerleave', () => { if (!block.contains(document.activeElement)) peek(false); });
    block.addEventListener('focusin', () => peek(true));
    block.addEventListener('focusout', e => { if (!block.contains(e.relatedTarget) && !block.matches(':hover')) peek(false); });

    // Title and typed coordinates feed the preview and the surface hint.
    form.addEventListener('input', e => { if (!block.contains(e.target)) refresh(); });

    // Preview only while the form's modal is open; the room viewer may be re-created meanwhile.
    new MutationObserver(() => {
      if (modal.classList.contains('active')) refresh();
      else { peek(false); stopPreview(); }
    }).observe(modal, { attributes: true, attributeFilter: ['class'] });

    return {
      /** Fill from a stored hotspot ({ labelTilt, labelRotate }); missing = automatic. */
      set(h) {
        const t = num(h && h.labelTilt);
        const r = num(h && h.labelRotate);
        const isCustom = t !== null || r !== null;
        mode.value = isCustom ? 'custom' : 'auto';
        const res = LT.resolve({ pitch: Number(opts.getPitch()) || 0, labelTilt: t, labelRotate: r });
        setPair('tilt', res.tilt);
        setPair('rotate', res.rotate);
        refresh();
      },
      reset() { this.set(null); },
      get: values,
      refresh,
      stopPreview
    };
  }

  /** "↗ N°" badge for a hotspot list item when the label tilt is set by hand. */
  function badge(h) {
    if (!h || (num(h.labelTilt) === null && num(h.labelRotate) === null)) return '';
    const r = LT.resolve(h);
    const rot = r.rotate ? `, xoay ${r.rotate}°` : '';
    return `<span class="lt-badge" title="Nhãn nghiêng tùy chỉnh: ${r.tilt}°${rot}">↗ ${r.tilt}°</span>`;
  }

  root.AdminLabelTilt = { mount, badge };
})(typeof window !== 'undefined' ? window : globalThis);
