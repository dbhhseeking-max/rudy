/* ==========================================================================
   VOLUME Y: YEARNING FOR ART — R2 VINYL ARCHIVE & TOP DYNAMIC CAPSULE PLAYER
   ========================================================================== */

// Yearning for Art — Cloudflare R2 Vinyl Archive & Top Dynamic Capsule State
let artVinylTracks = [];
let hasFetchedArtCatalog = false;
let artHasSyncedAdminCatalog = false;
let artFetchInFlight = false;
let activeVinylId = null;
let extractedVinylId = null; // Tracks which physical vinyl is currently sitting in the top player
let isVinylPlaying = false;
let editingVinylReviewId = null;
let vinylLoopMode = 'all'; // 'all' | 'one' | 'off'
let isTopVinylCollapsed = false;
let isTurntableSheetOpen = false;
let vinylFlightFrame = null;
let lastProgressPaintMs = 0;
let selectedVinylAudioFile = null;
let selectedVinylCoverFile = null;
let selectedArtMood = 'ALL';
let artHiddenOnly = false;
let newVinylHidden = false;
let artGenresExpanded = false;
let artGenreManagerOpen = false;
let artEditingMoodTarget = '';
let artPendingDeleteMood = '';
let artMoodManagerMsg = '';
let artMoodManagerTone = 'muted';
let selectedEditVinylCoverFile = null;
let mediaSessionHandlersBound = false;
let vinylSleepTimerMode = 'off'; // 'off' | '15' | '30' | '45' | 'track'
let vinylSleepEndMs = 0;
let vinylSleepIntervalId = null;
let vinylSleepFadeTimerId = null;
let vinylSleepBaseVolume = 0.85;
const vinylCoverRgbCache = new Map();

// Apple iOS Glass Dual-Mode Art State (Wheel + Cover Flow) & Acoustic Ruler
let artUploadDrawerOpen = false;
let artOpenMenuTrackId = null;
let artActiveFocusTrackId = null;
let artWheelPos = 0;
let artWheelTarget = 0;
let artWheelRafId = null;
let artWheelLastIdx = -1;
let artWheelScrubbing = false;
let artWheelDeltaAccum = 0;
let artWheelLastScrollMs = 0;
let artStageIdx = 0;
let artCfDeltaAccum = 0;
let artCfLastScrollMs = 0;
const ART_RULER_TICK_COUNT = 40;
const artRulerSmoothed = new Float32Array(ART_RULER_TICK_COUNT);
let artRulerDecayRafId = null;
let artRulerAccentRgb = '10, 132, 255';
let artDocClickBound = false;
let artReviewModalTrackId = null;
let artReviewModalHideTimer = null;
let artWheelSuppressClickUntil = 0;
const artPreloadedCoverUrls = new Set();

// Podcast & Shared Audio Kind State (shares #vinyl-audio-engine safely)
let artActiveTab = 'music'; // 'music' | 'podcast'
let activeAudioKind = 'music'; // 'music' | 'podcast'
let artPodcastEpisodes = [];
let hasFetchedPodcastCatalog = false;
let artHasSyncedAdminPodcasts = false;
let podcastFetchInFlight = false;
let activePodcastId = null;
let activePodcastDetailId = null;
let podcastHiddenOnly = false;
let podcastUploadDrawerOpen = false;
let editingPodcastEpisodeId = null;
let podcastOpenMenuId = null;
let podcastPlaybackRate = 1.0;
const PODCAST_RATES = [1, 1.25, 1.5, 2];
const PODCAST_PROGRESS_KEY = 'rudy_podcast_progress_v1';
let selectedPodcastAudioFile = null;
let selectedPodcastCoverFile = null;
let selectedEditPodcastCoverFile = null;
let newPodcastHidden = false;
let newPodcastLinkedNoteIds = [];
let editPodcastLinkedNoteIds = [];
let podcastNoteSearch = '';
let podcastNotePickerOpen = false;
let editPodcastNotePickerOpen = false;
let podcastTranscriptAutoFollow = true;
let podcastIgnoreScrollUntil = 0;
let podcastActiveParaIdx = -1;
let podcastLastProgressSaveMs = 0;
let podcastChapterMenuOpen = false;
let podcastDocClickBound = false;
let podcastScrollListenerBound = false;
let podcastCurrentCoverRgb = '10, 132, 255';
let podcastPendingStartSec = null;

function artPreloadNeighborCovers(visible, activeIdx) {
  if (!Array.isArray(visible) || visible.length <= 1) return;
  const total = visible.length;
  const idxs = total >= 4
    ? [wrapWheelIndex(activeIdx - 1, total), wrapWheelIndex(activeIdx + 1, total)]
    : [activeIdx - 1, activeIdx + 1].filter(i => i >= 0 && i < total);
  idxs.forEach(i => {
    const tr = visible[i];
    const url = tr && tr.coverUrl ? String(tr.coverUrl).trim() : '';
    if (!url || artPreloadedCoverUrls.has(url)) return;
    const safeUrl = typeof sanitizeSafeMediaUrl === 'function' ? sanitizeSafeMediaUrl(url) : url;
    if (!safeUrl) return;
    artPreloadedCoverUrls.add(url);
    const img = new Image();
    img.decoding = 'async';
    img.src = safeUrl;
  });
}

function artFocusTrackById(trackId) {
  if (!trackId) return false;
  const visible = getVisibleArtTracks();
  const idx = visible.findIndex(t => t && String(t.id) === String(trackId));
  if (idx < 0) return false;
  artActiveFocusTrackId = visible[idx].id;
  if (getEffectiveArtLayoutMode() === 'coverflow') {
    artRollCoverFlowTo(idx);
  } else {
    artRollWheelTo(idx, { linear: true });
  }
  return true;
}

function getVisibleArtTracks() {
  if (!Array.isArray(artVinylTracks) || artVinylTracks.length === 0) return [];
  const basePool = isAuthorAuthenticated
    ? artVinylTracks.slice()
    : artVinylTracks.filter(t => t && !t.hidden);
  if (isAuthorAuthenticated && artHiddenOnly) {
    return basePool.filter(t => Boolean(t && t.hidden));
  }
  const selectedLower = selectedArtMood === 'ALL' ? 'ALL' : String(selectedArtMood || '').trim().toLowerCase();
  if (selectedLower === 'ALL') return basePool;
  const stats = getArtMoodStats();
  const match = stats.find(item => item.key === selectedLower);
  if (!match) {
    selectedArtMood = 'ALL';
    return basePool;
  }
  return basePool.filter(t => String((t && t.mood) || '').trim().replace(/\s+/g, ' ').toLowerCase() === match.key);
}

function getEffectiveArtLayoutMode() {
  return typeof getArtLayoutMode === 'function' ? getArtLayoutMode() : 'wheel';
}

function setArtLayoutMode(nextMode) {
  if (!isAuthorAuthenticated) return;
  const clean = nextMode === 'coverflow' ? 'coverflow' : 'wheel';
  if (getEffectiveArtLayoutMode() === clean) return;

  const visible = getVisibleArtTracks();
  const currentIdx = getEffectiveArtLayoutMode() === 'wheel' ? Math.round(artWheelPos) : artStageIdx;
  const focused = visible[Math.max(0, Math.min(visible.length - 1, currentIdx))];
  if (focused) artActiveFocusTrackId = focused.id;

  artOpenMenuTrackId = null;
  if (typeof siteConfig === 'object' && siteConfig) {
    siteConfig.artLayoutMode = clean;
  }
  if (typeof persistSiteConfigLocal === 'function') {
    persistSiteConfigLocal();
  }
  if (currentView === 'chapter' && activeBookId === 'art') {
    renderChapterContent('art');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
  if (typeof saveSiteConfigToR2 === 'function') {
    saveSiteConfigToR2({ artLayoutMode: clean }).catch((err) => {
      console.warn('Art layout sync skipped:', err);
    });
  }
}

function toggleArtUploadDrawer(forceState) {
  if (!isAuthorAuthenticated) return;
  artUploadDrawerOpen = typeof forceState === 'boolean' ? forceState : !artUploadDrawerOpen;
  artOpenMenuTrackId = null;
  if (currentView === 'chapter' && activeBookId === 'art') {
    renderChapterContent('art');
    setTimeout(() => {
      syncButterflyToCloseButton(false);
      if (artUploadDrawerOpen) {
        const inp = document.getElementById('vinyl-title-input');
        if (inp) inp.focus();
      }
    }, 60);
  }
}

function toggleArtTrackMenu(trackId, evt) {
  if (evt) {
    evt.preventDefault();
    evt.stopPropagation();
  }
  if (!isAuthorAuthenticated) return;
  artOpenMenuTrackId = artOpenMenuTrackId === trackId ? null : trackId;
  document.querySelectorAll('.art-more-popover').forEach((pop) => {
    const match = pop.getAttribute('data-menu-track-id') === artOpenMenuTrackId;
    pop.classList.toggle('is-open', match);
  });
}

function closeArtTrackMenus() {
  if (!artOpenMenuTrackId) return;
  artOpenMenuTrackId = null;
  document.querySelectorAll('.art-more-popover.is-open').forEach((pop) => {
    pop.classList.remove('is-open');
  });
}

function ensureArtDocClickListener() {
  if (artDocClickBound) return;
  artDocClickBound = true;
  document.addEventListener('click', (e) => {
    if (!artOpenMenuTrackId) return;
    if (e.target && e.target.closest && e.target.closest('.art-more-wrap')) return;
    closeArtTrackMenus();
  });
}

function boostCoverRgbForRuler(rgbTriplet, isLight = false) {
  const parts = String(rgbTriplet || '').split(',').map(v => Math.max(0, Math.min(255, Number(v.trim()) || 0)));
  let r = parts.length === 3 ? parts[0] : 10;
  let g = parts.length === 3 ? parts[1] : 132;
  let b = parts.length === 3 ? parts[2] : 255;

  const r1 = r / 255;
  const g1 = g / 255;
  const b1 = b / 255;
  const maxC = Math.max(r1, g1, b1);
  const minC = Math.min(r1, g1, b1);
  const delta = maxC - minC;
  const sat = maxC > 0 ? delta / maxC : 0;
  const luma = 0.299 * r1 + 0.587 * g1 + 0.114 * b1;

  // Grayscale / B&W / near-black / near-white covers blend into a crisp luminous pearl-blue
  if (sat < 0.14 || maxC < 0.12 || minC > 0.92) {
    const tR = isLight ? 0 : 125;
    const tG = isLight ? 122 : 196;
    const tB = isLight ? 255 : 255;
    return `${Math.round(r * 0.2 + tR * 0.8)}, ${Math.round(g * 0.2 + tG * 0.8)}, ${Math.round(b * 0.2 + tB * 0.8)}`;
  }

  // Clamp luminance gently so vivid album hues read crisply against dark or light glass
  const minLuma = isLight ? 0.30 : 0.46;
  const maxLuma = isLight ? 0.56 : 0.78;
  let targetLuma = luma;
  if (luma < minLuma) targetLuma = minLuma;
  if (luma > maxLuma) targetLuma = maxLuma;

  if (targetLuma !== luma && luma > 0.001) {
    if (targetLuma > luma) {
      const lift = (targetLuma - luma) / (1 - luma);
      r = Math.round(r + (255 - r) * lift);
      g = Math.round(g + (255 - g) * lift);
      b = Math.round(b + (255 - b) * lift);
    } else {
      const scale = targetLuma / luma;
      r = Math.round(r * scale);
      g = Math.round(g * scale);
      b = Math.round(b * scale);
    }
  }

  r = Math.max(0, Math.min(255, r));
  g = Math.max(0, Math.min(255, g));
  b = Math.max(0, Math.min(255, b));
  return `${r}, ${g}, ${b}`;
}

function syncArtRulerAccentColor(track) {
  if (!track) return;
  const isLight = document.documentElement.classList.contains('theme-light');
  extractDominantRgbFromCover(track.coverUrl, track.accent, (rawRgb) => {
    const boosted = boostCoverRgbForRuler(rawRgb, isLight);
    artRulerAccentRgb = boosted;
    document.documentElement.style.setProperty('--art-ruler-rgb', boosted);
    const shell = document.getElementById('art-stage-shell');
    if (shell) shell.style.setProperty('--art-ruler-rgb', boosted);
    if (typeof syncNoteAstrolabeAccentColor === 'function') syncNoteAstrolabeAccentColor();
  });
}

function getArtTrackForRulerAccent() {
  const visible = getVisibleArtTracks();
  if (visible.length === 0) return null;
  if (isVinylPlaying && activeVinylId) {
    const playing = artVinylTracks.find(t => t.id === activeVinylId);
    if (playing) return playing;
  }
  const mode = getEffectiveArtLayoutMode();
  const idx = mode === 'coverflow' ? artStageIdx : Math.round(artWheelPos);
  return visible[Math.max(0, Math.min(visible.length - 1, idx))] || visible[0];
}

function setArtMoodFilter(mood) {
  selectedArtMood = mood ? String(mood).trim() : 'ALL';
  artHiddenOnly = false;
  if (currentView === 'chapter' && activeBookId === 'art') {
    renderChapterContent('art');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
}

function toggleArtHiddenFilter() {
  if (!isAuthorAuthenticated) return;
  artHiddenOnly = !artHiddenOnly;
  if (artHiddenOnly) {
    selectedArtMood = 'ALL';
    artGenresExpanded = false;
  }
  if (currentView === 'chapter' && activeBookId === 'art') {
    renderChapterContent('art');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
}

async function toggleArtTrackHidden(trackId) {
  if (!ensureSupabaseClient() || !isAuthorAuthenticated || !trackId) return;
  const target = artVinylTracks.find(t => String(t.id) === String(trackId));
  if (!target) return;
  const nextHidden = !Boolean(target.hidden);
  const updatedTracks = artVinylTracks.map(t =>
    String(t.id) === String(trackId) ? { ...t, hidden: nextHidden } : t
  );
  try {
    await saveArtVinylCatalogToR2(updatedTracks);
    artVinylTracks = updatedTracks;
    if (artHiddenOnly && !artVinylTracks.some(t => Boolean(t && t.hidden))) {
      artHiddenOnly = false;
    }
    renderChapterContent('art');
    syncTopCapsuleVisuals();
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  } catch (err) {
    console.error('Toggle track visibility failed:', err);
  }
}

function toggleArtGenreBarExpand() {
  artGenresExpanded = !artGenresExpanded;
  if (!artGenresExpanded) {
    artGenreManagerOpen = false;
    artEditingMoodTarget = '';
    artPendingDeleteMood = '';
  }
  if (currentView === 'chapter' && activeBookId === 'art') {
    renderChapterContent('art');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
}

function toggleArtGenreManager(forceExpand = false) {
  if (!isAuthorAuthenticated) return;
  if (forceExpand) {
    artGenresExpanded = true;
    artGenreManagerOpen = true;
  } else {
    artGenreManagerOpen = !artGenreManagerOpen;
  }
  if (!artGenreManagerOpen) {
    artEditingMoodTarget = '';
    artPendingDeleteMood = '';
  } else if (!artEditingMoodTarget) {
    const firstGenre = getArtMoodStats()[0];
    if (firstGenre) artEditingMoodTarget = firstGenre.label;
  }
  artMoodManagerMsg = '';
  if (currentView === 'chapter' && activeBookId === 'art') {
    renderChapterContent('art');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
}

function selectArtMoodToManage(moodLabel) {
  artEditingMoodTarget = String(moodLabel || '').trim();
  artPendingDeleteMood = '';
  artMoodManagerMsg = '';
  if (currentView === 'chapter' && activeBookId === 'art') {
    renderChapterContent('art');
    setTimeout(() => {
      const inp = document.getElementById('art-mood-merge-input');
      if (inp) inp.focus();
    }, 40);
  }
}

async function renameOrMergeArtMood(event) {
  if (event) event.preventDefault();
  if (!isAuthorAuthenticated || !artEditingMoodTarget) return;

  const inputEl = document.getElementById('art-mood-merge-input');
  const rawNext = inputEl ? inputEl.value.trim().replace(/\s+/g, ' ').slice(0, 40) : '';
  if (!rawNext) {
    artMoodManagerMsg = 'Please enter a valid target genre (e.g. INDIE POP).';
    artMoodManagerTone = 'err';
    renderChapterContent('art');
    return;
  }

  const stats = getArtMoodStats();
  const existingCanonical = stats.find(item => item.key === rawNext.toLowerCase());
  const finalTargetMood = existingCanonical && existingCanonical.label.toLowerCase() !== artEditingMoodTarget.toLowerCase()
    ? existingCanonical.label
    : rawNext;

  if (finalTargetMood === artEditingMoodTarget) {
    artMoodManagerMsg = 'Target genre is identical to the current genre.';
    artMoodManagerTone = 'muted';
    renderChapterContent('art');
    return;
  }

  const oldLower = artEditingMoodTarget.toLowerCase();
  let changedCount = 0;
  const nextTracks = artVinylTracks.map((t) => {
    const curMood = String((t && t.mood) || '').trim().replace(/\s+/g, ' ');
    if (curMood.toLowerCase() === oldLower) {
      changedCount += 1;
      return { ...t, mood: finalTargetMood };
    }
    return t;
  });

  if (changedCount === 0) {
    artMoodManagerMsg = 'No vinyl tracks use that genre.';
    artMoodManagerTone = 'err';
    renderChapterContent('art');
    return;
  }

  artMoodManagerMsg = `Updating ${changedCount} track(s)...`;
  artMoodManagerTone = 'muted';
  renderChapterContent('art');

  try {
    await saveArtVinylCatalogToR2(nextTracks);
    artVinylTracks = nextTracks;
    if (selectedArtMood.toLowerCase() === oldLower) {
      selectedArtMood = finalTargetMood;
    }
    artMoodManagerMsg = `✓ Merged ${artEditingMoodTarget} → ${finalTargetMood} (${changedCount} track${changedCount > 1 ? 's' : ''})`;
    artMoodManagerTone = 'ok';
    artEditingMoodTarget = finalTargetMood;
    artPendingDeleteMood = '';
    refreshTopVinylDockUi();
  } catch (err) {
    artMoodManagerMsg = `Merge failed: ${err.message || 'retry'}`;
    artMoodManagerTone = 'err';
  }
  renderChapterContent('art');
  if (typeof syncFolioDockRail === 'function') syncFolioDockRail();
}

async function deleteArtMoodAcrossTracks(moodLabel) {
  if (!isAuthorAuthenticated || !moodLabel) return;
  if (artPendingDeleteMood !== moodLabel) {
    artPendingDeleteMood = moodLabel;
    renderChapterContent('art');
    return;
  }

  const oldLower = moodLabel.toLowerCase();
  let changedCount = 0;
  const nextTracks = artVinylTracks.map((t) => {
    const curMood = String((t && t.mood) || '').trim().replace(/\s+/g, ' ');
    if (curMood.toLowerCase() === oldLower) {
      changedCount += 1;
      return { ...t, mood: '' };
    }
    return t;
  });

  if (changedCount === 0) {
    artPendingDeleteMood = '';
    artMoodManagerMsg = 'No vinyl tracks use that genre.';
    artMoodManagerTone = 'err';
    renderChapterContent('art');
    return;
  }

  artMoodManagerMsg = `Removing ${moodLabel} from ${changedCount} track(s)...`;
  artMoodManagerTone = 'muted';
  renderChapterContent('art');

  try {
    await saveArtVinylCatalogToR2(nextTracks);
    artVinylTracks = nextTracks;
    if (selectedArtMood.toLowerCase() === oldLower) {
      selectedArtMood = 'ALL';
    }
    artPendingDeleteMood = '';
    artEditingMoodTarget = '';
    artMoodManagerMsg = `✓ Removed ${moodLabel} from ${changedCount} track${changedCount > 1 ? 's' : ''}`;
    artMoodManagerTone = 'ok';
    refreshTopVinylDockUi();
  } catch (err) {
    artPendingDeleteMood = '';
    artMoodManagerMsg = `Delete failed: ${err.message || 'retry'}`;
    artMoodManagerTone = 'err';
  }
  renderChapterContent('art');
  if (typeof syncFolioDockRail === 'function') syncFolioDockRail();
}

/**
 * Aggregates existing Mood / Genre tags case-insensitively, picking the most
 * frequent casing as the canonical display label so "Jazz" and "jazz" never split.
 */
function getArtMoodStats(tracks = artVinylTracks) {
  const buckets = new Map();
  (tracks || []).forEach((t) => {
    const raw = String((t && t.mood) || '').trim().replace(/\s+/g, ' ');
    if (!raw) return;
    const key = raw.toLowerCase();
    let entry = buckets.get(key);
    if (!entry) {
      entry = { key, total: 0, variants: new Map() };
      buckets.set(key, entry);
    }
    entry.total += 1;
    entry.variants.set(raw, (entry.variants.get(raw) || 0) + 1);
  });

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
 * Reuses the existing canonical casing if a typed Mood/Genre matches case-insensitively.
 */
function resolveCanonicalArtMood(rawMood) {
  const clean = String(rawMood || '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'VINYL ARCHIVE';
  const match = getArtMoodStats().find(item => item.key === clean.toLowerCase());
  return match ? match.label : clean;
}

function buildArtMoodQuickPickHtml(inputId, currentValue = '') {
  const stats = getArtMoodStats();
  if (stats.length === 0) return '';
  const curLower = String(currentValue || '').trim().toLowerCase();
  return `
    <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
      <span class="font-mono-code text-[10px] text-white/40 uppercase mr-0.5">Reuse Genre:</span>
      ${stats.map((item) => {
        const isSelected = curLower && curLower === item.key;
        return `
          <button
            type="button"
            onclick="applyArtMoodPreset('${escapeHtmlSafely(inputId)}', '${escapeHtmlSafely(item.label)}', this)"
            class="js-art-mood-chip px-2.5 py-0.5 rounded-full border text-[11px] transition cursor-pointer ${
              isSelected
                ? 'border-[#0a84ff]/70 bg-[#0a84ff]/20 text-[#0a84ff]'
                : 'border-white/15 bg-white/[0.04] text-white/65 hover:text-[#0a84ff] hover:border-[#0a84ff]/45'
            }"
            data-mood-chip="${escapeHtmlSafely(item.key)}"
          >${escapeHtmlSafely(item.label)}</button>
        `;
      }).join('')}
      ${isAuthorAuthenticated ? `
        <button
          type="button"
          onclick="toggleArtGenreManager(true)"
          class="px-2.5 py-0.5 rounded-full border border-white/15 bg-white/[0.04] hover:border-[#0a84ff]/55 text-[11px] text-[#0a84ff] transition cursor-pointer"
          title="Rename, merge, or delete Art genres"
        >Manage</button>
      ` : ''}
    </div>
  `;
}

function applyArtMoodPreset(inputId, moodLabel, btnEl) {
  const input = document.getElementById(inputId);
  if (input) {
    input.value = moodLabel;
  }
  const container = btnEl ? btnEl.parentElement : null;
  if (container) {
    const targetLower = String(moodLabel || '').toLowerCase();
    container.querySelectorAll('.js-art-mood-chip').forEach((chip) => {
      const isMatch = chip.getAttribute('data-mood-chip') === targetLower;
      chip.className = `js-art-mood-chip px-2.5 py-0.5 rounded-full border text-[11px] transition cursor-pointer ${
        isMatch
          ? 'border-[#0a84ff]/70 bg-[#0a84ff]/20 text-[#0a84ff]'
          : 'border-white/15 bg-white/[0.04] text-white/65 hover:text-[#0a84ff] hover:border-[#0a84ff]/45'
      }`;
    });
  }
}

function handleEditVinylCoverPick(event, trackId) {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;
  selectedEditVinylCoverFile = file;
  const labelEl = document.getElementById(`vinyl-edit-cover-name-${trackId}`);
  if (labelEl) labelEl.textContent = `New cover: ${file.name}`;
  if (typeof warnIfUnsupportedHeicFiles === 'function') {
    warnIfUnsupportedHeicFiles([file], (msg) => {
      if (labelEl) labelEl.textContent = msg;
    });
  }
}

function syncArtMediaSession(track) {
  if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
  try {
    if (activeAudioKind === 'podcast' && activePodcastId) {
      const ep = artPodcastEpisodes.find(e => String(e.id) === String(activePodcastId));
      if (!ep) return;
      const safeCover = sanitizeSafeMediaUrl(ep.coverUrl);
      navigator.mediaSession.metadata = new MediaMetadata({
        title: ep.title || 'Untitled Episode',
        artist: ep.host || 'Rudy',
        album: ep.subtitle || 'Podcast · StudyEnglishWith.me',
        artwork: safeCover ? [{ src: safeCover }] : []
      });
      navigator.mediaSession.playbackState = isVinylPlaying ? 'playing' : 'paused';
      return;
    }
    if (!track) {
      navigator.mediaSession.metadata = null;
      return;
    }
    const safeCover = sanitizeSafeMediaUrl(track.coverUrl);
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title || 'Untitled',
      artist: track.artist || 'Curated by Rudy',
      album: 'Dreaming in Art · StudyEnglishWith.me',
      artwork: safeCover ? [{ src: safeCover }] : []
    });
    navigator.mediaSession.playbackState = isVinylPlaying ? 'playing' : 'paused';
  } catch (_e) {}
}

function syncMediaSessionHandlersForKind() {
  if (!('mediaSession' in navigator)) return;
  const audio = document.getElementById('vinyl-audio-engine');
  try {
    navigator.mediaSession.setActionHandler('play', () => {
      if (!isVinylPlaying) toggleVinylPlayPause();
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      if (isVinylPlaying) toggleVinylPlayPause();
    });
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (audio && Number.isFinite(details && details.seekTime) && Number.isFinite(audio.duration)) {
        audio.currentTime = Math.max(0, Math.min(audio.duration, details.seekTime));
        syncVinylProgressOnly(true);
      }
    });
    if (activeAudioKind === 'podcast') {
      navigator.mediaSession.setActionHandler('previoustrack', null);
      navigator.mediaSession.setActionHandler('nexttrack', null);
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        seekPodcastByDelta(-Math.abs((details && details.seekOffset) || 15));
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        seekPodcastByDelta(Math.abs((details && details.seekOffset) || 15));
      });
    } else {
      navigator.mediaSession.setActionHandler('seekbackward', null);
      navigator.mediaSession.setActionHandler('seekforward', null);
      navigator.mediaSession.setActionHandler('previoustrack', () => playAdjacentVinyl(-1));
      navigator.mediaSession.setActionHandler('nexttrack', () => playAdjacentVinyl(1));
    }
  } catch (_e) {}
}

function ensureMediaSessionActionHandlers() {
  if (!('mediaSession' in navigator)) return;
  mediaSessionHandlersBound = true;
  syncMediaSessionHandlersForKind();
}

/**
 * Builds the Yearning for Art page:
 * Pure Vinyl Record Collection stored in Cloudflare R2 (audio + optional cover + Rudy's custom music reviews).
 */
function buildArtOrbitButterflySvg(uid) {
  return `
    <div class="butterfly-3d-stage">
      <div class="butterfly-wing-pane wing-left">
        <svg viewBox="0 0 50 100" class="w-full h-full overflow-visible">
          <defs>
            <linearGradient id="aoUL_${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#fff9e8" stop-opacity="0.98" />
              <stop offset="55%" stop-color="#e4d4a7" stop-opacity="0.92" />
              <stop offset="100%" stop-color="#b89b5e" stop-opacity="0.95" />
            </linearGradient>
          </defs>
          <path d="M48.5 47 C33 17, 6 15, 10 42 C13 55, 33 56, 48.5 52 Z" fill="url(#aoUL_${uid})" stroke="#fffdf7" stroke-width="1"/>
          <path d="M48.5 52 C33 56, 16 68, 24 82 C31 91, 44 76, 48.5 58 Z" fill="url(#aoUL_${uid})" opacity="0.9"/>
        </svg>
      </div>
      <div class="butterfly-wing-pane wing-right">
        <svg viewBox="50 0 50 100" class="w-full h-full overflow-visible">
          <defs>
            <linearGradient id="aoUR_${uid}" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#fff9e8" stop-opacity="0.98" />
              <stop offset="55%" stop-color="#e4d4a7" stop-opacity="0.92" />
              <stop offset="100%" stop-color="#b89b5e" stop-opacity="0.95" />
            </linearGradient>
          </defs>
          <path d="M51.5 47 C67 17, 94 15, 90 42 C87 55, 67 56, 51.5 52 Z" fill="url(#aoUR_${uid})" stroke="#fffdf7" stroke-width="1"/>
          <path d="M51.5 52 C67 56, 84 68, 76 82 C69 91, 56 76, 51.5 58 Z" fill="url(#aoUR_${uid})" opacity="0.9"/>
        </svg>
      </div>
      <div class="butterfly-body-pane">
        <svg viewBox="0 0 100 100" class="w-full h-full overflow-visible">
          <ellipse cx="50" cy="52" rx="2.1" ry="12" fill="#3a2f1d" />
        </svg>
      </div>
    </div>
  `;
}

/**
 * Deterministic generative champagne-gold butterfly seal for each vinyl track.
 * Uses FNV-1a 32-bit hash (<0.1ms, 0 network/storage cost) so every song owns a unique filigree + BF-XXX code.
 */
function buildTrackButterflySealSvg(track, sizePx = 22) {
  const seedStr = `${(track && track.id) || ''}|${(track && track.title) || ''}|${(track && track.artist) || ''}`;
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const serialNum = 100 + (h % 900);
  const code = `BF-${serialNum}`;

  const uTipY = 12 + ((h >>> 3) % 10);
  const uSpreadX = 6 + ((h >>> 7) % 7);
  const uMidY = 39 + ((h >>> 11) % 7);
  const lSpreadX = 16 + ((h >>> 15) % 9);
  const lTipY = 74 + ((h >>> 19) % 10);
  const veinStyle = (h >>> 23) % 3;
  const dotX = 24 + ((h >>> 25) % 11);
  const dotY = 31 + ((h >>> 28) % 9);
  const accentTint = sanitizeHexColor(track && track.accent, '#e4d4a7');

  const leftUpper = `M48.5 47 C34 ${uTipY}, ${uSpreadX} ${uTipY + 6}, ${uSpreadX + 4} ${uMidY} C${uSpreadX + 9} 55, 33 55, 48.5 52 Z`;
  const rightUpper = `M51.5 47 C66 ${uTipY}, ${100 - uSpreadX} ${uTipY + 6}, ${96 - uSpreadX} ${uMidY} C${91 - uSpreadX} 55, 67 55, 51.5 52 Z`;
  const leftLower = `M48.5 52 C33 56, ${lSpreadX} 67, ${lSpreadX + 6} ${lTipY} C${lSpreadX + 14} ${lTipY + 7}, 44 74, 48.5 58 Z`;
  const rightLower = `M51.5 52 C67 56, ${100 - lSpreadX} 67, ${94 - lSpreadX} ${lTipY} C${86 - lSpreadX} ${lTipY + 7}, 56 74, 51.5 58 Z`;

  let detailMarkup = '';
  if (veinStyle === 0) {
    detailMarkup = `<circle cx="${dotX}" cy="${dotY}" r="2.4" fill="${accentTint}" opacity="0.85"/><circle cx="${100 - dotX}" cy="${dotY}" r="2.4" fill="${accentTint}" opacity="0.85"/>`;
  } else if (veinStyle === 1) {
    detailMarkup = `<path d="M47 49 Q31 35 ${dotX - 4} ${dotY} M53 49 Q69 35 ${104 - dotX} ${dotY}" stroke="${accentTint}" stroke-width="1.4" fill="none" opacity="0.85"/><circle cx="${dotX + 3}" cy="${dotY + 28}" r="1.8" fill="#fff8e6" opacity="0.85"/><circle cx="${97 - dotX}" cy="${dotY + 28}" r="1.8" fill="#fff8e6" opacity="0.85"/>`;
  } else {
    detailMarkup = `<polygon points="${dotX},${dotY - 2.6} ${dotX + 2.4},${dotY} ${dotX},${dotY + 2.6} ${dotX - 2.4},${dotY}" fill="${accentTint}" opacity="0.88"/><polygon points="${100 - dotX},${dotY - 2.6} ${102.4 - dotX},${dotY} ${100 - dotX},${dotY + 2.6} ${97.6 - dotX},${dotY}" fill="${accentTint}" opacity="0.88"/>`;
  }

  const svg = `<svg width="${sizePx}" height="${sizePx}" viewBox="0 0 100 100" class="vinyl-seal-svg shrink-0" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" stroke-opacity="0.28" stroke-width="1.6" stroke-dasharray="3 3"/><path d="${leftUpper}" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="2.2"/><path d="${rightUpper}" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="2.2"/><path d="${leftLower}" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="2"/><path d="${rightLower}" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="2"/>${detailMarkup}<line x1="50" y1="36" x2="50" y2="65" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;
  return { svg, code };
}

function buildArtTrackSleeveMarkup(track, numStr, isInPlayer) {
  const safeTitle = escapeHtmlSafely(track.title || 'Untitled');
  const sleeveAccent = sanitizeHexColor(track.accent, '#304966');
  const safeCoverUrl = sanitizeSafeMediaUrl(track.coverUrl);
  const fallbackMarkup = `<div class="art-sleeve-fallback w-full h-full p-3 flex flex-col justify-between text-left" style="background: linear-gradient(145deg, ${sleeveAccent}, #141922);">
    <span data-sleeve-tag="${track.id}" class="font-mono-code text-[9px] tracking-[0.14em] text-white/75 uppercase">${isInPlayer ? 'ON DECK' : `SIDE A · ${numStr}`}</span>
    <span class="font-serif-editorial italic text-sm text-white/95 leading-snug line-clamp-2">${safeTitle}</span>
  </div>`;
  if (safeCoverUrl) {
    return `${fallbackMarkup}<img src="${escapeHtmlSafely(safeCoverUrl)}" alt="${safeTitle}" loading="lazy" decoding="async" onload="this.classList.add('is-img-loaded')" onerror="this.remove();" class="fade-media-img absolute inset-0 w-full h-full object-cover" />`;
  }
  return fallbackMarkup;
}

function buildArtDiscLabelMarkup(track) {
  const sleeveAccent = sanitizeHexColor(track.accent, '#304966');
  const safeCoverUrl = sanitizeSafeMediaUrl(track.coverUrl);
  if (safeCoverUrl) {
    return `<img src="${escapeHtmlSafely(safeCoverUrl)}" alt="" loading="lazy" decoding="async" onload="this.classList.add('is-img-loaded')" onerror="this.style.display='none'; this.classList.add('is-img-loaded');" class="fade-media-img w-full h-full object-cover rounded-full" />`;
  }
  return `<span class="w-full h-full rounded-full block" style="background-color: ${sleeveAccent};"></span>`;
}

function buildArtAdminMenuHtml(trackId, alignUp = false) {
  if (!isAuthorAuthenticated) return '';
  const isOpen = artOpenMenuTrackId === trackId;
  const track = artVinylTracks.find(t => String(t.id) === String(trackId));
  const isHidden = Boolean(track && track.hidden);
  return `
    <div class="art-more-wrap">
      <button
        type="button"
        class="art-more-btn"
        aria-label="Track options"
        aria-expanded="${isOpen ? 'true' : 'false'}"
        onclick="toggleArtTrackMenu('${trackId}', event)"
      >
        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8"></circle>
          <circle cx="12" cy="12" r="1.8"></circle>
          <circle cx="19" cy="12" r="1.8"></circle>
        </svg>
      </button>
      <div class="art-more-popover ${isOpen ? 'is-open' : ''} ${alignUp ? 'is-up' : ''}" data-menu-track-id="${trackId}">
        <button type="button" class="art-more-item" onclick="closeArtTrackMenus(); toggleArtTrackHidden('${trackId}')">
          ${isHidden ? '👁 Unhide Track' : '🔒 Hide Track'}
        </button>
        <button type="button" class="art-more-item" onclick="closeArtTrackMenus(); toggleEditVinylReview('${trackId}')">
          Edit Track
        </button>
        <button type="button" class="art-more-item is-danger" data-confirm="false" onclick="deleteVinylTrack('${trackId}', this)">
          Delete
        </button>
      </div>
    </div>
  `;
}

function buildArtInlineEditorHtml(track) {
  const safeTitle = escapeHtmlSafely(track.title || 'Untitled');
  const safeArtist = escapeHtmlSafely(track.artist || 'Curated by Rudy');
  const safeMood = escapeHtmlSafely(track.mood || '');
  const safeReview = escapeHtmlSafely(track.review || '');
  return `
    <div class="art-inline-editor">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <input
          id="vinyl-inline-title-editor-${track.id}"
          type="text"
          maxlength="100"
          value="${safeTitle}"
          placeholder="Track Title"
          class="art-glass-input"
        />
        <input
          id="vinyl-inline-artist-editor-${track.id}"
          type="text"
          maxlength="80"
          value="${safeArtist}"
          placeholder="Artist"
          class="art-glass-input"
        />
        <input
          id="vinyl-inline-mood-editor-${track.id}"
          type="text"
          maxlength="48"
          list="vinyl-mood-suggestions"
          value="${safeMood}"
          placeholder="Genre"
          class="art-glass-input"
        />
      </div>
      ${buildArtMoodQuickPickHtml(`vinyl-inline-mood-editor-${track.id}`, track.mood || '')}
      <div class="flex flex-wrap items-center gap-2">
        <label class="art-toolbar-pill cursor-pointer">
          <span>Replace Cover</span>
          <input type="file" accept="image/*" onchange="handleEditVinylCoverPick(event, '${track.id}')" class="hidden" />
        </label>
        <label class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/12 bg-white/[0.04] text-[11px] font-mono-code text-amber-300/90 cursor-pointer">
          <input id="vinyl-inline-hidden-editor-${track.id}" type="checkbox" ${track.hidden ? 'checked' : ''} class="accent-amber-400" />
          <span>🔒 Hidden (Only Me)</span>
        </label>
        <span id="vinyl-edit-cover-name-${track.id}" class="art-muted-meta truncate"></span>
      </div>
      <textarea
        id="vinyl-inline-review-editor-${track.id}"
        rows="3"
        placeholder="Write your liner notes or listening impression..."
        class="art-glass-input art-glass-textarea"
      >${safeReview}</textarea>
      <div class="flex items-center justify-end gap-2">
        <button type="button" onclick="toggleEditVinylReview(null)" class="art-toolbar-pill cursor-pointer">Cancel</button>
        <button
          id="btn-save-vinyl-review-${track.id}"
          type="button"
          onclick="saveEditedVinylReview('${track.id}')"
          class="art-play-pill cursor-pointer"
        >Save Changes</button>
      </div>
    </div>
  `;
}

function formatArtSingleLinePreview(rawReview) {
  return String(rawReview || '').replace(/\s+/g, ' ').trim();
}

function buildArtReviewButtonHtml(track) {
  const rawReview = String((track && track.review) || '').trim();
  if (!rawReview) return '';
  return `
    <button
      type="button"
      onclick="event.stopPropagation(); openArtReviewModal('${track.id}')"
      class="art-review-pill"
      aria-label="Read review for ${escapeHtmlSafely(track.title || 'this track')}"
    >
      <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
        <polyline points="14 2 14 8 20 8"></polyline>
        <line x1="8" y1="13" x2="16" y2="13"></line>
        <line x1="8" y1="17" x2="13" y2="17"></line>
      </svg>
      <span>Review</span>
    </button>
  `;
}

function ensureArtReviewModalElement() {
  let modal = document.getElementById('art-review-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'art-review-modal';
  modal.className = 'art-review-modal-backdrop hidden opacity-0';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'art-review-modal-title');
  modal.innerHTML = `<div id="art-review-modal-card" class="art-review-modal-card"></div>`;
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeArtReviewModal();
  });
  document.body.appendChild(modal);
  return modal;
}

function syncArtReviewModalPlayState() {
  if (!artReviewModalTrackId) return;
  const btn = document.querySelector(`[data-review-modal-playbtn="${artReviewModalTrackId}"]`);
  if (!btn) return;
  const isSpinning = extractedVinylId === artReviewModalTrackId && isVinylPlaying;
  btn.classList.toggle('is-playing', isSpinning);
  btn.innerHTML = `${getVinylPlaySvg(isSpinning)}<span>${isSpinning ? 'Pause' : 'Play'}</span>`;
}

function renderArtReviewModalContent(track) {
  const card = document.getElementById('art-review-modal-card');
  if (!card || !track) return;
  const safeTitle = escapeHtmlSafely(track.title || 'Untitled');
  const safeArtist = escapeHtmlSafely(track.artist || 'Curated by Rudy');
  const safeMood = escapeHtmlSafely(String(track.mood || '').trim());
  const safeReview = escapeHtmlSafely(String(track.review || '').trim());
  const safeCoverUrl = sanitizeSafeMediaUrl(track.coverUrl);
  const fallbackGrad = `linear-gradient(145deg, ${sanitizeHexColor(track.accent, '#304966')}, #1a212e)`;
  const coverMarkup = safeCoverUrl
    ? `<img src="${escapeHtmlSafely(safeCoverUrl)}" alt="${safeTitle}" onerror="this.style.display='none';" class="w-full h-full object-cover" />`
    : `<span class="w-full h-full block" style="background:${fallbackGrad};"></span>`;
  const seal = buildTrackButterflySealSvg(track, 22);
  const isSpinning = extractedVinylId === track.id && isVinylPlaying;

  card.innerHTML = `
    <div class="art-review-modal-header">
      <div class="art-review-modal-cover" style="background:${fallbackGrad};">${coverMarkup}</div>
      <div class="min-w-0 flex-1">
        <h3 id="art-review-modal-title" class="art-review-modal-title">${safeTitle}</h3>
        <div class="art-review-modal-subline">
          <span class="art-review-modal-artist">${safeArtist}</span>
          ${safeMood ? `<span class="art-genre-badge">${safeMood}</span>` : ''}
        </div>
      </div>
      <button type="button" onclick="closeArtReviewModal()" aria-label="Close review" class="art-more-btn art-review-modal-close">✕</button>
    </div>
    <div class="art-review-modal-meta">
      <span class="art-review-seal-pill" title="Unique Track Butterfly Stamp">
        ${seal.svg}
        <span>${escapeHtmlSafely(seal.code)}</span>
      </span>
      <button
        type="button"
        data-review-modal-playbtn="${track.id}"
        onclick="selectVinylTrack('${track.id}', true)"
        class="art-play-pill art-review-modal-playbtn ${isSpinning ? 'is-playing' : ''}"
      >
        ${getVinylPlaySvg(isSpinning)}
        <span>${isSpinning ? 'Pause' : 'Play'}</span>
      </button>
    </div>
    <div class="art-review-modal-body">${safeReview}</div>
    ${isAuthorAuthenticated ? `
      <div class="art-review-modal-footer">
        <button type="button" onclick="editArtTrackFromReviewModal('${track.id}')" class="art-toolbar-pill cursor-pointer">
          ✎ Edit Review
        </button>
      </div>
    ` : ''}
  `;
}

function openArtReviewModal(trackId) {
  const track = artVinylTracks.find(t => t.id === trackId);
  if (!track || !String(track.review || '').trim()) return;
  closeArtTrackMenus();

  const prevOpen = Boolean(artReviewModalTrackId);
  artReviewModalTrackId = track.id;
  if (artReviewModalHideTimer) {
    clearTimeout(artReviewModalHideTimer);
    artReviewModalHideTimer = null;
  }
  const modal = ensureArtReviewModalElement();
  const isLight = document.documentElement.classList.contains('theme-light');
  extractDominantRgbFromCover(track.coverUrl, track.accent, (rawRgb) => {
    const boosted = boostCoverRgbForRuler(rawRgb, isLight);
    modal.style.setProperty('--art-ruler-rgb', boosted);
  });

  renderArtReviewModalContent(track);
  modal.classList.remove('hidden');
  requestAnimationFrame(() => {
    modal.classList.remove('opacity-0');
    modal.classList.add('is-open');
  });

  if (!prevOpen && typeof pushOverlayHistoryMarker === 'function') {
    pushOverlayHistoryMarker('art-review');
  }
}

function closeArtReviewModal(fromPopstate = false) {
  const wasOpen = Boolean(artReviewModalTrackId);
  artReviewModalTrackId = null;
  const modal = document.getElementById('art-review-modal');
  if (wasOpen) {
    if (fromPopstate) {
      if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('art-review');
    } else if (typeof popOverlayHistoryMarker === 'function') {
      popOverlayHistoryMarker('art-review');
    }
  }
  if (!modal) return;
  modal.classList.remove('is-open');
  modal.classList.add('opacity-0');
  if (artReviewModalHideTimer) {
    clearTimeout(artReviewModalHideTimer);
    artReviewModalHideTimer = null;
  }
  artReviewModalHideTimer = setTimeout(() => {
    artReviewModalHideTimer = null;
    if (!artReviewModalTrackId) modal.classList.add('hidden');
  }, 240);
}

function editArtTrackFromReviewModal(trackId) {
  if (!isAuthorAuthenticated) return;
  artActiveFocusTrackId = trackId;
  closeArtReviewModal();
  toggleEditVinylReview(trackId);
}

function buildArtCoverFlowMetaHtml(track, idx, total) {
  if (!track) return '';
  const isInPlayer = extractedVinylId === track.id;
  const isThisSpinning = isInPlayer && isVinylPlaying;
  const isEditingThis = isAuthorAuthenticated && editingVinylReviewId === track.id;
  const safeTitle = escapeHtmlSafely(track.title || 'Untitled');
  const safeArtist = escapeHtmlSafely(track.artist || 'Curated by Rudy');
  const safeMood = escapeHtmlSafely(String(track.mood || '').trim());
  const rawReview = String(track.review || '').trim();
  const singleLinePreview = formatArtSingleLinePreview(rawReview);

  const dotsHtml = total > 1 && total <= 14
    ? `<div class="art-cf-dots">${Array.from({ length: total }).map((_, i) => `<button type="button" aria-label="Go to track ${i + 1}" onclick="artRollCoverFlowTo(${i})" class="art-cf-dot ${i === idx ? 'is-active' : ''}"></button>`).join('')}</div>`
    : '';

  return `
    <div class="art-cf-head">
      <div class="min-w-0">
        <h3 class="art-cf-title">${safeTitle}</h3>
        <div class="art-cf-subline">
          <span class="art-cf-artist">${safeArtist}</span>
          ${safeMood ? `<span class="art-genre-badge">${safeMood}</span>` : ''}
          ${track.hidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge">🔒 Hidden</span>` : ''}
        </div>
      </div>
      <div class="art-cf-actions">
        <button
          type="button"
          data-shelf-playbtn="${track.id}"
          onclick="selectVinylTrack('${track.id}', true)"
          class="art-play-pill ${isThisSpinning ? 'is-playing' : ''}"
        >
          ${getVinylPlaySvg(isThisSpinning)}
          <span>${isThisSpinning ? 'Pause' : 'Play'}</span>
        </button>
        ${buildArtReviewButtonHtml(track)}
        <span class="art-cf-eq-bars ${isThisSpinning ? 'is-active' : ''}" aria-hidden="true">
          <span></span><span></span><span></span><span></span><span></span>
        </span>
        ${buildArtAdminMenuHtml(track.id, true)}
      </div>
    </div>
    ${isEditingThis
      ? buildArtInlineEditorHtml(track)
      : (rawReview ? `
        <button
          type="button"
          onclick="openArtReviewModal('${track.id}')"
          class="art-cf-review-preview"
          title="Read full review"
        >${escapeHtmlSafely(singleLinePreview)}</button>
      ` : '')}
    <div class="art-cf-foot">
      ${dotsHtml}
      <span id="art-cf-counter" class="art-wheel-counter">${String(idx + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}</span>
    </div>
  `;
}

function buildArtHtml() {
  if (
    !hasFetchedArtCatalog ||
    (isAuthorAuthenticated && (!artHasSyncedAdminCatalog || (typeof artNeedsAdminCatalogRefresh !== 'undefined' && artNeedsAdminCatalogRefresh)))
  ) {
    fetchArtVinylCatalog(true);
  }
  if (
    !hasFetchedPodcastCatalog ||
    (isAuthorAuthenticated && (!artHasSyncedAdminPodcasts || (typeof podcastNeedsAdminCatalogRefresh !== 'undefined' && podcastNeedsAdminCatalogRefresh)))
  ) {
    fetchArtPodcastCatalog(true);
  }

  if (artActiveTab === 'podcast') {
    if (activePodcastDetailId) {
      return buildPodcastDetailViewHtml(activePodcastDetailId);
    }
    return buildPodcastListViewHtml();
  }

  const layoutMode = getEffectiveArtLayoutMode();
  const artMoodStats = getArtMoodStats();
  const moodDatalistHtml = artMoodStats.length > 0
    ? `<datalist id="vinyl-mood-suggestions">${artMoodStats.map(item => `<option value="${escapeHtmlSafely(item.label)}"></option>`).join('')}</datalist>`
    : '';

  const selectedMoodLower = selectedArtMood === 'ALL' ? 'ALL' : String(selectedArtMood).trim().toLowerCase();
  const matchedMoodItem = selectedMoodLower === 'ALL'
    ? null
    : artMoodStats.find(item => item.key === selectedMoodLower);
  if (selectedMoodLower !== 'ALL' && !matchedMoodItem) {
    selectedArtMood = 'ALL';
  }
  const activeMoodKey = matchedMoodItem ? matchedMoodItem.key : 'ALL';
  const hiddenArtCount = isAuthorAuthenticated ? artVinylTracks.filter(t => Boolean(t && t.hidden)).length : 0;
  const visibleTracks = getVisibleArtTracks();

  const adminToolbarControlsHtml = isAuthorAuthenticated
    ? `
      <div class="art-layout-segmented" role="tablist" aria-label="Art view layout">
        <button
          type="button"
          role="tab"
          aria-selected="${layoutMode === 'wheel' ? 'true' : 'false'}"
          onclick="setArtLayoutMode('wheel')"
          class="art-layout-seg-btn ${layoutMode === 'wheel' ? 'is-active' : ''}"
        >Wheel</button>
        <button
          type="button"
          role="tab"
          aria-selected="${layoutMode === 'coverflow' ? 'true' : 'false'}"
          onclick="setArtLayoutMode('coverflow')"
          class="art-layout-seg-btn ${layoutMode === 'coverflow' ? 'is-active' : ''}"
        >Stage</button>
      </div>
      <button
        type="button"
        onclick="toggleArtUploadDrawer()"
        class="art-toolbar-pill is-accent ${artUploadDrawerOpen ? 'is-active' : ''}"
      >${artUploadDrawerOpen ? 'Close' : '+ Add Vinyl'}</button>
    `
    : '';

  const toolbarHtml = `
    <div class="art-toolbar">
      <div class="art-toolbar-group">
        ${buildArtModeSegmentedHtml('music')}
        <button
          type="button"
          onclick="setArtMoodFilter('ALL')"
          class="art-toolbar-pill ${activeMoodKey === 'ALL' && !artHiddenOnly ? 'is-active' : ''}"
        >All</button>
        ${isAuthorAuthenticated && (hiddenArtCount > 0 || artHiddenOnly) ? `
          <button
            type="button"
            onclick="toggleArtHiddenFilter()"
            class="art-toolbar-pill ${artHiddenOnly ? 'is-hidden-filter-active' : ''}"
          >🔒 Hidden (${hiddenArtCount})</button>
        ` : ''}
        ${artMoodStats.length > 0 ? `
          <button
            type="button"
            onclick="toggleArtGenreBarExpand()"
            class="art-toolbar-pill ${artGenresExpanded || activeMoodKey !== 'ALL' ? 'is-active' : ''}"
          >${activeMoodKey !== 'ALL' && matchedMoodItem ? escapeHtmlSafely(matchedMoodItem.label) : 'Genres'} ${artGenresExpanded ? '▴' : '▾'}</button>
        ` : ''}
        ${adminToolbarControlsHtml}
      </div>
    </div>
  `;

  let genreDrawerHtml = '';
  if (artGenresExpanded && artMoodStats.length > 0) {
    const selectedMoodStat = artMoodStats.find(item => item.key === String(artEditingMoodTarget || '').toLowerCase()) || artMoodStats[0];
    if (artGenreManagerOpen && !artEditingMoodTarget && selectedMoodStat) {
      artEditingMoodTarget = selectedMoodStat.label;
    }
    const artStatusTone = artMoodManagerTone === 'ok'
      ? 'text-emerald-400'
      : (artMoodManagerTone === 'err' ? 'text-rose-400' : 'text-white/60');

    const artManagerPanelHtml = (isAuthorAuthenticated && artGenreManagerOpen && selectedMoodStat)
      ? `
        <div class="art-genre-manager">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-[11px] text-white/65">
              Selected: <strong>${escapeHtmlSafely(selectedMoodStat.label)}</strong> (${selectedMoodStat.count})
            </span>
            <span class="text-[11px] text-white/40">Click a genre pill above to select</span>
          </div>
          <form onsubmit="renameOrMergeArtMood(event)" class="flex flex-wrap items-center gap-2">
            <input
              id="art-mood-merge-input"
              type="text"
              maxlength="40"
              value="${escapeHtmlSafely(selectedMoodStat.label)}"
              placeholder="Rename or merge genre"
              class="art-glass-input flex-1 min-w-[170px]"
            />
            <button type="submit" class="art-play-pill cursor-pointer shrink-0">Save / Merge</button>
            <button
              type="button"
              onclick="deleteArtMoodAcrossTracks('${escapeHtmlSafely(selectedMoodStat.label)}')"
              class="art-toolbar-pill is-danger cursor-pointer shrink-0"
            >${artPendingDeleteMood === selectedMoodStat.label ? 'Confirm Delete?' : 'Delete Genre'}</button>
          </form>
          ${artMoodManagerMsg ? `<p class="text-[11px] ${artStatusTone}">${escapeHtmlSafely(artMoodManagerMsg)}</p>` : ''}
        </div>
      `
      : '';

    genreDrawerHtml = `
      <div class="art-genre-tray">
        <div class="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onclick="setArtMoodFilter('ALL')"
            class="art-genre-chip ${activeMoodKey === 'ALL' ? 'is-active' : ''}"
          >All (${artVinylTracks.length})</button>
          ${artMoodStats.map((item) => {
            const isSelectedManage = artGenreManagerOpen && selectedMoodStat && selectedMoodStat.key === item.key;
            const isActiveFilter = !artGenreManagerOpen && activeMoodKey === item.key;
            return `
              <button
                type="button"
                onclick="${artGenreManagerOpen ? `selectArtMoodToManage('${escapeHtmlSafely(item.label)}')` : `setArtMoodFilter('${escapeHtmlSafely(item.label)}')`}"
                class="art-genre-chip ${(isSelectedManage || isActiveFilter) ? 'is-active' : ''}"
              >${escapeHtmlSafely(item.label)} <span class="opacity-60">${item.count}</span></button>
            `;
          }).join('')}
          ${isAuthorAuthenticated ? `
            <button
              type="button"
              onclick="toggleArtGenreManager()"
              class="art-genre-chip is-manage ${artGenreManagerOpen ? 'is-active' : ''}"
            >${artGenreManagerOpen ? 'Done' : 'Manage'}</button>
          ` : ''}
        </div>
        ${artManagerPanelHtml}
      </div>
    `;
  }

  const authorUploadSheetHtml = (isAuthorAuthenticated && artUploadDrawerOpen)
    ? `
      <div class="art-upload-sheet">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
            <h3 class="art-upload-title">Add Vinyl Record</h3>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" onclick="handleAuthorLogout()" class="art-toolbar-pill cursor-pointer">Sign Out</button>
            <button type="button" onclick="toggleArtUploadDrawer(false)" aria-label="Close upload panel" class="art-more-btn">✕</button>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input id="vinyl-title-input" type="text" maxlength="80" placeholder="Track Title (e.g. Clair de Lune)" class="art-glass-input" />
          <input id="vinyl-artist-input" type="text" maxlength="60" placeholder="Artist / Composer" class="art-glass-input" />
          <input id="vinyl-mood-input" type="text" maxlength="32" list="vinyl-mood-suggestions" placeholder="Genre / Mood" class="art-glass-input" />
        </div>
        ${buildArtMoodQuickPickHtml('vinyl-mood-input', '')}
        <textarea id="vinyl-review-input" rows="3" placeholder="Optional liner notes, listening impression, or favorite lyric..." class="art-glass-input art-glass-textarea"></textarea>
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex flex-wrap items-center gap-2">
            <label class="art-toolbar-pill is-accent cursor-pointer">
              <span>Audio File</span>
              <input id="vinyl-audio-file" type="file" accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg,.aac" onchange="handleVinylAudioPick(event)" class="hidden" />
            </label>
            <label class="art-toolbar-pill cursor-pointer">
              <span>Cover Art</span>
              <input id="vinyl-cover-file" type="file" accept="image/*" onchange="handleVinylCoverPick(event)" class="hidden" />
            </label>
            <label class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/12 bg-white/[0.04] text-[11px] font-mono-code text-amber-300/90 cursor-pointer">
              <input type="checkbox" ${newVinylHidden ? 'checked' : ''} onchange="newVinylHidden = this.checked" class="accent-amber-400" />
              <span>🔒 Only Me</span>
            </label>
          </div>
          <button id="btn-publish-vinyl" type="button" onclick="publishNewVinylTrack()" class="art-play-pill cursor-pointer">
            Publish Vinyl
          </button>
        </div>
        <div id="vinyl-picked-summary" class="art-muted-meta hidden"></div>
        <p id="vinyl-composer-status" class="text-xs text-amber-300 hidden"></p>
      </div>
    `
    : '';

  let mainStageHtml = '';
  if (artVinylTracks.length === 0 && !hasFetchedArtCatalog) {
    mainStageHtml = `
      <div class="art-empty-stage">
        <div class="rudy-skeleton-box w-36 h-36 rounded-2xl"></div>
        <div class="space-y-2.5 w-60 max-w-full">
          <span class="rudy-skeleton-line w-4/5 h-5 block mx-auto"></span>
          <span class="rudy-skeleton-line w-1/2 h-3.5 block mx-auto"></span>
        </div>
      </div>
    `;
  } else if (artVinylTracks.length === 0) {
    mainStageHtml = `
      <div class="art-empty-stage">
        <div class="w-20 h-20 rounded-full vinyl-disc flex items-center justify-center opacity-85">
          <span class="w-6 h-6 rounded-full bg-[#2c2c30] border border-white/25"></span>
        </div>
        <p class="font-serif-editorial italic text-xl text-white/85">No vinyl records yet.</p>
        ${isAuthorAuthenticated ? `<button type="button" onclick="toggleArtUploadDrawer(true)" class="art-play-pill cursor-pointer">+ Add First Vinyl</button>` : ''}
      </div>
    `;
  } else if (visibleTracks.length === 0) {
    mainStageHtml = `
      <div class="art-empty-stage">
        <p class="font-serif-editorial italic text-lg text-white/80">No records in this genre.</p>
        <button type="button" onclick="setArtMoodFilter('ALL')" class="art-toolbar-pill is-active cursor-pointer">Show All Records</button>
      </div>
    `;
  } else {
    let focusIdx = 0;
    const preferredId = artActiveFocusTrackId || activeVinylId;
    if (preferredId) {
      const found = visibleTracks.findIndex(t => t.id === preferredId);
      if (found >= 0) focusIdx = found;
    }
    focusIdx = Math.max(0, Math.min(visibleTracks.length - 1, focusIdx));
    artActiveFocusTrackId = visibleTracks[focusIdx].id;

    if (layoutMode === 'coverflow') {
      artStageIdx = focusIdx;
      const cardsHtml = visibleTracks.map((track, idx) => {
        const isInPlayer = extractedVinylId === track.id;
        const isThisSpinning = isInPlayer && isVinylPlaying;
        const numStr = String(idx + 1).padStart(2, '0');
        const safeTitle = escapeHtmlSafely(track.title || 'Untitled');
        return `
          <div
            data-cf-idx="${idx}"
            data-vinyl-card="${track.id}"
            onclick="artHandleCoverFlowCardClick(${idx}, '${track.id}')"
            class="art-cf-card ${idx === focusIdx ? 'is-cf-center' : ''} ${isInPlayer ? 'is-in-player' : ''} ${isThisSpinning ? 'is-playing' : ''} ${track.hidden && isAuthorAuthenticated ? 'is-art-hidden' : ''}"
          >
            <div class="art-cf-disc-stage vinyl-stage">
              <div class="vinyl-disc-wrap peek-disc">
                <div class="vinyl-disc flex items-center justify-center">
                  <span class="vinyl-disc-label">
                    ${buildArtDiscLabelMarkup(track)}
                    <span class="absolute w-2.5 h-2.5 rounded-full bg-[#0c0d0f] border border-white/30"></span>
                  </span>
                </div>
              </div>
              <div class="vinyl-sleeve art-cf-sleeve" aria-label="${safeTitle}">
                ${buildArtTrackSleeveMarkup(track, numStr, isInPlayer)}
                <span data-sleeve-deck-pill="${track.id}" class="vinyl-ondeck-pill">ON DECK</span>
              </div>
            </div>
          </div>
        `;
      }).join('');

      mainStageHtml = `
        <div class="art-cf-area">
          <div class="art-cf-stage-wrap">
            ${visibleTracks.length > 1 ? `
              <button type="button" class="art-cf-nav-btn is-prev" aria-label="Previous record" onclick="artMoveCoverFlowByDelta(-1)">
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
              </button>
            ` : ''}
            <div id="art-cf-viewport" class="art-cf-viewport" role="listbox" aria-label="Vinyl Cover Flow">
              ${cardsHtml}
            </div>
            ${visibleTracks.length > 1 ? `
              <button type="button" class="art-cf-nav-btn is-next" aria-label="Next record" onclick="artMoveCoverFlowByDelta(1)">
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
              </button>
            ` : ''}
          </div>
          <div id="art-cf-meta" class="art-cf-meta">
            ${buildArtCoverFlowMetaHtml(visibleTracks[focusIdx], focusIdx, visibleTracks.length)}
          </div>
        </div>
      `;
    } else {
      artWheelPos = focusIdx;
      artWheelTarget = focusIdx;
      artWheelLastIdx = focusIdx;

      const cardsHtml = visibleTracks.map((track, idx) => {
        const isInPlayer = extractedVinylId === track.id;
        const isThisSpinning = isInPlayer && isVinylPlaying;
        const isEditingThis = isAuthorAuthenticated && editingVinylReviewId === track.id;
        const numStr = String(idx + 1).padStart(2, '0');
        const safeTitle = escapeHtmlSafely(track.title || 'Untitled');
        const safeArtist = escapeHtmlSafely(track.artist || 'Curated by Rudy');
        const safeMood = escapeHtmlSafely(String(track.mood || '').trim());
        const rawReview = String(track.review || '').trim();
        const singleLinePreview = formatArtSingleLinePreview(rawReview);
        const safeCoverUrl = sanitizeSafeMediaUrl(track.coverUrl);
        const fallbackGrad = `linear-gradient(145deg, ${sanitizeHexColor(track.accent, '#304966')}, #1a212e)`;
        const miniCover = safeCoverUrl
          ? `<img src="${escapeHtmlSafely(safeCoverUrl)}" alt="" loading="lazy" onerror="this.style.display='none';" class="w-full h-full object-cover" />`
          : `<span class="w-full h-full block" style="background:${fallbackGrad};"></span>`;

        return `
          <article
            data-art-wheel-idx="${idx}"
            data-vinyl-card="${track.id}"
            onclick="artHandleWheelCardClick(${idx}, '${track.id}', event)"
            class="art-wheel-card ${idx === focusIdx ? 'is-wheel-center' : ''} ${isInPlayer ? 'is-in-player' : ''} ${isThisSpinning ? 'is-playing' : ''} ${isEditingThis ? 'is-editing-card' : ''} ${track.hidden && isAuthorAuthenticated ? 'is-art-hidden' : ''}"
          >
            <div class="art-wheel-tab-row">
              <span class="art-wheel-tab-thumb" style="background:${fallbackGrad};">${miniCover}</span>
              <span class="art-wheel-tab-title truncate">${safeTitle}</span>
              <span class="art-wheel-tab-sep">—</span>
              <span class="art-wheel-tab-artist truncate">${safeArtist}</span>
              ${rawReview ? `<span class="art-wheel-tab-review-mark" title="Has review" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg></span>` : ''}
              <span class="art-wheel-tab-playdot ${isThisSpinning ? 'is-active' : ''}" aria-hidden="true"></span>
            </div>
            <div class="art-wheel-hero">
              <button
                type="button"
                onclick="event.stopPropagation(); selectVinylTrack('${track.id}', true)"
                aria-label="Play ${safeTitle}"
                class="vinyl-stage art-wheel-sleeve-btn cursor-pointer focus:outline-none"
              >
                <div class="vinyl-orbit-swarm" aria-hidden="true">
                  <span class="vinyl-mini-bfly bfly-1">${buildArtOrbitButterflySvg(`aw1_${idx}`)}</span>
                  <span class="vinyl-mini-bfly bfly-2">${buildArtOrbitButterflySvg(`aw2_${idx}`)}</span>
                  <span class="vinyl-mini-bfly bfly-3">${buildArtOrbitButterflySvg(`aw3_${idx}`)}</span>
                </div>
                <div class="vinyl-disc-wrap peek-disc">
                  <div class="vinyl-disc flex items-center justify-center">
                    <span class="vinyl-disc-label">
                      ${buildArtDiscLabelMarkup(track)}
                      <span class="absolute w-2.5 h-2.5 rounded-full bg-[#0c0d0f] border border-white/30"></span>
                    </span>
                  </div>
                </div>
                <div class="vinyl-sleeve art-wheel-sleeve">
                  ${buildArtTrackSleeveMarkup(track, numStr, isInPlayer)}
                  <span data-sleeve-deck-pill="${track.id}" class="vinyl-ondeck-pill">ON DECK</span>
                </div>
              </button>
              <div class="art-wheel-info">
                <h3 class="art-wheel-title">${safeTitle}</h3>
                <p class="art-wheel-artist">${safeArtist}</p>
                <div class="flex flex-wrap items-center gap-1.5">
                  ${safeMood ? `<span class="art-genre-badge">${safeMood}</span>` : ''}
                  ${track.hidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge">🔒 Hidden</span>` : ''}
                </div>
                <div class="art-wheel-actions">
                  <button
                    type="button"
                    data-shelf-playbtn="${track.id}"
                    onclick="event.stopPropagation(); selectVinylTrack('${track.id}', true)"
                    class="art-play-pill ${isThisSpinning ? 'is-playing' : ''}"
                  >
                    ${getVinylPlaySvg(isThisSpinning)}
                    <span>${isThisSpinning ? 'Pause' : 'Play'}</span>
                  </button>
                  ${buildArtReviewButtonHtml(track)}
                  ${buildArtAdminMenuHtml(track.id, false)}
                </div>
                ${isEditingThis
                  ? `<div class="art-wheel-editor-wrap" onclick="event.stopPropagation()">${buildArtInlineEditorHtml(track)}</div>`
                  : (rawReview ? `
                    <button
                      type="button"
                      onclick="event.stopPropagation(); openArtReviewModal('${track.id}')"
                      class="art-wheel-review-preview"
                      title="Read full review"
                    >${escapeHtmlSafely(singleLinePreview)}</button>
                  ` : '')}
              </div>
            </div>
          </article>
        `;
      }).join('');

      const rulerTicksHtml = Array.from({ length: ART_RULER_TICK_COUNT }).map((_, i) =>
        `<span class="art-ruler-tick" data-ruler-tick="${i}"></span>`
      ).join('');

      mainStageHtml = `
        <div class="art-wheel-area">
          <div class="art-wheel-stage">
            <div id="art-wheel-viewport" class="art-wheel-viewport" role="listbox" aria-label="Vinyl archive wheel">
              ${cardsHtml}
            </div>
            <div id="art-wheel-ruler" class="art-wheel-ruler" aria-label="Track position and audio waveform ruler">
              <div class="art-ruler-ticks">${rulerTicksHtml}</div>
              <span id="art-wheel-counter" class="art-wheel-counter">${String(focusIdx + 1).padStart(2, '0')} / ${String(visibleTracks.length).padStart(2, '0')}</span>
            </div>
          </div>
        </div>
      `;
    }
  }

  return `
    <div id="art-stage-shell" class="art-stage-shell" style="--art-ruler-rgb: ${artRulerAccentRgb};">
      ${moodDatalistHtml}
      ${toolbarHtml}
      ${genreDrawerHtml}
      ${authorUploadSheetHtml}
      ${mainStageHtml}
    </div>
  `;
}

/* ========================================================================
   ART WHEEL, 3D COVER FLOW & AUDIO-REACTIVE ACOUSTIC RULER INTERACTIONS
   ======================================================================== */
function artGetActiveRulerTickIndex(pos, total) {
  if (total <= 1) return Math.floor(ART_RULER_TICK_COUNT / 2);
  const norm = total >= 4
    ? wrapWheelIndex(Math.round(pos), total)
    : Math.max(0, Math.min(total - 1, Math.round(pos)));
  return Math.round((norm / (total - 1)) * (ART_RULER_TICK_COUNT - 1));
}

function artApplyWheelTransforms() {
  const viewport = document.getElementById('art-wheel-viewport');
  if (!viewport) return;
  const cards = viewport.querySelectorAll('.art-wheel-card[data-art-wheel-idx]');
  const total = cards.length;
  if (!total) return;

  const canLoop = total >= 4;
  const activeIdx = canLoop
    ? wrapWheelIndex(Math.round(artWheelPos), total)
    : Math.max(0, Math.min(total - 1, Math.round(artWheelPos)));
  const visible = getVisibleArtTracks();

  cards.forEach((el) => {
    const idx = Number(el.getAttribute('data-art-wheel-idx'));
    const d = canLoop ? wrapWheelDelta(idx - artWheelPos, total) : (idx - artWheelPos);
    const absD = Math.abs(d);
    if (absD > 3.6) {
      el.style.opacity = '0';
      el.style.visibility = 'hidden';
      el.style.pointerEvents = 'none';
      el.classList.remove('is-wheel-center');
      return;
    }
    const sign = d < 0 ? -1 : 1;
    const isCompact = window.innerWidth < 640;
    const firstStep = isCompact ? 156 : 124;
    const outerStep = isCompact ? 50 : 56;
    const y = absD <= 1 ? d * firstStep : sign * (firstStep + (absD - 1) * outerStep);
    const scale = Math.max(0.78, 1.0 - absD * 0.068);
    const rotateX = absD < 0.08 ? 0 : Math.max(-28, Math.min(28, -d * 9));
    const opacity = absD < 0.42 ? 1 : Math.max(0.10, 0.72 - absD * 0.21);
    const zIndex = 60 - Math.round(absD * 10);
    const isCenter = idx === activeIdx;

    el.style.visibility = 'visible';
    el.style.pointerEvents = 'auto';
    el.style.zIndex = String(zIndex);
    el.style.opacity = opacity.toFixed(3);
    el.style.transform = `translate3d(-50%, calc(-50% + ${y.toFixed(1)}px), 0) perspective(1100px) rotateX(${rotateX.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
    el.classList.toggle('is-wheel-center', isCenter);
  });

  if (visible[activeIdx]) {
    artActiveFocusTrackId = visible[activeIdx].id;
    const prevIdx = artWheelLastIdx;
    if (activeIdx !== prevIdx) {
      artWheelLastIdx = activeIdx;
      closeArtTrackMenus();
      if (prevIdx !== -1 && typeof triggerArtWheelDetentFeedback === 'function') {
        triggerArtWheelDetentFeedback(false);
      }
      if (!isVinylPlaying) {
        syncArtRulerAccentColor(visible[activeIdx]);
      }
      artPreloadNeighborCovers(visible, activeIdx);
    }
  }

  const counterEl = document.getElementById('art-wheel-counter');
  if (counterEl) {
    counterEl.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
  }

  const ruler = document.getElementById('art-wheel-ruler');
  if (ruler) {
    const activeTickIdx = artGetActiveRulerTickIndex(activeIdx, total);
    const ticks = ruler._cachedTicks || (ruler._cachedTicks = Array.from(ruler.querySelectorAll('.art-ruler-tick')));
    for (let i = 0; i < ticks.length; i++) {
      const dist = Math.abs(i - activeTickIdx);
      ticks[i].classList.toggle('is-active', dist === 0);
      ticks[i].classList.toggle('is-near', dist === 1);
      ticks[i].classList.toggle('is-major', i % 5 === 0);
    }
  }
}

function artStartWheelSpring() {
  if (artWheelRafId) return;
  const step = () => {
    const diff = artWheelTarget - artWheelPos;
    if (Math.abs(diff) < 0.004) {
      const viewport = document.getElementById('art-wheel-viewport');
      const total = viewport ? viewport.querySelectorAll('.art-wheel-card[data-art-wheel-idx]').length : 0;
      if (total >= 4) {
        const norm = wrapWheelIndex(Math.round(artWheelTarget), total);
        artWheelPos = norm;
        artWheelTarget = norm;
      } else {
        artWheelPos = artWheelTarget;
      }
      artApplyWheelTransforms();
      artWheelRafId = null;
      return;
    }
    artWheelPos += diff * 0.24;
    artApplyWheelTransforms();
    artWheelRafId = requestAnimationFrame(step);
  };
  artWheelRafId = requestAnimationFrame(step);
}

function artRollWheelTo(targetIdx, options = {}) {
  const viewport = document.getElementById('art-wheel-viewport');
  const total = viewport ? viewport.querySelectorAll('.art-wheel-card[data-art-wheel-idx]').length : 0;
  if (total <= 0) return;
  if (total >= 4) {
    if (options.deltaStep) {
      artWheelTarget = Math.round(targetIdx);
    } else if (options.linear) {
      artWheelPos = wrapWheelIndex(artWheelPos, total);
      artWheelTarget = Math.max(0, Math.min(total - 1, Math.round(targetIdx)));
    } else {
      artWheelTarget = shortestWrapTarget(artWheelPos, targetIdx, total);
    }
  } else {
    artWheelTarget = Math.max(0, Math.min(total - 1, Math.round(targetIdx)));
  }
  artStartWheelSpring();
}

function artMoveWheelByDelta(delta) {
  const viewport = document.getElementById('art-wheel-viewport');
  if (!viewport) return false;
  const total = viewport.querySelectorAll('.art-wheel-card[data-art-wheel-idx]').length;
  if (!total) return false;
  artRollWheelTo(Math.round(artWheelTarget) + delta, { deltaStep: true });
  return true;
}

function artHandleWheelCardClick(idx, trackId, evt) {
  if (Date.now() < artWheelSuppressClickUntil) return;
  if (evt && evt.target && evt.target.closest && evt.target.closest('.art-more-wrap, .art-inline-editor, .art-play-pill, .art-review-pill, .art-wheel-review-preview, .art-wheel-sleeve-btn')) {
    return;
  }
  const viewport = document.getElementById('art-wheel-viewport');
  const total = viewport ? viewport.querySelectorAll('.art-wheel-card[data-art-wheel-idx]').length : 0;
  const activeIdx = total >= 4 ? wrapWheelIndex(Math.round(artWheelPos), total) : Math.round(artWheelPos);
  if (activeIdx !== idx) {
    artRollWheelTo(idx);
  } else {
    artActiveFocusTrackId = trackId;
  }
}

function artApplyCoverFlowTransforms() {
  const viewport = document.getElementById('art-cf-viewport');
  if (!viewport) return;
  const cards = viewport.querySelectorAll('.art-cf-card[data-cf-idx]');
  const total = cards.length;
  if (!total) return;

  artStageIdx = Math.max(0, Math.min(total - 1, Math.round(artStageIdx)));
  const compact = window.innerWidth < 640;

  cards.forEach((el) => {
    const idx = Number(el.getAttribute('data-cf-idx'));
    const offset = idx - artStageIdx;
    const absOff = Math.abs(offset);
    if (absOff > 3) {
      el.style.opacity = '0';
      el.style.visibility = 'hidden';
      el.style.pointerEvents = 'none';
      el.classList.remove('is-cf-center');
      return;
    }
    const sign = offset < 0 ? -1 : 1;
    const baseGap = compact ? 132 : 206;
    const extraGap = compact ? 66 : 96;
    const tx = offset === 0 ? 0 : sign * (baseGap + (absOff - 1) * extraGap);
    const rotY = offset === 0 ? 0 : -sign * (absOff === 1 ? 34 : 42);
    const scale = offset === 0 ? 1 : (absOff === 1 ? 0.76 : 0.60);
    const tz = offset === 0 ? 40 : -absOff * 52;
    const opacity = offset === 0 ? 1 : (absOff === 1 ? 0.78 : (absOff === 2 ? 0.42 : 0.14));
    const zIndex = 40 - absOff * 8;

    el.style.visibility = 'visible';
    el.style.pointerEvents = 'auto';
    el.style.zIndex = String(zIndex);
    el.style.opacity = opacity.toFixed(2);
    el.style.transform = `translate3d(calc(-50% + ${tx}px), -50%, ${tz}px) perspective(1100px) rotateY(${rotY}deg) scale(${scale})`;
    el.classList.toggle('is-cf-center', offset === 0);
  });

  const visible = getVisibleArtTracks();
  const activeTrack = visible[artStageIdx];
  if (activeTrack) {
    artActiveFocusTrackId = activeTrack.id;
    const metaEl = document.getElementById('art-cf-meta');
    if (metaEl) {
      metaEl.innerHTML = buildArtCoverFlowMetaHtml(activeTrack, artStageIdx, total);
    }
    syncArtRulerAccentColor(isVinylPlaying && activeVinylId ? (artVinylTracks.find(t => t.id === activeVinylId) || activeTrack) : activeTrack);
  }
}

function artRollCoverFlowTo(targetIdx) {
  const viewport = document.getElementById('art-cf-viewport');
  const total = viewport ? viewport.querySelectorAll('.art-cf-card[data-cf-idx]').length : 0;
  if (total <= 0) return;
  closeArtTrackMenus();
  const prevIdx = artStageIdx;
  const clamped = Math.max(0, Math.min(total - 1, Math.round(targetIdx)));
  artStageIdx = clamped;
  if (clamped !== prevIdx && typeof triggerArtWheelDetentFeedback === 'function') {
    triggerArtWheelDetentFeedback(false);
  }
  artApplyCoverFlowTransforms();
}

function artMoveCoverFlowByDelta(delta) {
  const viewport = document.getElementById('art-cf-viewport');
  if (!viewport) return false;
  const total = viewport.querySelectorAll('.art-cf-card[data-cf-idx]').length;
  if (!total) return false;
  artRollCoverFlowTo(artStageIdx + delta);
  return true;
}

function artHandleCoverFlowCardClick(idx, trackId) {
  if (idx === artStageIdx) {
    selectVinylTrack(trackId, true);
  } else {
    artRollCoverFlowTo(idx);
  }
}

function artPlayFocusedTrack() {
  const visible = getVisibleArtTracks();
  if (!visible.length) return;
  const rawIdx = getEffectiveArtLayoutMode() === 'coverflow' ? artStageIdx : Math.round(artWheelPos);
  const idx = (getEffectiveArtLayoutMode() !== 'coverflow' && visible.length >= 4)
    ? wrapWheelIndex(rawIdx, visible.length)
    : Math.max(0, Math.min(visible.length - 1, rawIdx));
  const track = visible[idx];
  if (track) selectVinylTrack(track.id, true);
}

function initArtStageInteractions() {
  ensureArtDocClickListener();
  if (typeof syncMobileWheelScreenLock === 'function') syncMobileWheelScreenLock();
  if (artActiveTab === 'podcast') {
    if (activePodcastDetailId) {
      initPodcastDetailInteractions();
    } else {
      ensurePodcastDocClickListener();
    }
    return;
  }
  const mode = getEffectiveArtLayoutMode();

  const accentTrack = getArtTrackForRulerAccent();
  if (accentTrack) syncArtRulerAccentColor(accentTrack);

  if (mode === 'wheel') {
    const viewport = document.getElementById('art-wheel-viewport');
    if (viewport) {
      artWheelLastIdx = -1;
      artApplyWheelTransforms();

      if (viewport.dataset.artWheelBound !== 'true') {
        viewport.dataset.artWheelBound = 'true';
        viewport.addEventListener('wheel', (e) => {
          const scrollableInner = e.target && e.target.closest ? e.target.closest('textarea') : null;
          if (scrollableInner && scrollableInner.scrollHeight > scrollableInner.clientHeight + 2) {
            const atTop = scrollableInner.scrollTop <= 0 && e.deltaY < 0;
            const atBottom = scrollableInner.scrollTop + scrollableInner.clientHeight >= scrollableInner.scrollHeight - 1 && e.deltaY > 0;
            if (!atTop && !atBottom) return;
          }
          if (editingVinylReviewId) return;
          e.preventDefault();
          e.stopPropagation();
          const now = performance.now();
          if (now - artWheelLastScrollMs > 180) artWheelDeltaAccum = 0;
          artWheelLastScrollMs = now;
          artWheelDeltaAccum += e.deltaY;
          if (Math.abs(artWheelDeltaAccum) >= 42) {
            artMoveWheelByDelta(artWheelDeltaAccum > 0 ? 1 : -1);
            artWheelDeltaAccum = 0;
          }
        }, { passive: false });

        viewport.addEventListener('click', (e) => {
          if (Date.now() < artWheelSuppressClickUntil) {
            e.preventDefault();
            e.stopPropagation();
          }
        }, true);

        let touchDragState = null;
        viewport.addEventListener('touchstart', (e) => {
          if (editingVinylReviewId || !e.touches || e.touches.length !== 1) return;
          const total = viewport.querySelectorAll('.art-wheel-card[data-art-wheel-idx]').length;
          if (total <= 1) return;
          if (artWheelRafId) {
            cancelAnimationFrame(artWheelRafId);
            artWheelRafId = null;
          }
          const t = e.touches[0];
          touchDragState = {
            startX: t.clientX,
            startY: t.clientY,
            lastY: t.clientY,
            lastT: Date.now(),
            startPos: artWheelPos,
            velocity: 0,
            moved: false
          };
        }, { passive: true });
        viewport.addEventListener('touchmove', (e) => {
          if (!touchDragState || !e.touches || e.touches.length !== 1) return;
          const t = e.touches[0];
          const totalDy = touchDragState.startY - t.clientY;
          const totalDx = touchDragState.startX - t.clientX;
          if (!touchDragState.moved && (Math.abs(totalDy) > 4 || Math.abs(totalDx) > 4)) {
            if (Math.abs(totalDy) >= Math.abs(totalDx) * 0.65) {
              touchDragState.moved = true;
            } else {
              touchDragState = null;
              return;
            }
          }
          if (!touchDragState.moved) return;

          e.preventDefault();
          e.stopPropagation();
          const total = viewport.querySelectorAll('.art-wheel-card[data-art-wheel-idx]').length;
          const rawPos = touchDragState.startPos + totalDy / 96;
          const clampedPos = total >= 4
            ? rawPos
            : (rawPos < 0
                ? Math.max(-0.28, rawPos * 0.35)
                : (rawPos > total - 1 ? Math.min(total - 1 + 0.28, total - 1 + (rawPos - (total - 1)) * 0.35) : rawPos));
          const now = Date.now();
          const dt = Math.max(8, now - touchDragState.lastT);
          touchDragState.velocity = (touchDragState.lastY - t.clientY) / dt;
          touchDragState.lastY = t.clientY;
          touchDragState.lastT = now;

          artWheelPos = clampedPos;
          artWheelTarget = total >= 4 ? Math.round(clampedPos) : Math.max(0, Math.min(total - 1, Math.round(clampedPos)));
          artApplyWheelTransforms();
        }, { passive: false });
        const endTouch = () => {
          if (!touchDragState) return;
          const drag = touchDragState;
          touchDragState = null;
          if (drag.moved) {
            artWheelSuppressClickUntil = Date.now() + 280;
            const total = viewport.querySelectorAll('.art-wheel-card[data-art-wheel-idx]').length;
            const momentum = Math.max(-2.2, Math.min(2.2, drag.velocity * 1.2));
            const snapped = total >= 4
              ? Math.round(artWheelPos + momentum)
              : Math.max(0, Math.min(total - 1, Math.round(artWheelPos + momentum)));
            artRollWheelTo(snapped, { deltaStep: total >= 4 });
          } else {
            artRollWheelTo(Math.round(artWheelPos), { deltaStep: true });
          }
        };
        viewport.addEventListener('touchend', endTouch, { passive: true });
        viewport.addEventListener('touchcancel', endTouch, { passive: true });
      }
    }

    const ruler = document.getElementById('art-wheel-ruler');
    if (ruler && ruler.dataset.artRulerBound !== 'true') {
      ruler.dataset.artRulerBound = 'true';
      const ticksBox = ruler.querySelector('.art-ruler-ticks');
      const scrubToPointer = (clientY) => {
        const vp = document.getElementById('art-wheel-viewport');
        const total = vp ? vp.querySelectorAll('.art-wheel-card[data-art-wheel-idx]').length : 0;
        if (total <= 1 || !ticksBox) return;
        const rect = ticksBox.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
        artRollWheelTo(Math.round(ratio * (total - 1)), { linear: true });
      };
      ruler.addEventListener('pointerdown', (e) => {
        artWheelScrubbing = true;
        ruler.classList.add('is-ruler-scrubbing');
        try { ruler.setPointerCapture(e.pointerId); } catch (_e) {}
        scrubToPointer(e.clientY);
      });
      ruler.addEventListener('pointermove', (e) => {
        if (!artWheelScrubbing) return;
        scrubToPointer(e.clientY);
      });
      const stopScrub = () => {
        artWheelScrubbing = false;
        ruler.classList.remove('is-ruler-scrubbing');
      };
      ruler.addEventListener('pointerup', stopScrub);
      ruler.addEventListener('pointercancel', stopScrub);
    }
  } else {
    const viewport = document.getElementById('art-cf-viewport');
    if (viewport) {
      artApplyCoverFlowTransforms();
      if (viewport.dataset.artCfBound !== 'true') {
        viewport.dataset.artCfBound = 'true';
        viewport.addEventListener('wheel', (e) => {
          if (editingVinylReviewId) return;
          const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
          if (Math.abs(delta) < 2) return;
          e.preventDefault();
          e.stopPropagation();
          const now = performance.now();
          if (now - artCfLastScrollMs > 180) artCfDeltaAccum = 0;
          artCfLastScrollMs = now;
          artCfDeltaAccum += delta;
          if (Math.abs(artCfDeltaAccum) >= 44) {
            artMoveCoverFlowByDelta(artCfDeltaAccum > 0 ? 1 : -1);
            artCfDeltaAccum = 0;
          }
        }, { passive: false });

        let touchStartX = 0;
        let touchStartY = 0;
        viewport.addEventListener('touchstart', (e) => {
          if (e.touches && e.touches[0]) {
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
          }
        }, { passive: true });
        viewport.addEventListener('touchmove', (e) => {
          if (!e.touches || !e.touches[0]) return;
          const dx = touchStartX - e.touches[0].clientX;
          const dy = touchStartY - e.touches[0].clientY;
          if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
            e.preventDefault();
          }
        }, { passive: false });
        viewport.addEventListener('touchend', (e) => {
          if (!e.changedTouches || !e.changedTouches[0]) return;
          const dx = touchStartX - e.changedTouches[0].clientX;
          const dy = touchStartY - e.changedTouches[0].clientY;
          if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.15) {
            artMoveCoverFlowByDelta(dx > 0 ? 1 : -1);
          }
        }, { passive: true });
      }
    }
  }

  if (isVinylPlaying) {
    syncTopCapsuleHaloState();
  }
}

function paintArtAcousticRuler(fftData, now, bassAvg) {
  if (artRulerDecayRafId) {
    cancelAnimationFrame(artRulerDecayRafId);
    artRulerDecayRafId = null;
  }
  const ruler = document.getElementById('art-wheel-ruler');
  if (!ruler) return;
  const ticks = ruler._cachedTicks || (ruler._cachedTicks = Array.from(ruler.querySelectorAll('.art-ruler-tick')));
  if (!ticks.length) return;

  ruler.classList.add('is-wave-active');

  const visible = getVisibleArtTracks();
  const total = Math.max(1, visible.length);
  const centerTick = artGetActiveRulerTickIndex(Math.round(artWheelPos), total);
  const scrubDamp = artWheelScrubbing ? 0.25 : 1;

  for (let i = 0; i < ticks.length; i++) {
    const dist = Math.abs(i - centerTick);
    const distNorm = dist / (ticks.length * 0.55);
    const env = 0.24 + 0.76 * Math.exp(-distNorm * distNorm * 2.1);

    let raw = 0;
    if (fftData && fftData.length) {
      const bin = 1 + Math.min(fftData.length - 2, Math.floor((dist / Math.max(1, ticks.length - 1)) * 34));
      const asymmetry = (i % 2 === 0 ? 1.0 : 0.86);
      raw = ((fftData[bin] || 0) / 255) * asymmetry;
      if (raw < 0.08) raw = 0.08 + bassAvg * 0.16;
    } else {
      raw = 0.22 + 0.42 * Math.abs(Math.sin(now * 2.1 + i * 0.34)) + 0.18 * Math.cos(now * 3.6 - i * 0.21) + bassAvg * 0.25;
    }

    const target = Math.min(1, raw * env * scrubDamp);
    const smoothed = artRulerSmoothed[i] * 0.58 + target * 0.42;
    artRulerSmoothed[i] = smoothed;

    const isCenter = dist === 0;
    const scaleX = 1 + smoothed * (isCenter ? 1.85 : 3.15);
    const glowAlpha = (0.34 + smoothed * 0.66).toFixed(2);
    const tk = ticks[i];
    tk.style.transform = `scaleX(${scaleX.toFixed(3)})`;
    tk.style.opacity = isCenter ? '1' : glowAlpha;
    if (dist <= 9 || smoothed > 0.22) {
      tk.style.backgroundColor = `rgba(var(--art-ruler-rgb, 10, 132, 255), ${glowAlpha})`;
    } else {
      tk.style.backgroundColor = '';
    }
  }
}

function startArtRulerDecayToRest() {
  const ruler = document.getElementById('art-wheel-ruler');
  if (!ruler) {
    artRulerSmoothed.fill(0);
    return;
  }
  if (artRulerDecayRafId) return;
  const ticks = ruler._cachedTicks || (ruler._cachedTicks = Array.from(ruler.querySelectorAll('.art-ruler-tick')));
  const step = () => {
    let maxVal = 0;
    for (let i = 0; i < ticks.length; i++) {
      artRulerSmoothed[i] *= 0.82;
      if (artRulerSmoothed[i] > maxVal) maxVal = artRulerSmoothed[i];
      const scaleX = 1 + artRulerSmoothed[i] * 2.6;
      ticks[i].style.transform = `scaleX(${scaleX.toFixed(3)})`;
    }
    if (maxVal > 0.008) {
      artRulerDecayRafId = requestAnimationFrame(step);
    } else {
      artRulerSmoothed.fill(0);
      artRulerDecayRafId = null;
      ruler.classList.remove('is-wave-active');
      for (let i = 0; i < ticks.length; i++) {
        ticks[i].style.transform = '';
        ticks[i].style.opacity = '';
        ticks[i].style.backgroundColor = '';
      }
    }
  };
  artRulerDecayRafId = requestAnimationFrame(step);
}

function ensureAcousticVisualizerForNoteWheel() {
  if (typeof isVinylPlaying !== 'undefined' && isVinylPlaying && typeof vinylAudio !== 'undefined' && vinylAudio && !vinylAudio.paused && typeof vinylVisualizer !== 'undefined' && vinylVisualizer && !vinylVisualizer.rafId) {
    vinylVisualizer.attach(vinylVisualizer.activeCanvas || null);
  }
}

function ensureAcousticVisualizerForProfile() {
  if (typeof isVinylPlaying !== 'undefined' && isVinylPlaying && typeof vinylAudio !== 'undefined' && vinylAudio && !vinylAudio.paused && typeof vinylVisualizer !== 'undefined' && vinylVisualizer && !vinylVisualizer.rafId) {
    vinylVisualizer.attach(vinylVisualizer.activeCanvas || null);
  }
}

/* ========================================================================
   YEARNING FOR ART: CLOUDFLARE R2 VINYL ARCHIVE & TOP DYNAMIC CAPSULE ENGINE
   ======================================================================== */
function formatVinylTime(seconds) {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getVinylPlaySvg(playing) {
  return playing
    ? `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>`
    : `<svg class="w-3.5 h-3.5 translate-x-[1px]" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>`;
}

function getVinylLoopSvg(mode) {
  const icon = `
    <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="17 1 21 5 17 9"></polyline>
      <path d="M3 11V9a4 4 0 0 1 4-4h14"></path>
      <polyline points="7 23 3 19 7 15"></polyline>
      <path d="M21 13v2a4 4 0 0 1-4 4H3"></path>
    </svg>`;
  if (mode === 'one') {
    return `${icon}<span class="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#f0a8c3] text-[#111] font-mono-code text-[8px] font-bold flex items-center justify-center">1</span>`;
  }
  return icon;
}

/**
 * Shows or hides the top sticky vinyl capsule based on route and playback:
 * - On Art page: visible (never blocks reading).
 * - On other pages while playing: stays seamlessly alive at the top (music never cuts off).
 * - On other pages when idle/paused: completely hidden (0px layout footprint).
 */
let lastVinylDockRouteWasArt = false;

function syncTopVinylDockForRoute() {
  const dock = document.getElementById('top-vinyl-dock');
  const gotoArtBtn = document.getElementById('sheet-goto-art-btn');
  if (!dock) return;

  const isOnArt = currentView === 'chapter' && activeBookId === 'art';
  const isOnActivePodcastDetail =
    isOnArt &&
    artActiveTab === 'podcast' &&
    Boolean(activePodcastDetailId) &&
    activeAudioKind === 'podcast' &&
    String(activePodcastDetailId) === String(activePodcastId);

  // Leaving Art -> auto-collapse player into compact bottom-left spinning orb; entering Art -> expand dock
  if (lastVinylDockRouteWasArt && !isOnArt && !isTopVinylCollapsed) {
    isTopVinylCollapsed = true;
    toggleTurntableSheet(false);
  } else if (!lastVinylDockRouteWasArt && isOnArt) {
    isTopVinylCollapsed = false;
  }
  lastVinylDockRouteWasArt = isOnArt;

  const isOnPodcastList = isOnArt && artActiveTab === 'podcast' && !activePodcastDetailId;
  const shouldShow = isOnActivePodcastDetail
    ? false
    : (isOnArt ? (activeAudioKind === 'podcast' ? isVinylPlaying || Boolean(activePodcastId) : !isOnPodcastList || isVinylPlaying) : isVinylPlaying);
  document.body.classList.toggle('has-top-vinyl-dock', Boolean(shouldShow));
  dock.classList.toggle('is-podcast-mode', activeAudioKind === 'podcast');

  if (gotoArtBtn) {
    gotoArtBtn.classList.toggle('hidden', isOnArt);
  }

  if (!shouldShow) {
    dock.classList.add('opacity-0', 'is-dock-hidden', 'hidden');
    return;
  }

  dock.classList.remove('hidden');
  requestAnimationFrame(() => {
    dock.classList.remove('opacity-0', 'is-dock-hidden');
  });

  syncTopCapsuleVisuals();
  // Keep perched butterfly aligned smoothly if top capsule height shifted
  if (currentView === 'chapter') {
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
}

function setTopVinylCollapsed(collapsed) {
  isTopVinylCollapsed = Boolean(collapsed);
  if (isTopVinylCollapsed) {
    toggleTurntableSheet(false);
  }
  syncTopCapsuleVisuals();
  if (currentView === 'chapter') {
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
}

function toggleTurntableSheet(open, fromPopstate = false) {
  if (open && activeAudioKind === 'podcast' && activePodcastId) {
    openPodcastEpisodeDetail(activePodcastId);
    return;
  }
  const prevOpen = isTurntableSheetOpen;
  isTurntableSheetOpen = Boolean(open);
  document.body.classList.toggle('has-turntable-sheet-open', isTurntableSheetOpen);
  const backdrop = document.getElementById('vinyl-sheet-backdrop');
  const panel = document.getElementById('vinyl-sheet-panel');
  if (!backdrop || !panel) return;

  if (isTurntableSheetOpen) {
    if (!prevOpen && typeof pushOverlayHistoryMarker === 'function') {
      pushOverlayHistoryMarker('turntable-sheet');
    }
    syncTopCapsuleVisuals();
    backdrop.classList.remove('hidden');
    requestAnimationFrame(() => {
      backdrop.classList.remove('opacity-0');
      panel.classList.remove('translate-y-10', 'opacity-0');
    });
  } else {
    if (prevOpen) {
      if (fromPopstate) {
        if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('turntable-sheet');
      } else if (typeof popOverlayHistoryMarker === 'function') {
        popOverlayHistoryMarker('turntable-sheet');
      }
    }
    backdrop.classList.add('opacity-0');
    panel.classList.add('translate-y-10', 'opacity-0');
    const waveCanvas = document.getElementById('sheet-wave-canvas');
    if (waveCanvas) {
      const wctx = waveCanvas.getContext('2d');
      if (wctx) wctx.clearRect(0, 0, waveCanvas.width, waveCanvas.height);
    }
    setTimeout(() => {
      if (!isTurntableSheetOpen) backdrop.classList.add('hidden');
    }, 280);
  }
}

function triggerTopDockPulse() {
  document.querySelectorAll('.js-top-pill-shell').forEach(el => {
    el.classList.remove('dock-receive-pulse');
    void el.offsetWidth;
    el.classList.add('dock-receive-pulse');
  });
}

/**
 * Smooth GPU-composited flight pulling the physical black vinyl out of its sleeve
 * and docking it straight into the top capsule turntable.
 */
function animateVinylExtractionToTopCapsule(track) {
  const cardEl = document.querySelector(`[data-vinyl-card="${track.id}"]`);
  const sourceDiscEl = cardEl ? cardEl.querySelector('.peek-disc') : null;
  const targetDiscEl = document.getElementById(isTopVinylCollapsed ? 'top-fly-target-mini' : 'top-fly-target');
  const actorEl = document.getElementById('flying-vinyl-actor');
  const actorLabelEl = document.getElementById('flying-vinyl-label');

  if (!cardEl || !sourceDiscEl || !targetDiscEl || !actorEl) {
    extractedVinylId = track.id;
    triggerTopDockPulse();
    syncArtShelfPlayingState();
    return;
  }

  if (vinylFlightFrame) {
    cancelAnimationFrame(vinylFlightFrame);
    vinylFlightFrame = null;
  }

  // 1. Tactile slide-out from cardboard sleeve
  cardEl.classList.remove('is-in-player');
  cardEl.classList.add('is-pulling');

  setTimeout(() => {
    const startRect = sourceDiscEl.getBoundingClientRect();
    const endRect = targetDiscEl.getBoundingClientRect();

    cardEl.classList.remove('is-pulling');
    extractedVinylId = track.id;
    cardEl.classList.add('is-in-player');
    syncArtShelfPlayingState();

    if (!endRect.width || !startRect.width) {
      triggerTopDockPulse();
      return;
    }

    const startCx = startRect.left + startRect.width / 2;
    const startCy = startRect.top + startRect.height / 2;
    const endCx = endRect.left + endRect.width / 2;
    const endCy = endRect.top + endRect.height / 2;
    const startSize = startRect.width || 80;
    const endScale = Math.max(0.32, endRect.width / startSize);

    if (actorLabelEl) {
      const accent = sanitizeHexColor(track.accent, '#522437');
      const safeCoverUrl = sanitizeSafeMediaUrl(track.coverUrl);
      actorLabelEl.innerHTML = safeCoverUrl
        ? `<img src="${escapeHtmlSafely(safeCoverUrl)}" alt="" class="w-full h-full object-cover rounded-full" /><span class="absolute w-1.5 h-1.5 rounded-full bg-[#0c0d0f]"></span>`
        : `<span class="w-full h-full rounded-full block" style="background:${accent};"></span><span class="absolute w-1.5 h-1.5 rounded-full bg-[#0c0d0f]"></span>`;
    }

    const midX = (startCx + endCx) * 0.5 + (endCx >= startCx ? 50 : -50);
    const midY = Math.min(startCy, endCy) - 55;

    actorEl.style.opacity = '1';
    const duration = 560;
    const startTime = performance.now();

    function step(now) {
      const rawT = Math.min((now - startTime) / duration, 1);
      const t = rawT < 0.5
        ? 4 * rawT * rawT * rawT
        : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

      const inv = 1 - t;
      const x = inv * inv * startCx + 2 * inv * t * midX + t * t * endCx;
      const y = inv * inv * startCy + 2 * inv * t * midY + t * t * endCy;
      const scale = 1 + (endScale - 1) * t;
      const spinDeg = rawT * 390;

      actorEl.style.transform = `translate3d(${x - startSize / 2}px, ${y - startSize / 2}px, 0) scale(${scale.toFixed(3)}) rotate(${spinDeg.toFixed(1)}deg)`;
      actorEl.style.opacity = rawT > 0.86 ? String((1 - rawT) / 0.14) : '1';

      if (rawT < 1) {
        vinylFlightFrame = requestAnimationFrame(step);
      } else {
        vinylFlightFrame = null;
        actorEl.style.opacity = '0';
        actorEl.style.transform = 'translate3d(-200px, -200px, 0)';
        triggerTopDockPulse();
      }
    }

    vinylFlightFrame = requestAnimationFrame(step);
  }, 180);
}

function syncTopCapsuleVisuals() {
  const expandedEl = document.getElementById('top-pill-expanded');
  const collapsedEl = document.getElementById('top-pill-collapsed');
  if (expandedEl) expandedEl.classList.toggle('hidden', isTopVinylCollapsed);
  if (collapsedEl) collapsedEl.classList.toggle('hidden', !isTopVinylCollapsed);

  const dockEl = document.getElementById('top-vinyl-dock');
  if (dockEl) dockEl.classList.toggle('is-podcast-mode', activeAudioKind === 'podcast');

  if (activeAudioKind === 'podcast' && activePodcastId) {
    const ep = artPodcastEpisodes.find(e => String(e.id) === String(activePodcastId)) || null;
    document.querySelectorAll('.js-track-title').forEach(el => {
      el.textContent = ep ? (ep.title || 'Untitled Episode') : 'Podcast';
    });
    const subEl = document.getElementById('top-pill-sub');
    if (subEl) {
      const rateLbl = `${podcastPlaybackRate % 1 === 0 ? podcastPlaybackRate : podcastPlaybackRate.toFixed(2).replace(/0$/, '')}×`;
      subEl.textContent = isVinylPlaying ? `PODCAST · ${rateLbl}` : 'PODCAST · PAUSED';
    }
    const accent = sanitizeHexColor(ep && ep.accent, '#0a84ff');
    const safeCoverUrl = sanitizeSafeMediaUrl(ep && ep.coverUrl);
    const labelKey = `pod::${ep ? ep.id : 'none'}::${safeCoverUrl}::${accent}`;
    const labelHtml = safeCoverUrl
      ? `<img src="${escapeHtmlSafely(safeCoverUrl)}" alt="" class="w-full h-full object-cover" />`
      : `<span class="w-full h-full block" style="background: linear-gradient(145deg, ${accent}, #111827);"></span>`;
    document.querySelectorAll('.js-disc-label').forEach(el => {
      if (el.dataset.renderedLabelKey !== labelKey) {
        el.dataset.renderedLabelKey = labelKey;
        el.innerHTML = labelHtml;
      }
    });
    document.querySelectorAll('.js-spin-disc').forEach(el => el.classList.remove('is-spinning'));
    document.querySelectorAll('.js-play-btn').forEach(el => {
      el.innerHTML = getVinylPlaySvg(isVinylPlaying);
    });
    const orbDot = document.getElementById('top-orb-status-dot');
    if (orbDot) {
      orbDot.className = isVinylPlaying
        ? 'w-2 h-2 rounded-full bg-[#0a84ff]'
        : 'w-2 h-2 rounded-full bg-white/35';
    }
    syncVinylProgressOnly(true);
    syncVinylSleepTimerUi();
    syncArtMediaSession(null);
    return;
  }

  const track = artVinylTracks.find(t => t.id === activeVinylId) || artVinylTracks[0] || null;
  const isLoaded = Boolean(track && extractedVinylId === track.id);

  document.querySelectorAll('.js-track-title').forEach(el => {
    el.textContent = track ? (track.title || 'Untitled') : 'No Vinyl Loaded';
  });

  const subEl = document.getElementById('top-pill-sub');
  if (subEl) {
    const isOnArt = currentView === 'chapter' && activeBookId === 'art';
    if (!track) {
      subEl.textContent = 'PRESS IN ART';
    } else if (isVinylPlaying) {
      subEl.textContent = isOnArt ? 'SPINNING · DECK' : 'PLAYING · BACKGROUND';
    } else {
      subEl.textContent = isLoaded ? 'PAUSED · TAP DECK' : 'READY · TAP PLAY';
    }
  }

  const artistEl = document.getElementById('sheet-track-artist');
  const reviewEl = document.getElementById('sheet-track-review');
  const sealEl = document.getElementById('sheet-track-seal');
  if (artistEl) artistEl.textContent = track ? (track.artist || 'Curated by Rudy') : 'Rudy\'s Listening Room';
  if (reviewEl) reviewEl.textContent = track ? (track.review || '') : '';
  if (sealEl) {
    if (track) {
      const seal = buildTrackButterflySealSvg(track, 24);
      sealEl.innerHTML = `${seal.svg}<span>SEAL · ${seal.code}</span>`;
      sealEl.classList.remove('hidden');
    } else {
      sealEl.innerHTML = '';
      sealEl.classList.add('hidden');
    }
  }

  const accent = sanitizeHexColor(track && track.accent, '#522437');
  const safeCoverUrl = sanitizeSafeMediaUrl(track && track.coverUrl);
  const labelKey = `${track ? track.id : 'none'}::${safeCoverUrl}::${accent}`;
  const labelHtml = safeCoverUrl
    ? `<img src="${escapeHtmlSafely(safeCoverUrl)}" alt="" class="w-full h-full object-cover rounded-full" /><span class="absolute w-1.5 h-1.5 rounded-full bg-[#0c0d0f] border border-[#e4d4a7]/60"></span>`
    : `<span class="w-full h-full rounded-full block" style="background: radial-gradient(circle at 30% 30%, ${accent}, #181016);"></span><span class="absolute w-1.5 h-1.5 rounded-full bg-[#0c0d0f] border border-[#e4d4a7]/60"></span>`;

  document.querySelectorAll('.js-disc-label').forEach(el => {
    if (el.dataset.renderedLabelKey !== labelKey) {
      el.dataset.renderedLabelKey = labelKey;
      el.innerHTML = labelHtml;
    }
  });
  document.querySelectorAll('.js-spin-disc').forEach(el => {
    el.classList.toggle('is-spinning', isVinylPlaying);
  });
  document.querySelectorAll('.js-tonearm').forEach(el => {
    const wasPlaying = el.classList.contains('is-playing');
    el.classList.toggle('is-playing', isVinylPlaying);
    if (!wasPlaying && isVinylPlaying) {
      el.classList.remove('is-stylus-landing');
      void el.offsetWidth;
      el.classList.add('is-stylus-landing');
      setTimeout(() => el.classList.remove('is-stylus-landing'), 900);
    }
  });
  document.querySelectorAll('.js-play-btn').forEach(el => {
    el.innerHTML = getVinylPlaySvg(isVinylPlaying);
  });
  if (typeof syncNoteAstrolabeAccentColor === 'function') syncNoteAstrolabeAccentColor();

  const orbDot = document.getElementById('top-orb-status-dot');
  if (orbDot) {
    orbDot.className = isVinylPlaying
      ? 'w-2 h-2 rounded-full bg-emerald-400'
      : 'w-2 h-2 rounded-full bg-white/35';
  }

  document.querySelectorAll('.js-loop-btn').forEach(el => {
    el.innerHTML = getVinylLoopSvg(vinylLoopMode);
    if (vinylLoopMode === 'one') {
      el.classList.remove('text-white/35', 'text-[#e4d4a7]');
      el.classList.add('text-[#f0a8c3]');
      el.title = 'Repeat One';
    } else if (vinylLoopMode === 'all') {
      el.classList.remove('text-white/35', 'text-[#f0a8c3]');
      el.classList.add('text-[#e4d4a7]');
      el.title = 'Repeat All';
    } else {
      el.classList.remove('text-[#e4d4a7]', 'text-[#f0a8c3]');
      el.classList.add('text-white/35');
      el.title = 'Loop Off';
    }
  });

  syncVinylProgressOnly(true);
  syncVinylSleepTimerUi();
  syncArtFolioAura();
  syncTopCapsuleHaloState();
  syncArtMediaSession(track);
}

/**
 * Throttled, zero-reflow progress bar update (~4fps) to keep audio playback silky smooth.
 */
function syncVinylProgressOnly(force = false) {
  const now = performance.now();
  if (!force && now - lastProgressPaintMs < 220) return;
  lastProgressPaintMs = now;

  const audio = document.getElementById('vinyl-audio-engine');
  if (!audio) return;
  const cur = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
  const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
  const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;

  const fillEl = document.getElementById('top-pill-progress-fill');
  if (fillEl) fillEl.style.width = `${pct.toFixed(1)}%`;

  const barEl = document.getElementById('sheet-progress-bar');
  const curEl = document.getElementById('sheet-time-cur');
  const durEl = document.getElementById('sheet-time-dur');
  if (barEl) barEl.value = pct.toFixed(1);
  if (curEl) curEl.textContent = formatVinylTime(cur);
  if (durEl) durEl.textContent = formatVinylTime(dur);

  if (activeAudioKind === 'podcast' && activePodcastId) {
    syncPodcastLiveUi(cur, dur, pct);
  }
}

function hexToRgbTriplet(hex) {
  const clean = String(hex || '').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '212, 122, 156';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `${r}, ${g}, ${b}`;
}

function extractDominantRgbFromCover(coverUrl, fallbackHex, onReady) {
  const fallbackRgb = hexToRgbTriplet(fallbackHex);
  const safeUrl = sanitizeSafeMediaUrl(coverUrl);
  if (!safeUrl) {
    onReady(fallbackRgb);
    return;
  }
  if (vinylCoverRgbCache.has(safeUrl)) {
    onReady(vinylCoverRgbCache.get(safeUrl));
    return;
  }
  onReady(fallbackRgb);
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 16;
        canvas.height = 16;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 16, 16);
        const data = ctx.getImageData(0, 0, 16, 16).data;
        let rSum = 0, gSum = 0, bSum = 0, weightSum = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
          if (a < 160) continue;
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
          const luma = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
          if (luma < 0.08 || luma > 0.94) continue;
          const w = 0.35 + sat * 2.2;
          rSum += r * w;
          gSum += g * w;
          bSum += b * w;
          weightSum += w;
        }
        if (weightSum > 0) {
          const rgb = `${Math.round(rSum / weightSum)}, ${Math.round(gSum / weightSum)}, ${Math.round(bSum / weightSum)}`;
          vinylCoverRgbCache.set(safeUrl, rgb);
          onReady(rgb);
        } else {
          vinylCoverRgbCache.set(safeUrl, fallbackRgb);
        }
      } catch (_e) {
        vinylCoverRgbCache.set(safeUrl, fallbackRgb);
      }
    };
    img.onerror = () => {
      vinylCoverRgbCache.set(safeUrl, fallbackRgb);
    };
    img.src = safeUrl;
  } catch (_e) {}
}

function syncArtFolioAura() {
  const folioEl = document.getElementById('reader-folio');
  const sheetPanel = document.getElementById('vinyl-sheet-panel');
  const isArt = currentView === 'chapter' && activeBookId === 'art';
  const activeTrack = artVinylTracks.find(t => t.id === activeVinylId) || artVinylTracks[0] || null;

  if (!isVinylPlaying && !isTurntableSheetOpen) {
    if (folioEl) folioEl.classList.remove('is-art-playing-aura');
    if (sheetPanel) sheetPanel.classList.remove('is-sheet-aura-active');
    return;
  }

  const applyRgb = (rgb) => {
    document.documentElement.style.setProperty('--art-aura-rgb', rgb);
    if (folioEl) folioEl.classList.toggle('is-art-playing-aura', Boolean(isArt && isVinylPlaying));
    if (sheetPanel) sheetPanel.classList.toggle('is-sheet-aura-active', Boolean(isTurntableSheetOpen && activeTrack));
  };

  extractDominantRgbFromCover(activeTrack && activeTrack.coverUrl, activeTrack && activeTrack.accent, applyRgb);
}

/* ========================================================================
   SLEEP TIMER (15m / 30m / 45m / END OF TRACK) WITH 3s GENTLE FADE-OUT
   ======================================================================== */
function clearVinylSleepTimer(restoreVol = false) {
  vinylSleepTimerMode = 'off';
  vinylSleepEndMs = 0;
  if (vinylSleepIntervalId) {
    clearInterval(vinylSleepIntervalId);
    vinylSleepIntervalId = null;
  }
  if (vinylSleepFadeTimerId) {
    clearInterval(vinylSleepFadeTimerId);
    vinylSleepFadeTimerId = null;
  }
  if (restoreVol) {
    const audio = document.getElementById('vinyl-audio-engine');
    if (audio) audio.volume = Math.max(0.1, Math.min(1, vinylSleepBaseVolume || 0.85));
  }
  syncVinylSleepTimerUi();
}

function triggerVinylSleepFadeOut() {
  const audio = document.getElementById('vinyl-audio-engine');
  if (vinylSleepIntervalId) {
    clearInterval(vinylSleepIntervalId);
    vinylSleepIntervalId = null;
  }
  if (!audio || audio.paused) {
    clearVinylSleepTimer(false);
    return;
  }
  vinylSleepBaseVolume = Number.isFinite(audio.volume) && audio.volume > 0.05 ? audio.volume : 0.85;
  let step = 0;
  const totalSteps = 28;
  if (vinylSleepFadeTimerId) clearInterval(vinylSleepFadeTimerId);
  vinylSleepFadeTimerId = setInterval(() => {
    step += 1;
    const ratio = Math.max(0, 1 - step / totalSteps);
    audio.volume = Number((vinylSleepBaseVolume * ratio).toFixed(3));
    if (step >= totalSteps) {
      clearInterval(vinylSleepFadeTimerId);
      vinylSleepFadeTimerId = null;
      audio.pause();
      audio.volume = vinylSleepBaseVolume;
      vinylSleepTimerMode = 'off';
      vinylSleepEndMs = 0;
      syncVinylSleepTimerUi();
    }
  }, 100);
}

function syncVinylSleepTimerUi() {
  const btn = document.getElementById('sheet-sleep-timer-btn');
  if (!btn) return;
  if (vinylSleepTimerMode === 'off') {
    btn.textContent = '☾ Sleep';
    btn.classList.remove('is-active');
    btn.title = 'Set Sleep Timer (15m / 30m / 45m / End of Track)';
    return;
  }
  btn.classList.add('is-active');
  if (vinylSleepTimerMode === 'track') {
    btn.textContent = '☾ Track End';
    btn.title = 'Stops after current track finishes (click to turn off)';
    return;
  }
  const remainSec = Math.max(0, Math.ceil((vinylSleepEndMs - Date.now()) / 1000));
  const mm = String(Math.floor(remainSec / 60)).padStart(2, '0');
  const ss = String(remainSec % 60).padStart(2, '0');
  btn.textContent = `☾ ${mm}:${ss}`;
  btn.title = `Sleep Timer active (${mm}:${ss} remaining — click to cycle)`;
}

function cycleVinylSleepTimer() {
  const order = ['off', '15', '30', '45', 'track'];
  const nextMode = order[(order.indexOf(vinylSleepTimerMode) + 1) % order.length];
  if (vinylSleepIntervalId) {
    clearInterval(vinylSleepIntervalId);
    vinylSleepIntervalId = null;
  }
  if (vinylSleepFadeTimerId) {
    clearInterval(vinylSleepFadeTimerId);
    vinylSleepFadeTimerId = null;
    const audio = document.getElementById('vinyl-audio-engine');
    if (audio) audio.volume = vinylSleepBaseVolume;
  }
  vinylSleepTimerMode = nextMode;
  if (nextMode === 'off' || nextMode === 'track') {
    vinylSleepEndMs = 0;
  } else {
    const mins = parseInt(nextMode, 10) || 15;
    vinylSleepEndMs = Date.now() + mins * 60 * 1000;
    vinylSleepIntervalId = setInterval(() => {
      if (Date.now() >= vinylSleepEndMs) {
        triggerVinylSleepFadeOut();
      } else {
        syncVinylSleepTimerUi();
      }
    }, 1000);
  }
  syncVinylSleepTimerUi();
}

function syncArtShelfPlayingState() {
  syncArtFolioAura();
  if (typeof refreshMomentLinkedTrackSlots === 'function') {
    refreshMomentLinkedTrackSlots();
  }
  if (typeof refreshProfileRightBentoWidget === 'function') {
    refreshProfileRightBentoWidget();
  }
  if (currentView !== 'chapter' || activeBookId !== 'art') return;

  const activeTrack = artVinylTracks.find(t => t.id === activeVinylId) || getArtTrackForRulerAccent();
  if (activeTrack && isVinylPlaying) {
    syncArtRulerAccentColor(activeTrack);
  }

  artVinylTracks.forEach((track, idx) => {
    const isInPlayer = extractedVinylId === track.id;
    const isThisSpinning = isInPlayer && isVinylPlaying;
    const numStr = String(idx + 1).padStart(2, '0');

    const card = document.querySelector(`[data-vinyl-card="${track.id}"]`);
    const sleeveTag = document.querySelector(`[data-sleeve-tag="${track.id}"]`);
    const playBtn = document.querySelector(`[data-shelf-playbtn="${track.id}"]`);

    if (card) {
      card.classList.toggle('is-in-player', isInPlayer);
      card.classList.toggle('is-playing', isThisSpinning);
      const tabDot = card.querySelector('.art-wheel-tab-playdot');
      if (tabDot) tabDot.classList.toggle('is-active', isThisSpinning);
    }
    if (sleeveTag) {
      sleeveTag.textContent = isInPlayer ? 'ON DECK' : `SIDE A · ${numStr}`;
    }
    if (playBtn) {
      playBtn.classList.toggle('is-playing', isThisSpinning);
      playBtn.innerHTML = `${getVinylPlaySvg(isThisSpinning)}<span>${isThisSpinning ? 'Pause' : 'Play'}</span>`;
    }
  });

  const cfMeta = document.getElementById('art-cf-meta');
  if (cfMeta) {
    const visible = getVisibleArtTracks();
    const focused = visible[artStageIdx];
    const eq = cfMeta.querySelector('.art-cf-eq-bars');
    if (eq && focused) {
      eq.classList.toggle('is-active', Boolean(isVinylPlaying && extractedVinylId === focused.id));
    }
  }
  syncTopCapsuleHaloState();
  syncArtReviewModalPlayState();
}

async function fetchArtVinylCatalog(force = false) {
  if (artFetchInFlight && !force) return;
  artFetchInFlight = true;
  hasFetchedArtCatalog = true;
  try {
    const token = typeof getAuthorAccessTokenSafe === 'function' ? await getAuthorAccessTokenSafe() : '';
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/art-music`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: 'no-store'
    });
    if (!res.ok) {
      hasFetchedArtCatalog = false;
      return;
    }
    const data = await res.json();
    if (Array.isArray(data)) {
      if (token) {
        artHasSyncedAdminCatalog = true;
        if (typeof artNeedsAdminCatalogRefresh !== 'undefined') {
          artNeedsAdminCatalogRefresh = false;
        }
      } else {
        artHasSyncedAdminCatalog = false;
      }
      artVinylTracks = isAuthorAuthenticated ? data : data.filter(t => t && !t.hidden);
      if (!activeVinylId && artVinylTracks.length > 0) {
        activeVinylId = artVinylTracks[0].id;
      }
      if (activeVinylId && !artVinylTracks.some(t => t && t.id === activeVinylId)) {
        activeVinylId = artVinylTracks[0] ? artVinylTracks[0].id : null;
      }
      syncTopCapsuleVisuals();
      if (currentView === 'chapter' && activeBookId === 'art') {
        renderChapterContent('art');
        setTimeout(() => syncButterflyToCloseButton(false), 60);
      } else {
        if (typeof refreshMomentLinkedTrackSlots === 'function') {
          refreshMomentLinkedTrackSlots();
        }
        if (typeof refreshProfileRightBentoWidget === 'function') {
          refreshProfileRightBentoWidget();
        }
        if (typeof syncFolioDockRail === 'function') {
          syncFolioDockRail();
        }
      }
    }
  } catch (err) {
    hasFetchedArtCatalog = false;
    console.warn('Vinyl catalog sync skipped:', err);
  } finally {
    artFetchInFlight = false;
  }
}

async function saveArtVinylCatalogToR2(updatedTracks, opts = {}) {
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated) {
    throw new Error('Author login required.');
  }
  if (!opts.forceOverwrite && !artHasSyncedAdminCatalog) {
    fetchArtVinylCatalog(true);
    throw new Error('Cloud vinyl catalog is still syncing your Admin session — please click Save again in 1 second.');
  }
  const { data: sessionData } = await client.auth.getSession();
  const accessToken = sessionData && sessionData.session ? sessionData.session.access_token : '';

  const headers = {
    'Authorization': `Bearer ${accessToken}`,
    'Content-Type': 'application/json'
  };
  if (opts.forceOverwrite) {
    headers['X-Confirm-Bulk-Shrink'] = '1';
  }

  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/art-music`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(updatedTracks)
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error || `Catalog save failed (${res.status})`);
  }
  return json;
}

async function artRestoreCatalogFromCloudBackup() {
  if (!isAuthorAuthenticated) return;
  const token = typeof getAuthorAccessTokenSafe === 'function' ? await getAuthorAccessTokenSafe() : '';
  if (!token) {
    alert('Please sign in as Admin first.');
    return;
  }
  try {
    const checkRes = await fetch(`${R2_UPLOAD_ENDPOINT}/art-music-backup`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store'
    });
    const info = await checkRes.json().catch(() => ({}));
    if (!checkRes.ok || !info.ok) {
      alert(`Art backup check failed: ${info.error || 'Deploy latest worker.js first'}`);
      return;
    }
    const slots = Array.isArray(info.slots) ? info.slots : [];
    if (!info.exists || slots.length === 0) {
      alert('No previous Art vinyl snapshot was found in R2 yet.');
      return;
    }

    let chosenSlot = slots[0].slot;
    if (slots.length > 1) {
      const lines = slots.map(s => {
        const ts = s.uploadedAt ? new Date(s.uploadedAt).toLocaleString() : 'Unknown time';
        const sample = Array.isArray(s.sampleTitles) && s.sampleTitles.length ? s.sampleTitles.slice(0, 3).join(', ') : '';
        return `${s.slot}. [${ts}] ${s.trackCount} track(s) — ${sample}`;
      }).join('\n');
      const rawPick = prompt(`Found ${slots.length} Art vinyl snapshot(s) in R2:\n\n${lines}\n\nEnter snapshot number to restore (default ${slots[0].slot}):`, String(slots[0].slot));
      if (rawPick === null) return;
      const num = Number(rawPick.trim());
      if (slots.some(s => s.slot === num)) {
        chosenSlot = num;
      } else {
        alert('Invalid snapshot number.');
        return;
      }
    } else {
      const s = slots[0];
      const ts = s.uploadedAt ? new Date(s.uploadedAt).toLocaleString() : 'Unknown time';
      const preview = Array.isArray(s.sampleTitles) ? s.sampleTitles.map(t => `• ${t}`).join('\n') : '';
      const ok = confirm(`Found ${s.trackCount} track(s) in previous Art R2 backup (${ts}):\n\n${preview}\n\nRestore now?`);
      if (!ok) return;
    }

    const restoreRes = await fetch(`${R2_UPLOAD_ENDPOINT}/art-music-restore`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ slot: chosenSlot })
    });
    const restored = await restoreRes.json().catch(() => ({}));
    if (!restoreRes.ok || !restored.ok || !Array.isArray(restored.tracks)) {
      alert(`Art restore failed: ${restored.error || 'Unknown error'}`);
      return;
    }
    artVinylTracks = restored.tracks;
    hasFetchedArtCatalog = true;
    artHasSyncedAdminCatalog = true;
    if (typeof artNeedsAdminCatalogRefresh !== 'undefined') artNeedsAdminCatalogRefresh = false;
    if (!activeVinylId && artVinylTracks.length > 0) activeVinylId = artVinylTracks[0].id;
    syncTopCapsuleVisuals();
    if (currentView === 'chapter' && activeBookId === 'art') {
      renderChapterContent('art');
    } else if (typeof refreshProfileRightBentoWidget === 'function') {
      refreshProfileRightBentoWidget();
    }
    if (typeof refreshMomentLinkedTrackSlots === 'function') refreshMomentLinkedTrackSlots();
    alert(`✓ Restored ${restored.restoredCount} vinyl track(s) from R2 snapshot #${restored.slot || chosenSlot}!`);
  } catch (err) {
    alert(`Art restore error: ${err.message || err}`);
  }
}

/**
 * Compresses oversized album cover art to max 640x640 WebP/JPEG via shared core helper before R2 upload.
 */
function compressCoverArtForSpeed(file) {
  if (typeof compressImageFileForSpeed === 'function') {
    return compressImageFileForSpeed(file, 640, 0.84);
  }
  return Promise.resolve(file);
}

function handleVinylAudioPick(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  selectedVinylAudioFile = file;
  const titleInput = document.getElementById('vinyl-title-input');
  if (titleInput && !titleInput.value.trim()) {
    titleInput.value = file.name.replace(/\.[^/.]+$/, '');
  }
  updatePickedVinylSummary();
  event.target.value = '';
}

function handleVinylCoverPick(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  selectedVinylCoverFile = file;
  updatePickedVinylSummary();
  if (typeof warnIfUnsupportedHeicFiles === 'function') {
    warnIfUnsupportedHeicFiles([file], (msg, isWarn) => {
      const statusEl = document.getElementById('vinyl-composer-status');
      if (statusEl) {
        statusEl.textContent = msg;
        statusEl.className = `font-mono-code text-[11px] ${isWarn ? 'text-amber-300' : 'text-[#e4d4a7]'}`;
        statusEl.classList.remove('hidden');
      }
    });
  }
  event.target.value = '';
}

function updatePickedVinylSummary() {
  const el = document.getElementById('vinyl-picked-summary');
  if (!el) return;
  const parts = [];
  if (selectedVinylAudioFile) {
    const mb = (selectedVinylAudioFile.size / (1024 * 1024)).toFixed(1);
    parts.push(`Audio: ${selectedVinylAudioFile.name} (${mb} MB)`);
  }
  if (selectedVinylCoverFile) {
    parts.push(`Cover: ${selectedVinylCoverFile.name}`);
  }
  if (parts.length > 0) {
    el.textContent = parts.join('  ·  ');
    el.classList.remove('hidden');
  } else {
    el.textContent = '';
    el.classList.add('hidden');
  }
}

async function publishNewVinylTrack() {
  if (!ensureSupabaseClient() || !isAuthorAuthenticated) return;

  const titleEl = document.getElementById('vinyl-title-input');
  const artistEl = document.getElementById('vinyl-artist-input');
  const moodEl = document.getElementById('vinyl-mood-input');
  const reviewEl = document.getElementById('vinyl-review-input');
  const statusEl = document.getElementById('vinyl-composer-status');
  const btn = document.getElementById('btn-publish-vinyl');

  const title = titleEl ? titleEl.value.trim() : '';
  const artist = artistEl && artistEl.value.trim() ? artistEl.value.trim() : 'Curated by Rudy';
  const mood = resolveCanonicalArtMood(moodEl ? moodEl.value : '');
  const review = reviewEl ? reviewEl.value.trim() : '';

  if (!selectedVinylAudioFile) {
    if (statusEl) {
      statusEl.textContent = 'Please select an audio file (MP3, M4A, WAV, FLAC) first.';
      statusEl.className = 'font-mono-code text-[11px] text-amber-300';
      statusEl.classList.remove('hidden');
    }
    return;
  }

  btn.disabled = true;
  btn.textContent = 'PRESSING...';
  if (statusEl) {
    statusEl.textContent = 'Uploading audio & custom review to Cloudflare R2...';
    statusEl.className = 'font-mono-code text-[11px] text-[#e4d4a7]';
    statusEl.classList.remove('hidden');
  }

  try {
    const audioUpload = await uploadSingleFileToR2(selectedVinylAudioFile);
    let coverUpload = { url: '', key: '' };
    if (selectedVinylCoverFile) {
      const optimizedCover = await compressCoverArtForSpeed(selectedVinylCoverFile);
      coverUpload = await uploadSingleFileToR2(optimizedCover);
    }

    const palette = ['#522437', '#215273', '#6b5628', '#3c4a38', '#46284a'];
    const newTrack = {
      id: `lp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title || selectedVinylAudioFile.name.replace(/\.[^/.]+$/, ''),
      artist,
      mood,
      review,
      audioUrl: audioUpload.url,
      audioKey: audioUpload.key,
      coverUrl: coverUpload.url || '',
      coverKey: coverUpload.key || '',
      accent: palette[artVinylTracks.length % palette.length],
      hidden: Boolean(newVinylHidden),
      createdAt: new Date().toISOString()
    };

    const updatedCatalog = [newTrack, ...artVinylTracks];
    await saveArtVinylCatalogToR2(updatedCatalog);

    artVinylTracks = updatedCatalog;
    newVinylHidden = false;
    if (!isVinylPlaying) {
      activeVinylId = newTrack.id;
    }
    editingVinylReviewId = null;
    selectedVinylAudioFile = null;
    selectedVinylCoverFile = null;
    artUploadDrawerOpen = false;
    artActiveFocusTrackId = newTrack.id;

    renderChapterContent('art');
    syncTopCapsuleVisuals();
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = `Upload failed: ${err.message || 'Please deploy the updated worker.js first.'}`;
      statusEl.className = 'font-mono-code text-[11px] text-rose-400';
      statusEl.classList.remove('hidden');
    }
    btn.disabled = false;
    btn.textContent = 'PRESS VINYL ↵';
  }
}

/**
 * Detects Safari / iOS WebKit engines where MediaElementAudioSourceNode + cross-origin
 * audio streams suffer from WebKit's silent-output bug. On WebKit we always stream
 * natively without hijacking <audio> so playback is 100% loud and instant.
 */
function isSafariAudioEngine() {
  const ua = navigator.userAgent || '';
  const isIOS = /iP(ad|hone|od)/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isDesktopSafari = /Safari/i.test(ua) && !/(Chrome|Chromium|CriOS|FxiOS|Edg|OPR|SamsungBrowser)/i.test(ua);
  return isIOS || isDesktopSafari;
}

let webAudioDisabledForSession = isSafariAudioEngine();

/**
 * Appends a lightweight cache-busting query (?v=cors) ONLY for R2 media URLs in CORS mode
 * so Chrome/Edge/Firefox bypass any stale pre-CORS 1-year `immutable` local disk cache.
 */
function buildCorsAudioPlaybackUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
  if (rawUrl.startsWith('https://media.studyenglishwith.me/') && !rawUrl.includes('?')) {
    return `${rawUrl}?v=cors`;
  }
  return rawUrl;
}

/**
 * Selects a vinyl record, triggers physical slide-out + curved flight into the top capsule,
 * and starts streaming immediately inside the click gesture (guarantees iOS/mobile playback).
 */
function selectVinylTrack(trackId, autoPlay = true) {
  const track = artVinylTracks.find(t => t.id === trackId);
  const audio = document.getElementById('vinyl-audio-engine');
  if (!track || !audio) return;

  // Clicking the already loaded record toggles Play/Pause
  if (activeAudioKind === 'music' && activeVinylId === trackId && extractedVinylId === trackId && audio.dataset.trackId === track.id && Boolean(audio.src)) {
    toggleVinylPlayPause();
    return;
  }

  // Always switch cleanly back to Music mode & reset playbackRate to 1.0x
  activeAudioKind = 'music';
  podcastPendingStartSec = null;
  audio.playbackRate = 1.0;
  activeVinylId = track.id;
  audio.muted = false;
  if (!Number.isFinite(audio.volume) || audio.volume <= 0) {
    audio.volume = 0.85;
  }
  syncMediaSessionHandlersForKind();

  const engine = ensureCapsuleHaloEngine();
  const canTryCorsWebAudio = !webAudioDisabledForSession && !(engine && engine.useFallback);

  // Unlock/resume AudioContext synchronously inside user click gesture (without binding <audio> yet!)
  if (autoPlay && engine && canTryCorsWebAudio) {
    engine.prepareContextOnUserGesture();
  }

  const safeAudioUrl = sanitizeSafeMediaUrl(track.audioUrl);
  if (!safeAudioUrl) return;
  const isSameTrackLoaded = audio.dataset.trackId === track.id && Boolean(audio.src);
  if (!isSameTrackLoaded) {
    audio.dataset.trackId = track.id;
    audio.dataset.rawUrl = safeAudioUrl;
    delete audio.dataset.corsFallbackFor;

    if (canTryCorsWebAudio) {
      audio.crossOrigin = 'anonymous';
      audio.src = buildCorsAudioPlaybackUrl(safeAudioUrl);
    } else {
      audio.removeAttribute('crossorigin');
      audio.crossOrigin = null;
      audio.src = safeAudioUrl;
    }
  }

  if (autoPlay) {
    // Trigger play directly inside the click event so mobile Safari never blocks audio
    audio.play().catch(err => console.warn('Playback awaiting interaction:', err));
  }

  // Return any previously loaded record sleeve back to shelf visually
  if (currentView === 'chapter' && activeBookId === 'art' && artActiveTab === 'music') {
    document.querySelectorAll('.vinyl-card').forEach(c => {
      if (c.getAttribute('data-vinyl-card') !== track.id) {
        c.classList.remove('is-in-player', 'is-playing', 'is-pulling', 'border-[#e4d4a7]/45', 'bg-[#e4d4a7]/[0.04]');
      }
    });
    animateVinylExtractionToTopCapsule(track);
  } else {
    extractedVinylId = track.id;
    triggerTopDockPulse();
  }

  syncTopCapsuleVisuals();
  syncArtShelfPlayingState();
  syncPodcastPlayingUi();
}

function toggleVinylPlayPause() {
  const audio = document.getElementById('vinyl-audio-engine');
  if (activeAudioKind === 'podcast' && activePodcastId) {
    const ep = artPodcastEpisodes.find(e => String(e.id) === String(activePodcastId));
    if (!audio || !ep) return;
    if (audio.dataset.trackId !== `pod:${ep.id}` || !audio.src) {
      selectPodcastEpisode(ep.id, true);
      return;
    }
    if (audio.paused) {
      audio.muted = false;
      audio.playbackRate = podcastPlaybackRate;
      audio.play().catch(err => console.warn('Podcast playback error:', err));
    } else {
      audio.pause();
    }
    return;
  }
  const track = artVinylTracks.find(t => t.id === activeVinylId) || artVinylTracks[0];
  if (!audio || !track) return;

  if (audio.dataset.trackId !== track.id || !audio.src || extractedVinylId !== track.id) {
    selectVinylTrack(track.id, true);
    return;
  }

  if (audio.paused) {
    audio.muted = false;
    audio.playbackRate = 1.0;
    const engine = ensureCapsuleHaloEngine();
    if (engine && !webAudioDisabledForSession && !engine.useFallback) {
      engine.prepareContextOnUserGesture();
    }
    audio.play().catch(err => console.warn('Playback error:', err));
  } else {
    audio.pause();
  }
}

function playAdjacentVinyl(direction) {
  if (activeAudioKind === 'podcast') {
    seekPodcastByDelta(direction < 0 ? -15 : 15);
    return;
  }
  if (artVinylTracks.length === 0) return;
  const visible = currentView === 'chapter' && activeBookId === 'art' ? getVisibleArtTracks() : artVinylTracks;
  const list = visible.length > 0 ? visible : artVinylTracks;
  const currentIdx = list.findIndex(t => t.id === activeVinylId);
  const safeIdx = currentIdx >= 0 ? currentIdx : 0;
  const nextIdx = (safeIdx + direction + list.length) % list.length;
  const nextTrack = list[nextIdx];
  artActiveFocusTrackId = nextTrack.id;
  selectVinylTrack(nextTrack.id, true);
  if (currentView === 'chapter' && activeBookId === 'art') {
    if (getEffectiveArtLayoutMode() === 'coverflow') {
      artRollCoverFlowTo(nextIdx);
    } else {
      artRollWheelTo(nextIdx);
    }
  }
}

function cycleVinylLoopMode() {
  const order = ['all', 'one', 'off'];
  vinylLoopMode = order[(order.indexOf(vinylLoopMode) + 1) % order.length];
  syncTopCapsuleVisuals();
}

function seekVinylTrack(percentVal) {
  const audio = document.getElementById('vinyl-audio-engine');
  if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
  audio.currentTime = (parseFloat(percentVal) / 100) * audio.duration;
  syncVinylProgressOnly(true);
}

function setVinylVolume(val) {
  const audio = document.getElementById('vinyl-audio-engine');
  if (!audio) return;
  audio.muted = false;
  audio.volume = Math.max(0, Math.min(1, parseFloat(val)));
}

function toggleEditVinylReview(trackIdOrNull) {
  editingVinylReviewId = trackIdOrNull || null;
  selectedEditVinylCoverFile = null;
  if (currentView === 'chapter' && activeBookId === 'art') {
    renderChapterContent('art');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
}

async function saveEditedVinylReview(trackId) {
  const editor = document.getElementById(`vinyl-inline-review-editor-${trackId}`);
  const titleInp = document.getElementById(`vinyl-inline-title-editor-${trackId}`);
  const artistInp = document.getElementById(`vinyl-inline-artist-editor-${trackId}`);
  const moodInp = document.getElementById(`vinyl-inline-mood-editor-${trackId}`);
  const saveBtn = document.getElementById(`btn-save-vinyl-review-${trackId}`);
  if (!editor) return;

  const existingTrack = artVinylTracks.find(t => t.id === trackId);
  if (!existingTrack) return;

  const updatedTitle = titleInp && titleInp.value.trim() ? titleInp.value.trim() : existingTrack.title;
  const updatedArtist = artistInp && artistInp.value.trim() ? artistInp.value.trim() : 'Curated by Rudy';
  const updatedMood = resolveCanonicalArtMood(moodInp ? moodInp.value : '');
  const updatedReview = editor.value.trim();
  const hiddenChk = document.getElementById(`vinyl-inline-hidden-editor-${trackId}`);
  const updatedHidden = hiddenChk ? Boolean(hiddenChk.checked) : Boolean(existingTrack.hidden);

  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = 'SAVING...';
  }

  try {
    let newCoverUrl = existingTrack.coverUrl || '';
    let newCoverKey = existingTrack.coverKey || '';
    const oldCoverKey = existingTrack.coverKey || '';

    if (selectedEditVinylCoverFile) {
      const optimizedCover = await compressCoverArtForSpeed(selectedEditVinylCoverFile);
      const uploadedCover = await uploadSingleFileToR2(optimizedCover);
      newCoverUrl = uploadedCover.url || newCoverUrl;
      newCoverKey = uploadedCover.key || '';
    }

    const updatedTracks = artVinylTracks.map(t =>
      t.id === trackId
        ? {
            ...t,
            title: updatedTitle,
            artist: updatedArtist,
            mood: updatedMood,
            review: updatedReview,
            coverUrl: newCoverUrl,
            coverKey: newCoverKey,
            hidden: updatedHidden
          }
        : t
    );

    await saveArtVinylCatalogToR2(updatedTracks);

    if (selectedEditVinylCoverFile && oldCoverKey && oldCoverKey !== newCoverKey) {
      const client = ensureSupabaseClient();
      if (client) {
        const { data: sData } = await client.auth.getSession();
        const token = sData && sData.session ? sData.session.access_token : '';
        fetch(`${R2_UPLOAD_ENDPOINT}/art-music-file?key=${encodeURIComponent(oldCoverKey)}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        }).catch(() => {});
      }
    }

    artVinylTracks = updatedTracks;
    selectedEditVinylCoverFile = null;
    editingVinylReviewId = null;
    if (artReviewModalTrackId === trackId) {
      const updatedTrack = updatedTracks.find(t => t.id === trackId);
      if (updatedTrack && String(updatedTrack.review || '').trim()) {
        renderArtReviewModalContent(updatedTrack);
      } else {
        closeArtReviewModal();
      }
    }
    renderChapterContent('art');
    syncTopCapsuleVisuals();
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  } catch (err) {
    console.error('Track save error:', err);
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = 'RETRY SAVE ↵';
    }
  }
}

async function deleteVinylTrack(trackId, btnEl) {
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated || !trackId) return;

  if (btnEl && btnEl.dataset.confirm !== 'true') {
    btnEl.dataset.confirm = 'true';
    btnEl.textContent = 'Confirm Delete?';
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

  const targetTrack = artVinylTracks.find(t => t.id === trackId);
  const remainingTracks = artVinylTracks.filter(t => t.id !== trackId);

  try {
    await saveArtVinylCatalogToR2(remainingTracks);

    const { data: sessionData } = await client.auth.getSession();
    const accessToken = sessionData && sessionData.session ? sessionData.session.access_token : '';
    const keysToClean = [targetTrack && targetTrack.audioKey, targetTrack && targetTrack.coverKey].filter(Boolean);
    for (const k of keysToClean) {
      fetch(`${R2_UPLOAD_ENDPOINT}/art-music-file?key=${encodeURIComponent(k)}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      }).catch(() => {});
    }

    const audio = document.getElementById('vinyl-audio-engine');
    if (activeVinylId === trackId && audio) {
      audio.pause();
      audio.removeAttribute('src');
      delete audio.dataset.trackId;
      delete audio.dataset.rawUrl;
      audio.load();
      isVinylPlaying = false;
      extractedVinylId = null;
    }

    artVinylTracks = remainingTracks;
    activeVinylId = remainingTracks.length > 0 ? remainingTracks[0].id : null;
    editingVinylReviewId = null;
    if (artReviewModalTrackId === trackId) {
      closeArtReviewModal();
    }
    renderChapterContent('art');
    syncTopCapsuleVisuals();
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  } catch (err) {
    console.error('Failed to remove vinyl track:', err);
  }
}

/**
 * Self-healing zero-silence rescue:
 * If Web Audio ever traps an <audio> element in silence (suspended context, missing CORS,
 * or browser quirk), replaces #vinyl-audio-engine with a brand-new pristine native <audio>
 * node that has NEVER been touched by createMediaElementSource and resumes seamlessly.
 */
function rescueAudioToNativeDirectPlayback() {
  const oldAudio = document.getElementById('vinyl-audio-engine');
  if (!oldAudio) return;

  const track = artVinylTracks.find(t => t.id === activeVinylId) || null;
  const rawUrl = oldAudio.dataset.rawUrl || (track && track.audioUrl) || '';
  const savedTrackId = oldAudio.dataset.trackId || (track && track.id) || '';
  const savedTime = Number.isFinite(oldAudio.currentTime) ? oldAudio.currentTime : 0;
  const savedVol = Number.isFinite(oldAudio.volume) && oldAudio.volume > 0 ? oldAudio.volume : 0.85;
  const shouldResume = Boolean(isVinylPlaying || !oldAudio.paused);

  webAudioDisabledForSession = true;
  if (capsuleHaloEngine) {
    capsuleHaloEngine.useFallback = true;
    capsuleHaloEngine.teardownAudioGraph();
  }

  try {
    oldAudio.pause();
    oldAudio.removeAttribute('src');
    oldAudio.load();
  } catch (_e) {}

  const freshAudio = document.createElement('audio');
  freshAudio.id = 'vinyl-audio-engine';
  freshAudio.preload = 'none';
  freshAudio.className = 'hidden';
  freshAudio.volume = savedVol;
  freshAudio.muted = false;
  if (savedTrackId) freshAudio.dataset.trackId = savedTrackId;
  if (rawUrl) freshAudio.dataset.rawUrl = rawUrl;

  if (oldAudio.parentNode) {
    oldAudio.parentNode.replaceChild(freshAudio, oldAudio);
  } else {
    document.body.appendChild(freshAudio);
  }

  if (capsuleHaloEngine) {
    capsuleHaloEngine.setAudioElement(freshAudio);
  }
  bindVinylAudioEngineEvents();

  if (rawUrl) {
    freshAudio.src = rawUrl;
    if (savedTime > 0.25) {
      const seekOnce = () => {
        try {
          if (Number.isFinite(freshAudio.duration) && savedTime < freshAudio.duration - 0.5) {
            freshAudio.currentTime = savedTime;
          }
        } catch (_e) {}
      };
      freshAudio.addEventListener('loadedmetadata', seekOnce, { once: true });
    }
    if (shouldResume) {
      freshAudio.play().catch(() => {
        isVinylPlaying = false;
        syncTopCapsuleVisuals();
        syncArtShelfPlayingState();
      });
    }
  }
}

function bindVinylAudioEngineEvents() {
  const audio = document.getElementById('vinyl-audio-engine');
  if (!audio || audio.dataset.eventsBound === '1') return;
  audio.dataset.eventsBound = '1';
  if (!Number.isFinite(audio.volume) || audio.volume <= 0) {
    audio.volume = 0.85;
  }
  audio.muted = false;

  // Clean CORS failure fallback: because createMediaElementSource is NOT called until
  // 'playing' fires, any CORS error is caught cleanly here BEFORE Web Audio touches <audio>.
  audio.addEventListener('error', () => {
    const rawUrl = audio.dataset.rawUrl || '';
    const trackId = audio.dataset.trackId || activeVinylId || 'track';
    if (audio.crossOrigin && rawUrl && audio.dataset.corsFallbackFor !== trackId) {
      audio.dataset.corsFallbackFor = trackId;
      webAudioDisabledForSession = true;
      if (capsuleHaloEngine) capsuleHaloEngine.useFallback = true;

      // If Web Audio was already bound from an earlier track, swap in a fresh un-hijacked <audio>
      if (capsuleHaloEngine && capsuleHaloEngine.isSourceBound) {
        rescueAudioToNativeDirectPlayback();
        return;
      }

      audio.removeAttribute('crossorigin');
      audio.crossOrigin = null;
      audio.src = rawUrl;
      audio.load();
      if (activeVinylId) {
        audio.play().catch(() => {});
      }
    }
  });

  audio.addEventListener('play', () => {
    isVinylPlaying = true;
    audio.playbackRate = activeAudioKind === 'podcast' ? podcastPlaybackRate : 1.0;
    ensureMediaSessionActionHandlers();
    syncTopVinylDockForRoute();
    syncTopCapsuleVisuals();
    syncArtShelfPlayingState();
    syncPodcastPlayingUi();
  });

  // Only attempt Web Audio spectrum binding once audio has actually started decoding & playing
  audio.addEventListener('playing', () => {
    isVinylPlaying = true;
    const engine = ensureCapsuleHaloEngine();
    if (engine && activeAudioKind === 'music') {
      engine.tryBindMediaSourceSafely();
    }
    syncTopCapsuleHaloState();
  });

  audio.addEventListener('pause', () => {
    isVinylPlaying = false;
    syncTopCapsuleVisuals();
    syncArtShelfPlayingState();
    syncPodcastPlayingUi();
  });

  audio.addEventListener('timeupdate', () => {
    syncVinylProgressOnly(false);
  });

  audio.addEventListener('loadedmetadata', () => {
    if (activeAudioKind === 'podcast') {
      audio.playbackRate = podcastPlaybackRate;
      if (podcastPendingStartSec !== null && Number.isFinite(podcastPendingStartSec) && Number.isFinite(audio.duration)) {
        const clamped = Math.max(0, Math.min(Math.max(0, audio.duration - 1), podcastPendingStartSec));
        podcastPendingStartSec = null;
        try { audio.currentTime = clamped; } catch (_e) {}
      }
      if (activePodcastId && Number.isFinite(audio.duration) && audio.duration > 0) {
        savePodcastProgressLocal(activePodcastId, audio.currentTime || 0, audio.duration);
      }
    } else {
      audio.playbackRate = 1.0;
    }
    syncVinylProgressOnly(true);
  });

  audio.addEventListener('ended', () => {
    if (vinylSleepTimerMode === 'track') {
      clearVinylSleepTimer(false);
      isVinylPlaying = false;
      syncTopCapsuleVisuals();
      syncArtShelfPlayingState();
      syncPodcastPlayingUi();
      return;
    }
    if (activeAudioKind === 'podcast') {
      if (activePodcastId && Number.isFinite(audio.duration) && audio.duration > 0) {
        savePodcastProgressLocal(activePodcastId, audio.duration, audio.duration);
      }
      isVinylPlaying = false;
      syncTopCapsuleVisuals();
      syncArtShelfPlayingState();
      syncPodcastPlayingUi();
      return;
    }
    if (vinylLoopMode === 'one') {
      audio.currentTime = 0;
      audio.play().catch(() => {});
      return;
    }
    if (vinylLoopMode === 'all' && artVinylTracks.length > 0) {
      if (artVinylTracks.length === 1) {
        audio.currentTime = 0;
        audio.play().catch(() => {});
      } else {
        playAdjacentVinyl(1);
      }
      return;
    }
    // Loop mode OFF: advance sequentially until the final track ends
    const currentIdx = artVinylTracks.findIndex(t => t.id === activeVinylId);
    if (currentIdx >= 0 && currentIdx < artVinylTracks.length - 1) {
      playAdjacentVinyl(1);
    } else {
      isVinylPlaying = false;
      syncTopCapsuleVisuals();
      syncArtShelfPlayingState();
    }
  });
}


/* ========================================================================
   TOP CAPSULE REAL-TIME CHAMPAGNE-GOLD AUDIO-REACTIVE HALO ENGINE
   (SAFE DEFERRED BINDING + AUTO-RESCUE ZERO-SILENCE GUARANTEE)
   ======================================================================== */
class CapsuleHaloEngine {
  constructor(audioEl) {
    this.audio = audioEl;
    this.ctx = null;
    this.sourceNode = null;
    this.analyser = null;
    this.dataArray = null;
    this.isSourceBound = false;
    this.activeCanvas = null;
    this.rafId = null;
    this.useFallback = webAudioDisabledForSession;
    this.silentSinceMs = 0;
    this.suspendedSinceMs = 0;
  }

  setAudioElement(audioEl) {
    this.audio = audioEl;
    this.isSourceBound = false;
    this.sourceNode = null;
    this.silentSinceMs = 0;
    this.suspendedSinceMs = 0;
  }

  teardownAudioGraph() {
    this.isSourceBound = false;
    this.sourceNode = null;
    this.analyser = null;
    this.dataArray = null;
    if (this.ctx) {
      try { this.ctx.close().catch(() => {}); } catch (_e) {}
      this.ctx = null;
    }
  }

  /**
   * Called synchronously inside user click gestures to unlock AudioContext without
   * prematurely hijacking <audio> before CORS & playback are verified.
   */
  prepareContextOnUserGesture() {
    if (this.useFallback || webAudioDisabledForSession || isSafariAudioEngine()) {
      this.useFallback = true;
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        this.useFallback = true;
        return;
      }
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch (_err) {
      this.useFallback = true;
    }
  }

  /**
   * Connects createMediaElementSource ONLY AFTER:
   * 1. Browser is not Safari/WebKit
   * 2. AudioContext is actively running
   * 3. <audio> loaded cleanly with crossOrigin='anonymous' (readyState >= 2)
   */
  tryBindMediaSourceSafely() {
    if (this.isSourceBound || this.useFallback || webAudioDisabledForSession || isSafariAudioEngine()) {
      return;
    }
    if (!this.audio || this.audio.crossOrigin !== 'anonymous' || this.audio.readyState < 2 || this.audio.paused) {
      return;
    }
    if (!this.ctx || this.ctx.state !== 'running') {
      return;
    }
    try {
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.8;
      this.sourceNode = this.ctx.createMediaElementSource(this.audio);
      this.sourceNode.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.dataArray = new Uint8Array(this.analyser.frequencyBinCount);
      this.isSourceBound = true;
      this.silentSinceMs = 0;
      this.suspendedSinceMs = 0;
    } catch (_err) {
      this.useFallback = true;
      this.isSourceBound = false;
    }
  }

  attach(canvasEl) {
    const isArtWheelLive = currentView === 'chapter' && activeBookId === 'art' && getEffectiveArtLayoutMode() === 'wheel';
    const isNoteWheelLive = currentView === 'chapter' && activeBookId === 'work' && typeof isNoteWheelAcousticRulerLive === 'function' && isNoteWheelAcousticRulerLive();
    const isProfileLive = currentView === 'chapter' && activeBookId === 'profile';
    if (!canvasEl && !isArtWheelLive && !isNoteWheelLive && !isProfileLive) {
      this.stop();
      return;
    }
    if (this.activeCanvas === canvasEl && this.rafId) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.tryBindMediaSourceSafely();
      return;
    }
    this.stop();
    this.activeCanvas = canvasEl || null;
    this.silentSinceMs = 0;
    this.suspendedSinceMs = 0;

    if (canvasEl) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvasEl.getBoundingClientRect();
      const cssSize = Math.round(rect.width) || (isTopVinylCollapsed ? 50 : 64);
      canvasEl.width = cssSize * dpr;
      canvasEl.height = cssSize * dpr;
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.tryBindMediaSourceSafely();
    this.render();
  }

  stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.activeCanvas) {
      const c = this.activeCanvas.getContext('2d');
      if (c) c.clearRect(0, 0, this.activeCanvas.width, this.activeCanvas.height);
      this.activeCanvas = null;
    }
    document.querySelectorAll('.js-top-pill-shell').forEach(el => {
      el.classList.remove('is-halo-active');
      el.style.removeProperty('--capsule-bass');
    });
    document.body.classList.remove('is-vinyl-breathing');
    document.documentElement.style.removeProperty('--music-breath');
    const waveCanvas = document.getElementById('sheet-wave-canvas');
    if (waveCanvas) {
      const wctx = waveCanvas.getContext('2d');
      if (wctx) wctx.clearRect(0, 0, waveCanvas.width, waveCanvas.height);
    }
    startArtRulerDecayToRest();
    if (typeof startNoteRulerDecayToRest === 'function') startNoteRulerDecayToRest();
  }

  render() {
    const isArtWheelLive = currentView === 'chapter' && activeBookId === 'art' && getEffectiveArtLayoutMode() === 'wheel';
    const isNoteWheelLive = currentView === 'chapter' && activeBookId === 'work' && typeof isNoteWheelAcousticRulerLive === 'function' && isNoteWheelAcousticRulerLive();
    const isProfileLive = currentView === 'chapter' && activeBookId === 'profile';
    if ((!this.activeCanvas && !isArtWheelLive && !isNoteWheelLive && !isProfileLive) || !this.audio || this.audio.paused) {
      this.stop();
      return;
    }

    // Attempt safe deferred binding once decoding starts and context is running
    if (!this.isSourceBound && !this.useFallback && !webAudioDisabledForSession) {
      this.tryBindMediaSourceSafely();
    }

    const canvas = this.activeCanvas;
    const c = canvas ? canvas.getContext('2d') : null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const now = performance.now() * 0.003;

    let bassAvg = 0;
    let totalEnergy = 0;
    const useLiveFft = this.isSourceBound && !this.useFallback && this.analyser && this.dataArray;

    if (useLiveFft) {
      const frameNow = performance.now();
      // Safety net 1: if bound AudioContext stays suspended > 800ms, rescue to native audio
      if (this.ctx && this.ctx.state !== 'running') {
        if (!this.suspendedSinceMs) this.suspendedSinceMs = frameNow;
        if (frameNow - this.suspendedSinceMs > 800) {
          rescueAudioToNativeDirectPlayback();
          return;
        }
      } else {
        this.suspendedSinceMs = 0;
      }

      this.analyser.getByteFrequencyData(this.dataArray);
      for (let i = 0; i < 8; i++) bassAvg += this.dataArray[i];
      for (let i = 0; i < this.dataArray.length; i++) totalEnergy += this.dataArray[i];
      bassAvg /= (8 * 255);

      // Safety net 2: time-based (>= 4.5s) check while readyState>=3 so quiet music intros on 120Hz screens never trigger false rescue
      const canJudgeSilence =
        totalEnergy === 0 &&
        this.audio.readyState >= 3 &&
        !this.audio.seeking &&
        this.audio.currentTime > 1.2 &&
        this.audio.volume > 0 &&
        !this.audio.muted;

      if (canJudgeSilence) {
        if (!this.silentSinceMs) this.silentSinceMs = frameNow;
        if (frameNow - this.silentSinceMs > 4500) {
          rescueAudioToNativeDirectPlayback();
          return;
        }
      } else {
        this.silentSinceMs = 0;
      }
    }

    if (!useLiveFft) {
      bassAvg = 0.26 + 0.16 * Math.sin(now * 2.2) + 0.08 * Math.sin(now * 4.5);
    }

    // Drive Plan A right-edge acoustic ruler smoothly in real time
    if (isArtWheelLive) {
      paintArtAcousticRuler(useLiveFft ? this.dataArray : null, now, bassAvg);
    }
    if (isNoteWheelLive && typeof paintNoteAcousticRuler === 'function') {
      paintNoteAcousticRuler(useLiveFft ? this.dataArray : null, now, bassAvg);
    }

    // Modulate champagne-gold border & aura on the top capsule pill + audio-reactive breathing butterfly
    document.querySelectorAll('.js-top-pill-shell').forEach(el => {
      el.classList.add('is-halo-active');
      el.style.setProperty('--capsule-bass', bassAvg.toFixed(3));
    });
    document.body.classList.add('is-vinyl-breathing');
    document.documentElement.style.setProperty('--music-breath', bassAvg.toFixed(3));

    if (canvas && c) {
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
      const cx = w / 2;
      const cy = h / 2;
      const baseRadius = w * 0.27;
      const bars = 32;

      c.save();
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);

      // 1. Soft Champagne-Gold Bass Halo Behind Mini Vinyl
      const glowR = baseRadius + 7 + bassAvg * 7;
      const grad = c.createRadialGradient(cx, cy, Math.max(2, baseRadius - 2), cx, cy, glowR + 6);
      grad.addColorStop(0, 'rgba(228, 212, 167, 0.45)');
      grad.addColorStop(0.55, 'rgba(240, 214, 158, 0.18)');
      grad.addColorStop(1, 'rgba(228, 212, 167, 0)');
      c.fillStyle = grad;
      c.beginPath();
      c.arc(cx, cy, glowR + 6, 0, Math.PI * 2);
      c.fill();

      // 2. Crisp Mini Champagne-Gold Audio-Reactive Star Ring Rays
      c.lineWidth = 1.25;
      c.lineCap = 'round';
      for (let i = 0; i < bars; i++) {
        const angle = (i / bars) * Math.PI * 2 - Math.PI / 2;
        let amp = 0;
        if (useLiveFft) {
          const bin = Math.floor((i / bars) * Math.min(36, this.dataArray.length));
          amp = (this.dataArray[bin] || 0) / 255;
        } else {
          amp = 0.2 + 0.28 * Math.abs(Math.sin(now * 1.9 + i * 0.48)) + 0.08 * Math.cos(now * 3.3 - i * 0.25);
        }

        const len = 2 + amp * 8.5;
        const x1 = cx + Math.cos(angle) * (baseRadius + 1.5);
        const y1 = cy + Math.sin(angle) * (baseRadius + 1.5);
        const x2 = cx + Math.cos(angle) * (baseRadius + 1.5 + len);
        const y2 = cy + Math.sin(angle) * (baseRadius + 1.5 + len);

        const alpha = (0.42 + amp * 0.55).toFixed(2);
        c.strokeStyle = i % 3 === 0
          ? `rgba(255, 249, 232, ${alpha})`
          : `rgba(232, 208, 152, ${alpha})`;
        c.beginPath();
        c.moveTo(x1, y1);
        c.lineTo(x2, y2);
        c.stroke();
      }

      c.restore();
    }

    // 3. Ultra-Thin Hairline Audio Waveform inside 12-inch Turntable Sheet (only when sheet is open)
    if (isTurntableSheetOpen) {
      const waveCanvas = document.getElementById('sheet-wave-canvas');
      if (waveCanvas) {
        const wRect = waveCanvas.getBoundingClientRect();
        const cssW = Math.round(wRect.width) || 320;
        const cssH = Math.round(wRect.height) || 24;
        if (waveCanvas.width !== cssW * dpr || waveCanvas.height !== cssH * dpr) {
          waveCanvas.width = cssW * dpr;
          waveCanvas.height = cssH * dpr;
        }
        const wc = waveCanvas.getContext('2d');
        if (wc) {
          wc.save();
          wc.setTransform(dpr, 0, 0, dpr, 0, 0);
          wc.clearRect(0, 0, cssW, cssH);
          const barCount = 44;
          const stepX = cssW / barCount;
          const midY = cssH / 2;
          wc.lineWidth = 1.5;
          wc.lineCap = 'round';
          const isLight = document.documentElement.classList.contains('theme-light');
          for (let i = 0; i < barCount; i++) {
            let amp = 0;
            if (useLiveFft) {
              const bin = Math.floor((i / barCount) * Math.min(40, this.dataArray.length));
              amp = (this.dataArray[bin] || 0) / 255;
            } else {
              amp = 0.16 + 0.34 * Math.abs(Math.sin(now * 2.1 + i * 0.36)) + 0.14 * Math.cos(now * 3.8 - i * 0.22);
            }
            const centerBias = 0.45 + 0.55 * Math.sin((i / (barCount - 1)) * Math.PI);
            const halfH = Math.max(1.5, amp * centerBias * (cssH * 0.44));
            const x = stepX * (i + 0.5);
            const alpha = (0.3 + amp * 0.65).toFixed(2);
            wc.strokeStyle = isLight
              ? `rgba(0, 122, 255, ${alpha})`
              : `rgba(228, 212, 167, ${alpha})`;
            wc.beginPath();
            wc.moveTo(x, midY - halfH);
            wc.lineTo(x, midY + halfH);
            wc.stroke();
          }
          wc.restore();
        }
      }
    }

    this.rafId = requestAnimationFrame(() => this.render());
  }
}

let capsuleHaloEngine = null;

function ensureCapsuleHaloEngine() {
  const audio = document.getElementById('vinyl-audio-engine');
  if (!audio) return null;
  if (!capsuleHaloEngine) {
    capsuleHaloEngine = new CapsuleHaloEngine(audio);
  } else if (capsuleHaloEngine.audio !== audio) {
    capsuleHaloEngine.setAudioElement(audio);
  }
  return capsuleHaloEngine;
}

function syncTopCapsuleHaloState() {
  const engine = ensureCapsuleHaloEngine();
  if (!engine) return;
  const dock = document.getElementById('top-vinyl-dock');
  const dockVisible = dock && !dock.classList.contains('hidden');
  if (activeAudioKind === 'podcast') {
    engine.stop();
    return;
  }
  const isOnArt = currentView === 'chapter' && activeBookId === 'art' && artActiveTab === 'music';
  if (isVinylPlaying && (dockVisible || isOnArt)) {
    const targetCanvas = dockVisible
      ? document.getElementById(isTopVinylCollapsed ? 'top-orb-halo-canvas' : 'top-capsule-halo-canvas')
      : null;
    engine.attach(targetCanvas);
    return;
  }
  engine.stop();
}


/* ==========================================================================
   ART PODCAST & TRANSCRIPT ENGINE (MATCHES iOS GLASS MOCKUPS 1–4)
   - Separate R2 catalog: art-podcast-catalog.json (+ 3 rolling snapshots)
   - Shares #vinyl-audio-engine safely (auto resets playbackRate on Music)
   - Zero-seed empty state & Admin-Verified Fetch-Before-Write铁闸
   - Transcript supports [MM:SS], ## Chapter Title [MM:SS], Speaker:, .srt/.vtt
   ========================================================================== */

function getPodcastProgressMap() {
  try {
    const raw = localStorage.getItem(PODCAST_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_e) {
    return {};
  }
}

function getPodcastSavedProgress(epId) {
  if (!epId) return { time: 0, duration: 0 };
  const map = getPodcastProgressMap();
  const entry = map[String(epId)];
  if (!entry || typeof entry !== 'object') return { time: 0, duration: 0 };
  return {
    time: Number.isFinite(Number(entry.time)) ? Math.max(0, Number(entry.time)) : 0,
    duration: Number.isFinite(Number(entry.duration)) ? Math.max(0, Number(entry.duration)) : 0
  };
}

function savePodcastProgressLocal(epId, timeSec, durationSec) {
  if (!epId) return;
  try {
    const map = getPodcastProgressMap();
    const cleanTime = Number.isFinite(Number(timeSec)) ? Math.max(0, Number(timeSec)) : 0;
    const prev = map[String(epId)] || {};
    const cleanDur = Number.isFinite(Number(durationSec)) && Number(durationSec) > 0
      ? Number(durationSec)
      : (Number(prev.duration) || 0);
    map[String(epId)] = {
      time: Math.round(cleanTime * 10) / 10,
      duration: Math.round(cleanDur * 10) / 10,
      updatedAt: Date.now()
    };
    localStorage.setItem(PODCAST_PROGRESS_KEY, JSON.stringify(map));
  } catch (_e) {}
}

function formatPodcastTimestamp(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatPodcastDateShort(rawDate) {
  const str = String(rawDate || '').trim();
  if (!str) return '';
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const mo = months[Math.max(0, Math.min(11, parseInt(m[2], 10) - 1))];
    return `${mo} ${m[3]}, ${m[1]}`;
  }
  return str.toUpperCase();
}

function formatPodcastDurationMin(durationSec) {
  const s = Math.max(0, Math.round(Number(durationSec) || 0));
  if (!s) return '';
  const mins = Math.max(1, Math.round(s / 60));
  return `${mins} MIN`;
}

function parseTimestampToSeconds(rawTs) {
  const clean = String(rawTs || '').trim().replace(/[[\]()]/g, '').replace(',', '.');
  if (!clean) return null;
  if (/^\d+(\.\d+)?$/.test(clean)) return Math.max(0, Number(clean));
  const parts = clean.split(':').map(p => Number(p.trim()));
  if (parts.some(n => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function getVisiblePodcastEpisodes() {
  if (!Array.isArray(artPodcastEpisodes) || artPodcastEpisodes.length === 0) return [];
  const base = isAuthorAuthenticated
    ? artPodcastEpisodes.slice()
    : artPodcastEpisodes.filter(ep => ep && !ep.hidden);
  if (isAuthorAuthenticated && podcastHiddenOnly) {
    return base.filter(ep => Boolean(ep && ep.hidden));
  }
  return base;
}

function getPodcastEpisodeById(epId) {
  if (!epId || !Array.isArray(artPodcastEpisodes)) return null;
  return artPodcastEpisodes.find(e => e && String(e.id) === String(epId)) || null;
}

function parsePodcastTranscript(rawText) {
  const source = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!source.trim()) return { chapters: [], paragraphs: [] };

  const lines = source.split('\n');
  const chapters = [];
  const paragraphs = [];
  let currentChapterIdx = -1;
  let lastSpeaker = '';

  const flushParagraph = (bufLines, explicitTs, explicitSpeaker) => {
    const joined = bufLines.join(' ').replace(/\s+/g, ' ').trim();
    if (!joined) return;
    const spk = explicitSpeaker || '';
    const showSpeaker = Boolean(spk && spk.toLowerCase() !== lastSpeaker.toLowerCase());
    if (spk) lastSpeaker = spk;
    paragraphs.push({
      index: paragraphs.length,
      time: explicitTs !== null && Number.isFinite(explicitTs) ? explicitTs : null,
      speaker: spk,
      showSpeaker,
      text: joined,
      chapterIdx: currentChapterIdx
    });
  };

  let curLines = [];
  let curTs = null;
  let curSpeaker = '';

  const commitCur = () => {
    if (curLines.length > 0) {
      flushParagraph(curLines, curTs, curSpeaker);
      curLines = [];
      curTs = null;
      curSpeaker = '';
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();
    if (!line) {
      commitCur();
      continue;
    }

    // Chapter heading: ## Title [MM:SS] or ## MM:SS Title
    const chMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (chMatch) {
      commitCur();
      let chTitle = chMatch[1].trim();
      let chTime = null;
      const tailTs = chTitle.match(/\s*[\[(]?(\d{1,2}:\d{2}(?::\d{2})?)[\])]?\s*$/);
      const headTs = chTitle.match(/^[\[(]?(\d{1,2}:\d{2}(?::\d{2})?)[\])]?\s+(.+)$/);
      if (headTs) {
        chTime = parseTimestampToSeconds(headTs[1]);
        chTitle = headTs[2].trim();
      } else if (tailTs) {
        chTime = parseTimestampToSeconds(tailTs[1]);
        chTitle = chTitle.slice(0, tailTs.index).trim();
      }
      currentChapterIdx = chapters.length;
      chapters.push({
        index: currentChapterIdx,
        title: chTitle || `Chapter ${currentChapterIdx + 1}`,
        time: chTime,
        firstParaIndex: paragraphs.length
      });
      continue;
    }

    // Timestamped line: [01:23] Speaker: text  OR  01:23 Speaker: text  OR  [01:23] text
    const tsMatch = line.match(/^[\[(]?(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)[\])]?(?:\s+|[-–—]\s*)(.*)$/);
    if (tsMatch) {
      commitCur();
      curTs = parseTimestampToSeconds(tsMatch[1]);
      let rest = (tsMatch[2] || '').trim();
      const spkMatch = rest.match(/^([A-Za-z\u4e00-\u9fa5][A-Za-z0-9\u4e00-\u9fa5 .&'-]{0,24})[:：]\s+(.+)$/);
      if (spkMatch && !/^(https?|chapter|episode|ep)$/i.test(spkMatch[1].trim())) {
        curSpeaker = spkMatch[1].trim();
        rest = spkMatch[2].trim();
      }
      if (rest) curLines.push(rest);
      continue;
    }

    // Plain speaker-prefixed line without timestamp starting a new paragraph
    if (curLines.length === 0) {
      const spkMatch = line.match(/^([A-Za-z\u4e00-\u9fa5][A-Za-z0-9\u4e00-\u9fa5 .&'-]{0,24})[:：]\s+(.+)$/);
      if (spkMatch && !/^(https?|chapter|episode|ep)$/i.test(spkMatch[1].trim())) {
        curSpeaker = spkMatch[1].trim();
        curLines.push(spkMatch[2].trim());
        continue;
      }
    }
    curLines.push(line);
  }
  commitCur();

  // Fill chapter timestamps from their first timestamped paragraph if missing
  for (const ch of chapters) {
    if (ch.time === null) {
      const p = paragraphs.find(item => item.chapterIdx === ch.index && item.time !== null);
      if (p) ch.time = p.time;
    }
  }
  return { chapters, paragraphs };
}

function parseSubtitleFileToTranscript(rawContent, fileName = '') {
  const lower = String(fileName || '').toLowerCase();
  const text = String(rawContent || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const isVtt = lower.endsWith('.vtt') || /^WEBVTT/i.test(text.trim());
  const isSrt = lower.endsWith('.srt') || /\d{2}:\d{2}:\d{2},\d{3}\s*-->/.test(text);

  if (!isVtt && !isSrt) {
    return text.trim();
  }

  const blocks = text.split(/\n{2,}/);
  const cues = [];
  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (/^(WEBVTT|NOTE|STYLE|REGION)\b/i.test(lines[0])) continue;
    const arrowIdx = lines.findIndex(l => l.includes('-->'));
    if (arrowIdx === -1) continue;
    const timeLine = lines[arrowIdx];
    const startRaw = timeLine.split('-->')[0].trim();
    const startSec = parseTimestampToSeconds(startRaw);
    if (startSec === null) continue;
    const bodyText = lines
      .slice(arrowIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!bodyText) continue;
    cues.push(`[${formatPodcastTimestamp(startSec)}] ${bodyText}`);
  }
  return cues.join('\n');
}

function mergeShortTranscriptLines(rawText) {
  const parsed = parsePodcastTranscript(rawText);
  if (!parsed.paragraphs.length) return rawText;

  const out = [];
  const emittedChapters = new Set();
  let bucket = [];
  let bucketStartTs = null;
  let bucketSpeaker = '';
  let bucketSentenceCount = 0;

  const flushBucket = () => {
    if (!bucket.length) return;
    const text = bucket.join(' ').replace(/\s+/g, ' ').trim();
    const prefix = bucketStartTs !== null ? `[${formatPodcastTimestamp(bucketStartTs)}] ` : '';
    const spk = bucketSpeaker ? `${bucketSpeaker}: ` : '';
    out.push(`${prefix}${spk}${text}`);
    bucket = [];
    bucketStartTs = null;
    bucketSpeaker = '';
    bucketSentenceCount = 0;
  };

  for (const p of parsed.paragraphs) {
    if (p.chapterIdx >= 0 && !emittedChapters.has(p.chapterIdx)) {
      flushBucket();
      emittedChapters.add(p.chapterIdx);
      const ch = parsed.chapters[p.chapterIdx];
      if (ch) {
        const chTs = ch.time !== null ? ` [${formatPodcastTimestamp(ch.time)}]` : '';
        out.push(`${out.length ? '\n' : ''}## ${ch.title}${chTs}\n`);
      }
    }

    const speakerChanged = p.speaker && p.speaker.toLowerCase() !== bucketSpeaker.toLowerCase();
    const timeGap = bucketStartTs !== null && p.time !== null && (p.time - bucketStartTs) > 48;
    if (bucket.length > 0 && (speakerChanged || timeGap || bucketSentenceCount >= 4)) {
      flushBucket();
    }

    if (bucket.length === 0) {
      bucketStartTs = p.time;
      bucketSpeaker = p.speaker || '';
    }
    bucket.push(p.text);
    const sentences = (p.text.match(/[.!?。！？]+(?:\s|$)/g) || []).length;
    bucketSentenceCount += Math.max(1, sentences);
    if (bucket.join(' ').length >= 260) {
      flushBucket();
    }
  }
  flushBucket();
  return out.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

function handlePodcastSubtitleImport(event, textareaId, statusId) {
  const file = event && event.target && event.target.files ? event.target.files[0] : null;
  if (event && event.target) event.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const converted = parseSubtitleFileToTranscript(String(reader.result || ''), file.name);
    const ta = document.getElementById(textareaId);
    if (ta) ta.value = converted;
    const st = statusId ? document.getElementById(statusId) : null;
    if (st) {
      const count = converted ? converted.split('\n').filter(Boolean).length : 0;
      st.textContent = `Imported ${file.name} (${count} line${count === 1 ? '' : 's'}). Click "Merge Paragraphs" for clean reading blocks.`;
      st.className = 'pod-form-status is-ok';
      st.classList.remove('hidden');
    }
  };
  reader.readAsText(file);
}

function mergePodcastTranscriptInTextarea(textareaId, statusId) {
  const ta = document.getElementById(textareaId);
  if (!ta || !ta.value.trim()) return;
  const merged = mergeShortTranscriptLines(ta.value);
  ta.value = merged;
  const st = statusId ? document.getElementById(statusId) : null;
  if (st) {
    const paraCount = merged.split(/\n{2,}/).filter(s => s.trim() && !s.trim().startsWith('#')).length;
    st.textContent = `Merged into ${paraCount} reading paragraph${paraCount === 1 ? '' : 's'}.`;
    st.className = 'pod-form-status is-ok';
    st.classList.remove('hidden');
  }
}

/* ========================================================================
   CLOUDFLARE R2 PODCAST FETCH / SAVE / BACKUP RESTORE (3 ROLLING SLOTS)
   ======================================================================== */
async function fetchArtPodcastCatalog(force = false) {
  if (podcastFetchInFlight && !force) return;
  podcastFetchInFlight = true;
  hasFetchedPodcastCatalog = true;
  try {
    const token = typeof getAuthorAccessTokenSafe === 'function' ? await getAuthorAccessTokenSafe() : '';
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/art-podcast`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: 'no-store'
    });
    if (!res.ok) {
      hasFetchedPodcastCatalog = false;
      return;
    }
    const data = await res.json();
    if (Array.isArray(data)) {
      if (token) {
        artHasSyncedAdminPodcasts = true;
        if (typeof podcastNeedsAdminCatalogRefresh !== 'undefined') {
          podcastNeedsAdminCatalogRefresh = false;
        }
      } else {
        artHasSyncedAdminPodcasts = false;
      }
      artPodcastEpisodes = isAuthorAuthenticated ? data : data.filter(ep => ep && !ep.hidden);
      if (activePodcastId && !artPodcastEpisodes.some(ep => ep && String(ep.id) === String(activePodcastId))) {
        activePodcastId = null;
      }
      if (currentView === 'chapter' && activeBookId === 'art' && artActiveTab === 'podcast') {
        renderChapterContent('art');
        setTimeout(() => syncButterflyToCloseButton(false), 60);
      } else {
        if (typeof refreshMomentLinkedTrackSlots === 'function') refreshMomentLinkedTrackSlots();
        if (typeof refreshNotePodcastSlots === 'function') refreshNotePodcastSlots();
        if (typeof syncFolioDockRail === 'function') syncFolioDockRail();
      }
    }
  } catch (err) {
    hasFetchedPodcastCatalog = false;
    console.warn('Podcast catalog sync skipped:', err);
  } finally {
    podcastFetchInFlight = false;
  }
}

async function saveArtPodcastCatalogToR2(updatedEpisodes, opts = {}) {
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated) {
    throw new Error('Author login required.');
  }
  if (!opts.forceOverwrite && !artHasSyncedAdminPodcasts) {
    fetchArtPodcastCatalog(true);
    throw new Error('Cloud podcast catalog is still syncing your Admin session — please click Save again in 1 second.');
  }
  const { data: sessionData } = await client.auth.getSession();
  const accessToken = sessionData && sessionData.session ? sessionData.session.access_token : '';

  const headers = {
    'Authorization': `Bearer ${accessToken}`,
    'Content-Type': 'application/json'
  };
  if (opts.forceOverwrite) {
    headers['X-Confirm-Bulk-Shrink'] = '1';
  }

  const res = await fetch(`${R2_UPLOAD_ENDPOINT}/art-podcast`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(updatedEpisodes)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error || `Podcast save failed (${res.status})`);
  }
  return json;
}

async function artRestorePodcastCatalogFromCloudBackup() {
  if (!isAuthorAuthenticated) return;
  const token = typeof getAuthorAccessTokenSafe === 'function' ? await getAuthorAccessTokenSafe() : '';
  if (!token) {
    alert('Please sign in as Admin first.');
    return;
  }
  try {
    const checkRes = await fetch(`${R2_UPLOAD_ENDPOINT}/art-podcast-backup`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store'
    });
    const info = await checkRes.json().catch(() => ({}));
    if (!checkRes.ok || !info.ok) {
      alert(`Podcast backup check failed: ${info.error || 'Deploy latest worker.js first'}`);
      return;
    }
    const slots = Array.isArray(info.slots) ? info.slots : [];
    if (!info.exists || slots.length === 0) {
      alert('No previous Podcast snapshot was found in R2 yet.');
      return;
    }

    let chosenSlot = slots[0].slot;
    if (slots.length > 1) {
      const lines = slots.map(s => {
        const ts = s.uploadedAt ? new Date(s.uploadedAt).toLocaleString() : 'Unknown time';
        const sample = Array.isArray(s.sampleTitles) && s.sampleTitles.length ? s.sampleTitles.slice(0, 3).join(', ') : '';
        return `${s.slot}. [${ts}] ${s.episodeCount} episode(s) — ${sample}`;
      }).join('\n');
      const rawPick = prompt(`Found ${slots.length} Podcast snapshot(s) in R2:\n\n${lines}\n\nEnter snapshot number to restore (default ${slots[0].slot}):`, String(slots[0].slot));
      if (rawPick === null) return;
      const num = Number(rawPick.trim());
      if (slots.some(s => s.slot === num)) {
        chosenSlot = num;
      } else {
        alert('Invalid snapshot number.');
        return;
      }
    } else {
      const s = slots[0];
      const ts = s.uploadedAt ? new Date(s.uploadedAt).toLocaleString() : 'Unknown time';
      const preview = Array.isArray(s.sampleTitles) ? s.sampleTitles.map(t => `• ${t}`).join('\n') : '';
      if (!confirm(`Found ${s.episodeCount} episode(s) in previous Podcast R2 backup (${ts}):\n\n${preview}\n\nRestore now?`)) return;
    }

    const restoreRes = await fetch(`${R2_UPLOAD_ENDPOINT}/art-podcast-restore`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ slot: chosenSlot })
    });
    const restored = await restoreRes.json().catch(() => ({}));
    if (!restoreRes.ok || !restored.ok || !Array.isArray(restored.episodes)) {
      alert(`Podcast restore failed: ${restored.error || 'Unknown error'}`);
      return;
    }
    artPodcastEpisodes = restored.episodes;
    hasFetchedPodcastCatalog = true;
    artHasSyncedAdminPodcasts = true;
    if (typeof podcastNeedsAdminCatalogRefresh !== 'undefined') podcastNeedsAdminCatalogRefresh = false;
    if (currentView === 'chapter' && activeBookId === 'art' && artActiveTab === 'podcast') {
      renderChapterContent('art');
    }
    if (typeof refreshMomentLinkedTrackSlots === 'function') refreshMomentLinkedTrackSlots();
    if (typeof refreshNotePodcastSlots === 'function') refreshNotePodcastSlots();
    alert(`✓ Restored ${restored.restoredCount} podcast episode(s) from R2 snapshot #${restored.slot || chosenSlot}!`);
  } catch (err) {
    alert(`Podcast restore error: ${err.message || err}`);
  }
}

/* ========================================================================
   SHARED AUDIO PLAYBACK CONTROLS FOR PODCAST
   ======================================================================== */
function selectPodcastEpisode(epId, autoPlay = true, startSec = null) {
  const ep = getPodcastEpisodeById(epId);
  const audio = document.getElementById('vinyl-audio-engine');
  if (!ep || !audio) return;
  if (ep.hidden && !isAuthorAuthenticated) return;

  const isSameEpisode =
    activeAudioKind === 'podcast' &&
    String(activePodcastId) === String(ep.id) &&
    audio.dataset.trackId === `pod:${ep.id}` &&
    Boolean(audio.src);

  if (isSameEpisode && startSec === null) {
    toggleVinylPlayPause();
    return;
  }

  activeAudioKind = 'podcast';
  activePodcastId = ep.id;
  extractedVinylId = null;
  audio.muted = false;
  if (!Number.isFinite(audio.volume) || audio.volume <= 0) {
    audio.volume = 0.85;
  }
  audio.playbackRate = podcastPlaybackRate;
  syncMediaSessionHandlersForKind();

  const saved = getPodcastSavedProgress(ep.id);
  const desiredSeek = (startSec !== null && Number.isFinite(Number(startSec)))
    ? Math.max(0, Number(startSec))
    : (saved.time > 3 && (!saved.duration || saved.time < saved.duration - 8) ? saved.time : 0);

  if (isSameEpisode) {
    try {
      audio.currentTime = desiredSeek;
    } catch (_e) {}
    if (autoPlay) {
      audio.playbackRate = podcastPlaybackRate;
      audio.play().catch(err => console.warn('Podcast playback awaiting interaction:', err));
    }
    syncVinylProgressOnly(true);
    syncTopCapsuleVisuals();
    syncPodcastPlayingUi();
    return;
  }

  const safeAudioUrl = sanitizeSafeMediaUrl(ep.audioUrl);
  if (!safeAudioUrl) return;

  podcastPendingStartSec = desiredSeek > 0 ? desiredSeek : null;
  audio.dataset.trackId = `pod:${ep.id}`;
  audio.dataset.rawUrl = safeAudioUrl;
  delete audio.dataset.corsFallbackFor;
  // Direct streaming avoids any WebKit/CORS silence bug on long podcast MP3 files
  audio.removeAttribute('crossorigin');
  audio.crossOrigin = null;
  audio.src = safeAudioUrl;

  if (autoPlay) {
    audio.play().catch(err => console.warn('Podcast playback awaiting interaction:', err));
  }

  syncTopVinylDockForRoute();
  syncTopCapsuleVisuals();
  syncArtShelfPlayingState();
  syncPodcastPlayingUi();
}

function seekPodcastByDelta(deltaSec) {
  const audio = document.getElementById('vinyl-audio-engine');
  if (!audio || activeAudioKind !== 'podcast' || !activePodcastId) return;
  const cur = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
  const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
  const next = dur > 0 ? Math.max(0, Math.min(dur, cur + deltaSec)) : Math.max(0, cur + deltaSec);
  try { audio.currentTime = next; } catch (_e) {}
  savePodcastProgressLocal(activePodcastId, next, dur);
  syncVinylProgressOnly(true);
}

function seekPodcastToTime(sec, epIdOverride = null) {
  const targetEpId = epIdOverride || activePodcastDetailId || activePodcastId;
  if (!targetEpId) return;
  const cleanSec = Math.max(0, Number(sec) || 0);
  podcastTranscriptAutoFollow = true;
  if (activeAudioKind === 'podcast' && String(activePodcastId) === String(targetEpId)) {
    const audio = document.getElementById('vinyl-audio-engine');
    if (audio && audio.dataset.trackId === `pod:${targetEpId}` && audio.src) {
      try { audio.currentTime = cleanSec; } catch (_e) {}
      if (audio.paused) {
        audio.playbackRate = podcastPlaybackRate;
        audio.play().catch(() => {});
      }
      savePodcastProgressLocal(targetEpId, cleanSec, audio.duration);
      syncVinylProgressOnly(true);
      syncPodcastTranscriptHighlight(cleanSec, true);
      return;
    }
  }
  selectPodcastEpisode(targetEpId, true, cleanSec);
}

function seekPodcastByPercent(pctVal) {
  const audio = document.getElementById('vinyl-audio-engine');
  const epId = activePodcastDetailId || activePodcastId;
  if (!audio || !epId) return;
  if (activeAudioKind !== 'podcast' || String(activePodcastId) !== String(epId) || !Number.isFinite(audio.duration) || audio.duration <= 0) {
    const ep = getPodcastEpisodeById(epId);
    const estDur = (ep && ep.durationSec) || 0;
    if (estDur > 0) {
      seekPodcastToTime((parseFloat(pctVal) / 100) * estDur, epId);
    }
    return;
  }
  const nextTime = (parseFloat(pctVal) / 100) * audio.duration;
  try { audio.currentTime = nextTime; } catch (_e) {}
  savePodcastProgressLocal(epId, nextTime, audio.duration);
  syncVinylProgressOnly(true);
  syncPodcastTranscriptHighlight(nextTime, false);
}

function cyclePodcastPlaybackRate() {
  const idx = PODCAST_RATES.indexOf(podcastPlaybackRate);
  podcastPlaybackRate = PODCAST_RATES[(idx + 1) % PODCAST_RATES.length];
  const audio = document.getElementById('vinyl-audio-engine');
  if (audio && activeAudioKind === 'podcast') {
    audio.playbackRate = podcastPlaybackRate;
  }
  const rateLbl = `${podcastPlaybackRate % 1 === 0 ? podcastPlaybackRate : podcastPlaybackRate.toFixed(2).replace(/0$/, '')}×`;
  document.querySelectorAll('.js-pod-rate-btn').forEach(btn => {
    btn.textContent = rateLbl;
  });
  syncTopCapsuleVisuals();
}

function syncPodcastPlayingUi() {
  const epCards = document.querySelectorAll('[data-pod-card-id]');
  epCards.forEach(card => {
    const id = card.getAttribute('data-pod-card-id');
    const isPlayingThis = activeAudioKind === 'podcast' && isVinylPlaying && String(activePodcastId) === String(id);
    card.classList.toggle('is-playing', isPlayingThis);
    const btn = card.querySelector('.js-pod-card-playbtn');
    if (btn) {
      btn.classList.toggle('is-playing', isPlayingThis);
      btn.innerHTML = getVinylPlaySvg(isPlayingThis);
      btn.setAttribute('aria-label', isPlayingThis ? 'Pause episode' : 'Play episode');
    }
  });

  if (activePodcastDetailId) {
    const isDetailPlaying = activeAudioKind === 'podcast' && isVinylPlaying && String(activePodcastId) === String(activePodcastDetailId);
    const detailBtn = document.getElementById('pod-detail-play-btn');
    if (detailBtn) {
      detailBtn.classList.toggle('is-playing', isDetailPlaying);
      detailBtn.innerHTML = getVinylPlaySvg(isDetailPlaying);
      detailBtn.setAttribute('aria-label', isDetailPlaying ? 'Pause' : 'Play');
    }
    const card = document.getElementById('pod-player-card');
    if (card) card.classList.toggle('is-playing', isDetailPlaying);
  }

  if (typeof refreshMomentLinkedTrackSlots === 'function') refreshMomentLinkedTrackSlots();
  if (typeof refreshNotePodcastSlots === 'function') refreshNotePodcastSlots();
}

function syncPodcastLiveUi(curSec, durSec, pct) {
  const now = performance.now();
  if (activePodcastId && durSec > 0 && now - podcastLastProgressSaveMs > 2500) {
    podcastLastProgressSaveMs = now;
    savePodcastProgressLocal(activePodcastId, curSec, durSec);
  }

  // Update progress bar on Episode List card
  const listCard = document.querySelector(`[data-pod-card-id="${CSS.escape ? CSS.escape(String(activePodcastId)) : activePodcastId}"]`);
  if (listCard) {
    const fill = listCard.querySelector('.pod-card-progress-fill');
    if (fill) {
      fill.style.width = `${pct.toFixed(1)}%`;
      fill.parentElement.classList.toggle('hidden', pct <= 0.2);
    }
  }

  if (!activePodcastDetailId || String(activePodcastDetailId) !== String(activePodcastId)) return;

  const scrub = document.getElementById('pod-detail-scrubber');
  if (scrub) {
    scrub.value = pct.toFixed(2);
    scrub.style.setProperty('--pod-pct', `${pct.toFixed(2)}%`);
  }
  const elap = document.getElementById('pod-detail-elapsed');
  const rem = document.getElementById('pod-detail-remaining');
  if (elap) elap.textContent = formatPodcastTimestamp(curSec);
  if (rem) rem.textContent = durSec > 0 ? `-${formatPodcastTimestamp(Math.max(0, durSec - curSec))}` : '-00:00';

  const ep = getPodcastEpisodeById(activePodcastDetailId);
  if (ep && ep.transcriptRaw) {
    syncPodcastTranscriptHighlight(curSec, false);
  }
}

function syncPodcastTranscriptHighlight(curSec, forceScroll = false) {
  const container = document.getElementById('pod-transcript-list');
  if (!container) return;
  const rows = container.querySelectorAll('.pod-para-row[data-para-time]');
  if (!rows.length) return;

  let activeIdx = -1;
  for (let i = 0; i < rows.length; i++) {
    const rawT = rows[i].getAttribute('data-para-time');
    if (rawT === '' || rawT === null) continue;
    const t = Number(rawT);
    if (Number.isFinite(t) && t <= curSec + 0.35) {
      activeIdx = i;
    } else if (t > curSec + 0.35) {
      break;
    }
  }

  if (activeIdx === podcastActiveParaIdx && !forceScroll) return;
  podcastActiveParaIdx = activeIdx;

  rows.forEach((row, idx) => {
    const isAct = idx === activeIdx;
    row.classList.toggle('is-active', isAct);
    row.setAttribute('aria-current', isAct ? 'true' : 'false');
  });

  // Update chapter subtitle if present
  if (activeIdx >= 0) {
    const chLabel = rows[activeIdx].getAttribute('data-chapter-label') || '';
    const subChEl = document.getElementById('pod-detail-chapter-label');
    if (subChEl && chLabel) subChEl.textContent = chLabel;
  }

  if ((podcastTranscriptAutoFollow || forceScroll) && activeIdx >= 0) {
    const activeRow = rows[activeIdx];
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    podcastIgnoreScrollUntil = Date.now() + 750;
    try {
      activeRow.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    } catch (_e) {}
    syncBackToCurrentPill();
  }
}

function syncBackToCurrentPill() {
  const pill = document.getElementById('pod-back-current-pill');
  if (!pill) return;
  const show = Boolean(activePodcastDetailId && podcastActiveParaIdx >= 0 && !podcastTranscriptAutoFollow);
  pill.classList.toggle('is-visible', show);
}

function jumpBackToCurrentTranscriptPara() {
  podcastTranscriptAutoFollow = true;
  const audio = document.getElementById('vinyl-audio-engine');
  const cur = (audio && activeAudioKind === 'podcast' && String(activePodcastId) === String(activePodcastDetailId))
    ? (audio.currentTime || 0)
    : getPodcastSavedProgress(activePodcastDetailId).time;
  syncPodcastTranscriptHighlight(cur, true);
  syncBackToCurrentPill();
}

/* ========================================================================
   NAVIGATION, TAB SWITCHING & DETAIL OPEN / CLOSE
   ======================================================================== */
function setArtTab(nextTab, opts = {}) {
  const clean = nextTab === 'podcast' ? 'podcast' : 'music';
  artActiveTab = clean;
  if (clean === 'music') {
    activePodcastDetailId = null;
    podcastChapterMenuOpen = false;
  }
  closeArtTrackMenus();
  closePodcastMenus();
  if (currentView === 'chapter' && activeBookId === 'art') {
    renderChapterContent('art');
    syncTopVinylDockForRoute();
    if (typeof syncFolioDockRail === 'function') syncFolioDockRail();
    if (typeof syncMobileWheelScreenLock === 'function') syncMobileWheelScreenLock();
    if (!opts.skipRoute && typeof syncRouteHash === 'function') syncRouteHash(true);
    if (typeof updateDocumentTitle === 'function') updateDocumentTitle();
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
}

function openPodcastEpisodeDetail(epId, opts = {}) {
  if (!epId) return;
  const ep = getPodcastEpisodeById(epId);
  if (ep && ep.hidden && !isAuthorAuthenticated) return;

  artActiveTab = 'podcast';
  activePodcastDetailId = String(epId);
  podcastTranscriptAutoFollow = true;
  podcastActiveParaIdx = -1;
  podcastChapterMenuOpen = false;
  podcastUploadDrawerOpen = false;
  editingPodcastEpisodeId = null;
  closePodcastMenus();

  const startSec = opts.startSec !== undefined && opts.startSec !== null && Number.isFinite(Number(opts.startSec))
    ? Math.max(0, Number(opts.startSec))
    : null;

  if (currentView !== 'chapter' || activeBookId !== 'art') {
    switchChapterDirectly('art').then(() => {
      if (opts.autoPlay || startSec !== null) {
        selectPodcastEpisode(epId, Boolean(opts.autoPlay !== false), startSec);
      }
      if (!opts.skipRoute && typeof syncRouteHash === 'function') syncRouteHash(true);
      if (typeof updateDocumentTitle === 'function') updateDocumentTitle();
    });
    return;
  }

  renderChapterContent('art');
  syncTopVinylDockForRoute();
  if (typeof syncFolioDockRail === 'function') syncFolioDockRail();
  if (typeof syncMobileWheelScreenLock === 'function') syncMobileWheelScreenLock();
  if (!opts.skipRoute && typeof syncRouteHash === 'function') syncRouteHash(true);
  if (typeof updateDocumentTitle === 'function') updateDocumentTitle();
  try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_e) { window.scrollTo(0, 0); }
  setTimeout(() => {
    syncButterflyToCloseButton(false);
    if (opts.autoPlay) {
      selectPodcastEpisode(epId, true, startSec);
    } else if (startSec !== null) {
      selectPodcastEpisode(epId, false, startSec);
      setTimeout(() => syncPodcastTranscriptHighlight(startSec, true), 120);
    }
  }, 60);
}

function closePodcastEpisodeDetail(opts = {}) {
  activePodcastDetailId = null;
  editingPodcastEpisodeId = null;
  podcastChapterMenuOpen = false;
  podcastTranscriptAutoFollow = true;
  closePodcastMenus();
  if (currentView === 'chapter' && activeBookId === 'art') {
    renderChapterContent('art');
    syncTopVinylDockForRoute();
    if (typeof syncFolioDockRail === 'function') syncFolioDockRail();
    if (typeof syncMobileWheelScreenLock === 'function') syncMobileWheelScreenLock();
    if (!opts.fromHashChange && typeof syncRouteHash === 'function') syncRouteHash(false);
    if (typeof updateDocumentTitle === 'function') updateDocumentTitle();
    try { window.scrollTo({ top: 0, behavior: 'auto' }); } catch (_e) {}
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
}

function closePodcastMenus() {
  if (!podcastOpenMenuId && !podcastChapterMenuOpen) return;
  podcastOpenMenuId = null;
  podcastChapterMenuOpen = false;
  document.querySelectorAll('.pod-more-popover.is-open').forEach(p => p.classList.remove('is-open'));
  document.querySelectorAll('.pod-chapter-popover.is-open').forEach(p => p.classList.remove('is-open'));
}

function ensurePodcastDocClickListener() {
  if (podcastDocClickBound) return;
  podcastDocClickBound = true;
  document.addEventListener('click', (e) => {
    if (!podcastOpenMenuId && !podcastChapterMenuOpen) return;
    if (e.target && e.target.closest && e.target.closest('.pod-more-wrap, .pod-chapter-wrap')) return;
    closePodcastMenus();
  });
}

function togglePodcastMenu(epId, evt) {
  if (evt) { evt.preventDefault(); evt.stopPropagation(); }
  if (!isAuthorAuthenticated) return;
  podcastOpenMenuId = podcastOpenMenuId === epId ? null : epId;
  document.querySelectorAll('.pod-more-popover').forEach(p => {
    p.classList.toggle('is-open', p.getAttribute('data-pod-menu-id') === String(podcastOpenMenuId));
  });
}

function togglePodcastChapterMenu(evt) {
  if (evt) { evt.preventDefault(); evt.stopPropagation(); }
  podcastChapterMenuOpen = !podcastChapterMenuOpen;
  document.querySelectorAll('.pod-chapter-popover').forEach(p => {
    p.classList.toggle('is-open', podcastChapterMenuOpen);
  });
}

function togglePodcastHiddenFilter() {
  if (!isAuthorAuthenticated) return;
  podcastHiddenOnly = !podcastHiddenOnly;
  renderChapterContent('art');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

function togglePodcastUploadDrawer(forceState) {
  if (!isAuthorAuthenticated) return;
  podcastUploadDrawerOpen = typeof forceState === 'boolean' ? forceState : !podcastUploadDrawerOpen;
  if (podcastUploadDrawerOpen) {
    selectedPodcastAudioFile = null;
    selectedPodcastCoverFile = null;
    newPodcastHidden = false;
    newPodcastLinkedNoteIds = [];
    podcastNotePickerOpen = false;
  }
  renderChapterContent('art');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

/* ========================================================================
   LINKED NOTES PICKER & BACKLINKED MOMENTS (RESPECTS LOCK & HIDDEN)
   ======================================================================== */
function getVisibleNotesForPodcast(ep) {
  if (!ep || !Array.isArray(ep.linkedNoteIds) || ep.linkedNoteIds.length === 0) return [];
  if (typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser()) return [];
  if (typeof wsVault === 'undefined' || !wsVault || !Array.isArray(wsVault.notes)) {
    if (typeof loadFeatureModule === 'function') {
      loadFeatureModule('work').then(() => {
        if (typeof wsHasFetchedCloudVault !== 'undefined' && !wsHasFetchedCloudVault && typeof wsFetchVaultFromR2 === 'function') {
          wsFetchVaultFromR2().then(() => {
            if (currentView === 'chapter' && activeBookId === 'art' && artActiveTab === 'podcast' && activePodcastDetailId) {
              renderChapterContent('art');
            }
          });
        }
      }).catch(() => {});
    }
    return [];
  }
  const folderHiddenMap = new Map(
    (Array.isArray(wsVault.folders) ? wsVault.folders : []).map(f => [String(f.id), Boolean(f.hidden)])
  );
  const noteMap = new Map(wsVault.notes.map(n => [String(n.id), n]));
  const out = [];
  for (const nid of ep.linkedNoteIds) {
    const n = noteMap.get(String(nid));
    if (!n) continue;
    const isHidden = Boolean(n.hidden || n.isDraft || folderHiddenMap.get(String(n.folderId)));
    if (isHidden && !isAuthorAuthenticated) continue;
    out.push({ id: n.id, title: n.title || 'Untitled Note', zettelId: n.zettelId || '', isHidden });
  }
  return out;
}

function getBacklinkedMomentsForPodcast(epId) {
  if (!epId || typeof getAllMomentsPosts !== 'function') return [];
  const target = String(epId);
  return getAllMomentsPosts().filter(p => {
    if (!p || !p.linkedTrackId) return false;
    if (p.isHidden && !isAuthorAuthenticated) return false;
    const cleanRef = String(p.linkedTrackId).split('@')[0].trim();
    return cleanRef === target;
  });
}

function togglePodcastNotePicker(mode) {
  if (mode === 'edit') {
    editPodcastNotePickerOpen = !editPodcastNotePickerOpen;
  } else {
    podcastNotePickerOpen = !podcastNotePickerOpen;
  }
  if (typeof loadFeatureModule === 'function') {
    loadFeatureModule('work').then(() => {
      if (typeof wsHasFetchedCloudVault !== 'undefined' && !wsHasFetchedCloudVault && typeof wsFetchVaultFromR2 === 'function') {
        wsFetchVaultFromR2().then(() => renderChapterContent('art'));
      }
    }).catch(() => {});
  }
  renderChapterContent('art');
}

function togglePodcastLinkedNoteId(mode, noteId) {
  const cleanId = String(noteId || '');
  if (!cleanId) return;
  const list = mode === 'edit' ? editPodcastLinkedNoteIds : newPodcastLinkedNoteIds;
  const idx = list.indexOf(cleanId);
  if (idx >= 0) list.splice(idx, 1);
  else if (list.length < 20) list.push(cleanId);
  renderChapterContent('art');
}

function buildPodcastNotePickerHtml(mode, selectedIds, isOpen) {
  const vaultNotes = (typeof wsVault !== 'undefined' && wsVault && Array.isArray(wsVault.notes)) ? wsVault.notes : [];
  const chips = selectedIds.map(id => {
    const found = vaultNotes.find(n => String(n.id) === String(id));
    const lbl = found ? (found.title || 'Note') : id;
    return `<span class="pod-linked-note-chip">
      <span>${escapeHtmlSafely(lbl)}</span>
      <button type="button" onclick="togglePodcastLinkedNoteId('${mode}', '${escapeHtmlSafely(id)}')" class="pod-chip-x" aria-label="Remove">✕</button>
    </span>`;
  }).join('');

  const drawer = isOpen
    ? `<div class="pod-note-picker-box">
        ${vaultNotes.length === 0
          ? `<p class="art-muted-meta">Loading notes...</p>`
          : vaultNotes.slice(0, 40).map(n => {
              const checked = selectedIds.includes(String(n.id));
              return `<button type="button" onclick="togglePodcastLinkedNoteId('${mode}', '${escapeHtmlSafely(n.id)}')" class="pod-note-picker-row ${checked ? 'is-selected' : ''}">
                <span class="truncate">${checked ? '✓ ' : ''}${escapeHtmlSafely(n.title || 'Untitled Note')}</span>
              </button>`;
            }).join('')
        }
      </div>`
    : '';

  return `
    <div class="space-y-1.5">
      <div class="flex flex-wrap items-center gap-1.5">
        <button type="button" onclick="togglePodcastNotePicker('${mode}')" class="art-toolbar-pill cursor-pointer">
          ${isOpen ? 'Hide Notes' : 'Link Notes'} (${selectedIds.length})
        </button>
        ${chips}
      </div>
      ${drawer}
    </div>
  `;
}

async function openNoteFromPodcast(noteId) {
  if (!noteId || (typeof isNoteSectionLockedForCurrentUser === 'function' && isNoteSectionLockedForCurrentUser())) return;
  if (typeof ensureBookModulesLoaded === 'function') await ensureBookModulesLoaded('work').catch(() => {});
  if (typeof wsOpenCardFromExternal === 'function') wsOpenCardFromExternal(noteId);
  await switchChapterDirectly('work');
  if (typeof wsRenderWorkspace === 'function') wsRenderWorkspace({ resetContentScroll: true });
}

async function openMomentFromPodcast(momentId) {
  if (!momentId) return;
  await switchChapterDirectly('moment');
  if (typeof focusMomentCardById === 'function') {
    setTimeout(() => focusMomentCardById(momentId, { openDetail: true }), 140);
  }
}

/* ========================================================================
   ADMIN UPLOAD / EDIT / HIDE / DELETE EPISODES
   ======================================================================== */
function handlePodcastAudioPick(event) {
  const file = event && event.target && event.target.files ? event.target.files[0] : null;
  if (event && event.target) event.target.value = '';
  if (!file) return;
  selectedPodcastAudioFile = file;
  const tInp = document.getElementById('pod-title-input');
  if (tInp && !tInp.value.trim()) tInp.value = file.name.replace(/\.[^/.]+$/, '');
  const sum = document.getElementById('pod-picked-summary');
  if (sum) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    sum.textContent = `Audio: ${file.name} (${mb} MB)${selectedPodcastCoverFile ? ` · Cover: ${selectedPodcastCoverFile.name}` : ''}`;
    sum.classList.remove('hidden');
  }
}

function handlePodcastCoverPick(event, epId = '') {
  const file = event && event.target && event.target.files ? event.target.files[0] : null;
  if (event && event.target) event.target.value = '';
  if (!file) return;
  if (epId) {
    selectedEditPodcastCoverFile = file;
    const lbl = document.getElementById(`pod-edit-cover-name-${epId}`);
    if (lbl) lbl.textContent = `New cover: ${file.name}`;
  } else {
    selectedPodcastCoverFile = file;
    const sum = document.getElementById('pod-picked-summary');
    if (sum) {
      sum.textContent = `${selectedPodcastAudioFile ? `Audio: ${selectedPodcastAudioFile.name} · ` : ''}Cover: ${file.name}`;
      sum.classList.remove('hidden');
    }
  }
}

function probeLocalAudioDuration(file) {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(file);
      const a = document.createElement('audio');
      a.preload = 'metadata';
      const done = (val) => {
        try { URL.revokeObjectURL(url); } catch (_e) {}
        resolve(Number.isFinite(val) && val > 0 ? Math.round(val) : 0);
      };
      a.onloadedmetadata = () => done(a.duration);
      a.onerror = () => done(0);
      a.src = url;
      setTimeout(() => done(0), 5000);
    } catch (_e) {
      resolve(0);
    }
  });
}

async function publishNewPodcastEpisode() {
  if (!ensureSupabaseClient() || !isAuthorAuthenticated) return;
  const statusEl = document.getElementById('pod-composer-status');
  const btn = document.getElementById('btn-publish-pod');
  const setStatus = (msg, cls = 'is-info') => {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.className = `pod-form-status ${cls}`;
    statusEl.classList.remove('hidden');
  };

  if (!selectedPodcastAudioFile) {
    setStatus('Please choose an audio file (MP3, M4A, WAV) first.', 'is-err');
    return;
  }

  const title = (document.getElementById('pod-title-input')?.value || '').trim();
  const epNum = (document.getElementById('pod-num-input')?.value || '').trim();
  const host = (document.getElementById('pod-host-input')?.value || '').trim() || 'Rudy';
  const pubDate = (document.getElementById('pod-date-input')?.value || '').trim() || new Date().toISOString().slice(0, 10);
  const subtitle = (document.getElementById('pod-subtitle-input')?.value || '').trim();
  const summary = (document.getElementById('pod-summary-input')?.value || '').trim();
  const transcriptRaw = (document.getElementById('pod-transcript-input')?.value || '').trim();

  if (btn) { btn.disabled = true; btn.textContent = 'Uploading...'; }
  setStatus('Uploading podcast audio & cover to Cloudflare R2...');

  try {
    const durationSec = await probeLocalAudioDuration(selectedPodcastAudioFile);
    const audioUpload = await uploadSingleFileToR2(selectedPodcastAudioFile);
    let coverUpload = { url: '', key: '' };
    if (selectedPodcastCoverFile) {
      const optCover = await compressCoverArtForSpeed(selectedPodcastCoverFile);
      coverUpload = await uploadSingleFileToR2(optCover);
    }

    const nextEp = {
      id: `ep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      episodeNumber: epNum || `EP. ${String(artPodcastEpisodes.length + 1).padStart(2, '0')}`,
      title: title || selectedPodcastAudioFile.name.replace(/\.[^/.]+$/, ''),
      subtitle,
      summary,
      host,
      publishedAt: pubDate,
      durationSec,
      audioUrl: audioUpload.url,
      audioKey: audioUpload.key,
      coverUrl: coverUpload.url || '',
      coverKey: coverUpload.key || '',
      accent: '#0a84ff',
      transcriptRaw,
      linkedNoteIds: newPodcastLinkedNoteIds.slice(0, 20),
      hidden: Boolean(newPodcastHidden),
      createdAt: new Date().toISOString()
    };

    const updated = [nextEp, ...artPodcastEpisodes];
    await saveArtPodcastCatalogToR2(updated);
    artPodcastEpisodes = updated;
    selectedPodcastAudioFile = null;
    selectedPodcastCoverFile = null;
    newPodcastHidden = false;
    newPodcastLinkedNoteIds = [];
    podcastNotePickerOpen = false;
    podcastUploadDrawerOpen = false;
    renderChapterContent('art');
    if (typeof syncFolioDockRail === 'function') syncFolioDockRail();
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  } catch (err) {
    setStatus(`Publish failed: ${err.message || 'Check worker.js deployment.'}`, 'is-err');
    if (btn) { btn.disabled = false; btn.textContent = 'Publish Episode'; }
  }
}

function toggleEditPodcastEpisode(epIdOrNull) {
  editingPodcastEpisodeId = epIdOrNull ? String(epIdOrNull) : null;
  selectedEditPodcastCoverFile = null;
  editPodcastNotePickerOpen = false;
  if (editingPodcastEpisodeId) {
    const ep = getPodcastEpisodeById(editingPodcastEpisodeId);
    editPodcastLinkedNoteIds = ep && Array.isArray(ep.linkedNoteIds) ? ep.linkedNoteIds.slice() : [];
  } else {
    editPodcastLinkedNoteIds = [];
  }
  closePodcastMenus();
  renderChapterContent('art');
  setTimeout(() => syncButterflyToCloseButton(false), 60);
}

async function saveEditedPodcastEpisode(epId) {
  if (!isAuthorAuthenticated) return;
  const existing = getPodcastEpisodeById(epId);
  if (!existing) return;
  const saveBtn = document.getElementById(`pod-save-edit-btn-${epId}`);
  const statusEl = document.getElementById(`pod-edit-status-${epId}`);
  if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving...'; }

  try {
    let newCoverUrl = existing.coverUrl || '';
    let newCoverKey = existing.coverKey || '';
    const oldCoverKey = existing.coverKey || '';
    if (selectedEditPodcastCoverFile) {
      const optCover = await compressCoverArtForSpeed(selectedEditPodcastCoverFile);
      const uploaded = await uploadSingleFileToR2(optCover);
      newCoverUrl = uploaded.url || newCoverUrl;
      newCoverKey = uploaded.key || '';
    }

    const updated = artPodcastEpisodes.map(ep => {
      if (String(ep.id) !== String(epId)) return ep;
      return {
        ...ep,
        episodeNumber: (document.getElementById(`pod-edit-num-${epId}`)?.value || '').trim(),
        title: (document.getElementById(`pod-edit-title-${epId}`)?.value || '').trim() || ep.title,
        subtitle: (document.getElementById(`pod-edit-subtitle-${epId}`)?.value || '').trim(),
        summary: (document.getElementById(`pod-edit-summary-${epId}`)?.value || '').trim(),
        host: (document.getElementById(`pod-edit-host-${epId}`)?.value || '').trim() || 'Rudy',
        publishedAt: (document.getElementById(`pod-edit-date-${epId}`)?.value || '').trim(),
        transcriptRaw: (document.getElementById(`pod-edit-transcript-${epId}`)?.value || '').trim(),
        linkedNoteIds: editPodcastLinkedNoteIds.slice(0, 20),
        coverUrl: newCoverUrl,
        coverKey: newCoverKey,
        hidden: Boolean(document.getElementById(`pod-edit-hidden-${epId}`)?.checked)
      };
    });

    await saveArtPodcastCatalogToR2(updated);
    if (selectedEditPodcastCoverFile && oldCoverKey && oldCoverKey !== newCoverKey) {
      const client = ensureSupabaseClient();
      if (client) {
        const { data: sData } = await client.auth.getSession();
        const token = sData && sData.session ? sData.session.access_token : '';
        fetch(`${R2_UPLOAD_ENDPOINT}/art-music-file?key=${encodeURIComponent(oldCoverKey)}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        }).catch(() => {});
      }
    }
    artPodcastEpisodes = updated;
    selectedEditPodcastCoverFile = null;
    editingPodcastEpisodeId = null;
    renderChapterContent('art');
    syncTopCapsuleVisuals();
    if (typeof refreshMomentLinkedTrackSlots === 'function') refreshMomentLinkedTrackSlots();
    if (typeof refreshNotePodcastSlots === 'function') refreshNotePodcastSlots();
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = `Save failed: ${err.message || err}`;
      statusEl.className = 'pod-form-status is-err';
      statusEl.classList.remove('hidden');
    }
    if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Save Changes'; }
  }
}

async function togglePodcastEpisodeHidden(epId) {
  if (!isAuthorAuthenticated) return;
  const target = getPodcastEpisodeById(epId);
  if (!target) return;
  const updated = artPodcastEpisodes.map(ep =>
    String(ep.id) === String(epId) ? { ...ep, hidden: !Boolean(ep.hidden) } : ep
  );
  try {
    await saveArtPodcastCatalogToR2(updated);
    artPodcastEpisodes = updated;
    if (podcastHiddenOnly && !artPodcastEpisodes.some(e => e && e.hidden)) podcastHiddenOnly = false;
    closePodcastMenus();
    renderChapterContent('art');
    if (typeof refreshMomentLinkedTrackSlots === 'function') refreshMomentLinkedTrackSlots();
    if (typeof refreshNotePodcastSlots === 'function') refreshNotePodcastSlots();
  } catch (err) {
    console.error('Toggle podcast visibility failed:', err);
  }
}

async function deletePodcastEpisode(epId, btnEl) {
  const client = ensureSupabaseClient();
  if (!client || !isAuthorAuthenticated || !epId) return;
  if (btnEl && btnEl.dataset.confirm !== 'true') {
    btnEl.dataset.confirm = 'true';
    btnEl.textContent = 'Confirm Delete?';
    setTimeout(() => {
      if (btnEl && btnEl.dataset.confirm === 'true') {
        btnEl.dataset.confirm = 'false';
        btnEl.textContent = 'Delete';
      }
    }, 3000);
    return;
  }
  const target = getPodcastEpisodeById(epId);
  const remaining = artPodcastEpisodes.filter(e => String(e.id) !== String(epId));
  try {
    await saveArtPodcastCatalogToR2(remaining);
    const { data: sData } = await client.auth.getSession();
    const token = sData && sData.session ? sData.session.access_token : '';
    [target && target.audioKey, target && target.coverKey].filter(Boolean).forEach(k => {
      fetch(`${R2_UPLOAD_ENDPOINT}/art-music-file?key=${encodeURIComponent(k)}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      }).catch(() => {});
    });
    if (activeAudioKind === 'podcast' && String(activePodcastId) === String(epId)) {
      const audio = document.getElementById('vinyl-audio-engine');
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        delete audio.dataset.trackId;
        audio.load();
      }
      isVinylPlaying = false;
      activePodcastId = null;
      activeAudioKind = 'music';
    }
    artPodcastEpisodes = remaining;
    if (String(activePodcastDetailId) === String(epId)) activePodcastDetailId = null;
    editingPodcastEpisodeId = null;
    closePodcastMenus();
    renderChapterContent('art');
    syncTopVinylDockForRoute();
  } catch (err) {
    console.error('Delete podcast episode failed:', err);
  }
}

/* ========================================================================
   RENDERERS: SEGMENTED SWITCH, EPISODE LIST (1–2), DETAIL + TRANSCRIPT (3–4)
   ======================================================================== */
function buildArtModeSegmentedHtml(activeTab) {
  return `
    <div class="art-mode-segmented" role="tablist" aria-label="Art section mode">
      <button
        type="button"
        role="tab"
        aria-selected="${activeTab === 'music' ? 'true' : 'false'}"
        onclick="setArtTab('music')"
        class="art-mode-seg-btn ${activeTab === 'music' ? 'is-active' : ''}"
      >Music</button>
      <button
        type="button"
        role="tab"
        aria-selected="${activeTab === 'podcast' ? 'true' : 'false'}"
        onclick="setArtTab('podcast')"
        class="art-mode-seg-btn ${activeTab === 'podcast' ? 'is-active' : ''}"
      >Podcast</button>
    </div>
  `;
}

function buildPodcastCoverFallbackSvg() {
  return `
    <svg viewBox="0 0 80 80" class="pod-cover-fallback-svg" aria-hidden="true">
      <rect width="80" height="80" fill="rgba(15,23,42,0.55)" />
      <path d="M12 40 L20 40 L24 31 L28 49 L33 22 L38 58 L43 27 L48 53 L53 34 L57 45 L61 40 L68 40"
        fill="none" stroke="url(#podWaveG)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
      <defs>
        <linearGradient id="podWaveG" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#94a3b8" stop-opacity="0.55" />
          <stop offset="50%" stop-color="#60a5fa" stop-opacity="0.95" />
          <stop offset="100%" stop-color="#94a3b8" stop-opacity="0.55" />
        </linearGradient>
      </defs>
    </svg>
  `;
}

function buildPodcastCoverMarkup(ep) {
  const safeCover = sanitizeSafeMediaUrl(ep && ep.coverUrl);
  const safeTitle = escapeHtmlSafely((ep && ep.title) || 'Podcast');
  if (safeCover) {
    return `<img src="${escapeHtmlSafely(safeCover)}" alt="${safeTitle}" loading="lazy" decoding="async" onerror="this.remove();" class="pod-cover-img" />`;
  }
  return buildPodcastCoverFallbackSvg();
}

function buildPodcastAdminEditorFormHtml(ep) {
  const isEdit = Boolean(ep);
  const id = isEdit ? ep.id : 'new';
  const taId = isEdit ? `pod-edit-transcript-${id}` : 'pod-transcript-input';
  const statusId = isEdit ? `pod-edit-status-${id}` : 'pod-composer-status';
  const mode = isEdit ? 'edit' : 'new';
  const selectedNotes = isEdit ? editPodcastLinkedNoteIds : newPodcastLinkedNoteIds;
  const isPickerOpen = isEdit ? editPodcastNotePickerOpen : podcastNotePickerOpen;

  return `
    <div class="pod-editor-sheet">
      <div class="pod-editor-head">
        <h3 class="pod-editor-title">${isEdit ? 'Edit Episode' : 'Add Podcast Episode'}</h3>
        <button type="button" onclick="${isEdit ? `toggleEditPodcastEpisode(null)` : `togglePodcastUploadDrawer(false)`}" class="art-more-btn" aria-label="Close">✕</button>
      </div>
      <div class="pod-form-grid">
        <input id="${isEdit ? `pod-edit-num-${id}` : 'pod-num-input'}" type="text" maxlength="24" value="${escapeHtmlSafely(ep ? (ep.episodeNumber || '') : '')}" placeholder="EP. 01" class="art-glass-input" />
        <input id="${isEdit ? `pod-edit-date-${id}` : 'pod-date-input'}" type="date" value="${escapeHtmlSafely(ep ? (ep.publishedAt || '') : new Date().toISOString().slice(0, 10))}" class="art-glass-input" />
        <input id="${isEdit ? `pod-edit-host-${id}` : 'pod-host-input'}" type="text" maxlength="80" value="${escapeHtmlSafely(ep ? (ep.host || 'Rudy') : 'Rudy')}" placeholder="Host (e.g. Rudy)" class="art-glass-input" />
      </div>
      <input id="${isEdit ? `pod-edit-title-${id}` : 'pod-title-input'}" type="text" maxlength="140" value="${escapeHtmlSafely(ep ? (ep.title || '') : '')}" placeholder="Episode Title" class="art-glass-input" />
      <input id="${isEdit ? `pod-edit-subtitle-${id}` : 'pod-subtitle-input'}" type="text" maxlength="160" value="${escapeHtmlSafely(ep ? (ep.subtitle || '') : '')}" placeholder="Show / Subtitle (optional)" class="art-glass-input" />
      <textarea id="${isEdit ? `pod-edit-summary-${id}` : 'pod-summary-input'}" rows="2" maxlength="2000" placeholder="Short episode description (1–2 sentences shown in list card)..." class="art-glass-input art-glass-textarea">${escapeHtmlSafely(ep ? (ep.summary || '') : '')}</textarea>

      <div class="flex flex-wrap items-center gap-2">
        ${!isEdit ? `
          <label class="art-toolbar-pill is-accent cursor-pointer">
            <span>Audio File</span>
            <input type="file" accept="audio/*,.mp3,.m4a,.wav,.aac,.ogg" onchange="handlePodcastAudioPick(event)" class="hidden" />
          </label>
        ` : ''}
        <label class="art-toolbar-pill cursor-pointer">
          <span>${isEdit ? 'Replace Cover' : 'Cover Art'}</span>
          <input type="file" accept="image/*" onchange="handlePodcastCoverPick(event, '${isEdit ? escapeHtmlSafely(id) : ''}')" class="hidden" />
        </label>
        <label class="pod-hidden-toggle">
          <input id="${isEdit ? `pod-edit-hidden-${id}` : 'pod-hidden-input'}" type="checkbox" ${(isEdit ? ep.hidden : newPodcastHidden) ? 'checked' : ''} ${!isEdit ? 'onchange="newPodcastHidden = this.checked"' : ''} />
          <span>🔒 Only Me</span>
        </label>
        ${isEdit ? `<span id="pod-edit-cover-name-${escapeHtmlSafely(id)}" class="art-muted-meta truncate"></span>` : `<span id="pod-picked-summary" class="art-muted-meta hidden truncate"></span>`}
      </div>

      ${buildPodcastNotePickerHtml(mode, selectedNotes, isPickerOpen)}

      <div class="space-y-1.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="pod-form-label">Transcript (optional — supports [00:12], ## Chapter, Speaker:, .srt/.vtt)</span>
          <div class="flex items-center gap-1.5">
            <label class="art-toolbar-pill cursor-pointer">
              <span>Import .srt/.vtt</span>
              <input type="file" accept=".srt,.vtt,.txt" onchange="handlePodcastSubtitleImport(event, '${taId}', '${statusId}')" class="hidden" />
            </label>
            <button type="button" onclick="mergePodcastTranscriptInTextarea('${taId}', '${statusId}')" class="art-toolbar-pill cursor-pointer">
              Merge Paragraphs
            </button>
          </div>
        </div>
        <textarea id="${taId}" rows="7" placeholder="## 01. Opening [00:00]&#10;[00:05] Rudy: Welcome back to the show..." class="art-glass-input art-glass-textarea pod-transcript-textarea">${escapeHtmlSafely(ep ? (ep.transcriptRaw || '') : '')}</textarea>
      </div>

      <p id="${statusId}" class="pod-form-status hidden"></p>

      <div class="flex items-center justify-end gap-2">
        <button type="button" onclick="${isEdit ? `toggleEditPodcastEpisode(null)` : `togglePodcastUploadDrawer(false)`}" class="art-toolbar-pill cursor-pointer">Cancel</button>
        <button id="${isEdit ? `pod-save-edit-btn-${escapeHtmlSafely(id)}` : 'btn-publish-pod'}" type="button" onclick="${isEdit ? `saveEditedPodcastEpisode('${escapeHtmlSafely(id)}')` : `publishNewPodcastEpisode()`}" class="art-play-pill cursor-pointer">
          ${isEdit ? 'Save Changes' : 'Publish Episode'}
        </button>
      </div>
    </div>
  `;
}

function buildPodcastListViewHtml() {
  const hiddenCount = isAuthorAuthenticated ? artPodcastEpisodes.filter(e => e && e.hidden).length : 0;
  const visible = getVisiblePodcastEpisodes();

  const headerBar = `
    <div class="pod-list-header">
      <div class="art-mode-segmented-wrap">
        ${buildArtModeSegmentedHtml('podcast')}
      </div>
      ${isAuthorAuthenticated ? `
        <div class="pod-list-admin-actions">
          ${(hiddenCount > 0 || podcastHiddenOnly) ? `
            <button type="button" onclick="togglePodcastHiddenFilter()" class="art-toolbar-pill ${podcastHiddenOnly ? 'is-hidden-filter-active' : ''}">
              🔒 Hidden (${hiddenCount})
            </button>
          ` : ''}
          <button type="button" onclick="togglePodcastUploadDrawer()" class="art-toolbar-pill is-accent ${podcastUploadDrawerOpen ? 'is-active' : ''}">
            ${podcastUploadDrawerOpen ? 'Close' : '+ Add Episode'}
          </button>
        </div>
      ` : ''}
    </div>
  `;

  const uploadSheet = (isAuthorAuthenticated && podcastUploadDrawerOpen)
    ? buildPodcastAdminEditorFormHtml(null)
    : '';

  let listContent = '';
  if (artPodcastEpisodes.length === 0 && !hasFetchedPodcastCatalog) {
    listContent = `
      <div class="pod-empty-state">
        <div class="rudy-skeleton-box w-20 h-20 rounded-2xl"></div>
        <span class="rudy-skeleton-line w-48 h-4 block"></span>
      </div>
    `;
  } else if (visible.length === 0) {
    listContent = `
      <div class="pod-empty-state">
        <p class="font-serif-editorial italic text-xl text-white/80">
          ${podcastHiddenOnly ? 'No hidden episodes.' : 'No podcast episodes yet.'}
        </p>
        ${isAuthorAuthenticated && !podcastHiddenOnly
          ? `<button type="button" onclick="togglePodcastUploadDrawer(true)" class="art-play-pill cursor-pointer">+ Add First Episode</button>`
          : ''
        }
      </div>
    `;
  } else {
    const cardsHtml = visible.map(ep => {
      const saved = getPodcastSavedProgress(ep.id);
      const isPlayingThis = activeAudioKind === 'podcast' && isVinylPlaying && String(activePodcastId) === String(ep.id);
      const isActive = activeAudioKind === 'podcast' && String(activePodcastId) === String(ep.id);
      const audio = document.getElementById('vinyl-audio-engine');
      const liveCur = isActive && audio && Number.isFinite(audio.currentTime) ? audio.currentTime : saved.time;
      const liveDur = isActive && audio && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (saved.duration || ep.durationSec || 0);
      const pct = liveDur > 0 ? Math.min(100, (liveCur / liveDur) * 100) : 0;

      const metaParts = [
        ep.episodeNumber ? ep.episodeNumber.toUpperCase() : '',
        ep.publishedAt ? formatPodcastDateShort(ep.publishedAt) : '',
        ep.durationSec ? formatPodcastDurationMin(ep.durationSec) : ''
      ].filter(Boolean).join(' · ');

      const safeId = escapeHtmlSafely(ep.id);
      const safeTitle = escapeHtmlSafely(ep.title || 'Untitled Episode');
      const safeSummary = escapeHtmlSafely(ep.summary || '');

      return `
        <article
          data-pod-card-id="${safeId}"
          onclick="openPodcastEpisodeDetail('${safeId}')"
          class="pod-card ${isPlayingThis ? 'is-playing' : ''} ${ep.hidden && isAuthorAuthenticated ? 'is-art-hidden' : ''}"
          role="button"
          tabindex="0"
          onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openPodcastEpisodeDetail('${safeId}');}"
        >
          <div class="pod-card-cover">${buildPodcastCoverMarkup(ep)}</div>
          <div class="pod-card-body">
            <div class="pod-card-meta-row">
              ${metaParts ? `<span class="pod-card-meta">${escapeHtmlSafely(metaParts)}</span>` : ''}
              ${ep.hidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge">🔒 Hidden</span>` : ''}
            </div>
            <h3 class="pod-card-title">${safeTitle}</h3>
            ${safeSummary ? `<p class="pod-card-summary">${safeSummary}</p>` : ''}
            <div class="pod-card-progress-track ${pct > 0.2 ? '' : 'hidden'}" aria-hidden="true">
              <div class="pod-card-progress-fill" style="width:${pct.toFixed(1)}%;"></div>
            </div>
          </div>
          <div class="pod-card-actions" onclick="event.stopPropagation()">
            <button
              type="button"
              onclick="selectPodcastEpisode('${safeId}', true)"
              class="pod-card-play-btn js-pod-card-playbtn ${isPlayingThis ? 'is-playing' : ''}"
              aria-label="${isPlayingThis ? 'Pause episode' : 'Play episode'}"
            >${getVinylPlaySvg(isPlayingThis)}</button>
          </div>
        </article>
      `;
    }).join('');
    listContent = `
      <div class="pod-list-section-label">Episodes</div>
      <div class="pod-list">${cardsHtml}</div>
    `;
  }

  return `
    <div id="art-stage-shell" class="art-stage-shell pod-stage-shell">
      ${headerBar}
      ${uploadSheet}
      ${listContent}
    </div>
  `;
}

function buildPodcastDetailViewHtml(epId) {
  const ep = getPodcastEpisodeById(epId);
  if (!ep || (ep.hidden && !isAuthorAuthenticated)) {
    return `
      <div class="pod-stage-shell">
        <div class="pod-detail-topbar">
          <button type="button" onclick="closePodcastEpisodeDetail()" class="pod-back-btn">‹ Episodes</button>
        </div>
        <div class="pod-empty-state">
          <p class="font-serif-editorial italic text-xl text-white/80">
            ${!hasFetchedPodcastCatalog ? 'Loading episode...' : 'Episode not found.'}
          </p>
        </div>
      </div>
    `;
  }

  const parsed = parsePodcastTranscript(ep.transcriptRaw || '');
  const isPlayingThis = activeAudioKind === 'podcast' && isVinylPlaying && String(activePodcastId) === String(ep.id);
  const isActiveAudio = activeAudioKind === 'podcast' && String(activePodcastId) === String(ep.id);
  const audio = document.getElementById('vinyl-audio-engine');
  const saved = getPodcastSavedProgress(ep.id);
  const curSec = isActiveAudio && audio && Number.isFinite(audio.currentTime) ? audio.currentTime : saved.time;
  const durSec = isActiveAudio && audio && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (saved.duration || ep.durationSec || 0);
  const pct = durSec > 0 ? Math.min(100, (curSec / durSec) * 100) : 0;
  const remMin = durSec > 0 ? Math.max(1, Math.round((durSec - curSec) / 60)) : 0;
  const rateLbl = `${podcastPlaybackRate % 1 === 0 ? podcastPlaybackRate : podcastPlaybackRate.toFixed(2).replace(/0$/, '')}×`;

  const chapterList = parsed.chapters;
  const hasChapters = chapterList.length >= 2;
  const activeChLabel = hasChapters ? `Chapter 1 of ${chapterList.length}` : '';

  const centerHeaderHtml = hasChapters
    ? `
      <div class="pod-chapter-wrap">
        <button type="button" onclick="togglePodcastChapterMenu(event)" class="pod-nowplaying-btn">
          <span>Now Playing</span>
          <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
        </button>
        <div class="pod-chapter-popover ${podcastChapterMenuOpen ? 'is-open' : ''}">
          ${chapterList.map((ch, idx) => `
            <button type="button" onclick="closePodcastMenus(); seekPodcastToTime(${ch.time !== null ? ch.time : 0}, '${escapeHtmlSafely(ep.id)}')" class="pod-chapter-item">
              <span class="truncate">${idx + 1}. ${escapeHtmlSafely(ch.title)}</span>
              ${ch.time !== null ? `<span class="pod-chapter-item-ts">${formatPodcastTimestamp(ch.time)}</span>` : ''}
            </button>
          `).join('')}
        </div>
      </div>
    `
    : `<span class="pod-nowplaying-label">Now Playing</span>`;

  const adminMenuHtml = isAuthorAuthenticated
    ? `
      <div class="pod-more-wrap">
        <button type="button" onclick="togglePodcastMenu('${escapeHtmlSafely(ep.id)}', event)" class="art-more-btn" aria-label="Episode options">
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="12" r="1.8"></circle><circle cx="12" cy="12" r="1.8"></circle><circle cx="19" cy="12" r="1.8"></circle>
          </svg>
        </button>
        <div class="pod-more-popover ${podcastOpenMenuId === ep.id ? 'is-open' : ''}" data-pod-menu-id="${escapeHtmlSafely(ep.id)}">
          <button type="button" class="art-more-item" onclick="togglePodcastEpisodeHidden('${escapeHtmlSafely(ep.id)}')">${ep.hidden ? '👁 Unhide' : '🔒 Hide'}</button>
          <button type="button" class="art-more-item" onclick="toggleEditPodcastEpisode('${escapeHtmlSafely(ep.id)}')">Edit Episode</button>
          <button type="button" class="art-more-item is-danger" data-confirm="false" onclick="deletePodcastEpisode('${escapeHtmlSafely(ep.id)}', this)">Delete</button>
        </div>
      </div>
    `
    : `<span class="pod-topbar-spacer" aria-hidden="true"></span>`;

  const subMetaParts = [
    ep.subtitle || '',
    ep.host || 'Rudy'
  ].filter(Boolean).join(' · ');

  const timeMetaParts = [
    remMin > 0 ? `${remMin} min left` : (ep.durationSec ? formatPodcastDurationMin(ep.durationSec).toLowerCase() : ''),
    activeChLabel
  ].filter(Boolean).join(' · ');

  const editSheetHtml = (isAuthorAuthenticated && editingPodcastEpisodeId === ep.id)
    ? buildPodcastAdminEditorFormHtml(ep)
    : '';

  // Build Transcript blocks grouped with chapter eyebrows (matching Mockups 3 & 4)
  let transcriptHtml = '';
  if (parsed.paragraphs.length > 0) {
    const emittedCh = new Set();
    const parts = [];
    for (let i = 0; i < parsed.paragraphs.length; i++) {
      const p = parsed.paragraphs[i];
      if (p.chapterIdx >= 0 && !emittedCh.has(p.chapterIdx)) {
        emittedCh.add(p.chapterIdx);
        const ch = chapterList[p.chapterIdx];
        if (ch) {
          parts.push(`
            <div class="pod-chapter-eyebrow">
              <span>${escapeHtmlSafely(ch.title.toUpperCase())}</span>
              ${ch.time !== null ? `<span class="pod-chapter-eyebrow-ts">${formatPodcastTimestamp(ch.time)}</span>` : ''}
            </div>
          `);
        }
      }
      const chObj = p.chapterIdx >= 0 ? chapterList[p.chapterIdx] : null;
      const chLbl = chObj ? `Chapter ${chObj.index + 1} of ${chapterList.length}` : '';
      const tsStr = p.time !== null ? formatPodcastTimestamp(p.time) : '';
      const isClickable = p.time !== null;
      parts.push(`
        <div
          class="pod-para-row ${i === podcastActiveParaIdx ? 'is-active' : ''} ${isClickable ? 'is-clickable' : ''}"
          data-para-idx="${i}"
          data-para-time="${p.time !== null ? p.time : ''}"
          data-chapter-label="${escapeHtmlSafely(chLbl)}"
          ${isClickable ? `onclick="seekPodcastToTime(${p.time}, '${escapeHtmlSafely(ep.id)}')"` : ''}
        >
          <span class="pod-para-ts">${tsStr}</span>
          <div class="pod-para-body">
            ${p.showSpeaker ? `<span class="pod-para-speaker">${escapeHtmlSafely(p.speaker)}</span>` : ''}
            <p class="pod-para-text">${escapeHtmlSafely(p.text)}</p>
          </div>
        </div>
      `);
    }
    transcriptHtml = `
      <section class="pod-transcript-section" aria-label="Episode Transcript">
        <div class="pod-transcript-kicker">TRANSCRIPT</div>
        <div id="pod-transcript-list" class="pod-transcript-list">
          ${parts.join('')}
        </div>
      </section>
    `;
  } else if (ep.summary) {
    transcriptHtml = `
      <section class="pod-transcript-section">
        <div class="pod-transcript-kicker">SHOW NOTES</div>
        <p class="pod-shownotes-body">${escapeHtmlSafely(ep.summary)}</p>
      </section>
    `;
  }

  const linkedNotes = getVisibleNotesForPodcast(ep);
  const notesHtml = linkedNotes.length > 0
    ? `
      <section class="pod-links-section">
        <div class="pod-transcript-kicker">REFERENCED NOTES</div>
        <div class="pod-note-chips">
          ${linkedNotes.map(n => `
            <button type="button" onclick="openNoteFromPodcast('${escapeHtmlSafely(n.id)}')" class="pod-ref-chip">
              <span>↗</span>
              ${n.zettelId ? `<span class="pod-ref-zettel">${escapeHtmlSafely(n.zettelId)}</span>` : ''}
              <span class="truncate">${escapeHtmlSafely(n.title)}</span>
              ${n.isHidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge">🔒</span>` : ''}
            </button>
          `).join('')}
        </div>
      </section>
    `
    : '';

  const backlinkedMoments = getBacklinkedMomentsForPodcast(ep.id);
  const momentsHtml = backlinkedMoments.length > 0
    ? `
      <section class="pod-links-section">
        <div class="pod-transcript-kicker">MENTIONED IN MOMENTS · ${backlinkedMoments.length}</div>
        <div class="pod-note-chips">
          ${backlinkedMoments.slice(0, 8).map(m => {
            const snippet = String(m.rawContent || '').replace(/\s+/g, ' ').trim().slice(0, 32) || 'View moment';
            return `
              <button type="button" onclick="openMomentFromPodcast('${escapeHtmlSafely(String(m.dbId || ''))}')" class="pod-ref-chip">
                ${m.isHidden && isAuthorAuthenticated ? `<span>🔒</span>` : ''}
                <span class="truncate">${escapeHtmlSafely((m.date ? m.date.split('·')[0].trim() + ' · ' : '') + snippet)}</span>
                <span>↗</span>
              </button>
            `;
          }).join('')}
        </div>
      </section>
    `
    : '';

  const skipBackSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"></path><path d="M3 3v5h5"></path><text x="12" y="15.5" text-anchor="middle" font-size="7.5" font-weight="600" fill="currentColor" stroke="none">15</text></svg>`;
  const skipFwdSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"></path><path d="M21 3v5h-5"></path><text x="12" y="15.5" text-anchor="middle" font-size="7.5" font-weight="600" fill="currentColor" stroke="none">15</text></svg>`;

  return `
    <div id="art-stage-shell" class="art-stage-shell pod-stage-shell pod-detail-shell" style="--pod-cover-rgb: ${podcastCurrentCoverRgb};">
      <div class="pod-detail-topbar">
        <button type="button" onclick="closePodcastEpisodeDetail()" class="pod-back-btn">‹ Episodes</button>
        ${centerHeaderHtml}
        ${adminMenuHtml}
      </div>

      ${editSheetHtml}

      <div id="pod-player-card" class="pod-player-card ${isPlayingThis ? 'is-playing' : ''}">
        <div class="pod-player-top">
          <div class="pod-player-cover">${buildPodcastCoverMarkup(ep)}</div>
          <div class="pod-player-meta">
            <div class="pod-player-kicker-row">
              ${ep.episodeNumber ? `<span class="pod-player-ep-badge">${escapeHtmlSafely(ep.episodeNumber)}</span>` : ''}
              ${ep.hidden && isAuthorAuthenticated ? `<span class="rudy-hidden-badge">🔒 Hidden</span>` : ''}
            </div>
            <h2 class="pod-player-title">${escapeHtmlSafely(ep.title || 'Untitled Episode')}</h2>
            ${subMetaParts ? `<p class="pod-player-sub">${escapeHtmlSafely(subMetaParts)}</p>` : ''}
            <p id="pod-detail-chapter-label" class="pod-player-sub2">${escapeHtmlSafely(timeMetaParts)}</p>
          </div>
          <div class="pod-player-controls">
            <button type="button" onclick="seekPodcastByDelta(-15)" class="pod-skip-btn" aria-label="Rewind 15 seconds" title="Back 15s">${skipBackSvg}</button>
            <button id="pod-detail-play-btn" type="button" onclick="selectPodcastEpisode('${escapeHtmlSafely(ep.id)}', true)" class="pod-main-play-btn ${isPlayingThis ? 'is-playing' : ''}" aria-label="${isPlayingThis ? 'Pause' : 'Play'}">${getVinylPlaySvg(isPlayingThis)}</button>
            <button type="button" onclick="seekPodcastByDelta(15)" class="pod-skip-btn" aria-label="Forward 15 seconds" title="Forward 15s">${skipFwdSvg}</button>
            <button type="button" onclick="cyclePodcastPlaybackRate()" class="pod-rate-btn js-pod-rate-btn" aria-label="Change playback speed" title="Playback speed">${rateLbl}</button>
          </div>
        </div>

        <div class="pod-scrubber-wrap">
          <input
            id="pod-detail-scrubber"
            type="range"
            min="0"
            max="100"
            step="0.1"
            value="${pct.toFixed(2)}"
            oninput="seekPodcastByPercent(this.value)"
            aria-label="Episode progress"
            class="pod-scrubber"
            style="--pod-pct: ${pct.toFixed(2)}%;"
          />
          <div class="pod-time-row">
            <span id="pod-detail-elapsed" class="pod-time-elapsed">${formatPodcastTimestamp(curSec)}</span>
            <span id="pod-detail-remaining" class="pod-time-remaining">${durSec > 0 ? `-${formatPodcastTimestamp(Math.max(0, durSec - curSec))}` : '-00:00'}</span>
          </div>
        </div>
      </div>

      ${transcriptHtml}
      ${notesHtml}
      ${momentsHtml}

      <button
        id="pod-back-current-pill"
        type="button"
        onclick="jumpBackToCurrentTranscriptPara()"
        class="pod-back-current-pill"
        aria-label="Back to current transcript position"
      >
        <span class="pod-mini-wave" aria-hidden="true"><span></span><span></span><span></span></span>
        <span>Back to current</span>
      </button>
    </div>
  `;
}

function initPodcastDetailInteractions() {
  ensurePodcastDocClickListener();
  const ep = getPodcastEpisodeById(activePodcastDetailId);
  if (ep) {
    const isLight = document.documentElement.classList.contains('theme-light');
    extractDominantRgbFromCover(ep.coverUrl, ep.accent || '#0a84ff', (rawRgb) => {
      const boosted = boostCoverRgbForRuler(rawRgb, isLight);
      podcastCurrentCoverRgb = boosted;
      const shell = document.getElementById('art-stage-shell');
      if (shell) shell.style.setProperty('--pod-cover-rgb', boosted);
    });
  }

  if (!podcastScrollListenerBound) {
    podcastScrollListenerBound = true;
    window.addEventListener('scroll', () => {
      if (!activePodcastDetailId || currentView !== 'chapter' || activeBookId !== 'art' || artActiveTab !== 'podcast') return;
      if (Date.now() < podcastIgnoreScrollUntil) return;
      if (podcastTranscriptAutoFollow && podcastActiveParaIdx >= 0) {
        podcastTranscriptAutoFollow = false;
        syncBackToCurrentPill();
      }
    }, { passive: true });
    window.addEventListener('wheel', () => {
      if (!activePodcastDetailId || currentView !== 'chapter' || activeBookId !== 'art' || artActiveTab !== 'podcast') return;
      if (podcastTranscriptAutoFollow && podcastActiveParaIdx >= 0) {
        podcastTranscriptAutoFollow = false;
        syncBackToCurrentPill();
      }
    }, { passive: true });
    window.addEventListener('touchmove', () => {
      if (!activePodcastDetailId || currentView !== 'chapter' || activeBookId !== 'art' || artActiveTab !== 'podcast') return;
      if (podcastTranscriptAutoFollow && podcastActiveParaIdx >= 0) {
        podcastTranscriptAutoFollow = false;
        syncBackToCurrentPill();
      }
    }, { passive: true });
  }

  const audio = document.getElementById('vinyl-audio-engine');
  const cur = (activeAudioKind === 'podcast' && String(activePodcastId) === String(activePodcastDetailId) && audio && Number.isFinite(audio.currentTime))
    ? audio.currentTime
    : getPodcastSavedProgress(activePodcastDetailId).time;
  if (cur > 0) {
    syncPodcastTranscriptHighlight(cur, false);
  }
  syncBackToCurrentPill();
}
