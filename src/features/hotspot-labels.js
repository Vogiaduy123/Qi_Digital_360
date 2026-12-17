// Tilted hover labels for viewer hotspots (media, notes, sensors, mail).
// Uses window.LabelTilt from /js/label-tilt.js (loaded like window.Marzipano).
// If it is missing, hotspots keep their previous flat hover behaviour.

const lib = () => (typeof window !== 'undefined' ? window.LabelTilt : null);

export function attachMediaLabel(container, el, media) {
  const L = lib();
  if (!L || !container || !el || !el.classList.contains('info-hotspot')) return null;
  const isNote = el.classList.contains('note-hotspot');
  return L.attach({
    container,
    anchorEl: el,
    clickTarget: el.querySelector('.info-hotspot-header') || el,
    theme: isNote ? 'note' : 'media',
    text: media.title || (el.getAttribute('aria-label') || ''),
    offset: 28,
    // Same pill as the flat hover: the icon sits inside the label.
    iconEl: () => el.querySelector('.info-hotspot-icon-wrapper'),
    getData: () => ({ yaw: media.yaw, pitch: media.pitch, labelTilt: media.labelTilt, labelRotate: media.labelRotate, labelTurn: media.labelTurn }),
    // An open note already shows its own panel.
    isOpenBlocked: () => el.classList.contains('visible')
  });
}

export function attachSensorLabel(container, el, sensor, yaw, pitch) {
  const L = lib();
  const tooltip = el && el.querySelector('.sensor-hotspot-tooltip');
  if (!L || !container || !tooltip) return null;
  return L.attach({
    container,
    anchorEl: el,
    theme: 'sensor',
    borrowEl: tooltip,
    offset: 30,
    getData: () => ({ yaw, pitch, labelTilt: sensor.labelTilt, labelRotate: sensor.labelRotate, labelTurn: sensor.labelTurn })
  });
}

export function attachMailLabel(container, el, point) {
  const L = lib();
  if (!L || !container || !el) return null;
  return L.attach({
    container,
    anchorEl: el,
    theme: 'mail',
    text: point.title || 'Gửi Email',
    offset: 28,
    iconEl: () => el,
    getData: () => ({ yaw: point.yaw, pitch: point.pitch, labelTilt: point.labelTilt, labelRotate: point.labelRotate, labelTurn: point.labelTurn })
  });
}

// YouTube iframe hotspots get the tilt only (no label): Marzipano perspective options.
export function youtubePerspective(media) {
  const L = lib();
  if (!L || (L.isEnabled && !L.isEnabled())) return undefined; // labels switched off for the tour
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
  const r = L.resolve({ pitch: media.pitch, labelTilt: media.labelTilt, labelRotate: media.labelRotate, labelTurn: media.labelTurn });
  return { perspective: { radius: L.RADIUS, extraTransforms: L.extraTransforms(r) } };
}
