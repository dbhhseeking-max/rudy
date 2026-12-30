/* ==========================================================================
   VOLUME D: DAILY MOMENTS, CLOUDFLARE R2 MEDIA & COMMENT MODERATION
   ========================================================================== */

const MOMENT_PAGE_SIZE = 12;
const MOMENT_PHOTO_WALL_PAGE_SIZE = 36;
const MOMENT_COMPOSER_DRAFT_KEY = 'rudy_moment_composer_draft_v1';

let liveMomentsPosts = [];
let momentCommentsMap = {};
let selectedMomentFiles = [];
let hasFetchedLiveMoments = false;
let hasStartedMomentsFetch = false;
let hasFetchedMomentComments = false;
let composerPreviewUrls = [];
let selectedMomentStorage = 'github'; // 'r2' | 'github'
let selectedMomentGhFolder = 'moments';
let momentGhFolders = ['moments', 'work-media', 'work-vault'];
let hasLoadedMomentGhFolders = false;
let compressMomentVideoDesktop = false;

// Filter, Pagination, Draft, Note Embed & Deep-Link State
let activeMomentTagFilter = 'ALL';
let activeMomentPendingOnly = false;
let activeMomentHiddenOnly = false;
let composerMomentHidden = false;
let momentVisibleLimit = MOMENT_PAGE_SIZE;
let momentUnpinnedOffset = 0;
let momentHasMoreOnServer = true;
let momentIsFetchingMore = false;
let momentViewMode = 'timeline'; // 'timeline' | 'photos'
let momentPhotoWallLimit = MOMENT_PHOTO_WALL_PAGE_SIZE;
let momentTagsExpanded = false;
let momentTagManagerOpen = false;
let momentEditingTagTarget = '';
let momentPendingDeleteTag = '';
let momentTagManagerMsg = '';
let momentTagManagerTone = 'muted';
let composerLinkedNoteIds = [];
let composerNotePickerOpen = false;
let composerNoteSearch = '';
let composerLinkedTrackId = '';
let composerTrackPickerOpen = false;
let composerTrackSearch = '';
let composerLinkedMentorId = '';
let composerMentorPickerOpen = false;
let composerMentorSearch = '';
let expandedMomentNotesSet = new Set();
let pendingDeepLinkMomentId = null;
let momentHighlightTimer = null;
let activeMomentDetailId = null;
let momentFeedScrollBeforeDetail = 0;
let pendingMomentFlipSnapshot = null;

// Inline Edit State
let editingMomentId = null;
let editMomentDraftText = '';
let editMomentDraftTag = '';
let editMomentKeepMedia = [];
let editMomentRemovedMedia = [];
let editMomentNewFiles = [];
let editMomentPreviewUrls = [];
let editMomentLinkedNoteIds = [];
let editMomentNotePickerOpen = false;
let editMomentNoteSearch = '';
let editMomentLinkedTrackId = '';
let editMomentTrackPickerOpen = false;
let editMomentTrackSearch = '';
let editMomentLinkedMentorId = '';
let editMomentMentorPickerOpen = false;
let editMomentMentorSearch = '';
let editMomentStorage = 'r2';
let editMomentGhFolder = 'moments';
let editMomentVideoCompress = false;
let momentMenuDocListenerBound = false;

function toggleMomentCardMenu(dbId, evt) {
  if (evt) evt.stopPropagation();
  const targetMenu = document.getElementById(`moment-card-menu-${dbId}`);
  const wasHidden = !targetMenu || targetMenu.classList.contains('hidden');
  document.querySelectorAll('.js-moment-card-menu').forEach(el => el.classList.add('hidden'));
  if (targetMenu && wasHidden) {
    targetMenu.classList.remove('hidden');
  }
  if (!momentMenuDocListenerBound) {
    momentMenuDocListenerBound = true;
    document.addEventListener('click', (e) => {
      if (e.target && e.target.closest && e.target.closest('.js-moment-menu-wrap')) return;
      document.querySelectorAll('.js-moment-card-menu').forEach(el => el.classList.add('hidden'));
    });
  }
}

function syncEditMomentDraftInputs() {
  if (!editingMomentId) return;
  const textEl = document.getElementById(`edit-moment-text-${editingMomentId}`);
  const tagEl = document.getElementById(`edit-moment-tag-${editingMomentId}`);
  if (textEl) editMomentDraftText = textEl.value;
  if (tagEl) editMomentDraftTag = tagEl.value;
}

function restoreMomentTransientPreviews() {
  if (selectedMomentFiles.length > 0) {
    renderSelectedComposerMedia();
  }
  if (editingMomentId && editMomentNewFiles.length > 0) {
    renderSelectedEditMedia();
  }
}

function isDesktopDeviceForVideoCompress() {
  const ua = navigator.userAgent || '';
  return !/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
}

function shouldDeferMomentAutoRerender() {
  if (currentView !== 'chapter' || activeBookId !== 'moment') return false;
  if (editingMomentId) return true;
  const activeEl = document.activeElement;
  if (!activeEl) return false;
  const id = activeEl.id || '';
  return (
    id === 'new-moment-text' ||
    id === 'new-moment-tag' ||
    id === 'composer-note-search' ||
    id === 'composer-track-search' ||
    id === 'edit-note-search' ||
    id === 'edit-track-search' ||
    id.startsWith('edit-moment-') ||
    id.startsWith('comment-name-') ||
    id.startsWith('comment-input-')
  );
}

function refreshMomentsViewSafely() {
  if (currentView !== 'chapter' || activeBookId !== 'moment') return;
  if (shouldDeferMomentAutoRerender()) return;
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

/* ========================================================================
   COMPOSER DRAFT AUTOSAVE (PREVENT ACCIDENTAL TEXT LOSS)
   ======================================================================== */
function loadMomentComposerDraft() {
  try {
    const raw = localStorage.getItem(MOMENT_COMPOSER_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_e) {
    return null;
  }
}

function saveMomentComposerDraft(partial = null) {
  try {
    const textEl = document.getElementById('new-moment-text');
    const tagEl = document.getElementById('new-moment-tag');
    const prev = loadMomentComposerDraft() || {};
    const defTag = '';
    const next = {
      text: textEl ? textEl.value : (partial && typeof partial.text === 'string' ? partial.text : (prev.text || '')),
      tag: tagEl ? tagEl.value : (partial && typeof partial.tag === 'string' ? partial.tag : (prev.tag ?? defTag)),
      linkedNoteIds: Array.isArray(composerLinkedNoteIds) ? [...composerLinkedNoteIds] : [],
      linkedNoteId: composerLinkedNoteIds[0] || '',
      linkedTrackId: composerLinkedTrackId || '',
      linkedMentorId: composerLinkedMentorId || '',
      isHidden: Boolean(composerMomentHidden),
      storage: selectedMomentStorage,
      ghFolder: selectedMomentGhFolder
    };
    if (!next.text.trim() && next.linkedNoteIds.length === 0 && !next.linkedTrackId && !next.linkedMentorId && !(next.tag || '').trim() && !next.isHidden) {
      localStorage.removeItem(MOMENT_COMPOSER_DRAFT_KEY);
    } else {
      localStorage.setItem(MOMENT_COMPOSER_DRAFT_KEY, JSON.stringify(next));
    }
  } catch (_e) {}
}

function clearMomentComposerDraft() {
  try {
    localStorage.removeItem(MOMENT_COMPOSER_DRAFT_KEY);
  } catch (_e) {}
}

function resetMomentComposerDraftUi() {
  clearMomentComposerDraft();
  composerLinkedNoteIds = [];
  composerNotePickerOpen = false;
  composerNoteSearch = '';
  composerLinkedTrackId = '';
  composerTrackPickerOpen = false;
  composerTrackSearch = '';
  composerLinkedMentorId = '';
  composerMentorPickerOpen = false;
  composerMentorSearch = '';
  composerMomentHidden = false;
  const textEl = document.getElementById('new-moment-text');
  const tagEl = document.getElementById('new-moment-tag');
  if (textEl) textEl.value = '';
  if (tagEl) tagEl.value = '';
  refreshMomentsViewSafely();
}

function applyComposerDraftIfNeeded() {
  const draft = loadMomentComposerDraft();
  if (!draft) return;
  if (composerLinkedNoteIds.length === 0) {
    const restoredNotes = parseLinkedNoteIds(
      Array.isArray(draft.linkedNoteIds) && draft.linkedNoteIds.length > 0
        ? draft.linkedNoteIds
        : draft.linkedNoteId
    );
    if (restoredNotes.length > 0) {
      composerLinkedNoteIds = restoredNotes;
    }
  }
  if (!composerLinkedTrackId && draft.linkedTrackId) {
    composerLinkedTrackId = String(draft.linkedTrackId);
  }
  if (!composerLinkedMentorId && draft.linkedMentorId) {
    composerLinkedMentorId = String(draft.linkedMentorId);
  }
  composerMomentHidden = Boolean(draft.isHidden);
  if (draft.storage === 'github' || draft.storage === 'r2') {
    selectedMomentStorage = draft.storage;
  }
  if (draft.ghFolder) {
    selectedMomentGhFolder = String(draft.ghFolder);
  }
}

async function ensureMomentGhFoldersLoaded() {
  if (!isAuthorAuthenticated || hasLoadedMomentGhFolders) return;
  hasLoadedMomentGhFolders = true;
  const folders = await fetchGitHubFolders();
  if (Array.isArray(folders) && folders.length > 0) {
    momentGhFolders = Array.from(new Set(['moments', ...folders]));
    refreshMomentsViewSafely();
  }
}

function setMomentStorageTarget(target, mode = 'composer') {
  const cleanTarget = target === 'github' ? 'github' : 'r2';
  if (mode === 'edit') {
    syncEditMomentDraftInputs();
    editMomentStorage = cleanTarget;
  } else {
    selectedMomentStorage = cleanTarget;
    saveMomentComposerDraft();
  }
  if (cleanTarget === 'github') {
    ensureMomentGhFoldersLoaded();
  }
  if (currentView === 'chapter' && activeBookId === 'moment') {
    if (mode === 'composer') saveMomentComposerDraft();
    renderChapterContent('moment');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
}

function setMomentGhFolder(folderName, mode = 'composer') {
  const clean = String(folderName || 'moments').trim() || 'moments';
  if (mode === 'edit') {
    syncEditMomentDraftInputs();
    editMomentGhFolder = clean;
  } else {
    selectedMomentGhFolder = clean;
    saveMomentComposerDraft();
  }
}

function toggleMomentVideoCompress(checked, mode = 'composer') {
  if (mode === 'edit') {
    syncEditMomentDraftInputs();
    editMomentVideoCompress = Boolean(checked);
  } else {
    compressMomentVideoDesktop = Boolean(checked);
  }
}

async function handleCreateMomentGhFolder(mode = 'composer') {
  if (!isAuthorAuthenticated) return;
  const currentFolder = mode === 'edit' ? editMomentGhFolder : selectedMomentGhFolder;
  const raw = window.prompt('输入要在 GitHub 仓库 (rudy-vault) 创建的文件夹路径（例如 moments/2026-11）：', currentFolder || 'moments');
  if (!raw) return;
  const clean = raw.trim().replace(/^\/+|\/+$/g, '');
  if (!clean) return;
  const statusEl = document.getElementById(mode === 'edit' ? `edit-moment-status-${editingMomentId}` : 'composer-status');
  if (statusEl) {
    statusEl.textContent = `Creating folder "${clean}" in rudy-vault...`;
    statusEl.className = 'font-mono-code text-[11px] text-[#e4d4a7]';
    statusEl.classList.remove('hidden');
  }
  try {
    await createGitHubFolder(clean);
    if (!momentGhFolders.includes(clean)) {
      momentGhFolders.push(clean);
    }
    if (mode === 'edit') {
      editMomentGhFolder = clean;
      editMomentStorage = 'github';
    } else {
      selectedMomentGhFolder = clean;
      selectedMomentStorage = 'github';
      saveMomentComposerDraft();
    }
    renderChapterContent('moment');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = `Folder error: ${err.message || 'Check GITHUB_TOKEN in Worker'}`;
      statusEl.className = 'font-mono-code text-[11px] text-rose-400';
      statusEl.classList.remove('hidden');
    }
  }
}

/**
 * Built-in fallback moments removed per user request (displays only Rudy's live moments).
 */
const MOMENTS_POSTS = [];

/**
 * Sorts posts with all Pinned moments first (newest pinned/created first),
 * followed by regular moments in reverse chronological order.
 */
function sortMomentsPosts(posts) {
  return [...posts].sort((a, b) => {
    const aPinned = Boolean(a.isPinned);
    const bPinned = Boolean(b.isPinned);
    if (aPinned !== bPinned) return aPinned ? -1 : 1;
    if (aPinned && bPinned) {
      const aPinTime = a.pinnedAtTs || a.createdAtTs || 0;
      const bPinTime = b.pinnedAtTs || b.createdAtTs || 0;
      if (aPinTime !== bPinTime) return bPinTime - aPinTime;
    }
    return (b.createdAtTs || 0) - (a.createdAtTs || 0);
  });
}

/**
 * Returns cloud-synced Supabase moments (pinned first, then newest first).
 */
function getAllMomentsPosts() {
  const combined = sortMomentsPosts([...liveMomentsPosts, ...MOMENTS_POSTS]);
  return isAuthorAuthenticated ? combined : combined.filter(p => !p.isHidden);
}

/**
 * Extracts up to 3 latest images from all Moments posts for the Profile preview row.
 */
function getLatestMomentThumbnails(limit = 3) {
  const thumbs = [];
  const allPosts = [...liveMomentsPosts, ...MOMENTS_POSTS].sort(
    (a, b) => (b.createdAtTs || 0) - (a.createdAtTs || 0)
  );
  for (const post of allPosts) {
    if (Array.isArray(post.images)) {
      for (const imgPath of post.images) {
        if (!isVideoMediaUrl(imgPath)) {
          thumbs.push(imgPath);
          if (thumbs.length >= limit) return thumbs;
        }
      }
    }
  }
  return thumbs;
}

/* ========================================================================
   TAGS, LIGHTWEIGHT MARKDOWN RENDERING & LINKED NOTE CARD HELPERS
   ======================================================================== */
function normalizeMomentTagToken(rawToken) {
  const clean = String(rawToken || '').trim().replace(/^#+/, '');
  if (!clean) return '';
  return `#${clean}`;
}

function extractMomentTags(post) {
  const tagSet = new Set();
  const rawTagField = String((post && (post.rawTag || post.tag)) || '').trim();
  if (rawTagField) {
    const parts = rawTagField.split(/[\s,，]+/).filter(Boolean);
    for (const part of parts) {
      const normalized = normalizeMomentTagToken(part);
      if (normalized && normalized.length > 1) {
        tagSet.add(normalized);
      }
    }
  }
  const rawContent = String((post && post.rawContent) || '');
  if (rawContent) {
    const regex = /(?:^|[\s(>])#([A-Za-z0-9_\-\u4e00-\u9fa5]{1,40})/g;
    let m;
    while ((m = regex.exec(rawContent)) !== null) {
      if (m[1]) tagSet.add(`#${m[1]}`);
    }
  }
  return Array.from(tagSet);
}

function buildMomentTagStats(posts = getAllMomentsPosts()) {
  const buckets = new Map();
  for (const post of posts) {
    const tags = extractMomentTags(post);
    const seenLower = new Set();
    tags.forEach((rawTag) => {
      const lower = rawTag.toLowerCase();
      if (seenLower.has(lower)) return;
      seenLower.add(lower);
      let entry = buckets.get(lower);
      if (!entry) {
        entry = { key: lower, total: 0, variants: new Map() };
        buckets.set(lower, entry);
      }
      entry.total += 1;
      entry.variants.set(rawTag, (entry.variants.get(rawTag) || 0) + 1);
    });
  }
  return Array.from(buckets.values())
    .map((entry) => {
      let bestLabel = '';
      let bestCount = -1;
      entry.variants.forEach((cnt, variant) => {
        if (cnt > bestCount) {
          bestCount = cnt;
          bestLabel = variant;
        }
      });
      return { key: entry.key, label: bestLabel, count: entry.total };
    })
    .sort((a, b) => b.count - a.count);
}

/**
 * Reuses canonical casing from existing Moments tags so "#idiom" / "#Idiom"
 * never split or create duplicate casing variants when saving.
 */
function resolveCanonicalMomentTagsInput(rawInput, allowEmpty = true) {
  const stats = buildMomentTagStats();
  const canonicalByLower = new Map(stats.map(item => [item.key, item.label]));
  const parts = String(rawInput || '').trim().split(/[\s,，]+/).filter(Boolean);
  if (parts.length === 0) {
    return '';
  }
  const seen = new Set();
  const resolved = [];
  for (const part of parts) {
    const token = normalizeMomentTagToken(part);
    if (!token || token.length <= 1) continue;
    const lower = token.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    resolved.push(canonicalByLower.get(lower) || token);
  }
  if (resolved.length > 0) return resolved.join(' ');
  return '';
}

function buildMomentTagQuickPickHtml(inputId, currentValue, tagStats, mode = 'composer') {
  if (!Array.isArray(tagStats) || tagStats.length === 0) return '';
  const activeTokens = new Set(
    String(currentValue || '')
      .trim()
      .split(/[\s,，]+/)
      .filter(Boolean)
      .map(t => normalizeMomentTagToken(t).toLowerCase())
  );
  return `
    <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
      <span class="font-mono-code text-[10px] text-white/40 uppercase mr-0.5">Reuse Tag:</span>
      ${tagStats.map((item) => {
        const isSelected = activeTokens.has(item.key);
        return `
          <button
            type="button"
            onclick="applyMomentTagPreset('${escapeHtmlSafely(inputId)}', '${escapeHtmlSafely(item.label)}', '${mode}', this)"
            data-moment-tag-chip="${escapeHtmlSafely(item.key)}"
            class="js-moment-tag-chip px-2 py-0.5 rounded-full border font-mono-code text-[10px] transition cursor-pointer ${
              isSelected
                ? 'border-[#0a84ff]/70 bg-[#0a84ff]/20 text-[#0a84ff]'
                : 'border-white/12 bg-white/[0.03] text-white/60 hover:text-[#0a84ff] hover:border-[#0a84ff]/45'
            }"
          >${escapeHtmlSafely(item.label)}</button>
        `;
      }).join('')}
      ${isAuthorAuthenticated ? `
        <button
          type="button"
          onclick="toggleMomentTagManager(true)"
          class="px-2 py-0.5 rounded-full border border-white/15 bg-white/[0.04] hover:border-[#0a84ff]/55 font-mono-code text-[10px] text-[#0a84ff] transition cursor-pointer"
          title="Rename, merge, or delete Moments tags"
        >⚙ Manage</button>
      ` : ''}
    </div>
  `;
}

function applyMomentTagPreset(inputId, tagLabel, mode, btnEl) {
  const input = document.getElementById(inputId);
  if (input) {
    input.value = tagLabel;
  }
  if (mode === 'edit') {
    syncEditMomentDraftInputs();
  } else {
    saveMomentComposerDraft();
  }
  const container = btnEl ? btnEl.parentElement : null;
  if (container) {
    const targetLower = String(tagLabel || '').toLowerCase();
    container.querySelectorAll('.js-moment-tag-chip').forEach((chip) => {
      const isMatch = chip.getAttribute('data-moment-tag-chip') === targetLower;
      chip.className = `js-moment-tag-chip px-2 py-0.5 rounded-full border font-mono-code text-[10px] transition cursor-pointer ${
        isMatch
          ? 'border-[#0a84ff]/70 bg-[#0a84ff]/20 text-[#0a84ff]'
          : 'border-white/12 bg-white/[0.03] text-white/60 hover:text-[#0a84ff] hover:border-[#0a84ff]/45'
      }`;
    });
  }
}

function setMomentTagFilter(tagLabel) {
  const next = (!tagLabel || tagLabel === 'ALL')
    ? 'ALL'
    : (activeMomentTagFilter.toLowerCase() === String(tagLabel).toLowerCase() ? 'ALL' : String(tagLabel));
  activeMomentTagFilter = next;
  activeMomentPendingOnly = false;
  momentVisibleLimit = MOMENT_PAGE_SIZE;
  momentPhotoWallLimit = MOMENT_PHOTO_WALL_PAGE_SIZE;
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function toggleMomentPendingFilter() {
  activeMomentPendingOnly = !activeMomentPendingOnly;
  if (activeMomentPendingOnly) {
    activeMomentTagFilter = 'ALL';
    activeMomentHiddenOnly = false;
    momentViewMode = 'timeline';
  }
  momentVisibleLimit = MOMENT_PAGE_SIZE;
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function toggleMomentHiddenFilter() {
  if (!isAuthorAuthenticated) return;
  activeMomentHiddenOnly = !activeMomentHiddenOnly;
  if (activeMomentHiddenOnly) {
    activeMomentPendingOnly = false;
    activeMomentTagFilter = 'ALL';
    momentViewMode = 'timeline';
  }
  momentVisibleLimit = MOMENT_PAGE_SIZE;
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function toggleComposerMomentHidden() {
  composerMomentHidden = !composerMomentHidden;
  saveMomentComposerDraft();
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

async function loadMoreMoments() {
  momentVisibleLimit += MOMENT_PAGE_SIZE;
  const unpinnedLoaded = liveMomentsPosts.filter(p => !p.isPinned).length;
  if (momentHasMoreOnServer && unpinnedLoaded < momentVisibleLimit && !momentIsFetchingMore) {
    momentIsFetchingMore = true;
    renderChapterContent('moment');
    try {
      const accessToken = typeof getAuthorAccessTokenSafe === 'function' ? await getAuthorAccessTokenSafe() : '';
      const moreRows = await fetchSupabaseRestFast(
        `moments?select=*&or=(is_pinned.is.null,is_pinned.eq.false)&order=created_at.desc&limit=${MOMENT_PAGE_SIZE}&offset=${momentUnpinnedOffset}`,
        accessToken
      );
      if (Array.isArray(moreRows)) {
        momentUnpinnedOffset += moreRows.length;
        momentHasMoreOnServer = moreRows.length >= MOMENT_PAGE_SIZE;
        const mapped = mapMomentRows(moreRows);
        const existingIds = new Set(liveMomentsPosts.map(p => String(p.dbId)));
        const fresh = mapped.filter(p => !existingIds.has(String(p.dbId)));
        if (fresh.length > 0) {
          liveMomentsPosts = liveMomentsPosts.concat(fresh);
          await fetchMomentCommentsForKeys(fresh.map(p => String(p.dbId)));
        }
      }
    } catch (err) {
      console.warn('Load more moments skipped:', err);
    } finally {
      momentIsFetchingMore = false;
    }
  }
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

async function fetchAllRemainingMomentsHistory() {
  if (momentIsFetchingMore) return;
  momentIsFetchingMore = true;
  renderChapterContent('moment');
  try {
    const accessToken = typeof getAuthorAccessTokenSafe === 'function' ? await getAuthorAccessTokenSafe() : '';
    const allRows = await fetchSupabaseRestFast('moments?select=*&order=created_at.desc', accessToken);
    if (Array.isArray(allRows)) {
      liveMomentsPosts = mapMomentRows(allRows);
      momentHasMoreOnServer = false;
      momentUnpinnedOffset = liveMomentsPosts.filter(p => !p.isPinned).length;
      momentVisibleLimit = Math.max(momentVisibleLimit, liveMomentsPosts.length);
      await fetchMomentCommentsForKeys(liveMomentsPosts.map(p => String(p.dbId)));
    }
  } catch (err) {
    console.warn('Full history load skipped:', err);
  } finally {
    momentIsFetchingMore = false;
    renderChapterContent('moment');
    if (typeof syncFolioDockRail === 'function') syncFolioDockRail();
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
}

function setMomentViewMode(mode) {
  const next = mode === 'photos' ? 'photos' : 'timeline';
  if (momentViewMode === next) return;
  momentViewMode = next;
  if (next === 'photos') {
    activeMomentPendingOnly = false;
    momentPhotoWallLimit = MOMENT_PHOTO_WALL_PAGE_SIZE;
  }
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function loadMoreMomentPhotos() {
  momentPhotoWallLimit += MOMENT_PHOTO_WALL_PAGE_SIZE;
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function jumpFromPhotoWallToMoment(momentId, evt) {
  if (evt) evt.stopPropagation();
  if (!momentId) return;
  momentViewMode = 'timeline';
  focusMomentCardById(momentId);
}

function toggleMomentTagBarExpand() {
  momentTagsExpanded = !momentTagsExpanded;
  if (!momentTagsExpanded) {
    momentTagManagerOpen = false;
    momentEditingTagTarget = '';
    momentPendingDeleteTag = '';
  }
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function toggleMomentTagManager(forceExpand = false) {
  if (!isAuthorAuthenticated) return;
  if (forceExpand) {
    momentTagsExpanded = true;
    momentTagManagerOpen = true;
  } else {
    momentTagManagerOpen = !momentTagManagerOpen;
  }
  if (!momentTagManagerOpen) {
    momentEditingTagTarget = '';
    momentPendingDeleteTag = '';
  } else if (!momentEditingTagTarget) {
    const firstTag = buildMomentTagStats()[0];
    if (firstTag) momentEditingTagTarget = firstTag.label;
  }
  momentTagManagerMsg = '';
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function selectMomentTagToManage(tagLabel) {
  momentEditingTagTarget = String(tagLabel || '').trim();
  momentPendingDeleteTag = '';
  momentTagManagerMsg = '';
  renderChapterContent('moment');
  setTimeout(() => {
    const inp = document.getElementById('moment-tag-merge-input');
    if (inp) inp.focus();
  }, 40);
}

function escapeRegExpChars(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripOrReplaceTagInLocationField(rawLocation, oldTagLower, replacementTag = '') {
  const parts = String(rawLocation || '').trim().split(/[\s,，]+/).filter(Boolean);
  const out = [];
  const seen = new Set();
  for (const part of parts) {
    const tok = normalizeMomentTagToken(part);
    if (!tok || tok.length <= 1) continue;
    const isOld = tok.toLowerCase() === oldTagLower;
    if (isOld) {
      if (replacementTag) {
        const repLower = replacementTag.toLowerCase();
        if (!seen.has(repLower)) {
          seen.add(repLower);
          out.push(replacementTag);
        }
      }
      continue;
    }
    const lower = tok.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      out.push(tok);
    }
  }
  return out.join(' ');
}

function stripOrReplaceInlineTagInContent(rawContent, oldTagLabel, replacementTag = '') {
  const source = String(rawContent || '');
  const bareName = String(oldTagLabel || '').replace(/^#/, '').trim();
  if (!source || !bareName) return source;
  const escaped = escapeRegExpChars(bareName);
  const re = new RegExp(`(^|[\\s(>])#${escaped}(?=$|[\\s.,!?;:)<])`, 'gi');
  if (replacementTag) {
    return source.replace(re, `$1${replacementTag}`);
  }
  return source
    .replace(re, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^[ \t]+|[ \t]+$/gm, '');
}

async function renameOrMergeMomentTag(event) {
  if (event) event.preventDefault();
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated || !momentEditingTagTarget) return;

  const inputEl = document.getElementById('moment-tag-merge-input');
  const rawNext = inputEl ? inputEl.value.trim() : '';
  const targetNormalized = normalizeMomentTagToken(rawNext);
  if (!targetNormalized || targetNormalized.length <= 1) {
    momentTagManagerMsg = 'Please enter a valid target tag (e.g. #Cooking).';
    momentTagManagerTone = 'err';
    renderChapterContent('moment');
    return;
  }

  const stats = buildMomentTagStats();
  const existingCanonical = stats.find(t => t.key === targetNormalized.toLowerCase());
  const finalTargetTag = existingCanonical && existingCanonical.label.toLowerCase() !== momentEditingTagTarget.toLowerCase()
    ? existingCanonical.label
    : targetNormalized;

  if (finalTargetTag === momentEditingTagTarget) {
    momentTagManagerMsg = 'New tag name is identical to the current tag.';
    momentTagManagerTone = 'muted';
    renderChapterContent('moment');
    return;
  }

  const oldLower = momentEditingTagTarget.toLowerCase();
  const affectedPosts = liveMomentsPosts.filter(post =>
    post.dbId && extractMomentTags(post).some(t => t.toLowerCase() === oldLower)
  );
  if (affectedPosts.length === 0) {
    momentTagManagerMsg = 'No editable cloud posts use that tag.';
    momentTagManagerTone = 'err';
    renderChapterContent('moment');
    return;
  }

  momentTagManagerMsg = `Updating ${affectedPosts.length} post(s)...`;
  momentTagManagerTone = 'muted';
  renderChapterContent('moment');

  let updatedCount = 0;
  try {
    for (const post of affectedPosts) {
      const nextLoc = stripOrReplaceTagInLocationField(post.rawTag, oldLower, finalTargetTag);
      const nextContent = stripOrReplaceInlineTagInContent(post.rawContent, momentEditingTagTarget, finalTargetTag);
      const { error } = await client
        .from('moments')
        .update({ location: nextLoc, content: nextContent })
        .eq('id', post.dbId);
      if (error) throw error;
      post.rawTag = nextLoc;
      post.tag = escapeHtmlSafely(nextLoc);
      post.rawContent = nextContent;
      post.text = escapeHtmlSafely(nextContent);
      updatedCount += 1;
    }
    if (activeMomentTagFilter.toLowerCase() === oldLower) {
      activeMomentTagFilter = finalTargetTag;
    }
    momentTagManagerMsg = `✓ Merged ${momentEditingTagTarget} → ${finalTargetTag} (${updatedCount} post${updatedCount > 1 ? 's' : ''})`;
    momentTagManagerTone = 'ok';
    momentEditingTagTarget = finalTargetTag;
    momentPendingDeleteTag = '';
    await fetchLiveMoments();
  } catch (err) {
    momentTagManagerMsg = `Merge failed: ${formatSupabaseMomentMutationError(err)}`;
    momentTagManagerTone = 'err';
  }
  renderChapterContent('moment');
  if (typeof syncFolioDockRail === 'function') syncFolioDockRail();
}

async function deleteMomentTagAcrossPosts(tagLabel) {
  if (!isAuthorAuthenticated || !tagLabel) return;
  if (momentPendingDeleteTag !== tagLabel) {
    momentPendingDeleteTag = tagLabel;
    renderChapterContent('moment');
    return;
  }
  const client = ensureSupabaseClient();
  if (!client) return;

  const oldLower = tagLabel.toLowerCase();
  const affectedPosts = liveMomentsPosts.filter(post =>
    post.dbId && extractMomentTags(post).some(t => t.toLowerCase() === oldLower)
  );
  if (affectedPosts.length === 0) {
    momentPendingDeleteTag = '';
    momentTagManagerMsg = 'No editable cloud posts use that tag.';
    momentTagManagerTone = 'err';
    renderChapterContent('moment');
    return;
  }

  momentTagManagerMsg = `Removing ${tagLabel} from ${affectedPosts.length} post(s)...`;
  momentTagManagerTone = 'muted';
  renderChapterContent('moment');

  let updatedCount = 0;
  try {
    for (const post of affectedPosts) {
      const nextLoc = stripOrReplaceTagInLocationField(post.rawTag, oldLower, '');
      const nextContent = stripOrReplaceInlineTagInContent(post.rawContent, tagLabel, '');
      const { error } = await client
        .from('moments')
        .update({ location: nextLoc, content: nextContent })
        .eq('id', post.dbId);
      if (error) throw error;
      post.rawTag = nextLoc;
      post.tag = escapeHtmlSafely(nextLoc);
      post.rawContent = nextContent;
      post.text = escapeHtmlSafely(nextContent);
      updatedCount += 1;
    }
    if (activeMomentTagFilter.toLowerCase() === oldLower) {
      activeMomentTagFilter = 'ALL';
    }
    momentPendingDeleteTag = '';
    momentEditingTagTarget = '';
    momentTagManagerMsg = `✓ Deleted ${tagLabel} from ${updatedCount} post${updatedCount > 1 ? 's' : ''}`;
    momentTagManagerTone = 'ok';
    await fetchLiveMoments();
  } catch (err) {
    momentPendingDeleteTag = '';
    momentTagManagerMsg = `Delete failed: ${formatSupabaseMomentMutationError(err)}`;
    momentTagManagerTone = 'err';
  }
  renderChapterContent('moment');
  if (typeof syncFolioDockRail === 'function') syncFolioDockRail();
}

/**
 * Safely renders Moment body text with inline code, bold, italic, ==highlight==,
 * strikethrough, markdown/bare links, and clickable #tags (XSS-safe).
 */
function renderMomentRichText(rawText) {
  const source = String(rawText || '');
  if (!source) return '';

  const codeTokens = [];
  const linkTokens = [];

  // Escape raw HTML before applying controlled inline markdown
  let s = escapeHtmlSafely(source);

  // Protect inline code spans first
  s = s.replace(/`([^`\n]+)`/g, (_m, codeBody) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code class="px-1.5 py-0.5 rounded bg-white/10 border border-white/10 font-mono-code text-[12px] text-[#e4d4a7]">${codeBody}</code>`);
    return `@@MOMENT_CODE_${idx}@@`;
  });

  // Markdown links [label](https://...)
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi, (_m, label, url) => {
    const safeUrl = sanitizeSafeMediaUrl(url.replace(/&amp;/g, '&'));
    if (!safeUrl) return label;
    const idx = linkTokens.length;
    linkTokens.push(
      `<a href="${escapeHtmlSafely(safeUrl)}" target="_blank" rel="noopener noreferrer" class="text-[#e4d4a7] underline decoration-[#e4d4a7]/45 hover:decoration-[#e4d4a7] transition">${label}</a>`
    );
    return `@@MOMENT_LINK_${idx}@@`;
  });

  // Bare URLs (https://... or http://...)
  s = s.replace(/(^|[\s(])((https?:\/\/)[^\s<)"']+)/gi, (_m, prefix, rawUrl) => {
    let cleanUrl = rawUrl;
    let trailing = '';
    while (/[.,;:!?)]$/.test(cleanUrl)) {
      trailing = cleanUrl.slice(-1) + trailing;
      cleanUrl = cleanUrl.slice(0, -1);
    }
    const safeUrl = sanitizeSafeMediaUrl(cleanUrl.replace(/&amp;/g, '&'));
    if (!safeUrl) return `${prefix}${rawUrl}`;
    const idx = linkTokens.length;
    linkTokens.push(
      `<a href="${escapeHtmlSafely(safeUrl)}" target="_blank" rel="noopener noreferrer" class="text-[#e4d4a7] underline decoration-[#e4d4a7]/45 hover:decoration-[#e4d4a7] break-all transition">${cleanUrl}</a>`
    );
    return `${prefix}@@MOMENT_LINK_${idx}@@${trailing}`;
  });

  // ==Highlight==, **Bold**, *Italic*, ~~Strike~~
  s = s.replace(/==([^=\n]+)==/g, '<mark class="moment-highlight">$1</mark>');
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong class="font-semibold text-[#f7f4ec]">$1</strong>');
  s = s.replace(/(^|[^\*])\*([^*\n]+)\*(?!\*)/g, '$1<em class="italic text-white/90">$2</em>');
  s = s.replace(/~~([^~\n]+)~~/g, '<del class="opacity-55">$1</del>');

  // Clickable inline #hashtags (prefix excludes '&' so HTML entities like &#39; are never matched)
  s = s.replace(/(^|[\s(>])#([A-Za-z0-9_\-\u4e00-\u9fa5]{1,40})/g, (_m, prefix, tagWord) => {
    const fullTag = `#${tagWord}`;
    return `${prefix}<button type="button" onclick="setMomentTagFilter('${escapeHtmlSafely(fullTag)}')" class="moment-inline-tag">${escapeHtmlSafely(fullTag)}</button>`;
  });

  s = s.replace(/@@MOMENT_LINK_(\d+)@@/g, (_m, idx) => linkTokens[Number(idx)] || '');
  s = s.replace(/@@MOMENT_CODE_(\d+)@@/g, (_m, idx) => codeTokens[Number(idx)] || '');
  return s;
}

function getMomentVaultNoteById(noteId) {
  if (!noteId || typeof wsLoadVault !== 'function') return null;
  const vault = wsLoadVault();
  if (!vault || !Array.isArray(vault.notes)) return null;
  const note = vault.notes.find(n => String(n.id) === String(noteId));
  if (!note) return null;
  const canSeeDrafts = typeof isAuthorAuthenticated !== 'undefined' && Boolean(isAuthorAuthenticated);
  const isHiddenNote = typeof wsIsNoteHidden === 'function' ? wsIsNoteHidden(note, vault) : Boolean(note.hidden || note.isDraft);
  if (isHiddenNote && !canSeeDrafts) return null;
  const folder = Array.isArray(vault.folders) && note.folderId
    ? vault.folders.find(f => String(f.id) === String(note.folderId))
    : null;
  return { note, folderName: folder ? folder.name : '' };
}

function isMomentNoteHiddenDraft(noteId) {
  if (!noteId || typeof wsLoadVault !== 'function') return false;
  const canSeeDrafts = typeof isAuthorAuthenticated !== 'undefined' && Boolean(isAuthorAuthenticated);
  if (canSeeDrafts) return false;
  const vault = wsLoadVault();
  if (!vault || !Array.isArray(vault.notes)) return false;
  const note = vault.notes.find(n => String(n.id) === String(noteId));
  return Boolean(note && (typeof wsIsNoteHidden === 'function' ? wsIsNoteHidden(note, vault) : (note.hidden || note.isDraft)));
}

function getMomentNoteExcerptMarkdown(mdContent, isExpanded) {
  const normalized = String(mdContent || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return '*Empty note*';
  if (isExpanded) return normalized;
  const lines = normalized.split('\n');
  const sliced = lines.slice(0, 10).join('\n');
  return sliced.length > 520 ? `${sliced.slice(0, 520)}...` : sliced;
}

function buildMomentLinkedNoteCardHtml(noteId, momentKey, context = 'feed') {
  if (!noteId) return '';
  const match = getMomentVaultNoteById(noteId);
  const safeNoteId = escapeHtmlSafely(noteId);

  if (!match) {
    if (isMomentNoteHiddenDraft(noteId)) return '';
    const stillLoading = typeof wsHasFetchedCloudVault !== 'undefined' && !wsHasFetchedCloudVault;
    if (!stillLoading && !isAuthorAuthenticated) return '';
    return `
      <div
        data-moment-note-slot="${safeNoteId}"
        data-moment-key="${escapeHtmlSafely(momentKey)}"
        class="moment-note-card rounded-xl border border-white/15 bg-[#16181d]/90 p-3.5 max-w-lg"
      >
        <div class="flex items-center justify-between gap-2 text-xs font-mono-code text-white/50">
          <span>📒 ${stillLoading ? 'Loading linked Note...' : 'Linked note is no longer in Note archive.'}</span>
        </div>
      </div>
    `;
  }

  const { note, folderName } = match;
  const expandKey = `${momentKey}::${note.id}`;
  const isExpanded = context === 'detail' && expandedMomentNotesSet.has(expandKey);
  const excerptMd = getMomentNoteExcerptMarkdown(note.content, isExpanded);
  const renderedMd = typeof wsRenderMarkdown === 'function'
    ? wsRenderMarkdown(excerptMd)
    : `<p>${renderMomentRichText(excerptMd)}</p>`;
  const needsExpand = String(note.content || '').length > 300 || String(note.content || '').split('\n').length > 8;
  const readMoreAction = context === 'feed'
    ? `openMomentDetailWithExpandedNote('${escapeHtmlSafely(momentKey)}', '${escapeHtmlSafely(note.id)}', event)`
    : `toggleMomentNoteExpand('${escapeHtmlSafely(expandKey)}')`;

  const isLinkedNoteHidden = typeof wsIsNoteHidden === 'function' ? wsIsNoteHidden(note) : Boolean(note.hidden || note.isDraft);
  return `
    <div
      data-moment-note-slot="${safeNoteId}"
      data-moment-key="${escapeHtmlSafely(momentKey)}"
      class="moment-note-card rounded-xl border border-white/15 bg-gradient-to-br from-[#191b20]/95 to-[#121418]/95 p-3.5 sm:p-4 max-w-lg space-y-2.5 shadow-lg"
    >
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-2">
        <div class="min-w-0 flex items-center gap-2">
          <span class="text-[#0a84ff] text-xs shrink-0" aria-hidden="true">📒</span>
          <span class="font-serif-editorial text-base text-[#f3f1ec] truncate">${escapeHtmlSafely(note.title || 'Untitled Note')}</span>
          ${isLinkedNoteHidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge shrink-0">🔒 Hidden</span>` : ''}
        </div>
        ${folderName ? `<span class="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/12 font-mono-code text-[10px] text-white/75 shrink-0">📁 ${escapeHtmlSafely(folderName)}</span>` : ''}
      </div>

      <div class="ws-md-preview moment-note-md ${isExpanded ? 'is-expanded' : 'is-collapsed'}">
        ${renderedMd}
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/8 font-mono-code text-[11px]">
        ${needsExpand ? `
          <button
            type="button"
            onclick="${readMoreAction}"
            class="text-[#0a84ff] hover:text-[#5ac8fa] transition cursor-pointer"
          >${isExpanded ? '▲ Collapse Note' : '▼ Read Full Note'}</button>
        ` : '<span></span>'}
        <button
          type="button"
          onclick="openWorkNoteFromMoment('${escapeHtmlSafely(note.id)}')"
          class="text-white/65 hover:text-[#0a84ff] transition cursor-pointer ml-auto"
        >Open in Note ↗</button>
      </div>
    </div>
  `;
}

function openMomentDetailWithExpandedNote(momentId, noteId, event = null) {
  if (event && typeof event.stopPropagation === 'function') {
    event.stopPropagation();
  }
  if (momentId && noteId) {
    expandedMomentNotesSet.add(`${momentId}::${noteId}`);
  }
  openMomentDetail(momentId, event);
}

function parseLinkedNoteIds(raw) {
  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          list = parsed;
        } else {
          list = [trimmed];
        }
      } catch (_e) {
        list = [trimmed];
      }
    } else {
      list = [trimmed];
    }
  } else if (raw != null) {
    list = [String(raw)];
  }
  const seen = new Set();
  const result = [];
  for (const item of list) {
    const clean = String(item || '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
}

function serializeLinkedNoteIds(ids) {
  const clean = parseLinkedNoteIds(ids);
  if (clean.length === 0) return null;
  if (clean.length === 1) return clean[0];
  return JSON.stringify(clean);
}

function getPostLinkedNoteIds(post) {
  if (!post) return [];
  if (Array.isArray(post.linkedNoteIds)) return parseLinkedNoteIds(post.linkedNoteIds);
  return parseLinkedNoteIds(post.linkedNoteId);
}

function buildMomentLinkedNotesBlockHtml(noteIds, momentKey, context = 'feed') {
  const stillLoading = typeof wsHasFetchedCloudVault !== 'undefined' && !wsHasFetchedCloudVault;
  const ids = parseLinkedNoteIds(noteIds).filter(nid => {
    if (isMomentNoteHiddenDraft(nid)) return false;
    if (!isAuthorAuthenticated && !stillLoading && !getMomentVaultNoteById(nid)) return false;
    return true;
  });
  if (ids.length === 0) return '';
  if (ids.length === 1) {
    const singleHtml = buildMomentLinkedNoteCardHtml(ids[0], momentKey, context);
    if (context === 'detail') {
      return `<div class="moment-detail-notes-list"><div class="moment-detail-note-item" data-detail-note-id="${escapeHtmlSafely(ids[0])}">${singleHtml}</div></div>`;
    }
    return singleHtml;
  }

  if (context === 'detail') {
    return `
      <div class="moment-detail-notes-list" data-detail-notes-for="${escapeHtmlSafely(momentKey)}">
        <div class="moment-detail-notes-header">
          <span class="moment-detail-notes-count">📒 ${ids.length} Attached Notes</span>
        </div>
        ${ids.map((nid, idx) => `
          <div class="moment-detail-note-item" data-detail-note-id="${escapeHtmlSafely(nid)}" data-detail-note-index="${idx}">
            ${buildMomentLinkedNoteCardHtml(nid, momentKey, 'detail')}
          </div>
        `).join('')}
      </div>
    `;
  }

  // Page A: 2+ notes piled together as notched smoked-glass title tabs (no excerpt until Page B)
  const maxVisible = 4;
  const visibleIds = ids.slice(0, maxVisible);
  const hiddenCount = Math.max(0, ids.length - maxVisible);

  const cardsHtml = visibleIds.map((nid, idx) => {
    const match = getMomentVaultNoteById(nid);
    const title = match
      ? (match.note.title || 'Untitled Note')
      : (stillLoading ? 'Loading linked Note...' : 'Linked note unavailable');
    const zettelId = match && match.note && match.note.zettelId ? String(match.note.zettelId).trim() : '';
    const folderName = match ? match.folderName : '';
    const isTopCard = idx === visibleIds.length - 1;
    const toneIdx = idx % 4;
    return `
      <div
        class="moment-note-pile-card ${isTopCard ? 'is-pile-top' : ''}"
        data-pile-note-id="${escapeHtmlSafely(nid)}"
        data-tab-tone="${toneIdx}"
        style="--pile-index: ${idx}; --pile-total: ${visibleIds.length};"
      >
        <div class="moment-note-pile-notch" aria-hidden="true"></div>
        <div class="moment-note-pile-row">
          <div class="min-w-0 flex items-center gap-2">
            <span class="moment-note-pile-dot" aria-hidden="true"></span>
            ${zettelId ? `<span class="moment-note-pile-id shrink-0">${escapeHtmlSafely(zettelId)}</span>` : ''}
            <span class="moment-note-pile-title truncate">${escapeHtmlSafely(title)}</span>
          </div>
          ${folderName ? `<span class="moment-note-pile-folder shrink-0">${escapeHtmlSafely(folderName)}</span>` : ''}
        </div>
      </div>
    `;
  }).join('');

  return `
    <div
      class="moment-note-pile"
      data-moment-pile-key="${escapeHtmlSafely(momentKey)}"
      data-moment-pile-ids="${escapeHtmlSafely(JSON.stringify(ids))}"
      role="button"
      tabindex="0"
      aria-label="Open moment detail to expand ${ids.length} attached notes"
      onclick="openMomentDetail('${escapeHtmlSafely(momentKey)}', event)"
      onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openMomentDetail('${escapeHtmlSafely(momentKey)}', event);}"
    >
      <div class="moment-note-pile-meta">
        <span class="moment-note-pile-badge">Linked Notes · ${ids.length} Stacked</span>
        <span class="moment-note-pile-cta">Tap to expand ↗</span>
      </div>
      <div class="moment-note-pile-stack">
        ${cardsHtml}
      </div>
      <div class="moment-note-pile-footer">
        ✦ ${hiddenCount > 0 ? `+${hiddenCount} more · ` : ''}Tap to expand notes (${ids.length}) ✦
      </div>
    </div>
  `;
}

function refreshMomentLinkedNoteSlots() {
  if (currentView !== 'chapter' || activeBookId !== 'moment') return;
  if (activeMomentDetailId) {
    renderChapterContent('moment');
    return;
  }
  const slots = document.querySelectorAll('[data-moment-note-slot]');
  slots.forEach((slot) => {
    const noteId = slot.getAttribute('data-moment-note-slot') || '';
    const momentKey = slot.getAttribute('data-moment-key') || noteId;
    if (!noteId) return;
    slot.outerHTML = buildMomentLinkedNoteCardHtml(noteId, momentKey);
  });
  const piles = document.querySelectorAll('[data-moment-pile-key]');
  piles.forEach((pile) => {
    const momentKey = pile.getAttribute('data-moment-pile-key') || '';
    const rawIds = pile.getAttribute('data-moment-pile-ids') || '[]';
    const ids = parseLinkedNoteIds(rawIds);
    if (!momentKey || ids.length < 2) return;
    pile.outerHTML = buildMomentLinkedNotesBlockHtml(ids, momentKey, 'feed');
  });
}

function toggleMomentNoteExpand(expandKey) {
  if (!expandKey) return;
  if (expandedMomentNotesSet.has(expandKey)) {
    expandedMomentNotesSet.delete(expandKey);
  } else {
    expandedMomentNotesSet.add(expandKey);
  }
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function openWorkNoteFromMoment(noteId) {
  if (!noteId) return;
  if (typeof wsOpenCardFromExternal === 'function') {
    wsOpenCardFromExternal(noteId);
  } else if (typeof wsLoadVault === 'function') {
    const vault = wsLoadVault();
    const target = vault.notes.find(n => String(n.id) === String(noteId));
    if (target) {
      vault.activeNoteId = target.id;
      if (!vault.openTabIds.includes(target.id)) {
        vault.openTabIds.push(target.id);
      }
      if (typeof wsPendingDeepLinkNoteId !== 'undefined') {
        wsPendingDeepLinkNoteId = target.id;
      }
    }
  } else if (typeof wsPendingDeepLinkNoteId !== 'undefined') {
    wsPendingDeepLinkNoteId = String(noteId);
  }
  switchChapterDirectly('work');
}

/* ========================================================================
   SHARED MULTI-NOTE PICKER FOR COMPOSER & INLINE EDITOR
   ======================================================================== */
function toggleMomentNotePicker(mode = 'composer') {
  if (mode === 'edit') {
    syncEditMomentDraftInputs();
    editMomentNotePickerOpen = !editMomentNotePickerOpen;
    if (editMomentNotePickerOpen) editMomentTrackPickerOpen = false;
  } else {
    saveMomentComposerDraft();
    composerNotePickerOpen = !composerNotePickerOpen;
    if (composerNotePickerOpen) composerTrackPickerOpen = false;
  }
  if (typeof wsHasFetchedCloudVault !== 'undefined' && !wsHasFetchedCloudVault && typeof wsFetchVaultFromR2 === 'function') {
    wsFetchVaultFromR2();
  }
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function toggleMomentLinkedNote(mode, noteId) {
  const cleanId = String(noteId || '').trim();
  if (!cleanId) return;
  if (mode === 'edit') {
    syncEditMomentDraftInputs();
    const idx = editMomentLinkedNoteIds.indexOf(cleanId);
    if (idx >= 0) {
      editMomentLinkedNoteIds.splice(idx, 1);
    } else {
      editMomentLinkedNoteIds.push(cleanId);
    }
  } else {
    saveMomentComposerDraft();
    const idx = composerLinkedNoteIds.indexOf(cleanId);
    if (idx >= 0) {
      composerLinkedNoteIds.splice(idx, 1);
    } else {
      composerLinkedNoteIds.push(cleanId);
    }
    saveMomentComposerDraft();
  }
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function removeMomentLinkedNote(mode, noteId) {
  const cleanId = String(noteId || '').trim();
  if (mode === 'edit') {
    syncEditMomentDraftInputs();
    editMomentLinkedNoteIds = editMomentLinkedNoteIds.filter(id => id !== cleanId);
  } else {
    saveMomentComposerDraft();
    composerLinkedNoteIds = composerLinkedNoteIds.filter(id => id !== cleanId);
    saveMomentComposerDraft();
  }
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function moveMomentLinkedNote(mode, index, delta) {
  const list = mode === 'edit' ? editMomentLinkedNoteIds : composerLinkedNoteIds;
  const targetIdx = index + delta;
  if (!Array.isArray(list) || index < 0 || index >= list.length || targetIdx < 0 || targetIdx >= list.length) return;
  if (mode === 'edit') {
    syncEditMomentDraftInputs();
  } else {
    saveMomentComposerDraft();
  }
  const [moved] = list.splice(index, 1);
  list.splice(targetIdx, 0, moved);
  if (mode !== 'edit') saveMomentComposerDraft();
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function selectMomentLinkedNote(mode, noteId) {
  if (!noteId) {
    if (mode === 'edit') {
      syncEditMomentDraftInputs();
      editMomentLinkedNoteIds = [];
      editMomentNotePickerOpen = false;
    } else {
      saveMomentComposerDraft();
      composerLinkedNoteIds = [];
      composerNotePickerOpen = false;
      saveMomentComposerDraft();
    }
    renderChapterContent('moment');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
    return;
  }
  toggleMomentLinkedNote(mode, noteId);
}

function handleMomentNoteSearchInput(mode, query) {
  const clean = String(query || '');
  if (mode === 'edit') {
    editMomentNoteSearch = clean;
  } else {
    composerNoteSearch = clean;
  }
  const listEl = document.getElementById(`${mode}-moment-note-options`);
  if (listEl) {
    const selectedIds = mode === 'edit' ? editMomentLinkedNoteIds : composerLinkedNoteIds;
    listEl.innerHTML = buildMomentNotePickerOptionsHtml(mode, clean, selectedIds);
  }
}

function buildMomentNotePickerOptionsHtml(mode, searchQuery, selectedNoteIds = []) {
  const vault = typeof wsLoadVault === 'function' ? wsLoadVault() : { notes: [], folders: [] };
  const q = String(searchQuery || '').trim().toLowerCase();
  const selectedSet = new Set(parseLinkedNoteIds(selectedNoteIds));
  const folderMap = new Map((vault.folders || []).map(f => [f.id, f.name]));
  const notes = (vault.notes || []).filter((n) => {
    if (!q) return true;
    return String(n.title || '').toLowerCase().includes(q) || String(n.content || '').toLowerCase().includes(q);
  }).slice(0, 30);

  if (notes.length === 0) {
    return `<p class="px-2.5 py-2 text-[11px] font-mono-code text-white/40">No matching notes found.</p>`;
  }

  return notes.map((n) => {
    const fName = n.folderId ? (folderMap.get(n.folderId) || '') : '';
    const isSelected = selectedSet.has(String(n.id));
    return `
      <button
        type="button"
        onclick="toggleMomentLinkedNote('${mode}', '${escapeHtmlSafely(n.id)}')"
        class="w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs transition cursor-pointer ${
          isSelected
            ? 'bg-[#0a84ff]/18 border border-[#0a84ff]/45 text-[#f3f1ec]'
            : 'hover:bg-white/[0.06] border border-transparent text-[#f3f1ec]'
        }"
      >
        <span class="truncate">${isSelected ? '✓ ' : '📒 '}${escapeHtmlSafely(n.title || 'Untitled')}</span>
        ${fName ? `<span class="font-mono-code text-[10px] text-white/40 shrink-0">${escapeHtmlSafely(fName)}</span>` : ''}
      </button>
    `;
  }).join('');
}

function buildMomentNotePickerUi(mode, selectedNoteIds, isOpen, searchQuery) {
  const ids = parseLinkedNoteIds(selectedNoteIds);
  const chipHtml = ids.map((nid, idx) => {
    const selectedMatch = getMomentVaultNoteById(nid);
    const label = selectedMatch ? selectedMatch.note.title : nid;
    const canMoveUp = idx > 0;
    const canMoveDown = idx < ids.length - 1;
    return `
      <div class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#0a84ff]/40 bg-[#0a84ff]/12 text-[11px] font-mono-code text-[#0a84ff]">
        ${ids.length > 1 ? `<span class="text-[10px] opacity-60">${idx + 1}.</span>` : ''}
        <span class="truncate max-w-[180px]">📒 ${escapeHtmlSafely(label)}</span>
        ${ids.length > 1 ? `
          <button
            type="button"
            onclick="moveMomentLinkedNote('${mode}', ${idx}, -1)"
            ${canMoveUp ? '' : 'disabled'}
            title="Move up"
            class="px-0.5 text-white/60 hover:text-white disabled:opacity-25 cursor-pointer"
          >↑</button>
          <button
            type="button"
            onclick="moveMomentLinkedNote('${mode}', ${idx}, 1)"
            ${canMoveDown ? '' : 'disabled'}
            title="Move down"
            class="px-0.5 text-white/60 hover:text-white disabled:opacity-25 cursor-pointer"
          >↓</button>
        ` : ''}
        <button
          type="button"
          onclick="removeMomentLinkedNote('${mode}', '${escapeHtmlSafely(nid)}')"
          title="Remove linked note"
          class="text-white/60 hover:text-rose-300 cursor-pointer pl-0.5"
        >✕</button>
      </div>
    `;
  }).join('');

  const drawerHtml = isOpen
    ? `
      <div class="rounded-xl border border-white/15 bg-black/55 p-2.5 space-y-2">
        <div class="flex items-center gap-2">
          <input
            id="${mode}-note-search"
            type="text"
            value="${escapeHtmlSafely(searchQuery)}"
            oninput="handleMomentNoteSearchInput('${mode}', this.value)"
            placeholder="Search & pick multiple Notes..."
            class="flex-1 min-w-0 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-[#f3f1ec] placeholder-white/35 focus:outline-none focus:border-[#0a84ff]"
          />
          <button
            type="button"
            onclick="toggleMomentNotePicker('${mode}')"
            class="px-2 py-1 rounded border border-white/15 font-mono-code text-[10px] text-white/55 hover:text-white cursor-pointer"
          >Done${ids.length ? ` (${ids.length})` : ''}</button>
        </div>
        <div id="${mode}-moment-note-options" class="max-h-48 overflow-y-auto space-y-0.5">
          ${buildMomentNotePickerOptionsHtml(mode, searchQuery, ids)}
        </div>
      </div>
    `
    : '';

  return { chipHtml, drawerHtml };
}


/* ========================================================================
   LINKED ART VINYL TRACK CARD & PICKER (COMPOSER + INLINE EDITOR)
   ======================================================================== */
function ensureArtCatalogForMoments() {
  if (typeof hasFetchedArtCatalog !== 'undefined' && !hasFetchedArtCatalog && typeof fetchArtVinylCatalog === 'function') {
    fetchArtVinylCatalog();
  }
  if (typeof hasFetchedPodcastCatalog !== 'undefined' && !hasFetchedPodcastCatalog && typeof fetchArtPodcastCatalog === 'function') {
    fetchArtPodcastCatalog();
  }
}

let momentAudioPickerKind = 'music'; // 'music' | 'podcast'
let momentPodcastStartInput = '';

function parseMomentLinkedAudioRef(rawRef) {
  const clean = String(rawRef || '').trim();
  if (!clean) return { kind: 'music', id: '', startSec: null, startLabel: '' };
  const atIdx = clean.indexOf('@');
  const id = (atIdx >= 0 ? clean.slice(0, atIdx) : clean).trim();
  const rawTs = atIdx >= 0 ? clean.slice(atIdx + 1).trim() : '';
  const isPodcast = /^ep-/i.test(id);
  let startSec = null;
  let startLabel = '';
  if (isPodcast && rawTs) {
    if (typeof parseTimestampToSeconds === 'function') {
      startSec = parseTimestampToSeconds(rawTs);
    } else if (/^\d+$/.test(rawTs)) {
      startSec = Number(rawTs);
    } else {
      const parts = rawTs.split(':').map(Number);
      if (parts.length === 2 && parts.every(Number.isFinite)) startSec = parts[0] * 60 + parts[1];
      if (parts.length === 3 && parts.every(Number.isFinite)) startSec = parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
    if (startSec !== null && startSec >= 0) {
      startLabel = typeof formatPodcastTimestamp === 'function'
        ? formatPodcastTimestamp(startSec)
        : rawTs;
    }
  }
  return { kind: isPodcast ? 'podcast' : 'music', id, startSec, startLabel };
}

function getMomentPodcastById(epId) {
  if (!epId || typeof artPodcastEpisodes === 'undefined' || !Array.isArray(artPodcastEpisodes)) return null;
  return artPodcastEpisodes.find(e => e && String(e.id) === String(epId)) || null;
}

function setMomentAudioPickerKind(kind, mode) {
  momentAudioPickerKind = kind === 'podcast' ? 'podcast' : 'music';
  if (momentAudioPickerKind === 'podcast') ensureArtCatalogForMoments();
  const opts = document.getElementById(`${mode}-moment-track-options`);
  if (opts) opts.innerHTML = buildMomentTrackPickerOptionsHtml(mode, mode === 'edit' ? editMomentTrackSearch : composerTrackSearch);
  const tsWrap = document.getElementById(`${mode}-moment-pod-ts-wrap`);
  if (tsWrap) tsWrap.classList.toggle('hidden', momentAudioPickerKind !== 'podcast');
  document.querySelectorAll(`.js-moment-audio-tab-${mode}`).forEach(btn => {
    const match = btn.getAttribute('data-audio-kind') === momentAudioPickerKind;
    btn.classList.toggle('is-active', match);
  });
}

function selectMomentLinkedPodcast(mode, epId) {
  const tsEl = document.getElementById(`${mode}-moment-pod-ts-input`);
  const rawTs = (tsEl ? tsEl.value : momentPodcastStartInput).trim();
  let ref = String(epId || '');
  if (ref && rawTs) {
    const sec = typeof parseTimestampToSeconds === 'function' ? parseTimestampToSeconds(rawTs) : null;
    if (sec !== null && sec > 0) {
      const formatted = typeof formatPodcastTimestamp === 'function' ? formatPodcastTimestamp(sec) : rawTs;
      ref = `${ref}@${formatted}`;
    }
  }
  momentPodcastStartInput = '';
  selectMomentLinkedTrack(mode, ref);
}

async function playArtPodcastFromMoment(epId, startSec = null) {
  if (!epId) return;
  if (typeof loadFeatureModule === 'function') {
    await loadFeatureModule('art').catch(() => {});
  }
  if (typeof selectPodcastEpisode === 'function') {
    selectPodcastEpisode(epId, true, startSec);
  }
}

async function openArtPodcastFromMoment(epId, startSec = null) {
  if (!epId) return;
  if (typeof loadFeatureModule === 'function') {
    await loadFeatureModule('art').catch(() => {});
  }
  if (typeof openPodcastEpisodeDetail === 'function') {
    openPodcastEpisodeDetail(epId, { startSec });
  }
}

function buildMomentLinkedPodcastCardHtml(refInfo, momentKey) {
  const ep = getMomentPodcastById(refInfo.id);
  const safeEpId = escapeHtmlSafely(refInfo.id);
  const safeMomentKey = escapeHtmlSafely(momentKey);

  if (!ep) {
    const stillLoading = typeof hasFetchedPodcastCatalog !== 'undefined' && !hasFetchedPodcastCatalog;
    if (stillLoading) ensureArtCatalogForMoments();
    if (!stillLoading && !isAuthorAuthenticated) return '';
    return `
      <div
        data-moment-track-slot="${safeEpId}${refInfo.startLabel ? '@' + escapeHtmlSafely(refInfo.startLabel) : ''}"
        data-moment-key="${safeMomentKey}"
        class="moment-podcast-card"
      >
        <span class="moment-podcast-empty">🎙 ${stillLoading ? 'Loading linked podcast...' : 'Linked episode is no longer in Podcast archive.'}</span>
      </div>
    `;
  }
  if (ep.hidden && !isAuthorAuthenticated) return '';

  const isThisPlaying =
    typeof activeAudioKind !== 'undefined' && activeAudioKind === 'podcast' &&
    typeof isVinylPlaying !== 'undefined' && Boolean(isVinylPlaying) &&
    typeof activePodcastId !== 'undefined' && String(activePodcastId) === String(ep.id);

  const safeTitle = escapeHtmlSafely(ep.title || 'Untitled Episode');
  const safeCover = typeof sanitizeSafeMediaUrl === 'function' ? sanitizeSafeMediaUrl(ep.coverUrl) : '';
  const durStr = ep.durationSec && typeof formatPodcastDurationMin === 'function' ? formatPodcastDurationMin(ep.durationSec) : '';
  const badgeStr = refInfo.startLabel ? `PODCAST · FROM ${refInfo.startLabel}` : `PODCAST${durStr ? ` · ${durStr}` : ''}`;
  const startArg = refInfo.startSec !== null && Number.isFinite(refInfo.startSec) ? refInfo.startSec : 'null';

  const coverHtml = safeCover
    ? `<img src="${escapeHtmlSafely(safeCover)}" alt="${safeTitle}" loading="lazy" decoding="async" class="w-full h-full object-cover" />`
    : `<div class="moment-podcast-cover-fallback">🎙</div>`;

  const playIconSvg = isThisPlaying
    ? `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>`
    : `<svg class="w-3.5 h-3.5 translate-x-[1px]" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>`;

  return `
    <div
      data-moment-track-slot="${safeEpId}${refInfo.startLabel ? '@' + escapeHtmlSafely(refInfo.startLabel) : ''}"
      data-moment-key="${safeMomentKey}"
      class="moment-podcast-card ${isThisPlaying ? 'is-playing' : ''}"
    >
      <button
        type="button"
        onclick="playArtPodcastFromMoment('${safeEpId}', ${startArg})"
        aria-label="${isThisPlaying ? 'Pause' : 'Play'} ${safeTitle}"
        class="moment-podcast-cover"
      >${coverHtml}</button>
      <div class="moment-podcast-body">
        <div class="moment-podcast-kicker-row">
          <span class="moment-podcast-kicker">${escapeHtmlSafely(badgeStr)}</span>
          ${ep.hidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge shrink-0">🔒 Hidden</span>` : ''}
        </div>
        <div class="moment-podcast-title">${safeTitle}</div>
        ${ep.summary ? `<div class="moment-podcast-sub">${escapeHtmlSafely(ep.summary)}</div>` : ''}
      </div>
      <div class="moment-podcast-actions">
        <button
          type="button"
          onclick="playArtPodcastFromMoment('${safeEpId}', ${startArg})"
          aria-label="${isThisPlaying ? 'Pause' : 'Play'} ${safeTitle}"
          class="moment-podcast-play-btn ${isThisPlaying ? 'is-playing' : ''}"
        >${playIconSvg}</button>
        <button
          type="button"
          onclick="openArtPodcastFromMoment('${safeEpId}', ${startArg})"
          class="moment-podcast-transcript-btn"
          title="Open episode & transcript"
        >Transcript ↗</button>
      </div>
    </div>
  `;
}

function getMomentArtTrackById(trackId) {
  if (!trackId || typeof artVinylTracks === 'undefined' || !Array.isArray(artVinylTracks)) return null;
  return artVinylTracks.find(t => String(t.id) === String(trackId)) || null;
}

function buildMomentLinkedTrackCardHtml(trackId, momentKey) {
  if (!trackId) return '';
  const refInfo = parseMomentLinkedAudioRef(trackId);
  if (refInfo.kind === 'podcast') {
    return buildMomentLinkedPodcastCardHtml(refInfo, momentKey);
  }
  const track = getMomentArtTrackById(trackId);
  const safeTrackId = escapeHtmlSafely(trackId);
  const safeMomentKey = escapeHtmlSafely(momentKey);

  if (!track) {
    const stillLoading = typeof hasFetchedArtCatalog !== 'undefined' && !hasFetchedArtCatalog;
    if (stillLoading) ensureArtCatalogForMoments();
    if (!stillLoading && !isAuthorAuthenticated) return '';
    return `
      <div
        data-moment-track-slot="${safeTrackId}"
        data-moment-key="${safeMomentKey}"
        class="moment-track-card rounded-xl border border-white/15 p-3 max-w-lg"
      >
        <div class="flex items-center justify-between gap-2 text-xs font-mono-code text-white/50">
          <span>♪ ${stillLoading ? 'Loading linked song...' : 'Linked song is no longer in Art archive.'}</span>
        </div>
      </div>
    `;
  }
  if (track.hidden && !isAuthorAuthenticated) return '';

  const isInPlayer = typeof extractedVinylId !== 'undefined' && String(extractedVinylId) === String(track.id);
  const isThisPlaying = isInPlayer && typeof isVinylPlaying !== 'undefined' && Boolean(isVinylPlaying);
  const safeTitle = escapeHtmlSafely(track.title || 'Untitled');
  const safeArtist = escapeHtmlSafely(track.artist || 'Curated by Rudy');
  const safeMood = escapeHtmlSafely(track.mood || '');
  const safeCover = typeof sanitizeSafeMediaUrl === 'function' ? sanitizeSafeMediaUrl(track.coverUrl) : '';
  const accent = typeof sanitizeHexColor === 'function' ? sanitizeHexColor(track.accent, '#522437') : '#522437';

  const coverHtml = safeCover
    ? `<img src="${escapeHtmlSafely(safeCover)}" alt="${safeTitle}" loading="lazy" decoding="async" class="w-full h-full object-cover" />`
    : `<div class="w-full h-full flex items-center justify-center" style="background: radial-gradient(circle at 30% 30%, ${accent}, #121014);">
         <span class="w-5 h-5 rounded-full border border-white/25 bg-black/50 flex items-center justify-center text-[9px] text-[#e4d4a7]">♪</span>
       </div>`;

  const playIconSvg = isThisPlaying
    ? `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>`
    : `<svg class="w-3.5 h-3.5 translate-x-[1px]" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>`;

  return `
    <div
      data-moment-track-slot="${safeTrackId}"
      data-moment-key="${safeMomentKey}"
      class="moment-track-card ${isThisPlaying ? 'is-playing' : ''} rounded-xl border p-3 max-w-lg shadow-lg"
    >
      <div class="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onclick="playArtTrackFromMoment('${safeTrackId}')"
          aria-label="${isThisPlaying ? 'Pause' : 'Play'} ${safeTitle}"
          class="moment-track-cover cursor-pointer group focus:outline-none"
        >
          ${coverHtml}
        </button>

        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-1.5 min-w-0">
            ${isThisPlaying
              ? `<span class="inline-flex items-end gap-[2px] h-2.5 shrink-0" aria-hidden="true"><span class="eq-bar"></span><span class="eq-bar"></span><span class="eq-bar"></span></span>`
              : `<span class="text-[#0a84ff] text-xs shrink-0" aria-hidden="true">♪</span>`
            }
            <span class="font-serif-editorial text-[15px] text-[#f3f1ec] truncate">${safeTitle}</span>
            ${track.hidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge shrink-0">🔒 Hidden</span>` : ''}
          </div>
          <div class="flex items-center gap-1.5 text-[11px] text-white/55 truncate mt-0.5">
            <span class="font-serif-editorial italic truncate">${safeArtist}</span>
            ${safeMood ? `<span class="text-white/25">·</span><span class="font-mono-code text-[10px] text-white/45 truncate">${safeMood}</span>` : ''}
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onclick="playArtTrackFromMoment('${safeTrackId}')"
            title="${isThisPlaying ? 'Pause' : 'Play in Vinyl Player'}"
            aria-label="${isThisPlaying ? 'Pause' : 'Play'} ${safeTitle}"
            class="moment-track-play-btn"
          >${playIconSvg}</button>
          <button
            type="button"
            onclick="openArtTrackFromMoment('${safeTrackId}')"
            title="Open this record in Art"
            class="hidden sm:inline-flex font-mono-code text-[10px] text-white/55 hover:text-[#0a84ff] transition cursor-pointer"
          >Art ↗</button>
        </div>
      </div>
    </div>
  `;
}

function refreshMomentLinkedTrackSlots() {
  if (currentView !== 'chapter' || activeBookId !== 'moment') return;
  const slots = document.querySelectorAll('[data-moment-track-slot]');
  slots.forEach((slot) => {
    const trackId = slot.getAttribute('data-moment-track-slot') || '';
    const momentKey = slot.getAttribute('data-moment-key') || trackId;
    if (!trackId) return;
    slot.outerHTML = buildMomentLinkedTrackCardHtml(trackId, momentKey);
  });
  const composerOpts = document.getElementById('composer-moment-track-options');
  if (composerOpts) {
    composerOpts.innerHTML = buildMomentTrackPickerOptionsHtml('composer', composerTrackSearch);
  }
  const editOpts = document.getElementById('edit-moment-track-options');
  if (editOpts) {
    editOpts.innerHTML = buildMomentTrackPickerOptionsHtml('edit', editMomentTrackSearch);
  }
}

async function playArtTrackFromMoment(trackId) {
  if (!trackId) return;
  if (typeof loadFeatureModule === 'function') {
    await loadFeatureModule('art').catch(() => {});
  }
  if (typeof selectVinylTrack === 'function') {
    selectVinylTrack(trackId, true);
  }
}

async function openArtTrackFromMoment(trackId) {
  if (!trackId) return;
  await switchChapterDirectly('art');
  if (typeof selectedArtMood !== 'undefined') {
    selectedArtMood = 'ALL';
  }
  setTimeout(() => {
    const escaped = CSS.escape ? CSS.escape(String(trackId)) : String(trackId);
    const card = document.querySelector(`[data-vinyl-card="${escaped}"]`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.remove('is-moment-highlighted');
      void card.offsetWidth;
      card.classList.add('is-moment-highlighted');
      setTimeout(() => card.classList.remove('is-moment-highlighted'), 2200);
    }
  }, 160);
}

function toggleMomentTrackPicker(mode = 'composer') {
  if (mode === 'edit') {
    syncEditMomentDraftInputs();
    editMomentTrackPickerOpen = !editMomentTrackPickerOpen;
    if (editMomentTrackPickerOpen) editMomentNotePickerOpen = false;
  } else {
    saveMomentComposerDraft();
    composerTrackPickerOpen = !composerTrackPickerOpen;
    if (composerTrackPickerOpen) composerNotePickerOpen = false;
  }
  ensureArtCatalogForMoments();
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function selectMomentLinkedTrack(mode, trackId) {
  if (mode === 'edit') {
    syncEditMomentDraftInputs();
    editMomentLinkedTrackId = String(trackId || '');
    editMomentTrackPickerOpen = false;
  } else {
    saveMomentComposerDraft();
    composerLinkedTrackId = String(trackId || '');
    composerTrackPickerOpen = false;
    saveMomentComposerDraft();
  }
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function handleMomentTrackSearchInput(mode, query) {
  const clean = String(query || '');
  if (mode === 'edit') {
    editMomentTrackSearch = clean;
  } else {
    composerTrackSearch = clean;
  }
  const listEl = document.getElementById(`${mode}-moment-track-options`);
  if (listEl) {
    listEl.innerHTML = buildMomentTrackPickerOptionsHtml(mode, clean);
  }
}

function buildMomentTrackPickerOptionsHtml(mode, searchQuery) {
  if (momentAudioPickerKind === 'podcast') {
    const stillLoading = typeof hasFetchedPodcastCatalog !== 'undefined' && !hasFetchedPodcastCatalog;
    const eps = (typeof artPodcastEpisodes !== 'undefined' && Array.isArray(artPodcastEpisodes)) ? artPodcastEpisodes : [];
    if (stillLoading && eps.length === 0) {
      return `<p class="px-2.5 py-2 text-[11px] font-mono-code text-white/40">Loading Podcast catalog...</p>`;
    }
    const q = String(searchQuery || '').trim().toLowerCase();
    const matched = eps.filter((ep) => {
      if (!q) return true;
      return (
        String(ep.title || '').toLowerCase().includes(q) ||
        String(ep.episodeNumber || '').toLowerCase().includes(q) ||
        String(ep.summary || '').toLowerCase().includes(q)
      );
    }).slice(0, 20);
    if (matched.length === 0) {
      return `<p class="px-2.5 py-2 text-[11px] font-mono-code text-white/40">No matching podcast episodes found.</p>`;
    }
    return matched.map((ep) => {
      const safeCover = typeof sanitizeSafeMediaUrl === 'function' ? sanitizeSafeMediaUrl(ep.coverUrl) : '';
      const thumb = safeCover
        ? `<img src="${escapeHtmlSafely(safeCover)}" alt="" class="w-6 h-6 rounded-md object-cover shrink-0 border border-white/15" />`
        : `<span class="w-6 h-6 rounded-md bg-white/[0.06] border border-white/12 flex items-center justify-center text-[10px] text-[#0a84ff] shrink-0">🎙</span>`;
      const durStr = ep.durationSec && typeof formatPodcastDurationMin === 'function' ? formatPodcastDurationMin(ep.durationSec) : '';
      return `
        <button
          type="button"
          onclick="selectMomentLinkedPodcast('${mode}', '${escapeHtmlSafely(ep.id)}')"
          class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] flex items-center justify-between gap-2 text-xs transition cursor-pointer"
        >
          <span class="flex items-center gap-2 min-w-0">
            ${thumb}
            <span class="truncate text-[#f3f1ec]">${escapeHtmlSafely(ep.title || 'Untitled Episode')}</span>
          </span>
          <span class="font-mono-code text-[10px] text-white/40 shrink-0">${escapeHtmlSafely(ep.episodeNumber || durStr || 'EP')}</span>
        </button>
      `;
    }).join('');
  }
  const stillLoading = typeof hasFetchedArtCatalog !== 'undefined' && !hasFetchedArtCatalog;
  const tracks = (typeof artVinylTracks !== 'undefined' && Array.isArray(artVinylTracks)) ? artVinylTracks : [];
  if (stillLoading && tracks.length === 0) {
    return `<p class="px-2.5 py-2 text-[11px] font-mono-code text-white/40">Loading Art vinyl catalog...</p>`;
  }
  const q = String(searchQuery || '').trim().toLowerCase();
  const matched = tracks.filter((t) => {
    if (!q) return true;
    return (
      String(t.title || '').toLowerCase().includes(q) ||
      String(t.artist || '').toLowerCase().includes(q) ||
      String(t.mood || '').toLowerCase().includes(q)
    );
  }).slice(0, 20);

  if (matched.length === 0) {
    return `<p class="px-2.5 py-2 text-[11px] font-mono-code text-white/40">No matching songs found in Art.</p>`;
  }

  return matched.map((t) => {
    const safeCover = typeof sanitizeSafeMediaUrl === 'function' ? sanitizeSafeMediaUrl(t.coverUrl) : '';
    const thumb = safeCover
      ? `<img src="${escapeHtmlSafely(safeCover)}" alt="" class="w-6 h-6 rounded object-cover shrink-0 border border-white/15" />`
      : `<span class="w-6 h-6 rounded bg-white/[0.06] border border-white/12 flex items-center justify-center text-[10px] text-[#0a84ff] shrink-0">♪</span>`;
    return `
      <button
        type="button"
        onclick="selectMomentLinkedTrack('${mode}', '${escapeHtmlSafely(t.id)}')"
        class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] flex items-center justify-between gap-2 text-xs transition cursor-pointer"
      >
        <span class="flex items-center gap-2 min-w-0">
          ${thumb}
          <span class="truncate text-[#f3f1ec]">${escapeHtmlSafely(t.title || 'Untitled')}</span>
          <span class="truncate text-[11px] text-white/45 hidden sm:inline">· ${escapeHtmlSafely(t.artist || 'Curated by Rudy')}</span>
        </span>
        ${t.mood ? `<span class="font-mono-code text-[10px] text-white/40 shrink-0">${escapeHtmlSafely(t.mood)}</span>` : ''}
      </button>
    `;
  }).join('');
}

function buildMomentTrackPickerUi(mode, selectedTrackId, isOpen, searchQuery) {
  const refInfo = parseMomentLinkedAudioRef(selectedTrackId);
  const selectedTrack = selectedTrackId && refInfo.kind === 'music' ? getMomentArtTrackById(refInfo.id) : null;
  const selectedPod = selectedTrackId && refInfo.kind === 'podcast' ? getMomentPodcastById(refInfo.id) : null;
  if (selectedTrackId && !selectedTrack && !selectedPod) ensureArtCatalogForMoments();
  const chipLabel = refInfo.kind === 'podcast'
    ? `🎙 ${selectedPod ? (selectedPod.title || 'Episode') : refInfo.id}${refInfo.startLabel ? ` @ ${refInfo.startLabel}` : ''}`
    : `♪ ${selectedTrack ? `${selectedTrack.title || 'Untitled'}${selectedTrack.artist ? ` · ${selectedTrack.artist}` : ''}` : selectedTrackId}`;

  const chipHtml = selectedTrackId
    ? `
      <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#0a84ff]/40 bg-[#0a84ff]/12 text-[11px] font-mono-code text-[#0a84ff]">
        <span class="truncate max-w-[240px]">${escapeHtmlSafely(chipLabel)}</span>
        <button
          type="button"
          onclick="selectMomentLinkedTrack('${mode}', '')"
          title="Remove linked audio"
          class="text-white/60 hover:text-rose-300 cursor-pointer pl-1"
        >✕</button>
      </div>
    `
    : '';

  const drawerHtml = isOpen
    ? `
      <div class="rounded-xl border border-white/15 bg-black/55 p-2.5 space-y-2">
        <div class="flex flex-wrap items-center gap-2">
          <div class="moment-audio-kind-seg">
            <button type="button" data-audio-kind="music" onclick="setMomentAudioPickerKind('music', '${mode}')" class="js-moment-audio-tab-${mode} moment-audio-kind-btn ${momentAudioPickerKind === 'music' ? 'is-active' : ''}">Music</button>
            <button type="button" data-audio-kind="podcast" onclick="setMomentAudioPickerKind('podcast', '${mode}')" class="js-moment-audio-tab-${mode} moment-audio-kind-btn ${momentAudioPickerKind === 'podcast' ? 'is-active' : ''}">Podcast</button>
          </div>
          <input
            id="${mode}-track-search"
            type="text"
            value="${escapeHtmlSafely(searchQuery)}"
            oninput="handleMomentTrackSearchInput('${mode}', this.value)"
            placeholder="Search songs or podcast episodes..."
            class="flex-1 min-w-[140px] rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-[#f3f1ec] placeholder-white/35 focus:outline-none focus:border-[#0a84ff]"
          />
          <button
            type="button"
            onclick="toggleMomentTrackPicker('${mode}')"
            class="px-2 py-1 rounded border border-white/15 font-mono-code text-[10px] text-white/55 hover:text-white cursor-pointer"
          >Close</button>
        </div>
        <div id="${mode}-moment-pod-ts-wrap" class="flex items-center gap-2 ${momentAudioPickerKind === 'podcast' ? '' : 'hidden'}">
          <span class="font-mono-code text-[10px] text-white/50">Start at (optional):</span>
          <input
            id="${mode}-moment-pod-ts-input"
            type="text"
            value="${escapeHtmlSafely(momentPodcastStartInput)}"
            oninput="momentPodcastStartInput = this.value"
            placeholder="e.g. 04:12"
            class="w-24 rounded-lg bg-black/50 border border-white/15 px-2 py-1 text-[11px] font-mono-code text-[#f3f1ec] placeholder-white/35 focus:outline-none focus:border-[#0a84ff]"
          />
        </div>
        <div id="${mode}-moment-track-options" class="max-h-44 overflow-y-auto divide-y divide-white/5">
          ${buildMomentTrackPickerOptionsHtml(mode, searchQuery)}
        </div>
      </div>
    `
    : '';

  return { chipHtml, drawerHtml };
}

/* ========================================================================
   MOMENT <-> MENTOR GALLERY EMBEDDED CARDS & PICKER
   ======================================================================== */
let mentorsFetchForMomentsInFlight = false;

function getMomentMentorById(mentorId) {
  if (!mentorId || typeof mentorsList === 'undefined' || !Array.isArray(mentorsList)) return null;
  return mentorsList.find(m => m && String(m.id) === String(mentorId)) || null;
}

async function ensureMentorsForMoments() {
  if (mentorsFetchForMomentsInFlight) return;
  if (typeof hasFetchedMentorsList !== 'undefined' && hasFetchedMentorsList) return;
  mentorsFetchForMomentsInFlight = true;
  try {
    if (typeof loadFeatureModule === 'function') {
      await loadFeatureModule('mentors');
    }
    if (typeof fetchMentorsList === 'function') {
      await fetchMentorsList();
    }
  } catch (_e) {
  } finally {
    mentorsFetchForMomentsInFlight = false;
    refreshMomentLinkedMentorSlots();
  }
}

function buildMomentLinkedMentorCardHtml(mentorId, momentKey = '') {
  const safeMentorId = escapeHtmlSafely(String(mentorId || ''));
  const safeMomentKey = escapeHtmlSafely(String(momentKey || mentorId || ''));
  const mentor = getMomentMentorById(mentorId);

  if (!mentor) {
    if (typeof hasFetchedMentorsList !== 'undefined' && hasFetchedMentorsList) return '';
    ensureMentorsForMoments();
    return `
      <div
        data-moment-mentor-slot="${safeMentorId}"
        data-moment-key="${safeMomentKey}"
        class="moment-mentor-card rounded-xl border border-white/10 px-3.5 py-2.5 max-w-lg text-[11px] font-mono-code text-white/45"
      >✦ Loading mentor...</div>
    `;
  }
  if (mentor.hidden && !isAuthorAuthenticated) return '';

  const safeName = escapeHtmlSafely(mentor.name || 'Mentor');
  const safeSub = escapeHtmlSafely(mentor.workTitle || mentor.epithet || '');
  const galleryName = escapeHtmlSafely(typeof getMentorsGalleryTitle === 'function' ? getMentorsGalleryTitle() : 'Guiding Lights');
  const safeAvatar = typeof sanitizeSafeMediaUrl === 'function' ? sanitizeSafeMediaUrl(mentor.avatarUrl, '') : '';
  const initial = escapeHtmlSafely((mentor.name || 'M').trim().slice(0, 1).toUpperCase());

  const thumbHtml = safeAvatar
    ? `<img src="${escapeHtmlSafely(safeAvatar)}" alt="${safeName}" loading="lazy" decoding="async" class="w-full h-full object-cover object-top" />`
    : `<div class="w-full h-full flex items-center justify-center bg-[#181612] font-serif-editorial text-base text-[#e4d4a7]/80">${initial}</div>`;

  return `
    <button
      type="button"
      data-moment-mentor-slot="${safeMentorId}"
      data-moment-key="${safeMomentKey}"
      onclick="openMentorDetailFromMoment('${safeMentorId}')"
      class="moment-mentor-card group w-full text-left rounded-xl border p-2.5 sm:p-3 max-w-lg shadow-lg cursor-pointer transition"
    >
      <div class="flex items-center gap-3 min-w-0">
        <div class="moment-mentor-thumb w-9 h-12 rounded-lg overflow-hidden shrink-0 border border-white/12">
          ${thumbHtml}
        </div>
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-1.5 min-w-0">
            <span class="text-[#e4d4a7] text-[10px] shrink-0" aria-hidden="true">✦</span>
            <span class="font-serif-editorial text-[16px] text-[#f3f1ec] truncate">${safeName}</span>
            ${mentor.hidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge shrink-0">🔒 Hidden</span>` : ''}
          </div>
          ${safeSub ? `<p class="text-[11px] text-white/55 truncate mt-0.5">${safeSub}</p>` : ''}
        </div>
        <span class="hidden sm:inline-flex font-mono-code text-[10px] text-[#e4d4a7]/80 group-hover:text-[#e4d4a7] shrink-0 transition">
          ${galleryName} ↗
        </span>
      </div>
    </button>
  `;
}

function refreshMomentLinkedMentorSlots() {
  if (currentView !== 'chapter' || activeBookId !== 'moment') return;
  const slots = document.querySelectorAll('[data-moment-mentor-slot]');
  slots.forEach((slot) => {
    const mentorId = slot.getAttribute('data-moment-mentor-slot') || '';
    const momentKey = slot.getAttribute('data-moment-key') || mentorId;
    if (!mentorId) return;
    slot.outerHTML = buildMomentLinkedMentorCardHtml(mentorId, momentKey);
  });
  const composerOpts = document.getElementById('composer-moment-mentor-options');
  if (composerOpts) {
    composerOpts.innerHTML = buildMomentMentorPickerOptionsHtml('composer', composerMentorSearch);
  }
  const editOpts = document.getElementById('edit-moment-mentor-options');
  if (editOpts) {
    editOpts.innerHTML = buildMomentMentorPickerOptionsHtml('edit', editMomentMentorSearch);
  }
}

async function openMentorDetailFromMoment(mentorId) {
  if (!mentorId) return;
  if (typeof openMentorDetailLazy === 'function') {
    await openMentorDetailLazy(mentorId);
  }
}

function toggleMomentMentorPicker(mode = 'composer') {
  if (mode === 'edit') {
    syncEditMomentDraftInputs();
    editMomentMentorPickerOpen = !editMomentMentorPickerOpen;
    if (editMomentMentorPickerOpen) {
      editMomentNotePickerOpen = false;
      editMomentTrackPickerOpen = false;
    }
  } else {
    saveMomentComposerDraft();
    composerMentorPickerOpen = !composerMentorPickerOpen;
    if (composerMentorPickerOpen) {
      composerNotePickerOpen = false;
      composerTrackPickerOpen = false;
    }
  }
  ensureMentorsForMoments();
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function selectMomentLinkedMentor(mode, mentorId) {
  if (mode === 'edit') {
    syncEditMomentDraftInputs();
    editMomentLinkedMentorId = String(mentorId || '');
    editMomentMentorPickerOpen = false;
  } else {
    saveMomentComposerDraft();
    composerLinkedMentorId = String(mentorId || '');
    composerMentorPickerOpen = false;
    saveMomentComposerDraft();
  }
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function handleMomentMentorSearchInput(mode, query) {
  const clean = String(query || '');
  if (mode === 'edit') {
    editMomentMentorSearch = clean;
  } else {
    composerMentorSearch = clean;
  }
  const listEl = document.getElementById(`${mode}-moment-mentor-options`);
  if (listEl) {
    listEl.innerHTML = buildMomentMentorPickerOptionsHtml(mode, clean);
  }
}

function buildMomentMentorPickerOptionsHtml(mode, searchQuery) {
  const stillLoading = typeof hasFetchedMentorsList === 'undefined' || !hasFetchedMentorsList;
  const list = (typeof mentorsList !== 'undefined' && Array.isArray(mentorsList)) ? mentorsList : [];
  if (stillLoading && list.length === 0) {
    return `<p class="px-2.5 py-2 text-[11px] font-mono-code text-white/40">Loading mentors gallery...</p>`;
  }
  const q = String(searchQuery || '').trim().toLowerCase();
  const matched = list.filter((m) => {
    if (!m) return false;
    if (m.hidden && !isAuthorAuthenticated) return false;
    if (!q) return true;
    return (
      String(m.name || '').toLowerCase().includes(q) ||
      String(m.epithet || '').toLowerCase().includes(q) ||
      String(m.workTitle || '').toLowerCase().includes(q)
    );
  }).slice(0, 20);

  if (matched.length === 0) {
    return `<p class="px-2.5 py-2 text-[11px] font-mono-code text-white/40">No matching mentors found.</p>`;
  }

  return matched.map((m) => {
    const safeAvatar = typeof sanitizeSafeMediaUrl === 'function' ? sanitizeSafeMediaUrl(m.avatarUrl, '') : '';
    const thumb = safeAvatar
      ? `<img src="${escapeHtmlSafely(safeAvatar)}" alt="" class="w-6 h-8 rounded object-cover object-top shrink-0 border border-white/15" />`
      : `<span class="w-6 h-8 rounded bg-white/[0.06] border border-white/12 flex items-center justify-center text-[10px] text-[#e4d4a7] shrink-0">✦</span>`;
    return `
      <button
        type="button"
        onclick="selectMomentLinkedMentor('${mode}', '${escapeHtmlSafely(m.id)}')"
        class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] flex items-center justify-between gap-2 text-xs transition cursor-pointer"
      >
        <span class="flex items-center gap-2 min-w-0">
          ${thumb}
          <span class="truncate text-[#f3f1ec]">${escapeHtmlSafely(m.name || 'Mentor')}</span>
          ${m.hidden ? `<span class="text-[10px] text-amber-300 shrink-0">🔒</span>` : ''}
          ${m.workTitle ? `<span class="truncate text-[11px] text-white/45 hidden sm:inline">· ${escapeHtmlSafely(m.workTitle)}</span>` : ''}
        </span>
      </button>
    `;
  }).join('');
}

function buildMomentMentorPickerUi(mode, selectedMentorId, isOpen, searchQuery) {
  const selectedMentor = selectedMentorId ? getMomentMentorById(selectedMentorId) : null;
  if (selectedMentorId && !selectedMentor) ensureMentorsForMoments();
  const chipLabel = selectedMentor ? (selectedMentor.name || 'Mentor') : selectedMentorId;

  const chipHtml = selectedMentorId
    ? `
      <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#e4d4a7]/40 bg-[#e4d4a7]/12 text-[11px] font-mono-code text-[#e4d4a7]">
        <span class="truncate max-w-[220px]">✦ ${escapeHtmlSafely(chipLabel)}</span>
        <button
          type="button"
          onclick="selectMomentLinkedMentor('${mode}', '')"
          title="Remove linked mentor"
          class="text-white/60 hover:text-rose-300 cursor-pointer pl-1"
        >✕</button>
      </div>
    `
    : '';

  const drawerHtml = isOpen
    ? `
      <div class="rounded-xl border border-white/15 bg-black/55 p-2.5 space-y-2">
        <div class="flex items-center gap-2">
          <input
            id="${mode}-mentor-search"
            type="text"
            value="${escapeHtmlSafely(searchQuery)}"
            oninput="handleMomentMentorSearchInput('${mode}', this.value)"
            placeholder="Search mentors by name or research..."
            class="flex-1 min-w-0 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-[#f3f1ec] placeholder-white/35 focus:outline-none focus:border-[#e4d4a7]"
          />
          <button
            type="button"
            onclick="toggleMomentMentorPicker('${mode}')"
            class="px-2 py-1 rounded border border-white/15 font-mono-code text-[10px] text-white/55 hover:text-white cursor-pointer"
          >Close</button>
        </div>
        <div id="${mode}-moment-mentor-options" class="max-h-44 overflow-y-auto divide-y divide-white/5">
          ${buildMomentMentorPickerOptionsHtml(mode, searchQuery)}
        </div>
      </div>
    `
    : '';

  return { chipHtml, drawerHtml };
}

/* ========================================================================
   SHARE & DEEP-LINK HIGHLIGHT FOCUS
   ======================================================================== */
async function shareMomentPost(momentId, btnEl) {
  if (!momentId) return;
  const shareUrl = `${window.location.origin}${window.location.pathname}#moment/${encodeURIComponent(momentId)}`;
  let copied = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(shareUrl);
      copied = true;
    }
  } catch (_e) {}

  if (!copied) {
    try {
      const ta = document.createElement('textarea');
      ta.value = shareUrl;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      copied = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (_e) {}
  }

  if (btnEl) {
    const prev = btnEl.dataset.origText || btnEl.textContent;
    btnEl.dataset.origText = prev;
    btnEl.textContent = copied ? '✓ Copied!' : 'Link Ready';
    btnEl.classList.add('text-emerald-300');
    setTimeout(() => {
      if (btnEl) {
        btnEl.textContent = prev;
        btnEl.classList.remove('text-emerald-300');
      }
    }, 2000);
  }
}

function handleMomentCardClick(event, momentId) {
  if (!event || !momentId || editingMomentId) return;
  const target = event.target;
  if (target && target.closest && target.closest('button, a, input, textarea, select, form, label, video, audio, img[data-lightbox-src], .moment-track-card, .js-moment-menu-wrap, [data-stop-detail]')) {
    return;
  }
  openMomentDetail(momentId, event);
}

function captureMomentFlipSnapshot(momentId) {
  const escapedId = (window.CSS && CSS.escape) ? CSS.escape(String(momentId)) : String(momentId);
  const article = document.querySelector(`[data-moment-id="${escapedId}"]`);
  if (!article) return null;
  const noteRects = {};
  let lastPileRect = null;
  article.querySelectorAll('[data-pile-note-id]').forEach((el) => {
    const nid = el.getAttribute('data-pile-note-id');
    const r = el.getBoundingClientRect();
    if (nid && r.width > 0 && r.height > 0) {
      noteRects[nid] = { left: r.left, top: r.top, width: r.width, height: r.height };
      lastPileRect = noteRects[nid];
    }
  });
  const singleEl = article.querySelector('[data-moment-note-slot]');
  if (singleEl) {
    const nid = singleEl.getAttribute('data-moment-note-slot');
    const r = singleEl.getBoundingClientRect();
    if (nid && r.width > 0 && r.height > 0) {
      noteRects[nid] = { left: r.left, top: r.top, width: r.width, height: r.height };
      lastPileRect = noteRects[nid];
    }
  }
  const ar = article.getBoundingClientRect();
  return {
    momentId: String(momentId),
    articleRect: { left: ar.left, top: ar.top, width: ar.width, height: ar.height },
    noteRects,
    lastPileRect
  };
}

function playMomentDetailFlipAnimation(snapshot) {
  if (!snapshot) return;
  const detailShell = document.querySelector('.moment-detail-shell');
  if (detailShell) {
    detailShell.classList.remove('is-detail-entering');
    void detailShell.offsetWidth;
    detailShell.classList.add('is-detail-entering');
  }
  const noteItems = Array.from(document.querySelectorAll('.moment-detail-note-item[data-detail-note-id]'));
  if (!noteItems.length) return;
  const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) return;

  const animated = [];
  noteItems.forEach((item, idx) => {
    const nid = item.getAttribute('data-detail-note-id') || '';
    const first = snapshot.noteRects[nid] || snapshot.lastPileRect;
    if (!first) return;
    const last = item.getBoundingClientRect();
    if (!last.width || !last.height) return;

    const rawDx = first.left - last.left;
    const rawDy = first.top - last.top;
    const dx = Math.max(-280, Math.min(280, rawDx));
    const dy = Math.max(-420, Math.min(420, rawDy));
    const sx = Math.max(0.86, Math.min(1.06, first.width / last.width));
    const sy = Math.max(0.35, Math.min(1.04, first.height / last.height));

    item.style.transformOrigin = 'top left';
    item.style.transition = 'none';
    item.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
    item.style.opacity = '0.72';
    animated.push({ item, idx });
  });

  if (!animated.length) return;
  // Force reflow so starting transforms register
  void animated[0].item.offsetWidth;

  requestAnimationFrame(() => {
    animated.forEach(({ item, idx }) => {
      const delay = idx * 45;
      item.style.transition = `transform 460ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms, opacity 360ms ease ${Math.min(delay, 180)}ms`;
      item.style.transform = 'translate3d(0, 0, 0) scale(1, 1)';
      item.style.opacity = '1';
      setTimeout(() => {
        item.style.transition = '';
        item.style.transform = '';
        item.style.opacity = '';
        item.style.transformOrigin = '';
      }, 540 + delay);
    });
  });
}

async function openMomentDetail(momentId, event = null, options = {}) {
  if (event && typeof event.stopPropagation === 'function') {
    event.stopPropagation();
  }
  const targetId = String(momentId || '').trim();
  if (!targetId) return false;

  const isAlreadyDetail = activeMomentDetailId === targetId;
  if (!options.fromHashChange && !isAlreadyDetail) {
    momentFeedScrollBeforeDetail = window.scrollY || document.documentElement.scrollTop || 0;
  }

  pendingMomentFlipSnapshot = options.skipFlip ? null : captureMomentFlipSnapshot(targetId);
  activeMomentDetailId = targetId;
  if (momentViewMode !== 'timeline') momentViewMode = 'timeline';

  // Ensure post exists locally if opened from deep link
  const allPosts = getAllMomentsPosts();
  const found = allPosts.some(p => String(p.dbId || '') === targetId);
  if (!found && !options.alreadyFetched) {
    try {
      const accessToken = typeof getAuthorAccessTokenSafe === 'function' ? await getAuthorAccessTokenSafe() : '';
      const singleRows = await fetchSupabaseRestFast(
        `moments?select=*&id=eq.${encodeURIComponent(targetId)}&limit=1`,
        accessToken
      );
      if (Array.isArray(singleRows) && singleRows.length > 0) {
        const mapped = mapMomentRows(singleRows);
        const existingIds = new Set(liveMomentsPosts.map(p => String(p.dbId)));
        const fresh = mapped.filter(p => !existingIds.has(String(p.dbId)));
        if (fresh.length > 0) {
          liveMomentsPosts = liveMomentsPosts.concat(fresh);
          await fetchMomentCommentsForKeys(fresh.map(p => String(p.dbId)));
        }
      }
    } catch (_e) {}
  }

  if (!options.fromHashChange && typeof syncRouteHash === 'function') {
    syncRouteHash(true);
  }
  if (typeof updateDocumentTitle === 'function') {
    updateDocumentTitle();
  }
  if (currentView === 'chapter' && activeBookId === 'moment') {
    renderChapterContent('moment');
    if (typeof syncFolioDockRail === 'function') syncFolioDockRail();
    try {
      window.scrollTo({ top: 0, behavior: 'instant' });
    } catch (_e) {
      window.scrollTo(0, 0);
    }
    const snap = pendingMomentFlipSnapshot;
    pendingMomentFlipSnapshot = null;
    if (snap) {
      requestAnimationFrame(() => playMomentDetailFlipAnimation(snap));
    } else {
      requestAnimationFrame(() => {
        const shell = document.querySelector('.moment-detail-shell');
        if (shell) shell.classList.add('is-detail-entering');
      });
    }
    setTimeout(() => syncButterflyToCloseButton(false), 80);
  }
  return true;
}

function closeMomentDetail(options = {}) {
  if (!activeMomentDetailId) return;
  activeMomentDetailId = null;
  pendingMomentFlipSnapshot = null;
  expandedMomentNotesSet.clear();
  if (!options.fromHashChange) {
    try {
      if (window.location.hash && window.location.hash.startsWith('#moment/')) {
        history.replaceState(null, '', '#moment');
      }
    } catch (_e) {}
  }
  if (typeof updateDocumentTitle === 'function') {
    updateDocumentTitle();
  }
  if (currentView === 'chapter' && activeBookId === 'moment') {
    renderChapterContent('moment');
    if (typeof syncFolioDockRail === 'function') syncFolioDockRail();
    const restoreY = Math.max(0, Number(momentFeedScrollBeforeDetail) || 0);
    requestAnimationFrame(() => {
      try {
        window.scrollTo({ top: restoreY, behavior: 'instant' });
      } catch (_e) {
        window.scrollTo(0, restoreY);
      }
      setTimeout(() => syncButterflyToCloseButton(false), 60);
    });
  }
}

async function focusMomentCardById(momentId, options = {}) {
  if (!momentId) return false;
  const targetId = String(momentId);
  pendingDeepLinkMomentId = targetId;

  let allPosts = getAllMomentsPosts();
  let targetIdx = allPosts.findIndex(p => String(p.dbId) === targetId);
  if (targetIdx === -1 && momentHasMoreOnServer) {
    try {
      const accessToken = typeof getAuthorAccessTokenSafe === 'function' ? await getAuthorAccessTokenSafe() : '';
      const singleRows = await fetchSupabaseRestFast(
        `moments?select=*&id=eq.${encodeURIComponent(targetId)}&limit=1`,
        accessToken
      );
      if (Array.isArray(singleRows) && singleRows.length > 0) {
        const mapped = mapMomentRows(singleRows);
        const existingIds = new Set(liveMomentsPosts.map(p => String(p.dbId)));
        const fresh = mapped.filter(p => !existingIds.has(String(p.dbId)));
        if (fresh.length > 0) {
          liveMomentsPosts = liveMomentsPosts.concat(fresh);
          await fetchMomentCommentsForKeys(fresh.map(p => String(p.dbId)));
          allPosts = getAllMomentsPosts();
          targetIdx = allPosts.findIndex(p => String(p.dbId) === targetId);
        }
      }
    } catch (_e) {}
  }
  if (targetIdx === -1) return false;

  if (options.openDetail) {
    pendingDeepLinkMomentId = null;
    await openMomentDetail(targetId, null, { fromHashChange: true, skipFlip: true, alreadyFetched: true });
    return true;
  }

  if (activeMomentDetailId) {
    activeMomentDetailId = null;
  }

  const escapedId = CSS.escape ? CSS.escape(targetId) : targetId;
  const pulseAndScrollCard = (card) => {
    if (!card) return;
    pendingDeepLinkMomentId = null;
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.remove('is-moment-highlighted');
    void card.offsetWidth;
    card.classList.add('is-moment-highlighted');
    if (momentHighlightTimer) clearTimeout(momentHighlightTimer);
    momentHighlightTimer = setTimeout(() => {
      card.classList.remove('is-moment-highlighted');
    }, 2600);
  };

  if (currentView === 'chapter' && activeBookId === 'moment') {
    if (momentViewMode !== 'timeline') {
      momentViewMode = 'timeline';
    }
    const existingCard = document.querySelector(`[data-moment-id="${escapedId}"]`);
    if (existingCard) {
      pulseAndScrollCard(existingCard);
      return true;
    }

    // Card not currently visible: reset active filters & expand pagination, then render & jump
    activeMomentTagFilter = 'ALL';
    activeMomentPendingOnly = false;
    const pinnedCount = allPosts.filter(p => p.isPinned).length;
    const unpinnedPos = allPosts.slice(pinnedCount).findIndex(p => String(p.dbId) === targetId);
    if (unpinnedPos >= 0 && unpinnedPos + 1 > momentVisibleLimit) {
      momentVisibleLimit = Math.ceil((unpinnedPos + 1) / MOMENT_PAGE_SIZE) * MOMENT_PAGE_SIZE;
    }

    renderChapterContent('moment');
    setTimeout(() => {
      pulseAndScrollCard(document.querySelector(`[data-moment-id="${escapedId}"]`));
      syncButterflyToCloseButton(false);
    }, 80);
  }
  return true;
}

/* ========================================================================
   SHARED MEDIA UPLOAD & REMOTE CLEANUP HELPERS
   ======================================================================== */
async function uploadSingleMomentMediaAsset(file, storageTarget, ghFolder, client, accessToken) {
  if (storageTarget === 'github') {
    const ghRes = await uploadSingleFileToGitHub(file, ghFolder);
    return ghRes && ghRes.url ? ghRes.url : '';
  }

  let finalPublicUrl = '';
  try {
    const uploadRes = await fetch(R2_UPLOAD_ENDPOINT, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': file.type || 'application/octet-stream',
        'X-File-Name': encodeURIComponent(file.name || 'media.bin')
      },
      body: file
    });
    const uploadJson = await uploadRes.json().catch(() => ({}));
    if (uploadRes.ok && uploadJson.url) {
      finalPublicUrl = uploadJson.url;
    } else {
      console.warn('R2 upload returned error, falling back to Supabase Storage:', uploadJson.error || uploadRes.status);
    }
  } catch (r2Err) {
    console.warn('R2 upload unreachable, falling back to Supabase Storage:', r2Err);
  }

  if (!finalPublicUrl && client) {
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase();
    const filePath = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error: uploadError } = await client.storage
      .from('media')
      .upload(filePath, file, { cacheControl: '3600', upsert: false });
    if (uploadError) throw uploadError;
    const { data: publicUrlData } = client.storage.from('media').getPublicUrl(filePath);
    if (publicUrlData && publicUrlData.publicUrl) {
      finalPublicUrl = publicUrlData.publicUrl;
    }
  }
  return finalPublicUrl;
}

async function uploadMomentMediaFiles(files, storageTarget, ghFolder, useDesktopCompress, onStatus) {
  const client = ensureSupabaseClient();
  const uploadedUrls = [];
  let detectedMediaType = 'image';
  let accessToken = '';
  if (client) {
    const { data: sessionData } = await client.auth.getSession();
    accessToken = sessionData && sessionData.session ? sessionData.session.access_token : '';
  }

  for (let i = 0; i < files.length; i++) {
    let file = files[i];
    let posterUrl = '';
    if (file.type && file.type.startsWith('video/')) {
      detectedMediaType = 'video';
      if (typeof extractVideoPosterFile === 'function') {
        const posterFile = await extractVideoPosterFile(file, 960).catch(() => null);
        if (posterFile) {
          if (typeof onStatus === 'function') {
            onStatus(`Generating video poster ${i + 1}/${files.length}...`);
          }
          posterUrl = await uploadSingleMomentMediaAsset(posterFile, storageTarget, ghFolder, client, accessToken).catch(() => '');
        }
      }
      if (useDesktopCompress && isDesktopDeviceForVideoCompress() && typeof compressVideoFileWithFfmpeg === 'function') {
        if (typeof onStatus === 'function') {
          onStatus(`Compressing video ${i + 1}/${files.length} (first load downloads ~25MB encoder)...`);
        }
        file = await compressVideoFileWithFfmpeg(file, (ratio) => {
          if (typeof onStatus === 'function') {
            onStatus(`Compressing video ${i + 1}: ${Math.round(ratio * 100)}%...`);
          }
        });
      }
    } else if ((file.type.startsWith('image/') || (typeof isHeicLikeFile === 'function' && isHeicLikeFile(file))) && typeof compressImageFileForSpeed === 'function') {
      file = await compressImageFileForSpeed(file, 1600, 0.84);
    }

    if (typeof onStatus === 'function') {
      onStatus(`Uploading ${i + 1}/${files.length} to ${storageTarget === 'github' ? 'GitHub' : 'Cloudflare R2'}...`);
    }

    let finalPublicUrl = await uploadSingleMomentMediaAsset(file, storageTarget, ghFolder, client, accessToken);
    if (finalPublicUrl) {
      if (posterUrl && detectedMediaType === 'video') {
        finalPublicUrl = `${finalPublicUrl}#poster=${encodeURIComponent(posterUrl)}`;
      }
      uploadedUrls.push(finalPublicUrl);
    }
  }

  return { uploadedUrls, detectedMediaType };
}

async function cleanupMomentRemoteMedia(mediaUrls) {
  if (!Array.isArray(mediaUrls) || mediaUrls.length === 0) return;
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated) return;
  const { data: sessionData } = await client.auth.getSession();
  const accessToken = sessionData && sessionData.session ? sessionData.session.access_token : '';

  const expandedTargets = [];
  for (const rawUrl of mediaUrls) {
    if (typeof parseVideoUrlAndPoster === 'function') {
      const { cleanUrl, posterUrl } = parseVideoUrlAndPoster(rawUrl);
      if (cleanUrl) expandedTargets.push(cleanUrl);
      if (posterUrl) expandedTargets.push(posterUrl);
    } else if (rawUrl) {
      expandedTargets.push(rawUrl);
    }
  }

  for (const mUrl of expandedTargets) {
    const r2Key = extractR2KeyFromMediaUrl(mUrl);
    if (r2Key) {
      fetch(`${R2_UPLOAD_ENDPOINT}/art-music-file?key=${encodeURIComponent(r2Key)}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      }).catch(() => {});
    } else {
      const ghPath = extractGitHubPathFromMediaUrl(mUrl);
      if (ghPath) {
        deleteGitHubVaultFile(ghPath);
      }
    }
  }
}

function formatSupabaseMomentMutationError(err) {
  const msg = String((err && (err.message || err.details || err.hint)) || 'Please check network.');
  if (/is_pinned|pinned_at|is_hidden|linked_note_id|linked_track_id|linked_mentor_id|column .* does not exist/i.test(msg)) {
    return '数据库缺少新字段，请先在 Supabase SQL Editor 运行我发你的升级 SQL。';
  }
  if (/row-level security|permission denied|42501/i.test(msg)) {
    return '没有修改权限：请在 Supabase 为 moments 表启用作者 UPDATE 策略（RLS）。';
  }
  return msg;
}

function buildMomentDetailPageHtml(momentId, allPosts, canonicalTagMap) {
  const targetId = String(momentId || '').trim();
  const postIdx = allPosts.findIndex((p, i) => String(p.dbId || `static-${i}`) === targetId);
  const backHeaderHtml = `
    <div class="moment-detail-topbar">
      <button
        type="button"
        onclick="closeMomentDetail()"
        class="moment-detail-back-btn"
      >
        <span aria-hidden="true">←</span>
        <span>Back to Moments</span>
      </button>
    </div>
  `;

  if (postIdx === -1) {
    const stillLoading = !hasFetchedLiveMoments;
    return `
      <div class="moment-detail-shell is-detail-entering space-y-5">
        ${backHeaderHtml}
        <div class="ios-glass-card rounded-2xl border border-white/12 p-6 sm:p-8 text-center space-y-3">
          ${stillLoading
            ? `
              <div class="space-y-3 text-left max-w-lg mx-auto">
                <span class="rudy-skeleton-line w-24 h-2.5 block"></span>
                <span class="rudy-skeleton-line w-4/5 h-3.5 block"></span>
                <span class="rudy-skeleton-line w-3/5 h-3.5 block"></span>
                <div class="rudy-skeleton-box w-full h-36 rounded-xl"></div>
              </div>
            `
            : `
              <p class="font-serif-editorial italic text-lg text-white/80">This moment could not be found.</p>
              <button type="button" onclick="closeMomentDetail()" class="ios-glass-pill px-4 py-1.5 rounded-full border border-[#0a84ff]/50 bg-[#0a84ff]/15 font-mono-code text-[11px] text-[#0a84ff] cursor-pointer">Return to Feed</button>
            `
          }
        </div>
      </div>
    `;
  }

  const post = allPosts[postIdx];
  const momentKey = post.dbId ? String(post.dbId) : `static-${postIdx}`;
  const isEditingThis = Boolean(isAuthorAuthenticated && post.dbId && editingMomentId === String(post.dbId));
  const rawComments = momentCommentsMap[momentKey] || [];
  const approvedComments = rawComments.filter(c => c.status === 'approved').slice(0, 8);
  const pendingComments = isAuthorAuthenticated
    ? rawComments.filter(c => c.status === 'pending')
    : [];
  const isCommentsFull = approvedComments.length >= 8;

  const mediaList = Array.isArray(post.images) ? post.images : [];
  let mediaBlock = '';
  if (!isEditingThis && mediaList.length > 0) {
    const videos = mediaList.filter(url => isVideoMediaUrl(url, post.mediaType));
    const images = mediaList.filter(url => !isVideoMediaUrl(url, post.mediaType));

    const videoHtml = videos.map(vUrl => {
      const parsed = typeof parseVideoUrlAndPoster === 'function'
        ? parseVideoUrlAndPoster(vUrl)
        : { cleanUrl: vUrl, posterUrl: '' };
      const posterAttr = parsed.posterUrl ? ` poster="${escapeHtmlSafely(parsed.posterUrl)}"` : '';
      const preloadMode = parsed.posterUrl ? 'none' : 'metadata';
      return `
        <div class="pt-1 max-w-xl">
          <video
            src="${escapeHtmlSafely(withVideoFirstFrameHint(parsed.cleanUrl))}"${posterAttr}
            controls
            playsinline
            preload="${preloadMode}"
            class="w-full rounded-xl border border-white/15 bg-black/70 max-h-[28rem]"
          ></video>
        </div>
      `;
    }).join('');

    let photosGrid = '';
    if (images.length === 1) {
      const singleSrc = images[0];
      photosGrid = `
        <div data-lightbox-gallery="Unscripted Moments · ${escapeHtmlSafely(post.date)}" class="pt-1 max-w-lg">
          <img
            src="${escapeHtmlSafely(singleSrc)}"
            data-lightbox-src="${escapeHtmlSafely(singleSrc)}"
            alt="Moment photo"
            loading="lazy"
            decoding="async"
            onload="this.classList.add('is-img-loaded')"
            onclick="openImageLightboxFromEl(this)"
            onerror="this.onerror=null; this.src=getInlineSvgFallbackDataUri('1'); this.classList.add('is-img-loaded');"
            class="fade-media-img moment-single-img w-auto max-w-full rounded-xl object-contain border border-white/12 bg-[#14161a] cursor-zoom-in transition shadow-md"
          />
        </div>
      `;
    } else if (images.length === 2 || images.length === 4) {
      photosGrid = `
        <div data-lightbox-gallery="Unscripted Moments · ${escapeHtmlSafely(post.date)}" class="grid grid-cols-2 gap-2.5 pt-1 max-w-2xl">
          ${images.map((imgSrc, imgIdx) => `
            <img
              src="${escapeHtmlSafely(imgSrc)}"
              data-lightbox-src="${escapeHtmlSafely(imgSrc)}"
              alt="Moment photo ${imgIdx + 1}"
              loading="lazy"
              decoding="async"
              onload="this.classList.add('is-img-loaded')"
              onclick="openImageLightboxFromEl(this)"
              onerror="this.onerror=null; this.src=getInlineSvgFallbackDataUri('${imgIdx + 1}'); this.classList.add('is-img-loaded');"
              class="fade-media-img moment-collage-tile rounded-xl border border-white/10 bg-[#1a1c20] cursor-zoom-in transition"
            />
          `).join('')}
        </div>
      `;
    } else if (images.length === 3) {
      photosGrid = `
        <div data-lightbox-gallery="Unscripted Moments · ${escapeHtmlSafely(post.date)}" class="moment-collage-3 pt-1 max-w-2xl">
          ${images.map((imgSrc, imgIdx) => `
            <img
              src="${escapeHtmlSafely(imgSrc)}"
              data-lightbox-src="${escapeHtmlSafely(imgSrc)}"
              alt="Moment photo ${imgIdx + 1}"
              loading="lazy"
              decoding="async"
              onload="this.classList.add('is-img-loaded')"
              onclick="openImageLightboxFromEl(this)"
              onerror="this.onerror=null; this.src=getInlineSvgFallbackDataUri('${imgIdx + 1}'); this.classList.add('is-img-loaded');"
              class="fade-media-img rounded-xl border border-white/10 bg-[#1a1c20] cursor-zoom-in hover:opacity-90 transition"
            />
          `).join('')}
        </div>
      `;
    } else if (images.length > 4) {
      photosGrid = `
        <div data-lightbox-gallery="Unscripted Moments · ${escapeHtmlSafely(post.date)}" class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1 max-w-2xl">
          ${images.map((imgSrc, imgIdx) => `
            <img
              src="${escapeHtmlSafely(imgSrc)}"
              data-lightbox-src="${escapeHtmlSafely(imgSrc)}"
              alt="Moment photo ${imgIdx + 1}"
              loading="lazy"
              decoding="async"
              onload="this.classList.add('is-img-loaded')"
              onclick="openImageLightboxFromEl(this)"
              onerror="this.onerror=null; this.src=getInlineSvgFallbackDataUri('${imgIdx + 1}'); this.classList.add('is-img-loaded');"
              class="fade-media-img w-full aspect-square rounded-lg object-cover border border-white/10 bg-[#1a1c20] cursor-zoom-in hover:opacity-90 transition"
            />
          `).join('')}
        </div>
      `;
    }
    mediaBlock = `${videoHtml}${photosGrid}`;
  }

  const postNoteIds = getPostLinkedNoteIds(post);
  const hideLockedNotes = typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser();
  const linkedNoteBlock = (!isEditingThis && !hideLockedNotes && postNoteIds.length > 0)
    ? buildMomentLinkedNotesBlockHtml(postNoteIds, momentKey, 'detail')
    : '';
  const linkedTrackBlock = (!isEditingThis && post.linkedTrackId)
    ? buildMomentLinkedTrackCardHtml(post.linkedTrackId, momentKey)
    : '';
  const linkedMentorBlock = (!isEditingThis && post.linkedMentorId)
    ? buildMomentLinkedMentorCardHtml(post.linkedMentorId, momentKey)
    : '';

  let inlineEditHtml = '';
  if (isEditingThis) {
    const editPicker = buildMomentNotePickerUi('edit', editMomentLinkedNoteIds, editMomentNotePickerOpen, editMomentNoteSearch);
    const editTrackPicker = buildMomentTrackPickerUi('edit', editMomentLinkedTrackId, editMomentTrackPickerOpen, editMomentTrackSearch);
    const editMentorPicker = buildMomentMentorPickerUi('edit', editMomentLinkedMentorId, editMomentMentorPickerOpen, editMomentMentorSearch);
    const existingKeepHtml = editMomentKeepMedia.length > 0
      ? `
        <div class="space-y-1.5">
          <span class="font-mono-code text-[10px] text-white/45 uppercase">Existing Media (click ✕ to remove)</span>
          <div class="flex flex-wrap gap-2">
            ${editMomentKeepMedia.map((mUrl, mIdx) => `
              <div class="relative">
                ${isVideoMediaUrl(mUrl)
                  ? `<video src="${escapeHtmlSafely(mUrl)}" class="w-16 h-16 rounded-lg object-cover border border-white/15 bg-black"></video>`
                  : `<img src="${escapeHtmlSafely(mUrl)}" alt="Attached" class="w-16 h-16 rounded-lg object-cover border border-white/15" />`
                }
                <button
                  type="button"
                  onclick="removeExistingMediaFromEdit(${mIdx})"
                  class="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-black/90 border border-white/25 text-[10px] text-white flex items-center justify-center cursor-pointer hover:text-rose-300"
                >✕</button>
              </div>
            `).join('')}
          </div>
        </div>
      `
      : '';

    inlineEditHtml = `
      <div class="rounded-xl border border-[#e4d4a7]/35 bg-black/35 p-3.5 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <span class="font-mono-code text-[10px] tracking-widest uppercase text-[#e4d4a7]">EDITING MOMENT</span>
          <button type="button" onclick="cancelEditMoment()" class="font-mono-code text-[10px] text-white/45 hover:text-white cursor-pointer">Cancel</button>
        </div>
        <textarea
          id="edit-moment-text-${escapeHtmlSafely(post.dbId)}"
          rows="5"
          oninput="syncEditMomentDraftInputs()"
          class="w-full rounded-xl bg-black/55 border border-white/15 p-3 text-sm text-[#f3f1ec] focus:outline-none focus:border-[#e4d4a7]"
        >${escapeHtmlSafely(editMomentDraftText)}</textarea>
        ${existingKeepHtml}
        <div id="edit-moment-new-preview-${escapeHtmlSafely(post.dbId)}" class="hidden flex-wrap gap-2"></div>
        ${(editPicker.chipHtml || editTrackPicker.chipHtml || editMentorPicker.chipHtml) ? `<div class="flex flex-wrap items-center gap-2">${editPicker.chipHtml}${editTrackPicker.chipHtml}${editMentorPicker.chipHtml}</div>` : ''}
        ${editPicker.drawerHtml}
        ${editTrackPicker.drawerHtml}
        ${editMentorPicker.drawerHtml}
        <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div class="flex flex-wrap items-center gap-2">
            <label class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-[11px] font-mono-code text-white/80 cursor-pointer transition">
              <span>+ ADD MEDIA</span>
              <input type="file" accept="image/*,video/*" multiple onchange="handleEditMomentFileSelection(event)" class="hidden" />
            </label>
            <button
              type="button"
              onclick="toggleMomentNotePicker('edit')"
              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono-code transition cursor-pointer ${
                editMomentNotePickerOpen || editMomentLinkedNoteIds.length > 0
                  ? 'border-[#e4d4a7]/55 bg-[#e4d4a7]/15 text-[#e4d4a7]'
                  : 'border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-white/80'
              }"
            >${editMomentLinkedNoteIds.length > 0 ? `📒 ${editMomentLinkedNoteIds.length} NOTE${editMomentLinkedNoteIds.length > 1 ? 'S' : ''}` : '+ NOTE'}</button>
            <button
              type="button"
              onclick="toggleMomentTrackPicker('edit')"
              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono-code transition cursor-pointer ${
                editMomentTrackPickerOpen || editMomentLinkedTrackId
                  ? 'border-[#e4d4a7]/55 bg-[#e4d4a7]/15 text-[#e4d4a7]'
                  : 'border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-white/80'
              }"
            >+ AUDIO</button>
            <button
              type="button"
              onclick="toggleMomentMentorPicker('edit')"
              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono-code transition cursor-pointer ${
                editMomentMentorPickerOpen || editMomentLinkedMentorId
                  ? 'border-[#e4d4a7]/55 bg-[#e4d4a7]/15 text-[#e4d4a7]'
                  : 'border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-white/80'
              }"
            >✦ MENTOR</button>
            <input
              id="edit-moment-tag-${escapeHtmlSafely(post.dbId)}"
              type="text"
              list="moment-tag-suggestions"
              value="${escapeHtmlSafely(editMomentDraftTag)}"
              oninput="syncEditMomentDraftInputs()"
              placeholder="#Tag (optional)"
              class="w-36 rounded-lg bg-black/45 border border-white/15 px-2.5 py-1 font-mono-code text-xs text-[#e2c458] focus:outline-none focus:border-[#e4d4a7]"
            />
          </div>
          <div class="flex items-center gap-2">
            <button type="button" onclick="cancelEditMoment()" class="px-3 py-1.5 rounded-lg border border-white/15 font-mono-code text-[11px] text-white/65 hover:text-white cursor-pointer">Cancel</button>
            <button id="btn-save-edit-moment-${escapeHtmlSafely(post.dbId)}" type="button" onclick="saveEditedMoment('${escapeHtmlSafely(post.dbId)}')" class="px-3.5 py-1.5 rounded-lg bg-[#e4d4a7] hover:bg-[#eddca9] text-[#111214] font-mono-code text-[11px] font-semibold cursor-pointer">Save ✓</button>
          </div>
        </div>
        <p id="edit-moment-status-${escapeHtmlSafely(post.dbId)}" class="font-mono-code text-[11px] text-amber-300 hidden"></p>
      </div>
    `;
  }

  const likeCount = Math.min(8, Math.max(0, Number(post.likes) || 0));
  const likedHere = post.dbId && hasLikedMomentLocally(post.dbId);
  const isCapped = likeCount >= 8;
  const likeLabel = isCapped
    ? `♥ Liked (${likeCount}/8 · Max)`
    : (likedHere ? `♥ Liked (${likeCount}/8)` : `♡ Like (${likeCount}/8)`);

  const postTags = extractMomentTags(post);
  const postTagsHtml = postTags.map((t) => {
    const displayTag = canonicalTagMap.get(t.toLowerCase()) || t;
    return `<button type="button" onclick="closeMomentDetail(); setMomentTagFilter('${escapeHtmlSafely(displayTag)}')" class="font-mono-code text-[11px] text-white/45 hover:text-[#0a84ff] transition cursor-pointer">${escapeHtmlSafely(displayTag)}</button>`;
  }).join('');

  const shareBtnHtml = post.dbId
    ? `<button type="button" onclick="shareMomentPost('${escapeHtmlSafely(post.dbId)}', this)" class="font-mono-code text-xs text-white/50 hover:text-[#e4d4a7] transition cursor-pointer" title="Copy direct link to this moment">↗ Share</button>`
    : '';

  const detailPinnedList = allPosts.filter(p => p.isPinned && p.dbId);
  const detailPinIdx = post.isPinned ? detailPinnedList.findIndex(p => String(p.dbId) === String(post.dbId)) : -1;
  const detailPinReorderHtml = (post.isPinned && detailPinnedList.length > 1)
    ? `
      ${detailPinIdx > 0 ? `<button type="button" onclick="movePinnedMomentOrder('${escapeHtmlSafely(post.dbId)}', -1, this)" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] font-mono-code text-[11px] text-white/85 transition cursor-pointer">↑ Move Pin Up</button>` : ''}
      ${detailPinIdx < detailPinnedList.length - 1 ? `<button type="button" onclick="movePinnedMomentOrder('${escapeHtmlSafely(post.dbId)}', 1, this)" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] font-mono-code text-[11px] text-white/85 transition cursor-pointer">↓ Move Pin Down</button>` : ''}
    `
    : '';
  const authorMenuHtml = (isAuthorAuthenticated && post.dbId)
    ? `<div class="js-moment-menu-wrap relative shrink-0">
         <button
           type="button"
           onclick="toggleMomentCardMenu('${escapeHtmlSafely(post.dbId)}', event)"
           aria-label="Moment actions"
           class="w-7 h-7 rounded-full border border-white/10 hover:border-[#0a84ff]/55 bg-white/[0.03] text-white/55 hover:text-[#0a84ff] font-mono-code text-xs flex items-center justify-center transition cursor-pointer"
         >···</button>
         <div
           id="moment-card-menu-${escapeHtmlSafely(post.dbId)}"
           class="js-moment-card-menu moment-card-menu ios-glass hidden absolute right-0 top-8 z-20 rounded-xl border border-white/15 p-1.5 shadow-2xl space-y-0.5"
         >
           <button type="button" onclick="togglePinMoment('${escapeHtmlSafely(post.dbId)}', this)" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] font-mono-code text-[11px] text-[#0a84ff] transition cursor-pointer">${post.isPinned ? '📌 Unpin' : '📌 Pin to Top'}</button>
           <button type="button" onclick="toggleHideMoment('${escapeHtmlSafely(post.dbId)}', this)" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] font-mono-code text-[11px] text-amber-300 transition cursor-pointer">${post.isHidden ? '👁 Unhide (Public)' : '🔒 Hide (Only Me)'}</button>
           ${detailPinReorderHtml}
           <button type="button" onclick="distillMomentToNote('${escapeHtmlSafely(post.dbId)}')" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] font-mono-code text-[11px] text-[#5ac8fa] transition cursor-pointer">↗ Distill to Note</button>
           <button type="button" onclick="startEditMoment('${escapeHtmlSafely(post.dbId)}')" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] font-mono-code text-[11px] text-white/85 transition cursor-pointer">✎ Edit Moment</button>
           <button type="button" data-confirm="false" onclick="deleteLiveMoment('${escapeHtmlSafely(post.dbId)}', this)" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-500/15 font-mono-code text-[11px] text-rose-300 transition cursor-pointer">✕ Delete</button>
         </div>
       </div>`
    : '';

  const approvedListHtml = approvedComments.map((c) => {
    const safeName = escapeHtmlSafely(c.author_name || 'Guest');
    const safeBody = escapeHtmlSafely(c.content || '');
    const authorDeleteAction = isAuthorAuthenticated
      ? `<button type="button" onclick="deleteMomentComment('${c.id}')" class="font-mono-code text-[10px] text-white/30 hover:text-rose-400 transition cursor-pointer ml-2 shrink-0">✕</button>`
      : '';
    return `
      <div class="py-2 flex items-start justify-between gap-2 text-xs leading-relaxed">
        <div class="break-words min-w-0">
          <span class="font-medium text-[#0a84ff]">${safeName}:</span>
          <span class="text-white/80 ml-1">${safeBody}</span>
        </div>
        ${authorDeleteAction}
      </div>
    `;
  }).join('');

  const pendingListHtml = pendingComments.map((c) => {
    const safeName = escapeHtmlSafely(c.author_name || 'Guest');
    const safeBody = escapeHtmlSafely(c.content || '');
    return `
      <div class="py-2.5 px-3 my-1.5 rounded-lg border border-amber-400/35 bg-amber-400/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div class="break-words min-w-0 flex-1">
          <span class="inline-block px-1.5 py-0.5 mr-1.5 rounded bg-amber-400/20 font-mono-code text-[9px] uppercase tracking-wider text-amber-300">Pending</span>
          <span class="font-medium text-[#e4d4a7]">${safeName}:</span>
          <span class="text-white/85 ml-1">${safeBody}</span>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" onclick="approvePendingComment('${c.id}', '${momentKey}')" class="px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 font-mono-code text-[10px] text-emerald-300 transition cursor-pointer">✓ Approve</button>
          <button type="button" onclick="deleteMomentComment('${c.id}')" class="px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 font-mono-code text-[10px] text-rose-300 transition cursor-pointer">✕ Filter</button>
        </div>
      </div>
    `;
  }).join('');

  const hasVisibleComments = approvedComments.length > 0 || pendingComments.length > 0;
  const commentsBoxHtml = hasVisibleComments
    ? `<div class="rounded-xl border border-white/10 bg-white/[0.025] px-3.5 py-1 divide-y divide-white/5 max-w-xl">
         ${pendingListHtml}
         ${approvedListHtml}
       </div>`
    : '';

  const commentDrawerHtml = !isCommentsFull
    ? `<form
         id="comment-drawer-${momentKey}"
         onsubmit="event.preventDefault(); submitVisitorComment('${momentKey}');"
         class="rounded-xl border border-white/12 bg-[#18191d] p-3.5 space-y-2.5 max-w-xl w-full overflow-hidden"
       >
         <div class="flex items-center justify-between gap-2 min-w-0">
           <input
             id="comment-name-${momentKey}"
             type="text"
             maxlength="24"
             placeholder="Your name (optional)"
             class="flex-1 min-w-0 w-full rounded-lg bg-black/40 border border-white/10 px-3 py-1.5 text-base sm:text-xs text-[#f3f1ec] placeholder-white/35 focus:outline-none focus:border-[#0a84ff]"
           />
           <span class="font-mono-code text-[10px] text-white/40 shrink-0">${approvedComments.length}/8</span>
         </div>
         <div class="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
           <input
             id="comment-input-${momentKey}"
             type="text"
             maxlength="240"
             placeholder="Leave a comment (shown after approval)..."
             class="flex-1 min-w-0 w-full rounded-lg bg-black/40 border border-white/15 px-3 py-2 text-base sm:text-xs text-[#f3f1ec] placeholder-white/35 focus:outline-none focus:border-[#0a84ff]"
           />
           <button
             id="btn-submit-comment-${momentKey}"
             type="submit"
             class="ios-accent-pill-btn w-full sm:w-auto px-4 py-2 rounded-lg font-mono-code text-xs sm:text-[11px] transition cursor-pointer shrink-0 touch-manipulation"
           >SEND ↵</button>
         </div>
         <p id="comment-status-${momentKey}" class="font-mono-code text-[11px] hidden"></p>
       </form>`
    : '';

  return `
    <div class="moment-detail-shell space-y-5">
      ${backHeaderHtml}
      <article class="moment-editorial-card moment-detail-card ${post.isPinned ? 'is-pinned-card' : ''} ${post.isHidden ? 'is-moment-hidden' : ''} space-y-4">
        <div class="flex items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="moment-date-stamp">
              <span class="moment-date-dot" aria-hidden="true"></span>
              <span>${post.date}</span>
            </span>
            ${post.isPinned ? `<span class="px-2 py-0.5 rounded-full bg-[#0a84ff]/15 border border-[#0a84ff]/40 font-mono-code text-[9px] tracking-wider uppercase text-[#0a84ff]">📌 Pinned</span>` : ''}
            ${post.isHidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge">🔒 Hidden</span>` : ''}
          </div>
          ${authorMenuHtml}
        </div>

        ${isEditingThis
          ? inlineEditHtml
          : `
            ${post.rawContent ? `<div class="moment-body-text moment-detail-body text-white/90 whitespace-pre-line break-words">${renderMomentRichText(post.rawContent)}</div>` : ''}
            ${mediaBlock}
            ${linkedNoteBlock}
            ${linkedTrackBlock}
            ${linkedMentorBlock}
          `
        }

        <div class="moment-action-bar pt-3 border-t border-white/8">
          <button
            type="button"
            data-liked="${likedHere ? 'true' : 'false'}"
            data-likes="${likeCount}"
            onclick="toggleMomentLike(this, '${post.dbId || ''}')"
            class="font-mono-code text-xs ${(likedHere || isCapped) ? 'text-[#e2c458]' : 'text-white/50 hover:text-[#e2c458]'} transition cursor-pointer"
          >${likeLabel}</button>
          <div class="moment-tags-row">${postTagsHtml}</div>
          <span class="font-mono-code text-xs text-white/45">💬 Comments (${approvedComments.length}/8)</span>
          ${shareBtnHtml}
        </div>

        <div class="space-y-3 pt-1">
          ${commentsBoxHtml}
          ${commentDrawerHtml}
        </div>
      </article>
    </div>
  `;
}

/* ========================================================================
   MAIN FEED RENDERER
   ======================================================================== */
function buildMomentsFeedHtml() {
  if (isAuthorAuthenticated) {
    applyComposerDraftIfNeeded();
  }

  const allPosts = getAllMomentsPosts();
  const tagStats = buildMomentTagStats(allPosts);
  const canonicalTagMap = new Map(tagStats.map(item => [item.key, item.label]));
  const momentTagDatalistHtml = tagStats.length > 0
    ? `<datalist id="moment-tag-suggestions">${tagStats.map(item => `<option value="${escapeHtmlSafely(item.label)}"></option>`).join('')}</datalist>`
    : '';

  if (activeMomentDetailId) {
    return `${momentTagDatalistHtml}${buildMomentDetailPageHtml(activeMomentDetailId, allPosts, canonicalTagMap)}`;
  }

  const totalPendingCount = Object.values(momentCommentsMap).reduce((sum, list) => {
    return sum + list.filter(c => c.status === 'pending').length;
  }, 0);

  const pendingBadgeHtml = totalPendingCount > 0
    ? `<button
         type="button"
         onclick="toggleMomentPendingFilter()"
         title="Click to filter moments with pending comments"
         class="px-2.5 py-0.5 rounded-full border font-mono-code text-[10px] transition cursor-pointer ${
           activeMomentPendingOnly
             ? 'bg-amber-400 text-[#0c0d0f] border-amber-300 font-semibold'
             : 'bg-amber-400/15 border-amber-400/40 text-amber-300 hover:bg-amber-400/25'
         }"
       >
         ${activeMomentPendingOnly ? `● ${totalPendingCount} PENDING (SHOW ALL)` : `${totalPendingCount} PENDING REVIEW ↗`}
       </button>`
    : '';

  const draft = isAuthorAuthenticated ? (loadMomentComposerDraft() || {}) : {};
  const draftText = typeof draft.text === 'string' ? draft.text : '';
  const draftTag = typeof draft.tag === 'string' ? draft.tag : '';
  const composerPicker = isAuthorAuthenticated
    ? buildMomentNotePickerUi('composer', composerLinkedNoteIds, composerNotePickerOpen, composerNoteSearch)
    : { chipHtml: '', drawerHtml: '' };
  const composerTrackPicker = isAuthorAuthenticated
    ? buildMomentTrackPickerUi('composer', composerLinkedTrackId, composerTrackPickerOpen, composerTrackSearch)
    : { chipHtml: '', drawerHtml: '' };
  const composerMentorPicker = isAuthorAuthenticated
    ? buildMomentMentorPickerUi('composer', composerLinkedMentorId, composerMentorPickerOpen, composerMentorSearch)
    : { chipHtml: '', drawerHtml: '' };

  const authorComposerHtml = isAuthorAuthenticated
    ? `
      <div class="ios-glass-card rounded-2xl border border-white/15 p-4 sm:p-5 space-y-3.5 shadow-xl">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
            <span class="font-mono-code text-[11px] tracking-widest uppercase text-[#0a84ff]">
              AUTHOR MODE · NEW MOMENT
            </span>
            ${pendingBadgeHtml}
            ${draftText.trim() ? `
              <button
                type="button"
                onclick="resetMomentComposerDraftUi()"
                class="font-mono-code text-[10px] text-white/45 hover:text-rose-300 transition cursor-pointer"
                title="Clear saved draft"
              >[ Clear Draft ]</button>
            ` : ''}
          </div>
          <button
            type="button"
            onclick="handleAuthorLogout()"
            class="font-mono-code text-[11px] text-white/45 hover:text-rose-300 transition cursor-pointer"
          >
            [ SIGN OUT ]
          </button>
        </div>

        <textarea
          id="new-moment-text"
          rows="3"
          oninput="saveMomentComposerDraft()"
          placeholder="Write today's English reflection, idiom, or mood... (supports **bold**, ==highlight==, \`code\`, links)"
          class="w-full rounded-xl bg-black/45 border border-white/15 p-3 text-sm text-[#f3f1ec] placeholder-white/35 focus:outline-none focus:border-[#0a84ff]"
        >${escapeHtmlSafely(draftText)}</textarea>

        <!-- Selected Photos / Videos Preview Row -->
        <div id="composer-media-preview" class="hidden flex-wrap gap-2.5 pt-1"></div>

        ${(composerPicker.chipHtml || composerTrackPicker.chipHtml || composerMentorPicker.chipHtml) ? `<div class="flex flex-wrap items-center gap-2">${composerPicker.chipHtml}${composerTrackPicker.chipHtml}${composerMentorPicker.chipHtml}</div>` : ''}
        ${composerPicker.drawerHtml}
        ${composerTrackPicker.drawerHtml}
        ${composerMentorPicker.drawerHtml}

        <div class="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div class="flex flex-wrap items-center gap-2">
            <label class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-mono-code text-white/80 cursor-pointer transition">
              <span>+ PHOTO / VIDEO</span>
              <input
                id="new-moment-files"
                type="file"
                accept="image/*,video/*"
                multiple
                onchange="handleMomentFileSelection(event)"
                class="hidden"
              />
            </label>

            <button
              type="button"
              onclick="toggleMomentNotePicker('composer')"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-mono-code transition cursor-pointer ${
                composerNotePickerOpen || composerLinkedNoteIds.length > 0
                  ? 'border-[#0a84ff]/55 bg-[#0a84ff]/15 text-[#0a84ff]'
                  : 'border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-white/80'
              }"
            >
              <span>${composerLinkedNoteIds.length > 0 ? `📒 ${composerLinkedNoteIds.length} NOTE${composerLinkedNoteIds.length > 1 ? 'S' : ''}` : '+ ATTACH NOTE'}</span>
            </button>

            <button
              type="button"
              onclick="toggleMomentTrackPicker('composer')"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-mono-code transition cursor-pointer ${
                composerTrackPickerOpen || composerLinkedTrackId
                  ? 'border-[#0a84ff]/55 bg-[#0a84ff]/15 text-[#0a84ff]'
                  : 'border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-white/80'
              }"
            >
              <span>+ ATTACH AUDIO</span>
            </button>

            <button
              type="button"
              onclick="toggleMomentMentorPicker('composer')"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-mono-code transition cursor-pointer ${
                composerMentorPickerOpen || composerLinkedMentorId
                  ? 'border-[#e4d4a7]/55 bg-[#e4d4a7]/15 text-[#e4d4a7]'
                  : 'border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-white/80'
              }"
            >
              <span>✦ MENTOR</span>
            </button>

            <input
              id="new-moment-tag"
              type="text"
              list="moment-tag-suggestions"
              value="${escapeHtmlSafely(draftTag)}"
              oninput="saveMomentComposerDraft()"
              placeholder="#Tag (optional)"
              class="w-40 rounded-lg bg-black/35 border border-white/10 px-2.5 py-1.5 font-mono-code text-xs text-[#0a84ff] placeholder-white/30 focus:outline-none focus:border-[#0a84ff]"
            />

            <button
              type="button"
              onclick="toggleComposerMomentHidden()"
              title="Only Me moments are hidden from visitors at the database level"
              class="px-2.5 py-1.5 rounded-lg border font-mono-code text-[11px] transition cursor-pointer shrink-0 ${
                composerMomentHidden
                  ? 'border-amber-400/60 bg-amber-500/18 text-amber-300'
                  : 'border-white/12 bg-black/25 text-white/60 hover:text-white'
              }"
            >${composerMomentHidden ? '🔒 Only Me' : '👁 Public'}</button>
          </div>

          <button
            id="btn-publish-moment"
            type="button"
            onclick="publishNewMoment()"
            class="ios-primary-btn px-4 py-2 rounded-xl font-mono-code text-xs font-medium tracking-wide transition cursor-pointer shadow"
          >
            POST MOMENT ↵
          </button>
        </div>
        ${buildMomentTagQuickPickHtml('new-moment-tag', draftTag, tagStats, 'composer')}

        <!-- Storage Destination (R2 vs GitHub rudy-vault) & Compression Options -->
        <div class="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-code">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-white/45">SAVE MEDIA TO:</span>
            <button
              type="button"
              onclick="setMomentStorageTarget('r2', 'composer')"
              class="px-2.5 py-1 rounded-md border transition cursor-pointer ${selectedMomentStorage === 'r2' ? 'border-[#0a84ff]/60 bg-[#0a84ff]/15 text-[#0a84ff]' : 'border-white/12 text-white/55 hover:text-white'}"
            >Cloudflare R2</button>
            <button
              type="button"
              onclick="setMomentStorageTarget('github', 'composer')"
              class="px-2.5 py-1 rounded-md border transition cursor-pointer ${selectedMomentStorage === 'github' ? 'border-[#0a84ff]/60 bg-[#0a84ff]/15 text-[#0a84ff]' : 'border-white/12 text-white/55 hover:text-white'}"
            >GitHub (rudy-vault)</button>

            ${selectedMomentStorage === 'github' ? `
              <select
                aria-label="GitHub Target Folder"
                onchange="setMomentGhFolder(this.value, 'composer')"
                class="rounded-md bg-black/45 border border-white/15 px-2 py-1 text-[11px] text-[#f3f1ec] focus:outline-none focus:border-[#0a84ff]"
              >
                ${momentGhFolders.map(f => `<option value="${escapeHtmlSafely(f)}" ${f === selectedMomentGhFolder ? 'selected' : ''}>📁 ${escapeHtmlSafely(f)}</option>`).join('')}
              </select>
              <button
                type="button"
                onclick="handleCreateMomentGhFolder('composer')"
                class="px-2 py-1 rounded-md border border-white/15 hover:border-[#0a84ff]/55 text-white/70 hover:text-[#0a84ff] cursor-pointer transition"
                title="Create folder in rudy-vault"
              >+ Folder</button>
            ` : ''}
          </div>

          <div class="flex flex-wrap items-center gap-3 text-[10px] text-white/50">
            <span>✓ 图片自动压缩</span>
            ${isDesktopDeviceForVideoCompress() ? `
              <label class="inline-flex items-center gap-1.5 cursor-pointer text-white/70 hover:text-[#0a84ff]">
                <input
                  type="checkbox"
                  ${compressMomentVideoDesktop ? 'checked' : ''}
                  onchange="toggleMomentVideoCompress(this.checked, 'composer')"
                  class="accent-[#0a84ff]"
                />
                <span>压缩视频 (桌面端按需加载 ~25MB)</span>
              </label>
            ` : ''}
          </div>
        </div>

        <p id="composer-status" class="font-mono-code text-[11px] text-amber-300 hidden"></p>
      </div>
    `
    : '';

  // Apply optional Tag, Pending, or Hidden filter early so Photo Wall count reflects active filter
  const hiddenMomentsCount = isAuthorAuthenticated ? allPosts.filter(p => p.isHidden).length : 0;
  let filteredPosts = allPosts;
  if (activeMomentHiddenOnly && isAuthorAuthenticated) {
    filteredPosts = filteredPosts.filter(p => p.isHidden);
  } else if (activeMomentPendingOnly && isAuthorAuthenticated) {
    filteredPosts = filteredPosts.filter((post, idx) => {
      const mKey = post.dbId ? String(post.dbId) : `static-${idx}`;
      return (momentCommentsMap[mKey] || []).some(c => c.status === 'pending');
    });
  } else if (activeMomentTagFilter !== 'ALL') {
    const targetLower = activeMomentTagFilter.toLowerCase();
    filteredPosts = filteredPosts.filter(post =>
      extractMomentTags(post).some(t => t.toLowerCase() === targetLower)
    );
  }

  const photoWallItems = [];
  for (let pIdx = 0; pIdx < filteredPosts.length; pIdx++) {
    const post = filteredPosts[pIdx];
    const mediaList = Array.isArray(post.images) ? post.images : [];
    const shortDate = String(post.date || '').replace(/\s*·.*$/, '').trim() || 'MOMENT';
    for (const url of mediaList) {
      if (isVideoMediaUrl(url, post.mediaType)) continue;
      photoWallItems.push({
        src: url,
        momentId: post.dbId ? String(post.dbId) : '',
        date: shortDate,
        fullDate: post.date || ''
      });
    }
  }

  const viewToggleHtml = allPosts.length > 0
    ? `
      <div class="moment-view-toggle" role="tablist" aria-label="Moments View Mode">
        <button
          type="button"
          role="tab"
          aria-selected="${momentViewMode === 'timeline' ? 'true' : 'false'}"
          onclick="setMomentViewMode('timeline')"
          class="moment-view-btn ${momentViewMode === 'timeline' ? 'is-active' : ''}"
        >
          <svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="7" x2="20" y2="7"></line><line x1="4" y1="12" x2="20" y2="12"></line><line x1="4" y1="17" x2="14" y2="17"></line></svg>
          <span>Timeline</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected="${momentViewMode === 'photos' ? 'true' : 'false'}"
          onclick="setMomentViewMode('photos')"
          class="moment-view-btn ${momentViewMode === 'photos' ? 'is-active' : ''}"
        >
          <svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.2"></rect><rect x="14" y="3" width="7" height="7" rx="1.2"></rect><rect x="3" y="14" width="7" height="7" rx="1.2"></rect><rect x="14" y="14" width="7" height="7" rx="1.2"></rect></svg>
          <span>Photos${photoWallItems.length > 0 ? ` · ${photoWallItems.length}` : ''}</span>
        </button>
      </div>
    `
    : '';

  const hiddenFilterBtnHtml = (isAuthorAuthenticated && (hiddenMomentsCount > 0 || activeMomentHiddenOnly))
    ? `<button
         type="button"
         onclick="toggleMomentHiddenFilter()"
         class="ios-glass-pill px-3 py-1 rounded-full border font-mono-code text-[11px] transition cursor-pointer shrink-0 ${
           activeMomentHiddenOnly
             ? 'is-hidden-filter-active'
             : 'border-white/15 text-amber-300/85 hover:text-amber-200'
         }"
       >🔒 Hidden (${hiddenMomentsCount})</button>`
    : '';

  // Optional Tag Filter Bar + Timeline/Photos Switcher (Collapsed by default so feed opens cleanly)
  let tagBarHtml = '';
  if (allPosts.length > 0 && tagStats.length === 0) {
    tagBarHtml = `
      <div class="moment-tag-bar" style="padding-right: 46px;">
        ${viewToggleHtml}
        ${hiddenFilterBtnHtml}
      </div>
    `;
  } else if (allPosts.length > 0 && tagStats.length > 0) {
    if (!momentTagsExpanded) {
      const hasActiveTag = activeMomentTagFilter !== 'ALL' && !activeMomentPendingOnly && !activeMomentHiddenOnly;
      tagBarHtml = `
        <div class="moment-tag-bar" style="padding-right: 46px;">
          ${viewToggleHtml}
          ${hiddenFilterBtnHtml}
          ${hasActiveTag ? `
            <button
              type="button"
              onclick="setMomentTagFilter('ALL')"
              class="ios-glass-pill px-3 py-1 rounded-full border border-[#0a84ff]/65 bg-[#0a84ff]/18 font-mono-code text-[11px] text-[#0a84ff] transition cursor-pointer shrink-0"
              title="Clear tag filter"
            >🏷 ${escapeHtmlSafely(activeMomentTagFilter)} ✕</button>
          ` : ''}
          <button
            type="button"
            onclick="toggleMomentTagBarExpand()"
            class="ios-glass-pill px-3 py-1 rounded-full border border-white/15 font-mono-code text-[11px] text-white/70 hover:text-[#0a84ff] transition cursor-pointer shrink-0"
          >${hasActiveTag ? `All Tags (${tagStats.length}) ▾` : `🏷 Filter Tags (${tagStats.length}) ▾`}</button>
          ${momentHasMoreOnServer ? `
            <button
              type="button"
              onclick="fetchAllRemainingMomentsHistory()"
              class="ios-glass-pill px-2.5 py-1 rounded-full border border-white/10 font-mono-code text-[10px] text-white/50 hover:text-[#e4d4a7] transition cursor-pointer shrink-0"
              title="Load older moments for complete tag filtering and photos"
            >${momentIsFetchingMore ? 'Loading history...' : 'Full History ↺'}</button>
          ` : ''}
        </div>
      `;
    } else {
      const selectedTagStat = tagStats.find(t => t.label.toLowerCase() === String(momentEditingTagTarget || '').toLowerCase()) || tagStats[0];
      const activeManageTarget = selectedTagStat ? selectedTagStat.label : '';
      if (momentTagManagerOpen && !momentEditingTagTarget && activeManageTarget) {
        momentEditingTagTarget = activeManageTarget;
      }
      const statusToneClass = momentTagManagerTone === 'ok'
        ? 'text-emerald-400'
        : (momentTagManagerTone === 'err' ? 'text-rose-400' : 'text-white/55');

      const managerPanelHtml = (isAuthorAuthenticated && momentTagManagerOpen && selectedTagStat)
        ? `
          <div class="w-full mt-2 rounded-xl border border-white/12 bg-black/30 p-3 space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="font-mono-code text-[10px] uppercase tracking-wider text-white/55">
                Tag Cleanup &amp; Merge · Selected: <strong class="text-[#e2c458]">${escapeHtmlSafely(selectedTagStat.label)}</strong> (${selectedTagStat.count})
              </span>
              <span class="font-mono-code text-[10px] text-white/35">Click any tag pill above to select</span>
            </div>
            <form onsubmit="renameOrMergeMomentTag(event)" class="flex flex-wrap items-center gap-2">
              <input
                id="moment-tag-merge-input"
                type="text"
                maxlength="40"
                value="${escapeHtmlSafely(selectedTagStat.label)}"
                placeholder="Rename or merge into e.g. #Cooking"
                class="flex-1 min-w-[170px] rounded-lg bg-black/45 border border-white/15 px-3 py-1.5 text-xs font-mono-code text-[#f3f1ec] placeholder-white/35 focus:outline-none focus:border-[#0a84ff]"
              />
              <button
                type="submit"
                class="ios-primary-btn px-3 py-1.5 rounded-lg font-mono-code text-[10px] font-medium transition cursor-pointer shrink-0"
              >MERGE / RENAME ↵</button>
              <button
                type="button"
                onclick="deleteMomentTagAcrossPosts('${escapeHtmlSafely(selectedTagStat.label)}')"
                class="px-3 py-1.5 rounded-lg border font-mono-code text-[10px] transition cursor-pointer shrink-0 ${
                  momentPendingDeleteTag === selectedTagStat.label
                    ? 'border-rose-400 bg-rose-500/25 text-rose-200'
                    : 'border-white/15 hover:border-rose-400/55 text-rose-300'
                }"
              >${momentPendingDeleteTag === selectedTagStat.label ? 'CONFIRM DELETE?' : 'DELETE TAG'}</button>
            </form>
            ${momentTagManagerMsg ? `<p class="font-mono-code text-[10px] ${statusToneClass}">${escapeHtmlSafely(momentTagManagerMsg)}</p>` : ''}
          </div>
        `
        : '';

      tagBarHtml = `
        <div class="moment-tag-bar" style="padding-right: 46px;">
          ${viewToggleHtml}
          ${hiddenFilterBtnHtml}
          <button
            type="button"
            onclick="toggleMomentTagBarExpand()"
            class="ios-glass-pill px-3 py-1 rounded-full border border-[#0a84ff]/45 font-mono-code text-[11px] text-[#0a84ff] transition cursor-pointer shrink-0"
          >🏷 Hide Tags ▲</button>
          <button
            type="button"
            onclick="setMomentTagFilter('ALL')"
            class="px-2.5 py-1 rounded-full border font-mono-code text-[11px] transition cursor-pointer shrink-0 ${
              activeMomentTagFilter === 'ALL' && !activeMomentPendingOnly && !activeMomentHiddenOnly
                ? 'border-[#0a84ff]/65 bg-[#0a84ff]/18 text-[#0a84ff]'
                : 'border-white/10 bg-white/[0.02] text-white/55 hover:text-white hover:border-white/25'
            }"
          >All · ${allPosts.length}</button>
          ${tagStats.map((t) => {
            const isSelectedManage = momentTagManagerOpen && selectedTagStat && selectedTagStat.label.toLowerCase() === t.label.toLowerCase();
            const isActive = !momentTagManagerOpen && !activeMomentPendingOnly && activeMomentTagFilter.toLowerCase() === t.label.toLowerCase();
            return `
              <button
                type="button"
                onclick="${momentTagManagerOpen ? `selectMomentTagToManage('${escapeHtmlSafely(t.label)}')` : `setMomentTagFilter('${escapeHtmlSafely(t.label)}')`}"
                class="px-2.5 py-1 rounded-full border font-mono-code text-[11px] transition cursor-pointer shrink-0 ${
                  isSelectedManage
                    ? 'border-[#0a84ff]/80 bg-[#0a84ff]/20 text-[#0a84ff]'
                    : (isActive
                      ? 'border-[#e2c458]/65 bg-[#e2c458]/18 text-[#e2c458]'
                      : 'border-white/10 bg-white/[0.02] text-white/55 hover:text-[#e2c458] hover:border-[#e2c458]/35')
                }"
              >${escapeHtmlSafely(t.label)} · ${t.count}</button>
            `;
          }).join('')}
          ${isAuthorAuthenticated ? `
            <button
              type="button"
              onclick="toggleMomentTagManager()"
              class="px-2.5 py-1 rounded-full border font-mono-code text-[11px] transition cursor-pointer shrink-0 ${
                momentTagManagerOpen
                  ? 'border-[#0a84ff]/65 bg-[#0a84ff]/20 text-[#0a84ff]'
                  : 'border-white/15 bg-white/[0.04] text-white/70 hover:text-[#0a84ff]'
              }"
            >${momentTagManagerOpen ? 'Done Managing' : '⚙ Manage'}</button>
          ` : ''}
          ${managerPanelHtml}
        </div>
      `;
    }
  }

  // (filteredPosts computed above alongside photoWallItems)

  // Pagination: always show all pinned posts in filtered set + up to momentVisibleLimit unpinned posts
  let visiblePosts = filteredPosts;
  let hasMorePosts = false;
  let remainingCount = 0;
  if (!activeMomentPendingOnly) {
    const pinnedInFiltered = filteredPosts.filter(p => p.isPinned);
    const unpinnedInFiltered = filteredPosts.filter(p => !p.isPinned);
    const slicedUnpinned = unpinnedInFiltered.slice(0, momentVisibleLimit);
    visiblePosts = [...pinnedInFiltered, ...slicedUnpinned];
    remainingCount = Math.max(0, unpinnedInFiltered.length - slicedUnpinned.length);
    hasMorePosts = remainingCount > 0;
  }

  const postsHtml = visiblePosts.length > 0
    ? visiblePosts.map((post, postIdx) => {
        const momentKey = post.dbId ? String(post.dbId) : `static-${postIdx}`;
        const isEditingThis = Boolean(isAuthorAuthenticated && post.dbId && String(editingMomentId) === String(post.dbId));
        const rawComments = momentCommentsMap[momentKey] || [];
        const approvedComments = rawComments.filter(c => c.status === 'approved').slice(0, 8);
        const pendingComments = isAuthorAuthenticated
          ? rawComments.filter(c => c.status === 'pending')
          : [];
        const isCommentsFull = approvedComments.length >= 8;

        const mediaList = Array.isArray(post.images) ? post.images : [];
        let mediaBlock = '';

        if (!isEditingThis && mediaList.length > 0) {
          const videos = mediaList.filter(url => isVideoMediaUrl(url, post.mediaType));
          const images = mediaList.filter(url => !isVideoMediaUrl(url, post.mediaType));

          const videoHtml = videos.map(vUrl => {
            const parsed = typeof parseVideoUrlAndPoster === 'function'
              ? parseVideoUrlAndPoster(vUrl)
              : { cleanUrl: vUrl, posterUrl: '' };
            const posterAttr = parsed.posterUrl ? ` poster="${escapeHtmlSafely(parsed.posterUrl)}"` : '';
            const preloadMode = parsed.posterUrl ? 'none' : 'metadata';
            return `
              <div class="pt-1 max-w-md">
                <video
                  src="${escapeHtmlSafely(withVideoFirstFrameHint(parsed.cleanUrl))}"${posterAttr}
                  controls
                  playsinline
                  preload="${preloadMode}"
                  class="w-full rounded-xl border border-white/15 bg-black/70 max-h-80"
                ></video>
              </div>
            `;
          }).join('');

          let photosGrid = '';
          if (images.length === 1) {
            const singleSrc = images[0];
            photosGrid = `
              <div data-lightbox-gallery="Unscripted Moments · ${escapeHtmlSafely(post.date)}" class="pt-1 max-w-sm sm:max-w-md">
                <img
                  src="${escapeHtmlSafely(singleSrc)}"
                  data-lightbox-src="${escapeHtmlSafely(singleSrc)}"
                  alt="Moment photo ${postIdx + 1}"
                  loading="lazy"
                  decoding="async"
                  onload="this.classList.add('is-img-loaded')"
                  onclick="openImageLightboxFromEl(this)"
                  onerror="this.onerror=null; this.src=getInlineSvgFallbackDataUri('${postIdx + 1}.1'); this.classList.add('is-img-loaded');"
                  class="fade-media-img moment-single-img w-auto max-w-full rounded-xl object-contain border border-white/12 bg-[#14161a] cursor-zoom-in transition shadow-md"
                />
              </div>
            `;
          } else if (images.length === 2 || images.length === 4) {
            photosGrid = `
              <div data-lightbox-gallery="Unscripted Moments · ${escapeHtmlSafely(post.date)}" class="grid grid-cols-2 gap-2 pt-1 max-w-lg">
                ${images.map((imgSrc, imgIdx) => `
                  <img
                    src="${escapeHtmlSafely(imgSrc)}"
                    data-lightbox-src="${escapeHtmlSafely(imgSrc)}"
                    alt="Moment photo ${postIdx + 1}-${imgIdx + 1}"
                    loading="lazy"
                    decoding="async"
                    onload="this.classList.add('is-img-loaded')"
                    onclick="openImageLightboxFromEl(this)"
                    onerror="this.onerror=null; this.src=getInlineSvgFallbackDataUri('${postIdx + 1}.${imgIdx + 1}'); this.classList.add('is-img-loaded');"
                    class="fade-media-img moment-collage-tile rounded-xl border border-white/10 bg-[#1a1c20] cursor-zoom-in transition"
                  />
                `).join('')}
              </div>
            `;
          } else if (images.length === 3) {
            photosGrid = `
              <div data-lightbox-gallery="Unscripted Moments · ${escapeHtmlSafely(post.date)}" class="moment-collage-3 pt-1 max-w-lg">
                ${images.map((imgSrc, imgIdx) => `
                  <img
                    src="${escapeHtmlSafely(imgSrc)}"
                    data-lightbox-src="${escapeHtmlSafely(imgSrc)}"
                    alt="Moment photo ${postIdx + 1}-${imgIdx + 1}"
                    loading="lazy"
                    decoding="async"
                    onload="this.classList.add('is-img-loaded')"
                    onclick="openImageLightboxFromEl(this)"
                    onerror="this.onerror=null; this.src=getInlineSvgFallbackDataUri('${postIdx + 1}.${imgIdx + 1}'); this.classList.add('is-img-loaded');"
                    class="fade-media-img rounded-xl border border-white/10 bg-[#1a1c20] cursor-zoom-in hover:opacity-90 transition"
                  />
                `).join('')}
              </div>
            `;
          } else if (images.length > 4) {
            photosGrid = `
              <div data-lightbox-gallery="Unscripted Moments · ${escapeHtmlSafely(post.date)}" class="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 max-w-lg">
                ${images.map((imgSrc, imgIdx) => `
                  <img
                    src="${escapeHtmlSafely(imgSrc)}"
                    data-lightbox-src="${escapeHtmlSafely(imgSrc)}"
                    alt="Moment photo ${postIdx + 1}-${imgIdx + 1}"
                    loading="lazy"
                    decoding="async"
                    onload="this.classList.add('is-img-loaded')"
                    onclick="openImageLightboxFromEl(this)"
                    onerror="this.onerror=null; this.src=getInlineSvgFallbackDataUri('${postIdx + 1}.${imgIdx + 1}'); this.classList.add('is-img-loaded');"
                    class="fade-media-img w-full aspect-square rounded-lg object-cover border border-white/10 bg-[#1a1c20] cursor-zoom-in hover:opacity-90 transition"
                  />
                `).join('')}
              </div>
            `;
          }

          mediaBlock = `${videoHtml}${photosGrid}`;
        }

        const postNoteIds = getPostLinkedNoteIds(post);
        const hideLockedNotes = typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser();
        const linkedNoteBlock = (!isEditingThis && !hideLockedNotes && postNoteIds.length > 0)
          ? buildMomentLinkedNotesBlockHtml(postNoteIds, momentKey, 'feed')
          : '';
        const linkedTrackBlock = (!isEditingThis && post.linkedTrackId)
          ? buildMomentLinkedTrackCardHtml(post.linkedTrackId, momentKey)
          : '';
        const linkedMentorBlock = (!isEditingThis && post.linkedMentorId)
          ? buildMomentLinkedMentorCardHtml(post.linkedMentorId, momentKey)
          : '';

        // Inline Edit Form (only when editing this post)
        let inlineEditHtml = '';
        if (isEditingThis) {
          const editPicker = buildMomentNotePickerUi('edit', editMomentLinkedNoteIds, editMomentNotePickerOpen, editMomentNoteSearch);
          const editTrackPicker = buildMomentTrackPickerUi('edit', editMomentLinkedTrackId, editMomentTrackPickerOpen, editMomentTrackSearch);
          const editMentorPicker = buildMomentMentorPickerUi('edit', editMomentLinkedMentorId, editMomentMentorPickerOpen, editMomentMentorSearch);
          const existingKeepHtml = editMomentKeepMedia.length > 0
            ? `
              <div class="space-y-1.5">
                <span class="font-mono-code text-[10px] text-white/45 uppercase">Existing Media (click ✕ to remove)</span>
                <div class="flex flex-wrap gap-2">
                  ${editMomentKeepMedia.map((mUrl, mIdx) => `
                    <div class="relative">
                      ${isVideoMediaUrl(mUrl)
                        ? `<video src="${escapeHtmlSafely(mUrl)}" class="w-16 h-16 rounded-lg object-cover border border-white/15 bg-black"></video>`
                        : `<img src="${escapeHtmlSafely(mUrl)}" alt="Attached" class="w-16 h-16 rounded-lg object-cover border border-white/15" />`
                      }
                      <button
                        type="button"
                        onclick="removeExistingMediaFromEdit(${mIdx})"
                        class="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-black/90 border border-white/25 text-[10px] text-white flex items-center justify-center cursor-pointer hover:text-rose-300"
                      >✕</button>
                    </div>
                  `).join('')}
                </div>
              </div>
            `
            : '';

          inlineEditHtml = `
            <div class="rounded-xl border border-[#e4d4a7]/35 bg-black/35 p-3.5 space-y-3">
              <div class="flex items-center justify-between gap-2">
                <span class="font-mono-code text-[10px] tracking-widest uppercase text-[#e4d4a7]">EDITING MOMENT</span>
                <button
                  type="button"
                  onclick="cancelEditMoment()"
                  class="font-mono-code text-[10px] text-white/45 hover:text-white cursor-pointer"
                >Cancel</button>
              </div>
              <textarea
                id="edit-moment-text-${escapeHtmlSafely(post.dbId)}"
                rows="4"
                oninput="syncEditMomentDraftInputs()"
                class="w-full rounded-xl bg-black/55 border border-white/15 p-3 text-sm text-[#f3f1ec] focus:outline-none focus:border-[#e4d4a7]"
              >${escapeHtmlSafely(editMomentDraftText)}</textarea>

              ${existingKeepHtml}
              <div id="edit-moment-new-preview-${escapeHtmlSafely(post.dbId)}" class="hidden flex-wrap gap-2"></div>

              ${(editPicker.chipHtml || editTrackPicker.chipHtml || editMentorPicker.chipHtml) ? `<div class="flex flex-wrap items-center gap-2">${editPicker.chipHtml}${editTrackPicker.chipHtml}${editMentorPicker.chipHtml}</div>` : ''}
              ${editPicker.drawerHtml}
              ${editTrackPicker.drawerHtml}
              ${editMentorPicker.drawerHtml}

              <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div class="flex flex-wrap items-center gap-2">
                  <label class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-[11px] font-mono-code text-white/80 cursor-pointer transition">
                    <span>+ ADD MEDIA</span>
                    <input
                      type="file"
                      accept="image/*,video/*"
                      multiple
                      onchange="handleEditMomentFileSelection(event)"
                      class="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onclick="toggleMomentNotePicker('edit')"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono-code transition cursor-pointer ${
                      editMomentNotePickerOpen || editMomentLinkedNoteIds.length > 0
                        ? 'border-[#e4d4a7]/55 bg-[#e4d4a7]/15 text-[#e4d4a7]'
                        : 'border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-white/80'
                    }"
                  >${editMomentLinkedNoteIds.length > 0 ? `📒 ${editMomentLinkedNoteIds.length} NOTE${editMomentLinkedNoteIds.length > 1 ? 'S' : ''}` : '+ NOTE'}</button>
                  <button
                    type="button"
                    onclick="toggleMomentTrackPicker('edit')"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono-code transition cursor-pointer ${
                      editMomentTrackPickerOpen || editMomentLinkedTrackId
                        ? 'border-[#e4d4a7]/55 bg-[#e4d4a7]/15 text-[#e4d4a7]'
                        : 'border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-white/80'
                    }"
                  >+ AUDIO</button>
                  <button
                    type="button"
                    onclick="toggleMomentMentorPicker('edit')"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono-code transition cursor-pointer ${
                      editMomentMentorPickerOpen || editMomentLinkedMentorId
                        ? 'border-[#e4d4a7]/55 bg-[#e4d4a7]/15 text-[#e4d4a7]'
                        : 'border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-white/80'
                    }"
                  >✦ MENTOR</button>
                  <input
                    id="edit-moment-tag-${escapeHtmlSafely(post.dbId)}"
                    type="text"
                    list="moment-tag-suggestions"
                    value="${escapeHtmlSafely(editMomentDraftTag)}"
                    oninput="syncEditMomentDraftInputs()"
                    placeholder="#Tag (optional)"
                    class="w-36 rounded-lg bg-black/45 border border-white/15 px-2.5 py-1 font-mono-code text-xs text-[#e2c458] focus:outline-none focus:border-[#e4d4a7]"
                  />
                </div>
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    onclick="cancelEditMoment()"
                    class="px-3 py-1.5 rounded-lg border border-white/15 font-mono-code text-[11px] text-white/65 hover:text-white cursor-pointer"
                  >Cancel</button>
                  <button
                    id="btn-save-edit-moment-${escapeHtmlSafely(post.dbId)}"
                    type="button"
                    onclick="saveEditedMoment('${escapeHtmlSafely(post.dbId)}')"
                    class="px-3.5 py-1.5 rounded-lg bg-[#e4d4a7] hover:bg-[#efe2be] text-[#0c0d0f] font-mono-code text-[11px] font-medium cursor-pointer"
                  >Save ↵</button>
                </div>
              </div>
              ${buildMomentTagQuickPickHtml(`edit-moment-tag-${post.dbId}`, editMomentDraftTag, tagStats, 'edit')}

              ${editMomentNewFiles.length > 0 ? `
                <div class="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono-code">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-white/45">NEW MEDIA TO:</span>
                    <button
                      type="button"
                      onclick="setMomentStorageTarget('r2', 'edit')"
                      class="px-2 py-0.5 rounded border cursor-pointer ${editMomentStorage === 'r2' ? 'border-[#e4d4a7]/60 bg-[#e4d4a7]/15 text-[#e4d4a7]' : 'border-white/12 text-white/55'}"
                    >R2</button>
                    <button
                      type="button"
                      onclick="setMomentStorageTarget('github', 'edit')"
                      class="px-2 py-0.5 rounded border cursor-pointer ${editMomentStorage === 'github' ? 'border-[#7cc4fa]/60 bg-[#569cd6]/18 text-[#7cc4fa]' : 'border-white/12 text-white/55'}"
                    >GitHub</button>
                    ${editMomentStorage === 'github' ? `
                      <select
                        onchange="setMomentGhFolder(this.value, 'edit')"
                        class="rounded bg-black/50 border border-white/15 px-1.5 py-0.5 text-[10px] text-[#f3f1ec]"
                      >
                        ${momentGhFolders.map(f => `<option value="${escapeHtmlSafely(f)}" ${f === editMomentGhFolder ? 'selected' : ''}>📁 ${escapeHtmlSafely(f)}</option>`).join('')}
                      </select>
                    ` : ''}
                  </div>
                  ${isDesktopDeviceForVideoCompress() ? `
                    <label class="inline-flex items-center gap-1 cursor-pointer text-white/65">
                      <input type="checkbox" ${editMomentVideoCompress ? 'checked' : ''} onchange="toggleMomentVideoCompress(this.checked, 'edit')" class="accent-[#e4d4a7]" />
                      <span>压缩视频</span>
                    </label>
                  ` : ''}
                </div>
              ` : ''}

              <p id="edit-moment-status-${escapeHtmlSafely(post.dbId)}" class="font-mono-code text-[11px] text-amber-300 hidden"></p>
            </div>
          `;
        }

        const commentTriggerHtml = isCommentsFull
          ? `<span class="font-mono-code text-xs text-white/35">
               💬 Comments (8/8)
             </span>`
          : `<button
               type="button"
               onclick="toggleCommentDrawer('${momentKey}')"
               class="font-mono-code text-xs text-white/50 hover:text-[#e4d4a7] transition cursor-pointer"
             >
               💬 Comment (${approvedComments.length}/8)
             </button>`;

        const shareBtnHtml = post.dbId
          ? `<button
               type="button"
               onclick="shareMomentPost('${escapeHtmlSafely(post.dbId)}', this)"
               class="font-mono-code text-xs text-white/50 hover:text-[#e4d4a7] transition cursor-pointer"
               title="Copy direct link to this moment"
             >↗ Share</button>`
          : '';

        const feedPinnedList = allPosts.filter(p => p.isPinned && p.dbId);
        const feedPinIdx = post.isPinned ? feedPinnedList.findIndex(p => String(p.dbId) === String(post.dbId)) : -1;
        const feedPinReorderHtml = (post.isPinned && feedPinnedList.length > 1)
          ? `
            ${feedPinIdx > 0 ? `<button type="button" onclick="movePinnedMomentOrder('${escapeHtmlSafely(post.dbId)}', -1, this)" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] font-mono-code text-[11px] text-white/85 transition cursor-pointer">↑ Move Pin Up</button>` : ''}
            ${feedPinIdx < feedPinnedList.length - 1 ? `<button type="button" onclick="movePinnedMomentOrder('${escapeHtmlSafely(post.dbId)}', 1, this)" class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] font-mono-code text-[11px] text-white/85 transition cursor-pointer">↓ Move Pin Down</button>` : ''}
          `
          : '';
        const authorMenuHtml = (isAuthorAuthenticated && post.dbId)
          ? `<div class="js-moment-menu-wrap relative shrink-0">
               <button
                 type="button"
                 onclick="toggleMomentCardMenu('${escapeHtmlSafely(post.dbId)}', event)"
                 aria-label="Moment actions"
                 title="Pin, Edit, or Delete"
                 class="w-7 h-7 rounded-full border border-white/10 hover:border-[#0a84ff]/55 bg-white/[0.03] text-white/55 hover:text-[#0a84ff] font-mono-code text-xs flex items-center justify-center transition cursor-pointer"
               >···</button>
               <div
                 id="moment-card-menu-${escapeHtmlSafely(post.dbId)}"
                 class="js-moment-card-menu moment-card-menu ios-glass hidden absolute right-0 top-8 z-20 rounded-xl border border-white/15 p-1.5 shadow-2xl space-y-0.5"
               >
                 <button
                   type="button"
                   onclick="togglePinMoment('${escapeHtmlSafely(post.dbId)}', this)"
                   class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] font-mono-code text-[11px] text-[#0a84ff] transition cursor-pointer"
                 >${post.isPinned ? '📌 Unpin' : '📌 Pin to Top'}</button>
                 <button
                   type="button"
                   onclick="toggleHideMoment('${escapeHtmlSafely(post.dbId)}', this)"
                   class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] font-mono-code text-[11px] text-amber-300 transition cursor-pointer"
                 >${post.isHidden ? '👁 Unhide (Public)' : '🔒 Hide (Only Me)'}</button>
                 ${feedPinReorderHtml}
                 <button
                   type="button"
                   onclick="distillMomentToNote('${escapeHtmlSafely(post.dbId)}')"
                   class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] font-mono-code text-[11px] text-[#5ac8fa] transition cursor-pointer"
                 >↗ Distill to Note</button>
                 <button
                   type="button"
                   onclick="startEditMoment('${escapeHtmlSafely(post.dbId)}')"
                   class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.07] font-mono-code text-[11px] text-white/85 transition cursor-pointer"
                 >✎ Edit Moment</button>
                 <button
                   type="button"
                   data-confirm="false"
                   onclick="deleteLiveMoment('${escapeHtmlSafely(post.dbId)}', this)"
                   class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-500/15 font-mono-code text-[11px] text-rose-300 transition cursor-pointer"
                 >✕ Delete</button>
               </div>
             </div>`
          : '';

        const approvedListHtml = approvedComments.map((c) => {
          const safeName = escapeHtmlSafely(c.author_name || 'Guest');
          const safeBody = escapeHtmlSafely(c.content || '');
          const authorDeleteAction = isAuthorAuthenticated
            ? `<button
                 type="button"
                 onclick="deleteMomentComment('${c.id}')"
                 title="Remove comment"
                 class="font-mono-code text-[10px] text-white/30 hover:text-rose-400 transition cursor-pointer ml-2 shrink-0"
               >✕</button>`
            : '';

          return `
            <div class="py-2 flex items-start justify-between gap-2 text-xs leading-relaxed">
              <div class="break-words min-w-0">
                <span class="font-medium text-[#0a84ff]">${safeName}:</span>
                <span class="text-white/80 ml-1">${safeBody}</span>
              </div>
              ${authorDeleteAction}
            </div>
          `;
        }).join('');

        const pendingListHtml = pendingComments.map((c) => {
          const safeName = escapeHtmlSafely(c.author_name || 'Guest');
          const safeBody = escapeHtmlSafely(c.content || '');
          return `
            <div class="py-2.5 px-3 my-1.5 rounded-lg border border-amber-400/35 bg-amber-400/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div class="break-words min-w-0 flex-1">
                <span class="inline-block px-1.5 py-0.5 mr-1.5 rounded bg-amber-400/20 font-mono-code text-[9px] uppercase tracking-wider text-amber-300">
                  Pending
                </span>
                <span class="font-medium text-[#e4d4a7]">${safeName}:</span>
                <span class="text-white/85 ml-1">${safeBody}</span>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onclick="approvePendingComment('${c.id}', '${momentKey}')"
                  class="px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 font-mono-code text-[10px] text-emerald-300 transition cursor-pointer"
                >✓ Approve</button>
                <button
                  type="button"
                  onclick="deleteMomentComment('${c.id}')"
                  class="px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 font-mono-code text-[10px] text-rose-300 transition cursor-pointer"
                >✕ Filter</button>
              </div>
            </div>
          `;
        }).join('');

        const hasVisibleComments = approvedComments.length > 0 || pendingComments.length > 0;
        const commentsBoxHtml = hasVisibleComments
          ? `<div data-stop-detail="1" class="mt-2.5 rounded-xl border border-white/10 bg-white/[0.025] px-3.5 py-1 divide-y divide-white/5 max-w-lg">
               ${pendingListHtml}
               ${approvedListHtml}
             </div>`
          : '';

        const commentDrawerHtml = !isCommentsFull
          ? `<form
               id="comment-drawer-${momentKey}"
               onsubmit="event.preventDefault(); submitVisitorComment('${momentKey}');"
               class="hidden mt-2.5 rounded-xl border border-white/12 bg-[#18191d] p-3 sm:p-3.5 space-y-2.5 max-w-lg w-full overflow-hidden"
             >
               <div class="flex items-center justify-between gap-2 min-w-0">
                 <input
                   id="comment-name-${momentKey}"
                   type="text"
                   maxlength="24"
                   placeholder="Your name (optional)"
                   class="flex-1 min-w-0 w-full rounded-lg bg-black/40 border border-white/10 px-3 py-1.5 text-base sm:text-xs text-[#f3f1ec] placeholder-white/35 focus:outline-none focus:border-[#0a84ff]"
                 />
                 <span class="font-mono-code text-[10px] text-white/40 shrink-0">${approvedComments.length}/8</span>
               </div>
               <div class="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                 <input
                   id="comment-input-${momentKey}"
                   type="text"
                   maxlength="240"
                   placeholder="Leave a comment (shown after approval)..."
                   class="flex-1 min-w-0 w-full rounded-lg bg-black/40 border border-white/15 px-3 py-2 text-base sm:text-xs text-[#f3f1ec] placeholder-white/35 focus:outline-none focus:border-[#0a84ff]"
                 />
                 <button
                   id="btn-submit-comment-${momentKey}"
                   type="submit"
                   class="ios-accent-pill-btn w-full sm:w-auto px-4 py-2 rounded-lg font-mono-code text-xs sm:text-[11px] transition cursor-pointer shrink-0 touch-manipulation"
                 >SEND ↵</button>
               </div>
               <p id="comment-status-${momentKey}" class="font-mono-code text-[11px] hidden"></p>
             </form>`
          : '';

        const postTags = extractMomentTags(post);
        const postTagsHtml = postTags.map((t) => {
          const displayTag = canonicalTagMap.get(t.toLowerCase()) || t;
          return `
            <button
              type="button"
              onclick="setMomentTagFilter('${escapeHtmlSafely(displayTag)}')"
              class="font-mono-code text-[11px] text-white/38 hover:text-[#0a84ff] transition cursor-pointer"
            >${escapeHtmlSafely(displayTag)}</button>
          `;
        }).join('');

        return `
          <article
            data-moment-id="${escapeHtmlSafely(post.dbId || momentKey)}"
            onclick="handleMomentCardClick(event, '${escapeHtmlSafely(post.dbId || momentKey)}')"
            class="moment-editorial-card ${!isEditingThis ? 'is-clickable-moment' : ''} ${post.isPinned ? 'is-pinned-card' : ''} ${post.isHidden ? 'is-moment-hidden' : ''} space-y-3"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <span class="moment-date-stamp">
                  <span class="moment-date-dot" aria-hidden="true"></span>
                  <span>${post.date}</span>
                </span>
                ${post.isPinned ? `<span class="px-2 py-0.5 rounded-full bg-[#0a84ff]/15 border border-[#0a84ff]/40 font-mono-code text-[9px] tracking-wider uppercase text-[#0a84ff]">📌 Pinned</span>` : ''}
                ${post.isHidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge">🔒 Hidden</span>` : ''}
              </div>
              ${authorMenuHtml}
            </div>

            ${isEditingThis
              ? inlineEditHtml
              : `
                ${post.rawContent ? `<div class="moment-body-text text-white/85 whitespace-pre-line break-words">${renderMomentRichText(post.rawContent)}</div>` : ''}
                ${mediaBlock}
                ${linkedNoteBlock}
                ${linkedTrackBlock}
                ${linkedMentorBlock}
              `
            }

            <div class="moment-action-bar pt-2 border-t border-white/8">
              ${(() => {
                const likeCount = Math.min(8, Math.max(0, Number(post.likes) || 0));
                const likedHere = post.dbId && hasLikedMomentLocally(post.dbId);
                const isCapped = likeCount >= 8;
                const label = isCapped
                  ? `♥ Liked (${likeCount}/8 · Max)`
                  : (likedHere ? `♥ Liked (${likeCount}/8)` : `♡ Like (${likeCount}/8)`);
                return `<button
                  type="button"
                  data-liked="${likedHere ? 'true' : 'false'}"
                  data-likes="${likeCount}"
                  onclick="toggleMomentLike(this, '${post.dbId || ''}')"
                  class="font-mono-code text-xs ${(likedHere || isCapped) ? 'text-[#e2c458]' : 'text-white/50 hover:text-[#e2c458]'} transition cursor-pointer"
                >${label}</button>`;
              })()}
              <div class="moment-tags-row">${postTagsHtml}</div>
              ${commentTriggerHtml}
              ${shareBtnHtml}
            </div>
            ${commentsBoxHtml}
            ${commentDrawerHtml}
          </article>
        `;
      }).join('')
    : (!hasFetchedLiveMoments && allPosts.length === 0
      ? [1, 2, 3].map(() => `
          <div class="ios-glass-card rounded-2xl border border-white/10 p-5 space-y-3">
            <div class="flex items-center gap-3">
              <span class="rudy-skeleton-line w-20 h-2.5"></span>
              <span class="rudy-skeleton-line w-14 h-2.5"></span>
            </div>
            <span class="rudy-skeleton-line w-4/5 h-3.5 block"></span>
            <span class="rudy-skeleton-line w-3/5 h-3.5 block"></span>
            <div class="rudy-skeleton-box w-full max-w-xs h-36 rounded-xl"></div>
          </div>
        `).join('')
      : (activeMomentPendingOnly || activeMomentTagFilter !== 'ALL'
        ? `
          <div class="ios-glass-card rounded-2xl border border-dashed border-white/15 p-8 text-center space-y-3">
            <p class="font-serif-editorial italic text-lg text-white/80">
              ${activeMomentPendingOnly
                ? 'No pending comments right now.'
                : `No loaded moments match ${escapeHtmlSafely(activeMomentTagFilter)}.`}
            </p>
            <div class="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onclick="activeMomentPendingOnly = false; setMomentTagFilter('ALL');"
                class="ios-glass-pill px-4 py-1.5 rounded-full border border-[#0a84ff]/50 bg-[#0a84ff]/15 font-mono-code text-[11px] text-[#0a84ff] hover:bg-[#0a84ff]/25 transition cursor-pointer"
              >Show All Moments</button>
              ${momentHasMoreOnServer ? `
                <button
                  type="button"
                  onclick="fetchAllRemainingMomentsHistory()"
                  class="ios-glass-pill px-4 py-1.5 rounded-full border border-white/15 font-mono-code text-[11px] text-white/70 hover:text-[#e4d4a7] transition cursor-pointer"
                >${momentIsFetchingMore ? 'Loading history...' : 'Load Older History ↺'}</button>
              ` : ''}
            </div>
          </div>
        `
        : `
          <div class="ios-glass-card rounded-2xl border border-dashed border-white/15 p-8 text-center font-mono-code text-xs text-white/45">
            No moments posted yet.
          </div>
        `));

  const showLoadMoreBtn = activeMomentTagFilter === 'ALL' && !activeMomentPendingOnly
    ? (hasMorePosts || momentHasMoreOnServer)
    : hasMorePosts;
  const loadMoreHtml = showLoadMoreBtn
    ? `
      <div class="pt-2 text-center">
        <button
          type="button"
          onclick="loadMoreMoments()"
          ${momentIsFetchingMore ? 'disabled' : ''}
          class="px-5 py-2 rounded-full border border-[#e4d4a7]/35 bg-[#e4d4a7]/10 hover:bg-[#e4d4a7]/20 font-mono-code text-xs text-[#e4d4a7] transition cursor-pointer disabled:opacity-60"
        >
          ${momentIsFetchingMore
            ? 'Loading older moments...'
            : (hasMorePosts ? `Load More (${remainingCount}+ older) ↓` : 'Load Older Moments ↓')}
        </button>
      </div>
    `
    : '';

  if (momentViewMode === 'photos') {
    const visiblePhotos = photoWallItems.slice(0, momentPhotoWallLimit);
    const remainingPhotos = Math.max(0, photoWallItems.length - visiblePhotos.length);
    const photoWallHtml = visiblePhotos.length > 0
      ? `
        <div data-lightbox-gallery="Unscripted Moments · Photo Wall" class="moment-photo-wall-grid">
          ${visiblePhotos.map((item, idx) => `
            <div class="moment-photo-tile">
              <img
                src="${escapeHtmlSafely(item.src)}"
                data-lightbox-src="${escapeHtmlSafely(item.src)}"
                alt="Moment photo ${idx + 1} · ${escapeHtmlSafely(item.fullDate)}"
                loading="lazy"
                decoding="async"
                onload="this.classList.add('is-img-loaded')"
                onclick="openImageLightboxFromEl(this, 'Unscripted Moments · ${escapeHtmlSafely(item.fullDate)}')"
                onerror="this.onerror=null; this.src=getInlineSvgFallbackDataUri('${idx + 1}'); this.classList.add('is-img-loaded');"
                class="fade-media-img moment-photo-tile-img"
              />
              <span class="moment-photo-date-chip">${escapeHtmlSafely(item.date)}</span>
              ${item.momentId ? `
                <button
                  type="button"
                  onclick="jumpFromPhotoWallToMoment('${escapeHtmlSafely(item.momentId)}', event)"
                  title="View original Moment"
                  aria-label="View original Moment"
                  class="moment-photo-jump-btn"
                >↗</button>
              ` : ''}
            </div>
          `).join('')}
        </div>
      `
      : (!hasFetchedLiveMoments && allPosts.length === 0
        ? `
          <div class="moment-photo-wall-grid">
            ${[1, 2, 3, 4, 5, 6].map(() => `<div class="moment-photo-tile rudy-skeleton-box"></div>`).join('')}
          </div>
        `
        : (activeMomentTagFilter !== 'ALL'
          ? `
            <div class="ios-glass-card rounded-2xl border border-dashed border-white/15 p-8 text-center space-y-3">
              <p class="font-serif-editorial italic text-lg text-white/80">
                No loaded photos under ${escapeHtmlSafely(activeMomentTagFilter)}.
              </p>
              <div class="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onclick="setMomentTagFilter('ALL')"
                  class="ios-glass-pill px-4 py-1.5 rounded-full border border-[#0a84ff]/50 bg-[#0a84ff]/15 font-mono-code text-[11px] text-[#0a84ff] hover:bg-[#0a84ff]/25 transition cursor-pointer"
                >Show All Photos</button>
                ${momentHasMoreOnServer ? `
                  <button
                    type="button"
                    onclick="fetchAllRemainingMomentsHistory()"
                    class="ios-glass-pill px-4 py-1.5 rounded-full border border-white/15 font-mono-code text-[11px] text-white/70 hover:text-[#e4d4a7] transition cursor-pointer"
                  >${momentIsFetchingMore ? 'Loading history...' : 'Load Older History ↺'}</button>
                ` : ''}
              </div>
            </div>
          `
          : `
            <div class="ios-glass-card rounded-2xl border border-dashed border-white/15 p-8 text-center font-mono-code text-xs text-white/45">
              No photos posted yet.
            </div>
          `));

    const loadMorePhotosHtml = remainingPhotos > 0
      ? `
        <div class="pt-2 text-center">
          <button
            type="button"
            onclick="loadMoreMomentPhotos()"
            class="px-5 py-2 rounded-full border border-[#0a84ff]/35 bg-[#0a84ff]/10 hover:bg-[#0a84ff]/20 font-mono-code text-xs text-[#0a84ff] transition cursor-pointer"
          >
            Load More Photos (${remainingPhotos} older) ↓
          </button>
        </div>
      `
      : '';

    return `
      <div class="space-y-4">
        ${momentTagDatalistHtml}
        ${authorComposerHtml}
        ${tagBarHtml}
        ${photoWallHtml}
        ${loadMorePhotosHtml}
      </div>
    `;
  }

  return `
    <div class="space-y-4">
      ${momentTagDatalistHtml}
      ${authorComposerHtml}
      ${tagBarHtml}
      <div class="moment-timeline-list">
        ${postsHtml}
      </div>
      ${loadMoreHtml}
    </div>
  `;
}

async function toggleMomentLike(btn, momentId) {
  if (!btn || !momentId) return;
  const currentLikes = Math.min(8, Math.max(0, parseInt(btn.dataset.likes || '0', 10) || 0));
  if (currentLikes >= 8 || btn.dataset.liked === 'true' || hasLikedMomentLocally(momentId) || btn.dataset.busy === '1') {
    return;
  }

  btn.dataset.busy = '1';
  const prevText = btn.textContent;
  btn.textContent = `♥ Sending...`;

  try {
    const res = await incrementMomentLikeOnServer(momentId);
    const nextCount = Math.min(8, Math.max(currentLikes, Number(res.likesCount ?? currentLikes + 1)));
    markMomentLikedLocal(momentId);
    btn.dataset.liked = 'true';
    btn.dataset.likes = String(nextCount);
    btn.classList.remove('text-white/50');
    btn.classList.add('text-[#e2c458]');
    btn.textContent = nextCount >= 8 ? `♥ Liked (${nextCount}/8 · Max)` : `♥ Liked (${nextCount}/8)`;

    const targetPost = liveMomentsPosts.find(p => String(p.dbId) === String(momentId));
    if (targetPost) targetPost.likes = nextCount;
  } catch (err) {
    console.warn('Moment like skipped:', err);
    btn.textContent = prevText;
  } finally {
    delete btn.dataset.busy;
  }
}

function formatMomentTimestamp(isoString) {
  if (!isoString) return 'JUST NOW';
  const dateObj = new Date(isoString);
  if (Number.isNaN(dateObj.getTime())) return 'RECENT';
  const month = dateObj.toLocaleString('en-US', { month: 'short' }).toUpperCase();
  const day = String(dateObj.getDate()).padStart(2, '0');
  const hours = String(dateObj.getHours()).padStart(2, '0');
  const mins = String(dateObj.getMinutes()).padStart(2, '0');
  return `${month} ${day} · ${hours}:${mins}`;
}

function mapMomentRows(rows) {
  return rows.map((row) => ({
    dbId: row.id,
    createdAtTs: row.created_at ? new Date(row.created_at).getTime() : 0,
    date: formatMomentTimestamp(row.created_at),
    rawContent: String(row.content || ''),
    text: escapeHtmlSafely(row.content),
    images: Array.isArray(row.media_urls)
      ? row.media_urls.map(optimizeMediaUrl).map(u => sanitizeSafeMediaUrl(u)).filter(Boolean)
      : [],
    mediaType: row.media_type || 'image',
    rawTag: String(row.location || '').trim(),
    tag: escapeHtmlSafely(String(row.location || '').trim()),
    likes: Math.min(8, Math.max(0, Number(row.likes_count) || 0)),
    isPinned: Boolean(row.is_pinned),
    isHidden: Boolean(row.is_hidden),
    pinnedAt: row.pinned_at || null,
    pinnedAtTs: row.pinned_at ? new Date(row.pinned_at).getTime() : 0,
    linkedNoteIds: parseLinkedNoteIds(row.linked_note_id),
    linkedNoteId: parseLinkedNoteIds(row.linked_note_id)[0] || '',
    linkedTrackId: row.linked_track_id ? String(row.linked_track_id).trim() : '',
    linkedMentorId: row.linked_mentor_id ? String(row.linked_mentor_id).trim() : ''
  }));
}

function hydrateLocalCaches() {
  try {
    const cachedMoments = localStorage.getItem(MOMENTS_CACHE_KEY);
    if (cachedMoments) {
      const parsed = JSON.parse(cachedMoments);
      if (Array.isArray(parsed) && parsed.length > 0) {
        liveMomentsPosts = mapMomentRows(parsed);
      }
    }
    const cachedComments = localStorage.getItem(COMMENTS_CACHE_KEY);
    if (cachedComments) {
      const parsedComments = JSON.parse(cachedComments);
      if (parsedComments && typeof parsedComments === 'object') {
        momentCommentsMap = parsedComments;
      }
    }
  } catch (_err) {
    // Ignore storage errors in private browsing mode
  }
}

async function fetchLiveMoments() {
  hasStartedMomentsFetch = true;
  momentUnpinnedOffset = 0;
  momentHasMoreOnServer = true;
  try {
    const accessToken = typeof getAuthorAccessTokenSafe === 'function' ? await getAuthorAccessTokenSafe() : '';
    let pinnedRows = [];
    let unpinnedRows = [];
    const [pinnedRes, batchRes] = await Promise.allSettled([
      fetchSupabaseRestFast('moments?select=*&is_pinned=eq.true&order=pinned_at.desc.nullslast,created_at.desc', accessToken),
      fetchSupabaseRestFast(`moments?select=*&or=(is_pinned.is.null,is_pinned.eq.false)&order=created_at.desc&limit=${MOMENT_PAGE_SIZE}&offset=0`, accessToken)
    ]);

    if (pinnedRes.status === 'fulfilled' && Array.isArray(pinnedRes.value)) {
      pinnedRows = pinnedRes.value;
    }
    if (batchRes.status === 'fulfilled' && Array.isArray(batchRes.value)) {
      unpinnedRows = batchRes.value;
      momentUnpinnedOffset = unpinnedRows.length;
      momentHasMoreOnServer = unpinnedRows.length >= MOMENT_PAGE_SIZE;
    } else if (pinnedRes.status !== 'fulfilled') {
      // Fallback for older schemas missing is_pinned/pinned_at columns
      const fallbackRows = await fetchSupabaseRestFast(`moments?select=*&order=created_at.desc&limit=${MOMENT_PAGE_SIZE}`, accessToken);
      if (Array.isArray(fallbackRows)) {
        unpinnedRows = fallbackRows;
        momentUnpinnedOffset = fallbackRows.length;
        momentHasMoreOnServer = fallbackRows.length >= MOMENT_PAGE_SIZE;
      }
    }

    const mergedMap = new Map();
    [...pinnedRows, ...unpinnedRows].forEach((r) => {
      if (r && r.id !== undefined) mergedMap.set(String(r.id), r);
    });
    const combinedRows = Array.from(mergedMap.values());
    liveMomentsPosts = mapMomentRows(combinedRows);
    try {
      const publicCacheRows = [...pinnedRows, ...unpinnedRows.slice(0, MOMENT_PAGE_SIZE)].filter(r => r && !r.is_hidden);
      localStorage.setItem(MOMENTS_CACHE_KEY, JSON.stringify(publicCacheRows));
    } catch (_e) {}

    if (liveMomentsPosts.length > 0 || isAuthorAuthenticated) {
      fetchMomentCommentsForKeys(liveMomentsPosts.map(p => String(p.dbId)).filter(Boolean));
    }
  } catch (err) {
    if (!Array.isArray(liveMomentsPosts) || liveMomentsPosts.length === 0) {
      hasStartedMomentsFetch = false;
    }
    console.warn('Live moments sync skipped:', err);
  } finally {
    hasFetchedLiveMoments = true;
    if (currentView === 'chapter' && activeBookId === 'moment') {
      if (pendingDeepLinkMomentId) {
        await focusMomentCardById(pendingDeepLinkMomentId, { openDetail: true });
      } else {
        refreshMomentsViewSafely();
      }
      if (typeof syncFolioDockRail === 'function') syncFolioDockRail();
    } else if (currentView === 'chapter' && activeBookId === 'profile') {
      renderChapterContent('profile');
      setTimeout(() => syncButterflyToCloseButton(false), 60);
    }
    if (typeof activeMentorDetailId !== 'undefined' && activeMentorDetailId && typeof refreshActiveMentorDetailModal === 'function') {
      refreshActiveMentorDetailModal();
    }
  }
}

/* ========================================================================
   COMPOSER MEDIA PREVIEW & PUBLISH
   ======================================================================== */
async function handleMomentFileSelection(event) {
  const files = Array.from(event.target.files || []);
  if (!files.length) return;
  selectedMomentFiles = selectedMomentFiles.concat(files).slice(0, 9);
  renderSelectedComposerMedia();
  event.target.value = '';
  if (typeof warnIfUnsupportedHeicFiles === 'function') {
    await warnIfUnsupportedHeicFiles(files, (msg, isWarn) => {
      const statusEl = document.getElementById('composer-status');
      if (statusEl) {
        statusEl.textContent = msg;
        statusEl.className = `font-mono-code text-[11px] ${isWarn ? 'text-amber-300' : 'text-[#e4d4a7]'}`;
        statusEl.classList.remove('hidden');
      }
    });
  }
}

function removeSelectedComposerFile(index) {
  selectedMomentFiles.splice(index, 1);
  renderSelectedComposerMedia();
}

function revokeComposerPreviewUrls() {
  if (!composerPreviewUrls.length) return;
  composerPreviewUrls.forEach(u => {
    try { URL.revokeObjectURL(u); } catch (_e) {}
  });
  composerPreviewUrls = [];
}

function renderSelectedComposerMedia() {
  const previewEl = document.getElementById('composer-media-preview');
  revokeComposerPreviewUrls();
  if (!previewEl) return;

  if (selectedMomentFiles.length === 0) {
    previewEl.innerHTML = '';
    previewEl.classList.add('hidden');
    previewEl.classList.remove('flex');
    return;
  }

  previewEl.classList.remove('hidden');
  previewEl.classList.add('flex');
  previewEl.innerHTML = selectedMomentFiles.map((file, idx) => {
    const objUrl = URL.createObjectURL(file);
    composerPreviewUrls.push(objUrl);
    const isVid = file.type.startsWith('video/');
    const mediaTag = isVid
      ? `<video src="${objUrl}" class="w-16 h-16 rounded-lg object-cover border border-white/15 bg-black"></video>`
      : `<img src="${objUrl}" alt="Preview" class="w-16 h-16 rounded-lg object-cover border border-white/15" />`;

    return `
      <div class="relative group">
        ${mediaTag}
        <button
          type="button"
          onclick="removeSelectedComposerFile(${idx})"
          class="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-black/85 border border-white/25 text-[10px] text-white flex items-center justify-center cursor-pointer"
        >✕</button>
      </div>
    `;
  }).join('');
}

async function publishNewMoment() {
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated) return;

  const textEl = document.getElementById('new-moment-text');
  const tagEl = document.getElementById('new-moment-tag');
  const statusEl = document.getElementById('composer-status');
  const publishBtn = document.getElementById('btn-publish-moment');

  const content = textEl ? textEl.value.trim() : '';
  const tag = resolveCanonicalMomentTagsInput(tagEl ? tagEl.value : '');

  if (!content && selectedMomentFiles.length === 0 && composerLinkedNoteIds.length === 0 && !composerLinkedTrackId && !composerLinkedMentorId) {
    if (statusEl) {
      statusEl.textContent = 'Write a short thought, attach media, link a note, or pick a song first.';
      statusEl.classList.remove('hidden');
    }
    return;
  }

  publishBtn.disabled = true;
  publishBtn.textContent = 'UPLOADING...';
  if (statusEl) {
    statusEl.textContent = selectedMomentFiles.length > 0
      ? (selectedMomentStorage === 'github'
        ? `Compressing & uploading media to GitHub (${selectedMomentGhFolder})...`
        : 'Compressing & uploading media to Cloudflare R2...')
      : 'Publishing moment...';
    statusEl.className = 'font-mono-code text-[11px] text-[#e4d4a7]';
    statusEl.classList.remove('hidden');
  }

  try {
    const { uploadedUrls, detectedMediaType } = await uploadMomentMediaFiles(
      selectedMomentFiles,
      selectedMomentStorage,
      selectedMomentGhFolder,
      compressMomentVideoDesktop,
      (msg) => {
        if (statusEl) statusEl.textContent = msg;
      }
    );

    const rowPayload = {
      content,
      media_urls: uploadedUrls,
      media_type: detectedMediaType,
      location: tag
    };
    const serializedNotes = serializeLinkedNoteIds(composerLinkedNoteIds);
    if (serializedNotes) {
      rowPayload.linked_note_id = serializedNotes;
    }
    if (composerLinkedTrackId) {
      rowPayload.linked_track_id = composerLinkedTrackId;
    }
    if (composerLinkedMentorId) {
      rowPayload.linked_mentor_id = composerLinkedMentorId;
    }
    if (composerMomentHidden) {
      rowPayload.is_hidden = true;
    }

    const { error: insertError } = await client.from('moments').insert([rowPayload]);
    if (insertError) throw insertError;

    selectedMomentFiles = [];
    composerLinkedNoteIds = [];
    composerNotePickerOpen = false;
    composerNoteSearch = '';
    composerLinkedTrackId = '';
    composerTrackPickerOpen = false;
    composerTrackSearch = '';
    composerLinkedMentorId = '';
    composerMentorPickerOpen = false;
    composerMentorSearch = '';
    composerMomentHidden = false;
    revokeComposerPreviewUrls();
    clearMomentComposerDraft();
    await fetchLiveMoments();
    if (typeof fetchProfileHeatmapMomentsIndex === 'function') {
      fetchProfileHeatmapMomentsIndex(true);
    }
    renderChapterContent('moment');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = `Publish failed: ${formatSupabaseMomentMutationError(err)}`;
      statusEl.className = 'font-mono-code text-[11px] text-rose-400';
      statusEl.classList.remove('hidden');
    }
    publishBtn.disabled = false;
    publishBtn.textContent = 'POST MOMENT ↵';
  }
}

/* ========================================================================
   INLINE EDIT, UNLIMITED PIN & DELETE
   ======================================================================== */
function revokeEditMomentPreviewUrls() {
  if (!editMomentPreviewUrls.length) return;
  editMomentPreviewUrls.forEach(u => {
    try { URL.revokeObjectURL(u); } catch (_e) {}
  });
  editMomentPreviewUrls = [];
}

function startEditMoment(dbId) {
  if (!isAuthorAuthenticated || !dbId) return;
  const post = liveMomentsPosts.find(p => String(p.dbId) === String(dbId));
  if (!post) return;

  editingMomentId = String(post.dbId);
  editMomentDraftText = post.rawContent || '';
  editMomentDraftTag = post.rawTag || '';
  editMomentKeepMedia = Array.isArray(post.images) ? [...post.images] : [];
  editMomentRemovedMedia = [];
  editMomentNewFiles = [];
  editMomentLinkedNoteIds = getPostLinkedNoteIds(post);
  editMomentNotePickerOpen = false;
  editMomentNoteSearch = '';
  editMomentLinkedTrackId = post.linkedTrackId || '';
  editMomentTrackPickerOpen = false;
  editMomentTrackSearch = '';
  editMomentLinkedMentorId = post.linkedMentorId || '';
  editMomentMentorPickerOpen = false;
  editMomentMentorSearch = '';
  editMomentStorage = selectedMomentStorage;
  editMomentGhFolder = selectedMomentGhFolder;
  editMomentVideoCompress = compressMomentVideoDesktop;
  revokeEditMomentPreviewUrls();

  renderChapterContent('moment');
  setTimeout(() => {
    const ta = document.getElementById(`edit-moment-text-${editingMomentId}`);
    if (ta) ta.focus();
    syncButterflyToCloseButton(false);
  }, 60);
}

function cancelEditMoment() {
  editingMomentId = null;
  editMomentDraftText = '';
  editMomentDraftTag = '';
  editMomentKeepMedia = [];
  editMomentRemovedMedia = [];
  editMomentNewFiles = [];
  editMomentLinkedNoteIds = [];
  editMomentNotePickerOpen = false;
  editMomentNoteSearch = '';
  editMomentLinkedTrackId = '';
  editMomentTrackPickerOpen = false;
  editMomentTrackSearch = '';
  editMomentLinkedMentorId = '';
  editMomentMentorPickerOpen = false;
  editMomentMentorSearch = '';
  revokeEditMomentPreviewUrls();
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function removeExistingMediaFromEdit(idx) {
  syncEditMomentDraftInputs();
  const removed = editMomentKeepMedia.splice(idx, 1);
  if (removed[0]) {
    editMomentRemovedMedia.push(removed[0]);
  }
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

async function handleEditMomentFileSelection(event) {
  const files = Array.from(event.target.files || []);
  if (!files.length) return;
  syncEditMomentDraftInputs();
  const remainSlots = Math.max(0, 9 - editMomentKeepMedia.length - editMomentNewFiles.length);
  if (remainSlots > 0) {
    editMomentNewFiles = editMomentNewFiles.concat(files.slice(0, remainSlots));
  }
  event.target.value = '';
  renderChapterContent('moment');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
  if (typeof warnIfUnsupportedHeicFiles === 'function' && editingMomentId) {
    await warnIfUnsupportedHeicFiles(files, (msg, isWarn) => {
      const st = document.getElementById(`edit-moment-status-${editingMomentId}`);
      if (st) {
        st.textContent = msg;
        st.className = `font-mono-code text-[11px] ${isWarn ? 'text-amber-300' : 'text-[#e4d4a7]'}`;
        st.classList.remove('hidden');
      }
    });
  }
}

function removeNewEditMediaFile(idx) {
  syncEditMomentDraftInputs();
  editMomentNewFiles.splice(idx, 1);
  if (editMomentNewFiles.length === 0) {
    renderChapterContent('moment');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  } else {
    renderSelectedEditMedia();
  }
}

function renderSelectedEditMedia() {
  if (!editingMomentId) return;
  const previewEl = document.getElementById(`edit-moment-new-preview-${editingMomentId}`);
  revokeEditMomentPreviewUrls();
  if (!previewEl) return;

  if (editMomentNewFiles.length === 0) {
    previewEl.innerHTML = '';
    previewEl.classList.add('hidden');
    previewEl.classList.remove('flex');
    return;
  }

  previewEl.classList.remove('hidden');
  previewEl.classList.add('flex');
  previewEl.innerHTML = editMomentNewFiles.map((file, idx) => {
    const objUrl = URL.createObjectURL(file);
    editMomentPreviewUrls.push(objUrl);
    const isVid = file.type.startsWith('video/');
    const mediaTag = isVid
      ? `<video src="${objUrl}" class="w-16 h-16 rounded-lg object-cover border border-[#e4d4a7]/40 bg-black"></video>`
      : `<img src="${objUrl}" alt="New attachment" class="w-16 h-16 rounded-lg object-cover border border-[#e4d4a7]/40" />`;

    return `
      <div class="relative">
        ${mediaTag}
        <button
          type="button"
          onclick="removeNewEditMediaFile(${idx})"
          class="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-black/90 border border-white/25 text-[10px] text-white flex items-center justify-center cursor-pointer"
        >✕</button>
      </div>
    `;
  }).join('');
}

async function saveEditedMoment(dbId) {
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated || !dbId) return;

  const textEl = document.getElementById(`edit-moment-text-${dbId}`);
  const tagEl = document.getElementById(`edit-moment-tag-${dbId}`);
  const statusEl = document.getElementById(`edit-moment-status-${dbId}`);
  const saveBtn = document.getElementById(`btn-save-edit-moment-${dbId}`);

  const content = textEl ? textEl.value.trim() : '';
  const tag = resolveCanonicalMomentTagsInput(tagEl ? tagEl.value : '');

  if (!content && editMomentKeepMedia.length === 0 && editMomentNewFiles.length === 0 && editMomentLinkedNoteIds.length === 0 && !editMomentLinkedTrackId && !editMomentLinkedMentorId) {
    if (statusEl) {
      statusEl.textContent = 'Moment cannot be completely empty.';
      statusEl.classList.remove('hidden');
    }
    return;
  }

  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';
  }
  if (statusEl) {
    statusEl.textContent = editMomentNewFiles.length > 0 ? 'Uploading new media...' : 'Saving changes...';
    statusEl.className = 'font-mono-code text-[11px] text-[#e4d4a7]';
    statusEl.classList.remove('hidden');
  }

  try {
    let newlyUploaded = [];
    if (editMomentNewFiles.length > 0) {
      const upRes = await uploadMomentMediaFiles(
        editMomentNewFiles,
        editMomentStorage,
        editMomentGhFolder,
        editMomentVideoCompress,
        (msg) => {
          if (statusEl) statusEl.textContent = msg;
        }
      );
      newlyUploaded = upRes.uploadedUrls;
    }

    const finalUrls = [...editMomentKeepMedia, ...newlyUploaded];
    const hasVideo = finalUrls.some(u => isVideoMediaUrl(u));
    const updatePayload = {
      content,
      location: tag,
      media_urls: finalUrls,
      media_type: hasVideo ? 'video' : 'image'
    };
    const origPost = liveMomentsPosts.find(p => String(p.dbId) === String(dbId));
    const origNoteIds = origPost ? getPostLinkedNoteIds(origPost) : [];
    const serializedEditNotes = serializeLinkedNoteIds(editMomentLinkedNoteIds);
    if (serializedEditNotes || origNoteIds.length > 0) {
      updatePayload.linked_note_id = serializedEditNotes;
    }
    if (editMomentLinkedTrackId || (origPost && origPost.linkedTrackId)) {
      updatePayload.linked_track_id = editMomentLinkedTrackId || null;
    }
    if (editMomentLinkedMentorId || (origPost && origPost.linkedMentorId)) {
      updatePayload.linked_mentor_id = editMomentLinkedMentorId || null;
    }

    const { error } = await client.from('moments').update(updatePayload).eq('id', dbId);
    if (error) throw error;

    const toDelete = [...editMomentRemovedMedia];
    editingMomentId = null;
    editMomentKeepMedia = [];
    editMomentRemovedMedia = [];
    editMomentNewFiles = [];
    editMomentLinkedNoteIds = [];
    editMomentNotePickerOpen = false;
    editMomentLinkedTrackId = '';
    editMomentTrackPickerOpen = false;
    editMomentTrackSearch = '';
    editMomentLinkedMentorId = '';
    editMomentMentorPickerOpen = false;
    editMomentMentorSearch = '';
    revokeEditMomentPreviewUrls();

    cleanupMomentRemoteMedia(toDelete);
    await fetchLiveMoments();
    renderChapterContent('moment');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = `Save failed: ${formatSupabaseMomentMutationError(err)}`;
      statusEl.className = 'font-mono-code text-[11px] text-rose-400';
      statusEl.classList.remove('hidden');
    }
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save ↵';
    }
  }
}

async function togglePinMoment(dbId, btnEl) {
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated || !dbId) return;
  const targetPost = liveMomentsPosts.find(p => String(p.dbId) === String(dbId));
  if (!targetPost) return;

  const nextPinned = !targetPost.isPinned;
  const nextPinnedAt = nextPinned ? new Date().toISOString() : null;
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = nextPinned ? 'Pinning...' : 'Unpinning...';
  }

  try {
    const { error } = await client
      .from('moments')
      .update({ is_pinned: nextPinned, pinned_at: nextPinnedAt })
      .eq('id', dbId);

    if (error) throw error;
    await fetchLiveMoments();
    renderChapterContent('moment');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  } catch (err) {
    const statusEl = document.getElementById('composer-status');
    if (statusEl) {
      statusEl.textContent = `Pin failed: ${formatSupabaseMomentMutationError(err)}`;
      statusEl.className = 'font-mono-code text-[11px] text-rose-400';
      statusEl.classList.remove('hidden');
    }
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = targetPost.isPinned ? 'Unpin' : 'Pin';
    }
  }
}

async function toggleHideMoment(dbId, btnEl) {
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated || !dbId) return;
  const targetPost = liveMomentsPosts.find(p => String(p.dbId) === String(dbId));
  if (!targetPost) return;

  const nextHidden = !Boolean(targetPost.isHidden);
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = nextHidden ? 'Hiding...' : 'Showing...';
  }

  try {
    const { error } = await client
      .from('moments')
      .update({ is_hidden: nextHidden })
      .eq('id', dbId);

    if (error) throw error;
    await fetchLiveMoments();
    if (typeof fetchProfileHeatmapMomentsIndex === 'function') {
      fetchProfileHeatmapMomentsIndex(true);
    }
    if (activeMomentHiddenOnly && !liveMomentsPosts.some(p => p.isHidden)) {
      activeMomentHiddenOnly = false;
    }
    renderChapterContent('moment');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  } catch (err) {
    const statusEl = document.getElementById('composer-status');
    if (statusEl) {
      statusEl.textContent = `Visibility update failed: ${formatSupabaseMomentMutationError(err)}`;
      statusEl.className = 'font-mono-code text-[11px] text-rose-400';
      statusEl.classList.remove('hidden');
    }
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = targetPost.isHidden ? '👁 Unhide (Public)' : '🔒 Hide (Only Me)';
    }
  }
}

async function distillMomentToNote(dbId) {
  if (!isAuthorAuthenticated || !dbId) return;
  document.querySelectorAll('.js-moment-card-menu').forEach(el => el.classList.add('hidden'));
  const post = getAllMomentsPosts().find(p => String(p.dbId) === String(dbId));
  if (!post) return;
  try {
    if (typeof ensureBookModulesLoaded === 'function') {
      await ensureBookModulesLoaded('work');
    }
    if (typeof wsCreateNoteFromMoment === 'function') {
      const created = wsCreateNoteFromMoment(post);
      if (created && typeof switchChapterDirectly === 'function') {
        await switchChapterDirectly('work');
      }
    }
  } catch (err) {
    console.error('Distill moment to note failed:', err);
  }
}

async function movePinnedMomentOrder(dbId, delta, btnEl) {
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated || !dbId) return;
  const pinned = getAllMomentsPosts().filter(p => p.isPinned && p.dbId);
  const idx = pinned.findIndex(p => String(p.dbId) === String(dbId));
  const targetIdx = idx + delta;
  if (idx < 0 || targetIdx < 0 || targetIdx >= pinned.length) return;

  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = 'Reordering...';
  }

  // Reorder locally and write strictly descending pinned_at timestamps so order is deterministic
  const reordered = pinned.slice();
  const [moved] = reordered.splice(idx, 1);
  reordered.splice(targetIdx, 0, moved);
  const baseMs = Date.now();

  try {
    await Promise.all(reordered.map((post, i) => {
      const nextPinnedAt = new Date(baseMs - i * 1000).toISOString();
      return client
        .from('moments')
        .update({ pinned_at: nextPinnedAt })
        .eq('id', post.dbId)
        .then(({ error }) => {
          if (error) throw error;
        });
    }));
    await fetchLiveMoments();
    renderChapterContent('moment');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  } catch (err) {
    const statusEl = document.getElementById('composer-status');
    if (statusEl) {
      statusEl.textContent = `Reorder failed: ${formatSupabaseMomentMutationError(err)}`;
      statusEl.className = 'font-mono-code text-[11px] text-rose-400';
      statusEl.classList.remove('hidden');
    }
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = delta < 0 ? '↑ Move Pin Up' : '↓ Move Pin Down';
    }
  }
}

async function deleteLiveMoment(dbId, btnEl) {
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated || !dbId) return;

  if (btnEl.dataset.confirm !== 'true') {
    btnEl.dataset.confirm = 'true';
    btnEl.textContent = 'Confirm delete?';
    btnEl.classList.add('text-rose-400');
    setTimeout(() => {
      if (btnEl && btnEl.dataset.confirm === 'true') {
        btnEl.dataset.confirm = 'false';
        btnEl.textContent = 'Delete';
        btnEl.classList.remove('text-rose-400');
      }
    }, 3000);
    return;
  }

  const targetPost = liveMomentsPosts.find(p => String(p.dbId) === String(dbId));
  const mediaUrlsToClean = targetPost && Array.isArray(targetPost.images) ? [...targetPost.images] : [];

  btnEl.textContent = 'Deleting...';
  const { error } = await client.from('moments').delete().eq('id', dbId);
  if (!error) {
    if (String(editingMomentId) === String(dbId)) {
      editingMomentId = null;
    }
    if (String(activeMomentDetailId) === String(dbId)) {
      activeMomentDetailId = null;
      pendingMomentFlipSnapshot = null;
      expandedMomentNotesSet.clear();
      try {
        if (window.location.hash && window.location.hash.startsWith('#moment/')) {
          history.replaceState(null, '', '#moment');
        }
      } catch (_e) {}
    }
    cleanupMomentRemoteMedia(mediaUrlsToClean);
    await fetchLiveMoments();
    renderChapterContent('moment');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
}

/* ========================================================================
   VISITOR COMMENTS (MAX 8 PER MOMENT) & AUTHOR MODERATION WORKFLOW
   ======================================================================== */
async function fetchMomentCommentsForKeys(targetKeys = null) {
  hasFetchedMomentComments = true;
  const allLoadedKeys = liveMomentsPosts.map(p => String(p.dbId)).filter(Boolean);
  const keys = Array.isArray(targetKeys) ? targetKeys.map(String).filter(Boolean) : allLoadedKeys;
  if (keys.length === 0 && !isAuthorAuthenticated) return;

  try {
    let accessToken = '';
    const client = ensureSupabaseClient();
    if (isAuthorAuthenticated && client) {
      const { data: sData } = await client.auth.getSession();
      accessToken = (sData && sData.session) ? sData.session.access_token : '';
    }

    const reqs = [];
    for (let i = 0; i < keys.length; i += 50) {
      const slice = keys.slice(i, i + 50);
      const inExpr = slice.map(k => `"${k.replace(/"/g, '')}"`).join(',');
      reqs.push(
        fetchSupabaseRestFast(
          `moment_comments?select=*&moment_key=in.(${encodeURIComponent(inExpr)})&order=created_at.asc`,
          accessToken
        )
      );
    }
    if (isAuthorAuthenticated) {
      reqs.push(
        fetchSupabaseRestFast('moment_comments?select=*&status=eq.pending&order=created_at.asc', accessToken)
      );
    }

    const results = await Promise.allSettled(reqs);
    const mergedRows = [];
    const seenCommentIds = new Set();
    for (const res of results) {
      if (res.status !== 'fulfilled' || !Array.isArray(res.value)) continue;
      for (const row of res.value) {
        const cid = row && row.id ? String(row.id) : `${row.moment_key}-${row.created_at}-${row.content}`;
        if (seenCommentIds.has(cid)) continue;
        seenCommentIds.add(cid);
        mergedRows.push(row);
      }
    }

    const nextMap = Array.isArray(targetKeys) ? { ...momentCommentsMap } : {};
    for (const key of keys) {
      nextMap[key] = [];
    }
    for (const row of mergedRows) {
      const key = String(row.moment_key || '');
      if (!key) continue;
      if (!nextMap[key]) nextMap[key] = [];
      if (!nextMap[key].some(c => String(c.id || '') === String(row.id || ''))) {
        nextMap[key].push(row);
      }
    }
    momentCommentsMap = nextMap;
    try {
      if (!isAuthorAuthenticated) {
        localStorage.setItem(COMMENTS_CACHE_KEY, JSON.stringify(nextMap));
      }
    } catch (_e) {}

    refreshMomentsViewSafely();
  } catch (err) {
    console.warn('Moment comments sync skipped:', err);
  }
}

async function fetchMomentComments() {
  return fetchMomentCommentsForKeys(null);
}

function toggleCommentDrawer(momentKey) {
  const drawer = document.getElementById(`comment-drawer-${momentKey}`);
  if (!drawer) return;
  drawer.classList.toggle('hidden');
  if (!drawer.classList.contains('hidden')) {
    const input = document.getElementById(`comment-input-${momentKey}`);
    if (input) input.focus();
  }
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

async function submitVisitorComment(momentKey) {
  const existingApproved = (momentCommentsMap[momentKey] || []).filter(c => c.status === 'approved');
  const statusEl = document.getElementById(`comment-status-${momentKey}`);
  const nameInput = document.getElementById(`comment-name-${momentKey}`);
  const textInput = document.getElementById(`comment-input-${momentKey}`);
  const submitBtn = document.getElementById(`btn-submit-comment-${momentKey}`);

  if (!textInput || !statusEl) return;

  if (existingApproved.length >= 8) {
    statusEl.textContent = 'This moment has reached the maximum of 8 comments.';
    statusEl.className = 'font-mono-code text-[11px] text-amber-300';
    statusEl.classList.remove('hidden');
    return;
  }

  const content = textInput.value.trim();
  const authorName = (nameInput && nameInput.value.trim()) ? nameInput.value.trim() : 'Guest';

  if (!content) {
    statusEl.textContent = 'Please write a short comment first.';
    statusEl.className = 'font-mono-code text-[11px] text-amber-300';
    statusEl.classList.remove('hidden');
    return;
  }

  if (submitBtn) {
    if (submitBtn.disabled) return;
    submitBtn.disabled = true;
    submitBtn.textContent = 'SENDING...';
  }
  statusEl.textContent = 'Sending comment...';
  statusEl.className = 'font-mono-code text-[11px] text-[#e4d4a7]';
  statusEl.classList.remove('hidden');

  try {
    let accessToken = '';
    const client = ensureSupabaseClient();
    if (isAuthorAuthenticated && client) {
      const { data: sData } = await client.auth.getSession().catch(() => ({ data: null }));
      accessToken = (sData && sData.session) ? sData.session.access_token : '';
    }

    await postSupabaseRestFast('moment_comments', [{
      moment_key: momentKey,
      author_name: authorName,
      content,
      status: 'pending'
    }], accessToken);

    textInput.value = '';
    statusEl.textContent = '✓ Submitted! Your comment will appear once Rudy approves it.';
    statusEl.className = 'font-mono-code text-[11px] text-emerald-400';
    statusEl.classList.remove('hidden');

    if (isAuthorAuthenticated) {
      await fetchMomentComments();
    }
  } catch (err) {
    statusEl.textContent = 'Could not submit comment (limit of 8 reached or network busy).';
    statusEl.className = 'font-mono-code text-[11px] text-rose-400';
    statusEl.classList.remove('hidden');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'SEND ↵';
    }
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
}

async function approvePendingComment(commentId, momentKey) {
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated || !commentId) return;

  const approvedCount = (momentCommentsMap[momentKey] || []).filter(c => c.status === 'approved').length;
  if (approvedCount >= 8) {
    const statusEl = document.getElementById('composer-status');
    if (statusEl) {
      statusEl.textContent = 'Max 8 approved comments reached for this Moment. Remove one first to approve another.';
      statusEl.className = 'font-mono-code text-[11px] text-amber-300';
      statusEl.classList.remove('hidden');
    }
    return;
  }

  const { error } = await client
    .from('moment_comments')
    .update({ status: 'approved' })
    .eq('id', commentId);

  if (!error) {
    await fetchMomentComments();
  }
}

async function runMomentsLegacyMediaBackfill(onProgress) {
  const report = (msg) => { if (typeof onProgress === 'function') onProgress(msg); };
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated) {
    throw new Error('Admin login required.');
  }

  report('Scanning all Moments rows...');
  const { data: rows, error } = await client
    .from('moments')
    .select('id,media_urls,media_type,created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;

  const list = Array.isArray(rows) ? rows : [];
  let fixedVideos = 0;
  let fixedImages = 0;
  let savedBytes = 0;

  for (let rIdx = 0; rIdx < list.length; rIdx++) {
    const row = list[rIdx];
    const origList = Array.isArray(row && row.media_urls) ? row.media_urls : [];
    if (origList.length === 0) continue;

    report(`Checking post ${rIdx + 1}/${list.length} (${fixedVideos} posters, ${fixedImages} WebP)...`);
    let rowChanged = false;
    const nextList = [];
    const retiredUrls = [];

    for (let mIdx = 0; mIdx < origList.length; mIdx++) {
      const rawUrl = origList[mIdx];
      if (!rawUrl || typeof rawUrl !== 'string') continue;

      if (isVideoMediaUrl(rawUrl, row.media_type)) {
        const parsed = typeof parseVideoUrlAndPoster === 'function'
          ? parseVideoUrlAndPoster(rawUrl)
          : { cleanUrl: rawUrl, posterUrl: '' };
        if (!parsed.posterUrl && typeof extractVideoPosterFile === 'function') {
          try {
            report(`Generating video poster (${rIdx + 1}/${list.length})...`);
            const vidRes = await fetch(parsed.cleanUrl, { mode: 'cors' });
            if (vidRes.ok) {
              const vidBlob = await vidRes.blob();
              const vidFile = new File([vidBlob], 'legacy-video.mp4', { type: vidBlob.type || 'video/mp4' });
              const posterFile = await extractVideoPosterFile(vidFile, 960);
              if (posterFile) {
                const up = await uploadSingleFileToGitHub(posterFile, 'moments');
                if (up && up.url) {
                  nextList.push(`${parsed.cleanUrl}#poster=${encodeURIComponent(up.url)}`);
                  fixedVideos += 1;
                  rowChanged = true;
                  continue;
                }
              }
            }
          } catch (_vidErr) {}
        }
        nextList.push(rawUrl);
        continue;
      }

      // Non-WebP / oversized photo check
      const cleanPathOnly = rawUrl.split(/[?#]/)[0].toLowerCase();
      const isAlreadyWebpOrGif = cleanPathOnly.endsWith('.webp') || cleanPathOnly.endsWith('.gif');
      if (!isAlreadyWebpOrGif && typeof compressImageFileForSpeed === 'function') {
        try {
          const imgRes = await fetch(rawUrl, { mode: 'cors' });
          if (imgRes.ok) {
            const imgBlob = await imgRes.blob();
            if (imgBlob.size > 220 * 1024) {
              report(`Compressing photo ${rIdx + 1}/${list.length} (${(imgBlob.size / 1048576).toFixed(1)} MB)...`);
              const rawExt = (cleanPathOnly.split('.').pop() || 'jpg').slice(0, 6);
              const rawFile = new File([imgBlob], `moment.${rawExt}`, { type: imgBlob.type || 'image/jpeg' });
              const compressed = await compressImageFileForSpeed(rawFile, 1600, 0.84);
              if (compressed && compressed.size < imgBlob.size * 0.88) {
                const upImg = await uploadSingleFileToGitHub(compressed, 'moments');
                if (upImg && upImg.url) {
                  nextList.push(upImg.url);
                  retiredUrls.push(rawUrl);
                  fixedImages += 1;
                  savedBytes += Math.max(0, imgBlob.size - compressed.size);
                  rowChanged = true;
                  continue;
                }
              }
            }
          }
        } catch (_imgErr) {}
      }
      nextList.push(rawUrl);
    }

    if (rowChanged) {
      const { error: upErr } = await client
        .from('moments')
        .update({ media_urls: nextList })
        .eq('id', row.id);
      if (!upErr && retiredUrls.length > 0 && typeof cleanupMomentRemoteMedia === 'function') {
        cleanupMomentRemoteMedia(retiredUrls);
      }
    }
  }

  const savedMb = (savedBytes / 1048576).toFixed(1);
  report(`Done! Added ${fixedVideos} video posters, compressed ${fixedImages} images (-${savedMb} MB).`);
  if (fixedVideos > 0 || fixedImages > 0) {
    await fetchLiveMoments(true);
    if (typeof fetchProfileHeatmapMomentsIndex === 'function') {
      fetchProfileHeatmapMomentsIndex(true);
    }
  }
}

async function deleteMomentComment(commentId) {
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated || !commentId) return;

  const { error } = await client
    .from('moment_comments')
    .delete()
    .eq('id', commentId);

  if (!error) {
    await fetchMomentComments();
  }
}

async function runMomentsLegacyMediaBackfill(onProgress) {
  const report = (msg) => { if (typeof onProgress === 'function') onProgress(msg); };
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated) {
    throw new Error('Admin login required.');
  }

  report('Scanning all Moments rows...');
  const { data: rows, error } = await client
    .from('moments')
    .select('id,media_urls,media_type,created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;

  const list = Array.isArray(rows) ? rows : [];
  let fixedVideos = 0;
  let fixedImages = 0;
  let savedBytes = 0;

  for (let rIdx = 0; rIdx < list.length; rIdx++) {
    const row = list[rIdx];
    const origList = Array.isArray(row && row.media_urls) ? row.media_urls : [];
    if (origList.length === 0) continue;

    report(`Checking post ${rIdx + 1}/${list.length} (${fixedVideos} posters, ${fixedImages} WebP)...`);
    let rowChanged = false;
    const nextList = [];
    const retiredUrls = [];

    for (let mIdx = 0; mIdx < origList.length; mIdx++) {
      const rawUrl = origList[mIdx];
      if (!rawUrl || typeof rawUrl !== 'string') continue;

      if (isVideoMediaUrl(rawUrl, row.media_type)) {
        const parsed = typeof parseVideoUrlAndPoster === 'function'
          ? parseVideoUrlAndPoster(rawUrl)
          : { cleanUrl: rawUrl, posterUrl: '' };
        if (!parsed.posterUrl && typeof extractVideoPosterFile === 'function') {
          try {
            report(`Generating video poster (${rIdx + 1}/${list.length})...`);
            const vidRes = await fetch(parsed.cleanUrl, { mode: 'cors' });
            if (vidRes.ok) {
              const vidBlob = await vidRes.blob();
              const vidFile = new File([vidBlob], 'legacy-video.mp4', { type: vidBlob.type || 'video/mp4' });
              const posterFile = await extractVideoPosterFile(vidFile, 960);
              if (posterFile) {
                const up = await uploadSingleFileToGitHub(posterFile, 'moments');
                if (up && up.url) {
                  nextList.push(`${parsed.cleanUrl}#poster=${encodeURIComponent(up.url)}`);
                  fixedVideos += 1;
                  rowChanged = true;
                  continue;
                }
              }
            }
          } catch (_vidErr) {}
        }
        nextList.push(rawUrl);
        continue;
      }

      // Non-WebP / oversized photo check
      const cleanPathOnly = rawUrl.split(/[?#]/)[0].toLowerCase();
      const isAlreadyWebpOrGif = cleanPathOnly.endsWith('.webp') || cleanPathOnly.endsWith('.gif');
      if (!isAlreadyWebpOrGif && typeof compressImageFileForSpeed === 'function') {
        try {
          const imgRes = await fetch(rawUrl, { mode: 'cors' });
          if (imgRes.ok) {
            const imgBlob = await imgRes.blob();
            if (imgBlob.size > 220 * 1024) {
              report(`Compressing photo ${rIdx + 1}/${list.length} (${(imgBlob.size / 1048576).toFixed(1)} MB)...`);
              const rawExt = (cleanPathOnly.split('.').pop() || 'jpg').slice(0, 6);
              const rawFile = new File([imgBlob], `moment.${rawExt}`, { type: imgBlob.type || 'image/jpeg' });
              const compressed = await compressImageFileForSpeed(rawFile, 1600, 0.84);
              if (compressed && compressed.size < imgBlob.size * 0.88) {
                const upImg = await uploadSingleFileToGitHub(compressed, 'moments');
                if (upImg && upImg.url) {
                  nextList.push(upImg.url);
                  retiredUrls.push(rawUrl);
                  fixedImages += 1;
                  savedBytes += Math.max(0, imgBlob.size - compressed.size);
                  rowChanged = true;
                  continue;
                }
              }
            }
          }
        } catch (_imgErr) {}
      }
      nextList.push(rawUrl);
    }

    if (rowChanged) {
      const { error: upErr } = await client
        .from('moments')
        .update({ media_urls: nextList })
        .eq('id', row.id);
      if (!upErr && retiredUrls.length > 0 && typeof cleanupMomentRemoteMedia === 'function') {
        cleanupMomentRemoteMedia(retiredUrls);
      }
    }
  }

  const savedMb = (savedBytes / 1048576).toFixed(1);
  report(`Done! Added ${fixedVideos} video posters, compressed ${fixedImages} images (-${savedMb} MB).`);
  if (fixedVideos > 0 || fixedImages > 0) {
    await fetchLiveMoments(true);
    if (typeof fetchProfileHeatmapMomentsIndex === 'function') {
      fetchProfileHeatmapMomentsIndex(true);
    }
  }
}
