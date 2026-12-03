/* ==========================================================================
   B2 SECRET DESK STUDIO — ISOLATED DARK OBSIDIAN & B2 MOMENTS HOST
   Shares exact css/styles.css, js/work.js, js/moment.js via CABIN_SPACE_ADAPTER
   with strict data/storage/media/route isolation from main blog & B1.
   ========================================================================== */

const SUPABASE_DIRECT_URL = 'https://vgyjjxdbykyopmoilaxg.supabase.co';
const PUBLIC_MEDIA_BASE = 'https://media.studyenglishwith.me';

const _b2DeskParams = new URLSearchParams(window.location.search);
let _b2ActiveTab = _b2DeskParams.get('tab') === 'moments' ? 'moments' : 'notes';

function _readStoredHandoff() {
  try {
    const raw = sessionStorage.getItem('rudy_cabin_b2_handoff_v1');
    return raw ? JSON.parse(raw) : null;
  } catch (_e) {
    return null;
  }
}

let _b2Handoff = _readStoredHandoff() || {
  apiBase: _b2DeskParams.get('api') || 'https://upload.studyenglishwith.me',
  assetsBase: _b2DeskParams.get('assets') || '',
  passcode: '',
  sessionToken: '',
  authToken: '',
  isAuthor: false,
  canEnterB2: false,
  role: '',
  identityLabel: 'B2 Co-Author'
};

if (_b2DeskParams.get('api')) {
  _b2Handoff.apiBase = _b2DeskParams.get('api');
}

var R2_UPLOAD_ENDPOINT = _b2Handoff.apiBase || 'https://upload.studyenglishwith.me';
var isAuthorAuthenticated = false;
var currentView = 'chapter';
var activeBookId = _b2ActiveTab === 'moments' ? 'moment' : 'work';

let _b2MediaToken = '';
let _b2HasBootedData = false;

window.CABIN_SPACE_ADAPTER = {
  scope: 'b2',
  get apiBase() {
    return (_b2Handoff && _b2Handoff.apiBase) || R2_UPLOAD_ENDPOINT;
  },
  getMediaToken() {
    return _b2MediaToken;
  },
  setMediaToken(tok) {
    if (tok && typeof tok === 'string') {
      _b2MediaToken = tok;
    }
  },
  resolveMediaUrl(rawUrl) {
    const u = String(rawUrl || '').trim();
    if (!u) return '';
    const base = this.apiBase;
    if (u.startsWith('/b2/media/')) {
      const full = `${base}${u}`;
      if (!_b2MediaToken || full.includes('b2t=')) return full;
      return `${full}${full.includes('?') ? '&' : '?'}b2t=${encodeURIComponent(_b2MediaToken)}`;
    }
    const b2Idx = u.indexOf('/b2/media/');
    if (b2Idx > 0) {
      if (!_b2MediaToken || u.includes('b2t=')) return u;
      return `${u}${u.includes('?') ? '&' : '?'}b2t=${encodeURIComponent(_b2MediaToken)}`;
    }
    return u;
  },
  async getAuthHeaders() {
    const headers = {};
    if (_b2Handoff) {
      if (_b2Handoff.authToken) headers['Authorization'] = `Bearer ${_b2Handoff.authToken}`;
      if (_b2Handoff.sessionToken) headers['X-Cabin-Token'] = _b2Handoff.sessionToken;
      if (_b2Handoff.passcode) headers['X-Cabin-Key'] = _b2Handoff.passcode;
    }
    return headers;
  },
  notes: {
    get endpoint() {
      return `${window.CABIN_SPACE_ADAPTER.apiBase}/b2/notes`;
    },
    get uploadEndpoint() {
      return `${window.CABIN_SPACE_ADAPTER.apiBase}/b2/media-upload`;
    },
    get canEdit() {
      return Boolean(_b2Handoff && (_b2Handoff.isAuthor || _b2Handoff.canEnterB2));
    },
    forceTheme: 'dark',
    storagePrefix: 'rudy_b2_ws_',
    defaultNoteTitle: 'B2 秘密小阁',
    defaultNoteContent: '# B2 秘密小阁 · Nightly Desk\n\n这里是只属于我们的私密笔记本，与主页博客、B1 地下室完全物理隔离。\n\n- 左侧点击 `+` 新建或整理文件夹与日记\n- 支持双向链接 `[[笔记名]]` 与图片 / PDF 附件\n- 切换到顶部 **Moments 瞬刻** 可一起记录图文心情'
  },
  moments: {
    get endpoint() {
      return `${window.CABIN_SPACE_ADAPTER.apiBase}/b2/moments`;
    },
    get likeEndpoint() {
      return `${window.CABIN_SPACE_ADAPTER.apiBase}/b2/moments/like`;
    },
    get commentEndpoint() {
      return `${window.CABIN_SPACE_ADAPTER.apiBase}/b2/moments/comment`;
    },
    get uploadEndpoint() {
      return `${window.CABIN_SPACE_ADAPTER.apiBase}/b2/media-upload`;
    },
    get canWrite() {
      return Boolean(_b2Handoff && (_b2Handoff.isAuthor || _b2Handoff.canEnterB2));
    },
    draftKey: 'rudy_b2_moment_composer_draft_v1',
    allowLinkTrack: false,
    headerTitle: 'B2 Private Moments',
    headerSubtitle: '属于 B2 秘密楼层的私密瞬刻 — 与主站及 B1 完全隔离',
    defaultTag: '#B2Night'
  }
};

/* ---- Shared Security & Media Host Helpers (mirroring js/core.js) ---- */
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
  if (
    /^https?:\/\/[^\s"'<>]+$/i.test(u) ||
    /^\.\/[^\s"'<>]+$/i.test(u) ||
    /^\/b2\/media\/[^\s"'<>]+$/i.test(u)
  ) {
    return u;
  }
  return fallback;
}

function sanitizeHexColor(rawColor, fallback = '#e4d4a7') {
  const c = String(rawColor || '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : fallback;
}

function getInlineSvgFallbackDataUri(label = 'B2') {
  const safeText = String(label || 'B2').replace(/[<>&"']/g, '').slice(0, 8);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#141821"/><text x="60" y="68" text-anchor="middle" fill="#e4d4a7" font-family="Georgia, serif" font-size="30">${safeText}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function optimizeMediaUrl(url) {
  return url;
}

function isVideoMediaUrl(url, explicitType = '') {
  if (explicitType === 'video') return true;
  if (!url || typeof url !== 'string') return false;
  const cleanUrl = url.split('?')[0].toLowerCase();
  return /\.(mp4|webm|mov|m4v|ogg)$/.test(cleanUrl);
}

function extractR2KeyFromMediaUrl(_url) {
  return '';
}

function compressImageFileForSpeed(file, maxDim = 1600, quality = 0.84) {
  return new Promise((resolve) => {
    if (!file || !file.type || !file.type.startsWith('image/') || file.type === 'image/gif') {
      resolve(file);
      return;
    }
    if (file.size < 160 * 1024) {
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
        canvas.toBlob((blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const base = (file.name || 'photo').replace(/\.[^/.]+$/, '');
          resolve(new File([blob], `${base}.jpg`, { type: 'image/jpeg' }));
        }, 'image/jpeg', quality);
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

/* ---- Chapter / Shell Shims expected by work.js & moment.js ---- */
function ensureSupabaseClient() { return null; }
function syncButterflyToCloseButton() {}
function syncRouteHash() {}
function updateDocumentTitle() {}
function syncFolioDockRail() {}
function refreshMomentLinkedNoteSlots() {}
function getSavedCabinFriendSession() { return null; }
function clearSavedCabinFriendSession() {}
function getSavedAuthorSessionToken() { return (_b2Handoff && _b2Handoff.authToken) || ''; }

function renderChapterContent(bookId) {
  if (bookId === 'moment') {
    const container = document.getElementById('b2-moments-root');
    if (container && typeof buildMomentsFeedHtml === 'function') {
      container.innerHTML = buildMomentsFeedHtml();
    }
  } else if (bookId === 'work') {
    if (typeof wsRenderWorkspace === 'function') {
      wsRenderWorkspace();
    }
  }
}

function switchChapterDirectly(bookId) {
  switchB2DeskTab(bookId === 'moment' ? 'moments' : 'notes');
}

function openImageLightboxFromEl(imgEl, defaultCaption = '') {
  if (!imgEl) return;
  const src = imgEl.getAttribute('data-lightbox-src') || imgEl.getAttribute('src') || '';
  if (!src) return;
  const modal = document.getElementById('b2-lightbox-modal');
  const lbImg = document.getElementById('b2-lb-img');
  const lbCap = document.getElementById('b2-lb-caption');
  if (!modal || !lbImg) return;
  lbImg.src = src;
  if (lbCap) {
    lbCap.textContent = defaultCaption || imgEl.getAttribute('alt') || '';
  }
  modal.classList.add('is-open');
}

function closeB2Lightbox() {
  const modal = document.getElementById('b2-lightbox-modal');
  const lbImg = document.getElementById('b2-lb-img');
  if (modal) modal.classList.remove('is-open');
  if (lbImg) lbImg.src = '';
}

function switchB2DeskTab(tab) {
  const next = tab === 'moments' ? 'moments' : 'notes';
  _b2ActiveTab = next;
  activeBookId = next === 'moments' ? 'moment' : 'work';

  const notesPane = document.getElementById('b2-notes-pane');
  const momentsPane = document.getElementById('b2-moments-pane');
  const notesBtn = document.getElementById('b2-tab-notes');
  const momentsBtn = document.getElementById('b2-tab-moments');

  if (notesPane) notesPane.classList.toggle('hidden', next !== 'notes');
  if (momentsPane) momentsPane.classList.toggle('hidden', next !== 'moments');
  if (notesBtn) {
    notesBtn.classList.toggle('is-active', next === 'notes');
    notesBtn.setAttribute('aria-selected', next === 'notes' ? 'true' : 'false');
  }
  if (momentsBtn) {
    momentsBtn.classList.toggle('is-active', next === 'moments');
    momentsBtn.setAttribute('aria-selected', next === 'moments' ? 'true' : 'false');
  }

  if (next === 'moments') {
    renderChapterContent('moment');
  } else if (typeof wsRenderWorkspace === 'function') {
    wsRenderWorkspace();
  }
}

function closeB2Desk() {
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: 'cabin-b2-desk-close' }, '*');
  }
}

function syncIdentityBadge() {
  const badge = document.getElementById('b2-identity-badge');
  if (!badge || !_b2Handoff) return;
  const roleTag = _b2Handoff.isAuthor ? '🛡 Rudy' : '♥ ' + (_b2Handoff.identityLabel || 'Jun');
  badge.textContent = `${roleTag} · B2 Co-Author`;
}

async function bootB2DeskData() {
  if (_b2HasBootedData) return;
  if (!_b2Handoff || (!_b2Handoff.isAuthor && !_b2Handoff.canEnterB2 && !_b2Handoff.sessionToken && !_b2Handoff.passcode && !_b2Handoff.authToken)) {
    return;
  }
  _b2HasBootedData = true;
  R2_UPLOAD_ENDPOINT = _b2Handoff.apiBase || R2_UPLOAD_ENDPOINT;
  syncIdentityBadge();

  if (typeof initWorkStudyWorkspace === 'function') {
    initWorkStudyWorkspace();
  }
  if (typeof fetchLiveMoments === 'function') {
    await fetchLiveMoments().catch(() => {});
  }
  switchB2DeskTab(_b2ActiveTab);
}

window.addEventListener('message', (e) => {
  if (!e || !e.data || e.data.type !== 'cabin-b2-desk-auth') return;
  _b2Handoff = { ..._b2Handoff, ...e.data };
  try {
    sessionStorage.setItem('rudy_cabin_b2_handoff_v1', JSON.stringify(_b2Handoff));
  } catch (_err) {}
  R2_UPLOAD_ENDPOINT = _b2Handoff.apiBase || R2_UPLOAD_ENDPOINT;
  syncIdentityBadge();
  if (!_b2HasBootedData) {
    bootB2DeskData();
  } else {
    if (typeof wsFetchVaultFromR2 === 'function') wsFetchVaultFromR2().catch(() => {});
    if (typeof fetchLiveMoments === 'function') fetchLiveMoments().catch(() => {});
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const lb = document.getElementById('b2-lightbox-modal');
    if (lb && lb.classList.contains('is-open')) {
      closeB2Lightbox();
      return;
    }
    if ((typeof wsGraphOpen !== 'undefined' && wsGraphOpen) || (typeof wsIsFullscreen !== 'undefined' && wsIsFullscreen)) {
      return;
    }
    closeB2Desk();
  }
});

document.addEventListener('DOMContentLoaded', () => {
  switchB2DeskTab(_b2ActiveTab);
  syncIdentityBadge();
  if (_b2Handoff && (_b2Handoff.isAuthor || _b2Handoff.canEnterB2 || _b2Handoff.authToken || _b2Handoff.sessionToken || _b2Handoff.passcode)) {
    bootB2DeskData();
  }
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: 'cabin-b2-desk-ready' }, '*');
  }
});
