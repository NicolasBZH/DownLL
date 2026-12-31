'use strict';

const $ = (id) => document.getElementById(id);
const form = $('form');
const urlInput = $('url');
const clearUrlBtn = $('clearUrlBtn');
const pasteBtn = $('pasteBtn');
const analyzeBtn = $('analyze');
const result = $('result');
const thumb = $('thumb');
const titleEl = $('title');
const subEl = $('sub');
const qualitiesEl = $('qualities');
const downloadBtn = $('download');
const progress = $('progress');
const barFill = $('barFill');
const progressText = $('progressText');
const cancelBtn = $('cancel');
const getFile = $('getfile');
const errorEl = $('error');
const installBtn = $('install');
const extBtn = $('extBtn');
const extHint = $('extHint');
const proxyRow = $('proxyRow');
const proxyToggle = $('proxyToggle');
const subsRow = $('subsRow');
const subsToggle = $('subsToggle');
const playlistToggle = $('playlistToggle');
const batchToggleBtn = $('batchToggleBtn');
const batchCard = $('batchCard');
const batchUrls = $('batchUrls');
const batchQuality = $('batchQuality');
const batchStart = $('batchStart');
const tabDl = $('tabDl');
const tabBrowser = $('tabBrowser');
const tabTube = $('tabTube');
const bnavDl = $('bnavDl');
const bnavBrowser = $('bnavBrowser');
const bnavTube = $('bnavTube');
const bnavDlBadge = $('bnavDlBadge');
const ytMenuBtn = $('ytMenuBtn');
const ytSidebarBg = $('ytSidebarBg');
const saveToTubeBtn = $('saveToTube');
const watchInTube = $('watchInTube');
const logoutBtn = $('logout');
const viewDl = $('view-dl');
const viewBrowser = $('view-browser');

function closeSidebarDrawer() {
  document.body.classList.remove('sidebar-open');
  if (ytSidebarBg) ytSidebarBg.classList.add('hidden');
}

if (ytMenuBtn) {
  ytMenuBtn.addEventListener('click', () => {
    if (window.innerWidth <= 800) {
      const open = document.body.classList.toggle('sidebar-open');
      if (ytSidebarBg) ytSidebarBg.classList.toggle('hidden', !open);
    } else {
      document.body.classList.toggle('sidebar-collapsed');
    }
  });
}
if (ytSidebarBg) ytSidebarBg.addEventListener('click', closeSidebarDrawer);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeSidebarDrawer();
});

const ALL_QUALITIES = [
  { key: 'best', label: 'Meilleure', height: Infinity },
  { key: '2160', label: '4K (2160p)', height: 2160 },
  { key: '1440', label: '2K (1440p)', height: 1440 },
  { key: '1080', label: '1080p', height: 1080 },
  { key: '720', label: '720p', height: 720 },
  { key: '480', label: '480p', height: 480 },
  { key: 'audio', label: 'Audio (MP3)', height: Infinity },
];

let current = null; // { url }
let selectedQuality = 'best';
let activeSource = null;
let currentJobId = null;

// Capacités du serveur : proxy (case Tor), auth (déconnexion), navigateur (onglet).
fetch('/api/health')
  .then((r) => {
    if (r.status === 401) {
      location.reload(); // session expirée -> le serveur servira l'écran de login
      throw new Error('auth');
    }
    return r.json();
  })
  .then((d) => {
    if (!d) return;
    if (d.proxy || (d.tor && d.tor.available)) proxyRow.classList.remove('hidden');
    if (d.tor && proxyToggle) proxyToggle.checked = !!d.tor.enabled;
    if (d.auth) logoutBtn.classList.remove('hidden');
    if (d.browser) {
      tabBrowser.classList.remove('hidden');
      if (bnavBrowser) bnavBrowser.classList.remove('hidden');
    }
    if (d.tube) {
      if (tabTube) tabTube.classList.remove('hidden');
      if (bnavTube) bnavTube.classList.remove('hidden');
    }
    if (d.ext && extBtn) extBtn.classList.remove('hidden');
    window.DownLL = Object.assign(window.DownLL || {}, {
      caps: {
        proxy: !!d.proxy,
        browser: !!d.browser,
        hd: !!d.hd,
        ext: !!d.ext,
        tube: !!d.tube,
        ffmpeg: !!d.ffmpeg,
      },
    });
    document.dispatchEvent(new CustomEvent('downll:caps', { detail: window.DownLL.caps }));
    // Lien « Navigateur » venant de Tube, ou rechargement de la page sur cette vue.
    if (d.browser && location.hash === '#navigateur') showView('browser');
  })
  .catch(() => {});

document.addEventListener('downll:tor', (e) => {
  const st = e.detail || {};
  if (proxyRow && (st.available || st.reachable)) proxyRow.classList.remove('hidden');
  if (proxyToggle && proxyToggle.checked !== !!st.enabled) {
    proxyToggle.checked = !!st.enabled;
  }
});

if (proxyToggle) {
  proxyToggle.addEventListener('change', async () => {
    if (window.DownLLTor) {
      const st = await window.DownLLTor.setEnabled(proxyToggle.checked);
      proxyToggle.checked = !!st.enabled;
    }
  });
}

const useProxy = () => !!(proxyToggle && proxyToggle.checked);

// --- Navigation entre vues (Téléchargeur / Navigateur) -----------------------
function showView(name) {
  closeSidebarDrawer();
  const isBrowser = name === 'browser';
  document.body.classList.toggle('browsing', isBrowser);
  viewDl.classList.toggle('hidden', isBrowser);
  viewBrowser.classList.toggle('hidden', !isBrowser);
  tabDl.classList.toggle('active', !isBrowser);
  tabBrowser.classList.toggle('active', isBrowser);
  if (bnavDl) bnavDl.classList.toggle('active', !isBrowser);
  if (bnavBrowser) bnavBrowser.classList.toggle('active', isBrowser);
  try {
    history.replaceState(null, '', isBrowser ? '#navigateur' : location.pathname + location.search);
  } catch {}
  window.scrollTo(0, 0);
  document.dispatchEvent(new CustomEvent('downll:view', { detail: { view: name } }));
}
tabDl.addEventListener('click', () => showView('dl'));
tabBrowser.addEventListener('click', () => showView('browser'));
if (bnavDl) bnavDl.addEventListener('click', () => showView('dl'));
if (bnavBrowser) bnavBrowser.addEventListener('click', () => showView('browser'));

function syncClearBtn() {
  if (clearUrlBtn) clearUrlBtn.classList.toggle('hidden', !urlInput.value.trim());
}
if (urlInput) urlInput.addEventListener('input', syncClearBtn);
if (clearUrlBtn) {
  clearUrlBtn.addEventListener('click', () => {
    urlInput.value = '';
    syncClearBtn();
    urlInput.focus();
  });
}
if (pasteBtn) {
  pasteBtn.addEventListener('click', async () => {
    clearError();
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      showError('Presse-papiers indisponible dans ce navigateur.');
      return;
    }
    try {
      const txt = (await navigator.clipboard.readText() || '').trim();
      const m = /https?:\/\/\S+/i.exec(txt);
      urlInput.value = m ? m[0] : txt;
      syncClearBtn();
      urlInput.focus();
    } catch {
      showError('Autorise l’accès au presse-papiers pour coller.');
    }
  });
}

// PWA Share Target / lien partagé (?url=... ou ?text=...)
(function handleShareTarget() {
  const params = new URLSearchParams(location.search);
  const raw = params.get('url') || params.get('text') || '';
  if (!raw) return;
  const m = /https?:\/\/\S+/i.exec(raw);
  if (m) {
    urlInput.value = m[0];
    syncClearBtn();
    try {
      history.replaceState({}, '', '/');
    } catch {}
    setTimeout(() => {
      if (form.requestSubmit) form.requestSubmit();
      else form.dispatchEvent(new Event('submit', { cancelable: true }));
    }, 80);
  }
})();

if (logoutBtn) {
  logoutBtn.addEventListener('click', async () => {
    try {
      await fetch('/api/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    location.reload();
  });
}

/**
 * Suit un téléchargement lancé depuis le navigateur intégré : bascule sur la vue
 * Téléchargeur et affiche la progression (réutilise le pipeline existant).
 */
function trackDownloadJob(jobId, label, opts = {}) {
  showView('dl');
  clearError();
  resetResultUI();
  thumb.classList.add('hidden');
  thumb.removeAttribute('src');
  titleEl.textContent = label || 'Téléchargement';
  subEl.textContent = 'Depuis le navigateur';
  qualitiesEl.parentElement.classList.add('hidden');
  downloadBtn.classList.add('hidden');
  result.classList.remove('hidden');
  progress.classList.remove('hidden');
  cancelBtn.classList.remove('hidden');
  progressText.textContent = 'En file d’attente…';
  trackProgress(jobId, opts);
}

window.DownLL = Object.assign(window.DownLL || {}, { showView, trackDownloadJob });

function showError(msg) {
  let m = String(msg || '');
  // Mur anti-bot YouTube/Google : oriente vers la bonne méthode.
  if (/not a bot|sign in to confirm/i.test(m)) {
    m +=
      ' — Astuce : décoche « Via Tor » (les IP Tor sont bloquées par Google), ou ouvre l’onglet ' +
      '« Navigateur », va sur la vidéo puis « Capturer » (tes cookies de session passent).';
  }
  errorEl.textContent = m;
  errorEl.classList.remove('hidden');
}

function clearError() {
  errorEl.classList.add('hidden');
  errorEl.textContent = '';
}

function fmtDuration(s) {
  if (!s && s !== 0) return '';
  s = Math.round(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

function resetResultUI() {
  progress.classList.add('hidden');
  getFile.classList.add('hidden');
  getFile.removeAttribute('href');
  barFill.style.width = '0%';
  barFill.classList.remove('indeterminate');
  progressText.textContent = '';
  cancelBtn.classList.add('hidden');
  cancelBtn.disabled = false;
  if (saveToTubeBtn) {
    saveToTubeBtn.classList.add('hidden');
    saveToTubeBtn.disabled = false;
  }
  if (watchInTube) watchInTube.classList.add('hidden');
  currentJobId = null;
  downloadBtn.disabled = false;
  downloadBtn.textContent = 'Télécharger';
  if (activeSource) {
    activeSource.close();
    activeSource = null;
  }
}

function syncSubsVisibility() {
  if (!subsRow) return;
  const hide = selectedQuality === 'audio' || (current && current.isPlaylist);
  subsRow.classList.toggle('hidden', !!hide);
}

function renderQualities(maxHeight) {
  qualitiesEl.parentElement.classList.remove('hidden');
  downloadBtn.classList.remove('hidden');
  qualitiesEl.innerHTML = '';
  selectedQuality = 'best';
  syncSubsVisibility();
  for (const q of ALL_QUALITIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.textContent = q.label;
    btn.setAttribute('aria-pressed', String(q.key === selectedQuality));
    const unavailable = maxHeight && q.height !== Infinity && q.height > maxHeight;
    if (unavailable) {
      btn.disabled = true;
      btn.title = 'Résolution non disponible pour cette vidéo';
    }
    btn.addEventListener('click', () => {
      selectedQuality = q.key;
      [...qualitiesEl.children].forEach((c) =>
        c.setAttribute('aria-pressed', String(c === btn))
      );
      syncSubsVisibility();
    });
    qualitiesEl.appendChild(btn);
  }
}

// --- Analyse de l'URL --------------------------------------------------------
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearError();
  result.classList.add('hidden');
  resetResultUI();
  const url = urlInput.value.trim();
  if (!url) return;

  analyzeBtn.disabled = true;
  analyzeBtn.innerHTML = '<span class="spin"></span>Analyse…';
  try {
    const res = await fetch('/api/info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url,
        proxy: useProxy(),
        playlist: !!(playlistToggle && playlistToggle.checked),
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || data.error || 'Échec de l’analyse.');

    if (data.isPlaylist && Array.isArray(data.entries)) {
      current = { isPlaylist: true, entries: data.entries, title: data.title || 'Playlist' };
      titleEl.textContent = current.title;
      const bits = [`Playlist · ${data.entries.length} vidéo${data.entries.length > 1 ? 's' : ''}`];
      if (data.uploader) bits.push(data.uploader);
      subEl.textContent = bits.join(' · ');
      thumb.removeAttribute('src');
      thumb.classList.add('hidden');
      renderQualities(null);
      syncSubsVisibility();
      if (saveToTubeBtn) saveToTubeBtn.classList.add('hidden');
      result.classList.remove('hidden');
      return;
    }

    current = { url };
    titleEl.textContent = data.title;
    const bits = [];
    if (data.uploader) bits.push(data.uploader);
    if (data.duration) bits.push(fmtDuration(data.duration));
    if (data.extractor) bits.push(data.extractor);
    subEl.textContent = bits.join(' · ');
    if (data.thumbnail) {
      thumb.src = useProxy()
        ? `/api/thumb-proxy?url=${encodeURIComponent(data.thumbnail)}&proxy=1`
        : data.thumbnail;
      thumb.classList.remove('hidden');
    } else {
      thumb.removeAttribute('src');
      thumb.classList.add('hidden');
    }
    renderQualities(data.maxHeight);
    // Mémorise titre + miniature pour la bibliothèque « Tube » (envoyées à /api/download).
    current = { url, title: data.title || '', thumbnail: data.thumbnail || null };
    syncSubsVisibility();
    if (saveToTubeBtn && window.DownLL && window.DownLL.caps && window.DownLL.caps.tube) {
      saveToTubeBtn.classList.remove('hidden');
    }
    result.classList.remove('hidden');
  } catch (err) {
    showError(err.message);
  } finally {
    analyzeBtn.disabled = false;
    analyzeBtn.textContent = 'Analyser';
  }
});

// --- Téléchargement ----------------------------------------------------------
async function startDownload({ openInTube = false } = {}) {
  if (!current) return;
  clearError();
  resetResultUI();
  downloadBtn.disabled = true;
  if (saveToTubeBtn) saveToTubeBtn.disabled = true;

  if (current.isPlaylist) {
    downloadBtn.innerHTML = '<span class="spin"></span>Lancement…';
    try {
      const res = await fetch('/api/download-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          urls: current.entries,
          quality: selectedQuality,
          proxy: useProxy(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Échec du lot.');
      progress.classList.remove('hidden');
      barFill.style.width = '100%';
      progressText.textContent = `${data.count} téléchargement(s) ajouté(s) à la file !`;
      downloadBtn.disabled = false;
      downloadBtn.textContent = 'Télécharger';
      pollJobs();
    } catch (err) {
      showError(err.message);
      resetResultUI();
    }
    return;
  }

  downloadBtn.innerHTML = '<span class="spin"></span>Préparation…';
  progress.classList.remove('hidden');
  cancelBtn.classList.remove('hidden');
  progressText.textContent = 'En file d’attente…';

  try {
    const res = await fetch('/api/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: current.url,
        quality: selectedQuality,
        proxy: useProxy(),
        subtitles: !!(subsToggle && subsToggle.checked),
        title: (current && current.title) || '',
        thumbnail: (current && current.thumbnail) || '',
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Échec du démarrage.');
    trackProgress(data.jobId, { openInTube });
  } catch (err) {
    showError(err.message);
    resetResultUI();
  }
}

if (batchToggleBtn && batchCard) {
  batchToggleBtn.addEventListener('click', () => {
    const open = batchCard.classList.toggle('hidden') === false;
    batchToggleBtn.setAttribute('aria-expanded', String(open));
    if (open && batchUrls) batchUrls.focus();
  });
}
if (batchStart && batchUrls) {
  batchStart.addEventListener('click', async () => {
    clearError();
    const lines = batchUrls.value
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!lines.length) {
      showError('Colle au moins une URL.');
      return;
    }
    batchStart.disabled = true;
    batchStart.textContent = 'Envoi…';
    try {
      const res = await fetch('/api/download-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          urls: lines,
          quality: (batchQuality && batchQuality.value) || 'best',
          proxy: useProxy(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Échec du lancement.');
      batchUrls.value = '';
      batchCard.classList.add('hidden');
      pollJobs();
    } catch (err) {
      showError(err.message);
    } finally {
      batchStart.disabled = false;
      batchStart.textContent = 'Tout télécharger';
    }
  });
}

downloadBtn.addEventListener('click', () => startDownload({ openInTube: false }));
if (saveToTubeBtn) {
  saveToTubeBtn.addEventListener('click', () => startDownload({ openInTube: true }));
}

function trackProgress(jobId, opts = {}) {
  currentJobId = jobId;
  const source = new EventSource(`/api/progress/${jobId}`);
  activeSource = source;
  source.onmessage = (ev) => {
    let data;
    try {
      data = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (data.status === 'downloading') {
      const pct = Math.round(data.percent || 0);
      barFill.style.width = `${pct}%`;
      // La fusion vidéo+audio (ffmpeg) a lieu après 100 % et n'a pas de %.
      if (data.phase === 'postprocess' || pct >= 100) {
        barFill.classList.add('indeterminate');
        progressText.textContent = 'Finalisation…';
      } else {
        barFill.classList.remove('indeterminate');
        const extra = [data.speed, data.eta && `ETA ${data.eta}`].filter(Boolean).join(' · ');
        progressText.textContent = `${pct}%${extra ? ' · ' + extra : ''}`;
      }
    } else if (data.status === 'queued') {
      progressText.textContent = 'En file d’attente…';
    } else if (data.status === 'done') {
      source.close();
      activeSource = null;
      barFill.classList.remove('indeterminate');
      barFill.style.width = '100%';
      progressText.textContent = 'Prêt !';
      cancelBtn.classList.add('hidden');
      downloadBtn.classList.add('hidden');
      getFile.href = `/api/file/${jobId}`;
      getFile.classList.remove('hidden');
      // Si le serveur a une bibliothèque « Tube », propose la lecture en ligne.
      const caps = window.DownLL && window.DownLL.caps;
      const watchUrl = data.videoId ? `/watch/${encodeURIComponent(data.videoId)}` : null;
      if (opts.openInTube && watchUrl) {
        location.href = watchUrl;
        return;
      }
      if (watchUrl && watchInTube) {
        watchInTube.href = watchUrl;
        watchInTube.classList.remove('hidden');
      } else if (caps && caps.tube && watchInTube) {
        fetch('/api/tube/videos')
          .then((r) => (r.ok ? r.json() : { videos: [] }))
          .then((d) => {
            const newest = (d.videos || [])[0];
            if (newest) {
              const target = newest.url || `/watch/${newest.id}`;
              if (opts.openInTube) {
                location.href = target;
                return;
              }
              watchInTube.href = target;
              watchInTube.classList.remove('hidden');
            }
          })
          .catch(() => {});
      }
      // Sur mobile, on déclenche directement l'enregistrement (sauf si ouverture Tube demandée).
      if (!opts.openInTube) getFile.click();
    } else if (data.status === 'canceled') {
      source.close();
      activeSource = null;
      resetResultUI();
    } else if (data.status === 'error') {
      source.close();
      activeSource = null;
      showError(data.error || 'Le téléchargement a échoué.');
      resetResultUI();
    }
  };
  source.onerror = () => {
    source.close();
    activeSource = null;
  };
}

getFile.addEventListener('click', () => {
  // Réaffiche le bouton "Télécharger" pour relancer si besoin.
  setTimeout(() => {
    downloadBtn.classList.remove('hidden');
    downloadBtn.disabled = false;
    downloadBtn.textContent = 'Télécharger à nouveau';
  }, 800);
});

// --- Annulation --------------------------------------------------------------
cancelBtn.addEventListener('click', async () => {
  if (!currentJobId) return;
  const id = currentJobId;
  cancelBtn.disabled = true;
  progressText.textContent = 'Annulation…';
  try {
    await fetch(`/api/cancel/${id}`, { method: 'POST' });
  } catch {
    /* le serveur finira par nettoyer le job de toute façon */
  }
  // On remet l'UI à zéro tout de suite, sans attendre l'écho SSE.
  resetResultUI();
});

// --- Installation PWA --------------------------------------------------------
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  installBtn.classList.remove('hidden');
});
installBtn.addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  installBtn.classList.add('hidden');
});
window.addEventListener('appinstalled', () => installBtn.classList.add('hidden'));

// --- Extension navigateur (affiche l'aide + téléchargement) ------------------
if (extBtn && extHint) {
  extBtn.addEventListener('click', () => extHint.classList.toggle('hidden'));
}

// --- Liste live des téléchargements serveur (extension + navigateur intégré) --
const downloadsBox = $('downloads');
const dlList = $('dlList');
const dlRefresh = $('dlRefresh');
const dlClear = $('dlClear');

function hostOf(u) {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return u || 'Téléchargement';
  }
}

const DL_STATUS = {
  queued: 'En file d’attente…',
  canceled: 'Annulé',
};

function renderJob(j) {
  const li = document.createElement('li');
  li.className = 'dl-item';

  const info = document.createElement('div');
  info.className = 'dl-info';
  const name = document.createElement('span');
  name.className = 'dl-name';
  name.textContent = j.fileName || hostOf(j.url);
  const meta = document.createElement('span');
  meta.className = 'dl-meta';

  const pct = Math.round(j.percent || 0);
  const finishing = j.phase === 'postprocess' || (j.status === 'downloading' && pct >= 100);
  if (j.status === 'downloading' && !finishing) {
    const extra = [j.speed, j.eta && `ETA ${j.eta}`].filter(Boolean).join(' · ');
    meta.textContent = `${pct}%${extra ? ' · ' + extra : ''}`;
  } else if (finishing) {
    meta.textContent = 'Finalisation…';
  } else if (j.status === 'error') {
    meta.textContent = j.error || 'Échec';
    meta.classList.add('dl-err');
  } else if (j.status === 'done') {
    meta.textContent = 'Prêt';
  } else {
    meta.textContent = DL_STATUS[j.status] || j.status;
  }
  if (j.proxy) meta.textContent += ' · Tor';
  info.append(name, meta);

  // Barre de progression (masquée si terminé/erreur).
  const bar = document.createElement('div');
  bar.className = 'dl-bar';
  const fill = document.createElement('div');
  fill.className = 'dl-bar-fill';
  if (finishing || j.status === 'queued') fill.classList.add('indeterminate');
  else fill.style.width = `${pct}%`;
  bar.appendChild(fill);

  const actions = document.createElement('div');
  actions.className = 'dl-actions';
  if (j.status === 'done') {
    const save = document.createElement('a');
    save.className = 'btn success dl-save';
    save.href = `/api/file/${j.id}`;
    save.setAttribute('download', '');
    window.DownLLUI.label(save, 'download', 'Enregistrer');
    actions.appendChild(save);
    const caps = window.DownLL && window.DownLL.caps;
    if (caps && caps.tube) {
      const watch = document.createElement('a');
      watch.className = 'btn ghost dl-save';
      watch.href = j.videoId ? `/watch/${encodeURIComponent(j.videoId)}` : '/tube';
      watch.title = 'Voir dans la bibliothèque Tube';
      window.DownLLUI.label(watch, 'play', '');
      watch.setAttribute('aria-label', 'Voir dans Tube');
      actions.appendChild(watch);
    }
  } else if (j.status === 'downloading' || j.status === 'queued') {
    const cancel = document.createElement('button');
    cancel.className = 'btn ghost dl-cancel';
    cancel.type = 'button';
    window.DownLLUI.label(cancel, 'close', '');
    cancel.setAttribute('aria-label', 'Annuler');
    cancel.title = 'Annuler';
    cancel.addEventListener('click', async () => {
      cancel.disabled = true;
      try {
        await fetch(`/api/cancel/${j.id}`, { method: 'POST' });
      } catch {
        /* le serveur nettoiera de toute façon */
      }
      pollJobs();
    });
    actions.appendChild(cancel);
  } else if (j.status === 'error' || j.status === 'canceled') {
    const retry = document.createElement('button');
    retry.className = 'btn ghost dl-cancel dl-retry';
    retry.type = 'button';
    window.DownLLUI.label(retry, 'refresh', '');
    retry.setAttribute('aria-label', 'Réessayer');
    retry.title = 'Réessayer';
    retry.addEventListener('click', async () => {
      retry.disabled = true;
      try {
        await fetch(`/api/retry/${j.id}`, { method: 'POST' });
      } catch {
        /* ignore */
      }
      pollJobs();
    });
    actions.appendChild(retry);
  }

  li.append(info, bar, actions);
  if (j.status === 'error') li.classList.add('is-error');
  if (j.status === 'done') li.classList.add('is-done');
  return li;
}

let dlPollTimer = null;
async function pollJobs() {
  if (!downloadsBox) return;
  let jobsList = [];
  try {
    const r = await fetch('/api/jobs');
    if (r.status === 401) return; // session expirée : /api/health gère déjà le reload
    const d = await r.json();
    jobsList = Array.isArray(d.jobs) ? d.jobs : [];
  } catch {
    return; // hors-ligne : on garde l'affichage courant
  }
  if (bnavDlBadge) {
    const activeCount = jobsList.filter((j) => j.status === 'downloading' || j.status === 'queued').length;
    bnavDlBadge.textContent = activeCount > 0 ? String(activeCount) : '';
    bnavDlBadge.classList.toggle('hidden', activeCount === 0);
  }
  if (!jobsList.length) {
    downloadsBox.classList.add('hidden');
    dlList.innerHTML = '';
    return;
  }
  downloadsBox.classList.remove('hidden');
  dlList.innerHTML = '';
  for (const j of jobsList) dlList.appendChild(renderJob(j));
}

function startJobsPolling() {
  if (dlPollTimer) return;
  pollJobs();
  dlPollTimer = setInterval(() => {
    if (!document.hidden) pollJobs();
  }, 2000);
}

window.DownLL = Object.assign(window.DownLL || {}, { pollJobs });

if (dlRefresh) dlRefresh.addEventListener('click', pollJobs);
if (dlClear) {
  dlClear.addEventListener('click', async () => {
    dlClear.disabled = true;
    try {
      await fetch('/api/jobs', { method: 'DELETE' });
    } catch {}
    dlClear.disabled = false;
    pollJobs();
  });
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) pollJobs();
});
startJobsPolling();

// Aide à l'installation pour iOS (Safari ne propose pas de bouton « Installer »).
(function iosInstallHint() {
  const iosHint = $('iosHint');
  const iosHintClose = $('iosHintClose');
  if (!iosHint) return;

  const ua = navigator.userAgent || '';
  const isIos =
    /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPadOS
  const isStandalone =
    window.navigator.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;

  if (isIos && !isStandalone && localStorage.getItem('iosHintDismissed') !== '1') {
    iosHint.classList.remove('hidden');
  }
  iosHintClose.addEventListener('click', () => {
    iosHint.classList.add('hidden');
    try {
      localStorage.setItem('iosHintDismissed', '1');
    } catch {
      /* mode privé : on ignore */
    }
  });
})();

// --- Service worker ----------------------------------------------------------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
