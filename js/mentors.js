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
const MENTORS_LAYOUT_MODES = ['rail', 'gallery', 'path'];
let mentorsSessionLayoutMode = null; // visitor/admin in-memory preview; never persisted
let isSavingMentorsDefaultLayout = false;
let mentorsLastRenderedLayout = '';
let mentorRailFocusIndex = 0;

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

function normalizeMentorsLayoutMode(val, fallback = 'gallery') {
  if (typeof sanitizeMentorsLayoutMode === 'function') return sanitizeMentorsLayoutMode(val, fallback);
  const clean = typeof val === 'string' ? val.trim() : '';
  return MENTORS_LAYOUT_MODES.includes(clean) ? clean : fallback;
}

// Admin-saved cloud default that every visitor lands on
function getCloudMentorsLayoutMode() {
  return normalizeMentorsLayoutMode(siteConfig && siteConfig.mentorsLayoutMode, 'gallery');
}

function getEffectiveMentorsLayoutMode() {
  return mentorsSessionLayoutMode
    ? normalizeMentorsLayoutMode(mentorsSessionLayoutMode, getCloudMentorsLayoutMode())
    : getCloudMentorsLayoutMode();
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
  mentorsLastRenderedLayout = '';
  mentorRailFocusIndex = 0;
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

// Everyone may switch layouts; it only lives in memory for this session (never written to R2)
function setMentorsLayoutMode(mode) {
  const nextMode = normalizeMentorsLayoutMode(mode, getCloudMentorsLayoutMode());
  if (getEffectiveMentorsLayoutMode() === nextMode) return;
  mentorsSessionLayoutMode = nextMode;
  renderMentorsGalleryStage();
}

// Admin-only: persist the currently previewed layout as the cloud default for all visitors
async function setMentorsLayoutAsDefault() {
  if (!isAuthorAuthenticated || isSavingMentorsDefaultLayout) return;
  const mode = getEffectiveMentorsLayoutMode();
  if (mode === getCloudMentorsLayoutMode()) return;
  if (typeof saveSiteConfigToR2 !== 'function') return;
  isSavingMentorsDefaultLayout = true;
  renderMentorsGalleryStage();
  try {
    await saveSiteConfigToR2({ mentorsLayoutMode: mode });
    mentorsSessionLayoutMode = null;
  } catch (err) {
    alert((err && err.message) || 'Failed to save default layout.');
  } finally {
    isSavingMentorsDefaultLayout = false;
    if (isMentorsGalleryOpen) renderMentorsGalleryStage();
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

function buildMentorPortraitMarkup(mentor, className = 'mentor-portrait-img') {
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
      <div style="display:none;" class="mentor-portrait-fallback">
        <span>${initials}</span>
      </div>
    `;
  }
  return `
    <div class="mentor-portrait-fallback">
      <span>${initials}</span>
    </div>
  `;
}

function getMentorsGalleryColumnCount(count) {
  if (count <= 4) return Math.max(1, count);
  if (count === 5 || count === 6 || count === 9) return 3;
  return 4;
}

function buildMentorOpenAttrs(safeId) {
  return `role="button" tabindex="0" data-mentor-id="${safeId}" onclick="openMentorDetailModal('${safeId}', { fromGallery: true })" onkeydown="if (event.target === this && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openMentorDetailModal('${safeId}', { fromGallery: true }); }"`;
}

function buildMentorAdminFloat(m, fullIdx, axis) {
  if (!isAuthorAuthenticated) return '';
  const safeId = escapeHtmlSafely(m.id);
  const prevIcon = axis === 'x' ? '←' : '↑';
  const nextIcon = axis === 'x' ? '→' : '↓';
  return `
    <div class="mentor-admin-float" onclick="event.stopPropagation()">
      <button type="button" onclick="event.stopPropagation(); moveMentorOrder('${safeId}', -1)" ${fullIdx <= 0 ? 'disabled' : ''} title="Move Earlier" class="mentor-admin-mini-btn">${prevIcon}</button>
      <button type="button" onclick="event.stopPropagation(); moveMentorOrder('${safeId}', 1)" ${fullIdx >= mentorsList.length - 1 ? 'disabled' : ''} title="Move Later" class="mentor-admin-mini-btn">${nextIcon}</button>
      <button type="button" onclick="event.stopPropagation(); openMentorEditorModal('${safeId}')" class="mentor-admin-mini-btn is-accent">Edit</button>
    </div>
  `;
}

function buildMentorDraftBadge(m) {
  return m.hidden && isAuthorAuthenticated ? `<span class="mentor-draft-badge">🔒 Hidden</span>` : '';
}

function renderMentorsGalleryStage() {
  const root = document.getElementById('mentors-gallery-overlay');
  if (!root) return;

  const visibleList = getVisibleMentorsList();
  const hiddenCount = isAuthorAuthenticated ? mentorsList.filter(m => m && m.hidden).length : 0;
  const layoutMode = getEffectiveMentorsLayoutMode();
  const cloudLayoutMode = getCloudMentorsLayoutMode();
  const title = getMentorGalleryTitleSafe();
  const subtitle = getMentorGallerySubtitleSafe();
  const countNum = visibleList.length;
  const hasAnyNotesLinked = visibleList.some(m => Array.isArray(m.linkedNoteIds) && m.linkedNoteIds.length > 0);
  if (hasAnyNotesLinked && (typeof wsVault === 'undefined' || !wsVault)) {
    ensureNotesVaultForMentors();
  }

  // Preserve scroll positions across live re-renders of the same layout
  const prevScroller = root.querySelector('.mentors-gallery-scroll');
  const prevTrack = root.querySelector('#mentor-rail-track');
  const sameLayout = mentorsLastRenderedLayout === layoutMode;
  const restore = {
    scrollTop: prevScroller && sameLayout ? prevScroller.scrollTop : 0,
    railScrollLeft: prevTrack && sameLayout ? prevTrack.scrollLeft : null
  };

  const segLabels = { rail: 'Rail', gallery: 'Gallery', path: 'Path' };
  const segmentedHtml = `
    <div class="mentor-ios-segmented" role="group" aria-label="Layout">
      ${MENTORS_LAYOUT_MODES.map(mode => `
        <button
          type="button"
          onclick="setMentorsLayoutMode('${mode}')"
          aria-pressed="${layoutMode === mode ? 'true' : 'false'}"
          class="mentor-ios-seg-btn ${layoutMode === mode ? 'is-active' : ''}"
        >${segLabels[mode]}</button>
      `).join('')}
    </div>
  `;

  let defaultPillHtml = '';
  if (isAuthorAuthenticated) {
    if (isSavingMentorsDefaultLayout) {
      defaultPillHtml = `<span class="mentor-default-pill is-current">Saving…</span>`;
    } else if (layoutMode !== cloudLayoutMode) {
      defaultPillHtml = `<button type="button" onclick="setMentorsLayoutAsDefault()" class="mentor-default-pill" title="Make ${segLabels[layoutMode]} the layout visitors land on">Set Default</button>`;
    } else {
      defaultPillHtml = `<span class="mentor-default-pill is-current" title="Visitors land on this layout">Default</span>`;
    }
  }

  const topbarControls = `
    <div class="mentors-topbar-actions">
      ${segmentedHtml}
      ${defaultPillHtml}
      ${isAuthorAuthenticated ? `
        <button type="button" onclick="openMentorEditorModal('__new__')" class="mentor-ios-primary-btn" title="Add Mentor">
          <span>+</span>
          <span class="hidden sm:inline">Add</span>
        </button>
      ` : ''}
      <button type="button" onclick="closeMentorsGallery()" class="mentor-ios-secondary-btn" title="Back to Profile">
        <span>←</span>
        <span class="hidden sm:inline">Profile</span>
      </button>
    </div>
  `;

  const headerHtml = isEditingMentorsHeaderMeta && isAuthorAuthenticated
    ? `
      <form onsubmit="saveMentorsHeaderMeta(event)" class="mentor-header-edit-card space-y-3">
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold mentor-text-accent">Edit Header</span>
          <span class="text-[11px] mentor-text-muted">Saved to cloud</span>
        </div>
        <input
          id="mentors-header-title-input"
          type="text"
          maxlength="60"
          required
          value="${escapeHtmlSafely(title)}"
          placeholder="Guiding Lights"
          class="mentor-input text-lg font-semibold"
        />
        <input
          id="mentors-header-subtitle-input"
          type="text"
          maxlength="160"
          value="${escapeHtmlSafely(subtitle)}"
          placeholder="Those who lit the way along my self-study journey."
          class="mentor-input"
        />
        <div class="flex items-center justify-end gap-2 pt-1">
          <button type="button" onclick="toggleMentorsHeaderEditor(false)" class="mentor-ios-secondary-btn">Cancel</button>
          <button id="btn-save-mentors-header" type="submit" class="mentor-ios-primary-btn">Save Title</button>
        </div>
      </form>
    `
    : `
      <h1 class="mentors-header-title">${escapeHtmlSafely(title)}</h1>
      ${subtitle ? `<p class="mentors-header-subtitle">${escapeHtmlSafely(subtitle)}</p>` : ''}
      ${isAuthorAuthenticated ? `
        <button type="button" onclick="toggleMentorsHeaderEditor(true)" class="mentors-header-edit-link">Edit Title</button>
      ` : ''}
    `;

  let bodyHtml = '';
  if (visibleList.length === 0) {
    bodyHtml = `
      <div class="mentor-empty-card rounded-3xl p-10 text-center space-y-4">
        <div class="mentor-empty-icon">✦</div>
        <div class="space-y-1.5">
          <h2 class="text-xl font-semibold mentor-text-primary">
            ${hasFetchedMentorsList ? 'No mentors yet' : 'Loading mentors...'}
          </h2>
          <p class="text-xs mentor-text-muted">
            ${hasFetchedMentorsList
              ? (isAuthorAuthenticated ? 'Add the first teacher who lit the way along your self-study journey.' : 'No portraits have been added yet.')
              : 'Fetching the latest archive from the cloud.'}
          </p>
        </div>
        ${isAuthorAuthenticated && hasFetchedMentorsList ? `
          <button type="button" onclick="openMentorEditorModal('__new__')" class="mentor-ios-primary-btn">+ Add First Mentor</button>
        ` : ''}
      </div>
    `;
  } else if (layoutMode === 'rail') {
    const lastIdx = visibleList.length - 1;
    const itemsHtml = visibleList.map((m, idx) => {
      const fullIdx = mentorsList.findIndex(x => x.id === m.id);
      const safeId = escapeHtmlSafely(m.id);
      const edgeCls = `${idx === 0 ? 'is-first' : ''} ${idx === lastIdx ? 'is-last' : ''}`;
      return `
        <div class="mentor-person mentor-rail-item ${edgeCls} ${m.hidden && isAuthorAuthenticated ? 'is-hidden-draft' : ''}" ${buildMentorOpenAttrs(safeId)}>
          ${buildMentorAdminFloat(m, fullIdx, 'x')}
          <div class="mentor-squircle-frame is-rail">
            ${buildMentorPortraitMarkup(m, 'mentor-portrait-img mentor-portrait-reveal')}
          </div>
          <div class="mentor-rail-tick" aria-hidden="true">
            <span class="mentor-rail-dot"></span>
            ${m.discovered ? `<span class="mentor-rail-date">${escapeHtmlSafely(m.discovered)}</span>` : ''}
          </div>
          <div class="mentor-person-name">${escapeHtmlSafely(m.name)}</div>
          ${m.epithet ? `<div class="mentor-person-sub">${escapeHtmlSafely(m.epithet)}</div>` : ''}
          ${buildMentorDraftBadge(m)}
        </div>
      `;
    }).join('');

    bodyHtml = `
      <div class="mentor-rail-shell">
        <div id="mentor-rail-track" class="mentor-rail-track" tabindex="0" aria-label="Mentors timeline. Use left and right arrow keys to travel.">
          <div class="mentor-rail-spacer" aria-hidden="true"></div>
          ${itemsHtml}
          <div class="mentor-rail-spacer" aria-hidden="true"></div>
        </div>
        ${visibleList.length > 1 ? `<p class="mentor-rail-hint">Scroll, drag or press ← → to travel through time</p>` : ''}
      </div>
    `;
  } else if (layoutMode === 'path') {
    const rowsHtml = visibleList.map(m => {
      const fullIdx = mentorsList.findIndex(x => x.id === m.id);
      const visibleNotesCount = getVisibleLinkedNotesForMentor(m).length;
      const safeId = escapeHtmlSafely(m.id);
      return `
        <div class="mentor-path-row">
          <span class="mentor-path-node" aria-hidden="true"></span>
          <div class="mentor-person mentor-path-item ${m.hidden && isAuthorAuthenticated ? 'is-hidden-draft' : ''}" ${buildMentorOpenAttrs(safeId)}>
            <div class="mentor-squircle-frame is-path">
              ${buildMentorPortraitMarkup(m, 'mentor-portrait-img mentor-portrait-reveal')}
            </div>
            <div class="mentor-path-text">
              <div class="mentor-path-head">
                <span class="mentor-person-name">${escapeHtmlSafely(m.name)}</span>
                ${m.discovered ? `<span class="mentor-date-chip">${escapeHtmlSafely(m.discovered)}</span>` : ''}
                ${buildMentorDraftBadge(m)}
              </div>
              ${m.epithet ? `<div class="mentor-path-epithet">${escapeHtmlSafely(m.epithet)}</div>` : ''}
              ${m.bio ? `<p class="mentor-path-bio mentor-clamp-2">${escapeHtmlSafely(m.bio)}</p>` : ''}
              ${m.workTitle ? `<div class="mentor-path-work"><span class="mentor-text-accent">✦</span><span>${escapeHtmlSafely(m.workTitle)}</span></div>` : ''}
              ${visibleNotesCount > 0 ? `<div class="mentor-path-notes">${visibleNotesCount} linked note${visibleNotesCount > 1 ? 's' : ''}</div>` : ''}
            </div>
            ${buildMentorAdminFloat(m, fullIdx, 'y')}
          </div>
        </div>
      `;
    }).join('');

    bodyHtml = `<div class="mentors-path-list">${rowsHtml}</div>`;
  } else {
    const cols = getMentorsGalleryColumnCount(visibleList.length);
    const cardsHtml = visibleList.map(m => {
      const fullIdx = mentorsList.findIndex(x => x.id === m.id);
      const safeId = escapeHtmlSafely(m.id);
      const subLine = m.epithet
        ? escapeHtmlSafely(m.epithet)
        : (m.discovered ? `Met · ${escapeHtmlSafely(m.discovered)}` : '');
      return `
        <div class="mentor-person mentor-gallery-item ${m.hidden && isAuthorAuthenticated ? 'is-hidden-draft' : ''}" ${buildMentorOpenAttrs(safeId)}>
          ${buildMentorAdminFloat(m, fullIdx, 'x')}
          <div class="mentor-squircle-frame is-gallery">
            ${buildMentorPortraitMarkup(m, 'mentor-portrait-img mentor-portrait-reveal')}
          </div>
          <div class="mentor-person-name">${escapeHtmlSafely(m.name)}</div>
          ${subLine ? `<div class="mentor-person-sub">${subLine}</div>` : ''}
          ${buildMentorDraftBadge(m)}
        </div>
      `;
    }).join('');

    bodyHtml = `<div class="mentors-gallery-grid" style="--mentor-cols:${cols};">${cardsHtml}</div>`;
  }

  root.innerHTML = `
    <div class="mentors-gallery-scroll">
      <div class="mentors-gallery-topbar">
        <div class="mentors-topbar-inner">
          <div class="mentors-topbar-left">
            <span class="mentors-topbar-title">${escapeHtmlSafely(title)}</span>
            <span class="mentors-topbar-count">${countNum} ${countNum === 1 ? 'mentor' : 'mentors'}${hiddenCount > 0 ? ` · +${hiddenCount} hidden` : ''}</span>
          </div>
          ${topbarControls}
        </div>
      </div>

      <div class="mentors-stage-container">
        <header class="mentors-header-block">
          ${headerHtml}
        </header>
        <section class="mentors-layout-${layoutMode}">
          ${bodyHtml}
        </section>
      </div>
    </div>
  `;

  mentorsLastRenderedLayout = layoutMode;
  initMentorsStageInteractions(root, restore);
}

/* ========================================================================
   STAGE INTERACTIONS (Sticky Topbar Title + Rail X-Axis Navigation)
   ======================================================================== */
function initMentorsStageInteractions(root, restore = {}) {
  const scroller = root.querySelector('.mentors-gallery-scroll');
  const topbar = root.querySelector('.mentors-gallery-topbar');
  if (scroller) {
    if (restore.scrollTop) scroller.scrollTop = restore.scrollTop;
    const syncTopbar = () => {
      if (topbar) topbar.classList.toggle('is-scrolled', scroller.scrollTop > 96);
    };
    scroller.addEventListener('scroll', syncTopbar, { passive: true });
    syncTopbar();
  }
  const track = root.querySelector('#mentor-rail-track');
  if (track) initMentorRail(track, restore.railScrollLeft);
}

function getMentorRailItems(track) {
  return Array.from(track.querySelectorAll('.mentor-rail-item'));
}

function getMentorRailCenterIndex(track, items) {
  const center = track.scrollLeft + track.clientWidth / 2;
  let best = 0;
  let bestDist = Infinity;
  items.forEach((el, i) => {
    const c = el.offsetLeft + el.offsetWidth / 2;
    const d = Math.abs(c - center);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}

function setMentorRailFocus(track, idx) {
  mentorRailFocusIndex = idx;
  getMentorRailItems(track).forEach((el, i) => el.classList.toggle('is-focus', i === idx));
}

function initMentorRail(track, restoreLeft) {
  const items = getMentorRailItems(track);
  if (!items.length) return;
  const reduceMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let lockUntil = 0;

  const goTo = (index, smooth = true) => {
    const list = getMentorRailItems(track);
    if (!list.length) return;
    const i = Math.max(0, Math.min(list.length - 1, index));
    const el = list[i];
    const left = el.offsetLeft + el.offsetWidth / 2 - track.clientWidth / 2;
    lockUntil = performance.now() + 520;
    track.scrollTo({ left, behavior: smooth && !reduceMotion ? 'smooth' : 'auto' });
    setMentorRailFocus(track, i);
  };
  track._mentorRailGoTo = goTo;
  track._mentorRailStep = (delta) => goTo(mentorRailFocusIndex + delta);

  // Initial positioning (after layout so widths are measurable)
  requestAnimationFrame(() => {
    if (typeof restoreLeft === 'number') {
      track.scrollLeft = restoreLeft;
      setMentorRailFocus(track, getMentorRailCenterIndex(track, getMentorRailItems(track)));
    } else {
      goTo(Math.min(mentorRailFocusIndex, items.length - 1), false);
    }
  });

  // Center detection → focus (color + scale) on the centered portrait
  let raf = 0;
  track.addEventListener('scroll', () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (performance.now() < lockUntil) return;
      setMentorRailFocus(track, getMentorRailCenterIndex(track, getMentorRailItems(track)));
    });
  }, { passive: true });

  // Vertical mouse wheel → step one portrait along X (trackpad horizontal swipes stay native)
  let wheelAcc = 0;
  let wheelCooldownUntil = 0;
  track.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    const dir = e.deltaY > 0 ? 1 : -1;
    const total = getMentorRailItems(track).length;
    const idx = mentorRailFocusIndex;
    if ((dir < 0 && idx <= 0) || (dir > 0 && idx >= total - 1)) {
      wheelAcc = 0;
      return; // let the page scroll naturally at the ends
    }
    e.preventDefault();
    const now = performance.now();
    if (now < wheelCooldownUntil) return;
    wheelAcc += e.deltaY;
    if (Math.abs(wheelAcc) < 24) return;
    wheelAcc = 0;
    wheelCooldownUntil = now + 380;
    goTo(idx + dir);
  }, { passive: false });

  // Mouse press-and-drag (touch uses native momentum + scroll-snap)
  let drag = null;
  let suppressClick = false;
  track.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (e.target.closest('button, a, input, textarea')) return;
    drag = { x: e.clientX, left: track.scrollLeft, moved: false };
    const onMove = (ev) => {
      if (!drag) return;
      const dx = ev.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 5) {
        drag.moved = true;
        track.classList.add('is-dragging');
      }
      if (drag.moved) {
        ev.preventDefault();
        track.scrollLeft = drag.left - dx;
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      const wasMoved = Boolean(drag && drag.moved);
      drag = null;
      if (!wasMoved) return;
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 80);
      track.classList.remove('is-dragging');
      goTo(getMentorRailCenterIndex(track, getMentorRailItems(track)));
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
  track.addEventListener('click', (e) => {
    if (suppressClick) {
      e.stopPropagation();
      e.preventDefault();
      suppressClick = false;
    }
  }, true);
  track.addEventListener('dragstart', (e) => e.preventDefault());

  // Keyboard Tab focus → bring portrait to center; Enter on the track opens the focused mentor
  track.addEventListener('focusin', (e) => {
    const item = e.target && e.target.classList && e.target.classList.contains('mentor-rail-item') ? e.target : null;
    if (!item) return;
    let isKeyboardFocus = true;
    try { isKeyboardFocus = item.matches(':focus-visible'); } catch (_e) {}
    if (isKeyboardFocus) goTo(getMentorRailItems(track).indexOf(item));
  });
  track.addEventListener('keydown', (e) => {
    if (e.target !== track || (e.key !== 'Enter' && e.key !== ' ')) return;
    const focused = getMentorRailItems(track)[mentorRailFocusIndex];
    const id = focused ? focused.getAttribute('data-mentor-id') : '';
    if (id) {
      e.preventDefault();
      openMentorDetailModal(id, { fromGallery: true });
    }
  });
}

document.addEventListener('keydown', (e) => {
  if (!isMentorsGalleryOpen || activeMentorDetailId || activeMentorEditorId) return;
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  const tag = t && t.tagName ? t.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
  const lightbox = document.getElementById('image-lightbox-modal');
  if (lightbox && !lightbox.classList.contains('hidden')) return;
  const track = document.getElementById('mentor-rail-track');
  if (!track || typeof track._mentorRailStep !== 'function') return;
  e.preventDefault();
  track._mentorRailStep(e.key === 'ArrowRight' ? 1 : -1);
});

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
          <h3 class="text-[11px] font-semibold tracking-wider uppercase mentor-text-muted">Notes Inspired by Them</h3>
          ${linkedNotes.length > 0 ? `<span class="mentor-index-pill">${linkedNotes.length}</span>` : ''}
        </div>
        ${hasPendingNotes
          ? `<p class="text-xs mentor-text-muted">Loading linked notes...</p>`
          : `<div class="space-y-2">
              ${linkedNotes.map(n => `
                <button
                  type="button"
                  onclick="openNoteFromMentor('${escapeHtmlSafely(n.id)}')"
                  class="mentor-note-chip w-full text-left flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl cursor-pointer"
                >
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="mentor-text-accent text-xs shrink-0" aria-hidden="true">↗</span>
                    ${n.zettelId ? `<span class="font-mono-code text-[10px] px-1.5 py-0.5 rounded bg-white/10 mentor-text-accent shrink-0">${escapeHtmlSafely(n.zettelId)}</span>` : ''}
                    <span class="text-sm font-medium mentor-text-primary truncate">${escapeHtmlSafely(n.title)}</span>
                    ${n.isHidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge shrink-0">🔒</span>` : ''}
                  </div>
                  <span class="text-[11px] mentor-text-muted shrink-0">Note</span>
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
      <div class="pt-4 mt-2 border-t border-white/[0.08] space-y-2">
        <div class="text-[11px] font-semibold tracking-wider uppercase mentor-text-muted">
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
                <span class="opacity-60 shrink-0" aria-hidden="true">↗</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    `
    : '';

  panel.innerHTML = `
    <div class="flex items-center justify-between px-5 sm:px-7 py-4 border-b border-white/[0.08] shrink-0">
      <div class="flex items-center gap-2 min-w-0">
        <span class="text-xs font-semibold mentor-text-muted truncate">
          ${escapeHtmlSafely(getMentorGalleryTitleSafe())}
        </span>
        ${mentor.hidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge">🔒 Hidden</span>` : ''}
      </div>
      <div class="flex items-center gap-2 shrink-0">
        ${isAuthorAuthenticated ? `
          <button
            type="button"
            onclick="openMentorEditorModal('${safeId}')"
            class="mentor-admin-mini-btn is-accent"
          >Edit</button>
        ` : ''}
        <button
          type="button"
          onclick="closeMentorDetailModal()"
          aria-label="Close dossier"
          class="w-8 h-8 rounded-full flex items-center justify-center border border-white/12 bg-white/[0.06] mentor-text-muted hover:text-white hover:bg-white/[0.12] transition cursor-pointer"
        >✕</button>
      </div>
    </div>

    <div class="overflow-y-auto max-h-[76vh]">
      <div class="mentor-detail-hero">
        <div
          ${safeAvatarUrl ? `onclick="if (typeof openImageLightbox === 'function') openImageLightbox(['${escapeHtmlSafely(safeAvatarUrl)}'], 0, '${safeName}');"` : ''}
          class="mentor-squircle-frame is-detail ${safeAvatarUrl ? 'cursor-zoom-in' : ''}"
        >
          ${buildMentorPortraitMarkup(mentor, 'mentor-portrait-img')}
        </div>
        <div class="min-w-0 flex-1">
          <h2 class="text-2xl sm:text-3xl font-bold tracking-tight mentor-text-primary leading-tight">${safeName}</h2>
          ${mentor.epithet ? `<p class="text-sm mentor-text-muted mt-1">${escapeHtmlSafely(mentor.epithet)}</p>` : ''}
          ${mentor.discovered ? `<p class="mentor-met-label">Met · ${escapeHtmlSafely(mentor.discovered)}</p>` : ''}
        </div>
      </div>

      <div class="p-5 sm:p-7 flex flex-col gap-5">
        ${mentor.bio ? `
          <div class="space-y-1.5">
            <h3 class="text-[11px] font-semibold tracking-wider uppercase mentor-text-muted">Biography</h3>
            <p class="text-sm mentor-text-secondary leading-7 whitespace-pre-line">${escapeHtmlSafely(mentor.bio)}</p>
          </div>
        ` : ''}

        ${hasResearch ? `
          <div class="mentor-landmark-inset p-4 sm:p-5 space-y-2">
            <div class="text-[11px] font-semibold tracking-wider uppercase mentor-text-accent">✦ Greatest Research</div>
            ${mentor.workTitle ? `<div class="text-lg font-semibold mentor-text-primary leading-snug">${escapeHtmlSafely(mentor.workTitle)}</div>` : ''}
            ${mentor.workDesc ? `<p class="text-sm mentor-text-secondary leading-relaxed whitespace-pre-line">${escapeHtmlSafely(mentor.workDesc)}</p>` : ''}
          </div>
        ` : ''}

        ${mentor.takeaway ? `
          <div class="space-y-1.5">
            <h3 class="text-[11px] font-semibold tracking-wider uppercase mentor-text-muted">What I Learned</h3>
            <p class="text-sm mentor-text-secondary leading-7 whitespace-pre-line">${escapeHtmlSafely(mentor.takeaway)}</p>
          </div>
        ` : ''}

        ${notesSectionHtml}
        ${momentsBacklinksHtml}
      </div>
    </div>

    ${prevMentor && nextMentor ? `
      <div class="flex items-center justify-between px-5 sm:px-7 py-3.5 border-t border-white/[0.08] bg-black/20 shrink-0">
        <button
          type="button"
          onclick="stepMentorDetailModal(-1)"
          class="mentor-ios-secondary-btn"
        >
          <span>←</span>
          <span class="truncate" style="max-width:160px;">${escapeHtmlSafely(prevMentor.name)}</span>
        </button>
        <span class="font-mono-code text-[11px] mentor-text-muted">${String(visIdx + 1).padStart(2, '0')} / ${String(visible.length).padStart(2, '0')}</span>
        <button
          type="button"
          onclick="stepMentorDetailModal(1)"
          class="mentor-ios-secondary-btn"
        >
          <span class="truncate" style="max-width:160px;">${escapeHtmlSafely(nextMentor.name)}</span>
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
    return `<p class="px-3 py-2 text-[11px] font-mono-code mentor-text-muted">${loading ? 'Loading Notes vault...' : 'No notes found in Note section.'}</p>`;
  }
  const q = mentorNotePickerQuery.trim().toLowerCase();
  const matched = notes.filter(n => {
    if (!q) return true;
    return String(n.title || '').toLowerCase().includes(q) || String(n.zettelId || '').toLowerCase().includes(q);
  }).slice(0, 30);

  if (matched.length === 0) {
    return `<p class="px-3 py-2 text-[11px] font-mono-code mentor-text-muted">No matching notes.</p>`;
  }

  return matched.map(n => {
    const id = String(n.id);
    const active = selectedMentorNoteIds.includes(id);
    const isHidden = Boolean(n.hidden) || isWorkNoteFolderHiddenForId(n.folderId);
    return `
      <button
        type="button"
        onclick="toggleMentorLinkedNote('${escapeHtmlSafely(id)}')"
        class="mentor-note-picker-opt ${active ? 'is-active' : ''}"
      >
        <span class="truncate flex items-center gap-1.5 min-w-0">
          ${n.zettelId ? `<span class="font-mono-code text-[10px] mentor-text-accent shrink-0">${escapeHtmlSafely(n.zettelId)}</span>` : ''}
          <span class="truncate">${escapeHtmlSafely(n.title || 'Untitled')}</span>
          ${isHidden ? `<span class="text-[10px] text-amber-300 shrink-0">🔒</span>` : ''}
        </span>
        <span class="font-mono-code text-[11px] shrink-0 ${active ? 'mentor-text-accent' : 'mentor-text-muted'}">${active ? '✓' : '+'}</span>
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
      <span class="mentor-note-pill-selected">
        <span class="truncate" style="max-width:200px;">${escapeHtmlSafely(label)}</span>
        <button type="button" onclick="toggleMentorLinkedNote('${escapeHtmlSafely(nid)}')" class="mentor-text-muted hover:text-white cursor-pointer" aria-label="Remove note">×</button>
      </span>
    `;
  }).join('');

  host.innerHTML = `
    <div class="flex items-center justify-between gap-2">
      <span class="text-xs mentor-text-muted">Embedded Notes (${selectedMentorNoteIds.length})</span>
      <button
        type="button"
        onclick="toggleMentorNotePicker()"
        class="mentor-admin-mini-btn is-accent"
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
        <span class="text-[11px] font-semibold tracking-wider uppercase mentor-text-accent">Mentors Archive</span>
        <h2 class="text-xl font-bold tracking-tight mentor-text-primary mt-0.5">${isNew ? 'Add Mentor' : `Edit · ${escapeHtmlSafely(m.name)}`}</h2>
      </div>
      <button
        type="button"
        onclick="closeMentorEditorModal()"
        aria-label="Close editor"
        class="w-8 h-8 rounded-full flex items-center justify-center border border-white/12 bg-white/[0.06] mentor-text-muted hover:text-white hover:bg-white/[0.12] cursor-pointer"
      >✕</button>
    </div>

    <form onsubmit="handleMentorFormSubmit(event)" class="p-5 sm:p-7 space-y-4 overflow-y-auto max-h-[78vh]">
      <div class="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08]">
        <div class="mentor-squircle-frame is-editor flex items-center justify-center">
          <img id="mentor-editor-avatar-preview" src="${escapeHtmlSafely(safeAvatarUrl)}" alt="" class="mentor-portrait-img ${hasPhoto ? '' : 'hidden'}" />
          <div id="mentor-editor-avatar-fallback" class="mentor-portrait-fallback ${hasPhoto ? 'hidden' : ''}"><span>${escapeHtmlSafely(getMentorInitials(m.name || 'M'))}</span></div>
        </div>
        <div class="space-y-2 min-w-0">
          <div class="text-xs font-semibold mentor-text-primary">Portrait Photo</div>
          <p class="text-[11px] mentor-text-muted leading-relaxed">Displayed as a crisp iOS rounded-square avatar, framed toward the face.</p>
          <div class="flex flex-wrap items-center gap-2">
            <label class="mentor-ios-secondary-btn">
              <span>Upload Photo</span>
              <input type="file" accept="image/*" onchange="handleMentorAvatarPick(event)" class="sr-only" />
            </label>
            <button id="mentor-editor-remove-photo" type="button" onclick="removeMentorEditorAvatar()" class="text-[11px] mentor-text-muted hover:text-rose-300 px-2 py-1 cursor-pointer ${hasPhoto ? '' : 'hidden'}">
              Remove
            </button>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label class="block sm:col-span-2 space-y-1">
          <span class="text-xs mentor-text-muted">Name *</span>
          <input id="mentor-field-name" type="text" required maxlength="60" value="${escapeHtmlSafely(m.name || '')}" placeholder="e.g. Richard Feynman" class="mentor-input" />
        </label>
        <label class="block space-y-1">
          <span class="text-xs mentor-text-muted">Date Met (optional)</span>
          <input id="mentor-field-discovered" type="text" maxlength="32" value="${escapeHtmlSafely(m.discovered || '')}" placeholder="e.g. 2023-08-14 or 2023.08 or 2023" class="mentor-input" />
        </label>
      </div>

      <label class="block space-y-1">
        <span class="text-xs mentor-text-muted">One-line Role / Epithet (optional)</span>
        <input id="mentor-field-epithet" type="text" maxlength="100" value="${escapeHtmlSafely(m.epithet || '')}" placeholder="e.g. Physicist & First-Principles Teacher" class="mentor-input" />
      </label>

      <label class="block space-y-1">
        <span class="text-xs mentor-text-muted">Biography (optional)</span>
        <textarea id="mentor-field-bio" rows="3" maxlength="1600" placeholder="Who they are and why they matter..." class="mentor-input resize-y">${escapeHtmlSafely(m.bio || '')}</textarea>
      </label>

      <div class="mentor-landmark-inset p-3.5 space-y-2.5">
        <div class="text-[11px] font-semibold tracking-wider uppercase mentor-text-accent">Greatest Research (Optional)</div>
        <input id="mentor-field-work-title" type="text" maxlength="160" value="${escapeHtmlSafely(m.workTitle || '')}" placeholder="Research / landmark work title" class="mentor-input" />
        <textarea id="mentor-field-work-desc" rows="2" maxlength="1200" placeholder="Brief summary of this work..." class="mentor-input resize-y">${escapeHtmlSafely(m.workDesc || '')}</textarea>
      </div>

      <label class="block space-y-1">
        <span class="text-xs mentor-text-muted">What I Learned (optional)</span>
        <textarea id="mentor-field-takeaway" rows="2" maxlength="1200" placeholder="Personal reflection or takeaway..." class="mentor-input resize-y">${escapeHtmlSafely(m.takeaway || '')}</textarea>
      </label>

      <div id="mentor-editor-notes-section" class="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] space-y-2"></div>

      <label class="inline-flex items-center gap-2 text-xs mentor-text-secondary cursor-pointer select-none pt-1">
        <input id="mentor-field-hidden" type="checkbox" ${m.hidden ? 'checked' : ''} style="accent-color:#0a84ff;" />
        <span>🔒 Hidden (Draft — only visible to Admin)</span>
      </label>

      <p id="mentor-editor-status" class="font-mono-code text-[11px] min-h-[16px] mentor-text-accent"></p>

      <div class="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
        ${!isNew ? `
          <button
            type="button"
            onclick="deleteMentorEntry('${escapeHtmlSafely(m.id)}')"
            class="px-3.5 py-2 rounded-full text-xs font-medium text-rose-300 border border-rose-400/30 hover:bg-rose-500/12 transition cursor-pointer"
          >Delete</button>
        ` : '<span></span>'}
        <div class="flex items-center gap-2">
          <button
            type="button"
            onclick="closeMentorEditorModal()"
            class="mentor-ios-secondary-btn"
          >Cancel</button>
          <button
            id="btn-save-mentor-entry"
            type="submit"
            class="mentor-ios-primary-btn"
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
    statusEl.className = 'font-mono-code text-[11px] min-h-[16px] mentor-text-accent';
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
  if (!isMentorsGalleryOpen) return;
  // Re-center the focused portrait on the Rail after viewport changes
  const track = document.getElementById('mentor-rail-track');
  if (track && typeof track._mentorRailGoTo === 'function') {
    track._mentorRailGoTo(mentorRailFocusIndex, false);
  }
});
