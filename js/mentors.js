/* ==========================================================================
   MENTORS GALLERY — GUIDING LIGHTS (iOS DARK FROSTED GLASS)
   - Two layouts: Gallery (overview) / Path (vertical timeline w/ sticky years)
   - Dedicated dark atmosphere matching the main site's 820px reading frame
   - Grayscale portraits revealing full color on hover / focus / active
   - Discreet admin ··· menus (zero forehead floating buttons, zero Edit Title link)
   - Contact-card detail sheet with avatar FLIP open/close animation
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
const MENTORS_LAYOUT_MODES = ['gallery', 'path'];
let mentorsSessionLayoutMode = null; // visitor/admin in-memory preview; never persisted
let isSavingMentorsDefaultLayout = false;
let mentorsLastRenderedLayout = '';
let activeMentorMenuKey = ''; // '' | 'topbar' | 'detail' | 'card:<id>'
let mentorDetailCloseTimer = null;
let mentorDetailAnimTimer = null;
let mentorDetailTouchStart = null;
let mentorDetailSwipeBound = false;

const MENTOR_ICON_CHEVRON_LEFT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>`;
const MENTOR_ICON_PLUS = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;
const MENTOR_ICON_MORE = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>`;
const MENTOR_ICON_PENCIL = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>`;
const MENTOR_ICON_CLOSE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>`;

function prefersMentorsReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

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

// Enforce Gallery / Path strictly so legacy cloud-saved 'rail' falls back to 'gallery'
function normalizeMentorsLayoutMode(val, fallback = 'gallery') {
  const clean = typeof val === 'string' ? val.trim() : '';
  if (clean === 'gallery' || clean === 'path') return clean;
  return (fallback === 'gallery' || fallback === 'path') ? fallback : 'gallery';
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

function extractMentorYearLabel(discovered) {
  const raw = String(discovered || '').trim();
  if (!raw) return '';
  const m = raw.match(/\b((?:19|20)\d{2})\b/);
  return m ? m[1] : '';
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
  closeMentorAdminMenus();
  if (activeMentorEditorId) closeMentorEditorModal();
  mentorsList = mentorsList.filter(m => m && !m.hidden);
  persistMentorsPublicCacheOnly();
  if (activeMentorDetailId) {
    const stillVisible = mentorsList.find(m => m.id === activeMentorDetailId);
    if (!stillVisible) {
      closeMentorDetailModal(true, true);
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
   ADMIN POPOVER MENU STATE (DISCREET ··· TRIGGERS)
   ======================================================================== */
function closeMentorAdminMenus() {
  if (!activeMentorMenuKey) return;
  activeMentorMenuKey = '';
  document.querySelectorAll('.mentor-admin-popover').forEach(el => el.remove());
  document.querySelectorAll('.mentor-person.is-menu-open').forEach(el => el.classList.remove('is-menu-open'));
  document.querySelectorAll('[data-mentor-menu-btn][aria-expanded="true"]').forEach(el => {
    el.setAttribute('aria-expanded', 'false');
  });
}

function toggleMentorAdminMenu(key, event) {
  if (event) {
    if (typeof event.stopPropagation === 'function') event.stopPropagation();
    if (typeof event.preventDefault === 'function') event.preventDefault();
  }
  if (!isAuthorAuthenticated) return;
  if (activeMentorMenuKey === key) {
    closeMentorAdminMenus();
    return;
  }
  closeMentorAdminMenus();
  activeMentorMenuKey = key;

  const btn = event && event.currentTarget ? event.currentTarget : null;
  const anchor = btn ? btn.closest('.mentor-menu-anchor') : null;
  if (!btn || !anchor) return;

  btn.setAttribute('aria-expanded', 'true');
  const card = anchor.closest('.mentor-person');
  if (card) card.classList.add('is-menu-open');

  const popover = document.createElement('div');
  popover.className = 'mentor-admin-popover';
  popover.setAttribute('role', 'menu');
  popover.onclick = (e) => e.stopPropagation();

  if (key === 'topbar') {
    const mode = getEffectiveMentorsLayoutMode();
    const rawCloud = siteConfig && typeof siteConfig.mentorsLayoutMode === 'string'
      ? siteConfig.mentorsLayoutMode.trim()
      : 'gallery';
    const isSavedDefault = mode === rawCloud;
    const modeLabel = mode === 'path' ? 'Path' : 'Gallery';
    popover.innerHTML = `
      <button type="button" role="menuitem" class="mentor-popover-item" onclick="closeMentorAdminMenus(); toggleMentorsHeaderEditor(true)">
        <span>Edit Title &amp; Subtitle</span>
      </button>
      <div class="mentor-popover-divider"></div>
      <button type="button" role="menuitem" class="mentor-popover-item ${isSavedDefault ? 'is-muted' : ''}" ${isSavedDefault || isSavingMentorsDefaultLayout ? 'disabled' : ''} onclick="closeMentorAdminMenus(); setMentorsLayoutAsDefault()">
        <span>${isSavingMentorsDefaultLayout ? 'Saving…' : (isSavedDefault ? `✓ ${modeLabel} is Default` : `Set ${modeLabel} as Default`)}</span>
      </button>
    `;
  } else if (key === 'detail' && activeMentorDetailId) {
    const m = mentorsList.find(x => String(x.id) === String(activeMentorDetailId));
    if (!m) return;
    const safeId = escapeHtmlSafely(m.id);
    popover.innerHTML = `
      <button type="button" role="menuitem" class="mentor-popover-item" onclick="closeMentorAdminMenus(); openMentorEditorModal('${safeId}')">
        <span>Edit Mentor</span>
      </button>
      <button type="button" role="menuitem" class="mentor-popover-item" onclick="closeMentorAdminMenus(); toggleMentorHiddenState('${safeId}')">
        <span>${m.hidden ? 'Make Public' : 'Hide Draft'}</span>
      </button>
      <div class="mentor-popover-divider"></div>
      <button type="button" role="menuitem" class="mentor-popover-item is-danger" onclick="closeMentorAdminMenus(); deleteMentorEntry('${safeId}')">
        <span>Delete</span>
      </button>
    `;
  } else if (key.startsWith('card:')) {
    const targetId = key.slice(5);
    const fullIdx = mentorsList.findIndex(x => String(x.id) === String(targetId));
    const m = fullIdx >= 0 ? mentorsList[fullIdx] : null;
    if (!m) return;
    const safeId = escapeHtmlSafely(m.id);
    const isPath = getEffectiveMentorsLayoutMode() === 'path';
    const prevLabel = isPath ? 'Move Up' : 'Move Earlier';
    const nextLabel = isPath ? 'Move Down' : 'Move Later';
    popover.innerHTML = `
      <button type="button" role="menuitem" class="mentor-popover-item" onclick="closeMentorAdminMenus(); openMentorEditorModal('${safeId}')">
        <span>Edit</span>
      </button>
      <div class="mentor-popover-divider"></div>
      <button type="button" role="menuitem" class="mentor-popover-item" ${fullIdx <= 0 ? 'disabled' : ''} onclick="closeMentorAdminMenus(); moveMentorOrder('${safeId}', -1)">
        <span>${prevLabel}</span>
      </button>
      <button type="button" role="menuitem" class="mentor-popover-item" ${fullIdx >= mentorsList.length - 1 ? 'disabled' : ''} onclick="closeMentorAdminMenus(); moveMentorOrder('${safeId}', 1)">
        <span>${nextLabel}</span>
      </button>
      <button type="button" role="menuitem" class="mentor-popover-item" onclick="closeMentorAdminMenus(); toggleMentorHiddenState('${safeId}')">
        <span>${m.hidden ? 'Make Public' : 'Hide Draft'}</span>
      </button>
      <div class="mentor-popover-divider"></div>
      <button type="button" role="menuitem" class="mentor-popover-item is-danger" onclick="closeMentorAdminMenus(); deleteMentorEntry('${safeId}')">
        <span>Delete</span>
      </button>
    `;
  } else {
    activeMentorMenuKey = '';
    btn.setAttribute('aria-expanded', 'false');
    if (card) card.classList.remove('is-menu-open');
    return;
  }

  anchor.appendChild(popover);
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
   FULL-SCREEN GUIDING LIGHTS OVERLAY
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
  closeMentorAdminMenus();
  document.body.classList.add('mentors-gallery-lock');

  overlay.classList.remove('hidden');
  overlay.scrollTop = 0;

  renderMentorsGalleryStage();

  if (skipTransition) {
    overlay.style.opacity = '1';
  } else {
    overlay.style.opacity = '0';
    requestAnimationFrame(() => {
      overlay.style.transition = 'opacity 0.32s cubic-bezier(0.22, 1, 0.36, 1)';
      overlay.style.opacity = '1';
    });
  }

  if (typeof syncRouteHash === 'function') syncRouteHash(true);
  if (typeof updateDocumentTitle === 'function') updateDocumentTitle();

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
  closeMentorAdminMenus();
  document.body.classList.remove('mentors-gallery-lock');

  if (activeMentorEditorId) closeMentorEditorModal(true);
  if (activeMentorDetailId) closeMentorDetailModal(true, true);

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
  closeMentorAdminMenus();
  mentorsSessionLayoutMode = nextMode;
  renderMentorsGalleryStage();
}

// Admin-only: persist the currently previewed layout as the cloud default for all visitors
async function setMentorsLayoutAsDefault() {
  if (!isAuthorAuthenticated || isSavingMentorsDefaultLayout) return;
  const mode = getEffectiveMentorsLayoutMode();
  const rawCloud = siteConfig && typeof siteConfig.mentorsLayoutMode === 'string'
    ? siteConfig.mentorsLayoutMode.trim()
    : 'gallery';
  if (mode === rawCloud) return;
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
  closeMentorAdminMenus();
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

async function toggleMentorHiddenState(mentorId) {
  if (!isAuthorAuthenticated) return;
  const idx = mentorsList.findIndex(m => String(m.id) === String(mentorId));
  if (idx < 0) return;
  const prev = mentorsList;
  const nextHidden = !mentorsList[idx].hidden;
  const updated = mentorsList.map((m, i) => (
    i === idx ? Object.assign({}, m, { hidden: nextHidden, updatedAt: new Date().toISOString() }) : m
  ));
  mentorsList = updated;
  if (isMentorsGalleryOpen) renderMentorsGalleryStage();
  if (activeMentorDetailId && String(activeMentorDetailId) === String(mentorId)) {
    refreshActiveMentorDetailModal();
  }
  try {
    const saved = await saveMentorsListToR2(updated);
    if (saved && Array.isArray(saved.mentors)) {
      mentorsList = saved.mentors;
    }
    persistMentorsPublicCacheOnly();
    if (isMentorsGalleryOpen) renderMentorsGalleryStage();
    if (activeMentorDetailId && String(activeMentorDetailId) === String(mentorId)) {
      refreshActiveMentorDetailModal();
    }
    if (typeof refreshMomentLinkedMentorSlots === 'function') refreshMomentLinkedMentorSlots();
  } catch (err) {
    mentorsList = prev;
    if (isMentorsGalleryOpen) renderMentorsGalleryStage();
    if (activeMentorDetailId && String(activeMentorDetailId) === String(mentorId)) {
      refreshActiveMentorDetailModal();
    }
    alert((err && err.message) || 'Failed to update visibility.');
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
  if (count <= 3) return Math.max(1, count);
  return 4;
}

function buildMentorOpenAttrs(safeId) {
  return `role="button" tabindex="0" data-mentor-id="${safeId}" onclick="openMentorDetailModal('${safeId}', { fromGallery: true, triggerEl: this })" onkeydown="if (event.target === this && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openMentorDetailModal('${safeId}', { fromGallery: true, triggerEl: this }); }"`;
}

function buildMentorCardMenuButton(safeId, wrapClass) {
  if (!isAuthorAuthenticated) return '';
  return `
    <div class="mentor-menu-anchor ${wrapClass}" onclick="event.stopPropagation()">
      <button
        type="button"
        data-mentor-menu-btn
        aria-haspopup="menu"
        aria-expanded="false"
        aria-label="Mentor actions"
        onclick="toggleMentorAdminMenu('card:${safeId}', event)"
        class="mentor-card-menu-btn"
      >${MENTOR_ICON_MORE}</button>
    </div>
  `;
}

function buildMentorDraftBadge(m) {
  return m.hidden && isAuthorAuthenticated ? `<span class="mentor-draft-badge">🔒 Hidden</span>` : '';
}

function renderMentorsGalleryStage() {
  const root = document.getElementById('mentors-gallery-overlay');
  if (!root) return;

  closeMentorAdminMenus();

  const visibleList = getVisibleMentorsList();
  const hiddenCount = isAuthorAuthenticated ? mentorsList.filter(m => m && m.hidden).length : 0;
  const layoutMode = getEffectiveMentorsLayoutMode();
  const title = getMentorGalleryTitleSafe();
  const subtitle = getMentorGallerySubtitleSafe();
  const countNum = visibleList.length;
  const hasAnyNotesLinked = visibleList.some(m => Array.isArray(m.linkedNoteIds) && m.linkedNoteIds.length > 0);
  if (hasAnyNotesLinked && (typeof wsVault === 'undefined' || !wsVault)) {
    ensureNotesVaultForMentors();
  }

  // Preserve scroll position across live re-renders of the same layout
  const prevScroller = root.querySelector('.mentors-gallery-scroll');
  const sameLayout = mentorsLastRenderedLayout === layoutMode;
  const restore = {
    scrollTop: prevScroller && sameLayout ? prevScroller.scrollTop : 0
  };

  const segLabels = { gallery: 'Gallery', path: 'Path' };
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

  const topbarControls = `
    <div class="mentors-topbar-actions">
      ${segmentedHtml}
      ${isAuthorAuthenticated ? `
        <button
          type="button"
          onclick="openMentorEditorModal('__new__')"
          class="mentor-topbar-icon-btn"
          aria-label="Add Mentor"
          title="Add Mentor"
        >${MENTOR_ICON_PLUS}</button>
        <div class="mentor-menu-anchor">
          <button
            type="button"
            data-mentor-menu-btn
            aria-haspopup="menu"
            aria-expanded="false"
            aria-label="Gallery options"
            title="Gallery options"
            onclick="toggleMentorAdminMenu('topbar', event)"
            class="mentor-topbar-icon-btn"
          >${MENTOR_ICON_MORE}</button>
        </div>
      ` : ''}
    </div>
  `;

  const headerHtml = isEditingMentorsHeaderMeta && isAuthorAuthenticated
    ? `
      <form onsubmit="saveMentorsHeaderMeta(event)" class="mentor-header-edit-card">
        <div class="mentor-header-edit-head">
          <span class="mentor-header-edit-title">Edit Header</span>
          <span class="mentor-header-edit-meta">Saved to cloud</span>
        </div>
        <div class="mentor-header-edit-fields">
          <input
            id="mentors-header-title-input"
            type="text"
            maxlength="60"
            required
            value="${escapeHtmlSafely(title)}"
            placeholder="Guiding Lights"
            class="mentor-input is-title"
          />
          <input
            id="mentors-header-subtitle-input"
            type="text"
            maxlength="160"
            value="${escapeHtmlSafely(subtitle)}"
            placeholder="Those who lit the way along my self-study journey."
            class="mentor-input"
          />
        </div>
        <div class="mentor-header-edit-actions">
          <button type="button" onclick="toggleMentorsHeaderEditor(false)" class="mentor-ios-secondary-btn">Cancel</button>
          <button id="btn-save-mentors-header" type="submit" class="mentor-ios-primary-btn">Save Title</button>
        </div>
      </form>
    `
    : `
      <div class="mentors-header-title-row">
        <h1 class="mentors-header-title">${escapeHtmlSafely(title)}</h1>
        ${isAuthorAuthenticated ? `
          <button
            type="button"
            onclick="toggleMentorsHeaderEditor(true)"
            aria-label="Edit Title"
            title="Edit Title"
            class="mentors-title-edit-trigger"
          >${MENTOR_ICON_PENCIL}</button>
        ` : ''}
      </div>
      ${subtitle ? `<p class="mentors-header-subtitle">${escapeHtmlSafely(subtitle)}</p>` : ''}
    `;

  let bodyHtml = '';
  if (visibleList.length === 0) {
    bodyHtml = `
      <div class="mentor-empty-card">
        <div class="mentor-empty-icon">✦</div>
        <div>
          <h2 class="mentor-empty-title">
            ${hasFetchedMentorsList ? 'No mentors yet' : 'Loading mentors...'}
          </h2>
          <p class="mentor-empty-desc">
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
  } else if (layoutMode === 'path') {
    const hasAnyYear = visibleList.some(m => Boolean(extractMentorYearLabel(m.discovered)));
    const groups = [];
    for (const m of visibleList) {
      const year = hasAnyYear ? (extractMentorYearLabel(m.discovered) || 'Earlier') : '';
      const lastGroup = groups[groups.length - 1];
      if (!lastGroup || lastGroup.label !== year) {
        groups.push({ label: year, items: [m] });
      } else {
        lastGroup.items.push(m);
      }
    }

    const groupsHtml = groups.map(group => {
      const rowsHtml = group.items.map(m => {
        const visibleNotesCount = getVisibleLinkedNotesForMentor(m).length;
        const safeId = escapeHtmlSafely(m.id);
        const isActive = activeMentorDetailId && String(activeMentorDetailId) === String(m.id);
        const snippet = (m.takeaway && m.takeaway.trim())
          ? `“${m.takeaway.trim()}”`
          : (m.bio && m.bio.trim() ? m.bio.trim() : '');
        return `
          <div class="mentor-path-row ${isActive ? 'is-active' : ''}">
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
                ${snippet ? `<p class="mentor-path-quote mentor-clamp-2">${escapeHtmlSafely(snippet)}</p>` : ''}
                ${m.workTitle ? `<div class="mentor-path-work"><span class="mentor-text-accent">✦</span><span>${escapeHtmlSafely(m.workTitle)}</span></div>` : ''}
                ${visibleNotesCount > 0 ? `<div class="mentor-path-notes">${visibleNotesCount} linked note${visibleNotesCount > 1 ? 's' : ''}</div>` : ''}
              </div>
              ${buildMentorCardMenuButton(safeId, 'mentor-path-menu-wrap')}
            </div>
          </div>
        `;
      }).join('');

      return `
        <div class="mentor-path-year-group">
          ${group.label ? `<div class="mentor-path-year-sticky">${escapeHtmlSafely(group.label)}</div>` : ''}
          ${rowsHtml}
        </div>
      `;
    }).join('');

    bodyHtml = `<div class="mentors-path-list">${groupsHtml}</div>`;
  } else {
    const cols = getMentorsGalleryColumnCount(visibleList.length);
    const cardsHtml = visibleList.map(m => {
      const safeId = escapeHtmlSafely(m.id);
      const subLine = m.epithet
        ? escapeHtmlSafely(m.epithet)
        : (m.discovered ? escapeHtmlSafely(m.discovered) : '');
      return `
        <div class="mentor-person mentor-gallery-item ${m.hidden && isAuthorAuthenticated ? 'is-hidden-draft' : ''}" ${buildMentorOpenAttrs(safeId)}>
          <div class="mentor-portrait-stage">
            <div class="mentor-squircle-frame is-gallery">
              ${buildMentorPortraitMarkup(m, 'mentor-portrait-img mentor-portrait-reveal')}
            </div>
            ${buildMentorCardMenuButton(safeId, 'mentor-card-menu-wrap')}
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
            <button type="button" onclick="closeMentorsGallery()" class="mentor-nav-back-btn" title="Back to Profile">
              ${MENTOR_ICON_CHEVRON_LEFT}
              <span>Profile</span>
            </button>
            <div class="mentors-topbar-scroll-meta">
              <span class="mentors-topbar-title">${escapeHtmlSafely(title)}</span>
              <span class="mentors-topbar-count">${countNum}${hiddenCount > 0 ? ` (+${hiddenCount})` : ''}</span>
            </div>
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
   STAGE INTERACTIONS (Sticky Topbar Title Fade)
   ======================================================================== */
function initMentorsStageInteractions(root, restore = {}) {
  const scroller = root.querySelector('.mentors-gallery-scroll');
  const topbar = root.querySelector('.mentors-gallery-topbar');
  if (!scroller) return;
  if (restore.scrollTop) scroller.scrollTop = restore.scrollTop;
  const syncTopbar = () => {
    if (topbar) topbar.classList.toggle('is-scrolled', scroller.scrollTop > 88);
  };
  scroller.addEventListener('scroll', syncTopbar, { passive: true });
  syncTopbar();
}

/* ========================================================================
   AVATAR FLIP GEOMETRY HELPER
   ======================================================================== */
function findMentorAvatarRect(mentorId, triggerEl = null) {
  const targetId = String(mentorId || '');
  if (!targetId) return null;

  let el = null;
  if (triggerEl && triggerEl.isConnected) {
    el = triggerEl.querySelector('.mentor-squircle-frame, .moment-mentor-thumb') || triggerEl;
  }
  if (!el && isMentorsGalleryOpen) {
    const overlay = document.getElementById('mentors-gallery-overlay');
    if (overlay) {
      const cards = overlay.querySelectorAll('.mentor-person[data-mentor-id]');
      for (const card of cards) {
        if (card.getAttribute('data-mentor-id') === targetId) {
          el = card.querySelector('.mentor-squircle-frame') || card;
          break;
        }
      }
    }
  }
  if (!el) {
    const momentCards = document.querySelectorAll('.moment-mentor-card');
    for (const card of momentCards) {
      const onclickAttr = card.getAttribute('onclick') || '';
      if (onclickAttr.includes(`'${targetId}'`) || onclickAttr.includes(`"${targetId}"`)) {
        el = card.querySelector('.moment-mentor-thumb') || card;
        break;
      }
    }
  }
  if (!el || typeof el.getBoundingClientRect !== 'function') return null;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.top >= window.innerHeight) {
    return null;
  }
  return rect;
}

function bindMentorDetailSwipe() {
  if (mentorDetailSwipeBound) return;
  const panel = document.getElementById('mentor-detail-panel');
  if (!panel) return;
  mentorDetailSwipeBound = true;

  panel.addEventListener('touchstart', (e) => {
    if (!activeMentorDetailId || activeMentorEditorId) return;
    if (!e.touches || e.touches.length !== 1) return;
    const t = e.touches[0];
    mentorDetailTouchStart = { x: t.clientX, y: t.clientY };
  }, { passive: true });

  panel.addEventListener('touchend', (e) => {
    if (!mentorDetailTouchStart || !activeMentorDetailId || activeMentorEditorId) {
      mentorDetailTouchStart = null;
      return;
    }
    const t = e.changedTouches && e.changedTouches[0];
    const start = mentorDetailTouchStart;
    mentorDetailTouchStart = null;
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > 1.6 * Math.abs(dy)) {
      stepMentorDetailModal(dx < 0 ? 1 : -1);
    }
  }, { passive: true });
}

function syncActiveMentorPathRow() {
  if (!isMentorsGalleryOpen) return;
  const overlay = document.getElementById('mentors-gallery-overlay');
  if (!overlay) return;
  const activeId = activeMentorDetailId ? String(activeMentorDetailId) : '';
  overlay.querySelectorAll('.mentor-path-row').forEach(row => {
    const item = row.querySelector('.mentor-person[data-mentor-id]');
    row.classList.toggle('is-active', Boolean(activeId && item && item.getAttribute('data-mentor-id') === activeId));
  });
}

/* ========================================================================
   PUBLIC MENTOR DOSSIER READER MODAL (Contact-Card Hero + FLIP Motion)
   ======================================================================== */
function openMentorDetailModal(mentorId, opts = {}) {
  const mentor = mentorsList.find(m => String(m.id) === String(mentorId));
  if (!mentor) return;
  if (mentor.hidden && !isAuthorAuthenticated) return;

  const modal = document.getElementById('mentor-detail-modal');
  const panel = document.getElementById('mentor-detail-panel');
  if (!modal || !panel) return;

  if (mentorDetailCloseTimer) {
    clearTimeout(mentorDetailCloseTimer);
    mentorDetailCloseTimer = null;
  }
  if (mentorDetailAnimTimer) {
    clearTimeout(mentorDetailAnimTimer);
    mentorDetailAnimTimer = null;
  }

  closeMentorAdminMenus();
  bindMentorDetailSwipe();

  const wasHidden = modal.classList.contains('hidden');
  const srcRect = wasHidden ? findMentorAvatarRect(mentor.id, opts.triggerEl || null) : null;
  const stepDir = typeof opts.stepDir === 'number' ? opts.stepDir : 0;

  activeMentorDetailId = mentor.id;
  if (typeof opts.fromGallery === 'boolean') {
    mentorDetailOpenedFromGallery = opts.fromGallery;
  }

  refreshActiveMentorDetailModal();
  syncActiveMentorPathRow();

  modal.classList.remove('hidden');
  modal.classList.add('flex');

  const reduceMotion = prefersMentorsReducedMotion();
  if (wasHidden) {
    if (!reduceMotion) {
      panel.style.transition = 'none';
      panel.style.transform = '';
      panel.style.opacity = '1';
      modal.style.transition = 'none';
      modal.style.opacity = '0';

      const panelRect = panel.getBoundingClientRect();
      let dx = 0;
      let dy = 16;
      let scale = 0.94;
      if (srcRect && panelRect.width > 0 && panelRect.height > 0) {
        dx = (srcRect.left + srcRect.width / 2) - (panelRect.left + panelRect.width / 2);
        dy = (srcRect.top + srcRect.height / 2) - (panelRect.top + panelRect.height / 2);
        scale = Math.max(0.18, Math.min(0.65, srcRect.width / panelRect.width));
      }

      panel.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      panel.style.opacity = '0';
      // Force reflow before enabling transitions
      void panel.offsetWidth;

      requestAnimationFrame(() => {
        modal.style.transition = 'opacity 0.26s ease';
        modal.style.opacity = '1';
        panel.style.transition = 'transform 0.36s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.24s ease';
        panel.style.transform = 'translate3d(0, 0, 0) scale(1)';
        panel.style.opacity = '1';
        mentorDetailAnimTimer = setTimeout(() => {
          panel.style.transition = '';
          panel.style.transform = '';
          panel.style.opacity = '';
          modal.style.transition = '';
          mentorDetailAnimTimer = null;
        }, 390);
      });
    } else {
      modal.style.opacity = '1';
      panel.style.transform = '';
      panel.style.opacity = '';
    }
  } else if (stepDir !== 0 && !reduceMotion) {
    const stage = panel.querySelector('.mentor-sheet-animate-stage');
    if (stage) {
      stage.style.transition = 'none';
      stage.style.transform = `translate3d(${stepDir * 16}px, 0, 0)`;
      stage.style.opacity = '0.45';
      void stage.offsetWidth;
      requestAnimationFrame(() => {
        stage.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease';
        stage.style.transform = 'translate3d(0, 0, 0)';
        stage.style.opacity = '1';
      });
    }
  }

  if (wasHidden && typeof pushOverlayHistoryMarker === 'function') {
    pushOverlayHistoryMarker('mentor-detail');
  }
  if (typeof syncRouteHash === 'function') syncRouteHash(false);
  if (typeof updateDocumentTitle === 'function') updateDocumentTitle();

  if (Array.isArray(mentor.linkedNoteIds) && mentor.linkedNoteIds.length > 0 && (typeof wsVault === 'undefined' || !wsVault)) {
    ensureNotesVaultForMentors();
  }
  if (typeof hasFetchedLiveMoments === 'undefined' || !hasFetchedLiveMoments) {
    ensureMomentsForMentorBacklinks();
  }
}

function closeMentorDetailModal(fromPopstate = false, immediate = false) {
  const closingId = activeMentorDetailId;
  activeMentorDetailId = null;
  closeMentorAdminMenus();
  syncActiveMentorPathRow();

  const modal = document.getElementById('mentor-detail-modal');
  const panel = document.getElementById('mentor-detail-panel');
  if (mentorDetailCloseTimer) {
    clearTimeout(mentorDetailCloseTimer);
    mentorDetailCloseTimer = null;
  }
  if (mentorDetailAnimTimer) {
    clearTimeout(mentorDetailAnimTimer);
    mentorDetailAnimTimer = null;
  }

  if (!modal || modal.classList.contains('hidden')) {
    if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('mentor-detail');
    return;
  }
  if (fromPopstate) {
    if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('mentor-detail');
  } else if (typeof popOverlayHistoryMarker === 'function') {
    popOverlayHistoryMarker('mentor-detail');
  }
  if (typeof syncRouteHash === 'function') syncRouteHash(false);
  if (typeof updateDocumentTitle === 'function') updateDocumentTitle();

  const finalizeHide = () => {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    modal.style.opacity = '';
    modal.style.transition = '';
    if (panel) {
      panel.style.transform = '';
      panel.style.opacity = '';
      panel.style.transition = '';
    }
    mentorDetailCloseTimer = null;
  };

  if (immediate || !panel || prefersMentorsReducedMotion()) {
    finalizeHide();
    return;
  }

  const targetRect = findMentorAvatarRect(closingId);
  const panelRect = panel.getBoundingClientRect();
  let dx = 0;
  let dy = 12;
  let scale = 0.94;
  if (targetRect && panelRect.width > 0 && panelRect.height > 0) {
    dx = (targetRect.left + targetRect.width / 2) - (panelRect.left + panelRect.width / 2);
    dy = (targetRect.top + targetRect.height / 2) - (panelRect.top + panelRect.height / 2);
    scale = Math.max(0.18, Math.min(0.65, targetRect.width / panelRect.width));
  }

  modal.style.transition = 'opacity 0.24s ease';
  modal.style.opacity = '0';
  panel.style.transition = 'transform 0.28s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.22s ease';
  panel.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
  panel.style.opacity = '0';
  mentorDetailCloseTimer = setTimeout(finalizeHide, 285);
}

function stepMentorDetailModal(delta) {
  const visible = getVisibleMentorsList();
  if (!activeMentorDetailId || visible.length <= 1) return;
  const idx = visible.findIndex(m => String(m.id) === String(activeMentorDetailId));
  if (idx < 0) return;
  const nextIdx = (idx + delta + visible.length) % visible.length;
  openMentorDetailModal(visible[nextIdx].id, {
    fromGallery: mentorDetailOpenedFromGallery,
    stepDir: delta >= 0 ? 1 : -1
  });
}

function jumpMentorDetailModal(targetId) {
  const visible = getVisibleMentorsList();
  if (!activeMentorDetailId || visible.length <= 1) return;
  const curIdx = visible.findIndex(m => String(m.id) === String(activeMentorDetailId));
  const nextIdx = visible.findIndex(m => String(m.id) === String(targetId));
  if (nextIdx < 0 || nextIdx === curIdx) return;
  openMentorDetailModal(visible[nextIdx].id, {
    fromGallery: mentorDetailOpenedFromGallery,
    stepDir: nextIdx > curIdx ? 1 : -1
  });
}

function refreshActiveMentorDetailModal() {
  const panel = document.getElementById('mentor-detail-panel');
  if (!panel || !activeMentorDetailId) return;

  const visible = getVisibleMentorsList();
  const visIdx = visible.findIndex(m => String(m.id) === String(activeMentorDetailId));
  const mentor = visIdx >= 0 ? visible[visIdx] : mentorsList.find(m => String(m.id) === String(activeMentorDetailId));
  if (!mentor || (mentor.hidden && !isAuthorAuthenticated)) {
    closeMentorDetailModal(true, true);
    return;
  }

  const safeName = escapeHtmlSafely(mentor.name);
  const safeAvatarUrl = typeof sanitizeSafeMediaUrl === 'function' ? sanitizeSafeMediaUrl(mentor.avatarUrl, '') : '';
  const hasBio = Boolean(mentor.bio && mentor.bio.trim());
  const hasResearch = Boolean((mentor.workTitle && mentor.workTitle.trim()) || (mentor.workDesc && mentor.workDesc.trim()));
  const hasTakeaway = Boolean(mentor.takeaway && mentor.takeaway.trim());
  const isSingleTakeaway = hasTakeaway && !hasBio && !hasResearch;
  const notesLocked = typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser();
  const linkedNotes = notesLocked ? [] : getVisibleLinkedNotesForMentor(mentor);
  const hasPendingNotes = !notesLocked && Array.isArray(mentor.linkedNoteIds) && mentor.linkedNoteIds.length > 0 && (typeof wsVault === 'undefined' || !wsVault);
  const backlinkedMoments = getVisibleBacklinkedMomentsForMentor(mentor.id);

  const prevMentor = visible.length > 1 && visIdx >= 0 ? visible[(visIdx - 1 + visible.length) % visible.length] : null;
  const nextMentor = visible.length > 1 && visIdx >= 0 ? visible[(visIdx + 1) % visible.length] : null;

  const notesSectionHtml = (linkedNotes.length > 0 || hasPendingNotes)
    ? `
      <div class="mentor-detail-section">
        <div class="mentor-section-head">
          <h3 class="mentor-section-eyebrow">Notes Inspired by Them</h3>
          ${linkedNotes.length > 0 ? `<span class="mentor-index-pill">${linkedNotes.length}</span>` : ''}
        </div>
        ${hasPendingNotes
          ? `<p class="mentor-note-picker-empty">Loading linked notes...</p>`
          : `<div class="mentor-notes-list">
              ${linkedNotes.map(n => `
                <button
                  type="button"
                  onclick="openNoteFromMentor('${escapeHtmlSafely(n.id)}')"
                  class="mentor-note-chip"
                >
                  <div class="mentor-note-chip-main">
                    <span class="mentor-text-accent" aria-hidden="true">↗</span>
                    ${n.zettelId ? `<span class="mentor-note-zettel">${escapeHtmlSafely(n.zettelId)}</span>` : ''}
                    <span class="mentor-note-title truncate">${escapeHtmlSafely(n.title)}</span>
                    ${n.isHidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge">🔒</span>` : ''}
                  </div>
                  <span class="mentor-note-kind">Note</span>
                </button>
              `).join('')}
            </div>`
        }
      </div>
    `
    : '';

  const momentsBacklinksHtml = backlinkedMoments.length > 0
    ? `
      <div class="mentor-moments-backlinks">
        <div class="mentor-section-eyebrow">Moments · ${backlinkedMoments.length}</div>
        <div class="mentor-moments-chips">
          ${backlinkedMoments.slice(0, 8).map(p => {
            const rawSnippet = String(p.rawContent || '').replace(/\s+/g, ' ').trim();
            const snippet = rawSnippet ? (rawSnippet.length > 28 ? rawSnippet.slice(0, 28) + '…' : rawSnippet) : 'View moment';
            const label = p.date ? `${p.date.split('·')[0].trim()} · ${snippet}` : snippet;
            return `
              <button
                type="button"
                onclick="openMomentFromMentor('${escapeHtmlSafely(String(p.dbId || ''))}')"
                class="mentor-moment-backlink-chip"
              >
                ${p.isHidden && isAuthorAuthenticated ? `<span aria-hidden="true">🔒</span>` : ''}
                <span class="truncate">${escapeHtmlSafely(label)}</span>
                <span class="mentor-icon-muted" aria-hidden="true">↗</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    `
    : '';

  const takeawayHtml = hasTakeaway
    ? (isSingleTakeaway
      ? `
        <div class="mentor-takeaway-featured">
          <h3 class="mentor-section-eyebrow" style="margin-bottom:6px;">What I Learned</h3>
          <p class="mentor-takeaway-quote-text whitespace-pre-line">${escapeHtmlSafely(mentor.takeaway)}</p>
        </div>
      `
      : `
        <div class="mentor-detail-section">
          <h3 class="mentor-section-eyebrow">What I Learned</h3>
          <p class="mentor-takeaway-inline whitespace-pre-line">${escapeHtmlSafely(mentor.takeaway)}</p>
        </div>
      `)
    : '';

  const paginationCenterHtml = visible.length <= 16
    ? `
      <div class="mentor-page-dots" role="tablist" aria-label="Mentors">
        ${visible.map((m, i) => `
          <button
            type="button"
            role="tab"
            aria-selected="${i === visIdx ? 'true' : 'false'}"
            aria-label="${escapeHtmlSafely(m.name)}"
            title="${escapeHtmlSafely(m.name)}"
            onclick="jumpMentorDetailModal('${escapeHtmlSafely(m.id)}')"
            class="mentor-page-dot ${i === visIdx ? 'is-active' : ''}"
          ></button>
        `).join('')}
      </div>
    `
    : `<span class="mentor-page-count-fallback">${String(visIdx + 1).padStart(2, '0')} / ${String(visible.length).padStart(2, '0')}</span>`;

  panel.innerHTML = `
    <div class="mentor-sheet-top-chrome">
      <div>${mentor.hidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge">🔒 Hidden</span>` : ''}</div>
      <div class="mentor-sheet-chrome-actions">
        ${isAuthorAuthenticated ? `
          <div class="mentor-menu-anchor">
            <button
              type="button"
              data-mentor-menu-btn
              aria-haspopup="menu"
              aria-expanded="false"
              aria-label="Mentor options"
              onclick="toggleMentorAdminMenu('detail', event)"
              class="mentor-sheet-icon-btn"
            >${MENTOR_ICON_MORE}</button>
          </div>
        ` : ''}
        <button
          type="button"
          onclick="closeMentorDetailModal()"
          aria-label="Close dossier"
          class="mentor-sheet-icon-btn"
        >${MENTOR_ICON_CLOSE}</button>
      </div>
    </div>

    <div class="mentor-sheet-scroll">
      <div class="mentor-sheet-animate-stage">
        <div class="mentor-detail-hero">
          <div
            ${safeAvatarUrl ? `onclick="if (typeof openImageLightbox === 'function') openImageLightbox(['${escapeHtmlSafely(safeAvatarUrl)}'], 0, '${safeName}');"` : ''}
            class="mentor-squircle-frame is-detail ${safeAvatarUrl ? 'cursor-zoom-in' : ''}"
          >
            ${buildMentorPortraitMarkup(mentor, 'mentor-portrait-img')}
          </div>
          <h2 class="mentor-detail-name">${safeName}</h2>
          ${mentor.epithet ? `<p class="mentor-detail-epithet">${escapeHtmlSafely(mentor.epithet)}</p>` : ''}
          ${mentor.discovered ? `<span class="mentor-met-pill">Met · ${escapeHtmlSafely(mentor.discovered)}</span>` : ''}
        </div>

        <div class="mentor-detail-sections">
          ${hasBio ? `
            <div class="mentor-detail-section">
              <h3 class="mentor-section-eyebrow">Biography</h3>
              <p class="mentor-body-text whitespace-pre-line">${escapeHtmlSafely(mentor.bio)}</p>
            </div>
          ` : ''}

          ${hasResearch ? `
            <div class="mentor-landmark-inset">
              <div class="mentor-section-eyebrow is-accent">✦ Greatest Research</div>
              ${mentor.workTitle ? `<div class="mentor-landmark-title">${escapeHtmlSafely(mentor.workTitle)}</div>` : ''}
              ${mentor.workDesc ? `<p class="mentor-body-text whitespace-pre-line">${escapeHtmlSafely(mentor.workDesc)}</p>` : ''}
            </div>
          ` : ''}

          ${takeawayHtml}
          ${notesSectionHtml}
          ${momentsBacklinksHtml}
        </div>
      </div>
    </div>

    ${prevMentor && nextMentor ? `
      <div class="mentor-sheet-footer">
        <button
          type="button"
          onclick="stepMentorDetailModal(-1)"
          class="mentor-nav-ghost-pill"
          title="${escapeHtmlSafely(prevMentor.name)}"
        >
          <span aria-hidden="true">‹</span>
          <span class="mentor-nav-ghost-label truncate">${escapeHtmlSafely(prevMentor.name)}</span>
        </button>
        ${paginationCenterHtml}
        <button
          type="button"
          onclick="stepMentorDetailModal(1)"
          class="mentor-nav-ghost-pill"
          title="${escapeHtmlSafely(nextMentor.name)}"
        >
          <span class="mentor-nav-ghost-label truncate">${escapeHtmlSafely(nextMentor.name)}</span>
          <span aria-hidden="true">›</span>
        </button>
      </div>
    ` : ''}
  `;
}

async function openNoteFromMentor(noteId) {
  if (!noteId) return;
  if (typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser()) return;
  if (activeMentorDetailId) closeMentorDetailModal(true, true);
  if (isMentorsGalleryOpen) closeMentorsGallery(true);
  if (typeof openGlobalSearchResult === 'function') {
    await openGlobalSearchResult('work', noteId);
  }
}

async function openMomentFromMentor(momentDbId) {
  if (!momentDbId) return;
  if (activeMentorDetailId) closeMentorDetailModal(true, true);
  if (isMentorsGalleryOpen) closeMentorsGallery(true);
  if (typeof openGlobalSearchResult === 'function') {
    await openGlobalSearchResult('moment', momentDbId);
  }
}

/* ========================================================================
   GLOBAL KEYBOARD & OUTSIDE-CLICK HANDLERS
   ======================================================================== */
document.addEventListener('click', (e) => {
  if (!activeMentorMenuKey) return;
  if (e.target && e.target.closest && (e.target.closest('.mentor-admin-popover') || e.target.closest('[data-mentor-menu-btn]'))) {
    return;
  }
  closeMentorAdminMenus();
});

// Capture Escape to dismiss an open popover before closing the modal/overlay underneath
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && activeMentorMenuKey) {
    closeMentorAdminMenus();
    e.preventDefault();
    e.stopImmediatePropagation();
  }
}, true);

// Arrow Left/Right navigation inside the mentor detail dossier modal
document.addEventListener('keydown', (e) => {
  if (!activeMentorDetailId || activeMentorEditorId) return;
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  const tag = t && t.tagName ? t.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
  const lightbox = document.getElementById('image-lightbox-modal');
  if (lightbox && !lightbox.classList.contains('hidden')) return;
  e.preventDefault();
  stepMentorDetailModal(e.key === 'ArrowRight' ? 1 : -1);
});

/* ========================================================================
   ADMIN ADD / EDIT MENTOR MODAL (Photo Upload + Multi-Note Picker + Hidden)
   ======================================================================== */
function openMentorEditorModal(idOrNew) {
  if (!isAuthorAuthenticated) return;
  closeMentorAdminMenus();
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
    return `<p class="mentor-note-picker-empty font-mono-code">${loading ? 'Loading Notes vault...' : 'No notes found in Note section.'}</p>`;
  }
  const q = mentorNotePickerQuery.trim().toLowerCase();
  const matched = notes.filter(n => {
    if (!q) return true;
    return String(n.title || '').toLowerCase().includes(q) || String(n.zettelId || '').toLowerCase().includes(q);
  }).slice(0, 30);

  if (matched.length === 0) {
    return `<p class="mentor-note-picker-empty font-mono-code">No matching notes.</p>`;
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
        <span class="mentor-note-picker-opt-main truncate">
          ${n.zettelId ? `<span class="mentor-note-zettel">${escapeHtmlSafely(n.zettelId)}</span>` : ''}
          <span class="truncate">${escapeHtmlSafely(n.title || 'Untitled')}</span>
          ${isHidden ? `<span class="mentor-note-picker-lock">🔒</span>` : ''}
        </span>
        <span class="mentor-note-picker-state font-mono-code ${active ? 'is-active' : ''}">${active ? '✓' : '+'}</span>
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
        <button type="button" onclick="toggleMentorLinkedNote('${escapeHtmlSafely(nid)}')" class="mentor-note-pill-remove" aria-label="Remove note">×</button>
      </span>
    `;
  }).join('');

  host.innerHTML = `
    <div class="mentor-editor-notes-head">
      <span class="mentor-field-label">Embedded Notes (${selectedMentorNoteIds.length})</span>
      <button
        type="button"
        onclick="toggleMentorNotePicker()"
        class="mentor-admin-mini-btn is-accent"
      >${mentorNotePickerOpen ? 'Hide Picker' : '+ Link Notes'}</button>
    </div>
    ${pillsHtml ? `<div class="mentor-selected-pills">${pillsHtml}</div>` : ''}
    ${mentorNotePickerOpen ? `
      <div class="mentor-note-picker-panel">
        <input
          type="text"
          value="${escapeHtmlSafely(mentorNotePickerQuery)}"
          oninput="handleMentorNoteSearch(this.value)"
          placeholder="Search notes by title or Zettel ID..."
          class="mentor-input is-compact"
        />
        <div id="mentor-note-picker-options" class="mentor-note-picker-list">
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
    <div class="mentor-editor-header">
      <div>
        <div class="mentor-section-eyebrow is-accent">Mentors Archive</div>
        <h2 class="mentor-editor-title">${isNew ? 'Add Mentor' : `Edit · ${escapeHtmlSafely(m.name)}`}</h2>
      </div>
      <button
        type="button"
        onclick="closeMentorEditorModal()"
        aria-label="Close editor"
        class="mentor-sheet-icon-btn"
      >${MENTOR_ICON_CLOSE}</button>
    </div>

    <form onsubmit="handleMentorFormSubmit(event)" class="mentor-editor-form">
      <div class="mentor-editor-avatar-box">
        <div class="mentor-squircle-frame is-editor">
          <img id="mentor-editor-avatar-preview" src="${escapeHtmlSafely(safeAvatarUrl)}" alt="" class="mentor-portrait-img ${hasPhoto ? '' : 'hidden'}" />
          <div id="mentor-editor-avatar-fallback" class="mentor-portrait-fallback ${hasPhoto ? 'hidden' : ''}"><span>${escapeHtmlSafely(getMentorInitials(m.name || 'M'))}</span></div>
        </div>
        <div class="mentor-editor-avatar-meta">
          <div class="mentor-editor-avatar-title">Portrait Photo</div>
          <p class="mentor-editor-avatar-hint">Displayed as a rounded-square portrait, framed toward the face.</p>
          <div class="mentor-editor-avatar-actions">
            <label class="mentor-ios-secondary-btn">
              <span>Upload Photo</span>
              <input type="file" accept="image/*" onchange="handleMentorAvatarPick(event)" class="sr-only" />
            </label>
            <button id="mentor-editor-remove-photo" type="button" onclick="removeMentorEditorAvatar()" class="mentor-editor-remove-photo ${hasPhoto ? '' : 'hidden'}">
              Remove
            </button>
          </div>
        </div>
      </div>

      <div class="mentor-editor-grid">
        <label class="mentor-field">
          <span class="mentor-field-label">Name *</span>
          <input id="mentor-field-name" type="text" required maxlength="60" value="${escapeHtmlSafely(m.name || '')}" placeholder="e.g. Richard Feynman" class="mentor-input" />
        </label>
        <label class="mentor-field">
          <span class="mentor-field-label">Date Met (optional)</span>
          <input id="mentor-field-discovered" type="text" maxlength="32" value="${escapeHtmlSafely(m.discovered || '')}" placeholder="e.g. Aug 19, 2024" class="mentor-input" />
        </label>
      </div>

      <label class="mentor-field">
        <span class="mentor-field-label">One-line Role / Epithet (optional)</span>
        <input id="mentor-field-epithet" type="text" maxlength="100" value="${escapeHtmlSafely(m.epithet || '')}" placeholder="e.g. Physicist & First-Principles Teacher" class="mentor-input" />
      </label>

      <label class="mentor-field">
        <span class="mentor-field-label">Biography (optional)</span>
        <textarea id="mentor-field-bio" rows="3" maxlength="1600" placeholder="Who they are and why they matter..." class="mentor-input is-textarea">${escapeHtmlSafely(m.bio || '')}</textarea>
      </label>

      <div class="mentor-landmark-inset">
        <div class="mentor-section-eyebrow is-accent">Greatest Research (Optional)</div>
        <input id="mentor-field-work-title" type="text" maxlength="160" value="${escapeHtmlSafely(m.workTitle || '')}" placeholder="Research / landmark work title" class="mentor-input" />
        <textarea id="mentor-field-work-desc" rows="2" maxlength="1200" placeholder="Brief summary of this work..." class="mentor-input is-textarea">${escapeHtmlSafely(m.workDesc || '')}</textarea>
      </div>

      <label class="mentor-field">
        <span class="mentor-field-label">What I Learned (optional)</span>
        <textarea id="mentor-field-takeaway" rows="2" maxlength="1200" placeholder="Personal reflection or takeaway..." class="mentor-input is-textarea">${escapeHtmlSafely(m.takeaway || '')}</textarea>
      </label>

      <div id="mentor-editor-notes-section" class="mentor-editor-notes-box"></div>

      <label class="mentor-checkbox-row select-none">
        <input id="mentor-field-hidden" type="checkbox" ${m.hidden ? 'checked' : ''} style="accent-color:#0a84ff;" />
        <span>🔒 Hidden (Draft — only visible to Admin)</span>
      </label>

      <p id="mentor-editor-status" class="mentor-editor-status font-mono-code"></p>

      <div class="mentor-editor-footer">
        ${!isNew ? `
          <button
            type="button"
            onclick="deleteMentorEntry('${escapeHtmlSafely(m.id)}')"
            class="mentor-delete-btn"
          >Delete</button>
        ` : '<span></span>'}
        <div class="mentor-editor-footer-right">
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
    statusEl.className = 'mentor-editor-status font-mono-code';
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
      statusEl.className = 'mentor-editor-status is-error font-mono-code';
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
      closeMentorDetailModal(true, true);
    }
    closeMentorEditorModal();
    if (isMentorsGalleryOpen) renderMentorsGalleryStage();
    if (typeof refreshMomentLinkedMentorSlots === 'function') refreshMomentLinkedMentorSlots();
  } catch (err) {
    alert((err && err.message) || 'Failed to delete mentor.');
  }
}
