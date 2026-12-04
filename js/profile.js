/* ==========================================================================
   VOLUME R: RUDY'S PROFILE, DYNAMIC CONSTELLATION TAGS & TELEGRAM RELAY
   ========================================================================== */

// Direct Correspondence Modal State
const DM_COOLDOWN_KEY = 'rudy_dm_last_sent_v1';
let isDirectMessageModalOpen = false;
let directMessageOpenedAt = 0;
let lastDirectMessageSentAt = (() => {
  try {
    return Number(localStorage.getItem(DM_COOLDOWN_KEY) || 0) || 0;
  } catch (_e) {
    return 0;
  }
})();

// Admin Settings Modal State (Apple iOS Settings Style)
let isProfileTagEditorOpen = false;
let isAdminSettingsModalOpen = false;
let adminSettingsActiveTab = 'appearance'; // 'appearance' | 'copy'
let profileConfigSaveMsg = '';
let profileConfigSaveTone = 'muted'; // 'muted' | 'ok' | 'err'

const PROFILE_TAG_COLORS = ['#007aff', '#34c759', '#5856d6', '#ff9500'];

/**
 * Computes balanced orbital coordinates in a 440 x 300 constellation viewBox
 * centered strictly at (220, 150) so 1..8 focus tags orbit the avatar cleanly.
 */
function computeProfileConstellationNodes(tags) {
  const cx = 220;
  const cy = 150;
  const count = tags.length;
  if (count === 0) return [];

  // Curated editorial angles for 1-3 tags; balanced elliptical orbit for 4-8 tags
  const presets = {
    1: [{ deg: -90, rx: 140, ry: 108 }],
    2: [
      { deg: -145, rx: 148, ry: 98 },
      { deg: -35, rx: 148, ry: 98 }
    ],
    3: [
      { deg: -142, rx: 148, ry: 108 },
      { deg: -26, rx: 150, ry: 96 },
      { deg: 136, rx: 144, ry: 106 }
    ]
  };

  return tags.map((tag, idx) => {
    let rad;
    let rx = 152;
    let ry = 108;

    if (presets[count] && presets[count][idx]) {
      rad = (presets[count][idx].deg * Math.PI) / 180;
      rx = presets[count][idx].rx;
      ry = presets[count][idx].ry;
    } else {
      const startDeg = -132;
      const deg = startDeg + (360 / count) * idx;
      rad = (deg * Math.PI) / 180;
      // Slightly wider horizontally when crowded
      if (count >= 6) {
        rx = 156;
        ry = 114;
      }
    }

    const x = cx + Math.cos(rad) * rx;
    const y = cy + Math.sin(rad) * ry;
    const clampedX = Math.max(58, Math.min(382, x));
    const clampedY = Math.max(26, Math.min(274, y));

    return {
      ...tag,
      x: Math.round(clampedX * 10) / 10,
      y: Math.round(clampedY * 10) / 10,
      xPct: ((clampedX / 440) * 100).toFixed(2),
      yPct: ((clampedY / 300) * 100).toFixed(2)
    };
  });
}

/**
 * Builds the minimalist Editorial Constellation Profile HTML:
 * - Centered circular portrait strictly aligned and proportioned inside the solid golden ring.
 * - Dynamic glowing Focus graph nodes orbiting the portrait (editable by Admin, synced via R2).
 * - Clean serif identity, Bio statement, Moments preview bar & Send Message popup button.
 */
function buildProfileHtml() {
  const tags = Array.isArray(siteConfig.profileTags) ? siteConfig.profileTags : [];
  const nodes = computeProfileConstellationNodes(tags);

  const raysSvg = nodes.map(n => `
    <line x1="220" y1="150" x2="${n.x}" y2="${n.y}" stroke="url(#graphEdgeGold)" stroke-width="1" />
  `).join('');

  const polygonSvg = nodes.length >= 3
    ? `<polygon points="${nodes.map(n => `${n.x},${n.y}`).join(' ')}" stroke="rgba(228, 212, 167, 0.1)" stroke-width="1" stroke-dasharray="2 5" fill="none" />`
    : (nodes.length === 2
      ? `<line x1="${nodes[0].x}" y1="${nodes[0].y}" x2="${nodes[1].x}" y2="${nodes[1].y}" stroke="rgba(228, 212, 167, 0.1)" stroke-width="1" stroke-dasharray="2 5" />`
      : '');

  const nodesHtml = nodes.map((n, idx) => {
    const safeLabel = escapeHtmlSafely(n.label);
    const delay = (idx * 1.15).toFixed(2);
    const dotColor = n.color || '#e4d4a7';
    const adminClickAttr = isAuthorAuthenticated
      ? `onclick="toggleProfileTagEditor(true)" title="Click to customize Focus Tags"`
      : '';
    return `
      <div
        class="profile-node-anchor"
        style="left: ${n.xPct}%; top: ${n.yPct}%;"
      >
        <div
          ${adminClickAttr}
          class="profile-focus-node inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#e4d4a7]/35 bg-[#121417]/90 backdrop-blur-md ${isAuthorAuthenticated ? 'cursor-pointer hover:border-[#e4d4a7]/70' : ''}"
          style="animation-delay: ${delay}s;"
        >
          <span class="profile-focus-dot w-1.5 h-1.5 rounded-full shrink-0" style="background-color: ${dotColor}; animation-delay: ${(idx * 0.85).toFixed(2)}s;"></span>
          <span class="font-mono-code text-[10px] sm:text-[11px] tracking-wide text-[#f4ecd4] whitespace-nowrap">
            ${safeLabel}
          </span>
        </div>
      </div>
    `;
  }).join('');

  const latestThumbs = (typeof getLatestMomentThumbnails === 'function' && getLatestMomentThumbnails(3).length > 0)
    ? getLatestMomentThumbnails(3)
    : (typeof profileRecentMomentThumbs !== 'undefined' && Array.isArray(profileRecentMomentThumbs) ? profileRecentMomentThumbs.slice(0, 3) : []);
    const thumbsHtml = latestThumbs.length > 0
    ? latestThumbs.map((src, idx) => {
        const label = String(idx + 1).padStart(2, '0');
        return `
          <span class="profile-thumb-frame inline-block transition-transform duration-300 group-hover:scale-105">
            <img
              src="${escapeHtmlSafely(src)}"
              alt="Moment preview ${label}"
              loading="lazy"
              decoding="async"
              onerror="this.onerror=null; this.src=getInlineSvgFallbackDataUri('${label}');"
              class="w-10 h-10 rounded-[7px] object-cover bg-[#1a1c20] block"
            />
          </span>
        `;
      }).join('')
    : `<span class="font-mono-code text-[10px] tracking-wider uppercase text-white/35">OPEN FEED</span>`;

  // Ultra-clean 1-line Apple Glass Admin Pill (keeps Profile one-screen Bento intact)
  const adminCustomizerHtml = isAuthorAuthenticated
    ? `
      <div class="flex justify-center pt-0.5">
        <div class="admin-compact-bar ios-glass-pill">
          <span class="admin-compact-status">
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"></span>
            <span>Admin</span>
          </span>
          <span class="admin-compact-sep" aria-hidden="true"></span>
          <button type="button" onclick="openAdminSettingsModal('appearance')" class="admin-compact-btn is-primary">
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
            <span>Settings</span>
          </button>
          <button type="button" onclick="openVisitorLogsModal()" class="admin-compact-btn">
            <span>Radar</span>
          </button>
          <button type="button" onclick="handleAuthorLogout()" class="admin-compact-btn is-danger">
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    `
    : '';

  const hasOrbitNodes = nodes.length > 0;
  const hasBottomOrbitNodes = nodes.some(n => n.y > 205);
  const identityTopClass = !hasOrbitNodes
    ? 'profile-identity-compact'
    : (hasBottomOrbitNodes ? 'profile-identity-tight' : 'profile-identity-lift');

  return `
    <!-- Minimalist Apple Bento Profile Layout (Fits One Screen on Desktop) -->
    <div class="profile-bento-shell mx-auto space-y-2.5">

      <!-- 1. Compact Constellation Graph: Glowing Focus Nodes Orbiting Rudy's Portrait -->
      <div class="profile-constellation-stage ${hasOrbitNodes ? '' : 'is-compact-hero'} select-none">
        <!-- Fine Orbital Hairlines & Dynamic Graph Edges (Exact 440x300 Coordinate Space) -->
        <svg
          viewBox="0 0 440 300"
          fill="none"
          aria-hidden="true"
          class="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
        >
          <defs>
            <radialGradient id="profileCoreHalo" cx="50%" cy="50%" r="48%">
              <stop offset="0%" stop-color="#0a84ff" stop-opacity="0.16" />
              <stop offset="55%" stop-color="#5ac8fa" stop-opacity="0.06" />
              <stop offset="100%" stop-color="#0c0d0f" stop-opacity="0" />
            </radialGradient>
            <linearGradient id="graphEdgeGold" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#0a84ff" stop-opacity="0.44" />
              <stop offset="100%" stop-color="#5ac8fa" stop-opacity="0.18" />
            </linearGradient>
          </defs>

          <!-- Soft Ambient Halo Behind Center Portrait -->
          <circle cx="220" cy="150" r="122" fill="url(#profileCoreHalo)" />

          <!-- Outer Dashed Celestial Orbit -->
          <circle cx="220" cy="150" r="118" stroke="rgba(142, 142, 147, 0.22)" stroke-width="1" stroke-dasharray="3 5" />

          <!-- Dynamic Connecting Polygon & Primary Constellation Rays -->
          ${polygonSvg}
          ${raysSvg}

          <!-- Inner Subtle Glass Orbit Ring (Concentrically matched to Avatar Core r=64) -->
          <circle cx="220" cy="150" r="64" stroke="rgba(142, 142, 147, 0.34)" stroke-width="1.25" />

          <!-- Decorative Micro-Starlight Points Along Outer Orbit -->
          <circle cx="332" cy="186" r="1.8" fill="#0a84ff" fill-opacity="0.45" />
          <circle cx="278" cy="258" r="1.4" fill="#5ac8fa" fill-opacity="0.5" />
          <circle cx="106" cy="130" r="1.5" fill="#8e8e93" fill-opacity="0.45" />
        </svg>

        <!-- Center Floating Circular Avatar (Click to ascend into Starry Friend List) -->
        <div id="profile-rudy-avatar-core" class="profile-avatar-core z-10">
          <button
            type="button"
            onclick="openFriendsSkyFromProfileLazy(event)"
            title="Enter Rudy's Friend List"
            aria-label="Enter Rudy's Friend List"
            class="profile-avatar-trigger group relative block w-full h-full rounded-full p-[2px] bg-gradient-to-tr from-[#0a84ff]/75 via-[#5ac8fa]/55 to-white/75 shadow-[0_8px_26px_rgba(10,132,255,0.2)] cursor-pointer focus:outline-none"
          >
            <img
              id="profile-rudy-avatar-img"
              src="${escapeHtmlSafely(getRudyAvatarUrl())}"
              alt="Rudy's Avatar"
              decoding="async"
              onerror="this.onerror=null; this.src=getInlineSvgFallbackDataUri('Rudy');"
              class="w-full h-full rounded-full object-cover bg-[#181a17] transition-transform duration-300 group-hover:scale-105"
            />
          </button>
          ${isAuthorAuthenticated ? `
            <button
              type="button"
              onclick="event.stopPropagation(); triggerRudyAvatarUpload();"
              title="Change Rudy's Avatar"
              aria-label="Change Rudy's Avatar"
              class="ios-accent-pill-btn absolute -bottom-1 -right-1 z-30 w-7 h-7 rounded-full flex items-center justify-center shadow-lg transition cursor-pointer"
            >
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                <circle cx="12" cy="13" r="4"></circle>
              </svg>
            </button>
            <input
              id="rudy-avatar-file-input"
              type="file"
              accept="image/*"
              onchange="handleRudyAvatarFileChange(event)"
              class="hidden"
            />
          ` : ''}
        </div>

        <!-- Dynamic Glowing Focus Graph Nodes -->
        ${nodesHtml}
      </div>

      ${adminCustomizerHtml}

      <!-- 2. Compact Editorial Identity & Bio -->
      <div class="text-center space-y-1.5 px-2 ${identityTopClass}">
        <h2 id="profile-rudy-name" class="profile-rudy-title font-serif-editorial text-3xl sm:text-4xl text-[#f3f1ec] tracking-tight inline-block">
          Rudy
        </h2>

        <div class="w-12 h-[1px] mx-auto my-2 bg-gradient-to-r from-transparent via-white/25 to-transparent"></div>

        <p class="max-w-lg mx-auto font-serif-editorial text-[15.5px] sm:text-[16.5px] leading-relaxed text-[#f3f1ec]/85">
          Speaking as a self-learner, if studying never really ends, what’s the real goal of it all? ❤️Honestly, it’s sharing, because that’s the only way we both keep improving.
        </p>
      </div>

      <!-- 3. Apple Bento 2-Column Row (Auto-expands Moments Bento Card when Send Message is OFF) -->
      ${(() => {
        const showDmBtn = !(siteConfig && siteConfig.showSendMessage === false);
        const expandedThumbsHtml = latestThumbs.length > 0
          ? `<div class="profile-thumb-expanded-grid">
              ${latestThumbs.map((src, idx) => {
                const label = String(idx + 1).padStart(2, '0');
                return `
                  <span class="profile-thumb-expanded-frame">
                    <img
                      src="${escapeHtmlSafely(src)}"
                      alt="Moment preview ${label}"
                      loading="lazy"
                      decoding="async"
                      onerror="this.onerror=null; this.src=getInlineSvgFallbackDataUri('${label}');"
                      class="w-full h-full object-cover bg-[#1a1c20] block transition-transform duration-300 group-hover:scale-105"
                    />
                  </span>
                `;
              }).join('')}
            </div>`
          : `<div class="py-5 text-center font-mono-code text-[10px] tracking-wider uppercase text-white/35">OPEN MOMENTS FEED ↗</div>`;

        const leftColumnHtml = showDmBtn
          ? `
            <div class="profile-bento-left">
              <button
                id="profile-moments-card"
                type="button"
                onclick="switchChapterDirectly('moment')"
                class="ios-glass-card flex-1 w-full rounded-2xl border border-white/10 hover:border-[#0a84ff]/45 px-4 py-3.5 flex items-center justify-between gap-3 transition-all duration-300 cursor-pointer group"
              >
                <div class="text-left">
                  <span class="block font-serif-editorial text-lg text-[#f3f1ec] leading-tight">
                    Moments
                  </span>
                  <span class="block font-mono-code text-[9px] tracking-[0.16em] uppercase text-white/40 mt-0.5">
                    RECENT SNAPSHOTS
                  </span>
                </div>

                <div class="flex items-center gap-2">
                  <div class="flex items-center gap-1.5">
                    ${thumbsHtml}
                  </div>
                  <span class="text-base text-white/40 group-hover:text-[#0a84ff] group-hover:translate-x-0.5 transition-all ml-1">›</span>
                </div>
              </button>

              <button
                type="button"
                onclick="openDirectMessageModal()"
                class="ios-primary-btn w-full rounded-xl font-medium text-sm py-3 px-5 flex items-center justify-center gap-2.5 transition cursor-pointer group"
              >
                <svg class="w-4 h-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>
                </svg>
                <span>Send Message</span>
              </button>
            </div>
          `
          : `
            <button
              id="profile-moments-card"
              type="button"
              onclick="switchChapterDirectly('moment')"
              class="ios-glass-card profile-moments-expanded w-full h-full rounded-2xl border border-white/10 hover:border-[#0a84ff]/45 px-4 py-3.5 flex flex-col justify-between gap-3 text-left transition-all duration-300 cursor-pointer group"
            >
              <div class="w-full flex items-center justify-between gap-2">
                <div>
                  <span class="block font-serif-editorial text-lg text-[#f3f1ec] leading-tight">
                    Moments
                  </span>
                  <span class="block font-mono-code text-[9px] tracking-[0.16em] uppercase text-white/40 mt-0.5">
                    RECENT SNAPSHOTS
                  </span>
                </div>
                <span class="text-base text-white/40 group-hover:text-[#0a84ff] group-hover:translate-x-0.5 transition-all">›</span>
              </div>
              ${expandedThumbsHtml}
            </button>
          `;

        return `
          <div class="profile-bento-grid pt-2.5">
            ${leftColumnHtml}
            ${buildProfileActivityHeatmapHtml()}
          </div>
        `;
      })()}

    </div>
  `;
}

/* ========================================================================
   CHAMPAGNE-GOLD ACTIVITY HEATMAP (LAST 16 WEEKS: MOMENTS + NOTES)
   ======================================================================== */
let profileHeatmapSelectedDateKey = '';

function formatHeatmapLocalDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatHeatmapShortDateLabel(dateObj) {
  const month = dateObj.toLocaleString('en-US', { month: 'short' });
  const day = dateObj.getDate();
  return `${month} ${day}`;
}

function collectProfileActivityHeatmapData(totalWeeks = 16) {
  const dayStats = new Map();

  const ensureDay = (dateKey) => {
    let entry = dayStats.get(dateKey);
    if (!entry) {
      entry = { moments: 0, notes: 0, sampleMomentId: '' };
      dayStats.set(dateKey, entry);
    }
    return entry;
  };

  const seenHeatmapMomentIds = new Set();
  const heatmapMomentSources = [];
  if (typeof profileHeatmapMomentsIndex !== 'undefined' && Array.isArray(profileHeatmapMomentsIndex)) {
    for (const item of profileHeatmapMomentsIndex) {
      if (!item || !item.dbId || !item.createdAtTs || seenHeatmapMomentIds.has(String(item.dbId))) continue;
      seenHeatmapMomentIds.add(String(item.dbId));
      heatmapMomentSources.push(item);
    }
  }
  if (typeof getAllMomentsPosts === 'function') {
    for (const post of getAllMomentsPosts()) {
      const pid = post && post.dbId ? String(post.dbId) : '';
      if (pid && seenHeatmapMomentIds.has(pid)) continue;
      if (pid) seenHeatmapMomentIds.add(pid);
      heatmapMomentSources.push(post);
    }
  }
  for (const post of heatmapMomentSources) {
    if (!post || !post.createdAtTs) continue;
    const d = new Date(post.createdAtTs);
    if (Number.isNaN(d.getTime())) continue;
    const key = formatHeatmapLocalDateKey(d);
    const entry = ensureDay(key);
    entry.moments += 1;
    if (!entry.sampleMomentId && post.dbId) {
      entry.sampleMomentId = String(post.dbId);
    }
  }
  if (typeof fetchProfileHeatmapMomentsIndex === 'function' && typeof hasStartedHeatmapIndexFetch !== 'undefined' && !hasStartedHeatmapIndexFetch) {
    fetchProfileHeatmapMomentsIndex();
  }

  let hasRealVault = Boolean(typeof wsHasFetchedCloudVault !== 'undefined' && wsHasFetchedCloudVault);
  if (!hasRealVault) {
    try {
      hasRealVault = Boolean(localStorage.getItem('rudy_obsidian_vault_v2'));
    } catch (_e) {}
  }
  if (hasRealVault && typeof wsLoadVault === 'function') {
    const vault = wsLoadVault();
    const notes = vault && Array.isArray(vault.notes) ? vault.notes : [];
    for (const note of notes) {
      if (!note || !note.updatedAt) continue;
      const d = new Date(note.updatedAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = formatHeatmapLocalDateKey(d);
      const entry = ensureDay(key);
      entry.notes += 1;
    }
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayKey = formatHeatmapLocalDateKey(today);
  const endOfCurrentWeek = new Date(today);
  endOfCurrentWeek.setDate(today.getDate() + (6 - today.getDay()));

  const startDate = new Date(endOfCurrentWeek);
  startDate.setDate(endOfCurrentWeek.getDate() - (totalWeeks * 7 - 1));

  const weeks = [];
  let activeDays = 0;
  let totalUpdates = 0;

  for (let w = 0; w < totalWeeks; w++) {
    const col = [];
    for (let d = 0; d < 7; d++) {
      const cellDate = new Date(startDate);
      cellDate.setDate(startDate.getDate() + w * 7 + d);
      const key = formatHeatmapLocalDateKey(cellDate);
      const isFuture = cellDate.getTime() > today.getTime();
      const stat = !isFuture ? dayStats.get(key) : null;
      const moments = stat ? stat.moments : 0;
      const notes = stat ? stat.notes : 0;
      const total = moments + notes;
      const level = total >= 3 ? 3 : (total === 2 ? 2 : (total === 1 ? 1 : 0));

      if (!isFuture && total > 0) {
        activeDays += 1;
        totalUpdates += total;
      }

      col.push({
        key,
        label: formatHeatmapShortDateLabel(cellDate),
        moments,
        notes,
        total,
        level,
        isFuture,
        isToday: key === todayKey,
        sampleMomentId: stat ? stat.sampleMomentId : ''
      });
    }
    weeks.push(col);
  }

  return { weeks, activeDays, totalUpdates, totalWeeks };
}

function formatHeatmapCellDetailText(label, moments, notes) {
  const parts = [];
  if (moments > 0) parts.push(`${moments} Moment${moments > 1 ? 's' : ''}`);
  if (notes > 0) parts.push(`${notes} Note${notes > 1 ? 's' : ''}`);
  if (parts.length === 0) return `${label} · Quiet day`;
  return `${label} · ${parts.join(', ')}`;
}

function buildProfileActivityHeatmapHtml() {
  const data = collectProfileActivityHeatmapData(16);
  const defaultSummary = data.activeDays > 0
    ? `${data.activeDays} active day${data.activeDays > 1 ? 's' : ''}`
    : '16-week log';

  const colsHtml = data.weeks.map((week) => {
    const cellsHtml = week.map((cell) => {
      if (cell.isFuture) {
        return `<span class="profile-heatmap-cell is-future" aria-hidden="true"></span>`;
      }
      const detail = formatHeatmapCellDetailText(cell.label, cell.moments, cell.notes);
      const isSelected = profileHeatmapSelectedDateKey === cell.key;
      const safeDetail = escapeHtmlSafely(detail);
      const safeMomentId = escapeHtmlSafely(cell.sampleMomentId || '');
      return `
        <button
          type="button"
          data-hm-key="${cell.key}"
          data-hm-detail="${safeDetail}"
          data-hm-moment="${safeMomentId}"
          onmouseenter="previewProfileHeatmapCell(this)"
          onfocus="previewProfileHeatmapCell(this)"
          onclick="handleProfileHeatmapCellClick(this)"
          title="${safeDetail}"
          aria-label="${safeDetail}"
          class="profile-heatmap-cell is-l${cell.level}${cell.isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}${cell.sampleMomentId ? ' is-clickable' : ''}"
        ></button>
      `;
    }).join('');
    return `<div class="profile-heatmap-col">${cellsHtml}</div>`;
  }).join('');

  return `
    <div id="profile-activity-heatmap" class="ios-glass-card profile-heatmap-card w-full h-full rounded-2xl border border-white/10 px-3.5 py-3 flex flex-col justify-between gap-2">
      <div class="flex items-center justify-between gap-2 min-w-0">
        <div class="flex items-center gap-1.5 shrink-0">
          <span class="profile-heatmap-spark" aria-hidden="true">✦</span>
          <span class="font-mono-code text-[10px] tracking-[0.16em] uppercase text-white/55">ACTIVITY</span>
          <span class="font-mono-code text-[9px] text-white/35">16W</span>
        </div>
        <div id="profile-heatmap-readout" data-default="${escapeHtmlSafely(defaultSummary)}" class="profile-heatmap-readout font-mono-code text-[10px] truncate text-right">
          ${escapeHtmlSafely(defaultSummary)}
        </div>
      </div>

      <div
        class="profile-heatmap-grid"
        role="grid"
        aria-label="16-week blog activity heatmap"
        onmouseleave="resetProfileHeatmapReadout()"
      >
        ${colsHtml}
      </div>

      <div class="flex items-center justify-between gap-2 pt-0.5">
        <span class="font-mono-code text-[9px] text-white/35">Moments &amp; Notes</span>
        <div class="flex items-center gap-1" aria-hidden="true">
          <span class="font-mono-code text-[9px] text-white/35 mr-0.5">Less</span>
          <span class="profile-heatmap-legend-dot is-l0"></span>
          <span class="profile-heatmap-legend-dot is-l1"></span>
          <span class="profile-heatmap-legend-dot is-l2"></span>
          <span class="profile-heatmap-legend-dot is-l3"></span>
          <span class="font-mono-code text-[9px] text-white/35 ml-0.5">More</span>
        </div>
      </div>
    </div>
  `;
}

function previewProfileHeatmapCell(btnEl) {
  if (!btnEl) return;
  const readout = document.getElementById('profile-heatmap-readout');
  if (!readout) return;
  const detail = btnEl.getAttribute('data-hm-detail') || '';
  const momentId = btnEl.getAttribute('data-hm-moment') || '';
  if (momentId) {
    readout.innerHTML = `<span>${escapeHtmlSafely(detail)}</span> <button type="button" onclick="openMomentFromHeatmap('${escapeHtmlSafely(momentId)}')" class="profile-heatmap-jump">View ↗</button>`;
  } else {
    readout.textContent = detail;
  }
}

function resetProfileHeatmapReadout() {
  if (profileHeatmapSelectedDateKey) return;
  const readout = document.getElementById('profile-heatmap-readout');
  if (!readout) return;
  readout.textContent = readout.getAttribute('data-default') || '';
}

function handleProfileHeatmapCellClick(btnEl) {
  if (!btnEl) return;
  const key = btnEl.getAttribute('data-hm-key') || '';
  const momentId = btnEl.getAttribute('data-hm-moment') || '';
  const isTouchLike = window.matchMedia && window.matchMedia('(hover: none)').matches;

  if (momentId && (!isTouchLike || profileHeatmapSelectedDateKey === key)) {
    profileHeatmapSelectedDateKey = '';
    openMomentFromHeatmap(momentId);
    return;
  }

  profileHeatmapSelectedDateKey = key;
  document.querySelectorAll('#profile-activity-heatmap .profile-heatmap-cell.is-selected').forEach((el) => {
    el.classList.remove('is-selected');
  });
  btnEl.classList.add('is-selected');
  previewProfileHeatmapCell(btnEl);
}

function openMomentFromHeatmap(momentId) {
  if (!momentId) return;
  if (typeof momentViewMode !== 'undefined') {
    momentViewMode = 'timeline';
  }
  if (typeof switchChapterDirectly === 'function') {
    Promise.resolve(switchChapterDirectly('moment')).then(() => {
      if (typeof pendingDeepLinkMomentId !== 'undefined') {
        pendingDeepLinkMomentId = String(momentId);
      }
      if (typeof focusMomentCardById === 'function') {
        setTimeout(() => focusMomentCardById(momentId), 140);
      }
    });
  }
}

function refreshProfileHeatmapIfVisible() {
  if (typeof currentView === 'undefined' || currentView !== 'chapter' || activeBookId !== 'profile') return;
  if (typeof renderChapterContent === 'function') {
    renderChapterContent('profile');
    setTimeout(() => {
      if (typeof syncButterflyToCloseButton === 'function') syncButterflyToCloseButton(false);
    }, 60);
    return;
  }
  const existing = document.getElementById('profile-activity-heatmap');
  if (existing) existing.outerHTML = buildProfileActivityHeatmapHtml();
}

/* ========================================================================
   ADMIN FOCUS TAGS & BUTTERFLY SPEECH BUBBLE MANAGEMENT (CLOUDFLARE R2)
   ======================================================================== */
function openAdminSettingsModal(tab = 'appearance') {
  if (!isAuthorAuthenticated) return;
  const modal = document.getElementById('admin-settings-modal');
  if (!modal) return;
  if (tab === 'appearance' || tab === 'copy' || tab === 'private') {
    adminSettingsActiveTab = tab;
  }
  const wasOpen = isAdminSettingsModalOpen;
  isAdminSettingsModalOpen = true;
  isProfileTagEditorOpen = true;
  profileConfigSaveMsg = '';
  if (!wasOpen && typeof pushOverlayHistoryMarker === 'function') {
    pushOverlayHistoryMarker('admin-settings');
  }
  if (adminSettingsActiveTab === 'private') {
    loadPrivateSpacesConfigForAdmin();
  }
  renderAdminSettingsModalBody();
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closeAdminSettingsModal(fromPopstate = false) {
  const modal = document.getElementById('admin-settings-modal');
  const wasOpen = isAdminSettingsModalOpen;
  isAdminSettingsModalOpen = false;
  isProfileTagEditorOpen = false;
  if (wasOpen) {
    if (fromPopstate) {
      if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('admin-settings');
    } else if (typeof popOverlayHistoryMarker === 'function') {
      popOverlayHistoryMarker('admin-settings');
    }
  }
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
}

function switchAdminSettingsTab(tab) {
  adminSettingsActiveTab = (tab === 'copy' || tab === 'private') ? tab : 'appearance';
  if (adminSettingsActiveTab === 'private') {
    loadPrivateSpacesConfigForAdmin();
  }
  renderAdminSettingsModalBody();
}

function renderAdminSettingsModalBody() {
  const bodyEl = document.getElementById('admin-settings-body');
  if (!bodyEl || !isAuthorAuthenticated) return;

  const tags = Array.isArray(siteConfig.profileTags) ? siteConfig.profileTags : [];
  const glassPct = sanitizeGlassOpacity(siteConfig && siteConfig.glassOpacity, 68);
  const hasCustomWallpaper = Boolean(siteConfig && siteConfig.backgroundUrl);
  const currentDefaultBook = sanitizeDefaultBookId(siteConfig && siteConfig.defaultBookId, 'profile');
  const isSendMessageEnabled = !(siteConfig && siteConfig.showSendMessage === false);
  const isWinterSnowOn = Boolean(siteConfig && siteConfig.winterSnowEnabled);
  const unifiedBubbleText = typeof siteConfig.butterflyBubbleText === 'string' ? siteConfig.butterflyBubbleText : '';
  const shelfQuoteText = typeof siteConfig.shelfQuoteText === 'string' ? siteConfig.shelfQuoteText : '';
  const midnightQuoteText = typeof siteConfig.midnightQuoteText === 'string' ? siteConfig.midnightQuoteText : '';
  const isMidnightPreviewOn = Boolean(typeof midnightEditionPreview !== 'undefined' && midnightEditionPreview);
  const statusToneClass = profileConfigSaveTone === 'ok'
    ? 'is-ok'
    : (profileConfigSaveTone === 'err' ? 'is-err' : 'is-muted');

  const tabSwitcherHtml = `
    <div class="admin-seg-tabs" role="tablist">
      <button type="button" role="tab" aria-selected="${adminSettingsActiveTab === 'appearance' ? 'true' : 'false'}" onclick="switchAdminSettingsTab('appearance')" class="admin-seg-btn ${adminSettingsActiveTab === 'appearance' ? 'is-active' : ''}">Appearance</button>
      <button type="button" role="tab" aria-selected="${adminSettingsActiveTab === 'copy' ? 'true' : 'false'}" onclick="switchAdminSettingsTab('copy')" class="admin-seg-btn ${adminSettingsActiveTab === 'copy' ? 'is-active' : ''}">Copy &amp; Tags</button>
      <button type="button" role="tab" aria-selected="${adminSettingsActiveTab === 'private' ? 'true' : 'false'}" onclick="switchAdminSettingsTab('private')" class="admin-seg-btn ${adminSettingsActiveTab === 'private' ? 'is-active' : ''}">Private Vaults</button>
    </div>
  `;

  let paneHtml = '';
  if (adminSettingsActiveTab === 'appearance') {
    paneHtml = `
      <div class="admin-quick-grid">
        <button type="button" onclick="triggerRudyAvatarUpload()" class="admin-quick-btn">
          <span class="admin-quick-icon">🖼</span>
          <span>Avatar</span>
        </button>
        <button type="button" onclick="closeAdminSettingsModal(); openFriendsSkyFromProfileLazy();" class="admin-quick-btn">
          <span class="admin-quick-icon">✦</span>
          <span>Friends</span>
        </button>
        <button type="button" onclick="closeAdminSettingsModal(); openVisitorLogsModal();" class="admin-quick-btn">
          <span class="admin-quick-icon">◎</span>
          <span>Visitor Radar</span>
        </button>
      </div>

      <div class="admin-section-block">
        <p class="admin-section-label">Display &amp; Surface</p>
        <div class="admin-group-card">
          <div class="admin-group-row is-column">
            <div class="w-full flex items-center justify-between gap-2">
              <span class="admin-row-title">Glass Opacity</span>
              <span id="profile-glass-pct-badge" class="admin-row-value">${glassPct}%</span>
            </div>
            <input
              id="profile-glass-opacity-slider"
              type="range"
              min="15"
              max="95"
              step="1"
              value="${glassPct}"
              oninput="handleGlassOpacityLivePreview(this.value)"
              onchange="handleSaveGlassOpacity(this.value)"
              class="hairline-slider w-full mt-1"
            />
          </div>

          <div class="admin-group-row">
            <div class="min-w-0">
              <span class="admin-row-title">Background Wallpaper</span>
              <span class="admin-row-sub">${hasCustomWallpaper ? 'Custom lossless wallpaper active' : 'Default minimal backdrop'}</span>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" onclick="triggerSiteWallpaperUpload()" class="admin-pill-btn is-accent">${hasCustomWallpaper ? 'Change' : 'Upload'}</button>
              ${hasCustomWallpaper ? `<button type="button" onclick="handleClearSiteWallpaper()" class="admin-pill-btn is-subtle">Clear</button>` : ''}
              <input id="site-wallpaper-file-input" type="file" accept="image/*" onchange="handleSiteWallpaperFileChange(event)" class="hidden" />
            </div>
          </div>

          <div class="admin-group-row">
            <label for="profile-default-book-select" class="admin-row-title">Default Landing Page</label>
            <select id="profile-default-book-select" onchange="handleSaveDefaultBook(this.value)" class="admin-select">
              <option value="profile" ${currentDefaultBook === 'profile' ? 'selected' : ''}>Profile</option>
              <option value="moment" ${currentDefaultBook === 'moment' ? 'selected' : ''}>Moments</option>
              <option value="art" ${currentDefaultBook === 'art' ? 'selected' : ''}>Art</option>
              <option value="work" ${currentDefaultBook === 'work' ? 'selected' : ''}>Note</option>
              <option value="shelf" ${currentDefaultBook === 'shelf' ? 'selected' : ''}>Bookshelf</option>
            </select>
          </div>


        </div>
      </div>

      <div class="admin-section-block">
        <p class="admin-section-label">Interaction</p>
        <div class="admin-group-card">
          <div class="admin-group-row">
            <div class="min-w-0">
              <span class="admin-row-title">Send Message</span>
              <span class="admin-row-sub">${isSendMessageEnabled ? 'Button visible · incoming notes open' : 'Hidden · Moments auto-expands &amp; endpoint closed'}</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked="${isSendMessageEnabled ? 'true' : 'false'}"
              onclick="handleToggleSendMessage()"
              class="admin-ios-switch ${isSendMessageEnabled ? 'is-on' : ''}"
              aria-label="Toggle Send Message"
            ><span class="admin-ios-switch-thumb"></span></button>
          </div>

          <div class="admin-group-row">
            <div class="min-w-0">
              <span class="admin-row-title">Winter Snow ❄</span>
              <span class="admin-row-sub">${isWinterSnowOn ? 'Snowfall + snow-capped frames &amp; bookshelf active' : 'Seasonal snowfall &amp; frosted edges off'}</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked="${isWinterSnowOn ? 'true' : 'false'}"
              onclick="handleToggleWinterSnow()"
              class="admin-ios-switch ${isWinterSnowOn ? 'is-on' : ''}"
              aria-label="Toggle Winter Snow"
            ><span class="admin-ios-switch-thumb"></span></button>
          </div>
        </div>
      </div>

      <div class="admin-section-block">
        <p class="admin-section-label">Media Maintenance (On-Demand)</p>
        <div class="admin-group-card">
          <div class="admin-group-row">
            <div class="min-w-0">
              <span class="admin-row-title">Backfill Legacy Moments Media</span>
              <span id="legacy-media-opt-status" class="admin-row-sub">${escapeHtmlSafely(legacyOptimizerStatusText || 'Compress large old photos to WebP &amp; capture old video posters')}</span>
            </div>
            <button
              id="legacy-media-opt-btn"
              type="button"
              onclick="handleStartMomentsLegacyOptimizer()"
              ${isLegacyOptimizerRunning ? 'disabled' : ''}
              class="admin-pill-btn is-accent shrink-0"
            >${isLegacyOptimizerRunning ? 'Running...' : 'Auto Fix'}</button>
          </div>
        </div>
      </div>
    `;
  } else if (adminSettingsActiveTab === 'private') {
    const pCfg = privateSpacesAdminConfig || {
      couplePasscode: '',
      partnerDisplayName: 'Her',
      coupleStartDate: '',
      coupleSubtitle: 'Our quiet corner under the stars',
      friendCodes: [],
    };
    const fRowsHtml = (Array.isArray(pCfg.friendCodes) && pCfg.friendCodes.length > 0)
      ? pCfg.friendCodes.map((fc, idx) => `
          <div class="flex items-center gap-2">
            <input
              type="text"
              maxlength="40"
              value="${escapeHtmlSafely(fc.name || '')}"
              onchange="updatePrivateFriendCodeField(${idx}, 'name', this.value)"
              placeholder="Friend name (fixed)"
              class="admin-input w-[38%] min-w-0"
            />
            <input
              type="text"
              maxlength="64"
              value="${escapeHtmlSafely(fc.code || '')}"
              onchange="updatePrivateFriendCodeField(${idx}, 'code', this.value)"
              placeholder="Secret passcode"
              class="admin-input flex-1 min-w-0 font-mono-code"
            />
            <button
              type="button"
              onclick="removePrivateFriendCodeRow(${idx})"
              aria-label="Remove friend code"
              class="admin-icon-clear"
            >✕</button>
          </div>
        `).join('')
      : `<p class="admin-row-sub py-0.5">No friend passcodes yet. Add a friend &amp; passcode below.</p>`;

    paneHtml = `
      <div class="admin-section-block">
        <div class="flex items-center justify-between gap-2">
          <p class="admin-section-label">Couple Space ("Two of Us")</p>
          <button type="button" onclick="adminLaunchPrivateSpaceDirectly('couple')" class="admin-pill-btn is-accent">Enter Space ↗</button>
        </div>
        <div class="admin-group-card">
          <div class="admin-group-row is-column space-y-2">
            <div class="w-full flex items-center justify-between gap-2">
              <span class="admin-row-title">Couple Passcode (⌘K Search)</span>
              <span class="admin-row-sub">Partner co-edits &amp; edits name</span>
            </div>
            <input
              id="admin-couple-passcode-input"
              type="text"
              maxlength="64"
              value="${escapeHtmlSafely(pCfg.couplePasscode || '')}"
              oninput="if (privateSpacesAdminConfig) privateSpacesAdminConfig.couplePasscode = this.value.trim()"
              placeholder="Set unique secret phrase (e.g. #us1314)"
              class="admin-input w-full font-mono-code"
            />
          </div>
          <div class="admin-group-row is-column space-y-2">
            <div class="w-full grid grid-cols-2 gap-2">
              <div>
                <span class="admin-row-sub block mb-1">Partner Initial Name</span>
                <input
                  type="text"
                  maxlength="40"
                  value="${escapeHtmlSafely(pCfg.partnerDisplayName || 'Her')}"
                  oninput="if (privateSpacesAdminConfig) privateSpacesAdminConfig.partnerDisplayName = this.value"
                  class="admin-input w-full"
                />
              </div>
              <div>
                <span class="admin-row-sub block mb-1">Anniversary Date</span>
                <input
                  type="date"
                  value="${escapeHtmlSafely(pCfg.coupleStartDate || '')}"
                  oninput="if (privateSpacesAdminConfig) privateSpacesAdminConfig.coupleStartDate = this.value"
                  class="admin-input w-full"
                />
              </div>
            </div>
            <div class="w-full">
              <span class="admin-row-sub block mb-1">Romantic Subtitle</span>
              <input
                type="text"
                maxlength="140"
                value="${escapeHtmlSafely(pCfg.coupleSubtitle || '')}"
                oninput="if (privateSpacesAdminConfig) privateSpacesAdminConfig.coupleSubtitle = this.value"
                placeholder="Our quiet corner under the stars"
                class="admin-input w-full"
              />
            </div>
          </div>
        </div>
      </div>

      <div class="admin-section-block">
        <div class="flex items-center justify-between gap-2">
          <p class="admin-section-label">Friends Circle Passcodes (Locked Name · 100/day)</p>
          <button type="button" onclick="adminLaunchPrivateSpaceDirectly('friends')" class="admin-pill-btn is-subtle">Enter Space ↗</button>
        </div>
        <div class="admin-group-card">
          <div class="admin-group-row is-column space-y-2">
            <div class="w-full space-y-2">${fRowsHtml}</div>
            <form onsubmit="addPrivateFriendCodeRow(event)" class="w-full flex items-center gap-2 pt-1">
              <input id="new-pf-name" type="text" maxlength="40" placeholder="Friend name..." class="admin-input w-[38%] min-w-0" />
              <input id="new-pf-code" type="text" maxlength="64" placeholder="Unique passcode..." class="admin-input flex-1 min-w-0 font-mono-code" />
              <button type="submit" class="admin-pill-btn is-accent">Add</button>
            </form>
            <div class="w-full flex items-center justify-between gap-2 pt-1.5 border-t border-white/10">
              <span class="admin-row-sub">${isLoadingPrivateAdminCfg ? 'Loading from R2...' : 'Tip: unique codes avoid colliding with normal search results'}</span>
              <button type="button" onclick="savePrivateSpacesAdminConfig()" class="admin-pill-btn is-primary shrink-0">Save Passcodes</button>
            </div>
          </div>
        </div>
      </div>
    `;
  } else {
    const tagEditorRows = tags.length > 0
      ? tags.map((t, idx) => `
          <div class="flex items-center gap-2">
            <button
              type="button"
              onclick="cycleProfileTagColor('${t.id}')"
              title="Switch glow dot color"
              class="w-6 h-6 rounded-full border border-white/15 bg-black/25 flex items-center justify-center shrink-0 cursor-pointer hover:border-[#0a84ff]/70 transition"
            >
              <span class="w-2.5 h-2.5 rounded-full" style="background-color: ${t.color || '#007aff'};"></span>
            </button>
            <input
              id="profile-tag-input-${idx}"
              type="text"
              maxlength="32"
              value="${escapeHtmlSafely(t.label)}"
              onchange="updateProfileTagLabel('${t.id}', this.value)"
              onkeydown="if (event.key === 'Enter') { event.preventDefault(); this.blur(); }"
              class="admin-input flex-1 min-w-0"
            />
            <button
              type="button"
              onclick="deleteProfileTag('${t.id}')"
              title="Remove tag"
              aria-label="Remove ${escapeHtmlSafely(t.label)}"
              class="admin-icon-clear"
            >✕</button>
          </div>
        `).join('')
      : `<p class="admin-row-sub py-0.5">No orbit tags yet.</p>`;

    paneHtml = `
      <div class="admin-section-block">
        <p class="admin-section-label">Site Copy</p>
        <div class="admin-group-card">
          <div class="admin-group-row is-column">
            <div class="w-full flex items-center justify-between gap-2">
              <label for="profile-butterfly-bubble-input" class="admin-row-title">Butterfly Bubble</label>
              <span class="admin-row-sub">Unified across all pages</span>
            </div>
            <form onsubmit="handleProfileButterflyBubbleSubmit(event)" class="w-full flex items-center gap-2 mt-1.5">
              <input
                id="profile-butterfly-bubble-input"
                type="text"
                maxlength="80"
                value="${escapeHtmlSafely(unifiedBubbleText)}"
                placeholder="Leave blank to hide"
                class="admin-input flex-1 min-w-0"
              />
              <button type="submit" class="admin-pill-btn is-primary">Save</button>
              ${unifiedBubbleText ? `<button type="button" onclick="handleClearNavButterflyBubble()" title="Hide bubble" class="admin-icon-clear">✕</button>` : ''}
            </form>
          </div>

          <div class="admin-group-row is-column">
            <div class="w-full flex items-center justify-between gap-2">
              <label for="profile-shelf-quote-input" class="admin-row-title">Bookshelf Quote</label>
              <span class="admin-row-sub">Shown below the 3D shelf</span>
            </div>
            <form onsubmit="handleProfileShelfQuoteSubmit(event)" class="w-full flex items-center gap-2 mt-1.5">
              <input
                id="profile-shelf-quote-input"
                type="text"
                maxlength="140"
                value="${escapeHtmlSafely(shelfQuoteText)}"
                placeholder="Leave blank to hide"
                class="admin-input flex-1 min-w-0"
              />
              <button type="submit" class="admin-pill-btn is-primary">Save</button>
              ${shelfQuoteText ? `<button type="button" onclick="handleClearShelfQuote()" title="Hide quote" class="admin-icon-clear">✕</button>` : ''}
            </form>
          </div>

          <div class="admin-group-row is-column">
            <div class="w-full flex items-center justify-between gap-2">
              <label for="profile-midnight-quote-input" class="admin-row-title">☾ Midnight Quote</label>
              <button type="button" onclick="toggleMidnightEditionPreview()" class="admin-pill-btn ${isMidnightPreviewOn ? 'is-accent' : 'is-subtle'}">${isMidnightPreviewOn ? '☾ Previewing' : 'Preview 23:00–04:00'}</button>
            </div>
            <form onsubmit="handleProfileMidnightQuoteSubmit(event)" class="w-full flex items-center gap-2 mt-1.5">
              <input
                id="profile-midnight-quote-input"
                type="text"
                maxlength="140"
                value="${escapeHtmlSafely(midnightQuoteText)}"
                placeholder="Shown only between 23:00–04:00 (blank = normal quote)"
                class="admin-input flex-1 min-w-0"
              />
              <button type="submit" class="admin-pill-btn is-primary">Save</button>
              ${midnightQuoteText ? `<button type="button" onclick="handleClearMidnightQuote()" title="Clear midnight quote" class="admin-icon-clear">✕</button>` : ''}
            </form>
          </div>
        </div>
      </div>

      <div class="admin-section-block">
        <div class="flex items-center justify-between">
          <p class="admin-section-label">Orbit Focus Tags (${tags.length}/8)</p>
          <span class="admin-row-sub">Press Enter to save</span>
        </div>
        <div class="admin-group-card">
          <div class="admin-group-row is-column space-y-2">
            <div class="w-full space-y-2">
              ${tagEditorRows}
            </div>
            ${tags.length < 8 ? `
              <form onsubmit="handleAddProfileTag(event)" class="w-full flex items-center gap-2 pt-1">
                <input
                  id="new-profile-tag-input"
                  type="text"
                  maxlength="32"
                  placeholder="Add tag (e.g. English, Math)..."
                  class="admin-input flex-1 min-w-0"
                />
                <button type="submit" class="admin-pill-btn is-accent">Add</button>
              </form>
            ` : ''}
          </div>
        </div>
      </div>

    `;
  }

  bodyEl.innerHTML = `
    ${tabSwitcherHtml}
    <div class="space-y-4">
      ${paneHtml}
    </div>
    ${profileConfigSaveMsg ? `<p class="admin-save-toast ${statusToneClass}">${escapeHtmlSafely(profileConfigSaveMsg)}</p>` : ''}
  `;
}

function toggleProfileTagEditor(forceOpen) {
  if (!isAuthorAuthenticated) return;
  if (forceOpen === false) {
    closeAdminSettingsModal();
    return;
  }
  openAdminSettingsModal('copy');
}

async function persistProfileConfigChange(updates, successLabel) {
  if (!isAuthorAuthenticated) return;
  profileConfigSaveMsg = 'Saving to Cloudflare R2...';
  profileConfigSaveTone = 'muted';
  if (isAdminSettingsModalOpen) renderAdminSettingsModalBody();

  const res = await saveSiteConfigToR2(updates);
  if (res.ok) {
    profileConfigSaveMsg = `✓ ${successLabel}`;
    profileConfigSaveTone = 'ok';
  } else {
    profileConfigSaveMsg = `Saved locally (${res.error || 'deploy worker.js to sync'})`;
    profileConfigSaveTone = 'err';
  }

  if (isAdminSettingsModalOpen) renderAdminSettingsModalBody();
  if (currentView === 'chapter' && activeBookId === 'profile') {
    renderChapterContent('profile');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
}

async function handleAddProfileTag(event) {
  event.preventDefault();
  if (!isAuthorAuthenticated) return;
  const input = document.getElementById('new-profile-tag-input');
  const label = input ? input.value.trim().slice(0, 32) : '';
  if (!label) return;

  const currentTags = Array.isArray(siteConfig.profileTags) ? [...siteConfig.profileTags] : [];
  if (currentTags.length >= 8) return;

  const nextColor = PROFILE_TAG_COLORS[currentTags.length % PROFILE_TAG_COLORS.length];
  currentTags.push({
    id: `tag-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    label,
    color: nextColor
  });

  await persistProfileConfigChange({ profileTags: currentTags }, `Added "${label}"`);
}

async function updateProfileTagLabel(tagId, rawLabel) {
  if (!isAuthorAuthenticated) return;
  const cleanLabel = String(rawLabel || '').trim().slice(0, 32);
  const currentTags = Array.isArray(siteConfig.profileTags) ? [...siteConfig.profileTags] : [];
  const target = currentTags.find(t => t.id === tagId);
  if (!target) return;

  if (!cleanLabel) {
    await deleteProfileTag(tagId);
    return;
  }
  if (cleanLabel === target.label) return;

  const updated = currentTags.map(t => (t.id === tagId ? { ...t, label: cleanLabel } : t));
  await persistProfileConfigChange({ profileTags: updated }, 'Tag updated');
}

async function cycleProfileTagColor(tagId) {
  if (!isAuthorAuthenticated) return;
  const currentTags = Array.isArray(siteConfig.profileTags) ? [...siteConfig.profileTags] : [];
  const updated = currentTags.map(t => {
    if (t.id !== tagId) return t;
    const idx = PROFILE_TAG_COLORS.indexOf(t.color || '#e4d4a7');
    const nextColor = PROFILE_TAG_COLORS[(idx + 1) % PROFILE_TAG_COLORS.length];
    return { ...t, color: nextColor };
  });
  await persistProfileConfigChange({ profileTags: updated }, 'Tag color updated');
}

async function deleteProfileTag(tagId) {
  if (!isAuthorAuthenticated) return;
  const currentTags = Array.isArray(siteConfig.profileTags) ? [...siteConfig.profileTags] : [];
  const updated = currentTags.filter(t => t.id !== tagId);
  await persistProfileConfigChange({ profileTags: updated }, 'Tag removed');
}

async function handleProfileButterflyBubbleSubmit(event) {
  event.preventDefault();
  if (!isAuthorAuthenticated) return;
  const input = document.getElementById('profile-butterfly-bubble-input');
  const nextText = input ? input.value.trim().slice(0, 80) : '';
  await persistProfileConfigChange(
    { butterflyBubbleText: nextText },
    nextText ? 'Profile Moments bubble updated' : 'Profile Moments bubble removed'
  );
}

async function handleClearNavButterflyBubble() {
  if (!isAuthorAuthenticated) return;
  await persistProfileConfigChange(
    { butterflyBubbleText: '' },
    'Profile Moments bubble removed'
  );
}

async function handleProfileChapterBubbleSubmit(event) {
  event.preventDefault();
  if (!isAuthorAuthenticated) return;
  const input = document.getElementById('profile-chapter-bubble-input');
  const nextText = input ? input.value.trim().slice(0, 80) : '';
  await persistProfileConfigChange(
    { chapterButterflyBubbleText: nextText },
    nextText ? 'Chapter corner bubble updated' : 'Chapter corner bubble removed'
  );
}

async function handleClearChapterBubble() {
  if (!isAuthorAuthenticated) return;
  await persistProfileConfigChange(
    { chapterButterflyBubbleText: '' },
    'Chapter corner bubble removed'
  );
}

async function handleProfileBackTopBubbleSubmit(event) {
  event.preventDefault();
  if (!isAuthorAuthenticated) return;
  const input = document.getElementById('profile-backtop-bubble-input');
  const nextText = input ? input.value.trim().slice(0, 80) : '';
  await persistProfileConfigChange(
    { backToTopBubbleText: nextText },
    nextText ? 'Back-to-Top bubble updated' : 'Back-to-Top bubble removed'
  );
}

async function handleClearBackTopBubble() {
  if (!isAuthorAuthenticated) return;
  await persistProfileConfigChange(
    { backToTopBubbleText: '' },
    'Back-to-Top bubble removed'
  );
}

async function handleProfileShelfQuoteSubmit(event) {
  event.preventDefault();
  if (!isAuthorAuthenticated) return;
  const input = document.getElementById('profile-shelf-quote-input');
  const nextText = input ? input.value.trim().slice(0, 140) : '';
  await persistProfileConfigChange(
    { shelfQuoteText: nextText },
    nextText ? 'Bookshelf quote updated' : 'Bookshelf quote removed'
  );
}

async function handleClearShelfQuote() {
  if (!isAuthorAuthenticated) return;
  await persistProfileConfigChange(
    { shelfQuoteText: '' },
    'Bookshelf quote removed'
  );
}

async function handleProfileMidnightQuoteSubmit(event) {
  event.preventDefault();
  if (!isAuthorAuthenticated) return;
  const input = document.getElementById('profile-midnight-quote-input');
  const nextText = input ? input.value.trim().slice(0, 140) : '';
  await persistProfileConfigChange(
    { midnightQuoteText: nextText },
    nextText ? 'Midnight quote updated' : 'Midnight quote cleared'
  );
}

async function handleClearMidnightQuote() {
  if (!isAuthorAuthenticated) return;
  await persistProfileConfigChange(
    { midnightQuoteText: '' },
    'Midnight quote cleared'
  );
}

function triggerRudyAvatarUpload() {
  if (!isAuthorAuthenticated) return;
  const input = document.getElementById('rudy-avatar-file-input');
  if (input) input.click();
}

async function handleRudyAvatarFileChange(event) {
  if (!isAuthorAuthenticated) return;
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;

  profileConfigSaveMsg = 'Compressing & uploading avatar to Cloudflare R2...';
  profileConfigSaveTone = 'muted';
  if (isAdminSettingsModalOpen) renderAdminSettingsModalBody();

  try {
    const prevKey = (siteConfig && siteConfig.avatarKey) ? siteConfig.avatarKey : '';
    const optimized = await compressAvatarImageForSpeed(file, 512);
    const uploaded = await uploadSingleFileToR2(optimized);
    const res = await saveSiteConfigToR2({
      avatarUrl: uploaded.url,
      avatarKey: uploaded.key || ''
    });

    if (res.ok) {
      // Clean up old R2 avatar object if replaced
      if (prevKey && prevKey !== uploaded.key) {
        const client = ensureSupabaseClient();
        if (client) {
          const { data: sData } = await client.auth.getSession();
          const token = sData && sData.session ? sData.session.access_token : '';
          fetch(`${R2_UPLOAD_ENDPOINT}/r2-file?key=${encodeURIComponent(prevKey)}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
          }).catch(() => {});
        }
      }
      profileConfigSaveMsg = '✓ Avatar updated and synced to Cloudflare R2';
      profileConfigSaveTone = 'ok';
    } else {
      profileConfigSaveMsg = `Avatar uploaded, config sync error: ${res.error || 'retry'}`;
      profileConfigSaveTone = 'err';
    }
  } catch (err) {
    profileConfigSaveMsg = `Avatar upload failed: ${err.message || 'please retry'}`;
    profileConfigSaveTone = 'err';
  }

  if (currentView === 'chapter' && activeBookId === 'profile') {
    renderChapterContent('profile');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
  if (typeof isFriendsSkyOpen !== 'undefined' && isFriendsSkyOpen && typeof renderFriendsSkyStage === 'function') {
    renderFriendsSkyStage(false);
  }
}

function handleGlassOpacityLivePreview(rawVal) {
  const pct = sanitizeGlassOpacity(rawVal, 68);
  const badge = document.getElementById('profile-glass-pct-badge');
  if (badge) badge.textContent = `${pct}%`;
  applySiteAppearanceFromConfig(pct);
}

async function handleSaveGlassOpacity(rawVal) {
  if (!isAuthorAuthenticated) return;
  const pct = sanitizeGlassOpacity(rawVal, 68);
  applySiteAppearanceFromConfig(pct);
  await persistProfileConfigChange({ glassOpacity: pct }, `Glass opacity saved (${pct}%)`);
}

function triggerSiteWallpaperUpload() {
  if (!isAuthorAuthenticated) return;
  const input = document.getElementById('site-wallpaper-file-input');
  if (input) input.click();
}

async function handleSiteWallpaperFileChange(event) {
  if (!isAuthorAuthenticated) return;
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;

  profileConfigSaveMsg = 'Uploading original wallpaper to Cloudflare R2...';
  profileConfigSaveTone = 'muted';
  if (isAdminSettingsModalOpen) renderAdminSettingsModalBody();

  try {
    const prevKey = (siteConfig && siteConfig.backgroundKey) ? siteConfig.backgroundKey : '';
    const uploaded = await uploadSingleFileToR2(file);
    const res = await saveSiteConfigToR2({
      backgroundUrl: uploaded.url,
      backgroundKey: uploaded.key || ''
    });

    if (res.ok) {
      if (prevKey && prevKey !== uploaded.key) {
        const client = ensureSupabaseClient();
        if (client) {
          const { data: sData } = await client.auth.getSession();
          const token = sData && sData.session ? sData.session.access_token : '';
          fetch(`${R2_UPLOAD_ENDPOINT}/r2-file?key=${encodeURIComponent(prevKey)}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
          }).catch(() => {});
        }
      }
      profileConfigSaveMsg = '✓ Site wallpaper updated & synced';
      profileConfigSaveTone = 'ok';
    } else {
      profileConfigSaveMsg = `Wallpaper uploaded, sync error: ${res.error || 'retry'}`;
      profileConfigSaveTone = 'err';
    }
  } catch (err) {
    profileConfigSaveMsg = `Wallpaper upload failed: ${err.message || 'please retry'}`;
    profileConfigSaveTone = 'err';
  }

  if (isAdminSettingsModalOpen) renderAdminSettingsModalBody();
  if (currentView === 'chapter' && activeBookId === 'profile') {
    renderChapterContent('profile');
    setTimeout(() => syncButterflyToCloseButton(false), 60);
  }
}

async function handleClearSiteWallpaper() {
  if (!isAuthorAuthenticated) return;
  const prevKey = (siteConfig && siteConfig.backgroundKey) ? siteConfig.backgroundKey : '';
  await persistProfileConfigChange({ backgroundUrl: '', backgroundKey: '' }, 'Wallpaper cleared');
  if (prevKey) {
    const client = ensureSupabaseClient();
    if (client) {
      const { data: sData } = await client.auth.getSession();
      const token = sData && sData.session ? sData.session.access_token : '';
      fetch(`${R2_UPLOAD_ENDPOINT}/r2-file?key=${encodeURIComponent(prevKey)}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      }).catch(() => {});
    }
  }
}

async function handleSaveDefaultBook(bookId) {
  if (!isAuthorAuthenticated) return;
  const clean = sanitizeDefaultBookId(bookId, 'profile');
  const labelMap = {
    profile: 'Profile',
    moment: 'Moments',
    art: 'Art',
    work: 'Note',
    shelf: 'Bookshelf (Closed)'
  };
  await persistProfileConfigChange(
    { defaultBookId: clean },
    `Auto-open set to ${labelMap[clean] || clean}`
  );
}

async function handleToggleSendMessage() {
  if (!isAuthorAuthenticated) return;
  const nextVal = Boolean(siteConfig && siteConfig.showSendMessage === false);
  if (!nextVal) {
    closeDirectMessageModal();
  }
  await persistProfileConfigChange(
    { showSendMessage: nextVal },
    nextVal ? 'Send Message enabled' : 'Send Message hidden & closed'
  );
}



/* ========================================================================
   PROFILE DIRECT CORRESPONDENCE DIALOG (POPUP, MINIMIZE & CLOSE)
   ======================================================================== */
function openDirectMessageModal() {
  if (siteConfig && siteConfig.showSendMessage === false) return;
  const modal = document.getElementById('direct-message-modal');
  const panel = document.getElementById('direct-message-panel');
  const miniPill = document.getElementById('direct-minimized-pill');
  if (!modal || !panel) return;

  const wasOpen = isDirectMessageModalOpen;
  isDirectMessageModalOpen = true;
  if (!wasOpen && typeof pushOverlayHistoryMarker === 'function') {
    pushOverlayHistoryMarker('direct-message');
  }
  directMessageOpenedAt = Date.now();
  if (miniPill) miniPill.classList.add('hidden');
  modal.classList.remove('hidden');

  requestAnimationFrame(() => {
    modal.classList.remove('opacity-0');
    panel.classList.remove('translate-y-10', 'opacity-0');
  });

  setTimeout(() => {
    const msgInput = document.getElementById('dm-message-body');
    if (msgInput) msgInput.focus();
  }, 120);
}

function minimizeDirectMessageModal(fromPopstate = false) {
  const modal = document.getElementById('direct-message-modal');
  const panel = document.getElementById('direct-message-panel');
  const miniPill = document.getElementById('direct-minimized-pill');
  if (!modal || !panel) return;

  const wasOpen = isDirectMessageModalOpen;
  isDirectMessageModalOpen = false;
  if (wasOpen) {
    if (fromPopstate) {
      if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('direct-message');
    } else if (typeof popOverlayHistoryMarker === 'function') {
      popOverlayHistoryMarker('direct-message');
    }
  }
  modal.classList.add('opacity-0');
  panel.classList.add('translate-y-10', 'opacity-0');

  setTimeout(() => {
    if (!isDirectMessageModalOpen) {
      modal.classList.add('hidden');
      if (miniPill) miniPill.classList.remove('hidden');
    }
  }, 260);
}

function closeDirectMessageModal(fromPopstate = false) {
  const modal = document.getElementById('direct-message-modal');
  const panel = document.getElementById('direct-message-panel');
  const miniPill = document.getElementById('direct-minimized-pill');
  const statusEl = document.getElementById('dm-message-status');

  const wasOpen = isDirectMessageModalOpen;
  isDirectMessageModalOpen = false;
  if (wasOpen) {
    if (fromPopstate) {
      if (typeof discardOverlayHistoryMarker === 'function') discardOverlayHistoryMarker('direct-message');
    } else if (typeof popOverlayHistoryMarker === 'function') {
      popOverlayHistoryMarker('direct-message');
    }
  }
  if (miniPill) miniPill.classList.add('hidden');
  if (statusEl) statusEl.textContent = '';

  if (modal && panel) {
    modal.classList.add('opacity-0');
    panel.classList.add('translate-y-10', 'opacity-0');
    setTimeout(() => {
      if (!isDirectMessageModalOpen) modal.classList.add('hidden');
    }, 260);
  }
}

async function handleDirectMessageSubmit(event) {
  event.preventDefault();

  const nameEl = document.getElementById('dm-sender-name');
  const contactEl = document.getElementById('dm-sender-contact');
  const bodyEl = document.getElementById('dm-message-body');
  const statusEl = document.getElementById('dm-message-status');
  const btn = document.getElementById('btn-send-dm-message');
  if (!bodyEl || !statusEl || !btn) return;

  const message = bodyEl.value.trim();
  const name = nameEl ? nameEl.value.trim() : '';
  const contact = contactEl ? contactEl.value.trim() : '';

  if (!message) {
    statusEl.textContent = 'Please write a short note first.';
    statusEl.className = 'font-mono-code text-[11px] min-h-[16px] text-amber-300';
    return;
  }

  const hpEl = document.getElementById('dm-website-hp');
  const hpVal = hpEl ? hpEl.value.trim() : '';

  const nowMs = Date.now();
  if (nowMs - lastDirectMessageSentAt < 12000) {
    statusEl.textContent = 'Please wait a few seconds before sending another note.';
    statusEl.className = 'font-mono-code text-[11px] min-h-[16px] text-amber-300';
    return;
  }

  btn.disabled = true;
  btn.textContent = 'SENDING...';
  statusEl.textContent = 'Sending your note to Rudy...';
  statusEl.className = 'font-mono-code text-[11px] min-h-[16px] text-[#e4d4a7]';

  try {
    const relayPath = ['/', 'tele', 'gram-message'].join('');
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}${relayPath}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        contact,
        message,
        website: hpVal,
        clientTs: directMessageOpenedAt || (nowMs - 3000)
      })
    });
    const json = await res.json().catch(() => ({}));

    if (!res.ok || !json.ok) {
      throw new Error('Delivery unavailable');
    }

    lastDirectMessageSentAt = Date.now();
    try { localStorage.setItem(DM_COOLDOWN_KEY, String(lastDirectMessageSentAt)); } catch (_e) {}
    bodyEl.value = '';
    statusEl.textContent = '✓ Delivered to Rudy — thank you for writing!';
    statusEl.className = 'font-mono-code text-[11px] min-h-[16px] text-emerald-400';

    setTimeout(() => {
      if (isDirectMessageModalOpen) {
        closeDirectMessageModal();
      }
    }, 2200);
  } catch (_err) {
    statusEl.textContent = 'Could not send note right now. Please try again shortly.';
    statusEl.className = 'font-mono-code text-[11px] min-h-[16px] text-rose-400';
  } finally {
    btn.disabled = false;
    btn.textContent = 'SEND NOTE ↵';
  }
}

/* ========================================================================
   WINTER SNOW TOGGLE, LEGACY MEDIA BACKFILL TRIGGER & PRIVATE VAULT ADMIN
   ======================================================================== */
let isLegacyOptimizerRunning = false;
let legacyOptimizerStatusText = '';
let privateSpacesAdminConfig = null;
let isLoadingPrivateAdminCfg = false;

async function handleToggleWinterSnow() {
  if (!isAuthorAuthenticated) return;
  const nextVal = !(siteConfig && siteConfig.winterSnowEnabled);
  await persistProfileConfigChange(
    { winterSnowEnabled: nextVal },
    nextVal ? 'Winter Snow ON' : 'Winter Snow OFF'
  );
}

async function handleStartMomentsLegacyOptimizer() {
  if (!isAuthorAuthenticated || isLegacyOptimizerRunning) return;
  isLegacyOptimizerRunning = true;
  legacyOptimizerStatusText = 'Loading Moments optimizer module...';
  if (isAdminSettingsModalOpen) renderAdminSettingsModalBody();

  try {
    if (typeof loadFeatureModule === 'function') {
      await loadFeatureModule('moment');
    }
    if (typeof runMomentsLegacyMediaBackfill !== 'function') {
      throw new Error('Optimizer unavailable');
    }
    await runMomentsLegacyMediaBackfill((msg) => {
      legacyOptimizerStatusText = msg;
      const el = document.getElementById('legacy-media-opt-status');
      if (el) el.textContent = msg;
    });
  } catch (err) {
    legacyOptimizerStatusText = `Stopped: ${err && err.message ? err.message : 'Error'}`;
    const el = document.getElementById('legacy-media-opt-status');
    if (el) el.textContent = legacyOptimizerStatusText;
  } finally {
    isLegacyOptimizerRunning = false;
    if (isAdminSettingsModalOpen) renderAdminSettingsModalBody();
  }
}

async function loadPrivateSpacesConfigForAdmin() {
  if (!isAuthorAuthenticated || isLoadingPrivateAdminCfg) return;
  isLoadingPrivateAdminCfg = true;
  try {
    const client = ensureSupabaseClient();
    const { data: sData } = await client.auth.getSession();
    const token = sData && sData.session ? sData.session.access_token : '';
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/private-spaces-config`, {
      headers: { 'Authorization': `Bearer ${token}` },
      cache: 'no-store'
    });
    if (res.ok) {
      privateSpacesAdminConfig = await res.json();
    }
  } catch (_e) {} finally {
    isLoadingPrivateAdminCfg = false;
    if (isAdminSettingsModalOpen && adminSettingsActiveTab === 'private') {
      renderAdminSettingsModalBody();
    }
  }
}

function updatePrivateFriendCodeField(idx, field, val) {
  if (!privateSpacesAdminConfig || !Array.isArray(privateSpacesAdminConfig.friendCodes)) return;
  const item = privateSpacesAdminConfig.friendCodes[idx];
  if (!item) return;
  item[field] = String(val || '').trim();
}

function removePrivateFriendCodeRow(idx) {
  if (!privateSpacesAdminConfig || !Array.isArray(privateSpacesAdminConfig.friendCodes)) return;
  privateSpacesAdminConfig.friendCodes.splice(idx, 1);
  renderAdminSettingsModalBody();
}

function addPrivateFriendCodeRow(event) {
  event.preventDefault();
  if (!privateSpacesAdminConfig) {
    privateSpacesAdminConfig = { couplePasscode: '', partnerDisplayName: 'Her', coupleStartDate: '', coupleSubtitle: '', friendCodes: [] };
  }
  const nameEl = document.getElementById('new-pf-name');
  const codeEl = document.getElementById('new-pf-code');
  const name = nameEl ? nameEl.value.trim().slice(0, 40) : '';
  const code = codeEl ? codeEl.value.trim().slice(0, 64) : '';
  if (!name || !code) return;
  if (!Array.isArray(privateSpacesAdminConfig.friendCodes)) privateSpacesAdminConfig.friendCodes = [];
  privateSpacesAdminConfig.friendCodes.push({
    id: `fc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    name,
    code
  });
  if (nameEl) nameEl.value = '';
  if (codeEl) codeEl.value = '';
  renderAdminSettingsModalBody();
}

async function savePrivateSpacesAdminConfig() {
  if (!isAuthorAuthenticated || !privateSpacesAdminConfig) return;
  profileConfigSaveMsg = 'Saving private passcodes...';
  profileConfigSaveTone = 'muted';
  renderAdminSettingsModalBody();
  try {
    const client = ensureSupabaseClient();
    const { data: sData } = await client.auth.getSession();
    const token = sData && sData.session ? sData.session.access_token : '';
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/private-spaces-config`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(privateSpacesAdminConfig)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) throw new Error(json.error || 'Save failed');
    privateSpacesAdminConfig = json.config;
    profileConfigSaveMsg = '✓ Private passcodes saved safely';
    profileConfigSaveTone = 'ok';
  } catch (err) {
    profileConfigSaveMsg = `Save failed: ${err.message || 'Check Worker'}`;
    profileConfigSaveTone = 'err';
  }
  renderAdminSettingsModalBody();
}

async function adminLaunchPrivateSpaceDirectly(targetSpace) {
  if (!isAuthorAuthenticated) return;
  try {
    const client = ensureSupabaseClient();
    const { data: sData } = await client.auth.getSession();
    const token = sData && sData.session ? sData.session.access_token : '';
    const res = await fetch(`${R2_UPLOAD_ENDPOINT}/private-unlock`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ targetSpace })
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.unlocked) throw new Error('Unlock failed');
    closeAdminSettingsModal();
    await loadPrivateSpaceBundle();
    openPrivateSpacePortal(json);
  } catch (err) {
    profileConfigSaveMsg = `Open failed: ${err.message || 'Deploy worker.js'}`;
    profileConfigSaveTone = 'err';
    renderAdminSettingsModalBody();
  }
}
