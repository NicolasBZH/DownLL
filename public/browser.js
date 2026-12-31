'use strict';

/**
 * Client du navigateur distant intégré (SD & HD basse latence).
 * - Décodage SD sans accumulation (slot 1 frame) + audio Web Audio PCM temps réel
 * - Mode HD (H.264/AAC) à faible latence avec rattrapage dynamique
 * - Enregistrement direct sur le serveur (Tube) sans quitter le navigateur,
 *   ou téléchargement sur l'appareil
 * - Multi-onglets, favoris, recherche omnibox, anti-pub, sniffer de flux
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
  const stateBadgesEl = $('bvStateBadges');
  const bookmarksEl = $('bvBookmarks');
  const bookmarkBtn = $('bvBookmarkBtn');
  const adblockBtn = $('bvAdblock');
  const mobileBtn = $('bvMobile');
  const privateBtn = $('bvPrivate');
  const clearCookiesBtn = $('bvClearCookies');
  const pasteBtn = $('bvPaste');
  const muteBtn = $('bvMute');
  const fsBtn = $('bvFullscreen');
  const menuBtn = $('bvMenuBtn');
  const toolsMenu = $('bvToolsMenu');
  const dlBtn = $('bvDownload');
  const streamBadge = $('bvStreamBadge');
  const dlMenu = $('bvDlMenu');
  const dlQualitySel = $('bvDlQuality');
  const dlSubsChk = $('bvDlSubs');
  const dlServerBtn = $('bvDlServer');
  const dlPageBtn = $('bvDlPage');
  const streamListEl = $('bvStreamList');
  const jobToast = $('bvJobToast');
  const stage = canvas.parentElement;

  const ICON_SOUND_OFF =
    '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/></svg>';
  const ICON_SOUND_ON =
    '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>';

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
  let pendingFrame = null;
  let adblockOn = true;
  let mobileMode = false;
  let privateMode = false;
  let canAudio = false;
  let sdAudioOn = false;
  let audioCtx = null;
  let nextAudioTime = 0;
  let detectedStreams = [];
  let currentUrl = '';
  let currentTitle = '';
  let activeProfileId = null;
  let activeToastSource = null;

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

  function setMenuToggleState(btn, on) {
    if (!btn) return;
    btn.classList.toggle('active', !!on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    const pill = btn.querySelector('.bv-pill-state');
    if (pill) pill.textContent = on ? 'ON' : 'OFF';
  }

  function syncBadges() {
    if (!stateBadgesEl) return;
    stateBadgesEl.innerHTML = '';
    const addBadge = (txt, cls) => {
      const s = document.createElement('span');
      s.className = 'bv-state-pill' + (cls ? ' ' + cls : '');
      s.textContent = txt;
      stateBadgesEl.appendChild(s);
    };
    if (mode === 'hd') addBadge('HD', 'is-hd');
    if (torToggle && torToggle.checked) addBadge('Tor', 'is-tor');
    if (mobileMode) addBadge('Mobile');
    if (privateMode) addBadge('Privé');
  }

  function syncMuteButton() {
    if (!muteBtn) return;
    const show = mode === 'hd' || canAudio;
    muteBtn.classList.toggle('hidden', !show);
    if (!show) return;
    const audible = mode === 'hd' ? !video.muted : sdAudioOn;
    muteBtn.innerHTML = audible ? ICON_SOUND_ON : ICON_SOUND_OFF;
    muteBtn.classList.toggle('active', audible);
    muteBtn.title = mode === 'hd'
      ? (audible ? 'Couper le son (HD)' : 'Rétablir le son (HD)')
      : (audible ? 'Couper le son temps réel' : 'Activer le son temps réel');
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
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    return `${proto}://${location.host}/ws/browser?${commonParams()}&dpr=${dpr}`;
  }
  function hdUrl() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    return `${proto}://${location.host}/ws/hd?${commonParams()}`;
  }
  function viewportSize() {
    if (mobileMode) return { w: 412, h: 780 };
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

  // --- Web Audio temps réel (mode SD) ----------------------------------------
  function ensureAudioCtx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) {
      try {
        audioCtx = new AC({ sampleRate: 24000, latencyHint: 'interactive' });
      } catch {
        audioCtx = new AC({ latencyHint: 'interactive' });
      }
      nextAudioTime = 0;
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playPcmChunk(ab) {
    if (!sdAudioOn) return;
    const ac = ensureAudioCtx();
    if (!ac) return;
    const samples = new Int16Array(ab);
    const frameCount = Math.floor(samples.length / 2);
    if (!frameCount) return;
    const buf = ac.createBuffer(2, frameCount, 24000);
    const ch0 = buf.getChannelData(0);
    const ch1 = buf.getChannelData(1);
    for (let i = 0; i < frameCount; i++) {
      ch0[i] = samples[i * 2] / 32768;
      ch1[i] = samples[i * 2 + 1] / 32768;
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.connect(ac.destination);
    const now = ac.currentTime;
    if (nextAudioTime < now + 0.015 || nextAudioTime > now + 0.16) {
      nextAudioTime = now + 0.03;
    }
    src.start(nextAudioTime);
    nextAudioTime += buf.duration;
  }

  // --- Toast suivi d'enregistrement serveur direct ----------------------------
  function trackServerJobToast(jobId, label) {
    if (!jobToast) return;
    if (activeToastSource) {
      activeToastSource.close();
      activeToastSource = null;
    }
    jobToast.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'bv-job-toast-head';
    const title = document.createElement('span');
    title.textContent = 'Enregistrement serveur…';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'bv-job-toast-close';
    close.innerHTML = window.DownLLUI.icon('close');
    close.setAttribute('aria-label', 'Fermer');
    close.addEventListener('click', () => {
      if (activeToastSource) {
        activeToastSource.close();
        activeToastSource = null;
      }
      jobToast.classList.add('hidden');
    });
    head.append(title, close);

    const bar = document.createElement('div');
    bar.className = 'bv-job-toast-bar';
    const fill = document.createElement('div');
    fill.className = 'bv-job-toast-fill';
    bar.appendChild(fill);

    const actions = document.createElement('div');
    actions.className = 'bv-job-toast-actions';
    const meta = document.createElement('span');
    meta.textContent = label ? String(label).slice(0, 38) : 'En file d’attente…';
    const link = document.createElement('a');
    link.className = 'bv-job-toast-link hidden';
    actions.append(meta, link);

    jobToast.append(head, bar, actions);
    jobToast.classList.remove('hidden');

    const src = new EventSource(`/api/progress/${encodeURIComponent(jobId)}`);
    activeToastSource = src;
    src.onmessage = (ev) => {
      let d;
      try {
        d = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (d.status === 'downloading') {
        const pct = Math.round(d.percent || 0);
        fill.style.width = `${pct}%`;
        meta.textContent = d.phase === 'postprocess' || pct >= 100
          ? 'Finalisation Tube…'
          : `${pct}%${d.speed ? ' · ' + d.speed : ''}`;
      } else if (d.status === 'done') {
        src.close();
        activeToastSource = null;
        fill.style.width = '100%';
        title.textContent = 'Enregistré sur le serveur';
        meta.textContent = d.fileName ? String(d.fileName).slice(0, 32) : 'Prêt';
        if (d.videoId) {
          link.href = `/watch/${encodeURIComponent(d.videoId)}`;
          link.textContent = 'Voir dans Tube';
          link.classList.remove('hidden');
        } else {
          link.href = `/api/file/${encodeURIComponent(jobId)}`;
          link.setAttribute('download', '');
          link.textContent = 'Récupérer';
          link.classList.remove('hidden');
        }
        if (window.DownLL && window.DownLL.pollJobs) window.DownLL.pollJobs();
      } else if (d.status === 'error' || d.status === 'canceled') {
        src.close();
        activeToastSource = null;
        title.textContent = d.status === 'canceled' ? 'Annulé' : 'Échec capture';
        meta.textContent = d.error ? String(d.error).slice(0, 80) : 'Erreur yt-dlp';
        if (window.DownLL && window.DownLL.pollJobs) window.DownLL.pollJobs();
      }
    };
    src.onerror = () => {
      src.close();
      activeToastSource = null;
    };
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
    bookmarkBtn.setAttribute('aria-pressed', saved ? 'true' : 'false');
    // Téléphone : une fois sur un site, les favoris ne s'affichent qu'en touchant l'adresse.
    if (bookmarksEl) bookmarksEl.classList.toggle('is-tucked', /^https?:/i.test(currentUrl || ''));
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
    hdr.textContent = `Flux vidéo détectés (${detectedStreams.length})`;
    streamListEl.appendChild(hdr);

    detectedStreams.forEach((s) => {
      const row = document.createElement('div');
      row.className = 'bv-stream-item';
      row.title = s.url;
      let hostPath = s.url;
      try {
        const u = new URL(s.url);
        hostPath = u.hostname + u.pathname.slice(-20);
      } catch {}
      const kind = document.createElement('span');
      kind.className = 'bv-stream-kind';
      kind.textContent = s.label || s.kind || 'FLUX';
      const urlTxt = document.createElement('span');
      urlTxt.className = 'bv-stream-url';
      urlTxt.textContent = hostPath;

      const btnSrv = document.createElement('button');
      btnSrv.type = 'button';
      btnSrv.className = 'bv-stream-act primary';
      btnSrv.textContent = 'Tube';
      btnSrv.title = 'Enregistrer sur le serveur (Tube)';
      btnSrv.addEventListener('click', () => {
        triggerDownload(s.url, 'server');
        if (dlMenu) dlMenu.classList.add('hidden');
      });

      const btnDev = document.createElement('button');
      btnDev.type = 'button';
      btnDev.className = 'bv-stream-act';
      btnDev.innerHTML = window.DownLLUI.icon('download');
      btnDev.setAttribute('aria-label', 'Télécharger sur cet appareil');
      btnDev.title = 'Télécharger sur cet appareil';
      btnDev.addEventListener('click', () => {
        triggerDownload(s.url, 'device');
        if (dlMenu) dlMenu.classList.add('hidden');
      });

      row.append(kind, urlTxt, btnSrv, btnDev);
      streamListEl.appendChild(row);
    });
  }

  function triggerDownload(streamUrl, target = 'server') {
    const quality = dlQualitySel ? dlQualitySel.value : 'best';
    const subtitles = !!(dlSubsChk && dlSubsChk.checked);
    send({ type: 'download', url: streamUrl || null, quality, subtitles, target });
    if (target === 'device') flash('Téléchargement demandé…');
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
      canAudio = !!msg.canAudio;
      if (newIpBtn) newIpBtn.classList.toggle('hidden', !msg.canNewIp);
      if (typeof msg.adblock === 'boolean') {
        adblockOn = msg.adblock;
        setMenuToggleState(adblockBtn, adblockOn);
      }
      syncMuteButton();
      syncBadges();
      if (mode === 'sd' && canAudio && sdAudioOn) {
        send({ type: 'audio', enabled: true });
      }
    } else if (msg.type === 'tabs') {
      renderTabs(msg.tabs || [], msg.activeId);
    } else if (msg.type === 'streams') {
      detectedStreams = Array.isArray(msg.streams) ? msg.streams : [];
      renderStreams();
    } else if (msg.type === 'ad-blocked') {
      if (adblockBtn) adblockBtn.title = `${msg.count} pub(s) bloquée(s)`;
    } else if (msg.type === 'cookies-cleared') {
      flash('Cookies et session effacés');
    } else if (msg.type === 'newip') {
      flash('Nouvelle IP Tor obtenue');
    } else if (msg.type === 'download-started') {
      if (msg.target === 'device') {
        if (window.DownLL && window.DownLL.trackDownloadJob) {
          window.DownLL.trackDownloadJob(msg.jobId, msg.title || msg.url);
        }
      } else {
        trackServerJobToast(msg.jobId, msg.title || msg.url);
      }
    } else if (msg.type === 'error') {
      flash(msg.message);
    }
  }

  // --- Mode SD (canvas / JPEG + Audio PCM) -----------------------------------
  function connectSd() {
    if (ws) return;
    started = false;
    pendingFrame = null;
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
      if (typeof ev.data !== 'string') {
        const bytes = new Uint8Array(ev.data);
        if (!bytes.length) return;
        if (bytes[0] === 0x01) scheduleFrame(ev.data.slice(1));
        else if (bytes[0] === 0x02) playPcmChunk(ev.data.slice(1));
        else if (bytes[0] === 0xff && bytes[1] === 0xd8) scheduleFrame(ev.data);
      } else {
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
      if (!leaving && mode === 'sd') setStatus('Déconnecté. Touche ici pour te reconnecter.');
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
    pendingFrame = null;
    stopPing();
  }

  function scheduleFrame(buf) {
    pendingFrame = buf;
    if (!decoding) drainFrames();
  }
  async function drainFrames() {
    if (decoding) return;
    decoding = true;
    try {
      while (pendingFrame) {
        const data = pendingFrame;
        pendingFrame = null;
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
      if (!leaving && mode === 'hd') setStatus('Déconnecté. Touche ici pour te reconnecter.');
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
    if (delay > 0.38 || delay < 0) {
      try {
        video.currentTime = live - 0.06;
      } catch {}
      video.playbackRate = 1.0;
    } else if (delay > 0.18) {
      video.playbackRate = 1.08;
    } else if (delay < 0.1) {
      video.playbackRate = 1.0;
    }
    trimBuffer();
  }
  function trimBuffer() {
    try {
      if (sourceBuffer && !sourceBuffer.updating && video.buffered.length) {
        const start = video.buffered.start(0);
        if (video.currentTime - start > 2.5) sourceBuffer.remove(0, video.currentTime - 1.5);
      }
    } catch {}
  }

  // --- Bascule & Reconnexion -------------------------------------------------
  function setMode(m) {
    if (m === mode) return;
    mode = m;
    const last = urlInput.value.trim();
    setMenuToggleState(hdBtn, m === 'hd');
    if (qualitySel && qualitySel.parentElement) {
      qualitySel.parentElement.classList.toggle('hidden', m === 'hd');
    }
    if (m === 'hd') {
      sdAudioOn = false;
      send({ type: 'audio', enabled: false });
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
    syncMuteButton();
    syncBadges();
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
    syncBadges();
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

  // --- Barre d'outils & Menus -----------------------------------------------
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const u = urlInput.value.trim();
    if (!u) return;
    if (mode === 'hd') connectHd();
    else connectSd();
    send({ type: 'navigate', url: u });
    urlInput.blur();
  });
  urlInput.addEventListener('focus', () => {
    urlInput.select();
    if (bookmarksEl) bookmarksEl.classList.add('is-open');
  });
  // Délai : laisse le temps au toucher sur un favori d'aboutir.
  urlInput.addEventListener('blur', () => {
    setTimeout(() => bookmarksEl && bookmarksEl.classList.remove('is-open'), 250);
  });
  // Session coupée : un toucher sur l'écran suffit pour repartir.
  stage.addEventListener('pointerup', () => {
    if (ws || hdWs) return;
    reconnectActive(currentUrl || '');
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
        const fallbackTitle = u.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0];
        const cleanTitle = (currentTitle || fallbackTitle).trim().slice(0, 24);
        list.push({ title: cleanTitle || fallbackTitle, url: u });
      }
      saveBookmarks(list);
      renderBookmarks();
      syncBookmarkBtn();
    });
  }

  function closePopovers() {
    if (dlMenu) dlMenu.classList.add('hidden');
    if (toolsMenu) toolsMenu.classList.add('hidden');
  }

  if (dlBtn && dlMenu) {
    dlBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = dlMenu.classList.contains('hidden');
      closePopovers();
      if (open) dlMenu.classList.remove('hidden');
    });
  }
  if (menuBtn && toolsMenu) {
    menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = toolsMenu.classList.contains('hidden');
      closePopovers();
      if (open) toolsMenu.classList.remove('hidden');
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePopovers();
  });
  document.addEventListener('click', (e) => {
    if (dlMenu && !dlMenu.classList.contains('hidden') && !dlMenu.contains(e.target) && !dlBtn.contains(e.target)) {
      dlMenu.classList.add('hidden');
    }
    if (toolsMenu && !toolsMenu.classList.contains('hidden') && !toolsMenu.contains(e.target) && !menuBtn.contains(e.target)) {
      toolsMenu.classList.add('hidden');
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePopovers();
  });

  if (dlServerBtn) {
    dlServerBtn.addEventListener('click', () => {
      triggerDownload(null, 'server');
      closePopovers();
    });
  }
  if (dlPageBtn) {
    dlPageBtn.addEventListener('click', () => {
      triggerDownload(null, 'device');
      closePopovers();
    });
  }

  if (adblockBtn) {
    adblockBtn.addEventListener('click', () => {
      adblockOn = !adblockOn;
      setMenuToggleState(adblockBtn, adblockOn);
      send({ type: 'adblock', enabled: adblockOn });
      flash(adblockOn ? 'Bloqueur de pubs activé' : 'Bloqueur de pubs désactivé');
    });
  }

  if (mobileBtn) {
    mobileBtn.addEventListener('click', () => {
      mobileMode = !mobileMode;
      setMenuToggleState(mobileBtn, mobileMode);
      if (stage) stage.classList.toggle('is-mobile-view', mobileMode);
      reconnectActive();
      closePopovers();
      flash(mobileMode ? 'Vue Mobile activée' : 'Vue PC activée');
    });
  }

  if (privateBtn) {
    privateBtn.addEventListener('click', () => {
      privateMode = !privateMode;
      setMenuToggleState(privateBtn, privateMode);
      reconnectActive();
      closePopovers();
      flash(privateMode ? 'Mode privé actif (cookies non enregistrés)' : 'Session liée au profil actif');
    });
  }

  if (clearCookiesBtn) {
    clearCookiesBtn.addEventListener('click', () => {
      if (!confirm('Effacer les cookies et sessions enregistrées du navigateur pour ce profil ?')) return;
      send({ type: 'clear-cookies' });
      closePopovers();
    });
  }

  if (pasteBtn) {
    pasteBtn.addEventListener('click', async () => {
      closePopovers();
      try {
        if (!navigator.clipboard || !navigator.clipboard.readText) throw new Error();
        const txt = await navigator.clipboard.readText();
        if (txt) {
          send({ type: 'text', text: txt });
          flash('Texte collé');
        }
      } catch {
        const manual = prompt('Texte à coller dans la page :');
        if (manual) send({ type: 'text', text: manual });
      }
    });
  }

  if (muteBtn) {
    muteBtn.addEventListener('click', () => {
      if (mode === 'hd') {
        video.muted = !video.muted;
      } else {
        sdAudioOn = !sdAudioOn;
        if (sdAudioOn) ensureAudioCtx();
        else nextAudioTime = 0;
        send({ type: 'audio', enabled: sdAudioOn });
      }
      syncMuteButton();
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
      closePopovers();
      flash('Nouvelle IP Tor en cours…');
    });
  }
  if (qualitySel) {
    qualitySel.addEventListener('change', () => send({ type: 'quality', level: qualitySel.value }));
  }
  if (hdBtn) {
    hdBtn.addEventListener('click', () => {
      closePopovers();
      setMode(mode === 'hd' ? 'sd' : 'hd');
    });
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

  // --- Clavier & Presse-papiers ---------------------------------------------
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
      closePopovers();
      if (document.activeElement === keys) keys.blur();
      else focusKeys();
    });
  }

  // --- Entrées (souris + tactile) -------------------------------------------
  function toFrac(clientX, clientY) {
    const r = activeMedia().getBoundingClientRect();
    return {
      fx: Math.min(1, Math.max(0, (clientX - r.left) / (r.width || 1))),
      fy: Math.min(1, Math.max(0, (clientY - r.top) / (r.height || 1))),
    };
  }
  const btnName = (b) => (b === 2 ? 'right' : b === 1 ? 'middle' : 'left');
  stage.addEventListener('mousedown', (e) => {
    if (e.target.closest('.bv-job-toast')) return;
    e.preventDefault();
    focusKeys();
    const p = toFrac(e.clientX, e.clientY);
    send({ type: 'mouse', action: 'down', fx: p.fx, fy: p.fy, button: btnName(e.button) });
  });
  stage.addEventListener('mouseup', (e) => {
    if (e.target.closest('.bv-job-toast')) return;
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
      if (e.target.closest('.bv-job-toast')) return;
      e.preventDefault();
      send({ type: 'touch', phase: 'start', points: touchPoints(e.touches) });
    },
    { passive: false }
  );
  let lastTouchMove = 0;
  stage.addEventListener(
    'touchmove',
    (e) => {
      if (e.target.closest('.bv-job-toast')) return;
      e.preventDefault();
      const now = performance.now();
      if (now - lastTouchMove < 25) return;
      lastTouchMove = now;
      send({ type: 'touch', phase: 'move', points: touchPoints(e.touches) });
    },
    { passive: false }
  );
  stage.addEventListener(
    'touchend',
    (e) => {
      if (e.target.closest('.bv-job-toast')) return;
      e.preventDefault();
      const remaining = touchPoints(e.touches);
      send({ type: 'touch', phase: remaining.length ? 'move' : 'end', points: remaining });
    },
    { passive: false }
  );
  stage.addEventListener('touchcancel', () => send({ type: 'touch', phase: 'cancel', points: [] }));

  // --- Redimensionnement & Cycle de vie -------------------------------------
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => connected && sendResize(), 250);
  });

  if (video) video.addEventListener('timeupdate', syncLive);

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
    if (e.detail && e.detail.proxy && torRow) torRow.classList.remove('hidden');
    if (e.detail && e.detail.hd && hdBtn) hdBtn.classList.remove('hidden');
  });
  document.addEventListener('downll:tor', (e) => {
    const st = e.detail || {};
    if (torRow && (st.available || st.reachable)) torRow.classList.remove('hidden');
    const next = !!st.enabled;
    if (torToggle && torToggle.checked !== next) {
      torToggle.checked = next;
      syncBadges();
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
  syncBadges();
  syncMuteButton();
})();
