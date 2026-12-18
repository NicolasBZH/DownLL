'use strict';

const $ = (id) => document.getElementById(id);
let profilesData = { activeId: null, profiles: [] };
let pollTimer = null;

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

async function collectCookies(tabUrl) {
  const domains = new Set(['youtube.com', 'google.com']);
  try {
    domains.add(new URL(tabUrl).hostname);
  } catch {}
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
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https?:/.test(tab.url || '')) {
    setStatus('Cet onglet n’est pas téléchargeable.', 'err');
    return;
  }

  const baseUrl = cfg.url.replace(/\/+$/, '');
  const origins = ['*://*.youtube.com/*', '*://*.google.com/*'];
  try {
    origins.push(new URL(tab.url).origin + '/*');
  } catch {}
  try {
    origins.push(new URL(cfg.url).origin + '/*');
  } catch {}
  try {
    await chrome.permissions.request({ origins: [...new Set(origins)] });
  } catch {}

  const dlBtn = $('dl');
  dlBtn.disabled = true;
  if ($('doneActions')) $('doneActions').classList.add('hidden');
  stopPolling();

  try {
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
        dlBtn.disabled = false;
        return;
      }
      profilesData.activeId = selProf.id;
      syncProfilePwInput();
    }

    setStatus('Lecture des cookies…');
    const cookies = await collectCookies(tab.url);
    setStatus('Envoi au serveur…');

    const rawTags = $('tags') ? $('tags').value : '';
    const tags = rawTags
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = JSON.stringify({
      url: tab.url,
      title: tab.title || '',
      quality: $('quality') ? $('quality').value : 'best',
      proxy: $('tor') ? !!$('tor').checked : false,
      subtitles: $('subs') ? !!$('subs').checked : false,
      profileId: selProf ? selProf.id : cfg.profileId || '',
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

// --- Réglages & init --------------------------------------------------------
(async () => {
  const c = await getCfg();
  $('url').value = c.url || '';
  $('token').value = c.token || '';
  if ($('quality')) $('quality').value = c.quality || 'best';
  if ($('tor')) $('tor').checked = !!c.tor;
  if ($('subs')) $('subs').checked = !!c.subs;
  if (c.url) await loadProfiles(c);
})();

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
  try {
    if (url) await chrome.permissions.request({ origins: [new URL(url).origin + '/*'] });
  } catch {}
  setStatus('Réglages enregistrés.', 'ok');
  if (url) await loadProfiles({ url, token, profileId: '' });
});
