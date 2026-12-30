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

const SITE_ASSET_VERSION = '20261231-1';
let wsNeedsAdminVaultRefresh = false;
let artNeedsAdminCatalogRefresh = false;
let podcastNeedsAdminCatalogRefresh = false;
let mentorsNeedsAdminRefresh = false;

function wrapWheelIndex(idx, total) {
  if (!total || total <= 0) return 0;
  return ((idx % total) + total) % total;
}

function wrapWheelDelta(delta, total) {
  if (!total || total <= 0) return delta;
  let d = ((delta % total) + total) % total;
  if (d > total / 2) d -= total;
  return d;
}

function shortestWrapTarget(currentPos, targetIdx, total) {
  if (!total || total <= 0) return 0;
  const cleanTarget = wrapWheelIndex(Math.round(targetIdx), total);
  return currentPos + wrapWheelDelta(cleanTarget - currentPos, total);
}
const FEATURE_SCRIPT_URLS = {
  mentors: `./js/mentors.js?v=${SITE_ASSET_VERSION}`,
  moment: `./js/moment.js?v=${SITE_ASSET_VERSION}`,
  art: `./js/art.js?v=${SITE_ASSET_VERSION}`,
  work: `./js/work.js?v=${SITE_ASSET_VERSION}`,
  privateSpace: `./js/private-space.js?v=${SITE_ASSET_VERSION}`,
};
const featureLoadPromises = {};

function isFeatureModuleLoaded(name) {
  if (name === 'mentors') return typeof openMentorsGalleryFromProfile === 'function';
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
  if (bookId === 'art' || bookId === 'mentors') {
    await loadFeatureModule(bookId);
    return;
  }
  if (bookId === 'work') {
    await loadFeatureModule('work');
    loadFeatureModule('art')
      .then(() => {
        if (typeof hasFetchedPodcastCatalog !== 'undefined' && !hasFetchedPodcastCatalog && typeof fetchArtPodcastCatalog === 'function') {
          fetchArtPodcastCatalog();
        }
      })
      .catch(() => {});
    return;
  }
  if (bookId === 'moment') {
    await loadFeatureModule('moment');
    Promise.all([loadFeatureModule('work'), loadFeatureModule('art'), loadFeatureModule('mentors')])
      .then(() => {
        if (typeof wsHasFetchedCloudVault !== 'undefined' && !wsHasFetchedCloudVault && typeof wsFetchVaultFromR2 === 'function') {
          wsFetchVaultFromR2();
        }
        if (typeof hasFetchedArtCatalog !== 'undefined' && !hasFetchedArtCatalog && typeof fetchArtVinylCatalog === 'function') {
          fetchArtVinylCatalog();
        }
        if (typeof hasFetchedPodcastCatalog !== 'undefined' && !hasFetchedPodcastCatalog && typeof fetchArtPodcastCatalog === 'function') {
          fetchArtPodcastCatalog();
        }
        if (typeof hasFetchedMentorsList !== 'undefined' && !hasFetchedMentorsList && typeof fetchMentorsList === 'function') {
          fetchMentorsList();
        }
      })
      .catch(() => {});
  }
}

async function openMentorsGalleryFromProfileLazy(event, skipTransition = false, focusMentorId = '') {
  if (event && typeof event.preventDefault === 'function') {
    event.preventDefault();
  }
  await loadFeatureModule('mentors');
  if (typeof openMentorsGalleryFromProfile === 'function') {
    openMentorsGalleryFromProfile(event, skipTransition, focusMentorId);
  }
}

async function openMentorDetailLazy(mentorId) {
  if (!mentorId) return;
  await loadFeatureModule('mentors');
  if (typeof openMentorDetailModal === 'function') {
    if (typeof hasFetchedMentorsList !== 'undefined' && !hasFetchedMentorsList && typeof fetchMentorsList === 'function') {
      await fetchMentorsList();
    }
    openMentorDetailModal(mentorId, { fromGallery: false });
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
      /\.json$/i.test(key) ||
      key === 'art-music-catalog.json' ||
      key === 'art-podcast-catalog.json' ||
      key === 'art-podcast-catalog.prev.json' ||
      key === 'art-podcast-catalog.prev2.json' ||
      key === 'art-podcast-catalog.prev3.json' ||
      key === 'work-notes-vault.json' ||
      key === 'work-notes-vault.prev.json' ||
      key === 'site-config.json' ||
      key === 'friends-list.json' ||
      key === 'mentors-list.json' ||
      key === 'mentors-list.prev.json'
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
    case 'mentor-editor': {
      const m = document.getElementById('mentor-editor-modal');
      return Boolean(m && !m.classList.contains('hidden'));
    }
    case 'mentor-detail': {
      const m = document.getElementById('mentor-detail-modal');
      return Boolean(m && !m.classList.contains('hidden'));
    }
    case 'direct-message':
      return Boolean(typeof isDirectMessageModalOpen !== 'undefined' && isDirectMessageModalOpen);
    case 'art-review':
      return Boolean(typeof artReviewModalTrackId !== 'undefined' && artReviewModalTrackId);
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
    case 'mentor-editor': if (typeof closeMentorEditorModal === 'function') closeMentorEditorModal(true); return true;
    case 'mentor-detail': if (typeof closeMentorDetailModal === 'function') closeMentorDetailModal(true); return true;
    case 'direct-message': if (typeof closeDirectMessageModal === 'function') closeDirectMessageModal(true); return true;
    case 'art-review': if (typeof closeArtReviewModal === 'function') closeArtReviewModal(true); return true;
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
    'mentor-editor',
    'mentor-detail',
    'direct-message',
    'art-review',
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

async function getAuthorAccessTokenSafe() {
  if (!isAuthorAuthenticated) return '';
  const client = typeof ensureSupabaseClient === 'function' ? ensureSupabaseClient() : null;
  if (!client) return '';
  try {
    const { data } = await client.auth.getSession();
    return (data && data.session && data.session.access_token) ? data.session.access_token : '';
  } catch (_e) {
    return '';
  }
}

async function fetchProfileHeatmapMomentsIndex(forceRefresh = false) {
  if (hasStartedHeatmapIndexFetch && !forceRefresh) return;
  hasStartedHeatmapIndexFetch = true;
  try {
    const accessToken = await getAuthorAccessTokenSafe();
    const cutoffIso = new Date(Date.now() - 115 * 86400000).toISOString();
    const rows = await fetchSupabaseRestFast(
      `moments?select=id,created_at,media_urls,media_type&created_at=gte.${encodeURIComponent(cutoffIso)}&order=created_at.desc`,
      accessToken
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
          'moments?select=created_at,media_urls,media_type&order=created_at.desc&limit=12',
          accessToken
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
    } else {
      hasStartedHeatmapIndexFetch = false;
    }
  } catch (_e) {
    hasStartedHeatmapIndexFetch = false;
  }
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
      wsNeedsAdminVaultRefresh = true;
      artNeedsAdminCatalogRefresh = true;
      podcastNeedsAdminCatalogRefresh = true;
      mentorsNeedsAdminRefresh = true;
      if (typeof syncButterflyBubbleUi === 'function') syncButterflyBubbleUi();
      if (typeof syncNoteLockStateUi === 'function') syncNoteLockStateUi();
      document.getElementById('author-password-input').value = '';
      closeAuthorLoginModal(false, true);
      await loadFeatureModule('moment').catch(() => {});
      if (typeof fetchProfileHeatmapMomentsIndex === 'function') fetchProfileHeatmapMomentsIndex(true);
      if (typeof fetchLiveMoments === 'function') await fetchLiveMoments();
      if (typeof fetchMomentComments === 'function') await fetchMomentComments();
      if (typeof fetchMentorsList === 'function') fetchMentorsList(true);
      if (typeof wsFetchVaultFromR2 === 'function') wsFetchVaultFromR2(true);
      if (typeof fetchArtVinylCatalog === 'function') fetchArtVinylCatalog(true);
      if (typeof fetchArtPodcastCatalog === 'function') fetchArtPodcastCatalog(true);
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
  if (typeof syncNoteLockStateUi === 'function') syncNoteLockStateUi();
  if (typeof selectedMomentFiles !== 'undefined') selectedMomentFiles = [];
  if (typeof revokeComposerPreviewUrls === 'function') revokeComposerPreviewUrls();
  if (typeof handleMentorsAuthLogout === 'function') handleMentorsAuthLogout();
  // Reset admin-only filters and purge cached admin data from browser storage
  if (typeof activeMomentHiddenOnly !== 'undefined') activeMomentHiddenOnly = false;
  if (typeof artHiddenOnly !== 'undefined') artHiddenOnly = false;
  if (typeof podcastHiddenOnly !== 'undefined') podcastHiddenOnly = false;
  if (typeof zkOpenDrawerId !== 'undefined' && zkOpenDrawerId === '__hidden__') zkOpenDrawerId = '__all__';
  try { localStorage.removeItem(MOMENTS_CACHE_KEY); } catch (_e) {}
  try {
    const vaultKey = typeof WS_VAULT_STORAGE_KEY !== 'undefined' ? WS_VAULT_STORAGE_KEY : 'rudy_obsidian_vault_v2';
    localStorage.removeItem(vaultKey);
  } catch (_e) {}
  if (typeof wsVault !== 'undefined') wsVault = null;
  if (typeof wsHasFetchedCloudVault !== 'undefined') wsHasFetchedCloudVault = false;
  if (typeof wsHasSyncedRealCloudVault !== 'undefined') wsHasSyncedRealCloudVault = false;
  wsNeedsAdminVaultRefresh = false;
  artNeedsAdminCatalogRefresh = false;
  podcastNeedsAdminCatalogRefresh = false;
  mentorsNeedsAdminRefresh = false;
  if (typeof artHasSyncedAdminCatalog !== 'undefined') artHasSyncedAdminCatalog = false;
  if (typeof artHasSyncedAdminPodcasts !== 'undefined') artHasSyncedAdminPodcasts = false;
  if (typeof mentorsHasSyncedAdminList !== 'undefined') mentorsHasSyncedAdminList = false;
  if (typeof fetchProfileHeatmapMomentsIndex === 'function') fetchProfileHeatmapMomentsIndex(true);
  if (typeof fetchLiveMoments === 'function') await fetchLiveMoments();
  if (typeof wsFetchVaultFromR2 === 'function') await wsFetchVaultFromR2(true);
  if (typeof fetchArtVinylCatalog === 'function') await fetchArtVinylCatalog(true);
  if (typeof fetchArtPodcastCatalog === 'function') await fetchArtPodcastCatalog(true);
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
    if (isAuthorAuthenticated) {
      wsNeedsAdminVaultRefresh = true;
      artNeedsAdminCatalogRefresh = true;
      podcastNeedsAdminCatalogRefresh = true;
      mentorsNeedsAdminRefresh = true;
    }
    if (typeof syncButterflyBubbleUi === 'function') syncButterflyBubbleUi();
    if (typeof syncNoteLockStateUi === 'function') syncNoteLockStateUi();
    if (isAuthorAuthenticated) {
      if (typeof fetchProfileHeatmapMomentsIndex === 'function') fetchProfileHeatmapMomentsIndex(true);
      if (typeof hasStartedMomentsFetch !== 'undefined' && hasStartedMomentsFetch && typeof fetchLiveMoments === 'function') fetchLiveMoments();
      if (typeof fetchMomentComments === 'function') fetchMomentComments();
      if (typeof fetchMentorsList === 'function') fetchMentorsList(true);
      if (typeof wsFetchVaultFromR2 === 'function') wsFetchVaultFromR2(true);
      if (typeof fetchArtVinylCatalog === 'function') fetchArtVinylCatalog(true);
      if (typeof fetchArtPodcastCatalog === 'function') fetchArtPodcastCatalog(true);
      if (currentView === 'chapter' && activeBookId) {
        renderChapterContent(activeBookId);
      }
    }

    client.auth.onAuthStateChange(async (_event, session) => {
      const nextAuth = Boolean(session);
      if (nextAuth !== isAuthorAuthenticated) {
        isAuthorAuthenticated = nextAuth;
        if (typeof syncButterflyBubbleUi === 'function') syncButterflyBubbleUi();
        if (typeof syncNoteLockStateUi === 'function') syncNoteLockStateUi();
        if (!isAuthorAuthenticated && typeof handleMentorsAuthLogout === 'function') {
          artNeedsAdminCatalogRefresh = false;
          podcastNeedsAdminCatalogRefresh = false;
          mentorsNeedsAdminRefresh = false;
          if (typeof artHasSyncedAdminCatalog !== 'undefined') artHasSyncedAdminCatalog = false;
          if (typeof artHasSyncedAdminPodcasts !== 'undefined') artHasSyncedAdminPodcasts = false;
          if (typeof mentorsHasSyncedAdminList !== 'undefined') mentorsHasSyncedAdminList = false;
          handleMentorsAuthLogout();
        } else if (isAuthorAuthenticated) {
          wsNeedsAdminVaultRefresh = true;
          artNeedsAdminCatalogRefresh = true;
          podcastNeedsAdminCatalogRefresh = true;
          mentorsNeedsAdminRefresh = true;
          if (typeof fetchMentorsList === 'function') fetchMentorsList(true);
          if (typeof wsFetchVaultFromR2 === 'function') wsFetchVaultFromR2(true);
          if (typeof fetchArtVinylCatalog === 'function') fetchArtVinylCatalog(true);
          if (typeof fetchArtPodcastCatalog === 'function') fetchArtPodcastCatalog(true);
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
const DEFAULT_PROFILE_BIO = "Speaking as a self-learner, if studying never really ends, what’s the real goal of it all? ❤️Honestly, it’s sharing, because that’s the only way we both keep improving.";
const ALLOWED_PROFILE_RIGHT_BENTO = new Set(['heatmap', 'vinyl', 'note', 'streak']);

function sanitizeProfileBio(val) {
  if (typeof val !== 'string') return DEFAULT_PROFILE_BIO;
  const cleaned = val.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, 360);
  return cleaned || DEFAULT_PROFILE_BIO;
}

function sanitizeProfileRightBento(val, fallback = 'heatmap') {
  const clean = typeof val === 'string' ? val.trim().toLowerCase() : '';
  return ALLOWED_PROFILE_RIGHT_BENTO.has(clean) ? clean : fallback;
}

const DEFAULT_SITE_CONFIG = {
  profileTags: [
    { id: 'tag-english', label: 'English Learning', color: '#007aff' },
    { id: 'tag-thinking', label: 'Thinking', color: '#34c759' },
    { id: 'tag-math', label: 'Math', color: '#5856d6' }
  ],
  profileBio: DEFAULT_PROFILE_BIO,
  profileRightBento: 'heatmap',
  profilePinnedVinylId: '',
  profilePinnedNoteId: '',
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
  winterSnowEnabled: false,
  artLayoutMode: 'wheel',
  mentorsLayoutMode: 'gallery',
  mentorsTitle: 'Guiding Lights',
  mentorsSubtitle: 'Those who lit the way along my self-study journey.',
  noteAccentPreset: 'gold',
  noteFollowArtColor: true,
  noteSectionLocked: false,
  wheelSoundConfig: {
    defaultMode: 'tick',
    artMode: 'tick',
    instrument: 'musicbox',
    activeMelodyId: 'canon-d',
    customMelodies: []
  }
};

const ALLOWED_NOTE_ACCENT_PRESETS = new Set(['gold', 'blue', 'silver', 'indigo', 'crimson', 'emerald']);
const NOTE_ACCENT_PALETTES = {
  gold:    { label: 'Gold',    swatch: '#e4d4a7', dark: { hex: '#e4d4a7', rgb: '228, 212, 167', ink: '#f5e6bb' }, light: { hex: '#9a7728', rgb: '154, 119, 40', ink: '#7d5d16' } },
  blue:    { label: 'Blue',    swatch: '#0a84ff', dark: { hex: '#0a84ff', rgb: '10, 132, 255',  ink: '#7cc4fa' }, light: { hex: '#007aff', rgb: '0, 122, 255',  ink: '#0066cc' } },
  silver:  { label: 'Silver',  swatch: '#cbd5e1', dark: { hex: '#cbd5e1', rgb: '203, 213, 225', ink: '#f1f5f9' }, light: { hex: '#475569', rgb: '71, 85, 105',  ink: '#1e293b' } },
  indigo:  { label: 'Indigo',  swatch: '#818cf8', dark: { hex: '#818cf8', rgb: '129, 140, 248', ink: '#c7d2fe' }, light: { hex: '#5856d6', rgb: '88, 86, 214',  ink: '#4338ca' } },
  crimson: { label: 'Crimson', swatch: '#f472b6', dark: { hex: '#f472b6', rgb: '244, 114, 182', ink: '#fbcfe8' }, light: { hex: '#db2777', rgb: '219, 39, 119', ink: '#9d174d' } },
  emerald: { label: 'Emerald', swatch: '#34d399', dark: { hex: '#34d399', rgb: '52, 211, 153',  ink: '#a7f3d0' }, light: { hex: '#059669', rgb: '5, 150, 105',  ink: '#047857' } }
};

function sanitizeNoteAccentPreset(val, fallback = 'gold') {
  const clean = typeof val === 'string' ? val.trim() : '';
  return ALLOWED_NOTE_ACCENT_PRESETS.has(clean) ? clean : fallback;
}

function isNoteSectionLockedForCurrentUser() {
  const locked = Boolean(siteConfig && siteConfig.noteSectionLocked);
  const isAdmin = typeof isAuthorAuthenticated !== 'undefined' && Boolean(isAuthorAuthenticated);
  return locked && !isAdmin;
}

function rgbTripletToHex(rgbStr, fallback = '#e4d4a7') {
  const parts = String(rgbStr || '').split(',').map(v => Number(v.trim()));
  if (parts.length !== 3 || parts.some(v => !Number.isFinite(v))) return fallback;
  const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(parts[0])}${toHex(parts[1])}${toHex(parts[2])}`;
}

function computeSoftInkFromRgb(rgbStr, isLight) {
  const parts = String(rgbStr || '').split(',').map(v => Number(v.trim()));
  if (parts.length !== 3 || parts.some(v => !Number.isFinite(v))) return isLight ? '#1b1d22' : '#f5e6bb';
  if (isLight) {
    const r = Math.round(parts[0] * 0.72);
    const g = Math.round(parts[1] * 0.72);
    const b = Math.round(parts[2] * 0.72);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const r = Math.min(255, Math.round(parts[0] + (255 - parts[0]) * 0.42));
  const g = Math.min(255, Math.round(parts[1] + (255 - parts[1]) * 0.42));
  const b = Math.min(255, Math.round(parts[2] + (255 - parts[2]) * 0.42));
  return `rgb(${r}, ${g}, ${b})`;
}

function getEffectiveNoteAccentPalette(isLightOverride = null) {
  const isLight = isLightOverride !== null
    ? Boolean(isLightOverride)
    : (typeof document !== 'undefined' && document.documentElement.classList.contains('theme-light'));
  const followArt = !(siteConfig && siteConfig.noteFollowArtColor === false);
  const playingVinyl = typeof isVinylPlaying !== 'undefined' && Boolean(isVinylPlaying);
  if (followArt && playingVinyl && typeof document !== 'undefined') {
    const artRgb = (typeof artRulerAccentRgb !== 'undefined' && artRulerAccentRgb)
      ? artRulerAccentRgb
      : getComputedStyle(document.documentElement).getPropertyValue('--art-ruler-rgb').trim();
    const parts = String(artRgb || '').split(',').map(v => Number(v.trim()));
    if (parts.length === 3 && parts.every(v => Number.isFinite(v))) {
      const cleanRgb = `${Math.round(parts[0])}, ${Math.round(parts[1])}, ${Math.round(parts[2])}`;
      return {
        hex: rgbTripletToHex(cleanRgb, isLight ? '#007aff' : '#e4d4a7'),
        rgb: cleanRgb,
        ink: computeSoftInkFromRgb(cleanRgb, isLight),
        followingVinyl: true
      };
    }
  }
  const presetKey = sanitizeNoteAccentPreset(siteConfig && siteConfig.noteAccentPreset, 'gold');
  const pal = (NOTE_ACCENT_PALETTES[presetKey] || NOTE_ACCENT_PALETTES.gold)[isLight ? 'light' : 'dark'];
  return { ...pal, followingVinyl: false };
}

function syncNoteAstrolabeAccentColor() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isLight = root.classList.contains('theme-light');
  const pal = getEffectiveNoteAccentPalette(isLight);
  root.style.setProperty('--zk-accent-hex', pal.hex);
  root.style.setProperty('--zk-accent-rgb', pal.rgb);
  root.style.setProperty('--zk-accent-ink', pal.ink);
  root.style.setProperty('--zk-accent-soft', `rgba(${pal.rgb}, ${isLight ? '0.12' : '0.16'})`);
  root.style.setProperty('--zk-accent-border', `rgba(${pal.rgb}, ${isLight ? '0.44' : '0.52'})`);
  root.classList.toggle('is-note-vinyl-colored', Boolean(pal.followingVinyl));
}

function sanitizeWheelSoundConfig(raw) {
  const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const allowedModes = new Set(['tick', 'vault', 'music', 'mute']);
  const allowedArtModes = new Set(['tick', 'mute']);
  const allowedInst = new Set(['musicbox', 'piano']);
  const defaultMode = allowedModes.has(String(src.defaultMode || '').trim()) ? String(src.defaultMode).trim() : 'tick';
  const artMode = allowedArtModes.has(String(src.artMode || '').trim()) ? String(src.artMode).trim() : 'tick';
  const instrument = allowedInst.has(String(src.instrument || '').trim()) ? String(src.instrument).trim() : 'musicbox';
  const activeMelodyId = String(src.activeMelodyId || 'canon-d').trim().slice(0, 48) || 'canon-d';
  const customMelodies = [];
  if (Array.isArray(src.customMelodies)) {
    for (const m of src.customMelodies.slice(0, 16)) {
      if (!m || typeof m !== 'object') continue;
      const id = String(m.id || '').trim().slice(0, 40);
      const name = String(m.name || '').trim().slice(0, 48);
      const notes = String(m.notes || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
      if (!id || !name || !notes) continue;
      customMelodies.push({ id, name, notes });
    }
  }
  return { defaultMode, artMode, instrument, activeMelodyId, customMelodies };
}

async function saveWheelSoundConfigToCloud(nextCfg) {
  const clean = sanitizeWheelSoundConfig(nextCfg);
  return saveSiteConfigToR2({ wheelSoundConfig: clean });
}

/* Shared Ultra-Light Wheel Haptic & Mechanical Tick Engine (Note + Art) */
const SHARED_WHEEL_AUDIO_PREF_KEY = 'rudy_zk_wheel_audio_pref_v2';
let sharedWheelAudioCtx = null;
let sharedWheelLastTickAt = 0;

function ensureSharedWheelAudioContext() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedWheelAudioCtx) {
      sharedWheelAudioCtx = new AudioCtx();
    }
    if (sharedWheelAudioCtx.state === 'suspended') {
      sharedWheelAudioCtx.resume().catch(() => {});
    }
    return sharedWheelAudioCtx;
  } catch (_e) {
    return null;
  }
}

function playSharedWheelMechanicalTick(soft = false) {
  const ctx = ensureSharedWheelAudioContext();
  if (!ctx || ctx.state !== 'running') return;
  try {
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480, t0);
    osc.frequency.exponentialRampToValueAtTime(520, t0 + 0.015);
    gain.gain.setValueAtTime(soft ? 0.028 : 0.055, t0);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.018);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.02);
  } catch (_e) {}
}

function getEffectiveArtWheelMode() {
  const siteCfg = sanitizeWheelSoundConfig(siteConfig && siteConfig.wheelSoundConfig);
  if (typeof isAuthorAuthenticated !== 'undefined' && isAuthorAuthenticated) {
    try {
      const raw = localStorage.getItem(SHARED_WHEEL_AUDIO_PREF_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && (parsed.artMode === 'tick' || parsed.artMode === 'mute')) {
          return parsed.artMode;
        }
      }
    } catch (_e) {}
  }
  return siteCfg.artMode;
}

function triggerArtWheelDetentFeedback(forceAudio = false) {
  if (getEffectiveArtWheelMode() !== 'tick') return;
  const now = performance.now ? performance.now() : Date.now();
  if (!forceAudio && now - sharedWheelLastTickAt < 38) return;
  sharedWheelLastTickAt = now;
  try {
    if (navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate(8);
    }
  } catch (_e) {}
  const isPlayingMusic = typeof isVinylPlaying !== 'undefined' && Boolean(isVinylPlaying);
  playSharedWheelMechanicalTick(isPlayingMusic);
}

function sanitizeGlassOpacity(val, fallback = DEFAULT_SITE_CONFIG.glassOpacity) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(15, Math.min(95, Math.round(n)));
}

function sanitizeDefaultBookId(val, fallback = DEFAULT_SITE_CONFIG.defaultBookId) {
  const clean = typeof val === 'string' ? val.trim() : '';
  return ALLOWED_DEFAULT_BOOK_IDS.has(clean) ? (clean || fallback) : fallback;
}

function sanitizeArtLayoutMode(val, fallback = DEFAULT_SITE_CONFIG.artLayoutMode) {
  const clean = typeof val === 'string' ? val.trim() : '';
  return clean === 'coverflow' ? 'coverflow' : (clean === 'wheel' ? 'wheel' : fallback);
}

function getArtLayoutMode() {
  return sanitizeArtLayoutMode(siteConfig && siteConfig.artLayoutMode, 'wheel');
}

function sanitizeMentorsLayoutMode(val, fallback = DEFAULT_SITE_CONFIG.mentorsLayoutMode) {
  const clean = typeof val === 'string' ? val.trim() : '';
  if (clean === 'rail' || clean === 'gallery' || clean === 'path') return clean;
  return (fallback === 'rail' || fallback === 'gallery' || fallback === 'path') ? fallback : 'gallery';
}

function getMentorsGalleryTitle() {
  const t = siteConfig && typeof siteConfig.mentorsTitle === 'string' ? siteConfig.mentorsTitle.trim() : '';
  return t || DEFAULT_SITE_CONFIG.mentorsTitle;
}

function getMentorsGallerySubtitle() {
  const s = siteConfig && typeof siteConfig.mentorsSubtitle === 'string' ? siteConfig.mentorsSubtitle.trim() : '';
  return s || DEFAULT_SITE_CONFIG.mentorsSubtitle;
}

let siteConfig = (() => {
  try {
    const raw = localStorage.getItem(SITE_CONFIG_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        profileTags: Array.isArray(parsed.profileTags) ? parsed.profileTags : DEFAULT_SITE_CONFIG.profileTags.map(t => ({ ...t })),
        profileBio: sanitizeProfileBio(parsed.profileBio),
        profileRightBento: sanitizeProfileRightBento(parsed.profileRightBento, 'heatmap'),
        profilePinnedVinylId: typeof parsed.profilePinnedVinylId === 'string' ? parsed.profilePinnedVinylId.trim().slice(0, 80) : '',
        profilePinnedNoteId: typeof parsed.profilePinnedNoteId === 'string' ? parsed.profilePinnedNoteId.trim().slice(0, 80) : '',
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
        winterSnowEnabled: Boolean(parsed.winterSnowEnabled),
        artLayoutMode: sanitizeArtLayoutMode(parsed.artLayoutMode, DEFAULT_SITE_CONFIG.artLayoutMode),
        mentorsLayoutMode: sanitizeMentorsLayoutMode(parsed.mentorsLayoutMode, DEFAULT_SITE_CONFIG.mentorsLayoutMode),
        mentorsTitle: typeof parsed.mentorsTitle === 'string' && parsed.mentorsTitle.trim()
          ? parsed.mentorsTitle.trim().slice(0, 60)
          : DEFAULT_SITE_CONFIG.mentorsTitle,
        mentorsSubtitle: typeof parsed.mentorsSubtitle === 'string' && parsed.mentorsSubtitle.trim()
          ? parsed.mentorsSubtitle.trim().slice(0, 160)
          : DEFAULT_SITE_CONFIG.mentorsSubtitle,
        noteAccentPreset: sanitizeNoteAccentPreset(parsed.noteAccentPreset, DEFAULT_SITE_CONFIG.noteAccentPreset),
        noteFollowArtColor: parsed.noteFollowArtColor !== false,
        noteSectionLocked: Boolean(parsed.noteSectionLocked),
        wheelSoundConfig: sanitizeWheelSoundConfig(parsed.wheelSoundConfig)
      };
    }
  } catch (_e) {}
  return {
    profileTags: DEFAULT_SITE_CONFIG.profileTags.map(t => ({ ...t })),
    profileBio: DEFAULT_PROFILE_BIO,
    profileRightBento: 'heatmap',
    profilePinnedVinylId: '',
    profilePinnedNoteId: '',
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
    winterSnowEnabled: false,
    artLayoutMode: DEFAULT_SITE_CONFIG.artLayoutMode,
    mentorsLayoutMode: DEFAULT_SITE_CONFIG.mentorsLayoutMode,
    mentorsTitle: DEFAULT_SITE_CONFIG.mentorsTitle,
    mentorsSubtitle: DEFAULT_SITE_CONFIG.mentorsSubtitle,
    noteAccentPreset: DEFAULT_SITE_CONFIG.noteAccentPreset,
    noteFollowArtColor: DEFAULT_SITE_CONFIG.noteFollowArtColor,
    noteSectionLocked: false,
    wheelSoundConfig: sanitizeWheelSoundConfig(null)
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
  syncNoteAstrolabeAccentColor();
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
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    if (existing) existing.remove();
    return;
  }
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

  // Pre-render 3 tiny offscreen snow sprites once per theme (zero per-frame radial gradients -> ultra-light CPU!)
  const makeSprite = (size, innerStop, midStop, isLight) => {
    const sc = document.createElement('canvas');
    sc.width = size;
    sc.height = size;
    const sctx = sc.getContext('2d');
    if (!sctx) return sc;
    const r = size / 2;
    const g = sctx.createRadialGradient(r, r, 0, r, r, r);
    if (isLight) {
      g.addColorStop(0, `rgba(255, 255, 255, ${innerStop})`);
      g.addColorStop(0.45, `rgba(186, 224, 250, ${midStop})`);
      g.addColorStop(1, 'rgba(186, 224, 250, 0)');
    } else {
      g.addColorStop(0, `rgba(255, 255, 255, ${innerStop})`);
      g.addColorStop(0.5, `rgba(224, 240, 255, ${midStop})`);
      g.addColorStop(1, 'rgba(224, 240, 255, 0)');
    }
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, size, size);
    return sc;
  };

  let cachedIsLight = document.documentElement.classList.contains('theme-light');
  let sprites = [];
  const rebuildSprites = (isLight) => {
    cachedIsLight = isLight;
    sprites = [
      makeSprite(8, isLight ? 0.92 : 0.9, isLight ? 0.36 : 0.32, isLight),   // far crisp
      makeSprite(16, isLight ? 0.96 : 0.95, isLight ? 0.42 : 0.38, isLight), // mid soft
      makeSprite(32, isLight ? 0.65 : 0.6, isLight ? 0.24 : 0.22, isLight),  // near bokeh
    ];
  };
  rebuildSprites(cachedIsLight);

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

  const flakeCount = w < 640 ? 44 : 76;
  const flakes = Array.from({ length: flakeCount }, (_, idx) => {
    const roll = idx / flakeCount;
    // 3-layer cinema depth: 50% far micro, 36% mid natural, 14% near soft bokeh
    const layer = roll < 0.5 ? 0 : (roll < 0.86 ? 1 : 2);
    const size = layer === 0
      ? 2.2 + Math.random() * 1.4
      : (layer === 1 ? 4.0 + Math.random() * 2.2 : 8.5 + Math.random() * 4.5);
    const vy = layer === 0
      ? 18 + Math.random() * 12
      : (layer === 1 ? 32 + Math.random() * 20 : 54 + Math.random() * 30);
    const alpha = layer === 0
      ? 0.24 + Math.random() * 0.28
      : (layer === 1 ? 0.44 + Math.random() * 0.34 : 0.14 + Math.random() * 0.15);
    const windFactor = layer === 0 ? 0.35 : (layer === 1 ? 0.8 : 1.35);
    return {
      x: Math.random() * w,
      y: Math.random() * h,
      layer,
      size,
      vy,
      drift: (Math.random() - 0.5) * (layer === 2 ? 14 : 7),
      phase: Math.random() * Math.PI * 2,
      swayAmp: layer === 0 ? 4 : (layer === 1 ? 9 : 15),
      swayFreq: 0.7 + Math.random() * 0.7,
      alpha,
      windFactor,
    };
  });

  winterSnowResizeHandler = setupSize;
  window.addEventListener('resize', winterSnowResizeHandler);

  let lastTs = performance.now();
  let elapsed = 0;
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
    elapsed += dt;

    const isLight = document.documentElement.classList.contains('theme-light');
    if (isLight !== cachedIsLight) rebuildSprites(isLight);

    // Organic winter breeze gusts (slow swell + gentle secondary ripple)
    const wind = Math.sin(elapsed * 0.22) * 18 + Math.sin(elapsed * 0.59 + 1.2) * 8;

    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.phase += dt * f.swayFreq;
      f.y += f.vy * dt;
      f.x += (f.drift + wind * f.windFactor + Math.sin(f.phase) * f.swayAmp) * dt;
      const pad = f.size + 6;
      if (f.y > h + pad) {
        f.y = -pad;
        f.x = Math.random() * w;
      }
      if (f.x > w + pad) f.x = -pad;
      if (f.x < -pad) f.x = w + pad;

      ctx.globalAlpha = f.alpha;
      const half = f.size * 0.5;
      ctx.drawImage(sprites[f.layer], f.x - half, f.y - half, f.size, f.size);
    }
    ctx.globalAlpha = 1;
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
    if (typeof data.artLayoutMode === 'string') {
      const nextArtLayout = sanitizeArtLayoutMode(data.artLayoutMode, DEFAULT_SITE_CONFIG.artLayoutMode);
      if (nextArtLayout !== siteConfig.artLayoutMode) {
        siteConfig.artLayoutMode = nextArtLayout;
        changed = true;
      }
    }
    if (typeof data.mentorsLayoutMode === 'string') {
      const nextMentorsLayout = sanitizeMentorsLayoutMode(data.mentorsLayoutMode, DEFAULT_SITE_CONFIG.mentorsLayoutMode);
      if (nextMentorsLayout !== siteConfig.mentorsLayoutMode) {
        siteConfig.mentorsLayoutMode = nextMentorsLayout;
        changed = true;
      }
    }
    if (typeof data.mentorsTitle === 'string') {
      const nextTitle = data.mentorsTitle.trim().slice(0, 60) || DEFAULT_SITE_CONFIG.mentorsTitle;
      if (nextTitle !== siteConfig.mentorsTitle) {
        siteConfig.mentorsTitle = nextTitle;
        changed = true;
      }
    }
    if (typeof data.mentorsSubtitle === 'string') {
      const nextSub = data.mentorsSubtitle.trim().slice(0, 160) || DEFAULT_SITE_CONFIG.mentorsSubtitle;
      if (nextSub !== siteConfig.mentorsSubtitle) {
        siteConfig.mentorsSubtitle = nextSub;
        changed = true;
      }
    }
    if (typeof data.noteAccentPreset === 'string') {
      const nextNoteAccent = sanitizeNoteAccentPreset(data.noteAccentPreset, DEFAULT_SITE_CONFIG.noteAccentPreset);
      if (nextNoteAccent !== siteConfig.noteAccentPreset) {
        siteConfig.noteAccentPreset = nextNoteAccent;
        changed = true;
      }
    }
    if (typeof data.noteFollowArtColor === 'boolean') {
      if (data.noteFollowArtColor !== siteConfig.noteFollowArtColor) {
        siteConfig.noteFollowArtColor = data.noteFollowArtColor;
        changed = true;
      }
    }
    if (typeof data.noteSectionLocked === 'boolean') {
      if (data.noteSectionLocked !== siteConfig.noteSectionLocked) {
        siteConfig.noteSectionLocked = data.noteSectionLocked;
        changed = true;
      }
    }
    if (typeof data.profileBio === 'string') {
      const nextBio = sanitizeProfileBio(data.profileBio);
      if (nextBio !== siteConfig.profileBio) {
        siteConfig.profileBio = nextBio;
        changed = true;
      }
    }
    if (typeof data.profileRightBento === 'string') {
      const nextBento = sanitizeProfileRightBento(data.profileRightBento, 'heatmap');
      if (nextBento !== siteConfig.profileRightBento) {
        siteConfig.profileRightBento = nextBento;
        changed = true;
      }
    }
    if (typeof data.profilePinnedVinylId === 'string') {
      const nextVid = data.profilePinnedVinylId.trim().slice(0, 80);
      if (nextVid !== siteConfig.profilePinnedVinylId) {
        siteConfig.profilePinnedVinylId = nextVid;
        changed = true;
      }
    }
    if (typeof data.profilePinnedNoteId === 'string') {
      const nextNid = data.profilePinnedNoteId.trim().slice(0, 80);
      if (nextNid !== siteConfig.profilePinnedNoteId) {
        siteConfig.profilePinnedNoteId = nextNid;
        changed = true;
      }
    }
    if (data.wheelSoundConfig && typeof data.wheelSoundConfig === 'object') {
      siteConfig.wheelSoundConfig = sanitizeWheelSoundConfig(data.wheelSoundConfig);
      changed = true;
    }
    if (changed) {
      persistSiteConfigLocal();
      applySiteAppearanceFromConfig();
      if (typeof syncButterflyBubbleUi === 'function') syncButterflyBubbleUi();
      if (typeof syncNoteLockStateUi === 'function') syncNoteLockStateUi();
      if (typeof currentView !== 'undefined' && currentView === 'chapter' && (activeBookId === 'profile' || activeBookId === 'moment' || activeBookId === 'art')) {
        renderChapterContent(activeBookId);
        setTimeout(() => syncButterflyToCloseButton(false), 60);
      }
      if (typeof isMentorsGalleryOpen !== 'undefined' && isMentorsGalleryOpen && typeof renderMentorsGalleryStage === 'function') {
        renderMentorsGalleryStage();
      }
      if (typeof refreshMomentLinkedMentorSlots === 'function') {
        refreshMomentLinkedMentorSlots();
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
  if (typeof partialUpdates.artLayoutMode === 'string') {
    siteConfig.artLayoutMode = sanitizeArtLayoutMode(partialUpdates.artLayoutMode, DEFAULT_SITE_CONFIG.artLayoutMode);
  }
  if (typeof partialUpdates.mentorsLayoutMode === 'string') {
    siteConfig.mentorsLayoutMode = sanitizeMentorsLayoutMode(partialUpdates.mentorsLayoutMode, DEFAULT_SITE_CONFIG.mentorsLayoutMode);
  }
  if (typeof partialUpdates.mentorsTitle === 'string') {
    siteConfig.mentorsTitle = partialUpdates.mentorsTitle.trim().slice(0, 60) || DEFAULT_SITE_CONFIG.mentorsTitle;
  }
  if (typeof partialUpdates.mentorsSubtitle === 'string') {
    siteConfig.mentorsSubtitle = partialUpdates.mentorsSubtitle.trim().slice(0, 160) || DEFAULT_SITE_CONFIG.mentorsSubtitle;
  }
  if (typeof partialUpdates.noteAccentPreset === 'string') {
    siteConfig.noteAccentPreset = sanitizeNoteAccentPreset(partialUpdates.noteAccentPreset, DEFAULT_SITE_CONFIG.noteAccentPreset);
  }
  if (typeof partialUpdates.noteFollowArtColor === 'boolean') {
    siteConfig.noteFollowArtColor = partialUpdates.noteFollowArtColor;
  }
  if (typeof partialUpdates.noteSectionLocked === 'boolean') {
    siteConfig.noteSectionLocked = partialUpdates.noteSectionLocked;
  }
  if (typeof partialUpdates.profileBio === 'string') {
    siteConfig.profileBio = sanitizeProfileBio(partialUpdates.profileBio);
  }
  if (typeof partialUpdates.profileRightBento === 'string') {
    siteConfig.profileRightBento = sanitizeProfileRightBento(partialUpdates.profileRightBento, 'heatmap');
  }
  if (typeof partialUpdates.profilePinnedVinylId === 'string') {
    siteConfig.profilePinnedVinylId = partialUpdates.profilePinnedVinylId.trim().slice(0, 80);
  }
  if (typeof partialUpdates.profilePinnedNoteId === 'string') {
    siteConfig.profilePinnedNoteId = partialUpdates.profilePinnedNoteId.trim().slice(0, 80);
  }
  if (partialUpdates.wheelSoundConfig && typeof partialUpdates.wheelSoundConfig === 'object') {
    siteConfig.wheelSoundConfig = sanitizeWheelSoundConfig(partialUpdates.wheelSoundConfig);
  }


  persistSiteConfigLocal();
  applySiteAppearanceFromConfig();
  if (typeof syncButterflyBubbleUi === 'function') syncButterflyBubbleUi();
  if (typeof syncNoteLockStateUi === 'function') syncNoteLockStateUi();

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
  if (typeof syncNoteAstrolabeAccentColor === 'function') syncNoteAstrolabeAccentColor();
}

/* ========================================================================
   PRIVACY-FIRST VISITOR RADAR (LIGHTWEIGHT TRACKER & ADMIN-ONLY LOGS MODAL)
   ======================================================================== */
const VISITOR_SESSION_STORAGE_KEY = 'rudy_visitor_session_v1';
const VISITOR_DEVICE_STORAGE_KEY = 'rudy_visitor_device_id_v1';
const VISIT_REVISIT_GAP_MS = 5 * 60 * 1000;
let lastTrackedVisitPage = '';
let lastTrackedVisitAt = 0;
let initialVisitTimerId = null;
let visitRetryTimerId = null;
let hasSentInitialVisitPing = false;
let pendingInitialVisitLabel = '';
let visitorLifecycleBound = false;

function generateShortAnonToken(len = 12) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(len);
      crypto.getRandomValues(bytes);
      for (let i = 0; i < len; i++) {
        out += alphabet[bytes[i] % alphabet.length];
      }
      return out;
    }
  } catch (_e) {}
  for (let i = 0; i < len; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

function getVisitorDeviceId() {
  try {
    let existing = localStorage.getItem(VISITOR_DEVICE_STORAGE_KEY) || '';
    if (/^[a-zA-Z0-9]{8,24}$/.test(existing)) return existing;
    existing = generateShortAnonToken(12);
    localStorage.setItem(VISITOR_DEVICE_STORAGE_KEY, existing);
    return existing;
  } catch (_e) {
    return generateShortAnonToken(12);
  }
}

function extractVisitorDeviceId(sessionId) {
  const s = String(sessionId || '').trim();
  const match = s.match(/^d_([a-zA-Z0-9]{8,24})__s_[a-zA-Z0-9]{6,32}$/);
  return match ? match[1] : '';
}

function getVisitorSessionId() {
  const deviceId = getVisitorDeviceId();
  try {
    let existing = sessionStorage.getItem(VISITOR_SESSION_STORAGE_KEY) || '';
    if (/^d_[a-zA-Z0-9]{8,24}__s_[a-zA-Z0-9]{6,32}$/.test(existing)) {
      return existing;
    }
    const sessionToken = generateShortAnonToken(12);
    const composite = `d_${deviceId}__s_${sessionToken}`;
    sessionStorage.setItem(VISITOR_SESSION_STORAGE_KEY, composite);
    return composite;
  } catch (_e) {
    return `d_${deviceId}__s_${generateShortAnonToken(12)}`;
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

function buildVisitPulsePayload(label) {
  return {
    sessionId: getVisitorSessionId(),
    deviceId: getVisitorDeviceId(),
    pageLabel: String(label || 'Site').trim().slice(0, 60) || 'Site',
    referrer: typeof document !== 'undefined' ? String(document.referrer || '').slice(0, 240) : '',
  };
}

function sendVisitPulseBeacon(label) {
  if (shouldSkipVisitorTracking()) return;
  const endpoint = `${R2_UPLOAD_ENDPOINT}/site-pulse`;
  const bodyStr = JSON.stringify(buildVisitPulsePayload(label));
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function' && typeof Blob !== 'undefined') {
      const blob = new Blob([bodyStr], { type: 'text/plain;charset=UTF-8' });
      if (navigator.sendBeacon(endpoint, blob)) {
        lastTrackedVisitPage = String(label || 'Site').trim().slice(0, 60) || 'Site';
        lastTrackedVisitAt = Date.now();
        return;
      }
    }
  } catch (_e) {}
  try {
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: bodyStr,
      keepalive: true,
    }).catch(() => {});
  } catch (_e) {}
}

function bindVisitorLifecycleHooksOnce() {
  if (visitorLifecycleBound || typeof document === 'undefined' || typeof window === 'undefined') return;
  visitorLifecycleBound = true;
  const flushPendingVisit = () => {
    if (shouldSkipVisitorTracking()) return;
    if (!hasSentInitialVisitPing && pendingInitialVisitLabel) {
      const label = pendingInitialVisitLabel;
      pendingInitialVisitLabel = '';
      hasSentInitialVisitPing = true;
      if (initialVisitTimerId) {
        clearTimeout(initialVisitTimerId);
        initialVisitTimerId = null;
      }
      sendVisitPulseBeacon(label);
    }
  };
  window.addEventListener('pagehide', flushPendingVisit);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushPendingVisit();
      return;
    }
    if (document.visibilityState === 'visible') {
      if (shouldSkipVisitorTracking()) return;
      if (hasSentInitialVisitPing && lastTrackedVisitAt > 0 && Date.now() - lastTrackedVisitAt >= VISIT_REVISIT_GAP_MS) {
        trackSiteVisit(getCurrentVisitPageLabel(), { force: true });
      }
    }
  });
}

function trackSiteVisit(pageLabel, options = {}) {
  if (shouldSkipVisitorTracking()) return;
  const opts = options && typeof options === 'object' ? options : {};
  const label = String(pageLabel || 'Site').trim().slice(0, 60) || 'Site';
  const now = Date.now();
  if (!opts.force && label === lastTrackedVisitPage && now - lastTrackedVisitAt < 15000) return;

  hasSentInitialVisitPing = true;
  pendingInitialVisitLabel = '';
  lastTrackedVisitPage = label;
  lastTrackedVisitAt = now;

  const endpoint = `${R2_UPLOAD_ENDPOINT}/site-pulse`;
  const bodyStr = JSON.stringify(buildVisitPulsePayload(label));
  const scheduleRetry = () => {
    if (opts.isRetry || visitRetryTimerId) return;
    visitRetryTimerId = setTimeout(() => {
      visitRetryTimerId = null;
      trackSiteVisit(label, { force: true, isRetry: true });
    }, 3000);
  };

  try {
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: bodyStr,
      keepalive: true,
    })
      .then((res) => {
        if (!res || res.status >= 500) {
          scheduleRetry();
        }
      })
      .catch(() => {
        scheduleRetry();
      });
  } catch (_e) {
    scheduleRetry();
  }
}

function scheduleInitialVisitPing(bookIdOverride = null) {
  if (shouldSkipVisitorTracking()) return;
  bindVisitorLifecycleHooksOnce();
  if (initialVisitTimerId) {
    clearTimeout(initialVisitTimerId);
    initialVisitTimerId = null;
  }
  const initialLabel = getCurrentVisitPageLabel(bookIdOverride);
  pendingInitialVisitLabel = initialLabel;
  initialVisitTimerId = setTimeout(() => {
    initialVisitTimerId = null;
    if (pendingInitialVisitLabel) {
      const targetLabel = pendingInitialVisitLabel;
      pendingInitialVisitLabel = '';
      trackSiteVisit(targetLabel);
    }
  }, 300);
}

const visitorLogsState = {
  isOpen: false,
  isLoading: false,
  error: '',
  logs: [],
  todayVisits: 0,
  todayUniqueIps: 0,
  yourIp: '',
  yourIpv6Prefix: '',
  ignoredIps: [],
  visitorNotes: { byDevice: {}, byIp: {} },
  geoCache: {},
  viewMode: 'sessions',
  ignoreExpanded: false,
  mapExpanded: true,
  selectedMapRegionKey: '',
  editingNoteTarget: null,
  filterQuery: '',
  busyKey: '',
};

/* Minimalist Solid-Continent World Map Geometry (Natural Simplified [lon, lat] Polygons) */
const VISIT_WORLD_LAND_POLYGONS = [
  // North America
  [[-168,66],[-162,70],[-140,70],[-126,71],[-110,69],[-94,69],[-80,63],[-64,60],[-56,52],[-60,46],[-66,44],[-71,42],[-75,38],[-81,25],[-83,29],[-90,29],[-97,26],[-96,19],[-88,21],[-84,14],[-79,9],[-82,8],[-88,13],[-94,16],[-104,19],[-109,24],[-114,31],[-117,33],[-122,38],[-125,48],[-130,54],[-141,60],[-152,58],[-162,55],[-166,60]],
  // Greenland
  [[-52,60],[-42,60],[-26,68],[-18,74],[-22,81],[-38,83],[-54,82],[-64,76],[-54,68]],
  // South America
  [[-78,10],[-70,12],[-60,8],[-50,1],[-40,-4],[-35,-8],[-38,-15],[-42,-23],[-48,-28],[-54,-34],[-62,-40],[-67,-50],[-70,-55],[-75,-50],[-73,-38],[-71,-24],[-76,-14],[-81,-5],[-79,3]],
  // Europe + Eurasia + India + SE Asia
  [[-10,36],[-9,43],[-2,43],[2,50],[6,53],[10,55],[15,55],[20,56],[26,60],[20,64],[14,67],[22,70],[34,69],[48,68],[66,70],[86,73],[108,75],[128,72],[148,70],[172,66],[168,61],[158,53],[144,54],[140,46],[132,42],[128,36],[124,39],[121,31],[119,24],[110,20],[108,16],[109,11],[104,10],[100,13],[103,2],[99,8],[96,17],[90,22],[85,19],[80,8],[76,12],[72,21],[66,25],[58,25],[52,26],[46,30],[49,29],[56,22],[52,15],[44,12],[36,24],[34,30],[36,36],[28,36],[24,39],[20,40],[14,45],[16,40],[12,41],[7,43],[3,42],[-5,36]],
  // UK & Ireland
  [[-6,50],[-1,51],[1,53],[-2,58],[-5,57],[-5,53]],
  [[-10,52],[-6,52],[-6,55],[-9,54]],
  // Scandinavia
  [[5,59],[10,59],[15,56],[20,60],[24,65],[20,68],[14,66],[8,63],[5,60]],
  // Iceland
  [[-24,64],[-18,64],[-14,65],[-16,66],[-23,66]],
  // Africa
  [[-17,15],[-15,24],[-10,31],[-5,35],[4,36],[11,36],[13,33],[22,32],[32,31],[36,24],[42,14],[50,11],[46,4],[41,-5],[40,-15],[35,-24],[30,-31],[22,-34],[16,-31],[12,-18],[12,-6],[8,4],[0,5],[-8,5],[-14,10]],
  // Madagascar
  [[44,-25],[48,-24],[50,-16],[49,-12],[45,-16],[43,-21]],
  // Japan
  [[130,32],[133,34],[137,35],[141,38],[144,44],[141,45],[139,39],[136,36],[131,34]],
  // Taiwan
  [[120.2,22],[121.2,22.5],[121.8,25],[121,25.2],[120.3,23.5]],
  // Philippines
  [[120,14],[123,13],[125,9],[126,7],[124,7],[122,12],[120,18],[122,18]],
  // Sumatra & Java / Borneo / Sulawesi (simplified)
  [[96,5],[101,0],[106,-6],[104,-6],[99,-1],[95,4]],
  [[106,-6],[115,-8],[114,-9],[106,-7]],
  [[109,1],[115,4],[118,1],[116,-3],[111,-3],[109,0]],
  // Papua
  [[132,-2],[141,-3],[148,-7],[150,-10],[143,-8],[135,-4]],
  // Australia
  [[114,-22],[122,-17],[132,-12],[137,-15],[142,-11],[146,-17],[151,-24],[153,-29],[149,-37],[140,-38],[134,-33],[124,-34],[115,-34],[114,-27]],
  // Tasmania
  [[145,-41],[148,-41],[147,-43],[145,-43]],
  // New Zealand
  [[172,-35],[176,-37],[177,-40],[174,-41],[173,-37]],
  [[167,-45],[171,-43],[174,-41],[172,-45],[168,-46]],
  // Sri Lanka
  [[80,6],[82,7],[81,9],[79.8,8]],
  // Cuba
  [[-85,22],[-79,22],[-75,20],[-77,19.8],[-82,21.5]],
];

const VISIT_COUNTRY_COORDS = {
  CN: [35.0, 104.2], US: [39.0, -98.0], HK: [22.3, 114.2], TW: [23.7, 121.0], MO: [22.2, 113.5],
  JP: [36.2, 138.3], KR: [36.5, 127.8], SG: [1.35, 103.8], MY: [4.2, 102.0], TH: [15.8, 100.9],
  VN: [16.0, 107.8], ID: [-2.5, 118.0], PH: [12.8, 121.8], IN: [22.5, 79.0], PK: [30.4, 69.3],
  BD: [23.7, 90.4], LK: [7.8, 80.7], NP: [28.4, 84.1], MM: [21.9, 96.0], KH: [12.5, 104.9],
  LA: [19.8, 102.5], KZ: [48.0, 67.0], UZ: [41.3, 64.6], AU: [-25.3, 133.8], NZ: [-41.2, 174.0],
  GB: [54.2, -2.2], IE: [53.4, -8.2], DE: [51.1, 10.4], FR: [46.6, 2.2], NL: [52.2, 5.3],
  BE: [50.8, 4.4], CH: [46.8, 8.2], AT: [47.5, 14.5], ES: [40.4, -3.7], PT: [39.4, -8.2],
  IT: [42.5, 12.6], SE: [62.0, 15.0], NO: [62.5, 9.0], FI: [64.0, 26.0], DK: [56.2, 9.5],
  PL: [52.0, 19.1], CZ: [49.8, 15.5], HU: [47.1, 19.5], RO: [45.9, 24.9], GR: [39.0, 22.0],
  UA: [49.0, 31.4], RU: [60.0, 90.0], TR: [39.0, 35.2], IL: [31.5, 34.8], AE: [24.0, 54.0],
  SA: [24.0, 45.0], EG: [26.8, 30.8], ZA: [-29.0, 24.0], NG: [9.1, 8.7], KE: [-0.2, 37.9],
  CA: [56.1, -106.3], MX: [23.6, -102.5], BR: [-14.2, -51.9], AR: [-34.6, -64.0], CL: [-35.6, -71.5],
  CO: [4.6, -74.3], PE: [-9.2, -75.0],
};

const VISIT_CITY_COORDS = {
  // China & Greater China
  guiyang: [26.65, 106.63], zunyi: [27.73, 106.93], beijing: [39.90, 116.41], shanghai: [31.23, 121.47],
  guangzhou: [23.13, 113.26], shenzhen: [22.54, 114.06], hangzhou: [30.27, 120.15], chengdu: [30.57, 104.07],
  chongqing: [29.43, 106.91], wuhan: [30.59, 114.31], nanjing: [32.06, 118.80], "xi'an": [34.34, 108.94],
  xian: [34.34, 108.94], suzhou: [31.30, 120.58], tianjin: [39.34, 117.36], changsha: [28.23, 112.94],
  zhengzhou: [34.75, 113.62], qingdao: [36.07, 120.38], xiamen: [24.48, 118.09], fuzhou: [26.07, 119.30],
  kunming: [25.04, 102.71], nanning: [22.82, 108.37], hefei: [31.82, 117.23], harbin: [45.80, 126.53],
  shenyang: [41.80, 123.43], dalian: [38.91, 121.61], jinan: [36.65, 117.12], ningbo: [29.87, 121.55],
  wuxi: [31.49, 120.31], nanchang: [28.68, 115.86], haikou: [20.04, 110.20], sanya: [18.25, 109.51],
  lanzhou: [36.06, 103.83], urumqi: [43.83, 87.62], dongguan: [23.02, 113.75], foshan: [23.02, 113.12],
  'hong kong': [22.32, 114.17], hongkong: [22.32, 114.17], taipei: [25.03, 121.56], kaohsiung: [22.63, 120.30],
  macau: [22.20, 113.55], macao: [22.20, 113.55],
  // Asia-Pacific
  tokyo: [35.68, 139.69], osaka: [34.69, 135.50], kyoto: [35.01, 135.77], seoul: [37.57, 126.98],
  busan: [35.18, 129.08], singapore: [1.35, 103.82], 'kuala lumpur': [3.14, 101.69], bangkok: [13.76, 100.50],
  'ho chi minh': [10.82, 106.63], hanoi: [21.03, 105.85], jakarta: [-6.21, 106.85], manila: [14.60, 120.98],
  sydney: [-33.87, 151.21], melbourne: [-37.81, 144.96], brisbane: [-27.47, 153.03], perth: [-31.95, 115.86],
  auckland: [-36.85, 174.76], mumbai: [19.08, 72.88], delhi: [28.61, 77.21], bangalore: [12.97, 77.59],
  dubai: [25.20, 55.27],
  // Europe
  london: [51.51, -0.13], manchester: [53.48, -2.24], paris: [48.86, 2.35], berlin: [52.52, 13.40],
  frankfurt: [50.11, 8.68], munich: [48.14, 11.58], amsterdam: [52.37, 4.90], zurich: [47.37, 8.54],
  dublin: [53.35, -6.26], madrid: [40.42, -3.70], barcelona: [41.39, 2.17], rome: [41.90, 12.50],
  milan: [45.46, 9.19], stockholm: [59.33, 18.07], oslo: [59.91, 10.75], helsinki: [60.17, 24.94],
  copenhagen: [55.68, 12.57], brussels: [50.85, 4.35], vienna: [48.21, 16.37], lisbon: [38.72, -9.14],
  warsaw: [52.23, 21.01], moscow: [55.76, 37.62], istanbul: [41.01, 28.98],
  // Americas
  toronto: [43.65, -79.38], vancouver: [49.28, -123.12], montreal: [45.50, -73.57],
  'new york': [40.71, -74.01], nyc: [40.71, -74.01], 'los angeles': [34.05, -118.24],
  'san francisco': [37.77, -122.42], 'san jose': [37.34, -121.89], seattle: [47.61, -122.33],
  chicago: [41.88, -87.63], boston: [42.36, -71.06], dallas: [32.78, -96.80], houston: [29.76, -95.37],
  miami: [25.76, -80.19], ashburn: [39.04, -77.49], atlanta: [33.75, -84.39], 'san diego': [32.72, -117.16],
  austin: [30.27, -97.74], denver: [39.74, -104.99], phoenix: [33.45, -112.07], washington: [38.91, -77.04],
  'sao paulo': [-23.55, -46.63], 'mexico city': [19.43, -99.13], 'buenos aires': [-34.60, -58.38],
};

const VISIT_REGION_COORDS = {
  guizhou: [26.8, 106.9], guangdong: [23.3, 113.3], zhejiang: [29.2, 120.2], jiangsu: [32.9, 119.5],
  sichuan: [30.6, 102.7], hubei: [31.0, 112.2], hunan: [27.6, 111.7], fujian: [26.0, 118.0],
  shandong: [36.4, 118.1], henan: [33.9, 113.6], hebei: [38.0, 115.5], shaanxi: [35.2, 108.9],
  liaoning: [41.3, 122.6], yunnan: [25.0, 101.5], anhui: [31.9, 117.2], shanxi: [37.6, 112.3],
  guangxi: [23.8, 108.8], jiangxi: [27.6, 115.9], heilongjiang: [46.5, 128.0], jilin: [43.7, 126.2],
  hainan: [19.2, 109.7], gansu: [36.1, 103.8], xinjiang: [41.1, 85.2], 'inner mongolia': [43.0, 112.0],
  california: [36.8, -119.4], texas: [31.0, -99.9], 'new york': [42.9, -75.5], washington: [47.4, -120.7],
  florida: [27.7, -81.5], illinois: [40.6, -89.4], virginia: [37.4, -78.7], oregon: [43.8, -120.6],
  massachusetts: [42.4, -71.4], georgia: [32.2, -82.9], colorado: [39.1, -105.8],
};

function projectVisitGeoToSvg(lat, lon) {
  const minLon = -170, maxLon = 180;
  const minLat = -56, maxLat = 78;
  const x = 12 + ((Math.max(minLon, Math.min(maxLon, lon)) - minLon) / (maxLon - minLon)) * 976;
  const y = 438 - ((Math.max(minLat, Math.min(maxLat, lat)) - minLat) / (maxLat - minLat)) * 416;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

function buildVisitWorldLandPathsSvg() {
  return VISIT_WORLD_LAND_POLYGONS.map(poly => {
    const pts = poly.map(([lon, lat]) => projectVisitGeoToSvg(lat, lon));
    const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0]},${p[1]}`).join(' ') + ' Z';
    return `<path d="${d}" class="visit-map-land" />`;
  }).join('');
}

function expandClientIpv6Groups(ip) {
  const raw = String(ip || '').trim().toLowerCase().split('%')[0];
  if (!raw || !raw.includes(':') || raw.includes('.')) return null;
  const parts = raw.split('::');
  if (parts.length > 2) return null;
  const head = parts[0] ? parts[0].split(':') : [];
  const tail = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  const missing = parts.length === 2 ? 8 - (head.length + tail.length) : 0;
  if (parts.length === 2 && missing < 0) return null;
  if (parts.length === 1 && head.length !== 8) return null;
  const full = parts.length === 2
    ? [...head, ...Array(missing).fill('0'), ...tail]
    : head;
  if (full.length !== 8) return null;
  const groups = [];
  for (const seg of full) {
    if (!/^[0-9a-f]{1,4}$/.test(seg)) return null;
    groups.push(parseInt(seg, 16));
  }
  return groups;
}

function getClientIpv6Canonical(ip) {
  const groups = expandClientIpv6Groups(ip);
  if (!groups) return '';
  return groups.map(g => g.toString(16)).join(':');
}

function getClientIpv6Prefix64(ip) {
  const raw = String(ip || '').trim().replace(/\/64$/i, '');
  const groups = expandClientIpv6Groups(raw);
  if (!groups) return '';
  return `${groups[0].toString(16)}:${groups[1].toString(16)}:${groups[2].toString(16)}:${groups[3].toString(16)}::/64`;
}

function isVisitMatchedByRule(ip, deviceId, rule) {
  const r = String(rule || '').trim();
  if (!r) return false;
  const ipStr = String(ip || '').trim();
  const didStr = String(deviceId || '').trim();
  if (r.startsWith('device:')) {
    return Boolean(didStr && r.slice(7) === didStr);
  }
  if (/\/64$/i.test(r)) {
    const ipPrefix = getClientIpv6Prefix64(ipStr);
    const rulePrefix = getClientIpv6Prefix64(r);
    return Boolean(ipPrefix && rulePrefix && ipPrefix === rulePrefix);
  }
  if (ipStr && r === ipStr) return true;
  const ipCanon = getClientIpv6Canonical(ipStr);
  const ruleCanon = getClientIpv6Canonical(r);
  return Boolean(ipCanon && ruleCanon && ipCanon === ruleCanon);
}

function isVisitMatchedByAnyRule(ip, deviceId, rules) {
  for (const rule of (Array.isArray(rules) ? rules : [])) {
    if (isVisitMatchedByRule(ip, deviceId, rule)) return true;
  }
  return false;
}

function isRowFromAdminNetwork(ip) {
  const rowIp = String(ip || '').trim();
  const adminIp = String(visitorLogsState.yourIp || '').trim();
  if (!rowIp || !adminIp) return '';
  if (rowIp === adminIp) return 'exact';
  const rowCanon = getClientIpv6Canonical(rowIp);
  const adminCanon = getClientIpv6Canonical(adminIp);
  if (rowCanon && adminCanon && rowCanon === adminCanon) return 'exact';
  const rowPrefix = getClientIpv6Prefix64(rowIp);
  const adminPrefix = visitorLogsState.yourIpv6Prefix || getClientIpv6Prefix64(adminIp);
  if (rowPrefix && adminPrefix && rowPrefix === adminPrefix) return 'prefix';
  return '';
}

function escapeJsSingleAttr(str) {
  const jsEscaped = String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
  return escapeHtmlSafely(jsEscaped).replace(/"/g, '&quot;');
}

function getBeijingDateKeyClient(isoString) {
  const ms = Date.parse(isoString || '');
  if (!Number.isFinite(ms)) return '';
  return new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function recomputeVisitorTodayStats() {
  const todayKey = getBeijingDateKeyClient(new Date().toISOString());
  const todayIps = new Set();
  let todayVisits = 0;
  for (const row of (Array.isArray(visitorLogsState.logs) ? visitorLogsState.logs : [])) {
    if (getBeijingDateKeyClient(row && row.last_seen_at) === todayKey) {
      todayVisits += 1;
      if (row && row.ip) todayIps.add(String(row.ip));
    }
  }
  visitorLogsState.todayVisits = todayVisits;
  visitorLogsState.todayUniqueIps = todayIps.size;
}

function resolveVisitGeoCoords(row) {
  const regionKey = getVisitRegionKey(row);
  const cached = visitorLogsState.geoCache && visitorLogsState.geoCache[regionKey];
  if (Array.isArray(cached) && cached.length >= 2) {
    const lat = Number(cached[0]);
    const lon = Number(cached[1]);
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      return { lat, lon, level: 'exact' };
    }
  }
  const city = String((row && row.city) || '').trim().toLowerCase();
  const region = String((row && row.region) || '').trim().toLowerCase();
  const country = String((row && row.country) || '').trim().toUpperCase();
  if (city && VISIT_CITY_COORDS[city]) {
    return { lat: VISIT_CITY_COORDS[city][0], lon: VISIT_CITY_COORDS[city][1], level: 'city' };
  }
  if (region && VISIT_REGION_COORDS[region]) {
    return { lat: VISIT_REGION_COORDS[region][0], lon: VISIT_REGION_COORDS[region][1], level: 'region' };
  }
  if (country && VISIT_COUNTRY_COORDS[country]) {
    return { lat: VISIT_COUNTRY_COORDS[country][0], lon: VISIT_COUNTRY_COORDS[country][1], level: 'country' };
  }
  return null;
}

function getVisitRowDeviceId(row) {
  const direct = String((row && row.device_id) || '').trim();
  if (direct) return direct;
  return extractVisitorDeviceId(row && row.session_id);
}

function getVisitRowNoteInfo(row) {
  const notes = visitorLogsState.visitorNotes || { byDevice: {}, byIp: {} };
  const deviceId = getVisitRowDeviceId(row);
  const ip = String((row && row.ip) || '').trim();
  if (deviceId && notes.byDevice && notes.byDevice[deviceId]) {
    return { text: String(notes.byDevice[deviceId]), scope: 'device', key: deviceId };
  }
  if (ip && notes.byIp && notes.byIp[ip]) {
    return { text: String(notes.byIp[ip]), scope: 'ip', key: ip };
  }
  return null;
}

function getVisitRegionKey(row) {
  const city = String((row && row.city) || '').trim();
  const region = String((row && row.region) || '').trim();
  const country = String((row && row.country) || '').trim().toUpperCase();
  return [city, region, country].filter(Boolean).join(' · ') || 'Unknown';
}

function buildVisitorMapClusters(logs) {
  const map = new Map();
  const countries = new Set();
  for (const row of (Array.isArray(logs) ? logs : [])) {
    const coords = resolveVisitGeoCoords(row);
    if (!coords) continue;
    const country = String((row && row.country) || '').trim().toUpperCase();
    if (country) countries.add(country);
    const regionKey = getVisitRegionKey(row);
    const aliasInfo = getVisitRowNoteInfo(row);
    const ts = Date.parse((row && row.last_seen_at) || '') || 0;
    let c = map.get(regionKey);
    if (!c) {
      c = {
        regionKey,
        label: regionKey,
        country,
        lat: coords.lat,
        lon: coords.lon,
        count: 0,
        latestTs: 0,
        aliases: [],
      };
      map.set(regionKey, c);
    }
    c.count += 1;
    if (ts > c.latestTs) c.latestTs = ts;
    if (aliasInfo && aliasInfo.text && !c.aliases.includes(aliasInfo.text) && c.aliases.length < 3) {
      c.aliases.push(aliasInfo.text);
    }
  }
  const clusters = Array.from(map.values()).sort((a, b) => b.latestTs - a.latestTs);
  if (clusters.length > 0) clusters[0].isMostRecent = true;
  return { clusters, countryCount: countries.size };
}

function showVisitMapTooltip(evt, regionKey, count, aliasesStr) {
  const tip = document.getElementById('visit-map-tooltip');
  const stage = document.getElementById('visit-map-stage');
  if (!tip || !stage) return;
  const stageRect = stage.getBoundingClientRect();
  const x = (evt && typeof evt.clientX === 'number' ? evt.clientX : stageRect.left + stageRect.width / 2) - stageRect.left;
  const y = (evt && typeof evt.clientY === 'number' ? evt.clientY : stageRect.top + stageRect.height / 2) - stageRect.top;
  const safeRegion = escapeHtmlSafely(regionKey);
  const safeAliases = aliasesStr ? `<span class="visit-map-tip-aliases">${escapeHtmlSafely(aliasesStr)}</span>` : '';
  tip.innerHTML = `<strong>${safeRegion}</strong><span>${count} session${count === 1 ? '' : 's'}</span>${safeAliases}`;
  tip.style.left = `${Math.max(12, Math.min(stageRect.width - 170, x + 12))}px`;
  tip.style.top = `${Math.max(8, Math.min(stageRect.height - 54, y - 42))}px`;
  tip.classList.remove('hidden');
}

function hideVisitMapTooltip() {
  const tip = document.getElementById('visit-map-tooltip');
  if (tip) tip.classList.add('hidden');
}

function toggleVisitorWorldMap() {
  visitorLogsState.mapExpanded = !visitorLogsState.mapExpanded;
  renderVisitorLogsModalContent();
}

function toggleVisitorIgnoreList() {
  visitorLogsState.ignoreExpanded = !visitorLogsState.ignoreExpanded;
  renderVisitorLogsModalContent();
}

function selectVisitorMapRegion(regionKey) {
  visitorLogsState.selectedMapRegionKey = (visitorLogsState.selectedMapRegionKey === regionKey) ? '' : String(regionKey || '');
  renderVisitorLogsModalContent();
}

function buildVisitorWorldMapHtml() {
  const { clusters, countryCount } = buildVisitorMapClusters(visitorLogsState.logs);
  const expanded = Boolean(visitorLogsState.mapExpanded);
  const activeKey = visitorLogsState.selectedMapRegionKey || '';
  const summaryText = clusters.length > 0
    ? `${clusters.length} Region${clusters.length === 1 ? '' : 's'} · ${countryCount} Countr${countryCount === 1 ? 'y' : 'ies'}`
    : 'Awaiting locations';

  if (!expanded) {
    return `
      <section class="visit-map-card is-collapsed">
        <button type="button" onclick="toggleVisitorWorldMap()" class="visit-map-header-btn">
          <div class="flex items-center gap-2 min-w-0">
            <span class="visit-map-live-dot" aria-hidden="true"></span>
            <span class="visit-section-title">Global Presence</span>
            <span class="visit-section-sub">${escapeHtmlSafely(summaryText)}</span>
          </div>
          <span class="visit-disclosure-cue">Show Map ▾</span>
        </button>
      </section>
    `;
  }

  const landPaths = buildVisitWorldLandPathsSvg();
  const pinsSvg = clusters.map(c => {
    const [cx, cy] = projectVisitGeoToSvg(c.lat, c.lon);
    const r = Math.min(11, 4.6 + Math.sqrt(c.count) * 1.9);
    const isActive = activeKey === c.regionKey;
    const aliasesStr = c.aliases.join(', ');
    const safeKeyAttr = escapeHtmlSafely(c.regionKey).replace(/'/g, '&#39;');
    const safeAliasesAttr = escapeHtmlSafely(aliasesStr).replace(/'/g, '&#39;');
    return `
      <g
        class="visit-map-pin-group ${isActive ? 'is-active' : ''}"
        onclick="selectVisitorMapRegion('${safeKeyAttr}')"
        onmouseenter="showVisitMapTooltip(event, '${safeKeyAttr}', ${c.count}, '${safeAliasesAttr}')"
        onmousemove="showVisitMapTooltip(event, '${safeKeyAttr}', ${c.count}, '${safeAliasesAttr}')"
        onmouseleave="hideVisitMapTooltip()"
      >
        ${c.isMostRecent ? `<circle cx="${cx}" cy="${cy}" r="${(r + 6).toFixed(1)}" class="visit-map-pulse" />` : ''}
        <circle cx="${cx}" cy="${cy}" r="${(r + 3.5).toFixed(1)}" class="visit-map-pin-halo" />
        <circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" class="visit-map-pin" />
      </g>
    `;
  }).join('');

  return `
    <section class="visit-map-card">
      <button type="button" onclick="toggleVisitorWorldMap()" class="visit-map-header-btn">
        <div class="flex items-center gap-2 min-w-0">
          <span class="visit-map-live-dot" aria-hidden="true"></span>
          <span class="visit-section-title">Global Presence</span>
          <span class="visit-section-sub">${escapeHtmlSafely(summaryText)}</span>
        </div>
        <span class="visit-disclosure-cue">Hide Map ▴</span>
      </button>
      <div id="visit-map-stage" class="visit-map-stage">
        <svg viewBox="0 0 1000 460" class="visit-map-svg" role="img" aria-label="Visitor locations world map">
          <line x1="12" y1="150" x2="988" y2="150" class="visit-map-graticule" />
          <line x1="12" y1="264" x2="988" y2="264" class="visit-map-graticule" />
          <line x1="12" y1="358" x2="988" y2="358" class="visit-map-graticule" />
          <line x1="256" y1="22" x2="256" y2="438" class="visit-map-graticule" />
          <line x1="500" y1="22" x2="500" y2="438" class="visit-map-graticule" />
          <line x1="744" y1="22" x2="744" y2="438" class="visit-map-graticule" />
          ${landPaths}
          ${pinsSvg}
        </svg>
        <div id="visit-map-tooltip" class="visit-map-tooltip hidden" aria-hidden="true"></div>
      </div>
    </section>
  `;
}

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
    visitorLogsState.yourIpv6Prefix = String(data.yourIpv6Prefix || getClientIpv6Prefix64(visitorLogsState.yourIp));
    visitorLogsState.ignoredIps = Array.isArray(data.ignoredIps) ? data.ignoredIps : [];
    visitorLogsState.geoCache = (data.geoCache && typeof data.geoCache === 'object' && !Array.isArray(data.geoCache))
      ? data.geoCache
      : {};
    visitorLogsState.visitorNotes = (data.visitorNotes && typeof data.visitorNotes === 'object')
      ? {
          byDevice: (data.visitorNotes.byDevice && typeof data.visitorNotes.byDevice === 'object') ? data.visitorNotes.byDevice : {},
          byIp: (data.visitorNotes.byIp && typeof data.visitorNotes.byIp === 'object') ? data.visitorNotes.byIp : {},
        }
      : { byDevice: {}, byIp: {} };
    recomputeVisitorTodayStats();
  } catch (err) {
    visitorLogsState.error = err.message || 'Unable to load visitor logs.';
  } finally {
    visitorLogsState.isLoading = false;
    renderVisitorLogsModalContent();
  }
}

function setVisitorViewMode(mode) {
  visitorLogsState.viewMode = mode === 'visitors' ? 'visitors' : 'sessions';
  renderVisitorLogsModalContent();
}

async function handleIgnoreVisitRule(opts = {}) {
  const ip = String((opts && opts.ip) || '').trim();
  const deviceId = String((opts && opts.deviceId) || '').trim();
  const mode = String((opts && opts.mode) || '').trim();
  const deleteExisting = opts.deleteExisting !== false;
  if (!ip && !deviceId) return;
  visitorLogsState.busyKey = `ignore:${mode}:${deviceId || ip}`;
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
      body: JSON.stringify({ ip, deviceId, mode, action: 'add', deleteExisting }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Ignore rule failed (${res.status})`);
    }
    await fetchVisitorLogs();
    if (data.deleteError) {
      visitorLogsState.error = `Rule saved, but removing existing logs failed: ${data.deleteError}`;
    }
  } catch (err) {
    visitorLogsState.error = err.message || 'Failed to save ignore rule.';
  } finally {
    visitorLogsState.busyKey = '';
    renderVisitorLogsModalContent();
  }
}

async function handleIgnoreVisitIp(targetIp, deleteExisting = true) {
  const ip = String(targetIp || '').trim();
  const mode = ip === '__SELF__'
    ? (visitorLogsState.yourIpv6Prefix ? 'ipv6-prefix' : 'ip')
    : (getClientIpv6Prefix64(ip) ? 'ipv6-prefix' : 'ip');
  return handleIgnoreVisitRule({ ip, mode, deleteExisting });
}

async function handleUnignoreVisitRule(rawRule) {
  const rule = String(rawRule || '').trim();
  if (!rule) return;
  visitorLogsState.busyKey = `unignore:${rule}`;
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
      body: JSON.stringify({ rule, ip: rule, action: 'remove', deleteExisting: false }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Remove ignore rule failed (${res.status})`);
    }
    visitorLogsState.ignoredIps = Array.isArray(data.ignoredIps)
      ? data.ignoredIps
      : visitorLogsState.ignoredIps.filter(item => item !== rule);
  } catch (err) {
    visitorLogsState.error = err.message || 'Failed to remove ignore rule.';
  } finally {
    visitorLogsState.busyKey = '';
    renderVisitorLogsModalContent();
  }
}

async function handleDeleteVisitLogById(rawId) {
  const id = String(rawId || '').trim();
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
    recomputeVisitorTodayStats();
  } catch (err) {
    visitorLogsState.error = err.message || 'Failed to delete log entry.';
  } finally {
    visitorLogsState.busyKey = '';
    renderVisitorLogsModalContent();
  }
}

async function handleDeleteVisitorGroup(rawDeviceId, rawIp, sessionCount = 1) {
  const deviceId = String(rawDeviceId || '').trim();
  const ip = String(rawIp || '').trim();
  if (!deviceId && !ip) return;
  if (sessionCount > 1 && typeof confirm === 'function') {
    if (!confirm(`Delete all ${sessionCount} sessions for this visitor?`)) return;
  }
  const param = deviceId
    ? `device_id=${encodeURIComponent(deviceId)}`
    : `ip=${encodeURIComponent(ip)}`;
  visitorLogsState.busyKey = `delgrp:${deviceId || ip}`;
  visitorLogsState.error = '';
  renderVisitorLogsModalContent();
  try {
    const token = await getAuthorAccessTokenOrThrow();
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/visit-logs?${param}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Delete failed (${res.status})`);
    }
    visitorLogsState.logs = visitorLogsState.logs.filter(row => {
      if (deviceId) return getVisitRowDeviceId(row) !== deviceId;
      return !isVisitMatchedByRule(row && row.ip, '', ip);
    });
    recomputeVisitorTodayStats();
  } catch (err) {
    visitorLogsState.error = err.message || 'Failed to delete visitor sessions.';
  } finally {
    visitorLogsState.busyKey = '';
    renderVisitorLogsModalContent();
  }
}

function startEditVisitorNoteByTarget(scope, key, existingDraft = '') {
  const cleanScope = scope === 'device' ? 'device' : 'ip';
  const cleanKey = String(key || '').trim();
  if (!cleanKey) return;
  visitorLogsState.editingNoteTarget = {
    scope: cleanScope,
    key: cleanKey,
    draft: String(existingDraft || ''),
  };
  renderVisitorLogsModalContent();
  setTimeout(() => {
    const inp = document.getElementById('visitor-note-inline-input');
    if (inp) {
      inp.focus();
      inp.select();
    }
  }, 20);
}

function cancelEditVisitorNote() {
  visitorLogsState.editingNoteTarget = null;
  renderVisitorLogsModalContent();
}

async function saveVisitorNoteInline() {
  const target = visitorLogsState.editingNoteTarget;
  if (!target) return;
  const inp = document.getElementById('visitor-note-inline-input');
  const noteText = inp ? String(inp.value || '').trim().slice(0, 48) : '';
  visitorLogsState.busyKey = `note:${target.scope}:${target.key}`;
  visitorLogsState.error = '';
  renderVisitorLogsModalContent();
  try {
    const token = await getAuthorAccessTokenOrThrow();
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/visit-logs/note-visitor`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        scope: target.scope,
        key: target.key,
        note: noteText,
      }),
    });
    if (res.status === 404) {
      throw new Error('Please deploy the updated worker.js to Cloudflare to save cloud-synced visitor notes.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Failed to save note (${res.status})`);
    }
    if (data.visitorNotes && typeof data.visitorNotes === 'object') {
      visitorLogsState.visitorNotes = {
        byDevice: data.visitorNotes.byDevice || {},
        byIp: data.visitorNotes.byIp || {},
      };
    }
    visitorLogsState.editingNoteTarget = null;
  } catch (err) {
    visitorLogsState.error = err.message || 'Unable to save visitor note.';
  } finally {
    visitorLogsState.busyKey = '';
    renderVisitorLogsModalContent();
  }
}

async function handleClearAllVisitLogs() {
  if (typeof confirm === 'function' && !confirm('Clear all visitor history? (Ignored IPs and visitor notes will be kept.)')) {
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
  const activeRegionFilter = visitorLogsState.selectedMapRegionKey || '';
  const viewMode = visitorLogsState.viewMode === 'visitors' ? 'visitors' : 'sessions';

  // Map each anonymous device_id -> unique IPs seen so multi-IP acquaintances stand out
  const deviceIpSetMap = new Map();
  const uniqueVisitorKeysAll = new Set();
  visitorLogsState.logs.forEach(row => {
    const did = getVisitRowDeviceId(row);
    const ip = String((row && row.ip) || '').trim();
    const gKey = did ? `d:${did}` : `ip:${getClientIpv6Prefix64(ip) || ip}`;
    uniqueVisitorKeysAll.add(gKey);
    if (!did || !ip) return;
    if (!deviceIpSetMap.has(did)) deviceIpSetMap.set(did, new Set());
    deviceIpSetMap.get(did).add(ip);
  });

  const filteredEntries = [];
  visitorLogsState.logs.forEach((row) => {
    const regionKey = getVisitRegionKey(row);
    if (activeRegionFilter && regionKey !== activeRegionFilter) return;
    const noteInfo = getVisitRowNoteInfo(row);
    const deviceId = getVisitRowDeviceId(row);
    const haystack = [
      noteInfo && noteInfo.text,
      deviceId,
      row && row.ip,
      row && row.country,
      row && row.city,
      row && row.region,
      row && row.device,
      row && row.referrer,
      row && row.path_trail,
    ].map(v => String(v || '').toLowerCase()).join(' ');
    if (!q || haystack.includes(q)) {
      filteredEntries.push(row);
    }
  });

  const yourIp = visitorLogsState.yourIp || '';
  const yourIpv6Prefix = visitorLogsState.yourIpv6Prefix || getClientIpv6Prefix64(yourIp);
  const isSelfIgnored = Boolean(yourIp && isVisitMatchedByAnyRule(yourIp, '', visitorLogsState.ignoredIps));
  const ignoredCount = visitorLogsState.ignoredIps.length;

  const ignoreChipsHtml = ignoredCount > 0
    ? visitorLogsState.ignoredIps.map((rule) => {
        const isDeviceRule = String(rule).startsWith('device:');
        const isPrefixRule = !isDeviceRule && /\/64$/i.test(String(rule));
        const kindTag = isDeviceRule
          ? `<span class="visit-rule-kind">Device</span>`
          : (isPrefixRule ? `<span class="visit-rule-kind">IPv6 /64</span>` : '');
        const displayLabel = isDeviceRule ? `#${String(rule).slice(7, 13)}` : String(rule);
        const safeRuleAttr = escapeJsSingleAttr(rule);
        return `
          <span class="visit-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-mono-code text-[10px]" title="${escapeHtmlSafely(rule)}">
            ${kindTag}
            <span>${escapeHtmlSafely(displayLabel)}</span>
            <button
              type="button"
              onclick="handleUnignoreVisitRule('${safeRuleAttr}')"
              ${isBusy ? 'disabled' : ''}
              title="Remove ignore rule"
              class="opacity-65 hover:opacity-100 cursor-pointer"
            >✕</button>
          </span>
        `;
      }).join('')
    : `<span class="font-mono-code text-[10px] text-white/40">No ignored rules</span>`;

  const errorBanner = visitorLogsState.error
    ? `<div class="visit-error-banner font-mono-code text-[11px]">${escapeHtmlSafely(visitorLogsState.error)}</div>`
    : '';

  const regionFilterChipHtml = activeRegionFilter
    ? `<button type="button" onclick="selectVisitorMapRegion('${escapeJsSingleAttr(activeRegionFilter)}')" class="visit-region-filter-chip">
         <span>Region: ${escapeHtmlSafely(activeRegionFilter)}</span>
         <span aria-hidden="true">✕</span>
       </button>`
    : '';

  const buildInlineNoteEditor = () => `
    <div class="visit-note-editor">
      <span class="visit-note-scope">${visitorLogsState.editingNoteTarget.scope === 'device' ? 'Device ID' : 'IP'}</span>
      <input
        id="visitor-note-inline-input"
        type="text"
        maxlength="48"
        value="${escapeHtmlSafely(visitorLogsState.editingNoteTarget.draft)}"
        placeholder="e.g. Alex · MacBook (blank to remove)"
        onkeydown="if(event.key==='Enter'){event.preventDefault();saveVisitorNoteInline();}else if(event.key==='Escape'){event.preventDefault();cancelEditVisitorNote();}"
        class="visit-note-input"
      />
      <button type="button" onclick="saveVisitorNoteInline()" ${isBusy ? 'disabled' : ''} class="visit-note-save-btn">Save</button>
      <button type="button" onclick="cancelEditVisitorNote()" class="visit-note-cancel-btn">Cancel</button>
    </div>
  `;

  let listHtml = '';
  if (visitorLogsState.isLoading && visitorLogsState.logs.length === 0) {
    listHtml = `<div class="py-10 text-center font-mono-code text-xs text-white/45">Loading recent visitor radar...</div>`;
  } else if (filteredEntries.length === 0) {
    listHtml = `<div class="py-10 text-center font-mono-code text-xs text-white/45">${q || activeRegionFilter ? 'No matching visitor records.' : 'No visitor sessions recorded yet.'}</div>`;
  } else if (viewMode === 'visitors') {
    const groupsMap = new Map();
    filteredEntries.forEach(row => {
      const deviceId = getVisitRowDeviceId(row);
      const ip = String((row && row.ip) || '').trim();
      const ipPrefix = getClientIpv6Prefix64(ip);
      const groupKey = deviceId ? `d:${deviceId}` : `ip:${ipPrefix || ip || 'unknown'}`;
      const ts = Date.parse((row && row.last_seen_at) || '') || 0;
      const hits = Math.max(1, Number((row && row.hit_count) || 1));
      let g = groupsMap.get(groupKey);
      if (!g) {
        g = {
          groupKey,
          deviceId,
          primaryIp: ip || 'Unknown',
          ipPrefix,
          ips: new Set(),
          sessions: 0,
          totalHits: 0,
          latestTs: 0,
          latestRow: row,
          trails: [],
          devices: new Set(),
          referrers: new Set(),
          noteInfo: null,
          isAdminNet: '',
        };
        groupsMap.set(groupKey, g);
      }
      if (ip) g.ips.add(ip);
      g.sessions += 1;
      g.totalHits += hits;
      if (ts >= g.latestTs) {
        g.latestTs = ts;
        g.latestRow = row;
        if (ip) g.primaryIp = ip;
      }
      const adminMatch = isRowFromAdminNetwork(ip);
      if (adminMatch === 'exact' || (adminMatch === 'prefix' && !g.isAdminNet)) {
        g.isAdminNet = adminMatch;
      }
      if (!g.noteInfo) {
        const ni = getVisitRowNoteInfo(row);
        if (ni) g.noteInfo = ni;
      }
      if (row && row.device) g.devices.add(String(row.device));
      if (row && row.referrer && row.referrer !== 'Direct') g.referrers.add(String(row.referrer));
      String((row && row.path_trail) || '').split(' → ').map(s => s.trim()).filter(Boolean).forEach(part => {
        if (part !== '…' && !g.trails.includes(part) && g.trails.length < 4) {
          g.trails.push(part);
        }
      });
    });

    const groups = Array.from(groupsMap.values()).sort((a, b) => b.latestTs - a.latestTs);
    listHtml = groups.map(g => {
      const noteScope = g.deviceId ? 'device' : 'ip';
      const noteKey = g.deviceId || g.primaryIp;
      const isEditingThis = Boolean(
        visitorLogsState.editingNoteTarget &&
        visitorLogsState.editingNoteTarget.scope === noteScope &&
        visitorLogsState.editingNoteTarget.key === noteKey
      );
      const isIgnored = isVisitMatchedByAnyRule(g.primaryIp, g.deviceId, visitorLogsState.ignoredIps);
      const ipCount = g.ips.size;
      const geoText = buildVisitGeoLabel(g.latestRow);
      const seenTime = formatVisitBeijingTime(g.latestRow && g.latestRow.last_seen_at);
      const trailText = g.trails.length > 0 ? g.trails.join(' · ') : 'Site';
      const deviceSummary = Array.from(g.devices).slice(0, 2).join(', ') || 'Unknown';
      const refSummary = g.referrers.size > 0 ? Array.from(g.referrers).slice(0, 2).join(', ') : 'Direct';
      const deleteTargetIp = g.ipPrefix || g.primaryIp;
      const selfBadge = g.isAdminNet
        ? `<span class="visit-self-badge">${g.isAdminNet === 'exact' ? 'You' : 'Your Network'}</span>`
        : '';
      const ignoreBtnHtml = isIgnored
        ? `<span class="font-mono-code text-[10px] px-2 py-0.5 rounded-full border border-white/10 text-white/45">Ignored</span>`
        : (g.deviceId
            ? `<button
                type="button"
                onclick="handleIgnoreVisitRule({ deviceId: '${escapeJsSingleAttr(g.deviceId)}', mode: 'device', deleteExisting: true })"
                ${isBusy ? 'disabled' : ''}
                title="Ignore this browser device across IP changes and remove its logs"
                class="visit-note-btn"
              >Ignore Device</button>`
            : `<button
                type="button"
                onclick="handleIgnoreVisitRule({ ip: '${escapeJsSingleAttr(deleteTargetIp)}', mode: '${g.ipPrefix ? 'ipv6-prefix' : 'ip'}', deleteExisting: true })"
                ${isBusy ? 'disabled' : ''}
                title="${g.ipPrefix ? 'Ignore this IPv6 /64 network and remove matching logs' : 'Ignore this IP and remove its logs'}"
                class="visit-note-btn"
              >${g.ipPrefix ? 'Ignore /64' : 'Ignore IP'}</button>`
          );

      return `
        <article class="visit-log-row rounded-2xl p-3.5 space-y-2 transition">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2 min-w-0">
              ${g.noteInfo ? `<span class="visit-alias-badge" title="${g.noteInfo.scope === 'device' ? 'Bound to anonymous browser device ID' : 'Bound to IP address'}">${escapeHtmlSafely(g.noteInfo.text)}</span>` : ''}
              ${selfBadge}
              <span class="visit-ip-badge px-2.5 py-0.5 rounded-full font-mono-code text-[11px] font-medium">${escapeHtmlSafely(g.primaryIp)}</span>
              ${ipCount > 1 ? `<span class="visit-multi-ip-badge" title="${escapeHtmlSafely(Array.from(g.ips).join(', '))}">+${ipCount - 1} IP${ipCount - 1 === 1 ? '' : 's'}</span>` : ''}
              <span class="visit-sessions-badge">${g.sessions} session${g.sessions === 1 ? '' : 's'} · ${g.totalHits} hit${g.totalHits === 1 ? '' : 's'}</span>
              <span class="font-mono-code text-[11px] text-white/75">${escapeHtmlSafely(geoText)}</span>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <span class="font-mono-code text-[10px] text-white/45 mr-0.5">${escapeHtmlSafely(seenTime)}</span>
              <button
                type="button"
                onclick="startEditVisitorNoteByTarget('${noteScope}', '${escapeJsSingleAttr(noteKey)}', '${escapeJsSingleAttr(g.noteInfo ? g.noteInfo.text : '')}')"
                ${isBusy ? 'disabled' : ''}
                class="visit-note-btn"
              >${g.noteInfo ? 'Edit' : 'Note'}</button>
              ${ignoreBtnHtml}
              <button
                type="button"
                onclick="handleDeleteVisitorGroup('${escapeJsSingleAttr(g.deviceId)}', '${escapeJsSingleAttr(g.deviceId ? '' : deleteTargetIp)}', ${g.sessions})"
                ${isBusy ? 'disabled' : ''}
                title="Delete all sessions for this visitor"
                class="visit-clear-btn px-1.5 py-0.5 rounded-full border border-white/10 font-mono-code text-[10px] text-white/45 transition cursor-pointer"
              >✕</button>
            </div>
          </div>
          ${isEditingThis ? buildInlineNoteEditor() : ''}
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div class="visit-trail-text font-mono-code text-[11px] text-[#e4d4a7]">${escapeHtmlSafely(trailText)}</div>
            <div class="flex flex-wrap items-center gap-2 font-mono-code text-[10px] text-white/50 shrink-0">
              ${g.deviceId ? `<span class="opacity-65" title="Anonymous device ID">#${escapeHtmlSafely(g.deviceId.slice(0, 6))}</span><span>·</span>` : ''}
              <span>${escapeHtmlSafely(deviceSummary)}</span>
              <span>·</span>
              <span>From: ${escapeHtmlSafely(refSummary)}</span>
            </div>
          </div>
        </article>
      `;
    }).join('');
  } else {
    listHtml = filteredEntries.map((row) => {
      const rowId = String((row && row.id !== undefined && row.id !== null) ? row.id : '');
      const ipText = String((row && row.ip) || 'Unknown');
      const ipPrefix = getClientIpv6Prefix64(ipText);
      const deviceId = getVisitRowDeviceId(row);
      const noteScope = deviceId ? 'device' : 'ip';
      const noteKey = deviceId || ipText;
      const ipSet = deviceId ? deviceIpSetMap.get(deviceId) : null;
      const multiIpCount = ipSet ? ipSet.size : 0;
      const noteInfo = getVisitRowNoteInfo(row);
      const isEditingThis = Boolean(
        visitorLogsState.editingNoteTarget &&
        visitorLogsState.editingNoteTarget.scope === noteScope &&
        visitorLogsState.editingNoteTarget.key === noteKey
      );
      const isIgnored = isVisitMatchedByAnyRule(ipText, deviceId, visitorLogsState.ignoredIps);
      const adminMatch = isRowFromAdminNetwork(ipText);
      const selfBadge = adminMatch
        ? `<span class="visit-self-badge">${adminMatch === 'exact' ? 'You' : 'Your Network'}</span>`
        : '';
      const geoText = buildVisitGeoLabel(row);
      const deviceText = String((row && row.device) || 'Unknown');
      const refText = String((row && row.referrer) || 'Direct');
      const trailText = String((row && row.path_trail) || 'Site');
      const hitCount = Math.max(1, Number((row && row.hit_count) || 1));
      const seenTime = formatVisitBeijingTime(row && row.last_seen_at);

      return `
        <article class="visit-log-row rounded-2xl p-3.5 space-y-2 transition">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2 min-w-0">
              ${noteInfo ? `<span class="visit-alias-badge" title="${noteInfo.scope === 'device' ? 'Bound to anonymous browser device ID' : 'Bound to IP address'}">${escapeHtmlSafely(noteInfo.text)}</span>` : ''}
              ${selfBadge}
              <span class="visit-ip-badge px-2.5 py-0.5 rounded-full font-mono-code text-[11px] font-medium">${escapeHtmlSafely(ipText)}</span>
              ${multiIpCount > 1 ? `<span class="visit-multi-ip-badge" title="Same browser seen across ${multiIpCount} IPs">${multiIpCount} IPs</span>` : ''}
              <span class="font-mono-code text-[11px] text-white/75">${escapeHtmlSafely(geoText)}</span>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <span class="font-mono-code text-[10px] text-white/45 mr-0.5">${escapeHtmlSafely(seenTime)}</span>
              <button
                type="button"
                onclick="startEditVisitorNoteByTarget('${noteScope}', '${escapeJsSingleAttr(noteKey)}', '${escapeJsSingleAttr(noteInfo ? noteInfo.text : '')}')"
                ${isBusy ? 'disabled' : ''}
                title="${deviceId ? 'Add private note linked to this browser device' : 'Add private note linked to this IP'}"
                class="visit-note-btn"
              >${noteInfo ? 'Edit' : 'Note'}</button>
              ${isIgnored
                ? `<span class="font-mono-code text-[10px] px-2 py-0.5 rounded-full border border-white/10 text-white/45">Ignored</span>`
                : `<button
                    type="button"
                    onclick="handleIgnoreVisitRule({ ip: '${escapeJsSingleAttr(ipPrefix || ipText)}', mode: '${ipPrefix ? 'ipv6-prefix' : 'ip'}', deleteExisting: true })"
                    ${isBusy ? 'disabled' : ''}
                    title="${ipPrefix ? 'Ignore this IPv6 /64 prefix and remove matching records' : 'Ignore and remove records for this IP'}"
                    class="visit-note-btn"
                  >${ipPrefix ? 'Ignore /64' : 'Ignore'}</button>`
              }
              <button
                type="button"
                onclick="handleDeleteVisitLogById('${escapeJsSingleAttr(rowId)}')"
                ${isBusy ? 'disabled' : ''}
                title="Delete this entry"
                class="visit-clear-btn px-1.5 py-0.5 rounded-full border border-white/10 font-mono-code text-[10px] text-white/45 transition cursor-pointer"
              >✕</button>
            </div>
          </div>
          ${isEditingThis ? buildInlineNoteEditor() : ''}
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div class="visit-trail-text font-mono-code text-[11px] text-[#e4d4a7]">${escapeHtmlSafely(trailText)}</div>
            <div class="flex flex-wrap items-center gap-2 font-mono-code text-[10px] text-white/50 shrink-0">
              ${deviceId ? `<span class="opacity-65" title="Anonymous device ID">#${escapeHtmlSafely(deviceId.slice(0, 6))}</span><span>·</span>` : ''}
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

    <!-- Compact Summary Strip -->
    <div class="visit-summary-grid">
      <div class="visit-stat-card rounded-2xl px-3.5 py-2.5">
        <p class="font-mono-code text-[9.5px] uppercase tracking-[0.14em] text-white/45">TODAY (UTC+8)</p>
        <p class="mt-0.5 font-serif-editorial text-2xl text-[#f3f1ec] leading-tight">${visitorLogsState.todayVisits} <span class="font-mono-code text-[11px] text-white/50">/ ${visitorLogsState.todayUniqueIps} IPs</span></p>
      </div>
      <div class="visit-stat-card rounded-2xl px-3.5 py-2.5">
        <p class="font-mono-code text-[9.5px] uppercase tracking-[0.14em] text-white/45">LOADED SESSIONS</p>
        <p class="mt-0.5 font-serif-editorial text-2xl text-[#f3f1ec] leading-tight">${visitorLogsState.logs.length} <span class="font-mono-code text-[11px] text-white/45">/ ${uniqueVisitorKeysAll.size} visitors</span></p>
      </div>
      <div class="visit-stat-card rounded-2xl px-3.5 py-2.5 flex flex-col justify-between gap-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="font-mono-code text-[9.5px] uppercase tracking-[0.14em] text-white/45">${yourIpv6Prefix ? 'YOUR NETWORK (/64)' : 'YOUR IP'}</span>
          ${isSelfIgnored ? `<span class="font-mono-code text-[10px] text-emerald-400 whitespace-nowrap shrink-0">✓ Ignored</span>` : ''}
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="font-mono-code text-xs text-[#f3f1ec] truncate" title="${escapeHtmlSafely(yourIpv6Prefix || yourIp)}">${escapeHtmlSafely(yourIp || '—')}</span>
          ${yourIp && !isSelfIgnored
            ? `<button
                type="button"
                onclick="handleIgnoreVisitRule({ ip: '__SELF__', mode: '${yourIpv6Prefix ? 'ipv6-prefix' : 'ip'}', deleteExisting: true })"
                ${isBusy ? 'disabled' : ''}
                title="${yourIpv6Prefix ? 'Ignores your IPv6 /64 prefix so incognito windows on the same Wi-Fi are ignored too' : 'Ignores your current IPv4 address'}"
                class="ios-accent-pill-btn px-2.5 py-0.5 rounded-full font-mono-code text-[10px] shrink-0 cursor-pointer"
              >${yourIpv6Prefix ? 'Ignore My /64' : 'Ignore My IP'}</button>`
            : ''
          }
        </div>
      </div>
    </div>

    <!-- Apple Minimalist Solid-Continent World Map (Default Expanded) -->
    ${buildVisitorWorldMapHtml()}

    <!-- Default-Collapsed Ignored Rules Disclosure -->
    <div class="visit-ignore-card rounded-2xl">
      <button type="button" onclick="toggleVisitorIgnoreList()" class="visit-ignore-toggle" aria-expanded="${visitorLogsState.ignoreExpanded ? 'true' : 'false'}">
        <span class="visit-section-title">Ignored Rules</span>
        <span class="visit-section-sub">${ignoredCount}</span>
        <span class="visit-disclosure-cue ml-auto">${visitorLogsState.ignoreExpanded ? 'Hide ▴' : 'Manage ▾'}</span>
      </button>
      ${visitorLogsState.ignoreExpanded ? `<div class="visit-ignore-body">${ignoreChipsHtml}</div>` : ''}
    </div>

    <!-- View Mode, Filter & Actions -->
    <div class="flex flex-wrap items-center gap-2">
      <div class="visit-view-segmented" role="tablist" aria-label="Visitor radar view mode">
        <button type="button" role="tab" aria-selected="${viewMode === 'sessions' ? 'true' : 'false'}" onclick="setVisitorViewMode('sessions')" class="visit-view-seg-btn ${viewMode === 'sessions' ? 'is-active' : ''}">Sessions</button>
        <button type="button" role="tab" aria-selected="${viewMode === 'visitors' ? 'true' : 'false'}" onclick="setVisitorViewMode('visitors')" class="visit-view-seg-btn ${viewMode === 'visitors' ? 'is-active' : ''}">Visitors</button>
      </div>
      ${regionFilterChipHtml}
      <input
        id="visitor-logs-filter-input"
        type="text"
        value="${escapeHtmlSafely(visitorLogsState.filterQuery)}"
        oninput="setVisitorLogsFilter(this.value)"
        placeholder="Search notes, IP, city, device, or trail..."
        class="flex-1 rounded-full bg-black/35 border border-white/15 px-4 py-2 text-xs text-[#f3f1ec] placeholder-white/35 focus:outline-none focus:border-[#0a84ff]"
      />
      <button
        type="button"
        onclick="fetchVisitorLogs()"
        ${isBusy ? 'disabled' : ''}
        class="px-3.5 py-2 rounded-full border border-white/15 hover:border-[#0a84ff]/60 font-mono-code text-[11px] text-white/80 hover:text-[#0a84ff] transition cursor-pointer"
      >${visitorLogsState.isLoading ? 'Refreshing...' : '↻ Refresh'}</button>
      <button
        type="button"
        onclick="handleClearAllVisitLogs()"
        ${isBusy || visitorLogsState.logs.length === 0 ? 'disabled' : ''}
        class="visit-clear-btn px-3.5 py-2 rounded-full border border-white/15 font-mono-code text-[11px] text-white/55 transition cursor-pointer"
      >Clear All</button>
    </div>

    <!-- Session / Visitor Rows -->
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

/**
 * Pure-JS ZIP reader that extracts all .json entries (supports STORE=0 & DEFLATE=8 via DecompressionStream).
 */
async function extractZipJsonEntries(arrayBuffer) {
  const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8');

  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP file (End of Central Directory not found).');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const result = {};

  for (let i = 0; i < totalEntries; i++) {
    if (cdOffset + 46 > bytes.length || view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localOffset = view.getUint32(cdOffset + 42, true);
    const entryName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    const lowerName = entryName.toLowerCase();
    if (!lowerName.endsWith('.json') || lowerName.startsWith('__macosx/') || entryName.endsWith('/')) {
      continue;
    }
    if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
      continue;
    }
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    let text = '';
    if (method === 0) {
      text = decoder.decode(rawSlice);
    } else if (method === 8) {
      if (typeof DecompressionStream !== 'function') {
        throw new Error('This browser cannot decompress deflated ZIP files — please extract the .json file first.');
      }
      const ds = new DecompressionStream('deflate-raw');
      const stream = new Blob([rawSlice]).stream().pipeThrough(ds);
      const decompBuf = await new Response(stream).arrayBuffer();
      text = decoder.decode(new Uint8Array(decompBuf));
    } else {
      continue;
    }

    try {
      result[lowerName] = JSON.parse(text);
    } catch (_parseErr) {
      console.warn('Skipping malformed JSON in ZIP:', entryName);
    }
  }
  return result;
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
