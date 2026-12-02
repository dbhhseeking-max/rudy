/* ==========================================================================
   2.5D GPU-LAYERED CABIN ENGINE (cabin/engine.js)
   - Floor 1F (Moonlit Loft) + Butterfly Clue + Bedside Vase -> Floor B1
   - 1F Weather (Clear / Rain / Snow / Meteor) & Lighting controlled from B1
   - Admin auto-bypass on trapdoor + privacy-safe visit funnel tracking
   ========================================================================== */
window.CabinEngine = (() => {
  const ASSET_VER = '?v=20261202-7';
  const viewportEl = document.getElementById('cabin-viewport');
  const stageEl = document.getElementById('cabin-stage');
  const floorFadeEl = document.getElementById('floor-fade');
  const base1fEl = document.getElementById('layer-room-base');
  const trapdoorEl = document.getElementById('layer-room-trapdoor');
  const chair1fEl = document.getElementById('layer-room-chair');
  const bed1fEl = document.getElementById('layer-room-bed');
  const glass1fEl = document.getElementById('layer-room-glass');
  const baseB1El = document.getElementById('layer-b1-base');
  const bathB1El = document.getElementById('layer-b1-bath');
  const chairB1El = document.getElementById('layer-b1-chair');
  const stickyHostEl = document.getElementById('glass-sticky-host');
  const remotePlayersHostEl = document.getElementById('remote-players-host');
  const rudyNpcHostEl = document.getElementById('rudy-npc-host');
  const labelsHostEl = document.getElementById('stage-labels-host');
  const floorBadgeEl = document.getElementById('hud-floor-badge');
  const floorLabelEl = document.getElementById('hud-floor-label');
  const mobileBarEl = document.getElementById('mobile-spot-bar');
  const canvas = document.getElementById('cabin-canvas');
  const ctx = canvas.getContext('2d', { alpha: true });

  let stageW = 1100, stageH = 614, stageScale = 1, dpr = 1;
  let isMobilePan = false;
  let lastFrameTime = performance.now();

  let currentFloor = '1F'; // '1F' | 'B1' | 'B1_BATH'
  let trapdoorOpen = false;
  let b1LazyLoaded = false;

  // 1F & B1 Environment State
  const cabinEnv = {
    weather: 'clear',   // 'clear' | 'rain' | 'snow' | 'meteor'
    lighting: 'midnight', // 'midnight' | 'amber' | 'aurora'
    hvac: 'fresh'       // 'off' | 'fresh' | 'forest' | 'warm'
  };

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

  const MIA = {};
  ['idle', 'walk_0', 'walk_1', 'walk_2', 'walk_3', 'desk', 'sleep', 'window', 'music', 'photos', 'shower', 'toilet', 'mirror'].forEach(k => {
    const img = new Image();
    img.src = `./assets/mia/${k}.png${ASSET_VER}`;
    MIA[k] = img;
  });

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
  let lastBroadcastPoseSig = '';
  let lastBroadcastFloor = '1F';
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
      standU: 0.292, standV: 0.592, exitU: 0.355, exitV: 0.585,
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
      standU: 0.785, standV: 0.570, exitU: 0.640, exitV: 0.590,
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

  function getSpotsB1() {
    const admin = isAdminUser();
    const canFac = canUseFacilities();
    const st = window.CabinUI && typeof window.CabinUI.getRudyStatus === 'function' ? window.CabinUI.getRudyStatus() : null;
    const rudyInBath = Boolean(!admin && st && st.room === 'B1_BATH');
    return [
      {
        id: 'bathroom_door',
        label: rudyInBath ? 'Bathroom · Rudy Inside 🚿' : 'Bathroom · Suite',
        cta: 'Enter Bathroom →',
        u: 0.200, v: 0.405, labelU: 0.205, labelV: 0.23, hitR: 58,
        standU: 0.275, standV: 0.555, exitU: 0.305, exitV: 0.562,
        arrivePose: 'idle', arriveFacing: -1,
        openModal: () => switchFloor('B1_BATH')
      },
      {
        id: 'hvac', label: 'Fresh Air · HVAC', cta: 'Air Control ↗',
        u: 0.332, v: 0.255, labelU: 0.332, labelV: 0.15, hitR: 48,
        standU: 0.355, standV: 0.475, exitU: 0.365, exitV: 0.495,
        arrivePose: 'idle', arriveFacing: -1,
        openModal: () => window.CabinUI.openHvacModal()
      },
      {
        id: 'vault', label: 'Private Vinyl & Vault', cta: 'Open Vault ↗',
        u: 0.355, v: 0.385, labelU: 0.365, labelV: 0.27, hitR: 54,
        standU: 0.388, standV: 0.475, exitU: 0.398, exitV: 0.495,
        arrivePose: 'music', arriveFacing: -1,
        openModal: () => window.CabinUI.openArchiveModal('vinyl')
      },
      {
        id: 'monitor', label: 'Command Deck · Monitor', cta: 'Open Console ↗',
        u: 0.506, v: 0.265, labelU: 0.506, labelV: 0.14, hitR: 66,
        standU: 0.506, standV: canFac ? 0.398 : 0.455,
        exitU: 0.506, exitV: 0.485,
        arrivePose: canFac ? 'desk' : 'idle', arriveFacing: 1,
        openModal: () => window.CabinUI.openMonitorModal()
      },
      {
        id: 'b1_bed', label: canFac ? 'Cozy Bed · Sleep' : 'Rudy\'s Bed',
        cta: canFac ? '' : 'Peek Bed',
        u: 0.310, v: 0.645, labelU: 0.310, labelV: 0.52, hitR: 60,
        standU: canFac ? 0.295 : 0.450, standV: canFac ? 0.645 : 0.640,
        exitU: 0.455, exitV: 0.635,
        arrivePose: canFac ? 'sleep' : 'idle', arriveFacing: canFac ? 1 : -1,
        openModal: canFac ? null : () => window.CabinUI.showToast('Rudy\'s cozy underground bed 🛏')
      },
      {
        id: 'stairs_up', label: 'Return to 1F · Loft ↑', cta: 'Go Upstairs ↑',
        u: 0.675, v: 0.335, labelU: 0.675, labelV: 0.21, hitR: 64,
        standU: 0.625, standV: 0.495, exitU: 0.600, exitV: 0.525,
        arrivePose: 'window', arriveFacing: 1,
        openModal: () => switchFloor('1F')
      }
    ];
  }

  function getSpotsBath() {
    const canFac = canUseFacilities();
    return [
      {
        id: 'bath_exit', label: 'Back to B1 · Loft', cta: 'Return to B1 ←',
        u: 0.175, v: 0.460, labelU: 0.185, labelV: 0.30, hitR: 58,
        standU: 0.235, standV: 0.600, exitU: 0.260, exitV: 0.610,
        arrivePose: 'idle', arriveFacing: -1,
        openModal: () => switchFloor('B1')
      },
      {
        id: 'shower', label: 'Rain Shower · Steam', cta: canFac ? '' : 'Steam Glass',
        u: 0.375, v: 0.415, labelU: 0.375, labelV: 0.19, hitR: 66,
        standU: canFac ? 0.375 : 0.465, standV: canFac ? 0.510 : 0.615,
        exitU: 0.460, exitV: 0.615,
        arrivePose: canFac ? 'shower' : 'idle', arriveFacing: canFac ? 1 : -1,
        openModal: canFac ? null : () => window.CabinUI.showToast('Warm rain shower behind frosted glass 🚿')
      },
      {
        id: 'lightwell', label: 'Moonlit Lightwell · Sky', cta: 'Fresh Air ↗',
        u: 0.635, v: 0.345, labelU: 0.635, labelV: 0.15, hitR: 58,
        standU: 0.625, standV: 0.545, exitU: 0.615, exitV: 0.565,
        arrivePose: 'window', arriveFacing: 1,
        openModal: () => window.CabinUI.openHvacModal()
      },
      {
        id: 'mirror', label: 'Vanity Mirror · Groom', cta: canFac ? '' : 'Mirror',
        u: 0.815, v: 0.435, labelU: 0.815, labelV: 0.26, hitR: 58,
        standU: canFac ? 0.755 : 0.720, standV: 0.605,
        exitU: 0.710, exitV: 0.615,
        arrivePose: canFac ? 'mirror' : 'idle', arriveFacing: 1,
        openModal: canFac ? null : () => window.CabinUI.showToast('Warm backlit vanity mirror ✨')
      },
      {
        id: 'toilet', label: 'Restroom · Toilet', cta: canFac ? '' : 'Restroom',
        u: 0.665, v: 0.745, labelU: 0.665, labelV: 0.59, hitR: 54,
        standU: canFac ? 0.668 : 0.600, standV: canFac ? 0.790 : 0.715,
        exitU: 0.600, exitV: 0.715,
        arrivePose: canFac ? 'toilet' : 'idle', arriveFacing: canFac ? -1 : 1,
        openModal: canFac ? null : () => window.CabinUI.showToast('Private restroom corner 🚽')
      }
    ];
  }

  const WALK_POLY_1F = [
    { u: 0.348, v: 0.508 }, { u: 0.435, v: 0.460 }, { u: 0.540, v: 0.435 },
    { u: 0.655, v: 0.475 }, { u: 0.695, v: 0.530 }, { u: 0.625, v: 0.645 },
    { u: 0.515, v: 0.715 }, { u: 0.410, v: 0.700 }, { u: 0.340, v: 0.615 }
  ];

  const WALK_POLY_B1 = [
    { u: 0.220, v: 0.565 }, { u: 0.365, v: 0.460 }, { u: 0.445, v: 0.435 },
    { u: 0.575, v: 0.435 }, { u: 0.760, v: 0.555 }, { u: 0.630, v: 0.735 },
    { u: 0.465, v: 0.740 }, { u: 0.445, v: 0.625 }, { u: 0.315, v: 0.585 }
  ];

  const WALK_POLY_BATH = [
    { u: 0.215, v: 0.585 }, { u: 0.365, v: 0.585 }, { u: 0.535, v: 0.525 },
    { u: 0.620, v: 0.515 }, { u: 0.735, v: 0.575 }, { u: 0.790, v: 0.635 },
    { u: 0.630, v: 0.765 }, { u: 0.440, v: 0.775 }, { u: 0.265, v: 0.680 }
  ];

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

  function isBlocked(u, v) {
    const poly = currentFloor === 'B1' ? WALK_POLY_B1 : (currentFloor === 'B1_BATH' ? WALK_POLY_BATH : WALK_POLY_1F);
    return !pointInPoly(u, v, poly);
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
    if (b1LazyLoaded) return;
    b1LazyLoaded = true;
    [baseB1El, bathB1El, chairB1El].forEach(el => {
      if (!el) return;
      const ds = el.getAttribute('data-src');
      if (ds) el.src = ds;
    });
  }

  function switchFloor(targetFloor, onArrived = null) {
    if (targetFloor === currentFloor) {
      if (typeof onArrived === 'function') onArrived();
      return;
    }
    if (targetFloor === 'B1' || targetFloor === 'B1_BATH') ensureB1AssetsLoaded();

    const prevFloor = currentFloor;
    floorFadeEl.classList.add('is-dark');
    setTimeout(() => {
      currentFloor = targetFloor;
      vaseClickCount = 0;
      clearTimeout(vaseClickResetTimer);
      hoveredSpot = null;
      hoveringVase = false;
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
      const isAnyB1 = !is1F;

      base1fEl.style.opacity = is1F ? '1' : '0';
      trapdoorEl.style.opacity = (is1F && trapdoorOpen) ? '1' : '0';
      glass1fEl.style.opacity = is1F ? '1' : '0';
      stickyHostEl.style.display = is1F ? '' : 'none';

      baseB1El.style.opacity = isB1Main ? '1' : '0';
      if (bathB1El) bathB1El.style.opacity = isBath ? '1' : '0';
      floorBadgeEl.style.display = isAnyB1 ? 'inline-flex' : 'none';
      if (floorLabelEl) floorLabelEl.textContent = isBath ? 'BATH · ↑ 1F' : 'B1 · ↑ 1F';
      document.body.classList.toggle('is-floor-b1', isAnyB1);

      if (isB1Main) {
        if (prevFloor === 'B1_BATH') {
          player.u = 0.265; player.v = 0.575;
          player.targetU = 0.265; player.targetV = 0.575;
          player.facing = 1;
        } else {
          player.u = 0.59; player.v = 0.54;
          player.targetU = 0.59; player.targetV = 0.54;
          player.facing = -1;
          if (window.CabinUI && typeof window.CabinUI.onEnterBasement === 'function') {
            window.CabinUI.onEnterBasement('B1', { from1F: prevFloor === '1F' });
          }
          window.CabinUI.showToast('Welcome to Sector B1 · Secret Loft ✦');
        }
        if (isAdminUser() && window.CabinUI && typeof window.CabinUI.scheduleAuthorStatusSync === 'function') {
          window.CabinUI.scheduleAuthorStatusSync('idle', 'B1');
        }
      } else if (isBath) {
        player.u = 0.265; player.v = 0.610;
        player.targetU = 0.265; player.targetV = 0.610;
        player.facing = 1;
        window.CabinUI.showToast('B1 Private Bathroom · Sunken Moonlit Window ☾');
        if (isAdminUser() && window.CabinUI && typeof window.CabinUI.scheduleAuthorStatusSync === 'function') {
          window.CabinUI.scheduleAuthorStatusSync('idle', 'B1_BATH');
        }
      } else {
        trapdoorOpen = false;
        trapdoorEl.style.opacity = '0';
        remotePlayers.clear();
        lastRemoteLabelSig = '';
        if (remotePlayersHostEl) remotePlayersHostEl.innerHTML = '';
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

  let lastLabelSig = '';
  function syncTopLayerLabels() {
    const spots = getActiveSpots();
    const activeSpots = [];
    for (const spot of spots) {
      const isHover = hoveredSpot && hoveredSpot.id === spot.id;
      const isActive = player.activeSpot && player.activeSpot.id === spot.id && !player.isMoving;
      const isNear = Math.hypot(player.u - spot.standU, player.v - spot.standV) < 0.075;
      if (isHover || isActive || isNear) {
        activeSpots.push({ spot, showCta: Boolean(spot.cta && (isActive || isHover)) });
      }
    }
    const sig = currentFloor + '|' + activeSpots.map(x => `${x.spot.id}:${x.showCta ? 1 : 0}`).join('|');
    if (sig === lastLabelSig) return;
    lastLabelSig = sig;

    labelsHostEl.innerHTML = activeSpots.map(({ spot, showCta }) => `
      <button type="button" class="spot-label-pill"
        data-spot-id="${spot.id}"
        style="left:${(spot.labelU * 100).toFixed(2)}%;top:${(spot.labelV * 100).toFixed(2)}%;">
        <span class="spot-label-name">${spot.label}</span>
        ${showCta ? `<span class="spot-label-cta">${spot.cta}</span>` : ''}
      </button>
    `).join('');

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

  function syncMobileSpotBar() {
    if (!mobileBarEl) return;
    const activeId = (player.pendingSpot && player.pendingSpot.id) || (player.activeSpot && player.activeSpot.id) || '';
    const sig = `${currentFloor}|${activeId}`;
    if (sig === lastMobileBarSig) return;
    lastMobileBarSig = sig;
    const items = currentFloor === 'B1'
      ? MOBILE_QUICK_ITEMS_B1
      : (currentFloor === 'B1_BATH' ? MOBILE_QUICK_ITEMS_BATH : MOBILE_QUICK_ITEMS_1F);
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

  function focusSpot(spotId) {
    const spot = getActiveSpots().find(s => s.id === spotId);
    if (!spot) return;
    cameraPan.followPlayer = true;
    if (player.activeSpot && player.activeSpot.id === spot.id && !player.isMoving && spot.openModal) {
      spot.openModal();
      return;
    }
    leaveSpecialPoseIfNeeded();
    player.targetU = spot.standU;
    player.targetV = spot.standV;
    player.pendingSpot = spot;
    if (spot.id === 'stairs_up') switchFloor('1F');
    else if (spot.id === 'bathroom_door') switchFloor('B1_BATH');
    else if (spot.id === 'bath_exit') switchFloor('B1');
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

      if (hoveringVase || now < butterfly.clueUntil || now < vasePulseUntil) {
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
      const mx = 0.506 * stageW, my = 0.255 * stageH, mSz = 160 * stageScale;
      ctx.globalAlpha = 0.24 + 0.12 * Math.sin(now * 0.003);
      ctx.drawImage(GLOW_CYAN, mx - mSz * 0.5, my - mSz * 0.5, mSz, mSz);
      ctx.globalAlpha = 1;

      const st = window.CabinUI.getState();
      const b1Playing = Boolean(window.CabinUI.isB1AudioPlaying && window.CabinUI.isB1AudioPlaying());
      if (b1Playing || player.pose === 'music') {
        const vx = 0.365 * stageW, vy = 0.345 * stageH, vSz = 96 * stageScale;
        ctx.globalAlpha = 0.45 + 0.22 * Math.sin(now * 0.005);
        ctx.drawImage(GLOW_AMBER, vx - vSz * 0.5, vy - vSz * 0.5, vSz, vSz);
        ctx.globalAlpha = 1;
        if (Math.random() < dt * 1.4 && musicNotes.length < 5) {
          musicNotes.push({ u: 0.365 + (Math.random() - 0.5) * 0.025, v: 0.33, sym: Math.random() > 0.5 ? '♪' : '♫', born: now });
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
          const x0 = (0.312 + i * 0.017) * stageW;
          const y0 = (0.275 + ph * 0.045) * stageH;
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

  function getRudyNpcPosition() {
    if (isAdminUser() || currentFloor === '1F') return null;
    const st = window.CabinUI && typeof window.CabinUI.getRudyStatus === 'function'
      ? window.CabinUI.getRudyStatus()
      : null;
    if (!st || st.room !== currentFloor) return null;
    const mapB1 = {
      desk: { u: 0.506, v: 0.398, pose: 'desk', facing: 1 },
      sleep: { u: 0.295, v: 0.645, pose: 'sleep', facing: 1 },
      music: { u: 0.388, v: 0.475, pose: 'music', facing: -1 },
      idle: { u: 0.555, v: 0.565, pose: 'idle', facing: -1 }
    };
    const mapBath = {
      shower: { u: 0.375, v: 0.510, pose: 'shower', facing: 1 },
      toilet: { u: 0.668, v: 0.790, pose: 'toilet', facing: -1 },
      mirror: { u: 0.755, v: 0.605, pose: 'mirror', facing: 1 },
      idle: { u: 0.505, v: 0.635, pose: 'idle', facing: -1 }
    };
    const tbl = currentFloor === 'B1_BATH' ? mapBath : mapB1;
    return tbl[st.pose] || tbl.idle;
  }

  function drawShowerSteamOverlay(now) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0.255 * stageW, 0.205 * stageH);
    ctx.lineTo(0.415 * stageW, 0.290 * stageH);
    ctx.lineTo(0.520 * stageW, 0.240 * stageH);
    ctx.lineTo(0.520 * stageW, 0.555 * stageH);
    ctx.lineTo(0.375 * stageW, 0.680 * stageH);
    ctx.lineTo(0.255 * stageW, 0.605 * stageH);
    ctx.closePath();
    ctx.fillStyle = 'rgba(215, 228, 244, 0.28)';
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      const ph = (now * 0.00055 + i * 0.17) % 1;
      const sx = (0.31 + (i % 3) * 0.06 + Math.sin(now * 0.002 + i) * 0.015) * stageW;
      const sy = (0.56 - ph * 0.26) * stageH;
      const sr = (18 + ph * 14) * stageScale;
      ctx.fillStyle = `rgba(240, 248, 255, ${(Math.sin(ph * Math.PI) * 0.22).toFixed(2)})`;
      ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawCharacterSprite(now, u, v, pose, facing, isMoving, walkFrame, isNpc = false) {
    let key = 'idle';
    if (isMoving) key = `walk_${walkFrame}`;
    else if (['desk', 'sleep', 'window', 'music', 'photos', 'shower', 'toilet', 'mirror'].includes(pose)) key = pose;

    const img = MIA[key] || MIA.idle;
    const px = u * stageW;
    const py = v * stageH;
    const depthScale = 0.88 + (v - 0.45) * 0.44;
    let targetH = stageH * 0.145 * depthScale;
    let bob = Math.sin(now * 0.003 + (isNpc ? 1.4 : 0)) * 1.0;
    let sway = 0;

    if (isMoving) {
      bob = (walkFrame === 1 || walkFrame === 3) ? -3.2 * stageScale : 0;
    } else if (pose === 'music') {
      sway = Math.sin(now * 0.0045) * 0.045;
      bob = Math.abs(Math.sin(now * 0.0045)) * -2.2 * stageScale;
    } else if (pose === 'sleep') {
      targetH = stageH * 0.112;
      bob = Math.sin(now * 0.0018) * 1.1;
    } else if (pose === 'desk') {
      targetH = stageH * (currentFloor !== '1F' ? 0.125 : 0.132);
      bob = Math.sin(now * 0.005) * 0.8;
    } else if (pose === 'shower') {
      targetH = stageH * 0.138;
      bob = Math.sin(now * 0.004) * 1.4;
    } else if (pose === 'toilet') {
      targetH = stageH * 0.142;
      bob = Math.sin(now * 0.0022) * 0.6;
    } else if (pose === 'mirror') {
      targetH = stageH * 0.148 * depthScale;
      bob = Math.sin(now * 0.0038) * 1.1;
    }

    if (!['sleep', 'desk', 'toilet'].includes(pose)) {
      const sw = 40 * stageScale * depthScale;
      ctx.drawImage(GLOW_SHADOW, px - sw * 0.5, py - sw * 0.21, sw, sw * 0.42);
    }

    if (img && img.complete && img.naturalWidth > 0) {
      const drawW = targetH * (img.naturalWidth / img.naturalHeight);
      ctx.save();
      ctx.translate(px, py + bob);
      if (sway) ctx.rotate(sway);

      let flipX = false;
      if (isMoving && facing > 0) flipX = true;
      if (pose === 'desk' && currentFloor === '1F') flipX = true;
      if (pose === 'sleep' && currentFloor === '1F') flipX = true;
      if (pose === 'photos') flipX = true;
      if (pose === 'mirror') flipX = true;
      if (flipX) ctx.scale(-1, 1);

      const anchorY = pose === 'sleep' ? -targetH * 0.55 : (pose === 'toilet' ? -targetH * 0.84 : -targetH * 0.94);
      ctx.drawImage(img, -drawW * 0.5, anchorY, drawW, targetH);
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
  function syncRudyNpcLabel(rudyPos) {
    if (!rudyNpcHostEl) return;
    const st = rudyPos && window.CabinUI && typeof window.CabinUI.getRudyStatus === 'function'
      ? window.CabinUI.getRudyStatus()
      : null;
    if (!rudyPos || !st) {
      if (lastRudySig !== '') {
        lastRudySig = '';
        rudyNpcHostEl.innerHTML = '';
      }
      return;
    }
    const labels = {
      desk: 'Rudy · Working 💻',
      sleep: 'Rudy · Sleeping 💤',
      shower: 'Rudy · Showering 🚿',
      toilet: 'Rudy · Restroom 📱',
      mirror: 'Rudy · Getting Ready ✨',
      music: 'Rudy · Listening ♪',
      idle: 'Rudy · Online ✦'
    };
    const text = labels[rudyPos.pose] || 'Rudy · Online';
    const sig = `${currentFloor}|${rudyPos.u}|${rudyPos.v}|${text}`;
    if (sig === lastRudySig) return;
    lastRudySig = sig;
    rudyNpcHostEl.innerHTML = `
      <button type="button" class="rudy-npc-pill"
        style="left:${(rudyPos.u * 100).toFixed(2)}%;top:${((rudyPos.v - 0.145) * 100).toFixed(2)}%;">
        <span class="rudy-npc-dot"></span>
        <span>${text}</span>
      </button>
    `;
    const btn = rudyNpcHostEl.querySelector('.rudy-npc-pill');
    if (btn) {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        btn.blur();
        if (window.CabinUI && typeof window.CabinUI.openRudyInteractModal === 'function') {
          window.CabinUI.openRudyInteractModal();
        }
      });
    }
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
      if (lastRemoteLabelSig !== '') {
        lastRemoteLabelSig = '';
        remotePlayersHostEl.innerHTML = '';
      }
      return;
    }
    const sig = currentFloor + '|' + remotes.map(p => `${p.sid}:${Math.round(p.curU * 180)}:${Math.round(p.curV * 180)}:${p.pose}:${p.waveUntil > now ? 1 : 0}`).join('|');
    if (sig === lastRemoteLabelSig) return;
    lastRemoteLabelSig = sig;
    remotePlayersHostEl.innerHTML = remotes.map(p => {
      const icon = p.role === 'admin' ? '✦' : (p.role === 'friend' ? '🔑' : (p.role === 'master' ? '🛡' : '⏱'));
      const wave = p.waveUntil > now ? ' 👋' : '';
      const cls = p.role === 'admin' ? 'is-admin' : (p.role === 'temp' ? 'is-temp' : '');
      const cleanLabel = String(p.label || 'Guest').replace(/[<>&"']/g, '').slice(0, 20);
      return `<button type="button" class="remote-player-pill ${cls}" data-sid="${p.sid}" style="left:${(p.curU * 100).toFixed(2)}%;top:${((p.curV - 0.145) * 100).toFixed(2)}%;"><span>${icon}</span><span>${cleanLabel}${wave}</span></button>`;
    }).join('');
    remotePlayersHostEl.querySelectorAll('.remote-player-pill').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        btn.blur();
        const sid = btn.getAttribute('data-sid');
        const target = remotePlayers.get(sid);
        if (target && window.CabinUI && typeof window.CabinUI.sendRealtimeWave === 'function') {
          window.CabinUI.sendRealtimeWave(sid, target.label);
        }
      });
    });
  }

  function renderCanvas(now, dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, stageW, stageH);

    if (currentFloor === '1F') drawWindowEffects1F(now, dt);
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
      { u: player.u, v: player.v, pose: player.pose, facing: player.facing, moving: player.isMoving, frame: player.walkFrame, npc: false, tempAlpha: 1 }
    ];
    if (rudyPos) {
      actors.push({ u: rudyPos.u, v: rudyPos.v, pose: rudyPos.pose, facing: rudyPos.facing, moving: false, frame: 0, npc: true, tempAlpha: 1 });
    }
    for (const rp of remotes) {
      actors.push({ u: rp.curU, v: rp.curV, pose: rp.pose || 'idle', facing: rp.facing || 1, moving: rp.moving, frame: rp.walkFrame || 0, npc: false, tempAlpha: rp.role === 'temp' ? 0.84 : 1 });
    }
    actors.sort((a, b) => a.v - b.v);

    let needShowerSteam = false;
    for (const a of actors) {
      ctx.save();
      if (a.tempAlpha < 1) ctx.globalAlpha = a.tempAlpha;
      drawCharacterSprite(now, a.u, a.v, a.pose, a.facing, a.moving, a.frame, a.npc);
      ctx.restore();
      if (currentFloor === 'B1_BATH' && a.pose === 'shower') needShowerSteam = true;
    }
    if (needShowerSteam) drawShowerSteamOverlay(now);
  }

  function syncGpuLayers(now) {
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

    chair1fEl.style.opacity = (currentFloor === '1F' && player.pose === 'desk') ? '1' : '0';
    bed1fEl.style.opacity = (currentFloor === '1F' && !trapdoorOpen && player.pose === 'sleep') ? '1' : '0';
    const remotes = getVisibleRemotePlayers(now);
    const rudyPos = remotes.some(r => r.role === 'admin') ? null : getRudyNpcPosition();
    const someoneAtB1Desk = currentFloor === 'B1' && (
      player.pose === 'desk' ||
      (rudyPos && rudyPos.pose === 'desk') ||
      remotes.some(r => r.pose === 'desk')
    );
    chairB1El.style.opacity = someoneAtB1Desk ? '1' : '0';
  }

  function leaveSpecialPoseIfNeeded() {
    if (['desk', 'sleep', 'shower', 'toilet'].includes(player.pose) || isBlocked(player.u, player.v)) {
      if (!isBlocked(player.exitPoint.u, player.exitPoint.v)) {
        player.u = player.exitPoint.u;
        player.v = player.exitPoint.v;
      } else {
        player.u = currentFloor === 'B1_BATH' ? 0.48 : (currentFloor === 'B1' ? 0.54 : 0.49);
        player.v = currentFloor === 'B1_BATH' ? 0.64 : (currentFloor === 'B1' ? 0.58 : 0.58);
      }
      player.pose = 'idle';
    }
  }

  function normalizeMoveKey(key) {
    return typeof key === 'string' && key.length === 1 ? key.toLowerCase() : key;
  }

  function tick(now) {
    const dt = Math.min(0.05, Math.max(0.004, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    const pLerp = Math.min(1, dt * 6.5);
    parallax.x += (parallax.tx - parallax.x) * pLerp;
    parallax.y += (parallax.ty - parallax.y) * pLerp;

    const modalBlocking = window.CabinUI && typeof window.CabinUI.isModalOpen === 'function' && window.CabinUI.isModalOpen();
    if (modalBlocking && keysDown.size > 0) keysDown.clear();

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
      player.targetU = player.u; player.targetV = player.v;
      player.isMoving = true; player.pose = 'walk'; player.activeSpot = null;
      player.pendingSpot = null;
      player.idleSince = now;
    } else {
      const du = player.targetU - player.u, dv = player.targetV - player.v;
      const dist = Math.hypot(du, dv);
      if (dist > 0.005) {
        const spd = Math.min(moveStep, dist);
        if (Math.abs(du) > 0.001) player.facing = du >= 0 ? 1 : -1;
        const nu = player.u + (du / dist) * spd, nv = player.v + (dv / dist) * spd;
        const allowSpecial = Boolean(player.pendingSpot);
        let moved = false;
        if (allowSpecial || !isBlocked(nu, player.v)) { player.u = nu; moved = true; }
        if (allowSpecial || !isBlocked(player.u, nv)) { player.v = nv; moved = true; }
        if (!moved) { player.targetU = player.u; player.targetV = player.v; }
        player.isMoving = moved;
        player.pose = moved ? 'walk' : 'idle';
        player.idleSince = now;
      } else {
        player.isMoving = false;
        if (player.pendingSpot) {
          const spot = player.pendingSpot;
          player.pendingSpot = null;
          player.pose = spot.arrivePose || 'idle';
          if (spot.arriveFacing) player.facing = spot.arriveFacing;
          player.activeSpot = spot;
          player.exitPoint = { u: spot.exitU, v: spot.exitV };
          if (spot.id === 'bed' || spot.id === 'b1_bed') {
            if (canUseFacilities() || spot.id === 'bed') {
              window.CabinUI.showToast('Sweet dreams... Click floor to wake up ✦');
            } else if (spot.openModal) {
              spot.openModal();
            }
          } else if (spot.id === 'trapdoor') {
            openTrapdoorAccess();
          } else if (spot.id === 'stairs_up') {
            switchFloor('1F');
          } else if (spot.id === 'bathroom_door') {
            switchFloor('B1_BATH');
          } else if (spot.id === 'bath_exit') {
            switchFloor('B1');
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
      const livePose = ['desk', 'sleep', 'shower', 'toilet', 'mirror', 'music'].includes(player.pose) ? player.pose : 'idle';
      if (window.CabinUI && typeof window.CabinUI.scheduleAuthorStatusSync === 'function') {
        window.CabinUI.scheduleAuthorStatusSync(livePose, currentFloor);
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

    // Interpolate remote multiplayer characters smoothly at 60fps
    const rpLerp = Math.min(1, dt * 11);
    for (const p of remotePlayers.values()) {
      if (p.floor !== currentFloor) continue;
      const dist = Math.hypot(p.targetU - p.curU, p.targetV - p.curV);
      p.curU += (p.targetU - p.curU) * rpLerp;
      p.curV += (p.targetV - p.curV) * rpLerp;
      if (dist > 0.004 || p.pose === 'walk') {
        p.moving = true;
        p.walkTimer = (p.walkTimer || 0) + dt;
        if (p.walkTimer >= 0.13) {
          p.walkTimer = 0;
          p.walkFrame = ((p.walkFrame || 0) + 1) % 4;
        }
      } else {
        p.moving = false;
        p.walkTimer = 0;
        p.walkFrame = 0;
      }
    }

    // Broadcast local position/pose (6Hz while moving, immediate on stop/pose/room change; 0 while idle on 1F)
    if (currentFloor !== '1F' && window.CabinUI && typeof window.CabinUI.broadcastPlayerState === 'function') {
      const poseSig = `${currentFloor}|${player.pose}|${player.facing}`;
      const stateChanged = currentFloor !== lastBroadcastFloor || poseSig !== lastBroadcastPoseSig;
      if (player.isMoving || stateChanged) {
        lastBroadcastFloor = currentFloor;
        lastBroadcastPoseSig = poseSig;
        window.CabinUI.broadcastPlayerState(
          { floor: currentFloor, u: player.u, v: player.v, facing: player.facing, pose: player.pose },
          stateChanged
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

    if (isPointInVase(sx, sy)) {
      handleVaseTap();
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
    if (!isBlocked(nu, nv)) {
      leaveSpecialPoseIfNeeded();
      cameraPan.followPlayer = true;
      player.targetU = nu; player.targetV = nv;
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

    let hoveringNpc = false;
    const npc = getRudyNpcPosition();
    if (npc) {
      hoveringNpc = Math.hypot(sx - npc.u * stageW, sy - (npc.v - 0.055) * stageH) < 38 * stageScale;
    }

    let found = null;
    if (!hoveringVase && !hoveringNpc) {
      for (const spot of getActiveSpots()) {
        if (Math.hypot(sx - spot.u * stageW, sy - spot.v * stageH) < spot.hitR * stageScale) { found = spot; break; }
      }
    }
    hoveredSpot = found;
    canvas.style.cursor = (found || hoveringVase || hoveringNpc) ? 'pointer' : 'default';
  });

  viewportEl.addEventListener('pointerdown', (e) => {
    if (window.CabinUI.isModalOpen()) return;
    if (e.target && e.target.closest && e.target.closest('.wall-sticky, .spot-label-pill')) {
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
    const room = targetRoom === 'B1_BATH' ? 'B1_BATH' : 'B1';
    const spotMap = {
      desk: 'monitor',
      sleep: 'b1_bed',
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
        player.u = spot.standU;
        player.v = spot.standV;
        player.targetU = spot.standU;
        player.targetV = spot.standV;
        player.pose = spot.arrivePose || pose;
        if (spot.arriveFacing) player.facing = spot.arriveFacing;
        player.activeSpot = spot;
        player.exitPoint = { u: spot.exitU, v: spot.exitV };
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
    const nextFloor = (data.floor === 'B1_BATH' || data.floor === 'B1') ? data.floor : 'B1';
    if (!prev || prev.floor !== nextFloor) {
      remotePlayers.set(data.sid, {
        sid: data.sid,
        label: String(data.label || 'Guest').slice(0, 20),
        role: String(data.role || 'temp'),
        floor: nextFloor,
        curU: nextU, curV: nextV,
        targetU: nextU, targetV: nextV,
        facing: Number(data.facing) === -1 ? -1 : 1,
        pose: String(data.pose || 'idle'),
        moving: false, walkTimer: 0, walkFrame: 0,
        waveUntil: prev ? prev.waveUntil : 0,
        lastSeen: now
      });
    } else {
      prev.label = String(data.label || prev.label || 'Guest').slice(0, 20);
      prev.role = String(data.role || prev.role || 'temp');
      prev.targetU = nextU;
      prev.targetV = nextV;
      prev.facing = Number(data.facing) === -1 ? -1 : 1;
      prev.pose = String(data.pose || 'idle');
      prev.lastSeen = now;
    }
  }

  function removeRemotePlayer(sid) {
    if (!sid) return;
    remotePlayers.delete(sid);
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
    returnUpstairs: () => switchFloor('1F'),
    getFloor: () => currentFloor,
    getLocalSyncState: () => ({ floor: currentFloor, u: player.u, v: player.v, facing: player.facing, pose: player.pose }),
    upsertRemotePlayer,
    removeRemotePlayer,
    triggerRemoteWave,
    focusSpot,
    applyAuthorPreset,
    getEnv: () => ({ ...cabinEnv }),
    setEnv: (next = {}) => {
      if (['clear', 'rain', 'snow', 'meteor'].includes(next.weather)) cabinEnv.weather = next.weather;
      if (['midnight', 'amber', 'aurora'].includes(next.lighting)) cabinEnv.lighting = next.lighting;
      if (['off', 'fresh', 'forest', 'warm'].includes(next.hvac)) cabinEnv.hvac = next.hvac;
    }
  };
})();
