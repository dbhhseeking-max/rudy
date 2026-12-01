/* ==========================================================================
   CABIN UI, DATA FETCHING & PARENT BRIDGE (cabin/ui.js)
   ========================================================================== */
window.CabinUI = (() => {
  const API_BASE = 'https://upload.studyenglishwith.me';
  const AVATAR_KEY = 'rudy_cabin_visitor_v3';

  const NOTE_TINTS = [
    'rgba(255,216,120,0.22)', 'rgba(142,202,230,0.22)',
    'rgba(255,181,167,0.22)', 'rgba(168,218,220,0.22)', 'rgba(205,180,219,0.22)'
  ];

  const DEFAULT_WALL_NOTES = [
    { id: 'def-1', author_name: 'Rudy', content: 'Welcome to my midnight cabin ✦', status: 'approved' },
    { id: 'def-2', author_name: 'Rudy', content: 'Sit by the desk or spin a vinyl record ♪', status: 'approved' },
    { id: 'def-3', author_name: 'Rudy', content: 'Leave a sticky note on the glass wall!', status: 'approved' }
  ];

  let parentState = {
    theme: 'dark',
    isMidnight: new URLSearchParams(location.search).get('mood') === 'night',
    isPlaying: false,
    activeTrack: null,
    ambientMode: 'off',
    isAuthor: false,
    authToken: '',
    publicKey: '',
    siteConfig: null
  };

  const cache = { notes: null, tracks: null, moments: null, guestbook: null };
  let visitorName = loadSavedName();
  let hasEnteredOnce = Boolean(localStorage.getItem(AVATAR_KEY));

  function loadSavedName() {
    try {
      const raw = localStorage.getItem(AVATAR_KEY);
      if (raw) return String(JSON.parse(raw).name || 'Visitor').slice(0, 20);
    } catch (_e) {}
    return 'Visitor';
  }

  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function sendToParent(payload) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(payload, window.location.origin === 'null' ? '*' : window.location.origin);
      }
    } catch (_e) {}
  }

  function showToast(text) {
    const el = document.getElementById('welcome-toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('is-show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('is-show'), 2800);
  }

  function isModalOpen() {
    const kp = document.getElementById('keypad-modal');
    const dm = document.getElementById('b1-dm-modal');
    return document.getElementById('avatar-modal').classList.contains('is-open') ||
           document.getElementById('content-modal').classList.contains('is-open') ||
           Boolean(kp && kp.classList.contains('is-open')) ||
           Boolean(dm && dm.classList.contains('is-open'));
  }

  function openVisitorModal() {
    const modal = document.getElementById('avatar-modal');
    document.getElementById('av-name-input').value = visitorName === 'Visitor' ? '' : visitorName;
    document.getElementById('btn-close-avatar-x').style.display = hasEnteredOnce ? 'inline-flex' : 'none';
    modal.classList.add('is-open');
  }

  function closeVisitorModal() {
    document.getElementById('avatar-modal').classList.remove('is-open');
  }

  function confirmVisitor() {
    const inp = document.getElementById('av-name-input').value.trim();
    visitorName = inp ? inp.slice(0, 20) : 'Visitor';
    localStorage.setItem(AVATAR_KEY, JSON.stringify({ name: visitorName }));
    hasEnteredOnce = true;
    document.getElementById('hud-avatar-name').textContent = visitorName;
    closeVisitorModal();
    showToast(`Welcome to Rudy's Cabin, ${visitorName} ✦`);
  }

  function openContentModal(kicker, title, bodyHtml, mainTarget = null) {
    document.getElementById('cm-kicker').textContent = kicker;
    document.getElementById('cm-title').textContent = title;
    document.getElementById('cm-body').innerHTML = bodyHtml;
    const mainBtn = document.getElementById('cm-open-main');
    if (mainTarget) {
      mainBtn.style.display = 'inline-flex';
      mainBtn.onclick = () => sendToParent({ type: 'cozy-room-open-main', ...mainTarget });
    } else {
      mainBtn.style.display = 'none';
    }
    document.getElementById('content-modal').classList.add('is-open');
  }

  function closeContentModal() {
    document.getElementById('content-modal').classList.remove('is-open');
  }

  async function loadNotes() {
    if (cache.notes) return cache.notes;
    const res = await fetch(`${API_BASE}/work-notes`, { cache: 'no-store' });
    cache.notes = await res.json().catch(() => ({ folders: [], notes: [] }));
    return cache.notes;
  }

  async function loadTracks() {
    if (cache.tracks) return cache.tracks;
    const res = await fetch(`${API_BASE}/art-music`, { cache: 'no-store' });
    const data = await res.json().catch(() => []);
    cache.tracks = Array.isArray(data) ? data : [];
    return cache.tracks;
  }

  async function loadMoments() {
    if (cache.moments) return cache.moments;
    const headers = {};
    if (parentState.publicKey) {
      headers['apikey'] = parentState.publicKey;
      headers['Authorization'] = `Bearer ${parentState.publicKey}`;
    }
    const res = await fetch(`${API_BASE}/sb/rest/v1/moments?select=id,content,media_urls,location,created_at&order=created_at.desc&limit=15`, { headers });
    const data = await res.json().catch(() => []);
    cache.moments = Array.isArray(data) ? data : [];
    return cache.moments;
  }

  async function loadGuestbook(force = false) {
    if (cache.guestbook && !force) return cache.guestbook;
    try {
      const headers = {};
      if (parentState.isAuthor && parentState.authToken) {
        headers['Authorization'] = `Bearer ${parentState.authToken}`;
      }
      const res = await fetch(`${API_BASE}/cabin-guestbook`, { headers, cache: 'no-store' });
      const data = await res.json().catch(() => ({ notes: [] }));
      cache.guestbook = Array.isArray(data.notes) ? data.notes : [];
    } catch (_e) {
      cache.guestbook = [];
    }
    renderGlassWallStickies();
    return cache.guestbook;
  }

  function renderGlassWallStickies() {
    const host = document.getElementById('glass-sticky-host');
    if (!host) return;
    const approved = (cache.guestbook || []).filter(n => n.status === 'approved').slice(0, 6);
    const display = approved.length > 0 ? approved : DEFAULT_WALL_NOTES;
    const palette = [
      'rgba(255, 224, 130, 0.88)', 'rgba(148, 210, 240, 0.88)',
      'rgba(255, 186, 174, 0.88)', 'rgba(176, 228, 210, 0.88)',
      'rgba(210, 188, 240, 0.88)', 'rgba(236, 218, 168, 0.90)'
    ];
    const slots = [
      { left: 22.8, top: 67.2, rot: -5 },
      { left: 26.8, top: 70.6, rot: 4 },
      { left: 33.4, top: 75.8, rot: -4 },
      { left: 37.4, top: 79.2, rot: 5 },
      { left: 33.4, top: 82.6, rot: 3 },
      { left: 25.2, top: 74.8, rot: -3 }
    ];
    host.innerHTML = display.slice(0, 6).map((note, idx) => {
      const s = slots[idx];
      const tip = escapeHtml(`${note.author_name || 'Visitor'}: ${note.content}`);
      return `
        <button type="button" class="wall-sticky" title="${tip}"
          onclick="CabinUI.openGuestbookModal()"
          style="left:${s.left}%;top:${s.top}%;background:${palette[idx % palette.length]};transform:translate(-50%,-50%) rotate(${s.rot}deg);">
          <span class="wall-sticky-line" style="width:82%;"></span>
          <span class="wall-sticky-line" style="width:65%;"></span>
          <span class="wall-sticky-line" style="width:74%;"></span>
        </button>
      `;
    }).join('');
  }

  async function openNotesModal() {
    openContentModal('STUDY DESK · NOTES', 'Yield of Notes', '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);">Loading notes...</p>', { target: 'work' });
    try {
      const vault = await loadNotes();
      const notes = Array.isArray(vault.notes) ? [...vault.notes].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)) : [];
      if (!notes.length) {
        document.getElementById('cm-body').innerHTML = '<p style="font-size:13px;color:var(--text-muted);">No notes published yet.</p>';
        return;
      }
      const latest = notes[0];
      document.getElementById('cm-body').innerHTML = `
        <div class="item-card" style="border-color:rgba(228,212,167,0.45);cursor:pointer;" onclick="CabinUI.readNoteDetail('${escapeHtml(latest.id)}')">
          <div class="font-mono-code" style="font-size:10px;color:var(--accent-gold);margin-bottom:4px;">✦ LATEST UPDATE</div>
          <div class="font-serif-editorial" style="font-size:17px;">${escapeHtml(latest.title || 'Untitled')}</div>
        </div>
        ${notes.slice(1, 20).map(n => `
          <div class="item-card" style="cursor:pointer;" onclick="CabinUI.readNoteDetail('${escapeHtml(n.id)}')">
            <div class="font-serif-editorial" style="font-size:15px;">${escapeHtml(n.title || 'Untitled')}</div>
            <div class="font-mono-code" style="font-size:10px;color:var(--text-muted);margin-top:3px;">${escapeHtml((n.content || '').slice(0, 75))}...</div>
          </div>
        `).join('')}
      `;
    } catch (_e) {
      document.getElementById('cm-body').innerHTML = '<p style="font-size:13px;color:#fb7185;">Could not load notes right now.</p>';
    }
  }

  function readNoteDetail(noteId) {
    const vault = cache.notes || { notes: [] };
    const note = (vault.notes || []).find(n => String(n.id) === String(noteId));
    if (!note) return;
    openContentModal(
      'STUDY DESK · READING',
      note.title || 'Untitled',
      `<button type="button" class="btn-ghost" style="align-self:flex-start;" onclick="CabinUI.openNotesModal()">← All Notes</button>
       <div style="white-space:pre-wrap;font-size:14px;line-height:1.7;">${escapeHtml(note.content || '')}</div>`,
      { target: 'work', noteId: note.id }
    );
  }

  async function openVinylModal() {
    openContentModal('VINYL DECK · ART', 'Dreaming in Art', '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);">Loading vinyl archive...</p>', { target: 'art' });
    try {
      const tracks = await loadTracks();
      if (!tracks.length) {
        document.getElementById('cm-body').innerHTML = '<p style="font-size:13px;color:var(--text-muted);">No vinyl records yet.</p>';
        return;
      }
      const activeId = parentState.activeTrack ? parentState.activeTrack.id : null;
      document.getElementById('cm-body').innerHTML = tracks.map(t => {
        const isCurrent = activeId === t.id;
        const isSpinning = isCurrent && parentState.isPlaying;
        return `
          <div class="item-card" style="display:flex;align-items:center;justify-content:space-between;gap:12px;${isCurrent ? 'border-color:rgba(228,212,167,0.6);' : ''}">
            <div style="min-width:0;">
              <div class="font-serif-editorial" style="font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(t.title || 'Untitled')}</div>
              <div class="font-mono-code" style="font-size:10px;color:var(--text-muted);margin-top:2px;">${escapeHtml(t.artist || 'Rudy')} · ${escapeHtml(t.mood || 'VINYL')}</div>
            </div>
            <button type="button" class="btn-primary" style="flex-shrink:0;" onclick="CabinUI.playTrack('${escapeHtml(t.id)}')">
              ${isSpinning ? '❚❚ Pause' : (isCurrent ? '▶ Resume' : '▶ Play')}
            </button>
          </div>
        `;
      }).join('');
    } catch (_e) {
      document.getElementById('cm-body').innerHTML = '<p style="font-size:13px;color:#fb7185;">Could not load vinyl catalog.</p>';
    }
  }

  function playTrack(trackId) {
    sendToParent({ type: 'cozy-room-play-track', trackId });
  }

  async function openMomentsModal() {
    openContentModal('PHOTO WALL · MOMENTS', 'Unscripted Moments', '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);">Loading moments...</p>', { target: 'moment' });
    try {
      const posts = await loadMoments();
      if (!posts.length) {
        document.getElementById('cm-body').innerHTML = '<p style="font-size:13px;color:var(--text-muted);">No moments posted yet.</p>';
        return;
      }
      document.getElementById('cm-body').innerHTML = posts.map(p => {
        const imgs = Array.isArray(p.media_urls) ? p.media_urls.filter(u => !/\.(mp4|webm|mov)$/i.test(u)) : [];
        return `
          <div class="item-card" style="display:flex;flex-direction:column;gap:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span class="font-mono-code" style="font-size:10px;color:var(--accent-gold);">${escapeHtml((p.created_at || '').slice(0, 10))} ${p.location ? '· ' + escapeHtml(p.location) : ''}</span>
              <button type="button" class="btn-ghost" onclick="CabinUI.openMainMoment('${escapeHtml(p.id)}')">View ↗</button>
            </div>
            ${p.content ? `<div style="font-size:13px;line-height:1.6;white-space:pre-wrap;">${escapeHtml(p.content)}</div>` : ''}
            ${imgs.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">${imgs.slice(0, 3).map(u => `<img src="${escapeHtml(u)}" loading="lazy" style="width:76px;height:76px;object-fit:cover;border-radius:10px;" />`).join('')}</div>` : ''}
          </div>
        `;
      }).join('');
    } catch (_e) {
      document.getElementById('cm-body').innerHTML = '<p style="font-size:13px;color:#fb7185;">Could not load moments.</p>';
    }
  }

  function openMainMoment(momentId) {
    sendToParent({ type: 'cozy-room-open-main', target: 'moment', momentId });
  }

  function openProfileModal() {
    const cfg = parentState.siteConfig || {};
    const tags = Array.isArray(cfg.profileTags) ? cfg.profileTags : [];
    const quote = parentState.isMidnight && cfg.midnightQuoteText ? cfg.midnightQuoteText : (cfg.shelfQuoteText || 'Read slowly, live honestly, share generously.');
    openContentModal(
      'STARLIGHT WINDOW · PROFILE',
      'Rudy · StudyEnglishWith.me',
      `
        <div style="display:flex;align-items:center;gap:14px;">
          <img src="${escapeHtml(cfg.avatarUrl || '../avatar.jpg')}" alt="Rudy" style="width:58px;height:58px;border-radius:999px;object-fit:cover;border:2px solid rgba(228,212,167,0.5);" />
          <div>
            <div class="font-serif-editorial" style="font-size:18px;">Rudy</div>
            <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">${escapeHtml(quote)}</div>
          </div>
        </div>
        ${tags.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">${tags.map(t => `<span class="chip-btn">${escapeHtml(t.label)}</span>`).join('')}</div>` : ''}
        <div class="item-card">
          <div class="font-mono-code" style="font-size:10px;color:var(--accent-gold);margin-bottom:8px;">WINDOW AMBIENT SOUNDSCAPE</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${['off', 'rain', 'wind', 'fire'].map(m => `
              <button type="button" class="chip-btn ${parentState.ambientMode === m ? 'is-active' : ''}" onclick="CabinUI.setAmbient('${m}');CabinUI.openProfileModal();">
                ${m === 'off' ? 'Off' : (m === 'rain' ? '🌧 Rain' : (m === 'wind' ? '🍃 Wind' : '🔥 Fireplace'))}
              </button>
            `).join('')}
          </div>
        </div>
      `,
      { target: 'profile' }
    );
  }

  async function openGuestbookModal() {
    openContentModal('GLASS WALL · GUESTBOOK', 'Cabin Guestbook', '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);">Loading sticky notes...</p>');
    const notes = await loadGuestbook(true);
    renderGuestbookModalBody(notes);
  }

  function renderGuestbookModalBody(notes) {
    const pending = notes.filter(n => n.status === 'pending');
    const approved = notes.filter(n => n.status === 'approved').slice(0, 100);
    const pendingHtml = (parentState.isAuthor && pending.length > 0)
      ? `
        <div class="font-mono-code" style="font-size:10px;color:#fbbf24;">PENDING APPROVAL (${pending.length})</div>
        <div class="sticky-grid">
          ${pending.map(n => `
            <div class="sticky-note is-pending" style="background:rgba(251,191,36,0.12);">
              <div class="font-mono-code" style="font-size:10px;color:#fbbf24;">${escapeHtml(n.author_name || 'Visitor')}</div>
              <div>${escapeHtml(n.content)}</div>
              <div style="display:flex;gap:6px;margin-top:auto;">
                <button type="button" class="btn-ghost" onclick="CabinUI.approveGuestNote('${escapeHtml(n.id)}')">✓ Approve</button>
                <button type="button" class="btn-ghost" onclick="CabinUI.deleteGuestNote('${escapeHtml(n.id)}')">✕</button>
              </div>
            </div>
          `).join('')}
        </div>
      `
      : '';

    const approvedHtml = approved.length > 0
      ? `
        <div class="font-mono-code" style="font-size:10px;color:var(--text-muted);">STICKY NOTES (${approved.length}/100 · Latest 6 appear on glass wall)</div>
        <div class="sticky-grid">
          ${approved.map((n, idx) => `
            <div class="sticky-note" style="background:${NOTE_TINTS[idx % NOTE_TINTS.length]};">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
                <span class="font-mono-code" style="font-size:10px;color:var(--accent-gold);">${escapeHtml(n.author_name || 'Visitor')}</span>
                ${parentState.isAuthor ? `<button type="button" class="btn-ghost" style="padding:2px 6px;" onclick="CabinUI.deleteGuestNote('${escapeHtml(n.id)}')">✕</button>` : ''}
              </div>
              <div>${escapeHtml(n.content)}</div>
            </div>
          `).join('')}
        </div>
      `
      : '<p style="font-size:12px;color:var(--text-muted);">No visitor notes yet — be the first to stick one on the glass wall!</p>';

    document.getElementById('cm-body').innerHTML = `
      <form onsubmit="CabinUI.submitGuestNote(event)" style="display:flex;flex-direction:column;gap:8px;padding-bottom:8px;border-bottom:1px solid var(--glass-border);">
        <input id="gb-hp" type="text" tabindex="-1" autocomplete="off" style="display:none;" />
        <div style="display:flex;gap:8px;">
          <input id="gb-name" type="text" maxlength="24" class="input-box" style="max-width:145px;" value="${escapeHtml(visitorName)}" placeholder="Your name" />
          <input id="gb-text" type="text" maxlength="160" required class="input-box" placeholder="Leave a sticky note (max 160 chars, 1/day)..." />
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span id="gb-status" class="font-mono-code" style="font-size:10px;color:var(--text-muted);">Shown after Rudy approves · 15 daily slots</span>
          <button id="gb-submit-btn" type="submit" class="btn-primary">Stick Note ↵</button>
        </div>
      </form>
      ${pendingHtml}
      ${approvedHtml}
    `;
  }

  async function submitGuestNote(e) {
    e.preventDefault();
    const btn = document.getElementById('gb-submit-btn');
    const status = document.getElementById('gb-status');
    const authorName = document.getElementById('gb-name').value.trim() || 'Visitor';
    const content = document.getElementById('gb-text').value.trim();
    const website = document.getElementById('gb-hp').value;
    if (!content) return;

    btn.disabled = true; btn.textContent = 'Sending...';
    try {
      const res = await fetch(`${API_BASE}/cabin-guestbook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authorName, content, website })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        status.textContent = json.error || 'Could not submit right now.';
        status.style.color = '#fb7185';
      } else {
        document.getElementById('gb-text').value = '';
        status.textContent = '✓ Submitted! Appears on the glass wall once Rudy approves.';
        status.style.color = '#34d399';
        if (parentState.isAuthor) {
          const notes = await loadGuestbook(true);
          renderGuestbookModalBody(notes);
        }
      }
    } catch (_err) {
      status.textContent = 'Network error. Please try again.';
      status.style.color = '#fb7185';
    } finally {
      btn.disabled = false; btn.textContent = 'Stick Note ↵';
    }
  }

  async function approveGuestNote(id) {
    if (!parentState.isAuthor || !parentState.authToken) return;
    await fetch(`${API_BASE}/cabin-guestbook`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${parentState.authToken}` },
      body: JSON.stringify({ id })
    });
    const notes = await loadGuestbook(true);
    renderGuestbookModalBody(notes);
  }

  async function deleteGuestNote(id) {
    if (!parentState.isAuthor || !parentState.authToken) return;
    await fetch(`${API_BASE}/cabin-guestbook?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${parentState.authToken}` }
    });
    const notes = await loadGuestbook(true);
    renderGuestbookModalBody(notes);
  }

  function setAmbient(mode) {
    parentState.ambientMode = mode;
    syncAmbientHud();
    sendToParent({ type: 'cozy-room-set-ambient', mode });
  }

  function cycleAmbient() {
    const order = ['off', 'rain', 'wind', 'fire'];
    setAmbient(order[(order.indexOf(parentState.ambientMode) + 1) % order.length]);
  }

  function syncAmbientHud() {
    const btn = document.getElementById('btn-ambient-toggle');
    const icon = document.getElementById('ambient-icon');
    const label = document.getElementById('ambient-label');
    const map = {
      off: { i: '🌧', t: 'Ambient', on: false },
      rain: { i: '🌧', t: 'Rain', on: true },
      wind: { i: '🍃', t: 'Wind', on: true },
      fire: { i: '🔥', t: 'Fire', on: true }
    };
    const cur = map[parentState.ambientMode] || map.off;
    icon.textContent = cur.i;
    label.textContent = cur.t;
    btn.classList.toggle('is-active', cur.on);
  }

  function hexToRgb(hex) {
    const c = String(hex || '').replace('#', '').trim();
    if (!/^[0-9a-fA-F]{6}$/.test(c)) return '10, 132, 255';
    return `${parseInt(c.slice(0, 2), 16)}, ${parseInt(c.slice(2, 4), 16)}, ${parseInt(c.slice(4, 6), 16)}`;
  }

  window.addEventListener('message', (e) => {
    if (!e || !e.data || e.data.type !== 'cozy-room-state') return;
    parentState = { ...parentState, ...e.data };
    document.documentElement.classList.toggle('theme-light', parentState.theme === 'light');
    document.body.classList.toggle('is-playing', Boolean(parentState.isPlaying));

    const np = document.getElementById('hud-now-playing');
    if (parentState.activeTrack && parentState.isPlaying) {
      np.style.display = 'inline-flex';
      document.getElementById('hud-track-name').textContent = parentState.activeTrack.title || 'Vinyl';
      document.documentElement.style.setProperty('--aura-rgb', hexToRgb(parentState.activeTrack.accent));
    } else {
      np.style.display = 'none';
    }
    syncAmbientHud();
  });

  const _b1BlobCache = new Map();
  let _b1Passcode = '';
  let _b1Session = { role: '', label: '', canComment: false, canMessage: false };
  let _b1VaultCache = null;
  let _b1KeysCache = null;
  let _b1ArchiveTab = 'moments'; // 'moments' | 'notes' | 'vinyl'
  let _b1EditorState = null; // null | { tab, id }
  let _b1AdminTab = 'radar'; // 'radar' | 'keys' | 'pending'
  let _b1RadarFilter = 'all'; // 'all' | 'b1' | 'fail'
  let _b1RadarLogs = [];
  let _b1RadarSummary = { todayVisits: 0, todayUniqueIps: 0 };
  let _b1Audio = null;
  let _b1ActiveTrack = null;
  let _b1IsPlaying = false;
  let _kState = 1;
  let _kTimer = null;
  let _enterFloorFn = null;

  function isAuthor() {
    return Boolean(parentState.isAuthor && parentState.authToken);
  }

  function canB1Comment() {
    return isAuthor() || Boolean(_b1Session.canComment);
  }

  function canB1Message() {
    return isAuthor() || Boolean(_b1Session.canMessage);
  }

  function trackCabinVisit(label) {
    if (!label) return;
    sendToParent({ type: 'cozy-room-track', label: String(label).slice(0, 60) });
  }

  function getB1AuthHeaders(extra = {}) {
    const h = { ...extra };
    if (isAuthor()) h['Authorization'] = `Bearer ${parentState.authToken}`;
    else if (_b1Passcode) h['X-Cabin-Passcode'] = _b1Passcode;
    return h;
  }

  function syncB1DmHud(showOnB1) {
    const btn = document.getElementById('btn-b1-dm-hud');
    if (!btn) return;
    btn.style.display = (showOnB1 && canB1Message()) ? 'inline-flex' : 'none';
  }

  function stopB1Audio() {
    if (_b1Audio) {
      try { _b1Audio.pause(); } catch (_e) {}
      _b1Audio.src = '';
    }
    _b1ActiveTrack = null;
    _b1IsPlaying = false;
    syncB1NowPlayingHud();
  }

  function syncB1NowPlayingHud() {
    const pill = document.getElementById('b1-now-playing');
    const titleEl = document.getElementById('b1-np-title');
    const iconEl = document.getElementById('b1-np-icon');
    if (!pill || !titleEl || !iconEl) return;
    if (_b1ActiveTrack) {
      pill.style.display = 'inline-flex';
      titleEl.textContent = _b1ActiveTrack.title || 'B1 Track';
      iconEl.textContent = _b1IsPlaying ? '❚❚' : '▶';
    } else {
      pill.style.display = 'none';
    }
  }

  function onEnterBasement() {
    syncB1DmHud(true);
    if (isAuthor()) return;
    const role = _b1Session.role;
    const lbl = String(_b1Session.label || '').replace(/[()|]/g, '').slice(0, 22);
    if (role === 'friend' && lbl) trackCabinVisit(`Cabin:B1(F:${lbl})`);
    else if (role === 'temp' && lbl) trackCabinVisit(`Cabin:B1(T:${lbl})`);
    else if (role === 'master') trackCabinVisit('Cabin:B1(Master)');
    else trackCabinVisit('Cabin:B1');
  }

  function onLeaveBasement() {
    _b1Passcode = '';
    _b1Session = { role: '', label: '', canComment: false, canMessage: false };
    _b1VaultCache = null;
    _b1EditorState = null;
    syncB1DmHud(false);
    closeB1DmModal();
    stopB1Audio();
    for (const blobUrl of _b1BlobCache.values()) {
      try { URL.revokeObjectURL(blobUrl); } catch (_e) {}
    }
    _b1BlobCache.clear();
  }

  function handleB1Revoked() {
    if (isAuthor()) return;
    closeContentModal();
    closeB1DmModal();
    showToast('B1 access expired or paused · Returning to 1F');
    if (window.CabinEngine) window.CabinEngine.returnUpstairs();
  }

  async function resolveB1MediaSrc(url) {
    if (!url) return '';
    if (_b1BlobCache.has(url)) return _b1BlobCache.get(url);
    const res = await fetch(url, { headers: getB1AuthHeaders() });
    if (res.status === 403) {
      handleB1Revoked();
      throw new Error('Access revoked');
    }
    if (!res.ok) throw new Error(`Media error (${res.status})`);
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    _b1BlobCache.set(url, objUrl);
    return objUrl;
  }

  function hydrateB1MediaImages(container) {
    if (!container) return;
    container.querySelectorAll('img[data-b1-src]').forEach(async (img) => {
      const raw = img.getAttribute('data-b1-src');
      if (!raw) return;
      try {
        img.src = await resolveB1MediaSrc(raw);
      } catch (_e) {
        img.alt = 'Private media locked';
      }
    });
  }

  function _flashKeypadError(msg = '') {
    const card = document.getElementById('keypad-card');
    const led = document.getElementById('keypad-led');
    const inp = document.getElementById('keypad-input');
    const unlockMsg = document.getElementById('keypad-unlock-msg');
    if (unlockMsg) unlockMsg.classList.remove('is-show');
    led.classList.remove('is-ok', 'is-err');
    card.classList.remove('is-shaking');
    void card.offsetWidth;
    led.classList.add('is-err');
    card.classList.add('is-shaking');
    inp.value = '';
    inp.focus();
    clearTimeout(_kTimer);
    _kTimer = setTimeout(() => led.classList.remove('is-err'), 520);
    if (msg) showToast(msg);
  }

  function openKeypadModal() {
    _kState = 1;
    clearTimeout(_kTimer);
    const modal = document.getElementById('keypad-modal');
    const led = document.getElementById('keypad-led');
    const inp = document.getElementById('keypad-input');
    const unlockMsg = document.getElementById('keypad-unlock-msg');
    if (unlockMsg) unlockMsg.classList.remove('is-show');
    led.classList.remove('is-err', 'is-ok');
    inp.value = '';
    modal.classList.add('is-open');
    setTimeout(() => inp.focus(), 40);
  }

  function closeKeypadModal() {
    _kState = 1;
    clearTimeout(_kTimer);
    document.getElementById('keypad-modal').classList.remove('is-open');
  }

  async function submitKeypad(e) {
    e.preventDefault();
    const inp = document.getElementById('keypad-input');
    const btn = document.getElementById('keypad-submit-btn');
    const val = inp.value;
    if (!val) {
      _kState = 1;
      _flashKeypadError();
      return;
    }

    if (btn) btn.disabled = true;
    try {
      const res = await fetch(`${API_BASE}/cabin-vault/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: val, commit: false })
      });
      if (res.status === 429) {
        _kState = 1;
        _flashKeypadError('Too many attempts. Please wait a minute.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        if (data.requireTriple) {
          _kState = (_kState << 1) | 1;
          if (_kState !== 0xf) {
            _flashKeypadError();
            return;
          }
        }
        _kState = 1;

        // Commit entry (marks one-time key used & sends Telegram arrival alert if enabled)
        const commitRes = await fetch(`${API_BASE}/cabin-vault/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: val, commit: true })
        }).catch(() => null);
        const finalData = commitRes && commitRes.ok ? (await commitRes.json().catch(() => data)) : data;

        _b1Passcode = val;
        _b1Session = {
          role: finalData.role || data.role || 'master',
          label: finalData.label || data.label || '',
          canComment: Boolean(finalData.canComment ?? data.canComment),
          canMessage: Boolean(finalData.canMessage ?? data.canMessage)
        };

        const led = document.getElementById('keypad-led');
        const unlockMsg = document.getElementById('keypad-unlock-msg');
        const cnEl = document.getElementById('keypad-unlock-cn');
        const enEl = document.getElementById('keypad-unlock-en');
        if (cnEl && enEl) {
          if (_b1Session.role === 'friend' && _b1Session.label) {
            cnEl.textContent = `哎呦?! 不错喔，${_b1Session.label}`;
            enEl.textContent = `Welcome, ${_b1Session.label}  XD`;
          } else {
            cnEl.textContent = '哎呦?! 不错喔';
            enEl.textContent = 'oops! You got me  XD';
          }
        }
        led.classList.remove('is-err');
        led.classList.add('is-ok');
        if (unlockMsg) unlockMsg.classList.add('is-show');
        inp.blur();
        setTimeout(() => {
          closeKeypadModal();
          if (typeof _enterFloorFn === 'function') _enterFloorFn();
        }, 1050);
      } else {
        _kState = 1;
        trackCabinVisit('Cabin:Fail');
        _flashKeypadError();
      }
    } catch (_err) {
      _kState = 1;
      _flashKeypadError('Network error. Please retry.');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /* ---- B1 Direct Telegram DM (Friend & Master Only) ---- */
  function openB1DmModal() {
    if (!canB1Message()) return;
    const modal = document.getElementById('b1-dm-modal');
    const badge = document.getElementById('b1-dm-sender-badge');
    const status = document.getElementById('b1-dm-status');
    const txt = document.getElementById('b1-dm-text');
    const fileInp = document.getElementById('b1-dm-file');
    if (!modal) return;
    const senderTag = isAuthor()
      ? '✦ Rudy (Admin Test)'
      : (_b1Session.role === 'friend' ? `🔑 ${_b1Session.label}` : '🛡 Master Key');
    if (badge) badge.textContent = `Sending as: ${senderTag}`;
    if (status) { status.textContent = 'Sent directly · Not stored on server'; status.style.color = 'var(--text-muted)'; }
    if (txt) txt.value = '';
    if (fileInp) fileInp.value = '';
    modal.classList.add('is-open');
    setTimeout(() => txt && txt.focus(), 40);
  }

  function closeB1DmModal() {
    const modal = document.getElementById('b1-dm-modal');
    if (modal) modal.classList.remove('is-open');
  }

  function compressImageForDm(file, maxDim = 1600) {
    return new Promise((resolve) => {
      if (!file || !file.type || !file.type.startsWith('image/') || file.type === 'image/gif' || file.size < 450 * 1024) {
        resolve(file);
        return;
      }
      const img = new Image();
      const u = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(u);
        try {
          const s = Math.min(1, maxDim / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * s));
          c.height = Math.max(1, Math.round(img.height * s));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          c.toBlob((blob) => {
            if (!blob || blob.size >= file.size) { resolve(file); return; }
            resolve(new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
          }, 'image/jpeg', 0.84);
        } catch (_e) { resolve(file); }
      };
      img.onerror = () => { URL.revokeObjectURL(u); resolve(file); };
      img.src = u;
    });
  }

  async function submitB1Dm(e) {
    e.preventDefault();
    if (!canB1Message()) return;
    const txtEl = document.getElementById('b1-dm-text');
    const fileEl = document.getElementById('b1-dm-file');
    const status = document.getElementById('b1-dm-status');
    const btn = document.getElementById('b1-dm-send-btn');
    const text = (txtEl && txtEl.value || '').trim();
    let file = fileEl && fileEl.files && fileEl.files[0] ? fileEl.files[0] : null;
    if (!text && !file) {
      if (status) { status.textContent = 'Please enter a message or attach a file.'; status.style.color = '#fb7185'; }
      return;
    }
    if (file && file.size > 20 * 1024 * 1024) {
      if (status) { status.textContent = 'File exceeds 20MB limit.'; status.style.color = '#fb7185'; }
      return;
    }

    if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
    try {
      if (file && file.type && file.type.startsWith('image/')) {
        if (status) status.textContent = 'Optimizing photo...';
        file = await compressImageForDm(file);
      }
      const fd = new FormData();
      if (text) fd.append('text', text);
      if (file) fd.append('file', file, file.name || 'attachment');
      const res = await fetch(`${API_BASE}/cabin-vault/message`, {
        method: 'POST',
        headers: getB1AuthHeaders(),
        body: fd
      });
      if (res.status === 403) { handleB1Revoked(); return; }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || `Failed (${res.status})`);
      if (txtEl) txtEl.value = '';
      if (fileEl) fileEl.value = '';
      showToast('Message delivered to Rudy ✦');
      closeB1DmModal();
    } catch (err) {
      if (status) { status.textContent = err.message || 'Send failed.'; status.style.color = '#fb7185'; }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Send to Rudy ↗'; }
    }
  }

  /* ---- B1 Monitor, Funnel Radar & Key Manager ---- */
  function formatBeijingShort(isoStr) {
    const ms = Date.parse(isoStr || '');
    if (!Number.isFinite(ms)) return '—';
    const bj = new Date(ms + 8 * 3600 * 1000);
    const pad = n => String(n).padStart(2, '0');
    return `${pad(bj.getUTCMonth() + 1)}-${pad(bj.getUTCDate())} ${pad(bj.getUTCHours())}:${pad(bj.getUTCMinutes())}`;
  }

  function parseTrailInfo(trailStr) {
    const t = String(trailStr || '');
    const fMatch = t.match(/Cabin:B1\(F:([^)]+)\)/);
    const tMatch = t.match(/Cabin:B1\(T:([^)]+)\)/);
    const isMaster = t.includes('Cabin:B1(Master)');
    const b1 = Boolean(fMatch || tMatch || isMaster || t.includes('Cabin:B1'));
    return {
      f1: t.includes('Cabin:1F'),
      b1,
      fail: t.includes('Cabin:Fail'),
      moments: t.includes('B1:Moments'),
      notes: t.includes('B1:Notes'),
      vinyl: t.includes('B1:Vinyl'),
      friendName: fMatch ? fMatch[1] : '',
      tempName: tMatch ? tMatch[1] : '',
      isMaster
    };
  }

  function setB1Env(key, value) {
    if (window.CabinEngine && typeof window.CabinEngine.setEnv === 'function') {
      window.CabinEngine.setEnv({ [key]: value });
    }
    renderMonitorModalBody();
  }

  function setB1AdminTab(tab) {
    _b1AdminTab = ['radar', 'keys', 'pending'].includes(tab) ? tab : 'radar';
    renderMonitorModalBody();
  }

  function setB1RadarFilter(mode) {
    _b1RadarFilter = ['all', 'b1', 'fail'].includes(mode) ? mode : 'all';
    renderMonitorModalBody();
  }

  async function ignoreB1VisitorIp(ip) {
    if (!isAuthor() || !ip) return;
    try {
      await fetch(`${API_BASE}/visit-logs/ignore-ip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${parentState.authToken}` },
        body: JSON.stringify({ ip, action: 'add', deleteExisting: true })
      });
      await openMonitorModal(true);
    } catch (_e) {}
  }

  async function loadB1Keys(force = false) {
    if (!isAuthor()) return null;
    if (_b1KeysCache && !force) return _b1KeysCache;
    const res = await fetch(`${API_BASE}/cabin-keys`, {
      headers: { 'Authorization': `Bearer ${parentState.authToken}` },
      cache: 'no-store'
    });
    if (!res.ok) return _b1KeysCache || { lockdown: false, notifyOnEnter: true, notifyOnComment: true, master: { code: '', expiresAt: '' }, keys: [] };
    const data = await res.json().catch(() => ({}));
    _b1KeysCache = {
      lockdown: Boolean(data.lockdown),
      notifyOnEnter: data.notifyOnEnter !== false,
      notifyOnComment: data.notifyOnComment !== false,
      master: data.master && typeof data.master === 'object' ? data.master : { code: '', expiresAt: '' },
      keys: Array.isArray(data.keys) ? data.keys : []
    };
    return _b1KeysCache;
  }

  async function saveB1Keys(nextCfg) {
    if (!isAuthor()) return;
    const res = await fetch(`${API_BASE}/cabin-keys`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${parentState.authToken}` },
      body: JSON.stringify(nextCfg)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) throw new Error(json.error || `Save keys failed (${res.status})`);
    _b1KeysCache = json.config || nextCfg;
    renderMonitorModalBody();
    return _b1KeysCache;
  }

  async function toggleB1KeyFlag(flagKey) {
    if (!isAuthor()) return;
    const cfg = await loadB1Keys();
    cfg[flagKey] = !cfg[flagKey];
    await saveB1Keys(cfg);
    showToast(flagKey === 'lockdown'
      ? (cfg.lockdown ? '🔒 B1 已暂停对外开放（仅站长可进）' : '🔓 B1 已恢复正常开放')
      : '设置已保存 ✦');
  }

  async function saveMasterKeyConfig(e) {
    e.preventDefault();
    if (!isAuthor()) return;
    const code = (document.getElementById('b1-master-code').value || '').trim();
    const expDate = (document.getElementById('b1-master-exp').value || '').trim();
    const cfg = await loadB1Keys();
    cfg.master = {
      code: code || (cfg.master && cfg.master.code) || '',
      expiresAt: expDate ? new Date(expDate + 'T23:59:59+08:00').toISOString() : ''
    };
    await saveB1Keys(cfg);
    showToast('主密码配置已更新 ✦');
  }

  function genRandomKeyCode() {
    const words = ['Star', 'Moon', 'Pine', 'Wave', 'Mint', 'Mist', 'Snow', 'Blue'];
    const w = words[Math.floor(Math.random() * words.length)];
    const n = String(1000 + Math.floor(Math.random() * 9000));
    const inp = document.getElementById('b1-new-key-code');
    if (inp) inp.value = w + n;
  }

  function computeExpiryIso(preset, customDate) {
    const now = Date.now();
    if (preset === '24h') return new Date(now + 24 * 3600 * 1000).toISOString();
    if (preset === '7d') return new Date(now + 7 * 24 * 3600 * 1000).toISOString();
    if (preset === '30d') return new Date(now + 30 * 24 * 3600 * 1000).toISOString();
    if (preset === 'custom' && customDate) return new Date(customDate + 'T23:59:59+08:00').toISOString();
    return '';
  }

  async function addB1AccessKey(e) {
    e.preventDefault();
    if (!isAuthor()) return;
    const role = document.getElementById('b1-new-key-role').value === 'temp' ? 'temp' : 'friend';
    const label = (document.getElementById('b1-new-key-label').value || '').trim().slice(0, 24);
    const code = (document.getElementById('b1-new-key-code').value || '').trim().slice(0, 32);
    const preset = document.getElementById('b1-new-key-exp-preset').value;
    const customDate = (document.getElementById('b1-new-key-exp-date').value || '').trim();
    const oneTime = Boolean(document.getElementById('b1-new-key-onetime').checked);
    if (!label || !code) return;

    const cfg = await loadB1Keys();
    cfg.keys.unshift({
      id: `k-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      role, label, code,
      expiresAt: computeExpiryIso(preset, customDate),
      oneTime, used: false,
      createdAt: new Date().toISOString()
    });
    await saveB1Keys(cfg);
    showToast(`已创建 ${label} 的专属钥匙 ✦`);
  }

  async function extendB1Key(keyId, days) {
    if (!isAuthor()) return;
    const cfg = await loadB1Keys();
    const item = (cfg.keys || []).find(k => k.id === keyId);
    if (!item) return;
    item.expiresAt = days === 0 ? '' : new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();
    item.used = false;
    await saveB1Keys(cfg);
    showToast(`已更新 ${item.label} 的有效期 ✦`);
  }

  async function deleteB1Key(keyId) {
    if (!isAuthor()) return;
    const cfg = await loadB1Keys();
    cfg.keys = (cfg.keys || []).filter(k => k.id !== keyId);
    await saveB1Keys(cfg);
    showToast('钥匙已吊销并立即失效');
  }

  function copyB1KeyInvite(keyId) {
    const cfg = _b1KeysCache || { keys: [] };
    const k = (cfg.keys || []).find(x => x.id === keyId);
    if (!k) return;
    const expTextCn = k.oneTime
      ? '限用 1 次'
      : (k.expiresAt ? `有效期至 ${formatBeijingShort(k.expiresAt)} (北京时间)` : '长期有效');
    const expTextEn = k.oneTime
      ? 'One-time pass'
      : (k.expiresAt ? `Valid until ${formatBeijingShort(k.expiresAt)} (UTC+8)` : 'No expiration');

    const msg =
`✦ 给 ${k.label} 的地下室秘密邀请 / Secret Cabin Invite for ${k.label}

入口 / Entrance: https://studyenglishwith.me
专属密码 / Passcode: ${k.code}（${expTextCn} / ${expTextEn}）

🔍 小谜面：去我的 Profile 主页，轻点我的头像进入星空，找到那间奇幻小屋，再去点一下床头窗台上的小花瓶。
🔍 Clue: Open my Profile, tap my avatar to enter the starry sky, find the cozy cabin, and click the little vase by the bedside window.`;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(msg).then(() => showToast(`已复制 ${k.label} 的双语邀请文案 ✦`)).catch(() => {});
    } else {
      window.prompt('复制以下邀请文案:', msg);
    }
  }

  async function openMonitorModal(skipOpen = false) {
    if (!skipOpen) {
      openContentModal(
        'SECTOR B1 · COMMAND DECK',
        'Control & Surveillance',
        '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);">Syncing telemetry...</p>'
      );
    }

    if (isAuthor()) {
      try {
        const [radarRes] = await Promise.all([
          fetch(`${API_BASE}/visit-logs`, {
            headers: { 'Authorization': `Bearer ${parentState.authToken}` },
            cache: 'no-store'
          }).then(r => r.json()).catch(() => ({})),
          loadGuestbook(true).catch(() => []),
          loadB1Keys(true).catch(() => null)
        ]);
        _b1RadarLogs = Array.isArray(radarRes.logs) ? radarRes.logs : [];
        _b1RadarSummary = {
          todayVisits: Number(radarRes.todayVisits || 0),
          todayUniqueIps: Number(radarRes.todayUniqueIps || 0)
        };
      } catch (_e) {}
    }
    renderMonitorModalBody();
  }

  function renderMonitorModalBody() {
    const body = document.getElementById('cm-body');
    if (!body) return;
    const st = parentState;
    const env = (window.CabinEngine && typeof window.CabinEngine.getEnv === 'function')
      ? window.CabinEngine.getEnv()
      : { weather: 'clear', lighting: 'midnight' };
    const trackLabel = (st.activeTrack && st.isPlaying) ? (st.activeTrack.title || 'Vinyl') : 'STANDBY';

    const envControlsHtml = `
      <div class="b1-section-box">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="font-mono-code" style="font-size:10px;letter-spacing:0.14em;color:#7dd3fc;">1F ENVIRONMENT CONTROL</span>
          ${canB1Message() ? `<button type="button" class="btn-ghost" onclick="CabinUI.openB1DmModal()">💬 Message Rudy</button>` : ''}
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <span class="font-mono-code" style="font-size:10px;color:var(--text-muted);width:58px;">WEATHER</span>
          ${[
            { k: 'clear', l: '✦ Clear' }, { k: 'rain', l: '🌧 Rain' },
            { k: 'snow', l: '❄ Snow' }, { k: 'meteor', l: '🌠 Meteor' }
          ].map(w => `<button type="button" class="chip-btn ${env.weather === w.k ? 'is-active' : ''}" onclick="CabinUI.setB1Env('weather','${w.k}')">${w.l}</button>`).join('')}
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <span class="font-mono-code" style="font-size:10px;color:var(--text-muted);width:58px;">LIGHT</span>
          ${[
            { k: 'midnight', l: '☾ Midnight' }, { k: 'amber', l: '🕯 Warm' }, { k: 'aurora', l: '✦ Aurora' }
          ].map(lt => `<button type="button" class="chip-btn ${env.lighting === lt.k ? 'is-active' : ''}" onclick="CabinUI.setB1Env('lighting','${lt.k}')">${lt.l}</button>`).join('')}
        </div>
      </div>
    `;

    let adminHtml = '';
    if (isAuthor()) {
      const pendingNotes = (cache.guestbook || []).filter(n => n.status === 'pending');
      const keysCfg = _b1KeysCache || { lockdown: false, notifyOnEnter: true, notifyOnComment: true, master: { code: '', expiresAt: '' }, keys: [] };

      let tabBody = '';
      if (_b1AdminTab === 'radar') {
        const cabinLogs = _b1RadarLogs.filter(r => {
          const f = parseTrailInfo(r && r.path_trail);
          return f.f1 || f.b1 || f.fail || f.moments || f.notes || f.vinyl;
        });
        const b1Logs = cabinLogs.filter(r => parseTrailInfo(r && r.path_trail).b1);
        const failLogs = cabinLogs.filter(r => parseTrailInfo(r && r.path_trail).fail);
        const uniq = (arr) => new Set(arr.map(r => r && r.ip).filter(Boolean)).size;

        const f1Ips = uniq(cabinLogs);
        const b1Ips = uniq(b1Logs);
        const masterIps = uniq(b1Logs.filter(r => parseTrailInfo(r.path_trail).isMaster));
        const keyIps = uniq(b1Logs.filter(r => { const f = parseTrailInfo(r.path_trail); return f.friendName || f.tempName; }));
        const momIps = uniq(cabinLogs.filter(r => parseTrailInfo(r.path_trail).moments));
        const noteIps = uniq(cabinLogs.filter(r => parseTrailInfo(r.path_trail).notes));
        const vinIps = uniq(cabinLogs.filter(r => parseTrailInfo(r.path_trail).vinyl));
        const vaultAnyIps = uniq(cabinLogs.filter(r => { const f = parseTrailInfo(r.path_trail); return f.moments || f.notes || f.vinyl; }));

        const shownLogs = (_b1RadarFilter === 'b1' ? b1Logs : (_b1RadarFilter === 'fail' ? failLogs : cabinLogs)).slice(0, 40);

        tabBody = `
          <div class="b1-funnel-grid font-mono-code">
            <div class="b1-funnel-card">
              <span class="b1-funnel-sub">今日全站</span>
              <span class="b1-funnel-val">${_b1RadarSummary.todayVisits}</span>
              <span class="b1-funnel-sub">${_b1RadarSummary.todayUniqueIps} 独立 IP</span>
            </div>
            <div class="b1-funnel-card">
              <span class="b1-funnel-sub">进入小屋 1F</span>
              <span class="b1-funnel-val">${f1Ips}</span>
              <span class="b1-funnel-sub">${cabinLogs.length} 条会话</span>
            </div>
            <div class="b1-funnel-card">
              <span class="b1-funnel-sub">进入 B1</span>
              <span class="b1-funnel-val">${b1Ips}</span>
              <span class="b1-funnel-sub">主密${masterIps} · 钥匙${keyIps}</span>
            </div>
            <div class="b1-funnel-card">
              <span class="b1-funnel-sub">看过私密档案</span>
              <span class="b1-funnel-val">${vaultAnyIps}</span>
              <span class="b1-funnel-sub">动${momIps} · 记${noteIps} · 歌${vinIps}</span>
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div class="b1-seg-bar">
              <button type="button" class="b1-seg-btn ${_b1RadarFilter === 'all' ? 'is-active' : ''}" onclick="CabinUI.setB1RadarFilter('all')">全部小屋 (${cabinLogs.length})</button>
              <button type="button" class="b1-seg-btn ${_b1RadarFilter === 'b1' ? 'is-active' : ''}" onclick="CabinUI.setB1RadarFilter('b1')">进了 B1 (${b1Logs.length})</button>
              <button type="button" class="b1-seg-btn ${_b1RadarFilter === 'fail' ? 'is-active' : ''}" onclick="CabinUI.setB1RadarFilter('fail')">⚠️ 试密失败 (${failLogs.length})</button>
            </div>
            <button type="button" class="btn-ghost" onclick="CabinUI.openMonitorModal(true)">↻ Refresh</button>
          </div>

          ${shownLogs.length === 0
            ? '<p class="font-mono-code" style="font-size:11px;color:var(--text-muted);margin:4px 0;">暂无匹配记录（站长自测 IP 已被自动跳过）。</p>'
            : shownLogs.map(r => {
                const f = parseTrailInfo(r.path_trail);
                const geo = [r.city, r.region, r.country].filter(Boolean).join(' · ') || 'Unknown';
                let idTags = '';
                if (f.friendName) idTags += `<span class="b1-id-tag b1-id-friend">🔑 ${escapeHtml(f.friendName)}</span>`;
                if (f.tempName) idTags += `<span class="b1-id-tag b1-id-temp">⏱ 临时·${escapeHtml(f.tempName)}</span>`;
                if (f.isMaster) idTags += `<span class="b1-id-tag b1-id-master">🛡 永久密码</span>`;
                if (f.fail) idTags += `<span class="b1-id-tag b1-id-fail">⚠️ 试密失败</span>`;
                return `
                  <div class="b1-ip-row">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <span class="font-mono-code" style="font-size:12px;color:#e0f2fe;font-weight:600;">${escapeHtml(r.ip || 'Unknown')}</span>
                        ${idTags}
                        <span class="font-mono-code" style="font-size:10px;color:var(--text-muted);">${escapeHtml(geo)}</span>
                      </div>
                      <div style="display:flex;align-items:center;gap:6px;">
                        <span class="font-mono-code" style="font-size:10px;color:var(--text-muted);">${escapeHtml(formatBeijingShort(r.last_seen_at))} · ${escapeHtml(r.device || '')}</span>
                        <button type="button" class="btn-ghost" style="padding:2px 7px;font-size:10px;" onclick="CabinUI.ignoreB1VisitorIp('${escapeHtml(r.ip || '')}')">忽略</button>
                      </div>
                    </div>
                    <div style="display:flex;gap:5px;flex-wrap:wrap;" class="font-mono-code">
                      <span class="b1-step-badge ${f.f1 ? 'is-hit' : ''}">✓ 进小屋</span>
                      <span class="b1-step-badge ${f.b1 ? 'is-hit-gold' : ''}">🔓 进B1</span>
                      <span class="b1-step-badge ${f.moments ? 'is-hit' : ''}">📷 动态</span>
                      <span class="b1-step-badge ${f.notes ? 'is-hit' : ''}">📝 笔记</span>
                      <span class="b1-step-badge ${f.vinyl ? 'is-hit' : ''}">🎵 音乐</span>
                    </div>
                  </div>
                `;
              }).join('')
          }
        `;
      } else if (_b1AdminTab === 'keys') {
        const masterExpDate = keysCfg.master && keysCfg.master.expiresAt ? keysCfg.master.expiresAt.slice(0, 10) : '';
        tabBody = `
          <div class="b1-lockdown-banner ${keysCfg.lockdown ? '' : 'is-open-mode'}">
            <div>
              <div class="font-mono-code" style="font-size:11px;font-weight:600;color:${keysCfg.lockdown ? '#fca5a5' : '#86efac'};">
                ${keysCfg.lockdown ? '🔒 已暂停对外开放（仅站长可进）' : '🔓 地下室正常开放中'}
              </div>
              <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">一键暂停后，所有主密码/朋友/临时钥匙均立刻拦截。</div>
            </div>
            <button type="button" class="btn-ghost" onclick="CabinUI.toggleB1KeyFlag('lockdown')">${keysCfg.lockdown ? '恢复开放' : '紧急封锁'}</button>
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="chip-btn ${keysCfg.notifyOnEnter ? 'is-active' : ''}" onclick="CabinUI.toggleB1KeyFlag('notifyOnEnter')">🔔 TG 进门提醒: ${keysCfg.notifyOnEnter ? '开' : '关'}</button>
            <button type="button" class="chip-btn ${keysCfg.notifyOnComment ? 'is-active' : ''}" onclick="CabinUI.toggleB1KeyFlag('notifyOnComment')">💬 TG 新评论提醒: ${keysCfg.notifyOnComment ? '开' : '关'}</button>
          </div>

          <form onsubmit="CabinUI.saveMasterKeyConfig(event)" class="item-card" style="display:flex;flex-direction:column;gap:8px;">
            <div class="font-mono-code" style="font-size:10px;color:var(--accent-gold);">🛡 主密码设置（保留连输 3 次规则 · 可改密与设过期）</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <input id="b1-master-code" type="text" maxlength="32" class="input-box font-mono-code" style="flex:1;min-width:130px;" value="${escapeHtml(keysCfg.master && keysCfg.master.code || '')}" placeholder="留空则沿用环境变量 Rudy999" />
              <input id="b1-master-exp" type="date" class="input-box font-mono-code" style="width:155px;" value="${escapeHtml(masterExpDate)}" title="留空为永不过期" />
              <button type="submit" class="btn-primary">保存主密码</button>
            </div>
          </form>

          <form onsubmit="CabinUI.addB1AccessKey(event)" class="item-card" style="display:flex;flex-direction:column;gap:8px;">
            <div class="font-mono-code" style="font-size:10px;color:#7dd3fc;">+ 新建 Friend 专属 / 临时钥匙（输 1 次开门）</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <select id="b1-new-key-role" class="input-box" style="width:155px;">
                <option value="friend">🔑 Friend 专属</option>
                <option value="temp">⏱ 临时访客 (仅看)</option>
              </select>
              <input id="b1-new-key-label" type="text" required maxlength="24" class="input-box" style="flex:1;min-width:110px;" placeholder="备注名字 (如 Tony)" />
              <div style="display:flex;gap:4px;flex:1;min-width:150px;">
                <input id="b1-new-key-code" type="text" required maxlength="32" class="input-box font-mono-code" placeholder="密码 (如 Dog0909)" />
                <button type="button" class="btn-ghost" onclick="CabinUI.genRandomKeyCode()" title="随机生成">🎲</button>
              </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <select id="b1-new-key-exp-preset" class="input-box" style="width:130px;" onchange="document.getElementById('b1-new-key-exp-date').style.display = this.value === 'custom' ? 'block' : 'none'">
                <option value="7d">7 天有效</option>
                <option value="24h">24 小时有效</option>
                <option value="30d">30 天有效</option>
                <option value="never">长期有效</option>
                <option value="custom">自定义日期</option>
              </select>
              <input id="b1-new-key-exp-date" type="date" class="input-box font-mono-code" style="width:150px;display:none;" />
              <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--text-muted);cursor:pointer;">
                <input id="b1-new-key-onetime" type="checkbox" /> 仅限使用 1 次
              </label>
              <button type="submit" class="btn-primary" style="margin-left:auto;">创建钥匙</button>
            </div>
          </form>

          <div style="display:flex;flex-direction:column;gap:8px;">
            ${(keysCfg.keys || []).length === 0
              ? '<p class="font-mono-code" style="font-size:11px;color:var(--text-muted);">还没有创建朋友或临时钥匙。</p>'
              : (keysCfg.keys || []).map(k => {
                  const expired = Boolean(k.expiresAt && Date.parse(k.expiresAt) < Date.now());
                  const statusStr = k.used ? '已用完' : (expired ? '已过期' : (k.expiresAt ? `至 ${formatBeijingShort(k.expiresAt)}` : '长期有效'));
                  return `
                    <div class="b1-ip-row" style="${(k.used || expired) ? 'opacity:0.55;' : ''}">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                          <span class="b1-id-tag ${k.role === 'friend' ? 'b1-id-friend' : 'b1-id-temp'}">${k.role === 'friend' ? '🔑 Friend' : '⏱ 临时'} · ${escapeHtml(k.label)}</span>
                          <span class="font-mono-code" style="font-size:12px;color:#e0f2fe;">${escapeHtml(k.code)}</span>
                          <span class="font-mono-code" style="font-size:10px;color:${(k.used || expired) ? '#fca5a5' : 'var(--text-muted)'};">${escapeHtml(statusStr)}${k.oneTime ? ' · 一次' : ''}</span>
                        </div>
                        <div style="display:flex;gap:5px;flex-wrap:wrap;">
                          <button type="button" class="btn-ghost" onclick="CabinUI.copyB1KeyInvite('${escapeHtml(k.id)}')">📋 复制邀请</button>
                          <button type="button" class="btn-ghost" onclick="CabinUI.extendB1Key('${escapeHtml(k.id)}', 7)">+7天</button>
                          <button type="button" class="btn-ghost is-danger" onclick="CabinUI.deleteB1Key('${escapeHtml(k.id)}')">✕ 吊销</button>
                        </div>
                      </div>
                    </div>
                  `;
                }).join('')
            }
          </div>
        `;
      } else {
        tabBody = pendingNotes.length === 0
          ? '<p class="font-mono-code" style="font-size:11px;color:var(--text-muted);">暂无待审核的玻璃墙便利贴。</p>'
          : `
            <div class="sticky-grid">
              ${pendingNotes.map(n => `
                <div class="sticky-note is-pending" style="background:rgba(251,191,36,0.1);">
                  <div class="font-mono-code" style="font-size:10px;color:#fbbf24;">${escapeHtml(n.author_name || 'Visitor')}</div>
                  <div>${escapeHtml(n.content)}</div>
                  <div style="display:flex;gap:6px;margin-top:auto;">
                    <button type="button" class="btn-ghost" onclick="CabinUI.approveGuestNote('${escapeHtml(n.id)}').then(() => CabinUI.openMonitorModal(true))">✓ 通过</button>
                    <button type="button" class="btn-ghost is-danger" onclick="CabinUI.deleteGuestNote('${escapeHtml(n.id)}').then(() => CabinUI.openMonitorModal(true))">✕ 删除</button>
                  </div>
                </div>
              `).join('')}
            </div>
          `;
      }

      adminHtml = `
        <div class="b1-section-box" style="border-color:rgba(56,189,248,0.35);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div class="b1-seg-bar">
              <button type="button" class="b1-seg-btn ${_b1AdminTab === 'radar' ? 'is-active' : ''}" onclick="CabinUI.setB1AdminTab('radar')">📡 IP 雷达</button>
              <button type="button" class="b1-seg-btn ${_b1AdminTab === 'keys' ? 'is-active' : ''}" onclick="CabinUI.setB1AdminTab('keys')">🔑 钥匙管家 (${(keysCfg.keys || []).length})</button>
              <button type="button" class="b1-seg-btn ${_b1AdminTab === 'pending' ? 'is-active' : ''}" onclick="CabinUI.setB1AdminTab('pending')">📝 待审便利贴 (${pendingNotes.length})</button>
            </div>
          </div>
          ${tabBody}
        </div>
      `;
    }

    body.innerHTML = `
      <div class="crt-frame">
        <img src="./assets/room-base.jpg?v=20261202-2" alt="CAM-01 1F Loft" />
        <div class="crt-scanlines"></div>
        <div class="crt-hud font-mono-code">
          <span><span class="rec-dot"></span>CAM-01 · 1F LOFT · ${escapeHtml(env.weather.toUpperCase())}</span>
          <span>LIGHT:${escapeHtml(env.lighting.toUpperCase())} · AUDIO:${escapeHtml(trackLabel.slice(0, 14))}</span>
        </div>
      </div>
      ${envControlsHtml}
      ${adminHtml}
    `;
  }

  /* ---- B1 Secret Archive (Moments / Notes / Vinyl + Comments) ---- */
  async function loadB1Vault(force = false) {
    if (_b1VaultCache && !force) return _b1VaultCache;
    const res = await fetch(`${API_BASE}/cabin-vault`, {
      headers: getB1AuthHeaders(),
      cache: 'no-store'
    });
    if (res.status === 403) {
      handleB1Revoked();
      throw new Error('Access revoked');
    }
    if (!res.ok) throw new Error(`Access denied (${res.status})`);
    const data = await res.json().catch(() => ({}));
    _b1VaultCache = {
      moments: Array.isArray(data.moments) ? data.moments : [],
      notes: Array.isArray(data.notes) ? data.notes : [],
      vinyl: Array.isArray(data.vinyl) ? data.vinyl : []
    };
    return _b1VaultCache;
  }

  async function saveB1Vault(nextVault) {
    if (!isAuthor()) throw new Error('Admin login required');
    const res = await fetch(`${API_BASE}/cabin-vault`, {
      method: 'PUT',
      headers: getB1AuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(nextVault)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) throw new Error(json.error || `Save failed (${res.status})`);
    _b1VaultCache = json.vault || nextVault;
    return _b1VaultCache;
  }

  async function uploadB1PrivateMedia(file) {
    if (!isAuthor() || !file) throw new Error('Admin login required');
    const res = await fetch(`${API_BASE}/cabin-media`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${parentState.authToken}`,
        'Content-Type': file.type || 'application/octet-stream',
        'X-File-Name': encodeURIComponent(file.name || 'file.bin')
      },
      body: file
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.url) throw new Error(json.error || `Upload failed (${res.status})`);
    return json.url;
  }

  function trackTabVisit(tab) {
    if (tab === 'moments') trackCabinVisit('B1:Moments');
    else if (tab === 'notes') trackCabinVisit('B1:Notes');
    else if (tab === 'vinyl') trackCabinVisit('B1:Vinyl');
  }

  async function openArchiveModal(tab = 'moments') {
    _b1ArchiveTab = ['moments', 'notes', 'vinyl'].includes(tab) ? tab : 'moments';
    _b1EditorState = null;
    trackTabVisit(_b1ArchiveTab);
    openContentModal(
      'SECTOR B1 · SECRET ARCHIVE',
      'Private Vault',
      '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);">Decrypting private vault...</p>'
    );
    try {
      await loadB1Vault(true);
      renderArchiveModalBody();
    } catch (_e) {
      const b = document.getElementById('cm-body');
      if (b) b.innerHTML = '<p style="font-size:13px;color:#fb7185;">Vault locked or unreachable.</p>';
    }
  }

  function switchArchiveTab(tab) {
    _b1ArchiveTab = ['moments', 'notes', 'vinyl'].includes(tab) ? tab : 'moments';
    _b1EditorState = null;
    trackTabVisit(_b1ArchiveTab);
    renderArchiveModalBody();
  }

  function openArchiveEditor(tab, itemId = '') {
    if (!isAuthor()) return;
    _b1ArchiveTab = tab;
    _b1EditorState = { tab, id: itemId || '' };
    renderArchiveModalBody();
  }

  function cancelArchiveEditor() {
    _b1EditorState = null;
    renderArchiveModalBody();
  }

  function replyToB1Comment(itemId, authorLabel) {
    const inp = document.getElementById(`b1-cmt-in-${itemId}`);
    if (!inp) return;
    inp.value = `@${authorLabel} `;
    inp.focus();
  }

  async function submitB1Comment(e, tab, itemId) {
    e.preventDefault();
    if (!canB1Comment()) return;
    const inp = document.getElementById(`b1-cmt-in-${itemId}`);
    const text = (inp && inp.value || '').trim();
    if (!text) return;
    inp.disabled = true;
    try {
      const res = await fetch(`${API_BASE}/cabin-vault/comment`, {
        method: 'POST',
        headers: getB1AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ tab, itemId, text })
      });
      if (res.status === 403) { handleB1Revoked(); return; }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'Comment failed');
      const vault = await loadB1Vault();
      const target = (vault[tab] || []).find(x => x.id === itemId);
      if (target && Array.isArray(json.comments)) target.comments = json.comments;
      renderArchiveModalBody();
    } catch (err) {
      showToast(err.message || 'Comment failed');
      if (inp) inp.disabled = false;
    }
  }

  async function deleteB1Comment(tab, itemId, commentId) {
    if (!isAuthor()) return;
    const res = await fetch(`${API_BASE}/cabin-vault/comment?tab=${encodeURIComponent(tab)}&itemId=${encodeURIComponent(itemId)}&commentId=${encodeURIComponent(commentId)}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${parentState.authToken}` }
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.ok) {
      const vault = await loadB1Vault();
      const target = (vault[tab] || []).find(x => x.id === itemId);
      if (target && Array.isArray(json.comments)) target.comments = json.comments;
      renderArchiveModalBody();
    }
  }

  function renderB1CommentsBlock(tab, item) {
    if (!canB1Comment()) return '';
    const comments = Array.isArray(item.comments) ? item.comments : [];
    const admin = isAuthor();
    return `
      <div class="b1-comments-wrap">
        ${comments.map(c => {
          const badgeClass = c.role === 'admin' ? 'b1-id-master' : (c.role === 'friend' ? 'b1-id-friend' : 'b1-id-temp');
          const prefix = c.role === 'admin' ? '✦ ' : (c.role === 'friend' ? '🔑 ' : '🛡 ');
          return `
            <div class="b1-comment-row">
              <div style="min-width:0;flex:1;">
                <span class="b1-id-tag ${badgeClass}" style="margin-right:6px;">${prefix}${escapeHtml(c.author || 'Guest')}</span>
                <span style="word-break:break-word;">${escapeHtml(c.text || '')}</span>
                <span class="font-mono-code" style="font-size:10px;color:var(--text-muted);margin-left:6px;">${escapeHtml(formatBeijingShort(c.createdAt))}</span>
              </div>
              <div style="display:flex;gap:4px;flex-shrink:0;">
                ${admin ? `<button type="button" class="btn-ghost" style="padding:1px 6px;font-size:10px;" onclick="CabinUI.replyToB1Comment('${escapeHtml(item.id)}','${escapeHtml(c.author || '')}')">回复</button>` : ''}
                ${admin ? `<button type="button" class="btn-ghost is-danger" style="padding:1px 6px;font-size:10px;" onclick="CabinUI.deleteB1Comment('${tab}','${escapeHtml(item.id)}','${escapeHtml(c.id)}')">✕</button>` : ''}
              </div>
            </div>
          `;
        }).join('')}
        <form onsubmit="CabinUI.submitB1Comment(event,'${tab}','${escapeHtml(item.id)}')" style="display:flex;gap:6px;margin-top:2px;">
          <input id="b1-cmt-in-${escapeHtml(item.id)}" type="text" maxlength="300" class="input-box" style="padding:6px 10px;font-size:12px;" placeholder="写条私密评论 (自动带身份标签)..." />
          <button type="submit" class="btn-ghost" style="flex-shrink:0;">发送</button>
        </form>
      </div>
    `;
  }

  async function playB1Track(trackId) {
    const vault = _b1VaultCache || { vinyl: [] };
    const track = (vault.vinyl || []).find(t => t.id === trackId);
    if (!track || !track.audioUrl) return;
    trackCabinVisit('B1:Vinyl');

    if (_b1ActiveTrack && _b1ActiveTrack.id === track.id && _b1Audio) {
      if (_b1IsPlaying) {
        _b1Audio.pause();
        _b1IsPlaying = false;
      } else {
        await _b1Audio.play().catch(() => {});
        _b1IsPlaying = true;
      }
      syncB1NowPlayingHud();
      renderArchiveModalBody();
      return;
    }

    if (!_b1Audio) {
      _b1Audio = new Audio();
      _b1Audio.addEventListener('ended', () => {
        _b1IsPlaying = false;
        syncB1NowPlayingHud();
        if (document.getElementById('content-modal').classList.contains('is-open')) {
          renderArchiveModalBody();
        }
      });
    }

    try {
      showToast(`Loading ${track.title || 'track'}...`);
      const src = await resolveB1MediaSrc(track.audioUrl);
      _b1Audio.src = src;
      await _b1Audio.play();
      _b1ActiveTrack = track;
      _b1IsPlaying = true;
      syncB1NowPlayingHud();
      renderArchiveModalBody();
    } catch (_err) {
      showToast('Could not play private track.');
    }
  }

  async function toggleB1Playback() {
    if (!_b1Audio || !_b1ActiveTrack) return;
    if (_b1IsPlaying) {
      _b1Audio.pause();
      _b1IsPlaying = false;
    } else {
      await _b1Audio.play().catch(() => {});
      _b1IsPlaying = true;
    }
    syncB1NowPlayingHud();
  }

  async function submitB1Entry(e) {
    e.preventDefault();
    if (!isAuthor() || !_b1EditorState) return;
    const btn = document.getElementById('b1-ed-save');
    const status = document.getElementById('b1-ed-status');
    const tab = _b1EditorState.tab;
    const editId = _b1EditorState.id;

    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
    try {
      const vault = await loadB1Vault();
      const nowIso = new Date().toISOString();

      if (tab === 'moments') {
        const content = document.getElementById('b1-ed-text').value.trim();
        const location = document.getElementById('b1-ed-loc').value.trim();
        const fileInp = document.getElementById('b1-ed-file');
        const existing = editId ? vault.moments.find(m => m.id === editId) : null;
        let mediaUrl = existing ? (existing.mediaUrl || '') : '';
        if (fileInp && fileInp.files && fileInp.files[0]) {
          if (status) status.textContent = 'Uploading private image...';
          mediaUrl = await uploadB1PrivateMedia(fileInp.files[0]);
        }
        const entry = {
          id: editId || `bm-${Date.now()}`,
          content, location, mediaUrl,
          comments: existing && Array.isArray(existing.comments) ? existing.comments : [],
          createdAt: existing ? existing.createdAt : nowIso
        };
        vault.moments = editId ? vault.moments.map(m => m.id === editId ? entry : m) : [entry, ...vault.moments];
      } else if (tab === 'notes') {
        const title = document.getElementById('b1-ed-title').value.trim() || 'Untitled';
        const content = document.getElementById('b1-ed-text').value.trim();
        const existing = editId ? vault.notes.find(n => n.id === editId) : null;
        const entry = {
          id: editId || `bn-${Date.now()}`,
          title, content,
          comments: existing && Array.isArray(existing.comments) ? existing.comments : [],
          updatedAt: nowIso,
          createdAt: existing ? existing.createdAt : nowIso
        };
        vault.notes = editId ? vault.notes.map(n => n.id === editId ? entry : n) : [entry, ...vault.notes];
      } else if (tab === 'vinyl') {
        const title = document.getElementById('b1-ed-title').value.trim() || 'Untitled';
        const artist = document.getElementById('b1-ed-artist').value.trim() || 'Rudy';
        const note = document.getElementById('b1-ed-text').value.trim();
        const audioInp = document.getElementById('b1-ed-audio');
        const coverInp = document.getElementById('b1-ed-cover');
        const existing = editId ? vault.vinyl.find(v => v.id === editId) : null;
        let audioUrl = existing ? (existing.audioUrl || '') : '';
        let coverUrl = existing ? (existing.coverUrl || '') : '';
        if (audioInp && audioInp.files && audioInp.files[0]) {
          if (status) status.textContent = 'Uploading private audio...';
          audioUrl = await uploadB1PrivateMedia(audioInp.files[0]);
        }
        if (coverInp && coverInp.files && coverInp.files[0]) {
          if (status) status.textContent = 'Uploading private cover...';
          coverUrl = await uploadB1PrivateMedia(coverInp.files[0]);
        }
        if (!audioUrl) throw new Error('Audio file required');
        const entry = {
          id: editId || `bv-${Date.now()}`,
          title, artist, note, audioUrl, coverUrl,
          comments: existing && Array.isArray(existing.comments) ? existing.comments : [],
          createdAt: existing ? existing.createdAt : nowIso
        };
        vault.vinyl = editId ? vault.vinyl.map(v => v.id === editId ? entry : v) : [entry, ...vault.vinyl];
      }

      await saveB1Vault(vault);
      _b1EditorState = null;
      renderArchiveModalBody();
      showToast('Saved to B1 Private Vault ✦');
    } catch (err) {
      if (status) { status.textContent = err.message || 'Save failed'; status.style.color = '#fb7185'; }
      if (btn) { btn.disabled = false; btn.textContent = 'Save ↵'; }
    }
  }

  async function deleteB1Entry(tab, id) {
    if (!isAuthor()) return;
    const vault = await loadB1Vault();
    vault[tab] = (vault[tab] || []).filter(item => item.id !== id);
    await saveB1Vault(vault);
    renderArchiveModalBody();
  }

  function renderArchiveModalBody() {
    const body = document.getElementById('cm-body');
    if (!body) return;
    const vault = _b1VaultCache || { moments: [], notes: [], vinyl: [] };
    const admin = isAuthor();

    let editorHtml = '';
    if (admin && _b1EditorState) {
      const { tab, id } = _b1EditorState;
      const item = id ? (vault[tab] || []).find(x => x.id === id) : null;
      if (tab === 'moments') {
        editorHtml = `
          <form onsubmit="CabinUI.submitB1Entry(event)" class="b1-section-box" style="border-color:rgba(10,132,255,0.5);">
            <div class="font-mono-code" style="font-size:10px;color:#7dd3fc;">${item ? 'EDIT PRIVATE MOMENT' : 'NEW PRIVATE MOMENT'}</div>
            <textarea id="b1-ed-text" rows="3" class="input-box" placeholder="Write something only B1 visitors can read...">${escapeHtml(item ? item.content : '')}</textarea>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <input id="b1-ed-loc" type="text" class="input-box" style="flex:1;min-width:120px;" value="${escapeHtml(item ? item.location : '')}" placeholder="Location (optional)" />
              <input id="b1-ed-file" type="file" accept="image/*" class="input-box" style="flex:1;min-width:160px;font-size:11px;" />
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span id="b1-ed-status" class="font-mono-code" style="font-size:10px;color:var(--text-muted);">Stored encrypted behind Worker</span>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn-ghost" onclick="CabinUI.cancelArchiveEditor()">Cancel</button>
                <button id="b1-ed-save" type="submit" class="btn-primary">Save ↵</button>
              </div>
            </div>
          </form>
        `;
      } else if (tab === 'notes') {
        editorHtml = `
          <form onsubmit="CabinUI.submitB1Entry(event)" class="b1-section-box" style="border-color:rgba(10,132,255,0.5);">
            <div class="font-mono-code" style="font-size:10px;color:#7dd3fc;">${item ? 'EDIT PRIVATE NOTE' : 'NEW PRIVATE NOTE'}</div>
            <input id="b1-ed-title" type="text" required class="input-box" value="${escapeHtml(item ? item.title : '')}" placeholder="Note title" />
            <textarea id="b1-ed-text" rows="5" required class="input-box" placeholder="Private note content...">${escapeHtml(item ? item.content : '')}</textarea>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span id="b1-ed-status" class="font-mono-code" style="font-size:10px;color:var(--text-muted);">Isolated from main site</span>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn-ghost" onclick="CabinUI.cancelArchiveEditor()">Cancel</button>
                <button id="b1-ed-save" type="submit" class="btn-primary">Save ↵</button>
              </div>
            </div>
          </form>
        `;
      } else {
        editorHtml = `
          <form onsubmit="CabinUI.submitB1Entry(event)" class="b1-section-box" style="border-color:rgba(10,132,255,0.5);">
            <div class="font-mono-code" style="font-size:10px;color:#7dd3fc;">${item ? 'EDIT PRIVATE VINYL' : 'NEW PRIVATE VINYL'}</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <input id="b1-ed-title" type="text" required class="input-box" style="flex:1;" value="${escapeHtml(item ? item.title : '')}" placeholder="Track title" />
              <input id="b1-ed-artist" type="text" class="input-box" style="flex:1;" value="${escapeHtml(item ? item.artist : 'Rudy')}" placeholder="Artist" />
            </div>
            <input id="b1-ed-text" type="text" class="input-box" value="${escapeHtml(item ? item.note : '')}" placeholder="Liner note (optional)" />
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <label class="font-mono-code" style="flex:1;font-size:10px;color:var(--text-muted);">Audio File <input id="b1-ed-audio" type="file" accept="audio/*" class="input-box" style="margin-top:4px;font-size:11px;" /></label>
              <label class="font-mono-code" style="flex:1;font-size:10px;color:var(--text-muted);">Cover (opt) <input id="b1-ed-cover" type="file" accept="image/*" class="input-box" style="margin-top:4px;font-size:11px;" /></label>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span id="b1-ed-status" class="font-mono-code" style="font-size:10px;color:var(--text-muted);">Plays only inside B1</span>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn-ghost" onclick="CabinUI.cancelArchiveEditor()">Cancel</button>
                <button id="b1-ed-save" type="submit" class="btn-primary">Save ↵</button>
              </div>
            </div>
          </form>
        `;
      }
    }

    let listHtml = '';
    if (_b1ArchiveTab === 'moments') {
      const items = vault.moments || [];
      listHtml = items.length === 0
        ? '<p style="font-size:13px;color:var(--text-muted);">No private moments yet.</p>'
        : items.map(m => `
            <div class="item-card" style="display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <span class="font-mono-code" style="font-size:10px;color:var(--accent-gold);">${escapeHtml((m.createdAt || '').slice(0, 10))} ${m.location ? '· ' + escapeHtml(m.location) : ''}</span>
                ${admin ? `<div style="display:flex;gap:5px;"><button type="button" class="btn-ghost" onclick="CabinUI.openArchiveEditor('moments','${escapeHtml(m.id)}')">✎</button><button type="button" class="btn-ghost is-danger" onclick="CabinUI.deleteB1Entry('moments','${escapeHtml(m.id)}')">✕</button></div>` : ''}
              </div>
              ${m.content ? `<div style="font-size:13px;line-height:1.65;white-space:pre-wrap;">${escapeHtml(m.content)}</div>` : ''}
              ${m.mediaUrl ? `<img data-b1-src="${escapeHtml(m.mediaUrl)}" alt="" style="max-width:100%;max-height:260px;object-fit:cover;border-radius:12px;" />` : ''}
              ${renderB1CommentsBlock('moments', m)}
            </div>
          `).join('');
    } else if (_b1ArchiveTab === 'notes') {
      const items = vault.notes || [];
      listHtml = items.length === 0
        ? '<p style="font-size:13px;color:var(--text-muted);">No private notes yet.</p>'
        : items.map(n => `
            <div class="item-card" style="display:flex;flex-direction:column;gap:6px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <div class="font-serif-editorial" style="font-size:17px;">${escapeHtml(n.title || 'Untitled')}</div>
                ${admin ? `<div style="display:flex;gap:5px;"><button type="button" class="btn-ghost" onclick="CabinUI.openArchiveEditor('notes','${escapeHtml(n.id)}')">✎</button><button type="button" class="btn-ghost is-danger" onclick="CabinUI.deleteB1Entry('notes','${escapeHtml(n.id)}')">✕</button></div>` : ''}
              </div>
              <div style="font-size:13px;line-height:1.7;white-space:pre-wrap;color:var(--text-main);">${escapeHtml(n.content || '')}</div>
              ${renderB1CommentsBlock('notes', n)}
            </div>
          `).join('');
    } else {
      const items = vault.vinyl || [];
      listHtml = items.length === 0
        ? '<p style="font-size:13px;color:var(--text-muted);">No private vinyl tracks yet.</p>'
        : items.map(v => {
            const isCur = _b1ActiveTrack && _b1ActiveTrack.id === v.id;
            return `
              <div class="item-card" style="display:flex;flex-direction:column;gap:8px;${isCur ? 'border-color:rgba(56,189,248,0.6);' : ''}">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
                  <div style="display:flex;align-items:center;gap:12px;min-width:0;">
                    ${v.coverUrl ? `<img data-b1-src="${escapeHtml(v.coverUrl)}" alt="" style="width:46px;height:46px;border-radius:10px;object-fit:cover;flex-shrink:0;" />` : `<div style="width:46px;height:46px;border-radius:10px;background:rgba(56,189,248,0.12);display:flex;align-items:center;justify-content:center;flex-shrink:0;">💿</div>`}
                    <div style="min-width:0;">
                      <div class="font-serif-editorial" style="font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(v.title || 'Untitled')}</div>
                      <div class="font-mono-code" style="font-size:10px;color:var(--text-muted);">${escapeHtml(v.artist || 'Rudy')}${v.note ? ' · ' + escapeHtml(v.note) : ''}</div>
                    </div>
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                    ${admin ? `<button type="button" class="btn-ghost" onclick="CabinUI.openArchiveEditor('vinyl','${escapeHtml(v.id)}')">✎</button><button type="button" class="btn-ghost is-danger" onclick="CabinUI.deleteB1Entry('vinyl','${escapeHtml(v.id)}')">✕</button>` : ''}
                    <button type="button" class="btn-primary" onclick="CabinUI.playB1Track('${escapeHtml(v.id)}')">${isCur && _b1IsPlaying ? '❚❚ Pause' : '▶ Play'}</button>
                  </div>
                </div>
                ${renderB1CommentsBlock('vinyl', v)}
              </div>
            `;
          }).join('');
    }

    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
        <div class="b1-seg-bar">
          <button type="button" class="b1-seg-btn ${_b1ArchiveTab === 'moments' ? 'is-active' : ''}" onclick="CabinUI.switchArchiveTab('moments')">Moments (${(vault.moments || []).length})</button>
          <button type="button" class="b1-seg-btn ${_b1ArchiveTab === 'notes' ? 'is-active' : ''}" onclick="CabinUI.switchArchiveTab('notes')">Notes (${(vault.notes || []).length})</button>
          <button type="button" class="b1-seg-btn ${_b1ArchiveTab === 'vinyl' ? 'is-active' : ''}" onclick="CabinUI.switchArchiveTab('vinyl')">Vinyl (${(vault.vinyl || []).length})</button>
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          ${canB1Message() ? `<button type="button" class="btn-ghost" onclick="CabinUI.openB1DmModal()" title="Direct message Rudy">💬 Chat</button>` : ''}
          ${admin && !_b1EditorState ? `<button type="button" class="btn-primary" onclick="CabinUI.openArchiveEditor('${_b1ArchiveTab}')">+ 新增</button>` : ''}
        </div>
      </div>
      ${editorHtml}
      ${listHtml}
    `;
    hydrateB1MediaImages(body);
  }

  function boot() {
    document.getElementById('hud-avatar-name').textContent = visitorName;
    renderGlassWallStickies();
    loadGuestbook();
    sendToParent({ type: 'cozy-room-ready' });
    trackCabinVisit('Cabin:1F');
    if (hasEnteredOnce) {
      showToast(`Welcome back, ${visitorName} ✦`);
    } else {
      openVisitorModal();
    }
  }

  return {
    boot,
    getState: () => parentState,
    isAuthor,
    isModalOpen,
    showToast,
    sendToParent,
    trackCabinVisit,
    onEnterBasement,
    onLeaveBasement,
    openVisitorModal,
    closeVisitorModal,
    confirmVisitor,
    closeContentModal,
    openNotesModal,
    readNoteDetail,
    openVinylModal,
    playTrack,
    openMomentsModal,
    openMainMoment,
    openProfileModal,
    openGuestbookModal,
    submitGuestNote,
    approveGuestNote,
    deleteGuestNote,
    setAmbient,
    cycleAmbient,
    openKeypadModal,
    closeKeypadModal,
    submitKeypad,
    openB1DmModal,
    closeB1DmModal,
    submitB1Dm,
    setB1Env,
    setB1AdminTab,
    setB1RadarFilter,
    ignoreB1VisitorIp,
    toggleB1KeyFlag,
    saveMasterKeyConfig,
    genRandomKeyCode,
    addB1AccessKey,
    extendB1Key,
    deleteB1Key,
    copyB1KeyInvite,
    openMonitorModal,
    openArchiveModal,
    switchArchiveTab,
    openArchiveEditor,
    cancelArchiveEditor,
    replyToB1Comment,
    submitB1Comment,
    deleteB1Comment,
    submitB1Entry,
    deleteB1Entry,
    playB1Track,
    toggleB1Playback,
    _bindFloor(fn) {
      if (!_enterFloorFn && typeof fn === 'function') _enterFloorFn = fn;
      delete window.CabinUI._bindFloor;
    }
  };
})();
