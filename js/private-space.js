/* ==========================================================================
   TRULY PRIVATE SPACES (FRIENDS CIRCLE & COUPLE "TWO OF US")
   + 3D VINTAGE CINEMA PROJECTOR PHOTO WALL (LAZY-LOADED)
   Zero bytes loaded on main site startup; all photos/videos encrypted via
   private GitHub + Worker token proxy, music stored on R2 random keys.
   ========================================================================== */

let psOverlayOpen = false;
let psSpace = 'friends'; // 'friends' | 'couple'
let psRole = 'friend';   // 'friend' | 'partner' | 'admin'
let psAuthorName = 'Guest';
let psToken = '';
let psTab = 'moment';    // 'moment' | 'art' | 'work'
let psVault = { moments: [], tracks: [], notes: { folders: [], notes: [] } };
let psMeta = {};
let psCoupleMomentMode = 'feed'; // 'feed' | 'cinema'
let psEditingCoupleProfile = false;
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

// 3D Cinema Projector State
let psCinemaSlides = [];
let psCinemaIdx = 0;
let psCinemaSoundOn = true; // Softly ON by default per user preference
let psCinemaCountdownTimer = null;
let psCinemaDustRaf = 0;
let psCinemaReelAngle = 0;
let psCinemaSpinRaf = 0;
let psCinemaInertia = 0;
let psCinemaVideoPlaying = false;
let psAudioCtx = null;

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
  return psRole === 'admin' || (psSpace === 'couple' && psRole === 'partner');
}

function psResolveMediaUrl(rawUri) {
  const s = String(rawUri || '').trim();
  if (!s) return '';
  if (s.startsWith('private-gh://')) {
    const repoPath = s.slice('private-gh://'.length).split('#')[0];
    return `${R2_UPLOAD_ENDPOINT}/private-media?space=${encodeURIComponent(psSpace)}&path=${encodeURIComponent(repoPath)}&pt=${encodeURIComponent(psToken)}`;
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
  if (!unlockInfo || !unlockInfo.space || !unlockInfo.token) return;
  psSpace = unlockInfo.space === 'couple' ? 'couple' : 'friends';
  psRole = unlockInfo.role || (psSpace === 'couple' ? 'partner' : 'friend');
  psAuthorName = unlockInfo.authorName || (psRole === 'admin' ? 'Rudy' : 'Guest');
  psToken = unlockInfo.token;
  psTab = 'moment';
  psCoupleMomentMode = 'feed';
  psOverlayOpen = true;
  psComposerFiles = [];
  psComposerStatus = '';
  psShowComposer = false;
  psShowAddTrack = false;
  psEditingCoupleProfile = false;
  psEditingNoteMode = false;

  const el = psEnsureOverlayShell();
  el.classList.remove('hidden');
  el.classList.toggle('is-couple-space', psSpace === 'couple');
  document.body.style.overflow = 'hidden';
  if (typeof pushOverlayHistoryMarker === 'function') {
    pushOverlayHistoryMarker('private-space');
  }

  el.innerHTML = `<div class="ps-shell py-14 text-center font-mono-code text-xs opacity-65">Unlocking ${psSpace === 'couple' ? 'Two of Us' : 'Friends Circle'}...</div>`;
  await psFetchSpaceVault();
  psRenderSpace();
}

function closePrivateSpacePortal(fromPopstate = false) {
  psStopCinemaProjector();
  if (psAudioEl) {
    try { psAudioEl.pause(); } catch (_e) {}
  }
  psIsPlayingAudio = false;
  psOverlayOpen = false;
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
  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/private-space?space=${encodeURIComponent(psSpace)}`, {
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
  if (!psSelectedNoteId && psVault.notes && Array.isArray(psVault.notes.notes) && psVault.notes.notes.length > 0) {
    psSelectedNoteId = psVault.notes.notes[0].id;
  }
}

async function psSaveSpaceVault(partnerProfile = null) {
  if (!psCanEdit()) return;
  psIsSaving = true;
  const headers = await psGetAdminOrPrivateHeaders({ 'Content-Type': 'application/json' });
  const body = { vault: psVault };
  if (partnerProfile) body.partnerProfile = partnerProfile;
  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/private-space?space=${encodeURIComponent(psSpace)}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(body)
  });
  psIsSaving = false;
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    throw new Error(json.error || 'Save failed');
  }
  if (json.vault) psVault = json.vault;
  if (json.token) psToken = json.token;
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
    const r = await fetch(`${R2_UPLOAD_ENDPOINT}/private-media?space=${encodeURIComponent(psSpace)}`, {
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

function psGetDaysTogether() {
  const start = psMeta && psMeta.coupleStartDate ? psMeta.coupleStartDate : '';
  if (!start) return null;
  const ms = Date.parse(`${start}T00:00:00Z`);
  if (!Number.isFinite(ms)) return null;
  return Math.max(1, Math.floor((Date.now() - ms) / 86400000) + 1);
}

function psFormatTimeShort(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-US', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  } catch (_e) { return 'RECENT'; }
}

function psSwitchTab(tab) {
  if (tab !== 'moment' && psCoupleMomentMode === 'cinema') {
    psStopCinemaProjector();
    psCoupleMomentMode = 'feed';
  }
  psTab = tab;
  psRenderSpace();
}

function psRenderSpace() {
  const el = document.getElementById('private-space-overlay');
  if (!el || !psOverlayOpen) return;

  const isCouple = psSpace === 'couple';
  const rudyAvatar = (isCouple && psMeta.rudyAvatarUri) ? psResolveMediaUrl(psMeta.rudyAvatarUri) : (typeof getRudyAvatarUrl === 'function' ? getRudyAvatarUrl() : '');
  const partnerAvatar = (isCouple && psMeta.partnerAvatarUri)
    ? psResolveMediaUrl(psMeta.partnerAvatarUri)
    : (typeof getInlineSvgFallbackDataUri === 'function' ? getInlineSvgFallbackDataUri(psMeta.partnerDisplayName || 'Her') : '');
  const daysTogether = psGetDaysTogether();

  const headerHtml = isCouple
    ? `
      <div class="ps-couple-hero space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3.5">
            <div class="ps-couple-avatars">
              <div class="ps-couple-ring"><img src="${escapeHtmlSafely(rudyAvatar)}" alt="Rudy" /></div>
              <div class="ps-couple-ring"><img src="${escapeHtmlSafely(partnerAvatar)}" alt="${escapeHtmlSafely(psMeta.partnerDisplayName || 'Her')}" /></div>
            </div>
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="font-serif-editorial text-2xl sm:text-3xl tracking-tight">Rudy &amp; ${escapeHtmlSafely(psMeta.partnerDisplayName || 'Her')}</h2>
                ${daysTogether ? `<span class="ps-days-badge font-mono-code">♥ Day ${daysTogether}</span>` : ''}
              </div>
              <p class="text-xs sm:text-sm opacity-75 mt-0.5">${escapeHtmlSafely(psMeta.coupleSubtitle || 'Our quiet corner under the stars')}</p>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" onclick="psEditingCoupleProfile = !psEditingCoupleProfile; psRenderSpace();" class="px-3 py-1.5 rounded-full text-xs border border-rose-300/30 bg-rose-400/12 hover:bg-rose-400/20 transition cursor-pointer">
              ✎ ${psRole === 'partner' ? 'Edit My Name / Profile' : 'Couple Profile'}
            </button>
            <button type="button" onclick="closePrivateSpacePortal()" class="px-3 py-1.5 rounded-full text-xs border border-white/18 bg-white/8 hover:bg-white/15 transition cursor-pointer">
              Lock &amp; Exit ✕
            </button>
          </div>
        </div>
        ${psEditingCoupleProfile ? `
          <form onsubmit="psSaveCoupleProfileForm(event)" class="pt-3 border-t border-white/12 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div>
              <label class="block opacity-65 mb-1">Partner Display Name</label>
              <input id="ps-cp-name" type="text" maxlength="40" value="${escapeHtmlSafely(psMeta.partnerDisplayName || 'Her')}" class="admin-input w-full" />
            </div>
            <div>
              <label class="block opacity-65 mb-1">Anniversary Date</label>
              <input id="ps-cp-date" type="date" value="${escapeHtmlSafely(psMeta.coupleStartDate || '')}" class="admin-input w-full" />
            </div>
            <div class="sm:col-span-2">
              <label class="block opacity-65 mb-1">Subtitle / Motto</label>
              <input id="ps-cp-sub" type="text" maxlength="140" value="${escapeHtmlSafely(psMeta.coupleSubtitle || '')}" class="admin-input w-full" />
            </div>
            <div class="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1">
              <label class="px-3 py-1.5 rounded-lg border border-rose-300/30 bg-rose-500/15 cursor-pointer text-xs">
                📷 Upload Partner Avatar (Encrypted)
                <input type="file" accept="image/*" onchange="psUploadPartnerAvatar(event)" class="hidden" />
              </label>
              <div class="flex items-center gap-2">
                <button type="button" onclick="psEditingCoupleProfile = false; psRenderSpace();" class="px-3 py-1.5 rounded-lg border border-white/15 text-xs cursor-pointer">Cancel</button>
                <button type="submit" class="px-4 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-medium cursor-pointer">Save Profile</button>
              </div>
            </div>
          </form>
        ` : ''}
      </div>
    `
    : `
      <div class="ps-glass-card px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="font-mono-code text-[10px] tracking-[0.2em] uppercase text-amber-300">PRIVATE CIRCLE · FRIENDS ONLY</p>
          <h2 class="font-serif-editorial text-2xl mt-0.5">Welcome back, ${escapeHtmlSafely(psAuthorName)}</h2>
          <p class="font-mono-code text-[11px] opacity-65 mt-0.5">
            Signed in as fixed identity · Daily circle comments: ${Number((psMeta.dailyQuota && psMeta.dailyQuota.count) || 0)}/${Number((psMeta.dailyQuota && psMeta.dailyQuota.limit) || 100)}
          </p>
        </div>
        <button type="button" onclick="closePrivateSpacePortal()" class="px-3.5 py-1.5 rounded-full text-xs border border-white/18 bg-white/8 hover:bg-white/15 transition cursor-pointer">
          Lock &amp; Exit ✕
        </button>
      </div>
    `;

  const tabsHtml = `
    <div class="flex flex-wrap items-center justify-between gap-3 py-4">
      <div class="ios-segmented-nav inline-flex">
        <button type="button" onclick="psSwitchTab('moment')" class="ios-seg-tab ${psTab === 'moment' ? 'is-active' : ''}">${isCouple ? 'Our Moments' : 'Moments'}</button>
        <button type="button" onclick="psSwitchTab('art')" class="ios-seg-tab ${psTab === 'art' ? 'is-active' : ''}">${isCouple ? 'Our Soundtrack' : 'Art Music'}</button>
        <button type="button" onclick="psSwitchTab('work')" class="ios-seg-tab ${psTab === 'work' ? 'is-active' : ''}">${isCouple ? 'Love Letters' : 'Private Notes'}</button>
      </div>
      ${psTab === 'moment' ? `
        <div class="flex items-center gap-2">
          ${isCouple ? `
            <button type="button" onclick="psToggleCoupleCinemaMode()" class="px-3.5 py-1.5 rounded-full text-xs font-medium border ${psCoupleMomentMode === 'cinema' ? 'border-amber-300/60 bg-amber-400/20 text-amber-200' : 'border-rose-300/35 bg-rose-400/15 hover:bg-rose-400/25'} transition cursor-pointer">
              ${psCoupleMomentMode === 'cinema' ? '▤ 返回普通列表' : '🎬 影院照片墙'}
            </button>
          ` : ''}
          ${psCanEdit() && psCoupleMomentMode !== 'cinema' ? `
            <button type="button" onclick="psShowComposer = !psShowComposer; psRenderSpace();" class="px-3.5 py-1.5 rounded-full text-xs font-medium ${isCouple ? 'bg-rose-500 text-white' : 'bg-[#0a84ff] text-white'} transition cursor-pointer">
              ${psShowComposer ? 'Close Composer' : '+ New Memory'}
            </button>
          ` : ''}
        </div>
      ` : ''}
    </div>
  `;

  let bodyHtml = '';
  if (psTab === 'moment') {
    bodyHtml = (isCouple && psCoupleMomentMode === 'cinema')
      ? psBuildCinemaProjectorHtml()
      : psBuildMomentsTabHtml(isCouple);
  } else if (psTab === 'art') {
    bodyHtml = psBuildArtTabHtml(isCouple);
  } else {
    bodyHtml = psBuildNotesTabHtml(isCouple);
  }

  el.innerHTML = `
    <div class="ps-shell space-y-2">
      ${headerHtml}
      ${tabsHtml}
      ${bodyHtml}
    </div>
  `;

  if (psTab === 'moment' && isCouple && psCoupleMomentMode === 'cinema') {
    psInitCinemaAfterRender();
  }
}

/* ========================================================================
   COUPLE / FRIENDS MOMENTS FEED + COMMENTS + ENCRYPTED GITHUB UPLOADS
   ======================================================================== */
function psBuildMomentsTabHtml(isCouple) {
  const composerHtml = (psCanEdit() && psShowComposer)
    ? `
      <form onsubmit="psSubmitNewMoment(event)" class="ps-glass-card p-5 space-y-3 mb-5">
        <div class="flex items-center justify-between">
          <span class="font-mono-code text-[10px] tracking-[0.16em] uppercase opacity-70">POSTING AS ${escapeHtmlSafely(psAuthorName)} · MEDIA ENCRYPTED VIA GITHUB</span>
        </div>
        <textarea id="ps-moment-text" rows="3" placeholder="${isCouple ? 'Write a memory just for the two of us...' : 'Share something with your inner circle...'}" class="admin-input w-full text-sm resize-y"></textarea>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <label class="px-3 py-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs cursor-pointer">
              📷 + Photo / Video
              <input type="file" accept="image/*,video/*" multiple onchange="psPickComposerMedia(event)" class="hidden" />
            </label>
            <input id="ps-moment-tag" type="text" maxlength="32" value="${isCouple ? '#OurMemory' : '#InnerCircle'}" class="admin-input w-36 text-xs" />
          </div>
          <button type="submit" ${psIsSaving ? 'disabled' : ''} class="px-4 py-1.5 rounded-lg text-xs font-medium ${isCouple ? 'bg-rose-500 text-white' : 'bg-[#0a84ff] text-white'} cursor-pointer">
            Publish ↵
          </button>
        </div>
        ${psComposerFiles.length > 0 ? `<p class="font-mono-code text-[11px] opacity-75">Ready to encrypt &amp; upload: ${psComposerFiles.map(f => escapeHtmlSafely(f.name)).join(', ')}</p>` : ''}
        ${psComposerStatus ? `<p class="font-mono-code text-[11px] text-amber-300">${escapeHtmlSafely(psComposerStatus)}</p>` : ''}
      </form>
    `
    : '';

  const posts = Array.isArray(psVault.moments) ? psVault.moments : [];
  if (posts.length === 0) {
    return `${composerHtml}<div class="ps-glass-card p-10 text-center text-sm opacity-65">No private memories posted yet.</div>`;
  }

  const cardsHtml = posts.map((m) => {
    const mediaHtml = (Array.isArray(m.mediaUrls) ? m.mediaUrls : []).map((rawRef) => {
      if (psIsVideoRef(rawRef, m.mediaType)) {
        const p = psParseVideoAndPoster(rawRef);
        return `
          <video
            src="${escapeHtmlSafely(p.cleanUrl)}${p.cleanUrl.includes('#') ? '' : '#t=0.1'}"
            ${p.posterUrl ? `poster="${escapeHtmlSafely(p.posterUrl)}"` : ''}
            controls
            playsinline
            preload="${p.posterUrl ? 'none' : 'metadata'}"
            class="w-full rounded-xl border border-white/12 max-h-80 bg-black/70"
          ></video>
        `;
      }
      const resolvedImg = psResolveMediaUrl(rawRef);
      return `<img src="${escapeHtmlSafely(resolvedImg)}" loading="lazy" alt="Private moment" class="w-full max-h-80 object-cover rounded-xl border border-white/12 cursor-zoom-in" onclick="psOpenSingleLightbox('${escapeHtmlSafely(resolvedImg)}')" />`;
    }).join('');

    const comments = Array.isArray(m.comments) ? m.comments : [];
    const replyTarget = psReplyTargets[m.id] || null;

    return `
      <article class="ps-glass-card p-5 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 font-mono-code text-[11px] opacity-75">
            <span class="${isCouple ? 'text-rose-300' : 'text-amber-300'} font-semibold">${escapeHtmlSafely(m.authorName || 'Rudy')}</span>
            <span>·</span>
            <span>${psFormatTimeShort(m.createdAt)}</span>
            <span class="px-2 py-0.5 rounded-full border border-white/12 text-[10px]">${escapeHtmlSafely(m.tag || '')}</span>
          </div>
          ${psCanEdit() ? `<button type="button" onclick="psDeleteMoment('${escapeHtmlSafely(m.id)}')" class="text-xs opacity-55 hover:text-rose-400 cursor-pointer">Delete</button>` : ''}
        </div>
        ${m.content ? `<p class="text-sm leading-relaxed whitespace-pre-wrap">${escapeHtmlSafely(m.content)}</p>` : ''}
        ${mediaHtml ? `<div class="grid ${m.mediaUrls.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} gap-2">${mediaHtml}</div>` : ''}
        <div class="pt-2 border-t border-white/10 flex items-center justify-between text-xs">
          <button type="button" onclick="psToggleLikeMoment('${escapeHtmlSafely(m.id)}')" class="px-2.5 py-1 rounded-full border border-white/12 hover:border-rose-300/45 transition cursor-pointer">
            ♥ ${Number(m.likes) || 0}
          </button>
          <span class="font-mono-code text-[10px] opacity-55">${comments.length} replies</span>
        </div>
        ${comments.length > 0 ? `
          <div class="space-y-1.5 pt-1">
            ${comments.map(c => `
              <div class="rounded-xl px-3 py-2 bg-black/20 border border-white/8 text-xs flex items-start justify-between gap-2">
                <div>
                  <span class="font-medium ${c.authorRole === 'partner' ? 'text-rose-300' : 'text-amber-200'}">${escapeHtmlSafely(c.authorName)}</span>
                  ${c.replyToAuthor ? `<span class="opacity-55"> ↳ @${escapeHtmlSafely(c.replyToAuthor)}</span>` : ''}
                  <span class="opacity-90 ml-1">${escapeHtmlSafely(c.content)}</span>
                </div>
                <div class="flex items-center gap-2 shrink-0 opacity-60">
                  <button type="button" onclick="psSetReplyTarget('${escapeHtmlSafely(m.id)}', '${escapeHtmlSafely(c.id)}', '${escapeHtmlSafely(c.authorName)}')" class="hover:opacity-100 cursor-pointer">Reply</button>
                  ${psCanEdit() ? `<button type="button" onclick="psDeletePrivateComment('${escapeHtmlSafely(m.id)}', '${escapeHtmlSafely(c.id)}')" class="hover:text-rose-400 cursor-pointer">✕</button>` : ''}
                </div>
              </div>
            `).join('')}
          </div>
        ` : ''}
        <form onsubmit="psSubmitPrivateComment(event, '${escapeHtmlSafely(m.id)}')" class="flex items-center gap-2 pt-1">
          <input
            type="text"
            maxlength="800"
            value="${escapeHtmlSafely(psReplyDrafts[m.id] || '')}"
            oninput="psReplyDrafts['${escapeHtmlSafely(m.id)}'] = this.value"
            placeholder="${replyTarget ? `Reply to @${replyTarget.name} as ${psAuthorName}...` : `Comment as ${psAuthorName}${psSpace === 'friends' ? ' (locked)' : ''}...`}"
            class="admin-input flex-1 text-xs"
          />
          ${replyTarget ? `<button type="button" onclick="delete psReplyTargets['${escapeHtmlSafely(m.id)}']; psRenderSpace();" class="text-[11px] opacity-60 cursor-pointer">✕</button>` : ''}
          <button type="submit" class="px-3 py-1.5 rounded-lg border border-white/15 bg-white/8 hover:bg-white/14 text-xs cursor-pointer">Send</button>
        </form>
      </article>
    `;
  }).join('');

  return `${composerHtml}<div class="${isCouple ? 'ps-polaroid-grid' : 'space-y-4'}">${cardsHtml}</div>`;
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
  const tag = tagEl ? tagEl.value.trim() : (psSpace === 'couple' ? '#OurMemory' : '#InnerCircle');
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
  const target = psVault.moments.find(m => m.id === momentId);
  if (!target) return;
  psVault.moments = psVault.moments.filter(m => m.id !== momentId);
  (target.mediaUrls || []).forEach(psDeleteRemoteAssetIfOwned);
  await psSaveSpaceVault().catch(() => {});
  psRenderSpace();
}

async function psToggleLikeMoment(momentId) {
  const headers = await psGetAdminOrPrivateHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/private-interact`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ space: psSpace, action: 'like', momentId })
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
      space: psSpace,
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
    body: JSON.stringify({ space: psSpace, action: 'deleteComment', momentId, commentId })
  });
  const json = await res.json().catch(() => ({}));
  if (res.ok && json.ok && json.moment) {
    const idx = psVault.moments.findIndex(m => m.id === momentId);
    if (idx !== -1) psVault.moments[idx] = json.moment;
    psRenderSpace();
  }
}

async function psSaveCoupleProfileForm(event) {
  event.preventDefault();
  if (!psCanEdit() || psSpace !== 'couple') return;
  const partnerDisplayName = (document.getElementById('ps-cp-name')?.value || '').trim().slice(0, 40) || 'Her';
  const coupleStartDate = (document.getElementById('ps-cp-date')?.value || '').trim();
  const coupleSubtitle = (document.getElementById('ps-cp-sub')?.value || '').trim().slice(0, 140);
  await psSaveSpaceVault({ partnerDisplayName, coupleStartDate, coupleSubtitle });
  psMeta.partnerDisplayName = partnerDisplayName;
  psMeta.coupleStartDate = coupleStartDate;
  psMeta.coupleSubtitle = coupleSubtitle;
  psEditingCoupleProfile = false;
  psRenderSpace();
}

async function psUploadPartnerAvatar(event) {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file || !psCanEdit() || psSpace !== 'couple') return;
  const uri = await psUploadEncryptedMedia(file);
  if (psMeta.partnerAvatarUri) psDeleteRemoteAssetIfOwned(psMeta.partnerAvatarUri);
  psMeta.partnerAvatarUri = uri;
  await psSaveSpaceVault({ partnerAvatarUri: uri });
  psRenderSpace();
}

function psOpenSingleLightbox(url) {
  if (typeof openImageLightbox === 'function') {
    openImageLightbox([{ src: url, caption: '' }], 0);
  } else {
    window.open(url, '_blank', 'noopener');
  }
}

/* ========================================================================
   COUPLE / FRIENDS ART MUSIC & PRIVATE NOTES (WITH R2 AUDIO + GH COVERS)
   ======================================================================== */
function psBuildArtTabHtml(isCouple) {
  const tracks = Array.isArray(psVault.tracks) ? psVault.tracks : [];
  const active = tracks.find(t => t.id === psActiveAudioId) || tracks[0] || null;
  const addPanel = psCanEdit()
    ? `
      <div class="flex justify-end mb-3">
        <button type="button" onclick="psShowAddTrack = !psShowAddTrack; psRenderSpace();" class="px-3.5 py-1.5 rounded-full text-xs font-medium ${isCouple ? 'bg-rose-500 text-white' : 'bg-[#0a84ff] text-white'} cursor-pointer">
          ${psShowAddTrack ? 'Close Form' : '+ Add Vinyl / Song'}
        </button>
      </div>
      ${psShowAddTrack ? `
        <form onsubmit="psSubmitNewTrack(event)" class="ps-glass-card p-5 space-y-3 mb-5 text-xs">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input id="ps-tr-title" type="text" required maxlength="100" placeholder="Song title..." class="admin-input w-full" />
            <input id="ps-tr-artist" type="text" maxlength="80" placeholder="Artist..." class="admin-input w-full" />
          </div>
          <textarea id="ps-tr-review" rows="2" maxlength="1200" placeholder="Why this song belongs here..." class="admin-input w-full"></textarea>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap gap-2">
              <label class="px-3 py-1.5 rounded-lg border border-white/15 cursor-pointer">🎵 Audio File (R2) <input id="ps-tr-audio" type="file" accept="audio/*" required class="hidden" /></label>
              <label class="px-3 py-1.5 rounded-lg border border-white/15 cursor-pointer">🖼 Cover (Encrypted GH) <input id="ps-tr-cover" type="file" accept="image/*" class="hidden" /></label>
            </div>
            <button type="submit" class="px-4 py-1.5 rounded-lg bg-rose-500 text-white font-medium cursor-pointer">Upload &amp; Add ↵</button>
          </div>
          <p id="ps-tr-status" class="font-mono-code text-[11px] text-amber-300"></p>
        </form>
      ` : ''}
    `
    : '';

  const playerBar = active
    ? `
      <div class="ps-glass-card p-4 mb-4 flex items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-12 h-12 rounded-xl overflow-hidden bg-black/40 border border-white/15 shrink-0">
            ${active.coverUrl ? `<img src="${escapeHtmlSafely(psResolveMediaUrl(active.coverUrl))}" class="w-full h-full object-cover" />` : `<div class="w-full h-full flex items-center justify-center text-sm">♫</div>`}
          </div>
          <div class="min-w-0">
            <p class="font-medium text-sm truncate">${escapeHtmlSafely(active.title)}</p>
            <p class="text-xs opacity-65 truncate">${escapeHtmlSafely(active.artist || 'Curated')}</p>
          </div>
        </div>
        <button type="button" onclick="psPlayTrackById('${escapeHtmlSafely(active.id)}')" class="px-4 py-2 rounded-full text-xs font-medium ${isCouple ? 'bg-rose-500 text-white' : 'bg-[#0a84ff] text-white'} shrink-0 cursor-pointer">
          ${psIsPlayingAudio && psActiveAudioId === active.id ? '❚❚ Pause' : '▶ Play'}
        </button>
      </div>
    `
    : '';

  const listHtml = tracks.length > 0
    ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        ${tracks.map(t => `
          <div class="ps-glass-card p-4 flex items-start gap-3">
            <button type="button" onclick="psPlayTrackById('${escapeHtmlSafely(t.id)}')" class="w-14 h-14 rounded-xl overflow-hidden bg-black/50 border border-white/15 shrink-0 relative cursor-pointer">
              ${t.coverUrl ? `<img src="${escapeHtmlSafely(psResolveMediaUrl(t.coverUrl))}" class="w-full h-full object-cover" />` : `<div class="w-full h-full flex items-center justify-center">♫</div>`}
            </button>
            <div class="min-w-0 flex-1">
              <div class="flex items-center justify-between gap-2">
                <h4 class="font-medium text-sm truncate">${escapeHtmlSafely(t.title)}</h4>
                ${psCanEdit() ? `<button type="button" onclick="psDeleteTrack('${escapeHtmlSafely(t.id)}')" class="text-[11px] opacity-55 hover:text-rose-400 cursor-pointer">✕</button>` : ''}
              </div>
              <p class="text-xs opacity-65 truncate">${escapeHtmlSafely(t.artist)}</p>
              ${t.review ? `<p class="text-xs opacity-80 mt-1.5 leading-relaxed">${escapeHtmlSafely(t.review)}</p>` : ''}
            </div>
          </div>
        `).join('')}
      </div>`
    : `<div class="ps-glass-card p-10 text-center text-sm opacity-65">No private tracks added yet.</div>`;

  return `${addPanel}${playerBar}${listHtml}`;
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
      mood: psSpace === 'couple' ? 'OUR SOUNDTRACK' : 'PRIVATE VINYL',
      review,
      audioUrl: audioUp.url,
      audioKey: audioUp.key || '',
      coverUrl,
      accent: psSpace === 'couple' ? '#9e3b5c' : '#b8944f',
      createdAt: new Date().toISOString()
    });
    await psSaveSpaceVault();
    psShowAddTrack = false;
    psRenderSpace();
  } catch (err) {
    if (statusEl) statusEl.textContent = err.message || 'Upload failed';
  }
}

function psPlayTrackById(trackId) {
  const track = (psVault.tracks || []).find(t => t.id === trackId);
  if (!track || !track.audioUrl) return;
  if (!psAudioEl) {
    psAudioEl = new Audio();
    psAudioEl.preload = 'none';
    psAudioEl.addEventListener('ended', () => { psIsPlayingAudio = false; psRenderSpace(); });
  }
  if (psActiveAudioId === track.id && psIsPlayingAudio) {
    psAudioEl.pause();
    psIsPlayingAudio = false;
    psRenderSpace();
    return;
  }
  if (psActiveAudioId !== track.id) {
    psAudioEl.src = track.audioUrl;
    psActiveAudioId = track.id;
  }
  psAudioEl.play().then(() => {
    psIsPlayingAudio = true;
    psRenderSpace();
  }).catch(() => {});
}

async function psDeleteTrack(trackId) {
  if (!psCanEdit()) return;
  const target = psVault.tracks.find(t => t.id === trackId);
  if (!target) return;
  psVault.tracks = psVault.tracks.filter(t => t.id !== trackId);
  if (target.coverUrl) psDeleteRemoteAssetIfOwned(target.coverUrl);
  if (target.audioKey && /^pa-/.test(target.audioKey)) {
    const headers = await psGetAdminOrPrivateHeaders();
    fetch(`${R2_UPLOAD_ENDPOINT}/private-audio?key=${encodeURIComponent(target.audioKey)}`, { method: 'DELETE', headers }).catch(() => {});
  }
  await psSaveSpaceVault().catch(() => {});
  psRenderSpace();
}

function psBuildNotesTabHtml(isCouple) {
  const notes = (psVault.notes && Array.isArray(psVault.notes.notes)) ? psVault.notes.notes : [];
  const active = notes.find(n => n.id === psSelectedNoteId) || notes[0] || null;
  if (active) psSelectedNoteId = active.id;

  const listHtml = `
    <div class="space-y-2.5">
      ${psCanEdit() ? `
        <button type="button" onclick="psCreateNewPrivateNote()" class="w-full py-2.5 rounded-xl text-xs font-medium ${isCouple ? 'bg-rose-500 text-white' : 'bg-[#0a84ff] text-white'} cursor-pointer">
          + ${isCouple ? 'Write a New Letter' : 'New Private Note'}
        </button>
      ` : ''}
      ${notes.length === 0 ? `<div class="ps-glass-card p-6 text-center text-xs opacity-65">No notes yet.</div>` : notes.map(n => `
        <div
          onclick="psSelectedNoteId = '${escapeHtmlSafely(n.id)}'; psEditingNoteMode = false; psRenderSpace();"
          class="${isCouple ? 'ps-envelope-card' : 'ps-glass-card p-3.5 cursor-pointer'} ${active && active.id === n.id ? 'ring-2 ring-rose-400/50' : ''}"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-medium text-sm truncate">${isCouple ? '✉ ' : ''}${escapeHtmlSafely(n.title)}</span>
            <span class="font-mono-code text-[10px] opacity-55 shrink-0">${escapeHtmlSafely(n.authorName || 'Rudy')}</span>
          </div>
          <p class="text-xs opacity-65 truncate mt-1">${escapeHtmlSafely(String(n.content || '').slice(0, 70))}</p>
        </div>
      `).join('')}
    </div>
  `;

  let detailHtml = `<div class="ps-glass-card p-10 text-center text-xs opacity-60">Select a letter or note to read.</div>`;
  if (active) {
    if (psCanEdit() && psEditingNoteMode) {
      detailHtml = `
        <form onsubmit="psSaveCurrentNoteForm(event)" class="ps-glass-card p-5 space-y-3">
          <input id="ps-note-title-inp" type="text" maxlength="120" value="${escapeHtmlSafely(active.title)}" class="admin-input w-full text-sm font-medium" />
          <textarea id="ps-note-body-inp" rows="12" class="admin-input w-full text-sm font-mono-code">${escapeHtmlSafely(active.content || '')}</textarea>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label class="px-3 py-1.5 rounded-lg border border-white/15 text-xs cursor-pointer">
              📎 Insert Encrypted Photo / Video
              <input type="file" accept="image/*,video/*" onchange="psInsertMediaIntoNote(event)" class="hidden" />
            </label>
            <div class="flex items-center gap-2">
              <button type="button" onclick="psEditingNoteMode = false; psRenderSpace();" class="px-3 py-1.5 rounded-lg border border-white/15 text-xs cursor-pointer">Cancel</button>
              <button type="submit" class="px-4 py-1.5 rounded-lg ${isCouple ? 'bg-rose-500 text-white' : 'bg-[#0a84ff] text-white'} text-xs font-medium cursor-pointer">Save</button>
            </div>
          </div>
        </form>
      `;
    } else {
      const rendered = psRenderSafeNoteMarkdown(active.content || '');
      detailHtml = `
        <div class="ps-glass-card p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div>
              <h3 class="font-serif-editorial text-2xl">${escapeHtmlSafely(active.title)}</h3>
              <p class="font-mono-code text-[10px] opacity-60 mt-0.5">By ${escapeHtmlSafely(active.authorName || 'Rudy')} · ${psFormatTimeShort(active.updatedAt)}</p>
            </div>
            ${psCanEdit() ? `
              <div class="flex items-center gap-2">
                <button type="button" onclick="psEditingNoteMode = true; psRenderSpace();" class="px-3 py-1 rounded-lg border border-white/15 text-xs cursor-pointer">Edit</button>
                <button type="button" onclick="psDeletePrivateNote('${escapeHtmlSafely(active.id)}')" class="px-3 py-1 rounded-lg border border-rose-400/30 text-rose-300 text-xs cursor-pointer">Delete</button>
              </div>
            ` : ''}
          </div>
          <div class="text-sm leading-relaxed space-y-3 whitespace-pre-wrap">${rendered}</div>
        </div>
      `;
    }
  }

  return `<div class="grid grid-cols-1 md:grid-cols-[270px_minmax(0,1fr)] gap-4 items-start">${listHtml}${detailHtml}</div>`;
}

function psRenderSafeNoteMarkdown(md) {
  let html = escapeHtmlSafely(md || '');
  html = html.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_m, alt, url) => {
    const resolved = psResolveMediaUrl(url);
    if (!resolved) return '';
    return `<img src="${escapeHtmlSafely(resolved)}" alt="${alt}" class="max-h-96 rounded-xl border border-white/15 my-2" loading="lazy" />`;
  });
  html = html.replace(/@\[video\|([^|\]]*)(?:\|([^\]]*))?\]\(([^)\s]+)\)/g, (_m, _cap, poster, vid) => {
    const resolvedVid = psResolveMediaUrl(vid);
    const resolvedPoster = poster ? psResolveMediaUrl(poster) : '';
    return `<video src="${escapeHtmlSafely(resolvedVid)}#t=0.1" ${resolvedPoster ? `poster="${escapeHtmlSafely(resolvedPoster)}"` : ''} controls playsinline preload="metadata" class="w-full max-h-80 rounded-xl border border-white/15 my-2 bg-black/70"></video>`;
  });
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return html;
}

async function psCreateNewPrivateNote() {
  if (!psCanEdit()) return;
  if (!psVault.notes || !Array.isArray(psVault.notes.notes)) psVault.notes = { folders: [], notes: [] };
  const newNote = {
    id: `pn-${Date.now()}`,
    title: psSpace === 'couple' ? 'Untitled Letter' : 'Untitled Private Note',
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
  psVault.notes.notes = (psVault.notes.notes || []).filter(n => n.id !== noteId);
  psSelectedNoteId = (psVault.notes.notes[0] && psVault.notes.notes[0].id) || '';
  await psSaveSpaceVault().catch(() => {});
  psRenderSpace();
}

/* ========================================================================
   COUPLE 3D VINTAGE CINEMA PROJECTOR PHOTO WALL + SMPTE 3-2-1 + SCRUBBING
   ======================================================================== */
function psCollectCinemaSlides() {
  const slides = [];
  for (const m of (psVault.moments || [])) {
    for (const rawRef of (m.mediaUrls || [])) {
      const isVid = psIsVideoRef(rawRef, m.mediaType);
      const parsed = isVid ? psParseVideoAndPoster(rawRef) : { cleanUrl: psResolveMediaUrl(rawRef), posterUrl: '' };
      if (!parsed.cleanUrl) continue;
      slides.push({
        id: m.id,
        isVideo: isVid,
        src: parsed.cleanUrl,
        poster: parsed.posterUrl,
        caption: m.content || '',
        date: psFormatTimeShort(m.createdAt),
        authorName: m.authorName || 'Rudy',
        likes: Number(m.likes) || 0
      });
    }
  }
  return slides;
}

function psToggleCoupleCinemaMode() {
  if (psCoupleMomentMode === 'cinema') {
    psStopCinemaProjector();
    psCoupleMomentMode = 'feed';
  } else {
    psCinemaSlides = psCollectCinemaSlides();
    psCinemaIdx = 0;
    psCinemaReelAngle = 0;
    psCoupleMomentMode = 'cinema';
  }
  psRenderSpace();
}

function psPlaySynthTone(kind) {
  if (!psCinemaSoundOn) return;
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    if (!psAudioCtx) psAudioCtx = new AudioCtor();
    if (psAudioCtx.state === 'suspended') psAudioCtx.resume().catch(() => {});

    const now = psAudioCtx.currentTime;
    const osc = psAudioCtx.createOscillator();
    const gain = psAudioCtx.createGain();
    if (kind === 'beep') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain); gain.connect(psAudioCtx.destination);
      osc.start(now); osc.stop(now + 0.15);
    } else if (kind === 'start') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, now);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain); gain.connect(psAudioCtx.destination);
      osc.start(now); osc.stop(now + 0.23);
    } else {
      // Gentle mechanical ratchet click when rotating reels
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.03);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      osc.connect(gain); gain.connect(psAudioCtx.destination);
      osc.start(now); osc.stop(now + 0.04);
    }
  } catch (_e) {}
}

function psToggleCinemaSound() {
  psCinemaSoundOn = !psCinemaSoundOn;
  const btn = document.getElementById('cinema-sound-btn');
  if (btn) btn.textContent = psCinemaSoundOn ? '🔊 Sound ON' : '🔇 Muted';
}

function psBuildCinemaProjectorHtml() {
  if (psCinemaSlides.length === 0) {
    return `
      <div class="ps-glass-card p-10 text-center space-y-3">
        <p class="text-sm opacity-75">Add a photo or video moment first to start your 3D Private Screening Room.</p>
        <button type="button" onclick="psToggleCoupleCinemaMode()" class="px-4 py-1.5 rounded-full bg-rose-500 text-white text-xs cursor-pointer">▤ 返回普通列表</button>
      </div>
    `;
  }

  return `
    <div id="cinema-stage-wrap" class="cinema-stage-wrap">
      <canvas id="cinema-dust-canvas" class="cinema-dust-canvas" aria-hidden="true"></canvas>

      <div class="relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 pt-3.5">
        <div class="flex items-center gap-2">
          <button type="button" onclick="psToggleCoupleCinemaMode()" class="px-3 py-1 rounded-full text-[11px] border border-white/18 bg-black/45 hover:bg-white/15 text-amber-100 cursor-pointer">▤ 返回普通列表</button>
          <button id="cinema-sound-btn" type="button" onclick="psToggleCinemaSound()" class="px-3 py-1 rounded-full text-[11px] border border-white/15 bg-black/45 hover:bg-white/15 text-amber-100 cursor-pointer">${psCinemaSoundOn ? '🔊 Sound ON' : '🔇 Muted'}</button>
        </div>
        <div class="flex items-center gap-2 font-mono-code text-[11px] text-amber-100/80">
          <span id="cinema-counter-badge">REEL 01 / ${String(psCinemaSlides.length).padStart(2, '0')}</span>
          <button type="button" onclick="psOpenCurrentCinemaFullscreen()" class="px-2.5 py-1 rounded-full border border-white/18 bg-black/45 hover:bg-white/15 cursor-pointer">⛶ 大图</button>
        </div>
      </div>

      <div id="cinema-theater-grid" class="cinema-theater-grid">
        <!-- Silver Screen -->
        <div id="cinema-screen-col" class="cinema-screen-column">
          <div class="cinema-screen-frame">
            <div class="cinema-screen-canvas">
              <div id="cinema-media-slot" class="w-full h-full flex items-center justify-center"></div>
              <div class="cinema-screen-vignette"></div>

              <!-- SMPTE 3-2-1 Countdown Leader Overlay -->
              <div id="cinema-countdown-overlay" class="cinema-countdown-overlay">
                <svg viewBox="0 0 200 200" class="w-40 h-40">
                  <line x1="100" y1="0" x2="100" y2="200" stroke="#222" stroke-width="1.2" opacity="0.55" />
                  <line x1="0" y1="100" x2="200" y2="100" stroke="#222" stroke-width="1.2" opacity="0.55" />
                  <circle cx="100" cy="100" r="78" fill="none" stroke="#f5f1e6" stroke-width="2.5" opacity="0.88" />
                  <circle cx="100" cy="100" r="64" fill="none" stroke="#222" stroke-width="1.5" opacity="0.65" />
                  <line x1="100" y1="100" x2="178" y2="100" stroke="#1c1917" stroke-width="2.2" class="cinema-radar-hand" />
                  <text id="cinema-countdown-digit" x="100" y="124" text-anchor="middle" font-family="Georgia, serif" font-weight="bold" font-size="74" fill="#1c1917">3</text>
                </svg>
                <button type="button" onclick="psSkipCinemaCountdown()" class="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded bg-black/65 text-amber-100 font-mono-code text-[10px] tracking-wider uppercase cursor-pointer">SKIP ⏭</button>
              </div>
            </div>
            <div class="mt-2.5 px-1 flex items-center justify-between gap-2 text-xs text-amber-50/85">
              <p id="cinema-caption-text" class="truncate opacity-90"></p>
              <span id="cinema-date-text" class="font-mono-code text-[10px] opacity-60 shrink-0"></span>
            </div>
          </div>
        </div>

        <!-- Interactive 3D Vintage Dual-Reel Projector -->
        <div id="cinema-projector-col" class="cinema-projector-column">
          <div id="cinema-projector-rig" class="cinema-projector-rig" title="Drag left/right or scrub reels to browse photos & videos">
            <svg viewBox="0 0 280 230" class="w-full h-auto block">
              <defs>
                <linearGradient id="projMetal" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stop-color="#4b4744" />
                  <stop offset="55%" stop-color="#272422" />
                  <stop offset="100%" stop-color="#151312" />
                </linearGradient>
                <linearGradient id="reelRim" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#a8a29e" />
                  <stop offset="50%" stop-color="#57534e" />
                  <stop offset="100%" stop-color="#292524" />
                </linearGradient>
              </defs>

              <!-- Supply Reel (Left) & Take-up Reel (Right) -->
              <g id="cinema-reel-left" class="cinema-reel-group">
                <circle cx="72" cy="58" r="46" fill="#181615" stroke="url(#reelRim)" stroke-width="5" />
                <circle id="cinema-spool-left" cx="72" cy="58" r="36" fill="#090807" opacity="0.92" />
                <path d="M72,14 L72,102 M28,58 L116,58 M41,27 L103,89 M103,27 L41,89" stroke="url(#reelRim)" stroke-width="5.5" stroke-linecap="round" />
                <circle cx="72" cy="58" r="11" fill="#78716c" stroke="#1c1917" stroke-width="2" />
                <circle cx="72" cy="58" r="3.5" fill="#e7e5e4" />
              </g>

              <g id="cinema-reel-right" class="cinema-reel-group">
                <circle cx="182" cy="54" r="44" fill="#181615" stroke="url(#reelRim)" stroke-width="5" />
                <circle id="cinema-spool-right" cx="182" cy="54" r="22" fill="#090807" opacity="0.92" />
                <path d="M182,12 L182,96 M140,54 L224,54 M152,24 L212,84 M212,24 L152,84" stroke="url(#reelRim)" stroke-width="5" stroke-linecap="round" />
                <circle cx="182" cy="54" r="10.5" fill="#78716c" stroke="#1c1917" stroke-width="2" />
                <circle cx="182" cy="54" r="3.2" fill="#e7e5e4" />
              </g>

              <!-- Film Strip Path between Reels -->
              <path d="M72,100 Q112,118 145,112 T182,96" fill="none" stroke="#1f1d1b" stroke-width="4" stroke-dasharray="4 3" />

              <!-- Projector Main Casting + Glowing Incandescent Slits -->
              <rect x="76" y="108" width="112" height="76" rx="8" fill="url(#projMetal)" stroke="#78716c" stroke-width="1.5" />
              <rect x="118" y="96" width="28" height="12" rx="3" fill="#3f3b38" stroke="#78716c" stroke-width="1" />
              <g class="cinema-lamp-slit" fill="#fb923c">
                <rect x="116" y="122" width="4" height="32" rx="1.5" />
                <rect x="124" y="122" width="4" height="32" rx="1.5" />
                <rect x="132" y="122" width="4" height="32" rx="1.5" />
                <rect x="140" y="122" width="4" height="32" rx="1.5" />
                <rect x="148" y="122" width="4" height="32" rx="1.5" />
              </g>

              <!-- Projection Lens Barrel -->
              <polygon points="188,128 218,122 218,154 188,148" fill="#57534e" stroke="#a8a29e" stroke-width="1.5" />
              <ellipse cx="218" cy="138" rx="4" ry="16" fill="#fef3c7" opacity="0.88" />

              <!-- Heavy Cast Base -->
              <path d="M58,184 L204,184 L216,204 L46,204 Z" fill="url(#projMetal)" stroke="#78716c" stroke-width="1.5" />
              <circle cx="72" cy="166" r="20" fill="#292524" stroke="#78716c" stroke-width="2" />
              <line x1="72" y1="166" x2="104" y2="112" stroke="#1c1917" stroke-width="3.5" />
            </svg>
            <div class="cinema-wood-table"></div>
          </div>
          <div class="mt-2.5 flex items-center gap-3">
            <button type="button" onclick="psStepCinemaSlide(-1)" class="px-2.5 py-1 rounded-full border border-white/18 bg-black/45 hover:bg-white/15 text-xs text-amber-100 cursor-pointer">◀ Prev</button>
            <span class="cinema-scrub-hint">Swipe Reels to Scrub</span>
            <button type="button" onclick="psStepCinemaSlide(1)" class="px-2.5 py-1 rounded-full border border-white/18 bg-black/45 hover:bg-white/15 text-xs text-amber-100 cursor-pointer">Next ▶</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function psInitCinemaAfterRender() {
  psRenderCinemaSlideContent();
  psStartCinemaCountdown();
  psStartCinemaDustBeamCanvas();
  psBindCinemaReelScrubbing();
  psStartCinemaReelLoop();
}

function psStartCinemaCountdown() {
  clearInterval(psCinemaCountdownTimer);
  const overlay = document.getElementById('cinema-countdown-overlay');
  const digitEl = document.getElementById('cinema-countdown-digit');
  if (!overlay || !digitEl) return;
  overlay.classList.remove('hidden');
  let step = 3;
  digitEl.textContent = '3';
  psPlaySynthTone('beep');
  psCinemaCountdownTimer = setInterval(() => {
    step -= 1;
    if (step >= 1) {
      digitEl.textContent = String(step);
      psPlaySynthTone('beep');
    } else {
      clearInterval(psCinemaCountdownTimer);
      psCinemaCountdownTimer = null;
      overlay.classList.add('hidden');
      psPlaySynthTone('start');
    }
  }, 850);
}

function psSkipCinemaCountdown() {
  clearInterval(psCinemaCountdownTimer);
  psCinemaCountdownTimer = null;
  const overlay = document.getElementById('cinema-countdown-overlay');
  if (overlay) overlay.classList.add('hidden');
}

function psRenderCinemaSlideContent() {
  const slide = psCinemaSlides[psCinemaIdx];
  const slot = document.getElementById('cinema-media-slot');
  const capEl = document.getElementById('cinema-caption-text');
  const dateEl = document.getElementById('cinema-date-text');
  const badgeEl = document.getElementById('cinema-counter-badge');
  if (!slide || !slot) return;

  psCinemaVideoPlaying = false;
  if (slide.isVideo) {
    slot.innerHTML = `
      <video
        id="cinema-active-video"
        src="${escapeHtmlSafely(slide.src)}${slide.src.includes('#') ? '' : '#t=0.1'}"
        ${slide.poster ? `poster="${escapeHtmlSafely(slide.poster)}"` : ''}
        controls
        playsinline
        preload="${slide.poster ? 'none' : 'metadata'}"
        class="cinema-screen-media"
      ></video>
    `;
    const vid = document.getElementById('cinema-active-video');
    if (vid) {
      vid.addEventListener('play', () => { psCinemaVideoPlaying = true; });
      vid.addEventListener('pause', () => { psCinemaVideoPlaying = false; });
      vid.addEventListener('ended', () => { psCinemaVideoPlaying = false; });
    }
  } else {
    slot.innerHTML = `<img src="${escapeHtmlSafely(slide.src)}" alt="Screening slide" class="cinema-screen-media" />`;
  }

  if (capEl) capEl.textContent = slide.caption || `${slide.authorName}'s Memory`;
  if (dateEl) dateEl.textContent = slide.date || '';
  if (badgeEl) badgeEl.textContent = `REEL ${String(psCinemaIdx + 1).padStart(2, '0')} / ${String(psCinemaSlides.length).padStart(2, '0')}`;

  // Adjust left supply & right take-up film spool thickness dynamically
  const ratio = psCinemaSlides.length > 1 ? psCinemaIdx / (psCinemaSlides.length - 1) : 0.5;
  const spoolL = document.getElementById('cinema-spool-left');
  const spoolR = document.getElementById('cinema-spool-right');
  if (spoolL) spoolL.setAttribute('r', String((38 - ratio * 18).toFixed(1)));
  if (spoolR) spoolR.setAttribute('r', String((18 + ratio * 18).toFixed(1)));
}

function psStepCinemaSlide(delta, targetDeltaAngle = 42) {
  if (!psCinemaSlides.length) return;
  const next = (psCinemaIdx + delta + psCinemaSlides.length) % psCinemaSlides.length;
  if (next === psCinemaIdx && psCinemaSlides.length === 1) return;
  psCinemaIdx = next;
  psCinemaReelAngle += (delta >= 0 ? targetDeltaAngle : -targetDeltaAngle);
  psPlaySynthTone('click');
  psRenderCinemaSlideContent();
}

function psOpenCurrentCinemaFullscreen() {
  const slide = psCinemaSlides[psCinemaIdx];
  if (!slide) return;
  if (!slide.isVideo && typeof openImageLightbox === 'function') {
    openImageLightbox([{ src: slide.src, caption: slide.caption }], 0);
  } else {
    window.open(slide.src, '_blank', 'noopener');
  }
}

function psBindCinemaReelScrubbing() {
  const rig = document.getElementById('cinema-projector-rig');
  const stage = document.getElementById('cinema-stage-wrap');
  const grid = document.getElementById('cinema-theater-grid');
  if (!rig) return;

  let dragging = false;
  let lastX = 0;
  let accumPx = 0;

  rig.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    accumPx = 0;
    try { rig.setPointerCapture(e.pointerId); } catch (_e) {}
  });
  rig.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    psCinemaReelAngle += dx * 1.4;
    psCinemaInertia = dx * 0.45;
    accumPx += dx;
    if (Math.abs(accumPx) >= 42) {
      const steps = accumPx > 0 ? 1 : -1;
      accumPx = 0;
      psStepCinemaSlide(steps, 0);
    }
  });
  const endDrag = () => { dragging = false; };
  rig.addEventListener('pointerup', endDrag);
  rig.addEventListener('pointercancel', endDrag);

  if (stage) {
    stage.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) + Math.abs(e.deltaX) < 12) return;
      e.preventDefault();
      const dir = (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) > 0 ? 1 : -1;
      psStepCinemaSlide(dir, 36);
    }, { passive: false });

    // Subtle 3D tilt parallax on mouse move
    stage.addEventListener('mousemove', (e) => {
      if (!grid) return;
      const rect = stage.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 6;
      const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 4;
      const projCol = document.getElementById('cinema-projector-col');
      const scrCol = document.getElementById('cinema-screen-col');
      if (projCol) projCol.style.transform = `translateZ(34px) rotateY(${8 + nx}deg) rotateX(${-ny * 0.6}deg)`;
      if (scrCol) scrCol.style.transform = `translateZ(-20px) rotateY(${-6 + nx * 0.6}deg) rotateX(${-ny * 0.4}deg)`;
    });
  }
}

function psStartCinemaReelLoop() {
  cancelAnimationFrame(psCinemaSpinRaf);
  const loop = () => {
    if (!psOverlayOpen || psCoupleMomentMode !== 'cinema' || psTab !== 'moment') {
      psCinemaSpinRaf = 0;
      return;
    }
    if (psCinemaVideoPlaying) {
      psCinemaReelAngle += 1.25;
    } else if (Math.abs(psCinemaInertia) > 0.1) {
      psCinemaReelAngle += psCinemaInertia;
      psCinemaInertia *= 0.92;
    }
    const left = document.getElementById('cinema-reel-left');
    const right = document.getElementById('cinema-reel-right');
    if (left) left.style.transform = `rotate(${psCinemaReelAngle}deg)`;
    if (right) right.style.transform = `rotate(${psCinemaReelAngle}deg)`;
    psCinemaSpinRaf = requestAnimationFrame(loop);
  };
  psCinemaSpinRaf = requestAnimationFrame(loop);
}

function psStartCinemaDustBeamCanvas() {
  cancelAnimationFrame(psCinemaDustRaf);
  const canvas = document.getElementById('cinema-dust-canvas');
  const stage = document.getElementById('cinema-stage-wrap');
  if (!canvas || !stage) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dust = Array.from({ length: 42 }, () => ({
    t: Math.random(),
    s: (Math.random() - 0.5) * 0.9,
    r: 0.7 + Math.random() * 1.7,
    v: 0.08 + Math.random() * 0.14,
    phase: Math.random() * Math.PI * 2
  }));

  const beamColors = [
    '255, 244, 224',
    '253, 224, 185',
    '244, 208, 226',
    '219, 234, 254'
  ];

  let last = performance.now();
  const renderBeam = (now) => {
    if (!psOverlayOpen || psCoupleMomentMode !== 'cinema' || psTab !== 'moment') {
      psCinemaDustRaf = 0;
      return;
    }
    const rect = stage.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    if (canvas.width !== Math.floor(w) || canvas.height !== Math.floor(h)) {
      canvas.width = Math.floor(w);
      canvas.height = Math.floor(h);
    }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    ctx.clearRect(0, 0, w, h);

    const isWide = w >= 820;
    const lx = isWide ? w * 0.25 : w * 0.5;
    const ly = isWide ? h * 0.62 : h * 0.66;
    const sx = isWide ? w * 0.7 : w * 0.5;
    const sy = isWide ? h * 0.36 : h * 0.28;
    const sw = isWide ? w * 0.24 : w * 0.42;
    const sh = isWide ? h * 0.24 : h * 0.16;

    const rgb = beamColors[psCinemaIdx % beamColors.length];
    const grad = ctx.createLinearGradient(lx, ly, sx, sy);
    grad.addColorStop(0, `rgba(${rgb}, 0.46)`);
    grad.addColorStop(0.55, `rgba(${rgb}, 0.18)`);
    grad.addColorStop(1, `rgba(${rgb}, 0.03)`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(lx - 4, ly - 4);
    ctx.lineTo(sx - sw, sy - sh);
    ctx.lineTo(sx + sw, sy + sh);
    ctx.lineTo(lx + 4, ly + 4);
    ctx.closePath();
    ctx.fill();

    for (let i = 0; i < dust.length; i++) {
      const p = dust[i];
      p.phase += dt * 1.6;
      p.t += p.v * dt;
      if (p.t > 1) p.t = 0.05;
      const px = lx + (sx - lx) * p.t + p.s * sw * p.t * 0.8 + Math.sin(p.phase) * 4;
      const py = ly + (sy - ly) * p.t + p.s * sh * p.t * 0.8 + Math.cos(p.phase) * 3;
      const alpha = Math.sin(p.t * Math.PI) * 0.65;
      ctx.fillStyle = `rgba(255, 250, 235, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(px, py, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    psCinemaDustRaf = requestAnimationFrame(renderBeam);
  };
  psCinemaDustRaf = requestAnimationFrame(renderBeam);
}

function psStopCinemaProjector() {
  clearInterval(psCinemaCountdownTimer);
  psCinemaCountdownTimer = null;
  cancelAnimationFrame(psCinemaDustRaf);
  psCinemaDustRaf = 0;
  cancelAnimationFrame(psCinemaSpinRaf);
  psCinemaSpinRaf = 0;
  psCinemaVideoPlaying = false;
}
