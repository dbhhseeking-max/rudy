/* ==========================================================================
   APP SHELL: BOOKS REGISTRY, 3D BOOKSHELF, BUTTERFLY ENGINE & ROUTING
   ========================================================================== */

/**
 * Structured editorial content for each of the four R-U-D-Y volumes.
 */
const BOOKS_DATA = [
  {
    id: 'profile',
    letter: 'R',
    index: '01 / 04',
    shortLabel: 'R · Profile',
    title: "Rudy's Profile",
    subtitle: 'VOLUME R · PERSONAL CARD',
    accent: '#0a84ff',
    getHtml: buildProfileHtml
  },
  {
    id: 'moment',
    letter: 'U',
    index: '02 / 04',
    shortLabel: 'U · Moments',
    title: 'Unscripted Moments',
    subtitle: 'VOLUME U · LIFE & LANGUAGE SNAPSHOTS',
    accent: '#5ac8fa',
    getHtml: () => buildMomentsFeedHtml()
  },
  {
    id: 'art',
    letter: 'D',
    index: '03 / 04',
    shortLabel: 'D · Art',
    title: 'Dreaming in Art',
    subtitle: 'VOLUME D · AESTHETICS, GALLERY & ACOUSTICS',
    accent: '#ff375f',
    getHtml: () => buildArtHtml()
  },
  {
    id: 'work',
    letter: 'Y',
    index: '04 / 04',
    shortLabel: 'Y · Note',
    title: 'Yield of Notes',
    subtitle: 'VOLUME Y · OBSIDIAN MARKDOWN VAULT & GRAPH',
    accent: '#0a84ff',
    getHtml: () => buildWorkStudyHtml()
  }
];

/* ========================================================================
   APPLICATION STATE & DOM REFERENCES
   ======================================================================== */
let activeBookId = null;
let currentView = 'shelf'; // 'shelf' | 'chapter'
let isTransitioning = false;
let openTransitionTimer = null;
let butterflyAnimFrame = null;
let butterflyPos = { x: -60, y: 120, angle: 12 };

const bookshelfViewEl = document.getElementById('bookshelf-view');
const chapterPageViewEl = document.getElementById('chapter-page-view');
const shelfTitlesBarEl = document.getElementById('shelf-titles-bar');
const chapterTabsEl = document.getElementById('chapter-tabs');
const readerContentEl = document.getElementById('reader-content');
const folioDotsEl = document.getElementById('folio-dots');
const butterflyEl = document.getElementById('butterfly-actor');
const butterflyBubbleEl = document.getElementById('butterfly-bubble');
const closeBtnEl = document.getElementById('btn-close-book');

let isApplyingHashRoute = false;
let chapterSwitchSeq = 0;
let lastRenderedChapterBookId = null;

function parseRouteFromHash() {
  const raw = (window.location.hash || '').replace(/^#\/?/, '').trim();
  if (!raw) return null;
  const parts = raw.split('/');
  const head = (parts[0] || '').toLowerCase();
  if (head === 'shelf') {
    return { view: 'shelf' };
  }
  if (head === 'mentors') {
    const subId = parts.slice(1).join('/');
    return { view: 'mentors', mentorId: subId ? decodeURIComponent(subId) : '' };
  }
  if (['profile', 'work', 'moment', 'art'].includes(head)) {
    const subId = parts.slice(1).join('/');
    if (head === 'art') {
      const seg1 = (parts[1] || '').toLowerCase();
      if (seg1 === 'podcast') {
        const epId = parts.slice(2).join('/');
        return {
          view: 'chapter',
          bookId: 'art',
          artTab: 'podcast',
          podcastId: epId ? decodeURIComponent(epId) : null,
          noteId: null
        };
      }
      return { view: 'chapter', bookId: 'art', artTab: 'music', podcastId: null, noteId: null };
    }
    return {
      view: 'chapter',
      bookId: head,
      noteId: subId ? decodeURIComponent(subId) : null
    };
  }
  return null;
}

function updateDocumentTitle() {
  if (typeof activeMentorDetailId !== 'undefined' && activeMentorDetailId && typeof mentorsList !== 'undefined' && Array.isArray(mentorsList)) {
    const m = mentorsList.find(x => String(x.id) === String(activeMentorDetailId));
    if (m && m.name && (!m.hidden || isAuthorAuthenticated)) {
      const gTitle = typeof getMentorsGalleryTitle === 'function' ? getMentorsGalleryTitle() : 'Guiding Lights';
      document.title = `${m.name} · ${gTitle} — StudyEnglishWith.me`;
      return;
    }
  }
  if (typeof isMentorsGalleryOpen !== 'undefined' && isMentorsGalleryOpen) {
    const gTitle = typeof getMentorsGalleryTitle === 'function' ? getMentorsGalleryTitle() : 'Guiding Lights';
    document.title = `${gTitle} · Rudy — StudyEnglishWith.me`;
    return;
  }
  if (currentView !== 'chapter' || !activeBookId) {
    document.title = 'Study English with Rudy — Interactive Press';
    return;
  }
  if (activeBookId === 'work') {
    const isCabinetNoCard = typeof wsViewSurface !== 'undefined' && wsViewSurface === 'cabinet' && !(typeof zkActiveCardId !== 'undefined' && zkActiveCardId);
    const activeNote = (!isCabinetNoCard && typeof wsGetActiveNote === 'function') ? wsGetActiveNote() : null;
    document.title = activeNote && activeNote.title
      ? `${activeNote.title} · Note — StudyEnglishWith.me`
      : 'Zettelkasten Notes — StudyEnglishWith.me';
    return;
  }
  if (activeBookId === 'moment' && typeof activeMomentDetailId !== 'undefined' && activeMomentDetailId) {
    const allM = typeof getAllMomentsPosts === 'function' ? getAllMomentsPosts() : [];
    const targetM = allM.find(p => String(p.dbId || '') === String(activeMomentDetailId));
    document.title = targetM && targetM.date
      ? `${targetM.date} · Moment — StudyEnglishWith.me`
      : 'Moment — StudyEnglishWith.me';
    return;
  }
  if (activeBookId === 'art' && typeof artActiveTab !== 'undefined' && artActiveTab === 'podcast') {
    if (typeof activePodcastDetailId !== 'undefined' && activePodcastDetailId && typeof artPodcastEpisodes !== 'undefined' && Array.isArray(artPodcastEpisodes)) {
      const ep = artPodcastEpisodes.find(e => e && String(e.id) === String(activePodcastDetailId));
      if (ep && ep.title && (!ep.hidden || isAuthorAuthenticated)) {
        document.title = `${ep.title} · Podcast — StudyEnglishWith.me`;
        return;
      }
    }
    document.title = 'Podcast · Dreaming in Art — StudyEnglishWith.me';
    return;
  }
  const book = BOOKS_DATA.find(b => b.id === activeBookId);
  document.title = book
    ? `${book.title} — StudyEnglishWith.me`
    : 'Study English with Rudy — Interactive Press';
}

function syncRouteHash(push = true) {
  if (isApplyingHashRoute) return;
  let targetHash = '';
  if (typeof isMentorsGalleryOpen !== 'undefined' && isMentorsGalleryOpen) {
    targetHash = (typeof activeMentorDetailId !== 'undefined' && activeMentorDetailId)
      ? `#mentors/${encodeURIComponent(activeMentorDetailId)}`
      : '#mentors';
  } else if (currentView === 'chapter' && activeBookId) {
    if (activeBookId === 'work') {
      const inCabinetOverview = typeof wsViewSurface !== 'undefined' && wsViewSurface === 'cabinet' && !(typeof zkActiveCardId !== 'undefined' && zkActiveCardId);
      const targetNoteId = (typeof wsViewSurface !== 'undefined' && wsViewSurface === 'cabinet')
        ? (typeof zkActiveCardId !== 'undefined' ? zkActiveCardId : '')
        : (typeof wsVault !== 'undefined' && wsVault ? wsVault.activeNoteId : '');
      if (!inCabinetOverview && targetNoteId) {
        targetHash = `#work/${encodeURIComponent(targetNoteId)}`;
      } else {
        targetHash = '#work';
      }
    } else if (activeBookId === 'moment' && typeof activeMomentDetailId !== 'undefined' && activeMomentDetailId) {
      targetHash = `#moment/${encodeURIComponent(activeMomentDetailId)}`;
    } else if (activeBookId === 'art' && typeof artActiveTab !== 'undefined' && artActiveTab === 'podcast') {
      targetHash = (typeof activePodcastDetailId !== 'undefined' && activePodcastDetailId)
        ? `#art/podcast/${encodeURIComponent(activePodcastDetailId)}`
        : '#art/podcast';
    } else {
      targetHash = `#${activeBookId}`;
    }
  } else if (currentView === 'shelf' && window.location.hash) {
    targetHash = '#shelf';
  }
  const isReplacingOverlaySlot = Boolean(history.state && history.state.__rudyOverlay);
  if (targetHash && (window.location.hash !== targetHash || isReplacingOverlaySlot)) {
    try {
      if (push && !isReplacingOverlaySlot) {
        if (typeof markInSiteBackstopSatisfied === 'function') markInSiteBackstopSatisfied();
        history.pushState(null, '', targetHash);
      } else {
        history.replaceState(null, '', targetHash);
      }
    } catch (_e) {
      window.location.hash = targetHash;
    }
  }
}

async function applyRouteFromHash(route, isInitialLoad = false) {
  if (!route) return false;
  isApplyingHashRoute = true;
  try {
    if (route.view === 'mentors') {
      if (isInitialLoad) {
        activeBookId = 'profile';
        currentView = 'chapter';
        renderNavigationIndicators();
        renderChapterContent('profile');
        bookshelfViewEl.classList.add('hidden');
        bookshelfViewEl.style.opacity = '0';
        chapterPageViewEl.classList.remove('hidden');
        chapterPageViewEl.style.opacity = '1';
        chapterPageViewEl.style.transform = 'translateY(0)';
        if (typeof syncTopVinylDockForRoute === 'function') syncTopVinylDockForRoute();
      }
      if (typeof openMentorsGalleryFromProfileLazy === 'function') {
        await openMentorsGalleryFromProfileLazy(null, true, route.mentorId || '');
      } else if (typeof openMentorsGalleryFromProfile === 'function') {
        openMentorsGalleryFromProfile(null, true, route.mentorId || '');
      }
      return true;
    }

    if (typeof isMentorsGalleryOpen !== 'undefined' && isMentorsGalleryOpen && typeof closeMentorsGallery === 'function') {
      closeMentorsGallery(true);
    }

    if (route.view === 'shelf') {
      if (isInitialLoad) {
        currentView = 'shelf';
        activeBookId = null;
        renderNavigationIndicators();
        updateDocumentTitle();
        requestAnimationFrame(() => {
          const restSpot = getBookPerchCoords('profile');
          setButterflyTransform(restSpot.x, Math.max(54, restSpot.y - 44), 8, 1);
          butterflyEl.style.opacity = '1';
          butterflyEl.classList.add('is-perched');
        });
      } else if (currentView !== 'shelf') {
        returnToBookshelf();
      }
      return true;
    }

    if (route.view === 'chapter' && route.bookId) {
      if (route.bookId === 'work' && typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser()) {
        route = { view: 'chapter', bookId: 'profile', noteId: null };
      }
      if (typeof ensureBookModulesLoaded === 'function') {
        await ensureBookModulesLoaded(route.bookId);
      }
      if (route.bookId === 'moment') {
        if (typeof pendingDeepLinkMomentId !== 'undefined') {
          pendingDeepLinkMomentId = route.noteId || null;
        }
      }
      if (route.bookId === 'art') {
        if (typeof artActiveTab !== 'undefined') {
          artActiveTab = route.artTab === 'podcast' ? 'podcast' : 'music';
        }
        if (typeof activePodcastDetailId !== 'undefined') {
          activePodcastDetailId = route.artTab === 'podcast' ? (route.podcastId || null) : null;
        }
      }
      if (route.bookId === 'work' && route.noteId) {
        if (typeof wsPendingDeepLinkNoteId !== 'undefined') {
          wsPendingDeepLinkNoteId = route.noteId;
        }
        if (typeof wsVault !== 'undefined' && wsVault) {
          const targetNote = wsVault.notes.find(n => n.id === route.noteId);
          if (targetNote) {
            wsVault.activeNoteId = targetNote.id;
            if (!wsVault.openTabIds.includes(targetNote.id)) {
              wsVault.openTabIds.push(targetNote.id);
            }
          }
        }
      }

      if (isInitialLoad) {
        activeBookId = route.bookId;
        currentView = 'chapter';
        renderNavigationIndicators();
        renderChapterContent(route.bookId);
        bookshelfViewEl.classList.add('hidden');
        bookshelfViewEl.style.opacity = '0';

        chapterPageViewEl.classList.remove('hidden', 'breeze-page-enter');
        chapterPageViewEl.style.opacity = '1';
        chapterPageViewEl.style.transform = '';
        if (typeof syncSegmentedNavSlider === 'function') syncSegmentedNavSlider(false);
        if (typeof syncTopVinylDockForRoute === 'function') syncTopVinylDockForRoute();
        syncFolioDockRail();
        updateDocumentTitle();
        requestAnimationFrame(() => {
          if (typeof syncSegmentedNavSlider === 'function') syncSegmentedNavSlider(false);
          setTimeout(() => {
            syncButterflyToCloseButton(false);
            if (typeof syncSegmentedNavSlider === 'function') syncSegmentedNavSlider(false);
          }, 50);
        });
        if (route.bookId === 'moment' && route.noteId && typeof focusMomentCardById === 'function') {
          setTimeout(() => focusMomentCardById(route.noteId, { openDetail: true }), 120);
        }
      } else {
        if (route.bookId === 'moment' && !route.noteId && typeof activeMomentDetailId !== 'undefined' && activeMomentDetailId && typeof closeMomentDetail === 'function' && currentView === 'chapter' && activeBookId === 'moment') {
          closeMomentDetail({ fromHashChange: true });
        } else if (route.bookId === 'art' && currentView === 'chapter' && activeBookId === 'art' && route.artTab === 'podcast' && !route.podcastId && typeof activePodcastDetailId !== 'undefined' && activePodcastDetailId && typeof closePodcastEpisodeDetail === 'function') {
          closePodcastEpisodeDetail({ fromHashChange: true });
        } else {
          await switchChapterDirectly(route.bookId);
          if (route.bookId === 'art' && route.artTab === 'podcast' && typeof setArtTab === 'function') {
            if (route.podcastId && typeof openPodcastEpisodeDetail === 'function') {
              openPodcastEpisodeDetail(route.podcastId, { skipRoute: true });
            } else {
              setArtTab('podcast', { skipRoute: true });
            }
          } else if (route.bookId === 'moment' && route.noteId && typeof focusMomentCardById === 'function') {
            setTimeout(() => focusMomentCardById(route.noteId, { openDetail: true }), 120);
          } else if (route.bookId === 'work' && !route.noteId && typeof zkActiveCardId !== 'undefined' && zkActiveCardId && typeof zkCloseCard === 'function') {
            zkCloseCard({ fromHashChange: true });
          } else if (route.bookId === 'work' && route.noteId && typeof wsOpenCardFromExternal === 'function') {
            wsOpenCardFromExternal(route.noteId);
            if (typeof wsRenderWorkspace === 'function') wsRenderWorkspace({ resetContentScroll: true });
          }
        }
      }
      return true;
    }
  } finally {
    isApplyingHashRoute = false;
  }
  return false;
}

function applyWorkWideLayout(isWork) {
  document.body.classList.toggle('is-chapter-view', currentView === 'chapter');
  document.body.classList.toggle('is-work-wide', Boolean(isWork));
  document.body.classList.toggle(
    'is-note-stage-view',
    currentView === 'chapter' && activeBookId === 'work' && !isWork
  );
  if (chapterPageViewEl) {
    chapterPageViewEl.classList.toggle('max-w-6xl', Boolean(isWork));
    chapterPageViewEl.classList.toggle('max-w-3xl', !isWork);
  }
  if (currentView === 'chapter' && isButterflyAnchoredInTopbar) {
    requestAnimationFrame(() => anchorButterflyToActiveTab());
  }
  if (typeof syncDesktopStageBoxMode === 'function') syncDesktopStageBoxMode();
}

function syncDesktopStageBoxMode() {
  let shouldFixDesktopHeight = false;
  if (currentView === 'chapter') {
    if (activeBookId === 'art') {
      const isMusicTab = typeof artActiveTab === 'undefined' || artActiveTab === 'music';
      shouldFixDesktopHeight =
        isMusicTab &&
        !(typeof artUploadDrawerOpen !== 'undefined' && artUploadDrawerOpen) &&
        !(typeof artGenresExpanded !== 'undefined' && artGenresExpanded) &&
        !(typeof editingVinylReviewId !== 'undefined' && editingVinylReviewId);
    } else if (activeBookId === 'work') {
      const canEdit = typeof wsCanEditVault === 'function' && wsCanEditVault();
      const inCabinet = !canEdit || (typeof wsViewSurface === 'undefined' || wsViewSurface === 'cabinet');
      const isWheelView = typeof zkViewMode === 'undefined' || zkViewMode === 'wheel';
      shouldFixDesktopHeight =
        inCabinet &&
        isWheelView &&
        !(typeof zkActiveCardId !== 'undefined' && zkActiveCardId) &&
        !(typeof zkAllTagsOpen !== 'undefined' && zkAllTagsOpen);
    }
  }
  document.body.classList.toggle('is-stage-fixed-height', shouldFixDesktopHeight);
}

function syncMobileWheelScreenLock() {
  let shouldLock = false;
  if (currentView === 'chapter') {
    if (activeBookId === 'art') {
      const isMusicTab = typeof artActiveTab === 'undefined' || artActiveTab === 'music';
      shouldLock =
        isMusicTab &&
        !(typeof artUploadDrawerOpen !== 'undefined' && artUploadDrawerOpen) &&
        !(typeof artGenresExpanded !== 'undefined' && artGenresExpanded) &&
        !(typeof editingVinylReviewId !== 'undefined' && editingVinylReviewId);
    } else if (activeBookId === 'work') {
      const canEdit = typeof wsCanEditVault === 'function' && wsCanEditVault();
      const inCabinet = !canEdit || (typeof wsViewSurface === 'undefined' || wsViewSurface === 'cabinet');
      const isWheelView = typeof zkViewMode === 'undefined' || zkViewMode === 'wheel';
      shouldLock =
        inCabinet &&
        isWheelView &&
        !(typeof zkActiveCardId !== 'undefined' && zkActiveCardId) &&
        !(typeof zkAllTagsOpen !== 'undefined' && zkAllTagsOpen) &&
        !(typeof zkDrawerMenuOpen !== 'undefined' && zkDrawerMenuOpen) &&
        !(typeof zkTagIndexOpen !== 'undefined' && zkTagIndexOpen);
    }
  }
  const wasLocked = document.body.classList.contains('is-wheel-screen-lock');
  document.documentElement.classList.toggle('is-wheel-screen-lock', shouldLock);
  document.body.classList.toggle('is-wheel-screen-lock', shouldLock);
  if (shouldLock && !wasLocked && window.innerWidth < 768) {
    window.scrollTo(0, 0);
  }
  syncDesktopStageBoxMode();
}

let breezeScatterFrame = null;
let activeBubbleEditorMode = 'main'; // 'main' | 'chapter' | 'backtop'
let isButterflyAnchoredInTopbar = false;
let isButterflyTwirling = false;
let lastKnownButterflyAngle = -6;
let ribbonBubblePeekTimer = null;
let butterflyChoreoWakeTimer = null;
let rudyGoldShimmerTimer = null;

function getActiveMainButterflyBubbleText() {
  if (typeof siteConfig === 'undefined' || !siteConfig) return '';
  return typeof siteConfig.butterflyBubbleText === 'string'
    ? siteConfig.butterflyBubbleText.trim()
    : '';
}

function syncButterflyBubbleUi() {
  const canEdit = Boolean(isAuthorAuthenticated);

  // Unified Butterfly Speech Bubble across Profile, Chapters & Back-to-Top
  const textEl = document.getElementById('butterfly-bubble-text');
  const editBtn = document.getElementById('butterfly-bubble-edit-btn');
  const bubbleText = getActiveMainButterflyBubbleText();
  const hasBubbleText = bubbleText.length > 0;

  if (textEl) textEl.textContent = bubbleText;
  if (butterflyEl) butterflyEl.title = 'Tap butterfly to flutter';
  if (butterflyBubbleEl) {
    butterflyBubbleEl.hidden = !hasBubbleText;
    butterflyBubbleEl.classList.toggle('hidden', !hasBubbleText);
    if (!hasBubbleText) {
      butterflyBubbleEl.classList.remove('is-visible');
    } else if (butterflyEl && butterflyEl.classList.contains('is-perched') && !butterflyAnimFrame) {
      butterflyBubbleEl.classList.add('is-visible');
    }
  }
  if (editBtn) {
    const showEditBtn = canEdit && hasBubbleText;
    editBtn.hidden = !showEditBtn;
    editBtn.classList.toggle('hidden', !showEditBtn);
  }

  const btBubbleEl = document.getElementById('backtop-bubble');
  const btTextEl = document.getElementById('backtop-bubble-text');
  const btEditBtn = document.getElementById('backtop-bubble-edit-btn');
  const btAddBtn = document.getElementById('backtop-bubble-add-btn');
  const btText = bubbleText;

  const hasBtText = btText.length > 0;
  if (btTextEl) btTextEl.textContent = btText;
  if (btBubbleEl) {
    btBubbleEl.hidden = !hasBtText;
    btBubbleEl.classList.toggle('hidden', !hasBtText);
  }
  if (btEditBtn) {
    const showInlineEdit = canEdit && hasBtText;
    btEditBtn.hidden = !showInlineEdit;
    btEditBtn.classList.toggle('hidden', !showInlineEdit);
  }
  if (btAddBtn) {
    const showReadd = canEdit && !hasBtText;
    btAddBtn.hidden = !showReadd;
    btAddBtn.classList.toggle('hidden', !showReadd);
  }

  syncShelfQuoteUi();
}

let midnightEditionPreview = false;

function isMidnightEditionWindow() {
  const h = new Date().getHours();
  return h >= 23 || h < 4;
}

function isMidnightEditionActive() {
  return Boolean(midnightEditionPreview || isMidnightEditionWindow());
}

function syncMidnightEditionState() {
  const active = isMidnightEditionActive();
  document.body.classList.toggle('is-midnight-edition', active);
  syncShelfQuoteUi();
}

function toggleMidnightEditionPreview() {
  midnightEditionPreview = !midnightEditionPreview;
  syncMidnightEditionState();
  if (typeof isAdminSettingsModalOpen !== 'undefined' && isAdminSettingsModalOpen && typeof renderAdminSettingsModalBody === 'function') {
    renderAdminSettingsModalBody();
  }
}

function syncShelfQuoteUi() {
  const barEl = document.getElementById('shelf-quote-bar');
  const textEl = document.getElementById('shelf-quote-text');
  const editBtn = document.getElementById('shelf-quote-edit-btn');
  if (!barEl || !textEl) return;

  const canEdit = Boolean(isAuthorAuthenticated);
  const isMidnight = isMidnightEditionActive();
  const rawDayQuote = (typeof siteConfig !== 'undefined' && typeof siteConfig.shelfQuoteText === 'string')
    ? siteConfig.shelfQuoteText.trim()
    : '';
  const rawMidnightQuote = (typeof siteConfig !== 'undefined' && typeof siteConfig.midnightQuoteText === 'string')
    ? siteConfig.midnightQuoteText.trim()
    : '';
  const useMidnight = isMidnight && rawMidnightQuote.length > 0;
  const displayQuote = useMidnight ? `☾ ${rawMidnightQuote}` : rawDayQuote;
  const hasQuote = displayQuote.length > 0;

  textEl.textContent = displayQuote;
  textEl.classList.toggle('is-midnight-quote', useMidnight);
  textEl.hidden = !hasQuote;
  textEl.classList.toggle('hidden', !hasQuote);

  if (editBtn) {
    editBtn.hidden = !canEdit;
    editBtn.classList.toggle('hidden', !canEdit);
    editBtn.textContent = hasQuote ? '✎' : '+ Add quote';
    editBtn.classList.toggle('is-empty-add', !hasQuote);
  }

  const showBar = hasQuote || canEdit;
  barEl.hidden = !showBar;
  barEl.classList.toggle('hidden', !showBar);
}

function openButterflyBubbleEditor(event, mode = 'auto') {
  if (event) event.stopPropagation();
  if (!isAuthorAuthenticated) return;
  const modal = document.getElementById('butterfly-bubble-modal');
  const input = document.getElementById('butterfly-bubble-modal-input');
  const statusEl = document.getElementById('butterfly-bubble-modal-status');
  const kickerEl = document.getElementById('butterfly-bubble-modal-kicker');
  const headingEl = document.getElementById('butterfly-bubble-modal-heading');
  const delBtn = document.getElementById('btn-delete-butterfly-bubble');
  if (!modal || !input) return;

  activeBubbleEditorMode = mode === 'shelf-quote' ? 'shelf-quote' : 'main';
  const isShelfQuote = activeBubbleEditorMode === 'shelf-quote';

  if (kickerEl) {
    kickerEl.textContent = isShelfQuote ? '✦ BOOKSHELF QUOTE' : '✦ BUTTERFLY BUBBLE';
  }
  if (headingEl) {
    headingEl.textContent = isShelfQuote ? 'Edit Bookshelf Quote' : 'Edit Butterfly Bubble';
  }
  if (delBtn) {
    delBtn.hidden = false;
    delBtn.classList.remove('hidden');
  }

  input.required = false;
  input.maxLength = isShelfQuote ? 140 : 80;
  if (isShelfQuote) {
    input.placeholder = 'Short line below the bookshelf (blank = hide)';
    input.value = (siteConfig && typeof siteConfig.shelfQuoteText === 'string')
      ? siteConfig.shelfQuoteText
      : '';
  } else {
    input.placeholder = 'Unified butterfly bubble text (blank = hide)';
    input.value = (siteConfig && typeof siteConfig.butterflyBubbleText === 'string')
      ? siteConfig.butterflyBubbleText
      : '';
  }

  if (statusEl) statusEl.textContent = '';
  if (modal.classList.contains('hidden') && typeof pushOverlayHistoryMarker === 'function') {
    pushOverlayHistoryMarker('bubble-editor');
  }
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  setTimeout(() => {
    input.focus();
    input.select();
  }, 60);
}

function closeButterflyBubbleEditor(fromPopstate = false) {
  const modal = document.getElementById('butterfly-bubble-modal');
  if (!modal || modal.classList.contains('hidden')) {
    if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('bubble-editor');
    return;
  }
  if (fromPopstate) {
    if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('bubble-editor');
  } else if (typeof popOverlayHistoryMarker === 'function') {
    popOverlayHistoryMarker('bubble-editor');
  }
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

async function handleDeleteBackTopBubbleFromModal() {
  if (!isAuthorAuthenticated) return;
  const statusEl = document.getElementById('butterfly-bubble-modal-status');
  const delBtn = document.getElementById('btn-delete-butterfly-bubble');
  if (delBtn) {
    delBtn.disabled = true;
    delBtn.textContent = 'DELETING...';
  }
  if (statusEl) {
    statusEl.textContent = 'Removing bubble & syncing to Cloudflare R2...';
    statusEl.className = 'font-mono-code text-[11px] text-[#e4d4a7] min-h-[16px]';
  }

  const payload = activeBubbleEditorMode === 'shelf-quote'
    ? { shelfQuoteText: '' }
    : { butterflyBubbleText: '' };

  const res = await saveSiteConfigToR2(payload);
  if (delBtn) {
    delBtn.disabled = false;
    delBtn.textContent = 'DELETE';
  }

  if (res.ok) {
    if (statusEl) {
      statusEl.textContent = '✓ Bubble deleted and synced to Cloudflare R2';
      statusEl.className = 'font-mono-code text-[11px] text-emerald-400 min-h-[16px]';
    }
    if (currentView === 'chapter' && activeBookId === 'profile') {
      renderChapterContent('profile');
    }
    setTimeout(() => closeButterflyBubbleEditor(), 600);
  } else if (statusEl) {
    statusEl.textContent = 'Deleted locally (deploy updated worker.js to sync cloud).';
    statusEl.className = 'font-mono-code text-[11px] text-amber-300 min-h-[16px]';
  }
}

async function handleButterflyBubbleModalSubmit(event) {
  event.preventDefault();
  if (!isAuthorAuthenticated) return;
  const input = document.getElementById('butterfly-bubble-modal-input');
  const statusEl = document.getElementById('butterfly-bubble-modal-status');
  const saveBtn = document.getElementById('btn-save-butterfly-bubble');
  if (!input || !saveBtn) return;

  const isShelfQuote = activeBubbleEditorMode === 'shelf-quote';
  const rawTrimmed = input.value.trim().slice(0, isShelfQuote ? 140 : 80);
  const payload = isShelfQuote
    ? { shelfQuoteText: rawTrimmed }
    : { butterflyBubbleText: rawTrimmed };

  saveBtn.disabled = true;
  saveBtn.textContent = 'SAVING...';
  if (statusEl) {
    statusEl.textContent = 'Saving to Cloudflare R2...';
    statusEl.className = 'font-mono-code text-[11px] text-[#e4d4a7] min-h-[16px]';
  }

  const res = await saveSiteConfigToR2(payload);
  saveBtn.disabled = false;
  saveBtn.textContent = 'SAVE BUBBLE ↵';

  if (res.ok) {
    if (statusEl) {
      statusEl.textContent = !rawTrimmed
        ? '✓ Bubble hidden and synced to Cloudflare R2'
        : '✓ Updated and synced to Cloudflare R2';
      statusEl.className = 'font-mono-code text-[11px] text-emerald-400 min-h-[16px]';
    }
    if (currentView === 'chapter' && activeBookId === 'profile') {
      renderChapterContent('profile');
    }
    setTimeout(() => closeButterflyBubbleEditor(), 650);
  } else {
    if (statusEl) {
      statusEl.textContent = 'Saved locally (deploy updated worker.js to sync cloud).';
      statusEl.className = 'font-mono-code text-[11px] text-amber-300 min-h-[16px]';
    }
  }
}

/* ========================================================================
   MOMENTS & ART EXCLUSIVE BACK-TO-TOP WIDGET CONTROLLER
   ======================================================================== */
function syncBackToTopVisibility() {
  const widget = document.getElementById('back-to-top-widget');
  if (!widget) return;

  const isEligiblePage = currentView === 'chapter' && activeBookId === 'moment';
  const isOverlayBlocking =
    (typeof isMentorsGalleryOpen !== 'undefined' && isMentorsGalleryOpen) ||
    (typeof wsGraphOpen !== 'undefined' && wsGraphOpen);
  const scrolledEnough = window.scrollY > 260;

  const shouldShow = isEligiblePage && scrolledEnough && !isOverlayBlocking;

  if (!isEligiblePage) {
    document.body.classList.remove('has-backtop-visible');
    widget.classList.remove('is-visible');
    widget.classList.add('hidden');
    widget.setAttribute('aria-hidden', 'true');
    return;
  }

  document.body.classList.toggle('has-backtop-visible', shouldShow);
  widget.classList.remove('hidden');
  widget.setAttribute('aria-hidden', shouldShow ? 'false' : 'true');
  requestAnimationFrame(() => {
    widget.classList.toggle('is-visible', shouldShow);
  });
}

function handleBackToTopClick() {
  const btn = document.getElementById('backtop-trigger-btn');
  if (btn) {
    btn.classList.add('is-lifting');
    setTimeout(() => btn.classList.remove('is-lifting'), 460);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function createBreezeButterflySvgMarkup(uid) {
  return `
    <div class="butterfly-3d-stage">
      <div class="butterfly-wing-pane wing-left">
        <svg viewBox="0 0 50 100" class="w-full h-full overflow-visible">
          <defs>
            <linearGradient id="bzWingUL_${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#fffdf4" stop-opacity="0.96" />
              <stop offset="55%" stop-color="#e4d4a7" stop-opacity="0.88" />
              <stop offset="100%" stop-color="#c3a464" stop-opacity="0.9" />
            </linearGradient>
            <linearGradient id="bzWingLL_${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#f6ebd0" stop-opacity="0.9" />
              <stop offset="100%" stop-color="#a88b4f" stop-opacity="0.85" />
            </linearGradient>
          </defs>
          <path d="M48.5 47 C33 17, 6 15, 10 42 C13 55, 33 56, 48.5 52 Z" fill="url(#bzWingUL_${uid})" stroke="#fffdf7" stroke-width="0.7"/>
          <path d="M48.5 52 C33 56, 16 68, 24 82 C31 91, 44 76, 48.5 58 Z" fill="url(#bzWingLL_${uid})" stroke="#fffdf7" stroke-width="0.6"/>
        </svg>
      </div>
      <div class="butterfly-wing-pane wing-right">
        <svg viewBox="50 0 50 100" class="w-full h-full overflow-visible">
          <defs>
            <linearGradient id="bzWingUR_${uid}" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#fffdf4" stop-opacity="0.96" />
              <stop offset="55%" stop-color="#e4d4a7" stop-opacity="0.88" />
              <stop offset="100%" stop-color="#c3a464" stop-opacity="0.9" />
            </linearGradient>
            <linearGradient id="bzWingLR_${uid}" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#f6ebd0" stop-opacity="0.9" />
              <stop offset="100%" stop-color="#a88b4f" stop-opacity="0.85" />
            </linearGradient>
          </defs>
          <path d="M51.5 47 C67 17, 94 15, 90 42 C87 55, 67 56, 51.5 52 Z" fill="url(#bzWingUR_${uid})" stroke="#fffdf7" stroke-width="0.7"/>
          <path d="M51.5 52 C67 56, 84 68, 76 82 C69 91, 56 76, 51.5 58 Z" fill="url(#bzWingLR_${uid})" stroke="#fffdf7" stroke-width="0.6"/>
        </svg>
      </div>
      <div class="butterfly-body-pane">
        <svg viewBox="0 0 100 100" class="w-full h-full overflow-visible">
          <ellipse cx="50" cy="52" rx="1.6" ry="11" fill="#3a2f1d" stroke="#e4d4a7" stroke-width="0.35" />
          <circle cx="50" cy="40" r="1.4" fill="#3a2f1d" />
        </svg>
      </div>
    </div>
  `;
}

let pageTurnCleanupTimer = null;

function spawnButterflyShimmerMote(x, y, container) {
  const stage = container || document.getElementById('breeze-transition-stage');
  if (!stage) return;
  const mote = document.createElement('div');
  mote.className = 'breeze-spark-mote';
  const size = 1.8 + Math.random() * 1.8;
  mote.style.width = `${size.toFixed(1)}px`;
  mote.style.height = `${size.toFixed(1)}px`;
  mote.style.left = `${x + (Math.random() - 0.5) * 12}px`;
  mote.style.top = `${y + (Math.random() - 0.5) * 12}px`;
  stage.appendChild(mote);
  setTimeout(() => mote.remove(), 780);
}

/**
 * Tactile 3D Book Page-Turning Cut-In Animation:
 * Renders an editorial hardcover spread where 3 layered dark-parchment pages flip
 * from right to left across a central spine crease, releasing the warm breeze and
 * scattering companion butterflies as the Profile page settles smoothly into view.
 */
function playBookPageTurnTransition(bookId, originCoords, onRevealPage) {
  const overlay = document.getElementById('book-pageturn-overlay');
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!overlay || reducedMotion) {
    if (typeof onRevealPage === 'function') onRevealPage();
    return;
  }

  if (pageTurnCleanupTimer) {
    clearTimeout(pageTurnCleanupTimer);
    pageTurnCleanupTimer = null;
  }

  const book = BOOKS_DATA.find(b => b.id === bookId) || BOOKS_DATA[0];
  const safeTitle = escapeHtmlSafely(book.title);
  const safeSub = escapeHtmlSafely(book.subtitle);

  overlay.innerHTML = `
    <div class="pageturn-book">
      <div class="pageturn-spread-left">
        <div class="w-16 h-16 rounded-full border border-[#e4d4a7]/22 flex items-center justify-center">
          <div class="w-10 h-10 rounded-full border border-[#e4d4a7]/15"></div>
        </div>
        <span class="mt-4 font-mono-code text-[9px] tracking-[0.22em] uppercase text-[#e4d4a7]/40">
          OPENING FOLIO
        </span>
      </div>

      <div class="pageturn-spread-right">
        <div class="font-mono-code text-[9px] tracking-[0.2em] uppercase text-[#e4d4a7]/45">
          RUDY'S PRESS · EDITION
        </div>
        <div class="space-y-2 my-auto">
          <p class="font-mono-code text-[9px] tracking-[0.18em] uppercase text-[#a7b08e]/70">${safeSub}</p>
          <p class="font-serif-editorial italic text-xl sm:text-2xl text-[#f3f1ec]/75">${safeTitle}</p>
        </div>
        <div class="font-mono-code text-[9px] tracking-[0.16em] uppercase text-white/25">
          STUDYENGLISHWITH.ME
        </div>
      </div>

      <div class="pageturn-spine-shadow"></div>

      <!-- 3 Staggered 3D Turning Leaves -->
      <div class="pageturn-leaf leaf-3">
        <div class="pageturn-leaf-face pageturn-leaf-front">
          <span class="font-mono-code text-[9px] tracking-[0.18em] uppercase text-[#e4d4a7]/40">PAGE 03</span>
          <div class="pageturn-folio-lines my-auto">
            <span style="width: 72%"></span>
            <span style="width: 90%"></span>
            <span style="width: 64%"></span>
            <span style="width: 82%"></span>
          </div>
          <span class="font-serif-editorial italic text-xs text-white/30">Rudy</span>
        </div>
        <div class="pageturn-leaf-face pageturn-leaf-back"></div>
      </div>

      <div class="pageturn-leaf leaf-2">
        <div class="pageturn-leaf-face pageturn-leaf-front">
          <span class="font-mono-code text-[9px] tracking-[0.18em] uppercase text-[#e4d4a7]/35">PAGE 02</span>
          <div class="pageturn-folio-lines my-auto">
            <span style="width: 85%"></span>
            <span style="width: 68%"></span>
            <span style="width: 78%"></span>
          </div>
          <span class="font-mono-code text-[9px] text-white/20">01 / 04</span>
        </div>
        <div class="pageturn-leaf-face pageturn-leaf-back"></div>
      </div>

      <div class="pageturn-leaf leaf-1">
        <div class="pageturn-leaf-face pageturn-leaf-front">
          <span class="font-mono-code text-[9px] tracking-[0.18em] uppercase text-[#e4d4a7]/50">EX LIBRIS</span>
          <div class="my-auto space-y-1.5">
            <p class="font-serif-editorial text-lg sm:text-xl text-[#f3f1ec]/75">${safeTitle}</p>
            <p class="font-mono-code text-[9px] tracking-[0.16em] uppercase text-white/35">Stay hungry, stay foolish</p>
          </div>
          <span class="font-mono-code text-[9px] text-[#e4d4a7]/35">VOL. 01</span>
        </div>
        <div class="pageturn-leaf-face pageturn-leaf-back"></div>
      </div>
    </div>
  `;

  overlay.classList.remove('hidden', 'is-exiting', 'is-active');
  void overlay.offsetWidth;
  overlay.classList.add('is-active');

  // Sweep warm breeze & release companion butterflies as pages fan open
  const centerOrigin = originCoords || { x: window.innerWidth * 0.5, y: window.innerHeight * 0.48 };
  setTimeout(() => {
    playProfileBreezeCutIn(centerOrigin);
  }, 150);

  // Reveal the live Profile folio underneath as the final leaf sweeps past the spine
  setTimeout(() => {
    if (typeof onRevealPage === 'function') onRevealPage();
  }, 640);

  // Dissolve the 3D book spread seamlessly into the revealed page
  setTimeout(() => {
    overlay.classList.add('is-exiting');
  }, 820);

  pageTurnCleanupTimer = setTimeout(() => {
    overlay.classList.remove('is-active', 'is-exiting');
    overlay.classList.add('hidden');
    overlay.innerHTML = '';
    pageTurnCleanupTimer = null;
  }, 1320);
}

/**
 * Lightweight no-op cut-in (removed flying butterfly particle overhead for fast mobile & desktop loading).
 */
function playProfileBreezeCutIn() {
  const stage = document.getElementById('breeze-transition-stage');
  if (stage) {
    stage.innerHTML = '';
    stage.classList.add('hidden');
  }
}

/* ========================================================================
   BUTTERFLY FLIGHT ENGINE (GRACEFUL S-CURVES, NAV ANCHORING & CLICK TWIRL)
   ======================================================================== */
function setButterflyTransform(x, y, angleDeg = 0, scale = 1) {
  butterflyPos.x = x;
  butterflyPos.y = y;
  butterflyPos.angle = angleDeg;
  lastKnownButterflyAngle = angleDeg;
  butterflyEl.style.left = '0px';
  butterflyEl.style.top = '0px';
  butterflyEl.style.transform = `translate3d(${x - 25}px, ${y - 25}px, 0) rotate(${angleDeg}deg) scale(${scale})`;
}

function cancelButterflyAnimation() {
  if (butterflyAnimFrame) {
    cancelAnimationFrame(butterflyAnimFrame);
    butterflyAnimFrame = null;
  }
  if (butterflyChoreoWakeTimer) {
    clearTimeout(butterflyChoreoWakeTimer);
    butterflyChoreoWakeTimer = null;
  }
  isButterflyTwirling = false;
}

/**
 * Triggers the warm champagne-gold light sweep across Rudy's name in Profile.
 */
function triggerRudyNameGoldShimmer() {
  const nameEl = document.getElementById('profile-rudy-name');
  if (!nameEl) return;
  if (rudyGoldShimmerTimer) {
    clearTimeout(rudyGoldShimmerTimer);
    rudyGoldShimmerTimer = null;
  }
  nameEl.classList.remove('is-golden-sweep');
  void nameEl.offsetWidth;
  nameEl.classList.add('is-golden-sweep');
  rudyGoldShimmerTimer = setTimeout(() => {
    nameEl.classList.remove('is-golden-sweep');
  }, 1450);
}

/**
 * Detaches the butterfly from #reader-folio back to document.body (position: fixed)
 * while seamlessly preserving its exact current viewport coordinates before takeoff.
 */
function detachButterflyToViewport() {
  if (!butterflyEl) return;
  if (ribbonBubblePeekTimer) {
    clearTimeout(ribbonBubblePeekTimer);
    ribbonBubblePeekTimer = null;
  }
  if (isButterflyAnchoredInTopbar || butterflyEl.parentNode !== document.body) {
    const rect = butterflyEl.getBoundingClientRect();
    const cx = rect.width > 0 ? rect.left + rect.width * 0.5 : butterflyPos.x;
    const cy = rect.height > 0 ? rect.top + rect.height * 0.5 : butterflyPos.y;
    isButterflyAnchoredInTopbar = false;
    butterflyEl.classList.remove('is-anchored', 'is-ribbon-perched', 'is-bubble-peek', 'is-bubble-left');
    document.body.appendChild(butterflyEl);
    setButterflyTransform(cx, cy, lastKnownButterflyAngle, 1);
  } else {
    butterflyEl.classList.remove('is-ribbon-perched', 'is-bubble-peek', 'is-bubble-left');
  }
}

function getActiveChapterTabEl() {
  if (!activeBookId || !chapterTabsEl) return null;
  return chapterTabsEl.querySelector(`[data-chapter-tab="${activeBookId}"]`);
}

function getChapterCornerPerchCoords() {
  if (closeBtnEl && closeBtnEl.offsetParent !== null) {
    const rect = closeBtnEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const yOffset = activeBookId === 'work' ? 6 : 6;
      const xOffset = activeBookId === 'work' ? -10 : -4;
      return { x: rect.left + xOffset, y: rect.top + yOffset };
    }
  }
  const folioEl = document.getElementById('reader-folio');
  if (folioEl) {
    const fr = folioEl.getBoundingClientRect();
    if (fr.width > 0) {
      return { x: fr.right - 52, y: fr.top + 22 };
    }
  }
  return { x: Math.max(120, window.innerWidth - 70), y: 108 };
}

/**
 * Computes viewport coordinates where the companion butterfly rests:
 * always perches cleanly on the upper-left rim of the circular Close button.
 */
function getActiveTabPerchCoords() {
  return getChapterCornerPerchCoords();
}

/**
 * Anchors #butterfly-actor calmly onto the circular #btn-close-book button inside #reader-folio.
 * Speech bubble renders only when configured by Admin.
 */
function anchorButterflyToActiveTab(_triggerRibbonPeek = false) {
  const folioEl = document.getElementById('reader-folio');
  if (!closeBtnEl || !folioEl || !butterflyEl || closeBtnEl.offsetParent === null) return false;

  const folioRect = folioEl.getBoundingClientRect();
  const closeRect = closeBtnEl.getBoundingClientRect();
  if (!folioRect.width || !closeRect.width) return false;

  if (ribbonBubblePeekTimer) {
    clearTimeout(ribbonBubblePeekTimer);
    ribbonBubblePeekTimer = null;
  }

  const xOffset = activeBookId === 'work' ? -10 : -4;
  const yOffset = 6;
  const vpX = closeRect.left + xOffset;
  const vpY = closeRect.top + yOffset;
  const relX = vpX - folioRect.left;
  const relY = vpY - folioRect.top;
  const endDeg = -14;
  const restScale = activeBookId === 'work' ? 0.70 : 0.78;

  if (butterflyEl.parentNode !== folioEl) {
    folioEl.appendChild(butterflyEl);
  }
  isButterflyAnchoredInTopbar = true;
  butterflyEl.classList.remove('is-ribbon-perched', 'is-bubble-peek', 'is-shimmering');
  butterflyEl.classList.add('is-anchored', 'is-perched', 'can-close', 'is-bubble-left');
  butterflyEl.style.opacity = '1';
  butterflyEl.style.left = `${relX.toFixed(1)}px`;
  butterflyEl.style.top = `${relY.toFixed(1)}px`;
  butterflyEl.style.transform = `translate3d(-25px, -25px, 0) rotate(${endDeg}deg) scale(${restScale})`;
  butterflyPos.x = vpX;
  butterflyPos.y = vpY;
  butterflyPos.angle = endDeg;
  lastKnownButterflyAngle = endDeg;

  syncButterflyBubbleUi();
  const hasBubbleText = Boolean(getActiveMainButterflyBubbleText());
  butterflyBubbleEl.classList.toggle('is-visible', hasBubbleText);
  return true;
}

/**
 * Keeps compatibility helper cleanly placing the butterfly without screen-spanning flights.
 */
function flyButterflyTo(targetX, targetY, options = {}) {
  const {
    endAngle = -14,
    perchOnArrival = true,
    showCloseBubble = false,
    anchorToTabOnArrival = false,
    getTargetCoords = null,
    onComplete = null
  } = options;

  cancelButterflyAnimation();
  const curTgt = typeof getTargetCoords === 'function' ? getTargetCoords() : { x: targetX, y: targetY };

  if (anchorToTabOnArrival && currentView === 'chapter') {
    if (!anchorButterflyToActiveTab(false)) {
      setButterflyTransform(curTgt.x, curTgt.y, endAngle, 0.78);
      butterflyEl.style.opacity = '1';
      if (perchOnArrival) butterflyEl.classList.add('is-perched');
    }
  } else {
    detachButterflyToViewport();
    setButterflyTransform(curTgt.x, curTgt.y, endAngle, 0.88);
    butterflyEl.style.opacity = '1';
    butterflyEl.classList.remove('is-shimmering');
    if (perchOnArrival) butterflyEl.classList.add('is-perched');
    if (showCloseBubble && getActiveMainButterflyBubbleText()) {
      butterflyBubbleEl.classList.add('is-visible');
    } else {
      butterflyBubbleEl.classList.remove('is-visible');
    }
  }
  if (typeof onComplete === 'function') onComplete();
}

/**
 * Computes a resting coordinate on top of a specific book slot on the shelf.
 */
function getBookPerchCoords(bookId) {
  const el = document.getElementById(`book-${bookId}`);
  if (!el) return { x: window.innerWidth * 0.45, y: window.innerHeight * 0.4 };
  const rect = el.getBoundingClientRect();
  return {
    x: rect.left + rect.width * 0.55,
    y: rect.top + 38
  };
}

/**
 * Perches the butterfly calmly on the circular Close button of the active chapter.
 * Keeps legacy name `syncButterflyToCloseButton` so all modules remain 100% compatible.
 */
function syncButterflyToCloseButton() {
  if (currentView !== 'chapter') return;
  if (typeof wsIsFullscreen !== 'undefined' && wsIsFullscreen) return;
  if (typeof isMentorsGalleryOpen !== 'undefined' && isMentorsGalleryOpen) return;

  cancelButterflyAnimation();
  if (!anchorButterflyToActiveTab()) {
    const target = getActiveTabPerchCoords();
    setButterflyTransform(target.x, target.y, -14, 0.78);
    butterflyEl.style.opacity = '1';
    butterflyEl.classList.add('is-perched', 'can-close');
    syncButterflyBubbleUi();
    butterflyBubbleEl.classList.toggle('is-visible', Boolean(getActiveMainButterflyBubbleText()));
  }
}

function playButterflyGracefulTwirl() {
  syncButterflyToCloseButton();
}

function handleButterflyClick() {
  // Intentionally passive so tapping near the close button stays distraction-free
}

/* ========================================================================
   NAVIGATION INDICATORS & EDITORIAL CONTENT RENDERING
   ======================================================================== */
function getVisibleBooksData() {
  const hideWork = typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser();
  return hideWork ? BOOKS_DATA.filter(b => b.id !== 'work') : BOOKS_DATA;
}

function syncNoteLockStateUi() {
  const lockedForVisitor = typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser();
  renderNavigationIndicators();
  if (!lockedForVisitor) {
    const workSlot = document.getElementById('book-work');
    if (workSlot) {
      workSlot.classList.remove('is-book-burning', 'is-book-burned', 'is-book-burn-collapsed');
      const spine = workSlot.querySelector('.book-spine');
      if (spine) spine.style.opacity = '1';
    }
  }
  if (lockedForVisitor && currentView === 'chapter' && activeBookId === 'work') {
    switchChapterDirectly('profile');
  }
}

function renderNavigationIndicators() {
  const visibleBooks = getVisibleBooksData();
  // 1. Floating Serif Title Row above the 3D Bookshelf
  if (shelfTitlesBarEl) {
    shelfTitlesBarEl.innerHTML = visibleBooks.map((book) => {
      const isSelected = activeBookId === book.id;
      return `
        <button
          type="button"
          onclick="selectBookFromShelf('${book.id}')"
          class="font-serif-editorial italic text-lg sm:text-xl transition-all duration-300 cursor-pointer pb-1 whitespace-nowrap ${
            isSelected
              ? 'text-[#e4d4a7] scale-105'
              : 'text-white/50 hover:text-white/90'
          }"
        >
          ${book.title}
        </button>
      `;
    }).join('');
  }

  // 2. Unified Interactive Sliding Apple iOS Segmented Pill Navigation (Profile · Moments · Art [· Note])
  if (chapterTabsEl) {
    const cleanLabels = {
      profile: 'Profile',
      moment: 'Moments',
      art: 'Art',
      work: 'Note'
    };
    const existingTabs = chapterTabsEl.querySelectorAll('[data-chapter-tab]');
    const hasSameOrder = existingTabs.length === visibleBooks.length &&
      visibleBooks.every((b, i) => existingTabs[i].getAttribute('data-chapter-tab') === b.id);

    if (!hasSameOrder || !chapterTabsEl.querySelector('#ios-seg-slider')) {
      chapterTabsEl.innerHTML = `
        <span id="ios-seg-slider" class="ios-seg-slider" aria-hidden="true"></span>
        ${visibleBooks.map((book) => {
          const isSelected = activeBookId === book.id;
          const label = cleanLabels[book.id] || book.shortLabel;
          return `
            <button
              type="button"
              data-chapter-tab="${book.id}"
              onclick="handleSegmentedTabClick('${book.id}')"
              class="ios-seg-tab ${isSelected ? 'is-active' : ''}"
            >
              ${label}
            </button>
          `;
        }).join('')}
      `;
    } else {
      existingTabs.forEach((tab) => {
        const bid = tab.getAttribute('data-chapter-tab');
        tab.classList.toggle('is-active', activeBookId === bid);
        tab.classList.remove('is-drag-target');
      });
    }
    bindSegmentedNavGestures(chapterTabsEl);
    requestAnimationFrame(() => syncSegmentedNavSlider(true));
  }

  // 3. Bottom Dot Indicators inside the Dedicated Reading View
  if (folioDotsEl) {
    folioDotsEl.innerHTML = visibleBooks.map((book) => {
      const isSelected = activeBookId === book.id;
      return `
        <button
          type="button"
          onclick="switchChapterDirectly('${book.id}')"
          aria-label="Jump to ${book.title}"
          title="${book.title}"
          class="h-2 rounded-full transition-all duration-300 cursor-pointer ${
            isSelected
              ? 'w-6 bg-[#0a84ff]'
              : 'w-2 bg-white/25 hover:bg-white/55'
          }"
        ></button>
      `;
    }).join('');
  }
}

let isSegNavDragging = false;
let suppressSegNavClickUntil = 0;

function handleSegmentedTabClick(bookId) {
  if (Date.now() < suppressSegNavClickUntil) return;
  switchChapterDirectly(bookId);
}

function syncSegmentedNavSlider(animate = true, previewBookId = null) {
  const navEl = document.getElementById('chapter-tabs');
  if (!navEl) return;
  const sliderEl = document.getElementById('ios-seg-slider');
  const targetId = previewBookId || activeBookId;
  const targetBtn = targetId ? navEl.querySelector(`[data-chapter-tab="${targetId}"]`) : null;
  if (!sliderEl || !targetBtn) {
    if (sliderEl) sliderEl.style.opacity = '0';
    return;
  }
  const left = targetBtn.offsetLeft;
  const width = targetBtn.offsetWidth;
  if (!width) return;

  sliderEl.style.transition = animate
    ? 'transform 0.34s cubic-bezier(0.22, 1, 0.36, 1), width 0.34s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease'
    : 'none';
  sliderEl.style.width = `${width}px`;
  sliderEl.style.transform = `translate3d(${left}px, 0, 0)`;
  sliderEl.style.opacity = '1';
}

function bindSegmentedNavGestures(tabsEl) {
  if (!tabsEl || tabsEl.dataset.segBound === '1') return;
  tabsEl.dataset.segBound = '1';

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (!isSegNavDragging && currentView === 'chapter') {
        syncSegmentedNavSlider(false);
      }
    });
    ro.observe(tabsEl);
  }
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (!isSegNavDragging && currentView === 'chapter') {
        syncSegmentedNavSlider(false);
      }
    }).catch(() => {});
  }
  window.addEventListener('load', () => {
    if (!isSegNavDragging && currentView === 'chapter') {
      syncSegmentedNavSlider(false);
    }
  });

  tabsEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const sliderEl = document.getElementById('ios-seg-slider');
    const buttons = Array.from(tabsEl.querySelectorAll('[data-chapter-tab]'));
    if (!sliderEl || buttons.length === 0) return;

    const startX = e.clientX;
    let moved = false;
    let hoveredBookId = activeBookId;

    const initialBtn = e.target && e.target.closest ? e.target.closest('[data-chapter-tab]') : null;
    if (initialBtn) {
      hoveredBookId = initialBtn.getAttribute('data-chapter-tab') || activeBookId;
    }

    const computeTabAtClientX = (clientX) => {
      const rect = tabsEl.getBoundingClientRect();
      const relX = clientX - rect.left + tabsEl.scrollLeft;
      let bestBtn = buttons[0];
      let bestDist = Infinity;
      for (const btn of buttons) {
        const cx = btn.offsetLeft + btn.offsetWidth / 2;
        const d = Math.abs(relX - cx);
        if (d < bestDist) {
          bestDist = d;
          bestBtn = btn;
        }
      }
      return { bestBtn, relX };
    };

    const onMove = (ev) => {
      const dx = Math.abs(ev.clientX - startX);
      if (dx > 4) {
        moved = true;
        isSegNavDragging = true;
        tabsEl.classList.add('is-dragging');
      }
      if (!moved) return;

      const { bestBtn, relX } = computeTabAtClientX(ev.clientX);
      hoveredBookId = bestBtn ? (bestBtn.getAttribute('data-chapter-tab') || activeBookId) : activeBookId;

      buttons.forEach(btn => btn.classList.toggle('is-drag-target', btn === bestBtn));

      const minX = 4;
      const w = bestBtn ? bestBtn.offsetWidth : sliderEl.offsetWidth || 72;
      const maxX = Math.max(minX, tabsEl.scrollWidth - w - 4);
      const freeLeft = Math.max(minX, Math.min(maxX, relX - w / 2));

      sliderEl.style.transition = 'none';
      sliderEl.style.width = `${w}px`;
      sliderEl.style.transform = `translate3d(${freeLeft}px, 0, 0)`;
      sliderEl.style.opacity = '1';
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      tabsEl.classList.remove('is-dragging');
      isSegNavDragging = false;
      buttons.forEach(btn => btn.classList.remove('is-drag-target'));
    };

    const onUp = (ev) => {
      const wasDrag = moved;
      const { bestBtn } = computeTabAtClientX(ev.clientX);
      const releaseId = bestBtn ? bestBtn.getAttribute('data-chapter-tab') : hoveredBookId;
      cleanup();

      if (wasDrag) {
        suppressSegNavClickUntil = Date.now() + 260;
        if (releaseId && releaseId !== activeBookId) {
          switchChapterDirectly(releaseId);
        } else {
          syncSegmentedNavSlider(true);
        }
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
}

function renderChapterContent(bookId) {
  const book = BOOKS_DATA.find(b => b.id === bookId);
  if (!book || !readerContentEl) return;

  if (bookId !== 'profile' && typeof stopProfileBioTypewriter === 'function') {
    stopProfileBioTypewriter();
  }
  if (bookId !== 'work' && typeof cleanupWorkStudyGraph === 'function') {
    cleanupWorkStudyGraph();
  }
  if (bookId !== 'art' && typeof artReviewModalTrackId !== 'undefined' && artReviewModalTrackId && typeof closeArtReviewModal === 'function') {
    closeArtReviewModal();
  }

  applyWorkWideLayout(bookId === 'work' && typeof wsViewSurface !== 'undefined' && wsViewSurface === 'obsidian');
  document.body.classList.toggle('is-profile-view', bookId === 'profile');
  document.body.classList.toggle('is-art-stage-view', bookId === 'art');

  if (bookId === 'profile' && typeof fetchProfileHeatmapMomentsIndex === 'function' && typeof hasStartedHeatmapIndexFetch !== 'undefined' && !hasStartedHeatmapIndexFetch) {
    fetchProfileHeatmapMomentsIndex();
  }
  if (bookId === 'moment') {
    if (typeof hasStartedMomentsFetch !== 'undefined' && !hasStartedMomentsFetch && typeof fetchLiveMoments === 'function') {
      fetchLiveMoments();
    }
    if (typeof wsHasFetchedCloudVault !== 'undefined' && !wsHasFetchedCloudVault && typeof wsFetchVaultFromR2 === 'function') {
      wsFetchVaultFromR2();
    }
  }
  if (bookId === 'art' && typeof hasFetchedArtCatalog !== 'undefined' && !hasFetchedArtCatalog && typeof fetchArtVinylCatalog === 'function') {
    fetchArtVinylCatalog();
  }
  if (bookId === 'work' && typeof wsHasFetchedCloudVault !== 'undefined' && !wsHasFetchedCloudVault && typeof wsFetchVaultFromR2 === 'function') {
    wsFetchVaultFromR2();
  }

  const bodyHtml = typeof book.getHtml === 'function' ? book.getHtml() : book.html;
  const folioEl = document.getElementById('reader-folio');
  if (folioEl && bookId !== 'art') {
    folioEl.classList.remove('is-art-playing-aura');
  }

  const isBookSwitch = bookId !== lastRenderedChapterBookId;
  lastRenderedChapterBookId = bookId;

  readerContentEl.classList.remove('folio-fade-in');
  if (isBookSwitch) {
    void readerContentEl.offsetWidth;
    readerContentEl.classList.add('folio-fade-in');
  }

  readerContentEl.innerHTML = `
    <div class="folio-body-wrap">
      ${bodyHtml}
    </div>
  `;

  if (bookId === 'profile' && typeof initProfileAfterRender === 'function') {
    initProfileAfterRender({ animateBio: isBookSwitch });
  }
  if (bookId === 'work' && typeof initWorkStudyWorkspace === 'function') {
    initWorkStudyWorkspace();
  }
  if (bookId === 'moment' && typeof restoreMomentTransientPreviews === 'function') {
    restoreMomentTransientPreviews();
  }
  requestAnimationFrame(() => {
    document.querySelectorAll('img.fade-media-img').forEach((img) => {
      if (img.complete) img.classList.add('is-img-loaded');
    });
  });

  if (typeof syncTopVinylDockForRoute === 'function') syncTopVinylDockForRoute();
  if (bookId === 'art' && typeof syncArtShelfPlayingState === 'function') {
    syncArtShelfPlayingState();
  }
  if (bookId === 'art' && typeof initArtStageInteractions === 'function') {
    initArtStageInteractions();
  }
  syncFolioDockRail();
  syncBackToTopVisibility();
  syncMobileWheelScreenLock();
}

/* ========================================================================
   MACBOOK DOCK SIDEBAR FOR MOMENTS & ART (MAGNIFY + HOLD-SLIDE-JUMP)
   ======================================================================== */
let dockHighlightTimer = null;
let dockScrollOffsetY = 0;
let dockScrollRafId = null;
let dockScrollListenersBound = false;
let lastDockJumpAt = 0;

function getFolioDockItemsForChapter(bookId) {
  const maxItems = 60;

  if (bookId === 'moment' && typeof getAllMomentsPosts === 'function') {
    const all = getAllMomentsPosts();
    const activeTagLower = typeof activeMomentTagFilter === 'string' && activeMomentTagFilter !== 'ALL'
      ? activeMomentTagFilter.toLowerCase()
      : '';
    const filtered = all.filter((p) => {
      if (typeof activeMomentPendingOnly !== 'undefined' && activeMomentPendingOnly) {
        if (typeof getPendingCommentCountForPost === 'function' && getPendingCommentCountForPost(p) <= 0) {
          return false;
        }
      }
      if (!activeTagLower) return true;
      const tokens = typeof parseMomentTags === 'function' ? parseMomentTags(p.tag) : [];
      return tokens.some(t => t.toLowerCase() === activeTagLower);
    });
    const list = filtered.length > 0 ? filtered : all;
    return list.slice(0, maxItems).map((p, idx) => {
      const thumbUrl = Array.isArray(p.images)
        ? (p.images.find(src => typeof isVideoMediaUrl !== 'function' || !isVideoMediaUrl(src)) || '')
        : '';
      const rawText = String(p.text || '')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/==/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      const shortDate = String(p.date || '').replace(/\s*·.*$/, '').trim() || `#${idx + 1}`;
      const glyph = p.isPinned ? '★' : (shortDate.slice(-2) || String(idx + 1));
      const label = rawText ? rawText.slice(0, 20) : (p.tag || 'Moment');
      return {
        id: String(p.dbId || idx),
        kind: 'moment',
        glyph,
        title: label,
        sub: p.isPinned ? `PIN · ${shortDate}` : shortDate,
        thumbUrl,
        isPinned: Boolean(p.isPinned),
        isPlaying: false
      };
    });
  }

  if (bookId === 'art' && typeof artVinylTracks !== 'undefined' && Array.isArray(artVinylTracks)) {
    const activeMood = typeof selectedArtMood === 'string' ? selectedArtMood : 'ALL';
    const filtered = activeMood !== 'ALL'
      ? artVinylTracks.filter(t => String(t.mood || '').trim().toLowerCase() === activeMood.toLowerCase())
      : artVinylTracks;
    const list = filtered.length > 0 ? filtered : artVinylTracks;
    return list.slice(0, maxItems).map((t, idx) => {
      const num = String(idx + 1).padStart(2, '0');
      const isPlaying = typeof isVinylPlaying !== 'undefined' && isVinylPlaying && typeof extractedVinylId !== 'undefined' && extractedVinylId === t.id;
      return {
        id: String(t.id),
        kind: 'art',
        glyph: num,
        title: String(t.title || 'Untitled'),
        sub: String(t.artist || t.mood || 'Vinyl'),
        thumbUrl: t.coverUrl || '',
        isPinned: false,
        isPlaying
      };
    });
  }
  return [];
}

function scrollToArtVinylCard(trackId) {
  if (!trackId || currentView !== 'chapter' || activeBookId !== 'art') return;
  const sel = `[data-vinyl-card="${CSS.escape ? CSS.escape(String(trackId)) : String(trackId)}"]`;
  const card = document.querySelector(sel);
  if (!card) return;
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  card.classList.remove('is-moment-highlighted');
  void card.offsetWidth;
  card.classList.add('is-moment-highlighted');
  if (dockHighlightTimer) clearTimeout(dockHighlightTimer);
  dockHighlightTimer = setTimeout(() => {
    card.classList.remove('is-moment-highlighted');
  }, 2200);
}

function jumpToFolioDockTarget(kind, id) {
  if (!id) return;
  lastDockJumpAt = Date.now();
  if (kind === 'moment' && typeof focusMomentCardById === 'function') {
    focusMomentCardById(id);
  } else if (kind === 'art') {
    scrollToArtVinylCard(id);
  }
}

function applyFolioDockTrackOffset(offsetY, instant = false) {
  const rail = document.getElementById('folio-dock-rail');
  if (!rail) return;
  const viewport = rail.querySelector('.folio-dock-viewport');
  const track = rail.querySelector('.folio-dock-track');
  if (!viewport || !track) return;
  const maxOffset = Math.max(0, track.scrollHeight - viewport.clientHeight);
  dockScrollOffsetY = Math.max(0, Math.min(maxOffset, Number(offsetY) || 0));
  if (instant) {
    track.style.transition = 'none';
  } else {
    track.style.transition = '';
  }
  track.style.top = `${-Math.round(dockScrollOffsetY)}px`;
  if (instant) {
    void track.offsetHeight;
    track.style.transition = '';
  }
}

function syncFolioDockScrollPosition(instant = false) {
  const rail = document.getElementById('folio-dock-rail');
  if (!rail || rail.classList.contains('hidden')) return;
  if (currentView !== 'chapter' || (activeBookId !== 'moment' && activeBookId !== 'art')) return;

  const viewport = rail.querySelector('.folio-dock-viewport');
  const track = rail.querySelector('.folio-dock-track');
  const dockButtons = Array.from(rail.querySelectorAll('.folio-dock-item'));
  if (!viewport || !track || dockButtons.length === 0) return;

  const cardSelector = activeBookId === 'moment' ? '#reader-content [data-moment-id]' : '#reader-content [data-vinyl-card]';
  const idAttr = activeBookId === 'moment' ? 'data-moment-id' : 'data-vinyl-card';
  const cards = Array.from(document.querySelectorAll(cardSelector));

  let activeId = '';
  if (cards.length > 0) {
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const docHeight = document.documentElement ? document.documentElement.scrollHeight : 0;
    const atTop = scrollY <= 36;
    const atBottom = docHeight > 0 && (scrollY + window.innerHeight >= docHeight - 28);

    if (atTop) {
      activeId = cards[0].getAttribute(idAttr) || '';
    } else if (atBottom) {
      activeId = cards[cards.length - 1].getAttribute(idAttr) || '';
    } else {
      const focalY = window.innerHeight * 0.34;
      let bestCard = cards[0];
      let bestScore = Infinity;
      for (const card of cards) {
        const rect = card.getBoundingClientRect();
        if (rect.top <= focalY && rect.bottom >= focalY) {
          bestCard = card;
          bestScore = -1;
          break;
        }
        const center = (rect.top + rect.bottom) / 2;
        const dist = Math.abs(center - focalY);
        if (dist < bestScore) {
          bestScore = dist;
          bestCard = card;
        }
      }
      activeId = (bestCard && bestCard.getAttribute(idAttr)) || '';
    }
  }

  let activeBtn = null;
  for (const btn of dockButtons) {
    const isMatch = Boolean(activeId && btn.getAttribute('data-dock-id') === activeId);
    btn.classList.toggle('is-dock-current', isMatch);
    if (isMatch) activeBtn = btn;
  }
  if (!activeBtn) {
    activeBtn = dockButtons[0];
    if (activeBtn) activeBtn.classList.add('is-dock-current');
  }

  const peekBar = rail.querySelector('.folio-dock-peek-bar');
  if (peekBar) {
    const activeIdx = Math.max(0, dockButtons.indexOf(activeBtn));
    const progress = dockButtons.length <= 1 ? 0 : activeIdx / (dockButtons.length - 1);
    peekBar.style.setProperty('--peek-progress', progress.toFixed(4));
  }

  const maxOffset = Math.max(0, track.scrollHeight - viewport.clientHeight);
  if (maxOffset <= 0) {
    applyFolioDockTrackOffset(0, instant);
    return;
  }

  // Also respect proportional scroll when cards extend past visible items
  let targetOffset = activeBtn
    ? activeBtn.offsetTop + activeBtn.offsetHeight / 2 - viewport.clientHeight / 2
    : 0;

  // If user scrolled past all rendered dock cards (e.g. Moments pagination), blend gently toward bottom
  const lastBtn = dockButtons[dockButtons.length - 1];
  if (activeBtn === lastBtn && cards.length > 0) {
    const lastRect = cards[cards.length - 1].getBoundingClientRect();
    if (lastRect.bottom < window.innerHeight * 0.9) {
      targetOffset = maxOffset;
    }
  }
  applyFolioDockTrackOffset(targetOffset, instant);
}

function bindFolioDockWindowScroll() {
  if (dockScrollListenersBound) return;
  dockScrollListenersBound = true;
  const scheduleSync = () => {
    const rail = document.getElementById('folio-dock-rail');
    if (
      rail &&
      rail.classList.contains('is-dock-expanded') &&
      !rail.classList.contains('is-scrubbing') &&
      Date.now() - lastDockJumpAt > 700
    ) {
      let isHovered = false;
      try { isHovered = rail.matches(':hover'); } catch (e) {}
      if (!isHovered && typeof rail._collapseDockFromOutside === 'function') {
        rail._collapseDockFromOutside();
      }
    }
    if (dockScrollRafId) return;
    dockScrollRafId = requestAnimationFrame(() => {
      dockScrollRafId = null;
      syncFolioDockScrollPosition(false);
    });
  };
  window.addEventListener('scroll', scheduleSync, { passive: true });
  window.addEventListener('resize', scheduleSync, { passive: true });
}

function syncFolioDockRail() {
  const rail = document.getElementById('folio-dock-rail');
  if (!rail) return;

  const isMomentPhotoWall = activeBookId === 'moment' && typeof momentViewMode !== 'undefined' && momentViewMode === 'photos';
  const isMomentDetail = activeBookId === 'moment' && typeof activeMomentDetailId !== 'undefined' && Boolean(activeMomentDetailId);
  const isTargetChapter = currentView === 'chapter' && activeBookId === 'moment' && !isMomentPhotoWall && !isMomentDetail;
  const items = isTargetChapter ? getFolioDockItemsForChapter(activeBookId) : [];

  if (!isTargetChapter || items.length === 0) {
    rail.classList.add('hidden');
    rail.classList.remove('is-dock-expanded', 'is-scrubbing');
    rail.innerHTML = '';
    dockScrollOffsetY = 0;
    document.body.classList.remove('has-folio-dock');
    return;
  }

  const itemsHtml = items.map((item, idx) => {
    const safeId = escapeHtmlSafely(item.id);
    const safeTitle = escapeHtmlSafely(item.title);
    const safeSub = escapeHtmlSafely(item.sub);
    const thumbHtml = item.thumbUrl
      ? `<img src="${escapeHtmlSafely(item.thumbUrl)}" alt="" loading="lazy" class="dock-item-img" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';" /><span class="dock-item-glyph" style="display:none">${escapeHtmlSafely(item.glyph)}</span>`
      : `<span class="dock-item-glyph">${escapeHtmlSafely(item.glyph)}</span>`;

    return `
      <button
        type="button"
        data-dock-kind="${item.kind}"
        data-dock-id="${safeId}"
        data-dock-index="${idx}"
        aria-label="${safeTitle}"
        class="folio-dock-item ${item.isPlaying ? 'is-dock-playing' : ''} ${item.isPinned ? 'is-dock-pinned' : ''}"
      >
        <span class="dock-item-thumb">
          ${thumbHtml}
        </span>
        <span class="dock-item-tooltip">
          <span class="dock-tip-title">${safeTitle}</span>
          <span class="dock-tip-sub">${safeSub}</span>
        </span>
      </button>
    `;
  }).join('');

  rail.innerHTML = `
    <button type="button" class="folio-dock-peek" aria-label="Show Quick Jump Dock">
      <span class="folio-dock-peek-bar">
        <span class="folio-dock-peek-dot"></span>
      </span>
    </button>
    <div class="folio-dock-tray">
      <div class="folio-dock-viewport">
        <div class="folio-dock-track">${itemsHtml}</div>
      </div>
    </div>
  `;

  rail.classList.remove('hidden');
  document.body.classList.add('has-folio-dock');
  bindFolioDockGestures(rail);
  bindFolioDockWindowScroll();
  requestAnimationFrame(() => syncFolioDockScrollPosition(true));
}

function bindFolioDockGestures(rail) {
  if (!rail || rail.dataset.dockBound === '1') return;
  rail.dataset.dockBound = '1';

  let resetTimer = null;
  let collapseTimer = null;
  let touchIdleTimer = null;
  let suppressDockClickUntil = 0;

  const resetMagnification = () => {
    rail.querySelectorAll('.folio-dock-item').forEach((item) => {
      item.style.transform = '';
      item.style.zIndex = '';
      item.classList.remove('is-dock-focused');
    });
    rail.classList.remove('is-scrubbing');
  };

  const clearDockTimers = () => {
    if (collapseTimer) {
      clearTimeout(collapseTimer);
      collapseTimer = null;
    }
    if (touchIdleTimer) {
      clearTimeout(touchIdleTimer);
      touchIdleTimer = null;
    }
  };

  const expandDock = () => {
    clearDockTimers();
    rail.classList.add('is-dock-expanded');
  };

  const collapseDock = (delayMs = 0) => {
    clearDockTimers();
    if (delayMs > 0) {
      collapseTimer = setTimeout(() => {
        collapseTimer = null;
        if (rail.classList.contains('is-scrubbing')) return;
        resetMagnification();
        rail.classList.remove('is-dock-expanded');
      }, delayMs);
    } else {
      resetMagnification();
      rail.classList.remove('is-dock-expanded');
    }
  };

  const scheduleTouchIdleCollapse = () => {
    if (touchIdleTimer) clearTimeout(touchIdleTimer);
    touchIdleTimer = setTimeout(() => {
      touchIdleTimer = null;
      if (rail.classList.contains('is-scrubbing')) return;
      collapseDock(0);
    }, 4500);
  };

  rail._collapseDockFromOutside = () => collapseDock(0);

  const applyMagnificationAtY = (clientY) => {
    const viewport = rail.querySelector('.folio-dock-viewport');
    const vpRect = viewport ? viewport.getBoundingClientRect() : rail.getBoundingClientRect();
    const items = Array.from(rail.querySelectorAll('.folio-dock-item'));
    if (items.length === 0) return null;

    let closestItem = null;
    let closestDist = Infinity;

    for (const item of items) {
      const rect = item.getBoundingClientRect();
      const cy = rect.top + rect.height / 2;
      if (cy < vpRect.top - 12 || cy > vpRect.bottom + 12) {
        item.style.transform = '';
        item.style.zIndex = '';
        continue;
      }
      const d = Math.abs(clientY - cy);
      if (d < closestDist) {
        closestDist = d;
        closestItem = item;
      }
      const distNorm = Math.min(1, d / 92);
      const boost = Math.pow(Math.cos(distNorm * Math.PI * 0.5), 1.35);
      const scale = 1 + 0.78 * boost;
      const shiftX = -15 * boost;
      const pushY = d < 3 ? 0 : (cy < clientY ? -1 : 1) * (8 * Math.sin(distNorm * Math.PI));
      item.style.transform = `translate3d(${shiftX.toFixed(1)}px, ${pushY.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      item.style.zIndex = String(Math.round(10 + boost * 30));
    }

    items.forEach(item => item.classList.toggle('is-dock-focused', item === closestItem));
    return closestItem;
  };

  rail.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    expandDock();
  });

  rail.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (rail.classList.contains('is-scrubbing')) return;
    resetMagnification();
    collapseDock(260);
  });

  rail.addEventListener('wheel', (e) => {
    const viewport = rail.querySelector('.folio-dock-viewport');
    const track = rail.querySelector('.folio-dock-track');
    if (!viewport || !track) return;
    expandDock();
    if (track.scrollHeight <= viewport.clientHeight) return;
    e.preventDefault();
    applyFolioDockTrackOffset(dockScrollOffsetY + e.deltaY * 0.7, true);
    applyMagnificationAtY(e.clientY);
  }, { passive: false });

  rail.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || rail.classList.contains('is-scrubbing')) return;
    if (resetTimer) {
      clearTimeout(resetTimer);
      resetTimer = null;
    }
    expandDock();
    const onTray = e.target && e.target.closest && e.target.closest('.folio-dock-tray');
    if (onTray || rail.classList.contains('is-dock-expanded')) {
      applyMagnificationAtY(e.clientY);
    }
  });

  rail.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (resetTimer) {
      clearTimeout(resetTimer);
      resetTimer = null;
    }
    const isPeekHit = Boolean(e.target && e.target.closest && e.target.closest('.folio-dock-peek'));
    const pointerType = e.pointerType;

    if (isPeekHit) {
      expandDock();
      const startX = e.clientX;
      const startY = e.clientY;
      let didDragScrub = false;
      let activeTarget = null;

      const onMove = (ev) => {
        if (!didDragScrub && (Math.abs(ev.clientY - startY) > 10 || (startX - ev.clientX) > 10)) {
          didDragScrub = true;
          rail.classList.add('is-scrubbing');
        }
        if (didDragScrub) {
          activeTarget = applyMagnificationAtY(ev.clientY);
        }
      };

      const finishPeek = (ev, shouldJump) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);

        if (didDragScrub) {
          const finalTarget = (ev && typeof ev.clientY === 'number')
            ? applyMagnificationAtY(ev.clientY)
            : activeTarget;
          if (shouldJump && finalTarget) {
            const kind = finalTarget.getAttribute('data-dock-kind');
            const id = finalTarget.getAttribute('data-dock-id');
            suppressDockClickUntil = Date.now() + 260;
            jumpToFolioDockTarget(kind, id);
          }
          resetTimer = setTimeout(() => {
            resetMagnification();
          }, 220);
          collapseDock(360);
        } else {
          suppressDockClickUntil = Date.now() + 260;
          expandDock();
          scheduleTouchIdleCollapse();
        }
      };

      const onUp = (ev) => finishPeek(ev, true);
      const onCancel = () => finishPeek(null, false);

      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      return;
    }

    expandDock();
    rail.classList.add('is-scrubbing');
    let activeTarget = applyMagnificationAtY(e.clientY);

    const onMove = (ev) => {
      activeTarget = applyMagnificationAtY(ev.clientY);
    };

    const finishScrub = (ev, shouldJump) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);

      const finalTarget = (ev && typeof ev.clientY === 'number')
        ? applyMagnificationAtY(ev.clientY)
        : activeTarget;

      if (shouldJump && finalTarget) {
        const kind = finalTarget.getAttribute('data-dock-kind');
        const id = finalTarget.getAttribute('data-dock-id');
        suppressDockClickUntil = Date.now() + 260;
        jumpToFolioDockTarget(kind, id);
      }

      resetTimer = setTimeout(() => {
        resetMagnification();
      }, 220);

      if (pointerType !== 'mouse') {
        collapseDock(360);
      }
    };

    const onUp = (ev) => finishScrub(ev, true);
    const onCancel = () => finishScrub(null, false);

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  });

  rail.addEventListener('click', (e) => {
    if (Date.now() < suppressDockClickUntil) return;
    if (e.target && e.target.closest && e.target.closest('.folio-dock-peek')) {
      expandDock();
      scheduleTouchIdleCollapse();
      return;
    }
    const item = e.target && e.target.closest ? e.target.closest('.folio-dock-item') : null;
    if (!item) return;
    jumpToFolioDockTarget(item.getAttribute('data-dock-kind'), item.getAttribute('data-dock-id'));
  });

  document.addEventListener('pointerdown', (e) => {
    if (!rail.classList.contains('is-dock-expanded')) return;
    if (rail.contains(e.target)) return;
    collapseDock(0);
  });
}

/* ========================================================================
   3D BOOK OPENING & STAGE SWITCHING (BOOKSHELF <-> CHAPTER PAGE)
   ======================================================================== */
function clearAllOpenBooks() {
  document.querySelectorAll('.book-slot').forEach(slot => {
    slot.classList.remove('is-open');
  });
}

/**
 * Unfolds the chosen book naturally on the 3D bookshelf, then enters
 * its dedicated full reading page quickly without jarring cut-in effects.
 */
/* ========================================================================
   LOCKED NOTE BOOK 4 ('Y') HIDDEN EASTER EGG: PER-PIXEL FBM FLAME BURN
   (Zero text hints on the book spine; remaining R·U·D smoothly center!)
   ======================================================================== */
let bookBurnRafId = null;
let bookBurnActive = false;

function burnHash2D(ix, iy, seed) {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function burnValueNoise(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = burnHash2D(ix, iy, seed);
  const b = burnHash2D(ix + 1, iy, seed);
  const c = burnHash2D(ix, iy + 1, seed);
  const d = burnHash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function burnFbm(x, y, seed) {
  let v = 0;
  let amp = 0.52;
  let freq = 1;
  for (let i = 0; i < 3; i++) {
    v += amp * burnValueNoise(x * freq, y * freq, seed + i * 19.3);
    freq *= 2.08;
    amp *= 0.48;
  }
  return v;
}

function playBookBurnCrackleAudio() {
  try {
    const ctx = typeof ensureSharedWheelAudioContext === 'function' ? ensureSharedWheelAudioContext() : null;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const dur = 3.2;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let draft = 0;
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      const white = Math.random() * 2 - 1;
      draft = (draft + 0.025 * white) / 1.025;
      const prob = t < 2.25 ? 0.0014 : 0.0004;
      const snap = Math.random() < prob ? (Math.random() > 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.55) : 0;
      d[i] = draft * 1.45 + snap;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620, now);
    bp.frequency.linearRampToValueAtTime(1100, now + 0.6);
    bp.frequency.exponentialRampToValueAtTime(360, now + dur);
    bp.Q.setValueAtTime(0.75, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.15, now + 0.2);
    g.gain.setValueAtTime(0.12, now + 1.9);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now);
  } catch (_e) {}
}

function buildBook4BurnTexture(bw, bh) {
  const texW = Math.max(48, Math.round(bw * 1.4));
  const texH = Math.max(160, Math.round(bh * 1.4));
  const off = document.createElement('canvas');
  off.width = texW;
  off.height = texH;
  const octx = off.getContext('2d');

  octx.fillStyle = '#215273';
  octx.fillRect(0, 0, texW, texH);

  const lg = octx.createLinearGradient(0, 0, texW, 0);
  lg.addColorStop(0.0, 'rgba(255,255,255,0.22)');
  lg.addColorStop(0.14, 'rgba(255,255,255,0.06)');
  lg.addColorStop(0.55, 'rgba(0,0,0,0.04)');
  lg.addColorStop(0.92, 'rgba(0,0,0,0.28)');
  lg.addColorStop(1.0, 'rgba(0,0,0,0.48)');
  octx.fillStyle = lg;
  octx.fillRect(0, 0, texW, texH);

  octx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let x = 2; x < texW; x += 4) octx.fillRect(x, 0, 1, texH);

  octx.fillStyle = 'rgba(244,239,230,0.80)';
  octx.font = `500 ${Math.round(texW * 0.145)}px "JetBrains Mono", ui-monospace, monospace`;
  octx.textAlign = 'center';
  octx.textBaseline = 'top';
  octx.fillText('VOL.04', texW / 2, Math.round(texH * 0.06));

  octx.save();
  octx.translate(texW / 2, texH * 0.50);
  octx.rotate(Math.PI / 2);
  octx.fillStyle = '#f4efe6';
  octx.font = `400 ${Math.round(texW * 0.25)}px Newsreader, Georgia, serif`;
  octx.textAlign = 'center';
  octx.textBaseline = 'middle';
  octx.fillText('Yield of Notes', 0, 0);
  octx.restore();

  const boxS = Math.round(texW * 0.34);
  const bx = Math.round((texW - boxS) / 2);
  const by = Math.round(texH * 0.87);
  octx.strokeStyle = 'rgba(244,239,230,0.42)';
  octx.lineWidth = Math.max(1.2, texW * 0.018);
  octx.strokeRect(bx, by, boxS, boxS);
  octx.fillStyle = '#f4efe6';
  octx.font = `italic ${Math.round(boxS * 0.55)}px Newsreader, Georgia, serif`;
  octx.textAlign = 'center';
  octx.textBaseline = 'middle';
  octx.fillText('Y', texW / 2, by + boxS / 2 + 1);

  const srcData = octx.getImageData(0, 0, texW, texH);
  const workData = octx.createImageData(texW, texH);
  const seed = Math.random() * 100;
  const burnMap = new Float32Array(texW * texH);
  for (let y = 0; y < texH; y++) {
    const yn = 1 - y / texH;
    for (let x = 0; x < texW; x++) {
      const xn = x / texW;
      const edgeBias = (1 - Math.abs(xn - 0.5) * 2) * 0.11;
      const n = burnFbm(x * 0.052, y * 0.044, seed);
      burnMap[y * texW + x] = yn * 0.72 + n * 0.34 + edgeBias;
    }
  }
  return { off, octx, texW, texH, srcPixels: srcData.data, workData, burnMap };
}

function triggerLockedBookBurnEasterEgg(options = {}) {
  const previewOnly = Boolean(options && options.previewOnly);
  if (bookBurnActive) return;
  const shelfView = document.getElementById('bookshelf-view');
  const workSlot = document.getElementById('book-work');
  if (!shelfView || !workSlot || workSlot.classList.contains('is-book-burn-collapsed')) return;

  const spine = workSlot.querySelector('.book-spine');
  const artSlot = document.getElementById('book-art');
  const artSpine = artSlot ? artSlot.querySelector('.book-spine') : null;
  const ledge = shelfView.querySelector('.shelf-glass-ledge');
  if (!spine) return;

  bookBurnActive = true;
  if (butterflyEl && butterflyBubbleEl) {
    butterflyBubbleEl.classList.remove('is-visible');
  }
  playBookBurnCrackleAudio();

  const canvas = document.createElement('canvas');
  canvas.className = 'book-burn-vfx-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  shelfView.style.position = 'relative';
  shelfView.appendChild(canvas);

  const sRect = shelfView.getBoundingClientRect();
  const bRect = spine.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(sRect.width * dpr));
  canvas.height = Math.max(1, Math.round(sRect.height * dpr));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const bx = bRect.left - sRect.left;
  const by = bRect.top - sRect.top;
  const bw = bRect.width;
  const bh = bRect.height;

  const tex = buildBook4BurnTexture(bw, bh);
  const { off, octx, texW, texH, srcPixels, workData, burnMap } = tex;
  const wp = workData.data;

  workSlot.classList.add('is-book-burning');
  spine.style.opacity = '0';

  const burnDuration = 2350;
  const startTime = performance.now();
  let lastFrame = startTime;
  let spawnedPostEmbers = false;
  const flames = [];
  const sparks = [];
  const ashes = [];
  const smokeWisps = [];

  const tick = (now) => {
    const dt = Math.min(0.05, Math.max(0.008, (now - lastFrame) / 1000));
    lastFrame = now;
    const elapsed = now - startTime;
    const rawT = Math.min(1, elapsed / burnDuration);
    const progress = rawT < 0.14
      ? (rawT / 0.14) * 0.10
      : 0.10 + Math.pow((rawT - 0.14) / 0.86, 0.94) * 1.10;

    ctx.clearRect(0, 0, sRect.width, sRect.height);

    const seamSamples = [];
    let activePixels = 0;

    if (progress < 1.20) {
      const timeFlicker = now * 0.011;
      for (let i = 0; i < burnMap.length; i++) {
        const p = i * 4;
        const d = burnMap[i] - progress;
        if (d > 0.105) {
          wp[p] = srcPixels[p];
          wp[p + 1] = srcPixels[p + 1];
          wp[p + 2] = srcPixels[p + 2];
          wp[p + 3] = srcPixels[p + 3];
          activePixels++;
        } else if (d > 0.048) {
          const k = (d - 0.048) / 0.057;
          wp[p] = Math.round(48 + (srcPixels[p] - 48) * k);
          wp[p + 1] = Math.round(22 + (srcPixels[p + 1] - 22) * k);
          wp[p + 2] = Math.round(12 + (srcPixels[p + 2] - 12) * k);
          wp[p + 3] = 255;
          activePixels++;
        } else if (d > 0.020) {
          const grain = ((i * 73) % 13) - 6;
          wp[p] = Math.max(0, 20 + grain);
          wp[p + 1] = Math.max(0, 15 + grain);
          wp[p + 2] = Math.max(0, 15 + grain);
          wp[p + 3] = 255;
          activePixels++;
        } else if (d > 0.002) {
          const k = 1 - (d - 0.002) / 0.018;
          const flick = 0.78 + 0.22 * Math.sin(timeFlicker + (i % texW) * 0.41 + Math.floor(i / texW) * 0.19);
          const heat = Math.min(1, k * flick);
          wp[p] = Math.min(255, Math.round(180 + heat * 75));
          wp[p + 1] = Math.min(255, Math.round(heat > 0.65 ? 160 + (heat - 0.65) * 265 : heat * 200));
          wp[p + 2] = Math.min(255, Math.round(heat > 0.78 ? (heat - 0.78) * 780 : heat * 26));
          wp[p + 3] = 255;
          activePixels++;
          if (Math.random() < 0.014) {
            seamSamples.push({ x: bx + ((i % texW) / texW) * bw, y: by + (Math.floor(i / texW) / texH) * bh });
          }
        } else if (d > -0.038) {
          const keep = burnHash2D(i % texW, Math.floor(i / texW), 9.1);
          const fade = (d + 0.038) / 0.04;
          if (keep < fade * 0.85) {
            const hotVein = keep < 0.16 * fade;
            wp[p] = hotVein ? 210 : 18;
            wp[p + 1] = hotVein ? 62 : 14;
            wp[p + 2] = hotVein ? 10 : 14;
            wp[p + 3] = Math.round(fade * 230);
            activePixels++;
          } else {
            wp[p + 3] = 0;
          }
        } else {
          wp[p + 3] = 0;
        }
      }

      octx.putImageData(workData, 0, 0);
      ctx.drawImage(off, bx, by, bw, bh);

      const maxSpawns = Math.min(seamSamples.length, 5);
      for (let s = 0; s < maxSpawns; s++) {
        const pt = seamSamples[s];
        if (Math.random() < 0.55) {
          flames.push({ x: pt.x, y: pt.y, vx: (Math.random() - 0.5) * 14, vy: -(34 + Math.random() * 44), w: 3.5 + Math.random() * 4.5, h: 13 + Math.random() * 20, life: 1, decay: 2.9 + Math.random() * 1.4, swayPhase: Math.random() * Math.PI * 2 });
        }
        if (Math.random() < 0.62) {
          sparks.push({ x: pt.x, y: pt.y, px: pt.x, py: pt.y, vx: (Math.random() - 0.5) * 52, vy: -(48 + Math.random() * 98), size: 0.9 + Math.random() * 1.6, life: 1, decay: 0.62 + Math.random() * 0.65, twinkle: Math.random() * Math.PI * 2 });
        }
        if (Math.random() < 0.34) {
          ashes.push({ x: pt.x, y: pt.y, vx: (Math.random() - 0.5) * 34, vy: -(16 + Math.random() * 34), rot: Math.random() * Math.PI * 2, vrot: (Math.random() - 0.5) * 3.8, size: 2.2 + Math.random() * 3.6, glowEdge: Math.random() < 0.45 ? 1 : 0, life: 1, decay: 0.45 + Math.random() * 0.32 });
        }
        if (Math.random() < 0.18 && smokeWisps.length < 18) {
          smokeWisps.push({ x: pt.x, y: pt.y - 6, vx: (Math.random() - 0.5) * 14, vy: -(24 + Math.random() * 22), len: 28 + Math.random() * 34, amp: 6 + Math.random() * 8, phase: Math.random() * Math.PI * 2, life: 1, decay: 0.50 + Math.random() * 0.25 });
        }
      }

      const heatFactor = activePixels > 0 ? Math.min(1, 0.35 + Math.sin(now * 0.021) * 0.08 + Math.sin(now * 0.009) * 0.06) : 0;
      if (ledge) ledge.style.boxShadow = `0 0 32px rgba(255, 96, 18, ${(heatFactor * 0.56).toFixed(2)})`;
      if (artSpine) artSpine.style.boxShadow = `inset -10px 0 24px rgba(255, 118, 28, ${(heatFactor * 0.52).toFixed(2)}), 4px 12px 24px rgba(0, 0, 0, 0.55)`;
    }

    if ((progress >= 1.18 || activePixels === 0) && !spawnedPostEmbers) {
      spawnedPostEmbers = true;
      workSlot.classList.remove('is-book-burning');
      workSlot.classList.add('is-book-burned');
      if (ledge) ledge.style.boxShadow = '';
      if (artSpine) artSpine.style.boxShadow = '';

      for (let i = 0; i < 38; i++) {
        const ex = bx + bw * (0.12 + Math.random() * 0.76);
        const ey = by + bh * (0.04 + Math.random() * 0.88);
        sparks.push({ x: ex, y: ey, px: ex, py: ey, vx: (Math.random() - 0.5) * 26, vy: -(18 + Math.random() * 42), size: 1.0 + Math.random() * 1.9, life: 1.0, decay: 0.36 + Math.random() * 0.30, twinkle: Math.random() * Math.PI * 2 });
      }
      for (let i = 0; i < 16; i++) {
        ashes.push({ x: bx + bw * (0.1 + Math.random() * 0.8), y: by + bh * (0.08 + Math.random() * 0.75), vx: (Math.random() - 0.5) * 22, vy: -(8 + Math.random() * 20), rot: Math.random() * Math.PI * 2, vrot: (Math.random() - 0.5) * 2.5, size: 2.0 + Math.random() * 3.8, glowEdge: Math.random() < 0.7 ? 1 : 0, life: 1.0, decay: 0.34 + Math.random() * 0.24 });
      }
      setTimeout(() => {
        workSlot.classList.add('is-book-burn-collapsed');
      }, 680);
    }

    const isLight = document.documentElement.classList.contains('theme-light');
    for (let i = smokeWisps.length - 1; i >= 0; i--) {
      const w = smokeWisps[i];
      w.life -= w.decay * dt;
      if (w.life <= 0) { smokeWisps.splice(i, 1); continue; }
      w.x += (w.vx + Math.sin(now * 0.002 + w.phase) * 9) * dt;
      w.y += w.vy * dt;
      w.len *= 1.008;
      ctx.save();
      const rgb = isLight ? '90, 96, 108' : '210, 214, 222';
      ctx.strokeStyle = `rgba(${rgb}, ${(w.life * 0.075).toFixed(3)})`;
      ctx.lineWidth = 1.6 + (1 - w.life) * 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const sway = Math.sin(now * 0.004 + w.phase) * w.amp;
      ctx.moveTo(w.x, w.y);
      ctx.bezierCurveTo(w.x + sway, w.y - w.len * 0.35, w.x - sway, w.y - w.len * 0.7, w.x + sway * 0.4, w.y - w.len);
      ctx.stroke();
      ctx.restore();
    }

    for (let i = flames.length - 1; i >= 0; i--) {
      const f = flames[i];
      f.life -= f.decay * dt;
      if (f.life <= 0) { flames.splice(i, 1); continue; }
      f.x += (f.vx + Math.sin(now * 0.014 + f.swayPhase) * 16) * dt;
      f.y += f.vy * dt;
      const curH = f.h * f.life;
      const curW = f.w * (0.35 + f.life * 0.65);
      const tipShift = Math.sin(now * 0.02 + f.swayPhase) * 3.5;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fg = ctx.createLinearGradient(f.x, f.y, f.x + tipShift, f.y - curH);
      fg.addColorStop(0, `rgba(255, 245, 195, ${(f.life * 0.85).toFixed(3)})`);
      fg.addColorStop(0.32, `rgba(255, 148, 28, ${(f.life * 0.68).toFixed(3)})`);
      fg.addColorStop(0.75, `rgba(220, 48, 6, ${(f.life * 0.34).toFixed(3)})`);
      fg.addColorStop(1, 'rgba(180, 20, 0, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y + 2);
      ctx.quadraticCurveTo(f.x - curW, f.y - curH * 0.38, f.x + tipShift, f.y - curH);
      ctx.quadraticCurveTo(f.x + curW, f.y - curH * 0.38, f.x, f.y + 2);
      ctx.fill();
      ctx.restore();
    }

    for (let i = ashes.length - 1; i >= 0; i--) {
      const a = ashes[i];
      a.life -= a.decay * dt;
      if (a.life <= 0) { ashes.splice(i, 1); continue; }
      a.x += (a.vx + Math.sin(now * 0.004 + i) * 14) * dt;
      a.y += a.vy * dt;
      a.rot += a.vrot * dt;
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.rot);
      ctx.fillStyle = `rgba(28, 24, 24, ${(a.life * 0.82).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(-a.size * 0.6, -a.size * 0.25);
      ctx.lineTo(a.size * 0.45, -a.size * 0.4);
      ctx.lineTo(a.size * 0.65, a.size * 0.3);
      ctx.lineTo(-a.size * 0.35, a.size * 0.45);
      ctx.closePath();
      ctx.fill();
      if (a.glowEdge && a.life > 0.22) {
        ctx.strokeStyle = `rgba(255, 110, 24, ${(a.life * 0.85).toFixed(3)})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      ctx.restore();
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.life -= sp.decay * dt;
      if (sp.life <= 0) { sparks.splice(i, 1); continue; }
      sp.px = sp.x;
      sp.py = sp.y;
      sp.x += (sp.vx + Math.sin(now * 0.006 + sp.twinkle) * 18) * dt;
      sp.y += sp.vy * dt;
      sp.vy *= 0.992;
      const twinkle = 0.65 + 0.35 * Math.sin(now * 0.025 + sp.twinkle);
      const alpha = Math.min(1, sp.life * twinkle * 1.15);
      const gVal = Math.round(sp.life > 0.62 ? 235 : (sp.life > 0.3 ? 115 + (sp.life - 0.3) * 360 : sp.life * 320));
      const bVal = Math.round(sp.life > 0.72 ? (sp.life - 0.72) * 520 : 12);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255, ${gVal}, ${bVal}, ${(alpha * 0.75).toFixed(3)})`;
      ctx.lineWidth = sp.size * (0.55 + sp.life * 0.45);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sp.px, sp.py);
      ctx.lineTo(sp.x, sp.y);
      ctx.stroke();
      ctx.fillStyle = `rgba(255, ${Math.min(255, gVal + 35)}, ${Math.min(255, bVal + 45)}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (progress < 1.20 || flames.length > 0 || sparks.length > 0 || ashes.length > 0 || smokeWisps.length > 0) {
      bookBurnRafId = requestAnimationFrame(tick);
    } else {
      canvas.remove();
      bookBurnRafId = null;
      bookBurnActive = false;
      if (previewOnly) {
        setTimeout(() => {
          workSlot.classList.remove('is-book-burning', 'is-book-burned', 'is-book-burn-collapsed');
          spine.style.opacity = '1';
        }, 1200);
      }
    }
  };
  bookBurnRafId = requestAnimationFrame(tick);
}

function selectBookFromShelf(bookId, skipButterflyFlight = false, isAutoLanding = false) {
  if (bookId === 'work' && typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser()) {
    if (!isAutoLanding) {
      triggerLockedBookBurnEasterEgg({ previewOnly: false });
      return;
    }
    bookId = 'profile';
  }
  if (isTransitioning) return;
  isTransitioning = true;

  if (openTransitionTimer) {
    clearTimeout(openTransitionTimer);
    openTransitionTimer = null;
  }

  activeBookId = bookId;
  clearAllOpenBooks();
  if (typeof ensureBookModulesLoaded === 'function') {
    ensureBookModulesLoaded(bookId).catch(() => {});
  }

  const bookEl = document.getElementById(`book-${bookId}`);
  if (bookEl) {
    bookEl.classList.add('is-open');
  }
  renderNavigationIndicators();

  if (!skipButterflyFlight) {
    const perch = getBookPerchCoords(bookId);
    flyButterflyTo(perch.x, perch.y, {
      duration: 420,
      endAngle: -12,
      perchOnArrival: true,
      showCloseBubble: false
    });
  }

  openTransitionTimer = setTimeout(() => {
    enterChapterPage(bookId, {
      skipHashWrite: Boolean(isAutoLanding)
    });
  }, isAutoLanding ? 0 : 260);
}

/**
 * Transitions from the 3D Bookshelf into the dedicated Chapter Page.
 */
async function enterChapterPage(bookId, transitionOpts = {}) {
  const { skipHashWrite = false } = transitionOpts;
  const reqId = ++chapterSwitchSeq;
  if (typeof ensureBookModulesLoaded === 'function') {
    try {
      await ensureBookModulesLoaded(bookId);
    } catch (err) {
      console.error('Module load failed:', err);
      isTransitioning = false;
      return;
    }
  }
  if (reqId !== chapterSwitchSeq) return;
  activeBookId = bookId;
  currentView = 'chapter';
  renderNavigationIndicators();
  renderChapterContent(bookId);

  const revealChapterFolio = () => {
    bookshelfViewEl.classList.add('hidden');
    bookshelfViewEl.style.transform = 'scale(1)';
    chapterPageViewEl.classList.remove('hidden', 'breeze-page-enter');
    window.scrollTo({ top: 0, behavior: 'instant' });

    void chapterPageViewEl.offsetWidth;
    chapterPageViewEl.style.opacity = '1';
    chapterPageViewEl.style.transform = '';

    isTransitioning = false;
    if (typeof syncTopVinylDockForRoute === 'function') syncTopVinylDockForRoute();
    syncFolioDockRail();
    syncSegmentedNavSlider(false);
    if (!skipHashWrite) {
      syncRouteHash();
      if (typeof trackSiteVisit === 'function' && typeof getCurrentVisitPageLabel === 'function') {
        trackSiteVisit(getCurrentVisitPageLabel(bookId));
      }
    }
    updateDocumentTitle();

    requestAnimationFrame(() => {
      setTimeout(() => {
        syncButterflyToCloseButton(false);
        syncSegmentedNavSlider(true);
      }, 45);
    });

    if (bookId === 'moment' && typeof pendingDeepLinkMomentId !== 'undefined' && pendingDeepLinkMomentId && typeof focusMomentCardById === 'function') {
      setTimeout(() => focusMomentCardById(pendingDeepLinkMomentId), 80);
    }
  };

  bookshelfViewEl.style.opacity = '0';
  bookshelfViewEl.style.transform = 'scale(0.985)';
  setTimeout(revealChapterFolio, 170);
}

/**
 * Switches directly between chapters while already inside the Chapter Page view.
 */
async function switchChapterDirectly(bookId) {
  if (bookId === 'work' && typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser()) {
    bookId = 'profile';
  }
  if (currentView !== 'chapter') {
    selectBookFromShelf(bookId);
    return;
  }
  const reqId = ++chapterSwitchSeq;
  if (typeof ensureBookModulesLoaded === 'function') {
    try {
      await ensureBookModulesLoaded(bookId);
    } catch (err) {
      console.error('Module load failed:', err);
      return;
    }
  }
  if (reqId !== chapterSwitchSeq) return;
  const prevBookId = activeBookId;
  const isDifferentBook = prevBookId !== bookId;
  if (isDifferentBook) {
    detachButterflyToViewport();
  }
  if (!isApplyingHashRoute) {
    if (typeof activeMomentDetailId !== 'undefined' && activeMomentDetailId) {
      activeMomentDetailId = null;
      if (typeof pendingMomentFlipSnapshot !== 'undefined') pendingMomentFlipSnapshot = null;
    }
  }
  activeBookId = bookId;
  renderNavigationIndicators();
  renderChapterContent(bookId);
  syncRouteHash();
  updateDocumentTitle();
  if (isDifferentBook && typeof trackSiteVisit === 'function' && typeof getCurrentVisitPageLabel === 'function') {
    trackSiteVisit(getCurrentVisitPageLabel(bookId));
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
  syncBackToTopVisibility();

  requestAnimationFrame(() => {
    syncSegmentedNavSlider(true);
    setTimeout(() => {
      syncButterflyToCloseButton(false);
    }, 40);
  });
}

function syncFolioCloseButtonTooltip() {
  if (!closeBtnEl) return;
  let label = 'Close';
  if (currentView === 'chapter') {
    if (activeBookId === 'work') {
      if (typeof wsViewSurface !== 'undefined' && wsViewSurface === 'obsidian') {
        label = 'Back to Notes';
      } else if (typeof zkActiveCardId !== 'undefined' && zkActiveCardId) {
        label = 'Back to Notes';
      }
    } else if (activeBookId === 'moment' && typeof activeMomentDetailId !== 'undefined' && activeMomentDetailId) {
      label = 'Back to Moments';
    }
  }
  closeBtnEl.setAttribute('title', label);
  closeBtnEl.setAttribute('aria-label', label);
}

function handleFolioCloseAction() {
  if (currentView === 'chapter') {
    if (activeBookId === 'work') {
      if (typeof wsViewSurface !== 'undefined' && wsViewSurface === 'obsidian' && typeof wsSwitchToCabinet === 'function') {
        wsSwitchToCabinet();
        syncFolioCloseButtonTooltip();
        return;
      }
      if (typeof zkActiveCardId !== 'undefined' && zkActiveCardId && typeof zkCloseCard === 'function') {
        zkCloseCard();
        syncFolioCloseButtonTooltip();
        return;
      }
    }
    if (activeBookId === 'moment' && typeof activeMomentDetailId !== 'undefined' && activeMomentDetailId && typeof closeMomentDetail === 'function') {
      closeMomentDetail();
      syncFolioCloseButtonTooltip();
      return;
    }
    if (activeBookId === 'art' && typeof artActiveTab !== 'undefined' && artActiveTab === 'podcast' && typeof activePodcastDetailId !== 'undefined' && activePodcastDetailId && typeof closePodcastEpisodeDetail === 'function') {
      closePodcastEpisodeDetail();
      syncFolioCloseButtonTooltip();
      return;
    }
  }
  returnToBookshelf();
}

/**
 * Closes the current reading page and returns smoothly to the 3D bookshelf.
 */
function returnToBookshelf() {
  if (typeof cleanupWorkStudyGraph === 'function') {
    cleanupWorkStudyGraph();
  }
  if (!isApplyingHashRoute && typeof activeMomentDetailId !== 'undefined' && activeMomentDetailId) {
    activeMomentDetailId = null;
    if (typeof pendingMomentFlipSnapshot !== 'undefined') pendingMomentFlipSnapshot = null;
  }
  if (isTransitioning) return;

  if (currentView === 'shelf') {
    clearAllOpenBooks();
    activeBookId = null;
    renderNavigationIndicators();
    syncFolioDockRail();
    syncRouteHash();
    updateDocumentTitle();
    return;
  }

  isTransitioning = true;
  if (typeof stopProfileBioTypewriter === 'function') {
    stopProfileBioTypewriter();
  }
  detachButterflyToViewport();
  currentView = 'shelf';
  applyWorkWideLayout(false);
  document.body.classList.remove('is-profile-view');
  document.body.classList.remove('is-art-stage-view');
  if (typeof artReviewModalTrackId !== 'undefined' && artReviewModalTrackId && typeof closeArtReviewModal === 'function') {
    closeArtReviewModal();
  }
  syncMobileWheelScreenLock();
  syncFolioDockRail();
  syncBackToTopVisibility();

  // Hide speech bubble immediately and take off
  butterflyBubbleEl.classList.remove('is-visible');
  butterflyEl.classList.remove('can-close', 'is-perched');

  chapterPageViewEl.style.opacity = '0';
  chapterPageViewEl.style.transform = 'translateY(10px)';

  setTimeout(() => {
    chapterPageViewEl.classList.add('hidden');
    clearAllOpenBooks();
    activeBookId = null;
    renderNavigationIndicators();

    bookshelfViewEl.classList.remove('hidden');
    if (!(typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser())) {
      const workSlot = document.getElementById('book-work');
      if (workSlot) {
        workSlot.classList.remove('is-book-burning', 'is-book-burned', 'is-book-burn-collapsed');
        const spine = workSlot.querySelector('.book-spine');
        if (spine) spine.style.opacity = '1';
      }
    }
    void bookshelfViewEl.offsetWidth;
    bookshelfViewEl.style.opacity = '1';
    bookshelfViewEl.style.transform = 'scale(1)';

    isTransitioning = false;
    lastRenderedChapterBookId = null;
    if (typeof syncTopVinylDockForRoute === 'function') syncTopVinylDockForRoute();
    syncRouteHash();
    updateDocumentTitle();
    if (typeof trackSiteVisit === 'function') {
      trackSiteVisit('Bookshelf');
    }

    // Fly butterfly to rest gently above the Profile book on the shelf (clear of VOL.01)
    requestAnimationFrame(() => {
      const restSpot = getBookPerchCoords('profile');
      flyButterflyTo(restSpot.x, Math.max(54, restSpot.y - 44), {
        duration: 850,
        endAngle: 8,
        perchOnArrival: true,
        showCloseBubble: false
      });
    });
  }, 240);
}

/* ========================================================================
   OPENING BUTTERFLY LANDING ON BOOKSHELF (WHEN ADMIN CHOOSES SHELF MODE)
   ======================================================================== */
function runOpeningButterflySequence() {
  setButterflyTransform(-40, 110, 15, 1);
  butterflyEl.style.opacity = '1';

  const target = getBookPerchCoords('profile');
  flyButterflyTo(target.x, Math.max(54, target.y - 44), {
    duration: 750,
    endAngle: 8,
    perchOnArrival: true,
    showCloseBubble: false
  });
}

/* ========================================================================
   EVENT BINDINGS & INITIALIZATION ON DOM READY
   ======================================================================== */
function bindBookShelfEvents() {
  document.querySelectorAll('.book-slot').forEach((slot) => {
    const bookId = slot.getAttribute('data-book');
    if (!bookId) return;

    slot.addEventListener('click', () => {
      selectBookFromShelf(bookId);
    });

    slot.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectBookFromShelf(bookId);
      }
    });
  });

  // Keep perched butterfly & sliding segmented pill aligned on resize
  window.addEventListener('resize', () => {
    if (currentView === 'chapter') {
      syncButterflyToCloseButton(false);
      syncSegmentedNavSlider(false);
    } else if (currentView === 'shelf') {
      const restSpot = getBookPerchCoords('profile');
      setButterflyTransform(restSpot.x, Math.max(54, restSpot.y - 44), 8, 1);
    }
  });

  window.addEventListener('scroll', () => {
    syncBackToTopVisibility();
  }, { passive: true });

  // Discreet keyboard shortcuts: Ctrl/Cmd+Shift+L (Author Login), Ctrl/Cmd+K (Search), Lightbox Arrows & Escape
  window.addEventListener('keydown', (e) => {
    const lightboxModal = document.getElementById('image-lightbox-modal');
    if (lightboxModal && !lightboxModal.classList.contains('hidden')) {
      if (e.key === 'ArrowLeft' && typeof stepImageLightbox === 'function') {
        e.preventDefault();
        stepImageLightbox(-1);
        return;
      }
      if (e.key === 'ArrowRight' && typeof stepImageLightbox === 'function') {
        e.preventDefault();
        stepImageLightbox(1);
        return;
      }
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      openAuthorLoginModal();
    } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      const gsModal = document.getElementById('global-search-modal');
      if (gsModal && !gsModal.classList.contains('hidden')) {
        closeGlobalSearchModal();
      } else {
        openGlobalSearchModal();
      }
    } else if (e.key === 'Escape') {
      const gsModal = document.getElementById('global-search-modal');
      if (gsModal && !gsModal.classList.contains('hidden')) {
        e.stopImmediatePropagation();
        closeGlobalSearchModal();
        return;
      }
      if (lightboxModal && !lightboxModal.classList.contains('hidden')) {
        e.stopImmediatePropagation();
        closeImageLightbox();
        return;
      }

      if (typeof activeMentorEditorId !== 'undefined' && activeMentorEditorId && typeof closeMentorEditorModal === 'function') {
        e.stopImmediatePropagation();
        closeMentorEditorModal();
        return;
      }
      if (typeof activeMentorDetailId !== 'undefined' && activeMentorDetailId && typeof closeMentorDetailModal === 'function') {
        e.stopImmediatePropagation();
        closeMentorDetailModal();
        return;
      }
      if (typeof artReviewModalTrackId !== 'undefined' && artReviewModalTrackId && typeof closeArtReviewModal === 'function') {
        e.stopImmediatePropagation();
        closeArtReviewModal();
        return;
      }
      if (typeof isMentorsGalleryOpen !== 'undefined' && isMentorsGalleryOpen && typeof closeMentorsGallery === 'function') {
        e.stopImmediatePropagation();
        closeMentorsGallery();
        return;
      }
      if (typeof visitorLogsState !== 'undefined' && visitorLogsState.isOpen && typeof closeVisitorLogsModal === 'function') {
        e.stopImmediatePropagation();
        closeVisitorLogsModal();
        return;
      }
      if (typeof isAdminSettingsModalOpen !== 'undefined' && isAdminSettingsModalOpen && typeof closeAdminSettingsModal === 'function') {
        e.stopImmediatePropagation();
        closeAdminSettingsModal();
        return;
      }
      if (typeof psOverlayOpen !== 'undefined' && psOverlayOpen && typeof closePrivateSpacePortal === 'function') {
        e.stopImmediatePropagation();
        closePrivateSpacePortal();
        return;
      }
      const bubbleModal = document.getElementById('butterfly-bubble-modal');
      if (bubbleModal && !bubbleModal.classList.contains('hidden')) {
        e.stopImmediatePropagation();
        closeButterflyBubbleEditor();
        return;
      }
      const authorLoginModal = document.getElementById('author-login-modal');
      if (authorLoginModal && !authorLoginModal.classList.contains('hidden')) {
        e.stopImmediatePropagation();
        closeAuthorLoginModal();
        return;
      }
      if (typeof isTurntableSheetOpen !== 'undefined' && isTurntableSheetOpen && typeof toggleTurntableSheet === 'function') {
        e.stopImmediatePropagation();
        toggleTurntableSheet(false);
        return;
      }
      if (isDirectMessageModalOpen) {
        e.stopImmediatePropagation();
        minimizeDirectMessageModal();
        return;
      }
      return;
    }

    // Desktop Vinyl Player Keyboard Shortcuts (Space: Play/Pause, ←/→: Prev/Next Track)
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const targetEl = e.target;
      const tagName = targetEl && targetEl.tagName ? targetEl.tagName.toUpperCase() : '';
      const isTypingTarget =
        tagName === 'INPUT' ||
        tagName === 'TEXTAREA' ||
        tagName === 'SELECT' ||
        Boolean(targetEl && targetEl.isContentEditable);

      const isTurntableOpen = typeof isTurntableSheetOpen !== 'undefined' && isTurntableSheetOpen;
      const isArtActive = currentView === 'chapter' && activeBookId === 'art';
      const gsModal = document.getElementById('global-search-modal');
      const isAnyOtherModalOpen =
        (gsModal && !gsModal.classList.contains('hidden')) ||
        (lightboxModal && !lightboxModal.classList.contains('hidden')) ||
        (typeof isAuthorAuthenticated !== 'undefined' && document.getElementById('author-login-modal') && !document.getElementById('author-login-modal').classList.contains('hidden')) ||
        (typeof isDirectMessageModalOpen !== 'undefined' && isDirectMessageModalOpen) ||
        (typeof isAdminSettingsModalOpen !== 'undefined' && isAdminSettingsModalOpen) ||
        (typeof visitorLogsState !== 'undefined' && visitorLogsState.isOpen) ||
        (typeof isMentorsGalleryOpen !== 'undefined' && isMentorsGalleryOpen) ||
        (typeof activeMentorDetailId !== 'undefined' && Boolean(activeMentorDetailId)) ||
        (typeof activeMentorEditorId !== 'undefined' && Boolean(activeMentorEditorId)) ||
        (typeof artReviewModalTrackId !== 'undefined' && Boolean(artReviewModalTrackId)) ||
        (typeof psOverlayOpen !== 'undefined' && psOverlayOpen);

      if (!isTypingTarget && !isAnyOtherModalOpen && (isArtActive || isTurntableOpen)) {
        const artMode = typeof getEffectiveArtLayoutMode === 'function' ? getEffectiveArtLayoutMode() : 'wheel';
        if ((e.code === 'Space' || e.key === ' ') && tagName !== 'BUTTON' && tagName !== 'A') {
          if (typeof toggleVinylPlayPause === 'function') {
            e.preventDefault();
            toggleVinylPlayPause();
          }
        } else if (isArtActive && artMode === 'wheel' && e.key === 'ArrowUp' && typeof artMoveWheelByDelta === 'function') {
          e.preventDefault();
          artMoveWheelByDelta(-1);
        } else if (isArtActive && artMode === 'wheel' && e.key === 'ArrowDown' && typeof artMoveWheelByDelta === 'function') {
          e.preventDefault();
          artMoveWheelByDelta(1);
        } else if (isArtActive && e.key === 'Enter' && tagName !== 'BUTTON' && tagName !== 'A' && typeof artPlayFocusedTrack === 'function') {
          e.preventDefault();
          artPlayFocusedTrack();
        } else if (e.key === 'ArrowLeft') {
          if (isArtActive && artMode === 'coverflow' && !isVinylPlaying && typeof artMoveCoverFlowByDelta === 'function') {
            e.preventDefault();
            artMoveCoverFlowByDelta(-1);
          } else if (typeof playAdjacentVinyl === 'function') {
            e.preventDefault();
            playAdjacentVinyl(-1);
          }
        } else if (e.key === 'ArrowRight') {
          if (isArtActive && artMode === 'coverflow' && !isVinylPlaying && typeof artMoveCoverFlowByDelta === 'function') {
            e.preventDefault();
            artMoveCoverFlowByDelta(1);
          } else if (typeof playAdjacentVinyl === 'function') {
            e.preventDefault();
            playAdjacentVinyl(1);
          }
        }
      }
    }
  });

  // First real touch/pointer gesture inside a Chapter seeds an in-site #shelf backstop
  // so mobile edge swipe-back never quits the whole site unexpectedly on first swipe.
  const seedMobileBackstopOnce = (e) => {
    if (typeof currentView !== 'undefined' && currentView === 'chapter') {
      const target = e && e.target && e.target.closest
        ? e.target.closest('#btn-close-book, [data-chapter-tab], .site-brand-btn')
        : null;
      if (!target && typeof ensureChapterHistoryBackstop === 'function') {
        ensureChapterHistoryBackstop();
      }
    }
  };
  window.addEventListener('touchstart', seedMobileBackstopOnce, { passive: true });
  window.addEventListener('pointerdown', seedMobileBackstopOnce, { passive: true });

  const handleBrowserRouteNav = () => {
    if (typeof consumeOverlayPopOnBack === 'function' && consumeOverlayPopOnBack()) {
      return;
    }
    const route = parseRouteFromHash();
    if (route) {
      const currentMomentDetailId = typeof activeMomentDetailId !== 'undefined' ? String(activeMomentDetailId || '') : '';
      const currentWorkNoteId = (typeof wsViewSurface !== 'undefined' && wsViewSurface === 'cabinet')
        ? (typeof zkActiveCardId !== 'undefined' ? String(zkActiveCardId || '') : '')
        : (typeof wsVault !== 'undefined' && wsVault ? String(wsVault.activeNoteId || '') : '');
      const momentDetailDiffers = route.bookId === 'moment' && String(route.noteId || '') !== currentMomentDetailId;
      const workCardDiffers = route.bookId === 'work' && String(route.noteId || '') !== currentWorkNoteId;
      if (
        route.view === 'chapter' &&
        currentView === 'chapter' &&
        activeBookId === route.bookId &&
        !momentDetailDiffers &&
        !workCardDiffers &&
        !(typeof isMentorsGalleryOpen !== 'undefined' && isMentorsGalleryOpen)
      ) {
        return;
      }
      if (route.view === 'mentors' && typeof isMentorsGalleryOpen !== 'undefined' && isMentorsGalleryOpen) {
        const curMentor = typeof activeMentorDetailId !== 'undefined' ? String(activeMentorDetailId || '') : '';
        if (String(route.mentorId || '') === curMentor) return;
      }
      if (route.view === 'shelf' && currentView === 'shelf' && !(typeof isMentorsGalleryOpen !== 'undefined' && isMentorsGalleryOpen)) return;
      applyRouteFromHash(route, false);
    } else if (currentView !== 'shelf' || (typeof isMentorsGalleryOpen !== 'undefined' && isMentorsGalleryOpen)) {
      isApplyingHashRoute = true;
      try {
        if (typeof isMentorsGalleryOpen !== 'undefined' && isMentorsGalleryOpen && typeof closeMentorsGallery === 'function') {
          closeMentorsGallery(true);
        }
        if (currentView !== 'shelf') {
          returnToBookshelf();
        }
      } finally {
        isApplyingHashRoute = false;
      }
    }
  };
  window.addEventListener('hashchange', handleBrowserRouteNav);
  window.addEventListener('popstate', handleBrowserRouteNav);
}

let hasBootstrappedApp = false;
function bootstrapApp() {
  if (hasBootstrappedApp) return;
  hasBootstrappedApp = true;
  try {
    // 1. Instantly hydrate cached config & bind loaded helpers
    if (typeof hydrateLocalCaches === 'function') hydrateLocalCaches();
    if (typeof applySiteAppearanceFromConfig === 'function') applySiteAppearanceFromConfig();
    if (typeof syncThemeToggleUi === 'function') syncThemeToggleUi();
    syncButterflyBubbleUi();
    syncMidnightEditionState();
    setInterval(syncMidnightEditionState, 60000);
    renderNavigationIndicators();
    bindBookShelfEvents();
    if (typeof bindVinylAudioEngineEvents === 'function') bindVinylAudioEngineEvents();
    ensureSupabaseClient();

    // 2. Priority 1: Immediate critical fetch for active view (defer heavy modules until opened)
    fetchSiteConfig();
    initSupabaseSession();

    const initialRoute = parseRouteFromHash();
    const rawConfiguredDefault = (typeof siteConfig !== 'undefined' && siteConfig && typeof sanitizeDefaultBookId === 'function')
      ? sanitizeDefaultBookId(siteConfig.defaultBookId, 'profile')
      : 'profile';
    const configuredDefault = (rawConfiguredDefault === 'work' && typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser())
      ? 'profile'
      : rawConfiguredDefault;
    const targetInitialBook = (initialRoute && initialRoute.view === 'chapter' && initialRoute.bookId)
      ? initialRoute.bookId
      : ((!initialRoute && configuredDefault !== 'shelf') ? configuredDefault : 'shelf');

    // 3. Respect direct URL hash route (#profile, #moment, #art, #work, #work/<id>, #mentors, #shelf)
    if (initialRoute) {
      applyRouteFromHash(initialRoute, true);
    } else {
      if (configuredDefault === 'shelf') {
        setTimeout(() => {
          runOpeningButterflySequence();
        }, 80);
      } else {
        applyRouteFromHash({ view: 'chapter', bookId: configuredDefault }, true);
      }
    }

    if (typeof scheduleInitialVisitPing === 'function') {
      scheduleInitialVisitPing(targetInitialBook || 'shelf');
    }
    scheduleIdleArchivePrefetch();
  } catch (err) {
    console.error('Initialization error:', err);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrapApp);
} else {
  bootstrapApp();
}

/* ========================================================================
   APPLE SPOTLIGHT COMMAND PALETTE & GLOBAL SEARCH (⌘K / CTRL+K)
   ======================================================================== */
let spotlightVisibleItems = [];
let spotlightActiveIndex = 0;
let spotlightFetchInFlight = false;
let idleArchivePrefetchScheduled = false;

function scheduleIdleArchivePrefetch() {
  if (idleArchivePrefetchScheduled || typeof loadFeatureModule !== 'function') return;
  idleArchivePrefetchScheduled = true;
  const run = () => {
    Promise.all([
      loadFeatureModule('moment').catch(() => {}),
      loadFeatureModule('art').catch(() => {}),
      loadFeatureModule('work').catch(() => {}),
      loadFeatureModule('mentors').catch(() => {})
    ]).then(() => {
      if (typeof hasFetchedArtCatalog !== 'undefined' && !hasFetchedArtCatalog && typeof fetchArtVinylCatalog === 'function') {
        Promise.resolve(fetchArtVinylCatalog()).catch(() => {});
      }
      const noteLocked = typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser();
      if (!noteLocked && typeof wsHasFetchedCloudVault !== 'undefined' && !wsHasFetchedCloudVault && typeof wsFetchVaultFromR2 === 'function') {
        Promise.resolve(wsFetchVaultFromR2()).catch(() => {});
      }
    }).catch(() => {});
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 2600 });
  } else {
    setTimeout(run, 1500);
  }
}

function getSpotlightQuickCommands() {
  const isLight = document.documentElement.classList.contains('theme-light');
  const cmds = [
    {
      kind: 'cmd',
      id: 'nav-shelf',
      title: 'Return to 3D Bookshelf',
      snippet: 'R · U · D · Y interactive 3D bookshelf',
      keywords: 'bookshelf home shelf 书架 首页',
      badge: '⌘ JUMP',
      badgeClass: 'text-[#e4d4a7] border-[#e4d4a7]/35 bg-[#e4d4a7]/12',
      run: () => returnToBookshelf()
    },
    {
      kind: 'cmd',
      id: 'cycle-ambient-sound',
      title: `Ambient Soundscape (${typeof ambientSoundMode !== 'undefined' && ambientSoundMode !== 'off' ? ambientSoundMode : 'Off'})`,
      snippet: 'Cycle Rain / Forest Wind / Fireplace / Off (0 KB Web Audio)',
      keywords: 'rain wind fire white noise ambient 白噪音 雨声 壁炉',
      badge: '🌧 SOUND',
      badgeClass: 'text-[#5ac8fa] border-[#5ac8fa]/35 bg-[#5ac8fa]/12',
      run: () => { if (typeof cycleAmbientSoundMode === 'function') cycleAmbientSoundMode(); }
    },

    {
      kind: 'cmd',
      id: 'nav-profile',
      title: "Open Rudy's Profile",
      snippet: 'Bio, recent Moments & 16-week heatmap',
      keywords: 'profile about rudy 个人 主页',
      badge: 'R · VOL',
      badgeClass: 'text-[#0a84ff] border-[#0a84ff]/35 bg-[#0a84ff]/12',
      run: () => switchChapterDirectly('profile')
    },
    {
      kind: 'cmd',
      id: 'nav-mentors',
      title: `Open ${typeof getMentorsGalleryTitle === 'function' ? getMentorsGalleryTitle() : 'Guiding Lights'}`,
      snippet: typeof getMentorsGallerySubtitle === 'function' ? getMentorsGallerySubtitle() : 'Dark museum gallery of self-study mentors',
      keywords: 'mentors teachers guiding lights gallery 老师 导师 展厅',
      badge: '✦ GALLERY',
      badgeClass: 'text-[#e4d4a7] border-[#e4d4a7]/40 bg-[#e4d4a7]/12',
      run: () => { if (typeof openMentorsGalleryFromProfileLazy === 'function') openMentorsGalleryFromProfileLazy(); }
    },
    {
      kind: 'cmd',
      id: 'nav-moment',
      title: 'Open Unscripted Moments',
      snippet: 'Timeline, photo wall & life snapshots',
      keywords: 'moments timeline photos 动态 照片墙',
      badge: 'U · VOL',
      badgeClass: 'text-[#5ac8fa] border-[#5ac8fa]/35 bg-[#5ac8fa]/12',
      run: () => switchChapterDirectly('moment')
    },
    {
      kind: 'cmd',
      id: 'nav-art',
      title: 'Open Dreaming in Art (Vinyl)',
      snippet: 'Vinyl archive, liner notes & listening room',
      keywords: 'art vinyl music 黑胶 音乐',
      badge: 'D · VOL',
      badgeClass: 'text-[#ff375f] border-[#ff375f]/35 bg-[#ff375f]/12',
      run: () => switchChapterDirectly('art')
    },
    ...(!(typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser()) ? [{
      kind: 'cmd',
      id: 'nav-work',
      title: 'Open Yield of Notes',
      snippet: 'Markdown vault & knowledge grove',
      keywords: 'note notes work study obsidian 笔记',
      badge: 'Y · VOL',
      badgeClass: 'text-[#0a84ff] border-[#0a84ff]/35 bg-[#0a84ff]/12',
      run: () => switchChapterDirectly('work')
    }] : []),
    {
      kind: 'cmd',
      id: 'toggle-theme',
      title: isLight ? 'Switch to Dark Mode' : 'Switch to Apple Light Mode',
      snippet: 'Toggle site-wide frosted glass appearance',
      keywords: 'theme dark light mode 主题 深色 浅色',
      badge: '⌘ ACTION',
      badgeClass: 'text-white/75 border-white/20 bg-white/10',
      run: () => { if (typeof toggleSiteTheme === 'function') toggleSiteTheme(); }
    }
  ];

  if (typeof artVinylTracks !== 'undefined' && artVinylTracks.length > 0) {
    cmds.push({
      kind: 'cmd',
      id: 'vinyl-play-pause',
      title: (typeof isVinylPlaying !== 'undefined' && isVinylPlaying) ? 'Pause Vinyl Playback' : 'Play Vinyl Record',
      snippet: 'Toggle current track in the listening deck',
      keywords: 'play pause vinyl music audio 播放 暂停 黑胶',
      badge: '♪ DECK',
      badgeClass: 'text-[#ff375f] border-[#ff375f]/35 bg-[#ff375f]/12',
      run: () => { if (typeof toggleVinylPlayPause === 'function') toggleVinylPlayPause(); }
    });
    cmds.push({
      kind: 'cmd',
      id: 'vinyl-open-sheet',
      title: 'Open 12-inch Turntable Listening Room',
      snippet: 'Tonearm deck, hairline waveform & sleep timer',
      keywords: 'turntable deck listening room sleep timer 唱片 定时 睡前',
      badge: '♪ DECK',
      badgeClass: 'text-[#ff375f] border-[#ff375f]/35 bg-[#ff375f]/12',
      run: () => { if (typeof toggleTurntableSheet === 'function') toggleTurntableSheet(true); }
    });
  }

  if (typeof isAuthorAuthenticated !== 'undefined' && isAuthorAuthenticated) {
    cmds.push({
      kind: 'cmd',
      id: 'admin-settings',
      title: 'Open Admin Settings',
      snippet: 'Appearance, wallpaper, controls & midnight quote',
      keywords: 'admin settings config wallpaper 设置 后台',
      badge: '⚙ ADMIN',
      badgeClass: 'text-emerald-400 border-emerald-400/35 bg-emerald-500/12',
      run: () => { if (typeof openAdminSettingsModal === 'function') openAdminSettingsModal(); }
    });
    cmds.push({
      kind: 'cmd',
      id: 'admin-radar',
      title: 'Open Visitor Radar',
      snippet: 'Recent visitor trails, geo & IP ignore list',
      keywords: 'visitor radar logs analytics 访客 雷达',
      badge: '⚙ ADMIN',
      badgeClass: 'text-emerald-400 border-emerald-400/35 bg-emerald-500/12',
      run: () => { if (typeof openVisitorLogsModal === 'function') openVisitorLogsModal(); }
    });
    cmds.push({
      kind: 'cmd',
      id: 'admin-midnight',
      title: midnightEditionPreview ? 'Exit Midnight Edition Preview' : 'Preview Midnight Edition (23:00–04:00)',
      snippet: 'Test nocturnal moonlight tint & midnight shelf quote',
      keywords: 'midnight preview night quote 午夜 预览',
      badge: '☾ ADMIN',
      badgeClass: 'text-emerald-400 border-emerald-400/35 bg-emerald-500/12',
      run: () => toggleMidnightEditionPreview()
    });
  }

  return cmds;
}

function openGlobalSearchModal() {
  const modal = document.getElementById('global-search-modal');
  const input = document.getElementById('global-search-input');
  if (!modal) return;
  const refreshIfOpen = () => {
    if (!modal.classList.contains('hidden') && input) {
      handleGlobalSearchInput(input.value || '');
    }
  };
  if (typeof loadFeatureModule === 'function') {
    Promise.all([
      loadFeatureModule('moment').catch(() => {}),
      loadFeatureModule('art').catch(() => {}),
      loadFeatureModule('work').catch(() => {}),
      loadFeatureModule('mentors').catch(() => {})
    ]).then(() => {
      const fetches = [];
      if (typeof hasStartedMomentsFetch !== 'undefined' && !hasStartedMomentsFetch && typeof fetchLiveMoments === 'function') {
        fetches.push(Promise.resolve(fetchLiveMoments()).catch(() => {}).finally(refreshIfOpen));
      }
      if (typeof hasFetchedArtCatalog !== 'undefined' && !hasFetchedArtCatalog && typeof fetchArtVinylCatalog === 'function') {
        fetches.push(Promise.resolve(fetchArtVinylCatalog()).catch(() => {}).finally(refreshIfOpen));
      }
      if (typeof hasFetchedPodcastCatalog !== 'undefined' && !hasFetchedPodcastCatalog && typeof fetchArtPodcastCatalog === 'function') {
        fetches.push(Promise.resolve(fetchArtPodcastCatalog()).catch(() => {}).finally(refreshIfOpen));
      }
      if (typeof hasFetchedMentorsList !== 'undefined' && !hasFetchedMentorsList && typeof fetchMentorsList === 'function') {
        fetches.push(Promise.resolve(fetchMentorsList()).catch(() => {}).finally(refreshIfOpen));
      }
      const noteLocked = typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser();
      if (!noteLocked && typeof wsHasFetchedCloudVault !== 'undefined' && !wsHasFetchedCloudVault && typeof wsFetchVaultFromR2 === 'function') {
        fetches.push(Promise.resolve(wsFetchVaultFromR2()).catch(() => {}).finally(refreshIfOpen));
      }
      if (fetches.length > 0) {
        spotlightFetchInFlight = true;
        refreshIfOpen();
        Promise.allSettled(fetches).finally(() => {
          spotlightFetchInFlight = false;
          refreshIfOpen();
        });
      } else {
        refreshIfOpen();
      }
    }).catch(() => {});
  }
  if (modal.classList.contains('hidden') && typeof pushOverlayHistoryMarker === 'function') {
    pushOverlayHistoryMarker('global-search');
  }
  modal.classList.remove('hidden');
  requestAnimationFrame(() => modal.classList.remove('opacity-0'));
  if (input) {
    handleGlobalSearchInput(input.value || '');
    setTimeout(() => {
      input.focus();
      input.select();
    }, 50);
  }
}

function closeGlobalSearchModal(fromPopstate = false, skipHistoryPop = false) {
  const modal = document.getElementById('global-search-modal');
  if (!modal || modal.classList.contains('hidden')) {
    if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('global-search');
    return;
  }
  if (fromPopstate || skipHistoryPop) {
    if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('global-search');
  } else if (typeof popOverlayHistoryMarker === 'function') {
    popOverlayHistoryMarker('global-search');
  }
  modal.classList.add('opacity-0');
  setTimeout(() => modal.classList.add('hidden'), 200);
}

function renderSpotlightResultsList() {
  const container = document.getElementById('global-search-results');
  if (!container) return;
  if (spotlightVisibleItems.length === 0) {
    container.innerHTML = spotlightFetchInFlight
      ? `<p class="px-3 py-6 text-center font-mono-code text-xs text-white/55">Loading archive for search...</p>`
      : `<p class="px-3 py-6 text-center font-mono-code text-xs text-white/40">No matching commands, notes, moments, or records found.</p>`;
    return;
  }
  spotlightActiveIndex = Math.max(0, Math.min(spotlightActiveIndex, spotlightVisibleItems.length - 1));
  let lastGroup = '';
  container.innerHTML = spotlightVisibleItems.map((item, idx) => {
    const groupHeader = item.group && item.group !== lastGroup
      ? `<div class="spotlight-group-label">${escapeHtmlSafely(item.group)}</div>`
      : '';
    lastGroup = item.group || lastGroup;
    const isActive = idx === spotlightActiveIndex;
    return `
      ${groupHeader}
      <button
        type="button"
        data-spotlight-idx="${idx}"
        onmouseenter="setSpotlightActiveIndex(${idx})"
        onclick="executeSpotlightItem(${idx})"
        class="spotlight-item ${isActive ? 'is-spotlight-active' : ''} w-full text-left px-3.5 py-2.5 rounded-xl border border-white/8 hover:border-[#0a84ff]/45 bg-white/[0.02] hover:bg-white/[0.05] transition cursor-pointer flex items-start justify-between gap-3"
      >
        <div class="min-w-0 space-y-0.5">
          <div class="text-sm text-[#f3f1ec] font-medium truncate">${escapeHtmlSafely(item.title)}</div>
          ${item.snippet ? `<div class="text-xs text-white/50 truncate">${escapeHtmlSafely(item.snippet)}</div>` : ''}
        </div>
        <span class="px-2 py-0.5 rounded border font-mono-code text-[9px] shrink-0 ${item.badgeClass}">${item.badge}</span>
      </button>
    `;
  }).join('');
}

function setSpotlightActiveIndex(idx) {
  if (idx === spotlightActiveIndex) return;
  spotlightActiveIndex = Math.max(0, Math.min(idx, Math.max(0, spotlightVisibleItems.length - 1)));
  const container = document.getElementById('global-search-results');
  if (!container) return;
  container.querySelectorAll('[data-spotlight-idx]').forEach((btn) => {
    const isMatch = Number(btn.getAttribute('data-spotlight-idx')) === spotlightActiveIndex;
    btn.classList.toggle('is-spotlight-active', isMatch);
    if (isMatch) btn.scrollIntoView({ block: 'nearest' });
  });
}

function handleGlobalSearchKeydown(event) {
  if (!event) return;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    if (spotlightVisibleItems.length > 0) {
      setSpotlightActiveIndex((spotlightActiveIndex + 1) % spotlightVisibleItems.length);
    }
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    if (spotlightVisibleItems.length > 0) {
      setSpotlightActiveIndex((spotlightActiveIndex - 1 + spotlightVisibleItems.length) % spotlightVisibleItems.length);
    }
  } else if (event.key === 'Enter') {
    event.preventDefault();
    const inp = document.getElementById('global-search-input');
    const rawVal = inp ? inp.value.trim() : '';
    if (spotlightVisibleItems.length === 0 || event.shiftKey) {
      if (rawVal.length >= 2) {
        tryUnlockPrivateSpaceViaSearch(rawVal);
      }
      return;
    }
    if (spotlightVisibleItems.length > 0) {
      executeSpotlightItem(spotlightActiveIndex);
    }
  }
}

let isCheckingPrivateSearchUnlock = false;
async function tryUnlockPrivateSpaceViaSearch(rawCode) {
  if (isCheckingPrivateSearchUnlock) return;
  const code = String(rawCode || '').trim();
  if (!code || code.length < 2) return;
  isCheckingPrivateSearchUnlock = true;
  try {
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/private-unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code })
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json && json.unlocked && json.token) {
      const inp = document.getElementById('global-search-input');
      if (inp) inp.value = '';
      closeGlobalSearchModal(false, true);
      if (typeof loadPrivateSpaceBundle === 'function') {
        await loadPrivateSpaceBundle();
      }
      if (typeof openPrivateSpacePortal === 'function') {
        openPrivateSpacePortal(json);
      }
    }
  } catch (_e) {
  } finally {
    isCheckingPrivateSearchUnlock = false;
  }
}

function executeSpotlightItem(idx) {
  const item = spotlightVisibleItems[idx];
  if (!item) return;
  if (item.kind === 'cmd' && typeof item.run === 'function') {
    closeGlobalSearchModal(false, true);
    item.run();
    return;
  }
  openGlobalSearchResult(item.kind, item.id);
}

function handleGlobalSearchInput(rawQuery) {
  const raw = String(rawQuery || '').trim();
  const cmdOnly = raw.startsWith('>');
  const q = (cmdOnly ? raw.slice(1) : raw).trim().toLowerCase();

  const hits = [];
  const allCmds = getSpotlightQuickCommands();

  if (!q) {
    allCmds.forEach(c => hits.push({ ...c, group: 'Quick Commands' }));
    spotlightVisibleItems = hits;
    spotlightActiveIndex = 0;
    renderSpotlightResultsList();
    return;
  }

  for (const c of allCmds) {
    const hay = `${c.title} ${c.snippet} ${c.keywords || ''}`.toLowerCase();
    if (hay.includes(q)) {
      hits.push({ ...c, group: 'Commands' });
    }
  }

  if (!cmdOnly) {
    const noteLockedOut = typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser();
    if (!noteLockedOut && typeof wsLoadVault === 'function') {
      const vault = wsLoadVault();
      const canSeeDrafts = typeof isAuthorAuthenticated !== 'undefined' && Boolean(isAuthorAuthenticated);
      let nCount = 0;
      for (const n of (vault && Array.isArray(vault.notes) ? vault.notes : [])) {
        const isNoteHidden = typeof wsIsNoteHidden === 'function' ? wsIsNoteHidden(n, vault) : Boolean(n.hidden || n.isDraft);
        if (isNoteHidden && !canSeeDrafts) continue;
        const title = String(n.title || '');
        const zid = String(n.zettelId || '').trim();
        const src = String(n.source || '').trim();
        const stage = String(n.growthStage || '').trim();
        const content = String(n.content || '');
        const tagsStr = typeof zkExtractNoteTags === 'function' ? zkExtractNoteTags(content).join(' ') : '';
        let resolvedStageLabel = stage;
        if (!resolvedStageLabel && typeof wsResolveNoteGrowthTier === 'function' && typeof WS_GROWTH_STAGE_LABELS !== 'undefined') {
          const allNotes = Array.isArray(vault.notes) ? vault.notes : [];
          resolvedStageLabel = WS_GROWTH_STAGE_LABELS[wsResolveNoteGrowthTier(n, allNotes)] || '';
        }
        if (
          title.toLowerCase().includes(q) ||
          zid.toLowerCase().includes(q) ||
          src.toLowerCase().includes(q) ||
          stage.toLowerCase().includes(q) ||
          resolvedStageLabel.toLowerCase().includes(q) ||
          tagsStr.toLowerCase().includes(q) ||
          content.toLowerCase().includes(q)
        ) {
          hits.push({
            kind: 'work',
            group: 'Notes',
            badge: isNoteHidden ? '🔒 HIDDEN' : (n.zettelType === 'hub' ? 'Y · HUB' : 'Y · NOTE'),
            badgeClass: isNoteHidden
              ? 'text-amber-300 border-amber-400/35 bg-amber-500/12'
              : 'text-[#0a84ff] border-[#0a84ff]/35 bg-[#0a84ff]/12',
            id: n.id,
            title: zid ? `${zid} · ${title}` : title,
            snippet: content.replace(/[#*`>\[\]@]/g, '').trim().slice(0, 90)
          });
          nCount += 1;
          if (nCount >= 8) break;
        }
      }
    }

    if (typeof getAllMomentsPosts === 'function') {
      const decodeEntities = (str) => String(str || '')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
      const posts = getAllMomentsPosts();
      let mCount = 0;
      for (const p of posts) {
        if (p.isHidden && !isAuthorAuthenticated) continue;
        const text = decodeEntities(p.text);
        const tag = decodeEntities(p.tag);
        if (text.toLowerCase().includes(q) || tag.toLowerCase().includes(q)) {
          hits.push({
            kind: 'moment',
            group: 'Moments',
            badge: p.isHidden ? '🔒 MOMENT' : 'U · MOMENT',
            badgeClass: p.isHidden
              ? 'text-amber-300 border-amber-400/35 bg-amber-500/12'
              : 'text-[#5ac8fa] border-[#5ac8fa]/35 bg-[#5ac8fa]/12',
            id: String(p.dbId || ''),
            title: `${p.date || 'Moment'} · ${tag}`,
            snippet: text.slice(0, 90)
          });
          mCount += 1;
          if (mCount >= 4) break;
        }
      }
    }

    if (typeof artVinylTracks !== 'undefined' && Array.isArray(artVinylTracks)) {
      let aCount = 0;
      for (const t of artVinylTracks) {
        if (t.hidden && !isAuthorAuthenticated) continue;
        const hay = `${t.title || ''} ${t.artist || ''} ${t.mood || ''} ${t.review || ''}`.toLowerCase();
        if (hay.includes(q)) {
          hits.push({
            kind: 'art',
            group: 'Vinyl Archive',
            badge: t.hidden ? '🔒 VINYL' : 'D · VINYL',
            badgeClass: t.hidden
              ? 'text-amber-300 border-amber-400/35 bg-amber-500/12'
              : 'text-[#ff375f] border-[#ff375f]/35 bg-[#ff375f]/12',
            id: t.id,
            title: `${t.title || 'Untitled'} — ${t.artist || 'Rudy'}`,
            snippet: String(t.review || t.mood || '').slice(0, 90)
          });
          aCount += 1;
          if (aCount >= 6) break;
        }
      }
    }

    if (typeof artPodcastEpisodes !== 'undefined' && Array.isArray(artPodcastEpisodes)) {
      let pCount = 0;
      for (const ep of artPodcastEpisodes) {
        if (!ep || (ep.hidden && !isAuthorAuthenticated)) continue;
        const hay = `${ep.episodeNumber || ''} ${ep.title || ''} ${ep.subtitle || ''} ${ep.summary || ''} ${ep.host || ''} ${ep.transcriptRaw || ''}`.toLowerCase();
        if (hay.includes(q)) {
          hits.push({
            kind: 'podcast',
            group: 'Podcast',
            badge: ep.hidden ? '🔒 PODCAST' : '🎙 PODCAST',
            badgeClass: ep.hidden
              ? 'text-amber-300 border-amber-400/35 bg-amber-500/12'
              : 'text-[#0a84ff] border-[#0a84ff]/35 bg-[#0a84ff]/12',
            id: ep.id,
            title: `${ep.episodeNumber ? ep.episodeNumber + ' · ' : ''}${ep.title || 'Untitled Episode'}`,
            snippet: String(ep.summary || ep.subtitle || ep.transcriptRaw || '').replace(/\s+/g, ' ').slice(0, 90)
          });
          pCount += 1;
          if (pCount >= 6) break;
        }
      }
    }

    if (typeof mentorsList !== 'undefined' && Array.isArray(mentorsList)) {
      let mtCount = 0;
      const gName = typeof getMentorsGalleryTitle === 'function' ? getMentorsGalleryTitle() : 'Guiding Lights';
      for (const mt of mentorsList) {
        if (!mt || (mt.hidden && !isAuthorAuthenticated)) continue;
        const hay = `${mt.name || ''} ${mt.epithet || ''} ${mt.bio || ''} ${mt.workTitle || ''} ${mt.workDesc || ''} ${mt.takeaway || ''}`.toLowerCase();
        if (hay.includes(q)) {
          hits.push({
            kind: 'mentor',
            group: gName,
            badge: mt.hidden ? '🔒 MENTOR' : '✦ MENTOR',
            badgeClass: mt.hidden
              ? 'text-amber-300 border-amber-400/35 bg-amber-500/12'
              : 'text-[#e4d4a7] border-[#e4d4a7]/40 bg-[#e4d4a7]/12',
            id: mt.id,
            title: mt.name || 'Mentor',
            snippet: String(mt.workTitle || mt.epithet || mt.bio || '').slice(0, 90)
          });
          mtCount += 1;
          if (mtCount >= 5) break;
        }
      }
    }

    if (typeof momentHasMoreOnServer !== 'undefined' && momentHasMoreOnServer && typeof fetchAllRemainingMomentsHistory === 'function') {
      hits.push({
        kind: 'cmd',
        group: 'Search Scope',
        badge: 'HISTORY',
        badgeClass: 'text-[#e4d4a7] border-[#e4d4a7]/40 bg-[#e4d4a7]/12',
        title: 'Load all older Moments for full search',
        snippet: 'Fetch remaining archived moments & re-run query',
        run: async () => {
          await fetchAllRemainingMomentsHistory();
          openGlobalSearchModal();
          const inp = document.getElementById('global-search-input');
          if (inp) {
            inp.value = raw;
            handleGlobalSearchInput(raw);
          }
        }
      });
    }
  }

  spotlightVisibleItems = hits;
  spotlightActiveIndex = 0;
  renderSpotlightResultsList();
}

async function openGlobalSearchResult(kind, id) {
  closeGlobalSearchModal(false, true);
  if (kind === 'mentor') {
    if (typeof openMentorDetailLazy === 'function') {
      await openMentorDetailLazy(id);
    }
    return;
  }
  if (kind === 'work') {
    if (typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser()) return;
    if (typeof ensureBookModulesLoaded === 'function') {
      await ensureBookModulesLoaded('work').catch(() => {});
    }
    if (typeof wsHasFetchedCloudVault !== 'undefined' && !wsHasFetchedCloudVault && typeof wsFetchVaultFromR2 === 'function') {
      await Promise.resolve(wsFetchVaultFromR2()).catch(() => {});
    }
    if (id && typeof wsOpenCardFromExternal === 'function') {
      wsOpenCardFromExternal(id);
    }
    await switchChapterDirectly('work');
    if (typeof wsRenderWorkspace === 'function') {
      wsRenderWorkspace({ resetContentScroll: true });
    }
    return;
  }
  if (typeof ensureBookModulesLoaded === 'function') {
    await ensureBookModulesLoaded(kind).catch(() => {});
  }
  if (kind === 'moment') {
    const wasInChapter = currentView === 'chapter';
    if (id && typeof pendingDeepLinkMomentId !== 'undefined') {
      pendingDeepLinkMomentId = id;
    }
    await switchChapterDirectly('moment');
    if (wasInChapter && id && typeof focusMomentCardById === 'function') {
      setTimeout(() => focusMomentCardById(id), 140);
    }
    return;
  }
  if (kind === 'podcast') {
    if (typeof ensureBookModulesLoaded === 'function') {
      await ensureBookModulesLoaded('art').catch(() => {});
    }
    if (typeof hasFetchedPodcastCatalog !== 'undefined' && !hasFetchedPodcastCatalog && typeof fetchArtPodcastCatalog === 'function') {
      await Promise.resolve(fetchArtPodcastCatalog()).catch(() => {});
    }
    if (id && typeof openPodcastEpisodeDetail === 'function') {
      openPodcastEpisodeDetail(id);
    }
    return;
  }
  if (kind === 'art') {
    if (typeof hasFetchedArtCatalog !== 'undefined' && !hasFetchedArtCatalog && typeof fetchArtVinylCatalog === 'function') {
      await Promise.resolve(fetchArtVinylCatalog()).catch(() => {});
    }
    if (typeof artActiveTab !== 'undefined') artActiveTab = 'music';
    if (typeof activePodcastDetailId !== 'undefined') activePodcastDetailId = null;
    if (typeof selectedArtMood !== 'undefined') selectedArtMood = 'ALL';
    if (typeof artHiddenOnly !== 'undefined') artHiddenOnly = false;
    if (id && typeof artActiveFocusTrackId !== 'undefined') artActiveFocusTrackId = id;
    await switchChapterDirectly('art');
    if (id && typeof artFocusTrackById === 'function') {
      requestAnimationFrame(() => artFocusTrackById(id));
    }
  }
}
