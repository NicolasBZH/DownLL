'use strict';

const $ = (id) => document.getElementById(id);
let profilesData = { activeId: null, profiles: [] };
let detectedStreams = [];
let activeTab = null;
let pollTimer = null;

const NATIVE_YTDLP_HOSTS = [
  'youtube.com', 'youtu.be', 'vimeo.com', 'twitch.tv', 'tiktok.com',
  'twitter.com', 'x.com', 'instagram.com', 'dailymotion.com',
  'soundcloud.com', 'reddit.com', 'facebook.com', 'patreon.com',
];
const KIND_ORDER = { HLS: 1, DASH: 2, MP4: 3, WEBM: 4, M4V: 5, EMBED: 6 };

function setStatus(text, kind) {
  const s = $('status');
  s.textContent = text || '';
  s.style.color = kind === 'err' ? '#ff8a99' : kind === 'ok' ? '#4fd18b' : '#9aa3c7';
}

const getCfg = () =>
  new Promise((r) =>
    chrome.storage.local.get(['url', 'token', 'quality', 'tor', 'subs', 'profileId'], (s) => {
      const d = self.DOWNLL_DEFAULTS || {};
      r({
        url: s.url || d.url || '',
        token: s.token || d.token || '',
        quality: s.quality || 'best',
        tor: !!s.tor,
        subs: !!s.subs,
        profileId: s.profileId || '',
      });
    })
  );

function authHeaders(cfg, json = false) {
  const h = {};
  if (json) h['Content-Type'] = 'application/json';
  if (cfg.token) h['x-downll-token'] = cfg.token;
  return h;
}

function isNativeHost(urlStr) {
  try {
    const h = new URL(urlStr).hostname.toLowerCase();
    return NATIVE_YTDLP_HOSTS.some((d) => h === d || h.endsWith('.' + d));
  } catch {
    return false;
  }
}

function isDirectVideoStream(item) {
  return !!item && (item.kind === 'MP4' || item.kind === 'WEBM' || item.kind === 'M4V');
}

function toNetscape(cookies) {
  const lines = ['# Netscape HTTP Cookie File', ''];
  for (const c of cookies) {
    let domain = c.domain;
    const includeSub = c.hostOnly ? 'FALSE' : 'TRUE';
    if (!c.hostOnly && !domain.startsWith('.')) domain = '.' + domain;
    const exp = Math.floor(c.expirationDate || 0);
    lines.push([domain, includeSub, c.path || '/', c.secure ? 'TRUE' : 'FALSE', exp, c.name, c.value].join('\t'));
  }
  return lines.join('\n') + '\n';
}

async function collectCookies(urls) {
  const domains = new Set(['youtube.com', 'google.com']);
  for (const raw of urls) {
    try {
      const h = new URL(raw).hostname;
      domains.add(h);
      const parts = h.split('.');
      if (parts.length > 2) domains.add(parts.slice(-2).join('.'));
    } catch {}
  }
  const all = [];
  const seen = new Set();
  for (const d of domains) {
    let cs = [];
    try {
      cs = await chrome.cookies.getAll({ domain: d });
    } catch {
      cs = [];
    }
    for (const c of cs) {
      const k = c.domain + '|' + c.name + '|' + c.path;
      if (!seen.has(k)) {
        seen.add(k);
        all.push(c);
      }
    }
  }
  return all;
}

function domScanFrame() {
  const found = [];
  const add = (url, kind) => {
    if (!url || typeof url !== 'string') return;
    if (!/^https?:\/\//i.test(url)) return;
    found.push({ url, kind });
  };
  document.querySelectorAll('video').forEach((v) => {
    if (v.currentSrc) add(v.currentSrc, 'VIDEO');
    if (v.src) add(v.src, 'VIDEO');
  });
  document.querySelectorAll('video source, source').forEach((s) => {
    if (s.src) add(s.src, 'VIDEO');
  });
  document.querySelectorAll('iframe').forEach((f) => {
    const src = f.src || '';
    if (/player\.vimeo\.com|stream\.mux\.com|cloudflarestream\.com|mediadelivery\.net|dailymotion\.com\/embed|wistia\./i.test(src)) {
      add(src, 'EMBED');
    }
  });
  document.querySelectorAll('meta[property^="og:video"]').forEach((m) => {
    if (m.content) add(m.content, 'META');
  });
  try {
    performance.getEntriesByType('resource').forEach((e) => {
      if (/\.(m3u8|mpd|mp4|webm|m4v)(\?|$)/i.test(e.name || '')) {
        add(e.name, 'PERF');
      }
    });
  } catch {}
  return found;
}

function localClassify(url, hintKind) {
  if (!/^https?:\/\//i.test(url || '')) return null;
  let pathname = '';
  try {
    const u = new URL(url);
    pathname = u.pathname.toLowerCase();
    if (u.hostname.endsWith('googlevideo.com') && pathname.includes('videoplayback')) return null;
  } catch {
    return null;
  }
  if (/\.(ts|m4s|aac|key|vtt|srt|jpg|jpeg|png|webp|gif|svg|css|js|woff2?)$/i.test(pathname)) return null;
  if (hintKind === 'EMBED' || /player\.vimeo\.com|stream\.mux\.com|cloudflarestream\.com|mediadelivery\.net|dailymotion\.com\/embed|wistia\./i.test(url)) {
    return { kind: 'EMBED', url, label: 'Lecteur vidéo', size: 0 };
  }
  if (/\.m3u8$/i.test(pathname)) return { kind: 'HLS', url, label: 'HLS (.m3u8)', size: 0 };
  if (/\.mpd$/i.test(pathname)) return { kind: 'DASH', url, label: 'DASH (.mpd)', size: 0 };
  const m = /\.(mp4|webm|m4v)$/i.exec(pathname);
  if (m) return { kind: m[1].toUpperCase(), url, label: m[1].toUpperCase(), size: 0 };
  if (hintKind === 'VIDEO') return { kind: 'MP4', url, label: 'Vidéo', size: 0 };
  return null;
}

function syncSourceButtons() {
  const sel = $('source');
  const hint = $('sourceHint');
  const relayBtn = $('dlRelay');
  const localBtn = $('dlLocal');
  const chosenUrl = sel ? sel.value : '';
  const stream = detectedStreams.find((s) => s.url === chosenUrl) || null;
  const direct = isDirectVideoStream(stream);
  if (relayBtn) relayBtn.classList.toggle('hidden', !direct);
  if (localBtn) localBtn.classList.toggle('hidden', !direct);
  if (hint) {
    if (stream) {
      hint.textContent = `Flux ${stream.kind} détecté — envoyé avec le Referer et les cookies de la page.`;
      hint.classList.remove('hidden');
    } else if (activeTab && activeTab.url && !isNativeHost(activeTab.url)) {
      hint.textContent = 'Aucun flux détecté pour l’instant : lance la vidéo sur la page puis clique ⟳.';
      hint.classList.remove('hidden');
    } else {
      hint.classList.add('hidden');
    }
  }
}

async function scanTabStreams() {
  if (!activeTab || !activeTab.id) return;
  const map = new Map();
  const push = (hit) => {
    if (!hit || !hit.url) return;
    if (!map.has(hit.url) || (hit.size > 0 && !(map.get(hit.url).size > 0))) {
      map.set(hit.url, hit);
    }
  };

  try {
    const resp = await chrome.runtime.sendMessage({ type: 'get-streams', tabId: activeTab.id });
    if (resp && Array.isArray(resp.streams)) resp.streams.forEach(push);
  } catch {}

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: activeTab.id, allFrames: true },
      func: domScanFrame,
    });
    for (const r of results || []) {
      for (const item of r.result || []) {
        push(localClassify(item.url, item.kind));
      }
    }
  } catch {}

  detectedStreams = [...map.values()].sort((a, b) => {
    const oa = KIND_ORDER[a.kind] || 99;
    const ob = KIND_ORDER[b.kind] || 99;
    if (oa !== ob) return oa - ob;
    return (b.size || 0) - (a.size || 0);
  });

  const sel = $('source');
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML = '';

  const pageOpt = document.createElement('option');
  pageOpt.value = activeTab.url || '';
  pageOpt.textContent = '🌐 Page actuelle';
  sel.appendChild(pageOpt);

  detectedStreams.forEach((s) => {
    const opt = document.createElement('option');
    opt.value = s.url;
    let tail = '';
    try {
      const u = new URL(s.url);
      tail = ' · ' + u.hostname.replace(/^www\./, '');
    } catch {}
    opt.textContent = `🎬 ${s.label || s.kind}${tail}`;
    sel.appendChild(opt);
  });

  if (prev && [...sel.options].some((o) => o.value === prev)) {
    sel.value = prev;
  } else if (detectedStreams.length && !isNativeHost(activeTab.url || '')) {
    sel.value = detectedStreams[0].url;
  } else {
    sel.value = activeTab.url || '';
  }
  syncSourceButtons();
}

function selectedProfileObj() {
  const sel = $('profile');
  if (!sel || !sel.value) return null;
  return (profilesData.profiles || []).find((p) => p.id === sel.value) || null;
}

function syncProfilePwInput() {
  const pwEl = $('profilePw');
  if (!pwEl) return;
  const p = selectedProfileObj();
  const needPw = !!(p && p.hasPassword && p.id !== profilesData.activeId);
  pwEl.classList.toggle('hidden', !needPw);
}

async function ensureProfileUnlocked(cfg, baseUrl) {
  const selProf = selectedProfileObj();
  if (selProf && selProf.hasPassword && selProf.id !== profilesData.activeId) {
    const pw = $('profilePw') ? $('profilePw').value : '';
    const selRes = await fetch(baseUrl + '/api/profiles/select', {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders(cfg, true),
      body: JSON.stringify({ id: selProf.id, password: pw }),
    });
    if (!selRes.ok) {
      const sd = await selRes.json().catch(() => ({}));
      if ($('profilePw')) $('profilePw').classList.remove('hidden');
      setStatus(sd.error || 'Mot de passe du profil requis.', 'err');
      return { ok: false };
    }
    profilesData.activeId = selProf.id;
    syncProfilePwInput();
  }
  return { ok: true, profileId: selProf ? selProf.id : cfg.profileId || '' };
}

async function loadProfiles(cfg) {
  const sel = $('profile');
  if (!sel || !cfg.url) return;
  const baseUrl = cfg.url.replace(/\/+$/, '');
  try {
    let r = await fetch(baseUrl + '/api/profiles', {
      credentials: 'include',
      headers: authHeaders(cfg),
    });
    if (r.status === 401 && cfg.token) {
      const loginRes = await fetch(baseUrl + '/api/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: cfg.token, password: cfg.token }),
      });
      if (loginRes.ok) {
        r = await fetch(baseUrl + '/api/profiles', {
          credentials: 'include',
          headers: authHeaders(cfg),
        });
      }
    }
    if (!r.ok) return;
    const d = await r.json();
    profilesData = {
      activeId: d.activeId || null,
      profiles: Array.isArray(d.profiles) ? d.profiles : [],
    };
    sel.innerHTML = '';
    if (profilesData.profiles.length <= 1) {
      sel.classList.add('hidden');
      syncProfilePwInput();
      return;
    }
    for (const p of profilesData.profiles) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name + (p.hasPassword ? ' 🔒' : '');
      sel.appendChild(opt);
    }
    const preferred =
      profilesData.profiles.some((p) => p.id === cfg.profileId)
        ? cfg.profileId
        : profilesData.activeId || profilesData.profiles[0].id;
    sel.value = preferred;
    sel.classList.remove('hidden');
    syncProfilePwInput();
  } catch {
    sel.classList.add('hidden');
  }
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function startJobPolling(cfg, jobId) {
  stopPolling();
  const baseUrl = cfg.url.replace(/\/+$/, '');
  const progWrap = $('progWrap');
  const progFill = $('progFill');
  const doneActions = $('doneActions');
  const openTube = $('openTube');
  const dlDevice = $('dlDevice');

  if (progWrap) progWrap.classList.remove('hidden');
  if (progFill) progFill.style.width = '0%';
  if (doneActions) doneActions.classList.add('hidden');

  const tick = async () => {
    try {
      const r = await fetch(baseUrl + '/api/jobs', {
        credentials: 'include',
        headers: authHeaders(cfg),
      });
      if (!r.ok) return;
      const d = await r.json();
      const job = (d.jobs || []).find((j) => j.id === jobId);
      if (!job) return;
      const pct = Math.round(job.percent || 0);
      if (job.status === 'queued') {
        setStatus('En file d’attente sur le serveur…');
      } else if (job.status === 'downloading') {
        if (progFill) progFill.style.width = `${pct}%`;
        if (job.phase === 'postprocess' || pct >= 100) {
          setStatus('Finalisation dans Tube…');
        } else {
          const extra = [job.speed, job.eta && `ETA ${job.eta}`].filter(Boolean).join(' · ');
          setStatus(`${pct}%${extra ? ' · ' + extra : ''}`);
        }
      } else if (job.status === 'done') {
        stopPolling();
        if (progFill) progFill.style.width = '100%';
        setStatus('✅ Enregistré sur le serveur (Tube) !', 'ok');
        if (openTube) {
          openTube.href = job.videoId
            ? `${baseUrl}/watch/${encodeURIComponent(job.videoId)}`
            : `${baseUrl}/tube`;
        }
        if (dlDevice) {
          dlDevice.href = `${baseUrl}/api/file/${encodeURIComponent(jobId)}`;
        }
        if (doneActions) doneActions.classList.remove('hidden');
      } else if (job.status === 'error' || job.status === 'canceled') {
        stopPolling();
        setStatus(job.error || 'Téléchargement annulé ou échoué.', 'err');
      }
    } catch {}
  };

  tick();
  pollTimer = setInterval(tick, 1000);
}

$('dl').addEventListener('click', async () => {
  const cfg = await getCfg();
  if (!cfg.url) {
    setStatus('Renseigne l’URL de ton serveur DownLL (Réglages).', 'err');
    $('cfg').classList.remove('hidden');
    return;
  }
  if (!activeTab || !/^https?:/.test(activeTab.url || '')) {
    setStatus('Cet onglet n’est pas téléchargeable.', 'err');
    return;
  }
  const targetUrl = ($('source') && $('source').value) || activeTab.url;
  const baseUrl = cfg.url.replace(/\/+$/, '');
  const dlBtn = $('dl');
  dlBtn.disabled = true;
  if ($('doneActions')) $('doneActions').classList.add('hidden');
  stopPolling();

  try {
    const profRes = await ensureProfileUnlocked(cfg, baseUrl);
    if (!profRes.ok) {
      dlBtn.disabled = false;
      return;
    }
    setStatus('Lecture des cookies…');
    const cookies = await collectCookies([activeTab.url, targetUrl]);
    setStatus('Envoi au serveur…');

    const rawTags = $('tags') ? $('tags').value : '';
    const tags = rawTags.split(',').map((s) => s.trim()).filter(Boolean);

    const payload = JSON.stringify({
      url: targetUrl,
      referer: activeTab.url,
      userAgent: navigator.userAgent,
      title: activeTab.title || '',
      quality: $('quality') ? $('quality').value : 'best',
      proxy: $('tor') ? !!$('tor').checked : false,
      subtitles: $('subs') ? !!$('subs').checked : false,
      profileId: profRes.profileId,
      tags,
      cookies: toNetscape(cookies),
    });

    const sendDownload = () =>
      fetch(baseUrl + '/api/download', {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders(cfg, true),
        body: payload,
      });

    let res = await sendDownload();
    if (res.status === 401 && cfg.token) {
      const loginRes = await fetch(baseUrl + '/api/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: cfg.token, password: cfg.token }),
      });
      if (loginRes.ok) res = await sendDownload();
    }

    const d = await res.json().catch(() => ({}));
    if (res.ok && d.jobId) {
      setStatus('Envoi réussi — démarrage…');
      startJobPolling(cfg, d.jobId);
    } else if (res.status === 401) {
      $('cfg').classList.remove('hidden');
      setStatus(
        'Authentification refusée : entre ton code PIN (4566 par défaut) dans Réglages ou retélécharge l’extension.',
        'err'
      );
    } else {
      setStatus('Erreur : ' + (d.error || res.status), 'err');
    }
  } catch (e) {
    setStatus('Erreur réseau : ' + e.message, 'err');
  } finally {
    dlBtn.disabled = false;
  }
});

// Relais direct via le réseau & la session Chrome du PC -> POST /api/tube/upload
if ($('dlRelay')) {
  $('dlRelay').addEventListener('click', async () => {
    const cfg = await getCfg();
    if (!cfg.url) {
      setStatus('Renseigne l’URL de ton serveur DownLL (Réglages).', 'err');
      $('cfg').classList.remove('hidden');
      return;
    }
    const streamUrl = $('source') && $('source').value;
    if (!streamUrl) return;
    const baseUrl = cfg.url.replace(/\/+$/, '');
    const relayBtn = $('dlRelay');
    relayBtn.disabled = true;
    stopPolling();
    if ($('progWrap')) $('progWrap').classList.remove('hidden');
    if ($('progFill')) $('progFill').style.width = '10%';
    if ($('doneActions')) $('doneActions').classList.add('hidden');

    try {
      const profRes = await ensureProfileUnlocked(cfg, baseUrl);
      if (!profRes.ok) {
        relayBtn.disabled = false;
        return;
      }
      setStatus('Téléchargement depuis ton PC…');
      const vidRes = await fetch(streamUrl, { credentials: 'include' });
      if (!vidRes.ok) throw new Error(`Source refusée (HTTP ${vidRes.status})`);
      const blob = await vidRes.blob();
      if ($('progFill')) $('progFill').style.width = '55%';
      setStatus(`Envoi vers le serveur (${Math.max(1, Math.round(blob.size / (1024 * 1024)))} Mo)…`);

      let ext = '.mp4';
      try {
        const m = /\.(mp4|webm|m4v)$/i.exec(new URL(streamUrl).pathname);
        if (m) ext = m[0].toLowerCase();
      } catch {}
      const rawTitle = (activeTab && activeTab.title) || 'video';
      const fileName = rawTitle.replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 80) + ext;
      const rawTags = $('tags') ? $('tags').value : '';
      const upHeaders = {
        ...authHeaders(cfg),
        'X-File-Name': encodeURIComponent(fileName),
      };
      if (profRes.profileId) upHeaders['X-Profile-Id'] = profRes.profileId;
      if (rawTags.trim()) upHeaders['X-Tags'] = encodeURIComponent(rawTags.trim());

      const upRes = await fetch(baseUrl + '/api/tube/upload', {
        method: 'POST',
        credentials: 'include',
        headers: upHeaders,
        body: blob,
      });
      const d = await upRes.json().catch(() => ({}));
      if (!upRes.ok) throw new Error(d.error || `Upload HTTP ${upRes.status}`);
      if ($('progFill')) $('progFill').style.width = '100%';
      setStatus('✅ Relayé depuis ton PC vers Tube !', 'ok');
      if ($('openTube') && d.video) {
        $('openTube').href = `${baseUrl}/watch/${encodeURIComponent(d.video.id)}`;
      }
      if ($('dlDevice') && d.video) {
        $('dlDevice').href = `${baseUrl}/api/tube/stream/${encodeURIComponent(d.video.id)}?download=1`;
      }
      if ($('doneActions')) $('doneActions').classList.remove('hidden');
    } catch (e) {
      setStatus('Relais PC : ' + e.message, 'err');
    } finally {
      relayBtn.disabled = false;
    }
  });
}

if ($('dlLocal')) {
  $('dlLocal').addEventListener('click', () => {
    const streamUrl = $('source') && $('source').value;
    if (!streamUrl) return;
    chrome.downloads.download({ url: streamUrl }, () => {
      if (chrome.runtime.lastError) {
        setStatus('Erreur : ' + chrome.runtime.lastError.message, 'err');
      } else {
        setStatus('✅ Téléchargement lancé sur ton PC !', 'ok');
      }
    });
  });
}

// --- Réglages & init --------------------------------------------------------
(async () => {
  const c = await getCfg();
  $('url').value = c.url || '';
  $('token').value = c.token || '';
  if ($('quality')) $('quality').value = c.quality || 'best';
  if ($('tor')) $('tor').checked = !!c.tor;
  if ($('subs')) $('subs').checked = !!c.subs;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tab || null;
  await scanTabStreams();
  if (c.url) await loadProfiles(c);
})();

if ($('source')) $('source').addEventListener('change', syncSourceButtons);
if ($('rescan')) $('rescan').addEventListener('click', scanTabStreams);
if ($('profile')) {
  $('profile').addEventListener('change', () => {
    chrome.storage.local.set({ profileId: $('profile').value });
    syncProfilePwInput();
  });
}
if ($('quality')) {
  $('quality').addEventListener('change', () => {
    chrome.storage.local.set({ quality: $('quality').value });
  });
}
if ($('tor')) {
  $('tor').addEventListener('change', () => {
    chrome.storage.local.set({ tor: !!$('tor').checked });
  });
}
if ($('subs')) {
  $('subs').addEventListener('change', () => {
    chrome.storage.local.set({ subs: !!$('subs').checked });
  });
}
$('toggleCfg').addEventListener('click', (e) => {
  e.preventDefault();
  $('cfg').classList.toggle('hidden');
});
$('save').addEventListener('click', async () => {
  const url = $('url').value.trim();
  const token = $('token').value.trim();
  chrome.storage.local.set({ url, token });
  setStatus('Réglages enregistrés.', 'ok');
  if (url) await loadProfiles({ url, token, profileId: '' });
});
