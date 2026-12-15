'use strict';

/**
 * Client du navigateur distant intégré (SD & HD).
 * - Multi-onglets, favoris rapides, recherche dans la barre d'adresse
 * - Anti-pub / anti-popups, détecteur de flux vidéo (.m3u8/.mpd/.mp4)
 * - Mode Mobile / PC, Mode privé / session par profil, Plein écran, Presse-papiers
 */
(function () {
  const $ = (id) => document.getElementById(id);
  const canvas = $('bvCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const shell = $('bvShell') || canvas.closest('#view-browser');
  const video = $('bvVideo');
  const statusEl = $('bvStatus');
  const urlInput = $('bvUrl');
  const form = $('bvForm');
  const torRow = $('bvTorRow');
  const torToggle = $('bvTor');
  const qualitySel = $('bvQuality');
  const keys = $('bvKeys');
  const kbBtn = $('bvKeyboard');
  const newIpBtn = $('bvNewIp');
  const hdBtn = $('bvHd');
  const tabsEl = $('bvTabs');
  const tabAddBtn = $('bvTabAdd');
  const bookmarksEl = $('bvBookmarks');
  const bookmarkBtn = $('bvBookmarkBtn');
  const adblockBtn = $('bvAdblock');
  const mobileBtn = $('bvMobile');
  const privateBtn = $('bvPrivate');
  const clearCookiesBtn = $('bvClearCookies');
  const pasteBtn = $('bvPaste');
  const muteBtn = $('bvMute');
  const fsBtn = $('bvFullscreen');
  const dlBtn = $('bvDownload');
  const streamBadge = $('bvStreamBadge');
  const dlMenu = $('bvDlMenu');
  const dlQualitySel = $('bvDlQuality');
  const dlSubsChk = $('bvDlSubs');
  const dlPageBtn = $('bvDlPage');
  const streamListEl = $('bvStreamList');
  const stage = canvas.parentElement;

  const BMK_KEY = 'downll_bv_bookmarks';
  const DEFAULT_BOOKMARKS = [
    { title: 'YouTube', url: 'https://www.youtube.com' },
    { title: 'Vimeo', url: 'https://vimeo.com' },
    { title: 'Dailymotion', url: 'https://www.dailymotion.com' },
    { title: 'Twitch', url: 'https://www.twitch.tv' },
    { title: 'DuckDuckGo', url: 'https://duckduckgo.com' },
  ];

  let mode = 'sd';
  let ws = null;
  let hdWs = null;
  let connected = false;
  let started = false;
  let leaving = false;
  let pingTimer = null;
  let flashTimer = null;
  let decoding = false;
  let adblockOn = true;
  let mobileMode = false;
  let privateMode = false;
  let detectedStreams = [];
  let currentUrl = '';
  let currentTitle = '';
  let activeProfileId = null;

  let mediaSource = null;
  let sourceBuffer = null;
  let bufQueue = [];

  const activeMedia = () => (mode === 'hd' ? video : canvas);
  const activeSock = () => (mode === 'hd' ? hdWs : ws);

  function setStatus(text, show = true) {
    statusEl.textContent = text || '';
    statusEl.style.display = show && text ? '' : 'none';
  }
  function flash(text) {
    setStatus(text);
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => started && setStatus('', false), 3200);
  }

  function torParam() {
    return torToggle && torToggle.checked ? '1' : '0';
  }
  function commonParams() {
    return (
      'tor=' + torParam() +
      '&mobile=' + (mobileMode ? '1' : '0') +
      '&adblock=' + (adblockOn ? '1' : '0') +
      '&persist=' + (privateMode ? '0' : '1')
    );
  }
  function sdUrl() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    return `${proto}://${location.host}/ws/browser?${commonParams()}&dpr=${dpr}`;
  }
  function hdUrl() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    return `${proto}://${location.host}/ws/hd?${commonParams()}`;
  }
  function viewportSize() {
    if (mobileMode) {
      return { w: 412, h: 780 };
    }
    const r = stage.getBoundingClientRect();
    return {
      w: Math.max(320, Math.min(1600, Math.round(r.width) || 1024)),
      h: Math.max(240, Math.min(1000, Math.round(r.height) || 640)),
    };
  }
  function send(obj) {
    const s = activeSock();
    if (s && s.readyState === 1) s.send(JSON.stringify(obj));
  }
  function sendResize() {
    if (mode !== 'sd') return;
    const { w, h } = viewportSize();
    send({ type: 'resize', width: w, height: h });
  }
  function startPing() {
    stopPing();
    pingTimer = setInterval(() => send({ type: 'ping' }), 50000);
  }
  function stopPing() {
    if (pingTimer) clearInterval(pingTimer);
    pingTimer = null;
  }

  // --- Favoris rapides ------------------------------------------------------
  function loadBookmarks() {
    try {
      const raw = localStorage.getItem(BMK_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [...DEFAULT_BOOKMARKS];
  }
  function saveBookmarks(list) {
    try {
      localStorage.setItem(BMK_KEY, JSON.stringify(list));
    } catch {}
  }
  function normUrl(u) {
    return String(u || '').trim().replace(/\/+$/, '').toLowerCase();
  }
  function syncBookmarkBtn() {
    if (!bookmarkBtn) return;
    const list = loadBookmarks();
    const saved = currentUrl && list.some((b) => normUrl(b.url) === normUrl(currentUrl));
    bookmarkBtn.textContent = saved ? '★' : '☆';
    bookmarkBtn.classList.toggle('active', !!saved);
  }
  function renderBookmarks() {
    if (!bookmarksEl) return;
    const list = loadBookmarks();
    bookmarksEl.innerHTML = '';
    list.forEach((b, idx) => {
      const item = document.createElement('div');
      item.className = 'bv-bmk';
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'bv-bmk-go';
      go.textContent = b.title || b.url;
      go.title = b.url;
      go.addEventListener('click', () => navigateTo(b.url));
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'bv-bmk-rm';
      rm.textContent = '×';
      rm.title = 'Retirer ce favori';
      rm.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = loadBookmarks().filter((_, i) => i !== idx);
        saveBookmarks(next);
        renderBookmarks();
        syncBookmarkBtn();
      });
      item.append(go, rm);
      bookmarksEl.appendChild(item);
    });
  }

  // --- Onglets & Flux détectés ----------------------------------------------
  function renderTabs(tabs, activeId) {
    if (!tabsEl) return;
    tabsEl.innerHTML = '';
    (tabs || []).forEach((t) => {
      const chip = document.createElement('div');
      chip.className = 'bv-tab' + (t.id === activeId ? ' active' : '');
      chip.setAttribute('role', 'tab');
      chip.setAttribute('aria-selected', t.id === activeId ? 'true' : 'false');

      const lbl = document.createElement('button');
      lbl.type = 'button';
      lbl.className = 'bv-tab-lbl';
      lbl.textContent = t.title || 'Onglet';
      lbl.title = t.url || t.title || '';
      lbl.addEventListener('click', () => send({ type: 'tab-switch', id: t.id }));
      chip.appendChild(lbl);

      if ((tabs || []).length > 1) {
        const cls = document.createElement('button');
        cls.type = 'button';
        cls.className = 'bv-tab-close';
        cls.textContent = '×';
        cls.title = 'Fermer cet onglet';
        cls.addEventListener('click', (e) => {
          e.stopPropagation();
          send({ type: 'tab-close', id: t.id });
        });
        chip.appendChild(cls);
      }
      tabsEl.appendChild(chip);
    });
  }

  function renderStreams() {
    if (streamBadge) {
      streamBadge.textContent = String(detectedStreams.length);
      streamBadge.classList.toggle('hidden', detectedStreams.length === 0);
    }
    if (!streamListEl) return;
    streamListEl.innerHTML = '';
    if (!detectedStreams.length) {
      streamListEl.classList.add('hidden');
      return;
    }
    streamListEl.classList.remove('hidden');
    const hdr = document.createElement('div');
    hdr.className = 'bv-stream-hdr';
    hdr.textContent = `Flux détectés (${detectedStreams.length})`;
    streamListEl.appendChild(hdr);

    detectedStreams.forEach((s) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bv-stream-item';
      btn.title = s.url;
      let hostPath = s.url;
      try {
        const u = new URL(s.url);
        hostPath = u.hostname + u.pathname.slice(-24);
      } catch {}
      const kind = document.createElement('span');
      kind.className = 'bv-stream-kind';
      kind.textContent = s.label || s.kind || 'FLUX';
      const urlTxt = document.createElement('span');
      urlTxt.className = 'bv-stream-url';
      urlTxt.textContent = hostPath;
      btn.append(kind, urlTxt);
      btn.addEventListener('click', () => {
        triggerDownload(s.url);
        if (dlMenu) dlMenu.classList.add('hidden');
      });
      streamListEl.appendChild(btn);
    });
  }

  function triggerDownload(streamUrl) {
    const quality = dlQualitySel ? dlQualitySel.value : 'best';
    const subtitles = !!(dlSubsChk && dlSubsChk.checked);
    send({ type: 'download', url: streamUrl || null, quality, subtitles });
    flash('Téléchargement demandé…');
  }

  // --- Messages de contrôle (communs SD/HD) ----------------------------------
  function handleControl(msg) {
    if (msg.type === 'url') {
      currentUrl = msg.url && msg.url !== 'about:blank' ? msg.url : '';
      currentTitle = msg.title || '';
      if (document.activeElement !== urlInput) {
        urlInput.value = currentUrl;
      }
      syncBookmarkBtn();
    } else if (msg.type === 'ready') {
      if (newIpBtn) newIpBtn.classList.toggle('hidden', !msg.canNewIp);
      if (adblockBtn && typeof msg.adblock === 'boolean') {
        adblockOn = msg.adblock;
        adblockBtn.classList.toggle('active', adblockOn);
      }
    } else if (msg.type === 'tabs') {
      renderTabs(msg.tabs || [], msg.activeId);
    } else if (msg.type === 'streams') {
      detectedStreams = Array.isArray(msg.streams) ? msg.streams : [];
      renderStreams();
    } else if (msg.type === 'ad-blocked') {
      if (adblockBtn) adblockBtn.title = `Bloqueur de pubs (${msg.count} bloquée${msg.count > 1 ? 's' : ''})`;
    } else if (msg.type === 'cookies-cleared') {
      flash('Cookies et session effacés 🧹');
    } else if (msg.type === 'newip') {
      flash('Nouvelle IP Tor obtenue 🔄');
    } else if (msg.type === 'download-started') {
      if (window.DownLL && window.DownLL.trackDownloadJob) {
        window.DownLL.trackDownloadJob(msg.jobId, msg.url);
      }
    } else if (msg.type === 'error') {
      flash(msg.message);
    }
  }

  // --- Mode SD (canvas / JPEG) ------------------------------------------------
  function connectSd() {
    if (ws) return;
    started = false;
    setStatus('Démarrage du navigateur…');
    let sock;
    try {
      sock = new WebSocket(sdUrl());
    } catch {
      setStatus('WebSocket indisponible.');
      return;
    }
    ws = sock;
    sock.binaryType = 'arraybuffer';
    sock.onopen = () => {
      if (ws !== sock) return;
      connected = true;
      sendResize();
      send({ type: 'quality', level: qualitySel ? qualitySel.value : 'auto' });
      startPing();
    };
    sock.onmessage = (ev) => {
      if (ws !== sock) return;
      if (typeof ev.data !== 'string') drawJpeg(ev.data);
      else {
        try {
          handleControl(JSON.parse(ev.data));
        } catch {}
      }
    };
    sock.onerror = () => {
      if (ws === sock) setStatus('Connexion impossible (occupé ou non autorisé).');
    };
    sock.onclose = () => {
      if (ws !== sock) return;
      connected = false;
      stopPing();
      ws = null;
      if (!leaving && mode === 'sd') setStatus('Déconnecté — reviens sur l’onglet Navigateur.');
    };
  }
  function disconnectSd() {
    if (ws) {
      const s = ws;
      ws = null;
      try {
        s.onclose = null;
        s.onerror = null;
        s.close();
      } catch {}
    }
    stopPing();
  }
  async function drawJpeg(data) {
    if (decoding) return;
    decoding = true;
    try {
      const bmp = await createImageBitmap(new Blob([data], { type: 'image/jpeg' }));
      if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
        canvas.width = bmp.width;
        canvas.height = bmp.height;
      }
      ctx.drawImage(bmp, 0, 0);
      if (bmp.close) bmp.close();
      if (!started) {
        started = true;
        setStatus('', false);
      }
    } catch {
    } finally {
      decoding = false;
    }
  }

  // --- Mode HD (video / MSE : H.264 + AAC) ------------------------------------
  function connectHd() {
    if (hdWs) return;
    started = false;
    setStatus('Démarrage HD (son)…');
    bufQueue = [];
    sourceBuffer = null;
    try {
      mediaSource = new MediaSource();
      video.src = URL.createObjectURL(mediaSource);
      mediaSource.addEventListener('sourceopen', () => {
        try {
          sourceBuffer = mediaSource.addSourceBuffer('video/mp4; codecs="avc1.42E01E, mp4a.40.2"');
          sourceBuffer.mode = 'sequence';
          sourceBuffer.addEventListener('updateend', pumpBuf);
        } catch (e) {
          setStatus('Lecture HD non supportée : ' + e.message);
        }
      });
    } catch (e) {
      setStatus('MediaSource indisponible : ' + e.message);
      return;
    }
    let sock;
    try {
      sock = new WebSocket(hdUrl());
    } catch {
      setStatus('WebSocket HD indisponible.');
      return;
    }
    hdWs = sock;
    sock.binaryType = 'arraybuffer';
    sock.onopen = () => {
      if (hdWs !== sock) return;
      connected = true;
      startPing();
    };
    sock.onmessage = (ev) => {
      if (hdWs !== sock) return;
      if (typeof ev.data !== 'string') {
        appendChunk(ev.data);
        if (!started) {
          started = true;
          setStatus('', false);
          video.play().catch(() => {});
        }
      } else {
        try {
          handleControl(JSON.parse(ev.data));
        } catch {}
      }
    };
    sock.onerror = () => {
      if (hdWs === sock) setStatus('Connexion HD impossible (occupé ou non autorisé).');
    };
    sock.onclose = () => {
      if (hdWs !== sock) return;
      connected = false;
      stopPing();
      hdWs = null;
      if (!leaving && mode === 'hd') setStatus('HD déconnecté.');
    };
  }
  function disconnectHd() {
    if (hdWs) {
      const s = hdWs;
      hdWs = null;
      try {
        s.onclose = null;
        s.onerror = null;
        s.close();
      } catch {}
    }
    stopPing();
    try {
      video.pause();
      video.playbackRate = 1;
      video.removeAttribute('src');
      video.load();
    } catch {}
    mediaSource = null;
    sourceBuffer = null;
    bufQueue = [];
  }
  function appendChunk(buf) {
    bufQueue.push(new Uint8Array(buf));
    pumpBuf();
  }
  function pumpBuf() {
    if (sourceBuffer && !sourceBuffer.updating && bufQueue.length) {
      try {
        sourceBuffer.appendBuffer(bufQueue.shift());
      } catch {
        trimBuffer();
      }
    }
    syncLive();
  }
  function syncLive() {
    if (!video.buffered.length) return;
    let live;
    try {
      live = video.buffered.end(video.buffered.length - 1);
    } catch {
      return;
    }
    const delay = live - video.currentTime;
    if (delay > 0.9 || delay < 0) {
      try {
        video.currentTime = live - 0.12;
      } catch {}
      video.playbackRate = 1.0;
    } else if (delay > 0.5) {
      video.playbackRate = 1.05;
    } else if (delay < 0.3) {
      video.playbackRate = 1.0;
    }
    trimBuffer();
  }
  function trimBuffer() {
    try {
      if (sourceBuffer && !sourceBuffer.updating && video.buffered.length) {
        const start = video.buffered.start(0);
        if (video.currentTime - start > 3) sourceBuffer.remove(0, video.currentTime - 2);
      }
    } catch {}
  }

  // --- Bascule & Reconnexion -------------------------------------------------
  function setMode(m) {
    if (m === mode) return;
    mode = m;
    const last = urlInput.value.trim();
    if (hdBtn) hdBtn.classList.toggle('active', m === 'hd');
    if (qualitySel) qualitySel.classList.toggle('hidden', m === 'hd');
    if (muteBtn) muteBtn.classList.toggle('hidden', m !== 'hd');
    if (m === 'hd') {
      disconnectSd();
      canvas.classList.add('hidden');
      video.classList.remove('hidden');
      connectHd();
    } else {
      disconnectHd();
      video.classList.add('hidden');
      canvas.classList.remove('hidden');
      connectSd();
    }
    const renav = () => {
      const s = activeSock();
      if (s && s.readyState === 1) {
        if (last) send({ type: 'navigate', url: last });
      } else if (!leaving) setTimeout(renav, 150);
    };
    setTimeout(renav, m === 'hd' ? 400 : 250);
  }
  function reconnectActive(keepUrl) {
    const last = keepUrl != null ? keepUrl : urlInput.value.trim();
    if (mode === 'hd') {
      disconnectHd();
      connectHd();
    } else {
      disconnectSd();
      connectSd();
    }
    const renav = () => {
      const s = activeSock();
      if (s && s.readyState === 1) {
        if (last) send({ type: 'navigate', url: last });
      } else if (!leaving) setTimeout(renav, 150);
    };
    setTimeout(renav, mode === 'hd' ? 400 : 250);
  }

  function navigateTo(raw) {
    const u = String(raw || '').trim();
    if (!u) return;
    urlInput.value = u;
    if (!activeSock()) {
      reconnectActive(u);
      return;
    }
    send({ type: 'navigate', url: u });
  }

  // --- Barre d'outils & actions ---------------------------------------------
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const u = urlInput.value.trim();
    if (!u) return;
    if (mode === 'hd') connectHd();
    else connectSd();
    send({ type: 'navigate', url: u });
    urlInput.blur();
  });
  $('bvBack').addEventListener('click', () => send({ type: 'back' }));
  $('bvForward').addEventListener('click', () => send({ type: 'forward' }));
  $('bvReload').addEventListener('click', () => send({ type: 'reload' }));

  if (tabAddBtn) {
    tabAddBtn.addEventListener('click', () => send({ type: 'tab-new' }));
  }

  if (bookmarkBtn) {
    bookmarkBtn.addEventListener('click', () => {
      const u = (currentUrl || urlInput.value || '').trim();
      if (!/^https?:\/\//i.test(u)) return;
      const list = loadBookmarks();
      const idx = list.findIndex((b) => normUrl(b.url) === normUrl(u));
      if (idx >= 0) {
        list.splice(idx, 1);
      } else {
        let fallbackTitle = u.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0];
        const cleanTitle = (currentTitle || fallbackTitle).trim().slice(0, 24);
        list.push({ title: cleanTitle || fallbackTitle, url: u });
      }
      saveBookmarks(list);
      renderBookmarks();
      syncBookmarkBtn();
    });
  }

  if (dlBtn && dlMenu) {
    dlBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dlMenu.classList.toggle('hidden');
    });
    document.addEventListener('click', (e) => {
      if (!dlMenu.classList.contains('hidden') && !dlMenu.contains(e.target) && !dlBtn.contains(e.target)) {
        dlMenu.classList.add('hidden');
      }
    });
  }
  if (dlPageBtn) {
    dlPageBtn.addEventListener('click', () => {
      triggerDownload(null);
      if (dlMenu) dlMenu.classList.add('hidden');
    });
  }

  if (adblockBtn) {
    adblockBtn.addEventListener('click', () => {
      adblockOn = !adblockOn;
      adblockBtn.classList.toggle('active', adblockOn);
      adblockBtn.setAttribute('aria-pressed', adblockOn ? 'true' : 'false');
      send({ type: 'adblock', enabled: adblockOn });
      flash(adblockOn ? 'Bloqueur de pubs activé 🛡' : 'Bloqueur de pubs désactivé');
    });
  }

  if (mobileBtn) {
    mobileBtn.addEventListener('click', () => {
      mobileMode = !mobileMode;
      mobileBtn.classList.toggle('active', mobileMode);
      mobileBtn.setAttribute('aria-pressed', mobileMode ? 'true' : 'false');
      if (stage) stage.classList.toggle('is-mobile-view', mobileMode);
      reconnectActive();
      flash(mobileMode ? 'Vue Mobile activée 📱' : 'Vue PC activée');
    });
  }

  if (privateBtn) {
    privateBtn.addEventListener('click', () => {
      privateMode = !privateMode;
      privateBtn.classList.toggle('active', privateMode);
      privateBtn.setAttribute('aria-pressed', privateMode ? 'true' : 'false');
      reconnectActive();
      flash(privateMode ? 'Mode privé actif (cookies non enregistrés) 🕵️' : 'Session liée au profil actif');
    });
  }

  if (clearCookiesBtn) {
    clearCookiesBtn.addEventListener('click', () => {
      if (!confirm('Effacer les cookies et sessions enregistrées du navigateur pour ce profil ?')) return;
      send({ type: 'clear-cookies' });
    });
  }

  if (pasteBtn) {
    pasteBtn.addEventListener('click', async () => {
      try {
        if (!navigator.clipboard || !navigator.clipboard.readText) throw new Error();
        const txt = await navigator.clipboard.readText();
        if (txt) {
          send({ type: 'text', text: txt });
          flash('Texte collé 📋');
        }
      } catch {
        const manual = prompt('Texte à coller dans la page :');
        if (manual) send({ type: 'text', text: manual });
      }
    });
  }

  if (muteBtn && video) {
    muteBtn.addEventListener('click', () => {
      video.muted = !video.muted;
      muteBtn.textContent = video.muted ? '🔇' : '🔊';
      muteBtn.classList.toggle('active', video.muted);
    });
  }

  if (fsBtn && shell) {
    fsBtn.addEventListener('click', () => {
      if (document.fullscreenElement === shell) {
        document.exitFullscreen().catch(() => {});
      } else if (shell.requestFullscreen) {
        shell.requestFullscreen().catch(() => {});
      }
    });
    document.addEventListener('fullscreenchange', () => {
      const isFs = document.fullscreenElement === shell;
      fsBtn.classList.toggle('active', isFs);
      setTimeout(() => connected && sendResize(), 150);
    });
  }

  if (newIpBtn) {
    newIpBtn.addEventListener('click', () => {
      send({ type: 'newip' });
      flash('Nouvelle IP Tor en cours…');
    });
  }
  if (qualitySel) {
    qualitySel.addEventListener('change', () => send({ type: 'quality', level: qualitySel.value }));
  }
  if (hdBtn) {
    hdBtn.addEventListener('click', () => setMode(mode === 'hd' ? 'sd' : 'hd'));
  }
  if (torToggle) {
    torToggle.addEventListener('change', async () => {
      if (window.DownLLTor) {
        const st = await window.DownLLTor.setEnabled(torToggle.checked, { silent: true });
        torToggle.checked = !!st.enabled;
      }
      reconnectActive();
    });
  }

  // --- Clavier & Presse-papiers (champ caché : clavier mobile + IME) ---------
  function focusKeys() {
    try {
      keys.focus({ preventScroll: true });
    } catch {
      keys.focus();
    }
  }
  const SPECIAL = new Set([
    'Enter', 'Backspace', 'Tab', 'Escape', 'Delete', 'Home', 'End',
    'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  ]);
  const CTRL_SHORTCUTS = new Set(['a', 'c', 'x', 'z', 'y']);
  let composing = false;
  keys.addEventListener('compositionstart', () => (composing = true));
  keys.addEventListener('compositionend', (e) => {
    composing = false;
    if (e.data) send({ type: 'text', text: e.data });
    keys.value = '';
  });
  keys.addEventListener('paste', (e) => {
    const txt = e.clipboardData && e.clipboardData.getData('text');
    if (txt) {
      e.preventDefault();
      send({ type: 'text', text: txt });
      keys.value = '';
    }
  });
  keys.addEventListener('input', (e) => {
    if (composing) return;
    const t = e.inputType;
    if (t === 'insertText' && e.data) send({ type: 'text', text: e.data });
    else if (t === 'insertLineBreak' || t === 'insertParagraph') send({ type: 'key', key: 'Enter' });
    else if (t === 'deleteContentBackward') send({ type: 'key', key: 'Backspace' });
    else if (t === 'deleteContentForward') send({ type: 'key', key: 'Delete' });
    keys.value = '';
  });
  keys.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && CTRL_SHORTCUTS.has(e.key.toLowerCase())) {
      e.preventDefault();
      send({ type: 'key', key: 'Control+' + e.key.toUpperCase() });
      return;
    }
    if (SPECIAL.has(e.key)) {
      e.preventDefault();
      send({ type: 'key', key: e.key });
    }
  });
  if (kbBtn) {
    kbBtn.addEventListener('click', () => {
      if (document.activeElement === keys) keys.blur();
      else focusKeys();
    });
  }

  // --- Entrées (souris + tactile) attachées au "stage", mappées sur le média --
  function toFrac(clientX, clientY) {
    const r = activeMedia().getBoundingClientRect();
    return {
      fx: Math.min(1, Math.max(0, (clientX - r.left) / (r.width || 1))),
      fy: Math.min(1, Math.max(0, (clientY - r.top) / (r.height || 1))),
    };
  }
  const btnName = (b) => (b === 2 ? 'right' : b === 1 ? 'middle' : 'left');
  stage.addEventListener('mousedown', (e) => {
    e.preventDefault();
    focusKeys();
    const p = toFrac(e.clientX, e.clientY);
    send({ type: 'mouse', action: 'down', fx: p.fx, fy: p.fy, button: btnName(e.button) });
  });
  stage.addEventListener('mouseup', (e) => {
    const p = toFrac(e.clientX, e.clientY);
    send({ type: 'mouse', action: 'up', fx: p.fx, fy: p.fy, button: btnName(e.button) });
  });
  let lastMove = 0;
  stage.addEventListener('mousemove', (e) => {
    const now = performance.now();
    if (now - lastMove < 30) return;
    lastMove = now;
    const p = toFrac(e.clientX, e.clientY);
    send({ type: 'mouse', action: 'move', fx: p.fx, fy: p.fy });
  });
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      send({ type: 'wheel', dx: e.deltaX, dy: e.deltaY });
    },
    { passive: false }
  );
  function touchPoints(list) {
    const r = activeMedia().getBoundingClientRect();
    const arr = [];
    for (const t of list) {
      arr.push({
        fx: Math.min(1, Math.max(0, (t.clientX - r.left) / (r.width || 1))),
        fy: Math.min(1, Math.max(0, (t.clientY - r.top) / (r.height || 1))),
        id: t.identifier,
      });
    }
    return arr;
  }
  stage.addEventListener(
    'touchstart',
    (e) => {
      e.preventDefault();
      send({ type: 'touch', phase: 'start', points: touchPoints(e.touches) });
    },
    { passive: false }
  );
  stage.addEventListener(
    'touchmove',
    (e) => {
      e.preventDefault();
      send({ type: 'touch', phase: 'move', points: touchPoints(e.touches) });
    },
    { passive: false }
  );
  stage.addEventListener(
    'touchend',
    (e) => {
      e.preventDefault();
      const remaining = touchPoints(e.touches);
      send({ type: 'touch', phase: remaining.length ? 'move' : 'end', points: remaining });
    },
    { passive: false }
  );
  stage.addEventListener('touchcancel', () => send({ type: 'touch', phase: 'cancel', points: [] }));

  // --- Redimensionnement (SD) -------------------------------------------------
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => connected && sendResize(), 250);
  });

  if (video) video.addEventListener('timeupdate', syncLive);

  // --- Cycle de vie -----------------------------------------------------------
  document.addEventListener('downll:view', (e) => {
    if (e.detail.view === 'browser') {
      leaving = false;
      if (mode === 'hd') connectHd();
      else {
        connectSd();
        setTimeout(() => connected && sendResize(), 120);
      }
    }
  });
  document.addEventListener('downll:caps', (e) => {
    if (e.detail && e.detail.proxy) torRow.classList.remove('hidden');
    if (e.detail && e.detail.hd && hdBtn) hdBtn.classList.remove('hidden');
  });
  document.addEventListener('downll:tor', (e) => {
    const st = e.detail || {};
    if (torRow && (st.available || st.reachable)) torRow.classList.remove('hidden');
    const next = !!st.enabled;
    if (torToggle && torToggle.checked !== next) {
      torToggle.checked = next;
      if (connected) reconnectActive();
    }
  });
  document.addEventListener('downll:profile', (e) => {
    const nextId = e.detail && e.detail.activeId;
    if (!nextId) return;
    if (activeProfileId && activeProfileId !== nextId && connected && !privateMode) {
      activeProfileId = nextId;
      reconnectActive();
      return;
    }
    activeProfileId = nextId;
  });
  window.addEventListener('beforeunload', () => {
    leaving = true;
    disconnectSd();
    disconnectHd();
  });

  renderBookmarks();
  syncBookmarkBtn();
})();
