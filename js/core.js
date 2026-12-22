/* ==========================================================================
   CORE CONFIGURATION, SHARED AUTH & CLOUDFLARE R2 / SUPABASE HELPERS
   ========================================================================== */

/**
 * Supabase Connection Configuration (Proxied via Cloudflare Edge for fast China access)
 */
const SUPABASE_DIRECT_URL = 'https://vgyjjxdbykyopmoilaxg.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_vM6SMe-9kCWR05F_HeVwJw_TGZvGC-E';
// Cloudflare R2 10GB media uploader, direct note relay & Supabase China-accelerated proxy endpoint
const R2_UPLOAD_ENDPOINT = 'https://upload.studyenglishwith.me';
const SUPABASE_URL = `${R2_UPLOAD_ENDPOINT}/sb`;
const SUPABASE_SDK_CDN = './js/vendor/supabase.min.js?v=20261129-2';
const MOMENTS_CACHE_KEY = 'rudy_moments_cache_v1';
const COMMENTS_CACHE_KEY = 'rudy_comments_cache_v1';

let supabaseClient = null;
let supabaseSdkPromise = null;

function hasStoredSupabaseSession() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token') && localStorage.getItem(k)) {
        return true;
      }
    }
  } catch (_e) {}
  return false;
}

function loadSupabaseSdk() {
  if (window.supabase && typeof window.supabase.createClient === 'function') {
    return Promise.resolve(window.supabase);
  }
  if (supabaseSdkPromise) return supabaseSdkPromise;

  supabaseSdkPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SUPABASE_SDK_CDN;
    script.async = true;
    script.onload = () => {
      if (window.supabase && typeof window.supabase.createClient === 'function') {
        resolve(window.supabase);
      } else {
        supabaseSdkPromise = null;
        reject(new Error('Supabase SDK unavailable'));
      }
    };
    script.onerror = () => {
      supabaseSdkPromise = null;
      reject(new Error('Failed to load Supabase SDK'));
    };
    document.head.appendChild(script);
  });
  return supabaseSdkPromise;
}

function ensureSupabaseClient() {
  if (!supabaseClient && window.supabase && typeof window.supabase.createClient === 'function') {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  }
  return supabaseClient;
}

const SITE_ASSET_VERSION = '20261222-4';
const FEATURE_SCRIPT_URLS = {
  friends: `./js/friends.js?v=${SITE_ASSET_VERSION}`,
  moment: `./js/moment.js?v=${SITE_ASSET_VERSION}`,
  art: `./js/art.js?v=${SITE_ASSET_VERSION}`,
  work: `./js/work.js?v=${SITE_ASSET_VERSION}`,
  privateSpace: `./js/private-space.js?v=${SITE_ASSET_VERSION}`,
};
const featureLoadPromises = {};

function isFeatureModuleLoaded(name) {
  if (name === 'friends') return typeof openFriendsSkyFromProfile === 'function';
  if (name === 'moment') return typeof buildMomentsFeedHtml === 'function';
  if (name === 'art') return typeof buildArtHtml === 'function';
  if (name === 'work') return typeof buildWorkStudyHtml === 'function';
  if (name === 'privateSpace') return typeof openPrivateSpacePortal === 'function';
  return true;
}

let privateSpaceStylePromise = null;
function loadPrivateSpaceBundle() {
  if (!privateSpaceStylePromise) {
    privateSpaceStylePromise = new Promise((resolve) => {
      if (document.getElementById('private-space-css')) { resolve(); return; }
      const link = document.createElement('link');
      link.id = 'private-space-css';
      link.rel = 'stylesheet';
      link.href = `./css/private-space.css?v=${SITE_ASSET_VERSION}`;
      link.onload = resolve;
      link.onerror = resolve;
      document.head.appendChild(link);
    });
  }
  return Promise.all([privateSpaceStylePromise, loadFeatureModule('privateSpace')]);
}

function loadFeatureModule(name) {
  const src = FEATURE_SCRIPT_URLS[name];
  if (!src || isFeatureModuleLoaded(name)) {
    return Promise.resolve();
  }
  if (featureLoadPromises[name]) {
    return featureLoadPromises[name];
  }
  featureLoadPromises[name] = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.onload = () => {
      if (name === 'moment' && typeof hydrateLocalCaches === 'function') {
        hydrateLocalCaches();
      }
      if (name === 'art' && typeof bindVinylAudioEngineEvents === 'function') {
        bindVinylAudioEngineEvents();
      }
      resolve();
    };
    script.onerror = () => {
      delete featureLoadPromises[name];
      reject(new Error(`Failed to load module: ${name}`));
    };
    document.body.appendChild(script);
  });
  return featureLoadPromises[name];
}

async function ensureBookModulesLoaded(bookId) {
  if (bookId === 'work' || bookId === 'art' || bookId === 'friends') {
    await loadFeatureModule(bookId);
    return;
  }
  if (bookId === 'moment') {
    await loadFeatureModule('moment');
    Promise.all([loadFeatureModule('work'), loadFeatureModule('art')])
      .then(() => {
        if (typeof wsHasFetchedCloudVault !== 'undefined' && !wsHasFetchedCloudVault && typeof wsFetchVaultFromR2 === 'function') {
          wsFetchVaultFromR2();
        }
        if (typeof hasFetchedArtCatalog !== 'undefined' && !hasFetchedArtCatalog && typeof fetchArtVinylCatalog === 'function') {
          fetchArtVinylCatalog();
        }
      })
      .catch(() => {});
  }
}

async function openFriendsSkyFromProfileLazy(event, skipTransition = false) {
  if (event && typeof event.preventDefault === 'function') {
    event.preventDefault();
  }
  await loadFeatureModule('friends');
  if (typeof openFriendsSkyFromProfile === 'function') {
    openFriendsSkyFromProfile(event, skipTransition);
  }
}

async function ensureSupabaseClientAsync() {
  if (!ensureSupabaseClient()) {
    await loadSupabaseSdk();
  }
  return ensureSupabaseClient();
}

/**
 * Rewrites legacy supabase.co media URLs through our Cloudflare edge proxy (/sb/*)
 * so older photos & videos also load fast in Mainland China.
 */
function optimizeMediaUrl(url) {
  if (typeof url === 'string' && url.startsWith(`${SUPABASE_DIRECT_URL}/`)) {
    return `${SUPABASE_URL}${url.slice(SUPABASE_DIRECT_URL.length)}`;
  }
  return url;
}

let isAuthorAuthenticated = false;
let secretTapCount = 0;
let secretTapTimer = null;

/**
 * Checks whether a media URL points to a video file.
 */
function isVideoMediaUrl(url, explicitType = '') {
  if (explicitType === 'video') return true;
  if (!url || typeof url !== 'string') return false;
  const cleanUrl = url.split(/[?#]/)[0].toLowerCase();
  return /\.(mp4|webm|mov|m4v|ogg)$/.test(cleanUrl);
}

/**
 * Splits `#poster=...` fragment out of a stored video URL so both clean video src & poster URL stay in one URL string.
 */
function parseVideoUrlAndPoster(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return { cleanUrl: '', posterUrl: '' };
  const trimmed = rawUrl.trim();
  const hashIdx = trimmed.indexOf('#');
  if (hashIdx === -1) return { cleanUrl: trimmed, posterUrl: '' };
  const baseUrl = trimmed.slice(0, hashIdx);
  const hashStr = trimmed.slice(hashIdx + 1);
  let posterUrl = '';
  const keptParts = [];
  for (const seg of hashStr.split('&')) {
    if (!seg) continue;
    if (seg.toLowerCase().startsWith('poster=')) {
      try {
        const decoded = decodeURIComponent(seg.slice(7));
        posterUrl = sanitizeSafeMediaUrl(decoded, '');
      } catch (_e) {}
    } else {
      keptParts.push(seg);
    }
  }
  const cleanUrl = keptParts.length ? `${baseUrl}#${keptParts.join('&')}` : baseUrl;
  return { cleanUrl, posterUrl };
}

/**
 * Append `#t=0.1` so browsers decode and paint the first video frame instead of a black box.
 */
function withVideoFirstFrameHint(url) {
  const { cleanUrl } = parseVideoUrlAndPoster(url);
  if (!cleanUrl) return '';
  if (cleanUrl.includes('#')) return cleanUrl;
  if (!/^(https?:\/\/|\.|\/)/i.test(cleanUrl)) return cleanUrl;
  return `${cleanUrl}#t=0.1`;
}

const PUBLIC_MEDIA_BASE = 'https://media.studyenglishwith.me';

/**
 * Extracts the R2 object key from a public media URL (returns '' for non-R2 or protected JSON keys).
 */
function extractR2KeyFromMediaUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const clean = url.split(/[?#]/)[0].trim();
  const prefix = `${PUBLIC_MEDIA_BASE}/`;
  if (!clean.startsWith(prefix)) return '';
  try {
    const key = decodeURIComponent(clean.slice(prefix.length));
    if (
      !key ||
      key === 'art-music-catalog.json' ||
      key === 'work-notes-vault.json' ||
      key === 'work-notes-vault.prev.json' ||
      key === 'site-config.json' ||
      key === 'friends-list.json'
    ) {
      return '';
    }
    return key;
  } catch (_e) {
    return '';
  }
}

/* ========================================================================
   SECURITY, SANITIZATION & INLINE OFFLINE FALLBACK HELPERS
   ======================================================================== */
function escapeHtmlSafely(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeMediaUrl(rawUrl, fallback = '') {
  const u = String(rawUrl || '').trim();
  if (/^https?:\/\/[^\s"'<>]+$/i.test(u) || /^\.\/[^\s"'<>]+$/i.test(u)) {
    return u;
  }
  return fallback;
}

function sanitizeHexColor(rawColor, fallback = '#e4d4a7') {
  const c = String(rawColor || '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : fallback;
}

function getInlineSvgFallbackDataUri(label = 'R') {
  const safeText = String(label || 'R').replace(/[<>&"']/g, '').slice(0, 8);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#1c1f1a"/><text x="60" y="68" text-anchor="middle" fill="#e4d4a7" font-family="Georgia, serif" font-size="34">${safeText}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/* ========================================================================
   MOBILE BACK-GESTURE & OVERLAY HISTORY CONTROLLER
   ======================================================================== */
const OVERLAY_HISTORY_STACK = [];
let ignoreNextOverlayPopCount = 0;
let hasSeededInSiteBackstop = false;

function markInSiteBackstopSatisfied() {
  hasSeededInSiteBackstop = true;
}

function ensureChapterHistoryBackstop() {
  if (hasSeededInSiteBackstop) return;
  if (typeof currentView === 'undefined' || currentView !== 'chapter' || typeof activeBookId === 'undefined' || !activeBookId) {
    return;
  }
  hasSeededInSiteBackstop = true;
  if (history.state && history.state.__rudyOverlay) return;
  try {
    const rawHash = (window.location.hash || '').trim();
    const curTargetHash = rawHash && rawHash !== '#shelf'
      ? window.location.href
      : (activeBookId === 'work' && typeof wsVault !== 'undefined' && wsVault && wsVault.activeNoteId
        ? `#work/${encodeURIComponent(wsVault.activeNoteId)}`
        : `#${activeBookId}`);
    history.replaceState({ ...(history.state || {}), __rudyBackstopBase: 'shelf' }, '', '#shelf');
    history.pushState(null, '', curTargetHash);
  } catch (_e) {}
}

function isOverlayCurrentlyOpen(name) {
  switch (name) {
    case 'lightbox': {
      const m = document.getElementById('image-lightbox-modal');
      return Boolean(m && !m.classList.contains('hidden'));
    }
    case 'global-search': {
      const m = document.getElementById('global-search-modal');
      return Boolean(m && !m.classList.contains('hidden'));
    }
    case 'bubble-editor': {
      const m = document.getElementById('butterfly-bubble-modal');
      return Boolean(m && !m.classList.contains('hidden'));
    }
    case 'author-login': {
      const m = document.getElementById('author-login-modal');
      return Boolean(m && !m.classList.contains('hidden'));
    }
    case 'friend-detail': {
      const m = document.getElementById('friend-detail-modal');
      return Boolean(m && !m.classList.contains('hidden'));
    }
    case 'direct-message':
      return Boolean(typeof isDirectMessageModalOpen !== 'undefined' && isDirectMessageModalOpen);
    case 'turntable-sheet':
      return Boolean(typeof isTurntableSheetOpen !== 'undefined' && isTurntableSheetOpen);
    case 'ws-graph':
      return Boolean(typeof wsGraphOpen !== 'undefined' && wsGraphOpen);
    case 'ws-fullscreen':
      return Boolean(typeof wsIsFullscreen !== 'undefined' && wsIsFullscreen);
    case 'private-space':
      return Boolean(typeof psOverlayOpen !== 'undefined' && psOverlayOpen);
    default:
      return false;
  }
}

function closeNamedOverlayFromHistory(name) {
  switch (name) {
    case 'lightbox': closeImageLightbox(true); return true;
    case 'global-search': if (typeof closeGlobalSearchModal === 'function') closeGlobalSearchModal(true); return true;
    case 'bubble-editor': if (typeof closeButterflyBubbleEditor === 'function') closeButterflyBubbleEditor(true); return true;
    case 'author-login': closeAuthorLoginModal(true); return true;
    case 'friend-detail': if (typeof closeFriendDetailModal === 'function') closeFriendDetailModal(true); return true;
    case 'direct-message': if (typeof closeDirectMessageModal === 'function') closeDirectMessageModal(true); return true;
    case 'turntable-sheet': if (typeof toggleTurntableSheet === 'function') toggleTurntableSheet(false, true); return true;
    case 'ws-graph': if (typeof wsCloseGraphView === 'function') wsCloseGraphView(true); return true;
    case 'ws-fullscreen': if (typeof wsToggleFullscreen === 'function') wsToggleFullscreen(false, true); return true;
    case 'private-space': if (typeof closePrivateSpacePortal === 'function') closePrivateSpacePortal(true); return true;
    default: return false;
  }
}

function pushOverlayHistoryMarker(name) {
  if (!name) return;
  ensureChapterHistoryBackstop();
  if (OVERLAY_HISTORY_STACK[OVERLAY_HISTORY_STACK.length - 1] === name) return;
  OVERLAY_HISTORY_STACK.push(name);
  try {
    history.pushState({ ...(history.state || {}), __rudyOverlay: name }, '', window.location.href);
  } catch (_e) {}
}

function discardOverlayHistoryMarker(name) {
  const idx = OVERLAY_HISTORY_STACK.lastIndexOf(name);
  if (idx !== -1) {
    OVERLAY_HISTORY_STACK.splice(idx, 1);
  }
}

function popOverlayHistoryMarker(name) {
  discardOverlayHistoryMarker(name);
  if (history.state && history.state.__rudyOverlay === name) {
    ignoreNextOverlayPopCount += 1;
    try {
      history.back();
    } catch (_e) {
      ignoreNextOverlayPopCount = Math.max(0, ignoreNextOverlayPopCount - 1);
    }
  }
}

function consumeOverlayPopOnBack() {
  if (ignoreNextOverlayPopCount > 0) {
    ignoreNextOverlayPopCount -= 1;
    return true;
  }
  while (OVERLAY_HISTORY_STACK.length > 0) {
    const topName = OVERLAY_HISTORY_STACK.pop();
    if (isOverlayCurrentlyOpen(topName)) {
      closeNamedOverlayFromHistory(topName);
      return true;
    }
  }
  const fallbackOrder = [
    'lightbox',
    'global-search',
    'bubble-editor',
    'author-login',
    'friend-detail',
    'direct-message',
    'turntable-sheet',
    'ws-graph',
    'ws-fullscreen',
    'private-space'
  ];
  for (const name of fallbackOrder) {
    if (isOverlayCurrentlyOpen(name)) {
      closeNamedOverlayFromHistory(name);
      return true;
    }
  }
  return false;
}

/* ========================================================================
   GLOBAL SWIPEABLE IMAGE LIGHTBOX (MOMENTS & WORK & STUDY)
   ======================================================================== */
let lightboxGalleryItems = [];
let lightboxGalleryIndex = 0;
let lightboxTouchBound = false;
let suppressLightboxBackdropClickUntil = 0;

/* ========================================================================
   AMBIENT SOUNDSCAPE ENGINE (PURE WEB AUDIO API · 0 KB AUDIO DOWNLOAD)
   ======================================================================== */
let ambientAudioCtx = null;
let ambientGainNode = null;
let ambientSourceNode = null;
let ambientLfoNode = null;
let ambientSoundMode = 'off'; // 'off' | 'rain' | 'wind' | 'fire'
let ambientSoundVolume = 0.28;

function stopAmbientSoundscape() {
  try { if (ambientSourceNode) { ambientSourceNode.stop(); ambientSourceNode.disconnect(); } } catch (_e) {}
  try { if (ambientLfoNode) { ambientLfoNode.stop(); ambientLfoNode.disconnect(); } } catch (_e) {}
  ambientSourceNode = null;
  ambientLfoNode = null;
  if (ambientAudioCtx && ambientAudioCtx.state === 'running') {
    ambientAudioCtx.suspend().catch(() => {});
  }
}

function syncAmbientSoundBtnUi() {
  const btn = document.getElementById('sheet-ambient-sound-btn');
  if (!btn) return;
  const labels = { off: '🌧 Ambient', rain: '🌧 Rain', wind: '🍃 Wind', fire: '🔥 Fire' };
  btn.textContent = labels[ambientSoundMode] || '🌧 Ambient';
  btn.classList.toggle('is-active', ambientSoundMode !== 'off');
}

function setAmbientSoundMode(mode) {
  const next = ['off', 'rain', 'wind', 'fire'].includes(mode) ? mode : 'off';
  ambientSoundMode = next;
  stopAmbientSoundscape();
  if (next === 'off') {
    syncAmbientSoundBtnUi();
    return;
  }
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) { ambientSoundMode = 'off'; syncAmbientSoundBtnUi(); return; }
    if (!ambientAudioCtx) ambientAudioCtx = new AudioCtx();
    if (ambientAudioCtx.state === 'suspended') ambientAudioCtx.resume().catch(() => {});

    const sampleRate = ambientAudioCtx.sampleRate || 44100;
    const length = sampleRate * 4;
    const buffer = ambientAudioCtx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    if (next === 'rain') {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
        b6 = white * 0.115926;
      }
    } else if (next === 'wind') {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 1.8;
      }
    } else {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.03 * white) / 1.03;
        const crackle = Math.random() < 0.00055 ? (Math.random() * 0.55 - 0.27) : 0;
        data[i] = lastOut * 1.45 + crackle;
      }
    }

    const src = ambientAudioCtx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ambientAudioCtx.createBiquadFilter();
    if (next === 'rain') {
      filter.type = 'lowpass';
      filter.frequency.value = 1650;
    } else if (next === 'wind') {
      filter.type = 'bandpass';
      filter.frequency.value = 420;
      filter.Q.value = 1.6;
      const lfo = ambientAudioCtx.createOscillator();
      const lfoGain = ambientAudioCtx.createGain();
      lfo.frequency.value = 0.12;
      lfoGain.gain.value = 210;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      ambientLfoNode = lfo;
    } else {
      filter.type = 'lowpass';
      filter.frequency.value = 620;
    }

    const gain = ambientAudioCtx.createGain();
    gain.gain.setValueAtTime(0.001, ambientAudioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(ambientSoundVolume, ambientAudioCtx.currentTime + 0.65);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ambientAudioCtx.destination);
    src.start();
    ambientSourceNode = src;
    ambientGainNode = gain;
  } catch (_e) {
    ambientSoundMode = 'off';
  }
  syncAmbientSoundBtnUi();
}

function cycleAmbientSoundMode() {
  const order = ['off', 'rain', 'wind', 'fire'];
  const idx = order.indexOf(ambientSoundMode);
  setAmbientSoundMode(order[(idx + 1) % order.length]);
}

function renderImageLightboxSlide() {
  const modal = document.getElementById('image-lightbox-modal');
  const imgEl = document.getElementById('image-lightbox-img');
  const capEl = document.getElementById('image-lightbox-caption');
  const origEl = document.getElementById('image-lightbox-original');
  const countEl = document.getElementById('image-lightbox-counter');
  const prevBtn = document.getElementById('image-lightbox-prev');
  const nextBtn = document.getElementById('image-lightbox-next');
  const hintEl = document.getElementById('image-lightbox-hint');
  if (!modal || !imgEl || lightboxGalleryItems.length === 0) return;

  const total = lightboxGalleryItems.length;
  lightboxGalleryIndex = ((lightboxGalleryIndex % total) + total) % total;
  const current = lightboxGalleryItems[lightboxGalleryIndex];

  imgEl.classList.remove('is-dragging');
  imgEl.style.transform = '';
  imgEl.style.opacity = '1';
  imgEl.src = current.src;
  imgEl.alt = current.caption || 'Preview';
  if (capEl) capEl.textContent = current.caption || '';
  if (origEl) origEl.href = current.src;

  const hasMultiple = total > 1;
  if (countEl) {
    countEl.textContent = `${lightboxGalleryIndex + 1} / ${total}`;
    countEl.classList.toggle('hidden', !hasMultiple);
  }
  if (prevBtn) prevBtn.classList.toggle('hidden', !hasMultiple);
  if (nextBtn) nextBtn.classList.toggle('hidden', !hasMultiple);
  if (hintEl) hintEl.classList.toggle('hidden', !hasMultiple);

  // Preload adjacent gallery images silently for instant left/right swipes
  if (hasMultiple) {
    const nextItem = lightboxGalleryItems[(lightboxGalleryIndex + 1) % total];
    const prevItem = lightboxGalleryItems[(lightboxGalleryIndex - 1 + total) % total];
    [nextItem, prevItem].forEach(it => {
      if (it && it.src) {
        const preImg = new Image();
        preImg.src = it.src;
      }
    });
  }
}

function stepImageLightbox(delta) {
  if (lightboxGalleryItems.length <= 1) return;
  const imgEl = document.getElementById('image-lightbox-img');
  const dir = delta >= 0 ? 1 : -1;
  lightboxGalleryIndex += dir;

  if (imgEl) {
    imgEl.classList.remove('is-dragging');
    imgEl.style.opacity = '0.25';
    imgEl.style.transform = `translate3d(${dir > 0 ? '-18px' : '18px'}, 0, 0)`;
    setTimeout(() => {
      renderImageLightboxSlide();
    }, 90);
  } else {
    renderImageLightboxSlide();
  }
}

function bindImageLightboxSwipeOnce() {
  if (lightboxTouchBound) return;
  const stage = document.getElementById('image-lightbox-stage');
  const imgEl = document.getElementById('image-lightbox-img');
  if (!stage || !imgEl) return;
  lightboxTouchBound = true;

  let startX = 0;
  let startY = 0;
  let lastDx = 0;
  let lastDy = 0;
  let isTracking = false;
  let isMultiTouch = false;

  stage.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1) {
      isMultiTouch = true;
      isTracking = false;
      imgEl.classList.remove('is-dragging');
      imgEl.style.transform = '';
      imgEl.style.opacity = '1';
      return;
    }
    if (window.visualViewport && window.visualViewport.scale > 1.08) {
      isTracking = false;
      return;
    }
    isMultiTouch = false;
    isTracking = true;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    lastDx = 0;
    lastDy = 0;
    imgEl.classList.add('is-dragging');
  }, { passive: true });

  stage.addEventListener('touchmove', (e) => {
    if (!isTracking || isMultiTouch || e.touches.length > 1) {
      isMultiTouch = e.touches.length > 1;
      return;
    }
    lastDx = e.touches[0].clientX - startX;
    lastDy = e.touches[0].clientY - startY;

    if (lightboxGalleryItems.length > 1 && Math.abs(lastDx) > Math.abs(lastDy) * 1.1 && Math.abs(lastDx) > 8) {
      suppressLightboxBackdropClickUntil = Date.now() + 360;
      const dampedX = Math.max(-140, Math.min(140, lastDx * 0.55));
      imgEl.style.transform = `translate3d(${dampedX.toFixed(1)}px, 0, 0)`;
    } else if (lastDy > 14 && Math.abs(lastDy) > Math.abs(lastDx) * 1.3) {
      suppressLightboxBackdropClickUntil = Date.now() + 360;
      const pullY = Math.min(130, lastDy * 0.6);
      const fade = Math.max(0.45, 1 - pullY / 240);
      imgEl.style.transform = `translate3d(0, ${pullY.toFixed(1)}px, 0)`;
      imgEl.style.opacity = fade.toFixed(2);
    }
  }, { passive: true });

  const resetOrCommitTouch = () => {
    imgEl.classList.remove('is-dragging');
    if (!isTracking || isMultiTouch) {
      imgEl.style.transform = '';
      imgEl.style.opacity = '1';
      isTracking = false;
      return;
    }
    isTracking = false;

    const absX = Math.abs(lastDx);
    const absY = Math.abs(lastDy);

    if (lightboxGalleryItems.length > 1 && absX >= 42 && absX > absY * 1.1) {
      suppressLightboxBackdropClickUntil = Date.now() + 360;
      stepImageLightbox(lastDx < 0 ? 1 : -1);
      return;
    }

    if (lastDy >= 95 && absY > absX * 1.35) {
      suppressLightboxBackdropClickUntil = Date.now() + 360;
      closeImageLightbox();
      return;
    }

    imgEl.style.transform = '';
    imgEl.style.opacity = '1';
  };

  stage.addEventListener('touchend', resetOrCommitTouch, { passive: true });
  stage.addEventListener('touchcancel', () => {
    isTracking = false;
    imgEl.classList.remove('is-dragging');
    imgEl.style.transform = '';
    imgEl.style.opacity = '1';
  }, { passive: true });
}

function handleLightboxBackdropClick(event) {
  if (Date.now() < suppressLightboxBackdropClickUntil) return;
  if (event && event.target !== event.currentTarget) return;
  closeImageLightbox();
}

function openImageLightboxFromEl(imgEl, defaultCaption = '') {
  if (!imgEl) return;
  const root = imgEl.closest('[data-lightbox-gallery], #ws-preview-body');
  if (!root) {
    const raw = imgEl.getAttribute('data-lightbox-src') || imgEl.src;
    openImageLightbox(raw, defaultCaption);
    return;
  }
  const galleryCap = root.getAttribute('data-lightbox-gallery') || defaultCaption;
  const imgs = Array.from(root.querySelectorAll('img'));
  const items = [];
  let targetIndex = 0;

  imgs.forEach((node) => {
    const src = sanitizeSafeMediaUrl(node.getAttribute('data-lightbox-src') || node.currentSrc || node.src);
    if (!src) return;
    if (node === imgEl) targetIndex = items.length;
    const alt = (node.getAttribute('alt') || '').trim();
    const itemCap = root.id === 'ws-preview-body'
      ? (alt && alt !== 'Work & Study Note' ? alt : defaultCaption)
      : (galleryCap || alt);
    items.push({ src, caption: itemCap });
  });

  if (items.length === 0) {
    openImageLightbox(imgEl.src, defaultCaption);
    return;
  }
  openImageLightbox(items, galleryCap || defaultCaption, targetIndex);
}

function openImageLightbox(srcOrItems, caption = '', startIndex = 0) {
  let items = [];
  if (Array.isArray(srcOrItems)) {
    items = srcOrItems
      .map(it => {
        if (typeof it === 'string') {
          const s = sanitizeSafeMediaUrl(it);
          return s ? { src: s, caption: caption || '' } : null;
        }
        if (it && typeof it === 'object') {
          const s = sanitizeSafeMediaUrl(it.src);
          return s ? { src: s, caption: it.caption || caption || '' } : null;
        }
        return null;
      })
      .filter(Boolean);
  } else {
    const safeSrc = sanitizeSafeMediaUrl(srcOrItems);
    if (safeSrc) items = [{ src: safeSrc, caption: caption || '' }];
  }

  if (items.length === 0) return;

  const modal = document.getElementById('image-lightbox-modal');
  if (!modal) return;
  const wasHidden = modal.classList.contains('hidden');

  lightboxGalleryItems = items;
  lightboxGalleryIndex = Math.max(0, Math.min(items.length - 1, Number(startIndex) || 0));
  bindImageLightboxSwipeOnce();
  renderImageLightboxSlide();

  if (wasHidden) {
    pushOverlayHistoryMarker('lightbox');
    modal.classList.remove('hidden');
    requestAnimationFrame(() => {
      modal.classList.remove('opacity-0');
    });
  }
}

function closeImageLightbox(fromPopstate = false, skipHistoryPop = false) {
  const modal = document.getElementById('image-lightbox-modal');
  const imgEl = document.getElementById('image-lightbox-img');
  if (!modal || modal.classList.contains('hidden')) {
    discardOverlayHistoryMarker('lightbox');
    return;
  }
  if (fromPopstate || skipHistoryPop) {
    discardOverlayHistoryMarker('lightbox');
  } else {
    popOverlayHistoryMarker('lightbox');
  }

  modal.classList.add('opacity-0');
  setTimeout(() => {
    modal.classList.add('hidden');
    lightboxGalleryItems = [];
    lightboxGalleryIndex = 0;
    if (imgEl) {
      imgEl.classList.remove('is-dragging');
      imgEl.style.transform = '';
      imgEl.style.opacity = '1';
      imgEl.removeAttribute('src');
    }
  }, 220);
}

/**
 * Fast Supabase REST helper: routes via Cloudflare Edge (/sb/*) using native fetch
 * with automatic fallback to direct supabase.co if the Worker proxy is unreachable.
 */
async function fetchSupabaseRestFast(restPath, accessToken = '') {
  const headers = {
    'apikey': SUPABASE_PUBLISHABLE_KEY,
    'Authorization': `Bearer ${accessToken || SUPABASE_PUBLISHABLE_KEY}`
  };

  try {
    const proxyRes = await fetch(`${SUPABASE_URL}/rest/v1/${restPath}`, {
      headers,
      cache: 'no-store'
    });
    if (proxyRes.ok) {
      return await proxyRes.json();
    }
  } catch (_proxyErr) {
    // Fallback below if proxy route is unreachable
  }

  const directRes = await fetch(`${SUPABASE_DIRECT_URL}/rest/v1/${restPath}`, {
    headers,
    cache: 'no-store'
  });
  if (!directRes.ok) throw new Error(`HTTP ${directRes.status}`);
  return await directRes.json();
}

let profileHeatmapMomentsIndex = [];
let profileRecentMomentThumbs = [];
let hasStartedHeatmapIndexFetch = false;

function extractMomentThumbnailsFromRawRows(rows, limit = 3) {
  const thumbs = [];
  if (!Array.isArray(rows) || rows.length === 0) return thumbs;
  const sorted = [...rows].sort((a, b) => {
    const ta = a && a.created_at ? new Date(a.created_at).getTime() : 0;
    const tb = b && b.created_at ? new Date(b.created_at).getTime() : 0;
    return tb - ta;
  });
  for (const row of sorted) {
    const mediaList = Array.isArray(row && row.media_urls) ? row.media_urls : [];
    for (const rawMedia of mediaList) {
      const optimized = sanitizeSafeMediaUrl(optimizeMediaUrl(rawMedia));
      if (!optimized) continue;
      if (isVideoMediaUrl(optimized, row && row.media_type)) {
        const { posterUrl } = parseVideoUrlAndPoster(optimized);
        if (posterUrl) {
          thumbs.push(posterUrl);
          if (thumbs.length >= limit) return thumbs;
        }
        continue;
      }
      thumbs.push(optimized);
      if (thumbs.length >= limit) return thumbs;
    }
  }
  return thumbs;
}

(() => {
  try {
    const cachedRaw = localStorage.getItem(MOMENTS_CACHE_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        profileRecentMomentThumbs = extractMomentThumbnailsFromRawRows(parsed, 3);
      }
    }
  } catch (_e) {}
})();

async function fetchProfileHeatmapMomentsIndex(forceRefresh = false) {
  if (hasStartedHeatmapIndexFetch && !forceRefresh) return;
  hasStartedHeatmapIndexFetch = true;
  try {
    const cutoffIso = new Date(Date.now() - 115 * 86400000).toISOString();
    const rows = await fetchSupabaseRestFast(
      `moments?select=id,created_at,media_urls,media_type&created_at=gte.${encodeURIComponent(cutoffIso)}&order=created_at.desc`
    );
    if (Array.isArray(rows)) {
      profileHeatmapMomentsIndex = rows
        .map((r) => ({
          dbId: r && r.id ? String(r.id) : '',
          createdAtTs: r && r.created_at ? new Date(r.created_at).getTime() : 0
        }))
        .filter((r) => r.dbId && Number.isFinite(r.createdAtTs) && r.createdAtTs > 0);
      let nextThumbs = extractMomentThumbnailsFromRawRows(rows, 3);
      if (nextThumbs.length === 0) {
        const recentMediaRows = await fetchSupabaseRestFast(
          'moments?select=created_at,media_urls,media_type&order=created_at.desc&limit=12'
        ).catch(() => null);
        if (Array.isArray(recentMediaRows)) {
          nextThumbs = extractMomentThumbnailsFromRawRows(recentMediaRows, 3);
        }
      }
      if (nextThumbs.length > 0) {
        profileRecentMomentThumbs = nextThumbs;
      }
      if (typeof refreshProfileHeatmapIfVisible === 'function') {
        refreshProfileHeatmapIfVisible();
      }
    }
  } catch (_e) {}
}

/**
 * Fast Supabase REST POST helper: submits directly via Cloudflare Edge (/sb/*) using native fetch
 * so visitor comments work reliably on mobile networks even if the external Supabase JS CDN is slow or blocked.
 */
async function postSupabaseRestFast(restPath, payload, accessToken = '') {
  const headers = {
    'apikey': SUPABASE_PUBLISHABLE_KEY,
    'Authorization': `Bearer ${accessToken || SUPABASE_PUBLISHABLE_KEY}`,
    'Content-Type': 'application/json',
    'Prefer': 'return=minimal'
  };
  const bodyStr = JSON.stringify(payload);

  try {
    const proxyRes = await fetch(`${SUPABASE_URL}/rest/v1/${restPath}`, {
      method: 'POST',
      headers,
      body: bodyStr
    });
    if (proxyRes.ok) {
      return { ok: true };
    }
    if (proxyRes.status >= 400 && proxyRes.status < 500) {
      const errText = await proxyRes.text().catch(() => '');
      throw new Error(errText || `HTTP ${proxyRes.status}`);
    }
  } catch (proxyErr) {
    if (proxyErr && proxyErr.message && proxyErr.message.includes('HTTP 4')) {
      throw proxyErr;
    }
  }

  const directRes = await fetch(`${SUPABASE_DIRECT_URL}/rest/v1/${restPath}`, {
    method: 'POST',
    headers,
    body: bodyStr
  });
  if (!directRes.ok) {
    const errText = await directRes.text().catch(() => '');
    throw new Error(errText || `HTTP ${directRes.status}`);
  }
  return { ok: true };
}

async function uploadSingleFileToR2(file) {
  const client = await ensureSupabaseClientAsync();
  const { data: sessionData } = await client.auth.getSession();
  const accessToken = sessionData && sessionData.session ? sessionData.session.access_token : '';

  const res = await fetch(R2_UPLOAD_ENDPOINT, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': file.type || 'application/octet-stream',
      'X-File-Name': encodeURIComponent(file.name || 'track.mp3')
    },
    body: file
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.url) {
    throw new Error(json.error || `R2 upload failed (${res.status})`);
  }
  return json;
}

/**
 * Center-crops and compresses an uploaded avatar image into a crisp square JPEG (<= 512x512)
 * before streaming to Cloudflare R2 so circular portraits load instantaneously.
 */
function compressAvatarImageForSpeed(file, maxDim = 512) {
  return new Promise((resolve) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      resolve(file);
      return;
    }
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      try {
        const minSide = Math.min(img.width, img.height);
        const sx = Math.round((img.width - minSide) / 2);
        const sy = Math.round((img.height - minSide) / 2);
        const outSize = Math.min(maxDim, Math.max(128, minSide));
        const canvas = document.createElement('canvas');
        canvas.width = outSize;
        canvas.height = outSize;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, outSize, outSize);
        canvas.toBlob((blob) => {
          if (!blob) { resolve(file); return; }
          resolve(new File([blob], 'rudy-avatar.jpg', { type: 'image/jpeg' }));
        }, 'image/jpeg', 0.86);
      } catch (_e) {
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve(file);
    };
    img.src = objUrl;
  });
}

/* ========================================================================
   DISCREET AUTHOR AUTHENTICATION & SUPABASE LIVE MOMENTS ENGINE
   ======================================================================== */
function registerSecretTap() {
  secretTapCount += 1;
  if (secretTapTimer) clearTimeout(secretTapTimer);
  if (secretTapCount >= 3) {
    secretTapCount = 0;
    openAuthorLoginModal();
    return;
  }
  secretTapTimer = setTimeout(() => {
    secretTapCount = 0;
  }, 650);
}

function openAuthorLoginModal() {
  if (isAuthorAuthenticated) {
    switchChapterDirectly('moment');
    return;
  }
  loadSupabaseSdk().catch(() => {});
  const modal = document.getElementById('author-login-modal');
  const statusEl = document.getElementById('author-login-status');
  if (!modal) return;
  if (modal.classList.contains('hidden')) {
    pushOverlayHistoryMarker('author-login');
  }
  if (statusEl) statusEl.textContent = '';
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => {
    const emailInput = document.getElementById('author-email-input');
    if (emailInput) emailInput.focus();
  }, 60);
}

function closeAuthorLoginModal(fromPopstate = false, skipHistoryPop = false) {
  const modal = document.getElementById('author-login-modal');
  if (!modal || modal.classList.contains('hidden')) {
    discardOverlayHistoryMarker('author-login');
    return;
  }
  if (fromPopstate || skipHistoryPop) {
    discardOverlayHistoryMarker('author-login');
  } else {
    popOverlayHistoryMarker('author-login');
  }
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

async function handleAuthorLoginSubmit(event) {
  event.preventDefault();
  const email = document.getElementById('author-email-input').value.trim();
  const password = document.getElementById('author-password-input').value;
  const statusEl = document.getElementById('author-login-status');
  const submitBtn = document.getElementById('btn-author-signin');

  if (!email || !password) return;

  submitBtn.disabled = true;
  submitBtn.textContent = 'VERIFYING...';
  statusEl.textContent = '';

  try {
    const client = await ensureSupabaseClientAsync();
    if (!client) throw new Error('Auth service unavailable.');
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) {
      statusEl.textContent = error.message || 'Invalid credentials.';
      statusEl.className = 'font-mono-code text-[11px] text-rose-400 min-h-[16px]';
    } else {
      isAuthorAuthenticated = true;
      if (typeof syncButterflyBubbleUi === 'function') syncButterflyBubbleUi();
      document.getElementById('author-password-input').value = '';
      closeAuthorLoginModal(false, true);
      await loadFeatureModule('moment').catch(() => {});
      if (typeof fetchMomentComments === 'function') await fetchMomentComments();
      if (typeof fetchFriendsList === 'function') fetchFriendsList(true);
      await switchChapterDirectly('moment');
    }
  } catch (err) {
    statusEl.textContent = (err && err.message) ? err.message : 'Connection error. Please try again.';
    statusEl.className = 'font-mono-code text-[11px] text-rose-400 min-h-[16px]';
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'UNLOCK STUDIO ↵';
  }
}

async function handleAuthorLogout() {
  const client = ensureSupabaseClient();
  if (client) {
    await client.auth.signOut().catch(() => {});
  }
  isAuthorAuthenticated = false;
  if (typeof syncButterflyBubbleUi === 'function') syncButterflyBubbleUi();
  if (typeof selectedMomentFiles !== 'undefined') selectedMomentFiles = [];
  if (typeof revokeComposerPreviewUrls === 'function') revokeComposerPreviewUrls();
  if (typeof handleFriendsAuthLogout === 'function') handleFriendsAuthLogout();
  if (typeof fetchMomentComments === 'function') await fetchMomentComments();
  if (currentView === 'chapter' && activeBookId) {
    renderChapterContent(activeBookId);
  }
}

async function initSupabaseSession() {
  // Public visitors without a saved auth token never download external Supabase JS SDK
  if (!hasStoredSupabaseSession()) {
    isAuthorAuthenticated = false;
    if (typeof syncButterflyBubbleUi === 'function') syncButterflyBubbleUi();
    return;
  }

  try {
    const client = await ensureSupabaseClientAsync();
    if (!client) return;
    const { data } = await client.auth.getSession();
    isAuthorAuthenticated = Boolean(data && data.session);
    if (typeof syncButterflyBubbleUi === 'function') syncButterflyBubbleUi();
    if (isAuthorAuthenticated) {
      if (typeof fetchMomentComments === 'function') fetchMomentComments();
      if (typeof fetchFriendsList === 'function') fetchFriendsList(true);
      if (currentView === 'chapter' && activeBookId) {
        renderChapterContent(activeBookId);
      }
    }

    client.auth.onAuthStateChange(async (_event, session) => {
      const nextAuth = Boolean(session);
      if (nextAuth !== isAuthorAuthenticated) {
        isAuthorAuthenticated = nextAuth;
        if (typeof syncButterflyBubbleUi === 'function') syncButterflyBubbleUi();
        if (!isAuthorAuthenticated && typeof handleFriendsAuthLogout === 'function') {
          handleFriendsAuthLogout();
        } else if (typeof fetchFriendsList === 'function') {
          fetchFriendsList(true);
        }
        if (typeof fetchMomentComments === 'function') await fetchMomentComments();
        if (currentView === 'chapter' && activeBookId) {
          renderChapterContent(activeBookId);
        }
      }
    });
  } catch (err) {
    console.warn('Auth session check skipped:', err);
  }
}

/* ========================================================================
   SITE CONFIG (PROFILE FOCUS TAGS & BUTTERFLY BUBBLE — CLOUDFLARE R2 SYNC)
   ======================================================================== */
const SITE_CONFIG_CACHE_KEY = 'rudy_site_config_v1';
const ALLOWED_DEFAULT_BOOK_IDS = new Set(['', 'shelf', 'profile', 'moment', 'art', 'work']);
const DEFAULT_SITE_CONFIG = {
  profileTags: [
    { id: 'tag-english', label: 'English Learning', color: '#007aff' },
    { id: 'tag-thinking', label: 'Thinking', color: '#34c759' },
    { id: 'tag-math', label: 'Math', color: '#5856d6' }
  ],
  butterflyBubbleText: '',
  chapterButterflyBubbleText: '',
  backToTopBubbleText: 'Back to top?',
  shelfQuoteText: 'Read slowly, live honestly, share generously.',
  midnightQuoteText: 'Still awake? Put on a vinyl and stay a while.',
  showSendMessage: true,
  avatarUrl: '',
  avatarKey: '',
  glassOpacity: 68,
  backgroundUrl: '',
  backgroundKey: '',
  defaultBookId: 'profile',
  winterSnowEnabled: false
};

function sanitizeGlassOpacity(val, fallback = DEFAULT_SITE_CONFIG.glassOpacity) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(15, Math.min(95, Math.round(n)));
}

function sanitizeDefaultBookId(val, fallback = DEFAULT_SITE_CONFIG.defaultBookId) {
  const clean = typeof val === 'string' ? val.trim() : '';
  return ALLOWED_DEFAULT_BOOK_IDS.has(clean) ? (clean || fallback) : fallback;
}

let siteConfig = (() => {
  try {
    const raw = localStorage.getItem(SITE_CONFIG_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        profileTags: Array.isArray(parsed.profileTags) ? parsed.profileTags : DEFAULT_SITE_CONFIG.profileTags.map(t => ({ ...t })),
        butterflyBubbleText: typeof parsed.butterflyBubbleText === 'string'
          ? parsed.butterflyBubbleText.trim().slice(0, 80)
          : DEFAULT_SITE_CONFIG.butterflyBubbleText,
        chapterButterflyBubbleText: typeof parsed.chapterButterflyBubbleText === 'string'
          ? parsed.chapterButterflyBubbleText.trim().slice(0, 80)
          : DEFAULT_SITE_CONFIG.chapterButterflyBubbleText,
        backToTopBubbleText: typeof parsed.backToTopBubbleText === 'string'
          ? parsed.backToTopBubbleText.trim().slice(0, 80)
          : DEFAULT_SITE_CONFIG.backToTopBubbleText,
        shelfQuoteText: typeof parsed.shelfQuoteText === 'string'
          ? parsed.shelfQuoteText.trim().slice(0, 140)
          : DEFAULT_SITE_CONFIG.shelfQuoteText,
        midnightQuoteText: typeof parsed.midnightQuoteText === 'string'
          ? parsed.midnightQuoteText.trim().slice(0, 140)
          : DEFAULT_SITE_CONFIG.midnightQuoteText,
        showSendMessage: typeof parsed.showSendMessage === 'boolean'
          ? parsed.showSendMessage
          : DEFAULT_SITE_CONFIG.showSendMessage,
        avatarUrl: sanitizeSafeMediaUrl(parsed.avatarUrl, DEFAULT_SITE_CONFIG.avatarUrl),
        avatarKey: typeof parsed.avatarKey === 'string' ? parsed.avatarKey : '',
        glassOpacity: sanitizeGlassOpacity(parsed.glassOpacity, DEFAULT_SITE_CONFIG.glassOpacity),
        backgroundUrl: typeof parsed.backgroundUrl === 'string' && parsed.backgroundUrl.trim()
          ? sanitizeSafeMediaUrl(parsed.backgroundUrl, '')
          : '',
        backgroundKey: typeof parsed.backgroundKey === 'string' ? parsed.backgroundKey.trim().slice(0, 200) : '',
        defaultBookId: sanitizeDefaultBookId(parsed.defaultBookId, DEFAULT_SITE_CONFIG.defaultBookId),
        winterSnowEnabled: Boolean(parsed.winterSnowEnabled)
      };
    }
  } catch (_e) {}
  return {
    profileTags: DEFAULT_SITE_CONFIG.profileTags.map(t => ({ ...t })),
    butterflyBubbleText: DEFAULT_SITE_CONFIG.butterflyBubbleText,
    chapterButterflyBubbleText: DEFAULT_SITE_CONFIG.chapterButterflyBubbleText,
    backToTopBubbleText: DEFAULT_SITE_CONFIG.backToTopBubbleText,
    shelfQuoteText: DEFAULT_SITE_CONFIG.shelfQuoteText,
    midnightQuoteText: DEFAULT_SITE_CONFIG.midnightQuoteText,
    showSendMessage: DEFAULT_SITE_CONFIG.showSendMessage,
    avatarUrl: DEFAULT_SITE_CONFIG.avatarUrl,
    avatarKey: '',
    glassOpacity: DEFAULT_SITE_CONFIG.glassOpacity,
    backgroundUrl: '',
    backgroundKey: '',
    defaultBookId: DEFAULT_SITE_CONFIG.defaultBookId,
    winterSnowEnabled: false
  };
})();

function getRudyAvatarUrl() {
  const url = sanitizeSafeMediaUrl(siteConfig && siteConfig.avatarUrl, '');
  if (!url || url === './avatar.jpg' || url === 'avatar.jpg') {
    return getInlineSvgFallbackDataUri('Rudy');
  }
  return url;
}

function applySiteAppearanceFromConfig(overrideGlassOpacity = null) {
  const root = document.documentElement;
  const pct = sanitizeGlassOpacity(
    overrideGlassOpacity !== null ? overrideGlassOpacity : (siteConfig && siteConfig.glassOpacity),
    DEFAULT_SITE_CONFIG.glassOpacity
  );
  const alpha = (pct / 100).toFixed(2);
  const cardAlpha = Math.max(0.14, Math.min(0.95, pct / 100)).toFixed(2);
  const navAlpha = Math.max(0.12, Math.min(0.92, (pct * 0.88) / 100)).toFixed(2);
  const lightPillAlpha = Math.max(0.28, Math.min(0.96, (pct * 0.92 + 16) / 100)).toFixed(2);
  root.style.setProperty('--glass-alpha', alpha);
  root.style.setProperty('--glass-card-alpha', cardAlpha);
  root.style.setProperty('--glass-nav-alpha', navAlpha);
  root.style.setProperty('--glass-light-pill-alpha', lightPillAlpha);

  const bgUrl = siteConfig && typeof siteConfig.backgroundUrl === 'string'
    ? sanitizeSafeMediaUrl(siteConfig.backgroundUrl, '')
    : '';
  const hasBg = Boolean(bgUrl);
  root.classList.toggle('has-site-wallpaper', hasBg);

  const bgEl = document.getElementById('site-bg-wallpaper');
  if (bgEl) {
    if (hasBg) {
      const safeCssUrl = bgUrl.replace(/["'()\\]/g, encodeURIComponent);
      bgEl.style.backgroundImage = `url("${safeCssUrl}")`;
      bgEl.classList.add('is-active');
    } else {
      bgEl.style.backgroundImage = '';
      bgEl.classList.remove('is-active');
    }
  }

  const snowOn = Boolean(siteConfig && siteConfig.winterSnowEnabled);
  root.classList.toggle('has-winter-snow', snowOn);
  syncWinterSnowCanvas(snowOn);
}

let winterSnowRafId = 0;
let winterSnowResizeHandler = null;
let winterSnowVisHandler = null;

function syncWinterSnowCanvas(enabled) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const existing = document.getElementById('winter-snow-canvas');
  if (!enabled) {
    if (winterSnowRafId) {
      cancelAnimationFrame(winterSnowRafId);
      winterSnowRafId = 0;
    }
    if (winterSnowResizeHandler) {
      window.removeEventListener('resize', winterSnowResizeHandler);
      winterSnowResizeHandler = null;
    }
    if (winterSnowVisHandler) {
      document.removeEventListener('visibilitychange', winterSnowVisHandler);
      winterSnowVisHandler = null;
    }
    if (existing) existing.remove();
    return;
  }

  if (existing && winterSnowRafId) return;
  const canvas = existing || document.createElement('canvas');
  canvas.id = 'winter-snow-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  if (!existing && document.body) {
    document.body.appendChild(canvas);
  } else if (!existing) {
    return;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let w = window.innerWidth;
  let h = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  const setupSize = () => {
    w = window.innerWidth;
    h = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(w * dpr));
    canvas.height = Math.max(1, Math.floor(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  setupSize();

  const flakeCount = w < 640 ? 28 : 54;
  const flakes = Array.from({ length: flakeCount }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    r: 1.4 + Math.random() * 2.6,
    vy: 0.45 + Math.random() * 0.95,
    vx: (Math.random() - 0.5) * 0.35,
    phase: Math.random() * Math.PI * 2,
    alpha: 0.35 + Math.random() * 0.55,
  }));

  winterSnowResizeHandler = setupSize;
  window.addEventListener('resize', winterSnowResizeHandler);

  let lastTs = performance.now();
  const drawFrame = (now) => {
    if (!document.documentElement.classList.contains('has-winter-snow')) {
      syncWinterSnowCanvas(false);
      return;
    }
    if (document.hidden) {
      winterSnowRafId = 0;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.008, (now - lastTs) / 1000));
    lastTs = now;
    ctx.clearRect(0, 0, w, h);
    const isLight = document.documentElement.classList.contains('theme-light');
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.phase += dt * 1.4;
      f.y += f.vy * dt * 54;
      f.x += (f.vx + Math.sin(f.phase) * 0.38) * dt * 42;
      if (f.y > h + 8) {
        f.y = -8;
        f.x = Math.random() * w;
      }
      if (f.x > w + 8) f.x = -8;
      if (f.x < -8) f.x = w + 8;

      const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 1.8);
      if (isLight) {
        grad.addColorStop(0, `rgba(255, 255, 255, ${Math.min(0.95, f.alpha + 0.15)})`);
        grad.addColorStop(0.55, `rgba(186, 230, 253, ${f.alpha * 0.65})`);
        grad.addColorStop(1, 'rgba(186, 230, 253, 0)');
      } else {
        grad.addColorStop(0, `rgba(255, 255, 255, ${f.alpha})`);
        grad.addColorStop(0.6, `rgba(219, 234, 254, ${f.alpha * 0.45})`);
        grad.addColorStop(1, 'rgba(219, 234, 254, 0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    winterSnowRafId = requestAnimationFrame(drawFrame);
  };

  winterSnowVisHandler = () => {
    if (!document.hidden && !winterSnowRafId && document.documentElement.classList.contains('has-winter-snow')) {
      lastTs = performance.now();
      winterSnowRafId = requestAnimationFrame(drawFrame);
    }
  };
  document.addEventListener('visibilitychange', winterSnowVisHandler);
  winterSnowRafId = requestAnimationFrame(drawFrame);
}

let hasFetchedSiteConfig = false;

function persistSiteConfigLocal() {
  try {
    localStorage.setItem(SITE_CONFIG_CACHE_KEY, JSON.stringify(siteConfig));
  } catch (_e) {}
}

async function fetchSiteConfig() {
  hasFetchedSiteConfig = true;
  try {
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/site-config`, { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (!data || typeof data !== 'object') return;

    let changed = false;
    if (Array.isArray(data.profileTags)) {
      siteConfig.profileTags = data.profileTags
        .filter(t => t && typeof t.label === 'string' && t.label.trim())
        .slice(0, 8)
        .map((t, idx) => ({
          id: t.id || `tag-${idx + 1}`,
          label: t.label.trim().slice(0, 32),
          color: sanitizeHexColor(t.color, '#e4d4a7')
        }));
      changed = true;
    }
    if (typeof data.butterflyBubbleText === 'string') {
      const nextProfileBubble = data.butterflyBubbleText.trim().slice(0, 80);
      if (nextProfileBubble !== siteConfig.butterflyBubbleText) {
        siteConfig.butterflyBubbleText = nextProfileBubble;
        changed = true;
      }
    }
    if (typeof data.chapterButterflyBubbleText === 'string') {
      const nextChapterBubble = data.chapterButterflyBubbleText.trim().slice(0, 80);
      if (nextChapterBubble !== siteConfig.chapterButterflyBubbleText) {
        siteConfig.chapterButterflyBubbleText = nextChapterBubble;
        changed = true;
      }
    }
    if (typeof data.backToTopBubbleText === 'string') {
      siteConfig.backToTopBubbleText = data.backToTopBubbleText.trim().slice(0, 80);
      changed = true;
    }
    if (typeof data.shelfQuoteText === 'string') {
      const nextShelfQuote = data.shelfQuoteText.trim().slice(0, 140);
      if (nextShelfQuote !== siteConfig.shelfQuoteText) {
        siteConfig.shelfQuoteText = nextShelfQuote;
        changed = true;
      }
    }
    if (typeof data.midnightQuoteText === 'string') {
      const nextMidnightQuote = data.midnightQuoteText.trim().slice(0, 140);
      if (nextMidnightQuote !== siteConfig.midnightQuoteText) {
        siteConfig.midnightQuoteText = nextMidnightQuote;
        changed = true;
      }
    }
    if (typeof data.showSendMessage === 'boolean') {
      if (data.showSendMessage !== siteConfig.showSendMessage) {
        siteConfig.showSendMessage = data.showSendMessage;
        changed = true;
      }
    }
    if (typeof data.avatarUrl === 'string' && data.avatarUrl.trim()) {
      siteConfig.avatarUrl = sanitizeSafeMediaUrl(data.avatarUrl, DEFAULT_SITE_CONFIG.avatarUrl);
      changed = true;
    }
    if (typeof data.avatarKey === 'string') {
      siteConfig.avatarKey = data.avatarKey.trim().slice(0, 200);
    }
    if (data.glassOpacity !== undefined) {
      const nextGlass = sanitizeGlassOpacity(data.glassOpacity, DEFAULT_SITE_CONFIG.glassOpacity);
      if (nextGlass !== siteConfig.glassOpacity) {
        siteConfig.glassOpacity = nextGlass;
        changed = true;
      }
    }
    if (typeof data.backgroundUrl === 'string') {
      const nextBgUrl = data.backgroundUrl.trim() ? sanitizeSafeMediaUrl(data.backgroundUrl, '') : '';
      if (nextBgUrl !== siteConfig.backgroundUrl) {
        siteConfig.backgroundUrl = nextBgUrl;
        changed = true;
      }
    }
    if (typeof data.backgroundKey === 'string') {
      siteConfig.backgroundKey = data.backgroundKey.trim().slice(0, 200);
    }
    if (typeof data.defaultBookId === 'string') {
      const nextBook = sanitizeDefaultBookId(data.defaultBookId, DEFAULT_SITE_CONFIG.defaultBookId);
      if (nextBook !== siteConfig.defaultBookId) {
        siteConfig.defaultBookId = nextBook;
        changed = true;
      }
    }
    if (typeof data.winterSnowEnabled === 'boolean') {
      if (data.winterSnowEnabled !== siteConfig.winterSnowEnabled) {
        siteConfig.winterSnowEnabled = data.winterSnowEnabled;
        changed = true;
      }
    }
    if (changed) {
      persistSiteConfigLocal();
      applySiteAppearanceFromConfig();
      if (typeof syncButterflyBubbleUi === 'function') syncButterflyBubbleUi();
      if (typeof currentView !== 'undefined' && currentView === 'chapter' && (activeBookId === 'profile' || activeBookId === 'moment')) {
        renderChapterContent(activeBookId);
        setTimeout(() => syncButterflyToCloseButton(false), 60);
      }
      if (typeof isFriendsSkyOpen !== 'undefined' && isFriendsSkyOpen && typeof renderFriendsSkyStage === 'function') {
        renderFriendsSkyStage(false);
      }
    }
  } catch (err) {
    console.warn('Site config sync skipped:', err);
  }
}

async function saveSiteConfigToR2(partialUpdates = {}) {
  if (Array.isArray(partialUpdates.profileTags)) {
    siteConfig.profileTags = partialUpdates.profileTags
      .filter(t => t && typeof t.label === 'string' && t.label.trim())
      .slice(0, 8)
      .map((t, idx) => ({
        id: t.id || `tag-${Date.now()}-${idx}`,
        label: t.label.trim().slice(0, 32),
        color: sanitizeHexColor(t.color, '#007aff')
      }));
  }
  if (typeof partialUpdates.butterflyBubbleText === 'string') {
    siteConfig.butterflyBubbleText = partialUpdates.butterflyBubbleText.trim().slice(0, 80);
  }
  if (typeof partialUpdates.chapterButterflyBubbleText === 'string') {
    siteConfig.chapterButterflyBubbleText = partialUpdates.chapterButterflyBubbleText.trim().slice(0, 80);
  }
  if (typeof partialUpdates.backToTopBubbleText === 'string') {
    siteConfig.backToTopBubbleText = partialUpdates.backToTopBubbleText.trim().slice(0, 80);
  }
  if (typeof partialUpdates.shelfQuoteText === 'string') {
    siteConfig.shelfQuoteText = partialUpdates.shelfQuoteText.trim().slice(0, 140);
  }
  if (typeof partialUpdates.midnightQuoteText === 'string') {
    siteConfig.midnightQuoteText = partialUpdates.midnightQuoteText.trim().slice(0, 140);
  }
  if (typeof partialUpdates.showSendMessage === 'boolean') {
    siteConfig.showSendMessage = partialUpdates.showSendMessage;
  }
  if (typeof partialUpdates.avatarUrl === 'string') {
    siteConfig.avatarUrl = sanitizeSafeMediaUrl(partialUpdates.avatarUrl, DEFAULT_SITE_CONFIG.avatarUrl);
  }
  if (typeof partialUpdates.avatarKey === 'string') {
    siteConfig.avatarKey = partialUpdates.avatarKey.trim().slice(0, 200);
  }
  if (partialUpdates.glassOpacity !== undefined) {
    siteConfig.glassOpacity = sanitizeGlassOpacity(partialUpdates.glassOpacity, DEFAULT_SITE_CONFIG.glassOpacity);
  }
  if (typeof partialUpdates.backgroundUrl === 'string') {
    siteConfig.backgroundUrl = partialUpdates.backgroundUrl.trim()
      ? sanitizeSafeMediaUrl(partialUpdates.backgroundUrl, '')
      : '';
  }
  if (typeof partialUpdates.backgroundKey === 'string') {
    siteConfig.backgroundKey = partialUpdates.backgroundKey.trim().slice(0, 200);
  }
  if (typeof partialUpdates.defaultBookId === 'string') {
    siteConfig.defaultBookId = sanitizeDefaultBookId(partialUpdates.defaultBookId, DEFAULT_SITE_CONFIG.defaultBookId);
  }
  if (typeof partialUpdates.winterSnowEnabled === 'boolean') {
    siteConfig.winterSnowEnabled = partialUpdates.winterSnowEnabled;
  }


  persistSiteConfigLocal();
  applySiteAppearanceFromConfig();
  if (typeof syncButterflyBubbleUi === 'function') syncButterflyBubbleUi();

  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated) {
    return { ok: false, localOnly: true, error: 'Author login required' };
  }

  const getToken = async (forceRefresh = false) => {
    try {
      if (forceRefresh) {
        const { data: refreshed } = await client.auth.refreshSession();
        if (refreshed && refreshed.session && refreshed.session.access_token) {
          return refreshed.session.access_token;
        }
      }
      const { data: sessionData } = await client.auth.getSession();
      const sess = sessionData && sessionData.session ? sessionData.session : null;
      const isExpiring = Boolean(sess && sess.expires_at && sess.expires_at * 1000 <= Date.now() + 60000);
      if (!sess || !sess.access_token || isExpiring) {
        const { data: refreshed } = await client.auth.refreshSession().catch(() => ({ data: null }));
        if (refreshed && refreshed.session && refreshed.session.access_token) {
          return refreshed.session.access_token;
        }
      }
      return sess && sess.access_token ? sess.access_token : '';
    } catch (_e) {
      return '';
    }
  };

  try {
    let accessToken = await getToken(false);
    let res = await fetch(`${R2_UPLOAD_ENDPOINT}/site-config`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(siteConfig)
    });
    if (res.status === 401) {
      const refreshedToken = await getToken(true);
      if (refreshedToken) {
        accessToken = refreshedToken;
        res = await fetch(`${R2_UPLOAD_ENDPOINT}/site-config`, {
          method: 'PUT',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(siteConfig)
        });
      }
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: json.error || `Save failed (${res.status})` };
    }
    return { ok: true, config: json.config || siteConfig };
  } catch (err) {
    return { ok: false, error: err.message || 'Network error' };
  }
}

/* ========================================================================
   MEDIA COMPRESSION (IMAGE CANVAS + ON-DEMAND DESKTOP FFMPEG.WASM VIDEO)
   ======================================================================== */
let browserWebpEncodeSupport = null;
function canBrowserEncodeWebp() {
  if (browserWebpEncodeSupport !== null) return browserWebpEncodeSupport;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    browserWebpEncodeSupport = c.toDataURL('image/webp').startsWith('data:image/webp');
  } catch (_e) {
    browserWebpEncodeSupport = false;
  }
  return browserWebpEncodeSupport;
}

function isHeicLikeFile(file) {
  if (!file) return false;
  const t = String(file.type || '').toLowerCase();
  const n = String(file.name || '').toLowerCase();
  return t === 'image/heic' || t === 'image/heif' || /\.(heic|heif)$/i.test(n);
}

async function warnIfUnsupportedHeicFiles(files, onNotice) {
  const heics = Array.from(files || []).filter(isHeicLikeFile);
  if (!heics.length) return false;
  const canDecode = await new Promise((resolve) => {
    const img = new Image();
    const u = URL.createObjectURL(heics[0]);
    img.onload = () => { URL.revokeObjectURL(u); resolve(true); };
    img.onerror = () => { URL.revokeObjectURL(u); resolve(false); };
    img.src = u;
  });
  if (typeof onNotice === 'function') {
    if (!canDecode) {
      onNotice(`提示：${heics.map(f => f.name).join(', ')} 为苹果 HEIC 格式，当前浏览器无法预览或转码（Chrome/Android/Windows 访客也会显示失败），建议先转成 JPG 或 WebP 再上传。`, true);
    } else {
      onNotice('检测到 HEIC 照片：上传时将自动转为 WebP/JPG，确保全平台访客都能正常显示。', false);
    }
  }
  return !canDecode;
}

/**
 * Extracts a lightweight first-frame WebP/JPEG poster File from a picked video File.
 */
function extractVideoPosterFile(videoFile, maxWidth = 960) {
  return new Promise((resolve) => {
    if (!videoFile || !videoFile.type || !videoFile.type.startsWith('video/')) {
      resolve(null);
      return;
    }
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    const objUrl = URL.createObjectURL(videoFile);
    let settled = false;
    const finish = (out) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      try { video.pause(); } catch (_e) {}
      video.removeAttribute('src');
      URL.revokeObjectURL(objUrl);
      resolve(out);
    };
    const captureFrame = () => {
      try {
        const vw = video.videoWidth || 0;
        const vh = video.videoHeight || 0;
        if (!vw || !vh) {
          finish(null);
          return;
        }
        const scale = Math.min(1, maxWidth / vw);
        const w = Math.max(1, Math.round(vw * scale));
        const h = Math.max(1, Math.round(vh * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, w, h);
        const useWebp = canBrowserEncodeWebp();
        const mime = useWebp ? 'image/webp' : 'image/jpeg';
        const ext = useWebp ? 'webp' : 'jpg';
        const base = (videoFile.name || 'video').replace(/\.[^/.]+$/, '');
        canvas.toBlob((blob) => {
          if (!blob || !blob.size) {
            finish(null);
            return;
          }
          finish(new File([blob], `${base}-poster.${ext}`, { type: mime }));
        }, mime, 0.78);
      } catch (_e) {
        finish(null);
      }
    };
    const timeoutId = setTimeout(() => {
      if (video.readyState >= 2) {
        captureFrame();
      } else {
        finish(null);
      }
    }, 4500);
    video.onloadedmetadata = () => {
      const targetTime = Number.isFinite(video.duration) && video.duration > 0.3 ? 0.15 : 0.02;
      try {
        video.currentTime = targetTime;
      } catch (_e) {
        captureFrame();
      }
    };
    video.onseeked = captureFrame;
    video.onloadeddata = () => {
      setTimeout(() => { if (!settled && video.readyState >= 2) captureFrame(); }, 250);
    };
    video.onerror = () => finish(null);
    video.src = objUrl;
  });
}

function compressImageFileForSpeed(file, maxDim = 1600, quality = 0.84) {
  return new Promise((resolve) => {
    const isHeic = isHeicLikeFile(file);
    if (!file || (!file.type.startsWith('image/') && !isHeic) || file.type === 'image/gif' || file.type === 'image/svg+xml') {
      resolve(file);
      return;
    }
    if (!isHeic && file.size < 160 * 1024) {
      resolve(file);
      return;
    }
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      try {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const useWebp = canBrowserEncodeWebp();
        const mime = useWebp ? 'image/webp' : 'image/jpeg';
        const ext = useWebp ? 'webp' : 'jpg';
        canvas.toBlob((blob) => {
          if (!blob || (!isHeic && blob.size >= file.size)) {
            resolve(file);
            return;
          }
          const base = (file.name || 'photo').replace(/\.[^/.]+$/, '');
          resolve(new File([blob], `${base}.${ext}`, { type: mime }));
        }, mime, quality);
      } catch (_e) {
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve(file);
    };
    img.src = objUrl;
  });
}

let ffmpegInstancePromise = null;
function loadSingleThreadFfmpeg(onProgress) {
  if (ffmpegInstancePromise) return ffmpegInstancePromise;
  ffmpegInstancePromise = new Promise(async (resolve, reject) => {
    try {
      if (!window.FFmpeg) {
        await new Promise((resScript, rejScript) => {
          const s = document.createElement('script');
          s.src = 'https://unpkg.com/@ffmpeg/ffmpeg@0.11.6/dist/ffmpeg.min.js';
          s.async = true;
          s.onload = resScript;
          s.onerror = () => rejScript(new Error('Failed to load video compressor'));
          document.head.appendChild(s);
        });
      }
      const { createFFmpeg } = window.FFmpeg;
      const instance = createFFmpeg({
        mainName: 'main',
        corePath: 'https://unpkg.com/@ffmpeg/core-st@0.11.1/dist/ffmpeg-core.js',
        log: false,
        progress: (p) => {
          if (typeof onProgress === 'function' && p && Number.isFinite(p.ratio)) {
            onProgress(Math.max(0, Math.min(1, p.ratio)));
          }
        }
      });
      await instance.load();
      resolve(instance);
    } catch (err) {
      ffmpegInstancePromise = null;
      reject(err);
    }
  });
  return ffmpegInstancePromise;
}

async function compressVideoFileWithFfmpeg(file, onProgress) {
  if (!file || !file.type || !file.type.startsWith('video/')) return file;
  try {
    const ffmpeg = await loadSingleThreadFfmpeg(onProgress);
    const { fetchFile } = window.FFmpeg;
    const ext = (file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
    const inName = `in.${ext}`;
    const outName = 'out.mp4';
    ffmpeg.FS('writeFile', inName, await fetchFile(file));
    await ffmpeg.run(
      '-i', inName,
      '-vf', "scale='min(1280,iw)':-2",
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '28',
      '-c:a', 'aac',
      '-b:a', '96k',
      '-movflags', '+faststart',
      outName
    );
    const data = ffmpeg.FS('readFile', outName);
    try { ffmpeg.FS('unlink', inName); } catch (_e) {}
    try { ffmpeg.FS('unlink', outName); } catch (_e) {}
    const blob = new Blob([data.buffer], { type: 'video/mp4' });
    if (!blob.size || blob.size >= file.size) return file;
    const base = (file.name || 'video').replace(/\.[^/.]+$/, '');
    return new File([blob], `${base}.mp4`, { type: 'video/mp4' });
  } catch (err) {
    console.warn('Video compression skipped, using original:', err);
    return file;
  }
}

/* ========================================================================
   GITHUB PRIVATE VAULT STORAGE HELPERS (dbhhseeking-max/rudy-vault)
   ======================================================================== */
const GITHUB_PROXY_PREFIX = `${R2_UPLOAD_ENDPOINT}/gh/`;

function extractGitHubPathFromMediaUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const clean = url.split(/[?#]/)[0].trim();
  if (!clean.startsWith(GITHUB_PROXY_PREFIX)) return '';
  try {
    return decodeURIComponent(clean.slice(GITHUB_PROXY_PREFIX.length)).replace(/^\/+/, '');
  } catch (_e) {
    return '';
  }
}

async function getAuthorAccessTokenOrThrow() {
  const client = await ensureSupabaseClientAsync();
  const { data: sessionData } = await client.auth.getSession();
  const token = sessionData && sessionData.session ? sessionData.session.access_token : '';
  if (!token) throw new Error('Author login required');
  return token;
}

async function fetchGitHubFolders() {
  try {
    const token = await getAuthorAccessTokenOrThrow();
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/gh-folders`, {
      headers: { 'Authorization': `Bearer ${token}` },
      cache: 'no-store'
    });
    if (!res.ok) return ['moments', 'work-media', 'work-vault'];
    const json = await res.json().catch(() => ({}));
    return Array.isArray(json.folders) && json.folders.length > 0
      ? json.folders
      : ['moments', 'work-media', 'work-vault'];
  } catch (_e) {
    return ['moments', 'work-media', 'work-vault'];
  }
}

async function createGitHubFolder(folderPath) {
  const clean = String(folderPath || '').trim().replace(/^\/+|\/+$/g, '');
  if (!clean) throw new Error('Empty folder name');
  const token = await getAuthorAccessTokenOrThrow();
  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/gh-folder`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ folder: clean })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    throw new Error(json.error || `Folder create failed (${res.status})`);
  }
  return json;
}

async function uploadSingleFileToGitHub(file, folder = 'moments') {
  const token = await getAuthorAccessTokenOrThrow();
  const cleanFolder = String(folder || 'moments').trim().replace(/^\/+|\/+$/g, '') || 'moments';
  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/gh-upload`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': file.type || 'application/octet-stream',
      'X-File-Name': encodeURIComponent(file.name || 'media.bin'),
      'X-Target-Folder': encodeURIComponent(cleanFolder)
    },
    body: file
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.url) {
    throw new Error(json.error || `GitHub upload failed (${res.status})`);
  }
  return json;
}

async function deleteGitHubVaultFile(ghPath) {
  if (!ghPath) return;
  try {
    const token = await getAuthorAccessTokenOrThrow();
    await fetch(`${R2_UPLOAD_ENDPOINT}/gh-file?path=${encodeURIComponent(ghPath)}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    });
  } catch (_e) {}
}

async function archiveVaultToGitHub(vaultPayload) {
  const token = await getAuthorAccessTokenOrThrow();
  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/gh-archive-notes`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(vaultPayload)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    throw new Error(json.error || `GitHub archive failed (${res.status})`);
  }
  return json;
}

/* ========================================================================
   MOMENTS PERSISTENT 8-LIKE CAP & SINGLE-IP WORKER RELAY HELPERS
   ======================================================================== */
const MOMENT_LIKES_STORAGE_KEY = 'rudy_liked_moments_v1';

function getLikedMomentsSet() {
  try {
    const raw = localStorage.getItem(MOMENT_LIKES_STORAGE_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr.map(String));
    }
  } catch (_e) {}
  return new Set();
}

function hasLikedMomentLocally(momentId) {
  return getLikedMomentsSet().has(String(momentId));
}

function markMomentLikedLocal(momentId) {
  try {
    const set = getLikedMomentsSet();
    set.add(String(momentId));
    localStorage.setItem(MOMENT_LIKES_STORAGE_KEY, JSON.stringify(Array.from(set).slice(-200)));
  } catch (_e) {}
}

async function incrementMomentLikeOnServer(momentId) {
  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/moment-like`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ momentId: String(momentId) })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error || `Like failed (${res.status})`);
  }
  return json;
}

/* ========================================================================
   ONE-CLICK DARK / WARM PAPER LIGHT THEME ENGINE
   ======================================================================== */
const SITE_THEME_STORAGE_KEY = 'rudy_site_theme_v1';

function getSiteTheme() {
  return document.documentElement.classList.contains('theme-light') ? 'light' : 'dark';
}

function syncThemeToggleUi() {
  const isLight = getSiteTheme() === 'light';
  const btn = document.getElementById('btn-theme-toggle');
  if (btn) {
    btn.setAttribute('aria-pressed', isLight ? 'true' : 'false');
    btn.title = isLight ? 'Switch to Dark Mode' : 'Switch to Apple Light Mode';
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', isLight ? '#f5f5f7' : '#0c0d0f');
  }
}

function applySiteTheme(theme, persist = true) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.classList.toggle('theme-light', next === 'light');
  if (persist) {
    try {
      localStorage.setItem(SITE_THEME_STORAGE_KEY, next);
      localStorage.removeItem('rudy_ws_theme_v1');
    } catch (_e) {}
  }
  syncThemeToggleUi();
  if (typeof wsSyncThemeOnShell === 'function') {
    wsSyncThemeOnShell();
  }
}

function toggleSiteTheme() {
  const next = getSiteTheme() === 'light' ? 'dark' : 'light';
  applySiteTheme(next, true);
}

/* ========================================================================
   PRIVACY-FIRST VISITOR RADAR (LIGHTWEIGHT TRACKER & ADMIN-ONLY LOGS MODAL)
   ======================================================================== */
const VISITOR_SESSION_STORAGE_KEY = 'rudy_visitor_session_v1';
let lastTrackedVisitPage = '';
let lastTrackedVisitAt = 0;
let initialVisitTimerId = null;

function getVisitorSessionId() {
  try {
    let existing = sessionStorage.getItem(VISITOR_SESSION_STORAGE_KEY) || '';
    if (/^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      existing = crypto.randomUUID();
    } else {
      existing = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    }
    sessionStorage.setItem(VISITOR_SESSION_STORAGE_KEY, existing);
    return existing;
  } catch (_e) {
    return `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

function shouldSkipVisitorTracking() {
  if (typeof isAuthorAuthenticated !== 'undefined' && isAuthorAuthenticated) return true;
  if (typeof hasStoredSupabaseSession === 'function' && hasStoredSupabaseSession()) return true;
  const host = (typeof location !== 'undefined' && location.hostname) ? location.hostname : '';
  const proto = (typeof location !== 'undefined' && location.protocol) ? location.protocol : '';
  if (proto === 'file:' || host === '127.0.0.1' || host === 'localhost') return true;
  return false;
}

function getCurrentVisitPageLabel(bookIdOverride = null) {
  const target = bookIdOverride
    || (typeof currentView !== 'undefined' && currentView === 'shelf' ? 'shelf' : null)
    || (typeof activeBookId !== 'undefined' ? activeBookId : '');
  const map = {
    profile: 'Profile',
    moment: 'Moments',
    art: 'Art',
    work: 'Note',
    shelf: 'Bookshelf',
  };
  return map[target] || 'Site';
}

function trackSiteVisit(pageLabel) {
  if (shouldSkipVisitorTracking()) return;
  const label = String(pageLabel || 'Site').trim().slice(0, 60) || 'Site';
  const now = Date.now();
  if (label === lastTrackedVisitPage && now - lastTrackedVisitAt < 15000) return;
  lastTrackedVisitPage = label;
  lastTrackedVisitAt = now;

  try {
    const payload = {
      sessionId: getVisitorSessionId(),
      pageLabel: label,
      referrer: typeof document !== 'undefined' ? String(document.referrer || '').slice(0, 240) : '',
    };
    fetch(`${R2_UPLOAD_ENDPOINT}/visit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } catch (_e) {}
}

function scheduleInitialVisitPing(bookIdOverride = null) {
  if (shouldSkipVisitorTracking()) return;
  if (initialVisitTimerId) {
    clearTimeout(initialVisitTimerId);
    initialVisitTimerId = null;
  }
  const initialLabel = getCurrentVisitPageLabel(bookIdOverride);
  initialVisitTimerId = setTimeout(() => {
    initialVisitTimerId = null;
    trackSiteVisit(initialLabel);
  }, 1400);
}

const visitorLogsState = {
  isOpen: false,
  isLoading: false,
  error: '',
  logs: [],
  todayVisits: 0,
  todayUniqueIps: 0,
  yourIp: '',
  ignoredIps: [],
  filterQuery: '',
  busyKey: '',
};

function formatVisitBeijingTime(isoStr) {
  const ms = Date.parse(isoStr || '');
  if (!Number.isFinite(ms)) return '—';
  const bj = new Date(ms + 8 * 3600 * 1000);
  const pad = n => String(n).padStart(2, '0');
  return `${bj.getUTCFullYear()}-${pad(bj.getUTCMonth() + 1)}-${pad(bj.getUTCDate())} ${pad(bj.getUTCHours())}:${pad(bj.getUTCMinutes())}:${pad(bj.getUTCSeconds())}`;
}

function buildVisitGeoLabel(row) {
  const parts = [row && row.city, row && row.region, row && row.country]
    .map(v => String(v || '').trim())
    .filter(Boolean);
  const unique = [];
  for (const part of parts) {
    if (!unique.includes(part)) unique.push(part);
  }
  return unique.join(' · ') || 'Unknown Region';
}

function openVisitorLogsModal() {
  if (typeof isAuthorAuthenticated === 'undefined' || !isAuthorAuthenticated) return;
  const modal = document.getElementById('visitor-logs-modal');
  if (!modal) return;
  visitorLogsState.isOpen = true;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  renderVisitorLogsModalContent();
  fetchVisitorLogs();
}

function closeVisitorLogsModal() {
  const modal = document.getElementById('visitor-logs-modal');
  if (!modal) return;
  visitorLogsState.isOpen = false;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function setVisitorLogsFilter(value) {
  visitorLogsState.filterQuery = String(value || '').slice(0, 80);
  renderVisitorLogsModalContent();
}

async function fetchVisitorLogs() {
  visitorLogsState.isLoading = true;
  visitorLogsState.error = '';
  renderVisitorLogsModalContent();
  try {
    const token = await getAuthorAccessTokenOrThrow();
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/visit-logs`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Failed to load visitor logs (${res.status})`);
    }
    visitorLogsState.logs = Array.isArray(data.logs) ? data.logs : [];
    visitorLogsState.todayVisits = Number(data.todayVisits || 0);
    visitorLogsState.todayUniqueIps = Number(data.todayUniqueIps || 0);
    visitorLogsState.yourIp = String(data.yourIp || '');
    visitorLogsState.ignoredIps = Array.isArray(data.ignoredIps) ? data.ignoredIps : [];
  } catch (err) {
    visitorLogsState.error = err.message || 'Unable to load visitor logs.';
  } finally {
    visitorLogsState.isLoading = false;
    renderVisitorLogsModalContent();
  }
}

async function handleIgnoreVisitIp(targetIp, deleteExisting = true) {
  const ip = String(targetIp || '').trim();
  if (!ip) return;
  visitorLogsState.busyKey = `ignore:${ip}`;
  visitorLogsState.error = '';
  renderVisitorLogsModalContent();
  try {
    const token = await getAuthorAccessTokenOrThrow();
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/visit-logs/ignore-ip`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ ip, action: 'add', deleteExisting }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Ignore IP failed (${res.status})`);
    }
    await fetchVisitorLogs();
  } catch (err) {
    visitorLogsState.error = err.message || 'Failed to ignore IP.';
  } finally {
    visitorLogsState.busyKey = '';
    renderVisitorLogsModalContent();
  }
}

function handleIgnoreVisitIpByIndex(logIndex) {
  const row = visitorLogsState.logs[Number(logIndex)];
  if (!row || !row.ip) return;
  handleIgnoreVisitIp(row.ip, true);
}

async function handleUnignoreVisitIpByIndex(ignoreIndex) {
  const ip = visitorLogsState.ignoredIps[Number(ignoreIndex)];
  if (!ip) return;
  visitorLogsState.busyKey = `unignore:${ip}`;
  visitorLogsState.error = '';
  renderVisitorLogsModalContent();
  try {
    const token = await getAuthorAccessTokenOrThrow();
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/visit-logs/ignore-ip`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ ip, action: 'remove', deleteExisting: false }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Remove ignored IP failed (${res.status})`);
    }
    visitorLogsState.ignoredIps = Array.isArray(data.ignoredIps)
      ? data.ignoredIps
      : visitorLogsState.ignoredIps.filter(item => item !== ip);
  } catch (err) {
    visitorLogsState.error = err.message || 'Failed to remove ignored IP.';
  } finally {
    visitorLogsState.busyKey = '';
    renderVisitorLogsModalContent();
  }
}

async function handleDeleteVisitLogByIndex(logIndex) {
  const row = visitorLogsState.logs[Number(logIndex)];
  const id = row && row.id ? String(row.id) : '';
  if (!id) return;
  visitorLogsState.busyKey = `del:${id}`;
  visitorLogsState.error = '';
  renderVisitorLogsModalContent();
  try {
    const token = await getAuthorAccessTokenOrThrow();
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/visit-logs?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Delete failed (${res.status})`);
    }
    visitorLogsState.logs = visitorLogsState.logs.filter(item => String(item.id) !== id);
  } catch (err) {
    visitorLogsState.error = err.message || 'Failed to delete log entry.';
  } finally {
    visitorLogsState.busyKey = '';
    renderVisitorLogsModalContent();
  }
}

async function handleClearAllVisitLogs() {
  if (typeof confirm === 'function' && !confirm('确定清空所有历史访客记录吗？(不会删掉已忽略的 IP 名单)')) {
    return;
  }
  visitorLogsState.busyKey = 'clear-all';
  visitorLogsState.error = '';
  renderVisitorLogsModalContent();
  try {
    const token = await getAuthorAccessTokenOrThrow();
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/visit-logs?all=1`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Clear logs failed (${res.status})`);
    }
    visitorLogsState.logs = [];
    visitorLogsState.todayVisits = 0;
    visitorLogsState.todayUniqueIps = 0;
  } catch (err) {
    visitorLogsState.error = err.message || 'Failed to clear visitor logs.';
  } finally {
    visitorLogsState.busyKey = '';
    renderVisitorLogsModalContent();
  }
}

function renderVisitorLogsModalContent() {
  const bodyEl = document.getElementById('visitor-logs-body');
  if (!bodyEl) return;

  const prevInput = document.getElementById('visitor-logs-filter-input');
  const hadFilterFocus = typeof document !== 'undefined' && document.activeElement === prevInput;
  const selStart = hadFilterFocus && prevInput ? prevInput.selectionStart : null;
  const selEnd = hadFilterFocus && prevInput ? prevInput.selectionEnd : null;

  const isBusy = Boolean(visitorLogsState.busyKey) || visitorLogsState.isLoading;
  const q = visitorLogsState.filterQuery.trim().toLowerCase();
  const filteredEntries = [];
  visitorLogsState.logs.forEach((row, idx) => {
    const haystack = [
      row && row.ip,
      row && row.country,
      row && row.city,
      row && row.region,
      row && row.device,
      row && row.referrer,
      row && row.path_trail,
    ].map(v => String(v || '').toLowerCase()).join(' ');
    if (!q || haystack.includes(q)) {
      filteredEntries.push({ row, idx });
    }
  });

  const yourIp = visitorLogsState.yourIp || '';
  const isSelfIgnored = Boolean(yourIp && visitorLogsState.ignoredIps.includes(yourIp));

  const ignoreChipsHtml = visitorLogsState.ignoredIps.length > 0
    ? visitorLogsState.ignoredIps.map((ip, idx) => `
      <span class="visit-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-mono-code text-[10px]">
        <span>${escapeHtmlSafely(ip)}</span>
        <button
          type="button"
          onclick="handleUnignoreVisitIpByIndex(${idx})"
          ${isBusy ? 'disabled' : ''}
          title="Remove from ignore list"
          class="opacity-65 hover:opacity-100 cursor-pointer"
        >✕</button>
      </span>
    `).join('')
    : `<span class="font-mono-code text-[10px] text-white/40">暂无忽略的 IP</span>`;

  const errorBanner = visitorLogsState.error
    ? `<div class="visit-error-banner font-mono-code text-[11px]">${escapeHtmlSafely(visitorLogsState.error)}</div>`
    : '';

  let listHtml = '';
  if (visitorLogsState.isLoading && visitorLogsState.logs.length === 0) {
    listHtml = `<div class="py-10 text-center font-mono-code text-xs text-white/45">Loading recent visitor radar...</div>`;
  } else if (filteredEntries.length === 0) {
    listHtml = `<div class="py-10 text-center font-mono-code text-xs text-white/45">${q ? 'No matching visitor records.' : 'No visitor sessions recorded yet.'}</div>`;
  } else {
    listHtml = filteredEntries.map(({ row, idx }) => {
      const ipText = String((row && row.ip) || 'Unknown');
      const isIgnored = Boolean(row && row.ip && visitorLogsState.ignoredIps.includes(row.ip));
      const geoText = buildVisitGeoLabel(row);
      const deviceText = String((row && row.device) || 'Unknown');
      const refText = String((row && row.referrer) || 'Direct');
      const trailText = String((row && row.path_trail) || 'Site');
      const hitCount = Math.max(1, Number((row && row.hit_count) || 1));
      const seenTime = formatVisitBeijingTime(row && row.last_seen_at);
      return `
        <article class="visit-log-row rounded-xl p-3.5 space-y-2 transition">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2 min-w-0">
              <span class="visit-ip-badge px-2.5 py-0.5 rounded-md font-mono-code text-xs font-medium">${escapeHtmlSafely(ipText)}</span>
              <span class="font-mono-code text-[11px] text-white/75">${escapeHtmlSafely(geoText)}</span>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <span class="font-mono-code text-[10px] text-white/45">${escapeHtmlSafely(seenTime)} UTC+8</span>
              ${isIgnored
                ? `<span class="font-mono-code text-[10px] px-2 py-0.5 rounded border border-white/10 text-white/45">Ignored</span>`
                : `<button
                    type="button"
                    onclick="handleIgnoreVisitIpByIndex(${idx})"
                    ${isBusy ? 'disabled' : ''}
                    title="忽略并清除该 IP 的记录"
                    class="px-2 py-0.5 rounded border border-white/15 hover:border-[#0a84ff]/60 font-mono-code text-[10px] text-white/65 hover:text-[#0a84ff] transition cursor-pointer"
                  >Ignore IP</button>`
              }
              <button
                type="button"
                onclick="handleDeleteVisitLogByIndex(${idx})"
                ${isBusy ? 'disabled' : ''}
                title="Delete this entry"
                class="visit-clear-btn px-1.5 py-0.5 rounded border border-white/10 font-mono-code text-[10px] text-white/45 transition cursor-pointer"
              >✕</button>
            </div>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div class="visit-trail-text font-mono-code text-[11px] text-[#e4d4a7]">${escapeHtmlSafely(trailText)}</div>
            <div class="flex flex-wrap items-center gap-2 font-mono-code text-[10px] text-white/50 shrink-0">
              <span>${escapeHtmlSafely(deviceText)}</span>
              <span>·</span>
              <span>From: ${escapeHtmlSafely(refText)}</span>
              <span>·</span>
              <span>${hitCount} ${hitCount === 1 ? 'hit' : 'hits'}</span>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  bodyEl.innerHTML = `
    ${errorBanner}

    <!-- Summary Strip -->
    <div class="visit-summary-grid">
      <div class="visit-stat-card rounded-xl p-3">
        <p class="font-mono-code text-[10px] uppercase tracking-[0.16em] text-white/45">TODAY (BEIJING)</p>
        <p class="mt-1 font-serif-editorial text-2xl text-[#f3f1ec]">${visitorLogsState.todayVisits} <span class="font-mono-code text-xs text-white/50">/ ${visitorLogsState.todayUniqueIps} IPs</span></p>
      </div>
      <div class="visit-stat-card rounded-xl p-3">
        <p class="font-mono-code text-[10px] uppercase tracking-[0.16em] text-white/45">LOADED SESSIONS</p>
        <p class="mt-1 font-serif-editorial text-2xl text-[#f3f1ec]">${visitorLogsState.logs.length} <span class="font-mono-code text-xs text-white/45">max 500 kept</span></p>
      </div>
      <div class="visit-stat-card rounded-xl p-3 flex flex-col justify-between gap-2">
        <div class="flex items-center justify-between gap-2">
          <span class="font-mono-code text-[10px] uppercase tracking-[0.16em] text-white/45">YOUR CURRENT IP</span>
          ${isSelfIgnored ? `<span class="font-mono-code text-[10px] text-emerald-400">✓ Ignored</span>` : ''}
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="font-mono-code text-xs text-[#f3f1ec] truncate">${escapeHtmlSafely(yourIp || '—')}</span>
          ${yourIp && !isSelfIgnored
            ? `<button
                type="button"
                onclick="handleIgnoreVisitIp('__SELF__', true)"
                ${isBusy ? 'disabled' : ''}
                class="ios-accent-pill-btn px-2.5 py-1 rounded-lg font-mono-code text-[10px] shrink-0 cursor-pointer"
              >忽略我当前 IP</button>`
            : ''
          }
        </div>
      </div>
    </div>

    <!-- Ignored IPs Bar -->
    <div class="visit-stat-card rounded-xl px-3.5 py-2.5 flex flex-wrap items-center gap-2">
      <span class="font-mono-code text-[10px] uppercase tracking-[0.14em] text-white/50 shrink-0">IGNORED IPs:</span>
      <div class="flex flex-wrap items-center gap-1.5">${ignoreChipsHtml}</div>
    </div>

    <!-- Filter & Actions -->
    <div class="flex flex-wrap items-center gap-2">
      <input
        id="visitor-logs-filter-input"
        type="text"
        value="${escapeHtmlSafely(visitorLogsState.filterQuery)}"
        oninput="setVisitorLogsFilter(this.value)"
        placeholder="Filter by IP, city, device, or page trail..."
        class="flex-1 rounded-xl bg-black/35 border border-white/15 px-3.5 py-2 text-xs text-[#f3f1ec] placeholder-white/35 focus:outline-none focus:border-[#0a84ff]"
      />
      <button
        type="button"
        onclick="fetchVisitorLogs()"
        ${isBusy ? 'disabled' : ''}
        class="px-3 py-2 rounded-xl border border-white/15 hover:border-[#0a84ff]/60 font-mono-code text-[11px] text-white/80 hover:text-[#0a84ff] transition cursor-pointer"
      >${visitorLogsState.isLoading ? 'Refreshing...' : '↻ Refresh'}</button>
      <button
        type="button"
        onclick="handleClearAllVisitLogs()"
        ${isBusy || visitorLogsState.logs.length === 0 ? 'disabled' : ''}
        class="visit-clear-btn px-3 py-2 rounded-xl border border-white/15 font-mono-code text-[11px] text-white/55 transition cursor-pointer"
      >Clear All</button>
    </div>

    <!-- Session Rows -->
    <div class="visit-logs-stack">${listHtml}</div>
  `;

  if (hadFilterFocus) {
    const nextInput = document.getElementById('visitor-logs-filter-input');
    if (nextInput) {
      nextInput.focus();
      if (typeof selStart === 'number' && typeof selEnd === 'number') {
        try {
          nextInput.setSelectionRange(selStart, selEnd);
        } catch (_e) {}
      }
    }
  }
}

/**
 * Appends source attribution when visitors copy substantial content (>30 chars),
 * skipping signed-in author, form inputs, and code snippets.
 */
function bindContentCopyAttributionOnce() {
  if (typeof document === 'undefined') return;
  document.addEventListener('copy', (e) => {
    try {
      if (typeof isAuthorAuthenticated !== 'undefined' && isAuthorAuthenticated) return;
      if (!e || !e.clipboardData) return;

      const activeEl = document.activeElement;
      if (activeEl && activeEl.closest && activeEl.closest('input, textarea, [contenteditable="true"], pre, code')) {
        return;
      }

      const sel = window.getSelection ? window.getSelection() : null;
      if (!sel || sel.rangeCount === 0) return;
      const anchorNode = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
      const focusNode = sel.focusNode && (sel.focusNode.nodeType === 1 ? sel.focusNode : sel.focusNode.parentElement);
      if (
        (anchorNode && anchorNode.closest && anchorNode.closest('input, textarea, [contenteditable="true"], pre, code')) ||
        (focusNode && focusNode.closest && focusNode.closest('input, textarea, [contenteditable="true"], pre, code'))
      ) {
        return;
      }

      const rawText = sel.toString();
      if (!rawText || rawText.trim().length <= 30) return;
      if (rawText.includes('StudyEnglishWith.me')) return;

      const sourceUrl = window.location.href;
      const footer = `\n\n——\n作者：Rudy · 来源：StudyEnglishWith.me\n原文链接：${sourceUrl}`;
      const plainWithSource = `${rawText}${footer}`;
      const htmlWithSource = `<div style="white-space:pre-wrap;">${escapeHtmlSafely(rawText)}</div><br><div style="color:#666;font-size:12px;">——<br>作者：Rudy · 来源：<a href="${escapeHtmlSafely(sourceUrl)}">StudyEnglishWith.me</a></div>`;

      e.clipboardData.setData('text/plain', plainWithSource);
      e.clipboardData.setData('text/html', htmlWithSource);
      e.preventDefault();
    } catch (_err) {}
  });
}

/* ========================================================================
   SHARED PURE-JS ZIP BUILDER (TEXT + BINARY UINT8ARRAY, ZERO DEPENDENCIES)
   ======================================================================== */
function computeCrc32Bytes(bytes) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let k = 0; k < 8; k++) {
      crc = (crc & 1) ? ((crc >>> 1) ^ 0xEDB88320) : (crc >>> 1);
    }
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function buildSiteZipBlob(files) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const item of (Array.isArray(files) ? files : [])) {
    if (!item || !item.path) continue;
    const nameBytes = encoder.encode(String(item.path));
    const dataBytes = item.content instanceof Uint8Array
      ? item.content
      : (item.content instanceof ArrayBuffer
        ? new Uint8Array(item.content)
        : encoder.encode(String(item.content ?? '')));
    const crc = computeCrc32Bytes(dataBytes);
    const size = dataBytes.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true);      // STORE (no compression)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x0021, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x0021, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, dataBytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, centralParts.length, true);
  ev.setUint16(10, centralParts.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, endRecord], { type: 'application/zip' });
}

function sanitizeZipPathSegment(name, fallback = 'Untitled') {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}

applySiteAppearanceFromConfig();
bindContentCopyAttributionOnce();
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => applySiteAppearanceFromConfig());
}
