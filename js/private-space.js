/* ==========================================================================
   TRULY PRIVATE FRIENDS CIRCLE (LAZY-LOADED)
   Zero bytes loaded on main site startup; all photos/videos gated via
   private GitHub + Worker HMAC token proxy; music stored on R2 random keys.
   ========================================================================== */

let psOverlayOpen = false;
let psRole = 'friend';   // 'friend' | 'admin'
let psAuthorName = 'Guest';
let psMemberId = '';
let psToken = '';
let psTab = 'moment';    // 'moment' | 'art' | 'work'
let psVault = { moments: [], tracks: [], notes: { folders: [], notes: [] } };
let psMeta = {};
let psSelectedNoteId = '';
let psEditingNoteMode = false;
let psReplyDrafts = {};
let psReplyTargets = {};
let psComposerFiles = [];
let psComposerStatus = '';
let psIsSaving = false;
let psShowComposer = false;
let psShowAddTrack = false;
let psActiveAudioId = '';
let psAudioEl = null;
let psIsPlayingAudio = false;
let psAudioCurrentTime = 0;
let psAudioDuration = 0;
let psRulesDismissed = false;

try {
  psRulesDismissed = localStorage.getItem('rudy_ps_rules_dismissed_v1') === '1';
} catch (_e) {}

function psGetHeaders(extra = {}) {
  const h = { ...extra };
  if (psToken) h['X-Private-Token'] = psToken;
  return h;
}

async function psGetAdminOrPrivateHeaders(extra = {}) {
  const h = psGetHeaders(extra);
  if (psRole === 'admin' && typeof ensureSupabaseClient === 'function') {
    try {
      const client = ensureSupabaseClient();
      if (client) {
        const { data } = await client.auth.getSession();
        if (data && data.session && data.session.access_token) {
          h['Authorization'] = `Bearer ${data.session.access_token}`;
        }
      }
    } catch (_e) {}
  }
  return h;
}

function psCanEdit() {
  return psRole === 'admin';
}

function psResolveMediaUrl(rawUri) {
  const s = String(rawUri || '').trim();
  if (!s) return '';
  if (s.startsWith('private-gh://')) {
    const repoPath = s.slice('private-gh://'.length).split('#')[0];
    return `${R2_UPLOAD_ENDPOINT}/private-media?space=friends&path=${encodeURIComponent(repoPath)}&pt=${encodeURIComponent(psToken)}`;
  }
  return typeof sanitizeSafeMediaUrl === 'function' ? sanitizeSafeMediaUrl(s, '') : s;
}

function psParseVideoAndPoster(rawUri) {
  const s = String(rawUri || '').trim();
  const marker = '#poster=';
  const idx = s.indexOf(marker);
  if (idx === -1) {
    return { cleanUrl: psResolveMediaUrl(s), posterUrl: '', rawMain: s };
  }
  const rawMain = s.slice(0, idx);
  let rawPoster = '';
  try { rawPoster = decodeURIComponent(s.slice(idx + marker.length)); } catch (_e) {}
  return {
    cleanUrl: psResolveMediaUrl(rawMain),
    posterUrl: psResolveMediaUrl(rawPoster),
    rawMain
  };
}

function psIsVideoRef(rawUri, mediaType = '') {
  const mainPart = String(rawUri || '').split('#')[0].split('?')[0].toLowerCase();
  if (/\.(mp4|webm|mov|m4v|ogv)$/.test(mainPart)) return true;
  return mediaType === 'video' && !/\.(jpg|jpeg|png|webp|gif|avif)$/.test(mainPart);
}

function psFormatTimeShort(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-US', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  } catch (_e) { return 'RECENT'; }
}

function psFormatAudioClock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function psEnsureOverlayShell() {
  let el = document.getElementById('private-space-overlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'private-space-overlay';
    el.className = 'hidden';
    document.body.appendChild(el);
  }
  return el;
}

async function openPrivateSpacePortal(unlockInfo) {
  if (!unlockInfo || !unlockInfo.token) return;
  psRole = unlockInfo.role === 'admin' ? 'admin' : 'friend';
  psAuthorName = unlockInfo.authorName || (psRole === 'admin' ? 'Rudy' : 'Guest');
  psMemberId = unlockInfo.memberId || (psRole === 'admin' ? 'admin' : '');
  psToken = unlockInfo.token;
  psTab = 'moment';
  psOverlayOpen = true;
  psComposerFiles = [];
  psComposerStatus = '';
  psShowComposer = false;
  psShowAddTrack = false;
  psEditingNoteMode = false;

  const el = psEnsureOverlayShell();
  el.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  if (typeof pushOverlayHistoryMarker === 'function') {
    pushOverlayHistoryMarker('private-space');
  }

  await psLoadAndRenderPortal();
}

async function psLoadAndRenderPortal() {
  const el = psEnsureOverlayShell();
  if (!psOverlayOpen) return;
  el.innerHTML = `
    <div class="ps-accent-strip"></div>
    <div class="ps-shell" style="padding-top: 84px;">
      <div class="ps-card ps-empty-state font-mono-code">Unlocking Friends Circle...</div>
    </div>
  `;
  try {
    await psFetchSpaceVault();
    if (psOverlayOpen) psRenderSpace();
  } catch (err) {
    if (!psOverlayOpen) return;
    el.innerHTML = `
      <div class="ps-accent-strip"></div>
      <div class="ps-shell" style="padding-top: 84px;">
        <div class="ps-card ps-empty-state" style="display:flex;flex-direction:column;align-items:center;gap:12px;">
          <p style="margin:0;font-weight:600;color:var(--ps-text);">Could not load Friends Circle</p>
          <p class="font-mono-code" style="margin:0;font-size:12px;">${escapeHtmlSafely((err && err.message) || 'Network or token error')}</p>
          <div style="display:flex;gap:8px;margin-top:4px;">
            <button type="button" onclick="psLoadAndRenderPortal()" class="ps-btn-primary">Retry</button>
            <button type="button" onclick="closePrivateSpacePortal()" class="ps-btn-ghost">Lock &amp; Exit</button>
          </div>
        </div>
      </div>
    `;
  }
}

function closePrivateSpacePortal(fromPopstate = false) {
  if (psAudioEl) {
    try {
      psAudioEl.pause();
      psAudioEl.removeAttribute('src');
      psAudioEl.load();
    } catch (_e) {}
  }
  psIsPlayingAudio = false;
  psActiveAudioId = '';
  psAudioCurrentTime = 0;
  psAudioDuration = 0;
  psOverlayOpen = false;
  psToken = '';
  psMemberId = '';
  psVault = { moments: [], tracks: [], notes: { folders: [], notes: [] } };
  const el = document.getElementById('private-space-overlay');
  if (el) {
    el.classList.add('hidden');
    el.innerHTML = '';
  }
  document.body.style.overflow = '';
  if (!fromPopstate && typeof popOverlayHistoryMarker === 'function') {
    popOverlayHistoryMarker('private-space');
  } else if (fromPopstate && typeof discardOverlayHistoryMarker === 'function') {
    discardOverlayHistoryMarker('private-space');
  }
}

async function psFetchSpaceVault() {
  const headers = await psGetAdminOrPrivateHeaders();
  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/private-space?space=friends`, {
    headers,
    cache: 'no-store'
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    throw new Error(json.error || 'Failed to unlock space');
  }
  psVault = json.vault || { moments: [], tracks: [], notes: { folders: [], notes: [] } };
  psMeta = json.meta || {};
  if (json.authorName) psAuthorName = json.authorName;
  if (json.memberId) psMemberId = json.memberId;
  if (!psSelectedNoteId && psVault.notes && Array.isArray(psVault.notes.notes) && psVault.notes.notes.length > 0) {
    psSelectedNoteId = psVault.notes.notes[0].id;
  }
}

async function psSaveSpaceVault() {
  if (!psCanEdit()) return;
  psIsSaving = true;
  const headers = await psGetAdminOrPrivateHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/private-space?space=friends`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ vault: psVault })
  });
  psIsSaving = false;
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    throw new Error(json.error || 'Save failed');
  }
  if (json.vault) psVault = json.vault;
  if (json.authorName) psAuthorName = json.authorName;
}

async function psUploadEncryptedMedia(rawFile) {
  if (!psCanEdit()) throw new Error('Read-only access');
  if (typeof warnIfUnsupportedHeicFiles === 'function') {
    await warnIfUnsupportedHeicFiles([rawFile], (msg, isWarn) => { if (isWarn) window.alert(msg); });
  }
  const isVideo = rawFile.type && rawFile.type.startsWith('video/');
  const isImage = (rawFile.type && rawFile.type.startsWith('image/')) || (typeof isHeicLikeFile === 'function' && isHeicLikeFile(rawFile));
  const uploadFile = (isImage && typeof compressImageFileForSpeed === 'function')
    ? await compressImageFileForSpeed(rawFile, 1600, 0.84)
    : rawFile;

  const uploadOne = async (f) => {
    const headers = await psGetAdminOrPrivateHeaders({
      'Content-Type': f.type || 'application/octet-stream',
      'X-File-Name': encodeURIComponent(f.name || 'media.webp')
    });
    const r = await fetch(`${R2_UPLOAD_ENDPOINT}/private-media?space=friends`, {
      method: 'POST',
      headers,
      body: f
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.privateUri) throw new Error(j.error || 'Private upload failed');
    return j.privateUri;
  };

  const mainUri = await uploadOne(uploadFile);
  if (isVideo && typeof extractVideoPosterFile === 'function') {
    const posterFile = await extractVideoPosterFile(uploadFile, 960).catch(() => null);
    if (posterFile) {
      const posterUri = await uploadOne(posterFile).catch(() => '');
      if (posterUri) return `${mainUri}#poster=${encodeURIComponent(posterUri)}`;
    }
  }
  return mainUri;
}

async function psUploadAudioToR2(file) {
  if (!psCanEdit()) throw new Error('Read-only access');
  const headers = await psGetAdminOrPrivateHeaders({
    'Content-Type': file.type || 'audio/mpeg',
    'X-File-Name': encodeURIComponent(file.name || 'track.mp3')
  });
  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/private-audio`, {
    method: 'POST',
    headers,
    body: file
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.url) throw new Error(json.error || 'Audio upload failed');
  return json;
}

async function psDeleteRemoteAssetIfOwned(rawUri) {
  const s = String(rawUri || '').trim();
  if (!s || !psCanEdit()) return;
  const headers = await psGetAdminOrPrivateHeaders();
  if (s.startsWith('private-gh://')) {
    const parsed = s.split('#');
    const p1 = parsed[0].slice('private-gh://'.length);
    fetch(`${R2_UPLOAD_ENDPOINT}/private-media?path=${encodeURIComponent(p1)}`, { method: 'DELETE', headers }).catch(() => {});
    if (parsed[1] && parsed[1].startsWith('poster=')) {
      try {
        const dec = decodeURIComponent(parsed[1].slice(7));
        if (dec.startsWith('private-gh://')) {
          const p2 = dec.slice('private-gh://'.length);
          fetch(`${R2_UPLOAD_ENDPOINT}/private-media?path=${encodeURIComponent(p2)}`, { method: 'DELETE', headers }).catch(() => {});
        }
      } catch (_e) {}
    }
  }
}

function psSwitchTab(tab) {
  psTab = tab;
  psRenderSpace();
}

function psToggleTheme() {
  if (typeof toggleSiteTheme === 'function') {
    toggleSiteTheme();
  }
  const btn = document.getElementById('ps-theme-btn');
  if (btn) {
    const isLight = typeof getSiteTheme === 'function' ? getSiteTheme() === 'light' : document.documentElement.classList.contains('theme-light');
    btn.textContent = isLight ? '☾' : '☀';
    btn.title = isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode';
  }
}

function psSetRulesDismissed(dismissed) {
  psRulesDismissed = Boolean(dismissed);
  try {
    localStorage.setItem('rudy_ps_rules_dismissed_v1', psRulesDismissed ? '1' : '0');
  } catch (_e) {}
  psRenderSpace();
}

function psGetQuotaInfo() {
  const q = (psMeta && psMeta.dailyQuota) || {};
  const count = Math.max(0, Number(q.count) || 0);
  const limit = Math.max(1, Number(q.limit) || 100);
  return { count, limit };
}

function psRenderSpace() {
  const el = document.getElementById('private-space-overlay');
  if (!el || !psOverlayOpen) return;

  const isLight = typeof getSiteTheme === 'function'
    ? getSiteTheme() === 'light'
    : document.documentElement.classList.contains('theme-light');
  const { count: qCount, limit: qLimit } = psGetQuotaInfo();
  const quotaClass = qCount >= qLimit ? 'is-full' : (qCount >= Math.floor(qLimit * 0.9) ? 'is-warn' : '');
  const roleTag = psRole === 'admin' ? 'Admin' : 'Fixed ID';

  const topbarHtml = `
    <div class="ps-accent-strip"></div>
    <header class="ps-topbar">
      <div class="ps-topbar-inner">
        <div class="ps-brand-badge">
          <span aria-hidden="true">🔒</span>
          <span>Friends Circle</span>
        </div>

        <nav class="ps-seg-nav" aria-label="Friends Circle sections">
          <button type="button" onclick="psSwitchTab('moment')" class="ps-seg-tab ${psTab === 'moment' ? 'is-active' : ''}">Moments</button>
          <button type="button" onclick="psSwitchTab('art')" class="ps-seg-tab ${psTab === 'art' ? 'is-active' : ''}">Music</button>
          <button type="button" onclick="psSwitchTab('work')" class="ps-seg-tab ${psTab === 'work' ? 'is-active' : ''}">Notes</button>
        </nav>

        <div class="ps-topbar-actions">
          <span class="ps-identity-pill" title="Your comment signature is locked by the server">
            <span class="ps-identity-dot"></span>
            <span>${escapeHtmlSafely(psAuthorName)}</span>
            <span class="ps-identity-meta">· ${roleTag}</span>
          </span>
          <button
            id="ps-theme-btn"
            type="button"
            onclick="psToggleTheme()"
            class="ps-btn-icon"
            title="${isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}"
            aria-label="Toggle Light or Dark mode"
          >${isLight ? '☾' : '☀'}</button>
          <button type="button" onclick="closePrivateSpacePortal()" class="ps-btn-ghost">Lock &amp; Exit</button>
        </div>
      </div>
    </header>
  `;

  const rulesHtml = psRulesDismissed
    ? `
      <div class="ps-rules-strip is-compact">
        <span class="ps-quota-pill font-mono-code ${quotaClass}" title="Resets daily at 00:00 Beijing time">Today ${qCount} / ${qLimit}</span>
        <button type="button" onclick="psSetRulesDismissed(false)" class="ps-btn-text">Show rules</button>
      </div>
    `
    : `
      <div class="ps-rules-strip">
        <span>Rudy posts only · Friends comment &amp; like live · Fixed display name</span>
        <div class="ps-rules-right">
          <span class="ps-quota-pill font-mono-code ${quotaClass}" title="Resets daily at 00:00 Beijing time">Today ${qCount} / ${qLimit}</span>
          <button type="button" onclick="psSetRulesDismissed(true)" class="ps-btn-text" aria-label="Dismiss rules notice" title="Hide notice">✕</button>
        </div>
      </div>
    `;

  let bodyHtml = '';
  if (psTab === 'moment') {
    bodyHtml = psBuildMomentsTabHtml();
  } else if (psTab === 'art') {
    bodyHtml = psBuildArtTabHtml();
  } else {
    bodyHtml = psBuildNotesTabHtml();
  }

  el.innerHTML = `
    ${topbarHtml}
    <main class="ps-shell ${psTab === 'work' ? 'is-wide' : ''}">
      ${rulesHtml}
      ${bodyHtml}
    </main>
  `;
}

/* ========================================================================
   FRIENDS CIRCLE MOMENTS FEED + 1-LIKE-PER-FRIEND + LIVE COMMENTS
   ======================================================================== */
function psBuildMomentsTabHtml() {
  const posts = Array.isArray(psVault.moments) ? psVault.moments : [];
  const rudyAvatar = typeof getRudyAvatarUrl === 'function' ? getRudyAvatarUrl() : '';
  const { count: qCount, limit: qLimit } = psGetQuotaInfo();
  const quotaReached = psRole !== 'admin' && qCount >= qLimit;

  const sectionBar = `
    <div class="ps-section-bar">
      <span class="ps-count-label font-mono-code">${posts.length} ${posts.length === 1 ? 'private moment' : 'private moments'}</span>
      ${psCanEdit() ? `
        <button type="button" onclick="psShowComposer = !psShowComposer; psRenderSpace();" class="ps-btn-primary">
          ${psShowComposer ? 'Close Composer' : '+ New Moment'}
        </button>
      ` : ''}
    </div>
  `;

  const composerHtml = (psCanEdit() && psShowComposer)
    ? `
      <form onsubmit="psSubmitNewMoment(event)" class="ps-card" style="display:flex;flex-direction:column;gap:12px;">
        <div class="ps-section-bar">
          <span class="font-mono-code" style="font-size:10.5px;letter-spacing:0.12em;text-transform:uppercase;color:var(--ps-muted);">
            Posting as ${escapeHtmlSafely(psAuthorName)} · Encrypted via GitHub
          </span>
        </div>
        <textarea id="ps-moment-text" rows="3" placeholder="Share something with your inner circle..." class="ps-textarea"></textarea>
        <div class="ps-section-bar">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
            <label class="ps-btn-ghost" style="cursor:pointer;">
              + Photo / Video
              <input type="file" accept="image/*,video/*" multiple onchange="psPickComposerMedia(event)" class="hidden" />
            </label>
            <input id="ps-moment-tag" type="text" maxlength="32" value="#InnerCircle" class="ps-input" style="width:140px;padding:5px 10px;font-size:12px;" />
          </div>
          <button type="submit" ${psIsSaving ? 'disabled' : ''} class="ps-btn-primary">Publish ↵</button>
        </div>
        ${psComposerFiles.length > 0 ? `<p class="font-mono-code" style="margin:0;font-size:11px;color:var(--ps-muted);">Ready to encrypt: ${psComposerFiles.map(f => escapeHtmlSafely(f.name)).join(', ')}</p>` : ''}
        ${psComposerStatus ? `<p class="font-mono-code" style="margin:0;font-size:11px;color:var(--ps-accent-text);">${escapeHtmlSafely(psComposerStatus)}</p>` : ''}
      </form>
    `
    : '';

  if (posts.length === 0) {
    return `${sectionBar}${composerHtml}<div class="ps-card ps-empty-state">No private moments posted yet.</div>`;
  }

  const cardsHtml = posts.map((m) => {
    const rawMedia = Array.isArray(m.mediaUrls) ? m.mediaUrls : [];
    const postImages = [];
    rawMedia.forEach((rawRef) => {
      if (!psIsVideoRef(rawRef, m.mediaType)) {
        const u = psResolveMediaUrl(rawRef);
        if (u) postImages.push(u);
      }
    });

    const isSingle = rawMedia.length === 1;
    const gridClass = isSingle ? 'is-single' : (rawMedia.length <= 4 ? 'is-grid-2' : 'is-grid-3');
    let imgIdx = 0;

    const mediaItemsHtml = rawMedia.map((rawRef) => {
      if (psIsVideoRef(rawRef, m.mediaType)) {
        const p = psParseVideoAndPoster(rawRef);
        return `
          <video
            src="${escapeHtmlSafely(p.cleanUrl)}${p.cleanUrl.includes('#') ? '' : '#t=0.1'}"
            ${p.posterUrl ? `poster="${escapeHtmlSafely(p.posterUrl)}"` : ''}
            controls
            playsinline
            preload="${p.posterUrl ? 'none' : 'metadata'}"
            class="ps-media-video"
          ></video>
        `;
      }
      const resolvedImg = psResolveMediaUrl(rawRef);
      const currentImgIdx = imgIdx++;
      return `
        <img
          src="${escapeHtmlSafely(resolvedImg)}"
          loading="lazy"
          alt="Private moment"
          class="${isSingle ? 'ps-media-img-single' : 'ps-media-tile'}"
          onclick="psOpenMomentLightbox('${escapeHtmlSafely(m.id)}', ${currentImgIdx})"
        />
      `;
    }).join('');

    const comments = Array.isArray(m.comments) ? m.comments : [];
    const replyTarget = psReplyTargets[m.id] || null;
    const likedByMe = Array.isArray(m.likedBy) && Boolean(psMemberId) && m.likedBy.includes(psMemberId);

    return `
      <article class="ps-card">
        <div class="ps-moment-head">
          <div class="ps-author-row">
            ${rudyAvatar ? `<img src="${escapeHtmlSafely(rudyAvatar)}" alt="${escapeHtmlSafely(m.authorName || 'Rudy')}" class="ps-avatar" />` : ''}
            <div style="min-width:0;">
              <div class="ps-author-name">${escapeHtmlSafely(m.authorName || 'Rudy')}</div>
              <div class="ps-meta-line font-mono-code">
                <span>${psFormatTimeShort(m.createdAt)}</span>
                ${m.tag ? `<span class="ps-tag-pill">${escapeHtmlSafely(m.tag)}</span>` : ''}
              </div>
            </div>
          </div>
          ${psCanEdit() ? `<button type="button" onclick="psDeleteMoment('${escapeHtmlSafely(m.id)}')" class="ps-btn-text is-danger">Delete</button>` : ''}
        </div>

        ${m.content ? `<div class="ps-moment-body">${escapeHtmlSafely(m.content)}</div>` : ''}
        ${mediaItemsHtml ? `<div class="ps-media-grid ${gridClass}">${mediaItemsHtml}</div>` : ''}

        <div class="ps-moment-foot">
          <button
            type="button"
            onclick="psToggleLikeMoment('${escapeHtmlSafely(m.id)}')"
            class="ps-like-btn ${likedByMe ? 'is-liked' : ''}"
            ${likedByMe ? 'disabled aria-pressed="true" title="Already liked (1 like per friend)"' : 'aria-pressed="false" title="Like"'}
          >
            <span>${likedByMe ? '♥' : '♡'}</span>
            <span>${Number(m.likes) || 0}</span>
          </button>
          <span class="font-mono-code" style="font-size:11px;color:var(--ps-muted);">${comments.length} ${comments.length === 1 ? 'reply' : 'replies'}</span>
        </div>

        ${comments.length > 0 ? `
          <div class="ps-comments-wrap">
            ${comments.map(c => `
              <div class="ps-comment-item">
                <div style="min-width:0;flex:1;">
                  <span class="ps-comment-author ${c.authorRole === 'admin' ? 'is-admin' : ''}">${escapeHtmlSafely(c.authorName)}</span>
                  ${c.replyToAuthor ? `<span class="ps-comment-reply-tag"> ↳ @${escapeHtmlSafely(c.replyToAuthor)}</span>` : ''}
                  <span style="margin-left:6px;">${escapeHtmlSafely(c.content)}</span>
                </div>
                <div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
                  <button type="button" onclick="psSetReplyTarget('${escapeHtmlSafely(m.id)}', '${escapeHtmlSafely(c.id)}', '${escapeHtmlSafely(c.authorName)}')" class="ps-btn-text">Reply</button>
                  ${psCanEdit() ? `<button type="button" onclick="psDeletePrivateComment('${escapeHtmlSafely(m.id)}', '${escapeHtmlSafely(c.id)}')" class="ps-btn-text is-danger" aria-label="Delete comment">✕</button>` : ''}
                </div>
              </div>
            `).join('')}
          </div>
        ` : ''}

        <form onsubmit="psSubmitPrivateComment(event, '${escapeHtmlSafely(m.id)}')" class="ps-comment-form">
          <input
            type="text"
            maxlength="800"
            ${quotaReached ? 'disabled' : ''}
            value="${escapeHtmlSafely(psReplyDrafts[m.id] || '')}"
            oninput="psReplyDrafts['${escapeHtmlSafely(m.id)}'] = this.value"
            placeholder="${quotaReached ? `Daily limit (${qLimit}) reached · resets 00:00 Beijing time` : (replyTarget ? `Reply to @${replyTarget.name} as ${psAuthorName}...` : `Comment as ${psAuthorName} (fixed name)...`)}"
            class="ps-input"
          />
          ${replyTarget ? `<button type="button" onclick="delete psReplyTargets['${escapeHtmlSafely(m.id)}']; psRenderSpace();" class="ps-btn-text" title="Cancel reply">✕</button>` : ''}
          <button type="submit" ${quotaReached ? 'disabled' : ''} class="ps-btn-ghost">Send</button>
        </form>
      </article>
    `;
  }).join('');

  return `${sectionBar}${composerHtml}<div style="display:flex;flex-direction:column;gap:14px;">${cardsHtml}</div>`;
}

function psOpenMomentLightbox(momentId, startIdx = 0) {
  const m = (psVault.moments || []).find(x => x.id === momentId);
  if (!m) return;
  const images = (Array.isArray(m.mediaUrls) ? m.mediaUrls : [])
    .filter(rawRef => !psIsVideoRef(rawRef, m.mediaType))
    .map(rawRef => psResolveMediaUrl(rawRef))
    .filter(Boolean)
    .map(src => ({ src, caption: m.content || '' }));
  if (images.length === 0) return;
  if (typeof openImageLightbox === 'function') {
    openImageLightbox(images, '', startIdx);
  } else {
    window.open(images[startIdx] ? images[startIdx].src : images[0].src, '_blank', 'noopener');
  }
}

function psPickComposerMedia(event) {
  const picked = Array.from(event.target.files || []).slice(0, 6);
  event.target.value = '';
  psComposerFiles = picked;
  psRenderSpace();
}

async function psSubmitNewMoment(event) {
  event.preventDefault();
  if (!psCanEdit() || psIsSaving) return;
  const textEl = document.getElementById('ps-moment-text');
  const tagEl = document.getElementById('ps-moment-tag');
  const content = textEl ? textEl.value.trim() : '';
  const tag = tagEl ? tagEl.value.trim() : '#InnerCircle';
  if (!content && psComposerFiles.length === 0) return;

  psIsSaving = true;
  psComposerStatus = psComposerFiles.length > 0 ? 'Compressing & encrypting media to private GitHub...' : 'Saving...';
  psRenderSpace();

  try {
    const mediaUrls = [];
    let mediaType = 'text';
    for (let i = 0; i < psComposerFiles.length; i++) {
      const f = psComposerFiles[i];
      if (f.type && f.type.startsWith('video/')) mediaType = 'video';
      else if (mediaType === 'text') mediaType = 'image';
      psComposerStatus = `Encrypting file ${i + 1}/${psComposerFiles.length}...`;
      const uri = await psUploadEncryptedMedia(f);
      mediaUrls.push(uri);
    }
    psVault.moments.unshift({
      id: `pm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      content,
      tag,
      mediaUrls,
      mediaType,
      likedBy: [],
      likes: 0,
      authorName: psAuthorName,
      authorRole: psRole,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      comments: []
    });
    await psSaveSpaceVault();
    psComposerFiles = [];
    psComposerStatus = '';
    psShowComposer = false;
  } catch (err) {
    psComposerStatus = err.message || 'Publish failed';
  } finally {
    psIsSaving = false;
    psRenderSpace();
  }
}

async function psDeleteMoment(momentId) {
  if (!psCanEdit()) return;
  if (!window.confirm('Delete this private moment and its media?')) return;
  const target = psVault.moments.find(m => m.id === momentId);
  if (!target) return;
  psVault.moments = psVault.moments.filter(m => m.id !== momentId);
  (target.mediaUrls || []).forEach(psDeleteRemoteAssetIfOwned);
  await psSaveSpaceVault().catch(() => {});
  psRenderSpace();
}

async function psToggleLikeMoment(momentId) {
  const target = (psVault.moments || []).find(m => m.id === momentId);
  if (target && Array.isArray(target.likedBy) && psMemberId && target.likedBy.includes(psMemberId)) {
    return;
  }
  const headers = await psGetAdminOrPrivateHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/private-interact`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ space: 'friends', action: 'like', momentId })
  });
  const json = await res.json().catch(() => ({}));
  if (res.ok && json.ok && json.moment) {
    const idx = psVault.moments.findIndex(m => m.id === momentId);
    if (idx !== -1) psVault.moments[idx] = json.moment;
    psRenderSpace();
  }
}

function psSetReplyTarget(momentId, commentId, name) {
  psReplyTargets[momentId] = { id: commentId, name };
  psRenderSpace();
}

async function psSubmitPrivateComment(event, momentId) {
  event.preventDefault();
  const content = String(psReplyDrafts[momentId] || '').trim();
  if (!content) return;
  const rt = psReplyTargets[momentId] || null;
  const headers = await psGetAdminOrPrivateHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/private-interact`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      space: 'friends',
      action: 'comment',
      momentId,
      content,
      replyToId: rt ? rt.id : '',
      replyToAuthor: rt ? rt.name : ''
    })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    window.alert(json.error || 'Could not send comment');
    return;
  }
  psReplyDrafts[momentId] = '';
  delete psReplyTargets[momentId];
  const idx = psVault.moments.findIndex(m => m.id === momentId);
  if (idx !== -1 && json.moment) psVault.moments[idx] = json.moment;
  if (json.dailyQuota) psMeta.dailyQuota = json.dailyQuota;
  psRenderSpace();
}

async function psDeletePrivateComment(momentId, commentId) {
  if (!psCanEdit()) return;
  const headers = await psGetAdminOrPrivateHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/private-interact`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ space: 'friends', action: 'deleteComment', momentId, commentId })
  });
  const json = await res.json().catch(() => ({}));
  if (res.ok && json.ok && json.moment) {
    const idx = psVault.moments.findIndex(m => m.id === momentId);
    if (idx !== -1) psVault.moments[idx] = json.moment;
    psRenderSpace();
  }
}

function psOpenSingleLightbox(url) {
  if (typeof openImageLightbox === 'function') {
    openImageLightbox([{ src: url, caption: '' }], '', 0);
  } else {
    window.open(url, '_blank', 'noopener');
  }
}

/* ========================================================================
   FRIENDS CIRCLE MUSIC (R2 AUDIO + ENCRYPTED GITHUB COVERS)
   ======================================================================== */
function psBuildArtTabHtml() {
  const tracks = Array.isArray(psVault.tracks) ? psVault.tracks : [];
  const active = tracks.find(t => t.id === psActiveAudioId) || tracks[0] || null;
  const pct = psAudioDuration > 0 ? Math.min(100, Math.round((psAudioCurrentTime / psAudioDuration) * 1000) / 10) : 0;

  const sectionBar = `
    <div class="ps-section-bar">
      <span class="ps-count-label font-mono-code">${tracks.length} ${tracks.length === 1 ? 'private track' : 'private tracks'}</span>
      ${psCanEdit() ? `
        <button type="button" onclick="psShowAddTrack = !psShowAddTrack; psRenderSpace();" class="ps-btn-primary">
          ${psShowAddTrack ? 'Close Form' : '+ Add Track'}
        </button>
      ` : ''}
    </div>
  `;

  const addForm = (psCanEdit() && psShowAddTrack)
    ? `
      <form onsubmit="psSubmitNewTrack(event)" class="ps-card" style="display:flex;flex-direction:column;gap:12px;">
        <div class="ps-tracks-grid">
          <input id="ps-tr-title" type="text" required maxlength="100" placeholder="Song title..." class="ps-input" />
          <input id="ps-tr-artist" type="text" maxlength="80" placeholder="Artist..." class="ps-input" />
        </div>
        <textarea id="ps-tr-review" rows="2" maxlength="1200" placeholder="Why this song belongs here..." class="ps-textarea"></textarea>
        <div class="ps-section-bar">
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <label class="ps-btn-ghost" style="cursor:pointer;">🎵 Audio File (R2) <input id="ps-tr-audio" type="file" accept="audio/*" required class="hidden" /></label>
            <label class="ps-btn-ghost" style="cursor:pointer;">🖼 Cover (Encrypted GH) <input id="ps-tr-cover" type="file" accept="image/*" class="hidden" /></label>
          </div>
          <button type="submit" class="ps-btn-primary">Upload &amp; Add ↵</button>
        </div>
        <p id="ps-tr-status" class="font-mono-code" style="margin:0;font-size:11px;color:var(--ps-accent-text);"></p>
      </form>
    `
    : '';

  const playerBar = active
    ? `
      <div class="ps-card ps-card-sm ps-player-bar">
        <div class="ps-player-top">
          <div style="display:flex;align-items:center;gap:12px;min-width:0;">
            <div class="ps-track-cover">
              ${active.coverUrl ? `<img src="${escapeHtmlSafely(psResolveMediaUrl(active.coverUrl))}" alt="${escapeHtmlSafely(active.title)}" />` : '♫'}
            </div>
            <div style="min-width:0;">
              <div style="font-weight:600;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtmlSafely(active.title)}</div>
              <div style="font-size:12px;color:var(--ps-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtmlSafely(active.artist || 'Curated')}</div>
            </div>
          </div>
          <button type="button" onclick="psPlayTrackById('${escapeHtmlSafely(active.id)}')" class="ps-btn-primary">
            ${psIsPlayingAudio && psActiveAudioId === active.id ? '❚❚ Pause' : '▶ Play'}
          </button>
        </div>
        <div class="ps-player-progress font-mono-code">
          <span id="ps-audio-cur">${psFormatAudioClock(psAudioCurrentTime)}</span>
          <input
            id="ps-audio-range"
            type="range"
            min="0"
            max="100"
            step="0.1"
            value="${pct}"
            oninput="psSeekAudioPercent(this.value)"
            class="ps-range"
            aria-label="Audio progress"
          />
          <span id="ps-audio-dur">${psFormatAudioClock(psAudioDuration)}</span>
        </div>
      </div>
    `
    : '';

  const listHtml = tracks.length > 0
    ? `<div class="ps-tracks-grid">
        ${tracks.map(t => {
          const isCurrent = psActiveAudioId === t.id;
          return `
            <div class="ps-card ps-card-sm ps-track-card ${isCurrent ? 'is-playing' : ''}">
              <button type="button" onclick="psPlayTrackById('${escapeHtmlSafely(t.id)}')" class="ps-track-thumb-btn" title="Play ${escapeHtmlSafely(t.title)}">
                ${t.coverUrl ? `<img src="${escapeHtmlSafely(psResolveMediaUrl(t.coverUrl))}" alt="${escapeHtmlSafely(t.title)}" />` : '♫'}
              </button>
              <div style="min-width:0;flex:1;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                  <div style="font-weight:600;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtmlSafely(t.title)}</div>
                  ${psCanEdit() ? `<button type="button" onclick="psDeleteTrack('${escapeHtmlSafely(t.id)}')" class="ps-btn-text is-danger" aria-label="Delete track">✕</button>` : ''}
                </div>
                <div style="font-size:12px;color:var(--ps-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtmlSafely(t.artist)}</div>
                ${t.review ? `<p style="margin:6px 0 0;font-size:12.5px;line-height:1.55;color:var(--ps-text);opacity:0.88;">${escapeHtmlSafely(t.review)}</p>` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>`
    : `<div class="ps-card ps-empty-state">No private tracks added yet.</div>`;

  return `${sectionBar}${addForm}${playerBar}${listHtml}`;
}

async function psSubmitNewTrack(event) {
  event.preventDefault();
  if (!psCanEdit()) return;
  const title = (document.getElementById('ps-tr-title')?.value || '').trim();
  const artist = (document.getElementById('ps-tr-artist')?.value || '').trim() || 'Curated';
  const review = (document.getElementById('ps-tr-review')?.value || '').trim();
  const audioInput = document.getElementById('ps-tr-audio');
  const coverInput = document.getElementById('ps-tr-cover');
  const statusEl = document.getElementById('ps-tr-status');
  const audioFile = audioInput && audioInput.files && audioInput.files[0];
  const coverFile = coverInput && coverInput.files && coverInput.files[0];
  if (!title || !audioFile) return;

  try {
    if (statusEl) statusEl.textContent = 'Uploading audio to Cloudflare R2...';
    const audioUp = await psUploadAudioToR2(audioFile);
    let coverUrl = '';
    if (coverFile) {
      if (statusEl) statusEl.textContent = 'Encrypting cover to GitHub private vault...';
      coverUrl = await psUploadEncryptedMedia(coverFile);
    }
    psVault.tracks.unshift({
      id: `ptr-${Date.now()}`,
      title,
      artist,
      mood: 'PRIVATE VINYL',
      review,
      audioUrl: audioUp.url,
      audioKey: audioUp.key || '',
      coverUrl,
      accent: '#5e5ce6',
      createdAt: new Date().toISOString()
    });
    await psSaveSpaceVault();
    psShowAddTrack = false;
    psRenderSpace();
  } catch (err) {
    if (statusEl) statusEl.textContent = err.message || 'Upload failed';
  }
}

function psEnsureAudioEl() {
  if (psAudioEl) return psAudioEl;
  psAudioEl = new Audio();
  psAudioEl.preload = 'none';
  psAudioEl.addEventListener('loadedmetadata', () => {
    psAudioDuration = Number(psAudioEl.duration) || 0;
    psUpdateAudioClockDom();
  });
  psAudioEl.addEventListener('timeupdate', () => {
    psAudioCurrentTime = Number(psAudioEl.currentTime) || 0;
    if (!psAudioDuration && psAudioEl.duration) psAudioDuration = Number(psAudioEl.duration) || 0;
    psUpdateAudioClockDom();
  });
  psAudioEl.addEventListener('ended', () => {
    psIsPlayingAudio = false;
    psAudioCurrentTime = 0;
    psRenderSpace();
  });
  return psAudioEl;
}

function psUpdateAudioClockDom() {
  const curEl = document.getElementById('ps-audio-cur');
  const durEl = document.getElementById('ps-audio-dur');
  const rangeEl = document.getElementById('ps-audio-range');
  if (curEl) curEl.textContent = psFormatAudioClock(psAudioCurrentTime);
  if (durEl) durEl.textContent = psFormatAudioClock(psAudioDuration);
  if (rangeEl && psAudioDuration > 0) {
    rangeEl.value = String(Math.min(100, (psAudioCurrentTime / psAudioDuration) * 100));
  }
}

function psSeekAudioPercent(val) {
  if (!psAudioEl || !psAudioDuration) return;
  const ratio = Math.max(0, Math.min(1, Number(val) / 100));
  psAudioEl.currentTime = ratio * psAudioDuration;
  psAudioCurrentTime = psAudioEl.currentTime;
  psUpdateAudioClockDom();
}

function psPlayTrackById(trackId) {
  const track = (psVault.tracks || []).find(t => t.id === trackId);
  if (!track || !track.audioUrl) return;
  const audio = psEnsureAudioEl();
  if (psActiveAudioId === track.id && psIsPlayingAudio) {
    audio.pause();
    psIsPlayingAudio = false;
    psRenderSpace();
    return;
  }
  if (psActiveAudioId !== track.id) {
    audio.src = track.audioUrl;
    psActiveAudioId = track.id;
    psAudioCurrentTime = 0;
    psAudioDuration = 0;
  }
  audio.play().then(() => {
    psIsPlayingAudio = true;
    psRenderSpace();
  }).catch(() => {});
}

async function psDeleteTrack(trackId) {
  if (!psCanEdit()) return;
  if (!window.confirm('Delete this private track?')) return;
  const target = psVault.tracks.find(t => t.id === trackId);
  if (!target) return;
  if (psActiveAudioId === trackId && psAudioEl) {
    try { psAudioEl.pause(); } catch (_e) {}
    psIsPlayingAudio = false;
    psActiveAudioId = '';
  }
  psVault.tracks = psVault.tracks.filter(t => t.id !== trackId);
  if (target.coverUrl) psDeleteRemoteAssetIfOwned(target.coverUrl);
  if (target.audioKey && /^pa-/.test(target.audioKey)) {
    const headers = await psGetAdminOrPrivateHeaders();
    fetch(`${R2_UPLOAD_ENDPOINT}/private-audio?key=${encodeURIComponent(target.audioKey)}`, { method: 'DELETE', headers }).catch(() => {});
  }
  await psSaveSpaceVault().catch(() => {});
  psRenderSpace();
}

/* ========================================================================
   FRIENDS CIRCLE PRIVATE NOTES
   ======================================================================== */
function psBuildNotesTabHtml() {
  const notes = (psVault.notes && Array.isArray(psVault.notes.notes)) ? psVault.notes.notes : [];
  const active = notes.find(n => n.id === psSelectedNoteId) || notes[0] || null;
  if (active) psSelectedNoteId = active.id;

  const listHtml = `
    <div class="ps-notes-sidebar">
      ${psCanEdit() ? `
        <button type="button" onclick="psCreateNewPrivateNote()" class="ps-btn-primary" style="width:100%;padding:8px 14px;">
          + New Private Note
        </button>
      ` : ''}
      ${notes.length === 0 ? `<div class="ps-card ps-empty-state" style="padding:24px 14px;">No notes yet.</div>` : notes.map(n => `
        <button
          type="button"
          onclick="psSelectedNoteId = '${escapeHtmlSafely(n.id)}'; psEditingNoteMode = false; psRenderSpace();"
          class="ps-note-item ${active && active.id === n.id ? 'is-active' : ''}"
        >
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span style="font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtmlSafely(n.title)}</span>
            <span class="font-mono-code" style="font-size:10px;color:var(--ps-muted);flex-shrink:0;">${escapeHtmlSafely(n.authorName || 'Rudy')}</span>
          </div>
          <p style="margin:4px 0 0;font-size:11.5px;color:var(--ps-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtmlSafely(String(n.content || '').slice(0, 70))}</p>
        </button>
      `).join('')}
    </div>
  `;

  let detailHtml = `<div class="ps-card ps-empty-state">Select a note to read.</div>`;
  if (active) {
    if (psCanEdit() && psEditingNoteMode) {
      detailHtml = `
        <form onsubmit="psSaveCurrentNoteForm(event)" class="ps-card" style="display:flex;flex-direction:column;gap:12px;">
          <input id="ps-note-title-inp" type="text" maxlength="120" value="${escapeHtmlSafely(active.title)}" class="ps-input" style="font-weight:600;" />
          <textarea id="ps-note-body-inp" rows="12" class="ps-textarea font-mono-code">${escapeHtmlSafely(active.content || '')}</textarea>
          <div class="ps-section-bar">
            <label class="ps-btn-ghost" style="cursor:pointer;">
              📎 Insert Encrypted Photo / Video
              <input type="file" accept="image/*,video/*" onchange="psInsertMediaIntoNote(event)" class="hidden" />
            </label>
            <div style="display:flex;align-items:center;gap:8px;">
              <button type="button" onclick="psEditingNoteMode = false; psRenderSpace();" class="ps-btn-ghost">Cancel</button>
              <button type="submit" class="ps-btn-primary">Save</button>
            </div>
          </div>
        </form>
      `;
    } else {
      const rendered = psRenderSafeNoteMarkdown(active.content || '');
      detailHtml = `
        <div class="ps-card" style="display:flex;flex-direction:column;gap:16px;">
          <div class="ps-section-bar" style="padding-bottom:12px;border-bottom:1px solid var(--ps-border);">
            <div>
              <h3 class="font-serif-editorial" style="margin:0;font-size:24px;line-height:1.25;">${escapeHtmlSafely(active.title)}</h3>
              <p class="font-mono-code" style="margin:4px 0 0;font-size:10.5px;color:var(--ps-muted);">By ${escapeHtmlSafely(active.authorName || 'Rudy')} · ${psFormatTimeShort(active.updatedAt)}</p>
            </div>
            ${psCanEdit() ? `
              <div style="display:flex;align-items:center;gap:8px;">
                <button type="button" onclick="psEditingNoteMode = true; psRenderSpace();" class="ps-btn-ghost">Edit</button>
                <button type="button" onclick="psDeletePrivateNote('${escapeHtmlSafely(active.id)}')" class="ps-btn-text is-danger">Delete</button>
              </div>
            ` : ''}
          </div>
          <div class="ps-note-prose" style="white-space:pre-wrap;">${rendered}</div>
        </div>
      `;
    }
  }

  return `<div class="ps-notes-grid">${listHtml}${detailHtml}</div>`;
}

function psRenderSafeNoteMarkdown(md) {
  let html = escapeHtmlSafely(md || '');
  html = html.replace(/^###\s+(.+)$/gm, '<h3>$1</h3>');
  html = html.replace(/^##\s+(.+)$/gm, '<h2>$1</h2>');
  html = html.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_m, alt, url) => {
    const resolved = psResolveMediaUrl(url);
    if (!resolved) return '';
    return `<img src="${escapeHtmlSafely(resolved)}" alt="${alt}" loading="lazy" onclick="psOpenSingleLightbox('${escapeHtmlSafely(resolved)}')" />`;
  });
  html = html.replace(/@\[video\|([^|\]]*)(?:\|([^\]]*))?\]\(([^)\s]+)\)/g, (_m, _cap, poster, vid) => {
    const resolvedVid = psResolveMediaUrl(vid);
    const resolvedPoster = poster ? psResolveMediaUrl(poster) : '';
    return `<video src="${escapeHtmlSafely(resolvedVid)}#t=0.1" ${resolvedPoster ? `poster="${escapeHtmlSafely(resolvedPoster)}"` : ''} controls playsinline preload="metadata"></video>`;
  });
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return html;
}

async function psCreateNewPrivateNote() {
  if (!psCanEdit()) return;
  if (!psVault.notes || !Array.isArray(psVault.notes.notes)) psVault.notes = { folders: [], notes: [] };
  const newNote = {
    id: `pn-${Date.now()}`,
    title: 'Untitled Private Note',
    content: '',
    folderId: null,
    authorName: psAuthorName,
    updatedAt: Date.now()
  };
  psVault.notes.notes.unshift(newNote);
  psSelectedNoteId = newNote.id;
  psEditingNoteMode = true;
  await psSaveSpaceVault().catch(() => {});
  psRenderSpace();
}

async function psSaveCurrentNoteForm(event) {
  event.preventDefault();
  if (!psCanEdit()) return;
  const target = (psVault.notes.notes || []).find(n => n.id === psSelectedNoteId);
  if (!target) return;
  target.title = (document.getElementById('ps-note-title-inp')?.value || '').trim().slice(0, 120) || 'Untitled';
  target.content = document.getElementById('ps-note-body-inp')?.value || '';
  target.authorName = psAuthorName;
  target.updatedAt = Date.now();
  await psSaveSpaceVault().catch(() => {});
  psEditingNoteMode = false;
  psRenderSpace();
}

async function psInsertMediaIntoNote(event) {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file || !psCanEdit()) return;
  const bodyEl = document.getElementById('ps-note-body-inp');
  const uri = await psUploadEncryptedMedia(file);
  const p = uri.split('#poster=');
  const snippet = file.type && file.type.startsWith('video/')
    ? (p[1] ? `\n@[video|Memory|${decodeURIComponent(p[1])}](${p[0]})\n` : `\n@[video|Memory](${p[0]})\n`)
    : `\n![Memory](${uri})\n`;
  if (bodyEl) bodyEl.value = `${bodyEl.value}${snippet}`;
}

async function psDeletePrivateNote(noteId) {
  if (!psCanEdit()) return;
  if (!window.confirm('Delete this private note?')) return;
  psVault.notes.notes = (psVault.notes.notes || []).filter(n => n.id !== noteId);
  psSelectedNoteId = (psVault.notes.notes[0] && psVault.notes.notes[0].id) || '';
  await psSaveSpaceVault().catch(() => {});
  psRenderSpace();
}
