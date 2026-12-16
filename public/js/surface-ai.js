// SurfaceAI: finds the surface under a hotspot in a 360 photo, for the admin label tilt.
// 1. Cut a flat (rectilinear) view around the hotspot out of the equirectangular panorama.
// 2. Metric3D v2 (ViT-small, transformers.js from the CDN, loaded only when the admin asks;
//    the ~76 MB model is cached by the browser after the first run) predicts a surface normal
//    for every pixel. WebGPU when the browser has it (~2 s), otherwise WebAssembly (~10 s).
// 3. Average the normals around the centre, then snap to the building: a 360 photo is level,
//    so a surface within 25° of horizontal becomes an exact floor / ceiling and one within 25°
//    of vertical an exact wall. LabelTilt.fromNormal() turns the normal into label angles.
// Vectors use the hotspot frame Marzipano gives a perspective hotspot:
// x right, y down, z back toward the camera. Angles in degrees, pitch up = positive.
(function (root) {
  'use strict';

  const D2R = Math.PI / 180;
  const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
  const MODEL_ID = 'onnx-community/metric3d-vit-small';
  const CROP_SIZE = 384;    // px, square
  const CROP_FOV = 60;      // degrees, both axes
  const WINDOW = 0.08;      // averaging window half-size, fraction of the model output
  const SNAP_DEG = 25;      // snap to wall / floor / ceiling within this many degrees
  const MAX_PANO_WIDTH = 4096;

  // Rotation from the hotspot frame to the world (CSS axes): rotateY(-yaw) rotateX(-pitch).
  function basis(yawDeg, pitchDeg) {
    const a = -yawDeg * D2R;
    const p = -pitchDeg * D2R;
    const ca = Math.cos(a), sa = Math.sin(a), cp = Math.cos(p), sp = Math.sin(p);
    return [[ca, sa * sp, sa * cp], [0, cp, -sp], [-sa, ca * sp, ca * cp]];
  }

  // World direction -> equirectangular position in [0,1) (yaw 0 at the centre, pitch up = top).
  function dirToEquirect(x, y, z) {
    const l = Math.hypot(x, y, z);
    const yaw = Math.atan2(x, -z);
    const pitchDown = Math.asin(Math.max(-1, Math.min(1, y / l)));
    return { u: yaw / (2 * Math.PI) + 0.5, v: pitchDown / Math.PI + 0.5 };
  }

  /**
   * Flat view centred on (yawDeg, pitchDeg). img: { data: RGBA, width, height } (equirect).
   * Returns RGBA Uint8ClampedArray of size x size.
   */
  function sampleCrop(img, yawDeg, pitchDeg, size = CROP_SIZE, fovDeg = CROP_FOV) {
    const B = basis(yawDeg, pitchDeg);
    const f = (size / 2) / Math.tan((fovDeg * D2R) / 2);
    const out = new Uint8ClampedArray(size * size * 4);
    const W = img.width, H = img.height, src = img.data;
    for (let v = 0; v < size; v++) {
      const ly = (v + 0.5 - size / 2) / f;
      for (let u = 0; u < size; u++) {
        const lx = (u + 0.5 - size / 2) / f;
        // world = B * (lx, ly, -1)
        const wx = B[0][0] * lx + B[0][1] * ly - B[0][2];
        const wy = B[1][0] * lx + B[1][1] * ly - B[1][2];
        const wz = B[2][0] * lx + B[2][1] * ly - B[2][2];
        const e = dirToEquirect(wx, wy, wz);
        // bilinear, wrapping in x
        const fx = e.u * W - 0.5, fy = Math.max(0, Math.min(H - 1, e.v * H - 0.5));
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        const tx = fx - x0, ty = fy - y0;
        const xa = ((x0 % W) + W) % W, xb = (xa + 1) % W;
        const ya = y0, yb = Math.min(H - 1, y0 + 1);
        const o = (v * size + u) * 4;
        for (let c = 0; c < 3; c++) {
          const p00 = src[(ya * W + xa) * 4 + c], p10 = src[(ya * W + xb) * 4 + c];
          const p01 = src[(yb * W + xa) * 4 + c], p11 = src[(yb * W + xb) * 4 + c];
          out[o + c] = (p00 * (1 - tx) + p10 * tx) * (1 - ty) + (p01 * (1 - tx) + p11 * tx) * ty;
        }
        out[o + 3] = 255;
      }
    }
    return out;
  }

  /**
   * Mean normal in a centred window of a Metric3D normal map.
   * normals: Float32Array [3, H, W] in camera axes (x right, y down, z forward);
   * confidence: Float32Array [H, W] or null. Returns { normal (hotspot frame, unit, facing the
   * camera), consistency } where consistency is the length of the mean of unit normals
   * (1 = all agree, lower = mixed surfaces such as an edge or clutter).
   */
  function meanNormal(normals, confidence, H, W, frac = WINDOW) {
    const r = Math.max(2, Math.round(Math.min(H, W) * frac));
    const cy = Math.floor(H / 2), cx = Math.floor(W / 2);
    let sx = 0, sy = 0, sz = 0, sw = 0, ux = 0, uy = 0, uz = 0, n = 0;
    for (let v = cy - r; v <= cy + r; v++) {
      for (let u = cx - r; u <= cx + r; u++) {
        const i = v * W + u;
        let x = normals[i], y = normals[H * W + i], z = -normals[2 * H * W + i]; // z forward -> back
        const l = Math.hypot(x, y, z);
        if (!(l > 0)) continue;
        x /= l; y /= l; z /= l;
        const w = confidence ? Math.max(1e-3, confidence[i]) : 1;
        sx += x * w; sy += y * w; sz += z * w; sw += w;
        ux += x; uy += y; uz += z; n++;
      }
    }
    if (!n) return null;
    let x = sx / sw, y = sy / sw, z = sz / sw;
    const l = Math.hypot(x, y, z);
    if (!(l > 0)) return null;
    x /= l; y /= l; z /= l;
    if (z < 0) { x = -x; y = -y; z = -z; }
    return { normal: [x, y, z], consistency: Math.hypot(ux, uy, uz) / n };
  }

  const mulV = (M, v) => [0, 1, 2].map(i => M[i][0] * v[0] + M[i][1] * v[1] + M[i][2] * v[2]);
  const mulTV = (M, v) => [0, 1, 2].map(i => M[0][i] * v[0] + M[1][i] * v[1] + M[2][i] * v[2]);

  /**
   * Snap a hotspot-frame normal to the building (the photo is level; world y is down).
   * Returns { normal (hotspot frame), kind: 'floor' | 'ceiling' | 'wall' | 'slanted' }.
   */
  function snapToBuilding(nLocal, yawDeg, pitchDeg, snapDeg = SNAP_DEG) {
    const B = basis(yawDeg, pitchDeg);
    const w = mulV(B, nLocal);
    const s = Math.sin(snapDeg * D2R);
    let snapped = null, kind = 'slanted';
    if (Math.abs(w[1]) >= Math.cos(snapDeg * D2R)) {
      kind = w[1] < 0 ? 'floor' : 'ceiling'; // a floor's normal points up (y negative)
      snapped = [0, Math.sign(w[1]), 0];
    } else if (Math.abs(w[1]) <= s) {
      const h = Math.hypot(w[0], w[2]);
      if (h > 0) { kind = 'wall'; snapped = [w[0] / h, 0, w[2] / h]; }
    }
    if (!snapped) return { normal: nLocal.slice(), kind };
    const n = mulTV(B, snapped);
    if (n[2] < 0) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }
    return { normal: n, kind };
  }

  // ------------------------------------------------------------------ browser only
  let modelPromise = null;
  let panoCache = { url: null, promise: null };

  function loadModel(onStatus) {
    if (!modelPromise) {
      modelPromise = (async () => {
        const T = await import(TRANSFORMERS_URL);
        T.env.allowLocalModels = false;
        const gpu = typeof navigator !== 'undefined' && !!navigator.gpu;
        const seen = {};
        const progress_callback = e => {
          if (e.status === 'progress' && e.total) {
            seen[e.file] = [e.loaded, e.total];
            const all = Object.values(seen);
            const loaded = all.reduce((t, x) => t + x[0], 0);
            const total = all.reduce((t, x) => t + x[1], 0);
            onStatus && onStatus(`Đang tải mô hình AI (chỉ lần đầu): ${Math.round(loaded / 1e6)}/${Math.round(total / 1e6)} MB`);
          }
        };
        const [model, processor] = await Promise.all([
          T.AutoModel.from_pretrained(MODEL_ID, { dtype: 'fp16', device: gpu ? 'webgpu' : 'wasm', progress_callback }),
          T.AutoProcessor.from_pretrained(MODEL_ID)
        ]);
        return { T, model, processor, gpu };
      })();
      modelPromise.catch(() => { modelPromise = null; }); // allow a retry after a failure
    }
    return modelPromise;
  }

  function loadPanorama(url) {
    if (panoCache.url !== url) {
      panoCache = {
        url,
        promise: new Promise((resolve, reject) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            const scale = Math.min(1, MAX_PANO_WIDTH / img.naturalWidth);
            const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
            const cv = document.createElement('canvas');
            cv.width = w; cv.height = h;
            const ctx = cv.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(img, 0, 0, w, h);
            resolve({ data: ctx.getImageData(0, 0, w, h).data, width: w, height: h });
          };
          img.onerror = () => reject(new Error('Không tải được ảnh 360'));
          img.src = url;
        })
      };
      panoCache.promise.catch(() => { panoCache = { url: null, promise: null }; });
    }
    return panoCache.promise;
  }

  const KIND_NAMES = { floor: 'Sàn', ceiling: 'Trần', wall: 'Tường', slanted: 'Mặt nghiêng' };

  /**
   * opts: { panorama (url), yaw, pitch, onStatus(text) }
   * Resolves { tilt, rotate, turn, kind, kindName, confidence, normal, crop } (angles unclamped).
   */
  async function analyze(opts) {
    const say = t => opts.onStatus && opts.onStatus(t);
    say('Đang đọc ảnh 360…');
    const [pano, ai] = await Promise.all([loadPanorama(opts.panorama), loadModel(say)]);
    say(ai.gpu ? 'Đang phân tích mặt phẳng…' : 'Đang phân tích mặt phẳng (không có WebGPU, mất khoảng 10 giây)…');
    const rgba = sampleCrop(pano, Number(opts.yaw), Number(opts.pitch));
    const cv = document.createElement('canvas');
    cv.width = cv.height = CROP_SIZE;
    cv.getContext('2d').putImageData(new ImageData(rgba, CROP_SIZE, CROP_SIZE), 0, 0);
    const inputs = await ai.processor(await ai.T.RawImage.fromCanvas(cv));
    // The fp16 model needs a float16 input; the session is called directly because the
    // transformers.js model wrapper hands it float32 (transformers.js 3.8.1).
    const out = await ai.model.sessions.model.run({ pixel_values: inputs.pixel_values.to('float16').ort_tensor });
    const N = new ai.T.Tensor(out.predicted_normal).to('float32');
    const C = out.normal_confidence ? new ai.T.Tensor(out.normal_confidence).to('float32') : null;
    const [H, W] = N.dims.slice(-2);
    const m = meanNormal(N.data, C && C.data, H, W);
    if (!m) throw new Error('Không đọc được mặt phẳng quanh hotspot');
    const snap = snapToBuilding(m.normal, Number(opts.yaw), Number(opts.pitch));
    const angles = root.LabelTilt.fromNormal(snap.normal);
    return Object.assign({}, angles, {
      kind: snap.kind,
      kindName: KIND_NAMES[snap.kind],
      confidence: m.consistency,
      normal: snap.normal,
      crop: cv
    });
  }

  const api = { basis, dirToEquirect, sampleCrop, meanNormal, snapToBuilding, analyze, CROP_SIZE, CROP_FOV, SNAP_DEG };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SurfaceAI = api;
})(typeof window !== 'undefined' ? window : globalThis);
