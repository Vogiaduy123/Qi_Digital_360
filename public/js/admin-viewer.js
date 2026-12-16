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

  // Hotspots are positioned by this adapter (not by Marzipano's HotspotContainer), the way
  // Pannellum does it: translate(x - w/2, y - h/2) on the hotspot element itself. Admin drag
  // code writes `transform: ... !important` on that same element, which then wins.
  function create(containerId, cfg) {
    if (typeof Marzipano === 'undefined') throw new Error('Marzipano chưa được tải (CDN lỗi?)');
    cfg = cfg || {};
    const container = document.getElementById(containerId);
    if (!container) throw new Error('Không tìm thấy khung xem #' + containerId);
    container.innerHTML = '';
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';

    const handlers = { load: [], error: [], mousedown: [], mouseup: [] };
    const emit = (name, arg) => (handlers[name] || []).forEach(fn => {
      try { fn(arg); } catch (e) { console.error(e); }
    });

    const stageEl = document.createElement('div');
    stageEl.className = 'admin-viewer-stage';
    stageEl.style.cssText = 'position:absolute;inset:0;';
    container.appendChild(stageEl);

    const layer = document.createElement('div');
    layer.className = 'admin-viewer-hotspots';
    layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;';
    container.appendChild(layer);

    const size = () => ({ w: container.clientWidth || 1, h: container.clientHeight || 1 });
    const minH = cfg.minHfov || 50;
    const maxH = cfg.maxHfov || 120;

    const viewer = new Marzipano.Viewer(stageEl, { controls: { mouseViewMode: 'drag' } });
    const limiter = Marzipano.util.compose(
      Marzipano.RectilinearView.limit.hfov(minH * D2R, maxH * D2R),
      Marzipano.RectilinearView.limit.pitch(-Math.PI / 2, Math.PI / 2)
    );
    const start = math.toMarzipano(Number(cfg.yaw) || 0, Number(cfg.pitch) || 0);
    const view = new Marzipano.RectilinearView({
      yaw: start.yaw,
      pitch: start.pitch,
      fov: math.hfovToVfov(cfg.hfov || 100, size().w, size().h)
    }, limiter);

    const hotspots = new Map(); // id -> { el, yaw, pitch } (degrees, Pannellum convention)
    let destroyed = false;
    let raf = 0;
    let scene = null;

    // Positions are refreshed synchronously on every view change (Chrome throttles
    // requestAnimationFrame in hidden/occluded windows) and on each frame as a fallback.
    function place() {
      placeAll();
      if (!destroyed) raf = requestAnimationFrame(place);
    }

    function placeAll() {
      if (destroyed) return;
      const { w, h } = size();
      hotspots.forEach(hs => {
        const p = view.coordinatesToScreen(math.toMarzipano(hs.yaw, hs.pitch));
        if (!p || p.x < -100 || p.y < -100 || p.x > w + 100 || p.y > h + 100) {
          hs.el.style.visibility = 'hidden';
          return;
        }
        hs.el.style.visibility = 'visible';
        hs.el.style.transform =
          `translate(${p.x - hs.el.offsetWidth / 2}px, ${p.y - hs.el.offsetHeight / 2}px)`;
      });
    }

    view.addEventListener('change', placeAll);

    function addHotSpotImpl(hs) {
      if (hotspots.has(hs.id)) hotspots.get(hs.id).el.remove();
      const el = document.createElement('div');
      // Same classes as Pannellum: base + cssClass (or default sprite classes)
      el.className = 'pnlm-hotspot-base ' +
        (hs.cssClass || ('pnlm-hotspot pnlm-sprite pnlm-' + (hs.type || 'info')));
      el.style.position = 'absolute';
      el.style.top = '0';
      el.style.left = '0';
      el.style.visibility = 'hidden';
      el.style.pointerEvents = 'auto';
      if (hs.createTooltipFunc) {
        hs.createTooltipFunc(el, hs.createTooltipArgs);
      } else if (hs.text) {
        const span = document.createElement('span');
        span.textContent = hs.text;
        el.appendChild(span);
      }
      if (hs.clickHandlerFunc) {
        el.addEventListener('click', e => hs.clickHandlerFunc(e, hs.clickHandlerArgs));
      }
      layer.appendChild(el);
      hotspots.set(hs.id, { el, yaw: Number(hs.yaw), pitch: Number(hs.pitch) });
      placeAll();
    }

    const self = {
      on(name, fn) { (handlers[name] = handlers[name] || []).push(fn); return self; },
      getContainer() { return container; },
      // Marzipano HotspotContainer of the loaded scene (null until 'load'), for perspective
      // hotspots such as the label preview. Admin icons stay in the flat layer above.
      getHotspotContainer() { return scene ? scene.hotspotContainer() : null; },
      getPanorama() { return cfg.panorama; },
      getYaw() { return math.fromMarzipano(view.yaw(), view.pitch()).yaw; },
      getPitch() { return math.fromMarzipano(view.yaw(), view.pitch()).pitch; },
      getHfov() { const { w, h } = size(); return math.vfovToHfov(view.fov(), w, h); },
      // Extra args (Pannellum's animation duration) are accepted and ignored: moves are instant.
      setYaw(deg) { view.setYaw(math.toMarzipano(Number(deg), 0).yaw); return self; },
      setPitch(deg) { view.setPitch(math.toMarzipano(0, Number(deg)).pitch); return self; },
      setHfov(deg) { const { w, h } = size(); view.setFov(math.hfovToVfov(Number(deg), w, h)); return self; },
      mouseEventToCoords(evt) {
        const r = container.getBoundingClientRect();
        const c = view.screenToCoordinates({ x: evt.clientX - r.left, y: evt.clientY - r.top });
        if (!c) return null;
        const p = math.fromMarzipano(c.yaw, c.pitch);
        return [p.pitch, p.yaw];
      },
      coordsToScreen(yawDeg, pitchDeg) {
        const p = view.coordinatesToScreen(math.toMarzipano(Number(yawDeg), Number(pitchDeg)));
        return p ? { x: p.x, y: p.y, visible: true } : { x: -9999, y: -9999, visible: false };
      },
      addHotSpot(hs) { addHotSpotImpl(hs); return self; },
      removeHotSpot(id) {
        const hs = hotspots.get(id);
        if (!hs) return false;
        hs.el.remove();
        hotspots.delete(id);
        return true;
      },
      destroy() {
        destroyed = true;
        cancelAnimationFrame(raf);
        container.removeEventListener('mousedown', onDown);
        container.removeEventListener('mouseup', onUp);
        view.removeEventListener('change', placeAll);
        Object.keys(handlers).forEach(k => { handlers[k] = []; });
        hotspots.clear();
        scene = null;
        try { viewer.destroy(); } catch (e) { /* already destroyed */ }
        container.innerHTML = '';
      },
      _view: view,
      _viewer: viewer
    };

    if (cfg.showControls) {
      const bar = document.createElement('div');
      bar.className = 'admin-viewer-controls';
      bar.style.cssText = 'position:absolute;top:10px;left:10px;display:flex;flex-direction:column;gap:4px;z-index:5;';
      const mk = (label, title, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.title = title;
        b.style.cssText = 'width:30px;height:30px;border:0;border-radius:6px;background:rgba(15,23,42,.8);color:#fff;font-size:16px;line-height:30px;padding:0;cursor:pointer;';
        b.addEventListener('mousedown', e => e.stopPropagation());
        b.addEventListener('click', e => { e.stopPropagation(); fn(); });
        bar.appendChild(b);
      };
      mk('+', 'Phóng to', () => self.setHfov(Math.max(minH, self.getHfov() - 10)));
      mk('−', 'Thu nhỏ', () => self.setHfov(Math.min(maxH, self.getHfov() + 10)));
      mk('⛶', 'Toàn màn hình', () => {
        if (document.fullscreenElement) document.exitFullscreen();
        else if (container.requestFullscreen) container.requestFullscreen();
      });
      container.appendChild(bar);
    }

    // The container outlives this viewer (admin re-creates viewers in the same element),
    // so these listeners must be removed in destroy() or old viewers keep firing.
    const onDown = e => emit('mousedown', e);
    const onUp = e => emit('mouseup', e);
    container.addEventListener('mousedown', onDown);
    container.addEventListener('mouseup', onUp);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (destroyed) return;
      scene = viewer.createScene({
        source: Marzipano.ImageUrlSource.fromString(cfg.panorama),
        geometry: new Marzipano.EquirectGeometry([{ width: img.naturalWidth || 4000 }]),
        view
      });
      scene.switchTo({ transitionDuration: 0 });
      raf = requestAnimationFrame(place);
      emit('load');
    };
    img.onerror = () => {
      if (destroyed) return;
      const msg = document.createElement('div');
      msg.textContent = 'Không tải được ảnh 360';
      msg.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;background:#111;font-size:14px;';
      container.appendChild(msg);
      emit('error', cfg.panorama);
    };
    img.src = cfg.panorama;

    return self;
  }

  const api = { math, create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AdminViewer = api;
})(typeof window !== 'undefined' ? window : this);
