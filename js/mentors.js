/* ==========================================================================
   MENTORS GALLERY — DARK MUSEUM EXHIBITION (PORTRAIT GALLERY & LEARNING PATH)
   - Dedicated dark museum aesthetic (independent of Light/Dark toggle)
   - Strictly ungrouped / bottom-up archive (no categories or discipline tags)
   - Admin can switch Gallery / Path layout, edit exhibition title & subtitle,
     reorder entries (↑/↓), hide drafts, and link Note entries
   - Public dossier modal embeds linked Notes (primary) + subtle Moments backlinks
   ========================================================================== */

const MENTORS_PUBLIC_CACHE_KEY = 'rudy_mentors_public_v1';

let mentorsList = (() => {
  try {
    const raw = localStorage.getItem(MENTORS_PUBLIC_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(m => m && !m.hidden);
      }
    }
  } catch (_e) {}
  return [];
})();

let hasFetchedMentorsList = false;
let mentorsHasSyncedAdminList = false;
let isMentorsGalleryOpen = false;
let isEditingMentorsHeaderMeta = false;
let activeMentorDetailId = null;
let mentorDetailOpenedFromGallery = false;
let activeMentorEditorId = null; // null | '__new__' | mentor.id
let selectedMentorAvatarFile = null;
let selectedMentorAvatarPreviewUrl = '';
let selectedMentorRemoveAvatar = false;
let selectedMentorNoteIds = [];
let mentorNotePickerOpen = false;
let mentorNotePickerQuery = '';

function getMentorGalleryTitleSafe() {
  if (typeof getMentorsGalleryTitle === 'function') return getMentorsGalleryTitle();
  return (siteConfig && siteConfig.mentorsTitle) ? String(siteConfig.mentorsTitle).trim() : 'Guiding Lights';
}

function getMentorGallerySubtitleSafe() {
  if (typeof getMentorsGallerySubtitle === 'function') return getMentorsGallerySubtitle();
  return (siteConfig && siteConfig.mentorsSubtitle)
    ? String(siteConfig.mentorsSubtitle).trim()
    : 'Those who lit the way along my self-study journey.';
}

function getEffectiveMentorsLayoutMode() {
  if (typeof sanitizeMentorsLayoutMode === 'function') {
    return sanitizeMentorsLayoutMode(siteConfig && siteConfig.mentorsLayoutMode, 'gallery');
  }
  return (siteConfig && siteConfig.mentorsLayoutMode === 'path') ? 'path' : 'gallery';
}

function getVisibleMentorsList() {
  return isAuthorAuthenticated
    ? mentorsList
    : mentorsList.filter(m => m && !m.hidden);
}

function getMentorInitials(name) {
  const clean = String(name || 'M').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase() || 'M';
}

function persistMentorsPublicCacheOnly() {
  try {
    const publicOnly = mentorsList
      .filter(m => m && !m.hidden)
      .map(m => ({
        id: m.id,
        name: m.name,
        avatarUrl: m.avatarUrl || '',
        epithet: m.epithet || '',
        discovered: m.discovered || '',
        bio: m.bio || '',
        workTitle: m.workTitle || '',
        workDesc: m.workDesc || '',
        takeaway: m.takeaway || '',
        linkedNoteIds: Array.isArray(m.linkedNoteIds) ? m.linkedNoteIds : [],
        createdAt: m.createdAt || '',
        updatedAt: m.updatedAt || ''
      }));
    localStorage.setItem(MENTORS_PUBLIC_CACHE_KEY, JSON.stringify(publicOnly));
  } catch (_e) {}
}

async function fetchMentorsList(force = false) {
  if (hasFetchedMentorsList && !force) return;
  hasFetchedMentorsList = true;
  try {
    const headers = {};
    const token = typeof getAuthorAccessTokenSafe === 'function'
      ? await getAuthorAccessTokenSafe()
      : '';
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    } else {
      const client = ensureSupabaseClient();
      if (isAuthorAuthenticated && client) {
        const { data: sData } = await client.auth.getSession();
        const fallbackToken = sData && sData.session ? sData.session.access_token : '';
        if (fallbackToken) headers['Authorization'] = `Bearer ${fallbackToken}`;
      }
    }

    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/mentors`, {
      headers,
      cache: 'no-store'
    });
    if (!res.ok) {
      hasFetchedMentorsList = false;
      return;
    }
    const data = await res.json();
    if (Array.isArray(data)) {
      mentorsHasSyncedAdminList = Boolean(headers['Authorization']);
      if (mentorsHasSyncedAdminList && typeof mentorsNeedsAdminRefresh !== 'undefined') {
        mentorsNeedsAdminRefresh = false;
      }
      mentorsList = data;
      persistMentorsPublicCacheOnly();
      if (isMentorsGalleryOpen) {
        renderMentorsGalleryStage();
      }
      if (activeMentorDetailId) {
        refreshActiveMentorDetailModal();
      }
      if (typeof refreshMomentLinkedMentorSlots === 'function') {
        refreshMomentLinkedMentorSlots();
      }
    }
  } catch (err) {
    hasFetchedMentorsList = false;
    console.warn('Mentors list sync skipped:', err);
  }
}

async function saveMentorsListToR2(updatedMentors, opts = {}) {
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated) {
    throw new Error('Author login required.');
  }
  if (!opts.forceOverwrite && !mentorsHasSyncedAdminList) {
    fetchMentorsList(true);
    throw new Error('Mentors list is still syncing Admin details — please click Save again in 1 second.');
  }
  const { data: sData } = await client.auth.getSession();
  const accessToken = sData && sData.session ? sData.session.access_token : '';

  const headers = {
    'Authorization': `Bearer ${accessToken}`,
    'Content-Type': 'application/json'
  };
  if (opts.forceOverwrite) {
    headers['X-Confirm-Bulk-Shrink'] = '1';
  }

  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/mentors`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(updatedMentors)
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error || `Save failed (${res.status})`);
  }
  return json;
}

function handleMentorsAuthLogout() {
  mentorsHasSyncedAdminList = false;
  isEditingMentorsHeaderMeta = false;
  if (activeMentorEditorId) closeMentorEditorModal();
  mentorsList = mentorsList.filter(m => m && !m.hidden);
  persistMentorsPublicCacheOnly();
  if (activeMentorDetailId) {
    const stillVisible = mentorsList.find(m => m.id === activeMentorDetailId);
    if (!stillVisible) {
      closeMentorDetailModal();
    } else {
      refreshActiveMentorDetailModal();
    }
  }
  if (isMentorsGalleryOpen) {
    renderMentorsGalleryStage();
  }
  if (typeof refreshMomentLinkedMentorSlots === 'function') {
    refreshMomentLinkedMentorSlots();
  }
}

/* ========================================================================
   LINKED NOTES & MOMENTS BACKLINK RESOLUTION (STRICT HIDDEN/LOCK ISOLATION)
   ======================================================================== */
function isWorkNoteFolderHiddenForId(folderId) {
  if (!folderId || typeof wsVault === 'undefined' || !wsVault || !Array.isArray(wsVault.folders)) {
    return false;
  }
  const folder = wsVault.folders.find(f => String(f.id) === String(folderId));
  return Boolean(folder && folder.hidden);
}

function getVisibleLinkedNotesForMentor(mentor) {
  if (!mentor || !Array.isArray(mentor.linkedNoteIds) || mentor.linkedNoteIds.length === 0) {
    return [];
  }
  if (typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser()) {
    return [];
  }
  if (typeof wsVault === 'undefined' || !wsVault || !Array.isArray(wsVault.notes)) {
    return [];
  }
  const noteMap = new Map(wsVault.notes.map(n => [String(n.id), n]));
  const result = [];
  for (const nid of mentor.linkedNoteIds) {
    const note = noteMap.get(String(nid));
    if (!note) continue;
    const isHidden = Boolean(note.hidden) || isWorkNoteFolderHiddenForId(note.folderId);
    if (isHidden && !isAuthorAuthenticated) continue;
    result.push({
      id: note.id,
      title: note.title || 'Untitled Note',
      zettelId: note.zettelId || '',
      isHidden
    });
  }
  return result;
}

function getVisibleBacklinkedMomentsForMentor(mentorId) {
  if (!mentorId || typeof getAllMomentsPosts !== 'function') return [];
  const targetId = String(mentorId);
  const allPosts = getAllMomentsPosts();
  const matched = [];
  for (const p of allPosts) {
    if (!p || String(p.linkedMentorId || '') !== targetId) continue;
    if (p.isHidden && !isAuthorAuthenticated) continue;
    matched.push(p);
  }
  return matched;
}

async function ensureNotesVaultForMentors() {
  if (typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser()) return;
  try {
    if (typeof loadFeatureModule === 'function') {
      await loadFeatureModule('work');
    }
    if (typeof wsHasFetchedCloudVault !== 'undefined' && !wsHasFetchedCloudVault && typeof wsFetchVaultFromR2 === 'function') {
      await wsFetchVaultFromR2();
    }
    if (isMentorsGalleryOpen) renderMentorsGalleryStage();
    if (activeMentorDetailId) refreshActiveMentorDetailModal();
    if (activeMentorEditorId) renderMentorNotePickerSection();
  } catch (_e) {}
}

async function ensureMomentsForMentorBacklinks() {
  try {
    if (typeof loadFeatureModule === 'function') {
      await loadFeatureModule('moment');
    }
    if (typeof hasFetchedLiveMoments !== 'undefined' && !hasFetchedLiveMoments && typeof fetchLiveMoments === 'function') {
      await fetchLiveMoments();
    }
    if (activeMentorDetailId) refreshActiveMentorDetailModal();
  } catch (_e) {}
}

/* ========================================================================
   FULL-SCREEN DARK MUSEUM GALLERY
   ======================================================================== */
function openMentorsGalleryFromProfile(event, skipTransition = false, focusMentorId = '') {
  if (event && typeof event.preventDefault === 'function') {
    event.preventDefault();
  }
  const overlay = document.getElementById('mentors-gallery-overlay');
  if (!overlay) return;

  isMentorsGalleryOpen = true;
  isEditingMentorsHeaderMeta = false;
  document.body.classList.add('mentors-gallery-lock');

  overlay.classList.remove('hidden');
  overlay.scrollTop = 0;

  renderMentorsGalleryStage();

  if (skipTransition) {
    overlay.style.opacity = '1';
  } else {
    overlay.style.opacity = '0';
    requestAnimationFrame(() => {
      overlay.style.transition = 'opacity 0.34s cubic-bezier(0.22, 1, 0.36, 1)';
      overlay.style.opacity = '1';
    });
  }

  if (typeof syncRouteHash === 'function') syncRouteHash(true);
  if (typeof updateDocumentTitle === 'function') updateDocumentTitle();

  // Sync latest list from R2
  fetchMentorsList(true);

  if (focusMentorId) {
    setTimeout(() => {
      if (isMentorsGalleryOpen) {
        openMentorDetailModal(focusMentorId, { fromGallery: true });
      }
    }, 80);
  }
}

function closeMentorsGallery(fromRouteNav = false) {
  const overlay = document.getElementById('mentors-gallery-overlay');
  isMentorsGalleryOpen = false;
  isEditingMentorsHeaderMeta = false;
  document.body.classList.remove('mentors-gallery-lock');

  if (activeMentorEditorId) closeMentorEditorModal(true);
  if (activeMentorDetailId) closeMentorDetailModal(true);

  if (overlay) {
    overlay.style.transition = 'opacity 0.24s ease';
    overlay.style.opacity = '0';
    setTimeout(() => {
      if (!isMentorsGalleryOpen) {
        overlay.classList.add('hidden');
      }
    }, 240);
  }

  if (!fromRouteNav && typeof syncRouteHash === 'function') {
    syncRouteHash(true);
  }
  if (typeof updateDocumentTitle === 'function') {
    updateDocumentTitle();
  }
}

async function setMentorsLayoutMode(mode) {
  if (!isAuthorAuthenticated) return;
  const nextMode = mode === 'path' ? 'path' : 'gallery';
  if (getEffectiveMentorsLayoutMode() === nextMode) return;
  if (siteConfig) siteConfig.mentorsLayoutMode = nextMode;
  renderMentorsGalleryStage();
  if (typeof saveSiteConfigToR2 === 'function') {
    await saveSiteConfigToR2({ mentorsLayoutMode: nextMode }).catch(() => {});
  }
}

function toggleMentorsHeaderEditor(open) {
  if (!isAuthorAuthenticated) return;
  isEditingMentorsHeaderMeta = Boolean(open);
  renderMentorsGalleryStage();
  if (isEditingMentorsHeaderMeta) {
    setTimeout(() => {
      const inp = document.getElementById('mentors-header-title-input');
      if (inp) inp.focus();
    }, 40);
  }
}

async function saveMentorsHeaderMeta(event) {
  if (event && typeof event.preventDefault === 'function') event.preventDefault();
  if (!isAuthorAuthenticated) return;
  const titleInp = document.getElementById('mentors-header-title-input');
  const subInp = document.getElementById('mentors-header-subtitle-input');
  const saveBtn = document.getElementById('btn-save-mentors-header');
  const nextTitle = titleInp ? titleInp.value.trim().slice(0, 60) : '';
  const nextSubtitle = subInp ? subInp.value.trim().slice(0, 160) : '';
  if (!nextTitle) return;

  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';
  }
  try {
    if (typeof saveSiteConfigToR2 === 'function') {
      await saveSiteConfigToR2({
        mentorsTitle: nextTitle,
        mentorsSubtitle: nextSubtitle
      });
    }
    isEditingMentorsHeaderMeta = false;
    renderMentorsGalleryStage();
    if (typeof updateDocumentTitle === 'function') updateDocumentTitle();
    if (typeof refreshMomentLinkedMentorSlots === 'function') refreshMomentLinkedMentorSlots();
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Title';
    }
  }
}

async function moveMentorOrder(mentorId, delta) {
  if (!isAuthorAuthenticated) return;
  const idx = mentorsList.findIndex(m => String(m.id) === String(mentorId));
  if (idx < 0) return;
  const targetIdx = idx + delta;
  if (targetIdx < 0 || targetIdx >= mentorsList.length) return;
  const reordered = mentorsList.slice();
  const [item] = reordered.splice(idx, 1);
  reordered.splice(targetIdx, 0, item);
  const prev = mentorsList;
  mentorsList = reordered;
  renderMentorsGalleryStage();
  try {
    const saved = await saveMentorsListToR2(reordered);
    if (saved && Array.isArray(saved.mentors)) {
      mentorsList = saved.mentors;
    }
    persistMentorsPublicCacheOnly();
    renderMentorsGalleryStage();
  } catch (err) {
    mentorsList = prev;
    renderMentorsGalleryStage();
    alert((err && err.message) || 'Failed to reorder mentors.');
  }
}

function buildMentorPortraitMarkup(mentor, className = 'w-full h-full object-cover object-top') {
  const safeName = escapeHtmlSafely(mentor && mentor.name ? mentor.name : 'Mentor');
  const safeUrl = typeof sanitizeSafeMediaUrl === 'function' ? sanitizeSafeMediaUrl(mentor && mentor.avatarUrl, '') : '';
  const initials = escapeHtmlSafely(getMentorInitials(mentor && mentor.name));
  if (safeUrl) {
    return `
      <img
        src="${escapeHtmlSafely(safeUrl)}"
        alt="${safeName}"
        loading="lazy"
        decoding="async"
        onerror="this.style.display='none'; if (this.nextElementSibling) this.nextElementSibling.style.display='flex';"
        class="${className}"
      />
      <div style="display:none;" class="mentor-portrait-fallback w-full h-full items-center justify-center">
        <span class="font-serif-museum text-4xl sm:text-5xl font-light tracking-widest text-[#e4d4a7]/75">${initials}</span>
      </div>
    `;
  }
  return `
    <div class="mentor-portrait-fallback w-full h-full flex items-center justify-center">
      <span class="font-serif-museum text-4xl sm:text-5xl font-light tracking-widest text-[#e4d4a7]/75">${initials}</span>
    </div>
  `;
}

function renderMentorsGalleryStage() {
  const root = document.getElementById('mentors-gallery-overlay');
  if (!root) return;

  const visibleList = getVisibleMentorsList();
  const hiddenCount = isAuthorAuthenticated ? mentorsList.filter(m => m && m.hidden).length : 0;
  const layoutMode = getEffectiveMentorsLayoutMode();
  const title = getMentorGalleryTitleSafe();
  const subtitle = getMentorGallerySubtitleSafe();
  const countLabel = String(visibleList.length).padStart(2, '0');
  const hasAnyNotesLinked = visibleList.some(m => Array.isArray(m.linkedNoteIds) && m.linkedNoteIds.length > 0);
  if (hasAnyNotesLinked && (typeof wsVault === 'undefined' || !wsVault)) {
    ensureNotesVaultForMentors();
  }

  const topbarControls = `
    <div class="flex items-center gap-2 shrink-0">
      ${isAuthorAuthenticated ? `
        <div class="inline-flex items-center p-0.5 rounded-full border border-white/14 bg-white/[0.04]" role="group" aria-label="Layout Mode">
          <button
            type="button"
            onclick="setMentorsLayoutMode('gallery')"
            class="px-2.5 py-1 rounded-full text-[11px] font-mono-code transition cursor-pointer ${layoutMode === 'gallery' ? 'bg-[#e4d4a7] text-[#14130f] font-medium' : 'text-[#a8a59e] hover:text-[#f3f1ec]'}"
          >Gallery</button>
          <button
            type="button"
            onclick="setMentorsLayoutMode('path')"
            class="px-2.5 py-1 rounded-full text-[11px] font-mono-code transition cursor-pointer ${layoutMode === 'path' ? 'bg-[#e4d4a7] text-[#14130f] font-medium' : 'text-[#a8a59e] hover:text-[#f3f1ec]'}"
          >Path</button>
        </div>
        <button
          type="button"
          onclick="openMentorEditorModal('__new__')"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-mono-code border border-[#e4d4a7]/45 bg-[#e4d4a7]/12 text-[#e4d4a7] hover:bg-[#e4d4a7]/22 transition cursor-pointer"
        >
          <span>+</span>
          <span class="hidden sm:inline">Add Mentor</span>
        </button>
      ` : ''}
      <button
        type="button"
        onclick="closeMentorsGallery()"
        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-white/14 bg-white/[0.05] font-mono-code text-xs text-[#d9d6ce] hover:border-white/30 hover:text-[#f3f1ec] transition cursor-pointer"
      >
        <span>←</span>
        <span>Profile</span>
      </button>
    </div>
  `;

  const headerHtml = isEditingMentorsHeaderMeta && isAuthorAuthenticated
    ? `
      <form onsubmit="saveMentorsHeaderMeta(event)" class="mentor-header-edit-card max-w-xl mx-auto rounded-2xl p-4 sm:p-5 text-left space-y-3">
        <div class="flex items-center justify-between">
          <span class="font-mono-code text-[11px] tracking-[0.16em] uppercase text-[#e4d4a7]">Edit Exhibition Title</span>
          <span class="text-[11px] text-[#8f8d87]">Saved to cloud</span>
        </div>
        <input
          id="mentors-header-title-input"
          type="text"
          maxlength="60"
          required
          value="${escapeHtmlSafely(title)}"
          placeholder="Guiding Lights"
          class="mentor-input font-serif-museum text-xl"
        />
        <input
          id="mentors-header-subtitle-input"
          type="text"
          maxlength="160"
          value="${escapeHtmlSafely(subtitle)}"
          placeholder="Those who lit the way along my self-study journey."
          class="mentor-input font-serif-museum italic"
        />
        <div class="flex items-center justify-end gap-2 pt-1">
          <button type="button" onclick="toggleMentorsHeaderEditor(false)" class="px-3.5 py-1.5 rounded-full text-xs border border-white/14 text-[#b5b2aa] hover:text-[#f3f1ec] cursor-pointer">Cancel</button>
          <button id="btn-save-mentors-header" type="submit" class="px-4 py-1.5 rounded-full text-xs font-medium bg-[#e4d4a7] text-[#14130f] hover:bg-[#f2e5bf] transition cursor-pointer">Save Title</button>
        </div>
      </form>
    `
    : `
      <div class="inline-flex items-center gap-2 mb-3">
        <span class="w-6 h-px bg-[#e4d4a7]/40"></span>
        <span class="font-mono-code text-[11px] tracking-[0.2em] uppercase text-[#e4d4a7]/85">Permanent Collection</span>
        <span class="w-6 h-px bg-[#e4d4a7]/40"></span>
      </div>
      <h1 class="font-serif-museum text-4xl sm:text-5xl font-light tracking-[-0.015em] text-[#f3f1ec] leading-tight">
        ${escapeHtmlSafely(title)}
      </h1>
      ${subtitle ? `
        <p class="font-serif-museum italic text-base sm:text-lg text-[#a8a59e] mt-3 leading-relaxed">
          ${escapeHtmlSafely(subtitle)}
        </p>
      ` : ''}
      ${isAuthorAuthenticated ? `
        <div class="mt-4">
          <button
            type="button"
            onclick="toggleMentorsHeaderEditor(true)"
            class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-mono-code border border-white/14 bg-white/[0.04] text-[#e4d4a7]/90 hover:border-[#e4d4a7]/45 transition cursor-pointer"
          >
            <span>✎</span>
            <span>Edit Title</span>
          </button>
        </div>
      ` : ''}
    `;

  let bodyHtml = '';
  if (visibleList.length === 0) {
    bodyHtml = `
      <div class="mentor-empty-card max-w-md mx-auto rounded-3xl p-10 sm:p-12 text-center space-y-4">
        <div class="w-12 h-12 mx-auto rounded-full border border-[#e4d4a7]/30 bg-[#e4d4a7]/8 flex items-center justify-center text-[#e4d4a7] text-lg">✦</div>
        <div class="space-y-1.5">
          <h2 class="font-serif-museum text-2xl font-light text-[#f3f1ec]">
            ${hasFetchedMentorsList ? 'Collection in progress.' : 'Opening gallery...'}
          </h2>
          <p class="text-xs text-[#96948e] leading-relaxed">
            ${hasFetchedMentorsList
              ? (isAuthorAuthenticated ? 'Add the first teacher who lit the way along your self-study journey.' : 'No portraits have been hung in this exhibition yet.')
              : 'Fetching the latest archive from the cloud.'}
          </p>
        </div>
        ${isAuthorAuthenticated && hasFetchedMentorsList ? `
          <button
            type="button"
            onclick="openMentorEditorModal('__new__')"
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium bg-[#e4d4a7] text-[#14130f] hover:bg-[#f2e5bf] transition cursor-pointer"
          >+ Add First Mentor</button>
        ` : ''}
      </div>
    `;
  } else if (layoutMode === 'path') {
    const rowsHtml = visibleList.map((m, idx) => {
      const num = String(idx + 1).padStart(2, '0');
      const fullIdx = mentorsList.findIndex(x => x.id === m.id);
      const visibleNotesCount = getVisibleLinkedNotesForMentor(m).length;
      const tickLabel = m.discovered ? `${num} · ${escapeHtmlSafely(m.discovered)}` : num;
      const safeId = escapeHtmlSafely(m.id);

      return `
        <div class="relative pl-7 sm:pl-10 pb-7 last:pb-2">
          <span class="mentor-path-dot" aria-hidden="true"></span>
          <div class="mb-2 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="font-mono-code text-[11px] tracking-[0.16em] text-[#e4d4a7]/85">${tickLabel}</span>
              ${m.hidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge">🔒 Hidden</span>` : ''}
            </div>
            ${isAuthorAuthenticated ? `
              <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" onclick="event.stopPropagation(); moveMentorOrder('${safeId}', -1)" ${fullIdx <= 0 ? 'disabled' : ''} title="Move Up" class="mentor-admin-mini-btn">↑</button>
                <button type="button" onclick="event.stopPropagation(); moveMentorOrder('${safeId}', 1)" ${fullIdx >= mentorsList.length - 1 ? 'disabled' : ''} title="Move Down" class="mentor-admin-mini-btn">↓</button>
                <button type="button" onclick="event.stopPropagation(); openMentorEditorModal('${safeId}')" class="mentor-admin-mini-btn is-gold">Edit</button>
              </div>
            ` : ''}
          </div>

          <article
            role="button"
            tabindex="0"
            onclick="openMentorDetailModal('${safeId}', { fromGallery: true })"
            onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openMentorDetailModal('${safeId}', { fromGallery: true }); }"
            class="mentor-portrait-card ${m.hidden && isAuthorAuthenticated ? 'is-hidden-draft' : ''} group rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row gap-4 sm:gap-6 cursor-pointer"
          >
            <div class="w-full sm:w-32 md:w-36 aspect-[3/4] rounded-xl overflow-hidden bg-[#121318] shrink-0">
              ${buildMentorPortraitMarkup(m, 'mentor-portrait-reveal mentor-portrait-zoom w-full h-full object-cover object-top')}
            </div>

            <div class="flex-1 min-w-0 flex flex-col justify-between gap-3">
              <div class="space-y-1.5">
                <h2 class="font-serif-museum text-2xl sm:text-[26px] font-light text-[#f3f1ec] group-hover:text-[#fbf4e0] leading-tight">
                  ${escapeHtmlSafely(m.name)}
                </h2>
                ${m.epithet ? `<p class="text-xs text-[#a8a59e]">${escapeHtmlSafely(m.epithet)}</p>` : ''}
                ${m.bio ? `<p class="text-sm text-[#cfcbc2] leading-relaxed mentor-clamp-2 pt-1">${escapeHtmlSafely(m.bio)}</p>` : ''}
              </div>

              <div class="space-y-2.5">
                ${m.workTitle ? `
                  <div class="mentor-landmark-inset rounded-xl px-3.5 py-2.5">
                    <div class="font-mono-code text-[10px] uppercase tracking-[0.12em] text-[#e4d4a7]/80 mb-0.5">Greatest Research</div>
                    <div class="font-serif-museum text-base text-[#f6f1e4] leading-snug">${escapeHtmlSafely(m.workTitle)}</div>
                  </div>
                ` : ''}

                <div class="flex items-center justify-between gap-3 text-xs text-[#a8a59e]">
                  <span>${visibleNotesCount > 0 ? `${visibleNotesCount} linked note${visibleNotesCount > 1 ? 's' : ''}` : ''}</span>
                  <span class="group-hover:text-[#e4d4a7] transition-colors">Read Dossier →</span>
                </div>
              </div>
            </div>
          </article>
        </div>
      `;
    }).join('');

    bodyHtml = `
      <div class="max-w-[840px] mx-auto">
        <div class="mentor-path-spine ml-2 sm:ml-4">
          ${rowsHtml}
        </div>
      </div>
    `;
  } else {
    const cardsHtml = visibleList.map((m, idx) => {
      const num = String(idx + 1).padStart(2, '0');
      const fullIdx = mentorsList.findIndex(x => x.id === m.id);
      const visibleNotesCount = getVisibleLinkedNotesForMentor(m).length;
      const safeId = escapeHtmlSafely(m.id);

      return `
        <article
          role="button"
          tabindex="0"
          onclick="openMentorDetailModal('${safeId}', { fromGallery: true })"
          onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openMentorDetailModal('${safeId}', { fromGallery: true }); }"
          class="mentor-portrait-card ${m.hidden && isAuthorAuthenticated ? 'is-hidden-draft' : ''} group rounded-2xl p-2.5 flex flex-col cursor-pointer"
        >
          <div class="relative aspect-[3/4] rounded-xl overflow-hidden bg-[#121318]">
            ${buildMentorPortraitMarkup(m, 'mentor-portrait-reveal mentor-portrait-zoom w-full h-full object-cover object-top')}
            <div class="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/55 via-black/10 to-transparent"></div>
            <span class="font-mono-code text-[11px] tracking-[0.14em] text-[#f3f1ec]/85 absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/55 border border-white/12">
              ${num}${m.discovered ? ` · ${escapeHtmlSafely(m.discovered)}` : ''}
            </span>
            ${m.hidden && isAuthorAuthenticated ? `
              <span class="rudy-hidden-badge absolute bottom-2.5 left-2.5">🔒 Hidden</span>
            ` : ''}
            ${isAuthorAuthenticated ? `
              <div class="absolute top-2.5 right-2.5 flex items-center gap-1">
                <button type="button" onclick="event.stopPropagation(); moveMentorOrder('${safeId}', -1)" ${fullIdx <= 0 ? 'disabled' : ''} title="Move Earlier" class="mentor-admin-overlay-btn">↑</button>
                <button type="button" onclick="event.stopPropagation(); moveMentorOrder('${safeId}', 1)" ${fullIdx >= mentorsList.length - 1 ? 'disabled' : ''} title="Move Later" class="mentor-admin-overlay-btn">↓</button>
                <button type="button" onclick="event.stopPropagation(); openMentorEditorModal('${safeId}')" class="mentor-admin-overlay-btn is-gold">Edit</button>
              </div>
            ` : ''}
          </div>

          <div class="px-1.5 pt-3.5 pb-1.5 flex-1 flex flex-col">
            <h2 class="font-serif-museum text-xl font-light text-[#f3f1ec] group-hover:text-[#fbf4e0] transition-colors leading-snug truncate">
              ${escapeHtmlSafely(m.name)}
            </h2>
            ${m.epithet ? `<p class="text-xs text-[#94918a] mt-1 truncate">${escapeHtmlSafely(m.epithet)}</p>` : ''}
            ${m.workTitle ? `
              <div class="mt-2.5 pt-2.5 border-t border-white/[0.07] text-xs text-[#e4d4a7]/85 truncate">
                ${escapeHtmlSafely(m.workTitle)}
              </div>
            ` : (visibleNotesCount > 0 ? `
              <div class="mt-2.5 pt-2.5 border-t border-white/[0.07] text-[11px] font-mono-code text-[#a8a59e]">
                ${visibleNotesCount} linked note${visibleNotesCount > 1 ? 's' : ''}
              </div>
            ` : '')}
          </div>
        </article>
      `;
    }).join('');

    bodyHtml = `
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-6">
        ${cardsHtml}
      </div>
    `;
  }

  root.innerHTML = `
    <div class="mentors-gallery-scroll">
      <div class="mentors-gallery-topbar sticky top-0 z-30">
        <div class="max-w-7xl mx-auto px-4 sm:px-7 py-3.5 flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="font-mono-code text-xs tracking-[0.16em] uppercase text-[#a8a59e] truncate">
              EXHIBITION · ${countLabel} PORTRAITS
            </span>
            ${hiddenCount > 0 ? `<span class="hidden sm:inline font-mono-code text-[11px] text-[#e4d4a7]/75">(+${hiddenCount} hidden)</span>` : ''}
          </div>
          ${topbarControls}
        </div>
      </div>

      <div class="max-w-7xl mx-auto px-4 sm:px-7 pt-10 sm:pt-12 pb-20">
        <header class="text-center max-w-2xl mx-auto pb-10 sm:pb-12">
          ${headerHtml}
          <div class="mentor-gold-hairline w-36 mx-auto mt-7"></div>
        </header>

        <section>
          ${bodyHtml}
        </section>
      </div>
    </div>
  `;
}

/* ========================================================================
   PUBLIC MENTOR DOSSIER READER MODAL (Primary Notes + Subtle Moments Backlinks)
   ======================================================================== */
function openMentorDetailModal(mentorId, opts = {}) {
  const mentor = mentorsList.find(m => String(m.id) === String(mentorId));
  if (!mentor) return;
  if (mentor.hidden && !isAuthorAuthenticated) return;

  const modal = document.getElementById('mentor-detail-modal');
  if (!modal) return;

  const wasHidden = modal.classList.contains('hidden');
  activeMentorDetailId = mentor.id;
  if (typeof opts.fromGallery === 'boolean') {
    mentorDetailOpenedFromGallery = opts.fromGallery;
  }

  refreshActiveMentorDetailModal();

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  if (wasHidden && typeof pushOverlayHistoryMarker === 'function') {
    pushOverlayHistoryMarker('mentor-detail');
  }
  if (typeof syncRouteHash === 'function') syncRouteHash(false);
  if (typeof updateDocumentTitle === 'function') updateDocumentTitle();

  // Lazily hydrate Notes (if linked) and Moments (for subtle backlinks)
  if (Array.isArray(mentor.linkedNoteIds) && mentor.linkedNoteIds.length > 0 && (typeof wsVault === 'undefined' || !wsVault)) {
    ensureNotesVaultForMentors();
  }
  if (typeof hasFetchedLiveMoments === 'undefined' || !hasFetchedLiveMoments) {
    ensureMomentsForMentorBacklinks();
  }
}

function closeMentorDetailModal(fromPopstate = false) {
  activeMentorDetailId = null;
  const modal = document.getElementById('mentor-detail-modal');
  if (!modal || modal.classList.contains('hidden')) {
    if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('mentor-detail');
    return;
  }
  if (fromPopstate) {
    if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('mentor-detail');
  } else if (typeof popOverlayHistoryMarker === 'function') {
    popOverlayHistoryMarker('mentor-detail');
  }
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  if (typeof syncRouteHash === 'function') syncRouteHash(false);
  if (typeof updateDocumentTitle === 'function') updateDocumentTitle();
}

function stepMentorDetailModal(delta) {
  const visible = getVisibleMentorsList();
  if (!activeMentorDetailId || visible.length <= 1) return;
  const idx = visible.findIndex(m => String(m.id) === String(activeMentorDetailId));
  if (idx < 0) return;
  const nextIdx = (idx + delta + visible.length) % visible.length;
  openMentorDetailModal(visible[nextIdx].id, { fromGallery: mentorDetailOpenedFromGallery });
}

function refreshActiveMentorDetailModal() {
  const panel = document.getElementById('mentor-detail-panel');
  if (!panel || !activeMentorDetailId) return;

  const visible = getVisibleMentorsList();
  const visIdx = visible.findIndex(m => String(m.id) === String(activeMentorDetailId));
  const mentor = visIdx >= 0 ? visible[visIdx] : mentorsList.find(m => String(m.id) === String(activeMentorDetailId));
  if (!mentor || (mentor.hidden && !isAuthorAuthenticated)) {
    closeMentorDetailModal(true);
    return;
  }

  const safeId = escapeHtmlSafely(mentor.id);
  const safeName = escapeHtmlSafely(mentor.name);
  const safeAvatarUrl = typeof sanitizeSafeMediaUrl === 'function' ? sanitizeSafeMediaUrl(mentor.avatarUrl, '') : '';
  const hasResearch = Boolean((mentor.workTitle && mentor.workTitle.trim()) || (mentor.workDesc && mentor.workDesc.trim()));
  const notesLocked = typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser();
  const linkedNotes = notesLocked ? [] : getVisibleLinkedNotesForMentor(mentor);
  const hasPendingNotes = !notesLocked && Array.isArray(mentor.linkedNoteIds) && mentor.linkedNoteIds.length > 0 && (typeof wsVault === 'undefined' || !wsVault);
  const backlinkedMoments = getVisibleBacklinkedMomentsForMentor(mentor.id);

  const prevMentor = visible.length > 1 && visIdx >= 0 ? visible[(visIdx - 1 + visible.length) % visible.length] : null;
  const nextMentor = visible.length > 1 && visIdx >= 0 ? visible[(visIdx + 1) % visible.length] : null;

  const notesSectionHtml = (linkedNotes.length > 0 || hasPendingNotes)
    ? `
      <div class="space-y-2.5 pt-1">
        <div class="flex items-center justify-between gap-2">
          <h3 class="font-mono-code text-[11px] tracking-[0.16em] uppercase text-[#e4d4a7]/85">Notes Inspired by Them</h3>
          ${linkedNotes.length > 0 ? `<span class="font-mono-code text-[10px] text-[#8a8882]">${linkedNotes.length}</span>` : ''}
        </div>
        ${hasPendingNotes
          ? `<p class="text-xs font-mono-code text-[#8a8882]">Loading linked notes...</p>`
          : `<div class="space-y-2">
              ${linkedNotes.map(n => `
                <button
                  type="button"
                  onclick="openNoteFromMentor('${escapeHtmlSafely(n.id)}')"
                  class="mentor-note-chip w-full text-left flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl cursor-pointer"
                >
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="text-[#e4d4a7] text-xs shrink-0" aria-hidden="true">↗</span>
                    ${n.zettelId ? `<span class="font-mono-code text-[10px] px-1.5 py-0.5 rounded bg-[#e4d4a7]/12 text-[#e4d4a7] shrink-0">${escapeHtmlSafely(n.zettelId)}</span>` : ''}
                    <span class="font-serif-museum text-[15px] text-[#f3f1ec] truncate">${escapeHtmlSafely(n.title)}</span>
                    ${n.isHidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge shrink-0">🔒</span>` : ''}
                  </div>
                  <span class="font-mono-code text-[10px] text-[#8f8d87] shrink-0">Note</span>
                </button>
              `).join('')}
            </div>`
        }
      </div>
    `
    : '';

  // Deliberately quiet & compact so Notes remain the visual centerpiece
  const momentsBacklinksHtml = backlinkedMoments.length > 0
    ? `
      <div class="pt-4 mt-2 border-t border-white/[0.06] space-y-2">
        <div class="font-mono-code text-[10px] tracking-[0.14em] uppercase text-[#7b7972]">
          Moments · ${backlinkedMoments.length}
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${backlinkedMoments.slice(0, 8).map(p => {
            const rawSnippet = String(p.rawContent || '').replace(/\s+/g, ' ').trim();
            const snippet = rawSnippet ? (rawSnippet.length > 28 ? rawSnippet.slice(0, 28) + '…' : rawSnippet) : 'View moment';
            const label = p.date ? `${p.date.split('·')[0].trim()} · ${snippet}` : snippet;
            return `
              <button
                type="button"
                onclick="openMomentFromMentor('${escapeHtmlSafely(String(p.dbId || ''))}')"
                class="mentor-moment-backlink-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] cursor-pointer max-w-full"
              >
                ${p.isHidden && isAuthorAuthenticated ? `<span aria-hidden="true">🔒</span>` : ''}
                <span class="truncate">${escapeHtmlSafely(label)}</span>
                <span class="text-[#7f7d76] shrink-0" aria-hidden="true">↗</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    `
    : '';

  panel.innerHTML = `
    <div class="flex items-center justify-between px-5 sm:px-7 py-4 border-b border-white/[0.08] shrink-0">
      <div class="flex items-center gap-2.5 min-w-0">
        <span class="font-mono-code text-[11px] tracking-[0.16em] uppercase text-[#e4d4a7]/90 truncate">
          ${escapeHtmlSafely(getMentorGalleryTitleSafe())}
        </span>
        ${mentor.discovered ? `<span class="text-white/20">·</span><span class="font-mono-code text-[11px] text-[#96948e]">${escapeHtmlSafely(mentor.discovered)}</span>` : ''}
        ${mentor.hidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge">🔒 Hidden</span>` : ''}
      </div>
      <div class="flex items-center gap-2 shrink-0">
        ${isAuthorAuthenticated ? `
          <button
            type="button"
            onclick="openMentorEditorModal('${safeId}')"
            class="px-3 py-1.5 rounded-full text-[11px] font-mono-code border border-[#e4d4a7]/45 bg-[#e4d4a7]/10 text-[#e4d4a7] hover:bg-[#e4d4a7]/22 transition cursor-pointer"
          >Edit</button>
        ` : ''}
        <button
          type="button"
          onclick="closeMentorDetailModal()"
          aria-label="Close dossier"
          class="w-8 h-8 rounded-full flex items-center justify-center border border-white/14 bg-white/[0.04] text-[#b5b2aa] hover:text-[#f3f1ec] hover:border-white/30 transition cursor-pointer"
        >✕</button>
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-12 overflow-y-auto max-h-[76vh]">
      <div class="md:col-span-5 p-5 sm:p-7 md:border-r border-white/[0.08] flex flex-col items-center md:items-stretch gap-3 bg-black/20">
        <div
          ${safeAvatarUrl ? `onclick="if (typeof openImageLightbox === 'function') openImageLightbox(['${escapeHtmlSafely(safeAvatarUrl)}'], 0, '${safeName}');"` : ''}
          class="w-44 md:w-full aspect-[3/4] rounded-2xl overflow-hidden border border-white/12 shadow-2xl bg-[#121318] ${safeAvatarUrl ? 'cursor-zoom-in' : ''}"
        >
          ${buildMentorPortraitMarkup(mentor, 'w-full h-full object-cover object-top')}
        </div>
      </div>

      <div class="md:col-span-7 p-5 sm:p-7 flex flex-col gap-5">
        <div>
          <h2 class="font-serif-museum text-3xl sm:text-4xl font-light text-[#f3f1ec] leading-tight">${safeName}</h2>
          ${mentor.epithet ? `<p class="text-sm text-[#a8a59e] mt-1.5">${escapeHtmlSafely(mentor.epithet)}</p>` : ''}
        </div>

        ${mentor.bio ? `
          <div class="space-y-1.5">
            <h3 class="font-mono-code text-[11px] tracking-[0.16em] uppercase text-[#8a8882]">Biography</h3>
            <p class="text-sm text-[#dcd8cf] leading-7 whitespace-pre-line">${escapeHtmlSafely(mentor.bio)}</p>
          </div>
        ` : ''}

        ${hasResearch ? `
          <div class="mentor-landmark-inset rounded-2xl p-4 sm:p-5 space-y-2">
            <div class="font-mono-code text-[10px] tracking-[0.15em] uppercase text-[#e4d4a7]">✦ Greatest Research</div>
            ${mentor.workTitle ? `<div class="font-serif-museum text-xl text-[#f7f2e4] leading-snug">${escapeHtmlSafely(mentor.workTitle)}</div>` : ''}
            ${mentor.workDesc ? `<p class="text-sm text-[#d4cebe] leading-relaxed whitespace-pre-line">${escapeHtmlSafely(mentor.workDesc)}</p>` : ''}
          </div>
        ` : ''}

        ${mentor.takeaway ? `
          <div class="space-y-1.5">
            <h3 class="font-mono-code text-[11px] tracking-[0.16em] uppercase text-[#8a8882]">What I Learned</h3>
            <p class="text-sm text-[#c8c4ba] leading-7 whitespace-pre-line">${escapeHtmlSafely(mentor.takeaway)}</p>
          </div>
        ` : ''}

        ${notesSectionHtml}
        ${momentsBacklinksHtml}
      </div>
    </div>

    ${prevMentor && nextMentor ? `
      <div class="flex items-center justify-between px-5 sm:px-7 py-3.5 border-t border-white/[0.08] bg-black/25 shrink-0">
        <button
          type="button"
          onclick="stepMentorDetailModal(-1)"
          class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs text-[#c8c4ba] hover:text-[#f3f1ec] hover:bg-white/[0.06] transition cursor-pointer"
        >
          <span>←</span>
          <span class="truncate max-w-[140px] sm:max-w-[200px]">${escapeHtmlSafely(prevMentor.name)}</span>
        </button>
        <span class="font-mono-code text-[11px] text-[#7c7a74]">${String(visIdx + 1).padStart(2, '0')} / ${String(visible.length).padStart(2, '0')}</span>
        <button
          type="button"
          onclick="stepMentorDetailModal(1)"
          class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs text-[#c8c4ba] hover:text-[#f3f1ec] hover:bg-white/[0.06] transition cursor-pointer"
        >
          <span class="truncate max-w-[140px] sm:max-w-[200px]">${escapeHtmlSafely(nextMentor.name)}</span>
          <span>→</span>
        </button>
      </div>
    ` : ''}
  `;
}

async function openNoteFromMentor(noteId) {
  if (!noteId) return;
  if (typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser()) return;
  if (activeMentorDetailId) closeMentorDetailModal(true);
  if (isMentorsGalleryOpen) closeMentorsGallery(true);
  if (typeof openGlobalSearchResult === 'function') {
    await openGlobalSearchResult('work', noteId);
  }
}

async function openMomentFromMentor(momentDbId) {
  if (!momentDbId) return;
  if (activeMentorDetailId) closeMentorDetailModal(true);
  if (isMentorsGalleryOpen) closeMentorsGallery(true);
  if (typeof openGlobalSearchResult === 'function') {
    await openGlobalSearchResult('moment', momentDbId);
  }
}

/* ========================================================================
   ADMIN ADD / EDIT MENTOR MODAL (Photo Upload + Multi-Note Picker + Hidden)
   ======================================================================== */
function openMentorEditorModal(idOrNew) {
  if (!isAuthorAuthenticated) return;
  const modal = document.getElementById('mentor-editor-modal');
  if (!modal) return;

  activeMentorEditorId = idOrNew;
  selectedMentorAvatarFile = null;
  selectedMentorRemoveAvatar = false;
  mentorNotePickerOpen = false;
  mentorNotePickerQuery = '';
  if (selectedMentorAvatarPreviewUrl) {
    URL.revokeObjectURL(selectedMentorAvatarPreviewUrl);
    selectedMentorAvatarPreviewUrl = '';
  }

  const isNew = idOrNew === '__new__';
  const existing = !isNew ? mentorsList.find(m => String(m.id) === String(idOrNew)) : null;
  if (!isNew && !existing) return;

  selectedMentorNoteIds = existing && Array.isArray(existing.linkedNoteIds)
    ? existing.linkedNoteIds.map(id => String(id))
    : [];

  const wasHidden = modal.classList.contains('hidden');
  renderMentorEditorModalBody(existing, isNew);
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  if (wasHidden && typeof pushOverlayHistoryMarker === 'function') {
    pushOverlayHistoryMarker('mentor-editor');
  }
  if (typeof wsVault === 'undefined' || !wsVault) {
    ensureNotesVaultForMentors();
  }
}

function closeMentorEditorModal(fromPopstate = false) {
  activeMentorEditorId = null;
  selectedMentorAvatarFile = null;
  selectedMentorRemoveAvatar = false;
  mentorNotePickerOpen = false;
  if (selectedMentorAvatarPreviewUrl) {
    URL.revokeObjectURL(selectedMentorAvatarPreviewUrl);
    selectedMentorAvatarPreviewUrl = '';
  }
  const modal = document.getElementById('mentor-editor-modal');
  if (!modal || modal.classList.contains('hidden')) {
    if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('mentor-editor');
    return;
  }
  if (fromPopstate) {
    if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('mentor-editor');
  } else if (typeof popOverlayHistoryMarker === 'function') {
    popOverlayHistoryMarker('mentor-editor');
  }
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function handleMentorAvatarPick(event) {
  if (!isAuthorAuthenticated) return;
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;
  selectedMentorAvatarFile = file;
  selectedMentorRemoveAvatar = false;
  if (selectedMentorAvatarPreviewUrl) URL.revokeObjectURL(selectedMentorAvatarPreviewUrl);
  selectedMentorAvatarPreviewUrl = URL.createObjectURL(file);
  const img = document.getElementById('mentor-editor-avatar-preview');
  const fallback = document.getElementById('mentor-editor-avatar-fallback');
  const removeBtn = document.getElementById('mentor-editor-remove-photo');
  if (img) {
    img.src = selectedMentorAvatarPreviewUrl;
    img.classList.remove('hidden');
  }
  if (fallback) fallback.classList.add('hidden');
  if (removeBtn) removeBtn.classList.remove('hidden');
}

function removeMentorEditorAvatar() {
  selectedMentorAvatarFile = null;
  selectedMentorRemoveAvatar = true;
  if (selectedMentorAvatarPreviewUrl) {
    URL.revokeObjectURL(selectedMentorAvatarPreviewUrl);
    selectedMentorAvatarPreviewUrl = '';
  }
  const img = document.getElementById('mentor-editor-avatar-preview');
  const fallback = document.getElementById('mentor-editor-avatar-fallback');
  const removeBtn = document.getElementById('mentor-editor-remove-photo');
  if (img) {
    img.src = '';
    img.classList.add('hidden');
  }
  if (fallback) fallback.classList.remove('hidden');
  if (removeBtn) removeBtn.classList.add('hidden');
}

function toggleMentorNotePicker() {
  mentorNotePickerOpen = !mentorNotePickerOpen;
  if (mentorNotePickerOpen && (typeof wsVault === 'undefined' || !wsVault)) {
    ensureNotesVaultForMentors();
  }
  renderMentorNotePickerSection();
}

function handleMentorNoteSearch(query) {
  mentorNotePickerQuery = String(query || '');
  const listEl = document.getElementById('mentor-note-picker-options');
  if (listEl) {
    listEl.innerHTML = buildMentorNotePickerOptionsHtml();
  }
}

function toggleMentorLinkedNote(noteId) {
  const clean = String(noteId || '').trim();
  if (!clean) return;
  const idx = selectedMentorNoteIds.indexOf(clean);
  if (idx >= 0) {
    selectedMentorNoteIds.splice(idx, 1);
  } else if (selectedMentorNoteIds.length < 20) {
    selectedMentorNoteIds.push(clean);
  }
  renderMentorNotePickerSection();
}

function buildMentorNotePickerOptionsHtml() {
  const notes = (typeof wsVault !== 'undefined' && wsVault && Array.isArray(wsVault.notes)) ? wsVault.notes : [];
  if (notes.length === 0) {
    const loading = typeof wsHasFetchedCloudVault !== 'undefined' && !wsHasFetchedCloudVault;
    return `<p class="px-3 py-2 text-[11px] font-mono-code text-[#8a8882]">${loading ? 'Loading Notes vault...' : 'No notes found in Note section.'}</p>`;
  }
  const q = mentorNotePickerQuery.trim().toLowerCase();
  const matched = notes.filter(n => {
    if (!q) return true;
    return String(n.title || '').toLowerCase().includes(q) || String(n.zettelId || '').toLowerCase().includes(q);
  }).slice(0, 30);

  if (matched.length === 0) {
    return `<p class="px-3 py-2 text-[11px] font-mono-code text-[#8a8882]">No matching notes.</p>`;
  }

  return matched.map(n => {
    const id = String(n.id);
    const active = selectedMentorNoteIds.includes(id);
    const isHidden = Boolean(n.hidden) || isWorkNoteFolderHiddenForId(n.folderId);
    return `
      <button
        type="button"
        onclick="toggleMentorLinkedNote('${escapeHtmlSafely(id)}')"
        class="w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition cursor-pointer ${active ? 'bg-[#e4d4a7]/16 text-[#f5ecd3]' : 'text-[#d4d0c7] hover:bg-white/[0.06]'}"
      >
        <span class="truncate flex items-center gap-1.5 min-w-0">
          ${n.zettelId ? `<span class="font-mono-code text-[10px] text-[#e4d4a7]/80 shrink-0">${escapeHtmlSafely(n.zettelId)}</span>` : ''}
          <span class="truncate">${escapeHtmlSafely(n.title || 'Untitled')}</span>
          ${isHidden ? `<span class="text-[10px] text-amber-300 shrink-0">🔒</span>` : ''}
        </span>
        <span class="font-mono-code text-[11px] shrink-0 ${active ? 'text-[#e4d4a7]' : 'text-[#7c7a74]'}">${active ? '✓' : '+'}</span>
      </button>
    `;
  }).join('');
}

function renderMentorNotePickerSection() {
  const host = document.getElementById('mentor-editor-notes-section');
  if (!host) return;
  const noteMap = new Map(
    ((typeof wsVault !== 'undefined' && wsVault && Array.isArray(wsVault.notes)) ? wsVault.notes : [])
      .map(n => [String(n.id), n])
  );

  const pillsHtml = selectedMentorNoteIds.map(nid => {
    const n = noteMap.get(String(nid));
    const label = n ? (n.zettelId ? `${n.zettelId} · ${n.title || 'Untitled'}` : (n.title || 'Untitled')) : `Note (${nid.slice(0, 8)})`;
    return `
      <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border border-[#e4d4a7]/35 bg-[#e4d4a7]/10 text-[#f3ead0] max-w-full">
        <span class="truncate max-w-[200px]">${escapeHtmlSafely(label)}</span>
        <button type="button" onclick="toggleMentorLinkedNote('${escapeHtmlSafely(nid)}')" class="text-[#e4d4a7]/75 hover:text-white cursor-pointer" aria-label="Remove note">×</button>
      </span>
    `;
  }).join('');

  host.innerHTML = `
    <div class="flex items-center justify-between gap-2">
      <span class="text-xs text-[#a8a59e]">Embedded Notes (${selectedMentorNoteIds.length})</span>
      <button
        type="button"
        onclick="toggleMentorNotePicker()"
        class="px-3 py-1 rounded-full text-[11px] font-mono-code border border-white/14 bg-white/[0.04] text-[#e4d4a7] hover:border-[#e4d4a7]/45 transition cursor-pointer"
      >${mentorNotePickerOpen ? 'Hide Picker' : '+ Link Notes'}</button>
    </div>
    ${pillsHtml ? `<div class="flex flex-wrap gap-1.5 pt-1">${pillsHtml}</div>` : ''}
    ${mentorNotePickerOpen ? `
      <div class="mt-2 p-2.5 rounded-xl bg-black/45 border border-white/12 space-y-2">
        <input
          type="text"
          value="${escapeHtmlSafely(mentorNotePickerQuery)}"
          oninput="handleMentorNoteSearch(this.value)"
          placeholder="Search notes by title or Zettel ID..."
          class="mentor-input text-xs py-1.5"
        />
        <div id="mentor-note-picker-options" class="max-h-44 overflow-y-auto space-y-1">
          ${buildMentorNotePickerOptionsHtml()}
        </div>
      </div>
    ` : ''}
  `;
}

function renderMentorEditorModalBody(existing, isNew) {
  const panel = document.getElementById('mentor-editor-panel');
  if (!panel) return;
  const m = existing || {};
  const safeAvatarUrl = typeof sanitizeSafeMediaUrl === 'function' ? sanitizeSafeMediaUrl(m.avatarUrl, '') : '';
  const hasPhoto = Boolean(safeAvatarUrl);

  panel.innerHTML = `
    <div class="flex items-center justify-between px-5 sm:px-7 py-4 border-b border-white/[0.08] shrink-0">
      <div>
        <span class="font-mono-code text-[10px] tracking-[0.16em] uppercase text-[#e4d4a7]">Mentors Archive</span>
        <h2 class="font-serif-museum text-2xl font-light text-[#f3f1ec] mt-0.5">${isNew ? 'Add Mentor' : `Edit · ${escapeHtmlSafely(m.name)}`}</h2>
      </div>
      <button
        type="button"
        onclick="closeMentorEditorModal()"
        aria-label="Close editor"
        class="w-8 h-8 rounded-full flex items-center justify-center border border-white/14 bg-white/[0.04] text-[#b5b2aa] hover:text-[#f3f1ec] cursor-pointer"
      >✕</button>
    </div>

    <form onsubmit="handleMentorFormSubmit(event)" class="p-5 sm:p-7 space-y-4 overflow-y-auto max-h-[78vh]">
      <div class="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08]">
        <div class="w-20 aspect-[3/4] rounded-xl overflow-hidden border border-white/15 bg-[#121318] shrink-0 flex items-center justify-center">
          <img id="mentor-editor-avatar-preview" src="${escapeHtmlSafely(safeAvatarUrl)}" alt="" class="w-full h-full object-cover object-top ${hasPhoto ? '' : 'hidden'}" />
          <span id="mentor-editor-avatar-fallback" class="font-serif-museum text-2xl text-[#e4d4a7]/70 ${hasPhoto ? 'hidden' : ''}">${escapeHtmlSafely(getMentorInitials(m.name || 'M'))}</span>
        </div>
        <div class="space-y-2 min-w-0">
          <div class="text-xs font-medium text-[#f3f1ec]">Portrait Photo</div>
          <p class="text-[11px] text-[#96948e] leading-relaxed">Auto-compressed and framed toward the top so faces are never cut off.</p>
          <div class="flex flex-wrap items-center gap-2">
            <label class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-mono-code border border-[#e4d4a7]/45 bg-[#e4d4a7]/12 text-[#e4d4a7] hover:bg-[#e4d4a7]/22 cursor-pointer transition">
              <span>Upload Photo</span>
              <input type="file" accept="image/*" onchange="handleMentorAvatarPick(event)" class="sr-only" />
            </label>
            <button id="mentor-editor-remove-photo" type="button" onclick="removeMentorEditorAvatar()" class="text-[11px] text-[#96948e] hover:text-rose-300 px-2 py-1 cursor-pointer ${hasPhoto ? '' : 'hidden'}">
              Remove
            </button>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label class="block sm:col-span-2 space-y-1">
          <span class="text-xs text-[#a8a59e]">Name *</span>
          <input id="mentor-field-name" type="text" required maxlength="60" value="${escapeHtmlSafely(m.name || '')}" placeholder="e.g. Richard Feynman" class="mentor-input" />
        </label>
        <label class="block space-y-1">
          <span class="text-xs text-[#a8a59e]">Year (optional)</span>
          <input id="mentor-field-discovered" type="text" maxlength="32" value="${escapeHtmlSafely(m.discovered || '')}" placeholder="e.g. 2024" class="mentor-input" />
        </label>
      </div>

      <label class="block space-y-1">
        <span class="text-xs text-[#a8a59e]">One-line Role / Epithet (optional)</span>
        <input id="mentor-field-epithet" type="text" maxlength="100" value="${escapeHtmlSafely(m.epithet || '')}" placeholder="e.g. Physicist & First-Principles Teacher" class="mentor-input" />
      </label>

      <label class="block space-y-1">
        <span class="text-xs text-[#a8a59e]">Biography (optional)</span>
        <textarea id="mentor-field-bio" rows="3" maxlength="1600" placeholder="Who they are and why they matter..." class="mentor-input resize-y">${escapeHtmlSafely(m.bio || '')}</textarea>
      </label>

      <div class="mentor-landmark-inset rounded-2xl p-3.5 space-y-2.5">
        <div class="font-mono-code text-[10px] tracking-[0.14em] uppercase text-[#e4d4a7]">Greatest Research (Optional)</div>
        <input id="mentor-field-work-title" type="text" maxlength="160" value="${escapeHtmlSafely(m.workTitle || '')}" placeholder="Research / landmark work title" class="mentor-input" />
        <textarea id="mentor-field-work-desc" rows="2" maxlength="1200" placeholder="Brief summary of this work..." class="mentor-input resize-y">${escapeHtmlSafely(m.workDesc || '')}</textarea>
      </div>

      <label class="block space-y-1">
        <span class="text-xs text-[#a8a59e]">What I Learned (optional)</span>
        <textarea id="mentor-field-takeaway" rows="2" maxlength="1200" placeholder="Personal reflection or takeaway..." class="mentor-input resize-y">${escapeHtmlSafely(m.takeaway || '')}</textarea>
      </label>

      <div id="mentor-editor-notes-section" class="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] space-y-2"></div>

      <label class="inline-flex items-center gap-2 text-xs text-[#c8c4ba] cursor-pointer select-none pt-1">
        <input id="mentor-field-hidden" type="checkbox" ${m.hidden ? 'checked' : ''} class="accent-[#e4d4a7]" />
        <span>🔒 Hidden (Draft — only visible to Admin)</span>
      </label>

      <p id="mentor-editor-status" class="font-mono-code text-[11px] min-h-[16px] text-[#e4d4a7]"></p>

      <div class="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
        ${!isNew ? `
          <button
            type="button"
            onclick="deleteMentorEntry('${escapeHtmlSafely(m.id)}')"
            class="px-3.5 py-2 rounded-full text-xs font-mono-code text-rose-300 border border-rose-400/30 hover:bg-rose-500/12 transition cursor-pointer"
          >Delete</button>
        ` : '<span></span>'}
        <div class="flex items-center gap-2">
          <button
            type="button"
            onclick="closeMentorEditorModal()"
            class="px-4 py-2 rounded-full text-xs font-mono-code border border-white/14 text-[#b5b2aa] hover:text-[#f3f1ec] cursor-pointer"
          >Cancel</button>
          <button
            id="btn-save-mentor-entry"
            type="submit"
            class="px-5 py-2 rounded-full text-xs font-mono-code font-medium bg-[#e4d4a7] hover:bg-[#f2e5bf] text-[#14130f] transition cursor-pointer"
          >Save to R2 ↵</button>
        </div>
      </div>
    </form>
  `;

  renderMentorNotePickerSection();
}

async function handleMentorFormSubmit(event) {
  event.preventDefault();
  if (!isAuthorAuthenticated) return;

  const name = (document.getElementById('mentor-field-name')?.value || '').trim().slice(0, 60);
  if (!name) return;

  const statusEl = document.getElementById('mentor-editor-status');
  const saveBtn = document.getElementById('btn-save-mentor-entry');
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';
  }
  if (statusEl) {
    statusEl.textContent = selectedMentorAvatarFile ? 'Uploading portrait & saving to R2...' : 'Saving mentor to R2...';
    statusEl.className = 'font-mono-code text-[11px] min-h-[16px] text-[#e4d4a7]';
  }

  try {
    const isNew = activeMentorEditorId === '__new__';
    const existing = !isNew ? mentorsList.find(m => String(m.id) === String(activeMentorEditorId)) : null;
    let avatarUrl = existing ? (existing.avatarUrl || '') : '';
    let avatarKey = existing ? (existing.avatarKey || '') : '';
    const oldAvatarKey = avatarKey;
    let shouldDeleteOldKey = false;

    if (selectedMentorAvatarFile) {
      const optimized = await compressAvatarImageForSpeed(selectedMentorAvatarFile, 720);
      const uploaded = await uploadSingleFileToR2(optimized);
      avatarUrl = uploaded.url;
      avatarKey = uploaded.key || '';
      shouldDeleteOldKey = Boolean(oldAvatarKey && oldAvatarKey !== avatarKey);
    } else if (selectedMentorRemoveAvatar) {
      avatarUrl = '';
      avatarKey = '';
      shouldDeleteOldKey = Boolean(oldAvatarKey);
    }

    const entry = {
      id: existing ? existing.id : `mt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      avatarUrl,
      avatarKey,
      epithet: (document.getElementById('mentor-field-epithet')?.value || '').trim().slice(0, 100),
      discovered: (document.getElementById('mentor-field-discovered')?.value || '').trim().slice(0, 32),
      bio: (document.getElementById('mentor-field-bio')?.value || '').trim().slice(0, 1600),
      workTitle: (document.getElementById('mentor-field-work-title')?.value || '').trim().slice(0, 160),
      workDesc: (document.getElementById('mentor-field-work-desc')?.value || '').trim().slice(0, 1200),
      takeaway: (document.getElementById('mentor-field-takeaway')?.value || '').trim().slice(0, 1200),
      linkedNoteIds: selectedMentorNoteIds.slice(0, 20),
      hidden: Boolean(document.getElementById('mentor-field-hidden')?.checked),
      createdAt: existing && existing.createdAt ? existing.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const updatedList = isNew
      ? [...mentorsList, entry]
      : mentorsList.map(m => (String(m.id) === String(entry.id) ? entry : m));

    const saved = await saveMentorsListToR2(updatedList);
    mentorsList = (saved && Array.isArray(saved.mentors)) ? saved.mentors : updatedList;
    persistMentorsPublicCacheOnly();

    // Clean up replaced portrait object safely (never deletes .json)
    if (shouldDeleteOldKey && !/\.json$/i.test(oldAvatarKey)) {
      const token = await getAuthorAccessTokenSafe();
      if (token) {
        fetch(`${R2_UPLOAD_ENDPOINT}/art-music-file?key=${encodeURIComponent(oldAvatarKey)}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        }).catch(() => {});
      }
    }

    const updatedDetailMatch = activeMentorDetailId && String(activeMentorDetailId) === String(entry.id);
    closeMentorEditorModal();
    if (isMentorsGalleryOpen) renderMentorsGalleryStage();
    if (updatedDetailMatch) refreshActiveMentorDetailModal();
    if (typeof refreshMomentLinkedMentorSlots === 'function') refreshMomentLinkedMentorSlots();
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = (err && err.message) || 'Failed to save mentor.';
      statusEl.className = 'font-mono-code text-[11px] min-h-[16px] text-rose-400';
    }
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save to R2 ↵';
    }
  }
}

async function deleteMentorEntry(mentorId) {
  if (!isAuthorAuthenticated) return;
  const target = mentorsList.find(m => String(m.id) === String(mentorId));
  if (!target) return;
  if (!confirm(`Remove "${target.name}" from the gallery?`)) return;

  const updatedList = mentorsList.filter(m => String(m.id) !== String(mentorId));
  try {
    const saved = await saveMentorsListToR2(updatedList, { forceOverwrite: false });
    mentorsList = (saved && Array.isArray(saved.mentors)) ? saved.mentors : updatedList;
    persistMentorsPublicCacheOnly();
    if (target.avatarKey && !/\.json$/i.test(target.avatarKey)) {
      const token = await getAuthorAccessTokenSafe();
      if (token) {
        fetch(`${R2_UPLOAD_ENDPOINT}/art-music-file?key=${encodeURIComponent(target.avatarKey)}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        }).catch(() => {});
      }
    }
    if (activeMentorDetailId && String(activeMentorDetailId) === String(mentorId)) {
      closeMentorDetailModal(true);
    }
    closeMentorEditorModal();
    if (isMentorsGalleryOpen) renderMentorsGalleryStage();
    if (typeof refreshMomentLinkedMentorSlots === 'function') refreshMomentLinkedMentorSlots();
  } catch (err) {
    alert((err && err.message) || 'Failed to delete mentor.');
  }
}

window.addEventListener('resize', () => {
  if (isMentorsGalleryOpen && !isEditingMentorsHeaderMeta) {
    // CSS handles fluid responsiveness without expensive re-renders
  }
});
