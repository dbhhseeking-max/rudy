/* ==========================================================================
   CABIN UI, DATA FETCHING & PARENT BRIDGE (cabin/ui.js)
   ========================================================================== */
window.CabinUI = (() => {
  const _cabinQs = new URLSearchParams(window.location.search);
  const _defaultLocalOrigin = ['127.0.0.1', 'localhost'].includes(window.location.hostname)
    ? window.location.origin
    : 'https://upload.studyenglishwith.me';
  const API_BASE = String(_cabinQs.get('api') || _defaultLocalOrigin).replace(/\/+$/, '');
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

  async function fetchWithTimeout(url, options = {}, timeoutMs = 8500) {
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ac ? setTimeout(() => ac.abort(), timeoutMs) : null;
    try {
      return await fetch(url, { ...options, signal: ac ? ac.signal : undefined });
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  let _visitorAvatar = loadSavedAvatar();
  let visitorName = _visitorAvatar.name || '';
  let hasEnteredOnce = Boolean(_visitorAvatar.name);
  let _avCatTab = 'hair';

  function loadSavedAvatar() {
    try {
      const raw = localStorage.getItem(AVATAR_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (window.CabinAvatar) return window.CabinAvatar.normalizeAvatar(parsed);
        return { name: String(parsed.name || '').trim().slice(0, 20), gender: parsed.gender === 'boy' ? 'boy' : 'girl', skin: 2, hair: 0, hat: 0, glasses: 0, top: 0, bot: 0, shoe: 1 };
      }
    } catch (_e) {}
    return window.CabinAvatar ? { ...window.CabinAvatar.DEFAULT_AVATAR } : { name: '', gender: 'girl', skin: 2, hair: 0, hat: 0, glasses: 0, top: 0, bot: 0, shoe: 1 };
  }

  function getVisitorAvatarConfig() {
    return window.CabinAvatar ? window.CabinAvatar.normalizeAvatar({ ..._visitorAvatar, name: visitorName }) : { ..._visitorAvatar, name: visitorName };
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

  let _activeModalKind = '';
  let _artMoodFilter = 'ALL';
  let _momentViewMode = 'timeline';
  let _momentTagFilter = 'ALL';
  let _noteFolderFilter = 'ALL';
  let _noteSearchQuery = '';
  let _lbImages = [];
  let _lbIndex = 0;

  const SVG_PLAY = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>';
  const SVG_PAUSE = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>';
  const SVG_PREV = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="19 20 9 12 19 4 19 20"></polygon><line x1="5" y1="19" x2="5" y2="5"></line></svg>';
  const SVG_NEXT = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="5 4 15 12 5 20 5 4"></polygon><line x1="19" y1="5" x2="19" y2="19"></line></svg>';

  function blurIfInside(el) {
    try {
      if (el && document.activeElement && el.contains(document.activeElement)) {
        document.activeElement.blur();
      }
    } catch (_e) {}
  }

  function prevTrack() { sendToParent({ type: 'cozy-room-adjacent-track', dir: -1 }); }
  function nextTrack() { sendToParent({ type: 'cozy-room-adjacent-track', dir: 1 }); }
  function togglePlay() { sendToParent({ type: 'cozy-room-toggle-play' }); }

  function syncTopMusicHud() {
    const pill = document.getElementById('hud-top-player');
    const titleEl = document.getElementById('hud-track-name');
    const coverEl = document.getElementById('hud-music-cover');
    const playBtn = document.getElementById('hud-play-btn');
    if (!pill || !titleEl || !coverEl || !playBtn) return;

    const tr = parentState.activeTrack;
    if (tr) {
      pill.classList.add('is-show');
      pill.classList.toggle('is-playing', Boolean(parentState.isPlaying));
      titleEl.textContent = tr.title || 'Vinyl';
      playBtn.innerHTML = parentState.isPlaying ? SVG_PAUSE : SVG_PLAY;
      coverEl.classList.toggle('is-spinning', Boolean(parentState.isPlaying));
      if (tr.coverUrl) {
        coverEl.innerHTML = `<img src="${escapeHtml(tr.coverUrl)}" alt="" />`;
      } else {
        coverEl.textContent = '♪';
      }
      document.documentElement.style.setProperty('--aura-rgb', hexToRgb(tr.accent));
    } else {
      pill.classList.remove('is-show', 'is-playing');
    }
  }

  function openLightbox(images, index = 0) {
    if (!Array.isArray(images) || !images.length) return;
    _lbImages = images;
    _lbIndex = Math.max(0, Math.min(images.length - 1, Number(index) || 0));
    renderLightbox();
    const el = document.getElementById('cabin-lightbox');
    if (el) el.classList.add('is-open');
    syncModalHostState();
  }

  function openLightboxFromEl(imgEl) {
    if (!imgEl) return;
    const raw = imgEl.getAttribute('data-lb-list');
    const idx = Number(imgEl.getAttribute('data-lb-idx') || 0);
    if (raw) {
      try {
        const list = JSON.parse(raw);
        if (Array.isArray(list) && list.length) { openLightbox(list, idx); return; }
      } catch (_e) {}
    }
    if (imgEl.src) openLightbox([imgEl.src], 0);
  }

  function stepLightbox(dir) {
    if (_lbImages.length <= 1) return;
    _lbIndex = (_lbIndex + dir + _lbImages.length) % _lbImages.length;
    renderLightbox();
  }

  function renderLightbox() {
    const img = document.getElementById('cabin-lb-img');
    const cnt = document.getElementById('cabin-lb-count');
    const prev = document.getElementById('cabin-lb-prev');
    const next = document.getElementById('cabin-lb-next');
    if (img) img.src = _lbImages[_lbIndex] || '';
    if (cnt) cnt.textContent = `${_lbIndex + 1} / ${_lbImages.length}`;
    const multi = _lbImages.length > 1;
    if (prev) prev.style.display = multi ? 'inline-flex' : 'none';
    if (next) next.style.display = multi ? 'inline-flex' : 'none';
  }

  function closeLightbox() {
    const el = document.getElementById('cabin-lightbox');
    if (el) {
      blurIfInside(el);
      el.classList.remove('is-open');
    }
    syncModalHostState();
  }

  let _skyObservatoryOpen = false;
  let _b2DeskOpen = false;

  function isModalOpen() {
    const kp = document.getElementById('keypad-modal');
    const dm = document.getElementById('b1-dm-modal');
    const lb = document.getElementById('cabin-lightbox');
    return _skyObservatoryOpen ||
           _b2DeskOpen ||
           document.getElementById('avatar-modal').classList.contains('is-open') ||
           document.getElementById('content-modal').classList.contains('is-open') ||
           Boolean(kp && kp.classList.contains('is-open')) ||
           Boolean(dm && dm.classList.contains('is-open')) ||
           Boolean(lb && lb.classList.contains('is-open'));
  }

  function syncModalHostState() {
    const active = isModalOpen();
    document.body.classList.toggle('cabin-modal-open', active);
    if (window.CabinEngine && typeof window.CabinEngine.setPaused === 'function') {
      window.CabinEngine.setPaused(active);
    }
    sendToParent({ type: 'cozy-room-modal-state', open: active });
  }

  function syncVisitorAvatarHud() {
    const nameEl = document.getElementById('hud-avatar-name');
    const btnEl = document.getElementById('btn-avatar-hud');
    const hudCanvas = document.getElementById('hud-avatar-canvas');
    const label = visitorName || 'Visitor';
    if (nameEl) nameEl.textContent = label;
    if (btnEl) {
      btnEl.title = `${label} · 点击换装/改名`;
      btnEl.setAttribute('aria-label', `${label} · 形象与衣橱`);
    }
    if (hudCanvas && window.CabinAvatar) {
      window.CabinAvatar.ensureCoreAtlases(_visitorAvatar.gender || 'girl').then(() => {
        window.CabinAvatar.renderHeadshotToCanvas(hudCanvas, _visitorAvatar);
      });
    }
  }

  function renderAvatarStudio() {
    const av = window.CabinAvatar ? window.CabinAvatar.normalizeAvatar(_visitorAvatar) : _visitorAvatar;
    _visitorAvatar = av;
    const prevCanvas = document.getElementById('av-preview-canvas');
    if (prevCanvas && window.CabinAvatar) {
      window.CabinAvatar.ensureCoreAtlases(av.gender).then(() => {
        window.CabinAvatar.renderPreviewToCanvas(prevCanvas, av, 'idle');
      });
    }
    document.getElementById('av-gender-girl')?.classList.toggle('is-active', av.gender === 'girl');
    document.getElementById('av-gender-boy')?.classList.toggle('is-active', av.gender === 'boy');

    const skinHost = document.getElementById('av-skin-swatches');
    if (skinHost && window.CabinAvatar) {
      skinHost.innerHTML = window.CabinAvatar.SKIN_PALETTES.map((sk, idx) => `
        <button type="button" class="skin-swatch-btn ${av.skin === idx ? 'is-active' : ''}"
          style="background:${sk.swatch};" title="${escapeHtml(sk.name)}"
          onclick="CabinUI.selectAvatarSkin(${idx})"></button>
      `).join('');
    }

    const cats = [
      { k: 'hair', l: '💇 发型 (10)' },
      { k: 'hat', l: '🎩 帽子 (10+无)' },
      { k: 'glasses', l: '👓 眼镜 (10+无)' },
      { k: 'top', l: '🧥 上衣 (10)' },
      { k: 'bot', l: '👖 下装 (10)' },
      { k: 'shoe', l: '👟 鞋子 (10+赤足)' },
    ];
    const tabsHost = document.getElementById('av-cat-tabs');
    if (tabsHost) {
      tabsHost.innerHTML = cats.map(c => `
        <button type="button" class="mini-chip ${_avCatTab === c.k ? 'is-active' : ''}"
          onclick="CabinUI.setAvatarCatTab('${c.k}')">${c.l}</button>
      `).join('');
    }

    const gridHost = document.getElementById('av-item-grid');
    if (gridHost && window.CabinAvatar) {
      const L = window.CabinAvatar.LABELS;
      let items = [];
      if (_avCatTab === 'hair') items = L[`hair_${av.gender}`] || L.hair_girl;
      else if (_avCatTab === 'bot') items = L[`bot_${av.gender}`] || L.bot_girl;
      else items = L[_avCatTab] || [];

      const curIdx = Number(av[_avCatTab] || 0);
      gridHost.innerHTML = items.map((nm, idx) => `
        <button type="button" class="wardrobe-item-btn ${curIdx === idx ? 'is-active' : ''}"
          onclick="CabinUI.selectAvatarOption('${_avCatTab}', ${idx})">${idx === 0 && ['hat', 'glasses', 'shoe'].includes(_avCatTab) ? '○ ' : `${['hat', 'glasses', 'shoe'].includes(_avCatTab) ? idx : idx + 1}. `}${escapeHtml(nm)}</button>
      `).join('');
    }
  }

  function setAvatarGender(gender) {
    _visitorAvatar.gender = gender === 'boy' ? 'boy' : 'girl';
    renderAvatarStudio();
  }

  function selectAvatarSkin(idx) {
    _visitorAvatar.skin = Math.max(0, Math.min(9, Number(idx) || 0));
    renderAvatarStudio();
  }

  function setAvatarCatTab(cat) {
    _avCatTab = cat || 'hair';
    renderAvatarStudio();
  }

  function selectAvatarOption(cat, idx) {
    if (!['hair', 'hat', 'glasses', 'top', 'bot', 'shoe'].includes(cat)) return;
    _visitorAvatar[cat] = Number(idx) || 0;
    renderAvatarStudio();
  }

  function randomizeAvatar() {
    const r = (n) => Math.floor(Math.random() * n);
    _visitorAvatar = {
      ..._visitorAvatar,
      skin: r(10),
      hair: r(10),
      hat: Math.random() < 0.5 ? 0 : (1 + r(10)),
      glasses: Math.random() < 0.5 ? 0 : (1 + r(10)),
      top: r(10),
      bot: r(10),
      shoe: 1 + r(10),
    };
    renderAvatarStudio();
  }

  function openVisitorModal() {
    const modal = document.getElementById('avatar-modal');
    const nameIn = document.getElementById('av-name-input');
    if (nameIn) nameIn.value = visitorName || '';
    document.getElementById('btn-close-avatar-x').style.display = hasEnteredOnce ? 'inline-flex' : 'none';
    modal.classList.add('is-open');
    renderAvatarStudio();
    syncModalHostState();
  }

  function closeVisitorModal() {
    const modal = document.getElementById('avatar-modal');
    blurIfInside(modal);
    modal.classList.remove('is-open');
    syncModalHostState();
  }

  function confirmVisitor() {
    const inpEl = document.getElementById('av-name-input');
    const inp = inpEl ? inpEl.value.trim() : '';
    if (!inp) {
      showToast('请先输入你的专属名字 ✦');
      if (inpEl) inpEl.focus();
      return;
    }
    visitorName = inp.slice(0, 20);
    _visitorAvatar = window.CabinAvatar
      ? window.CabinAvatar.normalizeAvatar({ ..._visitorAvatar, name: visitorName })
      : { ..._visitorAvatar, name: visitorName };
    localStorage.setItem(AVATAR_KEY, JSON.stringify(_visitorAvatar));
    hasEnteredOnce = true;
    syncVisitorAvatarHud();
    closeVisitorModal();
    if (_rtFriendsCh && window.CabinEngine && typeof window.CabinEngine.getLocalSyncState === 'function') {
      broadcastPlayerState({ ...window.CabinEngine.getLocalSyncState(), _includeAv: true }, true);
    }
    showToast(`欢迎来到 Rudy 的小屋，${visitorName} ✦`);
  }

  function toggleVisitorBedHair() {
    const cur = window.CabinAvatar
      ? window.CabinAvatar.resolveFemaleBedHairStyle(_visitorAvatar)
      : (_visitorAvatar.bedHair || 'long');
    const next = cur === 'short' ? 'long' : 'short';
    _visitorAvatar = window.CabinAvatar
      ? window.CabinAvatar.normalizeAvatar({ ..._visitorAvatar, bedHair: next })
      : { ..._visitorAvatar, bedHair: next };
    try { localStorage.setItem(AVATAR_KEY, JSON.stringify(_visitorAvatar)); } catch (_e) {}
    syncVisitorAvatarHud();
    if (window.CabinEngine && typeof window.CabinEngine.getLocalSyncState === 'function') {
      broadcastPlayerState({ ...window.CabinEngine.getLocalSyncState(), _includeAv: true }, true);
    }
    showToast(next === 'short' ? '切换睡姿发型：短发 ✂' : '切换睡姿发型：长发 ✨');
    return next;
  }

  function openContentModal(kicker, title, bodyHtml, mainTarget = null, kind = '') {
    _activeModalKind = kind || '';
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
    syncModalHostState();
  }

  function closeContentModal() {
    _activeModalKind = '';
    const modal = document.getElementById('content-modal');
    blurIfInside(modal);
    modal.classList.remove('is-open');
    syncModalHostState();
  }

  async function loadNotes() {
    if (cache.notes) return cache.notes;
    const res = await fetchWithTimeout(`${API_BASE}/work-notes`, { cache: 'no-store' });
    cache.notes = await res.json().catch(() => ({ folders: [], notes: [] }));
    return cache.notes;
  }

  async function loadTracks() {
    if (cache.tracks) return cache.tracks;
    const res = await fetchWithTimeout(`${API_BASE}/art-music`, { cache: 'no-store' });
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
    const res = await fetchWithTimeout(`${API_BASE}/sb/rest/v1/moments?select=*&order=created_at.desc&limit=30`, { headers });
    const data = await res.json().catch(() => []);
    const list = Array.isArray(data) ? data : [];
    list.sort((a, b) => {
      const ap = Boolean(a.is_pinned), bp = Boolean(b.is_pinned);
      if (ap !== bp) return ap ? -1 : 1;
      return Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0);
    });
    cache.moments = list;
    return cache.moments;
  }

  async function loadGuestbook(force = false) {
    if (cache.guestbook && !force) return cache.guestbook;
    try {
      const headers = {};
      if (parentState.isAuthor && parentState.authToken) {
        headers['Authorization'] = `Bearer ${parentState.authToken}`;
      }
      const res = await fetchWithTimeout(`${API_BASE}/cabin-guestbook`, { headers, cache: 'no-store' });
      const data = await res.json().catch(() => ({ notes: [] }));
      cache.guestbook = Array.isArray(data.notes) ? data.notes : [];
    } catch (_e) {
      cache.guestbook = [];
    }
    renderGlassWallStickies();
    return cache.guestbook;
  }

  function syncGuestbookPendingDot() {
    const dot = document.getElementById('hud-gb-pending-dot');
    if (!dot) return;
    const hasPending = Boolean(parentState.isAuthor && (cache.guestbook || []).some(n => n.status === 'pending'));
    dot.classList.toggle('is-show', hasPending);
  }

  function renderGlassWallStickies() {
    syncGuestbookPendingDot();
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

  /* ---- Step 5: Obsidian Mini Notes ---- */
  function stripMarkdownForExcerpt(md) {
    return String(md || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, a, b) => b || a)
      .replace(/^>\s*\[![^\]]+\]\s*/gm, '')
      .replace(/^[#>\-\*\+\s]+/gm, '')
      .replace(/[`*_~=]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function renderMiniNoteInline(raw) {
    const codeTokens = [];
    let s = escapeHtml(raw);
    s = s.replace(/`([^`\n]+)`/g, (_m, c) => {
      codeTokens.push(`<code>${c}</code>`);
      return `@@NC_${codeTokens.length - 1}@@`;
    });
    s = s.replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/gi, (_m, alt, url) =>
      `<img src="${url}" alt="${alt}" loading="lazy" onclick="CabinUI.openLightbox(['${url}'], 0)" />`
    );
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi, (_m, label, url) =>
      `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`
    );
    s = s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, target, alias) =>
      `<button type="button" class="mini-wikilink" onclick="CabinUI.readNoteByTitle('${target.replace(/'/g, '&#39;')}')">${alias || target}</button>`
    );
    s = s.replace(/==([^=\n]+)==/g, '<mark class="mini-highlight">$1</mark>');
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^\*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    s = s.replace(/@@NC_(\d+)@@/g, (_m, i) => codeTokens[Number(i)] || '');
    return s;
  }

  function renderMiniNoteMarkdown(md) {
    const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
    let out = '', inCode = false, codeBuf = [], inUl = false, inOl = false;
    const closeLists = () => {
      if (inUl) { out += '</ul>'; inUl = false; }
      if (inOl) { out += '</ol>'; inOl = false; }
    };
    for (const line of lines) {
      if (line.trim().startsWith('```')) {
        closeLists();
        if (!inCode) { inCode = true; codeBuf = []; }
        else { out += `<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`; inCode = false; }
        continue;
      }
      if (inCode) { codeBuf.push(line); continue; }
      const trimmed = line.trim();
      if (!trimmed) { closeLists(); continue; }
      if (/^---+$/.test(trimmed)) { closeLists(); out += '<hr style="border:0;border-top:1px solid rgba(128,128,128,0.22);margin:1em 0;" />'; continue; }
      const hMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
      if (hMatch) {
        closeLists();
        const lvl = hMatch[1].length;
        out += `<h${lvl}>${renderMiniNoteInline(hMatch[2])}</h${lvl}>`;
        continue;
      }
      if (trimmed.startsWith('>')) {
        closeLists();
        const body = trimmed.replace(/^>\s*/, '').replace(/^\[!(\w+)\]\s*/i, (_m, t) => `**${t.toUpperCase()}** · `);
        out += `<blockquote>${renderMiniNoteInline(body)}</blockquote>`;
        continue;
      }
      const taskMatch = trimmed.match(/^[-*]\s+\[([ xX])\]\s+(.*)$/);
      if (taskMatch) {
        if (!inUl) { closeLists(); out += '<ul style="list-style:none;padding-left:0.2em;">'; inUl = true; }
        const chk = taskMatch[1].toLowerCase() === 'x' ? '☑' : '☐';
        out += `<li><span style="margin-right:6px;opacity:0.8;">${chk}</span>${renderMiniNoteInline(taskMatch[2])}</li>`;
        continue;
      }
      const ulMatch = trimmed.match(/^[-*+]\s+(.*)$/);
      if (ulMatch) {
        if (!inUl) { closeLists(); out += '<ul>'; inUl = true; }
        out += `<li>${renderMiniNoteInline(ulMatch[1])}</li>`;
        continue;
      }
      const olMatch = trimmed.match(/^\d+\.\s+(.*)$/);
      if (olMatch) {
        if (!inOl) { closeLists(); out += '<ol>'; inOl = true; }
        out += `<li>${renderMiniNoteInline(olMatch[1])}</li>`;
        continue;
      }
      closeLists();
      out += `<p>${renderMiniNoteInline(trimmed)}</p>`;
    }
    if (inCode) out += `<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`;
    closeLists();
    return out || '<p style="opacity:0.6;">Empty note.</p>';
  }

  async function openNotesModal() {
    openContentModal('STUDY DESK · OBSIDIAN MINI', 'Yield of Notes', '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);">Loading notes...</p>', { target: 'work' }, 'notes');
    try {
      await loadNotes();
      renderNotesListBody();
    } catch (_e) {
      document.getElementById('cm-body').innerHTML = '<p style="font-size:13px;color:#fb7185;">Could not load notes right now.</p>';
    }
  }

  function setNoteFolderFilter(folderId) {
    _noteFolderFilter = folderId || 'ALL';
    renderNotesListBody();
  }

  function setNoteSearchQuery(q) {
    _noteSearchQuery = String(q || '');
    renderNotesListBody(true);
  }

  function renderNotesListBody(keepFocus = false) {
    const body = document.getElementById('cm-body');
    if (!body) return;
    const vault = cache.notes || { folders: [], notes: [] };
    const folders = Array.isArray(vault.folders) ? vault.folders : [];
    const folderMap = new Map(folders.map(f => [String(f.id), f.name]));
    const allNotes = Array.isArray(vault.notes) ? [...vault.notes].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)) : [];

    const q = _noteSearchQuery.trim().toLowerCase();
    const filtered = allNotes.filter(n => {
      if (_noteFolderFilter !== 'ALL' && String(n.folderId || '') !== String(_noteFolderFilter)) return false;
      if (q) {
        const hay = `${n.title || ''} ${stripMarkdownForExcerpt(n.content || '')}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });

    const folderChips = [
      `<button type="button" class="mini-chip ${_noteFolderFilter === 'ALL' ? 'is-active' : ''}" onclick="CabinUI.setNoteFolderFilter('ALL')">All · ${allNotes.length}</button>`,
      ...folders.map(f => {
        const cnt = allNotes.filter(n => String(n.folderId || '') === String(f.id)).length;
        return `<button type="button" class="mini-chip ${String(_noteFolderFilter) === String(f.id) ? 'is-active' : ''}" onclick="CabinUI.setNoteFolderFilter('${escapeHtml(f.id)}')">${escapeHtml(f.name)} (${cnt})</button>`;
      })
    ].join('');

    const listCardsHtml = filtered.length === 0
      ? '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);text-align:center;padding:18px 0;">No matching notes.</p>'
      : filtered.slice(0, 35).map((n, idx) => {
          const isLatest = idx === 0 && !q && _noteFolderFilter === 'ALL';
          const fName = n.folderId ? (folderMap.get(String(n.folderId)) || '') : '';
          const excerpt = stripMarkdownForExcerpt(n.content || '').slice(0, 115);
          const minRead = Math.max(1, Math.round((n.content || '').length / 450));
          return `
            <div class="item-card ${isLatest ? 'is-latest' : ''}" style="cursor:pointer;" onclick="CabinUI.readNoteDetail('${escapeHtml(n.id)}')">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
                <span class="font-mono-code" style="font-size:10px;color:${isLatest ? 'var(--ios-accent-tint)' : 'var(--text-muted)'};">${isLatest ? '✦ LATEST UPDATE' : (fName ? escapeHtml(fName) : 'Note')}</span>
                <span class="font-mono-code" style="font-size:10px;color:var(--text-muted);">${minRead} min read</span>
              </div>
              <div class="font-serif-editorial" style="font-size:16.5px;line-height:1.35;">${escapeHtml(n.title || 'Untitled')}</div>
              ${excerpt ? `<div style="font-size:12px;color:var(--text-muted);margin-top:4px;line-height:1.55;">${escapeHtml(excerpt)}${excerpt.length >= 115 ? '…' : ''}</div>` : ''}
            </div>
          `;
        }).join('');

    if (keepFocus && document.getElementById('mini-note-list-slot')) {
      document.getElementById('mini-note-list-slot').innerHTML = listCardsHtml;
      return;
    }

    body.innerHTML = `
      <div class="ios-search-wrap">
        <span class="ios-search-icon" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7.5"></circle><line x1="20.5" y1="20.5" x2="16.4" y2="16.4"></line></svg>
        </span>
        <input id="mini-note-search" type="text" class="input-box" value="${escapeHtml(_noteSearchQuery)}" oninput="CabinUI.setNoteSearchQuery(this.value)" placeholder="Search notes by title or content..." />
      </div>
      ${folders.length ? `<div class="mini-chips-scroll">${folderChips}</div>` : ''}
      <div id="mini-note-list-slot" style="display:flex;flex-direction:column;gap:9px;">${listCardsHtml}</div>
    `;
  }

  function readNoteByTitle(title) {
    const vault = cache.notes || { notes: [] };
    const clean = String(title || '').trim().toLowerCase();
    const hit = (vault.notes || []).find(n => String(n.title || '').trim().toLowerCase() === clean);
    if (hit) readNoteDetail(hit.id);
    else showToast(`Note "${title}" not found.`);
  }

  function readNoteDetail(noteId) {
    const vault = cache.notes || { notes: [], folders: [] };
    const note = (vault.notes || []).find(n => String(n.id) === String(noteId));
    if (!note) return;
    const fObj = (vault.folders || []).find(f => String(f.id) === String(note.folderId));
    const kicker = fObj ? `OBSIDIAN MINI · ${fObj.name}` : 'OBSIDIAN MINI · READING';
    openContentModal(
      kicker,
      note.title || 'Untitled',
      `
        <div class="mini-bar-row">
          <button type="button" class="btn-ghost" onclick="CabinUI.openNotesModal()">← All Notes</button>
        </div>
        <div class="mini-note-reader" data-theme="dark">
          <div class="mini-md">${renderMiniNoteMarkdown(note.content || '')}</div>
        </div>
      `,
      { target: 'work', noteId: note.id },
      'note-detail'
    );
  }

  /* ---- Step 3: Mini Art (Vinyl Deck) ---- */
  async function openVinylModal() {
    openContentModal('VINYL DECK · ART MINI', 'Dreaming in Art', '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);">Loading vinyl archive...</p>', { target: 'art' }, 'vinyl');
    try {
      await loadTracks();
      renderVinylModalBody();
    } catch (_e) {
      document.getElementById('cm-body').innerHTML = '<p style="font-size:13px;color:#fb7185;">Could not load vinyl catalog.</p>';
    }
  }

  function setArtMoodFilter(mood) {
    _artMoodFilter = mood || 'ALL';
    renderVinylModalBody();
  }

  function renderVinylModalBody() {
    const body = document.getElementById('cm-body');
    if (!body) return;
    const tracks = Array.isArray(cache.tracks) ? cache.tracks : [];
    if (!tracks.length) {
      body.innerHTML = '<p style="font-size:13px;color:var(--text-muted);">No vinyl records yet.</p>';
      return;
    }

    const activeTrack = parentState.activeTrack || tracks[0];
    const activeId = parentState.activeTrack ? parentState.activeTrack.id : null;
    const isPlaying = Boolean(parentState.isPlaying && activeId);

    const moods = Array.from(new Set(tracks.map(t => String(t.mood || '').trim()).filter(Boolean)));
    const filtered = _artMoodFilter === 'ALL'
      ? tracks
      : tracks.filter(t => String(t.mood || '').trim().toLowerCase() === _artMoodFilter.toLowerCase());

    const deckCover = activeTrack && activeTrack.coverUrl
      ? `<img src="${escapeHtml(activeTrack.coverUrl)}" alt="" />`
      : `<span style="font-size:22px;">♪</span>`;

    const deckHtml = `
      <div class="mini-art-deck">
        <div class="mini-vinyl-stage">
          <div class="mini-vinyl-sleeve">${deckCover}</div>
          <div class="mini-vinyl-disc ${isPlaying ? 'is-spinning' : ''}"></div>
        </div>
        <div style="flex:1;min-width:0;">
          <div class="font-mono-code" style="font-size:10px;color:var(--ios-accent-tint);display:flex;align-items:center;gap:6px;letter-spacing:0.12em;">
            ${isPlaying ? '<span class="mini-eq"><span></span><span></span><span></span></span><span>NOW SPINNING</span>' : '<span>TURNTABLE READY</span>'}
          </div>
          <div class="font-serif-editorial" style="font-size:18px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml((activeTrack && activeTrack.title) || 'Select a Record')}</div>
          <div style="font-size:11.5px;color:var(--text-muted);margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml((activeTrack && activeTrack.artist) || 'Rudy')}${activeTrack && activeTrack.mood ? ' · ' + escapeHtml(activeTrack.mood) : ''}</div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
          <button type="button" class="mini-circle-btn" onclick="CabinUI.prevTrack()" title="Previous" aria-label="Previous">${SVG_PREV}</button>
          <button type="button" class="ios-primary-circle-btn" onclick="${activeId ? 'CabinUI.togglePlay()' : `CabinUI.playTrack('${escapeHtml(activeTrack.id)}')`}" title="Play / Pause" aria-label="Play or pause">${isPlaying ? SVG_PAUSE : SVG_PLAY}</button>
          <button type="button" class="mini-circle-btn" onclick="CabinUI.nextTrack()" title="Next" aria-label="Next">${SVG_NEXT}</button>
        </div>
      </div>
    `;

    const moodChipsHtml = moods.length > 1 ? `
      <div class="mini-chips-scroll">
        <button type="button" class="mini-chip ${_artMoodFilter === 'ALL' ? 'is-active' : ''}" onclick="CabinUI.setArtMoodFilter('ALL')">All · ${tracks.length}</button>
        ${moods.map(m => `<button type="button" class="mini-chip ${_artMoodFilter === m ? 'is-active' : ''}" onclick="CabinUI.setArtMoodFilter('${escapeHtml(m)}')">${escapeHtml(m)}</button>`).join('')}
      </div>
    ` : '';

    const rowsHtml = filtered.map(t => {
      const isCur = activeId === t.id;
      const isSpin = isCur && parentState.isPlaying;
      const thumb = t.coverUrl
        ? `<img src="${escapeHtml(t.coverUrl)}" loading="lazy" alt="" />`
        : `<span style="background:radial-gradient(circle at 30% 30%, ${escapeHtml(t.accent || '#522437')}, #11131a);width:100%;height:100%;display:flex;align-items:center;justify-content:center;">♪</span>`;
      return `
        <div class="mini-art-row ${isCur ? 'is-current' : ''}">
          <div class="mini-art-stage-sm">
            <div class="mini-art-thumb">${thumb}</div>
            <div class="mini-art-disc-peek"></div>
          </div>
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;gap:6px;">
              ${isSpin ? '<span class="mini-eq"><span></span><span></span><span></span></span>' : ''}
              <span class="font-serif-editorial" style="font-size:15.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(t.title || 'Untitled')}</span>
              ${isCur ? `<span class="font-mono-code" style="font-size:9px;padding:1px 6px;border-radius:9999px;background:var(--ios-accent-soft);color:var(--ios-accent-tint);flex-shrink:0;">ON DECK</span>` : ''}
            </div>
            <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">${escapeHtml(t.artist || 'Rudy')}${t.mood ? ' · ' + escapeHtml(t.mood) : ''}</div>
            ${t.review ? `<div class="mini-liner-quote">“${escapeHtml(t.review)}”</div>` : ''}
          </div>
          <button type="button" class="mini-circle-btn ${isCur ? 'is-active' : ''}" onclick="CabinUI.playTrack('${escapeHtml(t.id)}')" title="${isSpin ? 'Pause' : 'Play'}" aria-label="${isSpin ? 'Pause' : 'Play'}">
            ${isSpin ? SVG_PAUSE : SVG_PLAY}
          </button>
        </div>
      `;
    }).join('');

    body.innerHTML = `${deckHtml}${moodChipsHtml}<div style="display:flex;flex-direction:column;gap:8px;">${rowsHtml}</div>`;
  }

  function playTrack(trackId) {
    sendToParent({ type: 'cozy-room-play-track', trackId });
  }

  /* ---- Step 4: Mini Moments ---- */
  function extractMiniMomentTags(p) {
    const out = new Set();
    const loc = String((p && p.location) || '').trim();
    if (loc) {
      loc.split(/[\s,，]+/).forEach(tok => {
        const clean = tok.replace(/^#+/, '').trim();
        if (clean) out.add(`#${clean}`);
      });
    }
    const content = String((p && p.content) || '');
    const re = /(?:^|[\s(>])#([A-Za-z0-9_\-\u4e00-\u9fa5]{1,40})/g;
    let m;
    while ((m = re.exec(content)) !== null) {
      if (m[1]) out.add(`#${m[1]}`);
    }
    return Array.from(out);
  }

  function renderMiniMomentRichText(raw) {
    if (!raw) return '';
    const codeTokens = [];
    let s = escapeHtml(raw);
    s = s.replace(/`([^`\n]+)`/g, (_m, c) => {
      codeTokens.push(`<code style="padding:1px 5px;border-radius:5px;background:rgba(255,255,255,0.1);font-family:'JetBrains Mono',monospace;font-size:0.86em;">${c}</code>`);
      return `@@MC_${codeTokens.length - 1}@@`;
    });
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi, (_m, label, url) =>
      `<a href="${url}" target="_blank" rel="noopener noreferrer" style="color:var(--ios-accent-tint);text-decoration:underline;text-underline-offset:3px;">${label}</a>`
    );
    s = s.replace(/==([^=\n]+)==/g, '<mark class="mini-highlight">$1</mark>');
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^\*])\*([^*\n]+)\*(?!\*)/g, '$1<em style="opacity:0.92;">$2</em>');
    s = s.replace(/~~([^~\n]+)~~/g, '<del style="opacity:0.55;">$1</del>');
    s = s.replace(/(^|[\s(>])#([A-Za-z0-9_\-\u4e00-\u9fa5]{1,40})/g, (_m, pre, w) =>
      `${pre}<button type="button" class="mini-inline-tag" onclick="CabinUI.setMomentTagFilter('#${w}')">#${w}</button>`
    );
    s = s.replace(/@@MC_(\d+)@@/g, (_m, i) => codeTokens[Number(i)] || '');
    return s;
  }

  async function openMomentsModal() {
    openContentModal('PHOTO WALL · MOMENTS MINI', 'Unscripted Moments', '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);">Loading moments...</p>', { target: 'moment' }, 'moments');
    try {
      const posts = await loadMoments();
      // Preload notes/tracks lazily only if any moment references them
      const tasks = [];
      if (posts.some(p => p.linked_note_id) && !cache.notes) tasks.push(loadNotes().catch(() => null));
      if (posts.some(p => p.linked_track_id) && !cache.tracks) tasks.push(loadTracks().catch(() => null));
      if (tasks.length) await Promise.all(tasks);
      renderMomentsModalBody();
    } catch (_e) {
      document.getElementById('cm-body').innerHTML = '<p style="font-size:13px;color:#fb7185;">Could not load moments.</p>';
    }
  }

  function setMomentViewMode(mode) {
    _momentViewMode = mode === 'photos' ? 'photos' : 'timeline';
    renderMomentsModalBody();
  }

  function setMomentTagFilter(tag) {
    const next = (!tag || tag === 'ALL' || _momentTagFilter.toLowerCase() === String(tag).toLowerCase()) ? 'ALL' : String(tag);
    _momentTagFilter = next;
    renderMomentsModalBody();
  }

  function renderMomentsModalBody() {
    const body = document.getElementById('cm-body');
    if (!body) return;
    const posts = Array.isArray(cache.moments) ? cache.moments : [];
    if (!posts.length) {
      body.innerHTML = '<p style="font-size:13px;color:var(--text-muted);">No moments posted yet.</p>';
      return;
    }

    const tagCounts = new Map();
    posts.forEach(p => extractMiniMomentTags(p).forEach(t => {
      const k = t.toLowerCase();
      const cur = tagCounts.get(k);
      tagCounts.set(k, { label: cur ? cur.label : t, count: (cur ? cur.count : 0) + 1 });
    }));
    const tagList = Array.from(tagCounts.values()).sort((a, b) => b.count - a.count);

    const filtered = _momentTagFilter === 'ALL'
      ? posts
      : posts.filter(p => extractMiniMomentTags(p).some(t => t.toLowerCase() === _momentTagFilter.toLowerCase()));

    const allPhotos = [];
    filtered.forEach(p => {
      const urls = Array.isArray(p.media_urls) ? p.media_urls : [];
      urls.filter(u => !/\.(mp4|webm|mov)(\?|$)/i.test(u)).forEach(u => {
        allPhotos.push({ url: u, date: (p.created_at || '').slice(5, 10) });
      });
    });

    const topBar = `
      <div class="mini-bar-row">
        <div class="b1-seg-bar">
          <button type="button" class="b1-seg-btn ${_momentViewMode === 'timeline' ? 'is-active' : ''}" onclick="CabinUI.setMomentViewMode('timeline')">Timeline</button>
          <button type="button" class="b1-seg-btn ${_momentViewMode === 'photos' ? 'is-active' : ''}" onclick="CabinUI.setMomentViewMode('photos')">Photos (${allPhotos.length})</button>
        </div>
        ${_momentTagFilter !== 'ALL' ? `<button type="button" class="mini-chip is-active" onclick="CabinUI.setMomentTagFilter('ALL')">${escapeHtml(_momentTagFilter)} ✕</button>` : ''}
      </div>
      ${tagList.length ? `
        <div class="mini-chips-scroll">
          <button type="button" class="mini-chip ${_momentTagFilter === 'ALL' ? 'is-active' : ''}" onclick="CabinUI.setMomentTagFilter('ALL')">All · ${posts.length}</button>
          ${tagList.slice(0, 12).map(t => `<button type="button" class="mini-chip ${_momentTagFilter.toLowerCase() === t.label.toLowerCase() ? 'is-active' : ''}" onclick="CabinUI.setMomentTagFilter('${escapeHtml(t.label)}')">${escapeHtml(t.label)} · ${t.count}</button>`).join('')}
        </div>
      ` : ''}
    `;

    if (_momentViewMode === 'photos') {
      const lbListAttr = escapeHtml(JSON.stringify(allPhotos.map(x => x.url)));
      const wallHtml = allPhotos.length === 0
        ? '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);text-align:center;padding:24px 0;">No photos in this filter.</p>'
        : `<div class="mini-photo-wall">${allPhotos.map((ph, idx) => `
            <div class="mini-photo-tile">
              <img src="${escapeHtml(ph.url)}" data-lb-list="${lbListAttr}" data-lb-idx="${idx}" loading="lazy" alt="" onclick="CabinUI.openLightboxFromEl(this)" />
              <span class="mini-photo-date font-mono-code">${escapeHtml(ph.date)}</span>
            </div>
          `).join('')}</div>`;
      body.innerHTML = `${topBar}${wallHtml}`;
      return;
    }

    const notesArr = (cache.notes && Array.isArray(cache.notes.notes)) ? cache.notes.notes : [];
    const tracksArr = Array.isArray(cache.tracks) ? cache.tracks : [];

    const cardsHtml = filtered.map(p => {
      const media = Array.isArray(p.media_urls) ? p.media_urls : [];
      const videos = media.filter(u => /\.(mp4|webm|mov)(\?|$)/i.test(u));
      const imgs = media.filter(u => !/\.(mp4|webm|mov)(\?|$)/i.test(u));
      const tags = extractMiniMomentTags(p);
      const lbAttr = escapeHtml(JSON.stringify(imgs));

      let mediaHtml = '';
      if (videos.length) {
        mediaHtml += videos.map(v => `<video src="${escapeHtml(v)}" controls playsinline preload="metadata" style="width:100%;max-height:240px;border-radius:12px;background:#000;"></video>`).join('');
      }
      if (imgs.length === 1) {
        mediaHtml += `<div class="mini-media-1"><img src="${escapeHtml(imgs[0])}" data-lb-list="${lbAttr}" data-lb-idx="0" loading="lazy" alt="" onclick="CabinUI.openLightboxFromEl(this)" /></div>`;
      } else if (imgs.length === 2 || imgs.length === 4) {
        mediaHtml += `<div class="mini-media-2">${imgs.map((u, i) => `<img src="${escapeHtml(u)}" data-lb-list="${lbAttr}" data-lb-idx="${i}" loading="lazy" alt="" onclick="CabinUI.openLightboxFromEl(this)" />`).join('')}</div>`;
      } else if (imgs.length > 0) {
        mediaHtml += `<div class="mini-media-3">${imgs.slice(0, 9).map((u, i) => `<img src="${escapeHtml(u)}" data-lb-list="${lbAttr}" data-lb-idx="${i}" loading="lazy" alt="" onclick="CabinUI.openLightboxFromEl(this)" />`).join('')}</div>`;
      }

      let linkedHtml = '';
      if (p.linked_note_id) {
        const note = notesArr.find(n => String(n.id) === String(p.linked_note_id));
        if (note) {
          linkedHtml += `
            <div class="mini-linked-box" style="cursor:pointer;" onclick="CabinUI.readNoteDetail('${escapeHtml(note.id)}')">
              <div style="min-width:0;">
                <div class="font-mono-code" style="font-size:10px;color:var(--ios-accent-tint);">LINKED NOTE</div>
                <div class="font-serif-editorial" style="font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(note.title || 'Untitled')}</div>
              </div>
              <span class="font-mono-code" style="font-size:11px;color:var(--text-muted);flex-shrink:0;">Read →</span>
            </div>
          `;
        }
      }
      if (p.linked_track_id) {
        const tr = tracksArr.find(t => String(t.id) === String(p.linked_track_id));
        if (tr) {
          const isCur = parentState.activeTrack && parentState.activeTrack.id === tr.id && parentState.isPlaying;
          linkedHtml += `
            <div class="mini-linked-box">
              <div style="min-width:0;">
                <div class="font-mono-code" style="font-size:10px;color:var(--ios-accent-tint);">♪ LINKED VINYL</div>
                <div class="font-serif-editorial" style="font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(tr.title || 'Untitled')} · ${escapeHtml(tr.artist || 'Rudy')}</div>
              </div>
              <button type="button" class="mini-circle-btn ${isCur ? 'is-active' : ''}" onclick="CabinUI.playTrack('${escapeHtml(tr.id)}')" aria-label="${isCur ? 'Pause' : 'Play'}">${isCur ? SVG_PAUSE : SVG_PLAY}</button>
            </div>
          `;
        }
      }

      const likes = Math.min(8, Math.max(0, Number(p.likes_count) || 0));
      return `
        <div class="mini-moment-card ${p.is_pinned ? 'is-pinned' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
              <span class="mini-date-dot"></span>
              <span class="font-mono-code" style="font-size:10.5px;color:var(--text-muted);">${escapeHtml(formatBeijingShort(p.created_at))}</span>
              ${p.is_pinned ? '<span class="font-mono-code" style="font-size:9.5px;padding:1px 7px;border-radius:9999px;background:var(--ios-accent-soft);color:var(--ios-accent-tint);">PINNED</span>' : ''}
            </div>
            <button type="button" class="btn-ghost" style="padding:3px 9px;font-size:10.5px;" onclick="CabinUI.openMainMoment('${escapeHtml(p.id)}')" title="Open in Main Site">↗</button>
          </div>
          ${p.content ? `<div class="mini-moment-text">${renderMiniMomentRichText(p.content)}</div>` : ''}
          ${mediaHtml}
          ${linkedHtml}
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:6px;border-top:1px solid var(--glass-divider);">
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${tags.map(t => `<button type="button" class="mini-inline-tag" onclick="CabinUI.setMomentTagFilter('${escapeHtml(t)}')">${escapeHtml(t)}</button>`).join('')}
            </div>
            <span class="font-mono-code" style="font-size:10.5px;color:var(--text-muted);">${likes > 0 ? `♥ ${likes}` : ''}</span>
          </div>
        </div>
      `;
    }).join('');

    body.innerHTML = `${topBar}<div style="display:flex;flex-direction:column;gap:10px;">${cardsHtml}</div>`;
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
        <div class="mini-profile-hero">
          <img src="${escapeHtml(cfg.avatarUrl || '../avatar.jpg')}" alt="Rudy" style="width:58px;height:58px;border-radius:9999px;object-fit:cover;border:1.5px solid var(--ios-glass-border);box-shadow:0 6px 16px rgba(0,0,0,0.22);flex-shrink:0;" />
          <div style="min-width:0;">
            <div class="font-serif-editorial" style="font-size:20px;line-height:1.2;">Rudy</div>
            <div style="font-size:12.5px;color:var(--text-muted);margin-top:4px;line-height:1.5;">${escapeHtml(quote)}</div>
          </div>
        </div>
        ${tags.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">${tags.map(t => `<span class="mini-chip">${escapeHtml(t.label)}</span>`).join('')}</div>` : ''}
        <div class="item-card" style="display:flex;flex-direction:column;gap:9px;">
          <div class="font-mono-code" style="font-size:10px;letter-spacing:0.14em;color:var(--ios-accent-tint);">WINDOW AMBIENT SOUNDSCAPE</div>
          <div class="b1-seg-bar">
            ${['off', 'rain', 'wind', 'fire'].map(m => `
              <button type="button" class="b1-seg-btn ${parentState.ambientMode === m ? 'is-active' : ''}" onclick="CabinUI.setAmbient('${m}');CabinUI.openProfileModal();">
                ${m === 'off' ? 'Off' : (m === 'rain' ? 'Rain' : (m === 'wind' ? 'Wind' : 'Fireplace'))}
              </button>
            `).join('')}
          </div>
        </div>
      `,
      { target: 'profile' },
      'profile'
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
                <span class="font-mono-code" style="font-size:10px;font-weight:600;color:var(--ios-accent-tint);">${escapeHtml(n.author_name || 'Visitor')}</span>
                ${parentState.isAuthor ? `<button type="button" class="btn-ghost is-danger" style="padding:2px 6px;" onclick="CabinUI.deleteGuestNote('${escapeHtml(n.id)}')">✕</button>` : ''}
              </div>
              <div>${escapeHtml(n.content)}</div>
            </div>
          `).join('')}
        </div>
      `
      : '<p style="font-size:12px;color:var(--text-muted);">No visitor notes yet — be the first to stick one on the glass wall!</p>';

    document.getElementById('cm-body').innerHTML = `
      <form onsubmit="CabinUI.submitGuestNote(event)" class="item-card" style="display:flex;flex-direction:column;gap:8px;">
        <input id="gb-hp" type="text" tabindex="-1" autocomplete="off" style="display:none;" />
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input id="gb-name" type="text" maxlength="24" class="input-box" style="max-width:140px;" value="${escapeHtml(visitorName)}" placeholder="Your name" />
          <input id="gb-text" type="text" maxlength="160" required class="input-box" style="flex:1;min-width:160px;" placeholder="Leave a sticky note (max 160 chars, 1/day)..." />
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span id="gb-status" class="font-mono-code" style="font-size:10px;color:var(--text-muted);">Shown after Rudy approves · 15 daily slots</span>
          <button id="gb-submit-btn" type="submit" class="btn-primary" style="border-radius:9999px;">Stick Note ↵</button>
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
    const next = order[(order.indexOf(parentState.ambientMode) + 1) % order.length];
    const labels = { off: 'Ambient: Off', rain: 'Ambient: Rain', wind: 'Ambient: Wind', fire: 'Ambient: Fireplace' };
    setAmbient(next);
    showToast(labels[next] || 'Ambient updated');
  }

  const AMBIENT_SVGS = {
    off: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"></path></svg>',
    rain: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"></path><path d="M16 14v6"></path><path d="M8 14v6"></path><path d="M12 16v6"></path></svg>',
    wind: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2"></path><path d="M9.6 4.6A2 2 0 1 1 11 8H2"></path><path d="M12.6 19.4A2 2 0 1 0 14 16H2"></path></svg>',
    fire: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"></path></svg>'
  };

  function syncAmbientHud() {
    const btn = document.getElementById('btn-ambient-toggle');
    const icon = document.getElementById('ambient-icon');
    if (!btn || !icon) return;
    const map = {
      off: { s: AMBIENT_SVGS.off, t: 'Ambient Sound: Off', on: false },
      rain: { s: AMBIENT_SVGS.rain, t: 'Ambient Sound: Rain', on: true },
      wind: { s: AMBIENT_SVGS.wind, t: 'Ambient Sound: Wind', on: true },
      fire: { s: AMBIENT_SVGS.fire, t: 'Ambient Sound: Fireplace', on: true }
    };
    const cur = map[parentState.ambientMode] || map.off;
    icon.innerHTML = cur.s;
    btn.title = cur.t;
    btn.setAttribute('aria-label', cur.t);
    btn.classList.toggle('is-active', cur.on);
  }

  function applyGlassOpacityFromState(rawPct) {
    if (rawPct === undefined || rawPct === null) return;
    const pct = Math.max(15, Math.min(95, Math.round(Number(rawPct) || 68)));
    const root = document.documentElement;
    root.style.setProperty('--glass-alpha', (pct / 100).toFixed(2));
    root.style.setProperty('--glass-card-alpha', (pct / 100).toFixed(2));
    root.style.setProperty('--glass-nav-alpha', Math.max(0.12, Math.min(0.92, (pct * 0.88) / 100)).toFixed(2));
    root.style.setProperty('--glass-light-pill-alpha', Math.max(0.28, Math.min(0.96, (pct * 0.92 + 16) / 100)).toFixed(2));
  }

  function hexToRgb(hex) {
    const c = String(hex || '').replace('#', '').trim();
    if (!/^[0-9a-fA-F]{6}$/.test(c)) return '10, 132, 255';
    return `${parseInt(c.slice(0, 2), 16)}, ${parseInt(c.slice(2, 4), 16)}, ${parseInt(c.slice(4, 6), 16)}`;
  }

  window.addEventListener('message', (e) => {
    if (!e || !e.data || e.data.type !== 'cozy-room-state') return;
    parentState = { ...parentState, ...e.data };
    document.body.classList.toggle('is-playing', Boolean(parentState.isPlaying));
    applyGlassOpacityFromState(parentState.glassOpacity);

    syncTopMusicHud();
    syncAmbientHud();
    syncGuestbookPendingDot();
    if (_activeModalKind === 'vinyl' && document.getElementById('content-modal').classList.contains('is-open')) {
      renderVinylModalBody();
    } else if (_activeModalKind === 'moments' && document.getElementById('content-modal').classList.contains('is-open')) {
      renderMomentsModalBody();
    }
  });

  const _b1BlobCache = new Map();
  const B1_SESSION_STORAGE_KEY = 'rudy_b1_session_v1';
  const B1_GROUP_SEEN_KEY = 'rudy_b1_group_seen_v1';
  const B1_SENTINEL_DOTS = '••••••••';
  let _b1Passcode = '';
  let _b1SessionToken = '';
  let _keypadPrefilledToken = '';
  let _b1Session = { role: '', label: '', keyId: '', canComment: false, canMessage: false, canUseFacilities: false, canShareBed: false, canAscend: false };
  let _dmUnreadTotal = 0;
  let _groupHasUnread = false;
  let _b1VaultCache = null;
  let _b1KeysCache = null;
  let _b1ArchiveTab = 'moments'; // 'moments' | 'notes' | 'vinyl'
  let _b1EditorState = null; // null | { tab, id }
  let _b1AdminTab = 'radar'; // 'radar' | 'keys' | 'transfer' | 'pending'
  let _b1RadarFilter = 'all'; // 'all' | 'b1' | 'fail'
  let _b1RadarLogs = [];
  let _b1RadarSummary = { todayVisits: 0, todayUniqueIps: 0 };
  let _expandedVinylComments = new Set();
  let _transferDir = 'to-b1'; // 'to-b1' | 'to-public'
  let _transferType = 'art'; // 'art' | 'moment' | 'note'
  let _publicTransferList = null;
  let _transferBusyId = '';
  let _b1Audio = null;
  let _b1ActiveTrack = null;
  let _b1IsPlaying = false;
  let _b1NpCoverUrl = '';
  let _kState = 1;
  let _kTimer = null;
  let _enterFloorFn = null;

  const RUDY_POSE_META = {
    idle:     { icon: '🌙', label: '在地下室放松中', sprite: 'idle', room: 'B1' },
    desk:     { icon: '💻', label: '在工作台写东西', sprite: 'desk', room: 'B1' },
    sleep:    { icon: '💤', label: '在床上休息',     sprite: 'sleep', room: 'B1' },
    bed_read: { icon: '📖', label: '在床上靠坐看书', sprite: 'bed_read', room: 'B1' },
    music:    { icon: '🎧', label: '在听私藏黑胶',   sprite: 'music', room: 'B1' },
    shower:   { icon: '🚿', label: '正在淋浴间洗澡', sprite: 'shower', room: 'B1_BATH' },
    toilet:   { icon: '📱', label: '在卫生间摸鱼',   sprite: 'toilet', room: 'B1_BATH' },
    mirror:   { icon: '✨', label: '在镜前整理仪容', sprite: 'mirror', room: 'B1_BATH' }
  };

  let _rudyStatus = { pose: 'idle', room: 'B1', note: '', updatedAt: '' };
  let _statusSyncTimer = null;
  let _statusPollTimer = null;
  let _b1TrackedThisVisit = false;
  let _hvacMode = 'fresh'; // 'off' | 'fresh' | 'forest' | 'warm'
  let _hvacAudioOn = false;
  let _hvacAudioCtx = null;
  let _hvacAudioGain = null;
  let _hvacBiquad = null;
  let _rudyDialogueHtml = '';

  function isAuthor() {
    return Boolean(parentState.isAuthor && parentState.authToken);
  }

  function canB1Comment() {
    return isAuthor() || Boolean(_b1Session.canComment);
  }

  function canB1Message() {
    return isAuthor() || Boolean(_b1Session.canMessage);
  }

  function canUseB1Facilities() {
    return isAuthor() || Boolean(_b1Session.canUseFacilities);
  }

  function canShareBed() {
    if (isAuthor()) return true;
    return _b1Session.role === 'friend' && Boolean(_b1Session.canShareBed || /^jun$/i.test(String(_b1Session.label || '')));
  }

  function canAscendToSky() {
    return isAuthor() || Boolean(_b1Session.canAscend);
  }

  function canEnterB2() {
    return canShareBed();
  }

  function buildAuthHandoff() {
    const assetsBase = window.CabinAvatar ? window.CabinAvatar.getAssetsBase() : '';
    return {
      apiBase: API_BASE,
      assetsBase,
      passcode: _b1Passcode || '',
      sessionToken: _b1SessionToken || '',
      authToken: parentState.authToken || '',
      isAuthor: isAuthor(),
      canEnterB2: canEnterB2(),
      role: isAuthor() ? 'admin' : (_b1Session.role || ''),
      identityLabel: isAuthor() ? 'Rudy' : (_b1Session.label || visitorName || 'Visitor'),
      avatarCfg: getVisitorAvatarConfig(),
    };
  }

  function openB2DeskModal(initialTab = 'notes') {
    if (!canEnterB2()) {
      showToast('B2 私密桌台仅对 Rudy 与专属同伴开放 🔒');
      return;
    }
    const overlay = document.getElementById('b2-desk-overlay');
    const frame = document.getElementById('b2-desk-frame');
    if (!overlay || !frame) return;
    try {
      sessionStorage.setItem('rudy_cabin_b2_handoff_v1', JSON.stringify(buildAuthHandoff()));
    } catch (_e) {}
    _b2DeskOpen = true;
    stopHvacAudio();
    overlay.classList.add('is-open');
    const tab = initialTab === 'moments' ? 'moments' : 'notes';
    const q = new URLSearchParams({ v: '20261207-2', tab });
    try {
      const parentQs = new URLSearchParams(window.location.search);
      if (parentQs.get('api')) q.set('api', parentQs.get('api'));
      if (parentQs.get('assets')) q.set('assets', parentQs.get('assets'));
    } catch (_e) {}
    frame.src = `./b2-desk.html?${q.toString()}`;
    syncModalHostState();
  }

  function closeB2DeskModal() {
    const overlay = document.getElementById('b2-desk-overlay');
    const frame = document.getElementById('b2-desk-frame');
    _b2DeskOpen = false;
    if (overlay) overlay.classList.remove('is-open');
    if (frame) frame.src = 'about:blank';
    syncModalHostState();
  }

  function openSkyObservatory() {
    if (!canAscendToSky()) {
      showToast('RF 屋顶电梯暂未对当前钥匙授权');
      return;
    }
    const overlay = document.getElementById('sky-frame-overlay');
    const frame = document.getElementById('sky-frame');
    if (!overlay || !frame) return;
    try {
      const assetsBase = window.CabinAvatar ? window.CabinAvatar.getAssetsBase() : '';
      const handoff = {
        apiBase: API_BASE,
        assetsBase,
        passcode: _b1Passcode || '',
        sessionToken: _b1SessionToken || '',
        authToken: parentState.authToken || '',
        isAuthor: isAuthor(),
        identityLabel: _b1Session.label || visitorName || 'Visitor',
        avatarCfg: getVisitorAvatarConfig(),
      };
      sessionStorage.setItem('rudy_cabin_sky_handoff_v1', JSON.stringify(handoff));
    } catch (_e) {}
    _skyObservatoryOpen = true;
    stopHvacAudio();
    overlay.classList.add('is-open');
    const q = new URLSearchParams({ v: '20261203-1' });
    try {
      const parentQs = new URLSearchParams(window.location.search);
      if (parentQs.get('api')) q.set('api', parentQs.get('api'));
      if (parentQs.get('assets')) q.set('assets', parentQs.get('assets'));
    } catch (_e) {}
    frame.src = `./sky.html?${q.toString()}`;
    syncModalHostState();
  }

  function closeSkyObservatory() {
    const overlay = document.getElementById('sky-frame-overlay');
    const frame = document.getElementById('sky-frame');
    _skyObservatoryOpen = false;
    if (overlay) overlay.classList.remove('is-open');
    if (frame) frame.src = 'about:blank';
    syncModalHostState();
  }

  function getRudyStatus() {
    return { ..._rudyStatus };
  }

  function syncHudB1StatusPill(showOnB1) {
    const pill = document.getElementById('hud-b1-status-pill');
    const txt = document.getElementById('hud-b1-status-text');
    if (!pill || !txt) return;
    if (!showOnB1) {
      pill.style.display = 'none';
      return;
    }
    const meta = RUDY_POSE_META[_rudyStatus.pose] || RUDY_POSE_META.idle;
    const label = _rudyStatus.note ? _rudyStatus.note.slice(0, 18) : meta.label;
    txt.textContent = `Rudy · ${meta.icon} ${label}`;
    pill.style.display = 'inline-flex';
  }

  function loadPersistedB1Session() {
    try {
      const raw = localStorage.getItem(B1_SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.sessionToken || !['friend', 'master'].includes(parsed.role)) return null;
      return parsed;
    } catch (_e) {
      return null;
    }
  }

  function savePersistedB1Session(sessionToken, role, label, keyId = '', canAscend = false) {
    if (!sessionToken || !['friend', 'master'].includes(role) || isAuthor()) return;
    try {
      localStorage.setItem(B1_SESSION_STORAGE_KEY, JSON.stringify({
        sessionToken,
        role,
        label: String(label || '').slice(0, 32),
        keyId: String(keyId || ''),
        canAscend: Boolean(canAscend),
        savedAt: Date.now()
      }));
    } catch (_e) {}
  }

  function forgetPersistedB1Session(silent = false) {
    try { localStorage.removeItem(B1_SESSION_STORAGE_KEY); } catch (_e) {}
    if (!silent) {
      showToast('已清除本设备的 Friend 记忆钥匙');
      if (document.getElementById('b1-dm-modal')?.classList.contains('is-open') && _phoneView === 'home') {
        renderPhoneScreen();
      }
    }
  }

  function updatePhoneUnreadHud() {
    const badge = document.getElementById('b1-phone-badge');
    if (!badge) return;
    const total = Math.max(0, Number(_dmUnreadTotal) || 0) + (_groupHasUnread ? 1 : 0);
    if (total > 0) {
      badge.textContent = _dmUnreadTotal > 0 ? String(_dmUnreadTotal > 99 ? '99+' : _dmUnreadTotal) : '•';
      badge.classList.add('is-show');
    } else {
      badge.textContent = '';
      badge.classList.remove('is-show');
    }
  }

  async function fetchRudyStatus() {
    if (!isAuthor() && !_b1Passcode && !_b1SessionToken) return null;
    try {
      const res = await fetchWithTimeout(`${API_BASE}/cabin-status`, {
        headers: getB1AuthHeaders(),
        cache: 'no-store'
      });
      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      const st = (data && data.status && typeof data.status === 'object') ? data.status : data;
      if (st && typeof st === 'object') {
        const nextPose = RUDY_POSE_META[st.pose] ? st.pose : 'idle';
        const nextRoom = (st.room === 'B1_BATH' || st.room === 'B1' || st.room === '1F') ? st.room : 'B1';
        _rudyStatus = {
          pose: nextPose,
          room: nextRoom,
          note: String(st.note || '').slice(0, 48),
          updatedAt: String(st.updatedAt || '')
        };
        const floor = window.CabinEngine && typeof window.CabinEngine.getFloor === 'function' ? window.CabinEngine.getFloor() : '1F';
        syncHudB1StatusPill(floor === 'B1' || floor === 'B1_BATH');
      }
      if (data && data.unread && canB1Message()) {
        _dmUnreadTotal = Math.max(0, Number(data.unread.dm) || 0);
        const latestGrp = String(data.unread.groupLatestAt || '');
        const seenGrp = localStorage.getItem(B1_GROUP_SEEN_KEY) || '';
        _groupHasUnread = Boolean(latestGrp && (!seenGrp || Date.parse(latestGrp) > Date.parse(seenGrp)));
        updatePhoneUnreadHud();
      }
      return _rudyStatus;
    } catch (_e) {
      return null;
    }
  }

  function scheduleAuthorStatusSync(pose, room, customNote) {
    if (!isAuthor()) return;
    const validPose = RUDY_POSE_META[pose] ? pose : 'idle';
    const validRoom = (room === 'B1_BATH' || room === 'B1' || room === '1F') ? room : 'B1';
    const nextNote = customNote !== undefined ? String(customNote || '').slice(0, 48) : _rudyStatus.note;
    _rudyStatus = {
      pose: validPose,
      room: validRoom,
      note: nextNote,
      updatedAt: new Date().toISOString()
    };
    const floor = window.CabinEngine && typeof window.CabinEngine.getFloor === 'function' ? window.CabinEngine.getFloor() : '1F';
    syncHudB1StatusPill(floor === 'B1' || floor === 'B1_BATH' || floor === 'B2');

    clearTimeout(_statusSyncTimer);
    _statusSyncTimer = setTimeout(async () => {
      try {
        await fetch(`${API_BASE}/cabin-status`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${parentState.authToken}`
          },
          body: JSON.stringify({
            pose: _rudyStatus.pose,
            room: _rudyStatus.room,
            note: _rudyStatus.note
          })
        });
      } catch (_e) {}
    }, 450);
  }

  function setAuthorManualStatus(pose, room, customNote) {
    if (!isAuthor()) return;
    const meta = RUDY_POSE_META[pose] || RUDY_POSE_META.idle;
    const targetRoom = room || meta.room || 'B1';
    if (window.CabinEngine && typeof window.CabinEngine.applyAuthorPreset === 'function') {
      window.CabinEngine.applyAuthorPreset(pose, targetRoom);
    }
    scheduleAuthorStatusSync(pose, targetRoom, customNote);
    showToast(`公开状态已更新：${meta.icon} ${meta.label}`);
    if (document.getElementById('content-modal').classList.contains('is-open')) {
      if (_activeModalKind === 'rudy-npc') renderRudyInteractModalBody();
      else if (_activeModalKind === 'monitor') renderMonitorModalBody();
    }
  }

  function submitAuthorStatusNote(e) {
    e.preventDefault();
    if (!isAuthor()) return;
    const inp = document.getElementById('rudy-status-note-in');
    const note = (inp && inp.value || '').trim().slice(0, 48);
    scheduleAuthorStatusSync(_rudyStatus.pose, _rudyStatus.room, note);
    showToast(note ? `个性状态文案已更新 ✦` : '已清空个性状态文案');
    if (document.getElementById('content-modal').classList.contains('is-open')) {
      if (_activeModalKind === 'rudy-npc') renderRudyInteractModalBody();
      else if (_activeModalKind === 'monitor') renderMonitorModalBody();
    }
  }

  /* ---- HVAC Fresh Air WebAudio & Modal ---- */
  function updateHvacAudioState() {
    if (_hvacMode === 'off' || !_hvacAudioOn) {
      if (_hvacAudioCtx && _hvacAudioGain) {
        try {
          _hvacAudioGain.gain.setTargetAtTime(0.0001, _hvacAudioCtx.currentTime, 0.14);
          setTimeout(() => {
            if ((_hvacMode === 'off' || !_hvacAudioOn) && _hvacAudioCtx && _hvacAudioCtx.state === 'running') {
              _hvacAudioCtx.suspend().catch(() => {});
            }
          }, 320);
        } catch (_e) {}
      }
      return;
    }

    try {
      if (!_hvacAudioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        _hvacAudioCtx = new AudioCtx();
        const sampleRate = _hvacAudioCtx.sampleRate;
        const len = sampleRate * 2;
        const buffer = _hvacAudioCtx.createBuffer(1, len, sampleRate);
        const data = buffer.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          lastOut = (lastOut + 0.025 * white) / 1.025;
          data[i] = lastOut * 2.6;
        }
        const src = _hvacAudioCtx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;

        _hvacBiquad = _hvacAudioCtx.createBiquadFilter();
        _hvacBiquad.type = 'lowpass';
        _hvacBiquad.frequency.value = 380;

        _hvacAudioGain = _hvacAudioCtx.createGain();
        _hvacAudioGain.gain.value = 0.0001;

        src.connect(_hvacBiquad);
        _hvacBiquad.connect(_hvacAudioGain);
        _hvacAudioGain.connect(_hvacAudioCtx.destination);
        src.start();
      }
      if (_hvacAudioCtx.state === 'suspended') {
        _hvacAudioCtx.resume().catch(() => {});
      }
      if (_hvacBiquad) {
        const freq = _hvacMode === 'warm' ? 230 : (_hvacMode === 'forest' ? 540 : 380);
        _hvacBiquad.frequency.setTargetAtTime(freq, _hvacAudioCtx.currentTime, 0.2);
      }
      if (_hvacAudioGain) {
        _hvacAudioGain.gain.setTargetAtTime(0.038, _hvacAudioCtx.currentTime, 0.25);
      }
    } catch (_e) {}
  }

  function stopHvacAudio() {
    _hvacAudioOn = false;
    if (_hvacAudioCtx) {
      try { _hvacAudioCtx.close(); } catch (_e) {}
      _hvacAudioCtx = null;
      _hvacAudioGain = null;
      _hvacBiquad = null;
    }
  }

  function toggleHvacSound() {
    _hvacAudioOn = !_hvacAudioOn;
    if (_hvacAudioOn && _hvacMode === 'off') _hvacMode = 'fresh';
    updateHvacAudioState();
    if (window.CabinEngine && typeof window.CabinEngine.setEnv === 'function') {
      window.CabinEngine.setEnv({ hvac: _hvacMode });
    }
    if (document.getElementById('content-modal').classList.contains('is-open')) {
      if (_activeModalKind === 'hvac') renderHvacModalBody();
      else if (_activeModalKind === 'monitor') renderMonitorModalBody();
    }
  }

  function setHvacMode(mode) {
    const next = ['off', 'fresh', 'forest', 'warm'].includes(mode) ? mode : 'fresh';
    _hvacMode = next;
    if (next === 'off') _hvacAudioOn = false;
    if (window.CabinEngine && typeof window.CabinEngine.setEnv === 'function') {
      window.CabinEngine.setEnv({ hvac: next });
    }
    updateHvacAudioState();
    const labelMap = {
      off: '新风系统已休眠',
      fresh: '清凉新风循环中 🌬️',
      forest: '森系微风换气中 🌿',
      warm: '暖冬恒温微风中 🔥'
    };
    showToast(labelMap[next] || 'HVAC Updated');
    if (document.getElementById('content-modal').classList.contains('is-open')) {
      if (_activeModalKind === 'hvac') renderHvacModalBody();
      else if (_activeModalKind === 'monitor') renderMonitorModalBody();
    }
  }

  function openHvacModal() {
    openContentModal(
      'B1 VENTILATION · HVAC',
      'Fresh Air System',
      '<div id="hvac-modal-mount"></div>',
      { target: 'hvac' },
      'hvac'
    );
    renderHvacModalBody();
  }

  function renderHvacModalBody() {
    const body = document.getElementById('cm-body');
    if (!body) return;
    const statsMap = {
      off:    { temp: '20.4°C', hum: '56%', co2: '690 ppm', pm: '12 µg/m³', badge: 'STANDBY' },
      fresh:  { temp: '22.0°C', hum: '48%', co2: '412 ppm', pm: '3 µg/m³',  badge: 'PURIFYING' },
      forest: { temp: '21.6°C', hum: '51%', co2: '398 ppm', pm: '2 µg/m³',  badge: 'NEGATIVE ION' },
      warm:   { temp: '24.2°C', hum: '46%', co2: '435 ppm', pm: '4 µg/m³',  badge: 'WARM BREEZE' }
    };
    const st = statsMap[_hvacMode] || statsMap.fresh;
    const modes = [
      { k: 'fresh',  t: '🌬️ 清凉新风', d: '地下室高效率换气，保持空气清冽' },
      { k: 'forest', t: '🌿 森系微风', d: '带着天井蕨类与夜露的湿润负离子风' },
      { k: 'warm',   t: '🔥 暖冬微风', d: '琥珀色恒温送风，适合凌晨缩在被子里' },
      { k: 'off',    t: '⏸ 暂停运转', d: '关闭送风与流动气流感特效' }
    ];

    body.innerHTML = `
      <div class="b1-section-box">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="font-mono-code" style="font-size:10.5px;letter-spacing:0.12em;color:var(--ios-accent-tint);">AIR QUALITY TELEMETRY · ${st.badge}</span>
          <button type="button" class="chip-btn ${_hvacAudioOn ? 'is-active' : ''}" onclick="CabinUI.toggleHvacSound()">
            ${_hvacAudioOn ? '🔊 轻柔风声 ON' : '🔈 轻柔风声 OFF'}
          </button>
        </div>
        <div class="b1-funnel-grid font-mono-code" style="margin-top:4px;">
          <div class="b1-funnel-card">
            <span class="b1-funnel-sub">室内温度</span>
            <span class="b1-funnel-val" style="font-size:16px;">${st.temp}</span>
          </div>
          <div class="b1-funnel-card">
            <span class="b1-funnel-sub">相对湿度</span>
            <span class="b1-funnel-val" style="font-size:16px;">${st.hum}</span>
          </div>
          <div class="b1-funnel-card">
            <span class="b1-funnel-sub">CO₂ 浓度</span>
            <span class="b1-funnel-val" style="font-size:16px;">${st.co2}</span>
          </div>
          <div class="b1-funnel-card">
            <span class="b1-funnel-sub">PM 2.5</span>
            <span class="b1-funnel-val" style="font-size:16px;">${st.pm}</span>
          </div>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${modes.map(m => `
          <button type="button" class="item-card" style="text-align:left;display:flex;align-items:center;justify-content:space-between;gap:12px;border-color:${_hvacMode === m.k ? 'var(--ios-accent)' : 'var(--glass-border)'};" onclick="CabinUI.setHvacMode('${m.k}')">
            <div>
              <div style="font-size:14px;font-weight:600;color:var(--text-main);">${m.t}</div>
              <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">${m.d}</div>
            </div>
            <span class="font-mono-code" style="font-size:10px;color:${_hvacMode === m.k ? 'var(--ios-accent-tint)' : 'var(--text-muted)'};">${_hvacMode === m.k ? 'ACTIVE' : 'SELECT'}</span>
          </button>
        `).join('')}
      </div>
    `;
  }

  /* ---- Rudy NPC Interactive Card ---- */
  function triggerRudyInteract(kind) {
    const responses = {
      tuck:     '你轻轻把下滑的薄毯往上拉了一点。Rudy 翻了个身继续熟睡 💤',
      milk:     '温热的小牛奶放在床头木桌上，明天醒来肯定会看到 ☕',
      peek:     '呼吸很均匀，看起来今天写了好多代码，终于睡沉了 🌙',
      coffee:   '“谢啦！” Rudy 伸手接过冰美式，继续盯着三块屏幕敲字 💻',
      code:     '屏幕上满是蓝色的星空架构图和博客草稿… 感觉又要憋大招了 ✨',
      cheer:    '你拍了拍他的肩膀，Rudy 转过头冲你竖起一个大拇指 👍',
      knock:    '磨砂玻璃后面传来水声：“等我两分钟马上好~” 🚿',
      bgm:      '你帮他点了一首夜雨氛围曲，浴室蒸气跟着节奏慢了下来 🎶',
      tissue:   '“救命稻草！！谢谢好朋友！” 门缝里迅速伸出一只手 🧻',
      praise:   'Rudy 在镜子前得意地照了照：“今天这套配色还行吧？” ✨',
      ootd:     '咔嚓！定格了一张地下室深夜灯光下的 OOTD 镜像 📸',
      listen:   '你们肩并肩站在暖光唱片机前，黑胶正在轻轻旋转 ♪',
      askvinyl: '“这张是我私藏的深夜歌单，回头传一份给你听！” 💿',
      wave:     'Rudy 冲你招招手：“欢迎来到我的秘密地下室，随便逛！” 👋',
      cheers:   '碰杯！地下室的新风吹过，此刻刚刚好 🥂'
    };
    _rudyDialogueHtml = responses[kind] || 'Rudy 冲你笑了笑 ✦';
    showToast(_rudyDialogueHtml);
    renderRudyInteractModalBody();
  }

  function openRudyInteractModal() {
    _rudyDialogueHtml = '';
    const meta = RUDY_POSE_META[_rudyStatus.pose] || RUDY_POSE_META.idle;
    openContentModal(
      'SECTOR B1 · HOST STATUS',
      isAuthor() ? '我的公开生活状态' : `Rudy · ${meta.icon} ${meta.label}`,
      '',
      { target: 'rudy-npc' },
      'rudy-npc'
    );
    renderRudyInteractModalBody();
  }

  function renderRudyInteractModalBody() {
    const body = document.getElementById('cm-body');
    if (!body) return;
    const pose = _rudyStatus.pose || 'idle';
    const meta = RUDY_POSE_META[pose] || RUDY_POSE_META.idle;
    const roomName = _rudyStatus.room === 'B1_BATH' ? '下沉庭院浴室 (Bathroom)' : '温暖地下主卧区 (Sector B1)';
    const timeText = _rudyStatus.updatedAt ? formatBeijingShort(_rudyStatus.updatedAt) : '刚刚';

    const avatarPreview = pose === 'shower'
      ? `<div style="width:68px;height:68px;border-radius:18px;background:rgba(125,211,252,0.14);border:1px solid rgba(186,230,253,0.32);display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:24px;flex-shrink:0;">🚿<span class="font-mono-code" style="font-size:8px;color:#bae6fd;margin-top:2px;">FROSTED</span></div>`
      : `<div style="width:68px;height:68px;border-radius:18px;background:rgba(255,255,255,0.06);border:1px solid var(--glass-border);display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;"><canvas id="rudy-interact-canvas" width="96" height="128" style="height:64px;width:auto;"></canvas></div>`;

    const actionMap = {
      sleep:  [{ k: 'tuck', l: '🤫 帮他盖好被子' }, { k: 'milk', l: '☕ 床头放杯热牛奶' }, { k: 'peek', l: '👀 轻声看看睡颜' }],
      desk:   [{ k: 'coffee', l: '🧊 递一杯冰美式' }, { k: 'code', l: '💻 偷看三联屏幕' }, { k: 'cheer', l: '👏 拍肩打个气' }],
      shower: [{ k: 'knock', l: '🫧 敲敲磨砂玻璃门' }, { k: 'bgm', l: '🎶 点一首浴室氛围歌' }],
      toilet: [{ k: 'tissue', l: '🧻 门外递纸救急' }, { k: 'knock', l: '✊ 敲门催一下' }],
      mirror: [{ k: 'praise', l: '✨ 夸夸今天这身' }, { k: 'ootd', l: '📸 拍张深夜OOTD' }],
      music:  [{ k: 'listen', l: '🎧 一起站在旁边听' }, { k: 'askvinyl', l: '💿 问问在播哪一张' }],
      idle:   [{ k: 'wave', l: '👋 打个招呼' }, { k: 'cheers', l: '🥂 隔空碰个杯' }]
    };
    const sceneBtns = actionMap[pose] || actionMap.idle;

    const adminControls = isAuthor() ? `
      <div class="b1-section-box" style="border-color:rgba(10,132,255,0.35);">
        <div class="font-mono-code" style="font-size:10px;letter-spacing:0.12em;color:var(--ios-accent-tint);">ADMIN · 一键切换公开生活状态 (自动同步给来访朋友)</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${Object.entries(RUDY_POSE_META).map(([k, m]) => `
            <button type="button" class="chip-btn ${pose === k ? 'is-active' : ''}" onclick="CabinUI.setAuthorManualStatus('${k}','${m.room}')">${m.icon} ${m.label}</button>
          `).join('')}
        </div>
        <form onsubmit="CabinUI.submitAuthorStatusNote(event)" style="display:flex;gap:6px;margin-top:4px;">
          <input id="rudy-status-note-in" type="text" maxlength="48" class="input-box" value="${escapeHtml(_rudyStatus.note)}" placeholder="写一句公开心情签名（比如：正在剪新博客视频…）" />
          <button type="submit" class="btn-primary" style="flex-shrink:0;">更新签名</button>
        </form>
      </div>
    ` : '';

    body.innerHTML = `
      <div class="b1-section-box">
        <div style="display:flex;align-items:center;gap:14px;">
          ${avatarPreview}
          <div style="min-width:0;flex:1;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="font-serif-editorial" style="font-size:20px;">Rudy</span>
              <span class="b1-id-tag b1-id-master">${meta.icon} ${escapeHtml(meta.label)}</span>
            </div>
            <div class="font-mono-code" style="font-size:10.5px;color:var(--text-muted);margin-top:4px;">所在区域：${escapeHtml(roomName)} · 更新 ${escapeHtml(timeText)}</div>
            ${_rudyStatus.note ? `<div style="margin-top:6px;font-size:13px;color:var(--text-main);padding:6px 10px;border-radius:10px;background:rgba(255,255,255,0.06);">“${escapeHtml(_rudyStatus.note)}”</div>` : ''}
          </div>
        </div>
      </div>

      ${adminControls}

      <div class="b1-section-box">
        <div class="font-mono-code" style="font-size:10px;letter-spacing:0.12em;color:var(--text-muted);">SCENE INTERACTION · 场景互动</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${sceneBtns.map(b => `<button type="button" class="btn-ghost" onclick="CabinUI.triggerRudyInteract('${b.k}')">${b.l}</button>`).join('')}
          ${canB1Message() ? `<button type="button" class="btn-primary" onclick="CabinUI.closeContentModal();CabinUI.openB1DmModal('dm');">💬 给 Rudy 发消息</button>` : ''}
        </div>
        ${_rudyDialogueHtml ? `<div style="margin-top:4px;padding:10px 12px;border-radius:12px;background:rgba(10,132,255,0.14);border:1px solid rgba(10,132,255,0.32);font-size:13px;line-height:1.55;">${escapeHtml(_rudyDialogueHtml)}</div>` : ''}
      </div>
    `;
    const rCan = document.getElementById('rudy-interact-canvas');
    if (rCan && window.CabinAvatar) {
      window.CabinAvatar.renderPreviewToCanvas(rCan, { name: 'Rudy', gender: 'boy', skin: 2, hair: 0, hat: 0, glasses: 1, top: 0, bot: 0, shoe: 1 }, pose);
    }
  }

  function trackCabinVisit(label) {
    if (!label) return;
    sendToParent({ type: 'cozy-room-track', label: String(label).slice(0, 60) });
  }

  function getB1AuthHeaders(extra = {}) {
    const h = { ...extra };
    if (isAuthor()) h['Authorization'] = `Bearer ${parentState.authToken}`;
    else if (_b1SessionToken) h['X-Cabin-Token'] = _b1SessionToken;
    else if (_b1Passcode) h['X-Cabin-Passcode'] = _b1Passcode;
    return h;
  }

  function syncB1DmHud(showOnB1) {
    const btn = document.getElementById('btn-b1-dm-hud');
    if (!btn) return;
    btn.style.display = (showOnB1 && canB1Message()) ? 'inline-flex' : 'none';
    updatePhoneUnreadHud();
  }

  function triggerPhoneFlyIn() {
    const hudBtn = document.getElementById('btn-b1-dm-hud');
    const flyer = document.getElementById('b1-phone-flyer');
    if (!hudBtn || !canB1Message()) return;
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || !flyer || typeof flyer.animate !== 'function') {
      hudBtn.classList.remove('is-phone-landed');
      void hudBtn.offsetWidth;
      hudBtn.classList.add('is-phone-landed');
      return;
    }

    const sx = Math.round(window.innerWidth * 0.5 - 29);
    const sy = Math.round(window.innerHeight * 0.52 - 29);
    flyer.style.opacity = '0';
    flyer.style.transform = `translate3d(${sx}px, ${sy}px, 0) scale(0.35)`;
    flyer.classList.add('is-visible');

    requestAnimationFrame(() => {
      const rect = hudBtn.getBoundingClientRect();
      const tx = Math.round(rect.left + rect.width * 0.5 - 29);
      const ty = Math.round(rect.top + rect.height * 0.5 - 29);
      if (!rect.width) {
        flyer.classList.remove('is-visible');
        return;
      }
      const midX = Math.round((sx + tx) * 0.5 - 36);
      const midY = Math.round(Math.min(sy, ty) - 48);
      const anim = flyer.animate([
        { transform: `translate3d(${sx}px, ${sy}px, 0) scale(0.35)`, opacity: 0, offset: 0 },
        { transform: `translate3d(${sx}px, ${sy - 14}px, 0) scale(1.16)`, opacity: 1, offset: 0.28 },
        { transform: `translate3d(${midX}px, ${midY}px, 0) scale(0.86) rotate(-10deg)`, opacity: 0.98, offset: 0.64 },
        { transform: `translate3d(${tx}px, ${ty}px, 0) scale(0.40) rotate(0deg)`, opacity: 0.15, offset: 1 }
      ], { duration: 1080, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' });
      anim.onfinish = () => {
        flyer.classList.remove('is-visible');
        hudBtn.classList.remove('is-phone-landed');
        void hudBtn.offsetWidth;
        hudBtn.classList.add('is-phone-landed');
      };
    });
  }

  function stopB1Audio() {
    if (_b1Audio) {
      try { _b1Audio.pause(); } catch (_e) {}
      _b1Audio.src = '';
    }
    _b1ActiveTrack = null;
    _b1IsPlaying = false;
    _b1NpCoverUrl = '';
    syncB1NowPlayingHud();
  }

  function applyB1AppearanceVisuals() {
    const poster = _b1VaultCache && _b1VaultCache.wallPoster;
    const engine = window.CabinEngine;
    if (!engine || typeof engine.setB1WallPoster !== 'function') return;
    if (!poster || !poster.url) {
      engine.setB1WallPoster('');
      return;
    }
    if (poster.url.includes('/cabin-media/')) {
      resolveB1MediaSrc(poster.url).then((blobSrc) => {
        if (_b1VaultCache && _b1VaultCache.wallPoster && _b1VaultCache.wallPoster.url === poster.url) {
          engine.setB1WallPoster(blobSrc);
        }
      }).catch(() => engine.setB1WallPoster(''));
    } else {
      engine.setB1WallPoster(poster.url);
    }
  }

  function syncB1NowPlayingHud() {
    const pill = document.getElementById('b1-now-playing');
    const coverEl = document.getElementById('b1-np-cover');
    const titleEl = document.getElementById('b1-np-title');
    const btnEl = document.getElementById('b1-np-btn');
    if (!pill || !titleEl || !btnEl) return;

    const inB1Floor = window.CabinEngine && window.CabinEngine.getFloor() !== '1F';
    const tracks = (_b1VaultCache && Array.isArray(_b1VaultCache.vinyl)) ? _b1VaultCache.vinyl : [];
    const shownTrack = _b1ActiveTrack || tracks[0] || null;

    if (inB1Floor && (shownTrack || tracks.length >= 0)) {
      pill.style.display = 'inline-flex';
      pill.classList.add('is-show');
      pill.classList.toggle('is-playing', Boolean(_b1IsPlaying && _b1ActiveTrack));
      titleEl.textContent = shownTrack ? (shownTrack.title || 'B1 Vinyl') : 'Private Vinyl';
      btnEl.innerHTML = (_b1IsPlaying && _b1ActiveTrack) ? SVG_PAUSE : SVG_PLAY;
      btnEl.setAttribute('aria-label', _b1IsPlaying ? 'Pause' : 'Play');
      if (coverEl) {
        coverEl.classList.toggle('is-spinning', Boolean(_b1IsPlaying && _b1ActiveTrack));
        const rawCover = shownTrack && shownTrack.coverUrl ? shownTrack.coverUrl : '';
        if (!rawCover) {
          _b1NpCoverUrl = '';
          coverEl.innerHTML = '💿';
        } else if (rawCover !== _b1NpCoverUrl) {
          _b1NpCoverUrl = rawCover;
          coverEl.innerHTML = '💿';
          resolveB1MediaSrc(rawCover).then((blobSrc) => {
            if (coverEl && _b1NpCoverUrl === rawCover) {
              coverEl.innerHTML = `<img src="${escapeHtml(blobSrc)}" alt="" />`;
            }
          }).catch(() => {});
        }
      }
    } else {
      pill.classList.remove('is-show', 'is-playing');
      pill.style.display = 'none';
      if (coverEl) coverEl.classList.remove('is-spinning');
    }
  }

  /* ---- Phase 3: Supabase Free-Tier Asymmetric Multiplayer ---- */
  const SB_PROXY_URL = 'https://upload.studyenglishwith.me/sb';
  const SB_ANON_KEY = 'sb_publishable_vM6SMe-9kCWR05F_HeVwJw_TGZvGC-E';
  const _rtSid = `rt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  let _rtClient = null;
  let _rtSdkPromise = null;
  let _rtFriendsCh = null;
  let _rtGuestsCh = null;
  let _rtConnecting = false;
  let _rtLastSentAt = 0;
  let _rtLastTrackAt = 0;
  let _rtLastAvSentAt = 0;
  let _rtLastAvPose = '';

  function loadCabinSupabaseSdk() {
    if (window.supabase && typeof window.supabase.createClient === 'function') {
      return Promise.resolve(window.supabase);
    }
    if (_rtSdkPromise) return _rtSdkPromise;
    _rtSdkPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '../js/vendor/supabase.min.js?v=20261129-2';
      s.async = true;
      s.onload = () => {
        if (window.supabase && typeof window.supabase.createClient === 'function') resolve(window.supabase);
        else { _rtSdkPromise = null; reject(new Error('SDK unavailable')); }
      };
      s.onerror = () => { _rtSdkPromise = null; reject(new Error('SDK load failed')); };
      document.head.appendChild(s);
    });
    return _rtSdkPromise;
  }

  function buildMyRealtimePayload(extra = {}) {
    const eng = window.CabinEngine && typeof window.CabinEngine.getLocalSyncState === 'function'
      ? window.CabinEngine.getLocalSyncState()
      : { floor: 'B1', u: 0.54, v: 0.56, tu: 0.54, tv: 0.56, mv: 0, facing: 1, pose: 'idle' };
    const role = isAuthor() ? 'admin' : (_b1Session.role || 'temp');
    const label = isAuthor() ? 'Rudy' : (_b1Session.label || (role === 'master' ? 'Master' : 'Guest'));
    const round4 = (n) => Math.round((Number(n) || 0) * 10000) / 10000;
    const uVal = round4(extra.u ?? eng.u ?? 0.54);
    const vVal = round4(extra.v ?? eng.v ?? 0.56);
    const tuVal = round4(extra.tu ?? eng.tu ?? uVal);
    const tvVal = round4(extra.tv ?? eng.tv ?? vVal);
    const out = {
      sid: _rtSid,
      role,
      label: String(label).slice(0, 20),
      floor: extra.floor || eng.floor || 'B1',
      u: uVal,
      v: vVal,
      tu: tuVal,
      tv: tvVal,
      mv: (extra.mv ?? eng.mv) ? 1 : 0,
      facing: Number(extra.facing ?? eng.facing ?? 1),
      pose: String(extra.pose || eng.pose || 'idle')
    };
    if (extra._includeAv && window.CabinAvatar) {
      out.av = window.CabinAvatar.encodeCompact(getVisitorAvatarConfig());
    }
    return out;
  }

  function wirePresenceToEngine(channel, forcedRole = '') {
    if (!channel) return;
    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      const seen = new Set();
      Object.values(state || {}).forEach(arr => {
        (arr || []).forEach(p => {
          if (!p || !p.sid || p.sid === _rtSid) return;
          seen.add(p.sid);
          if (window.CabinEngine && typeof window.CabinEngine.upsertRemotePlayer === 'function') {
            window.CabinEngine.upsertRemotePlayer(forcedRole ? { ...p, role: forcedRole } : p);
          }
        });
      });
    });
    channel.on('presence', { event: 'leave' }, ({ leftPresences }) => {
      (leftPresences || []).forEach(p => {
        if (p && p.sid && p.sid !== _rtSid && window.CabinEngine && typeof window.CabinEngine.removeRemotePlayer === 'function') {
          window.CabinEngine.removeRemotePlayer(p.sid);
        }
      });
    });
    channel.on('broadcast', { event: 'pos' }, ({ payload }) => {
      if (!payload || !payload.sid || payload.sid === _rtSid) return;
      if (window.CabinEngine && typeof window.CabinEngine.upsertRemotePlayer === 'function') {
        window.CabinEngine.upsertRemotePlayer(forcedRole ? { ...payload, role: forcedRole } : payload);
      }
    });
  }

  async function startBasementRealtime() {
    if (_rtConnecting || _rtFriendsCh || _rtGuestsCh) return;
    if (!isAuthor() && !_b1Passcode && !_b1SessionToken) return;
    _rtConnecting = true;
    try {
      const sb = await loadCabinSupabaseSdk();
      if (!_rtClient) {
        _rtClient = sb.createClient(SB_PROXY_URL, SB_ANON_KEY, {
          realtime: { params: { eventsPerSecond: 20 } }
        });
      }
      const role = isAuthor() ? 'admin' : (_b1Session.role || 'temp');
      const isPrivileged = role === 'admin' || role === 'friend' || role === 'master';

      if (isPrivileged) {
        _rtFriendsCh = _rtClient.channel('cabin:b1-friends', {
          config: { broadcast: { self: false, ack: false }, presence: { key: _rtSid } }
        });
        wirePresenceToEngine(_rtFriendsCh);
        _rtFriendsCh.on('broadcast', { event: 'wave' }, ({ payload }) => {
          if (!payload || payload.fromSid === _rtSid) return;
          if (!payload.targetSid || payload.targetSid === _rtSid) {
            if (window.CabinEngine && typeof window.CabinEngine.triggerRemoteWave === 'function') {
              window.CabinEngine.triggerRemoteWave(payload.fromSid, payload.fromLabel || 'Friend');
            }
          }
        });
        _rtFriendsCh.on('broadcast', { event: 'b2_elev' }, ({ payload }) => {
          if (!payload || payload.fromSid === _rtSid || !canEnterB2()) return;
          if (window.CabinEngine && typeof window.CabinEngine.onRemoteBedElevator === 'function') {
            window.CabinEngine.onRemoteBedElevator(payload.dir === 'up' ? 'up' : 'down');
          }
        });
        _rtFriendsCh.subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            const initPayload = buildMyRealtimePayload({ _includeAv: true });
            _rtLastAvSentAt = performance.now();
            _rtLastAvPose = initPayload.pose;
            await _rtFriendsCh.track(initPayload).catch(() => {});
            try { _rtFriendsCh.send({ type: 'broadcast', event: 'pos', payload: initPayload }); } catch (_e) {}
          }
        });

        // Privileged members passively observe temp guests
        _rtGuestsCh = _rtClient.channel('cabin:b1-guests', {
          config: { broadcast: { self: false, ack: false }, presence: { key: _rtSid } }
        });
        wirePresenceToEngine(_rtGuestsCh, 'temp');
        _rtGuestsCh.subscribe();
      } else {
        // Temp visitors publish ONLY to cabin:b1-guests and subscribe to zero peer states
        _rtGuestsCh = _rtClient.channel('cabin:b1-guests', {
          config: { broadcast: { self: false, ack: false }, presence: { key: _rtSid } }
        });
        _rtGuestsCh.subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await _rtGuestsCh.track(buildMyRealtimePayload({ _includeAv: true })).catch(() => {});
          }
        });
      }
    } catch (_e) {
      // Graceful solo fallback when offline or socket blocked
    } finally {
      _rtConnecting = false;
    }
  }

  function stopBasementRealtime() {
    _rtConnecting = false;
    _rtLastAvSentAt = 0;
    _rtLastAvPose = '';
    if (_rtClient) {
      if (_rtFriendsCh) {
        try { _rtClient.removeChannel(_rtFriendsCh); } catch (_e) {}
        _rtFriendsCh = null;
      }
      if (_rtGuestsCh) {
        try { _rtClient.removeChannel(_rtGuestsCh); } catch (_e) {}
        _rtGuestsCh = null;
      }
    }
  }

  function broadcastPlayerState(state, immediate = false) {
    if (document.hidden) return;
    const role = isAuthor() ? 'admin' : (_b1Session.role || 'temp');
    const isPrivileged = role === 'admin' || role === 'friend' || role === 'master';
    const ch = isPrivileged ? _rtFriendsCh : _rtGuestsCh;
    if (!ch || ch.state !== 'joined') return;
    const now = performance.now();
    if (!immediate && now - _rtLastSentAt < 90) return;
    _rtLastSentAt = now;

    const poseStr = String((state && state.pose) || 'idle');
    const needAv = Boolean(state && state._includeAv) || (now - _rtLastAvSentAt > 3500) || (poseStr !== _rtLastAvPose);
    if (needAv) {
      _rtLastAvSentAt = now;
      _rtLastAvPose = poseStr;
    }
    const payload = buildMyRealtimePayload({ ...(state || {}), _includeAv: needAv });
    try {
      ch.send({ type: 'broadcast', event: 'pos', payload });
      if (immediate && now - _rtLastTrackAt > 1200) {
        _rtLastTrackAt = now;
        const trackPayload = needAv ? payload : buildMyRealtimePayload({ ...(state || {}), _includeAv: true });
        ch.track(trackPayload).catch(() => {});
      }
    } catch (_e) {}
  }

  function sendRealtimeWave(targetSid, targetLabel = '') {
    if (!_rtFriendsCh || _rtFriendsCh.state !== 'joined') return;
    const role = isAuthor() ? 'admin' : (_b1Session.role || 'temp');
    if (!['admin', 'friend', 'master'].includes(role)) return;
    const myLabel = isAuthor() ? 'Rudy' : (_b1Session.label || 'Friend');
    try {
      _rtFriendsCh.send({
        type: 'broadcast',
        event: 'wave',
        payload: { fromSid: _rtSid, fromLabel: myLabel, targetSid }
      });
      if (window.CabinEngine && typeof window.CabinEngine.triggerRemoteWave === 'function') {
        window.CabinEngine.triggerRemoteWave(targetSid, '');
      }
      showToast(`👋 已向 ${targetLabel || '朋友'} 招手`);
    } catch (_e) {}
  }

  function broadcastBedElevator(dir = 'down') {
    if (!_rtFriendsCh || _rtFriendsCh.state !== 'joined' || !canEnterB2()) return;
    try {
      _rtFriendsCh.send({
        type: 'broadcast',
        event: 'b2_elev',
        payload: { fromSid: _rtSid, dir: dir === 'up' ? 'up' : 'down' }
      });
    } catch (_e) {}
  }

  window.addEventListener('pagehide', stopBasementRealtime);

  function onEnterBasement(room = 'B1', opts = {}) {
    const inLower = room === 'B1' || room === 'B1_BATH' || room === 'B2';
    syncB1DmHud(inLower);
    syncHudB1StatusPill(inLower);
    fetchRudyStatus();
    if (inLower) {
      startBasementRealtime();
      syncB1NowPlayingHud();
      loadB1Vault().then(() => {
        applyB1AppearanceVisuals();
        syncB1NowPlayingHud();
      }).catch(() => {});
    }
    if (opts && opts.from1F && canB1Message()) {
      setTimeout(triggerPhoneFlyIn, 180);
    }
    if (!isAuthor() && !_statusPollTimer) {
      _statusPollTimer = setInterval(fetchRudyStatus, 18000);
    }
    if (_b1TrackedThisVisit) return;
    _b1TrackedThisVisit = true;
    if (isAuthor()) return;
    const role = _b1Session.role;
    const lbl = String(_b1Session.label || '').replace(/[()|]/g, '').slice(0, 22);
    if (role === 'friend' && lbl) trackCabinVisit(`Cabin:B1(F:${lbl})`);
    else if (role === 'temp' && lbl) trackCabinVisit(`Cabin:B1(T:${lbl})`);
    else if (role === 'master') trackCabinVisit('Cabin:B1(Master)');
    else trackCabinVisit('Cabin:B1');
  }

  function onLeaveBasement() {
    stopBasementRealtime();
    closeSkyObservatory();
    closeB2DeskModal();
    _b1Passcode = '';
    _b1SessionToken = '';
    _b1Session = { role: '', label: '', keyId: '', canComment: false, canMessage: false, canUseFacilities: false, canAscend: false };
    _b1VaultCache = null;
    _publicTransferList = null;
    _expandedVinylComments.clear();
    _b1EditorState = null;
    _b1TrackedThisVisit = false;
    _dmUnreadTotal = 0;
    _groupHasUnread = false;
    clearInterval(_statusPollTimer);
    _statusPollTimer = null;
    stopHvacAudio();
    if (window.CabinEngine && typeof window.CabinEngine.setB1WallPoster === 'function') {
      window.CabinEngine.setB1WallPoster('');
    }
    syncB1DmHud(false);
    syncHudB1StatusPill(false);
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
    if (!url.includes('/cabin-media/')) return url;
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
    container.querySelectorAll('img[data-b1-src], video[data-b1-src], audio[data-b1-src]').forEach(async (el) => {
      const raw = el.getAttribute('data-b1-src');
      if (!raw || el.getAttribute('data-hydrated') === raw) return;
      el.setAttribute('data-hydrated', raw);
      try {
        const blobUrl = await resolveB1MediaSrc(raw);
        if (el.src !== blobUrl) el.src = blobUrl;
      } catch (_e) {
        el.removeAttribute('data-hydrated');
        if (el.tagName === 'IMG') el.alt = 'Private media locked';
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
    const hint = document.getElementById('keypad-saved-hint');
    const unlockMsg = document.getElementById('keypad-unlock-msg');
    if (unlockMsg) unlockMsg.classList.remove('is-show');
    led.classList.remove('is-err', 'is-ok');

    const saved = loadPersistedB1Session();
    if (saved && saved.sessionToken) {
      _keypadPrefilledToken = saved.sessionToken;
      inp.value = B1_SENTINEL_DOTS;
      if (hint) {
        hint.textContent = `🔑 已为你自动填好 ${saved.label || 'Friend'} 的钥匙 · 点 UNLOCK 进入`;
        hint.style.display = 'block';
      }
    } else {
      _keypadPrefilledToken = '';
      inp.value = '';
      if (hint) hint.style.display = 'none';
    }
    modal.classList.add('is-open');
    syncModalHostState();
    setTimeout(() => inp.focus(), 40);
  }

  function onKeypadInput() {
    const inp = document.getElementById('keypad-input');
    const hint = document.getElementById('keypad-saved-hint');
    if (_keypadPrefilledToken && (!inp || inp.value !== B1_SENTINEL_DOTS)) {
      _keypadPrefilledToken = '';
      if (hint) hint.style.display = 'none';
    }
  }

  function closeKeypadModal() {
    _kState = 1;
    clearTimeout(_kTimer);
    const modal = document.getElementById('keypad-modal');
    blurIfInside(modal);
    modal.classList.remove('is-open');
    syncModalHostState();
  }

  async function submitKeypad(e) {
    e.preventDefault();
    const inp = document.getElementById('keypad-input');
    const btn = document.getElementById('keypad-submit-btn');
    const val = inp.value;
    const usingSavedToken = Boolean(_keypadPrefilledToken && val === B1_SENTINEL_DOTS);

    if (!val) {
      _kState = 1;
      _flashKeypadError();
      return;
    }

    if (btn) btn.disabled = true;
    try {
      const verifyPayload = usingSavedToken
        ? { sessionToken: _keypadPrefilledToken, commit: true }
        : { passcode: val, commit: false };

      const res = await fetch(`${API_BASE}/cabin-vault/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(verifyPayload)
      });
      if (res.status === 429) {
        _kState = 1;
        _flashKeypadError('Too many attempts. Please wait a minute.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        let finalData = data;
        if (!usingSavedToken) {
          if (data.requireTriple) {
            _kState = (_kState << 1) | 1;
            if (_kState !== 0xf) {
              _flashKeypadError();
              return;
            }
          }
          _kState = 1;
          const commitRes = await fetch(`${API_BASE}/cabin-vault/verify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ passcode: val, commit: true })
          }).catch(() => null);
          finalData = commitRes && commitRes.ok ? (await commitRes.json().catch(() => data)) : data;
        } else {
          _kState = 1;
        }

        _b1Passcode = usingSavedToken ? '' : val;
        _b1SessionToken = finalData.sessionToken || (usingSavedToken ? _keypadPrefilledToken : '');
        _b1Session = {
          role: finalData.role || data.role || 'master',
          label: finalData.label || data.label || '',
          keyId: finalData.keyId || data.keyId || '',
          canComment: Boolean(finalData.canComment ?? data.canComment),
          canMessage: Boolean(finalData.canMessage ?? data.canMessage),
          canUseFacilities: Boolean(finalData.canUseFacilities ?? data.canUseFacilities),
          canShareBed: Boolean(finalData.canShareBed ?? data.canShareBed ?? (finalData.role === 'friend' && /^jun$/i.test(String(finalData.label || data.label || '')))),
          canAscend: Boolean(finalData.canAscend ?? data.canAscend)
        };
        if (_b1SessionToken && ['friend', 'master'].includes(_b1Session.role)) {
          savePersistedB1Session(_b1SessionToken, _b1Session.role, _b1Session.label, _b1Session.keyId, _b1Session.canAscend);
        }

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
        }, 900);
      } else {
        _kState = 1;
        if (usingSavedToken) {
          _keypadPrefilledToken = '';
          forgetPersistedB1Session(true);
          const hint = document.getElementById('keypad-saved-hint');
          if (hint) hint.style.display = 'none';
          _flashKeypadError('已记住的钥匙已失效或到期，请重新输入');
        } else {
          trackCabinVisit('Cabin:Fail');
          _flashKeypadError();
        }
      }
    } catch (_err) {
      _kState = 1;
      _flashKeypadError('Network error. Please retry.');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  /* ---- B1 Dark OLED Smartphone OS (IG DM + Friends Lounge + Private Apps) ---- */
  let _phoneView = 'home'; // 'home' | 'inbox' | 'dm' | 'group' | 'moments' | 'notes' | 'vinyl'
  let _dmThreads = [];
  let _dmActiveThreadId = '';
  let _dmPeerLabel = 'Rudy';
  let _dmPolicy = { dmRetentionDays: 0, dmMaxMessages: 120 };
  let _dmPolicyOpen = false;
  let _dmMessages = [];
  let _groupMessages = [];
  let _chatPollTimer = null;
  let _chatClockTimer = null;
  let _chatEmojiOpen = false;
  let _lastStreamSig = '';
  let _chatVoiceAudio = null;
  let _playingVoiceId = '';
  let _isRecordingVoice = false;
  let _voiceRecorder = null;
  let _voiceStream = null;
  let _voiceChunks = [];
  let _voiceAudioCtx = null;
  let _voiceProcNode = null;
  let _voiceMuteGain = null;
  let _voicePcmChunks = [];
  let _voiceSampleRate = 16000;
  let _voiceRecSecs = 0;
  let _voiceRecInterval = null;
  let _voiceCancelFlag = false;

  function updatePhoneClock() {
    const el = document.getElementById('phone-clock');
    if (!el) return;
    const bj = new Date(Date.now() + 8 * 3600 * 1000);
    const pad = n => String(n).padStart(2, '0');
    el.textContent = `${pad(bj.getUTCHours())}:${pad(bj.getUTCMinutes())}`;
  }

  function formatPolicySummary(policy) {
    const p = policy || { dmRetentionDays: 0, dmMaxMessages: 120 };
    const daysText = Number(p.dmRetentionDays) > 0 ? `${p.dmRetentionDays}天过期` : '不按天过期';
    const maxText = `${Number(p.dmMaxMessages) || 120}条`;
    return `${daysText} · ${maxText}`;
  }

  async function openB1DmModal(initialView = 'home', targetThreadId = '') {
    if (!canB1Message()) return;
    const modal = document.getElementById('b1-dm-modal');
    if (!modal) return;
    modal.classList.add('is-open');
    syncModalHostState();
    updatePhoneClock();
    clearInterval(_chatClockTimer);
    _chatClockTimer = setInterval(updatePhoneClock, 20000);

    let nextView = initialView || 'home';
    if (nextView === 'dm' && isAuthor() && !targetThreadId) nextView = 'inbox';
    if (targetThreadId) {
      if (_dmActiveThreadId !== String(targetThreadId)) _dmMessages = [];
      _dmActiveThreadId = String(targetThreadId);
    }
    _dmPolicyOpen = false;
    _chatEmojiOpen = false;
    _lastStreamSig = '';
    await openPhoneView(nextView);
  }

  function closeB1DmModal() {
    clearInterval(_chatPollTimer);
    _chatPollTimer = null;
    clearInterval(_chatClockTimer);
    _chatClockTimer = null;
    cancelVoiceRecord(true);
    if (_chatVoiceAudio) {
      try { _chatVoiceAudio.pause(); } catch (_e) {}
      _chatVoiceAudio.src = '';
    }
    _playingVoiceId = '';
    _lastStreamSig = '';
    const modal = document.getElementById('b1-dm-modal');
    if (modal) {
      blurIfInside(modal);
      modal.classList.remove('is-open');
    }
    syncModalHostState();
  }

  async function openPhoneView(view, threadId = '') {
    if (!canB1Message()) return;
    const prevView = _phoneView;
    _phoneView = view || 'home';
    if (threadId) {
      if (_dmActiveThreadId !== threadId) {
        _dmMessages = [];
        _lastStreamSig = '';
      }
      _dmActiveThreadId = threadId;
    }
    if (_phoneView === 'dm') {
      if (isAuthor()) {
        const thr = (_dmThreads || []).find(t => t && t.threadId === _dmActiveThreadId);
        _dmPeerLabel = thr ? (thr.label || 'Friend') : (_dmActiveThreadId === 'master' ? 'Master' : 'Loading...');
      } else {
        _dmPeerLabel = 'Rudy';
      }
    }
    if (prevView !== _phoneView) {
      _dmPolicyOpen = false;
      _chatEmojiOpen = false;
      _lastStreamSig = '';
    }
    clearInterval(_chatPollTimer);
    _chatPollTimer = null;

    if (['moments', 'notes', 'vinyl'].includes(_phoneView)) {
      _b1ArchiveTab = _phoneView;
      _b1EditorState = null;
      _b1ActiveNoteId = '';
      renderPhoneScreen();
      try {
        await loadB1Vault();
        renderPhoneScreen();
      } catch (_e) {}
      return;
    }

    if (_phoneView === 'inbox') {
      renderPhoneScreen();
      await fetchDmThreads();
      return;
    }

    if (_phoneView === 'dm') {
      if (isAuthor() && !_dmActiveThreadId) {
        _phoneView = 'inbox';
        renderPhoneScreen();
        await fetchDmThreads();
        return;
      }
      renderPhoneScreen();
      await fetchActiveChatMessages(true);
      startChatPoll();
      return;
    }

    if (_phoneView === 'group') {
      _groupHasUnread = false;
      try { localStorage.setItem(B1_GROUP_SEEN_KEY, new Date().toISOString()); } catch (_e) {}
      updatePhoneUnreadHud();
      renderPhoneScreen();
      await fetchActiveChatMessages(true);
      startChatPoll();
      return;
    }

    renderPhoneScreen();
    fetchRudyStatus();
    if (!_b1VaultCache) {
      loadB1Vault().then(() => { if (_phoneView === 'home' || _phoneView === 'wallpaper') renderPhoneScreen(); }).catch(() => {});
    }
  }

  function startChatPoll() {
    clearInterval(_chatPollTimer);
    _chatPollTimer = setInterval(() => {
      const modal = document.getElementById('b1-dm-modal');
      if (!modal || !modal.classList.contains('is-open') || document.hidden) return;
      if (_phoneView === 'dm' || _phoneView === 'group') {
        fetchActiveChatMessages(false);
      }
    }, 4200);
  }

  async function fetchDmThreads() {
    if (!isAuthor()) return;
    try {
      const res = await fetch(`${API_BASE}/cabin-dm/threads`, {
        headers: getB1AuthHeaders(),
        cache: 'no-store'
      });
      if (!res.ok) return;
      const json = await res.json().catch(() => ({}));
      _dmThreads = Array.isArray(json.threads) ? json.threads : [];
      _dmUnreadTotal = _dmThreads.reduce((s, t) => s + Math.max(0, Number(t.unread) || 0), 0);
      updatePhoneUnreadHud();
      if (_phoneView === 'inbox') renderPhoneScreen();
    } catch (_e) {}
  }

  async function fetchActiveChatMessages(forceScroll = false) {
    const view = _phoneView;
    try {
      if (view === 'dm') {
        const reqTid = isAuthor() ? _dmActiveThreadId : '';
        const qs = reqTid ? `?threadId=${encodeURIComponent(reqTid)}` : '';
        const res = await fetch(`${API_BASE}/cabin-dm/messages${qs}`, {
          headers: getB1AuthHeaders(),
          cache: 'no-store'
        });
        if (res.status === 403) { handleB1Revoked(); return; }
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.ok) return;
        // Drop out-of-order responses if user switched threads/views while in flight
        if (_phoneView !== 'dm' || (isAuthor() && reqTid !== _dmActiveThreadId)) return;
        if (json.threadId && isAuthor()) _dmActiveThreadId = String(json.threadId);
        _dmPeerLabel = json.peerLabel || _dmPeerLabel || 'Rudy';
        _dmPolicy = json.policy || { dmRetentionDays: 0, dmMaxMessages: 120 };
        _dmMessages = Array.isArray(json.messages) ? json.messages : [];
        const titleEl = document.getElementById('ig-dm-peer-title');
        if (titleEl && isAuthor()) titleEl.textContent = _dmPeerLabel;
        const avatarCharEl = document.getElementById('ig-dm-peer-avatar-char');
        if (avatarCharEl && isAuthor()) avatarCharEl.textContent = (_dmPeerLabel || 'F').slice(0, 1).toUpperCase();
        if (!isAuthor()) _dmUnreadTotal = 0;
        else {
          const thr = _dmThreads.find(t => t.threadId === _dmActiveThreadId);
          if (thr && thr.unread > 0) {
            _dmUnreadTotal = Math.max(0, _dmUnreadTotal - thr.unread);
            thr.unread = 0;
          }
        }
        updatePhoneUnreadHud();
        renderChatStreamOnly('dm', forceScroll);
      } else if (view === 'group') {
        const res = await fetch(`${API_BASE}/cabin-group/messages`, {
          headers: getB1AuthHeaders(),
          cache: 'no-store'
        });
        if (res.status === 403) { handleB1Revoked(); return; }
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.ok) return;
        _groupMessages = Array.isArray(json.messages) ? json.messages : [];
        _groupHasUnread = false;
        try { localStorage.setItem(B1_GROUP_SEEN_KEY, new Date().toISOString()); } catch (_e) {}
        updatePhoneUnreadHud();
        renderChatStreamOnly('group', forceScroll);
      }
    } catch (_e) {}
  }

  function renderPhoneDock() {
    const dock = document.getElementById('b1-phone-dock');
    if (!dock) return;
    const isDmActive = _phoneView === 'dm' || _phoneView === 'inbox';
    const isGrpActive = _phoneView === 'group';
    const isMusicActive = _phoneView === 'vinyl';
    const isHomeActive = !isDmActive && !isGrpActive && !isMusicActive;

    dock.innerHTML = `
      <button type="button" class="phone-dock-btn ${isHomeActive ? 'is-active' : ''}" onclick="CabinUI.openPhoneView('home')">
        <span style="font-size:17px;">🏠</span><span>桌面</span>
      </button>
      <button type="button" class="phone-dock-btn ${isDmActive ? 'is-active' : ''}" onclick="CabinUI.openPhoneView('${isAuthor() ? 'inbox' : 'dm'}')">
        <span style="font-size:17px;">💬</span><span>${isAuthor() ? '私信' : 'Rudy'}</span>
        ${_dmUnreadTotal > 0 ? '<span class="phone-dock-dot"></span>' : ''}
      </button>
      <button type="button" class="phone-dock-btn ${isGrpActive ? 'is-active' : ''}" onclick="CabinUI.openPhoneView('group')">
        <span style="font-size:17px;">👥</span><span>群聊</span>
        ${_groupHasUnread ? '<span class="phone-dock-dot"></span>' : ''}
      </button>
      <button type="button" class="phone-dock-btn ${isMusicActive ? 'is-active' : ''}" onclick="CabinUI.openPhoneView('vinyl')">
        <span style="font-size:17px;">💿</span><span>黑胶</span>
      </button>
    `;
  }

  function renderPhoneScreen() {
    const body = document.getElementById('b1-phone-body');
    if (!body) return;
    renderPhoneDock();

    if (_phoneView === 'home') {
      const meta = RUDY_POSE_META[_rudyStatus.pose] || RUDY_POSE_META.idle;
      const saved = loadPersistedB1Session();
      const idLabel = isAuthor() ? '✦ Admin · Rudy' : (_b1Session.role === 'friend' ? `🔑 ${_b1Session.label}` : '🛡 Master');
      const wp = _b1VaultCache && _b1VaultCache.phoneWallpaper;
      const wpDim = wp ? Math.max(0.15, Math.min(0.88, Number(wp.dim ?? 0.56))) : 0.56;
      const wpBlur = wp ? Math.max(0, Math.min(24, Number(wp.blur ?? 4))) : 0;
      const wpLayerHtml = (wp && wp.url) ? `
        <img class="phone-wallpaper-img" data-b1-src="${escapeHtml(wp.url)}" alt="" style="filter:blur(${wpBlur}px);" />
        <div class="phone-wallpaper-scrim" style="background:rgba(6,8,14,${wpDim.toFixed(2)});"></div>
      ` : '';
      body.innerHTML = `
        ${wpLayerHtml}
        <div class="phone-home-scroll">
          <button type="button" class="phone-widget-card" onclick="CabinUI.openPhoneView('${isAuthor() ? 'inbox' : 'dm'}')">
            <div style="width:48px;height:48px;border-radius:15px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;">
              <canvas id="phone-widget-rudy-can" width="72" height="96" style="height:46px;width:auto;"></canvas>
            </div>
            <div style="flex:1;min-width:0;">
              <div style="display:flex;align-items:center;gap:6px;">
                <span class="font-serif-editorial" style="font-size:16px;color:#fff;">Rudy</span>
                <span style="font-size:10.5px;color:#7dd3fc;">${meta.icon} ${escapeHtml(meta.label)}</span>
              </div>
              <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${_rudyStatus.note ? `“${escapeHtml(_rudyStatus.note)}”` : (isAuthor() ? '点此查看好友 IG 收件箱 ↗' : '点这里直接打开与 Rudy 的 IG 私聊 ↗')}
              </div>
            </div>
          </button>

          <div class="phone-app-grid">
            <button type="button" class="phone-app-item" onclick="CabinUI.openPhoneView('${isAuthor() ? 'inbox' : 'dm'}')">
              <div class="phone-app-icon" style="background:linear-gradient(145deg,#833ab4,#fd1d1d,#fcb045);">
                <span>💬</span>
                ${_dmUnreadTotal > 0 ? `<span class="phone-app-badge">${_dmUnreadTotal}</span>` : ''}
              </div>
              <span class="phone-app-label">${isAuthor() ? 'IG 私信箱' : 'Rudy'}</span>
            </button>

            <button type="button" class="phone-app-item" onclick="CabinUI.openPhoneView('group')">
              <div class="phone-app-icon" style="background:linear-gradient(145deg,#0a84ff,#5b51d8);">
                <span>👥</span>
                ${_groupHasUnread ? '<span class="phone-app-badge">•</span>' : ''}
              </div>
              <span class="phone-app-label">Friends 群</span>
            </button>

            <button type="button" class="phone-app-item" onclick="CabinUI.openPhoneView('moments')">
              <div class="phone-app-icon" style="background:linear-gradient(145deg,#1e293b,#0f172a);">
                <span>📸</span>
              </div>
              <span class="phone-app-label">Moments</span>
            </button>

            <button type="button" class="phone-app-item" onclick="CabinUI.openPhoneView('notes')">
              <div class="phone-app-icon" style="background:linear-gradient(145deg,#1f2937,#111827);">
                <span>📝</span>
              </div>
              <span class="phone-app-label">Notes</span>
            </button>

            <button type="button" class="phone-app-item" onclick="CabinUI.openPhoneView('vinyl')">
              <div class="phone-app-icon" style="background:linear-gradient(145deg,#2a1826,#101218);">
                <span>💿</span>
              </div>
              <span class="phone-app-label">Vinyl</span>
            </button>

            ${isAuthor() ? `
            <button type="button" class="phone-app-item" onclick="CabinUI.openPhoneView('wallpaper')">
              <div class="phone-app-icon" style="background:linear-gradient(145deg,#14304a,#0c1829);">
                <span>🖼</span>
              </div>
              <span class="phone-app-label">手机壁纸</span>
            </button>` : ''}
          </div>

          <div class="b1-section-box" style="margin-top:auto;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="font-mono-code" style="font-size:10.5px;color:#7dd3fc;">当前身份：${escapeHtml(idLabel)}</span>
              ${(!isAuthor() && saved) ? `<button type="button" class="btn-ghost is-danger" style="padding:3px 9px;font-size:10.5px;" onclick="CabinUI.forgetPersistedB1Session()">退出此设备记住</button>` : ''}
            </div>
            <div style="font-size:11.5px;color:var(--text-muted);line-height:1.5;">
              ${isAuthor()
                ? '你可在「IG 私信箱」回复好友并为每位好友设置保存期限；点击「手机壁纸」可为所有 Friends 更换专属手机背景。'
                : '这里的 Moments / Notes / Vinyl 仅对朋友开放。你的钥匙已安全记住，在公开 Moments 页留言时 Rudy 也能认出是你 ✦'}
            </div>
          </div>
        </div>
      `;
      const pwCan = document.getElementById('phone-widget-rudy-can');
      if (pwCan && window.CabinAvatar) {
        window.CabinAvatar.renderPreviewToCanvas(pwCan, { name: 'Rudy', gender: 'boy', skin: 2, hair: 0, hat: 0, glasses: 1, top: 0, bot: 0, shoe: 1 }, _rudyStatus.pose || 'idle');
      }
      hydrateB1MediaImages(body);
      return;
    }

    if (_phoneView === 'wallpaper' && isAuthor()) {
      const wp = (_b1VaultCache && _b1VaultCache.phoneWallpaper) || {};
      const curDim = Math.round((wp.dim ?? 0.56) * 100);
      const curBlur = Math.round(wp.blur ?? 4);
      body.innerHTML = `
        <div class="ig-header">
          <div style="display:flex;align-items:center;gap:8px;">
            <button type="button" class="ig-pill-icon" onclick="CabinUI.openPhoneView('home')" aria-label="Back">‹</button>
            <span style="font-size:14.5px;font-weight:600;">Customize Phone Wallpaper</span>
          </div>
          <span class="font-mono-code" style="font-size:10px;color:#7dd3fc;">ADMIN</span>
        </div>
        <div class="phone-home-scroll" style="background:#06070c;">
          <div class="b1-section-box">
            <div class="font-mono-code" style="font-size:10px;color:#7dd3fc;">FRIENDS 共享手机桌面壁纸 (存 R2)</div>
            ${wp.url ? `<div style="border-radius:14px;overflow:hidden;border:1px solid var(--glass-divider);max-height:180px;"><img data-b1-src="${escapeHtml(wp.url)}" alt="Wallpaper" style="width:100%;height:170px;object-fit:cover;display:block;" /></div>` : '<p style="font-size:12px;color:var(--text-muted);margin:4px 0;">当前为默认暗黑 OLED 桌面背景。</p>'}
            <form onsubmit="CabinUI.savePhoneWallpaper(event)" style="display:flex;flex-direction:column;gap:10px;">
              <label class="font-mono-code" style="font-size:10.5px;color:var(--text-muted);">
                选择新壁纸图片 (可选，留空只调滤镜)
                <input id="b1-wp-file" type="file" accept="image/*" class="input-box" style="margin-top:4px;font-size:11px;" />
              </label>
              <label class="font-mono-code" style="font-size:10.5px;color:var(--text-muted);display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <span>暗化遮罩 (${curDim}%)</span>
                <input id="b1-wp-dim" type="range" min="15" max="85" value="${curDim}" style="flex:1;" />
              </label>
              <label class="font-mono-code" style="font-size:10.5px;color:var(--text-muted);display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <span>背景模糊 (${curBlur}px)</span>
                <input id="b1-wp-blur" type="range" min="0" max="20" value="${curBlur}" style="flex:1;" />
              </label>
              <div style="display:flex;gap:8px;justify-content:flex-end;">
                ${wp.url ? `<button type="button" class="btn-ghost is-danger" onclick="CabinUI.clearPhoneWallpaper()">恢复默认纯黑</button>` : ''}
                <button id="b1-wp-save" type="submit" class="btn-primary">保存壁纸 ✦</button>
              </div>
            </form>
          </div>
        </div>
      `;
      hydrateB1MediaImages(body);
      return;
    }

    if (_phoneView === 'inbox') {
      const listHtml = _dmThreads.length === 0
        ? '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);text-align:center;padding:30px 10px;">还没有可私聊的 Friend 钥匙，请先到控制台钥匙管家创建 🔑</p>'
        : _dmThreads.map(t => `
            <button type="button" class="item-card" style="width:100%;text-align:left;display:flex;align-items:center;gap:12px;background:#11131a;" onclick="CabinUI.openPhoneView('dm','${escapeHtml(t.threadId)}')">
              <div class="ig-avatar" style="width:42px;height:42px;font-weight:600;color:#fff;background:linear-gradient(135deg,#5b51d8,#3797f0);">${escapeHtml((t.label || 'F').slice(0, 1).toUpperCase())}</div>
              <div style="flex:1;min-width:0;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <span style="font-size:14.5px;font-weight:600;color:#fff;">${escapeHtml(t.label)}</span>
                  <span class="font-mono-code" style="font-size:10px;color:var(--text-muted);">${t.lastAt ? escapeHtml(formatBeijingShort(t.lastAt)) : ''}</span>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:3px;">
                  <span style="font-size:12px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(t.lastText || '点击开始对话…')}</span>
                  ${t.unread > 0 ? `<span class="hud-phone-badge is-show">${t.unread}</span>` : `<span class="font-mono-code" style="font-size:9.5px;color:rgba(255,255,255,0.4);">${escapeHtml(formatPolicySummary(t.policy))}</span>`}
                </div>
              </div>
            </button>
          `).join('');

      body.innerHTML = `
        <div class="ig-header">
          <div style="display:flex;align-items:center;gap:8px;">
            <button type="button" class="ig-pill-icon" onclick="CabinUI.openPhoneView('home')" aria-label="Back">‹</button>
            <span style="font-size:15px;font-weight:600;">rudy · Direct Inbox</span>
          </div>
          <span class="font-mono-code" style="font-size:10px;color:#7dd3fc;">R2 ENCRYPTED</span>
        </div>
        <div class="phone-home-scroll" style="gap:9px;background:#000;">${listHtml}</div>
      `;
      return;
    }

    if (['moments', 'notes', 'vinyl'].includes(_phoneView)) {
      const titles = { moments: 'Private Moments', notes: 'Private Notes', vinyl: 'Private Vinyl' };
      body.innerHTML = `
        <div class="ig-header">
          <div style="display:flex;align-items:center;gap:8px;">
            <button type="button" class="ig-pill-icon" onclick="CabinUI.openPhoneView('home')" aria-label="Back">‹</button>
            <span style="font-size:14.5px;font-weight:600;">${titles[_phoneView]}</span>
          </div>
          ${isAuthor() && !_b1EditorState ? `<button type="button" class="btn-primary" style="padding:4px 10px;font-size:11px;" onclick="CabinUI.openArchiveEditor('${_phoneView}')">+ 新增</button>` : '<span class="font-mono-code" style="font-size:10px;color:var(--text-muted);">FRIENDS ONLY</span>'}
        </div>
        <div id="phone-vault-mount" class="phone-vault-scroll">
          <p class="font-mono-code" style="font-size:12px;color:var(--text-muted);">Decrypting...</p>
        </div>
      `;
      if (_b1VaultCache) renderArchiveModalBody();
      return;
    }

    // 'dm' or 'group' IG Chat Shell
    const isGroup = _phoneView === 'group';
    const meta = RUDY_POSE_META[_rudyStatus.pose] || RUDY_POSE_META.idle;
    const headerTitle = isGroup ? 'Friends Lounge' : (isAuthor() ? _dmPeerLabel : 'rudy');
    const headerSub = isGroup
      ? 'Admin & Friends 公共聊天室 · 仅存 R2'
      : (isAuthor() ? `保存策略: ${formatPolicySummary(_dmPolicy)}` : `${meta.icon} ${meta.label}`);
    const backTarget = isGroup ? 'home' : (isAuthor() ? 'inbox' : 'home');
    const avatarHtml = isGroup
      ? `<div class="ig-avatar" style="background:linear-gradient(135deg,#0a84ff,#5b51d8);font-size:15px;">👥</div>`
      : (isAuthor()
          ? `<div class="ig-avatar" style="background:linear-gradient(135deg,#5b51d8,#3797f0);color:#fff;font-weight:600;"><span id="ig-dm-peer-avatar-char">${escapeHtml((_dmPeerLabel || 'F').slice(0, 1).toUpperCase())}</span><span class="ig-online-dot"></span></div>`
          : `<div class="ig-avatar"><canvas id="ig-rudy-avatar-can" width="56" height="56" style="width:30px;height:30px;border-radius:50%;display:block;"></canvas><span class="ig-online-dot"></span></div>`);

    const policyBarHtml = (!isGroup && isAuthor() && _dmPolicyOpen) ? `
      <div style="padding:10px 12px;background:#10131c;border-bottom:1px solid rgba(255,255,255,0.1);display:flex;flex-direction:column;gap:8px;flex-shrink:0;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span class="font-mono-code" style="font-size:10px;color:#7dd3fc;">为 ${escapeHtml(_dmPeerLabel)} 定制保存期限</span>
          <button type="button" class="btn-ghost is-danger" style="padding:2px 8px;font-size:10.5px;" onclick="CabinUI.clearDmThread()">清空此会话</button>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <select id="dm-policy-days" class="input-box" style="flex:1;padding:5px 8px;font-size:11.5px;">
            <option value="0" ${Number(_dmPolicy.dmRetentionDays) === 0 ? 'selected' : ''}>永久保留 (仅按条数裁剪)</option>
            <option value="1" ${Number(_dmPolicy.dmRetentionDays) === 1 ? 'selected' : ''}>保留 24 小时后自动销毁</option>
            <option value="7" ${Number(_dmPolicy.dmRetentionDays) === 7 ? 'selected' : ''}>保留 7 天</option>
            <option value="30" ${Number(_dmPolicy.dmRetentionDays) === 30 ? 'selected' : ''}>保留 30 天</option>
            <option value="90" ${Number(_dmPolicy.dmRetentionDays) === 90 ? 'selected' : ''}>保留 90 天</option>
          </select>
          <select id="dm-policy-max" class="input-box" style="width:94px;padding:5px 8px;font-size:11.5px;">
            <option value="120" ${Number(_dmPolicy.dmMaxMessages) === 120 ? 'selected' : ''}>120 条</option>
            <option value="300" ${Number(_dmPolicy.dmMaxMessages) === 300 ? 'selected' : ''}>300 条</option>
            <option value="500" ${Number(_dmPolicy.dmMaxMessages) === 500 ? 'selected' : ''}>500 条</option>
          </select>
          <button type="button" class="btn-primary" style="padding:5px 11px;font-size:11px;" onclick="CabinUI.saveDmPolicy()">应用</button>
        </div>
      </div>
    ` : '';

    body.innerHTML = `
      <div class="ig-header">
        <div style="display:flex;align-items:center;gap:9px;min-width:0;">
          <button type="button" class="ig-pill-icon" onclick="CabinUI.openPhoneView('${backTarget}')" aria-label="Back" style="font-size:18px;">‹</button>
          ${avatarHtml}
          <div style="min-width:0;">
            <div id="ig-dm-peer-title" style="font-size:14px;font-weight:600;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(headerTitle)}</div>
            <div class="font-mono-code" style="font-size:10px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(headerSub)}</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
          ${(!isGroup && isAuthor()) ? `<button type="button" class="ig-pill-icon" onclick="CabinUI.toggleDmPolicyPanel()" title="保留时长设置">⚙</button>` : ''}
        </div>
      </div>
      ${policyBarHtml}
      <div id="phone-chat-stream" class="ig-stream">
        <div class="ig-time-sep">Loading encrypted R2 messages...</div>
      </div>
      <div id="phone-chat-composer" class="ig-composer-wrap"></div>
    `;
    const igRudyCan = document.getElementById('ig-rudy-avatar-can');
    if (igRudyCan && window.CabinAvatar) {
      window.CabinAvatar.renderHeadshotToCanvas(igRudyCan, { name: 'Rudy', gender: 'boy', skin: 2, hair: 0, hat: 0, glasses: 1, top: 0, bot: 0, shoe: 1 });
    }
    renderChatComposer();
    renderChatStreamOnly(_phoneView, true);
  }

  function toggleDmPolicyPanel() {
    _dmPolicyOpen = !_dmPolicyOpen;
    renderPhoneScreen();
  }

  async function saveDmPolicy() {
    if (!isAuthor() || !_dmActiveThreadId) return;
    const daysEl = document.getElementById('dm-policy-days');
    const maxEl = document.getElementById('dm-policy-max');
    const days = Number(daysEl ? daysEl.value : 0);
    const maxMsgs = Number(maxEl ? maxEl.value : 120);
    try {
      const res = await fetch(`${API_BASE}/cabin-dm/retention`, {
        method: 'PATCH',
        headers: getB1AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ threadId: _dmActiveThreadId, dmRetentionDays: days, dmMaxMessages: maxMsgs })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'Update failed');
      _dmPolicy = json.policy || { dmRetentionDays: days, dmMaxMessages: maxMsgs };
      _dmPolicyOpen = false;
      showToast(`已更新策略：${formatPolicySummary(_dmPolicy)}`);
      renderPhoneScreen();
      await fetchActiveChatMessages(false);
    } catch (err) {
      showToast(err.message || '策略更新失败');
    }
  }

  async function clearDmThread() {
    if (!isAuthor() || !_dmActiveThreadId) return;
    if (!window.confirm(`确定清空与 ${_dmPeerLabel} 的全部 R2 聊天记录与媒体吗？`)) return;
    try {
      const res = await fetch(`${API_BASE}/cabin-dm/messages?threadId=${encodeURIComponent(_dmActiveThreadId)}&clear=1`, {
        method: 'DELETE',
        headers: getB1AuthHeaders()
      });
      if (res.ok) {
        _dmMessages = [];
        _dmPolicyOpen = false;
        showToast('会话与关联媒体已从 R2 清空');
        renderPhoneScreen();
      }
    } catch (_e) {}
  }

  function renderChatStreamOnly(channel, forceScroll = false) {
    const stream = document.getElementById('phone-chat-stream');
    if (!stream) return;
    const msgs = channel === 'group' ? _groupMessages : _dmMessages;
    const sig = `${channel}|${_dmActiveThreadId}|${_playingVoiceId}|` + msgs.map(m => `${m.id}:${m.reaction || ''}`).join(',');
    if (!forceScroll && sig === _lastStreamSig) return;
    const wasNearBottom = (stream.scrollHeight - stream.scrollTop - stream.clientHeight) < 90;
    _lastStreamSig = sig;

    if (!msgs.length) {
      stream.innerHTML = `<div class="ig-time-sep">${channel === 'group' ? '还没有人说话，发句晚安开启聊天室 ✨' : '加密直连已就绪，文字 / 照片 / 视频 / 语音全存在 R2'}</div>`;
      return;
    }

    const myKeyId = isAuthor() ? 'admin' : (_b1Session.keyId || _b1Session.role);
    let lastDayHour = '';
    const html = msgs.map((m) => {
      const isMe = channel === 'group'
        ? (isAuthor() ? m.sender === 'admin' : (m.senderKeyId ? m.senderKeyId === myKeyId : (m.sender === _b1Session.role && m.senderLabel === _b1Session.label)))
        : (isAuthor() ? m.sender === 'admin' : m.sender !== 'admin');

      const tsLabel = formatBeijingShort(m.createdAt);
      const sepKey = tsLabel.slice(0, 8);
      const showSep = sepKey !== lastDayHour;
      lastDayHour = sepKey;

      const senderBadge = (channel === 'group' && !isMe)
        ? `<div class="ig-sender-cap">${m.sender === 'admin' ? '✦ Rudy' : (m.sender === 'friend' ? `🔑 ${escapeHtml(m.senderLabel || 'Friend')}` : '🛡 Master')}</div>`
        : '';

      let bubbleInner = '';
      let isMediaBubble = false;
      let isVoiceBubble = false;
      if (m.kind === 'image' && m.mediaUrl) {
        isMediaBubble = true;
        bubbleInner = `<img class="ig-media-img" data-b1-src="${escapeHtml(m.mediaUrl)}" alt="" onclick="CabinUI.openChatMediaLightbox('${escapeHtml(m.mediaUrl)}')" />`;
        if (m.text) bubbleInner += `<div style="padding:8px 12px;font-size:13px;">${escapeHtml(m.text)}</div>`;
      } else if (m.kind === 'video' && m.mediaUrl) {
        isMediaBubble = true;
        bubbleInner = `<div class="ig-reel-card"><video data-b1-src="${escapeHtml(m.mediaUrl)}" controls playsinline preload="metadata"></video><span class="ig-reel-badge">${escapeHtml(m.senderLabel || 'Reel')}</span></div>${m.text ? `<div style="padding:8px 12px;font-size:13px;">${escapeHtml(m.text)}</div>` : ''}`;
      } else if (m.kind === 'audio' && m.mediaUrl) {
        isVoiceBubble = true;
        const playing = _playingVoiceId === m.id;
        const dur = Math.max(1, Number(m.duration || 0));
        const durLabel = `${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')}`;
        bubbleInner = `<div class="ig-voice-pill ${playing ? 'is-playing' : ''}"><button type="button" class="ig-voice-play" onclick="CabinUI.playChatVoice('${escapeHtml(m.id)}','${escapeHtml(m.mediaUrl)}')">${playing ? SVG_PAUSE : SVG_PLAY}</button><div class="ig-voice-bars"><span style="height:40%"></span><span style="height:75%"></span><span style="height:100%"></span><span style="height:60%"></span><span style="height:90%"></span><span style="height:45%"></span><span style="height:80%"></span><span style="height:50%"></span></div><span class="font-mono-code" style="font-size:11px;opacity:0.9;flex-shrink:0;">${durLabel}</span><audio preload="auto" data-b1-src="${escapeHtml(m.mediaUrl)}" data-voice-id="${escapeHtml(m.id)}" style="display:none;"></audio></div>`;
      } else {
        bubbleInner = escapeHtml(m.text || '');
      }

      const canDel = isAuthor() || isMe;
      const bubbleCls = isMediaBubble ? 'is-media' : (isVoiceBubble ? 'is-voice' : '');
      return `
        ${showSep ? `<div class="ig-time-sep">${escapeHtml(tsLabel)}</div>` : ''}
        <div class="ig-row ${isMe ? 'is-me' : 'is-them'}">
          ${senderBadge}
          <div class="ig-bubble ${bubbleCls}" ondblclick="CabinUI.toggleChatReaction('${escapeHtml(m.id)}','❤️')">${bubbleInner}</div>
          ${m.reaction ? `<button type="button" class="ig-reaction-chip" onclick="CabinUI.toggleChatReaction('${escapeHtml(m.id)}','${escapeHtml(m.reaction)}')">${escapeHtml(m.reaction)}</button>` : ''}
          <div class="ig-msg-actions">
            <button type="button" class="ig-act-btn" onclick="CabinUI.toggleChatReaction('${escapeHtml(m.id)}','❤️')">❤️</button>
            <button type="button" class="ig-act-btn" onclick="CabinUI.toggleChatReaction('${escapeHtml(m.id)}','😂')">😂</button>
            <button type="button" class="ig-act-btn" onclick="CabinUI.toggleChatReaction('${escapeHtml(m.id)}','👍')">👍</button>
            ${canDel ? `<button type="button" class="ig-act-btn" style="color:#fda4af;" onclick="CabinUI.deleteChatMessage('${escapeHtml(m.id)}')">✕</button>` : ''}
          </div>
        </div>
      `;
    }).join('');

    stream.innerHTML = html;
    hydrateB1MediaImages(stream);
    if (forceScroll || wasNearBottom) {
      stream.scrollTop = stream.scrollHeight;
    }
  }

  function renderChatComposer() {
    const wrap = document.getElementById('phone-chat-composer');
    if (!wrap) return;
    if (_isRecordingVoice) {
      const mm = Math.floor(_voiceRecSecs / 60);
      const ss = String(_voiceRecSecs % 60).padStart(2, '0');
      wrap.innerHTML = `
        <div class="ig-pill-bar" style="border-color:rgba(255,59,48,0.55);background:rgba(255,59,48,0.12);">
          <span class="ig-rec-dot" style="margin-left:4px;"></span>
          <span class="font-mono-code" style="flex:1;font-size:12px;color:#fda4af;">正在录音 ${mm}:${ss} / 1:00</span>
          <button type="button" class="btn-ghost" style="padding:4px 10px;font-size:11px;" onclick="CabinUI.cancelVoiceRecord(false)">取消</button>
          <button type="button" class="ig-pill-send" style="background:#ff3b30;" onclick="CabinUI.stopVoiceRecord()">发送语音 ↑</button>
        </div>
      `;
      return;
    }

    const emojis = ['❤️', '😂', '🥹', '🔥', '👍', '✨', '🌙', '💤', '🎧', '🥂', '👀', '🫶'];
    wrap.innerHTML = `
      <div class="ig-emoji-bar ${_chatEmojiOpen ? 'is-open' : ''}">
        ${emojis.map(em => `<button type="button" class="ig-emoji-btn" onclick="CabinUI.appendChatEmoji('${em}')">${em}</button>`).join('')}
      </div>
      <form class="ig-pill-bar" onsubmit="CabinUI.sendPhoneChatMessage(event)">
        <button type="button" class="ig-pill-icon" onclick="CabinUI.toggleChatEmojiBar()" title="Emoji">😊</button>
        <input id="ig-msg-input" type="text" maxlength="1000" class="ig-pill-input" placeholder="Message..." autocomplete="off" />
        <button type="button" class="ig-pill-icon" onclick="CabinUI.startVoiceRecord()" title="Record Voice (max 60s)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="22"></line></svg>
        </button>
        <label class="ig-pill-icon" title="Photo / Video / Audio" style="cursor:pointer;">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
          <input id="ig-file-input" type="file" accept="image/*,video/*,audio/*" style="display:none;" onchange="CabinUI.sendPhoneChatMediaFile(this)" />
        </label>
        <button id="ig-send-btn" type="submit" class="ig-pill-send">发送</button>
      </form>
    `;
  }

  function toggleChatEmojiBar() {
    _chatEmojiOpen = !_chatEmojiOpen;
    const bar = document.querySelector('#phone-chat-composer .ig-emoji-bar');
    if (bar) bar.classList.toggle('is-open', _chatEmojiOpen);
  }

  function appendChatEmoji(em) {
    const inp = document.getElementById('ig-msg-input');
    if (!inp) return;
    inp.value += em;
    inp.focus();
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

  async function postPhoneChatPayload({ text = '', file = null, duration = 0 }) {
    if (!canB1Message()) return;
    if (_phoneView !== 'dm' && _phoneView !== 'group') return;
    if (file && file.size > 20 * 1024 * 1024) {
      showToast('单个文件不能超过 20MB');
      return;
    }
    let finalFile = file;
    if (finalFile && finalFile.type && finalFile.type.startsWith('image/')) {
      showToast('Optimizing photo...');
      finalFile = await compressImageForDm(finalFile);
    }
    const fd = new FormData();
    if (text) fd.append('text', text);
    if (finalFile) fd.append('file', finalFile, finalFile.name || 'attachment');
    if (duration > 0) fd.append('duration', String(duration));
    if (_phoneView === 'dm' && isAuthor() && _dmActiveThreadId) {
      fd.append('threadId', _dmActiveThreadId);
    }
    const endpoint = _phoneView === 'group'
      ? '/cabin-group/messages'
      : `/cabin-dm/messages${(isAuthor() && _dmActiveThreadId) ? `?threadId=${encodeURIComponent(_dmActiveThreadId)}` : ''}`;
    const res = await fetch(`${API_BASE}${endpoint}`, {
      method: 'POST',
      headers: getB1AuthHeaders(),
      body: fd
    });
    if (res.status === 403) { handleB1Revoked(); return; }
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) throw new Error(json.error || `发送失败 (${res.status})`);
    if (_phoneView === 'group') _groupMessages = Array.isArray(json.messages) ? json.messages : _groupMessages;
    else _dmMessages = Array.isArray(json.messages) ? json.messages : _dmMessages;
    renderChatStreamOnly(_phoneView, true);
  }

  async function sendPhoneChatMessage(e) {
    e.preventDefault();
    const inp = document.getElementById('ig-msg-input');
    const btn = document.getElementById('ig-send-btn');
    const text = (inp && inp.value || '').trim();
    if (!text) return;
    if (btn) btn.disabled = true;
    try {
      await postPhoneChatPayload({ text });
      if (inp) inp.value = '';
      _chatEmojiOpen = false;
      const bar = document.querySelector('#phone-chat-composer .ig-emoji-bar');
      if (bar) bar.classList.remove('is-open');
    } catch (err) {
      showToast(err.message || '发送失败');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function sendPhoneChatMediaFile(inputEl) {
    const file = inputEl && inputEl.files && inputEl.files[0] ? inputEl.files[0] : null;
    if (inputEl) inputEl.value = '';
    if (!file) return;
    showToast('Uploading to R2...');
    try {
      await postPhoneChatPayload({ file });
    } catch (err) {
      showToast(err.message || '上传失败');
    }
  }

  function encodeWav16kBlob(chunks, srcRate) {
    let total = 0;
    for (const c of chunks) total += c.length;
    if (!total) return null;
    const merged = new Float32Array(total);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }
    const targetRate = 16000;
    const ratio = Math.max(1, (srcRate || targetRate) / targetRate);
    const outLen = Math.max(1, Math.floor(total / ratio));
    const buf = new ArrayBuffer(44 + outLen * 2);
    const dv = new DataView(buf);
    const writeStr = (pos, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(pos + i, s.charCodeAt(i)); };
    writeStr(0, 'RIFF');
    dv.setUint32(4, 36 + outLen * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, 1, true);
    dv.setUint32(24, targetRate, true);
    dv.setUint32(28, targetRate * 2, true);
    dv.setUint16(32, 2, true);
    dv.setUint16(34, 16, true);
    writeStr(36, 'data');
    dv.setUint32(40, outLen * 2, true);
    let bytePos = 44;
    for (let i = 0; i < outLen; i++) {
      const fIdx = i * ratio;
      const i0 = Math.min(total - 1, Math.floor(fIdx));
      const i1 = Math.min(total - 1, i0 + 1);
      const frac = fIdx - i0;
      const smp = Math.max(-1, Math.min(1, merged[i0] * (1 - frac) + merged[i1] * frac));
      dv.setInt16(bytePos, smp < 0 ? smp * 0x8000 : smp * 0x7FFF, true);
      bytePos += 2;
    }
    return new Blob([buf], { type: 'audio/wav' });
  }

  function cleanupVoiceCaptureNodes() {
    if (_voiceProcNode) {
      try { _voiceProcNode.disconnect(); } catch (_e) {}
      _voiceProcNode.onaudioprocess = null;
      _voiceProcNode = null;
    }
    if (_voiceMuteGain) {
      try { _voiceMuteGain.disconnect(); } catch (_e) {}
      _voiceMuteGain = null;
    }
    if (_voiceAudioCtx) {
      try { _voiceAudioCtx.close(); } catch (_e) {}
      _voiceAudioCtx = null;
    }
    if (_voiceStream) {
      _voiceStream.getTracks().forEach(t => t.stop());
      _voiceStream = null;
    }
  }

  async function finalizeRecordedVoice() {
    const secs = Math.max(1, _voiceRecSecs);
    const canceled = _voiceCancelFlag;
    const pcm = _voicePcmChunks.slice();
    const rate = _voiceSampleRate;
    _voicePcmChunks = [];
    clearInterval(_voiceRecInterval);
    _isRecordingVoice = false;
    cleanupVoiceCaptureNodes();
    renderChatComposer();
    if (canceled) return;

    const wavBlob = encodeWav16kBlob(pcm, rate);
    if (!wavBlob || wavBlob.size < 120) {
      showToast('录音时间太短，请重试');
      return;
    }
    const file = new File([wavBlob], `voice-${Date.now()}.wav`, { type: 'audio/wav' });
    showToast('Sending voice...');
    try { await postPhoneChatPayload({ file, duration: secs }); }
    catch (err) { showToast(err.message || '语音发送失败'); }
  }

  async function startVoiceRecord() {
    if (_isRecordingVoice) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('当前浏览器不支持直接录音，请点右边相册图标选音频文件');
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      showToast('当前浏览器不支持音频上下文，请选文件发送');
      return;
    }
    try {
      _voiceStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      _voiceCancelFlag = false;
      _voicePcmChunks = [];
      _voiceRecorder = null;
      _voiceAudioCtx = new AudioCtx();
      _voiceSampleRate = _voiceAudioCtx.sampleRate || 16000;
      const src = _voiceAudioCtx.createMediaStreamSource(_voiceStream);
      _voiceProcNode = _voiceAudioCtx.createScriptProcessor(4096, 1, 1);
      _voiceMuteGain = _voiceAudioCtx.createGain();
      _voiceMuteGain.gain.value = 0;
      _voiceProcNode.onaudioprocess = (ev) => {
        if (!_isRecordingVoice || _voiceCancelFlag) return;
        const ch = ev.inputBuffer.getChannelData(0);
        if (ch && ch.length) _voicePcmChunks.push(new Float32Array(ch));
      };
      src.connect(_voiceProcNode);
      _voiceProcNode.connect(_voiceMuteGain);
      _voiceMuteGain.connect(_voiceAudioCtx.destination);
      if (_voiceAudioCtx.state === 'suspended') {
        await _voiceAudioCtx.resume().catch(() => {});
      }

      _isRecordingVoice = true;
      _voiceRecSecs = 0;
      renderChatComposer();
      _voiceRecInterval = setInterval(() => {
        _voiceRecSecs += 1;
        renderChatComposer();
        if (_voiceRecSecs >= 60) stopVoiceRecord();
      }, 1000);
    } catch (_err) {
      cleanupVoiceCaptureNodes();
      showToast('未拿到麦克风权限，也可从相册选择音频上传');
    }
  }

  function stopVoiceRecord() {
    if (_isRecordingVoice) {
      _voiceCancelFlag = false;
      finalizeRecordedVoice();
    }
  }

  function cancelVoiceRecord(silent = false) {
    _voiceCancelFlag = true;
    _voicePcmChunks = [];
    clearInterval(_voiceRecInterval);
    _isRecordingVoice = false;
    cleanupVoiceCaptureNodes();
    if (_voiceRecorder && _voiceRecorder.state !== 'inactive') {
      try { _voiceRecorder.stop(); } catch (_e) {}
    }
    if (!silent) renderChatComposer();
  }

  async function playChatVoice(msgId, rawUrl) {
    if (!_chatVoiceAudio) {
      _chatVoiceAudio = new Audio();
      _chatVoiceAudio.addEventListener('ended', () => {
        _playingVoiceId = '';
        renderChatStreamOnly(_phoneView, false);
      });
    }
    if (_playingVoiceId === msgId) {
      _chatVoiceAudio.pause();
      _playingVoiceId = '';
      renderChatStreamOnly(_phoneView, false);
      return;
    }
    try {
      const domEl = document.querySelector(`audio[data-voice-id="${CSS.escape ? CSS.escape(msgId) : msgId}"]`);
      const preloadedSrc = (domEl && domEl.src && domEl.src.startsWith('blob:'))
        ? domEl.src
        : (_b1BlobCache.get(rawUrl) || (!String(rawUrl).includes('/cabin-media/') ? rawUrl : ''));

      if (preloadedSrc) {
        _chatVoiceAudio.src = preloadedSrc;
        _chatVoiceAudio.currentTime = 0;
        const p = _chatVoiceAudio.play();
        _playingVoiceId = msgId;
        renderChatStreamOnly(_phoneView, false);
        await p;
        return;
      }

      const src = await resolveB1MediaSrc(rawUrl);
      _chatVoiceAudio.src = src;
      await _chatVoiceAudio.play();
      _playingVoiceId = msgId;
      renderChatStreamOnly(_phoneView, false);
    } catch (err) {
      _playingVoiceId = '';
      renderChatStreamOnly(_phoneView, false);
      const isWebmUnsupported = err && (err.name === 'NotSupportedError' || /webm/i.test(rawUrl));
      showToast(isWebmUnsupported ? '该旧语音为 WebM 格式，新版录音已全设备通用' : '无法播放语音，请重试');
    }
  }

  async function savePhoneWallpaper(e) {
    e.preventDefault();
    if (!isAuthor()) return;
    const fileInp = document.getElementById('b1-wp-file');
    const dimInp = document.getElementById('b1-wp-dim');
    const blurInp = document.getElementById('b1-wp-blur');
    const btn = document.getElementById('b1-wp-save');
    const file = fileInp && fileInp.files && fileInp.files[0];
    const curWp = (_b1VaultCache && _b1VaultCache.phoneWallpaper) || {};
    if (!file && !curWp.url) {
      showToast('请先选择一张壁纸图片');
      return;
    }
    if (btn) { btn.disabled = true; btn.textContent = '上传保存中...'; }
    try {
      let url = curWp.url || '';
      let key = curWp.key || '';
      if (file) {
        url = await uploadB1PrivateMedia(file);
        const idx = url.indexOf('/cabin-media/');
        key = idx >= 0 ? decodeURIComponent(url.slice(idx + '/cabin-media/'.length).split('?')[0]) : '';
      }
      const dim = Number(dimInp ? dimInp.value : 56) / 100;
      const blur = Number(blurInp ? blurInp.value : 4);
      const res = await fetch(`${API_BASE}/cabin-vault/appearance`, {
        method: 'POST',
        headers: getB1AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ phoneWallpaper: { url, key, dim, blur } })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'Wallpaper save failed');
      const v = await loadB1Vault();
      v.phoneWallpaper = json.phoneWallpaper || null;
      showToast('已更换 Friends 手机壁纸 ✦');
      await openPhoneView('home');
    } catch (err) {
      showToast(err.message || '壁纸保存失败');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '保存壁纸 ✦'; }
    }
  }

  async function clearPhoneWallpaper() {
    if (!isAuthor()) return;
    try {
      const res = await fetch(`${API_BASE}/cabin-vault/appearance`, {
        method: 'POST',
        headers: getB1AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ phoneWallpaper: null })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'Failed');
      const v = await loadB1Vault();
      v.phoneWallpaper = null;
      showToast('已恢复纯黑 OLED 默认壁纸');
      await openPhoneView('home');
    } catch (err) {
      showToast(err.message || '恢复失败');
    }
  }

  async function toggleChatReaction(msgId, emoji) {
    const endpoint = _phoneView === 'group' ? '/cabin-group/react' : '/cabin-dm/react';
    try {
      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: 'PATCH',
        headers: getB1AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id: msgId, emoji, threadId: _dmActiveThreadId })
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.ok && Array.isArray(json.messages)) {
        if (_phoneView === 'group') _groupMessages = json.messages;
        else _dmMessages = json.messages;
        renderChatStreamOnly(_phoneView, false);
      }
    } catch (_e) {}
  }

  async function deleteChatMessage(msgId) {
    const base = _phoneView === 'group' ? '/cabin-group/messages' : '/cabin-dm/messages';
    const qs = _phoneView === 'dm' && isAuthor()
      ? `?id=${encodeURIComponent(msgId)}&threadId=${encodeURIComponent(_dmActiveThreadId)}`
      : `?id=${encodeURIComponent(msgId)}`;
    try {
      const res = await fetch(`${API_BASE}${base}${qs}`, {
        method: 'DELETE',
        headers: getB1AuthHeaders()
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.ok && Array.isArray(json.messages)) {
        if (_phoneView === 'group') _groupMessages = json.messages;
        else _dmMessages = json.messages;
        renderChatStreamOnly(_phoneView, false);
      }
    } catch (_e) {}
  }

  async function openChatMediaLightbox(rawUrl) {
    const msgs = _phoneView === 'group' ? _groupMessages : _dmMessages;
    const urls = msgs.filter(m => m && m.kind === 'image' && m.mediaUrl).map(m => m.mediaUrl);
    const list = urls.length ? urls : [rawUrl];
    try {
      const resolved = await Promise.all(list.map(u => resolveB1MediaSrc(u)));
      openLightbox(resolved, Math.max(0, list.indexOf(rawUrl)));
    } catch (_e) {}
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
    _b1AdminTab = ['radar', 'keys', 'transfer', 'pending'].includes(tab) ? tab : 'radar';
    if (_b1AdminTab === 'transfer') {
      loadB1Vault().catch(() => {});
      if (!_publicTransferList) loadPublicTransferList();
    }
    renderMonitorModalBody();
  }

  function setTransferDir(dir) {
    _transferDir = dir === 'to-public' ? 'to-public' : 'to-b1';
    renderMonitorModalBody();
  }

  function setTransferType(type) {
    _transferType = ['art', 'moment', 'note'].includes(type) ? type : 'art';
    renderMonitorModalBody();
  }

  async function loadPublicTransferList(force = false) {
    if (!isAuthor()) return;
    if (_publicTransferList && !force) return _publicTransferList;
    try {
      const res = await fetch(`${API_BASE}/cabin-transfer/public-list`, {
        headers: { 'Authorization': `Bearer ${parentState.authToken}` },
        cache: 'no-store'
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.ok) {
        _publicTransferList = {
          art: Array.isArray(json.art) ? json.art : [],
          moments: Array.isArray(json.moments) ? json.moments : [],
          notes: Array.isArray(json.notes) ? json.notes : [],
          folders: Array.isArray(json.folders) ? json.folders : []
        };
      }
    } catch (_e) {}
    if (_b1AdminTab === 'transfer') renderMonitorModalBody();
    return _publicTransferList;
  }

  async function transferContentItem(direction, type, itemId, triggerRender = 'monitor') {
    if (!isAuthor() || _transferBusyId) return;
    const msg = direction === 'to-b1'
      ? '确定将这条公开内容移入地下室专属吗？（会从 Public 列表移除，仅 B1 朋友可见）'
      : '确定将这条地下室内容移出到 Public 主页吗？（会从 B1 移除，且自动剥离所有地下室私密评论）';
    if (!window.confirm(msg)) return;

    _transferBusyId = `${direction}:${type}:${itemId}`;
    if (triggerRender === 'monitor') renderMonitorModalBody();
    else renderArchiveModalBody();

    try {
      const res = await fetch(`${API_BASE}/cabin-transfer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${parentState.authToken}` },
        body: JSON.stringify({ direction, type, id: itemId })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || `Transfer failed (${res.status})`);

      _b1VaultCache = null;
      _publicTransferList = null;
      await Promise.all([loadB1Vault(true), loadPublicTransferList(true)]);
      cache.notes = null; cache.tracks = null; cache.moments = null;
      const pubTarget = type === 'art' ? 'art' : (type === 'note' ? 'work' : 'moment');
      sendToParent({ type: 'cozy-room-refresh-public', target: pubTarget });
      showToast(direction === 'to-b1' ? '已移入 B1 私密空间 ✦' : '已移出发布到 Public 博客 ↗');
    } catch (err) {
      showToast(err.message || '内容移动失败');
    } finally {
      _transferBusyId = '';
      if (triggerRender === 'monitor') renderMonitorModalBody();
      else renderArchiveModalBody();
    }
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
    const canFac = role === 'friend' && Boolean(document.getElementById('b1-new-key-fac')?.checked);
    const shareBed = role === 'friend' && Boolean(document.getElementById('b1-new-key-bed')?.checked);
    const skyAcc = role === 'friend' && Boolean(document.getElementById('b1-new-key-sky')?.checked);
    if (!label || !code) return;

    const cfg = await loadB1Keys();
    if (shareBed) (cfg.keys || []).forEach(k => { k.canShareBed = false; });
    cfg.keys.unshift({
      id: `k-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      role, label, code,
      expiresAt: computeExpiryIso(preset, customDate),
      oneTime, used: false,
      canUseFacilities: canFac,
      canShareBed: shareBed,
      skyAccess: skyAcc,
      createdAt: new Date().toISOString()
    });
    await saveB1Keys(cfg);
    showToast(`已创建 ${label} 的专属钥匙 ✦`);
  }

  async function toggleB1KeyFacility(keyId) {
    if (!isAuthor()) return;
    const cfg = await loadB1Keys();
    const item = (cfg.keys || []).find(k => k.id === keyId);
    if (!item || item.role !== 'friend') return;
    item.canUseFacilities = !item.canUseFacilities;
    await saveB1Keys(cfg);
    showToast(`${item.label}：${item.canUseFacilities ? '已开启 B1 床与浴室权限 🛏' : '已收回床/浴室使用权'}`);
  }

  async function toggleB1KeyBedShare(keyId) {
    if (!isAuthor()) return;
    const cfg = await loadB1Keys();
    const item = (cfg.keys || []).find(k => k.id === keyId);
    if (!item || item.role !== 'friend') return;
    const nextVal = !item.canShareBed;
    (cfg.keys || []).forEach(k => { k.canShareBed = false; });
    item.canShareBed = nextVal;
    await saveB1Keys(cfg);
    showToast(`${item.label}：${item.canShareBed ? '已设为唯一挚友同床位（睡觉/看书/取枕）🛌' : '已取消双人同床权限'}`);
  }

  async function toggleB1KeySkyAccess(keyId) {
    if (!isAuthor()) return;
    const cfg = await loadB1Keys();
    const item = (cfg.keys || []).find(k => k.id === keyId);
    if (!item || item.role !== 'friend') return;
    item.skyAccess = !item.skyAccess;
    await saveB1Keys(cfg);
    showToast(`${item.label}：${item.skyAccess ? '已授权 RF 屋顶观星电梯 ✦' : '已关闭屋顶电梯权限'}`);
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
        '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);">Syncing telemetry...</p>',
        { target: 'monitor' },
        'monitor'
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
          loadB1Keys(true).catch(() => null),
          fetchRudyStatus().catch(() => null)
        ]);
        _b1RadarLogs = Array.isArray(radarRes.logs) ? radarRes.logs : [];
        _b1RadarSummary = {
          todayVisits: Number(radarRes.todayVisits || 0),
          todayUniqueIps: Number(radarRes.todayUniqueIps || 0)
        };
      } catch (_e) {}
    } else {
      await fetchRudyStatus().catch(() => null);
    }
    renderMonitorModalBody();
  }

  function renderMonitorModalBody() {
    const body = document.getElementById('cm-body');
    if (!body) return;
    const st = parentState;
    const env = (window.CabinEngine && typeof window.CabinEngine.getEnv === 'function')
      ? window.CabinEngine.getEnv()
      : { weather: 'clear', lighting: 'midnight', hvac: _hvacMode };
    const trackLabel = (_b1ActiveTrack && _b1IsPlaying)
      ? (_b1ActiveTrack.title || 'B1 Vinyl')
      : ((st.activeTrack && st.isPlaying) ? (st.activeTrack.title || 'Vinyl') : 'STANDBY');

    const envControlsHtml = `
      <div class="b1-section-box">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="font-mono-code" style="font-size:10px;letter-spacing:0.14em;color:#7dd3fc;">CABIN ENVIRONMENT · 天气 / 光线 / 新风</span>
          <div style="display:flex;gap:6px;align-items:center;">
            <button type="button" class="btn-ghost" onclick="CabinUI.openHvacModal()">🌬️ Fresh Air</button>
            ${canB1Message() ? `<button type="button" class="btn-ghost" onclick="CabinUI.openB1DmModal()">💬 Message Rudy</button>` : ''}
          </div>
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
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <span class="font-mono-code" style="font-size:10px;color:var(--text-muted);width:58px;">HVAC</span>
          ${[
            { k: 'fresh', l: '🌬️ Fresh' }, { k: 'forest', l: '🌿 Forest' },
            { k: 'warm', l: '🔥 Warm' }, { k: 'off', l: '⏸ Off' }
          ].map(hv => `<button type="button" class="chip-btn ${(env.hvac || _hvacMode) === hv.k ? 'is-active' : ''}" onclick="CabinUI.setHvacMode('${hv.k}')">${hv.l}</button>`).join('')}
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
              <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--text-muted);cursor:pointer;">
                <input id="b1-new-key-fac" type="checkbox" /> 🛏 可用床与浴室
              </label>
              <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--text-muted);cursor:pointer;">
                <input id="b1-new-key-bed" type="checkbox" /> 🛌 唯一同床伴侣
              </label>
              <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--text-muted);cursor:pointer;">
                <input id="b1-new-key-sky" type="checkbox" /> ✨ RF 屋顶电梯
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
                          ${k.role === 'friend' ? `<button type="button" class="btn-ghost" onclick="CabinUI.toggleB1KeyFacility('${escapeHtml(k.id)}')" title="切换床和浴室权限">${k.canUseFacilities ? '🛏 设施已开' : '🛏 仅参观'}</button>` : ''}
                          ${k.role === 'friend' ? `<button type="button" class="btn-ghost ${k.canShareBed ? 'is-active' : ''}" onclick="CabinUI.toggleB1KeyBedShare('${escapeHtml(k.id)}')" title="仅允许一位挚友触发同床睡觉/看书与床尾箱取枕动画">${k.canShareBed ? '🛌 唯一同床' : '🛌 不可同床'}</button>` : ''}
                          ${k.role === 'friend' ? `<button type="button" class="btn-ghost ${k.skyAccess ? 'is-active' : ''}" onclick="CabinUI.toggleB1KeySkyAccess('${escapeHtml(k.id)}')" title="授权使用 RF 屋顶观星电梯">${k.skyAccess ? '✨ 屋顶已开' : '✨ 仅B1'}</button>` : ''}
                          ${k.role === 'friend' ? `<button type="button" class="btn-ghost" onclick="CabinUI.closeContentModal();CabinUI.openB1DmModal('dm','${escapeHtml(k.id)}')">💬 私聊</button>` : ''}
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
      } else if (_b1AdminTab === 'transfer') {
        const pub = _publicTransferList;
        const vault = _b1VaultCache || { moments: [], notes: [], vinyl: [] };
        let items = [];
        if (_transferDir === 'to-b1') {
          if (pub) items = _transferType === 'art' ? pub.art : (_transferType === 'note' ? pub.notes : pub.moments);
        } else {
          items = _transferType === 'art' ? vault.vinyl : (_transferType === 'note' ? vault.notes : vault.moments);
        }
        const rowsHtml = (!pub && _transferDir === 'to-b1')
          ? '<p class="font-mono-code" style="font-size:11px;color:var(--text-muted);margin:8px 0;">正在拉取 Public 列表...</p>'
          : (items.length === 0
            ? `<p class="font-mono-code" style="font-size:11px;color:var(--text-muted);margin:8px 0;">该分区暂无内容可移动。</p>`
            : items.slice(0, 50).map(it => {
                const rawTitle = _transferType === 'art'
                  ? `${it.title || 'Untitled'} · ${it.artist || 'Rudy'}`
                  : (_transferType === 'note' ? (it.title || 'Untitled') : (it.text || it.content || '(仅媒体动态)'));
                const preview = String(rawTitle || '').replace(/\s+/g, ' ').trim().slice(0, 72);
                const sub = _transferType === 'moment'
                  ? (it.location || it.date || (it.created_at || it.createdAt || '').slice(0, 10))
                  : ((it.createdAt || it.date || '').slice(0, 10));
                const busy = _transferBusyId === `${_transferDir}:${_transferType}:${it.id}`;
                return `
                  <div class="b1-ip-row" style="flex-direction:row;align-items:center;justify-content:space-between;gap:10px;">
                    <div style="min-width:0;flex:1;">
                      <div style="font-size:12.5px;color:#e0f2fe;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(preview || 'Untitled')}</div>
                      ${sub ? `<div class="font-mono-code" style="font-size:10px;color:var(--text-muted);margin-top:2px;">${escapeHtml(String(sub))}</div>` : ''}
                    </div>
                    <button type="button" class="btn-primary" style="flex-shrink:0;padding:5px 10px;font-size:11px;" ${busy ? 'disabled' : ''} onclick="CabinUI.transferContentItem('${_transferDir}','${_transferType}','${escapeHtml(it.id)}','monitor')">
                      ${busy ? '移动中...' : (_transferDir === 'to-b1' ? '移入 B1 →' : '↗ 移到 Public')}
                    </button>
                  </div>
                `;
              }).join(''));

        tabBody = `
          <div style="font-size:11.5px;color:var(--text-muted);line-height:1.5;">
            单纯「移动」模式：移入地下室后原公开条目自动下架、媒体转存私有保护区；移出到 Public 时自动剥离地下室私密评论。
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div class="b1-seg-bar">
              <button type="button" class="b1-seg-btn ${_transferDir === 'to-b1' ? 'is-active' : ''}" onclick="CabinUI.setTransferDir('to-b1')">Public → 移入 B1</button>
              <button type="button" class="b1-seg-btn ${_transferDir === 'to-public' ? 'is-active' : ''}" onclick="CabinUI.setTransferDir('to-public')">B1 → 移出到 Public</button>
            </div>
            <button type="button" class="btn-ghost" onclick="CabinUI.loadPublicTransferList(true)">↻ 刷新列表</button>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="chip-btn ${_transferType === 'art' ? 'is-active' : ''}" onclick="CabinUI.setTransferType('art')">💿 Art 音乐</button>
            <button type="button" class="chip-btn ${_transferType === 'moment' ? 'is-active' : ''}" onclick="CabinUI.setTransferType('moment')">📸 Moments 动态</button>
            <button type="button" class="chip-btn ${_transferType === 'note' ? 'is-active' : ''}" onclick="CabinUI.setTransferType('note')">📝 Notes 笔记</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;max-height:320px;overflow-y:auto;">${rowsHtml}</div>
        `;
      } else if (_b1AdminTab === 'sky') {
        tabBody = `
          <div class="item-card" style="display:flex;flex-direction:column;gap:10px;border-color:rgba(125,211,252,0.38);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <div>
                <div class="font-mono-code" style="font-size:10.5px;color:#7dd3fc;">RF · 屋顶观星台与热气球</div>
                <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">仅具备「屋顶电梯」权限的钥匙或站长会在 B1 左侧看见电梯入口。</div>
              </div>
              <button type="button" class="btn-primary" onclick="CabinUI.closeContentModal();CabinUI.openSkyObservatory();">🚀 乘坐电梯上 RF</button>
            </div>
          </div>

          <div class="item-card" style="display:flex;flex-direction:column;gap:8px;">
            <div class="font-mono-code" style="font-size:10.5px;color:var(--accent-gold);">⚡ 一键上传小屋 & 星空 WebP 资源包到 R2 (CDN 加速)</div>
            <div style="font-size:12px;color:var(--text-muted);line-height:1.55;">选择本地打包目录里的全部 <code style="color:#7dd3fc;">.webp</code> 文件（共 33 个，合计约 1.49 MB），自动写入 <code style="color:#7dd3fc;">cabin-assets/v20261203/</code> 并配置 1 年 immutable CDN 缓存。</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <input id="r2-pack-files-in" type="file" multiple accept=".webp,.png,.jpg" class="input-box" style="flex:1;min-width:190px;padding:6px;" />
              <button type="button" class="btn-primary" onclick="CabinUI.uploadWebpPackToR2()">☁️ 开始批量上传 R2</button>
            </div>
            <div id="r2-pack-upload-status" class="font-mono-code" style="font-size:11px;color:#86efac;"></div>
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

      const activeStatusPose = _rudyStatus.pose || 'idle';
      const adminStatusHtml = `
        <div class="b1-section-box" style="border-color:rgba(10,132,255,0.32);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="font-mono-code" style="font-size:10px;letter-spacing:0.12em;color:var(--ios-accent-tint);">HOST LIVE STATUS · 管理员实时公开状态</span>
            <span class="font-mono-code" style="font-size:10px;color:var(--text-muted);">${escapeHtml(_rudyStatus.room || 'B1')}</span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${Object.entries(RUDY_POSE_META).map(([k, m]) => `
              <button type="button" class="chip-btn ${activeStatusPose === k ? 'is-active' : ''}" onclick="CabinUI.setAuthorManualStatus('${k}','${m.room}')">${m.icon} ${m.label}</button>
            `).join('')}
          </div>
          <form onsubmit="CabinUI.submitAuthorStatusNote(event)" style="display:flex;gap:6px;margin-top:2px;">
            <input id="rudy-status-note-in" type="text" maxlength="48" class="input-box" value="${escapeHtml(_rudyStatus.note)}" placeholder="写一句公开心情签名（朋友们能直接看到）…" />
            <button type="submit" class="btn-primary" style="flex-shrink:0;">更新签名</button>
          </form>
        </div>
      `;

      adminHtml = `
        ${adminStatusHtml}
        <div class="b1-section-box" style="border-color:rgba(56,189,248,0.35);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div class="b1-seg-bar">
              <button type="button" class="b1-seg-btn ${_b1AdminTab === 'radar' ? 'is-active' : ''}" onclick="CabinUI.setB1AdminTab('radar')">📡 IP 雷达</button>
              <button type="button" class="b1-seg-btn ${_b1AdminTab === 'keys' ? 'is-active' : ''}" onclick="CabinUI.setB1AdminTab('keys')">🔑 钥匙管家 (${(keysCfg.keys || []).length})</button>
              <button type="button" class="b1-seg-btn ${_b1AdminTab === 'transfer' ? 'is-active' : ''}" onclick="CabinUI.setB1AdminTab('transfer')">🎛 内容迁移</button>
              <button type="button" class="b1-seg-btn ${_b1AdminTab === 'pending' ? 'is-active' : ''}" onclick="CabinUI.setB1AdminTab('pending')">📝 待审便利贴 (${pendingNotes.length})</button>
              <button type="button" class="b1-seg-btn ${_b1AdminTab === 'sky' ? 'is-active' : ''}" onclick="CabinUI.setB1AdminTab('sky')">☁️ RF 星空 & R2</button>
            </div>
          </div>
          ${tabBody}
        </div>
      `;
    }

    const camAssetUrl = window.CabinAvatar ? `${window.CabinAvatar.getAssetsBase()}/b1-warm-base.webp` : './assets/b1-warm-base.jpg?v=20261202-11';
    body.innerHTML = `
      <div class="crt-frame">
        <img src="${escapeHtml(camAssetUrl)}" alt="CAM-01 Sector B1" />
        <div class="crt-scanlines"></div>
        <div class="crt-hud font-mono-code">
          <span><span class="rec-dot"></span>CAM-01 · SECTOR B1 · ${escapeHtml(env.weather.toUpperCase())}</span>
          <span>HVAC:${escapeHtml(String(env.hvac || _hvacMode).toUpperCase())} · AUDIO:${escapeHtml(trackLabel.slice(0, 14))}</span>
        </div>
      </div>
      ${envControlsHtml}
      ${adminHtml}
    `;
  }

  /* ---- B1 Secret Archive (Moments / Notes / Vinyl + Comments) ---- */
  let _b1MomentView = 'timeline';
  let _b1NoteSearch = '';
  let _b1ActiveNoteId = '';

  function formatB1RichText(raw) {
    if (!raw) return '';
    let s = escapeHtml(raw);
    s = s.replace(/`([^`\n]+)`/g, '<code style="padding:1px 5px;border-radius:5px;background:rgba(255,255,255,0.1);font-family:\'JetBrains Mono\',monospace;font-size:0.86em;">$1</code>');
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:var(--ios-accent-tint);text-decoration:underline;text-underline-offset:3px;">$1</a>');
    s = s.replace(/==([^=\n]+)==/g, '<mark class="mini-highlight">$1</mark>');
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/~~([^~\n]+)~~/g, '<del style="opacity:0.55;">$1</del>');
    return s;
  }

  function setB1MomentView(mode) {
    _b1MomentView = mode === 'photos' ? 'photos' : 'timeline';
    renderArchiveModalBody();
  }

  function setB1NoteSearch(q) {
    _b1NoteSearch = String(q || '');
    const slot = document.getElementById('b1-note-list-slot');
    if (slot) slot.innerHTML = renderB1NoteListHtml();
    else renderArchiveModalBody();
  }

  function readB1NoteDetail(noteId) {
    _b1ActiveNoteId = String(noteId || '');
    _b1EditorState = null;
    renderArchiveModalBody();
  }

  async function openB1MediaLightbox(rawUrl) {
    const vault = _b1VaultCache || { moments: [] };
    const urls = (vault.moments || []).map(m => m && m.mediaUrl).filter(Boolean);
    const list = urls.length ? urls : (rawUrl ? [rawUrl] : []);
    if (!list.length) return;
    try {
      const resolved = await Promise.all(list.map(u => resolveB1MediaSrc(u)));
      const idx = Math.max(0, list.indexOf(rawUrl));
      openLightbox(resolved, idx);
    } catch (_e) {
      showToast('Could not open private image.');
    }
  }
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
      vinyl: Array.isArray(data.vinyl) ? data.vinyl : [],
      wallPoster: data.wallPoster && data.wallPoster.url ? data.wallPoster : null,
      phoneWallpaper: data.phoneWallpaper && data.phoneWallpaper.url ? data.phoneWallpaper : null
    };
    applyB1AppearanceVisuals();
    syncB1NowPlayingHud();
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
    syncB1NowPlayingHud();
    return _b1VaultCache;
  }

  async function openPosterModal() {
    openContentModal(
      'B1 WALL ART · POSTER',
      isAuthor() ? 'Customize B1 Wall Poster' : 'Framed Wall Poster',
      '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);">Loading framed poster...</p>',
      null,
      'b1-poster'
    );
    try {
      const vault = await loadB1Vault();
      renderPosterModalBody(vault);
    } catch (_e) {
      const b = document.getElementById('cm-body');
      if (b) b.innerHTML = '<p style="font-size:13px;color:#fb7185;">Could not load poster settings.</p>';
    }
  }

  function renderPosterModalBody(vault) {
    const body = document.getElementById('cm-body');
    if (!body) return;
    const poster = vault && vault.wallPoster;
    const admin = isAuthor();
    const previewHtml = (poster && poster.url)
      ? `<div style="border-radius:16px;overflow:hidden;border:1px solid var(--glass-divider);background:#0c0f16;display:flex;justify-content:center;max-height:360px;">
           <img data-b1-src="${escapeHtml(poster.url)}" alt="B1 Wall Poster" style="max-width:100%;max-height:360px;object-fit:contain;display:block;cursor:zoom-in;" onclick="CabinUI.openLightbox([this.src],0)" />
         </div>`
      : `<div class="b1-section-box" style="text-align:center;padding:34px 16px;">
           <div style="font-size:28px;margin-bottom:6px;">🖼</div>
           <div style="font-size:13px;color:var(--text-muted);">墙面画框目前为空白暖色衬纸${admin ? '，可在下方直接上传自定义海报图片。' : '。'}</div>
         </div>`;

    const adminControls = admin ? `
      <form onsubmit="CabinUI.saveWallPoster(event)" class="b1-section-box" style="border-color:rgba(10,132,255,0.42);">
        <div class="font-mono-code" style="font-size:10px;color:#7dd3fc;">ADMIN CUSTOM WALL POSTER · 无需点开即可直接在 B1 墙面看到</div>
        <input id="b1-poster-file" type="file" accept="image/*" required class="input-box" style="font-size:12px;" />
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="font-mono-code" style="font-size:10px;color:var(--text-muted);">建议竖版 3:4 图片 · 自动贴合右上木质画框</span>
          <div style="display:flex;gap:8px;">
            ${(poster && poster.url) ? `<button type="button" class="btn-ghost is-danger" onclick="CabinUI.clearWallPoster()">清空画框</button>` : ''}
            <button id="b1-poster-save" type="submit" class="btn-primary">贴到墙上 ✦</button>
          </div>
        </div>
      </form>
    ` : '';

    body.innerHTML = `${previewHtml}${adminControls}`;
    hydrateB1MediaImages(body);
  }

  async function saveWallPoster(e) {
    e.preventDefault();
    if (!isAuthor()) return;
    const inp = document.getElementById('b1-poster-file');
    const btn = document.getElementById('b1-poster-save');
    const file = inp && inp.files && inp.files[0];
    if (!file) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Uploading...'; }
    try {
      const url = await uploadB1PrivateMedia(file);
      const idx = url.indexOf('/cabin-media/');
      const key = idx >= 0 ? decodeURIComponent(url.slice(idx + '/cabin-media/'.length).split('?')[0]) : '';
      const res = await fetch(`${API_BASE}/cabin-vault/appearance`, {
        method: 'POST',
        headers: getB1AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ wallPoster: { url, key } })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'Poster save failed');
      const vault = await loadB1Vault();
      vault.wallPoster = json.wallPoster || null;
      applyB1AppearanceVisuals();
      renderPosterModalBody(vault);
      showToast('已更新 B1 墙面自定义海报 ✦');
    } catch (err) {
      showToast(err.message || '上传失败');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '贴到墙上 ✦'; }
    }
  }

  async function clearWallPoster() {
    if (!isAuthor()) return;
    try {
      const res = await fetch(`${API_BASE}/cabin-vault/appearance`, {
        method: 'POST',
        headers: getB1AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ wallPoster: null })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'Failed');
      const vault = await loadB1Vault();
      vault.wallPoster = null;
      applyB1AppearanceVisuals();
      renderPosterModalBody(vault);
      showToast('已还原空白墙面画框');
    } catch (err) {
      showToast(err.message || '操作失败');
    }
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
    _b1ActiveNoteId = '';
    trackTabVisit(_b1ArchiveTab);
    openContentModal(
      'SECTOR B1 · SECRET ARCHIVE',
      'Private Vault',
      '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);">Decrypting private vault...</p>',
      { target: 'b1-archive' },
      'b1-archive'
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
    _b1ActiveNoteId = '';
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

  function toggleVinylComments(itemId) {
    if (!itemId) return;
    if (_expandedVinylComments.has(itemId)) _expandedVinylComments.delete(itemId);
    else _expandedVinylComments.add(itemId);
    renderArchiveModalBody();
  }

  async function toggleB1Like(tab, itemId) {
    if (!isAuthor() && !['friend', 'master'].includes(_b1Session.role)) {
      showToast('仅 Friends 与站长可点赞 ♥');
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/cabin-vault/like`, {
        method: 'POST',
        headers: getB1AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ tab, itemId })
      });
      if (res.status === 403) { handleB1Revoked(); return; }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'Like failed');
      const vault = await loadB1Vault();
      const target = (vault[tab] || []).find(x => x && x.id === itemId);
      if (target) {
        target.likesCount = Number(json.likesCount || 0);
        target.likedByMe = Boolean(json.likedByMe);
      }
      renderArchiveModalBody();
    } catch (err) {
      showToast(err.message || '点赞失败');
    }
  }

  function renderB1CommentsBlock(tab, item, opts = {}) {
    const collapsible = Boolean(opts && opts.collapsible);
    const showLikeBar = tab === 'moments' || tab === 'vinyl';
    const likesCount = Math.max(0, Number(item.likesCount) || 0);
    const liked = Boolean(item.likedByMe);
    const comments = Array.isArray(item.comments) ? item.comments : [];
    const canCmt = canB1Comment();
    const canLike = isAuthor() || ['friend', 'master'].includes(_b1Session.role);
    const isExpanded = !collapsible || _expandedVinylComments.has(item.id);
    const admin = isAuthor();

    const actionRow = (showLikeBar || collapsible) ? `
      <div class="b1-social-row">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          ${showLikeBar ? `<button type="button" class="b1-action-pill ${liked ? 'is-liked' : ''}" onclick="CabinUI.toggleB1Like('${tab}','${escapeHtml(item.id)}')" ${canLike ? '' : 'disabled'}>♥ ${likesCount}</button>` : ''}
          ${collapsible && canCmt ? `<button type="button" class="b1-action-pill" onclick="CabinUI.toggleVinylComments('${escapeHtml(item.id)}')">💬 ${comments.length} ${isExpanded ? '▴ 收起评论' : '▾ 评论'}</button>` : ''}
        </div>
        ${!collapsible && canCmt ? `<span class="font-mono-code" style="font-size:10px;color:var(--text-muted);">💬 ${comments.length} 条评论</span>` : ''}
      </div>
    ` : '';

    if (!canCmt || !isExpanded) return actionRow;
    return `
      ${actionRow}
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

  function pause1FMusicIfPlaying() {
    if (parentState.isPlaying) {
      sendToParent({ type: 'cozy-room-toggle-play' });
    }
  }

  async function playB1Track(trackId) {
    const vault = _b1VaultCache || { vinyl: [] };
    const track = (vault.vinyl || []).find(t => t.id === trackId);
    if (!track || !track.audioUrl) return;
    trackCabinVisit('B1:Vinyl');
    pause1FMusicIfPlaying();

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
        if (document.getElementById('content-modal').classList.contains('is-open') || document.getElementById('phone-vault-mount')) {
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

  async function prevB1Track() {
    const list = (_b1VaultCache && Array.isArray(_b1VaultCache.vinyl)) ? _b1VaultCache.vinyl : [];
    if (!list.length) return;
    const idx = _b1ActiveTrack ? list.findIndex(t => t.id === _b1ActiveTrack.id) : 0;
    const prevIdx = (idx - 1 + list.length) % list.length;
    await playB1Track(list[prevIdx].id);
  }

  async function nextB1Track() {
    const list = (_b1VaultCache && Array.isArray(_b1VaultCache.vinyl)) ? _b1VaultCache.vinyl : [];
    if (!list.length) return;
    const idx = _b1ActiveTrack ? list.findIndex(t => t.id === _b1ActiveTrack.id) : -1;
    const nextIdx = (idx + 1) % list.length;
    await playB1Track(list[nextIdx].id);
  }

  async function toggleB1Playback() {
    if (!_b1ActiveTrack) {
      const first = (_b1VaultCache && Array.isArray(_b1VaultCache.vinyl) && _b1VaultCache.vinyl[0]) || null;
      if (first) await playB1Track(first.id);
      return;
    }
    if (!_b1Audio) {
      await playB1Track(_b1ActiveTrack.id);
      return;
    }
    if (_b1IsPlaying) {
      _b1Audio.pause();
      _b1IsPlaying = false;
    } else {
      pause1FMusicIfPlaying();
      await _b1Audio.play().catch(() => {});
      _b1IsPlaying = true;
    }
    syncB1NowPlayingHud();
    if (_b1ArchiveTab === 'vinyl' && ((document.getElementById('content-modal').classList.contains('is-open') && _activeModalKind === 'b1-archive') || document.getElementById('phone-vault-mount'))) {
      renderArchiveModalBody();
    }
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
    const phoneVaultEl = document.getElementById('phone-vault-mount');
    const inPhone = Boolean(phoneVaultEl && document.getElementById('b1-dm-modal')?.classList.contains('is-open'));
    const body = inPhone ? phoneVaultEl : document.getElementById('cm-body');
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

  function renderB1NoteListHtml() {
    const vault = _b1VaultCache || { notes: [] };
    const admin = isAuthor();
    const q = _b1NoteSearch.trim().toLowerCase();
    const items = (vault.notes || []).filter(n => {
      if (!q) return true;
      return String(n.title || '').toLowerCase().includes(q) || String(n.content || '').toLowerCase().includes(q);
    });
    if (items.length === 0) {
      return '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);text-align:center;padding:24px 0;">No private notes match this search.</p>';
    }
    return items.map(n => {
      const excerpt = stripMarkdownForExcerpt(n.content || '');
      const cmtCount = Array.isArray(n.comments) ? n.comments.length : 0;
      return `
        <div class="mini-note-card" onclick="CabinUI.readB1NoteDetail('${escapeHtml(n.id)}')">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
            <div class="font-serif-editorial" style="font-size:16.5px;line-height:1.3;min-width:0;">${escapeHtml(n.title || 'Untitled')}</div>
            <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
              ${cmtCount > 0 ? `<span class="font-mono-code" style="font-size:10px;color:var(--ios-accent-tint);">💬 ${cmtCount}</span>` : ''}
              ${admin ? `<button type="button" class="btn-ghost" style="padding:2px 6px;font-size:11px;" onclick="event.stopPropagation();CabinUI.openArchiveEditor('notes','${escapeHtml(n.id)}')">✎</button><button type="button" class="btn-ghost is-danger" style="padding:2px 6px;font-size:11px;" onclick="event.stopPropagation();CabinUI.deleteB1Entry('notes','${escapeHtml(n.id)}')">✕</button>` : ''}
            </div>
          </div>
          ${excerpt ? `<div style="font-size:12.5px;color:var(--text-muted);line-height:1.52;">${escapeHtml(excerpt)}</div>` : ''}
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span class="font-mono-code" style="font-size:9.5px;color:rgba(255,255,255,0.36);">${escapeHtml((n.createdAt || '').slice(0, 10))}</span>
            <div style="display:flex;gap:8px;align-items:center;">
              ${admin ? `<button type="button" class="btn-ghost" style="padding:1px 7px;font-size:10px;" onclick="event.stopPropagation();CabinUI.transferContentItem('to-public','note','${escapeHtml(n.id)}','archive')">↗ 移到 Public</button>` : ''}
              <span class="font-mono-code" style="font-size:10px;color:var(--ios-accent-tint);">Read Markdown →</span>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

    let listHtml = '';
    if (_b1ArchiveTab === 'moments') {
      const items = vault.moments || [];
      const photoItems = items.filter(m => Boolean(m && (m.mediaUrl || (Array.isArray(m.mediaUrls) && m.mediaUrls.length))));
      const subBar = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div class="b1-seg-bar" style="padding:3px;">
            <button type="button" class="b1-seg-btn ${_b1MomentView === 'timeline' ? 'is-active' : ''}" onclick="CabinUI.setB1MomentView('timeline')">Timeline · ${items.length}</button>
            <button type="button" class="b1-seg-btn ${_b1MomentView === 'photos' ? 'is-active' : ''}" onclick="CabinUI.setB1MomentView('photos')">Photos · ${photoItems.length}</button>
          </div>
          <span class="font-mono-code" style="font-size:10px;color:var(--text-muted);">B1 PRIVATE MOMENTS</span>
        </div>
      `;
      if (_b1MomentView === 'photos') {
        listHtml = `${subBar}${photoItems.length === 0
          ? '<p class="font-mono-code" style="font-size:12px;color:var(--text-muted);text-align:center;padding:24px 0;">No private photos yet.</p>'
          : `<div class="mini-photo-wall">${photoItems.map(m => {
              const firstUrl = (Array.isArray(m.mediaUrls) && m.mediaUrls[0]) || m.mediaUrl || '';
              return `
                <div class="mini-photo-tile" style="cursor:pointer;" onclick="CabinUI.openB1MediaLightbox('${escapeHtml(firstUrl)}')">
                  <img data-b1-src="${escapeHtml(firstUrl)}" alt="" />
                  <span class="mini-photo-date font-mono-code">${escapeHtml((m.createdAt || '').slice(5, 10))}</span>
                </div>
              `;
            }).join('')}</div>`
        }`;
      } else {
        listHtml = `${subBar}${items.length === 0
          ? '<p style="font-size:13px;color:var(--text-muted);">No private moments yet.</p>'
          : items.map(m => {
              const urls = (Array.isArray(m.mediaUrls) && m.mediaUrls.length) ? m.mediaUrls : (m.mediaUrl ? [m.mediaUrl] : []);
              const videos = urls.filter(u => /\.(mp4|webm|mov)(\?|$)/i.test(u));
              const imgs = urls.filter(u => !/\.(mp4|webm|mov)(\?|$)/i.test(u));
              let mediaBlock = '';
              if (videos.length) {
                mediaBlock += videos.map(v => `<video data-b1-src="${escapeHtml(v)}" controls playsinline preload="metadata" style="width:100%;max-height:240px;border-radius:12px;background:#000;"></video>`).join('');
              }
              if (imgs.length === 1) {
                mediaBlock += `<div class="mini-media-1" style="cursor:pointer;" onclick="CabinUI.openB1MediaLightbox('${escapeHtml(imgs[0])}')"><img data-b1-src="${escapeHtml(imgs[0])}" alt="" /></div>`;
              } else if (imgs.length > 1) {
                mediaBlock += `<div class="mini-media-2">${imgs.slice(0, 4).map(u => `<img data-b1-src="${escapeHtml(u)}" alt="" onclick="CabinUI.openB1MediaLightbox('${escapeHtml(u)}')" />`).join('')}</div>`;
              }
              const bodyText = m.content || m.text || '';
              return `
                <div class="mini-moment-card">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                    <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
                      <span class="mini-date-dot"></span>
                      <span class="font-mono-code" style="font-size:10.5px;color:var(--text-muted);">${escapeHtml(formatBeijingShort(m.createdAt) || (m.createdAt || '').slice(0, 10))}</span>
                      ${m.location ? `<span class="font-mono-code" style="font-size:10px;color:var(--ios-accent-tint);">📍 ${escapeHtml(m.location)}</span>` : ''}
                    </div>
                    ${admin ? `<div style="display:flex;gap:5px;"><button type="button" class="btn-ghost" style="padding:2px 7px;font-size:10.5px;" onclick="CabinUI.transferContentItem('to-public','moment','${escapeHtml(m.id)}','archive')" title="移到 Public">↗</button><button type="button" class="btn-ghost" onclick="CabinUI.openArchiveEditor('moments','${escapeHtml(m.id)}')">✎</button><button type="button" class="btn-ghost is-danger" onclick="CabinUI.deleteB1Entry('moments','${escapeHtml(m.id)}')">✕</button></div>` : ''}
                  </div>
                  ${bodyText ? `<div style="font-size:13px;line-height:1.68;white-space:pre-wrap;color:var(--text-main);">${formatB1RichText(bodyText)}</div>` : ''}
                  ${mediaBlock}
                  ${renderB1CommentsBlock('moments', m)}
                </div>
              `;
            }).join('')
        }`;
      }
    } else if (_b1ArchiveTab === 'notes') {
      const items = vault.notes || [];
      const activeNote = _b1ActiveNoteId ? items.find(n => String(n.id) === String(_b1ActiveNoteId)) : null;
      if (activeNote) {
        listHtml = `
          <div class="mini-bar-row" style="justify-content:space-between;">
            <button type="button" class="btn-ghost" onclick="CabinUI.readB1NoteDetail('')">← All Private Notes</button>
            ${admin ? `<div style="display:flex;gap:5px;"><button type="button" class="btn-ghost" onclick="CabinUI.transferContentItem('to-public','note','${escapeHtml(activeNote.id)}','archive')">↗ Public</button><button type="button" class="btn-ghost" onclick="CabinUI.openArchiveEditor('notes','${escapeHtml(activeNote.id)}')">✎ Edit</button><button type="button" class="btn-ghost is-danger" onclick="CabinUI.deleteB1Entry('notes','${escapeHtml(activeNote.id)}')">✕</button></div>` : ''}
          </div>
          <div class="mini-note-reader" data-theme="dark">
            <div class="font-serif-editorial" style="font-size:21px;margin-bottom:10px;color:#fff;">${escapeHtml(activeNote.title || 'Untitled')}</div>
            <div class="mini-md">${renderMiniNoteMarkdown(activeNote.content || '')}</div>
          </div>
          ${renderB1CommentsBlock('notes', activeNote)}
        `;
      } else {
        listHtml = `
          <div class="ios-search-wrap">
            <input type="search" class="input-box" value="${escapeHtml(_b1NoteSearch)}" oninput="CabinUI.setB1NoteSearch(this.value)" placeholder="Search private notes & markdown..." />
          </div>
          <div id="b1-note-list-slot" style="display:flex;flex-direction:column;gap:9px;">${renderB1NoteListHtml()}</div>
        `;
      }
    } else {
      const items = vault.vinyl || [];
      const rowsHtml = items.length === 0
        ? '<p style="font-size:13px;color:var(--text-muted);">No private vinyl tracks yet.</p>'
        : items.map(v => {
            const isCur = _b1ActiveTrack && _b1ActiveTrack.id === v.id;
            const isSpin = isCur && _b1IsPlaying;
            const thumb = v.coverUrl
              ? `<img data-b1-src="${escapeHtml(v.coverUrl)}" alt="" />`
              : `<span style="background:radial-gradient(circle at 30% 30%, rgba(56,189,248,0.45), #11131a);width:100%;height:100%;display:flex;align-items:center;justify-content:center;">💿</span>`;
            return `
              <div class="mini-moment-card" style="gap:8px;${isCur ? 'border-color:rgba(10,132,255,0.52);background:rgba(10,132,255,0.08);' : ''}">
                <div style="display:flex;align-items:center;gap:12px;">
                  <div class="mini-art-stage-sm" style="cursor:pointer;" onclick="CabinUI.playB1Track('${escapeHtml(v.id)}')">
                    <div class="mini-art-thumb">${thumb}</div>
                    <div class="mini-art-disc-peek"></div>
                  </div>
                  <div style="flex:1;min-width:0;cursor:pointer;" onclick="CabinUI.playB1Track('${escapeHtml(v.id)}')">
                    <div style="display:flex;align-items:center;gap:6px;">
                      ${isSpin ? '<span class="mini-eq"><span></span><span></span><span></span></span>' : ''}
                      <span class="font-serif-editorial" style="font-size:15.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(v.title || 'Untitled')}</span>
                      ${isCur ? `<span class="font-mono-code" style="font-size:9px;padding:1px 6px;border-radius:9999px;background:var(--ios-accent-soft);color:var(--ios-accent-tint);flex-shrink:0;">ON DECK</span>` : ''}
                    </div>
                    <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">${escapeHtml(v.artist || 'Rudy')}</div>
                    ${v.note ? `<div class="mini-liner-quote">“${escapeHtml(v.note)}”</div>` : ''}
                  </div>
                  <div style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
                    ${admin ? `<button type="button" class="btn-ghost" style="padding:2px 7px;font-size:10.5px;" onclick="CabinUI.transferContentItem('to-public','art','${escapeHtml(v.id)}','archive')" title="移到 Public Art">↗</button><button type="button" class="btn-ghost" onclick="CabinUI.openArchiveEditor('vinyl','${escapeHtml(v.id)}')">✎</button><button type="button" class="btn-ghost is-danger" onclick="CabinUI.deleteB1Entry('vinyl','${escapeHtml(v.id)}')">✕</button>` : ''}
                    <button type="button" class="mini-circle-btn ${isCur ? 'is-active' : ''}" onclick="CabinUI.playB1Track('${escapeHtml(v.id)}')" aria-label="${isSpin ? 'Pause' : 'Play'}">${isSpin ? SVG_PAUSE : SVG_PLAY}</button>
                  </div>
                </div>
                ${renderB1CommentsBlock('vinyl', v, { collapsible: true })}
              </div>
            `;
          }).join('');

      listHtml = `<div style="display:flex;flex-direction:column;gap:8px;">${rowsHtml}</div>`;
    }

    body.innerHTML = `
      ${inPhone ? '' : `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
        <div class="b1-seg-bar">
          <button type="button" class="b1-seg-btn ${_b1ArchiveTab === 'moments' ? 'is-active' : ''}" onclick="CabinUI.switchArchiveTab('moments')">Moments (${(vault.moments || []).length})</button>
          <button type="button" class="b1-seg-btn ${_b1ArchiveTab === 'notes' ? 'is-active' : ''}" onclick="CabinUI.switchArchiveTab('notes')">Notes (${(vault.notes || []).length})</button>
          <button type="button" class="b1-seg-btn ${_b1ArchiveTab === 'vinyl' ? 'is-active' : ''}" onclick="CabinUI.switchArchiveTab('vinyl')">Vinyl (${(vault.vinyl || []).length})</button>
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          ${canB1Message() ? `<button type="button" class="btn-ghost" onclick="CabinUI.openB1DmModal()" title="Open Smartphone">📱 Phone</button>` : ''}
          ${admin && !_b1EditorState ? `<button type="button" class="btn-primary" onclick="CabinUI.openArchiveEditor('${_b1ArchiveTab}')">+ 新增</button>` : ''}
        </div>
      </div>`}
      ${editorHtml}
      ${listHtml}
    `;
    hydrateB1MediaImages(body);
  }

  async function uploadWebpPackToR2() {
    if (!isAuthor()) return;
    const inp = document.getElementById('r2-pack-files-in');
    const stEl = document.getElementById('r2-pack-upload-status');
    const files = inp && inp.files ? Array.from(inp.files).filter(f => /\.(webp|png|jpg)$/i.test(f.name)) : [];
    if (!files.length) {
      showToast('请先选择本地 WebP 资源文件');
      return;
    }
    let done = 0;
    let failed = 0;
    for (const file of files) {
      if (stEl) stEl.textContent = `正在上传 ${done + 1} / ${files.length}: ${file.name} ...`;
      try {
        const assetPath = `cabin-assets/v20261203/${file.name}`;
        const res = await fetch(`${API_BASE}/cabin-assets-upload`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${parentState.authToken}`,
            'X-Asset-Path': assetPath,
            'Content-Type': file.name.endsWith('.webp') ? 'image/webp' : (file.type || 'application/octet-stream'),
          },
          body: file,
        });
        if (!res.ok) failed += 1;
      } catch (_e) {
        failed += 1;
      }
      done += 1;
    }
    if (stEl) {
      stEl.textContent = failed === 0
        ? `✅ 全部 ${done} 个 WebP 资源已部署到 R2 CDN！`
        : `⚠️ 完成 ${done - failed}/${done}，失败 ${failed} 个。`;
    }
    showToast(failed === 0 ? `已上传 ${done} 个资源到 R2` : `部分上传失败 (${failed})`);
  }

  function boot() {
    if (window.CabinAvatar && typeof window.CabinAvatar.onAssetProgress === 'function') {
      const loaderEl = document.getElementById('cabin-asset-loader');
      const barEl = document.getElementById('cabin-loader-bar');
      const txtEl = document.getElementById('cabin-loader-text');
      window.CabinAvatar.onAssetProgress((done, total, pct) => {
        if (barEl) barEl.style.width = `${pct}%`;
        if (txtEl) txtEl.textContent = pct >= 100 ? 'Textures ready ✦' : `Loading ${done}/${total} (${pct}%)`;
        if (loaderEl && pct >= 100) {
          setTimeout(() => loaderEl.classList.add('is-done'), 320);
        }
      });
    }
    window.addEventListener('message', (e) => {
      if (!e || !e.data) return;
      if (e.data.type === 'cabin-sky-close') {
        closeSkyObservatory();
      } else if (e.data.type === 'cabin-b2-desk-close') {
        closeB2DeskModal();
      } else if (e.data.type === 'cabin-b2-desk-ready') {
        const frame = document.getElementById('b2-desk-frame');
        if (frame && frame.contentWindow) {
          frame.contentWindow.postMessage({ type: 'cabin-b2-desk-auth', ...buildAuthHandoff() }, '*');
        }
      }
    });
    syncVisitorAvatarHud();
    syncAmbientHud();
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
    getVisitorAvatarConfig,
    setAvatarGender,
    selectAvatarSkin,
    setAvatarCatTab,
    selectAvatarOption,
    randomizeAvatar,
    canAscendToSky,
    openSkyObservatory,
    closeSkyObservatory,
    canEnterB2,
    openB2DeskModal,
    closeB2DeskModal,
    broadcastBedElevator,
    uploadWebpPackToR2,
    openVisitorModal,
    closeVisitorModal,
    confirmVisitor,
    closeContentModal,
    prevTrack,
    nextTrack,
    togglePlay,
    openLightbox,
    openLightboxFromEl,
    stepLightbox,
    closeLightbox,
    openNotesModal,
    setNoteFolderFilter,
    setNoteSearchQuery,
    readNoteDetail,
    readNoteByTitle,
    openVinylModal,
    setArtMoodFilter,
    playTrack,
    openMomentsModal,
    setMomentViewMode,
    setMomentTagFilter,
    openMainMoment,
    openProfileModal,
    openGuestbookModal,
    submitGuestNote,
    approveGuestNote,
    deleteGuestNote,
    setAmbient,
    cycleAmbient,
    openKeypadModal,
    onKeypadInput,
    closeKeypadModal,
    submitKeypad,
    openB1DmModal,
    closeB1DmModal,
    openPhoneView,
    toggleDmPolicyPanel,
    saveDmPolicy,
    clearDmThread,
    sendPhoneChatMessage,
    sendPhoneChatMediaFile,
    startVoiceRecord,
    stopVoiceRecord,
    cancelVoiceRecord,
    playChatVoice,
    toggleChatReaction,
    deleteChatMessage,
    toggleChatEmojiBar,
    appendChatEmoji,
    openChatMediaLightbox,
    forgetPersistedB1Session,
    setB1Env,
    setB1AdminTab,
    setB1RadarFilter,
    ignoreB1VisitorIp,
    toggleB1KeyFlag,
    saveMasterKeyConfig,
    genRandomKeyCode,
    addB1AccessKey,
    toggleB1KeyFacility,
    toggleB1KeyBedShare,
    toggleB1KeySkyAccess,
    extendB1Key,
    deleteB1Key,
    copyB1KeyInvite,
    canUseB1Facilities,
    canShareBed,
    toggleVisitorBedHair,
    broadcastPlayerState,
    sendRealtimeWave,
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
    prevB1Track,
    nextB1Track,
    toggleB1Playback,
    isB1AudioPlaying: () => Boolean(_b1IsPlaying),
    toggleB1Like,
    toggleVinylComments,
    savePhoneWallpaper,
    clearPhoneWallpaper,
    openPosterModal,
    saveWallPoster,
    clearWallPoster,
    setTransferDir,
    setTransferType,
    loadPublicTransferList,
    transferContentItem,
    getRudyStatus,
    scheduleAuthorStatusSync,
    setAuthorManualStatus,
    submitAuthorStatusNote,
    openRudyInteractModal,
    triggerRudyInteract,
    openHvacModal,
    setHvacMode,
    toggleHvacSound,
    setB1MomentView,
    setB1NoteSearch,
    readB1NoteDetail,
    openB1MediaLightbox,
    _bindFloor(fn) {
      if (!_enterFloorFn && typeof fn === 'function') _enterFloorFn = fn;
      delete window.CabinUI._bindFloor;
    }
  };
})();
