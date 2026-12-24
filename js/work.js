/* ========================================================================
   WORK & STUDY — OBSIDIAN MARKDOWN WORKSPACE & BUTTERFLY GRAPH ENGINE
   ======================================================================== */
const WS_VAULT_STORAGE_KEY = 'rudy_obsidian_vault_v2';
const WS_UI_PREFS_KEY = 'rudy_obsidian_ui_v1';
const WS_THEME_STORAGE_KEY = 'rudy_ws_theme_v1';

function wsCanEditVault() {
  return typeof isAuthorAuthenticated !== 'undefined' && !!isAuthorAuthenticated;
}

function wsIsWorkspaceVisible() {
  return typeof currentView !== 'undefined' && currentView === 'chapter' && typeof activeBookId !== 'undefined' && activeBookId === 'work';
}

function wsGetThemeMode() {
  if (!wsCanEditVault() || wsViewSurface === 'cabinet') {
    return (typeof getSiteTheme === 'function' && getSiteTheme() === 'light') ? 'light' : 'dark';
  }
  try {
    const saved = localStorage.getItem(WS_THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch (_e) {}
  return (typeof getSiteTheme === 'function' && getSiteTheme() === 'light') ? 'light' : 'dark';
}

function wsSyncThemeOnShell() {
  const root = document.getElementById('ws-obsidian-root');
  if (root) {
    root.setAttribute('data-ws-theme', wsGetThemeMode());
  }
}

function wsSetThemeMode(mode) {
  const clean = mode === 'light' ? 'light' : 'dark';
  try {
    localStorage.setItem(WS_THEME_STORAGE_KEY, clean);
  } catch (_e) {}
  wsRenderWorkspace();
}

let wsVault = null;
let wsHasFetchedCloudVault = false;
let wsLocalSaveTimer = null;
let wsCloudSyncTimer = null;
let wsVaultDirtyForCloud = false;
let wsPendingDeepLinkNoteId = null;
let wsCloudSyncState = ''; // '' | 'SAVING...' | 'SYNCED' | 'LOCAL ONLY'
let wsRenameTarget = null; // { type: 'note'|'folder', id }
let wsNewFolderDraft = false;
let wsContextTarget = null; // { type: 'note'|'folder', id }
let wsMoveNoteId = null;
let wsWikilinkState = { open: false, startIdx: -1, query: '', activeIndex: 0, candidates: [] };
let wsDragItem = null; // { type: 'note'|'folder', id }
let wsReorderMode = false;
let wsEmbedInsertType = null; // null | 'image' | 'video' | 'audio' | 'web'
let wsIsFullscreen = false;
let wsMobileSidebarInitialized = false;
let wsMediaStorageTarget = 'github'; // 'r2' | 'github'
let wsMediaGhFolder = 'work-media';
let wsGhFolders = ['work-media', 'moments', 'work-vault'];
let wsHasLoadedGhFolders = false;

// Graph View & Butterfly Swarm State
let wsGraphOpen = false;
let wsGraphAnimFrame = null;
let wsSwarmAnimFrame = null;
let wsGraphNodes = [];
let wsGraphEdges = [];
let wsGraphCam = { x: 0, y: 0, scale: 1 };
let wsGraphHoverId = null;
let wsGraphSelectedId = null;
let wsGraphDragNode = null;
let wsGraphPanning = false;
let wsGraphPanStart = { x: 0, y: 0, camX: 0, camY: 0 };
let wsGraphLinkMode = false;
let wsGraphLinkSourceId = null;
let wsGraphMovedDuringDrag = false;
let wsGraphEventsBound = false;
let wsGraphActiveTopic = null;
let wsGraphTopics = [];
let wsGlobalEventsBound = false;
let wsMobileMoreOpen = false;

// Zettelkasten Smoked-Glass Slip-Box Reader State (default landing view for both visitors & admin)
let wsViewSurface = 'cabinet'; // 'cabinet' | 'obsidian'
let zkOpenDrawerId = null; // null (auto-select first drawer) | '__all__' | '__starred__' | '__inbox__' | 'tag:#xxx' | folder.id
let zkActiveCardId = null; // null | note.id
let zkPeekedCardId = null; // currently focused card ID in the iOS Glass Wheel
let zkSearchQuery = '';
let zkDrawerAnimateIn = false;
let zkDrawerMenuOpen = false;
let zkTagIndexOpen = false;
let zkOutlineOpen = false;
let zkThoughtTrail = []; // array of note IDs visited in this session
let zkScrollListenerBound = false;
let zkScrollRafPending = false;
let zkMomentRefFetchStarted = false;

// iOS Glass Focus Wheel State & Hand-Cranked Music / Haptic Engine
const ZK_WHEEL_SOUND_KEY = 'rudy_zk_wheel_sound_v1';
const ZK_WHEEL_AUDIO_PREF_KEY = 'rudy_zk_wheel_audio_pref_v2';
const ZK_BUILTIN_MELODIES = [
  {
    id: 'canon-d',
    name: 'Canon in D',
    notes: [
      // Theme A: iconic descending melody + exact Pachelbel D-A-Bm-F#m-G-D-G-A harmony
      'F#5+A3+D3', 'E5+C#4+A2', 'D5+F#3+B2', 'C#5+A3+F#2',
      'B4+D3+G2', 'A4+F#3+D2', 'B4+D3+G2', 'C#5+E3+A2',
      // Theme B: singing continuation
      'D5+F#4+D3', 'C#5+E4+A2', 'B4+D4+B2', 'A4+C#4+F#2',
      'G4+B3+G2', 'F#4+A3+D2', 'G4+B3+G2', 'E4+C#4+A2',
      // Variation 1: authentic Pachelbel quarter-note motif (2 notes per chord)
      'D4+F#3+D3', 'F#4', 'A4+E3+A2', 'G4',
      'F#4+D3+B2', 'D4', 'F#4+C#3+F#2', 'E4',
      'D4+B2+G2', 'B3', 'D4+A2+D2', 'A4',
      'G4+D3+G2', 'B4', 'A4+E3+A2', 'G4',
      // Variation 2: sparkling upper canon arpeggio (2 notes per chord)
      'F#5+A3+D3', 'D5', 'E5+C#4+A2', 'C#5',
      'D5+F#3+B2', 'B4', 'C#5+A3+F#2', 'A4',
      'B4+D3+G2', 'D5', 'A4+F#3+D2', 'D5',
      'B4+D3+G2', 'G5', 'E5+C#4+A2', 'A5'
    ].join(' '),
    builtin: true
  }
];
let zkPreviewTimers = [];
let zkWheelSoundEnabled = (() => {
  try { return localStorage.getItem(ZK_WHEEL_SOUND_KEY) !== '0'; } catch (_e) { return true; }
})();
let zkSoundMenuOpen = false;
let zkSoundMenuDocBound = false;
let zkMelodyAddOpen = false;
let zkMelodyNoteIdx = 0;
let zkMelodyDraft = { name: '', notes: '', status: '' };
let zkSoundSaveState = '';
let zkWheelPos = 0;
let zkWheelTarget = 0;
let zkWheelLastDetentIdx = -1;
let zkWheelRafId = null;
let zkWheelAudioCtx = null;
let zkWheelLastTickAt = 0;
let zkWheelDeltaAccum = 0;
let zkWheelStepLockUntil = 0;
let zkWheelTotalCount = 0;
let zkWheelDragState = null;
let zkWheelSuppressClickUntil = 0;

/* ========================================================================
   MANUAL LUHMANN BRANCHING ID HELPERS (e.g., 12/1 -> 12/1a -> 12/1a1)
   ======================================================================== */
function zkNormalizeZettelId(raw) {
  return String(raw || '').trim().replace(/\s+/g, '');
}

function zkParseLuhmannTokens(idStr) {
  const clean = zkNormalizeZettelId(idStr);
  if (!clean) return [];
  const rawParts = clean.split(/[\/.\-_]+/).filter(Boolean);
  const tokens = [];
  for (const part of rawParts) {
    const segs = part.match(/\d+|[A-Za-z]+/g) || [];
    for (const seg of segs) {
      if (/^\d+$/.test(seg)) {
        tokens.push({ isNum: true, num: parseInt(seg, 10), str: seg });
      } else {
        tokens.push({ isNum: false, num: 0, str: seg.toLowerCase() });
      }
    }
  }
  return tokens;
}

function zkCompareLuhmannIds(idA, idB) {
  const cleanA = zkNormalizeZettelId(idA);
  const cleanB = zkNormalizeZettelId(idB);
  if (!cleanA && !cleanB) return 0;
  if (!cleanA) return 1;
  if (!cleanB) return -1;
  const tokA = zkParseLuhmannTokens(cleanA);
  const tokB = zkParseLuhmannTokens(cleanB);
  const maxLen = Math.max(tokA.length, tokB.length);
  for (let i = 0; i < maxLen; i++) {
    if (i >= tokA.length) return -1;
    if (i >= tokB.length) return 1;
    const a = tokA[i];
    const b = tokB[i];
    if (a.isNum && b.isNum) {
      if (a.num !== b.num) return a.num - b.num;
    } else if (a.isNum !== b.isNum) {
      return a.isNum ? -1 : 1;
    } else {
      const cmp = a.str.localeCompare(b.str);
      if (cmp !== 0) return cmp;
    }
  }
  return cleanA.localeCompare(cleanB);
}

function zkGetParentZettelId(idStr) {
  const clean = zkNormalizeZettelId(idStr);
  if (!clean) return '';
  // Strip trailing letter run OR trailing digit run (handling separators like '/')
  const m = clean.match(/^(.*?)([\/.\-_]?)(\d+|[A-Za-z]+)$/);
  if (!m) return '';
  return m[1] || '';
}

function zkGetAncestorChain(note, allNotes) {
  const startId = zkNormalizeZettelId(note && note.zettelId);
  if (!startId) return [];
  const byId = new Map();
  for (const n of (allNotes || [])) {
    const zid = zkNormalizeZettelId(n.zettelId);
    if (zid && !byId.has(zid.toLowerCase())) {
      byId.set(zid.toLowerCase(), n);
    }
  }
  const chain = [];
  let cursor = zkGetParentZettelId(startId);
  let guard = 0;
  while (cursor && guard < 12) {
    const found = byId.get(cursor.toLowerCase());
    if (found) {
      chain.unshift(found);
    }
    const nextParent = zkGetParentZettelId(cursor);
    if (nextParent === cursor) break;
    cursor = nextParent;
    guard += 1;
  }
  return chain;
}

function zkGetBranchDepth(note, poolNotes) {
  return Math.min(4, zkGetAncestorChain(note, poolNotes).length);
}

function zkGetDirectChildren(note, allNotes) {
  const parentId = zkNormalizeZettelId(note && note.zettelId).toLowerCase();
  if (!parentId) return [];
  return (allNotes || [])
    .filter(n => n.id !== note.id && zkGetParentZettelId(n.zettelId).toLowerCase() === parentId)
    .sort((a, b) => zkCompareLuhmannIds(a.zettelId, b.zettelId));
}

function zkComputeNextBranchId(parentIdRaw, allNotes) {
  const parentId = zkNormalizeZettelId(parentIdRaw);
  const existingSet = new Set(
    (allNotes || [])
      .map(n => zkNormalizeZettelId(n.zettelId).toLowerCase())
      .filter(Boolean)
  );
  if (!parentId) {
    let topNum = 1;
    while (existingSet.has(String(topNum))) topNum += 1;
    return String(topNum);
  }
  const endsWithDigit = /\d$/.test(parentId);
  if (endsWithDigit) {
    for (let i = 0; i < 26; i++) {
      const candidate = `${parentId}${String.fromCharCode(97 + i)}`;
      if (!existingSet.has(candidate.toLowerCase())) return candidate;
    }
    let k = 1;
    while (existingSet.has(`${parentId}a${k}`.toLowerCase())) k += 1;
    return `${parentId}a${k}`;
  }
  let num = 1;
  while (existingSet.has(`${parentId}${num}`.toLowerCase())) num += 1;
  return `${parentId}${num}`;
}

function zkSortCardsWithLuhmann(notesList) {
  const baseSorted = wsSortNotes(notesList || []);
  return baseSorted.slice().sort((a, b) => {
    const za = zkNormalizeZettelId(a.zettelId);
    const zb = zkNormalizeZettelId(b.zettelId);
    if (za && zb) return zkCompareLuhmannIds(za, zb);
    if (za && !zb) return -1;
    if (!za && zb) return 1;
    return 0;
  });
}

function wsNormalizeZettelType(raw) {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'hub' || v === 'literature' || v === 'permanent') return v;
  return 'permanent';
}

function wsIsFolderHidden(folderId, vault = wsLoadVault()) {
  if (!folderId || !vault || !Array.isArray(vault.folders)) return false;
  const folder = vault.folders.find(f => String(f.id) === String(folderId));
  return Boolean(folder && folder.hidden);
}

function wsIsNoteHidden(note, vault = wsLoadVault()) {
  if (!note) return false;
  return Boolean(note.hidden || note.isDraft || (note.folderId && wsIsFolderHidden(note.folderId, vault)));
}

function wsCanViewNote(note, canEdit = wsCanEditVault()) {
  if (!note) return false;
  return Boolean(canEdit || !wsIsNoteHidden(note));
}

function wsGetVisibleNotes(vault, canEdit = wsCanEditVault()) {
  const list = vault && Array.isArray(vault.notes) ? vault.notes : [];
  return canEdit ? list : list.filter(n => !wsIsNoteHidden(n, vault));
}

function wsFormatSourceHtml(rawSource) {
  const src = String(rawSource || '').trim();
  if (!src) return '';
  const isUrl = /^https?:\/\/\S+$/i.test(src);
  const safeText = escapeHtmlSafely(src);
  if (isUrl) {
    return `<a href="${wsEscapeAttr(src)}" target="_blank" rel="noopener noreferrer" class="zk-reader-source-link">${safeText} ↗</a>`;
  }
  return `<span class="zk-reader-source-text">${safeText}</span>`;
}

function wsGetZettelTypeBadgeHtml(note, context = 'wheel') {
  if (!note) return '';
  const parts = [];
  const zType = wsNormalizeZettelType(note.zettelType);
  const selfHidden = Boolean(note.hidden || note.isDraft);
  const folderHidden = Boolean(!selfHidden && note.folderId && wsIsFolderHidden(note.folderId));
  if (selfHidden) {
    parts.push(`<span class="zk-type-badge is-draft ${context === 'reader' ? 'is-reader' : ''}">🔒 Hidden</span>`);
  } else if (folderHidden) {
    parts.push(`<span class="zk-type-badge is-draft ${context === 'reader' ? 'is-reader' : ''}">🔒 Folder</span>`);
  }
  if (zType === 'hub') {
    parts.push(`<span class="zk-type-badge is-hub ${context === 'reader' ? 'is-reader' : ''}">Hub</span>`);
  } else if (zType === 'literature') {
    parts.push(`<span class="zk-type-badge is-literature ${context === 'reader' ? 'is-reader' : ''}">Literature</span>`);
  }
  return parts.join('');
}

function wsUpdateNoteZettelId(noteId, rawVal) {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  const note = vault.notes.find(n => String(n.id) === String(noteId));
  if (!note) return;
  note.zettelId = zkNormalizeZettelId(rawVal);
  note.updatedAt = Date.now();
  wsSaveVault(false);
}

function wsToggleNoteDraft(noteId) {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  const note = vault.notes.find(n => String(n.id) === String(noteId));
  if (!note) return;
  const nextHidden = !Boolean(note.hidden || note.isDraft);
  note.hidden = nextHidden;
  note.isDraft = nextHidden;
  note.updatedAt = Date.now();
  wsSaveVault(true);
  wsRenderWorkspace();
}

const wsToggleNoteHidden = wsToggleNoteDraft;

function wsToggleFolderHidden(folderId) {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  const folder = (vault.folders || []).find(f => String(f.id) === String(folderId));
  if (!folder) return;
  folder.hidden = !Boolean(folder.hidden);
  wsSaveVault(true);
  wsRenderWorkspace();
}

function wsUpdateNoteZettelType(noteId, rawType) {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  const note = vault.notes.find(n => String(n.id) === String(noteId));
  if (!note) return;
  note.zettelType = wsNormalizeZettelType(rawType);
  note.updatedAt = Date.now();
  wsSaveVault(true);
  wsRenderWorkspace();
}

function wsUpdateNoteSource(noteId, rawVal) {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  const note = vault.notes.find(n => String(n.id) === String(noteId));
  if (!note) return;
  note.source = String(rawVal || '').trim().slice(0, 220);
  note.updatedAt = Date.now();
  wsSaveVault(false);
}

function wsCreateNoteFromMoment(momentPost) {
  if (!wsCanEditVault() || !momentPost) return null;
  const vault = wsLoadVault();
  const decodeEnt = (str) => String(str || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
  const rawText = decodeEnt(momentPost.text || '').trim();
  const rawTag = decodeEnt(momentPost.tag || '').trim();
  const firstLine = rawText.split('\n').map(l => l.trim()).find(Boolean) || '';
  const baseTitle = firstLine
    ? firstLine.replace(/[.!?。！？]+$/, '').slice(0, 44).trim()
    : `Moment Note ${momentPost.date || ''}`.trim();
  const newTitle = wsGetUniqueNoteTitle(baseTitle || 'Moment Note');
  const bodyLines = [`# ${newTitle}`, ''];
  if (rawText) bodyLines.push(rawText, '');
  if (rawTag) {
    const hashTag = rawTag.startsWith('#') ? rawTag : `#${rawTag.replace(/\s+/g, '_')}`;
    bodyLines.push(hashTag);
  }
  const newNote = {
    id: `ws-n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    zettelId: '',
    zettelType: 'permanent',
    source: momentPost.date ? `Moment · ${momentPost.date}` : 'Moment',
    hidden: true,
    isDraft: true,
    title: newTitle,
    folderId: null,
    bookmarked: false,
    updatedAt: Date.now(),
    content: bodyLines.join('\n')
  };
  vault.notes.unshift(newNote);
  if (!vault.openTabIds.includes(newNote.id)) {
    vault.openTabIds.push(newNote.id);
  }
  vault.activeNoteId = newNote.id;
  vault.mode = 'edit';
  wsViewSurface = 'obsidian';
  wsSaveVault(true);
  return newNote;
}

function wsCreateBranchSubCard(parentNoteId) {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  const parent = vault.notes.find(n => String(n.id) === String(parentNoteId));
  if (!parent) return;
  if (!zkNormalizeZettelId(parent.zettelId)) {
    parent.zettelId = zkComputeNextBranchId('', vault.notes);
  }
  const nextId = zkComputeNextBranchId(parent.zettelId, vault.notes);
  const newTitle = wsGetUniqueNoteTitle(`Branch ${nextId}`);
  const newNote = {
    id: `ws-n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    zettelId: nextId,
    zettelType: 'permanent',
    source: '',
    hidden: Boolean(parent.hidden || parent.isDraft),
    isDraft: Boolean(parent.hidden || parent.isDraft),
    title: newTitle,
    folderId: parent.folderId || null,
    bookmarked: false,
    updatedAt: Date.now(),
    content: `# ${newTitle}\n\nBranch of [[${parent.title}]].\n\n`
  };
  vault.notes.unshift(newNote);
  if (!vault.openTabIds.includes(newNote.id)) {
    vault.openTabIds.push(newNote.id);
  }
  vault.activeNoteId = newNote.id;
  vault.mode = 'edit';
  wsSaveVault(true);
  wsRenderWorkspace({ resetContentScroll: true });
  setTimeout(() => {
    const ti = document.getElementById('ws-note-title-input');
    if (ti) {
      ti.focus();
      ti.select();
    }
  }, 60);
}

/* ========================================================================
   SURFACE SWITCHING & NAVIGATION
   ======================================================================== */
function wsSwitchToObsidian(noteId = null) {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  const targetId = noteId || zkActiveCardId;
  if (targetId) {
    const target = vault.notes.find(n => String(n.id) === String(targetId));
    if (target) {
      vault.activeNoteId = target.id;
      if (!vault.openTabIds.includes(target.id)) {
        vault.openTabIds.push(target.id);
      }
    }
  }
  wsViewSurface = 'obsidian';
  wsRenderWorkspace({ resetContentScroll: true });
  if (typeof syncRouteHash === 'function') syncRouteHash(false);
  if (typeof updateDocumentTitle === 'function') updateDocumentTitle();
}

function wsSwitchToCabinet() {
  wsFlushPendingSaves(false);
  wsViewSurface = 'cabinet';
  zkDrawerMenuOpen = false;
  wsRenderWorkspace({ resetContentScroll: true });
  if (typeof syncRouteHash === 'function') syncRouteHash(false);
  if (typeof updateDocumentTitle === 'function') updateDocumentTitle();
}

function wsOpenCardFromExternal(noteId) {
  const cleanId = String(noteId || '').trim();
  if (!cleanId) return false;
  if (typeof wsPendingDeepLinkNoteId !== 'undefined') {
    wsPendingDeepLinkNoteId = cleanId;
  }
  const vault = wsLoadVault();
  const target = vault.notes.find(n => String(n.id) === cleanId);
  if (!target || !wsCanViewNote(target)) return false;
  vault.activeNoteId = target.id;
  if (!vault.openTabIds.includes(target.id)) {
    vault.openTabIds.push(target.id);
  }
  zkActiveCardId = target.id;
  zkOpenDrawerId = target.folderId || '__inbox__';
  zkSearchQuery = '';
  zkDrawerMenuOpen = false;
  zkTagIndexOpen = false;
  zkOutlineOpen = false;
  wsViewSurface = 'cabinet';
  zkPushThoughtTrail(target.id);
  wsPendingDeepLinkNoteId = null;
  return true;
}

function zkPushThoughtTrail(noteId) {
  const clean = String(noteId || '').trim();
  if (!clean) return;
  const existingIdx = zkThoughtTrail.indexOf(clean);
  if (existingIdx >= 0) {
    zkThoughtTrail = zkThoughtTrail.slice(0, existingIdx + 1);
  } else {
    zkThoughtTrail.push(clean);
    if (zkThoughtTrail.length > 6) {
      zkThoughtTrail = zkThoughtTrail.slice(-6);
    }
  }
}

function zkOpenDrawer(drawerId) {
  zkOpenDrawerId = drawerId || null;
  zkActiveCardId = null;
  zkPeekedCardId = null;
  zkWheelPos = 0;
  zkWheelTarget = 0;
  zkWheelLastDetentIdx = 0;
  zkSearchQuery = '';
  zkDrawerMenuOpen = false;
  zkDrawerAnimateIn = true;
  zkOutlineOpen = false;
  if (typeof drawerId === 'string' && !drawerId.startsWith('tag:')) {
    zkTagIndexOpen = false;
  }
  wsRenderWorkspace({ resetContentScroll: true });
  if (typeof syncRouteHash === 'function') syncRouteHash(false);
  if (typeof updateDocumentTitle === 'function') updateDocumentTitle();
}

function zkCloseDrawer() {
  zkActiveCardId = null;
  zkDrawerMenuOpen = true;
  wsRenderWorkspace({ resetContentScroll: false });
}

function zkToggleDrawerMenu() {
  zkDrawerMenuOpen = !zkDrawerMenuOpen;
  if (zkDrawerMenuOpen) zkTagIndexOpen = false;
  wsRenderWorkspace();
}

function zkToggleTagIndex() {
  zkTagIndexOpen = !zkTagIndexOpen;
  if (zkTagIndexOpen) zkDrawerMenuOpen = false;
  wsRenderWorkspace();
}

function zkOpenCard(noteId, preferredDrawerId = null) {
  const vault = wsLoadVault();
  const note = vault.notes.find(n => String(n.id) === String(noteId));
  if (!note || !wsCanViewNote(note)) return;
  zkActiveCardId = note.id;
  zkPeekedCardId = note.id;
  zkDrawerMenuOpen = false;
  zkTagIndexOpen = false;
  zkOutlineOpen = false;
  if (preferredDrawerId) {
    zkOpenDrawerId = preferredDrawerId;
  } else if (!zkOpenDrawerId) {
    zkOpenDrawerId = note.folderId || '__inbox__';
  }
  zkPushThoughtTrail(note.id);
  vault.activeNoteId = note.id;
  if (!vault.openTabIds.includes(note.id)) {
    vault.openTabIds.push(note.id);
  }
  zkEnsureMomentsLoadedForBackrefs();
  wsRenderWorkspace({ resetContentScroll: true });
  if (typeof syncRouteHash === 'function') syncRouteHash(true);
  if (typeof updateDocumentTitle === 'function') updateDocumentTitle();
  try {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (_e) {
    window.scrollTo(0, 0);
  }
}

function zkCloseCard(options = {}) {
  const prevId = zkActiveCardId;
  zkActiveCardId = null;
  zkPeekedCardId = prevId || null;
  zkOutlineOpen = false;
  wsRenderWorkspace({ resetContentScroll: true });
  if (!options.fromHashChange && typeof syncRouteHash === 'function') {
    syncRouteHash(false);
  }
  if (typeof updateDocumentTitle === 'function') updateDocumentTitle();
}

function zkToggleOutline() {
  zkOutlineOpen = !zkOutlineOpen;
  wsRenderWorkspace();
}

function zkScrollToHeading(headingId) {
  const target = headingId ? document.getElementById(headingId) : null;
  if (!target) return;
  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  target.classList.remove('ws-heading-flash');
  void target.offsetWidth;
  target.classList.add('ws-heading-flash');
  setTimeout(() => target.classList.remove('ws-heading-flash'), 1400);
}

function zkHandleSearchInput(val) {
  zkSearchQuery = String(val || '');
  zkPeekedCardId = null;
  zkWheelPos = 0;
  zkWheelTarget = 0;
  zkWheelLastDetentIdx = 0;
  const bodyEl = document.getElementById('zk-dynamic-body');
  if (bodyEl) {
    bodyEl.innerHTML = zkBuildDynamicBodyHtml(wsLoadVault(), wsCanEditVault());
    zkMountWheelViewport();
  } else {
    wsRenderWorkspace();
  }
}

function zkClearSearch() {
  zkSearchQuery = '';
  zkPeekedCardId = null;
  zkWheelPos = 0;
  zkWheelTarget = 0;
  zkWheelLastDetentIdx = 0;
  wsRenderWorkspace();
}

/* ========================================================================
   APPLE iOS GLASS FOCUS WHEEL — HAPTIC TICK, MUSIC BOX, SOFT FELT PIANO & MIDI
   ======================================================================== */
function zkGetSiteWheelSoundConfig() {
  if (typeof siteConfig !== 'undefined' && siteConfig && siteConfig.wheelSoundConfig) {
    const raw = siteConfig.wheelSoundConfig;
    return {
      defaultMode: ['tick', 'music', 'mute'].includes(raw.defaultMode) ? raw.defaultMode : 'tick',
      artMode: ['tick', 'mute'].includes(raw.artMode) ? raw.artMode : 'tick',
      instrument: ['musicbox', 'piano'].includes(raw.instrument) ? raw.instrument : 'musicbox',
      activeMelodyId: String(raw.activeMelodyId || 'canon-d'),
      customMelodies: Array.isArray(raw.customMelodies) ? raw.customMelodies : []
    };
  }
  return { defaultMode: 'tick', artMode: 'tick', instrument: 'musicbox', activeMelodyId: 'canon-d', customMelodies: [] };
}

function zkGetAllMelodies() {
  const cfg = zkGetSiteWheelSoundConfig();
  const custom = (cfg.customMelodies || []).filter(m => m && m.id && m.name && m.notes).map(m => ({ ...m, builtin: false }));
  return [...ZK_BUILTIN_MELODIES, ...custom];
}

function zkLoadVisitorAudioPref() {
  try {
    const raw = localStorage.getItem(ZK_WHEEL_AUDIO_PREF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch (_e) {
    return null;
  }
}

function zkSaveVisitorAudioPref(pref) {
  try {
    if (!pref) {
      localStorage.removeItem(ZK_WHEEL_AUDIO_PREF_KEY);
    } else {
      localStorage.setItem(ZK_WHEEL_AUDIO_PREF_KEY, JSON.stringify(pref));
    }
  } catch (_e) {}
}

function zkGetEffectiveWheelAudio() {
  const siteCfg = zkGetSiteWheelSoundConfig();
  const all = zkGetAllMelodies();
  const isAdmin = wsCanEditVault();
  const local = isAdmin ? zkLoadVisitorAudioPref() : null;
  const mode = (local && ['tick', 'music', 'mute'].includes(local.mode)) ? local.mode : siteCfg.defaultMode;
  const artMode = (local && ['tick', 'mute'].includes(local.artMode)) ? local.artMode : siteCfg.artMode;
  const instrument = (local && ['musicbox', 'piano'].includes(local.instrument)) ? local.instrument : siteCfg.instrument;
  const reqMelodyId = (local && local.melodyId) ? local.melodyId : siteCfg.activeMelodyId;
  const melody = all.find(m => m.id === reqMelodyId) || all[0];
  return { mode, artMode, instrument, melodyId: melody.id, melody, siteCfg };
}

function zkToggleVisitorMute() {
  zkWheelSoundEnabled = !zkWheelSoundEnabled;
  try {
    localStorage.setItem(ZK_WHEEL_SOUND_KEY, zkWheelSoundEnabled ? '1' : '0');
  } catch (_e) {}
  if (zkWheelSoundEnabled) {
    zkTriggerWheelDetentFeedback(true);
  }
  wsRenderWorkspace();
}

function zkNoteNameToMidi(token) {
  const s = String(token || '').trim();
  if (!s || s === '-' || /^r$/i.test(s)) return null;
  const m = s.match(/^([A-Ga-g])([#b♯♭]?)(-?\d)$/);
  if (!m) return null;
  const baseMap = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  let semitone = baseMap[m[1].toUpperCase()];
  if (m[2] === '#' || m[2] === '♯') semitone += 1;
  if (m[2] === 'b' || m[2] === '♭') semitone -= 1;
  const octave = Number(m[3]);
  const midi = (octave + 1) * 12 + semitone;
  return (midi >= 21 && midi <= 108) ? midi : null;
}

function zkMidiToNoteName(midi) {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const n = Math.max(21, Math.min(108, Math.round(midi)));
  const octave = Math.floor(n / 12) - 1;
  return `${names[n % 12]}${octave}`;
}

function zkMidiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function zkParseMelodySteps(rawStr) {
  const tokens = String(rawStr || '').split(/[\s,;|\n]+/).filter(Boolean);
  const steps = [];
  for (const t of tokens) {
    const parts = t.split('+').map(p => zkNoteNameToMidi(p)).filter(m => m !== null);
    if (parts.length > 0) {
      parts.sort((a, b) => a - b); // Roll chords gently low -> high
      steps.push(parts);
      if (steps.length >= 256) break;
    }
  }
  return steps;
}

function zkParseMelodyNotes(rawStr) {
  return zkParseMelodySteps(rawStr).map(chord => chord[chord.length - 1]);
}

/* Zero-Dependency Standard MIDI File (SMF Type 0 / Type 1) Lead-Melody Extractor */
function zkParseMidiFileToNotes(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  const len = view.byteLength;
  if (len < 14) throw new Error('Invalid MIDI file');
  const readStr = (off, n) => {
    let s = '';
    for (let i = 0; i < n && off + i < len; i++) s += String.fromCharCode(view.getUint8(off + i));
    return s;
  };
  if (readStr(0, 4) !== 'MThd') throw new Error('Not a standard MIDI (.mid) file');
  const headerLen = view.getUint32(4, false);
  const numTracks = view.getUint16(10, false);
  let offset = 8 + headerLen;

  const readVarLen = (posRef) => {
    let val = 0;
    while (posRef.p < len) {
      const b = view.getUint8(posRef.p++);
      val = (val << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) break;
    }
    return val;
  };

  let bestTrackNotes = [];
  let bestScore = -1;

  for (let t = 0; t < numTracks && offset + 8 <= len; t++) {
    const chunkId = readStr(offset, 4);
    const chunkLen = view.getUint32(offset + 4, false);
    const trackStart = offset + 8;
    const trackEnd = Math.min(len, trackStart + chunkLen);
    offset = trackEnd;
    if (chunkId !== 'MTrk') continue;

    const posRef = { p: trackStart };
    let tick = 0;
    let runningStatus = 0;
    const noteEvents = [];

    while (posRef.p < trackEnd) {
      const delta = readVarLen(posRef);
      tick += delta;
      if (posRef.p >= trackEnd) break;
      let status = view.getUint8(posRef.p);
      if (status < 0x80) {
        if (!runningStatus) break;
        status = runningStatus;
      } else {
        posRef.p += 1;
        if (status < 0xf0) runningStatus = status;
      }
      if (status === 0xff) {
        if (posRef.p >= trackEnd) break;
        posRef.p += 1; // meta type
        const mLen = readVarLen(posRef);
        posRef.p = Math.min(trackEnd, posRef.p + mLen);
      } else if (status === 0xf0 || status === 0xf7) {
        const sLen = readVarLen(posRef);
        posRef.p = Math.min(trackEnd, posRef.p + sLen);
      } else {
        const cmd = status & 0xf0;
        const ch = status & 0x0f;
        const dataLen = (cmd === 0xc0 || cmd === 0xd0) ? 1 : 2;
        if (posRef.p + dataLen > trackEnd) break;
        const d1 = view.getUint8(posRef.p++);
        const d2 = dataLen === 2 ? view.getUint8(posRef.p++) : 0;
        if (cmd === 0x90 && d2 > 0 && ch !== 9) {
          noteEvents.push({ tick, midi: d1 });
        }
      }
    }

    if (noteEvents.length > 0) {
      const avgPitch = noteEvents.reduce((acc, e) => acc + e.midi, 0) / noteEvents.length;
      const score = noteEvents.length * (avgPitch >= 55 ? 1.25 : 0.7);
      if (score > bestScore) {
        bestScore = score;
        bestTrackNotes = noteEvents;
      }
    }
  }

  if (bestTrackNotes.length === 0) throw new Error('No melodic notes found in MIDI file');
  // Keep highest pitch on simultaneous chord ticks to extract a crisp lead line
  const byTick = new Map();
  for (const ev of bestTrackNotes) {
    const prev = byTick.get(ev.tick);
    if (prev === undefined || ev.midi > prev) byTick.set(ev.tick, ev.midi);
  }
  const sortedTicks = Array.from(byTick.keys()).sort((a, b) => a - b);
  return sortedTicks.slice(0, 160).map(tk => zkMidiToNoteName(byTick.get(tk)));
}

function zkToggleSoundMenu(evt) {
  if (evt && typeof evt.stopPropagation === 'function') evt.stopPropagation();
  zkSoundMenuOpen = !zkSoundMenuOpen;
  if (!zkSoundMenuOpen) zkMelodyAddOpen = false;
  if (zkSoundMenuOpen) zkSoundSaveState = '';
  if (!zkSoundMenuDocBound) {
    zkSoundMenuDocBound = true;
    document.addEventListener('pointerdown', (e) => {
      if (!zkSoundMenuOpen) return;
      if (e.target && e.target.closest && e.target.closest('.zk-sound-wrap')) return;
      zkSoundMenuOpen = false;
      zkMelodyAddOpen = false;
      wsRenderWorkspace();
    });
  }
  wsRenderWorkspace();
}

function zkSelectWheelAudioMode(mode, instrument = null) {
  const cur = zkGetEffectiveWheelAudio();
  const nextPref = {
    mode,
    artMode: cur.artMode,
    instrument: instrument || cur.instrument,
    melodyId: cur.melodyId
  };
  zkSaveVisitorAudioPref(nextPref);
  zkWheelSoundEnabled = mode !== 'mute';
  zkSoundSaveState = '';
  if (mode === 'tick') {
    zkTriggerWheelDetentFeedback(true);
  } else if (mode === 'music') {
    zkPreviewMelodyNotes(cur.melody, nextPref.instrument, 8);
  }
  wsRenderWorkspace();
}

function zkSelectArtWheelMode(artMode) {
  const cleanArtMode = artMode === 'mute' ? 'mute' : 'tick';
  const cur = zkGetEffectiveWheelAudio();
  zkSaveVisitorAudioPref({
    mode: cur.mode,
    artMode: cleanArtMode,
    instrument: cur.instrument,
    melodyId: cur.melodyId
  });
  zkSoundSaveState = '';
  if (cleanArtMode === 'tick') {
    try {
      if (navigator && typeof navigator.vibrate === 'function') {
        navigator.vibrate(8);
      }
    } catch (_e) {}
    if (typeof playSharedWheelMechanicalTick === 'function') {
      playSharedWheelMechanicalTick(false);
    }
  }
  wsRenderWorkspace();
}

function zkSelectWheelMelody(melodyId) {
  const cur = zkGetEffectiveWheelAudio();
  const all = zkGetAllMelodies();
  const target = all.find(m => m.id === melodyId) || all[0];
  zkSaveVisitorAudioPref({
    mode: 'music',
    artMode: cur.artMode,
    instrument: cur.instrument,
    melodyId: target.id
  });
  zkMelodyNoteIdx = 0;
  zkSoundSaveState = '';
  zkPreviewMelodyNotes(target, cur.instrument, 8);
  wsRenderWorkspace();
}

function zkPreviewMelodyNotes(melodyObj, instrument, maxSteps = 8) {
  zkPreviewTimers.forEach(id => clearTimeout(id));
  zkPreviewTimers = [];
  const steps = zkParseMelodySteps(melodyObj && melodyObj.notes).slice(0, maxSteps);
  if (steps.length === 0) return;
  const ctx = zkEnsureWheelAudioContext();
  if (!ctx) return;
  const stepMs = steps.length >= 6 ? 420 : 280;
  steps.forEach((chord, i) => {
    const tid = setTimeout(() => zkPlayMusicalStep(chord, instrument), i * stepMs);
    zkPreviewTimers.push(tid);
  });
}

async function zkSaveWheelAudioSiteDefault() {
  if (!wsCanEditVault() || typeof saveWheelSoundConfigToCloud !== 'function') return;
  const cur = zkGetEffectiveWheelAudio();
  zkSoundSaveState = 'Saving...';
  wsRenderWorkspace();
  try {
    const res = await saveWheelSoundConfigToCloud({
      defaultMode: cur.mode,
      artMode: cur.artMode,
      instrument: cur.instrument,
      activeMelodyId: cur.melodyId,
      customMelodies: cur.siteCfg.customMelodies || []
    });
    if (!res || !res.ok) throw new Error((res && res.error) || 'Failed to save');
    zkSoundSaveState = 'Saved ✓';
  } catch (err) {
    zkSoundSaveState = err.message || 'Save failed';
  }
  wsRenderWorkspace();
}

function zkToggleAddMelodyForm() {
  zkMelodyAddOpen = !zkMelodyAddOpen;
  if (zkMelodyAddOpen) zkMelodyDraft = { name: '', notes: '', status: '' };
  wsRenderWorkspace();
}

function zkSyncMelodyDraftInputs() {
  const nameEl = document.getElementById('zk-melody-name-input');
  const notesEl = document.getElementById('zk-melody-notes-input');
  if (nameEl) zkMelodyDraft.name = nameEl.value;
  if (notesEl) zkMelodyDraft.notes = notesEl.value;
}

function zkHandleMidiFileImport(event) {
  const file = event && event.target && event.target.files ? event.target.files[0] : null;
  if (!file) return;
  zkSyncMelodyDraftInputs();
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const notesArr = zkParseMidiFileToNotes(reader.result);
      zkMelodyDraft.notes = notesArr.join(' ');
      if (!zkMelodyDraft.name.trim()) {
        zkMelodyDraft.name = file.name.replace(/\.(mid|midi)$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 44);
      }
      zkMelodyDraft.status = `Imported ${notesArr.length} notes from .mid`;
      wsRenderWorkspace();
    } catch (err) {
      zkMelodyDraft.status = err.message || 'Failed to parse MIDI file';
      wsRenderWorkspace();
    }
  };
  reader.readAsArrayBuffer(file);
}

function zkPreviewDraftMelody() {
  zkSyncMelodyDraftInputs();
  const cur = zkGetEffectiveWheelAudio();
  const midis = zkParseMelodyNotes(zkMelodyDraft.notes);
  if (midis.length === 0) {
    zkMelodyDraft.status = 'No valid notes found (e.g. F#5 E5 D5)';
    wsRenderWorkspace();
    return;
  }
  zkPreviewMelodyNotes({ notes: zkMelodyDraft.notes }, cur.instrument, 6);
}

async function zkSaveCustomMelody() {
  if (!wsCanEditVault() || typeof saveWheelSoundConfigToCloud !== 'function') return;
  zkSyncMelodyDraftInputs();
  const name = String(zkMelodyDraft.name || '').trim().slice(0, 48);
  const parsedMidis = zkParseMelodyNotes(zkMelodyDraft.notes);
  if (!name) {
    zkMelodyDraft.status = 'Please enter a song title';
    wsRenderWorkspace();
    return;
  }
  if (parsedMidis.length === 0) {
    zkMelodyDraft.status = 'Please import a .mid file or paste valid notes';
    wsRenderWorkspace();
    return;
  }
  const cleanNotes = parsedMidis.map(zkMidiToNoteName).join(' ');
  const cur = zkGetEffectiveWheelAudio();
  const newId = `m-${Date.now().toString(36)}`;
  const nextCustom = [...(cur.siteCfg.customMelodies || []).slice(0, 15), { id: newId, name, notes: cleanNotes }];
  zkMelodyDraft.status = 'Saving to cloud...';
  wsRenderWorkspace();
  try {
    const res = await saveWheelSoundConfigToCloud({
      defaultMode: cur.mode === 'mute' ? 'music' : cur.mode,
      artMode: cur.artMode,
      instrument: cur.instrument,
      activeMelodyId: newId,
      customMelodies: nextCustom
    });
    if (!res || !res.ok) throw new Error((res && res.error) || 'Failed to save melody');
    zkSaveVisitorAudioPref({ mode: 'music', artMode: cur.artMode, instrument: cur.instrument, melodyId: newId });
    zkMelodyNoteIdx = 0;
    zkMelodyAddOpen = false;
    zkSoundSaveState = 'Saved ✓';
    zkPreviewMelodyNotes({ notes: cleanNotes }, cur.instrument, 4);
  } catch (err) {
    zkMelodyDraft.status = err.message || 'Save failed';
  }
  wsRenderWorkspace();
}

async function zkDeleteCustomMelody(melodyId, evt) {
  if (evt && typeof evt.stopPropagation === 'function') evt.stopPropagation();
  if (!wsCanEditVault() || typeof saveWheelSoundConfigToCloud !== 'function') return;
  const cur = zkGetEffectiveWheelAudio();
  const nextCustom = (cur.siteCfg.customMelodies || []).filter(m => m.id !== melodyId);
  const nextActive = cur.siteCfg.activeMelodyId === melodyId ? 'canon-d' : cur.siteCfg.activeMelodyId;
  try {
    await saveWheelSoundConfigToCloud({
      defaultMode: cur.siteCfg.defaultMode,
      artMode: cur.siteCfg.artMode,
      instrument: cur.siteCfg.instrument,
      activeMelodyId: nextActive,
      customMelodies: nextCustom
    });
    if (cur.melodyId === melodyId) {
      zkSaveVisitorAudioPref({ mode: cur.mode, artMode: cur.artMode, instrument: cur.instrument, melodyId: 'canon-d' });
    }
  } catch (_e) {}
  wsRenderWorkspace();
}

function zkToggleWheelSound() {
  const cur = zkGetEffectiveWheelAudio();
  const nextMode = cur.mode === 'mute' ? 'tick' : 'mute';
  zkSelectWheelAudioMode(nextMode);
}

function zkEnsureWheelAudioContext() {
  if (typeof ensureSharedWheelAudioContext === 'function') {
    const shared = ensureSharedWheelAudioContext();
    zkWheelAudioCtx = shared;
    return shared;
  }
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!zkWheelAudioCtx) {
      zkWheelAudioCtx = new AudioCtx();
    }
    if (zkWheelAudioCtx.state === 'suspended') {
      zkWheelAudioCtx.resume().catch(() => {});
    }
    return zkWheelAudioCtx;
  } catch (_e) {
    return null;
  }
}

function zkPlaySingleVoice(ctx, midiNote, startTime, volumeScale, instrument) {
  const freq = zkMidiToFreq(midiNote);
  if (instrument === 'piano') {
    // Soft Felt Piano: warm triangle + soft octave + gentle sweeping lowpass
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1650, startTime);
    filter.frequency.exponentialRampToValueAtTime(480, startTime + 1.35);
    filter.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, startTime);
    master.gain.linearRampToValueAtTime(0.088 * volumeScale, startTime + 0.012);
    master.gain.exponentialRampToValueAtTime(0.0005, startTime + 1.65);
    master.connect(filter);

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, startTime);
    osc1.connect(master);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, startTime);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.16, startTime);
    osc2.connect(g2);
    g2.connect(master);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + 1.75);
    osc2.stop(startTime + 1.75);
  } else {
    // Crystalline Music Box: pure sine + delicate harmonic + subtle tine attack
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, startTime);
    master.gain.linearRampToValueAtTime(0.082 * volumeScale, startTime + 0.0035);
    master.gain.exponentialRampToValueAtTime(0.0004, startTime + 1.4);
    master.connect(ctx.destination);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, startTime);
    osc1.connect(master);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, startTime);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.22, startTime);
    g2.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.45);
    osc2.connect(g2);
    g2.connect(master);

    const tine = ctx.createOscillator();
    tine.type = 'sine';
    tine.frequency.setValueAtTime(Math.min(12000, freq * 4.01), startTime);
    const gt = ctx.createGain();
    gt.gain.setValueAtTime(0.075, startTime);
    gt.gain.exponentialRampToValueAtTime(0.0005, startTime + 0.04);
    tine.connect(gt);
    gt.connect(master);

    osc1.start(startTime);
    osc2.start(startTime);
    tine.start(startTime);
    osc1.stop(startTime + 1.45);
    osc2.stop(startTime + 0.5);
    tine.stop(startTime + 0.055);
  }
}

function zkPlayMusicalStep(midiList, instrument = 'musicbox') {
  if (typeof isVinylPlaying !== 'undefined' && isVinylPlaying) return;
  const ctx = zkEnsureWheelAudioContext();
  if (!ctx || ctx.state !== 'running') return;
  const list = Array.isArray(midiList) ? midiList : [midiList];
  if (list.length === 0) return;
  try {
    const baseTime = ctx.currentTime;
    const count = list.length;
    list.forEach((midi, idx) => {
      if (typeof midi !== 'number' || !Number.isFinite(midi)) return;
      const isLead = idx === count - 1;
      const volumeScale = isLead ? 1.0 : 0.42;
      const stagger = idx * 0.016; // Delicate upward rolled chord (16ms per voice)
      zkPlaySingleVoice(ctx, midi, baseTime + stagger, volumeScale, instrument);
    });
  } catch (_e) {}
}

function zkPlayMusicalNote(midiNote, bassMidi = null, instrument = 'musicbox') {
  const list = bassMidi !== null ? [bassMidi, midiNote] : [midiNote];
  zkPlayMusicalStep(list, instrument);
}

function zkTriggerWheelDetentFeedback(forceAudio = false) {
  const now = performance.now ? performance.now() : Date.now();
  if (!forceAudio && now - zkWheelLastTickAt < 38) return;
  zkWheelLastTickAt = now;

  const audio = zkGetEffectiveWheelAudio();
  if (audio.mode === 'mute') return;

  // Android haptic micro-pulse (ignored cleanly on iOS Safari)
  try {
    if (navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate(audio.mode === 'tick' ? 8 : 5);
    }
  } catch (_e) {}

  if (audio.mode === 'music') {
    const steps = zkParseMelodySteps(audio.melody && audio.melody.notes);
    if (steps.length === 0) return;
    const stepIdx = zkMelodyNoteIdx % steps.length;
    zkMelodyNoteIdx = (stepIdx + 1) % steps.length;
    zkPlayMusicalStep(steps[stepIdx], audio.instrument);
    return;
  }

  // Default: Ultra-subtle iOS Picker mechanical "tock" sound (0 KB Web Audio synthesis)
  const ctx = zkEnsureWheelAudioContext();
  if (!ctx || ctx.state !== 'running') return;
  try {
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480, t0);
    osc.frequency.exponentialRampToValueAtTime(520, t0 + 0.015);
    gain.gain.setValueAtTime(0.055, t0);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.018);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.02);
  } catch (_e) {}
}

function zkApplyWheelTransforms(triggerDetent = true) {
  const viewport = document.getElementById('zk-wheel-viewport');
  if (!viewport) return;
  const cards = viewport.querySelectorAll('.zk-wheel-card[data-wheel-idx]');
  const total = cards.length;
  zkWheelTotalCount = total;
  if (!total) return;

  const activeIdx = Math.max(0, Math.min(total - 1, Math.round(zkWheelPos)));
  if (triggerDetent && zkWheelLastDetentIdx !== -1 && activeIdx !== zkWheelLastDetentIdx) {
    zkTriggerWheelDetentFeedback(false);
  }
  zkWheelLastDetentIdx = activeIdx;

  cards.forEach((el) => {
    const idx = Number(el.getAttribute('data-wheel-idx'));
    const d = idx - zkWheelPos;
    const absD = Math.abs(d);
    if (absD > 4.2) {
      el.style.opacity = '0';
      el.style.visibility = 'hidden';
      el.style.pointerEvents = 'none';
      el.classList.remove('is-wheel-center');
      return;
    }
    const sign = d < 0 ? -1 : 1;
    const y = absD <= 1 ? d * 94 : sign * (94 + (absD - 1) * 50);
    const scale = Math.max(0.76, 1.0 - absD * 0.072);
    const rotateX = absD < 0.08 ? 0 : Math.max(-34, Math.min(34, -d * 11));
    const opacity = absD < 0.42 ? 1 : Math.max(0.06, 0.72 - absD * 0.2);
    const zIndex = 60 - Math.round(absD * 10);
    const isCenter = idx === activeIdx;

    el.style.visibility = 'visible';
    el.style.pointerEvents = 'auto';
    el.style.zIndex = String(zIndex);
    el.style.opacity = opacity.toFixed(3);
    el.style.transform = `translate3d(-50%, calc(-50% + ${y.toFixed(1)}px), 0) perspective(1100px) rotateX(${rotateX.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
    el.classList.toggle('is-wheel-center', isCenter);
    if (isCenter) {
      zkPeekedCardId = el.getAttribute('data-card-id') || zkPeekedCardId;
    }
  });

  // Update right-edge minimal tick ruler & counter
  const ticks = document.querySelectorAll('.zk-wheel-tick[data-tick-idx]');
  ticks.forEach((tk) => {
    const tIdx = Number(tk.getAttribute('data-tick-idx'));
    const dist = Math.abs(tIdx - activeIdx);
    tk.classList.toggle('is-active', dist === 0);
    tk.classList.toggle('is-near', dist === 1);
  });
  const counterEl = document.getElementById('zk-wheel-counter');
  if (counterEl) {
    counterEl.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
  }
}

function zkStartWheelSpring() {
  if (zkWheelRafId) return;
  const step = () => {
    const diff = zkWheelTarget - zkWheelPos;
    if (Math.abs(diff) < 0.004) {
      zkWheelPos = zkWheelTarget;
      zkApplyWheelTransforms(true);
      zkWheelRafId = null;
      return;
    }
    zkWheelPos += diff * 0.24;
    zkApplyWheelTransforms(true);
    zkWheelRafId = requestAnimationFrame(step);
  };
  zkWheelRafId = requestAnimationFrame(step);
}

function zkRollWheelTo(targetIdx) {
  const viewport = document.getElementById('zk-wheel-viewport');
  const total = viewport ? viewport.querySelectorAll('.zk-wheel-card[data-wheel-idx]').length : zkWheelTotalCount;
  if (total <= 0) return;
  const clamped = Math.max(0, Math.min(total - 1, Math.round(targetIdx)));
  zkWheelTarget = clamped;
  zkEnsureWheelAudioContext();
  zkStartWheelSpring();
}

function zkMovePeekByDelta(delta) {
  const viewport = document.getElementById('zk-wheel-viewport');
  if (!viewport) return false;
  const total = viewport.querySelectorAll('.zk-wheel-card[data-wheel-idx]').length;
  if (!total) return false;
  const next = Math.max(0, Math.min(total - 1, Math.round(zkWheelTarget) + delta));
  zkRollWheelTo(next);
  return true;
}

function zkHandleWheelCardClick(idx, noteId, drawerCtxId) {
  if (Date.now() < zkWheelSuppressClickUntil) return;
  zkEnsureWheelAudioContext();
  const activeIdx = Math.round(zkWheelPos);
  if (activeIdx === idx) {
    zkOpenCard(noteId, drawerCtxId);
  } else {
    zkRollWheelTo(idx);
  }
}

function zkMountWheelViewport() {
  const viewport = document.getElementById('zk-wheel-viewport');
  if (!viewport) return;
  const cards = Array.from(viewport.querySelectorAll('.zk-wheel-card[data-wheel-idx]'));
  const total = cards.length;
  zkWheelTotalCount = total;
  if (!total) return;

  // Restore position on previously viewed card when coming back from Card Reader
  let startIdx = Math.max(0, Math.min(total - 1, Math.round(zkWheelTarget)));
  if (zkPeekedCardId) {
    const found = cards.findIndex(el => el.getAttribute('data-card-id') === String(zkPeekedCardId));
    if (found >= 0) startIdx = found;
  }
  zkWheelPos = startIdx;
  zkWheelTarget = startIdx;
  zkWheelLastDetentIdx = startIdx;
  zkApplyWheelTransforms(false);

  if (viewport.dataset.wheelBound === '1') return;
  viewport.dataset.wheelBound = '1';

  // Desktop mouse wheel / trackpad notch stepping — fully locked (ZERO page scroll leak!) + rubber-band edge bounce
  viewport.addEventListener('wheel', (e) => {
    const count = viewport.querySelectorAll('.zk-wheel-card[data-wheel-idx]').length;
    if (count <= 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (count <= 1) return;

    const dy = e.deltaY || 0;
    if (Math.abs(dy) < 1) return;

    const now = performance.now ? performance.now() : Date.now();
    if (now < zkWheelStepLockUntil) {
      zkWheelDeltaAccum = 0;
      return;
    }

    const atTop = Math.round(zkWheelTarget) <= 0 && dy < 0;
    const atBottom = Math.round(zkWheelTarget) >= count - 1 && dy > 0;
    if (atTop || atBottom) {
      // Gentle Apple rubber-band bounce at wheel edges without scrolling outer page
      zkWheelDeltaAccum = 0;
      zkWheelStepLockUntil = now + 220;
      zkWheelPos = atTop ? -0.22 : (count - 1 + 0.22);
      zkStartWheelSpring();
      return;
    }

    zkEnsureWheelAudioContext();
    zkWheelDeltaAccum += dy;
    const threshold = 42;
    if (Math.abs(zkWheelDeltaAccum) >= threshold) {
      const step = zkWheelDeltaAccum > 0 ? 1 : -1;
      zkWheelDeltaAccum = 0;
      zkWheelStepLockUntil = now + 135;
      zkRollWheelTo(Math.round(zkWheelTarget) + step);
    }
  }, { passive: false });

  // Mobile touch scrubbing — locked inside wheel with inertia snap, rubber-band bounce & detent tick/vibrate
  viewport.addEventListener('touchstart', (e) => {
    if (!e.touches || e.touches.length !== 1) return;
    const count = viewport.querySelectorAll('.zk-wheel-card[data-wheel-idx]').length;
    if (count <= 1) return;
    zkEnsureWheelAudioContext();
    if (zkWheelRafId) {
      cancelAnimationFrame(zkWheelRafId);
      zkWheelRafId = null;
    }
    const y = e.touches[0].clientY;
    const x = e.touches[0].clientX;
    zkWheelDragState = { startX: x, startY: y, lastY: y, lastT: Date.now(), startPos: zkWheelPos, velocity: 0, moved: false };
  }, { passive: true });

  viewport.addEventListener('touchmove', (e) => {
    if (!zkWheelDragState || !e.touches || e.touches.length !== 1) return;
    const count = viewport.querySelectorAll('.zk-wheel-card[data-wheel-idx]').length;
    const y = e.touches[0].clientY;
    const x = e.touches[0].clientX;
    const totalDy = zkWheelDragState.startY - y;
    const totalDx = zkWheelDragState.startX - x;
    if (!zkWheelDragState.moved && (Math.abs(totalDy) > 3 || Math.abs(totalDx) > 3)) {
      if (Math.abs(totalDy) >= Math.abs(totalDx) * 0.65) {
        zkWheelDragState.moved = true;
      } else {
        zkWheelDragState = null;
        return;
      }
    }
    if (!zkWheelDragState.moved) return;

    e.preventDefault();
    e.stopPropagation();

    const rawPos = zkWheelDragState.startPos + totalDy / 64;
    const clampedPos = rawPos < 0
      ? Math.max(-0.28, rawPos * 0.35)
      : (rawPos > count - 1 ? Math.min(count - 1 + 0.28, count - 1 + (rawPos - (count - 1)) * 0.35) : rawPos);
    const now = Date.now();
    const dt = Math.max(8, now - zkWheelDragState.lastT);
    zkWheelDragState.velocity = (zkWheelDragState.lastY - y) / dt;
    zkWheelDragState.lastY = y;
    zkWheelDragState.lastT = now;

    zkWheelPos = clampedPos;
    zkWheelTarget = Math.max(0, Math.min(count - 1, Math.round(clampedPos)));
    zkApplyWheelTransforms(true);
  }, { passive: false });

  const finishDrag = () => {
    if (!zkWheelDragState) return;
    const wasMoved = zkWheelDragState.moved;
    const count = viewport.querySelectorAll('.zk-wheel-card[data-wheel-idx]').length;
    const momentum = zkWheelDragState.velocity * 1.4;
    const snapped = Math.max(0, Math.min(count - 1, Math.round(zkWheelPos + momentum)));
    zkWheelDragState = null;
    if (wasMoved) {
      zkWheelSuppressClickUntil = Date.now() + 280;
    }
    zkRollWheelTo(snapped);
  };
  viewport.addEventListener('touchend', finishDrag, { passive: true });
  viewport.addEventListener('touchcancel', finishDrag, { passive: true });

  // Bind continuous harp-scrubbing on the right-side tick ruler!
  const ruler = document.querySelector('.zk-wheel-ruler');
  const ticksBox = ruler ? ruler.querySelector('.zk-wheel-ticks') : null;
  if (ruler && ticksBox && ruler.dataset.rulerBound !== '1') {
    ruler.dataset.rulerBound = '1';
    const scrubToClientY = (clientY) => {
      const rect = ticksBox.getBoundingClientRect();
      const count = viewport.querySelectorAll('.zk-wheel-card[data-wheel-idx]').length;
      if (count <= 1 || rect.height <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const idx = Math.round(ratio * (count - 1));
      if (idx !== Math.round(zkWheelTarget)) {
        zkRollWheelTo(idx);
      }
    };
    ruler.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      zkEnsureWheelAudioContext();
      ruler.classList.add('is-ruler-scrubbing');
      scrubToClientY(e.clientY);
      const onMove = (ev) => scrubToClientY(ev.clientY);
      const onEnd = () => {
        ruler.classList.remove('is-ruler-scrubbing');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
      };
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
    });
  }
}

function zkBindRummageScrollOnce() {
  // Legacy no-op kept for safety; wheel handles its own events on #zk-wheel-viewport
}

function zkSetPeekedCard(noteId) {
  const viewport = document.getElementById('zk-wheel-viewport');
  if (!viewport) return;
  const cards = Array.from(viewport.querySelectorAll('.zk-wheel-card[data-card-id]'));
  const idx = cards.findIndex(el => el.getAttribute('data-card-id') === String(noteId));
  if (idx >= 0) zkRollWheelTo(idx);
}

/* ========================================================================
   TWO-WAY BRIDGE: "MENTIONED IN MOMENTS"
   ======================================================================== */
function zkGetMomentsReferencingNote(noteId) {
  const cleanId = String(noteId || '').trim();
  if (!cleanId) return [];
  const posts = typeof getAllMomentsPosts === 'function'
    ? getAllMomentsPosts()
    : (typeof liveMomentsPosts !== 'undefined' && Array.isArray(liveMomentsPosts) ? liveMomentsPosts : []);
  const hits = [];
  for (const post of posts) {
    if (!post) continue;
    let ids = [];
    if (typeof getPostLinkedNoteIds === 'function') {
      ids = getPostLinkedNoteIds(post);
    } else if (Array.isArray(post.linkedNoteIds)) {
      ids = post.linkedNoteIds;
    } else if (post.linkedNoteId) {
      ids = [String(post.linkedNoteId)];
    }
    if (ids.map(String).includes(cleanId)) {
      hits.push(post);
    }
  }
  return hits;
}

function zkEnsureMomentsLoadedForBackrefs() {
  if (zkMomentRefFetchStarted) return;
  if (typeof liveMomentsPosts !== 'undefined' && Array.isArray(liveMomentsPosts) && liveMomentsPosts.length > 0) return;
  zkMomentRefFetchStarted = true;
  if (typeof ensureBookModulesLoaded === 'function' && typeof fetchLiveMoments === 'function') {
    fetchLiveMoments();
  }
}

async function zkJumpToMomentDetail(momentId) {
  if (!momentId) return;
  if (typeof switchChapterDirectly === 'function') {
    await switchChapterDirectly('moment');
  }
  if (typeof focusMomentCardById === 'function') {
    setTimeout(() => focusMomentCardById(String(momentId), { openDetail: true }), 100);
  }
}

/* ========================================================================
   TEXT / TAG / DRAWER HELPERS
   ======================================================================== */
function zkExtractPlainExcerpt(mdText, maxLen = 145) {
  const cleaned = String(mdText || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/@\[(?:web|iframe|embed|video|audio|image)[^\]]*\]\([^)]*\)/gi, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, a, b) => b || a)
    .replace(/^#+\s+.+$/gm, ' ')
    .replace(/^>\s*\[!\w+\]\s*/gm, ' ')
    .replace(/[#>*_~=`|\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'An atomic card waiting to be read…';
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen).trim()}…` : cleaned;
}

function zkExtractNoteTags(mdText) {
  const raw = String(mdText || '').replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ');
  const matches = raw.match(/(?:^|[\s(])#([A-Za-z0-9_\-\u4e00-\u9fa5]{1,28})/g) || [];
  const seen = new Set();
  const tags = [];
  for (const m of matches) {
    const t = m.trim();
    const low = t.toLowerCase();
    if (!seen.has(low)) {
      seen.add(low);
      tags.push(t);
    }
  }
  return tags;
}

function zkBuildKeywordIndex(vault, notesPool = null) {
  const pool = Array.isArray(notesPool) ? notesPool : wsGetVisibleNotes(vault);
  const map = new Map();
  for (const n of pool) {
    const tags = zkExtractNoteTags(n.content);
    for (const tag of tags) {
      const key = tag.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { key, label: tag, count: 0 });
      }
      map.get(key).count += 1;
    }
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function zkCleanFolderDisplayName(rawName) {
  const s = String(rawName || '').trim();
  const stripped = s.replace(/^\d+[\s._\-]+/, '').trim();
  return stripped || s || 'Inbox';
}

function zkGetDrawersList(vault, canEdit = wsCanEditVault()) {
  const visibleNotes = wsGetVisibleNotes(vault, canEdit);
  const sortedFolders = wsSortFolders(vault.folders || []).filter(f => canEdit || !f.hidden);
  const drawers = sortedFolders.map(f => ({
    id: f.id,
    rawName: f.name || 'Untitled Folder',
    name: zkCleanFolderDisplayName(f.name || 'Untitled Folder'),
    kind: 'folder',
    isHidden: Boolean(f.hidden),
    notes: zkSortCardsWithLuhmann(visibleNotes.filter(n => n.folderId === f.id))
  }));
  const looseNotes = zkSortCardsWithLuhmann(visibleNotes.filter(n => !n.folderId));
  if (looseNotes.length > 0 || drawers.length === 0) {
    drawers.push({
      id: '__inbox__',
      rawName: 'Inbox',
      name: 'Inbox',
      kind: 'inbox',
      isHidden: false,
      notes: looseNotes
    });
  }
  return drawers;
}

function zkResolveActiveDrawer(vault, canEdit = wsCanEditVault()) {
  const drawers = zkGetDrawersList(vault, canEdit);
  const visibleNotes = wsGetVisibleNotes(vault, canEdit);
  const allSorted = zkSortCardsWithLuhmann(visibleNotes);
  const starredNotes = zkSortCardsWithLuhmann(visibleNotes.filter(n => n.bookmarked));
  const hubNotes = zkSortCardsWithLuhmann(visibleNotes.filter(n => wsNormalizeZettelType(n.zettelType) === 'hub'));
  const hiddenNotes = canEdit ? zkSortCardsWithLuhmann(visibleNotes.filter(n => wsIsNoteHidden(n, vault))) : [];

  // Plan B: Pure Zettelkasten single living card flow defaults to ALL cards
  if (!zkOpenDrawerId || zkOpenDrawerId === '__all__') {
    zkOpenDrawerId = '__all__';
    return { id: '__all__', name: 'All', kind: 'all', notes: allSorted };
  }
  if (zkOpenDrawerId === '__hidden__') {
    if (!canEdit) {
      zkOpenDrawerId = '__all__';
      return { id: '__all__', name: 'All', kind: 'all', notes: allSorted };
    }
    return { id: '__hidden__', name: 'Hidden', kind: 'hidden', notes: hiddenNotes };
  }
  if (zkOpenDrawerId === '__starred__') {
    return { id: '__starred__', name: 'Starred', kind: 'starred', notes: starredNotes };
  }
  if (zkOpenDrawerId === '__hubs__') {
    return { id: '__hubs__', name: 'Hubs', kind: 'hubs', notes: hubNotes };
  }
  if (typeof zkOpenDrawerId === 'string' && zkOpenDrawerId.startsWith('tag:')) {
    const targetTag = zkOpenDrawerId.slice(4);
    const lowTarget = targetTag.toLowerCase();
    const matched = allSorted.filter(n => zkExtractNoteTags(n.content).some(t => t.toLowerCase() === lowTarget));
    return { id: zkOpenDrawerId, name: targetTag, kind: 'tag', notes: matched };
  }
  return drawers.find(d => d.id === zkOpenDrawerId) || { id: '__all__', name: 'All', kind: 'all', notes: allSorted };
}

/* ========================================================================
   RENDERERS: iOS GLASS FOCUS WHEEL & CLEAN GLASS CARD READER
   ======================================================================== */
function zkBuildWheelCardHtml(note, idx, poolNotes, drawerCtxId, showFolderBadge = false) {
  const zid = zkNormalizeZettelId(note.zettelId);
  const depth = zkGetBranchDepth(note, poolNotes);
  const excerpt = zkExtractPlainExcerpt(note.content, 118);
  const tags = zkExtractNoteTags(note.content).slice(0, 3);
  const stats = wsComputeReadingStats(note.content);
  const folderName = note.folderId ? zkCleanFolderDisplayName(wsGetFolderName(note.folderId)) : '';
  const momentRefs = zkGetMomentsReferencingNote(note.id);
  const typeBadgesHtml = wsGetZettelTypeBadgeHtml(note, 'wheel');
  const safeId = wsEscapeAttr(note.id);
  const safeDrawerArg = drawerCtxId ? `'${wsEscapeAttr(drawerCtxId)}'` : 'null';

  return `
    <div
      role="button"
      tabindex="0"
      data-wheel-idx="${idx}"
      data-card-id="${safeId}"
      onclick="zkHandleWheelCardClick(${idx}, '${safeId}', ${safeDrawerArg})"
      onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();zkOpenCard('${safeId}', ${safeDrawerArg});}"
      class="zk-wheel-card ${wsIsNoteHidden(note) ? 'is-wheel-draft' : ''}"
    >
      <div class="zk-wheel-card-head">
        <div class="flex items-center gap-2 min-w-0">
          ${depth > 0 ? `<span class="zk-wheel-branch" aria-hidden="true">↳</span>` : ''}
          ${zid ? `<span class="zk-wheel-zid">${escapeHtmlSafely(zid)}</span>` : ''}
          <span class="zk-wheel-card-title truncate">${escapeHtmlSafely(note.title || 'Untitled Note')}</span>
          ${note.bookmarked ? `<span class="zk-card-star shrink-0" title="Starred">★</span>` : ''}
          ${typeBadgesHtml}
        </div>
        ${showFolderBadge && folderName ? `<span class="zk-wheel-folder hidden sm:inline-flex">${escapeHtmlSafely(folderName)}</span>` : ''}
      </div>

      <div class="zk-wheel-card-body">
        <p class="zk-wheel-excerpt">${escapeHtmlSafely(excerpt)}</p>
        <div class="zk-wheel-card-foot">
          <div class="flex flex-wrap items-center gap-1.5 min-w-0">
            ${tags.map(t => `<button type="button" onclick="event.stopPropagation(); zkOpenDrawer('tag:${wsEscapeAttr(t)}')" class="zk-card-tag is-clickable">${escapeHtmlSafely(t)}</button>`).join('')}
            ${momentRefs.length > 0 ? `<span class="zk-moment-ref-badge">✦ ${momentRefs.length} Moment${momentRefs.length > 1 ? 's' : ''}</span>` : ''}
          </div>
          <div class="zk-card-meta shrink-0">
            ${stats.minutes > 0 ? `<span>~${stats.minutes}m</span>` : ''}
            <span class="zk-wheel-open-cue">Open →</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

function zkBuildDynamicBodyHtml(vault, canEdit) {
  const query = String(zkSearchQuery || '').trim().toLowerCase();
  const allNotes = wsGetVisibleNotes(vault, canEdit);
  const drawers = zkGetDrawersList(vault, canEdit);
  const starredNotes = zkSortCardsWithLuhmann(allNotes.filter(n => n.bookmarked));
  const hubNotes = zkSortCardsWithLuhmann(allNotes.filter(n => wsNormalizeZettelType(n.zettelType) === 'hub'));
  const keywordIndex = zkBuildKeywordIndex(vault, allNotes);
  const activeDrawer = zkResolveActiveDrawer(vault, canEdit);

  if (!wsHasFetchedCloudVault && allNotes.length === 0) {
    return `
      <div class="space-y-3 pt-2">
        ${[1, 2, 3, 4].map(() => `<div class="rudy-skeleton-box h-12 rounded-xl"></div>`).join('')}
      </div>
    `;
  }

  // Lifted Card Reader View
  if (zkActiveCardId) {
    const activeNote = allNotes.find(n => String(n.id) === String(zkActiveCardId));
    if (!activeNote) {
      zkActiveCardId = null;
    } else {
      const idxInDrawer = activeDrawer.notes.findIndex(n => String(n.id) === String(activeNote.id));
      const prevNote = idxInDrawer > 0 ? activeDrawer.notes[idxInDrawer - 1] : null;
      const nextNote = (idxInDrawer >= 0 && idxInDrawer < activeDrawer.notes.length - 1) ? activeDrawer.notes[idxInDrawer + 1] : null;
      const zid = zkNormalizeZettelId(activeNote.zettelId);
      const ancestors = zkGetAncestorChain(activeNote, allNotes);
      const children = zkGetDirectChildren(activeNote, allNotes);
      const outgoingTitles = wsExtractWikilinkTitles(activeNote.content);
      const outgoingResolved = outgoingTitles
        .map(t => ({ title: t, note: wsFindNoteByTitle(t) }))
        .filter(item => Boolean(item.note) && wsCanViewNote(item.note, canEdit));
      const backlinks = wsGetBacklinksForNote(activeNote).filter(bn => wsCanViewNote(bn, canEdit));
      const momentRefs = zkGetMomentsReferencingNote(activeNote.id);
      const stats = wsComputeReadingStats(activeNote.content);
      const headings = wsExtractHeadings(activeNote.content);
      const renderedMd = wsRenderMarkdown(activeNote.content);
      const readerTypeBadgesHtml = wsGetZettelTypeBadgeHtml(activeNote, 'reader');
      const sourceHtml = activeNote.source
        ? `<div class="zk-reader-source"><span class="zk-reader-source-label">Source</span><span class="opacity-45">·</span>${wsFormatSourceHtml(activeNote.source)}</div>`
        : '';

      const trailNotes = zkThoughtTrail
        .map(tid => allNotes.find(n => String(n.id) === String(tid)))
        .filter(Boolean);
      const trailHtml = trailNotes.length > 1
        ? `
          <div class="zk-thought-trail" aria-label="Reading trail">
            <span class="zk-trail-label">Trail:</span>
            ${trailNotes.map((tn, i) => `
              ${i > 0 ? `<span class="zk-crumb-sep">→</span>` : ''}
              <button
                type="button"
                onclick="zkOpenCard('${wsEscapeAttr(tn.id)}')"
                class="zk-trail-item ${tn.id === activeNote.id ? 'is-current' : ''}"
              >${tn.zettelId ? `${escapeHtmlSafely(tn.zettelId)} · ` : ''}${escapeHtmlSafely(tn.title || 'Untitled')}</button>
            `).join('')}
          </div>
        `
        : '';

      const treePathHtml = ancestors.length > 0
        ? `
          <div class="zk-tree-path">
            <span class="zk-tree-label">Branch:</span>
            ${ancestors.map(an => `
              <button type="button" onclick="zkOpenCard('${wsEscapeAttr(an.id)}')" class="zk-tree-node">
                ${an.zettelId ? `${escapeHtmlSafely(an.zettelId)} ` : ''}${escapeHtmlSafely(an.title || 'Untitled')}
              </button>
              <span class="zk-crumb-sep">→</span>
            `).join('')}
            <span class="zk-tree-node is-current">${zid ? `${escapeHtmlSafely(zid)} ` : ''}${escapeHtmlSafely(activeNote.title || 'Untitled')}</span>
          </div>
        `
        : '';

      const outlineHtml = headings.length >= 2
        ? `
          <div class="zk-outline-wrap">
            <button type="button" onclick="zkToggleOutline()" class="zk-outline-toggle">
              <span>${zkOutlineOpen ? '▾' : '▸'} Outline (${headings.length})</span>
            </button>
            ${zkOutlineOpen ? `
              <div class="zk-outline-list">
                ${headings.map(h => `
                  <button type="button" onclick="zkScrollToHeading('${wsEscapeAttr(h.id)}')" class="zk-outline-item ${h.level === 3 ? 'is-sub' : ''}">${escapeHtmlSafely(h.text)}</button>
                `).join('')}
              </div>
            ` : ''}
          </div>
        `
        : '';

      const subBranchHtml = children.length > 0
        ? `
          <div class="zk-subbranch-section">
            <div class="zk-conn-title">↳ Sub-Branch Cards (${children.length})</div>
            <div class="zk-subbranch-list">
              ${children.map((ch, ci) => `
                <button
                  type="button"
                  onclick="zkOpenCard('${wsEscapeAttr(ch.id)}')"
                  class="zk-subbranch-card"
                  data-tab-tone="${(ci + 1) % 4}"
                >
                  <div class="flex items-center gap-2 min-w-0">
                    ${ch.zettelId ? `<span class="zk-rummage-id">${escapeHtmlSafely(ch.zettelId)}</span>` : ''}
                    <span class="font-serif-editorial text-base truncate">${escapeHtmlSafely(ch.title || 'Untitled')}</span>
                  </div>
                  <p class="zk-subbranch-excerpt">${escapeHtmlSafely(zkExtractPlainExcerpt(ch.content, 96))}</p>
                </button>
              `).join('')}
            </div>
          </div>
        `
        : '';

      const hasConnections = outgoingResolved.length > 0 || backlinks.length > 0 || momentRefs.length > 0;
      const connectionsHtml = hasConnections
        ? `
          <div class="zk-connections-grid">
            ${outgoingResolved.length > 0 ? `
              <div class="zk-conn-group">
                <div class="zk-conn-title">↗ Links Out (${outgoingResolved.length})</div>
                <div class="zk-conn-pills">
                  ${outgoingResolved.map(({ note: ln }) => `
                    <button type="button" onclick="zkOpenCard('${wsEscapeAttr(ln.id)}')" class="zk-conn-pill">
                      ${ln.zettelId ? `<span class="opacity-65">${escapeHtmlSafely(ln.zettelId)}</span>` : ''}
                      <span>${escapeHtmlSafely(ln.title || 'Untitled')}</span>
                    </button>
                  `).join('')}
                </div>
              </div>
            ` : ''}
            ${backlinks.length > 0 ? `
              <div class="zk-conn-group">
                <div class="zk-conn-title">↙ Referenced By (${backlinks.length})</div>
                <div class="zk-conn-pills">
                  ${backlinks.map(bn => `
                    <button type="button" onclick="zkOpenCard('${wsEscapeAttr(bn.id)}')" class="zk-conn-pill">
                      ${bn.zettelId ? `<span class="opacity-65">${escapeHtmlSafely(bn.zettelId)}</span>` : ''}
                      <span>${escapeHtmlSafely(bn.title || 'Untitled')}</span>
                    </button>
                  `).join('')}
                </div>
              </div>
            ` : ''}
            ${momentRefs.length > 0 ? `
              <div class="zk-conn-group">
                <div class="zk-conn-title">✦ Mentioned in Moments (${momentRefs.length})</div>
                <div class="zk-conn-pills">
                  ${momentRefs.map(mp => `
                    <button type="button" onclick="zkJumpToMomentDetail('${wsEscapeAttr(mp.dbId)}')" class="zk-conn-pill is-moment">
                      <span>${escapeHtmlSafely(mp.date || 'Moment')}</span>
                      <span aria-hidden="true">↗</span>
                    </button>
                  `).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        `
        : '';

      const activeTopicName = activeNote.folderId ? zkCleanFolderDisplayName(wsGetFolderName(activeNote.folderId)) : (activeDrawer ? activeDrawer.name : 'Note');
      return `
        <article class="zk-card-reader">
          <div class="zk-card-reader-top">
            <div class="flex flex-wrap items-center gap-2 min-w-0">
              <span class="zk-topic-dot" aria-hidden="true"></span>
              ${zid ? `<span class="zk-reader-zid">${escapeHtmlSafely(zid)}</span>` : ''}
              <span class="zk-reader-meta">${escapeHtmlSafely(activeTopicName)} · ${escapeHtmlSafely(stats.label)}</span>
              ${activeNote.bookmarked ? `<span class="zk-card-star">★</span>` : ''}
              ${readerTypeBadgesHtml}
            </div>
            <div class="flex items-center gap-2 shrink-0">
              ${canEdit ? `
                ${(!activeNote.hidden && !activeNote.isDraft && activeNote.folderId && wsIsFolderHidden(activeNote.folderId, vault)) ? `
                  <button
                    type="button"
                    onclick="wsToggleFolderHidden('${wsEscapeAttr(activeNote.folderId)}')"
                    class="zk-share-link text-amber-300"
                    title="Parent folder is hidden — click to unhide the entire folder"
                  >🔒 Folder</button>
                ` : ''}
                <button
                  type="button"
                  onclick="wsToggleNoteHidden('${wsEscapeAttr(activeNote.id)}')"
                  class="zk-share-link ${(activeNote.hidden || activeNote.isDraft) ? 'text-amber-300' : ''}"
                  title="Hidden notes are removed at the backend for visitors"
                >${(activeNote.hidden || activeNote.isDraft) ? '👁 Unhide' : '🔒 Hide'}</button>
              ` : ''}
              <button
                type="button"
                onclick="wsCopyNoteShareLink('${wsEscapeAttr(activeNote.id)}', this)"
                class="zk-share-link"
                title="Copy shareable link to this card"
              >↗ Share</button>
            </div>
          </div>

          ${trailHtml}
          ${treePathHtml}

          <header class="zk-card-reader-header">
            <h1 class="zk-card-reader-title">${escapeHtmlSafely(activeNote.title || 'Untitled Note')}</h1>
            ${sourceHtml}
          </header>

          ${outlineHtml}

          <div class="zk-card-reader-body ws-md-preview">
            ${renderedMd}
          </div>

          ${subBranchHtml}
          ${connectionsHtml}

          ${(prevNote || nextNote) ? `
            <nav class="zk-card-reader-nav" aria-label="Adjacent cards in drawer">
              ${prevNote
                ? `<button type="button" onclick="zkOpenCard('${wsEscapeAttr(prevNote.id)}', '${wsEscapeAttr(activeDrawer.id)}')" class="zk-seq-btn">
                     <span class="zk-seq-label">← Previous Card</span>
                     <span class="zk-seq-title truncate">${prevNote.zettelId ? `${escapeHtmlSafely(prevNote.zettelId)} · ` : ''}${escapeHtmlSafely(prevNote.title || 'Untitled')}</span>
                   </button>`
                : `<div></div>`
              }
              ${nextNote
                ? `<button type="button" onclick="zkOpenCard('${wsEscapeAttr(nextNote.id)}', '${wsEscapeAttr(activeDrawer.id)}')" class="zk-seq-btn is-next">
                     <span class="zk-seq-label">Next Card →</span>
                     <span class="zk-seq-title truncate">${nextNote.zettelId ? `${escapeHtmlSafely(nextNote.zettelId)} · ` : ''}${escapeHtmlSafely(nextNote.title || 'Untitled')}</span>
                   </button>`
                : `<div></div>`
              }
            </nav>
          ` : ''}
        </article>
      `;
    }
  }

  const displayNotes = activeDrawer.notes;
  const showFolderBadge = activeDrawer.kind === 'all' || activeDrawer.kind === 'starred' || activeDrawer.kind === 'hubs' || activeDrawer.kind === 'tag';

  const topicsPanelHtml = zkDrawerMenuOpen
    ? `
      <div class="zk-topics-panel" aria-label="Filter by topic or keyword">
        <div class="zk-topics-row">
          <span class="zk-topics-label">Topics</span>
          ${hubNotes.length > 0 ? `
            <button
              type="button"
              onclick="zkOpenDrawer('__hubs__')"
              class="zk-drawer-pill is-hub-pill ${activeDrawer.id === '__hubs__' ? 'is-active' : ''}"
            >
              <span>Hubs</span>
              <span class="zk-drawer-pill-count">${hubNotes.length}</span>
            </button>
          ` : ''}
          ${drawers.map(d => (canEdit && d.kind === 'folder') ? `
            <span class="zk-folder-pill-group ${activeDrawer.id === d.id ? 'is-active' : ''} ${d.isHidden ? 'is-folder-hidden' : ''}">
              <button
                type="button"
                onclick="zkOpenDrawer('${wsEscapeAttr(d.id)}')"
                class="zk-drawer-pill ${activeDrawer.id === d.id ? 'is-active' : ''}"
              >
                <span>${d.isHidden ? '🔒 ' : ''}${escapeHtmlSafely(d.name)}</span>
                <span class="zk-drawer-pill-count">${d.notes.length}</span>
              </button>
              <button
                type="button"
                onclick="event.stopPropagation(); wsToggleFolderHidden('${wsEscapeAttr(d.id)}')"
                title="${d.isHidden ? 'Unhide entire folder' : 'Hide entire folder from visitors'}"
                aria-label="${d.isHidden ? 'Unhide folder' : 'Hide folder'} ${wsEscapeAttr(d.name)}"
                class="zk-folder-lock-btn ${d.isHidden ? 'is-locked' : ''}"
              >${d.isHidden ? '👁' : '🔒'}</button>
            </span>
          ` : `
            <button
              type="button"
              onclick="zkOpenDrawer('${wsEscapeAttr(d.id)}')"
              class="zk-drawer-pill ${activeDrawer.id === d.id ? 'is-active' : ''}"
            >
              <span>${escapeHtmlSafely(d.name)}</span>
              <span class="zk-drawer-pill-count">${d.notes.length}</span>
            </button>
          `).join('')}
        </div>
        ${keywordIndex.length > 0 ? `
          <div class="zk-topics-row">
            <span class="zk-topics-label">Tags</span>
            ${keywordIndex.map(item => `
              <button
                type="button"
                onclick="zkOpenDrawer('tag:${wsEscapeAttr(item.label)}')"
                class="zk-index-tag ${activeDrawer.id === `tag:${item.label}` ? 'is-active' : ''}"
              >
                <span>${escapeHtmlSafely(item.label)}</span>
                <span class="opacity-55">${item.count}</span>
              </button>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `
    : '';

  const animClass = zkDrawerAnimateIn ? 'is-pulling-out' : '';
  zkDrawerAnimateIn = false;
  const rulerTicksHtml = displayNotes.length > 1
    ? `
      <div class="zk-wheel-ruler" aria-hidden="true">
        <div class="zk-wheel-ticks">
          ${displayNotes.map((n, i) => `
            <button
              type="button"
              tabindex="-1"
              data-tick-idx="${i}"
              title="${wsEscapeAttr(n.title || 'Card')}"
              onclick="zkRollWheelTo(${i})"
              class="zk-wheel-tick"
            ></button>
          `).join('')}
        </div>
        <span id="zk-wheel-counter" class="zk-wheel-counter">01 / ${String(displayNotes.length).padStart(2, '0')}</span>
      </div>
    `
    : '';

  return `
    ${topicsPanelHtml}
    <div class="zk-wheel-area ${animClass}">
      ${displayNotes.length > 0
        ? `
          <div class="zk-wheel-stage">
            <div class="zk-wheel-spotlight" aria-hidden="true"></div>
            <div id="zk-wheel-viewport" class="zk-wheel-viewport" role="listbox" aria-label="Note cards wheel">
              ${displayNotes.map((n, i) => zkBuildWheelCardHtml(n, i, displayNotes, activeDrawer.id, showFolderBadge)).join('')}
            </div>
            ${rulerTicksHtml}
          </div>
        `
        : `<div class="zk-empty-state">No cards here yet.</div>`
      }
    </div>
  `;
}

function wsBuildZettelkastenHtml(vault, canEdit) {
  zkEnsureMomentsLoadedForBackrefs();
  const allNotes = wsGetVisibleNotes(vault, canEdit);
  if (zkActiveCardId && !allNotes.some(n => String(n.id) === String(zkActiveCardId))) {
    zkActiveCardId = null;
  }
  const starredCount = allNotes.filter(n => n.bookmarked).length;
  const hiddenCount = canEdit ? allNotes.filter(n => wsIsNoteHidden(n, vault)).length : 0;
  const activeDrawer = zkResolveActiveDrawer(vault, canEdit);
  const activeCard = zkActiveCardId ? allNotes.find(n => String(n.id) === String(zkActiveCardId)) : null;
  const isTopicFiltered = activeDrawer && (activeDrawer.kind === 'folder' || activeDrawer.kind === 'inbox' || activeDrawer.kind === 'hubs' || activeDrawer.kind === 'tag');

  return `
    <div class="zk-shell">
      <div class="zk-pill-bar">
        ${activeCard ? `
          <button
            type="button"
            onclick="zkCloseCard()"
            class="ios-glass-pill zk-pill-btn is-drawer"
          >
            <span aria-hidden="true">←</span>
            <span>Back</span>
          </button>
        ` : `
          <div class="zk-seg-toggle" role="tablist" aria-label="Notes filter">
            <button
              type="button"
              role="tab"
              aria-selected="${activeDrawer.kind === 'all' ? 'true' : 'false'}"
              onclick="zkOpenDrawer('__all__')"
              class="zk-seg-btn ${activeDrawer.kind === 'all' ? 'is-active' : ''}"
            >All</button>
            ${starredCount > 0 ? `
              <button
                type="button"
                role="tab"
                aria-selected="${activeDrawer.kind === 'starred' ? 'true' : 'false'}"
                onclick="zkOpenDrawer('__starred__')"
                class="zk-seg-btn ${activeDrawer.kind === 'starred' ? 'is-active' : ''}"
              >★ ${starredCount}</button>
            ` : ''}
          </div>

          ${isTopicFiltered ? `
            <button
              type="button"
              onclick="zkOpenDrawer('__all__')"
              title="Clear topic filter"
              class="ios-glass-pill zk-pill-btn is-active"
            >
              <span class="truncate max-w-[140px]">${escapeHtmlSafely(activeDrawer.name)}</span>
              <span>✕</span>
            </button>
          ` : ''}

          ${canEdit && (hiddenCount > 0 || activeDrawer.kind === 'hidden') ? `
            <button
              type="button"
              onclick="zkOpenDrawer('${activeDrawer.kind === 'hidden' ? '__all__' : '__hidden__'}')"
              class="ios-glass-pill zk-pill-btn ${activeDrawer.kind === 'hidden' ? 'is-hidden-filter-active' : 'text-amber-300/85'}"
            >
              <span>🔒 Hidden (${hiddenCount})</span>
            </button>
          ` : ''}

          <button
            type="button"
            onclick="zkToggleDrawerMenu()"
            class="ios-glass-pill zk-pill-btn ${zkDrawerMenuOpen ? 'is-active' : ''}"
            aria-expanded="${zkDrawerMenuOpen ? 'true' : 'false'}"
          >
            <span>Topics</span>
            <span class="opacity-60 text-[10px]" aria-hidden="true">${zkDrawerMenuOpen ? '▴' : '▾'}</span>
          </button>
        `}

        <button
          type="button"
          onclick="wsOpenGraphView()"
          title="Open Butterfly Knowledge Graph"
          class="ios-glass-pill zk-pill-btn"
        ><span>✦</span><span class="hidden sm:inline">Graph</span></button>

        ${!activeCard ? (() => {
          const eff = zkGetEffectiveWheelAudio();
          const modeIcon = eff.mode === 'music'
            ? `<span aria-hidden="true" class="text-[12px] leading-none">♪</span>`
            : (eff.mode === 'tick'
              ? `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>`
              : `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>`);
          // Public visitors: hide sound control completely (strictly follows Admin's cloud default)
          if (!canEdit) {
            return '';
          }
          // Admin: unified Note Wheel + Art Vinyl haptic/sound settings & Site Default
          const allMelodies = zkGetAllMelodies();
          const isMusicActive = eff.mode === 'music';
          const shortLabel = isMusicActive ? (eff.instrument === 'piano' ? 'Piano' : 'Box') : '';
          return `
            <div class="zk-sound-wrap">
              <button
                type="button"
                onclick="zkToggleSoundMenu(event)"
                title="Admin: Note & Art sound settings"
                aria-label="Note and Art sound settings"
                aria-expanded="${zkSoundMenuOpen ? 'true' : 'false'}"
                class="ios-glass-pill zk-pill-btn ${eff.mode === 'mute' && eff.artMode === 'mute' ? 'opacity-65' : ''} ${zkSoundMenuOpen ? 'is-active' : ''}"
              >
                ${modeIcon}
                ${shortLabel ? `<span class="hidden sm:inline">${shortLabel}</span>` : ''}
                <span class="opacity-55 text-[9px]" aria-hidden="true">${zkSoundMenuOpen ? '▴' : '▾'}</span>
              </button>
              ${zkSoundMenuOpen ? `
                <div class="zk-sound-popover" role="menu" aria-label="Note and Art sound settings">
                  <div class="zk-sound-section-label">Note Wheel</div>
                  <div class="zk-sound-options">
                    <button type="button" onclick="zkSelectWheelAudioMode('tick')" class="zk-sound-option ${eff.mode === 'tick' ? 'is-active' : ''}">
                      <span>◉ Haptic Tick</span>
                      ${eff.siteCfg.defaultMode === 'tick' ? `<span class="zk-sound-default-tag">Default</span>` : ''}
                    </button>
                    <button type="button" onclick="zkSelectWheelAudioMode('music', 'musicbox')" class="zk-sound-option ${isMusicActive && eff.instrument === 'musicbox' ? 'is-active' : ''}">
                      <span>♪ Music Box</span>
                      ${eff.siteCfg.defaultMode === 'music' && eff.siteCfg.instrument === 'musicbox' ? `<span class="zk-sound-default-tag">Default</span>` : ''}
                    </button>
                    <button type="button" onclick="zkSelectWheelAudioMode('music', 'piano')" class="zk-sound-option ${isMusicActive && eff.instrument === 'piano' ? 'is-active' : ''}">
                      <span>♫ Soft Felt Piano</span>
                      ${eff.siteCfg.defaultMode === 'music' && eff.siteCfg.instrument === 'piano' ? `<span class="zk-sound-default-tag">Default</span>` : ''}
                    </button>
                    <button type="button" onclick="zkSelectWheelAudioMode('mute')" class="zk-sound-option ${eff.mode === 'mute' ? 'is-active' : ''}">
                      <span>✕ Mute</span>
                      ${eff.siteCfg.defaultMode === 'mute' ? `<span class="zk-sound-default-tag">Default</span>` : ''}
                    </button>
                  </div>

                  ${isMusicActive ? `
                    <div class="zk-sound-divider"></div>
                    <div class="zk-sound-section-label">Melody</div>
                    <div class="zk-sound-melody-list">
                      ${allMelodies.map(m => `
                        <div class="zk-sound-melody-row ${eff.melodyId === m.id ? 'is-active' : ''}">
                          <button type="button" onclick="zkSelectWheelMelody('${wsEscapeAttr(m.id)}')" class="zk-sound-melody-btn truncate">
                            <span>${escapeHtmlSafely(m.name)}</span>
                          </button>
                          ${canEdit && !m.builtin ? `<button type="button" onclick="zkDeleteCustomMelody('${wsEscapeAttr(m.id)}', event)" title="Delete melody" class="zk-sound-melody-del">✕</button>` : ''}
                        </div>
                      `).join('')}
                    </div>
                  ` : ''}

                  <div class="zk-sound-divider"></div>
                  <div class="zk-sound-section-label">Art Vinyl</div>
                  <div class="zk-sound-options">
                    <button type="button" onclick="zkSelectArtWheelMode('tick')" class="zk-sound-option ${eff.artMode === 'tick' ? 'is-active' : ''}">
                      <span>◉ Haptic Tick</span>
                      ${eff.siteCfg.artMode === 'tick' ? `<span class="zk-sound-default-tag">Default</span>` : ''}
                    </button>
                    <button type="button" onclick="zkSelectArtWheelMode('mute')" class="zk-sound-option ${eff.artMode === 'mute' ? 'is-active' : ''}">
                      <span>✕ Off</span>
                      ${eff.siteCfg.artMode === 'mute' ? `<span class="zk-sound-default-tag">Default</span>` : ''}
                    </button>
                  </div>

                  ${canEdit ? `
                    <div class="zk-sound-divider"></div>
                    <div class="zk-sound-admin-actions">
                      <button type="button" onclick="zkSaveWheelAudioSiteDefault()" class="zk-sound-btn-primary">
                        ${zkSoundSaveState || 'Save as Site Default'}
                      </button>
                      <button type="button" onclick="zkToggleAddMelodyForm()" class="zk-sound-btn-ghost">
                        ${zkMelodyAddOpen ? 'Cancel' : '+ Add Melody'}
                      </button>
                    </div>
                    ${zkMelodyAddOpen ? `
                      <div class="zk-sound-admin-box">
                        <input
                          id="zk-melody-name-input"
                          type="text"
                          maxlength="48"
                          value="${wsEscapeAttr(zkMelodyDraft.name)}"
                          placeholder="Song title (e.g. Castle in the Sky)"
                          class="zk-sound-form-input"
                        />
                        <label class="zk-sound-midi-label">
                          <span>↑ Import .mid File</span>
                          <input type="file" accept=".mid,.midi" onchange="zkHandleMidiFileImport(event)" class="hidden" />
                        </label>
                        <textarea
                          id="zk-melody-notes-input"
                          rows="3"
                          placeholder="Or paste notes: F#5 E5 D5 C#5 B4 A4..."
                          class="zk-sound-form-input"
                        >${escapeHtmlSafely(zkMelodyDraft.notes)}</textarea>
                        ${zkMelodyDraft.status ? `<div class="zk-sound-status">${escapeHtmlSafely(zkMelodyDraft.status)}</div>` : ''}
                        <div class="flex items-center gap-1.5">
                          <button type="button" onclick="zkPreviewDraftMelody()" class="zk-sound-btn-ghost flex-1">Preview</button>
                          <button type="button" onclick="zkSaveCustomMelody()" class="zk-sound-btn-primary flex-1">Save Song</button>
                        </div>
                      </div>
                    ` : ''}
                  ` : ''}
                </div>
              ` : ''}
            </div>
          `;
        })() : ''}

        ${canEdit ? `
          <button
            type="button"
            onclick="wsSwitchToObsidian(${activeCard ? `'${wsEscapeAttr(activeCard.id)}'` : 'null'})"
            class="ios-glass-pill zk-pill-btn is-accent"
          >✎ <span class="hidden sm:inline">Obsidian</span></button>
        ` : ''}
      </div>

      <div id="zk-dynamic-body" class="zk-body">
        ${zkBuildDynamicBodyHtml(vault, canEdit)}
      </div>
    </div>
  `;
}

function wsCreateDefaultVault() {
  const now = Date.now();
  const fRough = 'ws-f-rough';
  const fSource = 'ws-f-source';
  const fPerm = 'ws-f-perm';
  return {
    folders: [
      { id: fRough, name: '00_Rough Idea', collapsed: false },
      { id: fSource, name: '10_Source Note', collapsed: false },
      { id: fPerm, name: '20_Permanent Note', collapsed: false }
    ],
    notes: [
      {
        id: 'ws-n-welcome',
        title: 'Welcome to Notes',
        folderId: null,
        bookmarked: true,
        updatedAt: now,
        content: `# Welcome to Rudy's Markdown Vault\n\nThis is an **Obsidian-inspired** Markdown workspace for English learning, thinking models, and math notes.\n\n## Highlights\n- Type \`[[\` to link connected notes, such as [[English Learning Hub]] or [[Active Recall]].\n- Embed external **images**, **videos** (MP4, YouTube, Vimeo, Bilibili), **audio**, and **webpages** directly inside Markdown.\n- Click the **Graph** button in the left ribbon to watch every note turn into a golden butterfly and form the knowledge constellation.\n\n> [!tip] Quick Embed Syntax\n> - Image: \`![Caption](https://example.com/photo.jpg)\`\n> - Video: \`@[video](https://youtu.be/VIDEO_ID)\` or \`![Clip](https://example.com/clip.mp4)\`\n> - Audio: \`@[audio|Track Title](https://example.com/audio.mp3)\`\n> - Webpage: \`@[web|460](https://example.com)\`\n\n- [x] Organize notes with folders and bookmarks\n- [x] Connect ideas with [[Sentence Rhythm]]\n- [ ] Explore the Butterfly Graph View\n`
      },
      {
        id: 'ws-n-hub',
        title: 'English Learning Hub',
        folderId: fPerm,
        bookmarked: true,
        updatedAt: now - 60000,
        content: `# English Learning Hub\n\nFluency grows when expressions are connected into a living network rather than memorized as isolated word lists.\n\n## Core Pillars\n1. Use [[Sentence Rhythm]] to master natural chunks and cadence.\n2. Practice [[Active Recall]] instead of passive re-reading.\n3. Return to [[Welcome to Notes]] for workspace tips.\n\n#english #moc`
      },
      {
        id: 'ws-n-rhythm',
        title: 'Sentence Rhythm',
        folderId: fSource,
        bookmarked: false,
        updatedAt: now - 120000,
        content: `# Sentence Rhythm\n\n> "To cut a long story short, consistency beats intensity every single time."\n\n## Key Patterns\n- **Discourse markers**: \`To cut a long story short\`, \`That being said\`\n- **Parallel structure**: ==consistency beats intensity==\n\nRelated: [[English Learning Hub]] · [[Active Recall]]\n\n#chunking #speaking`
      },
      {
        id: 'ws-n-recall',
        title: 'Active Recall',
        folderId: fRough,
        bookmarked: false,
        updatedAt: now - 180000,
        content: `# Active Recall\n\nClose the book and explain the concept in your own words before checking the source.\n\n- Pair with [[English Learning Hub]]: write 3 original sentences using today's chunks.\n- Review patterns inside [[Sentence Rhythm]].\n\n#learning #memory`
      }
    ],
    openTabIds: ['ws-n-welcome'],
    activeNoteId: 'ws-n-welcome',
    mode: 'preview',
    sidebarTab: 'files',
    sidebarOpen: true,
    sortOrder: 'manual',
    searchQuery: ''
  };
}

function wsLoadUiPrefs() {
  try {
    const raw = localStorage.getItem(WS_UI_PREFS_KEY);
    if (raw) return JSON.parse(raw) || {};
  } catch (_e) {}
  return {};
}

function wsSaveUiPrefs() {
  if (!wsVault) return;
  try {
    localStorage.setItem(WS_UI_PREFS_KEY, JSON.stringify({
      sortPrefsVersion: 2,
      sidebarOpen: wsVault.sidebarOpen,
      sidebarTab: wsVault.sidebarTab,
      sortOrder: wsVault.sortOrder || 'manual',
      mode: wsCanEditVault() ? wsVault.mode : 'preview'
    }));
  } catch (_e) {}
}

function wsLoadVault() {
  if (wsVault) return wsVault;
  const prefs = wsLoadUiPrefs();
  const validSortOrders = ['manual', 'asc', 'desc', 'recent'];
  const preferredSort = (prefs && prefs.sortPrefsVersion === 2 && validSortOrders.includes(prefs.sortOrder))
    ? prefs.sortOrder
    : 'manual';
  try {
    const raw = localStorage.getItem(WS_VAULT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.notes) && Array.isArray(parsed.folders)) {
        wsVault = parsed;
        wsVault.folders = wsVault.folders.map(f => ({
          ...f,
          hidden: Boolean(f && f.hidden)
        }));
        wsVault.notes = wsVault.notes.map(n => ({
          ...n,
          zettelId: typeof n.zettelId === 'string' ? n.zettelId.trim() : '',
          zettelType: wsNormalizeZettelType(n.zettelType),
          source: typeof n.source === 'string' ? n.source.trim() : '',
          hidden: Boolean(n.hidden || n.isDraft),
          isDraft: Boolean(n.hidden || n.isDraft),
          bookmarked: Boolean(n.bookmarked)
        }));
        if (!Array.isArray(wsVault.openTabIds)) wsVault.openTabIds = [];
        wsVault.mode = wsCanEditVault() ? (prefs.mode || wsVault.mode || 'edit') : 'preview';
        wsVault.sidebarTab = prefs.sidebarTab || wsVault.sidebarTab || 'files';
        wsVault.sidebarOpen = typeof prefs.sidebarOpen === 'boolean' ? prefs.sidebarOpen : true;
        wsVault.sortOrder = validSortOrders.includes(wsVault.sortOrder) ? wsVault.sortOrder : preferredSort;
        if (prefs && prefs.sortPrefsVersion === 2 && validSortOrders.includes(prefs.sortOrder)) {
          wsVault.sortOrder = prefs.sortOrder;
        }
        if (typeof wsVault.searchQuery !== 'string') wsVault.searchQuery = '';
        return wsVault;
      }
    }
  } catch (_err) {}
  wsVault = wsCreateDefaultVault();
  wsVault.sidebarOpen = typeof prefs.sidebarOpen === 'boolean' ? prefs.sidebarOpen : true;
  wsVault.sortOrder = preferredSort;
  wsVault.mode = wsCanEditVault() ? (prefs.mode || 'edit') : 'preview';
  return wsVault;
}

function wsSaveLocalCacheOnly() {
  if (!wsVault) return;
  wsSaveUiPrefs();
  try {
    localStorage.setItem(WS_VAULT_STORAGE_KEY, JSON.stringify({
      folders: wsVault.folders,
      notes: wsVault.notes,
      openTabIds: wsVault.openTabIds,
      activeNoteId: wsVault.activeNoteId,
      sortOrder: wsVault.sortOrder || 'manual'
    }));
  } catch (_err) {}
}

/**
 * Persists content mutations. Strict guard: unauthorized visitors can NEVER save or mutate vault content.
 * Logged-in changes are cached locally and synced to Cloudflare R2 (/work-notes).
 */
function wsSaveVault(immediateCloudSync = false) {
  if (!wsVault || !wsCanEditVault()) return;
  wsVaultDirtyForCloud = true;
  wsCloudSyncState = 'SAVING...';
  wsUpdateCloudSyncBadge();

  if (wsLocalSaveTimer) {
    clearTimeout(wsLocalSaveTimer);
    wsLocalSaveTimer = null;
  }
  if (wsCloudSyncTimer) {
    clearTimeout(wsCloudSyncTimer);
    wsCloudSyncTimer = null;
  }

  if (immediateCloudSync) {
    wsSaveLocalCacheOnly();
    wsPushVaultToR2(false);
  } else {
    wsLocalSaveTimer = setTimeout(() => {
      wsLocalSaveTimer = null;
      wsSaveLocalCacheOnly();
    }, 300);
    wsCloudSyncTimer = setTimeout(() => {
      wsCloudSyncTimer = null;
      wsPushVaultToR2(false);
    }, 1500);
  }
}

function wsFlushPendingSaves(useKeepalive = false) {
  if (!wsVault || !wsCanEditVault()) return;
  if (wsLocalSaveTimer) {
    clearTimeout(wsLocalSaveTimer);
    wsLocalSaveTimer = null;
    wsSaveLocalCacheOnly();
  }
  if (wsCloudSyncTimer || wsVaultDirtyForCloud) {
    if (wsCloudSyncTimer) {
      clearTimeout(wsCloudSyncTimer);
      wsCloudSyncTimer = null;
    }
    wsPushVaultToR2(useKeepalive);
  }
}

function wsUpdateCloudSyncBadge() {
  const el = document.getElementById('ws-cloud-sync-badge');
  if (!el) return;
  el.textContent = wsCloudSyncState || 'R2 SYNCED';
}

function wsApplyPendingDeepLinkIfAny() {
  if (!wsPendingDeepLinkNoteId || !wsVault) return false;
  const target = wsVault.notes.find(n => n.id === wsPendingDeepLinkNoteId);
  if (!target || !wsCanViewNote(target)) return false;
  wsVault.activeNoteId = target.id;
  if (!wsVault.openTabIds.includes(target.id)) {
    wsVault.openTabIds.push(target.id);
  }
  zkActiveCardId = target.id;
  zkOpenDrawerId = target.folderId || '__inbox__';
  zkSearchQuery = '';
  wsPendingDeepLinkNoteId = null;
  return true;
}

async function wsFetchVaultFromR2(force = false) {
  wsHasFetchedCloudVault = true;
  wsLoadVault();
  try {
    const token = typeof getAuthorAccessTokenSafe === 'function' ? await getAuthorAccessTokenSafe() : '';
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/work-notes`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: 'no-store'
    });
    if (!res.ok) return;
    const data = await res.json();
    if (wsVaultDirtyForCloud) return;
    if (data && Array.isArray(data.notes) && Array.isArray(data.folders)) {
      // Only overwrite local default seed if R2 actually holds saved notes/folders
      if (data.notes.length > 0 || data.folders.length > 0 || force) {
        wsVault.folders = data.folders.map(f => ({
          id: f.id,
          name: f.name || 'Untitled Folder',
          collapsed: Boolean(f.collapsed),
          hidden: Boolean(f.hidden)
        }));
        wsVault.notes = data.notes.map(n => {
          const isHidden = Boolean(n.hidden || n.isDraft);
          return {
            id: n.id,
            zettelId: typeof n.zettelId === 'string' ? n.zettelId.trim() : '',
            zettelType: wsNormalizeZettelType(n.zettelType),
            source: typeof n.source === 'string' ? n.source.trim() : '',
            hidden: isHidden,
            isDraft: isHidden,
            title: n.title || 'Untitled',
            folderId: n.folderId || null,
            bookmarked: Boolean(n.bookmarked),
            updatedAt: n.updatedAt || Date.now(),
            content: typeof n.content === 'string' ? n.content : ''
          };
        });
        if (typeof data.sortOrder === 'string' && ['manual', 'asc', 'desc', 'recent'].includes(data.sortOrder)) {
          wsVault.sortOrder = data.sortOrder;
        }
        wsApplyPendingDeepLinkIfAny();
        if (!wsVault.activeNoteId || !wsVault.notes.some(n => n.id === wsVault.activeNoteId)) {
          wsVault.activeNoteId = wsVault.notes[0] ? wsVault.notes[0].id : null;
        }
        wsVault.openTabIds = (wsVault.openTabIds || []).filter(id => wsVault.notes.some(n => n.id === id));
        if (wsVault.activeNoteId && !wsVault.openTabIds.includes(wsVault.activeNoteId)) {
          wsVault.openTabIds.push(wsVault.activeNoteId);
        }
        wsSaveLocalCacheOnly();
        if (wsIsWorkspaceVisible()) {
          wsRenderWorkspace();
          if (typeof syncRouteHash === 'function') syncRouteHash(false);
          if (typeof updateDocumentTitle === 'function') updateDocumentTitle();
        } else if (typeof currentView !== 'undefined' && currentView === 'chapter' && activeBookId === 'moment' && typeof refreshMomentLinkedNoteSlots === 'function') {
          refreshMomentLinkedNoteSlots();
        } else if (typeof currentView !== 'undefined' && currentView === 'chapter' && activeBookId === 'profile' && typeof refreshProfileHeatmapIfVisible === 'function') {
          refreshProfileHeatmapIfVisible();
        }
      }
    }
  } catch (err) {
    console.warn('Cloud vault sync skipped:', err);
  }
}

async function wsPushVaultToR2(useKeepalive = false) {
  if (!wsCanEditVault() || !wsVault) return;
  const client = typeof ensureSupabaseClient === 'function' ? ensureSupabaseClient() : null;
  if (!client) return;
  try {
    const { data: sessionData } = await client.auth.getSession();
    const accessToken = sessionData && sessionData.session ? sessionData.session.access_token : '';
    if (!accessToken) return;
    const payload = {
      sortOrder: wsVault.sortOrder || 'manual',
      folders: wsVault.folders.map(f => ({ id: f.id, name: f.name, collapsed: Boolean(f.collapsed), hidden: Boolean(f.hidden) })),
      notes: wsVault.notes.map(n => {
        const isHidden = Boolean(n.hidden || n.isDraft);
        return {
          id: n.id,
          zettelId: typeof n.zettelId === 'string' ? n.zettelId.trim() : '',
          zettelType: wsNormalizeZettelType(n.zettelType),
          source: typeof n.source === 'string' ? n.source.trim() : '',
          hidden: isHidden,
          isDraft: isHidden,
          title: n.title,
          folderId: n.folderId || null,
          bookmarked: Boolean(n.bookmarked),
          updatedAt: n.updatedAt || Date.now(),
          content: n.content || ''
        };
      })
    };
    const bodyStr = JSON.stringify(payload);
    wsVaultDirtyForCloud = false;
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/work-notes`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: bodyStr,
      keepalive: Boolean(useKeepalive && bodyStr.length < 60000)
    });
    if (!res.ok) wsVaultDirtyForCloud = true;
    wsCloudSyncState = res.ok ? 'R2 SYNCED' : 'SYNC RETRY';
  } catch (_e) {
    wsVaultDirtyForCloud = true;
    wsCloudSyncState = 'LOCAL DRAFT';
  }
  wsUpdateCloudSyncBadge();
}

function wsGetActiveNote() {
  const vault = wsLoadVault();
  if (!vault.activeNoteId) return null;
  return vault.notes.find(n => n.id === vault.activeNoteId) || null;
}

function wsEscapeAttr(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function wsDecodeHtmlEntities(htmlStr) {
  const s = String(htmlStr || '');
  if (s.indexOf('&') === -1) return s;
  const ta = document.createElement('textarea');
  ta.innerHTML = s;
  return ta.value;
}

function wsNormalizeTitleKey(str) {
  return String(str || '')
    .trim()
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function wsFindNoteByTitle(title) {
  const vault = wsLoadVault();
  const rawTarget = String(title || '').trim().toLowerCase();
  if (!rawTarget) return null;
  const exact = vault.notes.find(n => (n.title || '').trim().toLowerCase() === rawTarget);
  if (exact) return exact;
  const normTarget = wsNormalizeTitleKey(title);
  return vault.notes.find(n => wsNormalizeTitleKey(n.title) === normTarget) || null;
}

function wsExtractWikilinkTitles(content) {
  const matches = [];
  const seen = new Set();
  // Ignore code fences and external URL embeds ![[https://...]] (no lookbehind for full Safari compatibility)
  const cleaned = (content || '').replace(/```[\s\S]*?```/g, '');
  const regex = /(!?)\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
  let m;
  while ((m = regex.exec(cleaned)) !== null) {
    if (m[1] === '!') continue;
    const name = m[2].trim();
    const key = wsNormalizeTitleKey(name);
    if (name && !/^https?:\/\//i.test(name) && !seen.has(key)) {
      seen.add(key);
      matches.push(name);
    }
  }
  return matches;
}

function wsGetBacklinksForNote(note) {
  if (!note) return [];
  const vault = wsLoadVault();
  const target = wsNormalizeTitleKey(note.title);
  return vault.notes.filter(other => {
    if (other.id === note.id) return false;
    const links = wsExtractWikilinkTitles(other.content);
    return links.some(l => wsNormalizeTitleKey(l) === target);
  });
}

function wsGetUniqueNoteTitle(base = 'Untitled') {
  const vault = wsLoadVault();
  const existing = new Set(vault.notes.map(n => (n.title || '').trim().toLowerCase()));
  if (!existing.has(base.toLowerCase())) return base;
  let idx = 1;
  while (existing.has(`${base} ${idx}`.toLowerCase())) {
    idx += 1;
  }
  return `${base} ${idx}`;
}

function wsGetFolderName(folderId) {
  if (!folderId) return '';
  const vault = wsLoadVault();
  const f = vault.folders.find(x => x.id === folderId);
  return f ? f.name : '';
}

function wsSortNotes(notesList) {
  const vault = wsLoadVault();
  const list = [...notesList];
  if (vault.sortOrder === 'manual') {
    return list;
  }
  if (vault.sortOrder === 'desc') {
    list.sort((a, b) => (b.title || '').localeCompare(a.title || '', 'en'));
  } else if (vault.sortOrder === 'recent') {
    list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } else {
    list.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'en'));
  }
  return list;
}

function wsSortFolders(foldersList) {
  const vault = wsLoadVault();
  const list = [...foldersList];
  if (vault.sortOrder === 'asc') {
    list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'en'));
  } else if (vault.sortOrder === 'desc') {
    list.sort((a, b) => (b.name || '').localeCompare(a.name || '', 'en'));
  }
  return list;
}

/**
 * Snapshots the currently displayed sort order into vault.folders / vault.notes
 * before applying a manual reorder so nothing unexpectedly jumps.
 */
function wsBakeCurrentSortIntoManualOrder(vault) {
  if (!vault || vault.sortOrder === 'manual') return;
  const orderedFolders = wsSortFolders(vault.folders);
  const folderIdSet = new Set(orderedFolders.map(f => f.id));
  const bakedNotes = [];
  orderedFolders.forEach(folder => {
    const fNotes = wsSortNotes(vault.notes.filter(n => n.folderId === folder.id));
    bakedNotes.push(...fNotes);
  });
  const rootNotes = wsSortNotes(vault.notes.filter(n => !n.folderId || !folderIdSet.has(n.folderId)));
  bakedNotes.push(...rootNotes);
  vault.folders = orderedFolders;
  vault.notes = bakedNotes;
  vault.sortOrder = 'manual';
  wsSaveUiPrefs();
}

/**
 * Builds the root HTML shell for the Work & Study Obsidian Workspace.
 */
function buildWorkStudyHtml() {
  wsLoadVault();
  return `<div id="ws-obsidian-root" class="ws-obsidian-shell"></div>`;
}

function initWorkStudyWorkspace() {
  wsLoadVault();
  wsApplyPendingDeepLinkIfAny();
  if (window.innerWidth < 768 && !wsMobileSidebarInitialized) {
    wsMobileSidebarInitialized = true;
    wsVault.sidebarOpen = false;
  }
  if (!wsHasFetchedCloudVault) {
    wsFetchVaultFromR2();
  }
  wsBindGlobalEventsOnce();
  wsRenderWorkspace({ resetContentScroll: true });
}

function wsBindGlobalEventsOnce() {
  if (wsGlobalEventsBound) return;
  wsGlobalEventsBound = true;

  document.addEventListener('click', (e) => {
    const menu = document.getElementById('ws-context-menu');
    if (menu && !menu.classList.contains('hidden') && !menu.contains(e.target)) {
      wsHideContextMenu();
    }
    const mobileMoreWrap = document.getElementById('ws-mobile-more-wrap');
    if (wsMobileMoreOpen && mobileMoreWrap && !mobileMoreWrap.contains(e.target)) {
      wsCloseMobileMoreMenu();
    }
    const pop = document.getElementById('ws-wikilink-popup');
    const ta = document.getElementById('ws-editor-textarea');
    if (pop && !pop.classList.contains('hidden') && !pop.contains(e.target) && e.target !== ta) {
      wsCloseWikilinkPopup();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (e.defaultPrevented) return;
      const globalBlockingIds = [
        'global-search-modal',
        'image-lightbox-modal',
        'art-review-modal',
        'admin-settings-modal',
        'visitor-logs-modal',
        'author-login-modal',
        'butterfly-bubble-modal',
        'friend-detail-modal',
        'direct-message-modal',
        'vinyl-sheet-backdrop'
      ];
      const hasGlobalModalOpen =
        globalBlockingIds.some((id) => {
          const el = document.getElementById(id);
          return Boolean(el && !el.classList.contains('hidden'));
        }) ||
        (typeof isFriendsSkyOpen !== 'undefined' && isFriendsSkyOpen) ||
        (typeof psOverlayOpen !== 'undefined' && psOverlayOpen);
      if (hasGlobalModalOpen) return;
      wsHideContextMenu();
      wsCloseMobileMoreMenu();
      wsCloseMoveModal();
      wsCloseWikilinkPopup();
      if (wsEmbedInsertType) {
        wsEmbedInsertType = null;
        wsRenderWorkspace();
      }
      if (wsGraphOpen) {
        wsCloseGraphView();
      } else if (wsIsFullscreen) {
        wsToggleFullscreen(false);
      } else if (wsIsWorkspaceVisible() && (!wsCanEditVault() || wsViewSurface === 'cabinet')) {
        if (zkActiveCardId) {
          zkCloseCard();
        } else if (zkDrawerMenuOpen || zkTagIndexOpen) {
          zkDrawerMenuOpen = false;
          zkTagIndexOpen = false;
          wsRenderWorkspace();
        }
      }
    } else if (wsIsWorkspaceVisible() && (!wsCanEditVault() || wsViewSurface === 'cabinet') && !zkActiveCardId) {
      const activeTag = document.activeElement ? document.activeElement.tagName : '';
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        zkMovePeekByDelta(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        zkMovePeekByDelta(-1);
      } else if (e.key === 'Enter' && zkPeekedCardId) {
        e.preventDefault();
        zkOpenCard(zkPeekedCardId);
      }
    }
  });

  window.addEventListener('pagehide', () => wsFlushPendingSaves(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      wsFlushPendingSaves(true);
    }
  });
}

function wsRenderWorkspace(options = {}) {
  const root = document.getElementById('ws-obsidian-root');
  if (!root) return;
  const prevSidebarScroll = document.getElementById('ws-sidebar-scroll')?.scrollTop || 0;
  const prevPreviewScroll = options.resetContentScroll ? 0 : (document.getElementById('ws-preview-body')?.scrollTop || 0);
  const prevEditorScroll = options.resetContentScroll ? 0 : (document.getElementById('ws-editor-textarea')?.scrollTop || 0);

  root.classList.toggle('is-fullscreen', wsIsFullscreen);
  root.setAttribute('data-ws-theme', wsGetThemeMode());
  const vault = wsLoadVault();
  const canEdit = wsCanEditVault();

  // Force visitors strictly into Zettelkasten Cabinet view; Admin defaults to Cabinet with Obsidian toggle
  const showCabinet = !canEdit || wsViewSurface === 'cabinet';
  root.classList.toggle('is-zk-mode', showCabinet);
  if (typeof applyWorkWideLayout === 'function') {
    applyWorkWideLayout(!showCabinet);
  }
  if (typeof syncMobileWheelScreenLock === 'function') {
    syncMobileWheelScreenLock();
  }
  if (typeof syncButterflyToCloseButton === 'function') {
    requestAnimationFrame(() => syncButterflyToCloseButton(false));
  }
  if (typeof syncFolioCloseButtonTooltip === 'function') {
    syncFolioCloseButtonTooltip();
  }

  // Force visitors strictly into Reading Mode & clear any admin-only drafts
  if (!canEdit) {
    wsViewSurface = 'cabinet';
    wsRenameTarget = null;
    wsNewFolderDraft = false;
    wsEmbedInsertType = null;
    wsReorderMode = false;
    wsDragItem = null;
    wsHideContextMenu();
    wsCloseMoveModal();
  }

  if (showCabinet) {
    root.classList.remove('is-fullscreen');
    root.innerHTML = wsBuildZettelkastenHtml(vault, canEdit);
    if (!zkActiveCardId) {
      zkMountWheelViewport();
    }
    return;
  }

  const activeNote = wsGetActiveNote();

  // Ensure openTabIds only contains valid note IDs
  vault.openTabIds = vault.openTabIds.filter(id => vault.notes.some(n => n.id === id));
  if (activeNote && !vault.openTabIds.includes(activeNote.id)) {
    vault.openTabIds.push(activeNote.id);
  }

  const sidebarHtml = wsBuildSidebarHtml(vault, canEdit);
  const editorHtml = wsBuildEditorPaneHtml(vault, activeNote, canEdit);

  root.innerHTML = `
    <!-- Far-Left Obsidian Activity Ribbon -->
    <aside class="ws-ribbon" aria-label="Workspace Ribbon">
      <button
        id="ws-ribbon-sidebar-btn"
        type="button"
        onclick="wsToggleSidebar()"
        title="${vault.sidebarOpen ? 'Collapse Sidebar' : 'Expand Sidebar'}"
        aria-label="${vault.sidebarOpen ? 'Collapse Sidebar' : 'Expand Sidebar'}"
        class="ws-ribbon-btn ${vault.sidebarOpen ? 'is-active' : ''}"
      >
        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="3" width="18" height="18" rx="2"></rect>
          <line x1="9" y1="3" x2="9" y2="21"></line>
        </svg>
      </button>

      <button
        type="button"
        onclick="wsOpenGraphView()"
        title="Open Knowledge Graph"
        aria-label="Open Knowledge Graph"
        class="ws-ribbon-btn ws-graph-trigger"
      >
        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="6" cy="6" r="2.3"></circle>
          <circle cx="18" cy="7" r="2.3"></circle>
          <circle cx="12" cy="18" r="2.3"></circle>
          <line x1="8" y1="6.8" x2="15.7" y2="7"></line>
          <line x1="7.3" y1="8" x2="10.8" y2="15.9"></line>
          <line x1="16.6" y1="8.9" x2="13.2" y2="15.9"></line>
        </svg>
      </button>

      ${canEdit ? `
        <button
          type="button"
          onclick="wsSwitchToCabinet()"
          title="Back to Zettelkasten Cabinet"
          aria-label="Back to Zettelkasten Cabinet"
          class="ws-ribbon-btn"
        >
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="4" width="18" height="7" rx="1.5"></rect>
            <rect x="3" y="13" width="18" height="7" rx="1.5"></rect>
            <line x1="9" y1="7.5" x2="15" y2="7.5"></line>
            <line x1="9" y1="16.5" x2="15" y2="16.5"></line>
          </svg>
        </button>

        <button
          type="button"
          onclick="wsCreateNote(null)"
          title="New Note"
          aria-label="New Note"
          class="ws-ribbon-btn"
        >
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 20h9"></path>
            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
          </svg>
        </button>
      ` : ''}


      <div class="mt-auto text-[9px] font-mono-code text-white/25 select-none" title="Total Notes">
        ${vault.notes.length}
      </div>
    </aside>

    <!-- Mobile Sidebar Click-Outside Backdrop -->
    <div
      id="ws-mobile-backdrop"
      onclick="wsToggleSidebar()"
      class="ws-mobile-backdrop ${vault.sidebarOpen ? 'is-open' : ''}"
    ></div>

    <!-- Left Sidebar (Smooth CSS Collapse Transition, Fixed-Width Inner Container) -->
    <aside id="ws-sidebar-pane" class="ws-sidebar ${vault.sidebarOpen ? '' : 'is-collapsed'}">
      <div class="ws-sidebar-inner">
        ${sidebarHtml}
      </div>
    </aside>

    <!-- Main Editor / Reading Pane -->
    <section class="ws-editor-main">
      ${editorHtml}
    </section>
  `;

  wsBindEditorDynamicEvents();
  if (canEdit && wsRenameTarget) {
    const inp = document.getElementById('ws-inline-rename-input');
    if (inp) {
      inp.focus();
      inp.select();
    }
  }
  if (canEdit && wsNewFolderDraft) {
    const finp = document.getElementById('ws-new-folder-input');
    if (finp) {
      finp.focus();
    }
  }
  if (canEdit && wsEmbedInsertType) {
    const uinp = document.getElementById('ws-embed-url-input');
    if (uinp) uinp.focus();
  }

  const nextSidebarScroll = document.getElementById('ws-sidebar-scroll');
  if (nextSidebarScroll) nextSidebarScroll.scrollTop = prevSidebarScroll;
  const nextPreviewBody = document.getElementById('ws-preview-body');
  if (nextPreviewBody) nextPreviewBody.scrollTop = prevPreviewScroll;
  const nextEditorTa = document.getElementById('ws-editor-textarea');
  if (nextEditorTa) nextEditorTa.scrollTop = prevEditorScroll;
}

function wsBuildSearchResultsHtml(vault) {
  const q = (vault.searchQuery || '').trim().toLowerCase();
  const matches = q
    ? vault.notes.filter(n =>
        (n.title || '').toLowerCase().includes(q) ||
        (n.content || '').toLowerCase().includes(q)
      )
    : wsSortNotes(vault.notes);

  return matches.length > 0
    ? matches.map(n => {
        const isAct = vault.activeNoteId === n.id;
        const snippet = (n.content || '').replace(/[#*`>\[\]@]/g, '').trim().slice(0, 58);
        return `
          <div
            data-ws-note-id="${n.id}"
            onclick="wsOpenNote('${n.id}')"
            class="ws-tree-item flex-col !items-start !gap-0.5 py-2 ${isAct ? 'is-active' : ''}"
          >
            <div class="w-full truncate text-[13px] font-medium">${escapeHtmlSafely(n.title)}</div>
            <div class="w-full truncate text-[11px] text-white/40">${escapeHtmlSafely(snippet || 'Empty note')}</div>
          </div>
        `;
      }).join('')
    : `<div class="px-3 py-8 text-center text-xs text-white/40">No matching notes found</div>`;
}

function wsBuildSidebarHtml(vault, canEdit) {
  const bookmarkedCount = vault.notes.filter(n => n.bookmarked).length;
  const tabsBar = `
    <div class="ws-sidebar-tabs">
      <button
        type="button"
        onclick="wsSwitchSidebarTab('files')"
        title="Files"
        class="ws-sidebar-tab ${vault.sidebarTab === 'files' ? 'is-active' : ''}"
      >
        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
        </svg>
      </button>
      <button
        type="button"
        onclick="wsSwitchSidebarTab('search')"
        title="Search"
        class="ws-sidebar-tab ${vault.sidebarTab === 'search' ? 'is-active' : ''}"
      >
        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="11" cy="11" r="7"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
      </button>
      <button
        type="button"
        onclick="wsSwitchSidebarTab('bookmarks')"
        title="Bookmarks"
        class="ws-sidebar-tab ${vault.sidebarTab === 'bookmarks' ? 'is-active' : ''}"
      >
        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
        </svg>
        ${bookmarkedCount > 0 ? `<span class="font-mono-code text-[9px] opacity-80">${bookmarkedCount}</span>` : ''}
      </button>
    </div>
  `;

  if (vault.sidebarTab === 'bookmarks') {
    const starred = wsSortNotes(vault.notes.filter(n => n.bookmarked));
    const listHtml = starred.length > 0
      ? starred.map(n => {
          const isAct = vault.activeNoteId === n.id;
          const folderLabel = wsGetFolderName(n.folderId);
          return `
            <div
              data-ws-note-id="${n.id}"
              onclick="wsOpenNote('${n.id}')"
              ${canEdit ? `oncontextmenu="wsShowContextMenu(event, 'note', '${n.id}')"` : ''}
              class="ws-tree-item ${isAct ? 'is-active' : ''}"
            >
              <svg class="w-3.5 h-3.5 text-[#e4d4a7] shrink-0" viewBox="0 0 24 24" fill="currentColor">
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
              </svg>
              <div class="flex-1 min-w-0">
                <div class="truncate text-[13px]">${escapeHtmlSafely(n.title)}</div>
                ${folderLabel ? `<div class="truncate text-[10px] text-white/35 font-mono-code">${escapeHtmlSafely(folderLabel)}</div>` : ''}
              </div>
              ${canEdit ? `
                <button
                  type="button"
                  onclick="event.stopPropagation(); wsToggleBookmark('${n.id}')"
                  title="Remove Bookmark"
                  class="ws-item-menu-btn text-white/40 hover:text-rose-300 px-1 text-xs cursor-pointer"
                >✕</button>
              ` : ''}
            </div>
          `;
        }).join('')
      : `<div class="px-3 py-8 text-center text-xs text-white/40 leading-relaxed">
           No bookmarked notes yet.${canEdit ? '<br/>Click the bookmark icon on any note to pin it here.' : ''}
         </div>`;

    return `
      ${tabsBar}
      <div class="px-3 py-2 border-b border-white/[0.05] flex items-center justify-between">
        <span class="font-mono-code text-[10px] tracking-[0.15em] uppercase text-[#e4d4a7]/80">BOOKMARKS</span>
      </div>
      <div id="ws-sidebar-scroll" class="flex-1 overflow-y-auto p-2 space-y-0.5">
        ${listHtml}
      </div>
    `;
  }

  if (vault.sidebarTab === 'search') {
    return `
      ${tabsBar}
      <div class="p-2.5 border-b border-white/[0.06]">
        <input
          id="ws-sidebar-search-input"
          type="text"
          value="${escapeHtmlSafely(vault.searchQuery || '')}"
          oninput="wsUpdateSearchQuery(this.value)"
          placeholder="Search titles or content..."
          class="w-full rounded-lg bg-black/40 border border-white/12 px-2.5 py-1.5 text-xs text-[#f3f1ec] placeholder-white/35 focus:outline-none focus:border-[#e4d4a7]"
        />
      </div>
      <div id="ws-sidebar-scroll" class="flex-1 overflow-y-auto p-2 space-y-0.5">
        ${wsBuildSearchResultsHtml(vault)}
      </div>
    `;
  }

  // Default: Files Explorer Tab
  const allCollapsed = vault.folders.length > 0 && vault.folders.every(f => f.collapsed);
  const sortLabels = {
    manual: 'Manual (Custom)',
    asc: 'A to Z',
    desc: 'Z to A',
    recent: 'Recently Updated'
  };
  const sortLabel = sortLabels[vault.sortOrder] || 'Manual (Custom)';
  const toolbarHtml = `
    <div class="flex items-center justify-center gap-1 px-2 py-2 border-b border-white/[0.06]">
      ${canEdit ? `
        <button
          type="button"
          onclick="wsCreateNote(null)"
          title="New Note"
          class="w-7 h-7 rounded-md hover:bg-white/[0.07] text-white/65 hover:text-[#e4d4a7] flex items-center justify-center transition cursor-pointer"
        >
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
          </svg>
        </button>
        <button
          type="button"
          onclick="wsStartNewFolder()"
          title="New Folder"
          class="w-7 h-7 rounded-md hover:bg-white/[0.07] text-white/65 hover:text-[#e4d4a7] flex items-center justify-center transition cursor-pointer"
        >
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
            <line x1="12" y1="11" x2="12" y2="17"></line>
            <line x1="9" y1="14" x2="15" y2="14"></line>
          </svg>
        </button>
        <button
          type="button"
          onclick="wsToggleReorderMode()"
          title="${wsReorderMode ? 'Finish Manual Reordering' : 'Manual Reorder Mode (Drag or Tap ↑/↓)'}"
          aria-label="${wsReorderMode ? 'Finish Manual Reordering' : 'Manual Reorder Mode'}"
          class="w-7 h-7 rounded-md hover:bg-white/[0.07] text-white/65 hover:text-[#e4d4a7] flex items-center justify-center transition cursor-pointer ${wsReorderMode ? 'ws-toolbar-btn-active' : ''}"
        >
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="7 8 12 3 17 8"></polyline>
            <line x1="12" y1="3" x2="12" y2="21"></line>
            <polyline points="7 16 12 21 17 16"></polyline>
          </svg>
        </button>
      ` : ''}
      <button
        type="button"
        onclick="wsCycleSortOrder()"
        title="Sort: ${sortLabel}"
        class="w-7 h-7 rounded-md hover:bg-white/[0.07] text-white/65 hover:text-[#e4d4a7] flex items-center justify-center transition cursor-pointer"
      >
        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <line x1="4" y1="6" x2="13" y2="6"></line>
          <line x1="4" y1="12" x2="11" y2="12"></line>
          <line x1="4" y1="18" x2="9" y2="18"></line>
          <polyline points="15 15 18 18 21 15"></polyline>
          <line x1="18" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
      <button
        type="button"
        onclick="wsToggleAllFolders()"
        title="${allCollapsed ? 'Expand All Folders' : 'Collapse All Folders'}"
        class="w-7 h-7 rounded-md hover:bg-white/[0.07] text-white/65 hover:text-[#e4d4a7] flex items-center justify-center transition cursor-pointer"
      >
        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="7 15 12 20 17 15"></polyline>
          <polyline points="7 9 12 4 17 9"></polyline>
        </svg>
      </button>
    </div>
  `;

  const reorderBannerHtml = (canEdit && wsReorderMode)
    ? `
      <div class="px-2.5 py-1.5 border-b border-[#e4d4a7]/22 bg-[#e4d4a7]/[0.04] flex items-center justify-between gap-2">
        <span class="font-mono-code text-[9px] tracking-[0.15em] uppercase text-[#e4d4a7]">DRAG OR TAP ↑↓ TO SORT</span>
        <button
          type="button"
          onclick="wsToggleReorderMode()"
          class="font-mono-code text-[9px] uppercase text-white/65 hover:text-[#e4d4a7] cursor-pointer"
        >DONE</button>
      </div>
    `
    : '';

  const newFolderInputRow = (canEdit && wsNewFolderDraft)
    ? `
      <div class="px-1.5 py-1">
        <input
          id="ws-new-folder-input"
          type="text"
          placeholder="Folder name + Enter..."
          onkeydown="wsHandleNewFolderKey(event)"
          onblur="wsCommitNewFolder(this.value)"
          class="w-full rounded-md bg-black/55 border border-[#e4d4a7]/60 px-2.5 py-1 text-xs text-[#f3f1ec] placeholder-white/35 focus:outline-none"
        />
      </div>
    `
    : '';

  const displayedFolders = wsSortFolders(vault.folders);
  const foldersHtml = displayedFolders.map((folder, fIdx) => {
    const folderNotes = wsSortNotes(vault.notes.filter(n => n.folderId === folder.id));
    const isRenamingFolder = canEdit && wsRenameTarget && wsRenameTarget.type === 'folder' && wsRenameTarget.id === folder.id;

    const childrenHtml = !folder.collapsed
      ? `<div class="pl-4 space-y-0.5 mt-0.5">
          ${folderNotes.map((n, nIdx) => wsBuildNoteTreeItemHtml(vault, n, canEdit, nIdx, folderNotes.length)).join('')}
        </div>`
      : '';

    const folderLabelHtml = isRenamingFolder
      ? `<input
           id="ws-inline-rename-input"
           type="text"
           value="${wsEscapeAttr(folder.name)}"
           onclick="event.stopPropagation()"
           onkeydown="wsHandleInlineRenameKey(event)"
           onblur="wsCommitInlineRename(this.value)"
           class="flex-1 min-w-0 rounded bg-black/60 border border-[#e4d4a7]/60 px-1.5 py-0.5 text-xs text-[#f3f1ec] focus:outline-none"
         />`
      : `<span class="flex-1 truncate text-[13px] font-medium">${escapeHtmlSafely(folder.name)}</span>`;

    const folderRightControls = canEdit
      ? (wsReorderMode
          ? `<span class="ws-reorder-controls" onclick="event.stopPropagation()">
               <button type="button" onclick="wsMoveItemStep('folder', '${folder.id}', -1)" ${fIdx === 0 ? 'disabled' : ''} title="Move Folder Up" aria-label="Move Folder Up" class="ws-reorder-btn">↑</button>
               <button type="button" onclick="wsMoveItemStep('folder', '${folder.id}', 1)" ${fIdx === displayedFolders.length - 1 ? 'disabled' : ''} title="Move Folder Down" aria-label="Move Folder Down" class="ws-reorder-btn">↓</button>
             </span>`
          : `<span class="font-mono-code text-[10px] text-white/25 mr-0.5">${folderNotes.length}</span>
             <button
               type="button"
               onclick="event.stopPropagation(); wsShowContextMenu(event, 'folder', '${folder.id}')"
               title="Folder Actions"
               class="ws-item-menu-btn w-5 h-5 rounded hover:bg-white/10 text-white/50 hover:text-[#e4d4a7] flex items-center justify-center text-xs cursor-pointer"
             >···</button>`)
      : `<span class="font-mono-code text-[10px] text-white/25 mr-0.5">${folderNotes.length}</span>`;

    const folderHiddenBadge = (canEdit && folder.hidden)
      ? `<span class="ws-tree-badge is-draft" title="Entire folder hidden from visitors">🔒 HIDDEN</span>`
      : '';

    return `
      <div>
        <div
          data-ws-folder-id="${folder.id}"
          ${canEdit ? `draggable="true" ondragstart="wsHandleFolderDragStart(event, '${folder.id}', this)" ondragend="wsHandleTreeDragEnd()" oncontextmenu="wsShowContextMenu(event, 'folder', '${folder.id}')" ondragover="wsHandleFolderDragOver(event, '${folder.id}', this)" ondragleave="wsClearDropHighlight(this)" ondrop="wsHandleFolderDrop(event, '${folder.id}', this)"` : 'draggable="false"'}
          onclick="wsToggleFolder('${folder.id}')"
          class="ws-tree-item ${folder.hidden ? 'is-tree-hidden' : ''}"
        >
          <svg class="w-3 h-3 text-white/40 shrink-0 transition-transform ${folder.collapsed ? '' : 'rotate-90'}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <polyline points="9 18 15 12 9 6"></polyline>
          </svg>
          ${folderLabelHtml}
          ${folderHiddenBadge}
          ${folderRightControls}
        </div>
        ${childrenHtml}
      </div>
    `;
  }).join('');

  const rootNotes = wsSortNotes(vault.notes.filter(n => !n.folderId));
  const rootNotesHtml = rootNotes.map((n, nIdx) => wsBuildNoteTreeItemHtml(vault, n, canEdit, nIdx, rootNotes.length)).join('');

  return `
    ${tabsBar}
    ${toolbarHtml}
    ${reorderBannerHtml}
    <div
      id="ws-sidebar-scroll"
      class="flex-1 overflow-y-auto p-2 space-y-0.5"
      ${canEdit ? `ondragover="wsHandleRootDragOver(event, this)" ondragleave="wsClearDropHighlight(this)" ondrop="wsHandleRootDrop(event, this)"` : ''}
    >
      ${newFolderInputRow}
      ${foldersHtml}
      ${rootNotesHtml}
      ${vault.notes.length === 0 ? `<div class="px-3 py-8 text-center text-xs text-white/35">${canEdit ? 'Click New Note above to start writing' : 'No notes published yet'}</div>` : ''}
    </div>
  `;
}

function wsBuildNoteTreeItemHtml(vault, note, canEdit, siblingIdx = 0, siblingCount = 1) {
  const isAct = vault.activeNoteId === note.id;
  const isRenaming = canEdit && wsRenameTarget && wsRenameTarget.type === 'note' && wsRenameTarget.id === note.id;

  const labelHtml = isRenaming
    ? `<input
         id="ws-inline-rename-input"
         type="text"
         value="${wsEscapeAttr(note.title)}"
         onclick="event.stopPropagation()"
         onkeydown="wsHandleInlineRenameKey(event)"
         onblur="wsCommitInlineRename(this.value)"
         class="flex-1 min-w-0 rounded bg-black/60 border border-[#e4d4a7]/60 px-1.5 py-0.5 text-xs text-[#f3f1ec] focus:outline-none"
       />`
    : `<span class="flex-1 truncate text-[13px]">${escapeHtmlSafely(note.title)}</span>`;

  const starDot = note.bookmarked
    ? `<span class="text-[10px] text-[#e4d4a7] shrink-0" title="Starred">★</span>`
    : '';
  const zType = wsNormalizeZettelType(note.zettelType);
  const selfHidden = Boolean(note.hidden || note.isDraft);
  const folderHidden = Boolean(!selfHidden && note.folderId && wsIsFolderHidden(note.folderId, vault));
  const noteIsHidden = selfHidden || folderHidden;
  const treeBadges = `${selfHidden ? `<span class="ws-tree-badge is-draft">🔒 HIDDEN</span>` : (folderHidden ? `<span class="ws-tree-badge is-draft">🔒 FOLDER</span>` : '')}${zType === 'hub' ? `<span class="ws-tree-badge is-hub">HUB</span>` : ''}`;

  const noteRightControls = canEdit
    ? (wsReorderMode
        ? `<span class="ws-reorder-controls" onclick="event.stopPropagation()">
             <button type="button" onclick="wsMoveItemStep('note', '${note.id}', -1)" ${siblingIdx === 0 ? 'disabled' : ''} title="Move Note Up" aria-label="Move Note Up" class="ws-reorder-btn">↑</button>
             <button type="button" onclick="wsMoveItemStep('note', '${note.id}', 1)" ${siblingIdx >= siblingCount - 1 ? 'disabled' : ''} title="Move Note Down" aria-label="Move Note Down" class="ws-reorder-btn">↓</button>
           </span>`
        : `${treeBadges}${starDot}
           <button
             type="button"
             onclick="event.stopPropagation(); wsShowContextMenu(event, 'note', '${note.id}')"
             title="Sort / Move / Rename / Delete"
             class="ws-item-menu-btn w-5 h-5 rounded hover:bg-white/10 text-white/50 hover:text-[#e4d4a7] flex items-center justify-center text-xs cursor-pointer"
           >···</button>`)
    : starDot;

  return `
    <div
      data-ws-note-id="${note.id}"
      ${canEdit ? `draggable="true" ondragstart="wsHandleNoteDragStart(event, '${note.id}', this)" ondragend="wsHandleTreeDragEnd()" ondragover="wsHandleNoteDragOver(event, '${note.id}', this)" ondragleave="wsClearDropHighlight(this)" ondrop="wsHandleNoteDrop(event, '${note.id}', this)" oncontextmenu="wsShowContextMenu(event, 'note', '${note.id}')"` : 'draggable="false"'}
      onclick="wsOpenNote('${note.id}')"
      class="ws-tree-item ${isAct ? 'is-active' : ''} ${noteIsHidden ? 'is-tree-hidden' : ''}"
    >
      <svg class="w-3.5 h-3.5 text-white/35 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
        <polyline points="14 2 14 8 20 8"></polyline>
      </svg>
      ${labelHtml}
      ${noteRightControls}
    </div>
  `;
}

function wsBuildEditorPaneHtml(vault, activeNote, canEdit) {
  // 1. Top Tabs Strip
  const tabsHtml = vault.openTabIds.map(id => {
    const note = vault.notes.find(n => n.id === id);
    if (!note) return '';
    const isAct = vault.activeNoteId === note.id;
    return `
      <div
        onclick="wsOpenNote('${note.id}')"
        class="ws-tab ${isAct ? 'is-active' : ''}"
        title="${wsEscapeAttr(note.title)}"
      >
        <span class="truncate">${escapeHtmlSafely(note.title)}</span>
        <button
          type="button"
          onclick="event.stopPropagation(); wsCloseTab('${note.id}')"
          aria-label="Close Tab"
          class="w-4 h-4 rounded hover:bg-white/10 text-white/40 hover:text-white flex items-center justify-center text-[11px] shrink-0 cursor-pointer"
        >✕</button>
      </div>
    `;
  }).join('');

  const tabStrip = `
    <div class="ws-tab-strip">
      ${tabsHtml}
      ${canEdit ? `
        <button
          type="button"
          onclick="wsCreateNote(null)"
          title="New Note Tab"
          class="w-7 h-7 mb-1 ml-1 rounded-md hover:bg-white/[0.07] text-white/45 hover:text-[#e4d4a7] flex items-center justify-center text-base shrink-0 transition cursor-pointer"
        >+</button>
      ` : ''}
    </div>
  `;

  if (!activeNote) {
    if (!wsHasFetchedCloudVault) {
      return `
        ${tabStrip}
        <div class="flex-1 p-8 sm:p-10 space-y-4">
          <span class="rudy-skeleton-line w-1/3 h-6 block"></span>
          <span class="rudy-skeleton-line w-24 h-2.5 block"></span>
          <div class="pt-3 space-y-3">
            <span class="rudy-skeleton-line w-full h-3.5 block"></span>
            <span class="rudy-skeleton-line w-5/6 h-3.5 block"></span>
            <span class="rudy-skeleton-line w-4/6 h-3.5 block"></span>
          </div>
        </div>
      `;
    }
    return `
      ${tabStrip}
      <div class="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
        <p class="font-serif-editorial italic text-2xl text-white/75">No note is open</p>
        <div class="flex flex-wrap items-center justify-center gap-3">
          ${canEdit ? `
            <button
              type="button"
              onclick="wsCreateNote(null)"
              class="px-4 py-2 rounded-xl bg-[#e4d4a7] hover:bg-[#f2e5bf] text-[#0c0d0f] font-mono-code text-xs font-medium cursor-pointer transition"
            >+ New Note</button>
          ` : ''}
          <button
            type="button"
            onclick="wsOpenGraphView()"
            class="px-4 py-2 rounded-xl border border-[#e4d4a7]/40 bg-[#e4d4a7]/10 hover:bg-[#e4d4a7]/20 text-[#e4d4a7] font-mono-code text-xs cursor-pointer transition"
          >✦ Open Graph View</button>
        </div>
      </div>
    `;
  }

  const folderName = wsGetFolderName(activeNote.folderId);
  // Visitors are strictly locked to Preview/Reading mode
  const isPreview = !canEdit || vault.mode === 'preview';
  const outgoingTitles = wsExtractWikilinkTitles(activeNote.content);
  const backlinkNotes = wsGetBacklinksForNote(activeNote);

  const outgoingHtml = outgoingTitles.map(t => {
    const existing = wsFindNoteByTitle(t);
    const exists = Boolean(existing);
    const safeT = escapeHtmlSafely(t);
    const safeTargetAttr = wsEscapeAttr(t);
    if (!exists && !canEdit) {
      return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono-code bg-white/[0.03] border border-dashed border-white/15 text-white/40">[[${safeT}]]</span>`;
    }
    return `
      <button
        type="button"
        data-wikilink="${safeTargetAttr}"
        data-wikilink-id="${existing ? existing.id : ''}"
        onclick="wsFollowWikilinkEl(this)"
        class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono-code transition cursor-pointer ${
          exists
            ? 'bg-[#e4d4a7]/12 border border-[#e4d4a7]/35 text-[#e4d4a7] hover:bg-[#e4d4a7]/22'
            : 'bg-white/[0.03] border border-dashed border-white/20 text-white/50 hover:text-[#e4d4a7]'
        }"
      >[[${safeT}]]</button>
    `;
  }).join('');

  const backlinksHtml = backlinkNotes.map(bn => `
    <button
      type="button"
      onclick="wsOpenNote('${bn.id}')"
      class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono-code bg-[#569cd6]/14 border border-[#569cd6]/35 text-[#7cc4fa] hover:bg-[#569cd6]/25 transition cursor-pointer"
    >← ${escapeHtmlSafely(bn.title)}</button>
  `).join('');

  const embedMeta = {
    image: { label: 'IMAGE URL', urlPh: 'https://example.com/photo.jpg', capPh: 'Caption or width (optional, e.g. Diagram|480)' },
    video: { label: 'VIDEO URL', urlPh: 'YouTube, Vimeo, Bilibili, or .mp4 URL', capPh: 'Video title (optional)' },
    audio: { label: 'AUDIO URL', urlPh: 'https://example.com/track.mp3', capPh: 'Track title (optional)' },
    web:   { label: 'WEBPAGE URL', urlPh: 'https://example.com', capPh: 'Frame height in px (optional, default 460)' }
  };

  const inlineEmbedBarHtml = (canEdit && !isPreview && wsEmbedInsertType && embedMeta[wsEmbedInsertType])
    ? `
      <div class="mx-6 sm:mx-10 mb-3 p-2.5 rounded-xl border border-[#e4d4a7]/35 bg-[#111318] flex flex-wrap items-center gap-2">
        <span class="font-mono-code text-[10px] tracking-wider uppercase text-[#e4d4a7] shrink-0">${embedMeta[wsEmbedInsertType].label}</span>
        <input
          id="ws-embed-url-input"
          type="url"
          placeholder="${embedMeta[wsEmbedInsertType].urlPh}"
          onkeydown="if (event.key === 'Enter') { event.preventDefault(); wsConfirmInsertEmbed(); }"
          class="flex-1 min-w-[160px] rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-[#f3f1ec] placeholder-white/35 focus:outline-none focus:border-[#e4d4a7]"
        />
        <input
          id="ws-embed-caption-input"
          type="text"
          placeholder="${embedMeta[wsEmbedInsertType].capPh}"
          onkeydown="if (event.key === 'Enter') { event.preventDefault(); wsConfirmInsertEmbed(); }"
          class="w-44 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-[#f3f1ec] placeholder-white/35 focus:outline-none focus:border-[#e4d4a7]"
        />
        <button
          type="button"
          onclick="wsConfirmInsertEmbed()"
          class="px-3 py-1.5 rounded-lg bg-[#e4d4a7] hover:bg-[#f2e5bf] text-[#0c0d0f] font-mono-code text-[10px] font-medium cursor-pointer"
        >INSERT ↵</button>
        <button
          type="button"
          onclick="wsCancelEmbedInsert()"
          class="px-2 py-1.5 rounded-lg text-white/45 hover:text-white font-mono-code text-[10px] cursor-pointer"
        >CANCEL</button>
      </div>
    `
    : '';

  const readingStats = wsComputeReadingStats(activeNote.content || '');
  const headingsList = isPreview ? wsExtractHeadings(activeNote.content || '') : [];
  const tocOutlineHtml = (isPreview && headingsList.length >= 2)
    ? `
      <details class="ws-toc-box">
        <summary class="ws-toc-summary">
          <span>OUTLINE · ${headingsList.length} SECTIONS</span>
          <span class="ws-toc-chevron" aria-hidden="true">▾</span>
        </summary>
        <nav class="ws-toc-list" aria-label="Note outline">
          ${headingsList.map(h => `
            <button
              type="button"
              onclick="wsScrollToHeading('${h.id}')"
              class="ws-toc-link ${h.level === 3 ? 'is-sub' : ''}"
            >${escapeHtmlSafely(h.text)}</button>
          `).join('')}
        </nav>
      </details>
    `
    : '';

  const contentBodyHtml = isPreview
    ? `
      <div id="ws-preview-body" class="ws-md-preview flex-1 overflow-y-auto px-6 sm:px-10 pb-8">
        <div class="ws-md-measure">
          ${tocOutlineHtml}
          ${wsRenderMarkdown(activeNote.content || '')}
        </div>
      </div>
    `
    : `
      ${inlineEmbedBarHtml}
      <div class="relative flex-1 flex flex-col min-h-0 px-6 sm:px-10 pb-4">
        <textarea
          id="ws-editor-textarea"
          placeholder="Write in Markdown... Type [[ to link notes, or embed images, video, audio, and webpages."
          spellcheck="false"
          class="w-full flex-1 resize-none bg-transparent text-[15px] leading-[1.78] text-[#f3f1ec]/90 placeholder-white/25 focus:outline-none font-sans"
        >${escapeHtmlSafely(activeNote.content || '')}</textarea>

        <!-- Obsidian [[Double Brackets]] Autocomplete Floating Menu -->
        <div
          id="ws-wikilink-popup"
          class="hidden absolute left-6 sm:left-10 bottom-3 z-30 w-72 max-h-56 overflow-y-auto rounded-xl border border-[#e4d4a7]/35 bg-[#12141a]/98 backdrop-blur-md p-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.85)]"
        ></div>
      </div>
    `;

  const titleBlockHtml = canEdit
    ? `
      <div class="flex flex-wrap items-center gap-2 pb-1">
        <input
          id="ws-note-zettel-id-input"
          type="text"
          maxlength="24"
          value="${wsEscapeAttr(activeNote.zettelId || '')}"
          title="Manual Luhmann Branching ID (e.g. 12/1a)"
          placeholder="ID e.g. 12/1a"
          oninput="wsUpdateNoteZettelId('${activeNote.id}', this.value)"
          class="w-28 shrink-0 rounded-lg bg-white/[0.05] border border-white/12 px-2.5 py-1 font-mono-code text-xs text-[#e4d4a7] placeholder-white/30 focus:outline-none focus:border-[#e4d4a7]/60"
        />
        <input
          id="ws-note-title-input"
          type="text"
          value="${wsEscapeAttr(activeNote.title)}"
          title="Click title to rename"
          placeholder="Untitled"
          onkeydown="if (event.key === 'Enter') { event.preventDefault(); this.blur(); }"
          onblur="wsRenameNote('${activeNote.id}', this.value)"
          class="flex-1 min-w-[180px] bg-transparent font-serif-editorial text-2xl sm:text-3xl font-medium text-[#f6f1e3] placeholder-white/25 focus:outline-none border-b border-transparent focus:border-[#e4d4a7]/45 pb-0.5 transition"
        />
        <button
          type="button"
          onclick="wsCreateBranchSubCard('${activeNote.id}')"
          title="Create a nested Luhmann branch sub-card under this note"
          class="shrink-0 px-2.5 py-1 rounded-lg border border-[#0a84ff]/40 bg-[#0a84ff]/12 hover:bg-[#0a84ff]/22 font-mono-code text-[10px] text-[#5ac8fa] transition cursor-pointer"
        >+ Branch</button>
      </div>
      <div class="ws-zettel-meta-bar">
        <button
          type="button"
          onclick="wsToggleNoteHidden('${activeNote.id}')"
          title="Hidden notes are removed at the backend for visitors"
          class="ws-zettel-vis-btn ${wsIsNoteHidden(activeNote, vault) ? 'is-draft' : 'is-public'}"
        >${(activeNote.hidden || activeNote.isDraft) ? '🔒 Hidden · Only Me' : (wsIsFolderHidden(activeNote.folderId, vault) ? '🔒 Hidden via Folder' : '👁 Public')}</button>
        <select
          aria-label="Card Type"
          title="Zettelkasten Card Type"
          onchange="wsUpdateNoteZettelType('${activeNote.id}', this.value)"
          class="ws-zettel-type-select"
        >
          <option value="permanent" ${wsNormalizeZettelType(activeNote.zettelType) === 'permanent' ? 'selected' : ''}>Permanent</option>
          <option value="literature" ${wsNormalizeZettelType(activeNote.zettelType) === 'literature' ? 'selected' : ''}>Literature</option>
          <option value="hub" ${wsNormalizeZettelType(activeNote.zettelType) === 'hub' ? 'selected' : ''}>Hub</option>
        </select>
        <input
          id="ws-note-source-input"
          type="text"
          maxlength="220"
          value="${wsEscapeAttr(activeNote.source || '')}"
          placeholder="Source (book, article, URL)..."
          title="Optional citation or reference URL"
          oninput="wsUpdateNoteSource('${activeNote.id}', this.value)"
          class="ws-zettel-source-input"
        />
      </div>
    `
    : `
      <h2 class="w-full font-serif-editorial text-2xl sm:text-3xl font-medium text-[#f6f1e3] pb-1">
        ${escapeHtmlSafely(activeNote.title)}
      </h2>
    `;

  const adminInsertToolsHtml = canEdit
    ? `
      <div class="flex flex-wrap items-center justify-end gap-1.5 min-w-0">
        <span id="ws-cloud-sync-badge" class="font-mono-code text-[9px] uppercase tracking-wider text-emerald-400/75 mr-1">${wsCloudSyncState || 'R2 SYNCED'}</span>
        <button type="button" onclick="wsOpenEmbedInsert('image')" title="Embed External Image" class="px-2 py-0.5 rounded border border-white/12 bg-white/[0.04] hover:border-[#e4d4a7]/45 text-[10px] font-mono-code text-white/65 hover:text-[#e4d4a7] transition cursor-pointer">+ Image</button>
        <button type="button" onclick="wsOpenEmbedInsert('video')" title="Embed External Video" class="px-2 py-0.5 rounded border border-white/12 bg-white/[0.04] hover:border-[#e4d4a7]/45 text-[10px] font-mono-code text-white/65 hover:text-[#e4d4a7] transition cursor-pointer">+ Video</button>
        <button type="button" onclick="wsOpenEmbedInsert('audio')" title="Embed External Audio" class="px-2 py-0.5 rounded border border-white/12 bg-white/[0.04] hover:border-[#e4d4a7]/45 text-[10px] font-mono-code text-white/65 hover:text-[#e4d4a7] transition cursor-pointer">+ Audio</button>
        <button type="button" onclick="wsOpenEmbedInsert('web')" title="Embed External Webpage" class="px-2 py-0.5 rounded border border-white/12 bg-white/[0.04] hover:border-[#e4d4a7]/45 text-[10px] font-mono-code text-white/65 hover:text-[#e4d4a7] transition cursor-pointer">+ Web</button>
        <span class="inline-flex items-center rounded border border-white/12 overflow-hidden text-[10px] font-mono-code">
          <button type="button" onclick="wsSetMediaStorageTarget('r2')" class="px-1.5 py-0.5 cursor-pointer transition ${wsMediaStorageTarget === 'r2' ? 'bg-[#e4d4a7]/20 text-[#e4d4a7]' : 'text-white/45 hover:text-white'}" title="Upload media to Cloudflare R2">R2</button>
          <button type="button" onclick="wsSetMediaStorageTarget('github')" class="px-1.5 py-0.5 cursor-pointer transition ${wsMediaStorageTarget === 'github' ? 'bg-[#569cd6]/25 text-[#7cc4fa]' : 'text-white/45 hover:text-white'}" title="Upload media to GitHub rudy-vault">GH</button>
        </span>
        ${wsMediaStorageTarget === 'github' ? `
          <select aria-label="GitHub media folder" onchange="wsSetMediaGhFolder(this.value)" class="rounded bg-black/50 border border-white/15 px-1.5 py-0.5 text-[10px] font-mono-code text-[#f3f1ec] focus:outline-none">
            ${wsGhFolders.map(f => `<option value="${wsEscapeAttr(f)}" ${f === wsMediaGhFolder ? 'selected' : ''}>📁 ${escapeHtmlSafely(f)}</option>`).join('')}
          </select>
          <button type="button" onclick="wsCreateMediaGhFolder()" title="Create folder in rudy-vault" class="px-1.5 py-0.5 rounded border border-white/12 hover:border-[#e4d4a7]/45 text-[10px] font-mono-code text-white/65 hover:text-[#e4d4a7] cursor-pointer">+</button>
        ` : ''}
        <label title="Upload Image, Video, or Audio to ${wsMediaStorageTarget === 'github' ? 'GitHub (rudy-vault)' : 'Cloudflare R2'}" class="px-2 py-0.5 rounded border border-[#7cc4fa]/30 bg-[#569cd6]/12 hover:bg-[#569cd6]/22 text-[10px] font-mono-code text-[#7cc4fa] transition cursor-pointer">
          <span>↑ ${wsMediaStorageTarget === 'github' ? 'GitHub Media' : 'R2 Media'}</span>
          <input type="file" accept="image/*,video/*,audio/*" onchange="wsUploadMediaToR2(event)" class="hidden" />
        </label>
        <button
          type="button"
          onclick="wsInsertWikilinkTrigger()"
          title="Insert [[Wikilink]]"
          class="px-2 py-0.5 rounded border border-white/12 bg-white/[0.04] hover:border-[#e4d4a7]/45 text-[10px] font-mono-code text-white/65 hover:text-[#e4d4a7] transition cursor-pointer"
        >+ [[Link]]</button>
        <button
          type="button"
          onclick="wsArchiveVaultToGitHub()"
          title="Archive all Markdown notes & folders into GitHub (rudy-vault)"
          class="px-2 py-0.5 rounded border border-[#7cc4fa]/35 bg-[#569cd6]/12 hover:bg-[#569cd6]/22 text-[10px] font-mono-code text-[#7cc4fa] transition cursor-pointer"
        >↑ Sync .md to GH</button>
        <button
          type="button"
          onclick="wsExportVaultBackup()"
          title="Export all Markdown notes & folders as ZIP backup"
          class="px-2 py-0.5 rounded border border-[#e4d4a7]/35 bg-[#e4d4a7]/10 hover:bg-[#e4d4a7]/20 text-[10px] font-mono-code text-[#e4d4a7] transition cursor-pointer"
        >↓ Export .zip</button>
      </div>
    `
    : '';

  return `
    ${tabStrip}

    <!-- Editor Sub-Header: Breadcrumb + Graph + Admin Controls -->
    <div class="flex items-center justify-between gap-2 px-4 sm:px-6 py-2 border-b border-white/[0.06] bg-[#15171c]">
      <div class="flex items-center gap-1.5 min-w-0 text-xs text-white/45 font-mono-code">
        ${folderName ? `<span class="truncate" style="max-width: 220px;">${escapeHtmlSafely(folderName)}</span><span class="text-white/25">/</span>` : ''}
        <span class="truncate text-white/75">${escapeHtmlSafely(activeNote.title)}</span>
      </div>

      <div class="flex items-center gap-1.5 shrink-0">
        <!-- Work & Study Dark / Light Theme Switcher (Desktop inline, Mobile inside ··· menu) -->
        ${(() => {
          const curWsTheme = wsGetThemeMode();
          return `
            <div class="ws-theme-seg hidden sm:inline-flex" role="group" aria-label="Work and Study reading theme">
              <button type="button" onclick="wsSetThemeMode('light')" class="ws-theme-seg-btn ${curWsTheme === 'light' ? 'is-active' : ''}" title="Apple Light">Light</button>
              <button type="button" onclick="wsSetThemeMode('dark')" class="ws-theme-seg-btn ${curWsTheme === 'dark' ? 'is-active' : ''}" title="Obsidian Dark">Dark</button>
            </div>
          `;
        })()}

        ${canEdit ? `
          <button
            type="button"
            onclick="wsToggleBookmark('${activeNote.id}')"
            title="${activeNote.bookmarked ? 'Remove Bookmark' : 'Bookmark Note'}"
            class="hidden sm:flex w-7 h-7 rounded-md hover:bg-white/[0.07] items-center justify-center transition cursor-pointer ${activeNote.bookmarked ? 'text-[#e4d4a7]' : 'text-white/45 hover:text-[#e4d4a7]'}"
          >
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="${activeNote.bookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
            </svg>
          </button>
        ` : ''}

        <button
          type="button"
          onclick="wsCopyNoteShareLink('${activeNote.id}', this)"
          title="Copy direct link to this note"
          aria-label="Copy direct link to this note"
          class="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-md border border-white/12 bg-white/[0.04] hover:border-[#e4d4a7]/45 text-[11px] font-mono-code text-white/65 hover:text-[#e4d4a7] transition cursor-pointer"
        >
          <span>↗</span>
          <span>Share</span>
        </button>

        <button
          type="button"
          onclick="wsOpenGraphView()"
          title="Open Butterfly Graph View"
          class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#e4d4a7]/30 bg-[#e4d4a7]/10 hover:bg-[#e4d4a7]/20 text-[11px] font-mono-code text-[#e4d4a7] transition cursor-pointer"
        >
          <span>✦</span>
          <span class="hidden sm:inline">Graph</span>
        </button>

        <button
          id="ws-fullscreen-btn"
          type="button"
          onclick="wsToggleFullscreen()"
          title="${wsIsFullscreen ? 'Exit Fullscreen (Esc)' : 'Expand Fullscreen'}"
          aria-label="${wsIsFullscreen ? 'Exit Fullscreen' : 'Expand Fullscreen'}"
          class="hidden sm:flex w-7 h-7 rounded-md border border-white/12 bg-white/[0.04] hover:border-[#e4d4a7]/45 text-white/65 hover:text-[#e4d4a7] items-center justify-center transition cursor-pointer"
        >
          ${wsIsFullscreen
            ? `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline><line x1="14" y1="10" x2="21" y2="3"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>`
            : `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>`
          }
        </button>

        ${canEdit ? `
          <!-- Top-Right Edit / Reading Mode Toggle (Admin Only) -->
          <button
            type="button"
            onclick="wsToggleEditorMode()"
            title="${isPreview ? 'Switch to Edit Mode' : 'Switch to Reading Mode'}"
            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition cursor-pointer text-[11px] font-mono-code ${
              isPreview
                ? 'border-[#7cc4fa]/45 bg-[#569cd6]/18 text-[#7cc4fa]'
                : 'border-white/15 bg-white/[0.05] hover:border-[#e4d4a7]/45 text-white/80 hover:text-[#e4d4a7]'
            }"
          >
            ${isPreview
              ? `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg><span>Edit</span>`
              : `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg><span>Read</span>`
            }
          </button>

          <button
            type="button"
            onclick="wsShowContextMenu(event, 'note', '${activeNote.id}')"
            title="More Actions (Move / Rename / Delete)"
            class="hidden sm:flex w-7 h-7 rounded-md hover:bg-white/[0.07] text-white/45 hover:text-white items-center justify-center text-sm cursor-pointer"
          >···</button>
        ` : ''}

        <!-- Mobile Overflow Menu (···): Theme, Share, Fullscreen & Admin Actions -->
        <div id="ws-mobile-more-wrap" class="ws-mobile-more-wrap sm:hidden">
          <button
            type="button"
            onclick="wsToggleMobileMoreMenu(event)"
            title="More options"
            aria-label="More options"
            aria-expanded="${wsMobileMoreOpen ? 'true' : 'false'}"
            class="w-7 h-7 rounded-md border border-white/12 bg-white/[0.04] hover:border-[#e4d4a7]/45 text-white/75 hover:text-[#e4d4a7] flex items-center justify-center text-sm cursor-pointer"
          >···</button>
          <div id="ws-mobile-more-menu" class="ws-mobile-more-menu ${wsMobileMoreOpen ? '' : 'hidden'}">
            ${(() => {
              const curWsTheme = wsGetThemeMode();
              return `
                <div class="px-1.5 py-1.5 mb-1 border-b border-white/10">
                  <div class="font-mono-code text-[9px] uppercase tracking-wider text-white/45 mb-1.5">Theme</div>
                  <div class="ws-theme-seg w-full justify-between" role="group" aria-label="Mobile Note reading theme">
                    <button type="button" onclick="wsCloseMobileMoreMenu(); wsSetThemeMode('light')" class="ws-theme-seg-btn flex-1 ${curWsTheme === 'light' ? 'is-active' : ''}">Light</button>
                    <button type="button" onclick="wsCloseMobileMoreMenu(); wsSetThemeMode('dark')" class="ws-theme-seg-btn flex-1 ${curWsTheme === 'dark' ? 'is-active' : ''}">Dark</button>
                  </div>
                </div>
              `;
            })()}
            <button type="button" onclick="wsCopyNoteShareLink('${activeNote.id}', this); wsCloseMobileMoreMenu();" class="ws-mobile-more-item">
              <span>↗</span><span>Share Note Link</span>
            </button>
            <button type="button" onclick="wsCloseMobileMoreMenu(); wsToggleFullscreen();" class="ws-mobile-more-item">
              <span>⛶</span><span>${wsIsFullscreen ? 'Exit Fullscreen' : 'Fullscreen Reading'}</span>
            </button>
            ${canEdit ? `
              <div class="my-1 border-t border-white/10"></div>
              <button type="button" onclick="wsCloseMobileMoreMenu(); wsToggleBookmark('${activeNote.id}');" class="ws-mobile-more-item">
                <span>${activeNote.bookmarked ? '★' : '☆'}</span><span>${activeNote.bookmarked ? 'Remove Bookmark' : 'Bookmark Note'}</span>
              </button>
              <button type="button" onclick="wsCloseMobileMoreMenu(); wsOpenMoveModal('${activeNote.id}');" class="ws-mobile-more-item">
                <span>📁</span><span>Move to Folder</span>
              </button>
              <button type="button" onclick="wsCloseMobileMoreMenu(); wsStartInlineRename('note', '${activeNote.id}');" class="ws-mobile-more-item">
                <span>✎</span><span>Rename Note</span>
              </button>
              <button type="button" onclick="wsCloseMobileMoreMenu(); wsArchiveVaultToGitHub();" class="ws-mobile-more-item">
                <span>↑</span><span>Sync .md to GH</span>
              </button>
              <button type="button" onclick="wsCloseMobileMoreMenu(); wsExportVaultBackup();" class="ws-mobile-more-item">
                <span>↓</span><span>Export .zip</span>
              </button>
              <div class="my-1 border-t border-white/10"></div>
              <button type="button" onclick="wsCloseMobileMoreMenu(); wsDeleteNote('${activeNote.id}');" class="ws-mobile-more-item is-danger">
                <span>🗑</span><span>Delete Note</span>
              </button>
            ` : ''}
          </div>
        </div>
      </div>
    </div>

    <!-- Note Title & Reading Stats (Editable for Admin, Static for Visitors) -->
    <div class="px-6 sm:px-10 pt-5 pb-3">
      ${isPreview
        ? `<div class="ws-md-measure">${titleBlockHtml}<div id="ws-reading-stats" class="ws-reading-meta font-mono-code">${readingStats.label}</div></div>`
        : `${titleBlockHtml}<div id="ws-reading-stats" class="ws-reading-meta font-mono-code">${readingStats.label}</div>`
      }
    </div>

    <!-- Markdown Editor OR Rendered Reading View -->
    ${contentBodyHtml}

    <!-- Bottom Outgoing [[Links]], Backlinks & Admin Media Tools Strip -->
    <div class="ws-bottom-bar px-4 sm:px-6 py-2 border-t border-white/[0.06] bg-[#121419] flex flex-wrap items-center justify-between gap-2 text-[11px]">
      <div class="flex flex-wrap items-center gap-1.5 min-w-0">
        <span class="font-mono-code text-[10px] uppercase tracking-wider text-white/35 mr-1">LINKS:</span>
        ${outgoingHtml || `<span class="text-white/30 font-mono-code text-[10px]">${canEdit ? 'Type [[ to link notes' : 'None'}</span>`}
        ${backlinksHtml}
      </div>
      ${adminInsertToolsHtml}
    </div>
  `;
}

/* ========================================================================
   EDITOR INTERACTION, MARKDOWN PARSER, RICH EMBEDS & [[WIKILINK]]
   ======================================================================== */
function wsBindEditorDynamicEvents() {
  const previewEl = document.getElementById('ws-preview-body');
  if (previewEl) {
    previewEl.querySelectorAll('img').forEach(img => {
      img.classList.add('cursor-zoom-in');
      img.title = 'Click to enlarge';
    });
    previewEl.addEventListener('click', (e) => {
      const img = e.target && e.target.closest ? e.target.closest('img') : null;
      if (img && img.src && typeof openImageLightboxFromEl === 'function') {
        openImageLightboxFromEl(img, img.alt || 'Work & Study Note');
      } else if (img && img.src && typeof openImageLightbox === 'function') {
        openImageLightbox(img.src, img.alt || 'Work & Study Note');
      }
    });
  }

  const ta = document.getElementById('ws-editor-textarea');
  if (!ta || !wsCanEditVault()) return;

  ta.addEventListener('input', () => {
    if (!wsCanEditVault()) return;
    const note = wsGetActiveNote();
    if (!note) return;
    note.content = ta.value;
    note.updatedAt = Date.now();
    const statsEl = document.getElementById('ws-reading-stats');
    if (statsEl) statsEl.textContent = wsComputeReadingStats(ta.value).label;
    wsSaveVault(false);
    wsCheckWikilinkAutocomplete(ta);
  });

  ta.addEventListener('keyup', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      wsCheckWikilinkAutocomplete(ta);
    }
  });

  ta.addEventListener('click', () => {
    wsCheckWikilinkAutocomplete(ta);
  });

  ta.addEventListener('keydown', (e) => {
    if (wsWikilinkState.open) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (wsWikilinkState.candidates.length > 0) {
          wsWikilinkState.activeIndex = (wsWikilinkState.activeIndex + 1) % wsWikilinkState.candidates.length;
          wsRenderWikilinkPopup();
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (wsWikilinkState.candidates.length > 0) {
          wsWikilinkState.activeIndex = (wsWikilinkState.activeIndex - 1 + wsWikilinkState.candidates.length) % wsWikilinkState.candidates.length;
          wsRenderWikilinkPopup();
        }
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        if (wsWikilinkState.candidates.length > 0) {
          e.preventDefault();
          wsSelectWikilinkCandidate(wsWikilinkState.activeIndex);
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        wsCloseWikilinkPopup();
        return;
      }
    }

    // Tab inserts 2 spaces for clean Markdown lists & code blocks
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      ta.value = ta.value.slice(0, start) + '  ' + ta.value.slice(end);
      ta.selectionStart = ta.selectionEnd = start + 2;
      const note = wsGetActiveNote();
      if (note) {
        note.content = ta.value;
        note.updatedAt = Date.now();
        wsSaveVault(false);
      }
    }
  });
}

function wsCheckWikilinkAutocomplete(ta) {
  if (!wsCanEditVault()) return;
  const pos = ta.selectionStart;
  const before = ta.value.slice(0, pos);
  const lastOpen = before.lastIndexOf('[[');
  if (lastOpen === -1) {
    wsCloseWikilinkPopup();
    return;
  }
  // Do not trigger wikilink popup for external ![[https://...]] embeds
  if (lastOpen > 0 && before[lastOpen - 1] === '!') {
    wsCloseWikilinkPopup();
    return;
  }
  const afterOpen = before.slice(lastOpen + 2);
  if (afterOpen.includes(']') || afterOpen.includes('\n')) {
    wsCloseWikilinkPopup();
    return;
  }

  const vault = wsLoadVault();
  const activeId = vault.activeNoteId;
  const q = afterOpen.trim().toLowerCase();
  const matching = vault.notes
    .filter(n => n.id !== activeId && (!q || (n.title || '').toLowerCase().includes(q)))
    .slice(0, 8)
    .map(n => ({ title: n.title, folder: wsGetFolderName(n.folderId), isNew: false }));

  const exactExists = vault.notes.some(n => (n.title || '').trim().toLowerCase() === q);
  if (afterOpen.trim() && !exactExists) {
    matching.push({ title: afterOpen.trim(), folder: 'Create & Link', isNew: true });
  }

  wsWikilinkState = {
    open: true,
    startIdx: lastOpen,
    query: afterOpen,
    activeIndex: 0,
    candidates: matching
  };
  wsRenderWikilinkPopup();
}

function wsRenderWikilinkPopup() {
  const pop = document.getElementById('ws-wikilink-popup');
  if (!pop) return;
  if (!wsWikilinkState.open || wsWikilinkState.candidates.length === 0) {
    pop.classList.add('hidden');
    return;
  }

  pop.classList.remove('hidden');
  pop.innerHTML = `
    <div class="px-2 py-1 font-mono-code text-[9px] uppercase tracking-[0.16em] text-[#e4d4a7]/70 border-b border-white/8 mb-1">
      [[ LINK TO NOTE ]]
    </div>
    ${wsWikilinkState.candidates.map((c, idx) => `
      <button
        type="button"
        onmousedown="event.preventDefault(); wsSelectWikilinkCandidate(${idx})"
        class="w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs transition cursor-pointer ${
          idx === wsWikilinkState.activeIndex
            ? 'bg-[#e4d4a7]/20 text-[#fff6dc]'
            : 'text-white/75 hover:bg-white/[0.06]'
        }"
      >
        <span class="truncate">${c.isNew ? '+ ' : ''}${escapeHtmlSafely(c.title)}</span>
        ${c.folder ? `<span class="font-mono-code text-[10px] text-white/40 truncate max-w-[95px]">${escapeHtmlSafely(c.folder)}</span>` : ''}
      </button>
    `).join('')}
  `;
}

function wsSelectWikilinkCandidate(index) {
  if (!wsCanEditVault()) return;
  const ta = document.getElementById('ws-editor-textarea');
  const cand = wsWikilinkState.candidates[index];
  if (!ta || !cand) return;

  const start = wsWikilinkState.startIdx;
  const end = ta.selectionStart;
  const hasClosing = ta.value.slice(end, end + 2) === ']]';
  const insertText = `[[${cand.title}]]`;
  const nextPos = start + insertText.length;

  ta.value = ta.value.slice(0, start) + insertText + ta.value.slice(hasClosing ? end + 2 : end);
  ta.focus();
  ta.selectionStart = ta.selectionEnd = nextPos;

  const note = wsGetActiveNote();
  if (note) {
    note.content = ta.value;
    note.updatedAt = Date.now();
    wsSaveVault(false);
  }
  wsCloseWikilinkPopup();
}

function wsCloseWikilinkPopup() {
  wsWikilinkState.open = false;
  const pop = document.getElementById('ws-wikilink-popup');
  if (pop) pop.classList.add('hidden');
}

function wsInsertAtCursor(snippet) {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  if (vault.mode !== 'edit') {
    vault.mode = 'edit';
    wsSaveUiPrefs();
    wsRenderWorkspace();
  }
  const ta = document.getElementById('ws-editor-textarea');
  const note = wsGetActiveNote();
  if (!ta || !note) return;
  ta.focus();
  const start = ta.selectionStart;
  const end = ta.selectionEnd;
  ta.value = ta.value.slice(0, start) + snippet + ta.value.slice(end);
  ta.selectionStart = ta.selectionEnd = start + snippet.length;
  note.content = ta.value;
  note.updatedAt = Date.now();
  wsSaveVault(false);
}

function wsInsertWikilinkTrigger() {
  if (!wsCanEditVault()) return;
  wsInsertAtCursor('[[');
  const ta = document.getElementById('ws-editor-textarea');
  if (ta) wsCheckWikilinkAutocomplete(ta);
}

function wsOpenEmbedInsert(type) {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  vault.mode = 'edit';
  wsSaveUiPrefs();
  wsEmbedInsertType = (wsEmbedInsertType === type) ? null : type;
  wsRenderWorkspace();
}

function wsCancelEmbedInsert() {
  wsEmbedInsertType = null;
  wsRenderWorkspace();
}

function wsConfirmInsertEmbed() {
  if (!wsCanEditVault() || !wsEmbedInsertType) return;
  const urlEl = document.getElementById('ws-embed-url-input');
  const capEl = document.getElementById('ws-embed-caption-input');
  const url = urlEl ? urlEl.value.trim() : '';
  const cap = capEl ? capEl.value.trim() : '';
  if (!url) return;

  let snippet = '';
  if (wsEmbedInsertType === 'image') {
    snippet = `\n![${cap || 'Image'}](${url})\n`;
  } else if (wsEmbedInsertType === 'video') {
    snippet = `\n@[video${cap ? '|' + cap : ''}](${url})\n`;
  } else if (wsEmbedInsertType === 'audio') {
    snippet = `\n@[audio${cap ? '|' + cap : ''}](${url})\n`;
  } else if (wsEmbedInsertType === 'web') {
    const h = /^\d{3,4}$/.test(cap) ? `|${cap}` : '';
    snippet = `\n@[web${h}](${url})\n`;
  }

  wsEmbedInsertType = null;
  wsRenderWorkspace();
  wsInsertAtCursor(snippet);
}

async function wsEnsureGhFoldersLoaded() {
  if (!wsCanEditVault() || wsHasLoadedGhFolders) return;
  wsHasLoadedGhFolders = true;
  const folders = await fetchGitHubFolders();
  if (Array.isArray(folders) && folders.length > 0) {
    wsGhFolders = Array.from(new Set(['work-media', ...folders]));
    if (wsIsWorkspaceVisible()) {
      wsRenderWorkspace();
    }
  }
}

function wsSetMediaStorageTarget(target) {
  wsMediaStorageTarget = target === 'github' ? 'github' : 'r2';
  if (wsMediaStorageTarget === 'github') {
    wsEnsureGhFoldersLoaded();
  }
  wsRenderWorkspace();
}

function wsSetMediaGhFolder(folderName) {
  wsMediaGhFolder = String(folderName || 'work-media').trim() || 'work-media';
}

async function wsCreateMediaGhFolder() {
  if (!wsCanEditVault()) return;
  const raw = window.prompt('输入要在 GitHub (rudy-vault) 创建的文件夹路径（例如 work-media/english）：', wsMediaGhFolder || 'work-media');
  if (!raw) return;
  const clean = raw.trim().replace(/^\/+|\/+$/g, '');
  if (!clean) return;
  wsCloudSyncState = 'CREATING FOLDER...';
  wsUpdateCloudSyncBadge();
  try {
    await createGitHubFolder(clean);
    if (!wsGhFolders.includes(clean)) wsGhFolders.push(clean);
    wsMediaGhFolder = clean;
    wsMediaStorageTarget = 'github';
    wsCloudSyncState = 'FOLDER READY';
    wsRenderWorkspace();
  } catch (err) {
    console.error('GitHub folder create failed:', err);
    wsCloudSyncState = 'FOLDER ERROR';
    wsUpdateCloudSyncBadge();
  }
}

async function wsArchiveVaultToGitHub() {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  wsCloudSyncState = 'SYNCING TO GH...';
  wsUpdateCloudSyncBadge();
  try {
    await archiveVaultToGitHub({
      sortOrder: vault.sortOrder || 'manual',
      folders: vault.folders,
      notes: vault.notes
    });
    wsCloudSyncState = 'GH ARCHIVED ✓';
  } catch (err) {
    console.error('GitHub vault archive failed:', err);
    wsCloudSyncState = 'GH SYNC ERROR';
  }
  wsUpdateCloudSyncBadge();
}

async function wsUploadMediaToR2(event) {
  if (!wsCanEditVault()) return;
  const rawFile = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!rawFile) return;

  wsCloudSyncState = 'UPLOADING...';
  wsUpdateCloudSyncBadge();
  try {
    if (typeof warnIfUnsupportedHeicFiles === 'function') {
      await warnIfUnsupportedHeicFiles([rawFile], (msg, isWarn) => {
        if (isWarn) window.alert(msg);
      });
    }
    const isVideo = rawFile.type && rawFile.type.startsWith('video/');
    const isAudio = rawFile.type && rawFile.type.startsWith('audio/');
    const isImage = (rawFile.type && rawFile.type.startsWith('image/')) || (typeof isHeicLikeFile === 'function' && isHeicLikeFile(rawFile));
    const file = (isImage && typeof compressImageFileForSpeed === 'function')
      ? await compressImageFileForSpeed(rawFile, 1600, 0.84)
      : rawFile;

    // Audio always uses R2 random URL; images & videos default to private GitHub vault
    const uploadTargetFn = (!isAudio && wsMediaStorageTarget === 'github')
      ? (f) => uploadSingleFileToGitHub(f, wsMediaGhFolder)
      : (f) => uploadSingleFileToR2(f);

    let posterUrl = '';
    if (isVideo && typeof extractVideoPosterFile === 'function') {
      const posterFile = await extractVideoPosterFile(file, 960).catch(() => null);
      if (posterFile) {
        const posterUp = await uploadTargetFn(posterFile).catch(() => null);
        if (posterUp && posterUp.url) posterUrl = posterUp.url;
      }
    }

    const uploaded = await uploadTargetFn(file);
    const cleanName = (rawFile.name || 'Media').replace(/\.[^/.]+$/, '');
    let snippet = '';
    if (isVideo) {
      snippet = posterUrl
        ? `\n@[video|${cleanName}|${posterUrl}](${uploaded.url})\n`
        : `\n@[video|${cleanName}](${uploaded.url})\n`;
    } else if (file.type && file.type.startsWith('audio/')) {
      snippet = `\n@[audio|${cleanName}](${uploaded.url})\n`;
    } else {
      snippet = `\n![${cleanName}](${uploaded.url})\n`;
    }
    wsInsertAtCursor(snippet);
    wsCloudSyncState = (!isAudio && wsMediaStorageTarget === 'github') ? 'GH UPLOADED' : 'R2 SYNCED';
  } catch (err) {
    console.error('Vault media upload failed:', err);
    wsCloudSyncState = 'UPLOAD ERROR';
  }
  wsUpdateCloudSyncBadge();
}

function wsFollowWikilinkEl(el) {
  if (!el) return;
  const noteId = el.getAttribute('data-wikilink-id');
  if (noteId) {
    const vault = wsLoadVault();
    if (vault.notes.some(n => n.id === noteId)) {
      wsOpenNote(noteId);
      return;
    }
  }
  const targetTitle = el.getAttribute('data-wikilink') || '';
  wsFollowWikilink(targetTitle);
}

function wsFollowWikilink(targetTitle) {
  const clean = (targetTitle || '').trim();
  if (!clean) return;
  const existing = wsFindNoteByTitle(clean);
  if (existing) {
    wsOpenNote(existing.id);
    return;
  }
  // Strict guard: only logged-in Admin can create a new note from an unresolved [[link]]
  if (!wsCanEditVault()) return;

  const vault = wsLoadVault();
  const newNote = {
    id: `ws-n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    zettelId: '',
    zettelType: 'permanent',
    source: '',
    hidden: false,
    isDraft: false,
    title: clean,
    folderId: null,
    bookmarked: false,
    updatedAt: Date.now(),
    content: `# ${clean}\n\n`
  };
  vault.notes.unshift(newNote);
  if (!vault.openTabIds.includes(newNote.id)) {
    vault.openTabIds.push(newNote.id);
  }
  vault.activeNoteId = newNote.id;
  vault.mode = 'edit';
  wsSaveVault(true);
  wsRenderWorkspace();
}

function wsToggleTaskCheckbox(lineIndex) {
  if (!wsCanEditVault()) return;
  const note = wsGetActiveNote();
  if (!note) return;
  const lines = (note.content || '').split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return;
  if (/^(\s*[-*+]\s+)\[ \]/.test(lines[lineIndex])) {
    lines[lineIndex] = lines[lineIndex].replace(/^(\s*[-*+]\s+)\[ \]/, '$1[x]');
  } else if (/^(\s*[-*+]\s+)\[[xX]\]/.test(lines[lineIndex])) {
    lines[lineIndex] = lines[lineIndex].replace(/^(\s*[-*+]\s+)\[[xX]\]/, '$1[ ]');
  }
  note.content = lines.join('\n');
  note.updatedAt = Date.now();
  wsSaveVault(false);
  wsRenderWorkspace();
}

/* ========================================================================
   RICH MARKDOWN EMBED HELPERS (WEBPAGES, VIDEO, AUDIO, IMAGES)
   ======================================================================== */
function wsSanitizeEmbedUrl(rawUrl) {
  const u = String(rawUrl || '').trim();
  if (/^https?:\/\/[^\s"'<>]+$/i.test(u) || /^\.\/[^\s"'<>]+$/i.test(u)) {
    return u;
  }
  return '';
}

function wsExtractHostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch (_e) {
    return 'External Source';
  }
}

function wsGetVideoIframeSrc(url) {
  // YouTube: watch?v=, youtu.be/, shorts/, embed/
  const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  if (ytMatch) {
    return { provider: 'YouTube', src: `https://www.youtube.com/embed/${ytMatch[1]}` };
  }
  // Vimeo
  const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch) {
    return { provider: 'Vimeo', src: `https://player.vimeo.com/video/${vimeoMatch[1]}` };
  }
  // Bilibili BV
  const biliMatch = url.match(/bilibili\.com\/video\/(BV[A-Za-z0-9]+)/i);
  if (biliMatch) {
    return { provider: 'Bilibili', src: `https://player.bilibili.com/player.html?bvid=${biliMatch[1]}&high_quality=1&autoplay=0` };
  }
  return null;
}

function wsIsAudioUrl(url) {
  const clean = (url || '').split('?')[0].toLowerCase();
  return /\.(mp3|wav|m4a|ogg|aac|flac|opus)$/.test(clean);
}

function wsIsDirectVideoUrl(url) {
  const clean = (url || '').split(/[?#]/)[0].toLowerCase();
  return /\.(mp4|webm|mov|m4v|ogv)$/.test(clean);
}

function wsRenderVideoEmbedHtml(url, caption = '', explicitPoster = '') {
  const safeUrl = wsSanitizeEmbedUrl(url);
  if (!safeUrl) return '';
  const { cleanUrl, posterUrl: hashPoster } = typeof parseVideoUrlAndPoster === 'function'
    ? parseVideoUrlAndPoster(safeUrl)
    : { cleanUrl: safeUrl, posterUrl: '' };
  const posterCandidate = wsSanitizeEmbedUrl(explicitPoster || hashPoster || '');
  const safeCap = escapeHtmlSafely(caption || wsExtractHostname(cleanUrl));
  const iframeInfo = wsGetVideoIframeSrc(cleanUrl);
  if (iframeInfo) {
    return `
      <div class="ws-embed-card">
        <div class="ws-embed-bar">
          <span class="truncate">▶ ${iframeInfo.provider}${caption ? ' · ' + escapeHtmlSafely(caption) : ''}</span>
          <a href="${escapeHtmlSafely(cleanUrl)}" target="_blank" rel="noopener noreferrer">Open ↗</a>
        </div>
        <div class="ws-video-aspect">
          <iframe src="${escapeHtmlSafely(iframeInfo.src)}" loading="lazy" allowfullscreen allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"></iframe>
        </div>
      </div>
    `;
  }
  const posterAttr = posterCandidate ? ` poster="${escapeHtmlSafely(posterCandidate)}"` : '';
  const preloadAttr = posterCandidate ? 'none' : 'metadata';
  return `
    <div class="ws-embed-card">
      <div class="ws-embed-bar">
        <span class="truncate">▶ Video · ${safeCap}</span>
        <a href="${escapeHtmlSafely(cleanUrl)}" target="_blank" rel="noopener noreferrer">Source ↗</a>
      </div>
      <video src="${escapeHtmlSafely(withVideoFirstFrameHint(cleanUrl))}"${posterAttr} controls playsinline preload="${preloadAttr}" class="w-full max-h-[460px] bg-black block"></video>
    </div>
  `;
}

function wsRenderAudioEmbedHtml(url, title = '') {
  const safeUrl = wsSanitizeEmbedUrl(url);
  if (!safeUrl) return '';
  const displayTitle = escapeHtmlSafely(title || safeUrl.split('/').pop().split('?')[0] || 'Audio Track');
  return `
    <div class="ws-audio-card">
      <div class="flex items-center justify-between gap-2 font-mono-code text-[11px]">
        <span class="text-[#e4d4a7] truncate">♪ ${displayTitle}</span>
        <a href="${escapeHtmlSafely(safeUrl)}" target="_blank" rel="noopener noreferrer" class="text-white/45 hover:text-[#e4d4a7] shrink-0">Open ↗</a>
      </div>
      <audio src="${escapeHtmlSafely(safeUrl)}" controls preload="none"></audio>
    </div>
  `;
}

function wsRenderWebEmbedHtml(url, heightPx = 460, label = '') {
  const safeUrl = wsSanitizeEmbedUrl(url);
  if (!safeUrl) return '';
  const videoInfo = wsGetVideoIframeSrc(safeUrl);
  if (videoInfo) {
    return wsRenderVideoEmbedHtml(safeUrl, label);
  }
  const clampedH = Math.max(220, Math.min(900, Number(heightPx) || 460));
  const host = escapeHtmlSafely(label || wsExtractHostname(safeUrl));
  return `
    <div class="ws-embed-card">
      <div class="ws-embed-bar">
        <span class="flex items-center gap-2 min-w-0">
          <span class="w-2 h-2 rounded-full bg-[#e4d4a7]/70 shrink-0"></span>
          <span class="truncate">${host}</span>
        </span>
        <a href="${escapeHtmlSafely(safeUrl)}" target="_blank" rel="noopener noreferrer">Open Webpage ↗</a>
      </div>
      <iframe
        src="${escapeHtmlSafely(safeUrl)}"
        loading="lazy"
        sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
        referrerpolicy="no-referrer-when-downgrade"
        allowfullscreen
        class="w-full block border-0 bg-[#0b0c10]"
        style="height: ${clampedH}px;"
      ></iframe>
    </div>
  `;
}

function wsRenderImageEmbedHtml(url, altAndWidth = '') {
  const safeUrl = wsSanitizeEmbedUrl(url);
  if (!safeUrl) return '';
  let alt = altAndWidth;
  let widthStyle = '';
  const parts = String(altAndWidth || '').split('|');
  if (parts.length === 2 && /^\d{2,4}$/.test(parts[1].trim())) {
    alt = parts[0].trim();
    widthStyle = `style="max-width: min(100%, ${parts[1].trim()}px);"`;
  }
  const safeAlt = escapeHtmlSafely(alt);
  return `
    <figure class="ws-embed-figure">
      <img src="${escapeHtmlSafely(safeUrl)}" alt="${safeAlt}" ${widthStyle} loading="lazy" decoding="async" />
      ${safeAlt && safeAlt.toLowerCase() !== 'image' ? `<figcaption class="ws-embed-caption">${safeAlt}</figcaption>` : ''}
    </figure>
  `;
}

/**
 * Detects standalone embed lines:
 * - @[web](url), @[web|520](url), @[iframe](url), @[embed](url)
 * - @[video](url), @[video|Caption](url)
 * - @[audio](url), @[audio|Title](url)
 * - ![web](url), ![iframe](url), ![embed](url)
 * - ![caption](video_or_audio_or_youtube_or_image_url)
 * - ![[https://...]] (Obsidian external media embed)
 * - <iframe src="https://..."></iframe> (safe sanitized iframe)
 */
function wsTryRenderBlockEmbed(trimmedLine) {
  // 1. Explicit @[type|opt](url)
  const explicitMatch = trimmedLine.match(/^@\[(web|iframe|embed|video|audio|image)(?:\|([^\]]+))?\]\(([^)\s]+)\)$/i);
  if (explicitMatch) {
    const kind = explicitMatch[1].toLowerCase();
    const opt = (explicitMatch[2] || '').trim();
    const url = explicitMatch[3].trim();
    if (kind === 'video') {
      const barIdx = opt.lastIndexOf('|https');
      if (barIdx !== -1) {
        return wsRenderVideoEmbedHtml(url, opt.slice(0, barIdx).trim(), opt.slice(barIdx + 1).trim());
      }
      return wsRenderVideoEmbedHtml(url, opt);
    }
    if (kind === 'audio') return wsRenderAudioEmbedHtml(url, opt);
    if (kind === 'image') return wsRenderImageEmbedHtml(url, opt);
    const h = /^\d{3,4}$/.test(opt) ? Number(opt) : 460;
    const lbl = /^\d{3,4}$/.test(opt) ? '' : opt;
    return wsRenderWebEmbedHtml(url, h, lbl);
  }

  // 2. Standard Markdown ![alt](url) on its own line (auto-detects web/video/audio/image)
  const mdMediaMatch = trimmedLine.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
  if (mdMediaMatch) {
    const alt = mdMediaMatch[1].trim();
    const altLower = alt.toLowerCase();
    const url = mdMediaMatch[2].trim();
    if (/^(web|iframe|embed)(?:\|\d{3,4})?$/i.test(altLower)) {
      const hPart = altLower.split('|')[1];
      return wsRenderWebEmbedHtml(url, hPart ? Number(hPart) : 460);
    }
    if (altLower === 'video' || wsIsDirectVideoUrl(url) || wsGetVideoIframeSrc(url)) {
      return wsRenderVideoEmbedHtml(url, altLower === 'video' ? '' : alt);
    }
    if (altLower === 'audio' || wsIsAudioUrl(url)) {
      return wsRenderAudioEmbedHtml(url, altLower === 'audio' ? '' : alt);
    }
    return wsRenderImageEmbedHtml(url, alt);
  }

  // 3. Obsidian ![[https://...]] or ![[https://...|opt]]
  const obsEmbedMatch = trimmedLine.match(/^!\[\[(https?:\/\/[^\]|]+)(?:\|([^\]]+))?\]\]$/i);
  if (obsEmbedMatch) {
    const url = obsEmbedMatch[1].trim();
    const opt = (obsEmbedMatch[2] || '').trim();
    if (wsIsDirectVideoUrl(url) || wsGetVideoIframeSrc(url)) return wsRenderVideoEmbedHtml(url, opt);
    if (wsIsAudioUrl(url)) return wsRenderAudioEmbedHtml(url, opt);
    if (/\.(png|jpe?g|gif|webp|avif|svg)(\?|$)/i.test(url)) return wsRenderImageEmbedHtml(url, opt ? `|${opt}` : '');
    const h = /^\d{3,4}$/.test(opt) ? Number(opt) : 460;
    return wsRenderWebEmbedHtml(url, h);
  }

  // 4. Safe raw <iframe src="https://..." ...></iframe>
  const iframeTagMatch = trimmedLine.match(/^<iframe\b[^>]*\bsrc=["'](https?:\/\/[^"']+)["'][^>]*>(?:<\/iframe>)?$/i);
  if (iframeTagMatch) {
    const src = iframeTagMatch[1];
    const hMatch = trimmedLine.match(/\bheight=["']?(\d{3,4})["']?/i);
    return wsRenderWebEmbedHtml(src, hMatch ? Number(hMatch[1]) : 460);
  }

  return null;
}

/**
 * Self-contained Markdown + Obsidian [[Wikilink]] Renderer for Reading Mode.
 */
function wsRenderInlineMarkdown(raw) {
  let s = escapeHtmlSafely(raw || '');

  // Inline code (protect contents)
  const codeTokens = [];
  s = s.replace(/`([^`]+)`/g, (_m, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${code}</code>`);
    return `@@CODE_${idx}@@`;
  });

  // Obsidian [[Wikilinks]] and [[Note|Alias]] — tokenized so special chars (', ", &, *, #) never break HTML/JS
  const wikilinkTokens = [];
  s = s.replace(/(!?)\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (full, bang, target, alias) => {
    if (bang === '!') return full;
    const rawTarget = wsDecodeHtmlEntities(target).trim();
    const rawLabel = (alias ? wsDecodeHtmlEntities(alias) : rawTarget).trim();
    if (!rawTarget) return full;

    const existing = wsFindNoteByTitle(rawTarget);
    const exists = Boolean(existing);
    const safeLabelHtml = escapeHtmlSafely(rawLabel);
    const safeTargetAttr = wsEscapeAttr(rawTarget);
    const safeTitleAttr = wsEscapeAttr(exists ? `Open note: ${existing.title}` : `Create note: ${rawTarget}`);

    const idx = wikilinkTokens.length;
    if (!exists && !wsCanEditVault()) {
      wikilinkTokens.push(`<span class="ws-wikilink is-unresolved" title="Note not yet published">${safeLabelHtml}</span>`);
    } else {
      wikilinkTokens.push(
        `<span role="button" tabindex="0" data-wikilink="${safeTargetAttr}" data-wikilink-id="${existing ? existing.id : ''}" onclick="wsFollowWikilinkEl(this)" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();wsFollowWikilinkEl(this);}" class="ws-wikilink ${exists ? '' : 'is-unresolved'}" title="${safeTitleAttr}">${safeLabelHtml}</span>`
      );
    }
    return `@@WIKILINK_${idx}@@`;
  });

  // Inline images ![alt](url)
  s = s.replace(/!\[([^\]]*)\]\(((?:https?:\/\/|\.\/)[^\s)]+)\)/g, (_m, alt, url) => {
    const safeUrl = wsSanitizeEmbedUrl(wsDecodeHtmlEntities(url));
    if (!safeUrl) return '';
    const rawAlt = wsDecodeHtmlEntities(alt);
    if (wsIsAudioUrl(safeUrl)) return wsRenderAudioEmbedHtml(safeUrl, rawAlt);
    if (wsIsDirectVideoUrl(safeUrl) || wsGetVideoIframeSrc(safeUrl)) return wsRenderVideoEmbedHtml(safeUrl, rawAlt);
    return `<img src="${wsEscapeAttr(safeUrl)}" alt="${wsEscapeAttr(rawAlt)}" class="max-w-full rounded-xl border border-white/10 my-2 inline-block" loading="lazy" />`;
  });

  // Links [text](url)
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, url) => {
    const safeUrl = wsSanitizeEmbedUrl(wsDecodeHtmlEntities(url));
    if (!safeUrl) return label;
    return `<a href="${wsEscapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer" class="ws-ext-link">${label}</a>`;
  });

  // Highlight ==text==
  s = s.replace(/==([^=]+)==/g, '<mark>$1</mark>');

  // Bold & Italic & Strikethrough
  s = s.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong class="text-[#f6f1e3] font-semibold">$1</strong>');
  s = s.replace(/\*([^*]+)\*/g, '<em class="italic">$1</em>');
  s = s.replace(/~~([^~]+)~~/g, '<del class="opacity-55">$1</del>');

  // Tags #tag
  s = s.replace(/(^|\s)#([a-zA-Z0-9_/-]+)/g, '$1<span class="ws-tag-pill">#$2</span>');

  // Restore wikilinks & inline code tokens
  s = s.replace(/@@WIKILINK_(\d+)@@/g, (_m, idx) => wikilinkTokens[Number(idx)] || '');
  s = s.replace(/@@CODE_(\d+)@@/g, (_m, idx) => codeTokens[Number(idx)] || '');
  return s;
}

function wsComputeReadingStats(mdText) {
  const cleaned = String(mdText || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/@\[(?:web|iframe|embed|video|audio|image)[^\]]*\]\([^)]*\)/gi, ' ')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, a, b) => b || a)
    .replace(/[#>*_~=`|-]/g, ' ');
  const cjkMatches = cleaned.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;
  const latinWords = cleaned
    .replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(w => /[A-Za-z0-9]/.test(w));
  const enCount = latinWords.length;
  const totalWords = enCount + cjkCount;
  const minutes = totalWords > 0 ? Math.max(1, Math.ceil((enCount / 200) + (cjkCount / 350))) : 0;
  const label = totalWords > 0
    ? `${totalWords.toLocaleString()} ${totalWords === 1 ? 'word' : 'words'} · ~${minutes} min read`
    : 'Empty note';
  return { words: totalWords, minutes, label };
}

function wsExtractHeadings(mdText) {
  const lines = String(mdText || '').replace(/\r\n/g, '\n').split('\n');
  const headings = [];
  let inCode = false;
  for (const line of lines) {
    if (/^```/.test(line.trim())) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    const m = line.match(/^(#{2,3})\s+(.+)$/);
    if (m) {
      const plain = m[2]
        .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_f, a, b) => (b || a).trim())
        .replace(/\*\*|\*|`|~~|==/g, '')
        .trim();
      if (plain) {
        headings.push({ id: `ws-h-${headings.length}`, level: m[1].length, text: plain });
      }
    }
  }
  return headings;
}

function wsScrollToHeading(headingId) {
  const container = document.getElementById('ws-preview-body');
  const target = headingId ? document.getElementById(headingId) : null;
  if (!container || !target) return;
  const cRect = container.getBoundingClientRect();
  const tRect = target.getBoundingClientRect();
  const nextTop = container.scrollTop + (tRect.top - cRect.top) - 18;
  container.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
  target.classList.remove('ws-heading-flash');
  void target.offsetWidth;
  target.classList.add('ws-heading-flash');
  setTimeout(() => target.classList.remove('ws-heading-flash'), 1400);
}

function wsCopyNoteShareLink(noteId, btnEl) {
  if (!noteId) return;
  const url = `${window.location.origin}${window.location.pathname}#work/${encodeURIComponent(noteId)}`;
  const flashCopied = () => {
    if (!btnEl) return;
    const prevHtml = btnEl.innerHTML;
    btnEl.innerHTML = '<span>✓</span><span class="hidden sm:inline">Copied</span>';
    btnEl.classList.add('text-emerald-400');
    setTimeout(() => {
      btnEl.innerHTML = prevHtml;
      btnEl.classList.remove('text-emerald-400');
    }, 1800);
  };
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(url).then(flashCopied).catch(() => {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (_e) {}
      ta.remove();
      flashCopied();
    });
  } else {
    const ta = document.createElement('textarea');
    ta.value = url;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (_e) {}
    ta.remove();
    flashCopied();
  }
}

function wsRenderMarkdown(mdText) {
  const lines = (mdText || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inCode = false;
  let codeBuf = [];
  let listType = null; // 'ul' | 'ol'
  let headingIdx = 0;
  const canToggleTask = wsCanEditVault();

  function closeList() {
    if (listType) {
      out.push(listType === 'ul' ? '</ul>' : '</ol>');
      listType = null;
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Fenced code blocks
    if (/^```/.test(trimmed)) {
      closeList();
      if (!inCode) {
        inCode = true;
        codeBuf = [];
      } else {
        inCode = false;
        out.push(`<pre><code>${escapeHtmlSafely(codeBuf.join('\n'))}</code></pre>`);
        codeBuf = [];
      }
      continue;
    }

    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    // Empty line
    if (!trimmed) {
      closeList();
      continue;
    }

    // Standalone Rich Embeds (Webpage iframe, Video, Audio, Image)
    const embedHtml = wsTryRenderBlockEmbed(trimmed);
    if (embedHtml) {
      closeList();
      out.push(embedHtml);
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:---|\*\*\*|___)\s*$/.test(line)) {
      closeList();
      out.push('<hr />');
      continue;
    }

    // Headings (attach deterministic IDs to h2/h3 for Outline jump)
    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      closeList();
      const lvl = hMatch[1].length;
      if (lvl === 2 || lvl === 3) {
        const plain = hMatch[2]
          .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_f, a, b) => (b || a).trim())
          .replace(/\*\*|\*|`|~~|==/g, '')
          .trim();
        const idAttr = plain ? ` id="ws-h-${headingIdx++}"` : '';
        out.push(`<h${lvl}${idAttr}>${wsRenderInlineMarkdown(hMatch[2])}</h${lvl}>`);
      } else {
        out.push(`<h${lvl}>${wsRenderInlineMarkdown(hMatch[2])}</h${lvl}>`);
      }
      continue;
    }

    // Markdown Tables
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      closeList();
      const splitTableRow = (rowStr) => rowStr.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
      const headers = splitTableRow(line);
      i += 1;
      const rows = [];
      while (i + 1 < lines.length && lines[i + 1].includes('|') && lines[i + 1].trim()) {
        i += 1;
        rows.push(splitTableRow(lines[i]));
      }
      out.push(`<table><thead><tr>${headers.map(h => `<th>${wsRenderInlineMarkdown(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${wsRenderInlineMarkdown(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }

    // Blockquotes & Obsidian callouts
    if (/^>\s?/.test(line)) {
      closeList();
      const quoteLines = [];
      let j = i;
      while (j < lines.length && /^>\s?/.test(lines[j])) {
        quoteLines.push(lines[j].replace(/^>\s?/, ''));
        j += 1;
      }
      i = j - 1;
      const calloutMatch = quoteLines[0].match(/^\[!(\w+)\]\s*(.*)$/i);
      if (calloutMatch) {
        const title = calloutMatch[2] || calloutMatch[1].toUpperCase();
        const rest = quoteLines.slice(1).map(l => `<p>${wsRenderInlineMarkdown(l)}</p>`).join('');
        out.push(`<blockquote><div class="font-mono-code text-xs uppercase tracking-wider text-[#e4d4a7] not-italic mb-1">✦ ${escapeHtmlSafely(title)}</div>${rest}</blockquote>`);
      } else {
        out.push(`<blockquote>${quoteLines.map(l => `<p>${wsRenderInlineMarkdown(l)}</p>`).join('')}</blockquote>`);
      }
      continue;
    }

    // Task list item (checkbox disabled for visitors)
    const taskMatch = line.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/);
    if (taskMatch) {
      if (listType !== 'ul') {
        closeList();
        listType = 'ul';
        out.push('<ul>');
      }
      const checked = taskMatch[1].toLowerCase() === 'x';
      out.push(`<li class="ws-task-item"><input type="checkbox" ${checked ? 'checked' : ''} ${canToggleTask ? `onchange="wsToggleTaskCheckbox(${i})"` : 'disabled'} /><span class="${checked ? 'line-through opacity-55' : ''}">${wsRenderInlineMarkdown(taskMatch[2])}</span></li>`);
      continue;
    }

    // Unordered list
    const ulMatch = line.match(/^\s*[-*+]\s+(.+)$/);
    if (ulMatch) {
      if (listType !== 'ul') {
        closeList();
        listType = 'ul';
        out.push('<ul>');
      }
      out.push(`<li>${wsRenderInlineMarkdown(ulMatch[1])}</li>`);
      continue;
    }

    // Ordered list
    const olMatch = line.match(/^\s*\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listType !== 'ol') {
        closeList();
        listType = 'ol';
        out.push('<ol>');
      }
      out.push(`<li>${wsRenderInlineMarkdown(olMatch[1])}</li>`);
      continue;
    }

    closeList();
    out.push(`<p>${wsRenderInlineMarkdown(line)}</p>`);
  }

  closeList();
  if (inCode && codeBuf.length > 0) {
    out.push(`<pre><code>${escapeHtmlSafely(codeBuf.join('\n'))}</code></pre>`);
  }

  return out.length > 0 ? out.join('') : '<p class="text-white/35 italic">This note is empty.</p>';
}

/* ========================================================================
   CRUD ACTIONS (SMOOTH SIDEBAR + STRICT ADMIN GUARDS FOR ALL MUTATIONS)
   ======================================================================== */
function wsToggleSidebar() {
  const vault = wsLoadVault();
  vault.sidebarOpen = !vault.sidebarOpen;
  if (window.innerWidth >= 768) {
    wsSaveUiPrefs();
  }

  const sidebarEl = document.getElementById('ws-sidebar-pane');
  const backdropEl = document.getElementById('ws-mobile-backdrop');
  const btnEl = document.getElementById('ws-ribbon-sidebar-btn');
  if (sidebarEl) {
    sidebarEl.classList.toggle('is-collapsed', !vault.sidebarOpen);
    if (backdropEl) {
      backdropEl.classList.toggle('is-open', vault.sidebarOpen);
    }
    if (btnEl) {
      btnEl.classList.toggle('is-active', vault.sidebarOpen);
      btnEl.title = vault.sidebarOpen ? 'Collapse Sidebar' : 'Expand Sidebar';
      btnEl.setAttribute('aria-label', btnEl.title);
    }
    return;
  }
  wsRenderWorkspace();
}

function wsToggleFullscreen(forceState, fromPopstate = false, skipHistoryPop = false) {
  const prevState = wsIsFullscreen;
  wsIsFullscreen = typeof forceState === 'boolean' ? forceState : !wsIsFullscreen;
  if (!prevState && wsIsFullscreen && typeof pushOverlayHistoryMarker === 'function') {
    pushOverlayHistoryMarker('ws-fullscreen');
  } else if (prevState && !wsIsFullscreen) {
    if (fromPopstate || skipHistoryPop) {
      if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('ws-fullscreen');
    } else if (typeof popOverlayHistoryMarker === 'function') {
      popOverlayHistoryMarker('ws-fullscreen');
    }
  }
  const root = document.getElementById('ws-obsidian-root');
  if (root) {
    root.classList.toggle('is-fullscreen', wsIsFullscreen);
  }
  document.body.classList.toggle('ws-fullscreen-lock', wsIsFullscreen);

  const fsBtn = document.getElementById('ws-fullscreen-btn');
  if (fsBtn) {
    fsBtn.title = wsIsFullscreen ? 'Exit Fullscreen (Esc)' : 'Expand Fullscreen';
    fsBtn.setAttribute('aria-label', fsBtn.title);
    fsBtn.innerHTML = wsIsFullscreen
      ? `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline><line x1="14" y1="10" x2="21" y2="3"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>`
      : `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>`;
  }

  if (typeof butterflyEl !== 'undefined' && butterflyEl) {
    if (wsIsFullscreen) {
      butterflyEl.style.opacity = '0';
      if (typeof butterflyBubbleEl !== 'undefined' && butterflyBubbleEl) {
        butterflyBubbleEl.classList.remove('is-visible');
      }
    } else if (typeof currentView !== 'undefined' && currentView === 'chapter' && !wsGraphOpen) {
      setTimeout(() => syncButterflyToCloseButton(false), 60);
    }
  }
}



function wsRenderSidebarOnly() {
  const inner = document.querySelector('#ws-sidebar-pane .ws-sidebar-inner');
  if (!inner) {
    wsRenderWorkspace();
    return;
  }
  const vault = wsLoadVault();
  const canEdit = wsCanEditVault();
  const scrollEl = document.getElementById('ws-sidebar-scroll');
  const prevScroll = scrollEl ? scrollEl.scrollTop : 0;
  inner.innerHTML = wsBuildSidebarHtml(vault, canEdit);
  const nextScroll = document.getElementById('ws-sidebar-scroll');
  if (nextScroll) nextScroll.scrollTop = prevScroll;
}

function wsSwitchSidebarTab(tab, ensureOpen = false) {
  const vault = wsLoadVault();
  vault.sidebarTab = tab;
  if (ensureOpen) vault.sidebarOpen = true;
  wsSaveUiPrefs();
  if (ensureOpen) {
    wsRenderWorkspace();
  } else {
    wsRenderSidebarOnly();
  }
  if (tab === 'search') {
    const inp = document.getElementById('ws-sidebar-search-input');
    if (inp) inp.focus();
  }
}

function wsUpdateSearchQuery(val) {
  const vault = wsLoadVault();
  vault.searchQuery = val || '';
  const resultsEl = document.getElementById('ws-sidebar-scroll');
  if (vault.sidebarTab === 'search' && resultsEl) {
    resultsEl.innerHTML = wsBuildSearchResultsHtml(vault);
    resultsEl.scrollTop = 0;
  } else {
    wsRenderSidebarOnly();
  }
}

function wsCycleSortOrder() {
  const vault = wsLoadVault();
  const order = ['manual', 'asc', 'desc', 'recent'];
  const curIdx = order.indexOf(vault.sortOrder);
  vault.sortOrder = order[(curIdx + 1) % order.length];
  if (vault.sortOrder !== 'manual') {
    wsReorderMode = false;
  }
  wsSaveUiPrefs();
  if (wsCanEditVault()) {
    wsSaveVault(true);
  }
  wsRenderSidebarOnly();
}

function wsToggleReorderMode() {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  wsReorderMode = !wsReorderMode;
  if (wsReorderMode && vault.sortOrder !== 'manual') {
    wsBakeCurrentSortIntoManualOrder(vault);
    wsSaveVault(true);
  }
  wsRenderSidebarOnly();
}

function wsToggleAllFolders() {
  const vault = wsLoadVault();
  const allCollapsed = vault.folders.every(f => f.collapsed);
  vault.folders.forEach(f => { f.collapsed = !allCollapsed; });
  if (wsCanEditVault()) wsSaveVault(false);
  wsRenderSidebarOnly();
}

function wsToggleFolder(folderId) {
  const vault = wsLoadVault();
  const f = vault.folders.find(x => x.id === folderId);
  if (!f) return;
  f.collapsed = !f.collapsed;
  if (wsCanEditVault()) wsSaveVault(false);
  wsRenderSidebarOnly();
}

function wsCreateNote(folderId = null) {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  const title = wsGetUniqueNoteTitle('Untitled');
  const newNote = {
    id: `ws-n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    zettelId: '',
    zettelType: 'permanent',
    source: '',
    hidden: false,
    isDraft: false,
    title,
    folderId: folderId || null,
    bookmarked: false,
    updatedAt: Date.now(),
    content: ''
  };
  if (folderId) {
    const f = vault.folders.find(x => x.id === folderId);
    if (f) f.collapsed = false;
  }
  vault.notes.unshift(newNote);
  if (!vault.openTabIds.includes(newNote.id)) {
    vault.openTabIds.push(newNote.id);
  }
  vault.activeNoteId = newNote.id;
  vault.mode = 'edit';
  vault.sidebarTab = 'files';
  wsSaveVault(true);
  wsRenderWorkspace();
  const titleInp = document.getElementById('ws-note-title-input');
  if (titleInp) {
    titleInp.focus();
    titleInp.select();
  }
}

function wsStartNewFolder() {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  vault.sidebarTab = 'files';
  vault.sidebarOpen = true;
  wsNewFolderDraft = true;
  wsRenderWorkspace();
}

function wsHandleNewFolderKey(event) {
  if (!wsCanEditVault()) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    wsCommitNewFolder(event.target.value);
  } else if (event.key === 'Escape') {
    wsNewFolderDraft = false;
    wsRenderWorkspace();
  }
}

function wsCommitNewFolder(rawName) {
  if (!wsCanEditVault() || !wsNewFolderDraft) return;
  wsNewFolderDraft = false;
  const name = (rawName || '').trim();
  if (name) {
    const vault = wsLoadVault();
    vault.folders.push({
      id: `ws-f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      collapsed: false,
      hidden: false
    });
    wsSaveVault(true);
  }
  wsRenderWorkspace();
}

function wsOpenNote(noteId) {
  const vault = wsLoadVault();
  const note = vault.notes.find(n => n.id === noteId);
  if (!note || !wsCanViewNote(note)) return;
  const changed = vault.activeNoteId !== note.id;
  vault.activeNoteId = note.id;
  if (!vault.openTabIds.includes(note.id)) {
    vault.openTabIds.push(note.id);
  }
  if (!wsCanEditVault() || wsViewSurface === 'cabinet') {
    zkActiveCardId = note.id;
    zkOpenDrawerId = note.folderId || '__inbox__';
    zkOutlineOpen = false;
  }
  if (window.innerWidth < 768 && vault.sidebarOpen) {
    vault.sidebarOpen = false;
  }
  if (typeof currentView !== 'undefined' && currentView === 'chapter' && typeof activeBookId !== 'undefined' && activeBookId !== 'work' && typeof switchChapterDirectly === 'function') {
    switchChapterDirectly('work');
    return;
  }
  wsRenderWorkspace({ resetContentScroll: changed });
  if (typeof syncRouteHash === 'function') syncRouteHash();
  if (typeof updateDocumentTitle === 'function') updateDocumentTitle();
}

function wsCloseTab(noteId) {
  const vault = wsLoadVault();
  const idx = vault.openTabIds.indexOf(noteId);
  if (idx === -1) return;
  vault.openTabIds.splice(idx, 1);
  if (vault.activeNoteId === noteId) {
    vault.activeNoteId = vault.openTabIds[idx] || vault.openTabIds[idx - 1] || null;
  }
  wsRenderWorkspace({ resetContentScroll: true });
  if (typeof syncRouteHash === 'function') syncRouteHash();
  if (typeof updateDocumentTitle === 'function') updateDocumentTitle();
}

function wsToggleEditorMode() {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  vault.mode = vault.mode === 'preview' ? 'edit' : 'preview';
  wsEmbedInsertType = null;
  wsSaveUiPrefs();
  wsRenderWorkspace();
}

function wsToggleBookmark(noteId) {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  const note = vault.notes.find(n => n.id === noteId);
  if (!note) return;
  note.bookmarked = !note.bookmarked;
  wsSaveVault(true);
  wsRenderWorkspace();
}

function wsRenameNote(noteId, rawNewTitle) {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  const note = vault.notes.find(n => n.id === noteId);
  if (!note) return;
  const newTitle = (rawNewTitle || '').trim();
  if (!newTitle || newTitle === note.title) {
    wsRenderWorkspace();
    return;
  }
  const oldTitle = note.title;
  note.title = newTitle;
  note.updatedAt = Date.now();

  // Automatically update [[Old Title]] references across all notes
  const escapedOld = oldTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const linkRe = new RegExp(`\\[\\[${escapedOld}(\\|[^\\]]+)?\\]\\]`, 'gi');
  vault.notes.forEach(n => {
    if (n.content && linkRe.test(n.content)) {
      n.content = n.content.replace(linkRe, (_m, alias) => `[[${newTitle}${alias || ''}]]`);
    }
  });

  wsSaveVault(true);
  wsRenderWorkspace();
}

function wsDeleteNote(noteId) {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  const idx = vault.notes.findIndex(n => n.id === noteId);
  if (idx === -1) return;
  vault.notes.splice(idx, 1);
  const tabIdx = vault.openTabIds.indexOf(noteId);
  if (tabIdx !== -1) vault.openTabIds.splice(tabIdx, 1);
  if (vault.activeNoteId === noteId) {
    vault.activeNoteId = vault.openTabIds[tabIdx] || vault.openTabIds[tabIdx - 1] || (vault.notes[0] ? vault.notes[0].id : null);
  }
  wsSaveVault(true);
  wsRenderWorkspace();
}

function wsDeleteFolder(folderId) {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  vault.notes.forEach(n => {
    if (n.folderId === folderId) n.folderId = null;
  });
  vault.folders = vault.folders.filter(f => f.id !== folderId);
  wsSaveVault(true);
  wsRenderWorkspace();
}

function wsStartInlineRename(type, id) {
  if (!wsCanEditVault()) return;
  wsHideContextMenu();
  wsRenameTarget = { type, id };
  wsRenderWorkspace();
}

function wsHandleInlineRenameKey(event) {
  if (!wsCanEditVault()) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    wsCommitInlineRename(event.target.value);
  } else if (event.key === 'Escape') {
    wsRenameTarget = null;
    wsRenderWorkspace();
  }
}

function wsCommitInlineRename(rawVal) {
  if (!wsCanEditVault() || !wsRenameTarget) return;
  const target = wsRenameTarget;
  wsRenameTarget = null;
  const val = (rawVal || '').trim();
  if (!val) {
    wsRenderWorkspace();
    return;
  }
  if (target.type === 'note') {
    wsRenameNote(target.id, val);
  } else if (target.type === 'folder') {
    const vault = wsLoadVault();
    const f = vault.folders.find(x => x.id === target.id);
    if (f) {
      f.name = val;
      wsSaveVault(true);
    }
    wsRenderWorkspace();
  }
}

function wsMoveNoteToFolder(noteId, folderId) {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  const note = vault.notes.find(n => n.id === noteId);
  if (!note) return;
  note.folderId = folderId || null;
  if (folderId) {
    const f = vault.folders.find(x => x.id === folderId);
    if (f) f.collapsed = false;
  }
  wsSaveVault(true);
  wsCloseMoveModal();
  wsRenderWorkspace();
}

function wsOpenMoveModal(noteId) {
  if (!wsCanEditVault()) return;
  wsHideContextMenu();
  const vault = wsLoadVault();
  const note = vault.notes.find(n => n.id === noteId);
  if (!note) return;
  wsMoveNoteId = noteId;

  const modal = document.getElementById('ws-move-modal');
  const titleEl = document.getElementById('ws-move-modal-title');
  const listEl = document.getElementById('ws-move-folder-list');
  if (!modal || !listEl) return;

  if (titleEl) titleEl.textContent = `Move "${note.title}"`;
  const options = [
    { id: null, label: '/ Root Vault' },
    ...vault.folders.map(f => ({ id: f.id, label: `📁 ${f.name}` }))
  ];

  listEl.innerHTML = options.map(opt => {
    const isCurrent = (note.folderId || null) === opt.id;
    return `
      <button
        type="button"
        onclick="wsMoveNoteToFolder('${note.id}', ${opt.id ? `'${opt.id}'` : 'null'})"
        class="w-full text-left px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between transition cursor-pointer ${
          isCurrent
            ? 'border-[#e4d4a7]/50 bg-[#e4d4a7]/15 text-[#e4d4a7]'
            : 'border-white/10 bg-white/[0.03] hover:border-[#e4d4a7]/40 text-white/80 hover:text-white'
        }"
      >
        <span class="truncate">${escapeHtmlSafely(opt.label)}</span>
        ${isCurrent ? '<span class="font-mono-code text-[10px]">Current</span>' : ''}
      </button>
    `;
  }).join('');

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function wsCloseMoveModal() {
  wsMoveNoteId = null;
  const modal = document.getElementById('ws-move-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function wsShowContextMenu(event, type, id) {
  if (!wsCanEditVault()) return;
  event.preventDefault();
  event.stopPropagation();
  const menu = document.getElementById('ws-context-menu');
  if (!menu) return;

  const vault = wsLoadVault();
  wsContextTarget = { type, id };

  if (type === 'note') {
    const note = vault.notes.find(n => n.id === id);
    if (!note) return;
    const siblings = wsSortNotes(vault.notes.filter(n => (n.folderId || null) === (note.folderId || null)));
    const sibIdx = siblings.findIndex(n => n.id === id);
    const canUp = sibIdx > 0;
    const canDown = sibIdx >= 0 && sibIdx < siblings.length - 1;
    menu.innerHTML = `
      <button type="button" onclick="wsHideContextMenu(); wsMoveItemStep('note', '${id}', -1)" ${canUp ? '' : 'disabled'} class="w-full text-left px-3 py-2 rounded-lg hover:bg-white/[0.08] text-white/85 flex items-center gap-2 cursor-pointer ${canUp ? '' : 'opacity-55'}">
        <span>↑</span><span>Move Up</span>
      </button>
      <button type="button" onclick="wsHideContextMenu(); wsMoveItemStep('note', '${id}', 1)" ${canDown ? '' : 'disabled'} class="w-full text-left px-3 py-2 rounded-lg hover:bg-white/[0.08] text-white/85 flex items-center gap-2 cursor-pointer ${canDown ? '' : 'opacity-55'}">
        <span>↓</span><span>Move Down</span>
      </button>
      <div class="my-1 border-t border-white/10"></div>
      <button type="button" onclick="wsOpenMoveModal('${id}')" class="w-full text-left px-3 py-2 rounded-lg hover:bg-white/[0.08] text-white/85 flex items-center gap-2 cursor-pointer">
        <span>↗</span><span>Move to Folder</span>
      </button>
      <button type="button" onclick="wsStartInlineRename('note', '${id}')" class="w-full text-left px-3 py-2 rounded-lg hover:bg-white/[0.08] text-white/85 flex items-center gap-2 cursor-pointer">
        <span>✎</span><span>Rename</span>
      </button>
      <button type="button" onclick="wsHideContextMenu(); wsToggleBookmark('${id}')" class="w-full text-left px-3 py-2 rounded-lg hover:bg-white/[0.08] text-[#e4d4a7] flex items-center gap-2 cursor-pointer">
        <span>${note.bookmarked ? '☆' : '★'}</span><span>${note.bookmarked ? 'Remove Bookmark' : 'Bookmark'}</span>
      </button>
      <button type="button" onclick="wsHideContextMenu(); wsToggleNoteHidden('${id}')" class="w-full text-left px-3 py-2 rounded-lg hover:bg-white/[0.08] text-amber-300 flex items-center gap-2 cursor-pointer">
        <span>${(note.hidden || note.isDraft) ? '👁' : '🔒'}</span><span>${(note.hidden || note.isDraft) ? 'Unhide Note (Public)' : 'Hide Note (Only Me)'}</span>
      </button>
      <div class="my-1 border-t border-white/10"></div>
      <button type="button" onclick="wsHideContextMenu(); wsDeleteNote('${id}')" class="w-full text-left px-3 py-2 rounded-lg hover:bg-rose-500/20 text-rose-300 flex items-center gap-2 cursor-pointer">
        <span>🗑</span><span>Delete Note</span>
      </button>
    `;
  } else {
    const folders = wsSortFolders(vault.folders);
    const folderObj = folders.find(f => f.id === id);
    const isFolderHidden = Boolean(folderObj && folderObj.hidden);
    const fIdx = folders.findIndex(f => f.id === id);
    const canUp = fIdx > 0;
    const canDown = fIdx >= 0 && fIdx < folders.length - 1;
    menu.innerHTML = `
      <button type="button" onclick="wsHideContextMenu(); wsMoveItemStep('folder', '${id}', -1)" ${canUp ? '' : 'disabled'} class="w-full text-left px-3 py-2 rounded-lg hover:bg-white/[0.08] text-white/85 flex items-center gap-2 cursor-pointer ${canUp ? '' : 'opacity-55'}">
        <span>↑</span><span>Move Up</span>
      </button>
      <button type="button" onclick="wsHideContextMenu(); wsMoveItemStep('folder', '${id}', 1)" ${canDown ? '' : 'disabled'} class="w-full text-left px-3 py-2 rounded-lg hover:bg-white/[0.08] text-white/85 flex items-center gap-2 cursor-pointer ${canDown ? '' : 'opacity-55'}">
        <span>↓</span><span>Move Down</span>
      </button>
      <div class="my-1 border-t border-white/10"></div>
      <button type="button" onclick="wsHideContextMenu(); wsCreateNote('${id}')" class="w-full text-left px-3 py-2 rounded-lg hover:bg-white/[0.08] text-[#e4d4a7] flex items-center gap-2 cursor-pointer">
        <span>＋</span><span>New Note Here</span>
      </button>
      <button type="button" onclick="wsHideContextMenu(); wsToggleFolderHidden('${id}')" class="w-full text-left px-3 py-2 rounded-lg hover:bg-white/[0.08] text-amber-300 flex items-center gap-2 cursor-pointer">
        <span>${isFolderHidden ? '👁' : '🔒'}</span><span>${isFolderHidden ? 'Unhide Folder (Public)' : 'Hide Folder (All Notes)'}</span>
      </button>
      <button type="button" onclick="wsStartInlineRename('folder', '${id}')" class="w-full text-left px-3 py-2 rounded-lg hover:bg-white/[0.08] text-white/85 flex items-center gap-2 cursor-pointer">
        <span>✎</span><span>Rename Folder</span>
      </button>
      <div class="my-1 border-t border-white/10"></div>
      <button type="button" onclick="wsHideContextMenu(); wsDeleteFolder('${id}')" class="w-full text-left px-3 py-2 rounded-lg hover:bg-rose-500/20 text-rose-300 flex items-center gap-2 cursor-pointer">
        <span>🗑</span><span>Delete Folder</span>
      </button>
    `;
  }

  menu.classList.remove('hidden');
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const mw = 196;
  const mh = 250;
  const x = Math.min(event.clientX, vw - mw - 12);
  const y = Math.min(event.clientY, vh - mh - 12);
  menu.style.left = `${Math.max(8, x)}px`;
  menu.style.top = `${Math.max(8, y)}px`;
}

function wsHideContextMenu() {
  const menu = document.getElementById('ws-context-menu');
  if (menu) menu.classList.add('hidden');
  wsContextTarget = null;
}

function wsToggleMobileMoreMenu(event) {
  if (event) event.stopPropagation();
  wsMobileMoreOpen = !wsMobileMoreOpen;
  const menu = document.getElementById('ws-mobile-more-menu');
  const btn = document.querySelector('#ws-mobile-more-wrap > button');
  if (menu) menu.classList.toggle('hidden', !wsMobileMoreOpen);
  if (btn) btn.setAttribute('aria-expanded', wsMobileMoreOpen ? 'true' : 'false');
}

function wsCloseMobileMoreMenu() {
  if (!wsMobileMoreOpen) return;
  wsMobileMoreOpen = false;
  const menu = document.getElementById('ws-mobile-more-menu');
  const btn = document.querySelector('#ws-mobile-more-wrap > button');
  if (menu) menu.classList.add('hidden');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function wsClearDropHighlight(el) {
  if (!el || !el.classList) return;
  el.classList.remove('is-drag-over', 'is-drop-before', 'is-drop-after');
}

function wsClearAllDragHighlights() {
  document.querySelectorAll('.ws-tree-item, #ws-sidebar-scroll').forEach(node => {
    node.classList.remove('is-dragging', 'is-drag-over', 'is-drop-before', 'is-drop-after');
  });
}

function wsHandleTreeDragEnd() {
  wsDragItem = null;
  wsClearAllDragHighlights();
}

function wsHandleNoteDragStart(event, noteId, el) {
  if (!wsCanEditVault()) return;
  event.stopPropagation();
  wsDragItem = { type: 'note', id: noteId };
  if (el && el.classList) el.classList.add('is-dragging');
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', `note:${noteId}`);
  }
}

function wsHandleFolderDragStart(event, folderId, el) {
  if (!wsCanEditVault()) return;
  event.stopPropagation();
  wsDragItem = { type: 'folder', id: folderId };
  if (el && el.classList) el.classList.add('is-dragging');
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', `folder:${folderId}`);
  }
}

function wsHandleNoteDragOver(event, targetNoteId, el) {
  if (!wsCanEditVault() || !wsDragItem || wsDragItem.type !== 'note') return;
  if (wsDragItem.id === targetNoteId) return;
  event.preventDefault();
  event.stopPropagation();
  const rect = el.getBoundingClientRect();
  const pos = (event.clientY - rect.top) < rect.height * 0.5 ? 'before' : 'after';
  el.classList.toggle('is-drop-before', pos === 'before');
  el.classList.toggle('is-drop-after', pos === 'after');
}

function wsHandleNoteDrop(event, targetNoteId, el) {
  if (!wsCanEditVault() || !wsDragItem || wsDragItem.type !== 'note') return;
  event.preventDefault();
  event.stopPropagation();
  const rect = el.getBoundingClientRect();
  const pos = (event.clientY - rect.top) < rect.height * 0.5 ? 'before' : 'after';
  const draggedId = wsDragItem.id;
  wsHandleTreeDragEnd();
  if (draggedId === targetNoteId) return;
  wsReorderNoteRelative(draggedId, targetNoteId, pos);
}

function wsHandleFolderDragOver(event, targetFolderId, el) {
  if (!wsCanEditVault() || !wsDragItem) return;
  if (wsDragItem.type === 'folder') {
    if (wsDragItem.id === targetFolderId) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = el.getBoundingClientRect();
    const pos = (event.clientY - rect.top) < rect.height * 0.5 ? 'before' : 'after';
    el.classList.remove('is-drag-over');
    el.classList.toggle('is-drop-before', pos === 'before');
    el.classList.toggle('is-drop-after', pos === 'after');
    return;
  }
  if (wsDragItem.type === 'note') {
    event.preventDefault();
    event.stopPropagation();
    el.classList.remove('is-drop-before', 'is-drop-after');
    el.classList.add('is-drag-over');
  }
}

function wsHandleFolderDrop(event, targetFolderId, el) {
  if (!wsCanEditVault() || !wsDragItem) return;
  event.preventDefault();
  event.stopPropagation();
  const dragged = wsDragItem;
  const rect = el.getBoundingClientRect();
  const pos = (event.clientY - rect.top) < rect.height * 0.5 ? 'before' : 'after';
  wsHandleTreeDragEnd();

  if (dragged.type === 'folder') {
    if (dragged.id !== targetFolderId) {
      wsReorderFolderRelative(dragged.id, targetFolderId, pos);
    }
    return;
  }
  if (dragged.type === 'note') {
    const vault = wsLoadVault();
    wsBakeCurrentSortIntoManualOrder(vault);
    const noteIdx = vault.notes.findIndex(n => n.id === dragged.id);
    if (noteIdx === -1) return;
    const [note] = vault.notes.splice(noteIdx, 1);
    note.folderId = targetFolderId || null;
    if (targetFolderId) {
      const f = vault.folders.find(x => x.id === targetFolderId);
      if (f) f.collapsed = false;
    }
    // Insert at the end of the target folder's notes
    let insertAt = vault.notes.length;
    for (let i = vault.notes.length - 1; i >= 0; i--) {
      if ((vault.notes[i].folderId || null) === (targetFolderId || null)) {
        insertAt = i + 1;
        break;
      }
    }
    vault.notes.splice(insertAt, 0, note);
    vault.sortOrder = 'manual';
    wsSaveVault(true);
    wsRenderWorkspace();
  }
}

function wsHandleRootDragOver(event, el) {
  if (!wsCanEditVault() || !wsDragItem || wsDragItem.type !== 'note') return;
  event.preventDefault();
  if (el && el.classList) el.classList.add('is-drag-over');
}

function wsHandleRootDrop(event, el) {
  if (!wsCanEditVault() || !wsDragItem || wsDragItem.type !== 'note') return;
  event.preventDefault();
  const draggedId = wsDragItem.id;
  wsHandleTreeDragEnd();
  const vault = wsLoadVault();
  wsBakeCurrentSortIntoManualOrder(vault);
  const idx = vault.notes.findIndex(n => n.id === draggedId);
  if (idx === -1) return;
  const [note] = vault.notes.splice(idx, 1);
  note.folderId = null;
  vault.notes.push(note);
  vault.sortOrder = 'manual';
  wsSaveVault(true);
  wsRenderWorkspace();
}

function wsReorderFolderRelative(draggedFolderId, targetFolderId, position = 'before') {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  wsBakeCurrentSortIntoManualOrder(vault);
  const fromIdx = vault.folders.findIndex(f => f.id === draggedFolderId);
  if (fromIdx === -1) return;
  const [moved] = vault.folders.splice(fromIdx, 1);
  let targetIdx = vault.folders.findIndex(f => f.id === targetFolderId);
  if (targetIdx === -1) {
    vault.folders.push(moved);
  } else {
    if (position === 'after') targetIdx += 1;
    vault.folders.splice(targetIdx, 0, moved);
  }
  vault.sortOrder = 'manual';
  wsSaveVault(true);
  wsRenderWorkspace();
}

function wsReorderNoteRelative(draggedNoteId, targetNoteId, position = 'before') {
  if (!wsCanEditVault()) return;
  const vault = wsLoadVault();
  wsBakeCurrentSortIntoManualOrder(vault);
  const fromIdx = vault.notes.findIndex(n => n.id === draggedNoteId);
  const targetNote = vault.notes.find(n => n.id === targetNoteId);
  if (fromIdx === -1 || !targetNote) return;

  const [moved] = vault.notes.splice(fromIdx, 1);
  moved.folderId = targetNote.folderId || null;
  let targetIdx = vault.notes.findIndex(n => n.id === targetNoteId);
  if (targetIdx === -1) {
    vault.notes.push(moved);
  } else {
    if (position === 'after') targetIdx += 1;
    vault.notes.splice(targetIdx, 0, moved);
  }
  vault.sortOrder = 'manual';
  wsSaveVault(true);
  wsRenderWorkspace();
}

function wsMoveItemStep(type, id, direction) {
  if (!wsCanEditVault() || (direction !== -1 && direction !== 1)) return;
  const vault = wsLoadVault();
  wsBakeCurrentSortIntoManualOrder(vault);

  if (type === 'folder') {
    const idx = vault.folders.findIndex(f => f.id === id);
    const nextIdx = idx + direction;
    if (idx === -1 || nextIdx < 0 || nextIdx >= vault.folders.length) return;
    const tmp = vault.folders[idx];
    vault.folders[idx] = vault.folders[nextIdx];
    vault.folders[nextIdx] = tmp;
    vault.sortOrder = 'manual';
    wsSaveVault(true);
    wsRenderWorkspace();
    return;
  }

  if (type === 'note') {
    const note = vault.notes.find(n => n.id === id);
    if (!note) return;
    const folderKey = note.folderId || null;
    const siblingIndices = [];
    vault.notes.forEach((n, i) => {
      if ((n.folderId || null) === folderKey) siblingIndices.push(i);
    });
    const posInSibs = siblingIndices.findIndex(i => vault.notes[i].id === id);
    const nextPosInSibs = posInSibs + direction;
    if (posInSibs === -1 || nextPosInSibs < 0 || nextPosInSibs >= siblingIndices.length) return;
    const idxA = siblingIndices[posInSibs];
    const idxB = siblingIndices[nextPosInSibs];
    const tmp = vault.notes[idxA];
    vault.notes[idxA] = vault.notes[idxB];
    vault.notes[idxB] = tmp;
    vault.sortOrder = 'manual';
    wsSaveVault(true);
    wsRenderWorkspace();
  }
}

/* ========================================================================
   BUTTERFLY SWARM TRANSITION & INTERACTIVE KNOWLEDGE GRAPH VIEW
   ======================================================================== */
function wsCreateMiniButterflySvgMarkup(uid) {
  return `
    <div class="butterfly-3d-stage">
      <div class="butterfly-wing-pane wing-left">
        <svg viewBox="0 0 50 100" class="w-full h-full overflow-visible">
          <defs>
            <linearGradient id="wsWingUL_${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#fff8e6" stop-opacity="0.96" />
              <stop offset="55%" stop-color="#e4d4a7" stop-opacity="0.92" />
              <stop offset="100%" stop-color="#b89b5e" stop-opacity="0.95" />
            </linearGradient>
            <linearGradient id="wsWingLL_${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#f3e7c6" stop-opacity="0.92" />
              <stop offset="100%" stop-color="#9e8249" stop-opacity="0.9" />
            </linearGradient>
          </defs>
          <path d="M48.5 47 C33 17, 6 15, 10 42 C13 55, 33 56, 48.5 52 Z" fill="url(#wsWingUL_${uid})" stroke="#fffdf7" stroke-width="0.85"/>
          <path d="M48.5 52 C33 56, 16 68, 24 82 C31 91, 44 76, 48.5 58 Z" fill="url(#wsWingLL_${uid})" stroke="#fffdf7" stroke-width="0.75"/>
        </svg>
      </div>
      <div class="butterfly-wing-pane wing-right">
        <svg viewBox="50 0 50 100" class="w-full h-full overflow-visible">
          <defs>
            <linearGradient id="wsWingUR_${uid}" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#fff8e6" stop-opacity="0.96" />
              <stop offset="55%" stop-color="#e4d4a7" stop-opacity="0.92" />
              <stop offset="100%" stop-color="#b89b5e" stop-opacity="0.95" />
            </linearGradient>
            <linearGradient id="wsWingLR_${uid}" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#f3e7c6" stop-opacity="0.92" />
              <stop offset="100%" stop-color="#9e8249" stop-opacity="0.9" />
            </linearGradient>
          </defs>
          <path d="M51.5 47 C67 17, 94 15, 90 42 C87 55, 67 56, 51.5 52 Z" fill="url(#wsWingUR_${uid})" stroke="#fffdf7" stroke-width="0.85"/>
          <path d="M51.5 52 C67 56, 84 68, 76 82 C69 91, 56 76, 51.5 58 Z" fill="url(#wsWingLR_${uid})" stroke="#fffdf7" stroke-width="0.75"/>
        </svg>
      </div>
      <div class="butterfly-body-pane">
        <svg viewBox="0 0 100 100" class="w-full h-full overflow-visible">
          <ellipse cx="50" cy="52" rx="1.8" ry="12" fill="#3a2f1d" stroke="#e4d4a7" stroke-width="0.4" />
          <circle cx="50" cy="39.5" r="1.6" fill="#3a2f1d" />
          <path d="M49.2 38.5 Q44 30 40 28 M50.8 38.5 Q56 30 60 28" stroke="#e4d4a7" stroke-width="1" fill="none" stroke-linecap="round"/>
        </svg>
      </div>
    </div>
  `;
}

function wsGetGraphTopicPalette(isLight) {
  return isLight
    ? [
        [0, 122, 255],   // iOS Blue
        [20, 148, 175],  // Teal Cyan
        [182, 130, 32],  // Warm Gold
        [94, 92, 230],   // Soft Indigo
        [36, 158, 108],  // Sage Mint
        [214, 72, 106]   // Soft Rose
      ]
    : [
        [76, 166, 255],  // iOS Blue
        [90, 200, 250],  // Sky Cyan
        [228, 212, 167], // Champagne Gold
        [152, 148, 255], // Soft Indigo
        [82, 214, 164],  // Soft Mint
        [255, 118, 148]  // Soft Rose
      ];
}

function wsGraphFitToView(width, height) {
  if (!wsGraphNodes || wsGraphNodes.length === 0 || width <= 0 || height <= 0) {
    wsGraphCam = { x: 0, y: 0, scale: 1 };
    return;
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  wsGraphNodes.forEach(n => {
    if (n.x < minX) minX = n.x;
    if (n.x > maxX) maxX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.y > maxY) maxY = n.y;
  });
  const padX = Math.min(110, width * 0.12);
  const padTop = 98;
  const padBottom = 68;
  const spanX = Math.max(220, (maxX - minX) + 120);
  const spanY = Math.max(180, (maxY - minY) + 90);
  const availW = Math.max(120, width - padX * 2);
  const availH = Math.max(120, height - padTop - padBottom);
  const scale = Math.max(0.55, Math.min(1.16, Math.min(availW / spanX, availH / spanY)));
  const midX = (minX + maxX) * 0.5;
  const midY = (minY + maxY) * 0.5;
  wsGraphCam = {
    scale,
    x: width * 0.5 - midX * scale,
    y: padTop + availH * 0.5 - midY * scale
  };
}

function wsRenderGraphLegend() {
  const el = document.getElementById('ws-graph-legend');
  if (!el) return;
  if (!wsGraphTopics || wsGraphTopics.length <= 1) {
    el.innerHTML = '';
    return;
  }
  const isLight = document.documentElement.classList.contains('theme-light');
  const palette = wsGetGraphTopicPalette(isLight);
  el.innerHTML = wsGraphTopics.map(t => {
    const rgb = palette[t.paletteIdx % palette.length];
    const isActive = wsGraphActiveTopic === t.key;
    const isDimmed = wsGraphActiveTopic && !isActive;
    return `
      <button
        type="button"
        onclick="wsToggleGraphTopicFilter('${wsEscapeAttr(t.key)}')"
        class="ws-graph-legend-btn ${isActive ? 'is-active' : ''} ${isDimmed ? 'is-dimmed' : ''}"
        title="Highlight ${wsEscapeAttr(t.name)}"
      >
        <span class="ws-graph-legend-dot" style="background: rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]});"></span>
        <span>${escapeHtmlSafely(t.name)}</span>
        <span class="opacity-55">${t.count}</span>
      </button>
    `;
  }).join('');
}

function wsToggleGraphTopicFilter(topicKey) {
  wsGraphActiveTopic = (wsGraphActiveTopic === topicKey) ? null : topicKey;
  wsRenderGraphLegend();
}

function wsBuildGraphDataFromVault(stageWidth, stageHeight) {
  const vault = wsLoadVault();
  const visibleNotes = wsGetVisibleNotes(vault);
  const titleToId = new Map();
  const zidToId = new Map();
  visibleNotes.forEach(n => {
    titleToId.set(wsNormalizeTitleKey(n.title), n.id);
    const zid = zkNormalizeZettelId(n.zettelId).toLowerCase();
    if (zid && !zidToId.has(zid)) zidToId.set(zid, n.id);
  });

  const edgeSet = new Set();
  const edges = [];
  const degreeMap = new Map();

  // 1. Solid edges: [[Wikilinks]]
  visibleNotes.forEach(n => {
    const linkedTitles = wsExtractWikilinkTitles(n.content);
    linkedTitles.forEach(lt => {
      const targetId = titleToId.get(wsNormalizeTitleKey(lt));
      if (targetId && targetId !== n.id) {
        const pairKey = [n.id, targetId].sort().join('::');
        if (!edgeSet.has(pairKey)) {
          edgeSet.add(pairKey);
          edges.push({ source: n.id, target: targetId, kind: 'link' });
          degreeMap.set(n.id, (degreeMap.get(n.id) || 0) + 1);
          degreeMap.set(targetId, (degreeMap.get(targetId) || 0) + 1);
        }
      }
    });
  });

  // 2. Soft dashed edges: Luhmann parent -> child branches
  visibleNotes.forEach(n => {
    const parentZid = zkGetParentZettelId(n.zettelId).toLowerCase();
    if (!parentZid) return;
    const parentId = zidToId.get(parentZid);
    if (parentId && parentId !== n.id) {
      const pairKey = [n.id, parentId].sort().join('::');
      if (!edgeSet.has(pairKey)) {
        edgeSet.add(pairKey);
        edges.push({ source: parentId, target: n.id, kind: 'branch' });
        degreeMap.set(n.id, (degreeMap.get(n.id) || 0) + 1);
        degreeMap.set(parentId, (degreeMap.get(parentId) || 0) + 1);
      }
    }
  });

  // 3. Topic grouping & gentle cluster anchors
  const topicMap = new Map();
  visibleNotes.forEach(n => {
    const key = n.folderId || '__inbox__';
    if (!topicMap.has(key)) {
      const rawName = n.folderId ? wsGetFolderName(n.folderId) : 'Inbox';
      topicMap.set(key, {
        key,
        name: zkCleanFolderDisplayName(rawName),
        count: 0,
        paletteIdx: topicMap.size
      });
    }
    topicMap.get(key).count += 1;
  });
  const topics = Array.from(topicMap.values());

  const cx = stageWidth / 2;
  const cy = stageHeight / 2;
  const clusterRingX = Math.min(stageWidth * 0.29, 280);
  const clusterRingY = Math.min(stageHeight * 0.24, 175);
  const topicAnchors = new Map();
  topics.forEach((t, ti) => {
    if (topics.length === 1) {
      topicAnchors.set(t.key, { x: cx, y: cy });
    } else {
      const angle = (ti / topics.length) * Math.PI * 2 - Math.PI * 0.65;
      topicAnchors.set(t.key, {
        x: cx + Math.cos(angle) * clusterRingX,
        y: cy + Math.sin(angle) * clusterRingY
      });
    }
  });

  const topicSeenCounts = new Map();
  const nodes = visibleNotes.map(n => {
    const topicKey = n.folderId || '__inbox__';
    const topicInfo = topicMap.get(topicKey);
    const anchor = topicAnchors.get(topicKey) || { x: cx, y: cy };
    const localIdx = topicSeenCounts.get(topicKey) || 0;
    topicSeenCounts.set(topicKey, localIdx + 1);
    const localTotal = Math.max(1, topicInfo ? topicInfo.count : 1);
    const localAngle = (localIdx / localTotal) * Math.PI * 2;
    const localR = localTotal === 1 ? 0 : Math.min(125, 42 + Math.sqrt(localTotal) * 28);
    const deg = degreeMap.get(n.id) || 0;
    const zType = wsNormalizeZettelType(n.zettelType);
    const isHub = zType === 'hub';
    return {
      id: n.id,
      title: n.title || 'Untitled',
      zettelId: zkNormalizeZettelId(n.zettelId),
      zettelType: zType,
      topicKey,
      topicName: topicInfo ? topicInfo.name : 'Inbox',
      topicIdx: topicInfo ? topicInfo.paletteIdx : 0,
      clusterX: anchor.x,
      clusterY: anchor.y,
      folderName: wsGetFolderName(n.folderId),
      bookmarked: Boolean(n.bookmarked),
      isHub,
      degree: deg,
      radius: Math.min(15, (isHub ? 8.8 : (n.bookmarked ? 7.6 : 6.0)) + deg * 1.35),
      x: anchor.x + Math.cos(localAngle) * localR,
      y: anchor.y + Math.sin(localAngle) * localR,
      vx: 0,
      vy: 0,
      arrived: false,
      revealAlpha: 0
    };
  });

  const nodeById = new Map(nodes.map(n => [n.id, n]));
  for (let iter = 0; iter < 120; iter++) {
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy + 16;
        const dist = Math.sqrt(distSq);
        const repulse = 10500 / distSq;
        const fx = (dx / dist) * repulse;
        const fy = (dy / dist) * repulse;
        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;
      }
    }
    edges.forEach(e => {
      const a = nodeById.get(e.source);
      const b = nodeById.get(e.target);
      if (!a || !b) return;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const ideal = e.kind === 'branch' ? 115 : 145;
      const pull = (dist - ideal) * 0.022;
      const fx = (dx / dist) * pull;
      const fy = (dy / dist) * pull;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    });
    nodes.forEach(n => {
      n.vx += (n.clusterX - n.x) * 0.012;
      n.vy += (n.clusterY - n.y) * 0.012;
      n.vx += (cx - n.x) * 0.002;
      n.vy += (cy - n.y) * 0.002;
      n.vx *= 0.82;
      n.vy *= 0.82;
      n.x += n.vx;
      n.y += n.vy;
    });
  }
  nodes.forEach(n => { n.vx = 0; n.vy = 0; });

  return { nodes, edges, topics };
}

function wsCaptureNoteStartCoords(notes) {
  const coords = new Map();
  const fallbackRoot = document.getElementById('ws-obsidian-root');
  const fallbackRect = fallbackRoot ? fallbackRoot.getBoundingClientRect() : { left: 160, top: 240, width: 240, height: 320 };

  notes.forEach((n, idx) => {
    let el = document.querySelector(`[data-ws-note-id="${n.id}"]`);
    if (!el && n.folderId) {
      el = document.querySelector(`[data-ws-folder-id="${n.folderId}"]`);
    }
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        coords.set(n.id, { x: r.left + Math.min(r.width * 0.45, 95), y: r.top + r.height * 0.5 });
        return;
      }
    }
    coords.set(n.id, {
      x: fallbackRect.left + 80 + (idx % 3) * 28,
      y: fallbackRect.top + 90 + (idx * 26) % Math.max(120, fallbackRect.height - 120)
    });
  });
  return coords;
}

function wsOpenGraphView() {
  const overlay = document.getElementById('ws-graph-overlay');
  const stage = document.getElementById('ws-graph-stage');
  const canvas = document.getElementById('ws-graph-canvas');
  const swarmLayer = document.getElementById('ws-butterfly-swarm');
  if (!overlay || !stage || !canvas || !swarmLayer) return;

  const vault = wsLoadVault();
  const startCoords = wsCaptureNoteStartCoords(vault.notes);

  if (butterflyEl) {
    butterflyEl.style.opacity = '0';
    butterflyBubbleEl.classList.remove('is-visible');
  }

  const wasGraphOpen = wsGraphOpen;
  wsGraphOpen = true;
  if (!wasGraphOpen && typeof pushOverlayHistoryMarker === 'function') {
    pushOverlayHistoryMarker('ws-graph');
  }
  wsGraphLinkMode = false;
  wsGraphLinkSourceId = null;
  wsGraphHoverId = null;
  wsGraphSelectedId = null;
  wsGraphActiveTopic = null;
  wsGraphCam = { x: 0, y: 0, scale: 1 };
  wsSyncGraphLinkModeUi();
  wsHideGraphNodeCard();

  overlay.classList.remove('hidden');
  requestAnimationFrame(() => {
    overlay.classList.remove('opacity-0');
  });

  const stageRect = stage.getBoundingClientRect();
  const width = stageRect.width || window.innerWidth;
  const height = stageRect.height || window.innerHeight;
  wsResizeGraphCanvas();

  const built = wsBuildGraphDataFromVault(width, height);
  wsGraphNodes = built.nodes;
  wsGraphEdges = built.edges;
  wsGraphTopics = built.topics || [];
  wsGraphFitToView(width, height);
  wsUpdateGraphStatsText();
  wsRenderGraphLegend();

  wsBindGraphCanvasEventsOnce();
  wsStartGraphRenderLoop();

  // Launch Butterfly Swarm Flight: every note becomes a golden butterfly flying to its Graph dot!
  wsRunButterflyToGraphAnimation(startCoords, stageRect);
}

function wsRunButterflyToGraphAnimation(startCoords, stageRect) {
  const swarmLayer = document.getElementById('ws-butterfly-swarm');
  if (!swarmLayer) return;

  if (wsSwarmAnimFrame) {
    cancelAnimationFrame(wsSwarmAnimFrame);
    wsSwarmAnimFrame = null;
  }

  swarmLayer.innerHTML = '';
  swarmLayer.classList.remove('hidden');

  const offsetLeft = stageRect.left || 0;
  const offsetTop = stageRect.top || 56;

  if (wsGraphNodes.length === 0) {
    swarmLayer.classList.add('hidden');
    return;
  }

  const flyers = wsGraphNodes.map((node, idx) => {
    const start = startCoords.get(node.id) || { x: 140, y: 240 };
    const endX = offsetLeft + node.x * wsGraphCam.scale + wsGraphCam.x;
    const endY = offsetTop + node.y * wsGraphCam.scale + wsGraphCam.y;
    const dx = endX - start.x;
    const dy = endY - start.y;

    const el = document.createElement('div');
    el.className = 'ws-swarm-butterfly';
    el.innerHTML = wsCreateMiniButterflySvgMarkup(`b${idx}_${Date.now() % 9999}`);
    el.style.transform = `translate3d(${start.x - 17}px, ${start.y - 17}px, 0) scale(0.75)`;
    swarmLayer.appendChild(el);

    const delay = Math.min(idx * 42, 320);
    const duration = 1020 + (idx % 4) * 95;
    const arcSign = idx % 2 === 0 ? -1 : 1;

    return {
      node,
      el,
      startX: start.x,
      startY: start.y,
      endX,
      endY,
      cp1x: start.x + dx * 0.3 + arcSign * (55 + (idx % 3) * 28),
      cp1y: Math.min(start.y, endY) - 70 - (idx % 3) * 24,
      cp2x: start.x + dx * 0.72 - arcSign * 38,
      cp2y: endY - 36 + arcSign * 26,
      delay,
      duration,
      prevX: start.x,
      prevY: start.y,
      lastSparkMs: 0,
      done: false
    };
  });

  const t0 = performance.now();

  function tick(now) {
    if (!wsGraphOpen) {
      swarmLayer.innerHTML = '';
      swarmLayer.classList.add('hidden');
      wsSwarmAnimFrame = null;
      return;
    }

    let allDone = true;

    flyers.forEach(f => {
      if (f.done) return;
      const elapsed = now - t0 - f.delay;
      if (elapsed < 0) {
        allDone = false;
        return;
      }

      const rawT = Math.min(elapsed / f.duration, 1);
      const t = rawT < 0.5
        ? 4 * rawT * rawT * rawT
        : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
      const inv = 1 - t;

      const x =
        inv * inv * inv * f.startX +
        3 * inv * inv * t * f.cp1x +
        3 * inv * t * t * f.cp2x +
        t * t * t * f.endX;
      const y =
        inv * inv * inv * f.startY +
        3 * inv * inv * t * f.cp1y +
        3 * inv * t * t * f.cp2y +
        t * t * t * f.endY +
        Math.sin(rawT * Math.PI * 4) * (1 - rawT) * 11;

      const vx = x - f.prevX;
      const vy = y - f.prevY;
      const angle = Math.max(-34, Math.min(34, (Math.atan2(vy, vx) * 180) / Math.PI * 0.35));
      f.prevX = x;
      f.prevY = y;

      const scale = rawT < 0.15
        ? 0.65 + (rawT / 0.15) * 0.45
        : (rawT > 0.82 ? Math.max(0.28, 1.1 - ((rawT - 0.82) / 0.18) * 0.82) : 1.05);
      const opacity = rawT > 0.84 ? Math.max(0, 1 - (rawT - 0.84) / 0.16) : 1;

      f.el.style.transform = `translate3d(${x - 17}px, ${y - 17}px, 0) rotate(${angle.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
      f.el.style.opacity = opacity.toFixed(2);

      if (rawT > 0.08 && rawT < 0.88 && now - f.lastSparkMs > 95) {
        f.lastSparkMs = now;
        const spark = document.createElement('div');
        spark.className = 'ws-spark-dot';
        spark.style.left = `${x}px`;
        spark.style.top = `${y}px`;
        swarmLayer.appendChild(spark);
        setTimeout(() => spark.remove(), 660);
      }

      if (rawT >= 1) {
        f.done = true;
        f.el.remove();
        f.node.arrived = true;
        f.node.revealAlpha = 0.05;

        const ring = document.createElement('div');
        ring.className = 'ws-morph-ring';
        ring.style.left = `${f.endX}px`;
        ring.style.top = `${f.endY}px`;
        swarmLayer.appendChild(ring);
        setTimeout(() => ring.remove(), 580);
      } else {
        allDone = false;
      }
    });

    if (!allDone) {
      wsSwarmAnimFrame = requestAnimationFrame(tick);
    } else {
      wsSwarmAnimFrame = null;
      setTimeout(() => {
        if (!wsSwarmAnimFrame) {
          swarmLayer.innerHTML = '';
          swarmLayer.classList.add('hidden');
        }
      }, 620);
    }
  }

  wsSwarmAnimFrame = requestAnimationFrame(tick);
}

function wsCloseGraphView(fromPopstate = false, skipHistoryPop = false) {
  if (!wsGraphOpen) {
    if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('ws-graph');
    return;
  }
  wsGraphOpen = false;
  if (fromPopstate || skipHistoryPop) {
    if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('ws-graph');
  } else if (typeof popOverlayHistoryMarker === 'function') {
    popOverlayHistoryMarker('ws-graph');
  }
  wsGraphLinkMode = false;
  wsGraphLinkSourceId = null;

  if (wsGraphAnimFrame) {
    cancelAnimationFrame(wsGraphAnimFrame);
    wsGraphAnimFrame = null;
  }
  if (wsSwarmAnimFrame) {
    cancelAnimationFrame(wsSwarmAnimFrame);
    wsSwarmAnimFrame = null;
  }

  const swarmLayer = document.getElementById('ws-butterfly-swarm');
  if (swarmLayer) {
    swarmLayer.innerHTML = '';
    swarmLayer.classList.add('hidden');
  }

  const overlay = document.getElementById('ws-graph-overlay');
  if (overlay) {
    overlay.classList.add('opacity-0');
    setTimeout(() => {
      if (!wsGraphOpen) overlay.classList.add('hidden');
    }, 360);
  }

  if (typeof currentView !== 'undefined' && currentView === 'chapter' && typeof syncButterflyToCloseButton === 'function') {
    setTimeout(() => syncButterflyToCloseButton(false), 100);
  }
}

function cleanupWorkStudyGraph() {
  if (wsGraphOpen) {
    wsCloseGraphView(false, true);
  }
  if (wsIsFullscreen) {
    wsToggleFullscreen(false, false, true);
  }
  wsHideContextMenu();
  wsCloseMoveModal();
}

function wsUpdateGraphStatsText() {
  const statsEl = document.getElementById('ws-graph-stats');
  if (statsEl) {
    const linkCount = wsGraphEdges.filter(e => e.kind !== 'branch').length;
    const branchCount = wsGraphEdges.filter(e => e.kind === 'branch').length;
    const parts = [`${wsGraphNodes.length} Notes`, `${linkCount} Link${linkCount === 1 ? '' : 's'}`];
    if (branchCount > 0) parts.push(`${branchCount} Branch${branchCount === 1 ? '' : 'es'}`);
    statsEl.textContent = parts.join(' · ');
  }
}

function wsResizeGraphCanvas() {
  const stage = document.getElementById('ws-graph-stage');
  const canvas = document.getElementById('ws-graph-canvas');
  if (!stage || !canvas) return;
  const rect = stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
}

function wsScreenToWorld(clientX, clientY) {
  const canvas = document.getElementById('ws-graph-canvas');
  if (!canvas) return { x: 0, y: 0 };
  const rect = canvas.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  return {
    x: (sx - wsGraphCam.x) / wsGraphCam.scale,
    y: (sy - wsGraphCam.y) / wsGraphCam.scale
  };
}

function wsHitTestGraphNode(wx, wy) {
  for (let i = wsGraphNodes.length - 1; i >= 0; i--) {
    const n = wsGraphNodes[i];
    if (!n.arrived) continue;
    const dx = wx - n.x;
    const dy = wy - n.y;
    const hitR = Math.max(16, n.radius + 9);
    if (dx * dx + dy * dy <= hitR * hitR) {
      return n;
    }
  }
  return null;
}

function wsToggleGraphLinkMode() {
  if (!wsCanEditVault()) return;
  wsGraphLinkMode = !wsGraphLinkMode;
  wsGraphLinkSourceId = null;
  wsSyncGraphLinkModeUi();
}

function wsSyncGraphLinkModeUi() {
  const btn = document.getElementById('ws-graph-link-mode-btn');
  const banner = document.getElementById('ws-graph-link-banner');
  if (btn) {
    if (!wsCanEditVault()) {
      btn.hidden = true;
      btn.classList.add('hidden');
    } else {
      btn.hidden = false;
      btn.classList.remove('hidden');
      btn.className = wsGraphLinkMode
        ? 'ws-graph-pill ws-graph-pill-btn is-active'
        : 'ws-graph-pill ws-graph-pill-btn';
    }
  }
  if (banner) {
    banner.classList.toggle('hidden', !wsCanEditVault() || !wsGraphLinkMode);
    if (wsCanEditVault() && wsGraphLinkMode) {
      const srcNode = wsGraphNodes.find(n => n.id === wsGraphLinkSourceId);
      banner.textContent = srcNode
        ? `Selected "${srcNode.title}" — Click another node to link`
        : 'Link Mode: Click the first note node, then click the second node to create a [[Link]]';
    }
  }
}

function wsLinkTwoNotesFromGraph(sourceId, targetId) {
  if (!wsCanEditVault()) return;
  if (!sourceId || !targetId || sourceId === targetId) return;
  const vault = wsLoadVault();
  const srcNote = vault.notes.find(n => n.id === sourceId);
  const tgtNote = vault.notes.find(n => n.id === targetId);
  if (!srcNote || !tgtNote) return;

  const existingLinks = wsExtractWikilinkTitles(srcNote.content).map(t => t.toLowerCase());
  if (!existingLinks.includes((tgtNote.title || '').trim().toLowerCase())) {
    const sep = srcNote.content && !srcNote.content.endsWith('\n') ? '\n\n' : '';
    srcNote.content = `${srcNote.content || ''}${sep}[[${tgtNote.title}]]`;
    srcNote.updatedAt = Date.now();
    wsSaveVault(true);
  }

  const pairKey = [sourceId, targetId].sort().join('::');
  const alreadyEdge = wsGraphEdges.some(e => [e.source, e.target].sort().join('::') === pairKey);
  if (!alreadyEdge) {
    wsGraphEdges.push({ source: sourceId, target: targetId, kind: 'link' });
    const sNode = wsGraphNodes.find(n => n.id === sourceId);
    const tNode = wsGraphNodes.find(n => n.id === targetId);
    if (sNode) { sNode.degree += 1; sNode.radius = Math.min(15, (sNode.isHub ? 8.8 : 6.0) + sNode.degree * 1.35); }
    if (tNode) { tNode.degree += 1; tNode.radius = Math.min(15, (tNode.isHub ? 8.8 : 6.0) + tNode.degree * 1.35); }
    wsUpdateGraphStatsText();
  }
  wsRenderWorkspace();
}

function wsShowGraphNodeCard(nodeId) {
  const card = document.getElementById('ws-graph-node-card');
  const dotEl = document.getElementById('ws-graph-card-dot');
  const folderEl = document.getElementById('ws-graph-card-folder');
  const badgeEl = document.getElementById('ws-graph-card-badge');
  const titleEl = document.getElementById('ws-graph-card-title');
  const excerptEl = document.getElementById('ws-graph-card-excerpt');
  const linksEl = document.getElementById('ws-graph-card-links');
  const degEl = document.getElementById('ws-graph-card-degree');
  const openBtn = document.getElementById('ws-graph-card-open-btn');
  if (!card) return;

  const vault = wsLoadVault();
  const note = vault.notes.find(n => n.id === nodeId);
  if (!note || !wsCanViewNote(note)) return;

  const graphNode = wsGraphNodes.find(n => n.id === nodeId);
  const isLight = document.documentElement.classList.contains('theme-light');
  const palette = wsGetGraphTopicPalette(isLight);
  const rgb = palette[(graphNode ? graphNode.topicIdx : 0) % palette.length];

  wsGraphSelectedId = nodeId;
  if (dotEl) dotEl.style.background = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  const zid = zkNormalizeZettelId(note.zettelId);
  const cleanFolder = note.folderId ? zkCleanFolderDisplayName(wsGetFolderName(note.folderId)) : 'Inbox';
  if (folderEl) folderEl.textContent = zid ? `${zid} · ${cleanFolder}` : cleanFolder;
  if (badgeEl) {
    const zType = wsNormalizeZettelType(note.zettelType);
    if (zType === 'hub' || zType === 'literature') {
      badgeEl.textContent = zType === 'hub' ? 'Hub' : 'Literature';
      badgeEl.className = `zk-type-badge ${zType === 'hub' ? 'is-hub' : 'is-literature'}`;
    } else {
      badgeEl.className = 'hidden zk-type-badge';
    }
  }
  if (titleEl) titleEl.textContent = note.title || 'Untitled';
  const cleanText = zkExtractPlainExcerpt(note.content, 130);
  if (excerptEl) excerptEl.textContent = cleanText || 'An atomic card waiting to be read...';

  const connectedEdges = wsGraphEdges.filter(e => e.source === nodeId || e.target === nodeId);
  const neighbors = connectedEdges
    .map(e => ({
      kind: e.kind || 'link',
      note: vault.notes.find(n => n.id === (e.source === nodeId ? e.target : e.source))
    }))
    .filter(item => item.note && wsCanViewNote(item.note));

  if (linksEl) {
    linksEl.innerHTML = neighbors.slice(0, 6).map(({ note: nb, kind }) => `
      <button
        type="button"
        onclick="wsShowGraphNodeCard('${wsEscapeAttr(nb.id)}')"
        class="ws-graph-neighbor-pill ${kind === 'branch' ? 'is-branch' : ''}"
      >${kind === 'branch' ? '↳ ' : ''}${escapeHtmlSafely(nb.title)}</button>
    `).join('');
  }
  if (degEl) degEl.textContent = `${neighbors.length} connection${neighbors.length === 1 ? '' : 's'}`;
  if (openBtn) {
    openBtn.onclick = () => {
      wsCloseGraphView(false, true);
      wsOpenNote(note.id);
    };
  }

  card.classList.remove('hidden');
}

function wsHideGraphNodeCard() {
  wsGraphSelectedId = null;
  const card = document.getElementById('ws-graph-node-card');
  if (card) card.classList.add('hidden');
}

function wsGraphZoom(factor) {
  const stage = document.getElementById('ws-graph-stage');
  if (!stage) return;
  const rect = stage.getBoundingClientRect();
  const cx = rect.width / 2;
  const cy = rect.height / 2;
  const newScale = Math.max(0.35, Math.min(2.8, wsGraphCam.scale * factor));
  const ratio = newScale / wsGraphCam.scale;
  wsGraphCam.x = cx - (cx - wsGraphCam.x) * ratio;
  wsGraphCam.y = cy - (cy - wsGraphCam.y) * ratio;
  wsGraphCam.scale = newScale;
}

function wsGraphResetView() {
  const stage = document.getElementById('ws-graph-stage');
  const rect = stage ? stage.getBoundingClientRect() : null;
  wsGraphFitToView(rect ? rect.width : window.innerWidth, rect ? rect.height : window.innerHeight);
}

function wsBindGraphCanvasEventsOnce() {
  if (wsGraphEventsBound) return;
  wsGraphEventsBound = true;

  window.addEventListener('resize', () => {
    if (wsGraphOpen) wsResizeGraphCanvas();
  });

  const canvas = document.getElementById('ws-graph-canvas');
  if (!canvas) return;
  canvas.style.touchAction = 'none';

  const activePointers = new Map();
  let pinchState = null;

  function getTwoPointerMetrics() {
    const pts = Array.from(activePointers.values());
    if (pts.length < 2) return null;
    const dx = pts[1].x - pts[0].x;
    const dy = pts[1].y - pts[0].y;
    return {
      dist: Math.hypot(dx, dy) || 1,
      midX: (pts[0].x + pts[1].x) * 0.5,
      midY: (pts[0].y + pts[1].y) * 0.5
    };
  }

  window.addEventListener('resize', () => {
    if (wsGraphOpen) wsResizeGraphCanvas();
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (!wsGraphOpen) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { canvas.setPointerCapture(e.pointerId); } catch (_e) {}

    if (activePointers.size === 2) {
      // Switch smoothly into two-finger pinch-to-zoom + pan mode
      wsGraphDragNode = null;
      wsGraphPanning = false;
      wsGraphMovedDuringDrag = true;
      const m = getTwoPointerMetrics();
      if (m) {
        const rect = canvas.getBoundingClientRect();
        pinchState = {
          startDist: m.dist,
          startScale: wsGraphCam.scale,
          lastMidX: m.midX - rect.left,
          lastMidY: m.midY - rect.top
        };
      }
      return;
    }

    if (activePointers.size === 1) {
      pinchState = null;
      const w = wsScreenToWorld(e.clientX, e.clientY);
      const hit = wsHitTestGraphNode(w.x, w.y);
      wsGraphMovedDuringDrag = false;
      if (hit) {
        wsGraphDragNode = hit;
      } else {
        wsGraphPanning = true;
        wsGraphPanStart = { x: e.clientX, y: e.clientY, camX: wsGraphCam.x, camY: wsGraphCam.y };
      }
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!wsGraphOpen) return;
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Handle two-finger pinch zoom + pan on mobile / trackpad
    if (activePointers.size >= 2 && pinchState) {
      const m = getTwoPointerMetrics();
      if (m) {
        const rect = canvas.getBoundingClientRect();
        const curMidX = m.midX - rect.left;
        const curMidY = m.midY - rect.top;
        const newScale = Math.max(0.35, Math.min(2.8, pinchState.startScale * (m.dist / pinchState.startDist)));
        const ratio = newScale / wsGraphCam.scale;
        wsGraphCam.x = curMidX - (pinchState.lastMidX - wsGraphCam.x) * ratio;
        wsGraphCam.y = curMidY - (pinchState.lastMidY - wsGraphCam.y) * ratio;
        wsGraphCam.scale = newScale;
        pinchState.lastMidX = curMidX;
        pinchState.lastMidY = curMidY;
      }
      return;
    }

    const w = wsScreenToWorld(e.clientX, e.clientY);
    if (wsGraphDragNode) {
      wsGraphDragNode.x = w.x;
      wsGraphDragNode.y = w.y;
      wsGraphDragNode.vx = 0;
      wsGraphDragNode.vy = 0;
      wsGraphMovedDuringDrag = true;
      return;
    }
    if (wsGraphPanning) {
      const dx = e.clientX - wsGraphPanStart.x;
      const dy = e.clientY - wsGraphPanStart.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) wsGraphMovedDuringDrag = true;
      wsGraphCam.x = wsGraphPanStart.camX + dx;
      wsGraphCam.y = wsGraphPanStart.camY + dy;
      return;
    }
    const hit = wsHitTestGraphNode(w.x, w.y);
    wsGraphHoverId = hit ? hit.id : null;
    canvas.style.cursor = hit ? 'pointer' : 'grab';
  });

  function handlePointerRelease(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) {
      pinchState = null;
    }
    if (!wsGraphOpen) return;
    if (activePointers.size > 0) return;

    const clickedNode = (!wsGraphMovedDuringDrag && wsGraphDragNode) ? wsGraphDragNode : null;
    const clickedEmpty = !wsGraphMovedDuringDrag && !wsGraphDragNode && wsGraphPanning;
    wsGraphDragNode = null;
    wsGraphPanning = false;

    if (clickedEmpty && !wsGraphLinkMode) {
      wsHideGraphNodeCard();
      return;
    }

    if (clickedNode) {
      if (wsCanEditVault() && wsGraphLinkMode) {
        if (!wsGraphLinkSourceId) {
          wsGraphLinkSourceId = clickedNode.id;
          wsSyncGraphLinkModeUi();
        } else if (wsGraphLinkSourceId === clickedNode.id) {
          wsGraphLinkSourceId = null;
          wsSyncGraphLinkModeUi();
        } else {
          wsLinkTwoNotesFromGraph(wsGraphLinkSourceId, clickedNode.id);
          wsGraphLinkSourceId = null;
          wsSyncGraphLinkModeUi();
        }
      } else {
        wsShowGraphNodeCard(clickedNode.id);
      }
    }
  }

  canvas.addEventListener('pointerup', handlePointerRelease);
  canvas.addEventListener('pointercancel', handlePointerRelease);

  canvas.addEventListener('dblclick', (e) => {
    if (!wsGraphOpen || wsGraphLinkMode) return;
    const w = wsScreenToWorld(e.clientX, e.clientY);
    const hit = wsHitTestGraphNode(w.x, w.y);
    if (hit) {
      wsCloseGraphView(false, true);
      wsOpenNote(hit.id);
    }
  });

  canvas.addEventListener('wheel', (e) => {
    if (!wsGraphOpen) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const newScale = Math.max(0.35, Math.min(2.8, wsGraphCam.scale * factor));
    const ratio = newScale / wsGraphCam.scale;
    wsGraphCam.x = mx - (mx - wsGraphCam.x) * ratio;
    wsGraphCam.y = my - (my - wsGraphCam.y) * ratio;
    wsGraphCam.scale = newScale;
  }, { passive: false });
}

function wsStartGraphRenderLoop() {
  if (wsGraphAnimFrame) {
    cancelAnimationFrame(wsGraphAnimFrame);
    wsGraphAnimFrame = null;
  }

  const canvas = document.getElementById('ws-graph-canvas');
  const stage = document.getElementById('ws-graph-stage');
  if (!canvas || !stage) return;
  const ctx = canvas.getContext('2d');

  function frame() {
    if (!wsGraphOpen) {
      wsGraphAnimFrame = null;
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;
    const cx = width / 2;
    const cy = height / 2;
    const isLight = document.documentElement.classList.contains('theme-light');
    const palette = wsGetGraphTopicPalette(isLight);

    const nodeById = new Map(wsGraphNodes.map(n => [n.id, n]));
    for (let i = 0; i < wsGraphNodes.length; i++) {
      const a = wsGraphNodes[i];
      if (!a.arrived) continue;
      a.revealAlpha = Math.min(1, a.revealAlpha + 0.08);
      for (let j = i + 1; j < wsGraphNodes.length; j++) {
        const b = wsGraphNodes[j];
        if (!b.arrived) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy + 28;
        const dist = Math.sqrt(distSq);
        const rep = 3400 / distSq;
        const fx = (dx / dist) * rep;
        const fy = (dy / dist) * rep;
        if (wsGraphDragNode !== a) { a.vx -= fx; a.vy -= fy; }
        if (wsGraphDragNode !== b) { b.vx += fx; b.vy += fy; }
      }
    }

    wsGraphEdges.forEach(e => {
      const a = nodeById.get(e.source);
      const b = nodeById.get(e.target);
      if (!a || !b || !a.arrived || !b.arrived) return;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const ideal = e.kind === 'branch' ? 120 : 150;
      const pull = (dist - ideal) * 0.004;
      const fx = (dx / dist) * pull;
      const fy = (dy / dist) * pull;
      if (wsGraphDragNode !== a) { a.vx += fx; a.vy += fy; }
      if (wsGraphDragNode !== b) { b.vx -= fx; b.vy -= fy; }
    });

    wsGraphNodes.forEach(n => {
      if (!n.arrived || wsGraphDragNode === n) return;
      n.vx += ((n.clusterX != null ? n.clusterX : cx) - n.x) * 0.0022;
      n.vy += ((n.clusterY != null ? n.clusterY : cy) - n.y) * 0.0022;
      n.vx *= 0.84;
      n.vy *= 0.84;
      n.x += n.vx;
      n.y += n.vy;
    });

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Subtle Apple-style micro-dot grid in world space
    const gridStep = 36 * wsGraphCam.scale;
    if (gridStep >= 18) {
      const ox = ((wsGraphCam.x % gridStep) + gridStep) % gridStep;
      const oy = ((wsGraphCam.y % gridStep) + gridStep) % gridStep;
      ctx.fillStyle = isLight ? 'rgba(20, 28, 42, 0.09)' : 'rgba(255, 255, 255, 0.07)';
      for (let gx = ox; gx < width; gx += gridStep) {
        for (let gy = oy; gy < height; gy += gridStep) {
          ctx.beginPath();
          ctx.arc(gx, gy, 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.translate(wsGraphCam.x, wsGraphCam.y);
    ctx.scale(wsGraphCam.scale, wsGraphCam.scale);

    const focusId = wsGraphHoverId || wsGraphLinkSourceId || wsGraphSelectedId;
    const connectedToFocus = new Set();
    if (focusId) {
      connectedToFocus.add(focusId);
      wsGraphEdges.forEach(e => {
        if (e.source === focusId) connectedToFocus.add(e.target);
        if (e.target === focusId) connectedToFocus.add(e.source);
      });
    }

    // 1. Draw Edges (Solid = [[Wikilink]], Soft Dashed = Luhmann Branch)
    wsGraphEdges.forEach(e => {
      const a = nodeById.get(e.source);
      const b = nodeById.get(e.target);
      if (!a || !b || !a.arrived || !b.arrived) return;
      const edgeAlpha = Math.min(a.revealAlpha, b.revealAlpha);
      const isHot = focusId && (e.source === focusId || e.target === focusId);
      const topicMatch = !wsGraphActiveTopic || a.topicKey === wsGraphActiveTopic || b.topicKey === wsGraphActiveTopic;
      const isBranch = e.kind === 'branch';

      ctx.beginPath();
      ctx.setLineDash(isBranch ? [4.5 / wsGraphCam.scale, 4.5 / wsGraphCam.scale] : []);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      if (isHot) {
        ctx.strokeStyle = isLight
          ? `rgba(0, 122, 255, ${(0.82 * edgeAlpha).toFixed(2)})`
          : `rgba(90, 200, 250, ${(0.9 * edgeAlpha).toFixed(2)})`;
        ctx.lineWidth = (isBranch ? 1.5 : 1.9) / wsGraphCam.scale;
      } else if (focusId || !topicMatch) {
        ctx.strokeStyle = isLight
          ? `rgba(30, 41, 59, ${(0.07 * edgeAlpha).toFixed(2)})`
          : `rgba(255, 255, 255, ${(0.08 * edgeAlpha).toFixed(2)})`;
        ctx.lineWidth = 1 / wsGraphCam.scale;
      } else if (isBranch) {
        ctx.strokeStyle = isLight
          ? `rgba(0, 122, 255, ${(0.38 * edgeAlpha).toFixed(2)})`
          : `rgba(90, 200, 250, ${(0.42 * edgeAlpha).toFixed(2)})`;
        ctx.lineWidth = 1.15 / wsGraphCam.scale;
      } else {
        ctx.strokeStyle = isLight
          ? `rgba(25, 35, 52, ${(0.24 * edgeAlpha).toFixed(2)})`
          : `rgba(226, 234, 246, ${(0.32 * edgeAlpha).toFixed(2)})`;
        ctx.lineWidth = 1.2 / wsGraphCam.scale;
      }
      ctx.stroke();
    });
    ctx.setLineDash([]);

    // 2. Draw Constellation Nodes (Topic Colored + Hub/Star Glow)
    wsGraphNodes.forEach(n => {
      if (!n.arrived) return;
      const isFocus = focusId === n.id;
      const isNeighbor = focusId && connectedToFocus.has(n.id);
      const topicMatch = !wsGraphActiveTopic || n.topicKey === wsGraphActiveTopic;
      const dimmed = (focusId && !isNeighbor) || (!focusId && !topicMatch);
      const alpha = (dimmed ? 0.2 : 1) * n.revealAlpha;
      const rgb = palette[(n.topicIdx || 0) % palette.length];

      const glowR = n.radius * (isFocus ? 3.5 : (n.isHub || n.bookmarked ? 2.6 : 2.1));
      const grad = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, glowR);
      grad.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${((isLight ? 0.34 : 0.44) * alpha).toFixed(2)})`);
      grad.addColorStop(1, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(n.x, n.y, glowR, 0, Math.PI * 2);
      ctx.fill();

      if ((n.isHub || n.bookmarked) && !dimmed) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius + 4, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${(0.42 * alpha).toFixed(2)})`;
        ctx.lineWidth = 1.1 / wsGraphCam.scale;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
      ctx.fillStyle = isFocus
        ? (isLight ? `rgba(0, 102, 224, ${alpha.toFixed(2)})` : `rgba(255, 250, 240, ${alpha.toFixed(2)})`)
        : `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${(0.92 * alpha).toFixed(2)})`;
      ctx.fill();

      ctx.lineWidth = (isFocus ? 2 : 1.1) / wsGraphCam.scale;
      ctx.strokeStyle = isLight
        ? `rgba(255, 255, 255, ${(0.92 * alpha).toFixed(2)})`
        : `rgba(255, 255, 255, ${(0.68 * alpha).toFixed(2)})`;
      ctx.stroke();

      if (wsGraphLinkSourceId === n.id) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius + 6.5, 0, Math.PI * 2);
        ctx.strokeStyle = isLight ? 'rgba(0, 122, 255, 0.92)' : 'rgba(228, 212, 167, 0.92)';
        ctx.lineWidth = 1.7 / wsGraphCam.scale;
        ctx.stroke();
      }
    });

    // 3. Screen-Space Label Pass with 2D Collision Culling (Zero Text Overlap!)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const labelPriority = wsGraphNodes
      .filter(n => n.arrived)
      .slice()
      .sort((a, b) => {
        const score = (n) => {
          if (n.id === focusId) return 1000;
          if (focusId && connectedToFocus.has(n.id)) return 500 + n.degree;
          let s = n.degree * 10;
          if (n.isHub) s += 120;
          if (n.bookmarked) s += 80;
          if (wsGraphActiveTopic && n.topicKey === wsGraphActiveTopic) s += 60;
          return s;
        };
        return score(b) - score(a);
      });

    const placedBoxes = [];
    const padBox = (rect) => ({
      x: rect.x - 4,
      y: rect.y - 2,
      w: rect.w + 8,
      h: rect.h + 4
    });
    const hitsPlaced = (rect) => placedBoxes.some(b =>
      rect.x < b.x + b.w && rect.x + rect.w > b.x && rect.y < b.y + b.h && rect.y + rect.h > b.y
    );

    const drawRoundRect = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    };

    labelPriority.forEach(n => {
      const isFocus = focusId === n.id;
      const isNeighbor = focusId && connectedToFocus.has(n.id);
      const topicMatch = !wsGraphActiveTopic || n.topicKey === wsGraphActiveTopic;
      const dimmed = (focusId && !isNeighbor) || (!focusId && !topicMatch);
      const alpha = (dimmed ? 0.22 : 1) * n.revealAlpha;

      const sx = n.x * wsGraphCam.scale + wsGraphCam.x;
      const sy = n.y * wsGraphCam.scale + wsGraphCam.y + n.radius * wsGraphCam.scale + 8;
      if (sx < -60 || sx > width + 60 || sy < -30 || sy > height + 30) return;

      const fullLabel = n.zettelId ? `${n.zettelId} · ${n.title}` : n.title;
      const label = isFocus || isNeighbor
        ? fullLabel
        : (fullLabel.length > 22 ? `${fullLabel.slice(0, 21).trim()}…` : fullLabel);

      const fontSize = isFocus ? 12 : 11;
      ctx.font = `${isFocus ? '600' : '500'} ${fontSize}px Inter, -apple-system, sans-serif`;
      const tw = ctx.measureText(label).width;
      const pillW = tw + 14;
      const pillH = fontSize + 8;
      const rect = { x: sx - pillW / 2, y: sy - 2, w: pillW, h: pillH };

      if (!isFocus && !isNeighbor && hitsPlaced(rect)) return;
      placedBoxes.push(padBox(rect));

      if (isFocus || isNeighbor) {
        drawRoundRect(rect.x, rect.y, rect.w, rect.h, pillH / 2);
        ctx.fillStyle = isLight
          ? `rgba(255, 255, 255, ${(isFocus ? 0.92 : 0.78) * alpha})`
          : `rgba(24, 28, 36, ${(isFocus ? 0.9 : 0.74) * alpha})`;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = isLight
          ? `rgba(0, 122, 255, ${(isFocus ? 0.42 : 0.18) * alpha})`
          : `rgba(90, 200, 250, ${(isFocus ? 0.45 : 0.2) * alpha})`;
        ctx.stroke();
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isFocus
        ? (isLight ? `rgba(17, 24, 39, ${alpha.toFixed(2)})` : `rgba(255, 255, 255, ${alpha.toFixed(2)})`)
        : (isLight
          ? `rgba(28, 34, 46, ${(0.82 * alpha).toFixed(2)})`
          : `rgba(241, 245, 249, ${(0.82 * alpha).toFixed(2)})`);
      ctx.fillText(label, sx, rect.y + pillH / 2 + 0.5);
    });

    ctx.restore();
    wsGraphAnimFrame = requestAnimationFrame(frame);
  }

  wsGraphAnimFrame = requestAnimationFrame(frame);
}

/* ========================================================================
   ONE-CLICK MARKDOWN VAULT ZIP BACKUP EXPORTER (ZERO EXTERNAL LIBRARIES)
   ======================================================================== */
function wsCrc32Bytes(bytes) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let k = 0; k < 8; k++) {
      crc = (crc & 1) ? ((crc >>> 1) ^ 0xEDB88320) : (crc >>> 1);
    }
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function wsBuildZipBlob(files) {
  if (typeof buildSiteZipBlob === 'function') {
    return buildSiteZipBlob(files);
  }
  const encoder = new TextEncoder();
  return new Blob([encoder.encode('ZIP helper missing')], { type: 'text/plain' });
}

function wsSanitizePathSegment(name, fallback = 'Untitled') {
  if (typeof sanitizeZipPathSegment === 'function') {
    return sanitizeZipPathSegment(name, fallback);
  }
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

function wsExportVaultBackup() {
  const vault = wsLoadVault();
  const usedPaths = new Set();
  const entries = [];

  for (const note of vault.notes) {
    const folderName = wsGetFolderName(note.folderId);
    const safeFolder = folderName ? wsSanitizePathSegment(folderName, 'Folder') + '/' : '';
    const zPrefix = note.zettelId ? `${wsSanitizePathSegment(note.zettelId, '')} ` : '';
    const baseTitle = wsSanitizePathSegment(`${zPrefix}${note.title || 'Untitled'}`, 'Untitled');
    let candidate = `${safeFolder}${baseTitle}.md`;
    let suffix = 1;
    while (usedPaths.has(candidate.toLowerCase())) {
      candidate = `${safeFolder}${baseTitle}-${suffix}.md`;
      suffix += 1;
    }
    usedPaths.add(candidate.toLowerCase());
    entries.push({
      path: candidate,
      content: note.content || ''
    });
  }

  entries.push({
    path: 'rudy-vault-backup.json',
    content: JSON.stringify({
      exportedAt: new Date().toISOString(),
      folders: vault.folders,
      notes: vault.notes
    }, null, 2)
  });

  const blob = wsBuildZipBlob(entries);
  const dateTag = new Date().toISOString().slice(0, 10);
  if (typeof triggerBlobDownload === 'function') {
    triggerBlobDownload(blob, `rudy-work-study-vault-${dateTag}.zip`);
  }
}
