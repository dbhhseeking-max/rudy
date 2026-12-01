/* ==========================================================================
   2.5D GPU-LAYERED CABIN ENGINE (cabin/engine.js)
   - Floor 1F (Moonlit Loft) + Butterfly Clue + Bedside Vase -> Floor B1
   - 1F Weather (Clear / Rain / Snow / Meteor) & Lighting controlled from B1
   - Admin auto-bypass on trapdoor + privacy-safe visit funnel tracking
   ========================================================================== */
window.CabinEngine = (() => {
  const ASSET_VER = '?v=20261202-3';
  const stageEl = document.getElementById('cabin-stage');
  const floorFadeEl = document.getElementById('floor-fade');
  const base1fEl = document.getElementById('layer-room-base');
  const trapdoorEl = document.getElementById('layer-room-trapdoor');
  const chair1fEl = document.getElementById('layer-room-chair');
  const bed1fEl = document.getElementById('layer-room-bed');
  const glass1fEl = document.getElementById('layer-room-glass');
  const baseB1El = document.getElementById('layer-b1-base');
  const chairB1El = document.getElementById('layer-b1-chair');
  const glassB1El = document.getElementById('layer-b1-glass');
  const stickyHostEl = document.getElementById('glass-sticky-host');
  const bflyEl = document.getElementById('cabin-butterfly');
  const labelsHostEl = document.getElementById('stage-labels-host');
  const floorBadgeEl = document.getElementById('hud-floor-badge');
  const hintTextEl = document.getElementById('hud-hint-text');
  const canvas = document.getElementById('cabin-canvas');
  const ctx = canvas.getContext('2d', { alpha: true });

  let stageW = 1100, stageH = 614, stageScale = 1, dpr = 1;
  let lastFrameTime = performance.now();

  let currentFloor = '1F'; // '1F' | 'B1'
  let trapdoorOpen = false;
  let b1LazyLoaded = false;

  // 1F Environment State (Controlled from B1 Command Deck)
  const cabinEnv = {
    weather: 'clear',   // 'clear' | 'rain' | 'snow' | 'meteor'
    lighting: 'midnight' // 'midnight' | 'amber' | 'aurora'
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
  ['idle', 'walk_0', 'walk_1', 'walk_2', 'walk_3', 'desk', 'sleep', 'window', 'music', 'photos'].forEach(k => {
    const img = new Image();
    img.src = `./assets/mia/${k}.png${ASSET_VER}`;
    MIA[k] = img;
  });

  const parallax = { tx: 0, ty: 0, x: 0, y: 0 };
  let hoveredSpot = null;
  let hoveringVase = false;

  // Secret bedside vase hotspot (NO label, NO resting dot — subtle hover glint + butterfly clue!)
  const SECRET_VASE = { u: 0.858, v: 0.460, hitR: 28 };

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

  const butterfly = {
    u: 0.56, v: 0.49, angle: 0,
    clueUntil: 0,
    nextClueAt: performance.now() + 9000
  };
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
      standU: 0.365, standV: 0.495, exitU: 0.375, exitV: 0.515,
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
      standU: 0.635, standV: 0.465, exitU: 0.615, exitV: 0.495,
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

  const SPOTS_B1 = [
    {
      id: 'monitor', label: 'Command Deck · Monitor', cta: 'Open Console ↗',
      u: 0.508, v: 0.255, labelU: 0.508, labelV: 0.14, hitR: 68,
      standU: 0.508, standV: 0.398, exitU: 0.508, exitV: 0.485,
      arrivePose: 'desk', arriveFacing: 1,
      openModal: () => window.CabinUI.openMonitorModal()
    },
    {
      id: 'archive', label: 'Secret Archive · Vault', cta: 'Open Vault ↗',
      u: 0.295, v: 0.375, labelU: 0.295, labelV: 0.24, hitR: 68,
      standU: 0.365, standV: 0.525, exitU: 0.385, exitV: 0.545,
      arrivePose: 'photos', arriveFacing: -1,
      openModal: () => window.CabinUI.openArchiveModal()
    },
    {
      id: 'stairs_up', label: 'Return to 1F · Loft ↑', cta: 'Go Upstairs ↑',
      u: 0.685, v: 0.335, labelU: 0.685, labelV: 0.21, hitR: 66,
      standU: 0.615, standV: 0.495, exitU: 0.585, exitV: 0.525,
      arrivePose: 'window', arriveFacing: 1,
      openModal: () => switchFloor('1F')
    }
  ];

  const WALK_POLY_1F = [
    { u: 0.355, v: 0.525 }, { u: 0.435, v: 0.460 }, { u: 0.540, v: 0.435 },
    { u: 0.655, v: 0.475 }, { u: 0.695, v: 0.530 }, { u: 0.625, v: 0.645 },
    { u: 0.515, v: 0.715 }, { u: 0.410, v: 0.700 }, { u: 0.340, v: 0.615 }
  ];

  const WALK_POLY_B1 = [
    { u: 0.295, v: 0.575 }, { u: 0.440, v: 0.455 }, { u: 0.595, v: 0.465 },
    { u: 0.765, v: 0.575 }, { u: 0.625, v: 0.735 }, { u: 0.405, v: 0.735 }
  ];

  function openTrapdoorAccess() {
    if (window.CabinUI && typeof window.CabinUI.isAuthor === 'function' && window.CabinUI.isAuthor()) {
      window.CabinUI.showToast('Admin clearance verified · Entering B1 ✦');
      switchFloor('B1');
      return;
    }
    window.CabinUI.openKeypadModal();
  }

  function getActiveSpots() {
    if (currentFloor === 'B1') return SPOTS_B1;
    const isAdmin = window.CabinUI && typeof window.CabinUI.isAuthor === 'function' && window.CabinUI.isAuthor();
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
    return !pointInPoly(u, v, currentFloor === 'B1' ? WALK_POLY_B1 : WALK_POLY_1F);
  }

  function resizeStage() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (vw < 10 || vh < 10) {
      requestAnimationFrame(resizeStage);
      return;
    }
    const imgRatio = 1376 / 768;
    if (vw / Math.max(1, vh) > imgRatio) {
      stageH = Math.min(vh * 0.96, 820);
      stageW = stageH * imgRatio;
    } else {
      stageW = Math.min(vw * 0.98, 1360);
      stageH = stageW / imgRatio;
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
    [baseB1El, chairB1El, glassB1El].forEach(el => {
      const ds = el.getAttribute('data-src');
      if (ds) el.src = ds;
    });
  }

  function switchFloor(targetFloor) {
    if (targetFloor === currentFloor) return;
    if (targetFloor === 'B1') ensureB1AssetsLoaded();

    floorFadeEl.classList.add('is-dark');
    setTimeout(() => {
      currentFloor = targetFloor;
      hoveredSpot = null;
      hoveringVase = false;
      player.activeSpot = null;
      player.pendingSpot = null;
      player.isMoving = false;
      player.pose = 'idle';
      lastLabelSig = '';

      const isB1 = currentFloor === 'B1';
      base1fEl.style.opacity = isB1 ? '0' : '1';
      trapdoorEl.style.opacity = (!isB1 && trapdoorOpen) ? '1' : '0';
      glass1fEl.style.opacity = isB1 ? '0' : '1';
      stickyHostEl.style.display = isB1 ? 'none' : '';
      bflyEl.style.opacity = isB1 ? '0.65' : '1';

      baseB1El.style.opacity = isB1 ? '1' : '0';
      glassB1El.style.opacity = isB1 ? '1' : '0';
      floorBadgeEl.style.display = isB1 ? 'inline-flex' : 'none';

      if (isB1) {
        player.u = 0.59; player.v = 0.52;
        player.targetU = 0.59; player.targetV = 0.52;
        player.facing = -1;
        hintTextEl.innerHTML = '<span class="hint-desktop-only">Sector B1 · </span>Click Command Deck, Secret Archive or Stairs ↑';
        if (window.CabinUI && typeof window.CabinUI.onEnterBasement === 'function') {
          window.CabinUI.onEnterBasement();
        }
        window.CabinUI.showToast('Welcome to Sector B1 · Secret Control Room ✦');
      } else {
        trapdoorOpen = false;
        trapdoorEl.style.opacity = '0';
        player.u = 0.56; player.v = 0.58;
        player.targetU = 0.56; player.targetV = 0.58;
        player.facing = -1;
        hintTextEl.innerHTML = '<span class="hint-desktop-only">Click floor or WASD to stroll · </span>Click desk, photos, vinyl, window or bed';
        if (window.CabinUI && typeof window.CabinUI.onLeaveBasement === 'function') {
          window.CabinUI.onLeaveBasement();
        }
      }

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
      <button type="button" class="spot-label-pill font-mono-code"
        data-spot-id="${spot.id}"
        style="left:${(spot.labelU * 100).toFixed(2)}%;top:${(spot.labelV * 100).toFixed(2)}%;">
        <span>${spot.label}</span>
        ${showCta ? `<span class="spot-label-cta">${spot.cta}</span>` : ''}
      </button>
    `).join('');

    labelsHostEl.querySelectorAll('.spot-label-pill').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = btn.getAttribute('data-spot-id');
        const spot = getActiveSpots().find(s => s.id === id);
        if (spot && spot.openModal) spot.openModal();
      });
    });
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

      if (hoveringVase || now < butterfly.clueUntil) {
        const vx = SECRET_VASE.u * stageW, vy = SECRET_VASE.v * stageH;
        const vs = (hoveringVase ? 44 : 36) * stageScale;
        ctx.globalAlpha = hoveringVase ? 0.55 : (0.28 + 0.18 * Math.sin(now * 0.008));
        ctx.drawImage(hoveringVase ? GLOW_CYAN : GLOW_GOLD, vx - vs * 0.5, vy - vs * 0.5, vs, vs);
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
    } else {
      const mx = 0.508 * stageW, my = 0.245 * stageH, mSz = 160 * stageScale;
      ctx.globalAlpha = 0.28 + 0.14 * Math.sin(now * 0.003);
      ctx.drawImage(GLOW_CYAN, mx - mSz * 0.5, my - mSz * 0.5, mSz, mSz);
      ctx.globalAlpha = 1;
    }

    for (const dm of dustMotes) {
      dm.v -= dm.sp * dt;
      if (dm.v < 0.18) { dm.v = 0.78; dm.u = 0.22 + Math.random() * 0.62; }
      const dx = (dm.u + Math.sin(now * 0.0008 + dm.phase) * 0.008) * stageW;
      const dy = dm.v * stageH;
      const da = 0.15 + 0.15 * Math.sin(now * 0.0018 + dm.phase);
      ctx.fillStyle = currentFloor === 'B1' ? `rgba(145, 225, 255, ${da.toFixed(2)})` : `rgba(255, 238, 198, ${da.toFixed(2)})`;
      const ds = dm.r * stageScale * 1.5;
      ctx.fillRect(dx, dy, ds, ds);
    }
  }

  function drawMia(now) {
    let key = 'idle';
    if (player.isMoving) key = `walk_${player.walkFrame}`;
    else if (['desk', 'sleep', 'window', 'music', 'photos'].includes(player.pose)) key = player.pose;

    const img = MIA[key] || MIA.idle;
    const px = player.u * stageW;
    const py = player.v * stageH;
    const depthScale = 0.88 + (player.v - 0.45) * 0.44;
    let targetH = stageH * 0.145 * depthScale;
    let bob = Math.sin(now * 0.003) * 1.0;
    let sway = 0;

    if (player.isMoving) {
      bob = (player.walkFrame === 1 || player.walkFrame === 3) ? -3.2 * stageScale : 0;
    } else if (player.pose === 'music') {
      sway = Math.sin(now * 0.0045) * 0.045;
      bob = Math.abs(Math.sin(now * 0.0045)) * -2.2 * stageScale;
    } else if (player.pose === 'sleep') {
      targetH = stageH * 0.112;
      bob = Math.sin(now * 0.0018) * 1.1;
    } else if (player.pose === 'desk') {
      targetH = stageH * (currentFloor === 'B1' ? 0.125 : 0.132);
      bob = Math.sin(now * 0.005) * 0.8;
    }

    if (player.pose !== 'sleep' && player.pose !== 'desk') {
      const sw = 40 * stageScale * depthScale;
      ctx.drawImage(GLOW_SHADOW, px - sw * 0.5, py - sw * 0.21, sw, sw * 0.42);
    }

    if (img && img.complete && img.naturalWidth > 0) {
      const drawW = targetH * (img.naturalWidth / img.naturalHeight);
      ctx.save();
      ctx.translate(px, py + bob);
      if (sway) ctx.rotate(sway);

      let flipX = false;
      if (player.isMoving && player.facing > 0) flipX = true;
      if (player.pose === 'desk' && currentFloor === '1F') flipX = true;
      if (player.pose === 'sleep') flipX = true;
      if (player.pose === 'photos') flipX = true;
      if (flipX) ctx.scale(-1, 1);

      const anchorY = player.pose === 'sleep' ? -targetH * 0.55 : -targetH * 0.94;
      ctx.drawImage(img, -drawW * 0.5, anchorY, drawW, targetH);
      ctx.restore();
    }

    if (player.pose === 'sleep') {
      const zPhase = (now * 0.0012) % 1;
      ctx.fillStyle = `rgba(228, 212, 167, ${(Math.sin(zPhase * Math.PI) * 0.9).toFixed(2)})`;
      ctx.font = `italic ${Math.round(14 * stageScale)}px "Newsreader", Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText('z Z', px + 14 * stageScale, py - targetH * 0.65 - zPhase * 18 * stageScale);
    }
  }

  function renderCanvas(now, dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, stageW, stageH);

    if (currentFloor === '1F') drawWindowEffects1F(now, dt);
    drawAmbientLife(now, dt);

    const pulse = 0.5 + 0.5 * Math.sin(now * 0.0028);
    const glowTex = currentFloor === 'B1' ? GLOW_CYAN : GLOW_GOLD;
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
        ctx.fillStyle = currentFloor === 'B1'
          ? `rgba(125, 211, 252, ${(0.32 + pulse * 0.35).toFixed(2)})`
          : `rgba(228, 212, 167, ${(0.32 + pulse * 0.35).toFixed(2)})`;
        ctx.beginPath(); ctx.arc(sx, sy, 2.4 * stageScale, 0, Math.PI * 2); ctx.fill();
      }
    }

    drawMia(now);
  }

  function syncGpuLayers(now) {
    stageEl.style.transform = `translate3d(${parallax.x.toFixed(2)}px, ${parallax.y.toFixed(2)}px, 0)`;
    stageEl.classList.toggle('lighting-amber', currentFloor === '1F' && cabinEnv.lighting === 'amber');
    stageEl.classList.toggle('lighting-aurora', currentFloor === '1F' && cabinEnv.lighting === 'aurora');

    const gx = (parallax.x * 0.32).toFixed(2), gy = (parallax.y * 0.32).toFixed(2);
    glass1fEl.style.transform = `translate3d(${gx}px, ${gy}px, 0)`;
    glassB1El.style.transform = `translate3d(${gx}px, ${gy}px, 0)`;

    chair1fEl.style.opacity = (currentFloor === '1F' && player.pose === 'desk') ? '1' : '0';
    bed1fEl.style.opacity = (currentFloor === '1F' && !trapdoorOpen && player.pose === 'sleep') ? '1' : '0';
    chairB1El.style.opacity = (currentFloor === 'B1' && player.pose === 'desk') ? '1' : '0';

    const bx = butterfly.u * stageW;
    const by = butterfly.v * stageH - 28 * stageScale + Math.sin(now * 0.004) * 5;
    const tilt = Math.sin(now * 0.0025) * 10;
    bflyEl.style.transform = `translate3d(${(bx - 14).toFixed(1)}px, ${(by - 14).toFixed(1)}px, 0) rotate(${tilt.toFixed(1)}deg)`;
  }

  function leaveSpecialPoseIfNeeded() {
    if (player.pose === 'desk' || player.pose === 'sleep') {
      player.u = player.exitPoint.u;
      player.v = player.exitPoint.v;
    }
  }

  function tick(now) {
    const dt = Math.min(0.05, Math.max(0.004, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    const pLerp = Math.min(1, dt * 6.5);
    parallax.x += (parallax.tx - parallax.x) * pLerp;
    parallax.y += (parallax.ty - parallax.y) * pLerp;

    const moveStep = 0.24 * dt;
    let ku = 0, kv = 0;
    if (keysDown.has('ArrowUp') || keysDown.has('w') || keysDown.has('W')) kv -= 1;
    if (keysDown.has('ArrowDown') || keysDown.has('s') || keysDown.has('S')) kv += 1;
    if (keysDown.has('ArrowLeft') || keysDown.has('a') || keysDown.has('A')) ku -= 1;
    if (keysDown.has('ArrowRight') || keysDown.has('d') || keysDown.has('D')) ku += 1;

    if (ku !== 0 || kv !== 0) {
      leaveSpecialPoseIfNeeded();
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
          if (spot.id === 'bed') {
            window.CabinUI.showToast('Sweet dreams in Rudy\'s Cabin... Click floor to wake up ✦');
          } else if (spot.id === 'trapdoor') {
            openTrapdoorAccess();
          } else if (spot.id === 'stairs_up') {
            switchFloor('1F');
          } else if (spot.cta) {
            window.CabinUI.showToast(`${spot.label} — click the badge above to open ✦`);
          }
        } else if (player.pose === 'walk') {
          player.pose = 'idle';
        }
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

    // Butterfly flight: occasional bedside vase clue -> rest on Mia -> roam
    if (currentFloor === '1F' && !trapdoorOpen && now > butterfly.nextClueAt) {
      butterfly.clueUntil = now + 2800;
      butterfly.nextClueAt = now + 15000 + Math.random() * 8000;
    }
    const bLerp = Math.min(1, dt * 2.2);
    if (currentFloor === '1F' && !trapdoorOpen && now < butterfly.clueUntil) {
      butterfly.u += (SECRET_VASE.u - 0.01 - butterfly.u) * bLerp;
      butterfly.v += (SECRET_VASE.v - 0.032 - butterfly.v) * bLerp;
    } else if (!player.isMoving && now - player.idleSince > 3200) {
      butterfly.u += (player.u + 0.036 - butterfly.u) * bLerp;
      butterfly.v += (player.v - 0.055 - butterfly.v) * bLerp;
    } else {
      butterfly.angle += dt * 0.7;
      butterfly.u += (0.50 + Math.cos(butterfly.angle) * 0.12 - butterfly.u) * bLerp;
      butterfly.v += (0.45 + Math.sin(butterfly.angle * 1.3) * 0.08 - butterfly.v) * bLerp;
    }

    syncGpuLayers(now);
    syncTopLayerLabels();
    renderCanvas(now, dt);
    requestAnimationFrame(tick);
  }

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    parallax.tx = ((sx / Math.max(1, rect.width)) - 0.5) * -7;
    parallax.ty = ((sy / Math.max(1, rect.height)) - 0.5) * -4.5;

    hoveringVase = currentFloor === '1F' &&
      Math.hypot(sx - SECRET_VASE.u * stageW, sy - SECRET_VASE.v * stageH) < SECRET_VASE.hitR * stageScale;

    let found = null;
    if (!hoveringVase) {
      for (const spot of getActiveSpots()) {
        if (Math.hypot(sx - spot.u * stageW, sy - spot.v * stageH) < spot.hitR * stageScale) { found = spot; break; }
      }
    }
    hoveredSpot = found;
    canvas.style.cursor = (found || hoveringVase) ? 'pointer' : 'default';
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (window.CabinUI.isModalOpen()) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;

    if (currentFloor === '1F' &&
        Math.hypot(sx - SECRET_VASE.u * stageW, sy - SECRET_VASE.v * stageH) < SECRET_VASE.hitR * stageScale) {
      triggerBedsideVaseMechanism();
      return;
    }

    for (const spot of getActiveSpots()) {
      if (Math.hypot(sx - spot.u * stageW, sy - spot.v * stageH) < spot.hitR * stageScale) {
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
      player.targetU = nu; player.targetV = nv;
      player.pendingSpot = null; player.activeSpot = null;
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (document.getElementById('b1-dm-modal').classList.contains('is-open')) {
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
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement && document.activeElement.tagName)) return;
    keysDown.add(e.key);
  });
  window.addEventListener('keyup', (e) => keysDown.delete(e.key));

  if (window.CabinUI && typeof window.CabinUI._bindFloor === 'function') {
    window.CabinUI._bindFloor(() => switchFloor('B1'));
  }
  window.CabinUI.boot();
  requestAnimationFrame(tick);

  return {
    returnUpstairs: () => switchFloor('1F'),
    getEnv: () => ({ ...cabinEnv }),
    setEnv: (next = {}) => {
      if (['clear', 'rain', 'snow', 'meteor'].includes(next.weather)) cabinEnv.weather = next.weather;
      if (['midnight', 'amber', 'aurora'].includes(next.lighting)) cabinEnv.lighting = next.lighting;
    }
  };
})();
