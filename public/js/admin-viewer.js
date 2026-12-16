// AdminViewer: Pannellum-compatible API on top of Marzipano, for public/admin/rooms.html.
// Data convention (degrees, as stored): Pannellum — pitch up = positive, yaw right = positive.
// Marzipano works in radians with pitch down = positive, so every conversion lives here.
(function (root) {
  'use strict';

  const D2R = Math.PI / 180;

  const math = {
    toMarzipano(yawDeg, pitchDeg) {
      return { yaw: yawDeg * D2R, pitch: -pitchDeg * D2R };
    },
    fromMarzipano(yawRad, pitchRad) {
      let yaw = yawRad / D2R;
      yaw = ((yaw + 180) % 360 + 360) % 360 - 180;
      if (yaw === -180) yaw = 180;
      return { yaw, pitch: -pitchRad / D2R };
    },
    // horizontal fov (degrees) -> vertical fov (radians)
    hfovToVfov(hfovDeg, width, height) {
      return 2 * Math.atan(Math.tan((hfovDeg * D2R) / 2) * height / width);
    },
    // vertical fov (radians) -> horizontal fov (degrees)
    vfovToHfov(vfovRad, width, height) {
      return (2 * Math.atan(Math.tan(vfovRad / 2) * width / height)) / D2R;
    }
  };

  const api = { math };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AdminViewer = api;
})(typeof window !== 'undefined' ? window : this);
