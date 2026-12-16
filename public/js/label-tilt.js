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

  const api = {
    CEILING_PITCH, AUTO_TILT, MAX_TILT, MAX_ROTATE,
    autoTilt, surfaceName, resolve, extraTransforms, clamp
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LabelTilt = api;
})(typeof window !== 'undefined' ? window : this);
