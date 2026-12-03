/* ==========================================================================
   2.5D GPU-LAYERED CABIN ENGINE (cabin/engine.js)
   - Floor 1F (Moonlit Loft) + Bedside Vase -> Floor B1 & B1_BATH
   - 1F Weather (Clear / Rain / Snow / Meteor) & Lighting controlled from B1
   - Admin auto-bypass on trapdoor + privacy-safe visit funnel tracking
   ========================================================================== */
window.CabinEngine = (() => {
  const ASSET_VER = '?v=20261202-12';
  const viewportEl = document.getElementById('cabin-viewport');
  const stageEl = document.getElementById('cabin-stage');
  const floorFadeEl = document.getElementById('floor-fade');
  const base1fEl = document.getElementById('layer-room-base');
  const trapdoorEl = document.getElementById('layer-room-trapdoor');
  const glass1fEl = document.getElementById('layer-room-glass');
  const baseB1El = document.getElementById('layer-b1-base');
  const bathB1El = document.getElementById('layer-b1-bath');
  const baseB2El = document.getElementById('layer-b2-base');
  const posterLayerEl = document.getElementById('b1-poster-layer');
  const posterImgEl = document.getElementById('b1-poster-img');
  const stickyHostEl = document.getElementById('glass-sticky-host');
  const remotePlayersHostEl = document.getElementById('remote-players-host');
  const rudyNpcHostEl = document.getElementById('rudy-npc-host');
  const labelsHostEl = document.getElementById('stage-labels-host');
  const bedPopoverEl = document.getElementById('bed-action-popover');
  const bedPopTitleEl = document.getElementById('bed-pop-title');
  const bedPopSleepEl = document.getElementById('bed-pop-sleep');
  const bedPopReadEl = document.getElementById('bed-pop-read');
  const bedPopHairEl = document.getElementById('bed-pop-hair');
  const bedPopB2UpEl = document.getElementById('bed-pop-b2up');
  const bedPopStandEl = document.getElementById('bed-pop-stand');
  const floorBadgeEl = document.getElementById('hud-floor-badge');
  const floorLabelEl = document.getElementById('hud-floor-label');
  const mobileBarEl = document.getElementById('mobile-spot-bar');
  const canvas = document.getElementById('cabin-canvas');
  const ctx = canvas.getContext('2d', { alpha: true });

  // Normalized 2.5D foreground depth cutouts sorted per-frame alongside character footV (R2 WebP + CacheStorage)
  // 1F uses 5 compact foreground WebPs; B1 & B1_BATH each load ONE packed WebP Sprite Atlas (0 waterfall latency!)
  const FG_PROPS_1F = [
    { key: 'plant', asset: 'room-fg-plant.webp', sortV: 0.408, img: null },
    { key: 'turntable', asset: 'room-fg-turntable.webp', sortV: 0.456, img: null },
    { key: 'desk', asset: 'room-fg-desk.webp', sortV: 0.562, img: null },
    { key: 'chair', asset: 'room-fg-chair.webp', sortV: 0.648, img: null },
    { key: 'bed', asset: 'room-fg-bed.webp', sortV: 0.710, showIf: () => !trapdoorOpen, img: null }
  ];

  const ATLAS_RECTS = {
    b1: {
      door_portal:          { sx: 4,    sy: 4,   sw: 124, sh: 272, du: 0.25872, dv: 0.18750, dw: 0.09012, dh: 0.35417 },
      door_open:            { sx: 132,  sy: 4,   sw: 124, sh: 272, du: 0.25872, dv: 0.18750, dw: 0.09012, dh: 0.35417 },
      door_ajar:            { sx: 260,  sy: 4,   sw: 124, sh: 272, du: 0.25872, dv: 0.18750, dw: 0.09012, dh: 0.35417 },
      bed_base_double:      { sx: 388,  sy: 4,   sw: 296, sh: 260, du: 0.53924, dv: 0.56510, dw: 0.21512, dh: 0.33854 },
      floor_lamp_on:        { sx: 688,  sy: 4,   sw: 132, sh: 230, du: 0.70785, dv: 0.47656, dw: 0.09593, dh: 0.29948 },
      floor_lamp_off:       { sx: 824,  sy: 4,   sw: 132, sh: 230, du: 0.70785, dv: 0.47656, dw: 0.09593, dh: 0.29948 },
      vinyl_console:        { sx: 960,  sy: 4,   sw: 196, sh: 226, du: 0.74855, dv: 0.42188, dw: 0.14244, dh: 0.29427 },
      stair_rail:           { sx: 1160, sy: 4,   sw: 152, sh: 224, du: 0.57558, dv: 0.19792, dw: 0.11047, dh: 0.29167 },
      bed_quilt_read_right: { sx: 4,    sy: 280, sw: 272, sh: 195, du: 0.53924, dv: 0.64193, dw: 0.19767, dh: 0.25391 },
      bed_quilt_sleep:      { sx: 280,  sy: 280, sw: 272, sh: 194, du: 0.53924, dv: 0.64323, dw: 0.19767, dh: 0.25260 },
      bed_quilt_read_both:  { sx: 556,  sy: 280, sw: 272, sh: 194, du: 0.53924, dv: 0.64323, dw: 0.19767, dh: 0.25260 },
      bed_quilt_read_left:  { sx: 832,  sy: 280, sw: 272, sh: 193, du: 0.53924, dv: 0.64453, dw: 0.19767, dh: 0.25130 },
      desk_chair:           { sx: 1108, sy: 280, sw: 94,  sh: 146, du: 0.44477, dv: 0.32031, dw: 0.06831, dh: 0.19010 },
      chest_open:           { sx: 1206, sy: 280, sw: 122, sh: 144, du: 0.51163, dv: 0.69792, dw: 0.08866, dh: 0.18750 },
      bed_nightstand_on:    { sx: 1332, sy: 280, sw: 92,  sh: 143, du: 0.69041, dv: 0.73698, dw: 0.06686, dh: 0.18620 },
      bed_nightstand_off:   { sx: 1428, sy: 280, sw: 92,  sh: 143, du: 0.69041, dv: 0.73698, dw: 0.06686, dh: 0.18620 },
      wall_sconce_on:       { sx: 4,    sy: 479, sw: 100, sh: 116, du: 0.67442, dv: 0.19792, dw: 0.07267, dh: 0.15104 },
      wall_sconce_off:      { sx: 108,  sy: 479, sw: 100, sh: 116, du: 0.67442, dv: 0.19792, dw: 0.07267, dh: 0.15104 },
      chest_closed:         { sx: 212,  sy: 479, sw: 114, sh: 105, du: 0.51453, dv: 0.74219, dw: 0.08285, dh: 0.13672 },
      side_table:           { sx: 330,  sy: 479, sw: 92,  sh: 98,  du: 0.30669, dv: 0.69271, dw: 0.06686, dh: 0.12760 },
      pouf:                 { sx: 426,  sy: 479, sw: 82,  sh: 70,  du: 0.25581, dv: 0.69010, dw: 0.05959, dh: 0.09115 },
      bed_extra_pillow:     { sx: 512,  sy: 479, sw: 88,  sh: 67,  du: 0.64244, dv: 0.60417, dw: 0.06395, dh: 0.08724 }
    },
    bath: {
      bath_shower_glass: { sx: 4,    sy: 4,   sw: 232, sh: 390, du: 0.39680, dv: 0.04427, dw: 0.16860, dh: 0.50781 },
      bath_elev_open:    { sx: 240,  sy: 4,   sw: 200, sh: 348, du: 0.24419, dv: 0.14062, dw: 0.14535, dh: 0.45312 },
      bath_door_portal:  { sx: 444,  sy: 4,   sw: 132, sh: 320, du: 0.13227, dv: 0.25521, dw: 0.09593, dh: 0.41667 },
      bath_door_open:    { sx: 580,  sy: 4,   sw: 132, sh: 320, du: 0.13227, dv: 0.25521, dw: 0.09593, dh: 0.41667 },
      bath_door_ajar:    { sx: 716,  sy: 4,   sw: 132, sh: 320, du: 0.13227, dv: 0.25521, dw: 0.09593, dh: 0.41667 },
      bath_vanity:       { sx: 852,  sy: 4,   sw: 254, sh: 222, du: 0.72093, dv: 0.43750, dw: 0.18459, dh: 0.28906 },
      bath_mirror_on:    { sx: 1110, sy: 4,   sw: 210, sh: 218, du: 0.74128, dv: 0.22656, dw: 0.15262, dh: 0.28385 },
      bath_mirror_off:   { sx: 4,    sy: 398, sw: 210, sh: 218, du: 0.74128, dv: 0.22656, dw: 0.15262, dh: 0.28385 },
      bath_toilet:       { sx: 218,  sy: 398, sw: 138, sh: 152, du: 0.61047, dv: 0.69271, dw: 0.10029, dh: 0.19792 },
      bath_sconce_on:    { sx: 360,  sy: 398, sw: 90,  sh: 118, du: 0.55814, dv: 0.16927, dw: 0.06541, dh: 0.15365 },
      bath_sconce_off:   { sx: 454,  sy: 398, sw: 90,  sh: 118, du: 0.55814, dv: 0.16927, dw: 0.06541, dh: 0.15365 }
    }
  };
  let atlasB1Img = null;
  let atlasBathImg = null;
  let b1PropsLoaded = false;

  function ensureFgPropsLoaded(floor) {
    const loadFn = window.CabinAvatar && window.CabinAvatar.loadAssetImage;
    if (!loadFn) return;
    if (floor === '1F') {
      for (const p of FG_PROPS_1F) {
        if (p.loading || p.img) continue;
        p.loading = true;
        loadFn(p.asset).then((im) => { p.img = im || null; });
      }
      return;
    }
    if (floor === 'B1' && !atlasB1Img) {
      loadFn('b1-props-atlas.webp').then((im) => { if (im) atlasB1Img = im; });
    }
    if (floor === 'B1_BATH' && !atlasBathImg) {
      loadFn('bath-props-atlas.webp').then((im) => { if (im) atlasBathImg = im; });
    }
  }

  function hydrateBase1fAssets() {
    const loadFn = window.CabinAvatar && window.CabinAvatar.loadAssetImage;
    if (!loadFn) return;
    [
      { el: base1fEl, name: 'room-base.webp' },
      { el: trapdoorEl, name: 'room-trapdoor.webp' },
      { el: glass1fEl, name: 'room-fg-glass.webp' }
    ].forEach(({ el, name }) => {
      if (!el) return;
      loadFn(name).then((im) => {
        if (im && el.src !== im.src) el.src = im.src;
      });
    });
    // Quietly prefetch B1 base + compact props atlas in idle background unless cellular Save-Data is active
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conn && conn.saveData) return;
    const idlePrefetch = () => {
      loadFn('b1-warm-base.webp');
      loadFn('b1-props-atlas.webp').then((im) => { if (im && !atlasB1Img) atlasB1Img = im; });
    };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(idlePrefetch, { timeout: 2600 });
    } else {
      setTimeout(idlePrefetch, 1800);
    }
  }
  hydrateBase1fAssets();
  ensureFgPropsLoaded('1F');

  // Exact inner canvas quad vertices of framed wall poster in b1-warm-base.webp (v4)
  const B1_POSTER_QUAD = [
    { u: 0.7456, v: 0.2630 },
    { u: 0.7834, v: 0.2943 },
    { u: 0.7834, v: 0.3958 },
    { u: 0.7456, v: 0.3620 }
  ];
  let b1PosterSrc = '';

  function solveMatrix3dQuad(srcW, srcH, dst) {
    const s = [[0, 0], [srcW, 0], [srcW, srcH], [0, srcH]];
    const A = [], B = [];
    for (let i = 0; i < 4; i++) {
      const x = s[i][0], y = s[i][1];
      const X = dst[i][0], Y = dst[i][1];
      A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]); B.push(X);
      A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]); B.push(Y);
    }
    const n = 8;
    for (let i = 0; i < n; i++) {
      let maxR = i;
      for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[maxR][i])) maxR = k;
      [A[i], A[maxR]] = [A[maxR], A[i]];
      [B[i], B[maxR]] = [B[maxR], B[i]];
      const piv = A[i][i] || 1e-12;
      for (let k = i + 1; k < n; k++) {
        const f = A[k][i] / piv;
        for (let j = i; j < n; j++) A[k][j] -= f * A[i][j];
        B[k] -= f * B[i];
      }
    }
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let sum = B[i];
      for (let j = i + 1; j < n; j++) sum -= A[i][j] * x[j];
      x[i] = sum / (A[i][i] || 1e-12);
    }
    const [a, b, c, d, e, f, g, h] = x;
    return `matrix3d(${a.toFixed(6)},${d.toFixed(6)},0,${g.toFixed(8)},${b.toFixed(6)},${e.toFixed(6)},0,${h.toFixed(8)},0,0,1,0,${c.toFixed(3)},${f.toFixed(3)},0,1)`;
  }

  function syncPosterTransform() {
    if (!posterLayerEl || !posterImgEl) return;
    const show = currentFloor === 'B1' && Boolean(b1PosterSrc);
    posterLayerEl.classList.toggle('is-visible', show);
    if (!show) return;
    const pw = 200, ph = 280;
    posterLayerEl.style.width = `${pw}px`;
    posterLayerEl.style.height = `${ph}px`;
    const dst = B1_POSTER_QUAD.map(pt => [pt.u * stageW, pt.v * stageH]);
    posterLayerEl.style.transform = solveMatrix3dQuad(pw, ph, dst);
  }

  function setB1WallPoster(url) {
    b1PosterSrc = String(url || '').trim();
    if (posterImgEl) {
      if (b1PosterSrc) posterImgEl.src = b1PosterSrc;
      else posterImgEl.removeAttribute('src');
    }
    syncPosterTransform();
  }

  let stageW = 1100, stageH = 614, stageScale = 1, dpr = 1;
  let isMobilePan = false;
  let lastFrameTime = performance.now();

  let currentFloor = '1F'; // '1F' | 'B1' | 'B1_BATH' | 'B2'
  let trapdoorOpen = false;
  let b1LazyLoaded = false;
  let b2LazyLoaded = false;

  // 1F & B1 Environment State
  const cabinEnv = {
    weather: 'clear',   // 'clear' | 'rain' | 'snow' | 'meteor'
    lighting: 'midnight', // 'midnight' | 'amber' | 'aurora'
    hvac: 'fresh'       // 'off' | 'fresh' | 'forest' | 'warm'
  };

  // Interactive Toggleable Small Lamps (persisted locally + real-time shadow cones!)
  const LIGHTS_STORAGE_KEY = 'rudy_cabin_lights_v1';
  const DEFAULT_LIGHTS = {
    b1_wall_sconce: true,
    b1_floor_lamp: true,
    b1_bed_lamp: true,
    bath_sconce: true,
    bath_mirror: true,
    b2_wall_sconce: true,
    b2_desk_lamp: true,
    b2_bed_lamp: true,
    f1_desk_lamp: true,
    f1_bed_lamp: true
  };
  let cabinLights = { ...DEFAULT_LIGHTS };
  try {
    const savedL = localStorage.getItem(LIGHTS_STORAGE_KEY);
    if (savedL) cabinLights = { ...DEFAULT_LIGHTS, ...JSON.parse(savedL) };
  } catch (_e) {}

  const LAMP_CONTROLS = {
    '1F': [
      { id: 'f1_desk_lamp', name: '书桌工作灯', u: 0.220, v: 0.380, hitR: 34, radius: 0.26 },
      { id: 'f1_bed_lamp', name: '床头夜灯', u: 0.694, v: 0.665, hitR: 28, radius: 0.22 }
    ],
    B1: [
      { id: 'b1_wall_sconce', name: '墙壁暖灯', u: 0.711, v: 0.258, hitR: 32, radius: 0.24 },
      { id: 'b1_floor_lamp', name: '黄铜落地灯', u: 0.733, v: 0.530, hitR: 34, radius: 0.28 },
      { id: 'b1_bed_lamp', name: '床头台灯', u: 0.724, v: 0.774, hitR: 30, radius: 0.24 }
    ],
    B1_BATH: [
      { id: 'bath_sconce', name: '淋浴壁灯', u: 0.589, v: 0.238, hitR: 30, radius: 0.24 },
      { id: 'bath_mirror', name: '镜前双壁灯', u: 0.815, v: 0.365, hitR: 42, radius: 0.28 }
    ],
    B2: [
      { id: 'b2_wall_sconce', name: '套房壁灯', u: 0.715, v: 0.285, hitR: 28, radius: 0.22 },
      { id: 'b2_desk_lamp', name: '书桌台灯', u: 0.474, v: 0.270, hitR: 28, radius: 0.24 },
      { id: 'b2_bed_lamp', name: 'B2 床头灯', u: 0.724, v: 0.774, hitR: 30, radius: 0.24 }
    ]
  };
  let hoveredLamp = null;
  let bedSeq = { active: false, phase: '', targetPose: 'sleep', slot: 1, waypoint: null, startTs: 0 };
  let bedElev = { active: false, dir: 'down', phase: '', startTs: 0, durPrepare: 460, durMove: 1050, durArrive: 760, savedPose: 'sleep', savedSlot: 0 };

  function playBedElevatorTone(dir) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ac = new AC();
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      const t0 = ac.currentTime;
      osc.frequency.setValueAtTime(dir === 'down' ? 168 : 96, t0);
      osc.frequency.exponentialRampToValueAtTime(dir === 'down' ? 84 : 172, t0 + 0.85);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.045, t0 + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.92);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + 0.96);
      setTimeout(() => { try { ac.close(); } catch (_e) {} }, 1100);
    } catch (_e) {}
  }

  function startBedElevator(dir = 'down', fromRemote = false) {
    if (bedElev.active || doorAnimState.active || !canEnterB2()) return false;
    if (dir === 'down' && (currentFloor !== 'B1' || !isInB1BedPose(player.pose))) return false;
    if (dir === 'up' && (currentFloor !== 'B2' || !isInB1BedPose(player.pose))) return false;
    closeBedPopover();
    cancelBedSeq();
    bedElev = {
      active: true,
      dir,
      phase: 'prepare',
      startTs: performance.now(),
      durPrepare: 460,
      durMove: 1050,
      durArrive: 760,
      savedPose: player.pose === 'bed_read' ? 'bed_read' : 'sleep',
      savedSlot: isAdminUser() ? 0 : 1
    };
    playBedElevatorTone(dir);
    if (window.CabinUI && typeof window.CabinUI.showToast === 'function') {
      window.CabinUI.showToast(dir === 'down'
        ? '熄灯机关开启 · 床体正缓缓降往 B2 秘密套房 ✦'
        : '床头灯亮起 · 正在升回 B1 小屋 ↑');
    }
    if (!fromRemote && window.CabinUI && typeof window.CabinUI.broadcastBedElevator === 'function') {
      window.CabinUI.broadcastBedElevator(dir);
    }
    return true;
  }

  function cancelBedElevator() {
    if (!bedElev.active || bedElev.phase !== 'prepare') return false;
    bedElev.active = false;
    bedElev.phase = '';
    if (currentFloor === 'B1') cabinLights.b1_bed_lamp = true;
    else if (currentFloor === 'B2') cabinLights.b2_bed_lamp = false;
    try { localStorage.setItem(LIGHTS_STORAGE_KEY, JSON.stringify(cabinLights)); } catch (_e) {}
    if (window.CabinUI && typeof window.CabinUI.showToast === 'function') {
      window.CabinUI.showToast('已取消床体升降');
    }
    return true;
  }

  function onRemoteBedElevator(dir) {
    if (!canEnterB2()) return;
    if (dir === 'down' && currentFloor === 'B1' && isInB1BedPose(player.pose)) {
      cabinLights.b1_bed_lamp = false;
      startBedElevator('down', true);
    } else if (dir === 'up' && currentFloor === 'B2' && isInB1BedPose(player.pose)) {
      cabinLights.b2_bed_lamp = true;
      startBedElevator('up', true);
    }
  }

  function toggleCabinLight(lampId) {
    if (!(lampId in DEFAULT_LIGHTS)) return false;
    if (bedElev.active && bedElev.phase === 'prepare' && (lampId === 'b1_bed_lamp' || lampId === 'b2_bed_lamp')) {
      cancelBedElevator();
      return cabinLights[lampId];
    }
    cabinLights[lampId] = !cabinLights[lampId];
    try { localStorage.setItem(LIGHTS_STORAGE_KEY, JSON.stringify(cabinLights)); } catch (_e) {}
    if (lampId === 'b1_bed_lamp' && !cabinLights.b1_bed_lamp && currentFloor === 'B1' && isInB1BedPose(player.pose) && canEnterB2()) {
      startBedElevator('down', false);
      return cabinLights[lampId];
    }
    if (lampId === 'b2_bed_lamp' && cabinLights.b2_bed_lamp && currentFloor === 'B2' && isInB1BedPose(player.pose) && canEnterB2()) {
      startBedElevator('up', false);
      return cabinLights[lampId];
    }
    const allLamps = [...LAMP_CONTROLS['1F'], ...LAMP_CONTROLS.B1, ...LAMP_CONTROLS.B1_BATH, ...LAMP_CONTROLS.B2];
    const meta = allLamps.find(x => x.id === lampId);
    const label = meta ? meta.name : '小灯';
    if (window.CabinUI && typeof window.CabinUI.showToast === 'function') {
      window.CabinUI.showToast(cabinLights[lampId] ? `${label}已点亮 💡` : `${label}已关闭 🌙`);
    }
    return cabinLights[lampId];
  }
  let doorAnimState = { active: false, room: '', phase: 0, targetFloor: '', startTs: 0, dur: 440 };
  let elevOpenUntil = 0;

  // Modular 2.5D Double Bed (Slot 0: Admin Rudy right/inner pillow; Slot 1: Exclusive co-sleeper left extra pillow)
  const BED_SLOTS = {
    0: {
      sleep:    { u: 0.706, v: 0.666 },
      bed_read: { u: 0.704, v: 0.652 }
    },
    1: {
      sleep:    { u: 0.658, v: 0.640 },
      bed_read: { u: 0.653, v: 0.625 }
    }
  };
  const CHEST_STAND = { u: 0.492, v: 0.822 };
  const CHEST_HIT = { u: 0.556, v: 0.810, hitR: 34 };
  const BED_APPROACH = { u: 0.520, v: 0.705 };
  let extraPillowOnBed = false;
  let chestManualOpen = false;
  let hoveredChest = false;
  let bedPopoverOpen = false;

  // Offscreen light-well canvas for real-time dynamic ambient shadows & lamp cones
  const lightCanvas = document.createElement('canvas');
  const lightCtx = lightCanvas.getContext('2d');

  function makeGlow(size, c0, c1) {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const gctx = c.getContext('2d');
    const r = size * 0.5;
    const g = gctx.createRadialGradient(r, r, 1, r, r, r);
    g.addColorStop(0, c0); g.addColorStop(1, c1);
    gctx.fillStyle = g; gctx.fillRect(0, 0, size, size);
    return c;
  }
  const GLOW_GOLD = makeGlow(96, 'rgba(255, 226, 162, 0.55)', 'rgba(255, 226, 162, 0)');
  const GLOW_CYAN = makeGlow(96, 'rgba(56, 189, 248, 0.52)', 'rgba(56, 189, 248, 0)');
  const GLOW_AMBER = makeGlow(128, 'rgba(255, 188, 92, 0.45)', 'rgba(255, 188, 92, 0)');
  const GLOW_SHADOW = makeGlow(64, 'rgba(4, 6, 14, 0.52)', 'rgba(4, 6, 14, 0)');

  if (window.CabinAvatar && typeof window.CabinAvatar.ensureCoreAtlases === 'function') {
    const initAv = getLocalAvatarCfg ? getLocalAvatarCfg() : { gender: 'girl' };
    window.CabinAvatar.ensureCoreAtlases(initAv.gender || 'girl');
  }

  const parallax = { tx: 0, ty: 0, x: 0, y: 0 };
  const cameraPan = { x: 0, targetX: 0, maxPan: 0, followPlayer: true };
  let hoveredSpot = null;
  let hoveringVase = false;

  // Secret bedside vase hotspot (requires 3 taps; covers both flowers & glass vase)
  const SECRET_VASE = { u: 0.858, v: 0.456, rx: 32, ry: 42 };
  let vaseClickCount = 0;
  let vaseClickResetTimer = null;
  let vasePulseUntil = 0;

  const player = {
    u: 0.49, v: 0.60, targetU: 0.49, targetV: 0.60,
    facing: 1,
    pose: 'idle',
    activeSpot: null,
    walkTimer: 0, walkFrame: 0,
    isMoving: false,
    idleSince: performance.now(),
    pendingSpot: null,
    exitPoint: { u: 0.49, v: 0.60 }
  };

  const remotePlayers = new Map();
  const remotePillEls = new Map();
  let rudyNpcPillEl = null;
  let lastBroadcastPoseSig = '';
  let lastBroadcastFloor = '1F';
  let lastBroadcastTu = -1;
  let lastBroadcastTv = -1;
  let lastBroadcastMv = false;
  let lastBroadcastVec = { u: 0, v: 0 };
  let lastRemoteLabelSig = '';

  const keysDown = new Set();
  const rainDrops = Array.from({ length: 28 }, () => ({
    x: Math.random(), y: Math.random(), sp: 0.8 + Math.random() * 0.7
  }));
  const snowFlakes = Array.from({ length: 26 }, () => ({
    x: Math.random(), y: Math.random(), r: 1.2 + Math.random() * 1.4, sp: 0.16 + Math.random() * 0.18, ph: Math.random() * 6
  }));
  const dustMotes = Array.from({ length: 12 }, () => ({
    u: 0.22 + Math.random() * 0.62, v: 0.22 + Math.random() * 0.56,
    r: 1.0 + Math.random() * 1.1, sp: 0.012 + Math.random() * 0.015,
    phase: Math.random() * Math.PI * 2
  }));
  const musicNotes = [];
  let nextMeteorAt = performance.now() + 4500;
  let meteor = null;

  const SPOTS_1F = [
    {
      id: 'desk', label: 'Study Desk · Notes', cta: 'Open Notes ↗',
      u: 0.245, v: 0.445, labelU: 0.255, labelV: 0.34, hitR: 56,
      standU: 0.274, standV: 0.575, exitU: 0.355, exitV: 0.585,
      arrivePose: 'desk', arriveFacing: -1,
      openModal: () => window.CabinUI.openNotesModal()
    },
    {
      id: 'photos', label: 'Photo Wall · Moments', cta: 'Open Moments ↗',
      u: 0.335, v: 0.275, labelU: 0.335, labelV: 0.17, hitR: 54,
      standU: 0.372, standV: 0.508, exitU: 0.382, exitV: 0.525,
      arrivePose: 'photos', arriveFacing: -1,
      openModal: () => window.CabinUI.openMomentsModal()
    },
    {
      id: 'vinyl', label: 'Vinyl Deck · Art', cta: 'Pick Vinyl ♪',
      u: 0.450, v: 0.320, labelU: 0.450, labelV: 0.21, hitR: 50,
      standU: 0.468, standV: 0.470, exitU: 0.470, exitV: 0.490,
      arrivePose: 'music', arriveFacing: 1,
      openModal: () => window.CabinUI.openVinylModal()
    },
    {
      id: 'window', label: 'Starlight Window · Profile', cta: 'Profile & Rain ↗',
      u: 0.680, v: 0.285, labelU: 0.680, labelV: 0.18, hitR: 62,
      standU: 0.632, standV: 0.478, exitU: 0.615, exitV: 0.498,
      arrivePose: 'window', arriveFacing: 1,
      openModal: () => window.CabinUI.openProfileModal()
    },
    {
      id: 'bed', label: 'Cozy Bed · Nap', cta: '',
      u: 0.755, v: 0.585, labelU: 0.755, labelV: 0.47, hitR: 58,
      standU: 0.782, standV: 0.538, exitU: 0.640, exitV: 0.590,
      arrivePose: 'sleep', arriveFacing: -1,
      openModal: null
    },
    {
      id: 'guestbook', label: 'Glass Wall · Guestbook', cta: 'Leave Note 📝',
      u: 0.305, v: 0.755, labelU: 0.315, labelV: 0.64, hitR: 58,
      standU: 0.415, standV: 0.680, exitU: 0.415, exitV: 0.680,
      arrivePose: 'idle', arriveFacing: -1,
      openModal: () => window.CabinUI.openGuestbookModal()
    }
  ];

  const TRAPDOOR_SPOT = {
    id: 'trapdoor', label: 'Secret Passage · B1', cta: 'Enter B1 🔒',
    u: 0.695, v: 0.655, labelU: 0.695, labelV: 0.54, hitR: 62,
    standU: 0.615, standV: 0.610, exitU: 0.595, exitV: 0.600,
    arrivePose: 'idle', arriveFacing: 1,
    openModal: () => openTrapdoorAccess()
  };

  function isAdminUser() {
    return Boolean(window.CabinUI && typeof window.CabinUI.isAuthor === 'function' && window.CabinUI.isAuthor());
  }

  function canUseFacilities() {
    return isAdminUser() || Boolean(window.CabinUI && typeof window.CabinUI.canUseB1Facilities === 'function' && window.CabinUI.canUseB1Facilities());
  }

  function canUseSkyElevator() {
    return isAdminUser() || Boolean(window.CabinUI && typeof window.CabinUI.canAscendToSky === 'function' && window.CabinUI.canAscendToSky());
  }

  function canShareBed() {
    return isAdminUser() || Boolean(window.CabinUI && typeof window.CabinUI.canShareBed === 'function' && window.CabinUI.canShareBed());
  }

  function canEnterB2() {
    return isAdminUser() || Boolean(window.CabinUI && typeof window.CabinUI.canEnterB2 === 'function' && window.CabinUI.canEnterB2());
  }

  function isInB1BedPose(pose) {
    return pose === 'sleep' || pose === 'bed_read';
  }

  function getBedSlotCoords(slot, pose) {
    const row = BED_SLOTS[slot === 0 ? 0 : 1];
    return row[pose === 'bed_read' ? 'bed_read' : 'sleep'];
  }

  function getSpotsB1() {
    const admin = isAdminUser();
    const canFac = canUseFacilities();
    const canBed = canShareBed();
    const st = window.CabinUI && typeof window.CabinUI.getRudyStatus === 'function' ? window.CabinUI.getRudyStatus() : null;
    const rudyInBath = Boolean(!admin && st && st.room === 'B1_BATH');
    return [
      {
        id: 'bathroom_door',
        label: rudyInBath ? 'Bathroom · Rudy Inside 🚿' : 'Bathroom · Suite',
        cta: 'Open Door →',
        u: 0.305, v: 0.355, labelU: 0.305, labelV: 0.165, hitR: 58,
        standU: 0.320, standV: 0.515, exitU: 0.340, exitV: 0.530,
        arrivePose: 'idle', arriveFacing: -1,
        openModal: () => startDoorTransition('B1', 'B1_BATH')
      },
      {
        id: 'hvac', label: 'Fresh Air · Louver', cta: 'Air Control ↗',
        u: 0.402, v: 0.185, labelU: 0.402, labelV: 0.105, hitR: 48,
        standU: 0.405, standV: 0.495, exitU: 0.415, exitV: 0.515,
        arrivePose: 'idle', arriveFacing: -1,
        openModal: () => window.CabinUI.openHvacModal()
      },
      {
        id: 'monitor', label: 'Command Deck · Monitor', cta: 'Open Console ↗',
        u: 0.478, v: 0.292, labelU: 0.478, labelV: 0.175, hitR: 64,
        standU: 0.478, standV: canFac ? 0.450 : 0.495,
        exitU: 0.495, exitV: 0.515,
        arrivePose: canFac ? 'desk' : 'idle', arriveFacing: -1,
        openModal: () => window.CabinUI.openMonitorModal()
      },
      {
        id: 'b1_bed', label: canBed ? 'Cozy Bed · 睡觉 / 看书' : 'Rudy\'s Bed',
        cta: canBed ? '选姿势 🛏' : 'Peek Bed',
        u: 0.650, v: 0.715, labelU: 0.560, labelV: 0.625, hitR: 64,
        standU: 0.508, standV: 0.705,
        exitU: 0.502, exitV: 0.715,
        arrivePose: 'idle', arriveFacing: 1,
        openModal: () => {
          if (canShareBed()) openBedPopover();
          else window.CabinUI.showToast('这张温暖的双人床仅对 Rudy 与专属同伴开放 🛏');
        }
      },
      {
        id: 'stairs_up', label: 'Return to 1F · Loft ↑', cta: 'Go Upstairs ↑',
        u: 0.618, v: 0.355, labelU: 0.618, labelV: 0.225, hitR: 62,
        standU: 0.652, standV: 0.510, exitU: 0.630, exitV: 0.530,
        arrivePose: 'window', arriveFacing: 1,
        openModal: () => switchFloor('1F')
      },
      {
        id: 'b1_poster', label: admin ? 'Wall Poster · Customize' : 'Framed Poster',
        cta: admin ? 'Customize Poster 🖼' : 'View Poster 🖼',
        u: 0.766, v: 0.325, labelU: 0.766, labelV: 0.185, hitR: 50,
        standU: 0.728, standV: 0.520, exitU: 0.715, exitV: 0.540,
        arrivePose: 'photos', arriveFacing: 1,
        openModal: () => window.CabinUI.openPosterModal()
      },
      {
        id: 'vault', label: 'Private Vinyl & Vault', cta: 'Open Vinyl ↗',
        u: 0.815, v: 0.485, labelU: 0.815, labelV: 0.380, hitR: 54,
        standU: 0.725, standV: 0.575, exitU: 0.700, exitV: 0.585,
        arrivePose: 'music', arriveFacing: -1,
        openModal: () => window.CabinUI.openArchiveModal('vinyl')
      }
    ];
  }

  function getSpotsBath() {
    const canFac = canUseFacilities();
    const spots = [
      {
        id: 'bath_exit', label: 'Back to B1 · Loft', cta: 'Open Door ←',
        u: 0.180, v: 0.460, labelU: 0.180, labelV: 0.255, hitR: 58,
        standU: 0.215, standV: 0.665, exitU: 0.240, exitV: 0.665,
        arrivePose: 'idle', arriveFacing: -1,
        openModal: () => startDoorTransition('B1_BATH', 'B1')
      },
      {
        id: 'shower', label: 'Rain Shower · Steam', cta: canFac ? '' : 'Steam Glass',
        u: 0.482, v: 0.340, labelU: 0.482, labelV: 0.105, hitR: 66,
        standU: canFac ? 0.488 : 0.525, standV: canFac ? 0.495 : 0.605,
        exitU: 0.525, exitV: 0.610,
        arrivePose: canFac ? 'shower' : 'idle', arriveFacing: canFac ? 1 : -1,
        openModal: canFac ? null : () => window.CabinUI.showToast('Warm rain shower behind glass stall 🚿')
      },
      {
        id: 'lightwell', label: 'Moonlit Lightwell · Sky', cta: 'Fresh Air ↗',
        u: 0.642, v: 0.295, labelU: 0.642, labelV: 0.095, hitR: 58,
        standU: 0.625, standV: 0.560, exitU: 0.610, exitV: 0.580,
        arrivePose: 'window', arriveFacing: 1,
        openModal: () => window.CabinUI.openHvacModal()
      },
      {
        id: 'mirror', label: 'Vanity Mirror · Groom', cta: canFac ? '' : 'Mirror',
        u: 0.812, v: 0.390, labelU: 0.812, labelV: 0.215, hitR: 56,
        standU: canFac ? 0.752 : 0.695, standV: canFac ? 0.708 : 0.675,
        exitU: 0.690, exitV: 0.680,
        arrivePose: canFac ? 'mirror' : 'idle', arriveFacing: 1,
        openModal: canFac ? null : () => window.CabinUI.showToast('Warm backlit vanity mirror ✨')
      },
      {
        id: 'toilet', label: 'Restroom · Toilet', cta: canFac ? '' : 'Restroom',
        u: 0.660, v: 0.785, labelU: 0.660, labelV: 0.625, hitR: 54,
        standU: canFac ? 0.648 : 0.590, standV: canFac ? 0.840 : 0.760,
        exitU: 0.590, exitV: 0.760,
        arrivePose: canFac ? 'toilet' : 'idle', arriveFacing: canFac ? -1 : 1,
        openModal: canFac ? null : () => window.CabinUI.showToast('Private restroom corner 🚽')
      }
    ];
    if (canUseSkyElevator()) {
      spots.push({
        id: 'bath_elevator',
        label: 'RF · Night Sky Lift',
        cta: 'Ascend RF ✦',
        u: 0.318, v: 0.365, labelU: 0.318, labelV: 0.155, hitR: 58,
        standU: 0.332, standV: 0.590, exitU: 0.345, exitV: 0.610,
        arrivePose: 'idle', arriveFacing: -1,
        openModal: () => {
          elevOpenUntil = performance.now() + 900;
          setTimeout(() => window.CabinUI.openSkyObservatory(), 220);
        }
      });
    }
    return spots;
  }

  function getSpotsB2() {
    return [
      {
        id: 'b2_bed',
        label: 'Couple Bed · 睡觉 / 看书 / 升回 B1',
        cta: '选姿势 🛏',
        u: 0.650, v: 0.715, labelU: 0.560, labelV: 0.625, hitR: 64,
        standU: 0.508, standV: 0.705, exitU: 0.502, exitV: 0.715,
        arrivePose: 'idle', arriveFacing: 1,
        openModal: () => openBedPopover()
      },
      {
        id: 'b2_desk',
        label: 'Private Desk · Obsidian 笔记 & Moments',
        cta: '打开桌面 📓',
        u: 0.435, v: 0.345, labelU: 0.435, labelV: 0.215, hitR: 66,
        standU: 0.445, standV: 0.475, exitU: 0.460, exitV: 0.505,
        arrivePose: 'desk', arriveFacing: -1,
        openModal: () => {
          if (window.CabinUI && typeof window.CabinUI.openB2DeskModal === 'function') {
            window.CabinUI.openB2DeskModal('notes');
          }
        }
      },
      {
        id: 'b2_window',
        label: 'Starry Bay Window · 观星夜窗',
        cta: '',
        u: 0.610, v: 0.245, labelU: 0.610, labelV: 0.125, hitR: 60,
        standU: 0.590, standV: 0.435, exitU: 0.580, exitV: 0.470,
        arrivePose: 'window', arriveFacing: 1,
        openModal: () => window.CabinUI.showToast('倚在落地窗边看夜空星光 ☾')
      },
      {
        id: 'b2_balcony',
        label: 'Private Balcony · 星空露台',
        cta: '',
        u: 0.245, v: 0.355, labelU: 0.245, labelV: 0.195, hitR: 62,
        standU: 0.245, standV: 0.495, exitU: 0.335, exitV: 0.550,
        arrivePose: 'window', arriveFacing: -1,
        openModal: () => window.CabinUI.showToast('微风轻拂露台串灯，夜色真温柔 ✦')
      }
    ];
  }

  const WALK_POLY_1F = [
    { u: 0.352, v: 0.530 }, { u: 0.415, v: 0.482 }, { u: 0.495, v: 0.430 },
    { u: 0.585, v: 0.422 }, { u: 0.680, v: 0.478 }, { u: 0.635, v: 0.545 },
    { u: 0.620, v: 0.640 }, { u: 0.520, v: 0.715 }, { u: 0.405, v: 0.698 },
    { u: 0.342, v: 0.618 }
  ];

  // Cleanly enclosed B1 floor boundary (v4)
  const WALK_POLY_B1 = [
    { u: 0.130, v: 0.665 }, { u: 0.376, v: 0.465 }, { u: 0.415, v: 0.495 },
    { u: 0.505, v: 0.500 }, { u: 0.562, v: 0.468 }, { u: 0.645, v: 0.505 },
    { u: 0.742, v: 0.515 }, { u: 0.745, v: 0.575 }, { u: 0.790, v: 0.625 },
    { u: 0.765, v: 0.740 }, { u: 0.610, v: 0.945 }, { u: 0.435, v: 0.940 }
  ];

  // Cleanly enclosed Bathroom stone floor boundary (v4)
  const WALK_POLY_BATH = [
    { u: 0.125, v: 0.675 }, { u: 0.388, v: 0.535 }, { u: 0.475, v: 0.555 },
    { u: 0.565, v: 0.480 }, { u: 0.692, v: 0.565 }, { u: 0.720, v: 0.605 },
    { u: 0.765, v: 0.710 }, { u: 0.730, v: 0.745 }, { u: 0.665, v: 0.870 },
    { u: 0.585, v: 0.935 }, { u: 0.365, v: 0.925 }, { u: 0.125, v: 0.710 }
  ];

  // B2 Couple Suite floor + walkable open glass doorway + outdoor balcony terrace
  const WALK_POLY_B2 = [
    { u: 0.125, v: 0.665 }, { u: 0.175, v: 0.600 }, { u: 0.172, v: 0.460 },
    { u: 0.310, v: 0.410 }, { u: 0.340, v: 0.485 }, { u: 0.525, v: 0.355 },
    { u: 0.680, v: 0.435 }, { u: 0.865, v: 0.610 }, { u: 0.855, v: 0.720 },
    { u: 0.625, v: 0.942 }, { u: 0.425, v: 0.940 }
  ];

  // Solid prop footprints (characters smoothly slide around furniture instead of walking onto objects!)
  const OBSTACLES = {
    '1F': [],
    B1: [
      { type: 'ellipse', u: 0.285, v: 0.742, ru: 0.034, rv: 0.042 }, // knitted pouf
      { type: 'ellipse', u: 0.340, v: 0.774, ru: 0.038, rv: 0.050 }, // round tea/book table
      { type: 'poly', pts: [{ u: 0.642, v: 0.570 }, { u: 0.750, v: 0.635 }, { u: 0.758, v: 0.875 }, { u: 0.650, v: 0.905 }, { u: 0.516, v: 0.865 }, { u: 0.512, v: 0.742 }, { u: 0.542, v: 0.665 }] }, // 2.5D bed + chest + nightstand
      { type: 'ellipse', u: 0.782, v: 0.752, ru: 0.020, rv: 0.026 }, // floor lamp base
      { type: 'poly', pts: [{ u: 0.745, v: 0.560 }, { u: 0.885, v: 0.555 }, { u: 0.885, v: 0.695 }, { u: 0.745, v: 0.650 }] } // vinyl console + snake plant
    ],
    B1_BATH: [
      { type: 'ellipse', u: 0.662, v: 0.798, ru: 0.044, rv: 0.058 }, // modern toilet bowl & tank
      { type: 'poly', pts: [{ u: 0.722, v: 0.625 }, { u: 0.885, v: 0.625 }, { u: 0.885, v: 0.740 }, { u: 0.760, v: 0.735 }] } // vanity & hamper
    ],
    B2: [
      { type: 'poly', pts: [{ u: 0.355, v: 0.390 }, { u: 0.525, v: 0.340 }, { u: 0.530, v: 0.455 }, { u: 0.370, v: 0.485 }] }, // bedside obsidian desk & chair
      { type: 'poly', pts: [{ u: 0.642, v: 0.570 }, { u: 0.750, v: 0.635 }, { u: 0.758, v: 0.875 }, { u: 0.650, v: 0.905 }, { u: 0.535, v: 0.855 }, { u: 0.535, v: 0.665 }] } // B2 double bed + nightstand
    ]
  };

  function openTrapdoorAccess() {
    if (isAdminUser()) {
      window.CabinUI.showToast('Admin clearance verified · Entering B1 ✦');
      switchFloor('B1');
      return;
    }
    window.CabinUI.openKeypadModal();
  }

  function getActiveSpots() {
    if (currentFloor === 'B1') return getSpotsB1();
    if (currentFloor === 'B1_BATH') return getSpotsBath();
    if (currentFloor === 'B2') return getSpotsB2();
    const isAdmin = isAdminUser();
    return SPOTS_1F.map(s => {
      if (s.id === 'bed' && trapdoorOpen) {
        return isAdmin ? { ...TRAPDOOR_SPOT, cta: 'Enter B1 (Admin) ✦' } : TRAPDOOR_SPOT;
      }
      return s;
    });
  }

  function pointInPoly(u, v, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].u, yi = poly[i].v;
      const xj = poly[j].u, yj = poly[j].v;
      const intersect = ((yi > v) !== (yj > v)) &&
        (u < (xj - xi) * (v - yi) / (yj - yi + 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function isPointInObstacle(u, v, floor = currentFloor) {
    const obsList = OBSTACLES[floor] || [];
    for (const o of obsList) {
      if (o.type === 'ellipse') {
        const dx = (u - o.u) / o.ru;
        const dy = (v - o.v) / o.rv;
        if (dx * dx + dy * dy <= 1) return true;
      } else if (o.type === 'poly' && pointInPoly(u, v, o.pts)) {
        return true;
      }
    }
    return false;
  }

  function isBlocked(u, v, floor = currentFloor) {
    const poly = floor === 'B1' ? WALK_POLY_B1 : (floor === 'B1_BATH' ? WALK_POLY_BATH : (floor === 'B2' ? WALK_POLY_B2 : WALK_POLY_1F));
    if (!pointInPoly(u, v, poly)) return true;
    return isPointInObstacle(u, v, floor);
  }

  function findNearestWalkable(u, v, floor = currentFloor) {
    if (!isBlocked(u, v, floor)) return { u, v };
    for (let r = 0.014; r <= 0.14; r += 0.014) {
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        const nu = u + Math.cos(ang) * r;
        const nv = v + Math.sin(ang) * r * 1.15;
        if (!isBlocked(nu, nv, floor)) return { u: nu, v: nv };
      }
    }
    return null;
  }

  function isSegmentBlocked(u0, v0, u1, v1, floor = currentFloor, steps = 8) {
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (isBlocked(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t, floor)) return true;
    }
    return false;
  }

  function hasRemoteSlot1Occupied() {
    for (const p of remotePlayers.values()) {
      if ((p.floor === 'B1' || p.floor === 'B2') && p.role !== 'admin' && isInB1BedPose(p.pose)) return true;
    }
    return false;
  }

  function cancelBedSeq() {
    bedSeq.active = false;
    bedSeq.phase = '';
    bedSeq.waypoint = null;
  }

  function closeBedPopover() {
    if (!bedPopoverOpen && (!bedPopoverEl || !bedPopoverEl.classList.contains('is-open'))) return;
    bedPopoverOpen = false;
    lastLabelSig = '';
    if (bedPopoverEl) bedPopoverEl.classList.remove('is-open');
  }

  function syncBedPopoverState() {
    const admin = isAdminUser();
    const remotes = getVisibleRemotePlayers(performance.now());
    const liveAdminInBed = remotes.some(r => r.role === 'admin' && isInB1BedPose(r.pose));
    const npcPos = !liveAdminInBed ? getRudyNpcPosition() : null;
    const rudyInBed = liveAdminInBed || Boolean(npcPos && isInB1BedPose(npcPos.pose));
    if (bedPopTitleEl) {
      if (admin) bedPopTitleEl.textContent = '🛏 床位';
      else bedPopTitleEl.textContent = rudyInBed ? '🛏 同睡' : '🛏 选姿势';
    }
    const inBed = isInB1BedPose(player.pose);
    if (bedPopSleepEl) bedPopSleepEl.classList.toggle('is-active', player.pose === 'sleep');
    if (bedPopReadEl) bedPopReadEl.classList.toggle('is-active', player.pose === 'bed_read');
    if (bedPopStandEl) bedPopStandEl.style.display = inBed ? 'inline-flex' : 'none';
    if (bedPopB2UpEl) bedPopB2UpEl.style.display = (currentFloor === 'B2' && inBed) ? 'inline-flex' : 'none';
    if (bedPopHairEl) {
      const cfg = getLocalAvatarCfg();
      const showHairToggle = !admin && cfg.gender === 'girl';
      bedPopHairEl.style.display = showHairToggle ? 'inline-flex' : 'none';
      if (showHairToggle && window.CabinAvatar) {
        const style = window.CabinAvatar.resolveFemaleBedHairStyle(cfg);
        bedPopHairEl.textContent = style === 'short' ? '短发' : '长发';
        bedPopHairEl.title = style === 'short' ? '点击切换为长发睡姿' : '点击切换为短发睡姿';
      }
    }
  }

  function openBedPopover() {
    if ((currentFloor !== 'B1' && currentFloor !== 'B2') || !canShareBed() || !bedPopoverEl) return;
    bedPopoverOpen = true;
    lastLabelSig = '';
    bedPopoverEl.style.left = '63.0%';
    bedPopoverEl.style.top = '48.5%';
    bedPopoverEl.classList.add('is-open');
    if (isMobilePan && cameraPan.maxPan > 0) {
      cameraPan.followPlayer = false;
      cameraPan.targetX = clampPan(-(0.64 - 0.5) * stageW);
    }
    syncBedPopoverState();
  }

  function toggleBedHair() {
    if (window.CabinUI && typeof window.CabinUI.toggleVisitorBedHair === 'function') {
      window.CabinUI.toggleVisitorBedHair();
      syncBedPopoverState();
    }
  }

  function chooseBedAction(rawPose) {
    const nextPose = rawPose === 'bed_read' ? 'bed_read' : 'sleep';
    closeBedPopover();
    if ((currentFloor !== 'B1' && currentFloor !== 'B2') || !canShareBed()) return;

    const slot = isAdminUser() ? 0 : 1;
    player.pendingSpot = null;
    cameraPan.followPlayer = true;

    if (isInB1BedPose(player.pose)) {
      const dest = getBedSlotCoords(slot, nextPose);
      player.u = dest.u; player.v = dest.v;
      player.targetU = dest.u; player.targetV = dest.v;
      player.pose = nextPose;
      player.facing = -1;
      player.isMoving = false;
      if (slot === 1) extraPillowOnBed = true;
      window.CabinUI.showToast(nextPose === 'bed_read' ? '靠在床头翻开书本静静阅读 📖' : '盖好格子被安心入睡 💤');
      return;
    }

    cancelBedSeq();
    chestManualOpen = false;
    if (currentFloor === 'B1' && slot === 1 && !extraPillowOnBed) {
      const needWp = isSegmentBlocked(player.u, player.v, CHEST_STAND.u, CHEST_STAND.v, 'B1');
      bedSeq = {
        active: true,
        phase: 'walk_to_chest',
        targetPose: nextPose,
        slot: 1,
        waypoint: needWp ? { u: 0.485, v: 0.625 } : null,
        startTs: performance.now()
      };
      player.targetU = bedSeq.waypoint ? bedSeq.waypoint.u : CHEST_STAND.u;
      player.targetV = bedSeq.waypoint ? bedSeq.waypoint.v : CHEST_STAND.v;
      player.activeSpot = null;
      window.CabinUI.showToast('先从床尾箱拿出备用枕头 🛏');
    } else {
      const needWp = isSegmentBlocked(player.u, player.v, BED_APPROACH.u, BED_APPROACH.v, currentFloor);
      bedSeq = {
        active: true,
        phase: 'walk_to_bed',
        targetPose: nextPose,
        slot,
        waypoint: needWp ? { u: 0.485, v: 0.625 } : null,
        startTs: performance.now()
      };
      player.targetU = bedSeq.waypoint ? bedSeq.waypoint.u : BED_APPROACH.u;
      player.targetV = bedSeq.waypoint ? bedSeq.waypoint.v : BED_APPROACH.v;
      player.activeSpot = null;
    }
  }

  function leaveBedAction() {
    closeBedPopover();
    leaveSpecialPoseIfNeeded();
  }

  function clampPan(val) {
    return Math.max(-cameraPan.maxPan, Math.min(cameraPan.maxPan, val));
  }

  function isPointInVase(sx, sy) {
    if (currentFloor !== '1F') return false;
    const effScale = isMobilePan ? Math.max(stageScale, 0.85) : stageScale;
    const rx = SECRET_VASE.rx * effScale;
    const ry = SECRET_VASE.ry * effScale;
    const dx = (sx - SECRET_VASE.u * stageW) / rx;
    const dy = (sy - SECRET_VASE.v * stageH) / ry;
    return (dx * dx + dy * dy) <= 1;
  }

  function resizeStage() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (vw < 10 || vh < 10) {
      requestAnimationFrame(resizeStage);
      return;
    }
    const imgRatio = 1376 / 768;
    isMobilePan = vw < 768 && (vw / Math.max(1, vh)) < 1.15;
    if (isMobilePan) {
      const targetH = Math.min(Math.max(vh * 0.64, 420), 540);
      stageW = Math.max(vw * 1.48, targetH * imgRatio);
      stageH = stageW / imgRatio;
      cameraPan.maxPan = Math.max(0, (stageW - vw) * 0.5 + 14);
      cameraPan.x = clampPan(cameraPan.x);
      cameraPan.targetX = clampPan(cameraPan.targetX);
    } else {
      if (vw / Math.max(1, vh) > imgRatio) {
        stageH = Math.min(vh * 0.96, 820);
        stageW = stageH * imgRatio;
      } else {
        stageW = Math.min(vw * 0.98, 1360);
        stageH = stageW / imgRatio;
      }
      cameraPan.maxPan = 0;
      cameraPan.x = 0;
      cameraPan.targetX = 0;
    }
    stageScale = stageW / 1100;
    stageEl.style.width = `${Math.round(stageW)}px`;
    stageEl.style.height = `${Math.round(stageH)}px`;

    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(stageW * dpr);
    canvas.height = Math.round(stageH * dpr);
    syncPosterTransform();
  }
  window.addEventListener('resize', resizeStage);
  resizeStage();

  function handleVaseTap() {
    clearTimeout(vaseClickResetTimer);
    vaseClickCount += 1;
    vasePulseUntil = performance.now() + 420;
    if (vaseClickCount < 3) {
      vaseClickResetTimer = setTimeout(() => { vaseClickCount = 0; }, 5000);
      return;
    }
    vaseClickCount = 0;
    triggerBedsideVaseMechanism();
  }

  function triggerBedsideVaseMechanism() {
    if (currentFloor !== '1F') return;
    if (player.pose === 'sleep') leaveSpecialPoseIfNeeded();
    trapdoorOpen = !trapdoorOpen;
    player.activeSpot = null;
    player.pendingSpot = null;
    lastLabelSig = '';

    stageEl.classList.remove('is-rumbling');
    void stageEl.offsetWidth;
    stageEl.classList.add('is-rumbling');
    trapdoorEl.style.opacity = trapdoorOpen ? '1' : '0';

    window.CabinUI.showToast(trapdoorOpen
      ? 'A hidden mechanism clicked... The bed folded away!'
      : 'The secret passage sealed back under the bed.');
  }

  function ensureB1AssetsLoaded() {
    if (!b1LazyLoaded) {
      b1LazyLoaded = true;
      const loadFn = window.CabinAvatar && window.CabinAvatar.loadAssetImage;
      [
        { el: baseB1El, name: 'b1-warm-base.webp' },
        { el: bathB1El, name: 'b1-bath-base.webp' }
      ].forEach(({ el, name }) => {
        if (!el) return;
        if (loadFn) {
          loadFn(name).then((loadedImg) => {
            if (loadedImg && el.src !== loadedImg.src) el.src = loadedImg.src;
          });
        } else {
          const ds = el.getAttribute('data-src');
          if (ds) el.src = ds;
        }
      });
    }
    if (!b1PropsLoaded) {
      b1PropsLoaded = true;
      ensureFgPropsLoaded('B1');
      ensureFgPropsLoaded('B1_BATH');
      const loadFn = window.CabinAvatar && window.CabinAvatar.loadAssetImage;
      if (loadFn) {
        loadFn('avatar-bed-read.webp');
        loadFn('avatar-bed-female.webp');
      }
    }
    if (window.CabinAvatar && typeof window.CabinAvatar.ensureCoreAtlases === 'function') {
      const cfg = window.CabinUI && typeof window.CabinUI.getVisitorAvatarConfig === 'function'
        ? window.CabinUI.getVisitorAvatarConfig()
        : { gender: 'girl' };
      window.CabinAvatar.ensureCoreAtlases(cfg.gender || 'girl');
    }
  }

  function ensureB2AssetsLoaded() {
    ensureB1AssetsLoaded();
    if (!b2LazyLoaded && baseB2El) {
      b2LazyLoaded = true;
      const loadFn = window.CabinAvatar && window.CabinAvatar.loadAssetImage;
      if (loadFn) {
        loadFn('b2-suite-base.webp').then((im) => {
          baseB2El.src = (im && im.src) || `${window.CabinAvatar.getAssetsBase()}/b2-suite-base.webp`;
        });
      }
    }
  }

  function switchFloor(targetFloor, onArrived = null) {
    if (targetFloor === currentFloor) {
      if (typeof onArrived === 'function') onArrived();
      return;
    }
    if (targetFloor === 'B2' && !canEnterB2()) return;
    if (targetFloor === 'B1' || targetFloor === 'B1_BATH') ensureB1AssetsLoaded();
    if (targetFloor === 'B2') ensureB2AssetsLoaded();

    const prevFloor = currentFloor;
    floorFadeEl.classList.add('is-dark');
    setTimeout(() => {
      currentFloor = targetFloor;
      vaseClickCount = 0;
      clearTimeout(vaseClickResetTimer);
      hoveredSpot = null;
      hoveringVase = false;
      hoveredChest = false;
      closeBedPopover();
      cancelBedSeq();
      extraPillowOnBed = false;
      chestManualOpen = false;
      player.activeSpot = null;
      player.pendingSpot = null;
      player.isMoving = false;
      player.pose = 'idle';
      cameraPan.followPlayer = true;
      lastLabelSig = '';
      lastMobileBarSig = '';
      lastRudySig = '';

      const is1F = currentFloor === '1F';
      const isB1Main = currentFloor === 'B1';
      const isBath = currentFloor === 'B1_BATH';
      const isB2 = currentFloor === 'B2';
      const isAnyB1 = !is1F;

      base1fEl.style.opacity = is1F ? '1' : '0';
      trapdoorEl.style.opacity = (is1F && trapdoorOpen) ? '1' : '0';
      glass1fEl.style.opacity = is1F ? '1' : '0';
      stickyHostEl.style.display = is1F ? '' : 'none';

      baseB1El.style.opacity = isB1Main ? '1' : '0';
      if (bathB1El) bathB1El.style.opacity = isBath ? '1' : '0';
      if (baseB2El) baseB2El.style.opacity = isB2 ? '1' : '0';
      floorBadgeEl.style.display = isAnyB1 ? 'inline-flex' : 'none';
      if (floorLabelEl) floorLabelEl.textContent = isB2 ? 'B2 · ↑ B1' : (isBath ? 'BATH · ↑ 1F' : 'B1 · ↑ 1F');
      document.body.classList.toggle('is-floor-b1', isAnyB1);
      syncPosterTransform();

      if (isB1Main) {
        if (prevFloor === 'B1_BATH') {
          player.u = 0.328; player.v = 0.525;
          player.targetU = 0.328; player.targetV = 0.525;
          player.facing = 1;
        } else if (prevFloor === 'B2') {
          player.u = BED_APPROACH.u; player.v = BED_APPROACH.v;
          player.targetU = BED_APPROACH.u; player.targetV = BED_APPROACH.v;
          player.facing = -1;
        } else {
          player.u = 0.620; player.v = 0.545;
          player.targetU = 0.620; player.targetV = 0.545;
          player.facing = -1;
          if (window.CabinUI && typeof window.CabinUI.onEnterBasement === 'function') {
            window.CabinUI.onEnterBasement('B1', { from1F: prevFloor === '1F' });
          }
          window.CabinUI.showToast('Welcome to Sector B1 · Secret Loft ✦');
        }
        if (isAdminUser() && window.CabinUI && typeof window.CabinUI.scheduleAuthorStatusSync === 'function') {
          window.CabinUI.scheduleAuthorStatusSync('idle', 'B1');
        }
      } else if (isB2) {
        player.u = BED_APPROACH.u; player.v = BED_APPROACH.v;
        player.targetU = BED_APPROACH.u; player.targetV = BED_APPROACH.v;
        player.facing = -1;
        extraPillowOnBed = true;
        if (window.CabinUI && typeof window.CabinUI.onEnterBasement === 'function') {
          window.CabinUI.onEnterBasement('B2', { from1F: false });
        }
        if (isAdminUser() && window.CabinUI && typeof window.CabinUI.scheduleAuthorStatusSync === 'function') {
          window.CabinUI.scheduleAuthorStatusSync('idle', 'B1');
        }
      } else if (isBath) {
        player.u = 0.232; player.v = 0.665;
        player.targetU = 0.232; player.targetV = 0.665;
        player.facing = 1;
        window.CabinUI.showToast('B1 Private Bathroom · Built-in Sky Lift & Moonlit Window ☾');
        if (isAdminUser() && window.CabinUI && typeof window.CabinUI.scheduleAuthorStatusSync === 'function') {
          window.CabinUI.scheduleAuthorStatusSync('idle', 'B1_BATH');
        }
      } else {
        trapdoorOpen = false;
        trapdoorEl.style.opacity = '0';
        remotePlayers.clear();
        remotePillEls.clear();
        rudyNpcPillEl = null;
        lastRemoteLabelSig = '';
        if (remotePlayersHostEl) remotePlayersHostEl.innerHTML = '';
        if (rudyNpcHostEl) rudyNpcHostEl.innerHTML = '';
        player.u = 0.56; player.v = 0.58;
        player.targetU = 0.56; player.targetV = 0.58;
        player.facing = -1;
        if (window.CabinUI && typeof window.CabinUI.onLeaveBasement === 'function') {
          window.CabinUI.onLeaveBasement();
        }
      }

      if (typeof onArrived === 'function') onArrived();
      setTimeout(() => floorFadeEl.classList.remove('is-dark'), 80);
    }, 340);
  }

  const DESKTOP_HOVER_LABELS = {
    desk: '书桌 · 笔记',
    photos: '相册 · 动态',
    vinyl: '唱片机 · 音乐',
    window: '星空窗 · 关于',
    bed: '小床 · 小憩',
    guestbook: '玻璃墙 · 留言',
    trapdoor: '密道 ↓ B1',
    bathroom_door: '浴室',
    hvac: '通风控制',
    monitor: '控制台',
    b1_bed: '双人床',
    stairs_up: '↑ 返回 1F',
    b1_poster: '墙面挂画',
    vault: '黑胶柜',
    bath_exit: '← 回 B1',
    shower: '淋浴',
    lightwell: '天井',
    mirror: '镜台',
    toilet: '洗手间',
    bath_elevator: '观星电梯 ✦',
    b2_bed: '双人床',
    b2_desk: '书桌 · 笔记 / 瞬刻',
    b2_window: '星空夜窗',
    b2_balcony: '私密阳台'
  };

  let lastLabelSig = '';
  function syncTopLayerLabels() {
    const isMobileViewport = window.innerWidth <= 767;
    if (isMobileViewport) {
      if (lastLabelSig !== '') {
        lastLabelSig = '';
        labelsHostEl.innerHTML = '';
      }
      return;
    }
    const spots = getActiveSpots();
    const activeSpots = [];
    for (const spot of spots) {
      if (spot.id === 'b1_bed' && bedPopoverOpen) continue;
      if (hoveredSpot && hoveredSpot.id === spot.id) {
        activeSpots.push(spot);
      }
    }
    const sig = currentFloor + '|' + activeSpots.map(s => s.id).join('|');
    if (sig === lastLabelSig) return;
    lastLabelSig = sig;

    labelsHostEl.innerHTML = activeSpots.map((spot) => {
      const shortText = DESKTOP_HOVER_LABELS[spot.id] || spot.label;
      const clU = Math.max(0.08, Math.min(0.92, spot.labelU));
      const clV = Math.max(0.14, Math.min(0.94, spot.labelV));
      return `
      <button type="button" class="spot-label-pill"
        data-spot-id="${spot.id}"
        title="${spot.label}"
        style="left:${(clU * 100).toFixed(2)}%;top:${(clV * 100).toFixed(2)}%;">
        <span class="spot-label-name">${shortText}</span>
      </button>
    `;
    }).join('');

    labelsHostEl.querySelectorAll('.spot-label-pill').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (performance.now() - lastPanDragAt < 140) return;
        btn.blur();
        const id = btn.getAttribute('data-spot-id');
        const spot = getActiveSpots().find(s => s.id === id);
        if (spot && spot.openModal) spot.openModal();
      });
    });
  }

  let lastMobileBarSig = '';
  const MOBILE_QUICK_ITEMS_1F = [
    { id: 'desk', label: 'Desk' },
    { id: 'photos', label: 'Moments' },
    { id: 'vinyl', label: 'Vinyl' },
    { id: 'window', label: 'Window' },
    { id: 'guestbook', label: 'Wall' }
  ];
  const MOBILE_QUICK_ITEMS_B1 = [
    { id: 'b1_bed', label: 'Bed' },
    { id: 'bathroom_door', label: 'Bath' },
    { id: 'monitor', label: 'Console' },
    { id: 'vault', label: 'Vinyl' },
    { id: 'b1_poster', label: 'Poster' },
    { id: 'hvac', label: 'Air' },
    { id: 'stairs_up', label: '↑ 1F' }
  ];
  const MOBILE_QUICK_ITEMS_BATH = [
    { id: 'shower', label: 'Shower' },
    { id: 'mirror', label: 'Mirror' },
    { id: 'toilet', label: 'Toilet' },
    { id: 'lightwell', label: 'Sky' },
    { id: 'bath_exit', label: '← B1' }
  ];
  const MOBILE_QUICK_ITEMS_B2 = [
    { id: 'b2_bed', label: 'Bed' },
    { id: 'b2_desk', label: 'Desk' },
    { id: 'b2_balcony', label: 'Balcony' },
    { id: 'b2_window', label: 'Window' },
    { id: 'b2_to_b1', label: '↑ B1' }
  ];

  function syncMobileSpotBar() {
    if (!mobileBarEl) return;
    const activeId = (player.pendingSpot && player.pendingSpot.id) || (player.activeSpot && player.activeSpot.id) || '';
    const canSky = currentFloor === 'B1_BATH' && canUseSkyElevator();
    const sig = `${currentFloor}|${activeId}|${canSky ? 1 : 0}`;
    if (sig === lastMobileBarSig) return;
    lastMobileBarSig = sig;
    let items = currentFloor === 'B1'
      ? MOBILE_QUICK_ITEMS_B1
      : (currentFloor === 'B1_BATH' ? MOBILE_QUICK_ITEMS_BATH : (currentFloor === 'B2' ? MOBILE_QUICK_ITEMS_B2 : MOBILE_QUICK_ITEMS_1F));
    if (canSky) {
      items = [{ id: 'bath_elevator', label: 'RF ✦' }, ...items];
    }
    mobileBarEl.innerHTML = items.map(it => `
      <button type="button" class="mobile-spot-chip ${activeId === it.id ? 'is-active' : ''}" data-spot-id="${it.id}">
        ${it.label}
      </button>
    `).join('');
    mobileBarEl.querySelectorAll('.mobile-spot-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        btn.blur();
        focusSpot(btn.getAttribute('data-spot-id'));
      });
    });
  }

  function startDoorTransition(fromRoom, toRoom) {
    if (doorAnimState.active || currentFloor !== fromRoom) return;
    doorAnimState = { active: true, room: fromRoom, phase: 0, targetFloor: toRoom, startTs: performance.now(), dur: 430 };
    setTimeout(() => {
      doorAnimState.active = false;
      doorAnimState.phase = 0;
      if (currentFloor === fromRoom) switchFloor(toRoom);
    }, 410);
  }

  function focusSpot(spotId) {
    if (spotId === 'b2_to_b1' && currentFloor === 'B2') {
      if (isInB1BedPose(player.pose)) startBedElevator('up', false);
      else switchFloor('B1');
      return;
    }
    const spot = getActiveSpots().find(s => s.id === spotId);
    if (!spot) return;
    closeBedPopover();
    cameraPan.followPlayer = true;
    if ((spot.id === 'b1_bed' || spot.id === 'b2_bed') && canShareBed() && spot.openModal) {
      spot.openModal();
      return;
    }
    if (player.activeSpot && player.activeSpot.id === spot.id && !player.isMoving && spot.openModal) {
      spot.openModal();
      return;
    }
    leaveSpecialPoseIfNeeded();
    player.targetU = spot.standU;
    player.targetV = spot.standV;
    player.pendingSpot = spot;
    if (spot.id === 'stairs_up') switchFloor('1F');
    else if (spot.id === 'bathroom_door') startDoorTransition('B1', 'B1_BATH');
    else if (spot.id === 'bath_exit') startDoorTransition('B1_BATH', 'B1');
  }

  function drawWindowEffects1F(now, dt) {
    const st = window.CabinUI.getState();
    const activeWeather = cabinEnv.weather !== 'clear'
      ? cabinEnv.weather
      : (st.ambientMode === 'rain' ? 'rain' : 'clear');

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0.545 * stageW, 0.085 * stageH);
    ctx.lineTo(0.875 * stageW, 0.280 * stageH);
    ctx.lineTo(0.875 * stageW, 0.445 * stageH);
    ctx.lineTo(0.570 * stageW, 0.275 * stageH);
    ctx.closePath();
    ctx.clip();

    for (let i = 0; i < 12; i++) {
      const sx = (0.57 + ((i * 37) % 100) / 100 * 0.29) * stageW;
      const sy = (0.14 + ((i * 53) % 100) / 100 * 0.25) * stageH;
      const tw = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(now * 0.0024 + i * 1.7), 2);
      ctx.fillStyle = `rgba(255, 244, 214, ${(tw * 0.72).toFixed(2)})`;
      const s = (i % 3 === 0 ? 2.4 : 1.6) * stageScale;
      ctx.fillRect(sx, sy, s, s);
    }

    const meteorCooldown = activeWeather === 'meteor' ? 950 : 6500;
    if (!meteor && now > nextMeteorAt) {
      meteor = { start: now, dur: activeWeather === 'meteor' ? 680 : 850, u0: 0.60 + Math.random() * 0.18, v0: 0.12 + Math.random() * 0.08 };
      nextMeteorAt = now + meteorCooldown + Math.random() * (activeWeather === 'meteor' ? 750 : 5000);
    }
    if (meteor) {
      const t = (now - meteor.start) / meteor.dur;
      if (t >= 1) meteor = null;
      else {
        const x0 = (meteor.u0 + t * 0.15) * stageW, y0 = (meteor.v0 + t * 0.09) * stageH;
        const x1 = (meteor.u0 + Math.max(0, t - 0.24) * 0.15) * stageW, y1 = (meteor.v0 + Math.max(0, t - 0.24) * 0.09) * stageH;
        ctx.strokeStyle = `rgba(255, 245, 210, ${(0.9 * Math.sin(t * Math.PI)).toFixed(2)})`;
        ctx.lineWidth = (activeWeather === 'meteor' ? 2.1 : 1.6) * stageScale;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
    }

    if (activeWeather === 'rain') {
      ctx.strokeStyle = 'rgba(175, 218, 255, 0.5)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (const r of rainDrops) {
        r.y = (r.y + dt * 0.9 * r.sp) % 1;
        const rx = (0.55 + r.x * 0.33) * stageW, ry = (0.10 + r.y * 0.34) * stageH;
        ctx.moveTo(rx, ry); ctx.lineTo(rx - 3, ry + 11);
      }
      ctx.stroke();
    } else if (activeWeather === 'snow') {
      ctx.fillStyle = 'rgba(240, 249, 255, 0.78)';
      for (const sf of snowFlakes) {
        sf.y = (sf.y + dt * sf.sp) % 1;
        const sx = (0.55 + ((sf.x + Math.sin(now * 0.001 + sf.ph) * 0.025 + 1) % 1) * 0.33) * stageW;
        const sy = (0.09 + sf.y * 0.35) * stageH;
        ctx.beginPath();
        ctx.arc(sx, sy, sf.r * stageScale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawAmbientLife(now, dt) {
    if (currentFloor === '1F') {
      const st = window.CabinUI.getState();
      const bulbs = [[0.290, 0.228], [0.312, 0.225], [0.335, 0.212], [0.354, 0.194], [0.372, 0.175]];
      const bSz = 22 * stageScale;
      for (let i = 0; i < bulbs.length; i++) {
        ctx.globalAlpha = 0.42 + 0.38 * Math.sin(now * 0.0032 + i * 1.4);
        ctx.drawImage(GLOW_GOLD, bulbs[i][0] * stageW - bSz * 0.5, bulbs[i][1] * stageH - bSz * 0.5, bSz, bSz);
      }
      ctx.globalAlpha = 1;

      if (hoveringVase || now < vasePulseUntil) {
        const vx = SECRET_VASE.u * stageW, vy = SECRET_VASE.v * stageH;
        const pulsed = now < vasePulseUntil;
        const vs = (hoveringVase || pulsed ? 46 : 36) * stageScale;
        ctx.globalAlpha = pulsed ? 0.72 : (hoveringVase ? 0.55 : (0.28 + 0.18 * Math.sin(now * 0.008)));
        ctx.drawImage((hoveringVase || pulsed) ? GLOW_CYAN : GLOW_GOLD, vx - vs * 0.5, vy - vs * 0.5, vs, vs);
        ctx.globalAlpha = 1;
      }

      const showMusic = st.isPlaying || player.pose === 'music';
      if (showMusic) {
        const vx = 0.451 * stageW, vy = 0.305 * stageH, vSz = 124 * stageScale;
        ctx.globalAlpha = 0.52 + 0.26 * Math.sin(now * 0.005);
        ctx.drawImage(GLOW_AMBER, vx - vSz * 0.5, vy - vSz * 0.5, vSz, vSz);
        ctx.globalAlpha = 1;
        if (st.isPlaying) {
          ctx.save(); ctx.translate(vx, vy); ctx.scale(1, 0.56); ctx.rotate((now * 0.004) % (Math.PI * 2));
          ctx.strokeStyle = 'rgba(255, 232, 178, 0.62)'; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(0, 0, 12 * stageScale, 0, 1.3); ctx.stroke();
          ctx.restore();
        }
        if (Math.random() < dt * 1.6 && musicNotes.length < 5) {
          musicNotes.push({ u: 0.448 + (Math.random() - 0.5) * 0.025, v: 0.285, sym: Math.random() > 0.5 ? '♪' : '♫', born: now });
        }
      }
      if (musicNotes.length > 0) {
        ctx.font = `${Math.round(13 * stageScale)}px Georgia, serif`;
        ctx.textAlign = 'center';
        for (let i = musicNotes.length - 1; i >= 0; i--) {
          const mn = musicNotes[i], age = (now - mn.born) / 2500;
          if (age >= 1) { musicNotes.splice(i, 1); continue; }
          ctx.fillStyle = `rgba(245, 224, 165, ${(Math.sin(age * Math.PI) * 0.85).toFixed(2)})`;
          ctx.fillText(mn.sym, (mn.u + Math.sin(age * 5) * 0.008) * stageW, (mn.v - age * 0.08) * stageH);
        }
      }
    } else if (currentFloor === 'B1') {
      const mx = 0.476 * stageW, my = 0.280 * stageH, mSz = 160 * stageScale;
      ctx.globalAlpha = 0.24 + 0.12 * Math.sin(now * 0.003);
      ctx.drawImage(GLOW_CYAN, mx - mSz * 0.5, my - mSz * 0.5, mSz, mSz);
      ctx.globalAlpha = 1;

      const b1Playing = Boolean(window.CabinUI.isB1AudioPlaying && window.CabinUI.isB1AudioPlaying());
      if (b1Playing || player.pose === 'music') {
        const vx = 0.803 * stageW, vy = 0.495 * stageH, vSz = 96 * stageScale;
        ctx.globalAlpha = 0.45 + 0.22 * Math.sin(now * 0.005);
        ctx.drawImage(GLOW_AMBER, vx - vSz * 0.5, vy - vSz * 0.5, vSz, vSz);
        ctx.globalAlpha = 1;
        if (Math.random() < dt * 1.4 && musicNotes.length < 5) {
          musicNotes.push({ u: 0.803 + (Math.random() - 0.5) * 0.022, v: 0.48, sym: Math.random() > 0.5 ? '♪' : '♫', born: now });
        }
      }
      if (musicNotes.length > 0) {
        ctx.font = `${Math.round(13 * stageScale)}px Georgia, serif`;
        ctx.textAlign = 'center';
        for (let i = musicNotes.length - 1; i >= 0; i--) {
          const mn = musicNotes[i], age = (now - mn.born) / 2500;
          if (age >= 1) { musicNotes.splice(i, 1); continue; }
          ctx.fillStyle = `rgba(245, 224, 165, ${(Math.sin(age * Math.PI) * 0.85).toFixed(2)})`;
          ctx.fillText(mn.sym, (mn.u + Math.sin(age * 5) * 0.008) * stageW, (mn.v - age * 0.08) * stageH);
        }
      }

      // HVAC Fresh-Air Vent Gentle Breeze Lines
      if (cabinEnv.hvac !== 'off') {
        const col = cabinEnv.hvac === 'forest' ? '110, 231, 183' : (cabinEnv.hvac === 'warm' ? '251, 191, 36' : '125, 211, 252');
        ctx.lineWidth = 1.2 * stageScale;
        for (let i = 0; i < 3; i++) {
          const ph = ((now * 0.0009 + i * 0.33) % 1);
          ctx.strokeStyle = `rgba(${col}, ${(Math.sin(ph * Math.PI) * 0.55).toFixed(2)})`;
          ctx.beginPath();
          const x0 = (0.388 + i * 0.015) * stageW;
          const y0 = (0.205 + ph * 0.042) * stageH;
          ctx.moveTo(x0, y0);
          ctx.lineTo(x0 - 4 * stageScale, y0 + 10 * stageScale);
          ctx.stroke();
        }
      }
    } else if (currentFloor === 'B1_BATH') {
      // Sunken Moonlit Lightwell Courtyard Window Weather Sync
      const st = window.CabinUI.getState();
      const activeWeather = cabinEnv.weather !== 'clear'
        ? cabinEnv.weather
        : (st.ambientMode === 'rain' ? 'rain' : 'clear');
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0.578 * stageW, 0.070 * stageH);
      ctx.lineTo(0.698 * stageW, 0.070 * stageH);
      ctx.lineTo(0.698 * stageW, 0.510 * stageH);
      ctx.lineTo(0.578 * stageW, 0.455 * stageH);
      ctx.closePath();
      ctx.clip();

      for (let i = 0; i < 6; i++) {
        const sx = (0.59 + ((i * 29) % 100) / 100 * 0.09) * stageW;
        const sy = (0.10 + ((i * 41) % 100) / 100 * 0.25) * stageH;
        const tw = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(now * 0.0022 + i * 1.9), 2);
        ctx.fillStyle = `rgba(226, 240, 255, ${(tw * 0.55).toFixed(2)})`;
        ctx.fillRect(sx, sy, 1.8 * stageScale, 1.8 * stageScale);
      }
      if (activeWeather === 'rain') {
        ctx.strokeStyle = 'rgba(175, 218, 255, 0.52)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (const r of rainDrops) {
          r.y = (r.y + dt * 0.9 * r.sp) % 1;
          const rx = (0.58 + r.x * 0.12) * stageW, ry = (0.07 + r.y * 0.42) * stageH;
          ctx.moveTo(rx, ry); ctx.lineTo(rx - 2, ry + 11);
        }
        ctx.stroke();
      } else if (activeWeather === 'snow') {
        ctx.fillStyle = 'rgba(240, 249, 255, 0.8)';
        for (const sf of snowFlakes) {
          sf.y = (sf.y + dt * sf.sp) % 1;
          const sx = (0.58 + ((sf.x + Math.sin(now * 0.001 + sf.ph) * 0.02 + 1) % 1) * 0.12) * stageW;
          const sy = (0.07 + sf.y * 0.42) * stageH;
          ctx.beginPath(); ctx.arc(sx, sy, sf.r * stageScale, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    }

    for (const dm of dustMotes) {
      dm.v -= dm.sp * dt;
      if (dm.v < 0.18) { dm.v = 0.78; dm.u = 0.22 + Math.random() * 0.62; }
      const dx = (dm.u + Math.sin(now * 0.0008 + dm.phase) * 0.008) * stageW;
      const dy = dm.v * stageH;
      const da = 0.15 + 0.15 * Math.sin(now * 0.0018 + dm.phase);
      let moteRgb = '255, 238, 198';
      if (currentFloor !== '1F') {
        moteRgb = cabinEnv.hvac === 'forest' ? '167, 243, 208' : (cabinEnv.hvac === 'warm' ? '253, 224, 155' : '165, 228, 255');
      }
      ctx.fillStyle = `rgba(${moteRgb}, ${da.toFixed(2)})`;
      const ds = dm.r * stageScale * 1.5;
      ctx.fillRect(dx, dy, ds, ds);
    }
  }

  const RUDY_NPC_AVATAR = { name: 'Rudy', gender: 'boy', skin: 2, hair: 0, hat: 0, glasses: 1, top: 0, bot: 0, shoe: 1 };

  function getLocalAvatarCfg() {
    if (window.CabinUI && typeof window.CabinUI.getVisitorAvatarConfig === 'function') {
      return window.CabinUI.getVisitorAvatarConfig();
    }
    return { name: 'Visitor', gender: 'girl', skin: 2, hair: 0, hat: 0, glasses: 0, top: 0, bot: 0, shoe: 1 };
  }

  function getRudyNpcPosition() {
    if (isAdminUser() || currentFloor === '1F') return null;
    const st = window.CabinUI && typeof window.CabinUI.getRudyStatus === 'function'
      ? window.CabinUI.getRudyStatus()
      : null;
    if (!st || st.room !== currentFloor) return null;
    const mapB1 = {
      desk: { u: 0.478, v: 0.450, pose: 'desk', facing: -1 },
      sleep: { u: BED_SLOTS[0].sleep.u, v: BED_SLOTS[0].sleep.v, pose: 'sleep', facing: -1 },
      bed_read: { u: BED_SLOTS[0].bed_read.u, v: BED_SLOTS[0].bed_read.v, pose: 'bed_read', facing: -1 },
      music: { u: 0.725, v: 0.575, pose: 'music', facing: -1 },
      idle: { u: 0.560, v: 0.590, pose: 'idle', facing: -1 }
    };
    const mapBath = {
      shower: { u: 0.488, v: 0.495, pose: 'shower', facing: 1 },
      toilet: { u: 0.648, v: 0.840, pose: 'toilet', facing: -1 },
      mirror: { u: 0.752, v: 0.708, pose: 'mirror', facing: 1 },
      idle: { u: 0.505, v: 0.665, pose: 'idle', facing: -1 }
    };
    const tbl = currentFloor === 'B1_BATH' ? mapBath : mapB1;
    return tbl[st.pose] || tbl.idle;
  }

  function drawShowerSteamOverlay(now) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0.398 * stageW, 0.145 * stageH);
    ctx.lineTo(0.496 * stageW, 0.060 * stageH);
    ctx.lineTo(0.564 * stageW, 0.105 * stageH);
    ctx.lineTo(0.564 * stageW, 0.455 * stageH);
    ctx.lineTo(0.474 * stageW, 0.545 * stageH);
    ctx.lineTo(0.398 * stageW, 0.488 * stageH);
    ctx.closePath();
    ctx.fillStyle = 'rgba(215, 228, 244, 0.20)';
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      const ph = (now * 0.00055 + i * 0.17) % 1;
      const sx = (0.43 + (i % 3) * 0.04 + Math.sin(now * 0.002 + i) * 0.012) * stageW;
      const sy = (0.49 - ph * 0.24) * stageH;
      const sr = (16 + ph * 12) * stageScale;
      ctx.fillStyle = `rgba(240, 248, 255, ${(Math.sin(ph * Math.PI) * 0.20).toFixed(2)})`;
      ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawCharacterSprite(now, u, v, pose, facing, isMoving, walkFrame, isNpc = false, avatarCfg = null) {
    let key = 'idle';
    if (isMoving) key = `walk_${walkFrame}`;
    else if (['desk', 'sleep', 'bed_read', 'window', 'music', 'photos', 'shower', 'toilet', 'mirror'].includes(pose)) key = pose;

    const cfg = avatarCfg || (isNpc ? RUDY_NPC_AVATAR : getLocalAvatarCfg());
    const baked = window.CabinAvatar
      ? window.CabinAvatar.getBakedPoseCanvas(cfg, key, currentFloor)
      : null;

    const px = u * stageW;
    const py = v * stageH;
    const depthScale = 0.88 + (v - 0.45) * 0.42;
    let targetH = stageH * 0.214 * depthScale;
    let bob = Math.sin(now * 0.003 + (isNpc ? 1.4 : 0)) * 1.0;
    let sway = 0;
    let anchorYRatio = 0.957;

    if (isMoving) {
      bob = (walkFrame === 1 || walkFrame === 3) ? -3.4 * stageScale : 0;
    } else if (pose === 'music') {
      sway = Math.sin(now * 0.0045) * 0.04;
      bob = Math.abs(Math.sin(now * 0.0045)) * -2.2 * stageScale;
    } else if (pose === 'sleep') {
      targetH = stageH * (currentFloor === '1F' ? 0.158 : 0.145);
      anchorYRatio = 0.455;
      bob = Math.sin(now * 0.0018) * 1.0;
    } else if (pose === 'bed_read') {
      targetH = stageH * 0.186;
      anchorYRatio = 0.50;
      bob = Math.sin(now * 0.0022) * 0.6;
    } else if (pose === 'desk') {
      targetH = stageH * (currentFloor !== '1F' ? 0.210 : 0.195);
      anchorYRatio = 0.880;
      bob = Math.sin(now * 0.005) * 0.7;
    } else if (pose === 'shower') {
      targetH = stageH * 0.208;
      anchorYRatio = 0.957;
      bob = Math.sin(now * 0.004) * 1.2;
    } else if (pose === 'toilet') {
      targetH = stageH * 0.214;
      anchorYRatio = 0.805;
      bob = Math.sin(now * 0.0022) * 0.5;
    } else if (pose === 'mirror') {
      targetH = stageH * 0.220 * depthScale;
      anchorYRatio = 0.957;
      bob = Math.sin(now * 0.0038) * 1.0;
    }

    if (!['sleep', 'bed_read', 'desk', 'toilet'].includes(pose)) {
      const sw = 44 * stageScale * depthScale;
      ctx.drawImage(GLOW_SHADOW, px - sw * 0.5, py - sw * 0.20, sw, sw * 0.40);
    }

    if (baked && baked.width > 0 && baked.height > 0) {
      const drawW = targetH * (baked.width / baked.height);
      ctx.save();
      ctx.translate(px, py + bob);
      if (sway) ctx.rotate(sway);

      // New 2.9-head Boy/Girl sprites face 3/4 RIGHT naturally (except toilet/shower/sleep/bed_read)
      let flipX = false;
      if (pose === 'sleep' || pose === 'bed_read' || pose === 'toilet' || pose === 'shower') {
        flipX = false; // Already oriented correctly per room geometry
      } else {
        flipX = facing < 0;
      }
      if (flipX) ctx.scale(-1, 1);

      const anchorY = -targetH * anchorYRatio;
      ctx.drawImage(baked, -drawW * 0.5, anchorY, drawW, targetH);
      ctx.restore();
    }

    if (pose === 'sleep') {
      const zPhase = ((now * 0.0012) + (isNpc ? 0.35 : 0)) % 1;
      ctx.fillStyle = `rgba(228, 212, 167, ${(Math.sin(zPhase * Math.PI) * 0.9).toFixed(2)})`;
      ctx.font = `italic ${Math.round(14 * stageScale)}px "Newsreader", Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText('z Z', px + 14 * stageScale, py - targetH * 0.65 - zPhase * 18 * stageScale);
    }
  }

  let lastRudySig = '';
  const RUDY_BADGE_LABELS = {
    desk: 'Rudy 💻',
    sleep: 'Rudy zZ',
    bed_read: 'Rudy 📖',
    shower: 'Rudy 🚿',
    toilet: 'Rudy 📱',
    mirror: 'Rudy ✨',
    music: 'Rudy ♪',
    idle: 'Rudy'
  };
  const RUDY_FULL_TITLES = {
    desk: 'Rudy · Working 💻',
    sleep: 'Rudy · Sleeping 💤',
    bed_read: 'Rudy · Reading 📖',
    shower: 'Rudy · Showering 🚿',
    toilet: 'Rudy · Restroom 📱',
    mirror: 'Rudy · Getting Ready ✨',
    music: 'Rudy · Listening ♪',
    idle: 'Rudy · Online ✦'
  };

  function syncRudyNpcLabel(rudyPos) {
    if (!rudyNpcHostEl) return;
    const st = rudyPos && window.CabinUI && typeof window.CabinUI.getRudyStatus === 'function'
      ? window.CabinUI.getRudyStatus()
      : null;
    if (!rudyPos || !st) {
      if (rudyNpcPillEl || lastRudySig !== '') {
        lastRudySig = '';
        rudyNpcPillEl = null;
        rudyNpcHostEl.innerHTML = '';
      }
      return;
    }
    const text = RUDY_BADGE_LABELS[rudyPos.pose] || 'Rudy';
    const fullTitle = RUDY_FULL_TITLES[rudyPos.pose] || 'Rudy · Online';
    const vOffset = (rudyPos.pose === 'sleep' || rudyPos.pose === 'bed_read') ? 0.110 : 0.128;
    const leftPct = (rudyPos.u * 100).toFixed(2) + '%';
    const topPct = ((rudyPos.v - vOffset) * 100).toFixed(2) + '%';
    const sig = `${currentFloor}|${leftPct}|${topPct}|${text}`;
    if (sig === lastRudySig && rudyNpcPillEl) return;
    lastRudySig = sig;

    if (!rudyNpcPillEl) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rudy-npc-pill';
      btn.innerHTML = '<span class="rudy-npc-dot"></span><span class="rudy-npc-txt"></span>';
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        btn.blur();
        if (window.CabinUI && typeof window.CabinUI.openRudyInteractModal === 'function') {
          window.CabinUI.openRudyInteractModal();
        }
      });
      rudyNpcHostEl.innerHTML = '';
      rudyNpcHostEl.appendChild(btn);
      rudyNpcPillEl = btn;
    }
    const txtSpan = rudyNpcPillEl.querySelector('.rudy-npc-txt');
    if (txtSpan && txtSpan.textContent !== text) txtSpan.textContent = text;
    if (rudyNpcPillEl.title !== fullTitle) rudyNpcPillEl.title = fullTitle;
    if (rudyNpcPillEl.style.left !== leftPct) rudyNpcPillEl.style.left = leftPct;
    if (rudyNpcPillEl.style.top !== topPct) rudyNpcPillEl.style.top = topPct;
  }

  function getVisibleRemotePlayers(now) {
    if (currentFloor === '1F') return [];
    const list = [];
    for (const [sid, p] of remotePlayers.entries()) {
      if (now - p.lastSeen > 45000) {
        remotePlayers.delete(sid);
        continue;
      }
      if (p.floor === currentFloor) list.push(p);
    }
    return list;
  }

  function syncRemotePlayerLabels(remotes, now) {
    if (!remotePlayersHostEl) return;
    if (!remotes.length) {
      if (remotePillEls.size > 0 || lastRemoteLabelSig !== '') {
        lastRemoteLabelSig = '';
        remotePillEls.clear();
        remotePlayersHostEl.innerHTML = '';
      }
      return;
    }
    const activeSids = new Set();
    for (const p of remotes) {
      activeSids.add(p.sid);
      let btn = remotePillEls.get(p.sid);
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-sid', p.sid);
        btn.innerHTML = '<span class="rp-icon"></span><span class="rp-name"></span>';
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          btn.blur();
          const target = remotePlayers.get(p.sid);
          if (target && window.CabinUI && typeof window.CabinUI.sendRealtimeWave === 'function') {
            window.CabinUI.sendRealtimeWave(p.sid, target.label);
          }
        });
        remotePillEls.set(p.sid, btn);
        remotePlayersHostEl.appendChild(btn);
      }

      const icon = p.role === 'admin' ? '✦' : (p.role === 'friend' ? '🔑' : (p.role === 'master' ? '🛡' : '⏱'));
      const wave = p.waveUntil > now ? ' 👋' : '';
      const cls = `remote-player-pill ${p.role === 'admin' ? 'is-admin' : (p.role === 'temp' ? 'is-temp' : '')}`;
      const cleanLabel = String(p.label || 'Guest').replace(/[<>&"']/g, '').slice(0, 12);
      const nameTxt = `${cleanLabel}${wave}`;
      let lu = p.curU, lv = p.curV;
      const inBed = (currentFloor === 'B1' || currentFloor === 'B2') && isInB1BedPose(p.pose);
      if (inBed) {
        const sc = getBedSlotCoords(p.role === 'admin' ? 0 : 1, p.pose);
        lu = sc.u; lv = sc.v;
      }
      const leftPct = (lu * 100).toFixed(2) + '%';
      const topPct = ((lv - (inBed ? 0.110 : 0.128)) * 100).toFixed(2) + '%';

      if (btn.className !== cls) btn.className = cls;
      if (btn._rpIcon !== icon) {
        btn._rpIcon = icon;
        const icEl = btn.querySelector('.rp-icon');
        if (icEl) icEl.textContent = icon;
      }
      if (btn._rpName !== nameTxt) {
        btn._rpName = nameTxt;
        const nmEl = btn.querySelector('.rp-name');
        if (nmEl) nmEl.textContent = nameTxt;
      }
      if (btn.style.left !== leftPct) btn.style.left = leftPct;
      if (btn.style.top !== topPct) btn.style.top = topPct;
    }

    for (const [sid, el] of remotePillEls.entries()) {
      if (!activeSids.has(sid)) {
        remotePillEls.delete(sid);
        if (el.parentNode) el.parentNode.removeChild(el);
      }
    }
  }

  function drawAtlasSprite(atlasImg, rect) {
    if (!atlasImg || !atlasImg.complete || !atlasImg.naturalWidth || !rect) return;
    ctx.drawImage(atlasImg, rect.sx, rect.sy, rect.sw, rect.sh, rect.du * stageW, rect.dv * stageH, rect.dw * stageW, rect.dh * stageH);
  }

  function drawFlyingPillow(atlasImg, rect, t) {
    if (!atlasImg || !atlasImg.complete || !atlasImg.naturalWidth || !rect) return;
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const su = 0.540, sv = 0.770;
    const cu = 0.585, cv = 0.540;
    const eu = rect.du + rect.dw * 0.5, ev = rect.dv + rect.dh * 0.5;
    const omt = 1 - ease;
    const cuU = omt * omt * su + 2 * omt * ease * cu + ease * ease * eu;
    const cuV = omt * omt * sv + 2 * omt * ease * cv + ease * ease * ev;
    const sc = 0.72 + Math.sin(ease * Math.PI) * 0.44 + ease * 0.28;
    const rot = Math.sin(ease * Math.PI) * -0.18;
    const w = rect.dw * stageW * sc;
    const h = rect.dh * stageH * sc;
    ctx.save();
    ctx.translate(cuU * stageW, cuV * stageH);
    ctx.rotate(rot);
    ctx.drawImage(atlasImg, rect.sx, rect.sy, rect.sw, rect.sh, -w * 0.5, -h * 0.5, w, h);
    ctx.restore();
  }

  function drawDynamicRoomLighting(now) {
    const lamps = LAMP_CONTROLS[currentFloor] || [];
    if (!lamps.length) return;
    let offCount = 0;
    for (const lp of lamps) {
      if (!cabinLights[lp.id]) offCount++;
    }
    const targetW = Math.max(1, Math.round(stageW));
    const targetH = Math.max(1, Math.round(stageH));
    if (lightCanvas.width !== targetW || lightCanvas.height !== targetH) {
      lightCanvas.width = targetW;
      lightCanvas.height = targetH;
    }

    // Darken room cleanly as individual lamps are switched OFF (lights ON keep crisp warm light wells!)
    const ambAlpha = offCount === 0 ? 0.03 : Math.min(0.62, 0.16 + (offCount / lamps.length) * 0.44);
    lightCtx.globalCompositeOperation = 'source-over';
    lightCtx.clearRect(0, 0, targetW, targetH);
    lightCtx.fillStyle = `rgba(5, 9, 22, ${ambAlpha.toFixed(3)})`;
    lightCtx.fillRect(0, 0, targetW, targetH);

    const punchHole = (u, v, rNorm, strength = 1) => {
      const cx = u * targetW;
      const cy = v * targetH;
      const rad = rNorm * Math.max(targetW, targetH);
      const g = lightCtx.createRadialGradient(cx, cy, rad * 0.08, cx, cy, rad);
      g.addColorStop(0, `rgba(0,0,0,${strength.toFixed(2)})`);
      g.addColorStop(0.52, `rgba(0,0,0,${(strength * 0.58).toFixed(2)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lightCtx.fillStyle = g;
      lightCtx.beginPath();
      lightCtx.arc(cx, cy, rad, 0, Math.PI * 2);
      lightCtx.fill();
    };

    lightCtx.globalCompositeOperation = 'destination-out';
    for (const lp of lamps) {
      if (cabinLights[lp.id]) {
        punchHole(lp.u, lp.v + 0.03, lp.radius, 0.96);
      }
    }
    // Natural passive ambient light sources (monitors, moonlit windows, turntable glow, open doors)
    if (currentFloor === 'B1') {
      punchHole(0.476, 0.285, 0.20, 0.52); // Command monitors glow
      punchHole(0.803, 0.505, 0.14, 0.40); // Vinyl turntable glow
      if ((doorAnimState.active && doorAnimState.room === 'B1') || (hoveredSpot && hoveredSpot.id === 'bathroom_door')) {
        punchHole(0.310, 0.420, 0.20, 0.85);
      }
    } else if (currentFloor === 'B2') {
      punchHole(0.435, 0.320, 0.16, 0.52); // Obsidian laptop desk glow
      punchHole(0.610, 0.245, 0.22, 0.56); // Starry bay window moonlight
      punchHole(0.245, 0.355, 0.20, 0.54); // Balcony fairy string lights
    } else if (currentFloor === 'B1_BATH') {
      punchHole(0.642, 0.300, 0.24, 0.72); // Moonlit skylight window
      if ((doorAnimState.active && doorAnimState.room === 'B1_BATH') || (hoveredSpot && hoveredSpot.id === 'bath_exit')) {
        punchHole(0.185, 0.520, 0.20, 0.85);
      }
    } else if (currentFloor === '1F') {
      punchHole(0.690, 0.260, 0.28, 0.65); // Starlight glass roof
      punchHole(0.451, 0.305, 0.16, 0.45); // 1F vinyl amber lid
    }

    ctx.save();
    ctx.drawImage(lightCanvas, 0, 0, stageW, stageH);

    // Subtle warm golden light aura around lamps currently turned ON
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.003);
    for (const lp of lamps) {
      const isOn = Boolean(cabinLights[lp.id]);
      const isHov = hoveredLamp && hoveredLamp.id === lp.id;
      if (isOn) {
        const gSz = (isHov ? 116 : 86) * stageScale;
        ctx.globalAlpha = isHov ? 0.42 : (0.20 + pulse * 0.08);
        ctx.drawImage(GLOW_AMBER, lp.u * stageW - gSz * 0.5, lp.v * stageH - gSz * 0.5, gSz, gSz);
      }
    }
    ctx.restore();

    // Subtle hover/interactive bulb indicator on lamps
    for (const lp of lamps) {
      const isOn = Boolean(cabinLights[lp.id]);
      const isHov = hoveredLamp && hoveredLamp.id === lp.id;
      const lx = lp.u * stageW, ly = lp.v * stageH;
      if (isHov) {
        ctx.save();
        ctx.strokeStyle = isOn ? 'rgba(253, 224, 71, 0.92)' : 'rgba(125, 211, 252, 0.90)';
        ctx.lineWidth = 1.6 * stageScale;
        ctx.beginPath();
        ctx.arc(lx, ly, 16 * stageScale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.fillStyle = isOn ? 'rgba(253, 224, 71, 0.55)' : 'rgba(148, 163, 184, 0.45)';
        ctx.beginPath();
        ctx.arc(lx, ly, 2.1 * stageScale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function getBedElevatorVisual(now) {
    if (!bedElev.active) return { yPx: 0, alpha: 1, shaftGlow: 0 };
    const elapsed = Math.max(0, now - bedElev.startTs);
    const isDown = bedElev.dir === 'down';
    if (bedElev.phase === 'prepare') {
      const t = Math.min(1, elapsed / bedElev.durPrepare);
      return { yPx: 0, alpha: 1, shaftGlow: 0.35 + t * 0.55 };
    }
    if (bedElev.phase === 'move') {
      const t = Math.min(1, elapsed / bedElev.durMove);
      const ease = t * t * (3 - 2 * t);
      const yPx = (isDown ? 1 : -1) * ease * stageH * 0.24;
      return { yPx, alpha: Math.max(0.08, 1 - ease * 0.88), shaftGlow: 0.92 - ease * 0.35 };
    }
    if (bedElev.phase === 'arrive') {
      const t = Math.min(1, elapsed / bedElev.durArrive);
      const ease = 1 - Math.pow(1 - t, 3);
      const yPx = (isDown ? -1 : 1) * (1 - ease) * stageH * 0.16;
      return { yPx, alpha: 0.25 + ease * 0.75, shaftGlow: (1 - ease) * 0.8 };
    }
    return { yPx: 0, alpha: 1, shaftGlow: 0 };
  }

  function pushDoubleBedDrawables(drawables, atlasImg, rB1, slot0Pose, slot1Pose, anySleeper, anySlot1Bed, extraPillow, showChest, bedLampOn, now) {
    drawables.push({ kind: 'atlas', sortV: 0.720, atlas: atlasImg, rect: rB1.bed_base_double, isBedPart: true });
    if (extraPillow || anySlot1Bed) {
      drawables.push({ kind: 'atlas', sortV: 0.721, atlas: atlasImg, rect: rB1.bed_extra_pillow, isBedPart: true });
    }
    if (anySleeper) {
      let quiltRect = rB1.bed_quilt_sleep;
      if (slot0Pose === 'bed_read' && slot1Pose === 'bed_read') quiltRect = rB1.bed_quilt_read_both;
      else if (slot1Pose === 'bed_read') quiltRect = rB1.bed_quilt_read_left;
      else if (slot0Pose === 'bed_read') quiltRect = rB1.bed_quilt_read_right;
      drawables.push({ kind: 'atlas', sortV: 0.728, atlas: atlasImg, rect: quiltRect, isBedPart: true });
    }
    if (showChest) {
      const chestOpened = (bedSeq.active && bedSeq.phase === 'open_chest') || chestManualOpen;
      drawables.push({ kind: 'atlas', sortV: 0.855, atlas: atlasImg, rect: chestOpened ? rB1.chest_open : rB1.chest_closed });
      if (bedSeq.active && bedSeq.phase === 'open_chest') {
        const elapsed = now - bedSeq.startTs;
        if (elapsed >= 360 && elapsed < 1080) {
          drawables.push({ kind: 'flying_pillow', sortV: 0.875, atlas: atlasImg, rect: rB1.bed_extra_pillow, t: (elapsed - 360) / 720 });
        }
      }
    }
    drawables.push({ kind: 'atlas', sortV: 0.895, atlas: atlasImg, rect: bedLampOn ? rB1.bed_nightstand_on : rB1.bed_nightstand_off, isBedPart: true });
  }

  function renderCanvas(now, dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, stageW, stageH);

    if (currentFloor === '1F') drawWindowEffects1F(now, dt);
    if (currentFloor === 'B2') {
      // Subtle starry shimmer outside B2 bay window & private balcony
      const st = window.CabinUI.getState();
      const skyAlpha = st.isMidnight ? 0.85 : 0.55;
      ctx.save();
      for (let i = 0; i < 10; i++) {
        const tw = 0.25 + 0.65 * Math.abs(Math.sin(now * 0.0018 + i * 1.4));
        const sx = (i < 5 ? (0.56 + (i % 5) * 0.025) : (0.18 + ((i - 5) % 5) * 0.028)) * stageW;
        const sy = (i < 5 ? (0.15 + (i % 3) * 0.035) : (0.24 + (i % 3) * 0.025)) * stageH;
        ctx.fillStyle = `rgba(226, 232, 240, ${(tw * skyAlpha * 0.7).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, (1.0 + (i % 2) * 0.5) * stageScale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    drawAmbientLife(now, dt);

    const pulse = 0.5 + 0.5 * Math.sin(now * 0.0028);
    const glowTex = currentFloor !== '1F' ? GLOW_CYAN : GLOW_GOLD;
    for (const spot of getActiveSpots()) {
      const sx = spot.u * stageW, sy = spot.v * stageH;
      const isHover = hoveredSpot && hoveredSpot.id === spot.id;
      const isActive = player.activeSpot && player.activeSpot.id === spot.id;
      if (isHover || isActive) {
        const gSz = (isHover ? 82 : 60) * stageScale;
        ctx.globalAlpha = isHover ? 0.72 : 0.45;
        ctx.drawImage(glowTex, sx - gSz * 0.5, sy - gSz * 0.5, gSz, gSz);
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = currentFloor !== '1F'
          ? `rgba(125, 211, 252, ${(0.32 + pulse * 0.35).toFixed(2)})`
          : `rgba(228, 212, 167, ${(0.32 + pulse * 0.35).toFixed(2)})`;
        ctx.beginPath(); ctx.arc(sx, sy, 2.4 * stageScale, 0, Math.PI * 2); ctx.fill();
      }
    }

    const remotes = getVisibleRemotePlayers(now);
    const liveAdminOnFloor = remotes.some(r => r.role === 'admin');
    const rudyPos = liveAdminOnFloor ? null : getRudyNpcPosition();
    syncRudyNpcLabel(rudyPos);
    syncRemotePlayerLabels(remotes, now);

    const actors = [
      { u: player.u, v: player.v, pose: player.pose, facing: player.facing, moving: player.isMoving, frame: player.walkFrame, npc: false, role: isAdminUser() ? 'admin' : 'friend', tempAlpha: 1, avatar: getLocalAvatarCfg() }
    ];
    if (rudyPos) {
      actors.push({ u: rudyPos.u, v: rudyPos.v, pose: rudyPos.pose, facing: rudyPos.facing, moving: false, frame: 0, npc: true, role: 'admin', tempAlpha: 1, avatar: RUDY_NPC_AVATAR });
    }
    for (const rp of remotes) {
      actors.push({ u: rp.curU, v: rp.curV, pose: rp.pose || 'idle', facing: rp.facing || 1, moving: rp.moving, frame: rp.walkFrame || 0, npc: false, role: rp.role || 'temp', tempAlpha: rp.role === 'temp' ? 0.84 : 1, avatar: rp.avatar || null });
    }

    const elevVis = getBedElevatorVisual(now);
    if (elevVis.shaftGlow > 0.02 && (currentFloor === 'B1' || currentFloor === 'B2')) {
      ctx.save();
      ctx.strokeStyle = `rgba(125, 211, 252, ${(elevVis.shaftGlow * 0.55).toFixed(2)})`;
      ctx.lineWidth = 2.2 * stageScale;
      ctx.beginPath();
      ctx.moveTo(0.47 * stageW, 0.72 * stageH);
      ctx.lineTo(0.64 * stageW, 0.53 * stageH);
      ctx.lineTo(0.79 * stageW, 0.67 * stageH);
      ctx.lineTo(0.62 * stageW, 0.88 * stageH);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    const drawables = [];
    let anySleeper = false;
    let anySlot1Bed = false;
    let slot0Pose = '';
    let slot1Pose = '';
    const isBedFloor = currentFloor === 'B1' || currentFloor === 'B2';
    for (const a of actors) {
      let actorSortV = a.v;
      let isBedActor = false;
      if (isBedFloor && isInB1BedPose(a.pose)) {
        const bedSlot = (a.npc || a.role === 'admin') ? 0 : 1;
        const sc = getBedSlotCoords(bedSlot, a.pose);
        a.u = sc.u;
        a.v = sc.v;
        actorSortV = bedSlot === 1 ? 0.722 : 0.724;
        anySleeper = true;
        isBedActor = true;
        if (bedSlot === 1) {
          anySlot1Bed = true;
          slot1Pose = a.pose;
        } else {
          slot0Pose = a.pose;
        }
      } else if (currentFloor === 'B1_BATH' && a.pose === 'toilet') {
        actorSortV = 0.840;
      } else if (isBedFloor && a.pose === 'desk') {
        actorSortV = currentFloor === 'B2' ? 0.460 : 0.450;
      }
      drawables.push({ kind: 'actor', sortV: actorSortV, actor: a, isBedPart: isBedActor });
      if (currentFloor === 'B1_BATH' && a.pose === 'shower') {
        drawables.push({ kind: 'steam', sortV: 0.542 });
      }
    }

    if (currentFloor === '1F') {
      for (const p of FG_PROPS_1F) {
        if (p.showIf && !p.showIf()) continue;
        if (p.img && p.img.complete && p.img.naturalWidth > 0) {
          drawables.push({ kind: 'prop', sortV: p.sortV, img: p.img });
        }
      }
    } else if (currentFloor === 'B1' && atlasB1Img) {
      const rB1 = ATLAS_RECTS.b1;
      const doorOpening = doorAnimState.active && doorAnimState.room === 'B1';
      const doorHover = hoveredSpot && hoveredSpot.id === 'bathroom_door';
      if (doorOpening) {
        const p = (now - doorAnimState.startTs) / doorAnimState.dur;
        drawables.push({ kind: 'atlas', sortV: 0.435, atlas: atlasB1Img, rect: p > 0.45 ? rB1.door_ajar : rB1.door_open });
      } else if (doorHover) {
        drawables.push({ kind: 'atlas', sortV: 0.435, atlas: atlasB1Img, rect: rB1.door_open });
      }
      drawables.push({ kind: 'atlas', sortV: 0.250, atlas: atlasB1Img, rect: cabinLights.b1_wall_sconce ? rB1.wall_sconce_on : rB1.wall_sconce_off });
      drawables.push({ kind: 'atlas', sortV: 0.440, atlas: atlasB1Img, rect: rB1.desk_chair });
      drawables.push({ kind: 'atlas', sortV: 0.470, atlas: atlasB1Img, rect: rB1.stair_rail });
      drawables.push({ kind: 'atlas', sortV: 0.675, atlas: atlasB1Img, rect: rB1.vinyl_console });
      pushDoubleBedDrawables(drawables, atlasB1Img, rB1, slot0Pose, slot1Pose, anySleeper, anySlot1Bed, extraPillowOnBed, true, cabinLights.b1_bed_lamp, now);
      drawables.push({ kind: 'atlas', sortV: 0.762, atlas: atlasB1Img, rect: cabinLights.b1_floor_lamp ? rB1.floor_lamp_on : rB1.floor_lamp_off });
      drawables.push({ kind: 'atlas', sortV: 0.768, atlas: atlasB1Img, rect: rB1.pouf });
      drawables.push({ kind: 'atlas', sortV: 0.808, atlas: atlasB1Img, rect: rB1.side_table });
    } else if (currentFloor === 'B2' && atlasB1Img) {
      const rB1 = ATLAS_RECTS.b1;
      pushDoubleBedDrawables(drawables, atlasB1Img, rB1, slot0Pose, slot1Pose, anySleeper, anySlot1Bed, true, false, cabinLights.b2_bed_lamp, now);
    } else if (currentFloor === 'B1_BATH' && atlasBathImg) {
      const rBa = ATLAS_RECTS.bath;
      const bathDoorOpening = doorAnimState.active && doorAnimState.room === 'B1_BATH';
      const bathDoorHover = hoveredSpot && hoveredSpot.id === 'bath_exit';
      if (bathDoorOpening) {
        const p = (now - doorAnimState.startTs) / doorAnimState.dur;
        drawables.push({ kind: 'atlas', sortV: 0.435, atlas: atlasBathImg, rect: p > 0.45 ? rBa.bath_door_ajar : rBa.bath_door_open });
      } else if (bathDoorHover) {
        drawables.push({ kind: 'atlas', sortV: 0.435, atlas: atlasBathImg, rect: rBa.bath_door_open });
      }
      if (canUseSkyElevator() && ((hoveredSpot && hoveredSpot.id === 'bath_elevator') || now < elevOpenUntil)) {
        drawables.push({ kind: 'atlas', sortV: 0.445, atlas: atlasBathImg, rect: rBa.bath_elev_open });
      }
      drawables.push({ kind: 'atlas', sortV: 0.250, atlas: atlasBathImg, rect: cabinLights.bath_sconce ? rBa.bath_sconce_on : rBa.bath_sconce_off });
      drawables.push({ kind: 'atlas', sortV: 0.252, atlas: atlasBathImg, rect: cabinLights.bath_mirror ? rBa.bath_mirror_on : rBa.bath_mirror_off });
      drawables.push({ kind: 'atlas', sortV: 0.548, atlas: atlasBathImg, rect: rBa.bath_shower_glass });
      drawables.push({ kind: 'atlas', sortV: 0.672, atlas: atlasBathImg, rect: rBa.bath_vanity });
      drawables.push({ kind: 'atlas', sortV: 0.835, atlas: atlasBathImg, rect: rBa.bath_toilet });
    }

    drawables.sort((a, b) => a.sortV - b.sortV);

    let steamDrawn = false;
    for (const item of drawables) {
      ctx.save();
      if (item.isBedPart && bedElev.active) {
        ctx.translate(0, elevVis.yPx);
        ctx.globalAlpha *= elevVis.alpha;
      }
      if (item.kind === 'actor') {
        const a = item.actor;
        if (a.tempAlpha < 1) ctx.globalAlpha *= a.tempAlpha;
        drawCharacterSprite(now, a.u, a.v, a.pose, a.facing, a.moving, a.frame, a.npc, a.avatar);
      } else if (item.kind === 'steam') {
        if (!steamDrawn) {
          steamDrawn = true;
          drawShowerSteamOverlay(now);
        }
      } else if (item.kind === 'atlas') {
        drawAtlasSprite(item.atlas, item.rect);
      } else if (item.kind === 'flying_pillow') {
        drawFlyingPillow(item.atlas, item.rect, item.t);
      } else if (item.kind === 'prop') {
        ctx.drawImage(item.img, 0, 0, stageW, stageH);
      }
      ctx.restore();
    }

    drawDynamicRoomLighting(now);
  }

  function syncGpuLayers(_now) {
    const camX = (isMobilePan ? 0 : parallax.x) + cameraPan.x;
    const camY = isMobilePan ? 0 : parallax.y;
    stageEl.style.transform = `translate3d(${camX.toFixed(2)}px, ${camY.toFixed(2)}px, 0)`;
    stageEl.classList.toggle('lighting-amber', currentFloor === '1F' && cabinEnv.lighting === 'amber');
    stageEl.classList.toggle('lighting-aurora', currentFloor === '1F' && cabinEnv.lighting === 'aurora');
    stageEl.classList.toggle('hvac-forest', currentFloor !== '1F' && cabinEnv.hvac === 'forest');
    stageEl.classList.toggle('hvac-warm', currentFloor !== '1F' && cabinEnv.hvac === 'warm');

    const gx = ((isMobilePan ? 0 : parallax.x) * 0.32).toFixed(2);
    const gy = ((isMobilePan ? 0 : parallax.y) * 0.32).toFixed(2);
    glass1fEl.style.transform = `translate3d(${gx}px, ${gy}px, 0)`;
  }

  function leaveSpecialPoseIfNeeded() {
    cancelBedSeq();
    closeBedPopover();
    const wasInB1Bed = (currentFloor === 'B1' || currentFloor === 'B2') && isInB1BedPose(player.pose);
    if (['desk', 'sleep', 'bed_read', 'shower', 'toilet'].includes(player.pose) || isBlocked(player.u, player.v)) {
      if (wasInB1Bed && !isBlocked(BED_APPROACH.u, BED_APPROACH.v, currentFloor)) {
        player.u = BED_APPROACH.u;
        player.v = BED_APPROACH.v;
      } else if (!isBlocked(player.exitPoint.u, player.exitPoint.v)) {
        player.u = player.exitPoint.u;
        player.v = player.exitPoint.v;
      } else {
        player.u = currentFloor === 'B1_BATH' ? 0.49 : 0.49;
        player.v = currentFloor === 'B1_BATH' ? 0.67 : 0.62;
      }
      player.targetU = player.u;
      player.targetV = player.v;
      player.activeSpot = null;
      player.pose = 'idle';
    }
    if (wasInB1Bed && currentFloor === 'B1' && !isAdminUser()) {
      extraPillowOnBed = hasRemoteSlot1Occupied();
    }
  }

  function normalizeMoveKey(key) {
    return typeof key === 'string' && key.length === 1 ? key.toLowerCase() : key;
  }

  let _enginePaused = false;

  function setEnginePaused(paused) {
    const next = Boolean(paused);
    if (_enginePaused === next) return;
    _enginePaused = next;
    if (!next) {
      lastFrameTime = performance.now();
      requestAnimationFrame(tick);
    }
  }

  function tick(now) {
    if (_enginePaused) return;
    if (document.hidden) {
      lastFrameTime = now;
      requestAnimationFrame(tick);
      return;
    }
    const dt = Math.min(0.05, Math.max(0.004, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    const pLerp = Math.min(1, dt * 6.5);
    parallax.x += (parallax.tx - parallax.x) * pLerp;
    parallax.y += (parallax.ty - parallax.y) * pLerp;

    const modalBlocking = window.CabinUI && typeof window.CabinUI.isModalOpen === 'function' && window.CabinUI.isModalOpen();
    if (modalBlocking && keysDown.size > 0) keysDown.clear();

    if (bedElev.active) {
      const eElapsed = now - bedElev.startTs;
      if (bedElev.phase === 'prepare' && eElapsed >= bedElev.durPrepare) {
        bedElev.phase = 'move';
        bedElev.startTs = now;
      } else if (bedElev.phase === 'move' && eElapsed >= bedElev.durMove) {
        const destFloor = bedElev.dir === 'down' ? 'B2' : 'B1';
        const keepPose = bedElev.savedPose;
        const keepSlot = bedElev.savedSlot;
        bedElev.phase = 'switching';
        if (destFloor === 'B2') {
          cabinLights.b2_bed_lamp = false;
          cabinLights.b1_bed_lamp = true;
        } else {
          cabinLights.b1_bed_lamp = true;
          cabinLights.b2_bed_lamp = false;
        }
        try { localStorage.setItem(LIGHTS_STORAGE_KEY, JSON.stringify(cabinLights)); } catch (_e) {}
        switchFloor(destFloor, () => {
          const destCoords = getBedSlotCoords(keepSlot, keepPose);
          player.u = destCoords.u;
          player.v = destCoords.v;
          player.targetU = destCoords.u;
          player.targetV = destCoords.v;
          player.pose = keepPose;
          player.facing = -1;
          player.isMoving = false;
          player.exitPoint = { u: BED_APPROACH.u, v: BED_APPROACH.v };
          player.activeSpot = getActiveSpots().find(s => s.id === (destFloor === 'B2' ? 'b2_bed' : 'b1_bed')) || null;
          if (keepSlot === 1) extraPillowOnBed = true;
          bedElev.phase = 'arrive';
          bedElev.startTs = performance.now();
          if (window.CabinUI && typeof window.CabinUI.showToast === 'function') {
            window.CabinUI.showToast(destFloor === 'B2'
              ? '已抵达 B2 私密恋人套房 · 床旁桌面藏着专属笔记与瞬刻 ✦'
              : '已升回 B1 小屋 ✦');
          }
        });
      } else if (bedElev.phase === 'arrive' && eElapsed >= bedElev.durArrive) {
        bedElev.active = false;
        bedElev.phase = '';
      }
      syncGpuLayers(now);
      syncTopLayerLabels();
      syncMobileSpotBar();
      renderCanvas(now, dt);
      requestAnimationFrame(tick);
      return;
    }

    const moveStep = 0.24 * dt;
    let ku = 0, kv = 0;
    if (!modalBlocking) {
      if (keysDown.has('ArrowUp') || keysDown.has('w')) kv -= 1;
      if (keysDown.has('ArrowDown') || keysDown.has('s')) kv += 1;
      if (keysDown.has('ArrowLeft') || keysDown.has('a')) ku -= 1;
      if (keysDown.has('ArrowRight') || keysDown.has('d')) ku += 1;
    }

    if (ku !== 0 || kv !== 0) {
      leaveSpecialPoseIfNeeded();
      cameraPan.followPlayer = true;
      const len = Math.hypot(ku, kv);
      const stepU = player.u + (ku / len) * moveStep;
      const stepV = player.v + (kv / len) * moveStep * 1.15;
      if (ku < 0) player.facing = -1;
      else if (ku > 0) player.facing = 1;
      if (!isBlocked(stepU, player.v)) player.u = stepU;
      if (!isBlocked(player.u, stepV)) player.v = stepV;
      lastBroadcastVec = { u: (ku / len) * 0.036, v: (kv / len) * 0.042 };
      player.targetU = player.u; player.targetV = player.v;
      player.isMoving = true; player.pose = 'walk'; player.activeSpot = null;
      player.pendingSpot = null;
      player.idleSince = now;
    } else if (bedSeq.active && bedSeq.phase === 'open_chest') {
      lastBroadcastVec = { u: 0, v: 0 };
      player.u = CHEST_STAND.u;
      player.v = CHEST_STAND.v;
      player.facing = 1;
      player.isMoving = false;
      player.pose = 'idle';
      const elapsed = now - bedSeq.startTs;
      if (elapsed >= 1080 && !extraPillowOnBed) extraPillowOnBed = true;
      if (elapsed >= 1380) {
        bedSeq.phase = 'walk_to_bed';
        bedSeq.startTs = now;
        const needWp = isSegmentBlocked(player.u, player.v, BED_APPROACH.u, BED_APPROACH.v, 'B1');
        bedSeq.waypoint = needWp ? { u: 0.485, v: 0.625 } : null;
        player.targetU = bedSeq.waypoint ? bedSeq.waypoint.u : BED_APPROACH.u;
        player.targetV = bedSeq.waypoint ? bedSeq.waypoint.v : BED_APPROACH.v;
      }
    } else {
      const du = player.targetU - player.u, dv = player.targetV - player.v;
      const dist = Math.hypot(du, dv);
      if (dist > 0.005) {
        const spd = Math.min(moveStep, dist);
        if (Math.abs(du) > 0.001) player.facing = du >= 0 ? 1 : -1;
        const nu = player.u + (du / dist) * spd, nv = player.v + (dv / dist) * spd;
        const allowSpecial = Boolean(player.pendingSpot || bedSeq.active);
        let moved = false;
        if (allowSpecial || !isBlocked(nu, player.v)) { player.u = nu; moved = true; }
        if (allowSpecial || !isBlocked(player.u, nv)) { player.v = nv; moved = true; }
        if (!moved) { player.targetU = player.u; player.targetV = player.v; cancelBedSeq(); }
        player.isMoving = moved;
        player.pose = moved ? 'walk' : 'idle';
        player.idleSince = now;
      } else {
        player.isMoving = false;
        if (bedSeq.active) {
          if (bedSeq.waypoint) {
            bedSeq.waypoint = null;
            const fin = bedSeq.phase === 'walk_to_chest' ? CHEST_STAND : BED_APPROACH;
            player.targetU = fin.u; player.targetV = fin.v;
          } else if (bedSeq.phase === 'walk_to_chest') {
            player.u = CHEST_STAND.u; player.v = CHEST_STAND.v;
            player.facing = 1; player.pose = 'idle';
            bedSeq.phase = 'open_chest';
            bedSeq.startTs = now;
          } else if (bedSeq.phase === 'walk_to_bed') {
            const slot = bedSeq.slot;
            const targetPose = bedSeq.targetPose;
            const dest = getBedSlotCoords(slot, targetPose);
            player.u = dest.u; player.v = dest.v;
            player.targetU = dest.u; player.targetV = dest.v;
            player.pose = targetPose;
            player.facing = -1;
            player.activeSpot = getActiveSpots().find(s => s.id === 'b1_bed') || null;
            player.exitPoint = { u: BED_APPROACH.u, v: BED_APPROACH.v };
            if (slot === 1) extraPillowOnBed = true;
            cancelBedSeq();
            window.CabinUI.showToast(targetPose === 'bed_read'
              ? '垫好靠枕，靠在床上安静看书 📖'
              : (slot === 1 ? '铺好备用枕头，一起躺进温暖被窝 💤' : '躺进被窝安心入睡 💤'));
          }
        } else if (player.pendingSpot) {
          const spot = player.pendingSpot;
          player.pendingSpot = null;
          player.pose = spot.arrivePose || 'idle';
          if (spot.arriveFacing) player.facing = spot.arriveFacing;
          player.activeSpot = spot;
          player.exitPoint = { u: spot.exitU, v: spot.exitV };
          if (spot.id === 'bed') {
            window.CabinUI.showToast('Sweet dreams... Click floor to wake up ✦');
          } else if (spot.id === 'b1_bed' || spot.id === 'b2_bed') {
            if (canShareBed()) openBedPopover();
            else if (spot.openModal) spot.openModal();
          } else if (spot.id === 'b2_desk') {
            if (spot.openModal) spot.openModal();
          } else if (spot.id === 'trapdoor') {
            openTrapdoorAccess();
          } else if (spot.id === 'stairs_up') {
            switchFloor('1F');
          } else if (spot.id === 'bathroom_door') {
            startDoorTransition('B1', 'B1_BATH');
          } else if (spot.id === 'bath_exit') {
            startDoorTransition('B1_BATH', 'B1');
          } else if (spot.id === 'bath_elevator') {
            elevOpenUntil = performance.now() + 900;
            setTimeout(() => {
              if (window.CabinUI && typeof window.CabinUI.openSkyObservatory === 'function') {
                window.CabinUI.openSkyObservatory();
              }
            }, 220);
          } else if (['shower', 'toilet', 'mirror'].includes(spot.id)) {
            if (canUseFacilities()) {
              const suffix = isAdminUser() ? ' · Status synced' : '';
              const msgs = {
                shower: `Warm rain shower running${suffix} 🚿`,
                toilet: `Private restroom mode${suffix} 📱`,
                mirror: 'Getting ready in front of the mirror ✨'
              };
              window.CabinUI.showToast(msgs[spot.id]);
            } else if (spot.openModal) {
              spot.openModal();
            }
          } else if (spot.cta) {
            window.CabinUI.showToast(`${spot.label} — tap badge above to open`);
          }
        } else if (player.pose === 'walk') {
          player.pose = 'idle';
        }
      }
    }

    if (isAdminUser() && currentFloor !== '1F' && !player.isMoving) {
      const livePose = ['desk', 'sleep', 'bed_read', 'shower', 'toilet', 'mirror', 'music'].includes(player.pose) ? player.pose : 'idle';
      const pubPose = currentFloor === 'B2' ? (isInB1BedPose(livePose) ? livePose : 'idle') : livePose;
      const pubRoom = currentFloor === 'B2' ? 'B1' : currentFloor;
      if (window.CabinUI && typeof window.CabinUI.scheduleAuthorStatusSync === 'function') {
        window.CabinUI.scheduleAuthorStatusSync(pubPose, pubRoom);
      }
    }

    if (player.isMoving) {
      player.walkTimer += dt;
      if (player.walkTimer >= 0.125) {
        player.walkTimer = 0;
        player.walkFrame = (player.walkFrame + 1) % 4;
      }
    } else {
      player.walkTimer = 0; player.walkFrame = 0;
    }

    // Smooth 60fps remote waypoint walking + gentle drift correction
    for (const p of remotePlayers.values()) {
      if (p.floor !== currentFloor) continue;
      const gx = Number.isFinite(p.destU) ? p.destU : p.targetU;
      const gy = Number.isFinite(p.destV) ? p.destV : p.targetV;
      const du = gx - p.curU;
      const dv = gy - p.curV;
      const dist = Math.hypot(du, dv);
      const isBedSnap = (currentFloor === 'B1' || currentFloor === 'B2') && isInB1BedPose(p.pose);
      if (dist > 0.004 && !isBedSnap) {
        const spd = Math.min(moveStep, dist);
        p.curU += (du / dist) * spd;
        p.curV += (dv / dist) * spd;
        if (Number.isFinite(p.netU) && Number.isFinite(p.netV)) {
          const errU = p.netU - p.curU;
          const errV = p.netV - p.curV;
          const errDist = Math.hypot(errU, errV);
          if (errDist > 0.045 && errDist < 0.40) {
            const tether = Math.min(0.35, dt * 3.2);
            p.curU += errU * tether;
            p.curV += errV * tether;
          }
        }
        if (Math.abs(du) > 0.002) p.facing = du >= 0 ? 1 : -1;
      } else {
        p.curU = gx;
        p.curV = gy;
      }
      p.moving = (dist > 0.005 && !isBedSnap) || (p.netMoving && !isBedSnap && (now - (p.lastPacketTs || now) < 260));
      if (p.moving) {
        p.walkTimer = (p.walkTimer || 0) + dt;
        if (p.walkTimer >= 0.125) {
          p.walkTimer = 0;
          p.walkFrame = ((p.walkFrame || 0) + 1) % 4;
        }
      } else {
        p.walkTimer = 0;
        p.walkFrame = 0;
      }
    }

    // Broadcast local waypoint & state (instant on click-target/stop/pose/floor, ~11Hz with lead vector on WASD)
    if (currentFloor !== '1F' && window.CabinUI && typeof window.CabinUI.broadcastPlayerState === 'function') {
      const bTu = (ku !== 0 || kv !== 0) ? Math.max(0.06, Math.min(0.94, player.u + lastBroadcastVec.u)) : player.targetU;
      const bTv = (ku !== 0 || kv !== 0) ? Math.max(0.10, Math.min(0.94, player.v + lastBroadcastVec.v)) : player.targetV;
      const poseSig = `${currentFloor}|${player.pose}|${player.facing}`;
      const stateChanged = currentFloor !== lastBroadcastFloor || poseSig !== lastBroadcastPoseSig;
      const targetChanged = Math.hypot(bTu - lastBroadcastTu, bTv - lastBroadcastTv) > 0.008;
      const moveEdge = Boolean(player.isMoving) !== lastBroadcastMv;
      if (player.isMoving || stateChanged || moveEdge || targetChanged) {
        const urgent = stateChanged || moveEdge || (targetChanged && ku === 0 && kv === 0);
        lastBroadcastFloor = currentFloor;
        lastBroadcastPoseSig = poseSig;
        lastBroadcastTu = bTu;
        lastBroadcastTv = bTv;
        lastBroadcastMv = Boolean(player.isMoving);
        window.CabinUI.broadcastPlayerState(
          { floor: currentFloor, u: player.u, v: player.v, tu: bTu, tv: bTv, mv: player.isMoving ? 1 : 0, facing: player.facing, pose: player.pose },
          urgent
        );
      }
    } else {
      lastBroadcastFloor = currentFloor;
    }

    if (isMobilePan && cameraPan.maxPan > 0 && cameraPan.followPlayer) {
      const focusU = player.pendingSpot ? player.pendingSpot.u : player.u;
      cameraPan.targetX = clampPan(-(focusU - 0.5) * stageW);
      cameraPan.x += (cameraPan.targetX - cameraPan.x) * Math.min(1, dt * 5.2);
    }

    syncGpuLayers(now);
    syncTopLayerLabels();
    syncMobileSpotBar();
    renderCanvas(now, dt);
    requestAnimationFrame(tick);
  }

  let panGesture = null;
  let lastPanDragAt = 0;

  function handleStageTap(clientX, clientY) {
    if (window.CabinUI.isModalOpen()) return;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left, sy = clientY - rect.top;
    closeBedPopover();

    if (isPointInVase(sx, sy)) {
      handleVaseTap();
      return;
    }

    for (const lp of (LAMP_CONTROLS[currentFloor] || [])) {
      const hitR = Math.max(isMobilePan ? 32 : 0, lp.hitR * stageScale);
      if (Math.hypot(sx - lp.u * stageW, sy - lp.v * stageH) < hitR) {
        toggleCabinLight(lp.id);
        return;
      }
    }

    if (currentFloor === 'B1' && !bedSeq.active && Math.hypot(sx - CHEST_HIT.u * stageW, sy - CHEST_HIT.v * stageH) < CHEST_HIT.hitR * stageScale) {
      chestManualOpen = !chestManualOpen;
      window.CabinUI.showToast(chestManualOpen ? '床尾箱：存放着备用羽绒枕 🛏' : '合上了床尾收纳箱');
      return;
    }

    const rudyPos = getRudyNpcPosition();
    if (rudyPos && Math.hypot(sx - rudyPos.u * stageW, sy - (rudyPos.v - 0.06) * stageH) < Math.max(isMobilePan ? 38 : 34, 42 * stageScale)) {
      if (window.CabinUI && typeof window.CabinUI.openRudyInteractModal === 'function') {
        window.CabinUI.openRudyInteractModal();
      }
      return;
    }

    for (const spot of getActiveSpots()) {
      const hitR = Math.max(isMobilePan ? 36 : 0, spot.hitR * stageScale);
      if (Math.hypot(sx - spot.u * stageW, sy - spot.v * stageH) < hitR) {
        cameraPan.followPlayer = true;
        if (spot.id === 'b1_bed' && canShareBed() && spot.openModal) {
          spot.openModal();
          return;
        }
        if (spot.id === 'b2_bed' && canShareBed() && spot.openModal) {
          spot.openModal();
          return;
        }
        if (player.activeSpot && player.activeSpot.id === spot.id && !player.isMoving && spot.openModal) {
          spot.openModal();
          return;
        }
        leaveSpecialPoseIfNeeded();
        player.targetU = spot.standU;
        player.targetV = spot.standV;
        player.pendingSpot = spot;
        return;
      }
    }

    const nu = sx / Math.max(1, rect.width), nv = sy / Math.max(1, rect.height);
    const dest = findNearestWalkable(nu, nv);
    if (dest) {
      leaveSpecialPoseIfNeeded();
      cameraPan.followPlayer = true;
      player.targetU = dest.u; player.targetV = dest.v;
      player.pendingSpot = null; player.activeSpot = null;
    }
  }

  viewportEl.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;

    if (panGesture && panGesture.active && panGesture.id === e.pointerId) {
      panGesture.moved = Math.hypot(e.clientX - panGesture.startX, e.clientY - panGesture.startY);
      if (panGesture.moved > 8) {
        cameraPan.followPlayer = false;
        cameraPan.targetX = clampPan(panGesture.startPanX + (e.clientX - panGesture.startX));
        cameraPan.x = cameraPan.targetX;
        lastPanDragAt = performance.now();
      }
      return;
    }

    if (!isMobilePan) {
      parallax.tx = ((sx / Math.max(1, rect.width)) - 0.5) * -7;
      parallax.ty = ((sy / Math.max(1, rect.height)) - 0.5) * -4.5;
    }

    hoveringVase = isPointInVase(sx, sy);

    let foundLamp = null;
    if (!hoveringVase) {
      for (const lp of (LAMP_CONTROLS[currentFloor] || [])) {
        if (Math.hypot(sx - lp.u * stageW, sy - lp.v * stageH) < lp.hitR * stageScale) {
          foundLamp = lp;
          break;
        }
      }
    }
    hoveredLamp = foundLamp;

    let hoveringNpc = false;
    const npc = getRudyNpcPosition();
    if (npc) {
      hoveringNpc = Math.hypot(sx - npc.u * stageW, sy - (npc.v - 0.055) * stageH) < 38 * stageScale;
    }

    hoveredChest = currentFloor === 'B1' && !bedSeq.active && !hoveringVase && !hoveredLamp && !hoveringNpc
      && Math.hypot(sx - CHEST_HIT.u * stageW, sy - CHEST_HIT.v * stageH) < CHEST_HIT.hitR * stageScale;

    let found = null;
    if (!hoveringVase && !hoveredLamp && !hoveringNpc && !hoveredChest) {
      for (const spot of getActiveSpots()) {
        if (Math.hypot(sx - spot.u * stageW, sy - spot.v * stageH) < spot.hitR * stageScale) { found = spot; break; }
      }
    }
    hoveredSpot = found;
    canvas.style.cursor = (found || hoveredLamp || hoveringVase || hoveringNpc || hoveredChest) ? 'pointer' : 'default';
  });

  viewportEl.addEventListener('pointerdown', (e) => {
    if (window.CabinUI.isModalOpen()) return;
    if (e.target && e.target.closest && e.target.closest('.wall-sticky, .spot-label-pill, .bed-popover, .rudy-npc-pill, .remote-player-pill')) {
      if (!isMobilePan) return;
    }
    panGesture = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPanX: cameraPan.x,
      moved: 0,
      active: isMobilePan,
      startedOnCanvas: e.target === canvas
    };
    if (!isMobilePan && e.target === canvas) {
      handleStageTap(e.clientX, e.clientY);
    }
  });

  viewportEl.addEventListener('pointerup', (e) => {
    if (!panGesture || panGesture.id !== e.pointerId) return;
    const g = panGesture;
    panGesture = null;
    if (isMobilePan && g.moved <= 10 && g.startedOnCanvas) {
      handleStageTap(e.clientX, e.clientY);
    }
  });

  viewportEl.addEventListener('pointercancel', () => {
    panGesture = null;
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const lb = document.getElementById('cabin-lightbox');
      if (lb && lb.classList.contains('is-open')) {
        window.CabinUI.closeLightbox();
      } else if (document.getElementById('b1-dm-modal').classList.contains('is-open')) {
        window.CabinUI.closeB1DmModal();
      } else if (document.getElementById('keypad-modal').classList.contains('is-open')) {
        window.CabinUI.closeKeypadModal();
      } else if (document.getElementById('content-modal').classList.contains('is-open')) {
        window.CabinUI.closeContentModal();
      } else if (bedPopoverOpen) {
        closeBedPopover();
      } else {
        window.CabinUI.sendToParent({ type: 'cozy-room-close' });
      }
      return;
    }
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement && document.activeElement.tagName)) return;
    if (window.CabinUI && window.CabinUI.isModalOpen()) return;
    keysDown.add(normalizeMoveKey(e.key));
  });
  window.addEventListener('keyup', (e) => keysDown.delete(normalizeMoveKey(e.key)));
  window.addEventListener('blur', () => keysDown.clear());

  if (window.CabinUI && typeof window.CabinUI._bindFloor === 'function') {
    window.CabinUI._bindFloor(() => switchFloor('B1'));
  }
  window.CabinUI.boot();
  requestAnimationFrame(tick);

  function applyAuthorPreset(pose, targetRoom) {
    if (!isAdminUser()) return;
    const room = targetRoom === 'B1_BATH' ? 'B1_BATH' : (targetRoom === 'B2' ? 'B2' : 'B1');
    const spotMap = {
      desk: room === 'B2' ? 'b2_desk' : 'monitor',
      sleep: room === 'B2' ? 'b2_bed' : 'b1_bed',
      bed_read: room === 'B2' ? 'b2_bed' : 'b1_bed',
      music: 'vault',
      shower: 'shower',
      toilet: 'toilet',
      mirror: 'mirror'
    };
    const spotId = spotMap[pose] || '';
    const goToPose = () => {
      if (!spotId) {
        leaveSpecialPoseIfNeeded();
        player.pose = 'idle';
        player.activeSpot = null;
        player.pendingSpot = null;
        return;
      }
      const spot = getActiveSpots().find(s => s.id === spotId);
      if (spot) {
        leaveSpecialPoseIfNeeded();
        if ((spotId === 'b1_bed' || spotId === 'b2_bed') && (pose === 'sleep' || pose === 'bed_read')) {
          const dest = getBedSlotCoords(0, pose);
          player.u = dest.u;
          player.v = dest.v;
          player.targetU = dest.u;
          player.targetV = dest.v;
          player.pose = pose;
          player.facing = -1;
          player.exitPoint = { u: BED_APPROACH.u, v: BED_APPROACH.v };
        } else {
          player.u = spot.standU;
          player.v = spot.standV;
          player.targetU = spot.standU;
          player.targetV = spot.standV;
          player.pose = spot.arrivePose || pose;
          if (spot.arriveFacing) player.facing = spot.arriveFacing;
          player.exitPoint = { u: spot.exitU, v: spot.exitV };
        }
        player.activeSpot = spot;
        cameraPan.followPlayer = true;
      }
    };
    if (currentFloor !== room) {
      switchFloor(room, goToPose);
    } else {
      goToPose();
    }
  }

  function upsertRemotePlayer(data) {
    if (!data || !data.sid) return;
    const now = performance.now();
    const prev = remotePlayers.get(data.sid);
    const nextU = Number.isFinite(Number(data.u)) ? Number(data.u) : 0.54;
    const nextV = Number.isFinite(Number(data.v)) ? Number(data.v) : 0.56;
    const destU = Number.isFinite(Number(data.tu)) ? Number(data.tu) : nextU;
    const destV = Number.isFinite(Number(data.tv)) ? Number(data.tv) : nextV;
    const netMoving = Boolean(Number(data.mv) || data.pose === 'walk');
    const nextFloor = (data.floor === 'B2' && canEnterB2())
      ? 'B2'
      : ((data.floor === 'B1_BATH' || data.floor === 'B1') ? data.floor : 'B1');
    const avStr = data.av ? JSON.stringify(data.av) : '';
    const nextAvatar = (window.CabinAvatar && avStr && (!prev || prev.avStr !== avStr))
      ? window.CabinAvatar.decodeCompact(data.av)
      : (prev ? prev.avatar : null);
    const jumpDist = prev ? Math.hypot(nextU - prev.curU, nextV - prev.curV) : 99;
    if (!prev || prev.floor !== nextFloor || jumpDist > 0.45) {
      remotePlayers.set(data.sid, {
        sid: data.sid,
        label: String(data.label || 'Guest').slice(0, 20),
        role: String(data.role || 'temp'),
        floor: nextFloor,
        curU: nextU, curV: nextV,
        netU: nextU, netV: nextV,
        destU, destV,
        targetU: destU, targetV: destV,
        netMoving,
        facing: Number(data.facing) === -1 ? -1 : 1,
        pose: String(data.pose || 'idle'),
        avatar: nextAvatar,
        avStr: avStr || (prev ? prev.avStr : ''),
        moving: netMoving, walkTimer: 0, walkFrame: 0,
        waveUntil: prev ? prev.waveUntil : 0,
        lastPacketTs: now,
        lastSeen: now
      });
    } else {
      prev.label = String(data.label || prev.label || 'Guest').slice(0, 20);
      prev.role = String(data.role || prev.role || 'temp');
      prev.netU = nextU;
      prev.netV = nextV;
      prev.destU = destU;
      prev.destV = destV;
      prev.targetU = destU;
      prev.targetV = destV;
      prev.netMoving = netMoving;
      if (Number(data.facing) === -1 || Number(data.facing) === 1) {
        prev.facing = Number(data.facing);
      }
      prev.pose = String(data.pose || 'idle');
      if (nextAvatar) prev.avatar = nextAvatar;
      if (avStr) prev.avStr = avStr;
      prev.lastPacketTs = now;
      prev.lastSeen = now;
    }
  }

  function removeRemotePlayer(sid) {
    if (!sid) return;
    remotePlayers.delete(sid);
    const el = remotePillEls.get(sid);
    if (el) {
      remotePillEls.delete(sid);
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    lastRemoteLabelSig = '';
  }

  function triggerRemoteWave(sid, fromLabel = '') {
    const p = remotePlayers.get(sid);
    if (p) p.waveUntil = performance.now() + 2600;
    if (fromLabel && window.CabinUI && typeof window.CabinUI.showToast === 'function') {
      window.CabinUI.showToast(`👋 ${fromLabel} 向你挥了挥手`);
    }
  }

  return {
    returnUpstairs: () => switchFloor(currentFloor === 'B2' ? 'B1' : '1F'),
    getFloor: () => currentFloor,
    setPaused: setEnginePaused,
    getLocalSyncState: () => ({
      floor: currentFloor,
      u: player.u,
      v: player.v,
      tu: player.targetU,
      tv: player.targetV,
      mv: player.isMoving ? 1 : 0,
      facing: player.facing,
      pose: player.pose
    }),
    upsertRemotePlayer,
    removeRemotePlayer,
    triggerRemoteWave,
    focusSpot,
    applyAuthorPreset,
    openBedPopover,
    closeBedPopover,
    chooseBedAction,
    toggleBedHair,
    leaveBedAction,
    triggerBedElevator: (dir) => startBedElevator(dir, false),
    cancelBedElevator,
    onRemoteBedElevator,
    toggleLamp: toggleCabinLight,
    getLights: () => ({ ...cabinLights }),
    isWalkable: (u, v, floor) => !isBlocked(u, v, floor),
    setB1WallPoster,
    getEnv: () => ({ ...cabinEnv }),
    setEnv: (next = {}) => {
      if (['clear', 'rain', 'snow', 'meteor'].includes(next.weather)) cabinEnv.weather = next.weather;
      if (['midnight', 'amber', 'aurora'].includes(next.lighting)) cabinEnv.lighting = next.lighting;
      if (['off', 'fresh', 'forest', 'warm'].includes(next.hvac)) cabinEnv.hvac = next.hvac;
    }
  };
})();
