/* ==========================================================================
   RF ROOFTOP & BALLOON OBSERVATORY (cabin/sky.js) — STRICTLY ISOLATED PAGE
   ========================================================================== */
(() => {
  'use strict';

  const qs = new URLSearchParams(window.location.search);
  const HANDOFF_KEY = 'rudy_cabin_sky_handoff_v1';
  const B1_SESSION_KEY = 'rudy_b1_session_v1';
  const AVATAR_KEY = 'rudy_cabin_visitor_v3';
  const ASSET_CACHE_NAME = 'cabin-assets-v20261206';

  function loadHandoff() {
    try {
      const raw = sessionStorage.getItem(HANDOFF_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_e) {}
    return {};
  }

  function loadPersistedB1() {
    try {
      const raw = localStorage.getItem(B1_SESSION_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_e) {}
    return null;
  }

  function loadVisitorCfg() {
    try {
      const raw = localStorage.getItem(AVATAR_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_e) {}
    return { name: 'Visitor', gender: 'boy', skin: 2, hair: 0, hat: 0, glasses: 0, top: 0, bot: 0, shoe: 1 };
  }

  const handoff = loadHandoff();
  const persistedB1 = loadPersistedB1();
  const visitorCfg = (handoff && handoff.avatarCfg) || loadVisitorCfg();
  const _isLocalHost = ['127.0.0.1', 'localhost'].includes(window.location.hostname);
  const API_BASE = String(qs.get('api') || handoff.apiBase || (_isLocalHost ? window.location.origin : 'https://upload.studyenglishwith.me')).replace(/\/+$/, '');
  const ASSETS_BASE = String(qs.get('assets') || handoff.assetsBase || (_isLocalHost ? `${window.location.origin}/cabin-assets/v20261203` : 'https://media.studyenglishwith.me/cabin-assets/v20261203')).replace(/\/+$/, '');

  function getAuthHeaders(extra = {}) {
    const h = { ...extra };
    if (handoff && handoff.isAuthor && handoff.authToken) {
      h['Authorization'] = `Bearer ${handoff.authToken}`;
    } else if (handoff && handoff.sessionToken) {
      h['X-Cabin-Token'] = handoff.sessionToken;
    } else if (handoff && handoff.passcode) {
      h['X-Cabin-Passcode'] = handoff.passcode;
    } else if (persistedB1 && persistedB1.sessionToken) {
      h['X-Cabin-Token'] = persistedB1.sessionToken;
    }
    return h;
  }

  function isAdmin() {
    return Boolean(handoff && handoff.isAuthor && handoff.authToken);
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function showToast(text) {
    const el = document.getElementById('sky-toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('is-show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('is-show'), 2600);
  }

  /* ---- R2 Asset Loader with Persistent CacheStorage & Mainland Edge Failover ---- */
  async function loadCachedImage(fileName) {
    const url = `${ASSETS_BASE}/${fileName}`;
    const fbUrl = ASSETS_BASE.includes('media.studyenglishwith.me')
      ? ASSETS_BASE.replace('https://media.studyenglishwith.me', 'https://upload.studyenglishwith.me') + `/${fileName}`
      : '';
    const tryFetch = async (u, ms) => {
      const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const t = ac ? setTimeout(() => ac.abort(), ms) : null;
      try { return await fetch(u, { mode: 'cors', signal: ac ? ac.signal : undefined }); }
      finally { if (t) clearTimeout(t); }
    };
    let blob = null;
    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(ASSET_CACHE_NAME);
        let res = await cache.match(url) || (fbUrl ? await cache.match(fbUrl) : null);
        if (!res) {
          res = await tryFetch(url, 4800).catch(() => null);
          if ((!res || !res.ok) && fbUrl) res = await tryFetch(fbUrl, 6000).catch(() => null);
          if (res && res.ok) await cache.put(url, res.clone());
        }
        if (res && res.ok) blob = await res.blob();
      } catch (_e) {}
    } else {
      let res = await tryFetch(url, 4800).catch(() => null);
      if ((!res || !res.ok) && fbUrl) res = await tryFetch(fbUrl, 6000).catch(() => null);
      if (res && res.ok) blob = await res.blob();
    }
    return await new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      let objUrl = '';
      img.onload = () => {
        if (objUrl) setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
        resolve(img);
      };
      img.onerror = () => {
        if (objUrl) URL.revokeObjectURL(objUrl);
        resolve(null);
      };
      if (blob) {
        objUrl = URL.createObjectURL(blob);
        img.src = objUrl;
      } else {
        img.src = url;
      }
    });
  }

  /* ---- Private Media Fetcher (Cabin R2 Auth Blob Cache) ---- */
  const _blobCache = new Map();
  async function resolvePrivateSrc(rawUrl) {
    if (!rawUrl) return '';
    if (!rawUrl.includes('/cabin-media/')) return rawUrl;
    if (_blobCache.has(rawUrl)) return _blobCache.get(rawUrl);
    const fullUrl = rawUrl.startsWith('http') ? rawUrl : `${API_BASE}${rawUrl}`;
    const res = await fetch(fullUrl, { headers: getAuthHeaders() });
    if (!res.ok) throw new Error(`Media ${res.status}`);
    const blob = await res.blob();
    const obj = URL.createObjectURL(blob);
    _blobCache.set(rawUrl, obj);
    return obj;
  }

  /* ---- State ---- */
  let _skyData = {
    photos: [],
    wishes: [],
    showPreset: { theme: 'aurora-gold', autoShow: false },
  };
  let _rooftopImg = null;
  let _balloonImg = null;
  let _avatarPortraitCanvas = null;
  let _companionMaleCanvas = null;
  let _companionFemaleCanvas = null;

  // Stage: 'rooftop' -> 'ascending' -> 'orbit'
  let _flightStage = 'rooftop';
  let _ascentProgress = 0; // 0 (rooftop) .. 1 (high altitude cloud sea)
  let _ascentStartTs = 0;
  const ASCENT_DURATION_MS = 7800;

  // Secret high-altitude wind & companion embrace animation state
  let _windTarget = 0.15;
  let _windStrength = 0.15;
  let _embraceAnim = 0;
  let _embraceToastShown = false;

  let _fwStyle = 'chrysanthemum';
  let _fwColor = 'gold';
  let _fwAuto = false;
  let _lastAutoFwTs = 0;
  let _viewYaw = 0;
  let _viewPitch = 0.08;
  let _targetYaw = 0;
  let _targetPitch = 0.08;
  let _dragging = false;
  let _dragMoved = false;
  let _dragLastX = 0;
  let _dragLastY = 0;

  /* ---- Procedural WebAudio Night Wind & Fireworks ---- */
  let _audioCtx = null;
  let _windGain = null;
  let _windFilter = null;
  let _audioEnabled = false;
  let _chimeTimer = null;

  function ensureAudio() {
    if (!_audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      _audioCtx = new Ctx();
    }
    if (_audioCtx.state === 'suspended') _audioCtx.resume().catch(() => {});
    return _audioCtx;
  }

  function startAmbientAudio() {
    const ctx = ensureAudio();
    if (!ctx) return;
    if (!_windGain) {
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const w = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * w) / 1.02;
        lastOut = data[i];
      }
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      _windFilter = filter;

      _windGain = ctx.createGain();
      _windGain.gain.value = 0.0001;
      src.connect(filter);
      filter.connect(_windGain);
      _windGain.connect(ctx.destination);
      src.start();
    }
    _windGain.gain.cancelScheduledValues(ctx.currentTime);
    _windGain.gain.linearRampToValueAtTime(0.035 + _windStrength * 0.095, ctx.currentTime + 0.6);

    if (!_chimeTimer) {
      const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
      _chimeTimer = setInterval(() => {
        if (!_audioEnabled || !_audioCtx || _audioCtx.state !== 'running') return;
        const n = notes[Math.floor(Math.random() * notes.length)];
        const osc = _audioCtx.createOscillator();
        const g = _audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = n;
        const now = _audioCtx.currentTime;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.018, now + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);
        osc.connect(g);
        g.connect(_audioCtx.destination);
        osc.start(now);
        osc.stop(now + 2.5);
      }, 3400);
    }
  }

  function playBurnerSound() {
    if (!_audioEnabled) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    const dur = 2.6;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.4;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 210;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.45);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.05);
  }

  function playFireworkBurstSound() {
    if (!_audioEnabled) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Soft deep boom
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.35);
    og.gain.setValueAtTime(0.09, now);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.44);

    // Crackle shimmer
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.65), ctx.sampleRate);
    const arr = buf.getChannelData(0);
    for (let i = 0; i < arr.length; i++) {
      arr[i] = Math.random() < 0.04 ? (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.25)) : 0;
    }
    const ns = ctx.createBufferSource();
    ns.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2200;
    const ng = ctx.createGain();
    ng.gain.value = 0.14;
    ns.connect(hp);
    hp.connect(ng);
    ng.connect(ctx.destination);
    ns.start(now + 0.04);
  }

  function toggleAudio() {
    _audioEnabled = !_audioEnabled;
    const icon = document.getElementById('sky-audio-icon');
    if (icon) icon.textContent = _audioEnabled ? '🔊' : '🔈';
    if (_audioEnabled) {
      startAmbientAudio();
      showToast('已开启星夜风铃声景');
    } else if (_windGain && _audioCtx) {
      _windGain.gain.linearRampToValueAtTime(0.0001, _audioCtx.currentTime + 0.25);
    }
  }

  /* ---- Build Miniature Companion Portraits for Balloon Basket ---- */
  function renderUpperSprite(bases, hairs, tops, hg, cfg) {
    const can = document.createElement('canvas');
    can.width = 240;
    can.height = 310;
    const ctx = can.getContext('2d');
    const gRow = cfg.gender === 'girl' ? 1 : 0;
    const hCol = Math.max(0, Math.min(9, Number(cfg.hair) || 0));
    const hatCol = Math.max(0, Math.min(10, Number(cfg.hat) || 0));
    const glCol = Math.max(0, Math.min(10, Number(cfg.glasses) || 0));
    const topCol = Math.max(0, Math.min(9, Number(cfg.top) || 0));
    if (hairs) ctx.drawImage(hairs, hCol * 240, 0, 240, 310, 0, 0, 240, 310);
    ctx.drawImage(bases, 0, gRow * 420, 240, 310, 0, 0, 240, 310);
    if (tops) ctx.drawImage(tops, topCol * 240, 0, 240, 310, 0, 0, 240, 310);
    if (hairs) ctx.drawImage(hairs, hCol * 240, 420, 240, 310, 0, 0, 240, 310);
    if (hg && glCol > 0) ctx.drawImage(hg, glCol * 240, 420, 240, 310, 0, 0, 240, 310);
    if (hg && hatCol > 0) ctx.drawImage(hg, hatCol * 240, 0, 240, 310, 0, 0, 240, 310);
    return can;
  }

  async function bakeMiniHeadshot() {
    try {
      const [bases, hairsBoy, hairsGirl, topsBoy, topsGirl, hg] = await Promise.all([
        loadCachedImage('avatar-bases.webp'),
        loadCachedImage('avatar-hairs-boy.webp'),
        loadCachedImage('avatar-hairs-girl.webp'),
        loadCachedImage('avatar-tops-boy.webp'),
        loadCachedImage('avatar-tops-girl.webp'),
        loadCachedImage('avatar-hats-glasses.webp'),
      ]);
      if (!bases) return;
      const maleCfg = visitorCfg.gender === 'boy'
        ? visitorCfg
        : { gender: 'boy', hair: 0, hat: 0, glasses: 0, top: 0 };
      const femCfg = visitorCfg.gender === 'girl'
        ? visitorCfg
        : { gender: 'girl', hair: 1, hat: 0, glasses: 0, top: 1 };
      _companionMaleCanvas = renderUpperSprite(bases, hairsBoy, topsBoy, hg, maleCfg);
      _companionFemaleCanvas = renderUpperSprite(bases, hairsGirl, topsGirl, hg, femCfg);
      _avatarPortraitCanvas = visitorCfg.gender === 'girl' ? _companionFemaleCanvas : _companionMaleCanvas;
    } catch (_e) {}
  }

  /* ---- Three.js WebGL 3D Sky Vault + Meteors + Cloud Sea + 3D Fireworks ---- */
  let _threeOk = false;
  let _renderer = null;
  let _scene = null;
  let _camera = null;
  let _stars = null;
  let _cloudSprites = [];
  let _meteors3D = [];
  let _fireworkRockets = [];
  let _fireworkParticles = [];
  let _fwGeom = null;
  let _fwMat = null;

  const FW_PALETTES = {
    gold: ['#fffbeb', '#fde68a', '#fbbf24', '#f59e0b'],
    ice: ['#f0f9ff', '#7dd3fc', '#38bdf8', '#60a5fa'],
    sakura: ['#fff1f2', '#fbcfe8', '#f472b6', '#fda4af'],
    violet: ['#f5f3ff', '#ddd6fe', '#c084fc', '#818cf8'],
  };

  function makeGlowTexture(innerRgba, midRgba) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 1, 32, 32, 30);
    grad.addColorStop(0, innerRgba);
    grad.addColorStop(0.38, midRgba);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return c;
  }

  function initThreeScene() {
    const canvas = document.getElementById('sky-webgl');
    if (!canvas || typeof window.THREE === 'undefined') return false;
    try {
      const THREE = window.THREE;
      _renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
      _renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      _renderer.setSize(window.innerWidth, window.innerHeight);

      _scene = new THREE.Scene();
      _scene.fog = new THREE.FogExp2(0x04091a, 0.0014);

      _camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.5, 1600);
      _camera.position.set(0, 0, 0);

      // 1. 3,400 Multi-Spectral Stars + Galactic Milky Way Arc
      const starCount = 3400;
      const pos = new Float32Array(starCount * 3);
      const col = new Float32Array(starCount * 3);
      const cA = new THREE.Color('#ffffff');
      const cB = new THREE.Color('#bae6fd');
      const cC = new THREE.Color('#fde68a');
      const cD = new THREE.Color('#c4b5fd');

      for (let i = 0; i < starCount; i++) {
        const isMilkyWay = i < 1600;
        let theta = Math.random() * Math.PI * 2;
        let phi = Math.acos(2 * Math.random() - 1);
        if (isMilkyWay) {
          // Concentrate along tilted diagonal band
          const band = (Math.random() - 0.5) * 0.42 + Math.sin(theta) * 0.32;
          phi = Math.PI * 0.46 + band;
        }
        const r = 360 + Math.random() * 380;
        pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        pos[i * 3 + 1] = Math.abs(r * Math.cos(phi)) - 35;
        pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

        const pick = Math.random();
        const cc = pick < 0.45 ? cA : pick < 0.72 ? cB : pick < 0.88 ? cC : cD;
        const dim = isMilkyWay ? (0.45 + Math.random() * 0.55) : (0.55 + Math.random() * 0.45);
        col[i * 3] = cc.r * dim;
        col[i * 3 + 1] = cc.g * dim;
        col[i * 3 + 2] = cc.b * dim;
      }

      const starGeo = new THREE.BufferGeometry();
      starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const starTex = new THREE.CanvasTexture(makeGlowTexture('rgba(255,255,255,1)', 'rgba(186,230,253,0.45)'));
      const starMat = new THREE.PointsMaterial({
        size: 3.1, map: starTex, vertexColors: true, transparent: true,
        opacity: 0.94, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
      });
      _stars = new THREE.Points(starGeo, starMat);
      _scene.add(_stars);

      // 2. Moon Halo Sprite
      const moonTex = new THREE.CanvasTexture(makeGlowTexture('rgba(255,251,235,0.95)', 'rgba(125,211,252,0.22)'));
      const moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: moonTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      moonSprite.position.set(170, 145, -390);
      moonSprite.scale.set(78, 78, 1);
      _scene.add(moonSprite);

      // 3. Soft Cloud Sea Billboards
      const cloudTex = new THREE.CanvasTexture(makeGlowTexture('rgba(191,219,254,0.26)', 'rgba(30,58,138,0.12)'));
      for (let i = 0; i < 38; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: cloudTex, transparent: true, opacity: 0.0, depthWrite: false,
        }));
        const angle = Math.random() * Math.PI * 2;
        const rad = 40 + Math.random() * 190;
        sp.position.set(Math.cos(angle) * rad, -38 - Math.random() * 55, Math.sin(angle) * rad);
        const sc = 48 + Math.random() * 88;
        sp.scale.set(sc * 1.9, sc * 0.72, 1);
        sp.userData = { baseY: sp.position.y, speed: 0.14 + Math.random() * 0.22, drift: Math.random() * 10 };
        _scene.add(sp);
        _cloudSprites.push(sp);
      }

      // 4. Firework Points Pool
      _fwGeom = new THREE.BufferGeometry();
      const fwTex = new THREE.CanvasTexture(makeGlowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0.5)'));
      _fwMat = new THREE.PointsMaterial({
        size: 3.4, map: fwTex, vertexColors: true, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const fwPoints = new THREE.Points(_fwGeom, _fwMat);
      _scene.add(fwPoints);

      return true;
    } catch (_e) {
      return false;
    }
  }

  /* ---- Launch 3D/2D Synchronized Firework ---- */
  let _2dMeteors = [];
  let _2dParticles = [];

  function spawnMeteor() {
    const startX = 0.15 + Math.random() * 0.7;
    const startY = 0.06 + Math.random() * 0.24;
    const angle = (Math.PI * 0.16) + Math.random() * 0.22;
    const dir = Math.random() > 0.4 ? 1 : -1;
    _2dMeteors.push({
      x: startX, y: startY,
      vx: dir * Math.cos(angle) * (0.42 + Math.random() * 0.25),
      vy: Math.sin(angle) * (0.34 + Math.random() * 0.2),
      life: 0, maxLife: 0.85 + Math.random() * 0.45,
      color: Math.random() > 0.5 ? '#e0f2fe' : '#fde68a',
    });
  }

  function launchFirework(normX, normY, style = _fwStyle, paletteKey = _fwColor) {
    const pal = FW_PALETTES[paletteKey] || FW_PALETTES.gold;
    const tx = Math.max(0.08, Math.min(0.92, normX));
    const ty = Math.max(0.10, Math.min(0.62, normY));
    _fireworkRockets.push({
      x: tx + (Math.random() - 0.5) * 0.06,
      y: 0.92,
      tx, ty,
      speed: 1.05 + Math.random() * 0.25,
      style, pal,
      trail: [],
    });
  }

  function detonateFirework(x, y, style, pal) {
    playFireworkBurstSound();
    const count = style === 'halo' ? 110 : 96;
    const THREE = window.THREE;
    const use3D = _threeOk && _camera && THREE;

    // 3D world coordinate projected from normalized screen (x, y)
    let wx = 0, wy = 20, wz = -140;
    if (use3D) {
      const vec = new THREE.Vector3(x * 2 - 1, -(y * 2 - 1), 0.5);
      vec.unproject(_camera);
      const dir = vec.sub(_camera.position).normalize();
      const dist = 120 + Math.random() * 45;
      wx = _camera.position.x + dir.x * dist;
      wy = _camera.position.y + dir.y * dist;
      wz = _camera.position.z + dir.z * dist;
    }

    for (let i = 0; i < count; i++) {
      let vx = 0, vy = 0, vz = 0;
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      if (style === 'saturn') {
        if (i < count * 0.45) {
          const sp = 24 + Math.random() * 14;
          vx = Math.cos(a) * sp;
          vy = Math.sin(a) * sp * 0.28 + Math.cos(a) * sp * 0.14;
          vz = Math.sin(a) * sp * 0.55;
        } else {
          const sp = 14 + Math.random() * 14;
          vx = sp * Math.sin(b) * Math.cos(a);
          vy = sp * Math.cos(b);
          vz = sp * Math.sin(b) * Math.sin(a);
        }
      } else if (style === 'halo') {
        const ring = i % 2 === 0 ? 34 : 18;
        const ang = (i / count) * Math.PI * 2;
        vx = Math.cos(ang) * ring;
        vy = Math.sin(ang) * ring;
        vz = (Math.random() - 0.5) * 4;
      } else if (style === 'willow') {
        const sp = 14 + Math.random() * 24;
        vx = sp * Math.sin(b) * Math.cos(a);
        vy = Math.abs(sp * Math.cos(b)) * 0.72 + 4;
        vz = sp * Math.sin(b) * Math.sin(a);
      } else {
        const sp = 16 + Math.random() * 26;
        vx = sp * Math.sin(b) * Math.cos(a);
        vy = sp * Math.cos(b);
        vz = sp * Math.sin(b) * Math.sin(a);
      }
      const hex = pal[Math.floor(Math.random() * pal.length)];
      if (use3D) {
        _fireworkParticles.push({
          x: wx, y: wy, z: wz, vx, vy, vz,
          gravity: style === 'willow' ? -18 : -11,
          drag: style === 'willow' ? 0.96 : 0.972,
          life: 0, maxLife: style === 'willow' ? 2.6 : 1.75 + Math.random() * 0.4,
          color: hex,
        });
      }
      // Also mirror soft 2D bloom glow if Three.js fallback
      if (!use3D) {
        const p2a = Math.random() * Math.PI * 2;
        const sp2 = style === 'halo' ? (i % 2 === 0 ? 0.22 : 0.12) : (0.08 + Math.random() * 0.22);
        _2dParticles.push({
          x, y, vx: Math.cos(p2a) * sp2, vy: Math.sin(p2a) * sp2,
          gravity: style === 'willow' ? 0.16 : 0.09,
          life: 0, maxLife: 1.8, color: hex,
        });
      }
    }
  }

  /* ---- Dynamic Cloud Wisps, Wind Ribbons & Burner Embers ---- */
  const _2dCloudWisps = Array.from({ length: 14 }, (_, i) => ({
    x: Math.random(),
    y: 0.55 + Math.random() * 0.42,
    wScale: 0.16 + Math.random() * 0.22,
    speed: 0.015 + Math.random() * 0.028,
    alpha: 0.08 + Math.random() * 0.12,
    front: i % 4 === 0,
  }));
  const _windStreaks = Array.from({ length: 18 }, () => ({
    x: Math.random(),
    y: 0.08 + Math.random() * 0.78,
    len: 0.09 + Math.random() * 0.14,
    speed: 0.48 + Math.random() * 0.55,
    amp: 4 + Math.random() * 10,
    phase: Math.random() * Math.PI * 2,
  }));
  const _burnerEmbers = [];

  function setWindTarget(normVal, quiet = false) {
    _windTarget = Math.max(0, Math.min(1, Number(normVal) || 0));
    const pct = Math.round(_windTarget * 100);
    const rng = document.getElementById('sky-wind-range');
    const valEl = document.getElementById('sky-wind-val');
    if (rng) rng.value = String(pct);
    if (valEl) valEl.textContent = `${pct}%`;
    document.querySelectorAll('[data-wind-preset]').forEach((b) => {
      const p = Number(b.getAttribute('data-wind-preset') || 0);
      b.classList.toggle('is-active', Math.abs(pct - p) <= 8);
    });
    if (!quiet && _flightStage === 'rooftop' && _windTarget > 0.52) {
      showToast('已蓄势强风！点火升空进入夜空即可触发 ✨');
    }
  }

  /* ---- Interactive Canvas Nodes (Floating Polaroid & Capsule Lanterns) ---- */
  function drawSkyOverlay(w, h, dt, now) {
    const ov = document.getElementById('sky-overlay-canvas');
    if (!ov) return;
    if (ov.width !== w || ov.height !== h) {
      ov.width = w;
      ov.height = h;
    }
    const ctx = ov.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    // Smoothly damp controllable wind & trigger companion embrace when soaring in strong wind
    _windStrength += (_windTarget - _windStrength) * Math.min(1, dt * 3.2);
    if (_audioEnabled && _windGain && _windFilter && _audioCtx) {
      const tAudio = _audioCtx.currentTime;
      const windLevel = (_flightStage === 'rooftop' ? 0.25 : 1) * _windStrength;
      _windFilter.frequency.setTargetAtTime(280 + windLevel * 760, tAudio, 0.18);
      _windGain.gain.setTargetAtTime(0.032 + windLevel * 0.095, tAudio, 0.18);
    }
    const airborneStrongWind = _flightStage !== 'rooftop' && _windStrength >= 0.52;
    const embraceGoal = airborneStrongWind ? Math.min(1, (_windStrength - 0.45) / 0.35) : 0;
    _embraceAnim += (embraceGoal - _embraceAnim) * Math.min(1, dt * 3.8);
    if (airborneStrongWind && _embraceAnim > 0.65 && !_embraceToastShown) {
      _embraceToastShown = true;
      const tel = document.getElementById('sky-telemetry');
      if (tel && _flightStage === 'orbit') {
        tel.textContent = 'ALT 1,280m · 强风阵起 · 她紧靠着抱紧了身旁的你 ✨';
      }
      showToast('高空强风阵起，她下意识紧紧抱住了身旁的你 💛');
    } else if (!airborneStrongWind && _embraceAnim < 0.12) {
      if (_embraceToastShown && _flightStage === 'orbit') {
        const tel = document.getElementById('sky-telemetry');
        if (tel) tel.textContent = 'ALT 1,280m · 云海自由巡航 · 拖动旋转星幕 · 点击燃放烟花';
      }
      _embraceToastShown = false;
    }

    // 1. Update Ascent Cutscene
    if (_flightStage === 'ascending') {
      _ascentProgress = Math.max(0, Math.min(1, (now - _ascentStartTs) / ASCENT_DURATION_MS));
      const ease = 1 - Math.pow(Math.max(0, 1 - _ascentProgress), 2.2);
      _targetPitch = 0.08 + Math.sin(ease * Math.PI) * 0.20;
      const altMeters = Math.round(24 + ease * 1256);
      const tel = document.getElementById('sky-telemetry');
      if (tel) tel.textContent = `ASCENDING · ALT ${altMeters}m · 「流浪地球号」穿破云海中`;
      if (_ascentProgress >= 1) {
        _flightStage = 'orbit';
        if (tel) {
          tel.textContent = _embraceAnim > 0.5
            ? 'ALT 1,280m · 强风阵起 · 她紧靠着抱紧了身旁的你 ✨'
            : 'ALT 1,280m · 云海自由巡航 · 拖动旋转星幕 · 点击燃放烟花';
        }
        const btnL = document.getElementById('btn-balloon-launch-label');
        if (btnL) btnL.textContent = '降落屋顶';
        launchFirework(0.28, 0.22, 'chrysanthemum', 'gold');
        setTimeout(() => launchFirework(0.72, 0.20, 'saturn', 'ice'), 380);
      }
    }

    const clampedProg = Math.max(0, Math.min(1, _ascentProgress || 0));
    const ascentEase = _flightStage === 'rooftop' ? 0 : (_flightStage === 'orbit' ? 1 : (1 - Math.pow(Math.max(0, 1 - clampedProg), 2.2)));

    // 2. Fallback 2D subtle night gradient if WebGL unavailable
    if (!_threeOk) {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#04091b');
      grad.addColorStop(0.6, '#0b1838');
      grad.addColorStop(1, '#101d42');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // 3. Draw 2D Meteors (Shooting Stars)
    for (let i = _2dMeteors.length - 1; i >= 0; i--) {
      const m = _2dMeteors[i];
      m.life += dt;
      if (m.life >= m.maxLife) { _2dMeteors.splice(i, 1); continue; }
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      const p = m.life / m.maxLife;
      const alpha = p < 0.2 ? (p / 0.2) : (1 - (p - 0.2) / 0.8);
      const sx = m.x * w;
      const sy = m.y * h;
      const tx = sx - m.vx * 140;
      const ty = sy - m.vy * 140;
      const lg = ctx.createLinearGradient(sx, sy, tx, ty);
      lg.addColorStop(0, m.color);
      lg.addColorStop(1, 'rgba(125,211,252,0)');
      ctx.save();
      ctx.globalAlpha = alpha * 0.92;
      ctx.strokeStyle = lg;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(sx, sy, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Firework Rockets
    for (let i = _fireworkRockets.length - 1; i >= 0; i--) {
      const r = _fireworkRockets[i];
      const dx = r.tx - r.x;
      const dy = r.ty - r.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.025) {
        detonateFirework(r.tx, r.ty, r.style, r.pal);
        _fireworkRockets.splice(i, 1);
        continue;
      }
      r.x += (dx / dist) * r.speed * dt;
      r.y += (dy / dist) * r.speed * dt;
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 10) r.trail.shift();
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.78)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      r.trail.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x * w, pt.y * h);
        else ctx.lineTo(pt.x * w, pt.y * h);
      });
      ctx.stroke();
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.arc(r.x * w, r.y * h, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Fallback 2D Particles if WebGL disabled
    if (!_threeOk) {
      for (let i = _2dParticles.length - 1; i >= 0; i--) {
        const p = _2dParticles[i];
        p.life += dt;
        if (p.life >= p.maxLife) { _2dParticles.splice(i, 1); continue; }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        ctx.save();
        ctx.globalAlpha = 1 - p.life / p.maxLife;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 5. Panoramic Rooftop Deck (descends downward smoothly as balloon ascends)
    if (_rooftopImg && ascentEase < 0.99) {
      ctx.save();
      const rtAspect = _rooftopImg.width / _rooftopImg.height;
      const drawW = Math.max(w, h * 0.56 * rtAspect);
      const drawH = drawW / rtAspect;
      const dx = (w - drawW) * 0.5 - _viewYaw * 90;
      const dy = h - drawH * 0.86 + ascentEase * (h * 1.05);
      ctx.globalAlpha = Math.max(0, 1 - ascentEase * 1.15);
      ctx.drawImage(_rooftopImg, dx, dy, drawW, drawH);
      ctx.restore();
    }

    // Helper for translucent aerial cloud wisps (creates depth both behind and in front of balloon!)
    function renderCloudPass(frontLayer) {
      if (ascentEase <= 0.08) return;
      for (const cw of _2dCloudWisps) {
        if (cw.front !== frontLayer) continue;
        cw.x += cw.speed * dt;
        if (cw.x > 1.25) cw.x = -0.25;
        let wy = cw.y;
        if (_flightStage === 'ascending') {
          wy = (cw.y + ascentEase * 0.65) % 1.1;
        }
        const rx = cw.wScale * w * 0.5;
        const ry = rx * 0.28;
        const cx = (cw.x - _viewYaw * 0.18) * w;
        const cy = wy * h;
        const cg = ctx.createRadialGradient(cx, cy, ry * 0.1, cx, cy, rx);
        const a = cw.alpha * ascentEase;
        cg.addColorStop(0, `rgba(191, 219, 254, ${a.toFixed(3)})`);
        cg.addColorStop(0.55, `rgba(96, 165, 250, ${(a * 0.4).toFixed(3)})`);
        cg.addColorStop(1, 'rgba(30, 58, 138, 0)');
        ctx.save();
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    renderCloudPass(false);

    // 5b. High-Altitude Controllable Wind Ribbons
    const effectiveWind = (_flightStage === 'rooftop' ? 0.15 : 1) * _windStrength;
    if (effectiveWind > 0.26) {
      const gustIntensity = Math.min(1, (effectiveWind - 0.22) / 0.78);
      for (const ws of _windStreaks) {
        ws.x += ws.speed * (0.4 + gustIntensity * 1.45) * dt;
        if (ws.x > 1.25) {
          ws.x = -0.25;
          ws.y = 0.08 + Math.random() * 0.78;
        }
        const sx = ws.x * w;
        const sy = ws.y * h;
        const slen = ws.len * w * (0.7 + gustIntensity * 0.9);
        const waveY = Math.sin(now * 0.005 + ws.phase) * ws.amp * gustIntensity;
        const wg = ctx.createLinearGradient(sx - slen, sy, sx, sy);
        wg.addColorStop(0, 'rgba(186, 230, 253, 0)');
        wg.addColorStop(0.55, `rgba(186, 230, 253, ${(0.28 * gustIntensity).toFixed(3)})`);
        wg.addColorStop(1, 'rgba(224, 242, 254, 0)');
        ctx.save();
        ctx.strokeStyle = wg;
        ctx.lineWidth = 1.4 + gustIntensity * 1.2;
        ctx.beginPath();
        ctx.moveTo(sx - slen, sy);
        ctx.quadraticCurveTo(sx - slen * 0.45, sy + waveY, sx, sy - waveY * 0.4);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 6. Dynamic Soaring "流浪地球" Hot Air Balloon + Basket Companions + Burner Embers
    if (_balloonImg) {
      const tSec = now * 0.001;
      const windGust = (_flightStage === 'rooftop' ? 0.1 : _windStrength);
      let bScale = w < 640 ? 0.39 : 0.37;
      let centerX = w * 0.5;
      let centerY = h - Math.min(h * bScale, 360) * 0.72;
      let tiltRad = Math.sin(tSec * 1.1) * 0.016;
      let burnerPulse = 0.35 + Math.sin(tSec * 2.2) * 0.15;

      if (_flightStage === 'ascending') {
        // Launch arc: balloon lifts off rooftop deck, swells slightly, rises smoothly up-right then settles into sky cruise
        const liftCurve = Math.pow(Math.max(0, clampedProg), 0.85);
        bScale = (w < 640 ? 0.39 : 0.37) + Math.sin(liftCurve * Math.PI) * 0.07;
        const startY = h - Math.min(h * 0.37, 360) * 0.72;
        const cruiseY = h * 0.44;
        centerX = w * 0.5 + Math.sin(liftCurve * Math.PI * 1.2) * (w * 0.09) + Math.sin(tSec * 2.1) * (w * 0.03 * windGust);
        centerY = startY + (cruiseY - startY) * liftCurve - Math.sin(liftCurve * Math.PI) * (h * 0.10);
        tiltRad = Math.cos(liftCurve * Math.PI * 1.2) * 0.065 + Math.sin(tSec * 3.1) * 0.048 * windGust;
        burnerPulse = 0.85 + Math.sin(tSec * 22) * 0.15;
      } else if (_flightStage === 'orbit') {
        // Dynamic Free-Flight Cruise across the Milky Way sky vault!
        const depthPulse = 0.92 + 0.08 * Math.sin(tSec * 0.24);
        bScale = (w < 640 ? 0.43 : 0.39) * depthPulse;
        const windDx = Math.sin(tSec * (0.26 + windGust * 0.22)) * (w * (0.14 + windGust * 0.09))
          + Math.sin(tSec * (0.62 + windGust * 0.9)) * (w * (0.025 + windGust * 0.035));
        const windDy = Math.sin(tSec * 0.41) * (h * 0.085) + Math.cos(tSec * 0.19) * (h * 0.035);
        centerX = w * 0.5 + windDx;
        centerY = h * 0.44 + windDy;
        tiltRad = Math.cos(tSec * 0.26) * (0.055 + windGust * 0.065) + Math.sin(tSec * (1.2 + windGust * 2.4)) * (0.014 + windGust * 0.032);
        // Rhythmic warm burner burst every 4.5s
        const bCycle = (tSec % 4.5) / 4.5;
        burnerPulse = bCycle < 0.28 ? (0.85 + Math.sin(tSec * 24) * 0.15) : (0.38 + Math.sin(tSec * 3) * 0.1);
      }

      const bh = Math.min(h * bScale, 420);
      const bw = bh * (_balloonImg.width / _balloonImg.height);
      const screenCx = centerX - _viewYaw * 48;
      const screenCy = centerY + _viewPitch * 32;

      // Spawn burner glowing ember sparks when soaring or pulsing flame
      if ((_flightStage === 'ascending' || (_flightStage === 'orbit' && burnerPulse > 0.7)) && Math.random() < 0.45) {
        _burnerEmbers.push({
          x: screenCx + (Math.random() - 0.5) * bw * 0.08,
          y: screenCy + bh * 0.20,
          vx: (Math.random() - 0.5) * 18 + windGust * 42,
          vy: -(24 + Math.random() * 28),
          life: 0, maxLife: 0.7 + Math.random() * 0.5,
        });
      }

      ctx.save();
      ctx.translate(screenCx, screenCy);
      ctx.rotate(tiltRad);

      // Warm golden burner aura inside envelope & crown
      const glowY = bh * 0.20;
      const rg = ctx.createRadialGradient(0, glowY, 2, 0, glowY, bw * 0.44);
      rg.addColorStop(0, `rgba(254, 240, 138, ${(0.82 * burnerPulse).toFixed(2)})`);
      rg.addColorStop(0.45, `rgba(249, 115, 22, ${(0.44 * burnerPulse).toFixed(2)})`);
      rg.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, glowY, bw * 0.44, 0, Math.PI * 2);
      ctx.fill();

      ctx.drawImage(_balloonImg, -bw * 0.5, -bh * 0.5, bw, bh);

      // Two Chibi Companions inside wicker basket:
      // Smoothly transforms into tight-embrace animation when high-altitude wind strengthens!
      if (_companionMaleCanvas && _companionFemaleCanvas) {
        const avW = Math.max(22, bw * 0.132);
        const avH = avW * (310 / 240);
        const rimY = bh * 0.318;
        const emb = Math.max(0, Math.min(1, _embraceAnim));
        const bobCalm = Math.sin(tSec * 2.4) * 1.1 * (1 - emb * 0.6);

        // Clip cleanly inside wicker basket rim
        ctx.save();
        ctx.beginPath();
        ctx.rect(-bw * 0.145, rimY - avH * 0.65, bw * 0.29, avH * 0.88);
        ctx.clip();

        // Male (Rudy) stands slightly right, steadies her when wind rises
        const maleX = avW * (0.28 - emb * 0.15);
        const maleY = rimY - avH * 0.36 + bobCalm;
        const maleTilt = -0.055 * emb;
        ctx.save();
        ctx.translate(maleX, maleY + avH * 0.45);
        ctx.rotate(maleTilt);
        ctx.drawImage(_companionMaleCanvas, -avW * 0.5, -avH * 0.45, avW, avH);
        ctx.restore();

        // Female companion slides warmly into him, tilting her head fondly onto his shoulder
        const femX = avW * (-0.28 + emb * 0.24);
        const femY = rimY - avH * (0.34 - emb * 0.02) - bobCalm * 0.7;
        const femTilt = 0.23 * emb;
        ctx.save();
        ctx.translate(femX, femY + avH * 0.45);
        ctx.rotate(femTilt);
        ctx.drawImage(_companionFemaleCanvas, -avW * 0.5, -avH * 0.45, avW, avH);

        // Warm rosy cheek glow on female companion during embrace
        if (emb > 0.15) {
          ctx.fillStyle = `rgba(251, 113, 133, ${(0.38 * emb).toFixed(2)})`;
          ctx.beginPath();
          ctx.ellipse(avW * 0.08, -avH * 0.14, avW * 0.08, avW * 0.045, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Animated embracing arms wrapping around him & his steadying arm behind her
        if (emb > 0.08) {
          ctx.save();
          ctx.globalAlpha = Math.min(1, emb * 1.2);
          ctx.lineCap = 'round';
          // Protective arm behind her shoulder
          ctx.strokeStyle = '#93c5fd';
          ctx.lineWidth = Math.max(2.2, avW * 0.11);
          ctx.beginPath();
          ctx.moveTo(maleX + avW * 0.12, maleY + avH * 0.52);
          ctx.quadraticCurveTo(femX + avW * 0.04, femY + avH * 0.44, femX - avW * 0.18, femY + avH * 0.52);
          ctx.stroke();

          // Female tightly holding male character across chest & waist
          ctx.strokeStyle = '#fda4af';
          ctx.lineWidth = Math.max(2.2, avW * 0.115);
          ctx.beginPath();
          ctx.moveTo(femX - avW * 0.10, femY + avH * 0.54);
          ctx.quadraticCurveTo(maleX - avW * 0.05, maleY + avH * 0.58, maleX + avW * 0.16, maleY + avH * 0.53);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(femX + avW * 0.04, femY + avH * 0.62);
          ctx.quadraticCurveTo(maleX + avW * 0.08, maleY + avH * 0.65, maleX + avW * 0.20, maleY + avH * 0.59);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();

        // Floating golden-rose stardust sparkle over embracing couple
        if (emb > 0.45) {
          const glowAlpha = ((emb - 0.45) / 0.55) * (0.72 + 0.28 * Math.sin(tSec * 4.5));
          ctx.save();
          ctx.globalAlpha = glowAlpha;
          ctx.fillStyle = '#fde68a';
          ctx.font = `${Math.round(Math.max(10, avW * 0.36))}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('🤍✨', 0, rimY - avH * 0.56 - Math.abs(Math.sin(tSec * 2.2)) * 4);
          ctx.restore();
        }
      } else if (_avatarPortraitCanvas) {
        const avSize = Math.max(20, bw * 0.145);
        const ax = -avSize * 0.5;
        const ay = bh * 0.305;
        ctx.save();
        ctx.beginPath();
        ctx.arc(ax + avSize * 0.5, ay + avSize * 0.5, avSize * 0.46, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(_avatarPortraitCanvas, ax, ay, avSize, avSize);
        ctx.restore();
      }
      ctx.restore();

      // Update floating golden burner embers
      for (let i = _burnerEmbers.length - 1; i >= 0; i--) {
        const em = _burnerEmbers[i];
        em.life += dt;
        if (em.life >= em.maxLife) { _burnerEmbers.splice(i, 1); continue; }
        em.x += em.vx * dt;
        em.y += em.vy * dt;
        ctx.save();
        ctx.globalAlpha = 1 - em.life / em.maxLife;
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(em.x, em.y, 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    renderCloudPass(true);
  }

  function stepThreeAndRender(now) {
    requestAnimationFrame(stepThreeAndRender);
    if (document.hidden) return;
    if (!stepThreeAndRender._last) stepThreeAndRender._last = now;
    const dt = Math.min(0.05, Math.max(0.001, (now - stepThreeAndRender._last) / 1000));
    stepThreeAndRender._last = now;

    // Periodic shooting star
    if (!stepThreeAndRender._nextMeteor) stepThreeAndRender._nextMeteor = now + 2600;
    if (now >= stepThreeAndRender._nextMeteor) {
      spawnMeteor();
      stepThreeAndRender._nextMeteor = now + 2800 + Math.random() * 4200;
    }

    // Auto firework tick
    if (_fwAuto && now - _lastAutoFwTs > 1350) {
      _lastAutoFwTs = now;
      const styles = ['chrysanthemum', 'saturn', 'willow', 'halo'];
      const cols = ['gold', 'ice', 'sakura', 'violet'];
      launchFirework(
        0.18 + Math.random() * 0.64,
        0.14 + Math.random() * 0.32,
        styles[Math.floor(Math.random() * styles.length)],
        cols[Math.floor(Math.random() * cols.length)]
      );
    }

    // Smooth view damping
    _viewYaw += (_targetYaw - _viewYaw) * Math.min(1, dt * 6);
    _viewPitch += (_targetPitch - _viewPitch) * Math.min(1, dt * 6);

    if (_threeOk && _renderer && _camera) {
      _camera.rotation.order = 'YXZ';
      _camera.rotation.y = -_viewYaw;
      _camera.rotation.x = _viewPitch;
      if (_stars) {
        _stars.rotation.y += dt * (_flightStage === 'ascending' ? 0.025 : 0.006);
      }
      // Animate cloud sprites based on ascent progress
      const altEase = _flightStage === 'rooftop' ? 0 : (_flightStage === 'orbit' ? 1 : (1 - Math.pow(1 - _ascentProgress, 2.4)));
      for (const sp of _cloudSprites) {
        sp.material.opacity = altEase * 0.52;
        if (_flightStage === 'ascending') {
          sp.position.y -= dt * 36 * sp.userData.speed;
          if (sp.position.y < -120) sp.position.y = 35;
        } else {
          sp.position.y = sp.userData.baseY + Math.sin(now * 0.0005 + sp.userData.drift) * 3;
        }
      }

      // Update 3D Firework Particles
      if (_fireworkParticles.length > 0 && _fwGeom) {
        const THREE = window.THREE;
        for (let i = _fireworkParticles.length - 1; i >= 0; i--) {
          const p = _fireworkParticles[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            _fireworkParticles.splice(i, 1);
            continue;
          }
          p.vy += p.gravity * dt;
          p.vx *= p.drag;
          p.vy *= p.drag;
          p.vz *= p.drag;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
        }
        const n = _fireworkParticles.length;
        const pos = new Float32Array(n * 3);
        const col = new Float32Array(n * 3);
        const tmp = new THREE.Color();
        for (let i = 0; i < n; i++) {
          const p = _fireworkParticles[i];
          pos[i * 3] = p.x;
          pos[i * 3 + 1] = p.y;
          pos[i * 3 + 2] = p.z;
          const fade = Math.max(0, 1 - p.life / p.maxLife);
          tmp.set(p.color);
          col[i * 3] = tmp.r * fade;
          col[i * 3 + 1] = tmp.g * fade;
          col[i * 3 + 2] = tmp.b * fade;
        }
        _fwGeom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        _fwGeom.setAttribute('color', new THREE.BufferAttribute(col, 3));
        _fwGeom.computeBoundingSphere();
      } else if (_fwGeom && _fwGeom.getAttribute('position')) {
        _fwGeom.setAttribute('position', new window.THREE.BufferAttribute(new Float32Array(0), 3));
      }

      _renderer.render(_scene, _camera);
    }

    drawSkyOverlay(window.innerWidth, window.innerHeight, dt, now);
  }

  /* ---- UI Drawers: Photos & Starlight Wishes ---- */
  function openDrawer(kicker, title, html) {
    document.getElementById('sky-drawer-kicker').textContent = kicker;
    document.getElementById('sky-drawer-title').textContent = title;
    document.getElementById('sky-drawer-body').innerHTML = html;
    document.getElementById('sky-drawer').classList.add('is-open');
    hydratePrivatePhotos();
  }

  function closeDrawer() {
    document.getElementById('sky-drawer').classList.remove('is-open');
  }

  async function hydratePrivatePhotos() {
    document.querySelectorAll('#sky-drawer-body img[data-sky-src]').forEach(async (img) => {
      const raw = img.getAttribute('data-sky-src');
      if (!raw || img.getAttribute('data-hydrated') === raw) return;
      img.setAttribute('data-hydrated', raw);
      try {
        img.src = await resolvePrivateSrc(raw);
      } catch (_e) {}
    });
  }

  function renderPhotosDrawer() {
    const photos = Array.isArray(_skyData.photos) ? _skyData.photos : [];
    const adminUpload = isAdmin() ? `
      <form id="sky-photo-form" style="display:flex;flex-direction:column;gap:8px;padding:12px;border-radius:14px;background:rgba(125,211,252,0.08);border:1px solid rgba(125,211,252,0.22);">
        <div class="font-mono-code" style="font-size:10px;color:var(--sky-accent);">ADMIN · 上传专属星空胶片 (私人加密 R2)</div>
        <input id="sky-photo-file" type="file" accept="image/*" class="sky-input" />
        <input id="sky-photo-cap" type="text" maxlength="100" placeholder="写一句这张照片背后的故事..." class="sky-input" />
        <button type="submit" class="sky-dock-btn is-primary" style="justify-content:center;">上传到星空墙</button>
      </form>
    ` : '';

    const grid = photos.length
      ? `<div class="sky-photo-grid">${photos.map((ph, idx) => `
          <div class="sky-polaroid" data-ph-idx="${idx}">
            <img data-sky-src="${escapeHtml(ph.url)}" src="" alt="" />
            <div class="sky-polaroid-cap">${escapeHtml(ph.caption || '星空时刻')}</div>
            ${isAdmin() ? `<button type="button" data-del-photo="${escapeHtml(ph.id)}" style="position:absolute;top:6px;right:6px;border:none;border-radius:9999px;background:rgba(0,0,0,0.65);color:#fca5a5;width:22px;height:22px;cursor:pointer;">✕</button>` : ''}
          </div>
        `).join('')}</div>`
      : '<div style="text-align:center;padding:28px 10px;color:var(--sky-muted);font-size:13px;">胶片墙还是空的，等待挂上第一张星空底片 ✨</div>';

    openDrawer('RF OBSERVATORY · FILM GALLERY', '星空胶片墙', `${adminUpload}${grid}`);

    const form = document.getElementById('sky-photo-form');
    if (form) {
      form.onsubmit = async (ev) => {
        ev.preventDefault();
        const fileEl = document.getElementById('sky-photo-file');
        const capEl = document.getElementById('sky-photo-cap');
        const file = fileEl && fileEl.files && fileEl.files[0];
        if (!file) { showToast('请先选择照片'); return; }
        const fd = new FormData();
        fd.append('file', file);
        fd.append('caption', (capEl && capEl.value || '').trim());
        const res = await fetch(`${API_BASE}/cabin-sky/photo`, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: fd,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          _skyData.photos = data.photos || [];
          showToast('星空照片已珍藏到 R2');
          renderPhotosDrawer();
        } else {
          showToast(data.error || '上传失败');
        }
      };
    }

    document.querySelectorAll('#sky-drawer-body [data-ph-idx]').forEach((el) => {
      el.addEventListener('click', async (ev) => {
        if (ev.target && ev.target.hasAttribute('data-del-photo')) return;
        const idx = Number(el.getAttribute('data-ph-idx'));
        const ph = _skyData.photos[idx];
        if (!ph) return;
        const src = await resolvePrivateSrc(ph.url).catch(() => ph.url);
        document.getElementById('sky-lb-img').src = src;
        document.getElementById('sky-lb-cap').textContent = ph.caption || '';
        document.getElementById('sky-lightbox').classList.add('is-open');
      });
    });

    document.querySelectorAll('#sky-drawer-body [data-del-photo]').forEach((btn) => {
      btn.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        const pid = btn.getAttribute('data-del-photo');
        const res = await fetch(`${API_BASE}/cabin-sky/photo?id=${encodeURIComponent(pid)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          _skyData.photos = data.photos || [];
          renderPhotosDrawer();
        }
      });
    });
  }

  function renderWishesDrawer() {
    const wishes = Array.isArray(_skyData.wishes) ? _skyData.wishes : [];
    const formHtml = `
      <form id="sky-wish-form" style="display:flex;gap:8px;align-items:center;">
        <input id="sky-wish-input" type="text" maxlength="200" class="sky-input" placeholder="写下一颗今晚的摘星胶囊..." />
        <button type="submit" class="sky-dock-btn is-primary" style="flex-shrink:0;">挂上星空</button>
      </form>
    `;
    const listHtml = wishes.length
      ? wishes.map((w) => `
          <div style="padding:12px 14px;border-radius:14px;background:rgba(255,255,255,0.05);border:1px solid rgba(165,198,255,0.16);display:flex;justify-content:space-between;gap:10px;align-items:flex-start;">
            <div>
              <div style="font-size:13.5px;line-height:1.55;color:#f8fafc;">${escapeHtml(w.text)}</div>
              <div class="font-mono-code" style="font-size:10px;color:var(--sky-muted);margin-top:5px;">✦ ${escapeHtml(w.author || 'Visitor')}</div>
            </div>
            ${isAdmin() ? `<button type="button" data-del-wish="${escapeHtml(w.id)}" class="sky-pill" style="padding:4px 8px;font-size:11px;color:#fca5a5;">删</button>` : ''}
          </div>
        `).join('')
      : '<div style="text-align:center;padding:22px 10px;color:var(--sky-muted);font-size:13px;">天幕里还没有胶囊愿望，成为第一个挂上星星的人吧 ✦</div>';

    openDrawer('STARLIGHT CAPSULE · WISHES', '摘星胶囊', `${formHtml}<div style="display:flex;flex-direction:column;gap:8px;">${listHtml}</div>`);

    const wf = document.getElementById('sky-wish-form');
    if (wf) {
      wf.onsubmit = async (ev) => {
        ev.preventDefault();
        const inp = document.getElementById('sky-wish-input');
        const text = (inp && inp.value || '').trim();
        if (!text) return;
        const author = isAdmin() ? 'Rudy' : (visitorCfg.name || (handoff && handoff.identityLabel) || 'Visitor');
        const res = await fetch(`${API_BASE}/cabin-sky/wish`, {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ text, author, color: '#7dd3fc' }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          _skyData.wishes = data.wishes || [];
          showToast('已把胶囊挂上高空星幕 ✦');
          launchFirework(0.5, 0.22, 'halo', 'violet');
          renderWishesDrawer();
        } else {
          showToast(data.error || '发送失败');
        }
      };
    }

    document.querySelectorAll('#sky-drawer-body [data-del-wish]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const wid = btn.getAttribute('data-del-wish');
        const res = await fetch(`${API_BASE}/cabin-sky/wish?id=${encodeURIComponent(wid)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          _skyData.wishes = data.wishes || [];
          renderWishesDrawer();
        }
      });
    });
  }

  /* ---- Elevator Entrance & Exit ---- */
  function runElevatorSequence(onOpened) {
    const curtain = document.getElementById('sky-elevator-curtain');
    const numEl = document.getElementById('elev-floor-num');
    const subEl = document.getElementById('elev-floor-sub');
    if (!curtain) { if (onOpened) onOpened(); return; }
    const floors = ['B1', '1F', '2F', 'RF'];
    let idx = 0;
    const t = setInterval(() => {
      idx += 1;
      if (idx < floors.length) {
        if (numEl) numEl.textContent = floors[idx];
        if (idx === floors.length - 1 && subEl) subEl.textContent = 'RF · 屋顶观星坪已抵达';
      } else {
        clearInterval(t);
        curtain.classList.add('is-open');
        setTimeout(() => {
          curtain.classList.add('is-done');
          if (onOpened) onOpened();
        }, 1050);
      }
    }, 280);
  }

  function exitBackToBasement() {
    const curtain = document.getElementById('sky-elevator-curtain');
    const numEl = document.getElementById('elev-floor-num');
    const subEl = document.getElementById('elev-floor-sub');
    if (curtain) {
      if (numEl) numEl.textContent = 'RF → B1';
      if (subEl) subEl.textContent = '正在下行返回地下室…';
      curtain.classList.remove('is-done');
      curtain.classList.remove('is-open');
    }
    setTimeout(() => {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'cabin-sky-close' }, window.location.origin === 'null' ? '*' : window.location.origin);
      } else {
        window.location.href = './index.html';
      }
    }, 620);
  }

  /* ---- Bind Controls ---- */
  function bindEvents() {
    document.getElementById('btn-sky-exit')?.addEventListener('click', exitBackToBasement);
    document.getElementById('btn-locked-back')?.addEventListener('click', exitBackToBasement);
    document.getElementById('btn-sky-audio')?.addEventListener('click', toggleAudio);
    document.getElementById('btn-drawer-close')?.addEventListener('click', closeDrawer);
    document.getElementById('btn-lb-close')?.addEventListener('click', () => {
      document.getElementById('sky-lightbox').classList.remove('is-open');
    });
    document.getElementById('sky-drawer')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'sky-drawer') closeDrawer();
    });

    document.getElementById('btn-sky-photos')?.addEventListener('click', renderPhotosDrawer);
    document.getElementById('btn-sky-wishes')?.addEventListener('click', renderWishesDrawer);

    document.getElementById('btn-wind-toggle')?.addEventListener('click', () => {
      const wBar = document.getElementById('sky-wind-bar');
      const wBtn = document.getElementById('btn-wind-toggle');
      const fBar = document.getElementById('sky-fw-bar');
      const fBtn = document.getElementById('btn-fw-toggle');
      const open = wBar ? wBar.classList.toggle('is-open') : false;
      if (wBtn) wBtn.classList.toggle('is-active', open);
      if (open && fBar) {
        fBar.classList.remove('is-open');
        fBtn?.classList.remove('is-active');
      }
    });

    document.getElementById('sky-wind-range')?.addEventListener('input', (e) => {
      setWindTarget((Number(e.target.value) || 0) / 100, true);
    });

    document.querySelectorAll('[data-wind-preset]').forEach((b) => {
      b.addEventListener('click', () => {
        const val = Number(b.getAttribute('data-wind-preset') || 15);
        setWindTarget(val / 100);
      });
    });

    window.addEventListener('keydown', (e) => {
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (e.key === 'w' || e.key === 'W') {
        setWindTarget(_windTarget > 0.52 ? 0.15 : 0.92);
      }
    });

    document.getElementById('btn-fw-toggle')?.addEventListener('click', () => {
      const bar = document.getElementById('sky-fw-bar');
      const btn = document.getElementById('btn-fw-toggle');
      const open = bar.classList.toggle('is-open');
      btn.classList.toggle('is-active', open);
      if (open) {
        document.getElementById('sky-wind-bar')?.classList.remove('is-open');
        document.getElementById('btn-wind-toggle')?.classList.remove('is-active');
      }
    });

    document.querySelectorAll('[data-fw-style]').forEach((b) => {
      b.addEventListener('click', () => {
        document.querySelectorAll('[data-fw-style]').forEach(x => x.classList.remove('is-active'));
        b.classList.add('is-active');
        _fwStyle = b.getAttribute('data-fw-style') || 'chrysanthemum';
        launchFirework(0.5, 0.24, _fwStyle, _fwColor);
      });
    });

    document.querySelectorAll('[data-fw-color]').forEach((b) => {
      b.addEventListener('click', () => {
        document.querySelectorAll('[data-fw-color]').forEach(x => x.classList.remove('is-active'));
        b.classList.add('is-active');
        _fwColor = b.getAttribute('data-fw-color') || 'gold';
        launchFirework(0.5, 0.24, _fwStyle, _fwColor);
      });
    });

    document.getElementById('btn-fw-auto')?.addEventListener('click', (e) => {
      _fwAuto = !_fwAuto;
      e.currentTarget.classList.toggle('is-active', _fwAuto);
      showToast(_fwAuto ? '已开启自动烟花巡礼 ✨' : '已停止自动连放');
    });

    document.getElementById('btn-balloon-launch')?.addEventListener('click', () => {
      if (!_audioEnabled) toggleAudio();
      if (_flightStage === 'rooftop') {
        _flightStage = 'ascending';
        _ascentProgress = 0;
        _ascentStartTs = performance.now();
        playBurnerSound();
        document.getElementById('btn-balloon-launch-label').textContent = '云海升空中…';
        showToast('「流浪地球号」点火起飞 🔥');
      } else if (_flightStage === 'orbit') {
        _flightStage = 'rooftop';
        _ascentProgress = 0;
        document.getElementById('btn-balloon-launch-label').textContent = '点火升空';
        document.getElementById('sky-telemetry').textContent = 'RF ROOFTOP · ALT 24m · 点击天幕燃放烟花 / 登球升空';
        showToast('已平稳降落回屋顶观星坪');
      }
    });

    // Interactive Sky Orbit + Click-to-Launch Fireworks
    const ov = document.getElementById('sky-overlay-canvas');
    if (ov) {
      ov.addEventListener('pointerdown', (e) => {
        _dragging = true;
        _dragMoved = false;
        _dragLastX = e.clientX;
        _dragLastY = e.clientY;
      });
      window.addEventListener('pointermove', (e) => {
        if (!_dragging) return;
        const dx = e.clientX - _dragLastX;
        const dy = e.clientY - _dragLastY;
        if (Math.hypot(dx, dy) > 6) _dragMoved = true;
        _dragLastX = e.clientX;
        _dragLastY = e.clientY;
        _targetYaw = Math.max(-0.55, Math.min(0.55, _targetYaw - dx * 0.0022));
        _targetPitch = Math.max(-0.08, Math.min(0.45, _targetPitch - dy * 0.0018));
      });
      window.addEventListener('pointerup', (e) => {
        if (!_dragging) return;
        _dragging = false;
        if (!_dragMoved && e.target === ov) {
          const rect = ov.getBoundingClientRect();
          const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
          const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
          launchFirework(nx, ny, _fwStyle, _fwColor);
        }
      });
    }

    window.addEventListener('resize', () => {
      if (_threeOk && _renderer && _camera) {
        _camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
        _camera.updateProjectionMatrix();
        _renderer.setSize(window.innerWidth, window.innerHeight);
      }
    });
  }

  /* ---- Bootstrap ---- */
  async function init() {
    bindEvents();
    try {
      const authRes = await fetch(`${API_BASE}/cabin-sky`, {
        headers: getAuthHeaders(),
        cache: 'no-store',
      });
      if (!authRes.ok) {
        document.getElementById('sky-locked-view').classList.add('is-open');
        document.getElementById('sky-elevator-curtain').classList.add('is-done');
        return;
      }
      const skyJson = await authRes.json().catch(() => ({}));
      if (skyJson && skyJson.ok) {
        _skyData = {
          photos: Array.isArray(skyJson.photos) ? skyJson.photos : [],
          wishes: Array.isArray(skyJson.wishes) ? skyJson.wishes : [],
          showPreset: skyJson.showPreset || { theme: 'aurora-gold', autoShow: false },
        };
      }
    } catch (_e) {
      document.getElementById('sky-locked-view').classList.add('is-open');
      document.getElementById('sky-elevator-curtain').classList.add('is-done');
      return;
    }

    _threeOk = initThreeScene();
    const [rt, bl] = await Promise.all([
      loadCachedImage('sky-rooftop.webp'),
      loadCachedImage('sky-balloon.webp'),
      bakeMiniHeadshot(),
    ]);
    _rooftopImg = rt;
    _balloonImg = bl;

    requestAnimationFrame(stepThreeAndRender);
    runElevatorSequence(() => {
      if (_skyData.showPreset && _skyData.showPreset.autoShow) {
        _fwAuto = true;
        document.getElementById('btn-fw-auto')?.classList.add('is-active');
      }
      launchFirework(0.5, 0.25, 'chrysanthemum', 'gold');
    });
  }

  init();
})();
