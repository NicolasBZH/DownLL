/* DownLL Tube — bibliothèque multi-médias (vidéos, musiques, photos), tri auto & playlists. */
'use strict';

(function () {
  const grid = document.getElementById('ytGrid');
  const empty = document.getElementById('ytEmpty');
  const search = document.getElementById('ytSearch');
  const searchToggle = document.getElementById('ytSearchToggle');
  const searchBack = document.getElementById('ytSearchBack');
  const mainEl = document.querySelector('.yt-main');
  const bnavDlBadge = document.getElementById('bnavDlBadge');
  const menuBtn = document.getElementById('ytMenuBtn');
  const sidebarBg = document.getElementById('ytSidebarBg');
  const sideHome = document.getElementById('ytSideHome');
  const sidebarPlaylistsEl = document.getElementById('ytSidebarPlaylists');
  const newPlaylistBtn = document.getElementById('ytNewPlaylistBtn');
  const logoutBtn = document.getElementById('ytLogout');
  const sortEl = document.getElementById('ytSort');
  const groupEl = document.getElementById('ytGroupBy');
  const autoOrgBtn = document.getElementById('ytAutoOrgBtn');
  const usageEl = document.getElementById('ytUsage');
  const importBtn = document.getElementById('ytImportBtn');
  const importFile = document.getElementById('ytImportFile');
  const selectBtn = document.getElementById('ytSelectBtn');
  const selectBar = document.getElementById('ytSelectBar');
  const selectCount = document.getElementById('ytSelectCount');
  const selectAllBtn = document.getElementById('ytSelectAll');
  const bulkPlaylistBtn = document.getElementById('ytBulkPlaylist');
  const bulkTagBtn = document.getElementById('ytBulkTag');
  const bulkShareBtn = document.getElementById('ytBulkShare');
  const bulkDeleteBtn = document.getElementById('ytBulkDelete');
  const selectCancelBtn = document.getElementById('ytSelectCancel');
  const tagChipsEl = document.getElementById('ytTagChips');
  const chips = Array.from(document.querySelectorAll('.yt-chip'));

  // En-tête de playlist active
  const plHeader = document.getElementById('ytPlaylistHeader');
  const plTitle = document.getElementById('ytPlTitle');
  const plDesc = document.getElementById('ytPlDesc');
  const plMeta = document.getElementById('ytPlMeta');
  const plPlayBtn = document.getElementById('ytPlPlay');
  const plShuffleBtn = document.getElementById('ytPlShuffle');
  const plRenameBtn = document.getElementById('ytPlRename');
  const plShareBtn = document.getElementById('ytPlShare');
  const plDeleteBtn = document.getElementById('ytPlDelete');
  const plCloseBtn = document.getElementById('ytPlClose');

  // Modal ajout playlist
  const plModal = document.getElementById('ytPlaylistModal');
  const plModalTitle = document.getElementById('ytPlModalTitle');
  const plModalClose = document.getElementById('ytPlModalClose');
  const plModalList = document.getElementById('ytPlModalList');
  const plModalForm = document.getElementById('ytPlModalForm');
  const plModalNewName = document.getElementById('ytPlModalNewName');

  // Modal partage playlist
  const plShareModal = document.getElementById('ytPlShareModal');
  const plShareClose = document.getElementById('ytPlShareClose');
  const plShareList = document.getElementById('ytPlShareList');
  const plShareSave = document.getElementById('ytPlShareSave');

  // Lightbox photo
  const lb = document.getElementById('ytLightbox');
  const lbImg = document.getElementById('ytLbImg');
  const lbTitle = document.getElementById('ytLbTitle');
  const lbMeta = document.getElementById('ytLbMeta');
  const lbPrev = document.getElementById('ytLbPrev');
  const lbNext = document.getElementById('ytLbNext');
  const lbZoom = document.getElementById('ytLbZoom');
  const lbFav = document.getElementById('ytLbFav');
  const lbPlaylist = document.getElementById('ytLbPlaylist');
  const lbTag = document.getElementById('ytLbTag');
  const lbShare = document.getElementById('ytLbShare');
  const lbDl = document.getElementById('ytLbDl');
  const lbDelete = document.getElementById('ytLbDelete');
  const lbClose = document.getElementById('ytLbClose');

  // Mini-lecteur audio
  const audioBar = document.getElementById('ytAudioBar');
  const audioEl = document.getElementById('ytAudioEl');
  const abArt = document.getElementById('ytAbArt');
  const abTitle = document.getElementById('ytAbTitle');
  const abSub = document.getElementById('ytAbSub');
  const abShuffle = document.getElementById('ytAbShuffle');
  const abPrev = document.getElementById('ytAbPrev');
  const abPlay = document.getElementById('ytAbPlay');
  const abNext = document.getElementById('ytAbNext');
  const abLoop = document.getElementById('ytAbLoop');
  const abCur = document.getElementById('ytAbCur');
  const abDur = document.getElementById('ytAbDur');
  const abSeek = document.getElementById('ytAbSeek');
  const abDl = document.getElementById('ytAbDl');
  const abClose = document.getElementById('ytAbClose');

  let allVideos = [];
  let playlists = [];
  let activePlaylist = null; // objet playlist complet
  let activePlaylistItems = []; // médias ordonnés retournés par /api/playlists/:id
  let activePlaylistId = new URLSearchParams(location.search).get('playlist') || '';
  let currentList = [];
  let filter = 'all';
  let activeTag = '';
  let sortMode = 'newest';
  let groupMode = 'none';
  let selectMode = false;
  const selectedIds = new Set();
  let suppressNextClick = false;
  let plModalTargetIds = [];

  // État lightbox
  let lbItems = [];
  let lbIndex = 0;

  // État lecteur audio
  let audioQueue = [];
  let audioIndex = -1;
  let audioShuffle = false;
  let audioLoop = false;

  try {
    const savedSort = localStorage.getItem('downll_sort');
    const savedGroup = localStorage.getItem('downll_group');
    if (savedSort && sortEl && sortEl.querySelector(`option[value="${savedSort}"]`)) {
      sortMode = savedSort;
      sortEl.value = savedSort;
    }
    if (savedGroup && groupEl && groupEl.querySelector(`option[value="${savedGroup}"]`)) {
      groupMode = savedGroup;
      groupEl.value = savedGroup;
    }
  } catch {}

  function toast(msg, isErr) {
    const existing = document.querySelector('.yt-toast');
    if (existing) existing.remove();
    const t = document.createElement('div');
    t.className = 'yt-toast' + (isErr ? ' is-err' : '');
    t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => {
      t.classList.remove('show');
      setTimeout(() => t.remove(), 250);
    }, 2800);
  }

  function mediaTypeOf(v) {
    return v && ['video', 'audio', 'photo'].includes(v.mediaType) ? v.mediaType : 'video';
  }

  function fmtSize(bytes) {
    if (!bytes || bytes <= 0) return '';
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' Ko';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '') + ' Mo';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2).replace(/\.00$/, '') + ' Go';
  }

  function fmtDate(ts) {
    if (!ts) return '';
    const days = Math.floor((Date.now() - ts) / 86400000);
    if (days <= 0) return "aujourd'hui";
    if (days === 1) return 'hier';
    if (days < 31) return `il y a ${days} j`;
    if (days < 365) return `il y a ${Math.floor(days / 30)} mois`;
    return new Date(ts).toLocaleDateString('fr-FR');
  }

  function fmtMonth(key) {
    if (!key || !/^\d{4}-\d{2}$/.test(key)) return key || 'Inconnu';
    const [y, m] = key.split('-').map(Number);
    const d = new Date(y, m - 1, 1);
    const s = d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function fmtDuration(sec) {
    if (!sec || sec <= 0) return null;
    const s = Math.floor(sec % 60);
    const m = Math.floor((sec / 60) % 60);
    const h = Math.floor(sec / 3600);
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  function isWatched(v) {
    if (mediaTypeOf(v) !== 'video') return false;
    try {
      const savedPos = parseFloat(localStorage.getItem('downll_pos_' + v.id));
      return Number.isFinite(savedPos) && savedPos > 5;
    } catch {
      return false;
    }
  }

  function updateSelectBar() {
    if (!selectBar) return;
    selectBar.classList.toggle('hidden', !selectMode);
    if (selectCount) {
      selectCount.textContent = selectedIds.size + ' sélectionnée' + (selectedIds.size > 1 ? 's' : '');
    }
    const emptySel = selectedIds.size === 0;
    if (bulkPlaylistBtn) bulkPlaylistBtn.disabled = emptySel;
    if (bulkTagBtn) bulkTagBtn.disabled = emptySel;
    if (bulkShareBtn) bulkShareBtn.disabled = emptySel;
    if (bulkDeleteBtn) bulkDeleteBtn.disabled = emptySel;
  }

  function setSelectMode(on) {
    selectMode = !!on;
    if (!selectMode) selectedIds.clear();
    document.body.classList.toggle('select-mode', selectMode);
    if (selectBtn) selectBtn.classList.toggle('active', selectMode);
    updateSelectBar();
    render();
  }

  // --- URL helper ------------------------------------------------------------
  function syncPlaylistUrl(plId) {
    const url = new URL(location.href);
    if (plId) url.searchParams.set('playlist', plId);
    else url.searchParams.delete('playlist');
    history.replaceState(null, '', url.pathname + url.search);
  }

  // --- Playlists API & UI ----------------------------------------------------
  async function loadPlaylists() {
    try {
      const r = await fetch('/api/playlists');
      if (!r.ok) return;
      const d = await r.json();
      playlists = Array.isArray(d.playlists) ? d.playlists : [];
      if (activePlaylistId) {
        const stillExists = playlists.some((p) => p.id === activePlaylistId);
        if (!stillExists) {
          activePlaylistId = '';
          activePlaylist = null;
          activePlaylistItems = [];
          syncPlaylistUrl('');
        } else {
          await loadActivePlaylist(activePlaylistId);
        }
      }
      renderSidebarPlaylists();
    } catch {}
  }

  async function loadActivePlaylist(plId) {
    try {
      const r = await fetch('/api/playlists/' + encodeURIComponent(plId));
      if (!r.ok) {
        activePlaylistId = '';
        activePlaylist = null;
        activePlaylistItems = [];
        syncPlaylistUrl('');
        return;
      }
      const d = await r.json();
      activePlaylist = d.playlist || null;
      activePlaylistItems = Array.isArray(d.items) ? d.items : [];
    } catch {}
  }

  function renderSidebarPlaylists() {
    if (sideHome) sideHome.classList.toggle('active', !activePlaylistId);
    if (!sidebarPlaylistsEl) return;
    sidebarPlaylistsEl.innerHTML = '';
    if (!playlists.length) {
      const hint = document.createElement('div');
      hint.style.cssText = 'padding:4px 10px;font-size:12px;color:var(--muted);';
      hint.textContent = 'Aucune playlist';
      sidebarPlaylistsEl.appendChild(hint);
      return;
    }
    for (const p of playlists) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'yt-side-pl' + (p.id === activePlaylistId ? ' active' : '');
      b.title = p.name;
      const ic = document.createElement('span');
      ic.textContent = p.isOwner === false ? '👥' : '📋';
      const nm = document.createElement('span');
      nm.className = 'yt-side-pl-name';
      nm.textContent = p.name;
      const ct = document.createElement('span');
      ct.className = 'yt-side-pl-count';
      ct.textContent = String(p.itemCount != null ? p.itemCount : (p.items || []).length);
      b.append(ic, nm, ct);
      b.addEventListener('click', async () => {
        activePlaylistId = p.id;
        syncPlaylistUrl(p.id);
        await loadActivePlaylist(p.id);
        renderSidebarPlaylists();
        closeSidebar();
        render();
      });
      sidebarPlaylistsEl.appendChild(b);
    }
  }

  function renderPlaylistHeader() {
    if (!plHeader) return;
    if (!activePlaylist) {
      plHeader.classList.add('hidden');
      return;
    }
    plHeader.classList.remove('hidden');
    const isOwner = activePlaylist.isOwner !== false;
    plTitle.textContent = activePlaylist.name;
    if (activePlaylist.description) {
      plDesc.textContent = activePlaylist.description;
      plDesc.classList.remove('hidden');
    } else {
      plDesc.classList.add('hidden');
    }
    const count = activePlaylistItems.length;
    const parts = [`${count} élément${count > 1 ? 's' : ''}`];
    if (!isOwner && activePlaylist.sharedBy) {
      parts.push('Partagée par ' + activePlaylist.sharedBy.name);
    } else if (Array.isArray(activePlaylist.sharedWith) && activePlaylist.sharedWith.length) {
      parts.push(`Partagée avec ${activePlaylist.sharedWith.length} profil${activePlaylist.sharedWith.length > 1 ? 's' : ''}`);
    }
    plMeta.textContent = parts.join(' · ');
    if (plRenameBtn) plRenameBtn.classList.toggle('hidden', !isOwner);
    if (plShareBtn) plShareBtn.classList.toggle('hidden', !isOwner);
    if (plDeleteBtn) plDeleteBtn.textContent = isOwner ? 'Supprimer' : 'Retirer';
  }

  async function createPlaylistPrompt(initialItems = []) {
    const name = prompt('Nom de la nouvelle playlist :');
    if (!name || !name.trim()) return null;
    try {
      const r = await fetch('/api/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), items: initialItems }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Échec création playlist');
      toast('Playlist « ' + d.playlist.name + ' » créée');
      await loadPlaylists();
      return d.playlist;
    } catch (e) {
      toast(e.message, true);
      return null;
    }
  }

  function openPlaylistModal(targetIds) {
    plModalTargetIds = [...new Set((targetIds || []).filter(Boolean))];
    if (!plModal || !plModalTargetIds.length) return;
    plModalTitle.textContent =
      plModalTargetIds.length > 1
        ? `Ajouter ${plModalTargetIds.length} éléments à…`
        : 'Ajouter à une playlist';
    renderPlaylistModalList();
    plModal.classList.remove('hidden');
  }

  function closePlaylistModal() {
    if (plModal) plModal.classList.add('hidden');
    plModalTargetIds = [];
  }

  function renderPlaylistModalList() {
    if (!plModalList) return;
    plModalList.innerHTML = '';
    const owned = playlists.filter((p) => p.isOwner !== false);
    if (!owned.length) {
      const p = document.createElement('p');
      p.style.cssText = 'color:var(--muted);font-size:13px;margin:6px 0;';
      p.textContent = 'Aucune playlist pour le moment — créez-en une ci-dessous.';
      plModalList.appendChild(p);
      return;
    }
    for (const pl of owned) {
      const row = document.createElement('label');
      row.className = 'yt-pl-modal-row';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      const allIn = plModalTargetIds.every((id) => (pl.items || []).includes(id));
      chk.checked = allIn;
      chk.addEventListener('change', async () => {
        chk.disabled = true;
        try {
          const payload = chk.checked ? { addIds: plModalTargetIds } : { removeIds: plModalTargetIds };
          const r = await fetch('/api/playlists/' + encodeURIComponent(pl.id), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (!r.ok) throw new Error();
          const d = await r.json();
          pl.items = d.playlist.items;
          pl.itemCount = d.playlist.itemCount;
          if (activePlaylistId === pl.id) await loadActivePlaylist(pl.id);
          renderSidebarPlaylists();
          if (activePlaylistId === pl.id) render();
          toast(chk.checked ? `Ajouté à « ${pl.name} »` : `Retiré de « ${pl.name} »`);
        } catch {
          chk.checked = !chk.checked;
          toast('Erreur mise à jour playlist', true);
        } finally {
          chk.disabled = false;
        }
      });
      const txt = document.createElement('span');
      txt.style.flex = '1';
      txt.textContent = pl.name;
      const cnt = document.createElement('span');
      cnt.className = 'yt-side-pl-count';
      cnt.textContent = String(pl.itemCount != null ? pl.itemCount : (pl.items || []).length);
      row.append(chk, txt, cnt);
      plModalList.appendChild(row);
    }
  }

  function openPlShareModal() {
    if (!activePlaylist || !plShareModal || !plShareList) return;
    plShareList.innerHTML = '';
    const st = window.DownLLProfiles ? window.DownLLProfiles.getState() : null;
    const profiles = (st && st.profiles) ? st.profiles : [];
    const others = profiles.filter((p) => p.id !== activePlaylist.ownerId);
    const current = new Set(activePlaylist.sharedWith || []);
    if (!others.length) {
      const p = document.createElement('p');
      p.style.cssText = 'color:var(--muted);font-size:13px;';
      p.textContent = 'Aucun autre profil disponible.';
      plShareList.appendChild(p);
    } else {
      for (const prof of others) {
        const row = document.createElement('label');
        row.className = 'yt-pl-modal-row';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.value = prof.id;
        chk.checked = current.has(prof.id);
        const dot = document.createElement('span');
        dot.style.cssText = `width:10px;height:10px;border-radius:50%;background:${prof.color || '#3ea6ff'};flex-shrink:0;`;
        const nm = document.createElement('span');
        nm.textContent = prof.name;
        row.append(chk, dot, nm);
        plShareList.appendChild(row);
      }
    }
    plShareModal.classList.remove('hidden');
  }

  // --- Lecteur audio persistant ----------------------------------------------
  function renderAudioState() {
    if (!abPlay || !audioEl) return;
    abPlay.textContent = audioEl.paused ? '▶' : '⏸';
    if (abShuffle) abShuffle.setAttribute('aria-pressed', audioShuffle ? 'true' : 'false');
    if (abLoop) abLoop.setAttribute('aria-pressed', audioLoop ? 'true' : 'false');
  }

  function playAudioTrack(item, queueList) {
    if (!audioBar || !audioEl || !item) return;
    if (Array.isArray(queueList) && queueList.length) {
      audioQueue = queueList.filter((x) => mediaTypeOf(x) === 'audio');
    } else if (!audioQueue.some((x) => x.id === item.id)) {
      audioQueue = [item];
    }
    audioIndex = audioQueue.findIndex((x) => x.id === item.id);
    if (audioIndex < 0) {
      audioQueue.push(item);
      audioIndex = audioQueue.length - 1;
    }
    const track = audioQueue[audioIndex];
    audioEl.src = track.fileUrl || ('/api/tube/stream/' + track.id);
    audioEl.play().catch(() => {});
    abTitle.textContent = track.title || 'Audio';
    abSub.textContent = [track.category || 'Musique', fmtDuration(track.duration)].filter(Boolean).join(' · ');
    if (track.thumb) {
      abArt.innerHTML = '';
      const img = document.createElement('img');
      img.src = track.thumb;
      img.alt = '';
      abArt.appendChild(img);
    } else {
      abArt.textContent = '🎵';
    }
    abDl.href = (track.fileUrl || ('/api/tube/stream/' + track.id)) + '?download=1';
    audioBar.classList.remove('hidden');
    document.body.classList.add('has-audio-bar');
    renderAudioState();
  }

  function stepAudio(dir) {
    if (!audioQueue.length) return;
    if (audioShuffle && audioQueue.length > 1) {
      let next = audioIndex;
      while (next === audioIndex) next = Math.floor(Math.random() * audioQueue.length);
      playAudioTrack(audioQueue[next], audioQueue);
      return;
    }
    let next = audioIndex + dir;
    if (next >= audioQueue.length) next = 0;
    if (next < 0) next = audioQueue.length - 1;
    playAudioTrack(audioQueue[next], audioQueue);
  }

  if (audioEl) {
    audioEl.addEventListener('play', renderAudioState);
    audioEl.addEventListener('pause', renderAudioState);
    audioEl.addEventListener('loadedmetadata', () => {
      if (abDur) abDur.textContent = fmtDuration(audioEl.duration) || '0:00';
      if (abSeek) abSeek.max = String(Math.max(1, audioEl.duration || 1));
    });
    audioEl.addEventListener('timeupdate', () => {
      if (abCur) abCur.textContent = fmtDuration(audioEl.currentTime) || '0:00';
      if (abSeek && !abSeek.dataset.dragging) abSeek.value = String(audioEl.currentTime || 0);
    });
    audioEl.addEventListener('ended', () => {
      if (audioLoop) {
        audioEl.currentTime = 0;
        audioEl.play().catch(() => {});
        return;
      }
      if (audioQueue.length > 1) stepAudio(1);
      else renderAudioState();
    });
  }
  if (abPlay) {
    abPlay.addEventListener('click', () => {
      if (!audioEl.src) return;
      if (audioEl.paused) audioEl.play().catch(() => {});
      else audioEl.pause();
    });
  }
  if (abPrev) abPrev.addEventListener('click', () => stepAudio(-1));
  if (abNext) abNext.addEventListener('click', () => stepAudio(1));
  if (abShuffle) {
    abShuffle.addEventListener('click', () => {
      audioShuffle = !audioShuffle;
      renderAudioState();
    });
  }
  if (abLoop) {
    abLoop.addEventListener('click', () => {
      audioLoop = !audioLoop;
      renderAudioState();
    });
  }
  if (abSeek) {
    abSeek.addEventListener('pointerdown', () => { abSeek.dataset.dragging = '1'; });
    abSeek.addEventListener('pointerup', () => { delete abSeek.dataset.dragging; });
    abSeek.addEventListener('input', () => {
      if (audioEl && Number.isFinite(Number(abSeek.value))) {
        audioEl.currentTime = Number(abSeek.value);
      }
    });
  }
  if (abClose) {
    abClose.addEventListener('click', () => {
      if (audioEl) {
        audioEl.pause();
        audioEl.removeAttribute('src');
        audioEl.load();
      }
      if (audioBar) audioBar.classList.add('hidden');
      document.body.classList.remove('has-audio-bar');
    });
  }

  // --- Lightbox Photo --------------------------------------------------------
  function renderLightbox() {
    if (!lb || !lbItems.length) return;
    const item = lbItems[lbIndex];
    if (!item) return;
    lbImg.classList.remove('zoomed');
    lbImg.src = item.fileUrl || item.thumb || ('/api/tube/stream/' + item.id);
    lbImg.alt = item.title || '';
    lbTitle.textContent = item.title || 'Photo';
    lbMeta.textContent = [
      `${lbIndex + 1} / ${lbItems.length}`,
      item.category,
      fmtSize(item.size),
      fmtDate(item.addedAt),
    ].filter(Boolean).join(' · ');
    lbDl.href = (item.fileUrl || ('/api/tube/stream/' + item.id)) + '?download=1';
    if (lbFav) lbFav.textContent = item.favorite ? '★' : '☆';
    const isOwner = item.isOwner !== false;
    if (lbFav) lbFav.classList.toggle('hidden', !isOwner);
    if (lbTag) lbTag.classList.toggle('hidden', !isOwner);
    if (lbShare) lbShare.classList.toggle('hidden', !isOwner);
    if (lbPrev) lbPrev.classList.toggle('hidden', lbItems.length < 2);
    if (lbNext) lbNext.classList.toggle('hidden', lbItems.length < 2);
  }

  function openLightbox(item, pool) {
    lbItems = (pool || currentList).filter((x) => mediaTypeOf(x) === 'photo');
    lbIndex = Math.max(0, lbItems.findIndex((x) => x.id === item.id));
    renderLightbox();
    lb.classList.remove('hidden');
  }

  function closeLightbox() {
    if (!lb) return;
    lb.classList.add('hidden');
    lbImg.classList.remove('zoomed');
    lbImg.removeAttribute('src');
  }

  function stepLightbox(dir) {
    if (lbItems.length < 2) return;
    lbIndex = (lbIndex + dir + lbItems.length) % lbItems.length;
    renderLightbox();
  }

  if (lbClose) lbClose.addEventListener('click', closeLightbox);
  if (lbPrev) lbPrev.addEventListener('click', () => stepLightbox(-1));
  if (lbNext) lbNext.addEventListener('click', () => stepLightbox(1));
  if (lbZoom) lbZoom.addEventListener('click', () => lbImg.classList.toggle('zoomed'));
  if (lbImg) lbImg.addEventListener('click', () => lbImg.classList.toggle('zoomed'));
  if (lbFav) {
    lbFav.addEventListener('click', async () => {
      const item = lbItems[lbIndex];
      if (!item) return;
      const r = await fetch('/api/tube/' + encodeURIComponent(item.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ favorite: !item.favorite }),
      });
      if (r.ok) {
        item.favorite = !item.favorite;
        renderLightbox();
        load();
      }
    });
  }
  if (lbPlaylist) {
    lbPlaylist.addEventListener('click', () => {
      const item = lbItems[lbIndex];
      if (item) openPlaylistModal([item.id]);
    });
  }
  if (lbTag) {
    lbTag.addEventListener('click', async () => {
      const item = lbItems[lbIndex];
      if (!item) return;
      const raw = prompt('Ajouter un tag à cette photo :');
      if (!raw || !raw.trim()) return;
      const clean = raw.replace(/^#+/, '').trim();
      const nextTags = [...(item.tags || []), clean];
      const r = await fetch('/api/tube/' + encodeURIComponent(item.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tags: nextTags }),
      });
      if (r.ok) {
        const d = await r.json();
        item.tags = d.video.tags;
        load();
      }
    });
  }
  if (lbShare) {
    lbShare.addEventListener('click', () => {
      const item = lbItems[lbIndex];
      if (item && window.DownLLProfiles) {
        window.DownLLProfiles.openShareModal([item.id], item.sharedWith || [], () => load());
      }
    });
  }
  if (lbDelete) {
    lbDelete.addEventListener('click', async () => {
      const item = lbItems[lbIndex];
      if (!item) return;
      if (!confirm(`Supprimer / retirer « ${item.title} » ?`)) return;
      const r = await fetch('/api/tube/' + encodeURIComponent(item.id), { method: 'DELETE' });
      if (r.ok) {
        lbItems.splice(lbIndex, 1);
        if (!lbItems.length) closeLightbox();
        else {
          lbIndex = lbIndex % lbItems.length;
          renderLightbox();
        }
        load();
      }
    });
  }

  // --- Reorder / remove inside active playlist -------------------------------
  async function movePlaylistItem(idx, delta) {
    if (!activePlaylist || activePlaylist.isOwner === false) return;
    const ids = activePlaylistItems.map((x) => x.id);
    const target = idx + delta;
    if (target < 0 || target >= ids.length) return;
    const [moved] = ids.splice(idx, 1);
    ids.splice(target, 0, moved);
    const r = await fetch('/api/playlists/' + encodeURIComponent(activePlaylist.id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: ids }),
    });
    if (r.ok) {
      await loadActivePlaylist(activePlaylist.id);
      render();
    }
  }

  async function removeFromActivePlaylist(itemId) {
    if (!activePlaylist || activePlaylist.isOwner === false) return;
    const r = await fetch('/api/playlists/' + encodeURIComponent(activePlaylist.id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ removeIds: [itemId] }),
    });
    if (r.ok) {
      await loadActivePlaylist(activePlaylist.id);
      await loadPlaylists();
      render();
    }
  }

  // --- Card builder ----------------------------------------------------------
  function makeCard(v, idxInList = -1) {
    const type = mediaTypeOf(v);
    const isOwner = v.isOwner !== false;
    const a = document.createElement('a');
    a.className = 'yt-card' + (selectedIds.has(v.id) ? ' selected' : '');
    const baseHref = v.url || ('/watch/' + v.id);
    const params = new URLSearchParams();
    if (activePlaylistId) params.set('playlist', activePlaylistId);
    else if (activeTag) params.set('tag', activeTag);
    const qs = params.toString();
    a.href = type === 'video' ? (baseHref + (qs ? '?' + qs : '')) : '#';

    let lpTimer = null;
    let lpStart = null;
    a.addEventListener('pointerdown', (e) => {
      if (selectMode || e.button !== 0 || e.target.closest('button')) return;
      lpStart = { x: e.clientX, y: e.clientY };
      lpTimer = setTimeout(() => {
        lpTimer = null;
        suppressNextClick = true;
        selectedIds.add(v.id);
        setSelectMode(true);
      }, 500);
    });
    a.addEventListener('pointermove', (e) => {
      if (!lpTimer || !lpStart) return;
      if (Math.hypot(e.clientX - lpStart.x, e.clientY - lpStart.y) > 10) {
        clearTimeout(lpTimer);
        lpTimer = null;
      }
    });
    const cancelLp = () => {
      if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
    };
    a.addEventListener('pointerup', cancelLp);
    a.addEventListener('pointercancel', cancelLp);
    a.addEventListener('click', (e) => {
      if (e.target.closest('button')) {
        e.preventDefault();
        return;
      }
      if (suppressNextClick) {
        suppressNextClick = false;
        e.preventDefault();
        return;
      }
      if (selectMode) {
        e.preventDefault();
        if (selectedIds.has(v.id)) selectedIds.delete(v.id);
        else selectedIds.add(v.id);
        a.classList.toggle('selected', selectedIds.has(v.id));
        updateSelectBar();
        return;
      }
      if (type === 'photo') {
        e.preventDefault();
        openLightbox(v, currentList);
        return;
      }
      if (type === 'audio') {
        e.preventDefault();
        playAudioTrack(v, currentList);
      }
    });

    const wrap = document.createElement('div');
    wrap.className = 'yt-thumb-wrap';

    const check = document.createElement('span');
    check.className = 'yt-card-check';
    check.textContent = '✓';
    wrap.appendChild(check);

    if (v.thumb) {
      const img = document.createElement('img');
      img.className = 'yt-thumb';
      img.src = v.thumb;
      img.alt = '';
      img.loading = 'lazy';
      wrap.appendChild(img);
    } else {
      const ph = document.createElement('div');
      ph.className = 'yt-thumb-placeholder' + (type === 'audio' ? ' is-audio' : '');
      ph.innerHTML =
        type === 'audio'
          ? '<span style="font-size:44px">🎵</span>'
          : '<svg viewBox="0 0 24 24" width="48" height="48"><path fill="currentColor" d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-11zm6.5 1.6v5.8l5-2.9-5-2.9z"/></svg>';
      wrap.appendChild(ph);
    }

    if (type !== 'video' || (v.category && v.category !== 'Vidéos')) {
      const tb = document.createElement('span');
      tb.className = 'yt-type-badge';
      tb.textContent =
        type === 'photo' ? '🖼 Photo' : type === 'audio' ? '🎵 ' + (v.category || 'Musique') : v.category;
      wrap.appendChild(tb);
    }

    const dur = fmtDuration(v.duration);
    if (dur && type !== 'photo') {
      const badge = document.createElement('span');
      badge.className = 'yt-duration';
      badge.textContent = dur;
      wrap.appendChild(badge);
    }

    if (type === 'video') {
      try {
        const savedPos = parseFloat(localStorage.getItem('downll_pos_' + v.id));
        if (Number.isFinite(savedPos) && savedPos > 5 && v.duration > 0) {
          const pct = Math.min(100, Math.max(2, Math.round((savedPos / v.duration) * 100)));
          const prog = document.createElement('div');
          prog.className = 'yt-card-progress';
          const fill = document.createElement('div');
          fill.className = 'yt-card-progress-fill';
          fill.style.width = pct + '%';
          prog.appendChild(fill);
          wrap.appendChild(prog);
        }
      } catch {}
    }

    const plAddBtn = document.createElement('button');
    plAddBtn.className = 'yt-card-pl';
    plAddBtn.type = 'button';
    plAddBtn.title = 'Ajouter à une playlist';
    plAddBtn.textContent = '📋';
    plAddBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openPlaylistModal([v.id]);
    });
    wrap.appendChild(plAddBtn);

    if (isOwner) {
      const fav = document.createElement('button');
      fav.className = 'yt-card-fav' + (v.favorite ? ' is-fav' : '');
      fav.type = 'button';
      fav.title = v.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris';
      fav.textContent = v.favorite ? '\u2605' : '\u2606';
      fav.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        fav.disabled = true;
        try {
          const r = await fetch('/api/tube/' + encodeURIComponent(v.id), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ favorite: !v.favorite }),
          });
          if (!r.ok) throw new Error();
          load();
        } catch {
          fav.disabled = false;
        }
      });
      wrap.appendChild(fav);

      const edit = document.createElement('button');
      edit.className = 'yt-card-edit';
      edit.type = 'button';
      edit.title = 'Renommer';
      edit.textContent = '\u270E';
      edit.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const next = prompt('Nouveau titre :', v.title);
        if (!next || !next.trim() || next.trim() === v.title) return;
        edit.disabled = true;
        try {
          const r = await fetch('/api/tube/' + encodeURIComponent(v.id), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: next.trim() }),
          });
          if (!r.ok) throw new Error();
          load();
        } catch {
          edit.disabled = false;
        }
      });
      wrap.appendChild(edit);
    }

    if (activePlaylist && activePlaylist.isOwner !== false && idxInList >= 0 && !search.value.trim()) {
      const reorder = document.createElement('div');
      reorder.className = 'yt-pl-reorder';
      const up = document.createElement('button');
      up.type = 'button';
      up.title = 'Monter';
      up.textContent = '↑';
      up.disabled = idxInList === 0;
      up.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        movePlaylistItem(idxInList, -1);
      });
      const down = document.createElement('button');
      down.type = 'button';
      down.title = 'Descendre';
      down.textContent = '↓';
      down.disabled = idxInList >= activePlaylistItems.length - 1;
      down.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        movePlaylistItem(idxInList, 1);
      });
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.title = 'Retirer de la playlist';
      rm.textContent = '−';
      rm.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        removeFromActivePlaylist(v.id);
      });
      reorder.append(up, down, rm);
      wrap.appendChild(reorder);
    } else {
      const del = document.createElement('button');
      del.className = 'yt-card-delete';
      del.type = 'button';
      del.title = isOwner ? 'Supprimer' : 'Retirer de ma bibliothèque';
      del.textContent = '\u2715';
      del.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const q = isOwner
          ? 'Supprimer définitivement \u00ab ' + v.title + ' \u00bb ?'
          : 'Retirer \u00ab ' + v.title + ' \u00bb de ta bibliothèque ?';
        if (!confirm(q)) return;
        del.disabled = true;
        try {
          const r = await fetch('/api/tube/' + encodeURIComponent(v.id), { method: 'DELETE' });
          if (!r.ok) throw new Error();
          load();
        } catch {
          del.disabled = false;
        }
      });
      wrap.appendChild(del);
    }

    const row = document.createElement('div');
    row.className = 'yt-card-row';

    const avatar = document.createElement('div');
    avatar.className = 'yt-avatar';
    avatar.textContent =
      type === 'photo' ? '🖼' : type === 'audio' ? '🎵' : (v.title || '?').trim().charAt(0).toUpperCase();

    const info = document.createElement('div');
    info.className = 'yt-card-info';

    const title = document.createElement('h3');
    title.className = 'yt-card-title';
    title.textContent = v.title;

    const meta = document.createElement('div');
    meta.className = 'yt-card-meta';
    meta.textContent = [
      v.sourceSite && v.sourceSite !== 'local' ? v.sourceSite : '',
      fmtDate(v.addedAt),
      fmtSize(v.size),
    ].filter(Boolean).join(' · ');

    info.append(title, meta);
    if (!isOwner && v.sharedBy) {
      const sh = document.createElement('div');
      sh.className = 'yt-card-shared';
      sh.textContent = 'Partagé par ' + v.sharedBy.name;
      sh.style.borderColor = v.sharedBy.color || '#3ea6ff';
      info.appendChild(sh);
    }
    if (Array.isArray(v.tags) && v.tags.length) {
      const tagsBox = document.createElement('div');
      tagsBox.className = 'yt-card-tags';
      for (const t of v.tags.slice(0, 3)) {
        const pill = document.createElement('span');
        pill.className = 'yt-tag-pill';
        pill.textContent = '#' + t;
        tagsBox.appendChild(pill);
      }
      info.appendChild(tagsBox);
    }
    row.append(avatar, info);
    a.append(wrap, row);
    return a;
  }

  function renderTagChips() {
    if (!tagChipsEl) return;
    const tagMap = new Map();
    for (const v of allVideos) {
      for (const t of v.tags || []) {
        const key = String(t).toLowerCase();
        if (!tagMap.has(key)) tagMap.set(key, t);
      }
    }
    if (activeTag && !tagMap.has(activeTag.toLowerCase())) activeTag = '';
    tagChipsEl.innerHTML = '';
    for (const [, label] of tagMap) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'yt-chip' + (activeTag.toLowerCase() === label.toLowerCase() ? ' active' : '');
      b.textContent = '#' + label;
      b.addEventListener('click', () => {
        if (activeTag.toLowerCase() === label.toLowerCase()) {
          activeTag = '';
        } else {
          activeTag = label;
          chips.forEach((x) => x.classList.remove('active'));
        }
        renderTagChips();
        render();
      });
      tagChipsEl.appendChild(b);
    }
  }

  function sortItems(list) {
    return [...list].sort((a, b) => {
      if (sortMode === 'oldest') return (a.addedAt || 0) - (b.addedAt || 0);
      if (sortMode === 'title') return (a.title || '').localeCompare(b.title || '', 'fr');
      if (sortMode === 'title_desc') return (b.title || '').localeCompare(a.title || '', 'fr');
      if (sortMode === 'duration_desc' || sortMode === 'duration') return (b.duration || 0) - (a.duration || 0);
      if (sortMode === 'duration_asc') return (a.duration || 0) - (b.duration || 0);
      if (sortMode === 'size_desc') return (b.size || 0) - (a.size || 0);
      if (sortMode === 'size_asc') return (a.size || 0) - (b.size || 0);
      return (b.addedAt || 0) - (a.addedAt || 0);
    });
  }

  function groupKeyAndLabel(v) {
    if (groupMode === 'type') {
      const t = mediaTypeOf(v);
      if (t === 'photo') return { key: '2-photo', label: '🖼 Photos' };
      if (t === 'audio') return { key: '1-audio', label: '🎵 Musiques' };
      return { key: '0-video', label: '🎬 Vidéos' };
    }
    if (groupMode === 'category') {
      const c = v.category || (mediaTypeOf(v) === 'photo' ? 'Photos' : mediaTypeOf(v) === 'audio' ? 'Musique' : 'Vidéos');
      return { key: c, label: c };
    }
    if (groupMode === 'month') {
      const m = v.month || 'Inconnu';
      return { key: m, label: fmtMonth(m) };
    }
    if (groupMode === 'source') {
      const s = v.sourceSite || 'local';
      return { key: s, label: s === 'local' ? 'Import local' : s };
    }
    return { key: 'all', label: '' };
  }

  function render() {
    renderPlaylistHeader();
    const q = (search.value || '').trim().toLowerCase();
    let list = activePlaylist ? [...activePlaylistItems] : [...allVideos];

    if (q) {
      list = list.filter((v) => {
        const title = (v.title || '').toLowerCase();
        const cat = (v.category || '').toLowerCase();
        const src = (v.sourceSite || '').toLowerCase();
        const tags = (v.tags || []).join(' ').toLowerCase();
        return title.includes(q) || cat.includes(q) || src.includes(q) || tags.includes(q);
      });
    }
    if (activeTag) {
      const target = activeTag.toLowerCase();
      list = list.filter((v) => (v.tags || []).some((t) => String(t).toLowerCase() === target));
    } else if (filter === 'video' || filter === 'audio' || filter === 'photo') {
      list = list.filter((v) => mediaTypeOf(v) === filter);
    } else if (filter === 'recent') {
      const weekAgo = Date.now() - 7 * 86400000;
      list = list.filter((v) => v.addedAt && v.addedAt >= weekAgo);
    } else if (filter === 'unwatched') {
      list = list.filter((v) => mediaTypeOf(v) === 'video' && !isWatched(v));
    } else if (filter === 'favorites') {
      list = list.filter((v) => v.favorite);
    } else if (filter === 'shared') {
      list = list.filter((v) => v.isOwner === false);
    }

    if (!activePlaylist) {
      list = sortItems(list);
    }
    currentList = list;

    grid.innerHTML = '';
    grid.classList.toggle('is-grouped', !activePlaylist && groupMode !== 'none');

    if (!list.length) {
      empty.classList.remove('hidden');
      empty.querySelector('.yt-empty-title').textContent = q
        ? 'Aucun résultat pour « ' + q + ' »'
        : activePlaylist
          ? 'Cette playlist est vide'
          : filter === 'photo'
            ? 'Aucune photo pour l\u2019instant'
            : filter === 'audio'
              ? 'Aucune musique pour l\u2019instant'
              : filter === 'unwatched'
                ? 'Toutes tes vidéos ont été commencées'
                : filter === 'recent'
                  ? 'Aucun média ajouté ces 7 derniers jours'
                  : filter === 'favorites'
                    ? 'Aucun favori pour l\u2019instant'
                    : filter === 'shared'
                      ? 'Aucun média partagé avec ce profil'
                      : 'Aucun média pour l\u2019instant';
      return;
    }
    empty.classList.add('hidden');

    if (!activePlaylist && groupMode !== 'none') {
      const groups = new Map();
      for (const v of list) {
        const g = groupKeyAndLabel(v);
        if (!groups.has(g.key)) groups.set(g.key, { label: g.label, items: [] });
        groups.get(g.key).items.push(v);
      }
      const entries = [...groups.entries()].sort((a, b) => {
        if (groupMode === 'month') return b[0].localeCompare(a[0]);
        return a[0].localeCompare(b[0], 'fr');
      });
      for (const [, g] of entries) {
        const sec = document.createElement('section');
        sec.className = 'yt-group-section';
        const h = document.createElement('h2');
        h.className = 'yt-group-head';
        h.textContent = g.label;
        const cnt = document.createElement('span');
        cnt.className = 'yt-group-count';
        cnt.textContent = String(g.items.length);
        h.appendChild(cnt);
        const subGrid = document.createElement('div');
        subGrid.className = 'yt-group-grid';
        for (const v of g.items) subGrid.appendChild(makeCard(v, -1));
        sec.append(h, subGrid);
        grid.appendChild(sec);
      }
    } else {
      for (let i = 0; i < list.length; i++) {
        grid.appendChild(makeCard(list[i], activePlaylist ? i : -1));
      }
    }
  }

  async function load() {
    try {
      const r = await fetch('/api/tube/videos');
      if (r.status === 401) { location.reload(); return; }
      if (r.status === 403) {
        allVideos = [];
        currentList = [];
        playlists = [];
        renderSidebarPlaylists();
        render();
        return;
      }
      const d = await r.json();
      allVideos = d.videos || [];
      const validIds = new Set(allVideos.map((v) => v.id));
      for (const id of [...selectedIds]) {
        if (!validIds.has(id)) selectedIds.delete(id);
      }
      if (usageEl) {
        const count = allVideos.length;
        const used = fmtSize(d.totalBytes || 0);
        const cap = d.maxBytes ? ' / ' + fmtSize(d.maxBytes) : '';
        usageEl.textContent = count
          ? `${count} média${count > 1 ? 's' : ''}${used ? ' · ' + used + cap : ''}`
          : '';
      }
      updateSelectBar();
      renderTagChips();
      await loadPlaylists();
      render();
    } catch {
      /* réseau : on garde l'affichage courant */
    }
  }

  // --- Events ----------------------------------------------------------------
  search.addEventListener('input', render);

  if (sortEl) {
    sortEl.addEventListener('change', () => {
      sortMode = sortEl.value || 'newest';
      try { localStorage.setItem('downll_sort', sortMode); } catch {}
      render();
    });
  }
  if (groupEl) {
    groupEl.addEventListener('change', () => {
      groupMode = groupEl.value || 'none';
      try { localStorage.setItem('downll_group', groupMode); } catch {}
      render();
    });
  }
  if (autoOrgBtn) {
    autoOrgBtn.addEventListener('click', async () => {
      autoOrgBtn.disabled = true;
      autoOrgBtn.textContent = 'Tri en cours…';
      try {
        const r = await fetch('/api/tube/auto-organize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'Échec auto-tri');
        toast(d.updated ? `${d.updated} média(s) classé(s) automatiquement` : 'Bibliothèque déjà bien organisée !');
        await load();
      } catch (e) {
        toast(e.message, true);
      } finally {
        autoOrgBtn.disabled = false;
        autoOrgBtn.textContent = '✨ Auto-trier';
      }
    });
  }

  // Playlist buttons
  if (sideHome) {
    sideHome.addEventListener('click', (e) => {
      if (!activePlaylistId) return;
      e.preventDefault();
      activePlaylistId = '';
      activePlaylist = null;
      activePlaylistItems = [];
      syncPlaylistUrl('');
      renderSidebarPlaylists();
      render();
    });
  }
  if (newPlaylistBtn) {
    newPlaylistBtn.addEventListener('click', () => createPlaylistPrompt([]));
  }
  if (plCloseBtn) {
    plCloseBtn.addEventListener('click', () => {
      activePlaylistId = '';
      activePlaylist = null;
      activePlaylistItems = [];
      syncPlaylistUrl('');
      renderSidebarPlaylists();
      render();
    });
  }
  if (plRenameBtn) {
    plRenameBtn.addEventListener('click', async () => {
      if (!activePlaylist) return;
      const next = prompt('Nouveau nom de la playlist :', activePlaylist.name);
      if (!next || !next.trim() || next.trim() === activePlaylist.name) return;
      const r = await fetch('/api/playlists/' + encodeURIComponent(activePlaylist.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: next.trim() }),
      });
      if (r.ok) {
        await loadPlaylists();
        render();
      }
    });
  }
  if (plShareBtn) plShareBtn.addEventListener('click', openPlShareModal);
  if (plShareClose) plShareClose.addEventListener('click', () => plShareModal.classList.add('hidden'));
  if (plShareModal) {
    plShareModal.addEventListener('click', (e) => {
      if (e.target === plShareModal) plShareModal.classList.add('hidden');
    });
  }
  if (plShareSave) {
    plShareSave.addEventListener('click', async () => {
      if (!activePlaylist) return;
      const checked = Array.from(plShareList.querySelectorAll('input[type="checkbox"]:checked')).map((i) => i.value);
      const r = await fetch('/api/playlists/' + encodeURIComponent(activePlaylist.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sharedWith: checked }),
      });
      if (r.ok) {
        plShareModal.classList.add('hidden');
        toast('Partage mis à jour');
        await loadPlaylists();
        render();
      }
    });
  }
  if (plDeleteBtn) {
    plDeleteBtn.addEventListener('click', async () => {
      if (!activePlaylist) return;
      const isOwner = activePlaylist.isOwner !== false;
      const msg = isOwner
        ? `Supprimer la playlist « ${activePlaylist.name} » ? (Les médias sont conservés.)`
        : `Retirer la playlist partagée « ${activePlaylist.name} » ?`;
      if (!confirm(msg)) return;
      const r = await fetch('/api/playlists/' + encodeURIComponent(activePlaylist.id), { method: 'DELETE' });
      if (r.ok) {
        activePlaylistId = '';
        activePlaylist = null;
        activePlaylistItems = [];
        syncPlaylistUrl('');
        await loadPlaylists();
        render();
      }
    });
  }
  if (plPlayBtn) {
    plPlayBtn.addEventListener('click', () => {
      if (!activePlaylistItems.length) return;
      const first = activePlaylistItems[0];
      const t = mediaTypeOf(first);
      if (t === 'video') location.href = `/watch/${first.id}?playlist=${encodeURIComponent(activePlaylist.id)}`;
      else if (t === 'audio') playAudioTrack(first, activePlaylistItems);
      else openLightbox(first, activePlaylistItems);
    });
  }
  if (plShuffleBtn) {
    plShuffleBtn.addEventListener('click', () => {
      if (!activePlaylistItems.length) return;
      const rnd = activePlaylistItems[Math.floor(Math.random() * activePlaylistItems.length)];
      const t = mediaTypeOf(rnd);
      if (t === 'video') location.href = `/watch/${rnd.id}?playlist=${encodeURIComponent(activePlaylist.id)}`;
      else if (t === 'audio') {
        audioShuffle = true;
        playAudioTrack(rnd, activePlaylistItems);
      } else openLightbox(rnd, activePlaylistItems);
    });
  }

  // Modal playlist events
  if (plModalClose) plModalClose.addEventListener('click', closePlaylistModal);
  if (plModal) {
    plModal.addEventListener('click', (e) => {
      if (e.target === plModal) closePlaylistModal();
    });
  }
  if (plModalForm) {
    plModalForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nm = (plModalNewName.value || '').trim();
      if (!nm) return;
      const r = await fetch('/api/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: nm, items: plModalTargetIds }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(d.error || 'Échec création playlist', true);
        return;
      }
      plModalNewName.value = '';
      toast(`Ajouté à la nouvelle playlist « ${d.playlist.name} »`);
      await loadPlaylists();
      renderPlaylistModalList();
    });
  }

  // Multi-file upload (vidéos, musiques, photos)
  const SUPPORTED_EXT_RE = /\.(mp4|mkv|webm|mov|m4v|avi|ts|flv|mp3|m4a|ogg|opus|wav|flac|jpg|jpeg|png|webp|gif)$/i;

  function isSupportedUploadFile(file) {
    if (!file) return false;
    if (SUPPORTED_EXT_RE.test(file.name || '')) return true;
    const t = String(file.type || '');
    return t.startsWith('video/') || t.startsWith('audio/') || t.startsWith('image/');
  }

  function uploadSingleFile(file, labelPrefix) {
    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/tube/upload');
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name || 'media.mp4'));
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && importBtn) {
          const pct = Math.round((ev.loaded / ev.total) * 100);
          importBtn.textContent = pct >= 100 ? `${labelPrefix} Traitement…` : `${labelPrefix} ${pct}%…`;
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve({ ok: true });
        } else {
          let msg = 'Échec de l’import.';
          try {
            const j = JSON.parse(xhr.responseText);
            if (j && j.error) msg = j.error;
          } catch {}
          resolve({ ok: false, error: `${file.name} : ${msg}` });
        }
      };
      xhr.onerror = () => resolve({ ok: false, error: `${file.name} : erreur réseau` });
      xhr.send(file);
    });
  }

  async function uploadFiles(fileList) {
    const files = Array.from(fileList || []).filter(isSupportedUploadFile);
    if (!files.length || !importBtn) return;
    importBtn.disabled = true;
    const errors = [];
    for (let i = 0; i < files.length; i++) {
      const prefix = files.length > 1 ? `Import ${i + 1}/${files.length}` : 'Import';
      importBtn.textContent = `${prefix} 0%…`;
      const res = await uploadSingleFile(files[i], prefix);
      if (!res.ok) errors.push(res.error);
    }
    importBtn.disabled = false;
    importBtn.textContent = '⬆ Importer';
    if (importFile) importFile.value = '';
    if (errors.length) alert(errors.join('\n'));
    else toast(`${files.length} fichier${files.length > 1 ? 's' : ''} importé${files.length > 1 ? 's' : ''} et classé${files.length > 1 ? 's' : ''}`);
    await load();
  }

  if (importBtn && importFile) {
    importBtn.addEventListener('click', () => importFile.click());
    importFile.addEventListener('change', () => {
      if (importFile.files && importFile.files.length) uploadFiles(importFile.files);
    });
  }

  if (selectBtn) selectBtn.addEventListener('click', () => setSelectMode(!selectMode));
  if (selectCancelBtn) selectCancelBtn.addEventListener('click', () => setSelectMode(false));
  if (selectAllBtn) {
    selectAllBtn.addEventListener('click', () => {
      const allSelected = currentList.length > 0 && currentList.every((v) => selectedIds.has(v.id));
      if (allSelected) currentList.forEach((v) => selectedIds.delete(v.id));
      else currentList.forEach((v) => selectedIds.add(v.id));
      updateSelectBar();
      render();
    });
  }
  if (bulkPlaylistBtn) {
    bulkPlaylistBtn.addEventListener('click', () => {
      if (selectedIds.size) openPlaylistModal([...selectedIds]);
    });
  }
  if (bulkTagBtn) {
    bulkTagBtn.addEventListener('click', async () => {
      if (!selectedIds.size) return;
      const raw = prompt('Tag à ajouter aux ' + selectedIds.size + ' élément(s) sélectionné(s) :');
      if (!raw || !raw.trim()) return;
      const r = await fetch('/api/tube/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'tag', ids: [...selectedIds], tag: raw.trim() }),
      });
      if (r.ok) {
        setSelectMode(false);
        load();
      }
    });
  }
  if (bulkShareBtn) {
    bulkShareBtn.addEventListener('click', () => {
      if (!selectedIds.size || !window.DownLLProfiles) return;
      window.DownLLProfiles.openShareModal([...selectedIds], [], () => {
        setSelectMode(false);
        load();
      });
    });
  }
  if (bulkDeleteBtn) {
    bulkDeleteBtn.addEventListener('click', async () => {
      if (!selectedIds.size) return;
      if (!confirm(`Supprimer / retirer ${selectedIds.size} élément(s) sélectionné(s) ?`)) return;
      const r = await fetch('/api/tube/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', ids: [...selectedIds] }),
      });
      if (r.ok) {
        setSelectMode(false);
        load();
      }
    });
  }

  if (mainEl) {
    mainEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      mainEl.classList.add('yt-drop-active');
    });
    mainEl.addEventListener('dragleave', (e) => {
      if (!mainEl.contains(e.relatedTarget)) mainEl.classList.remove('yt-drop-active');
    });
    mainEl.addEventListener('drop', (e) => {
      e.preventDefault();
      mainEl.classList.remove('yt-drop-active');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        uploadFiles(e.dataTransfer.files);
      }
    });
  }

  chips.forEach((c) => c.addEventListener('click', () => {
    chips.forEach((x) => x.classList.remove('active'));
    c.classList.add('active');
    filter = c.dataset.filter || 'all';
    activeTag = '';
    renderTagChips();
    render();
  }));

  function closeSidebar() {
    document.body.classList.remove('sidebar-open');
    sidebarBg.classList.add('hidden');
  }
  menuBtn.addEventListener('click', () => {
    if (window.innerWidth <= 800) {
      const open = document.body.classList.toggle('sidebar-open');
      sidebarBg.classList.toggle('hidden', !open);
    } else {
      document.body.classList.toggle('sidebar-collapsed');
    }
  });
  sidebarBg.addEventListener('click', closeSidebar);
  if (searchToggle) {
    searchToggle.addEventListener('click', () => {
      document.body.classList.add('search-open');
      search.focus();
    });
  }
  if (searchBack) {
    searchBack.addEventListener('click', () => {
      document.body.classList.remove('search-open');
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeSidebar();
      closePlaylistModal();
      closeLightbox();
      if (plShareModal) plShareModal.classList.add('hidden');
      document.body.classList.remove('search-open');
    } else if (lb && !lb.classList.contains('hidden')) {
      if (e.key === 'ArrowLeft') stepLightbox(-1);
      else if (e.key === 'ArrowRight') stepLightbox(1);
    }
  });

  fetch('/api/health')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d && d.auth && logoutBtn) logoutBtn.classList.remove('hidden');
      if (d && bnavDlBadge && d.active > 0) {
        bnavDlBadge.textContent = String(d.active);
        bnavDlBadge.classList.remove('hidden');
      }
    })
    .catch(() => {});

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try { await fetch('/api/logout', { method: 'POST' }); } catch {}
      location.reload();
    });
  }

  document.addEventListener('downll:profile', () => {
    activePlaylistId = '';
    activePlaylist = null;
    activePlaylistItems = [];
    syncPlaylistUrl('');
    setSelectMode(false);
    load();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) load();
  });
  load();
})();
