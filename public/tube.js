/* DownLL Tube — page d'accueil façon YouTube (grille, recherche, sidebar). */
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
  const logoutBtn = document.getElementById('ytLogout');
  const sortEl = document.getElementById('ytSort');
  const usageEl = document.getElementById('ytUsage');
  const importBtn = document.getElementById('ytImportBtn');
  const importFile = document.getElementById('ytImportFile');
  const selectBtn = document.getElementById('ytSelectBtn');
  const selectBar = document.getElementById('ytSelectBar');
  const selectCount = document.getElementById('ytSelectCount');
  const selectAllBtn = document.getElementById('ytSelectAll');
  const bulkTagBtn = document.getElementById('ytBulkTag');
  const bulkShareBtn = document.getElementById('ytBulkShare');
  const bulkDeleteBtn = document.getElementById('ytBulkDelete');
  const selectCancelBtn = document.getElementById('ytSelectCancel');
  const tagChipsEl = document.getElementById('ytTagChips');
  const chips = Array.from(document.querySelectorAll('.yt-chip'));

  let allVideos = [];
  let currentList = [];
  let filter = 'all';
  let activeTag = '';
  let sortMode = 'newest';
  let selectMode = false;
  const selectedIds = new Set();
  let suppressNextClick = false;

  function updateSelectBar() {
    if (!selectBar) return;
    selectBar.classList.toggle('hidden', !selectMode);
    if (selectCount) {
      selectCount.textContent = selectedIds.size + ' sélectionnée' + (selectedIds.size > 1 ? 's' : '');
    }
    const emptySel = selectedIds.size === 0;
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

  function fmtSize(bytes) {
    if (!bytes || bytes <= 0) return '';
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' Ko';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '') + ' Mo';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2).replace(/\.00$/, '') + ' Go';
  }

  function fmtDate(ts) {
    if (!ts) return '';
    const days = Math.floor((Date.now() - ts) / 86400000);
    if (days <= 0) return "ajoutée aujourd'hui";
    if (days === 1) return 'ajoutée hier';
    if (days < 31) return `ajoutée il y a ${days} jours`;
    if (days < 365) return `ajoutée il y a ${Math.floor(days / 30)} mois`;
    return 'ajoutée le ' + new Date(ts).toLocaleDateString('fr-FR');
  }

  function fmtDuration(sec) {
    if (!sec || sec <= 0) return null;
    const s = Math.floor(sec % 60);
    const m = Math.floor((sec / 60) % 60);
    const h = Math.floor(sec / 3600);
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  function makeCard(v) {
    const isOwner = v.isOwner !== false;
    const a = document.createElement('a');
    a.className = 'yt-card' + (selectedIds.has(v.id) ? ' selected' : '');
    const baseHref = v.url || ('/watch/' + v.id);
    a.href = activeTag ? baseHref + '?tag=' + encodeURIComponent(activeTag) : baseHref;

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
      if (suppressNextClick) {
        suppressNextClick = false;
        e.preventDefault();
        return;
      }
      if (!selectMode) return;
      e.preventDefault();
      if (selectedIds.has(v.id)) selectedIds.delete(v.id);
      else selectedIds.add(v.id);
      a.classList.toggle('selected', selectedIds.has(v.id));
      updateSelectBar();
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
      ph.className = 'yt-thumb-placeholder';
      ph.innerHTML = '<svg viewBox="0 0 24 24" width="48" height="48"><path fill="currentColor" d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-11zm6.5 1.6v5.8l5-2.9-5-2.9z"/></svg>';
      wrap.appendChild(ph);
    }

    const dur = fmtDuration(v.duration);
    if (dur) {
      const badge = document.createElement('span');
      badge.className = 'yt-duration';
      badge.textContent = dur;
      wrap.appendChild(badge);
    }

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

    const del = document.createElement('button');
    del.className = 'yt-card-delete';
    del.type = 'button';
    del.title = isOwner ? 'Supprimer' : 'Retirer de ma vidéothèque';
    del.textContent = '\u2715';
    del.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const q = isOwner
        ? 'Supprimer définitivement \u00ab ' + v.title + ' \u00bb ?'
        : 'Retirer \u00ab ' + v.title + ' \u00bb de ta vidéothèque ?';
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

    const row = document.createElement('div');
    row.className = 'yt-card-row';

    const avatar = document.createElement('div');
    avatar.className = 'yt-avatar';
    avatar.textContent = (v.title || '?').trim().charAt(0).toUpperCase();

    const info = document.createElement('div');
    info.className = 'yt-card-info';

    const title = document.createElement('h3');
    title.className = 'yt-card-title';
    title.textContent = v.title;

    const meta = document.createElement('div');
    meta.className = 'yt-card-meta';
    meta.textContent = [fmtDate(v.addedAt), fmtSize(v.size)].filter(Boolean).join(' · ');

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

  function render() {
    const q = (search.value || '').trim().toLowerCase();
    let list = allVideos;
    if (q) list = list.filter((v) => (v.title || '').toLowerCase().includes(q));
    if (activeTag) {
      const target = activeTag.toLowerCase();
      list = list.filter((v) => (v.tags || []).some((t) => String(t).toLowerCase() === target));
    } else if (filter === 'recent') {
      const weekAgo = Date.now() - 7 * 86400000;
      list = list.filter((v) => v.addedAt && v.addedAt >= weekAgo);
    } else if (filter === 'favorites') {
      list = list.filter((v) => v.favorite);
    } else if (filter === 'shared') {
      list = list.filter((v) => v.isOwner === false);
    }
    list = [...list].sort((a, b) => {
      if (sortMode === 'oldest') return (a.addedAt || 0) - (b.addedAt || 0);
      if (sortMode === 'title') return (a.title || '').localeCompare(b.title || '', 'fr');
      if (sortMode === 'duration') return (b.duration || 0) - (a.duration || 0);
      return (b.addedAt || 0) - (a.addedAt || 0);
    });
    currentList = list;

    grid.innerHTML = '';
    if (!list.length) {
      empty.classList.remove('hidden');
      empty.querySelector('.yt-empty-title').textContent = q
        ? 'Aucun résultat pour « ' + q + ' »'
        : filter === 'recent'
          ? 'Aucune vidéo ajoutée ces 7 derniers jours'
          : filter === 'favorites'
            ? 'Aucun favori pour l\u2019instant'
            : filter === 'shared'
              ? 'Aucune vidéo partagée avec ce profil'
              : 'Aucune vidéo pour l\u2019instant';
      return;
    }
    empty.classList.add('hidden');
    for (const v of list) grid.appendChild(makeCard(v));
  }

  async function load() {
    try {
      const r = await fetch('/api/tube/videos');
      if (r.status === 401) { location.reload(); return; }
      if (r.status === 403) {
        allVideos = [];
        currentList = [];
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
          ? `${count} vidéo${count > 1 ? 's' : ''}${used ? ' · ' + used + cap : ''}`
          : '';
      }
      updateSelectBar();
      renderTagChips();
      render();
    } catch {
      /* réseau : on garde l'affichage courant */
    }
  }

  search.addEventListener('input', render);

  if (sortEl) {
    sortEl.addEventListener('change', () => {
      sortMode = sortEl.value || 'newest';
      renderTagChips();
      render();
    });
  }

  function uploadVideoFile(file) {
    if (!file || !importBtn) return;
    importBtn.disabled = true;
    importBtn.textContent = 'Import 0%…';
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/tube/upload');
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name || 'video.mp4'));
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        const pct = Math.round((ev.loaded / ev.total) * 100);
        importBtn.textContent = pct >= 100 ? 'Traitement…' : `Import ${pct}%…`;
      }
    };
    xhr.onload = () => {
      importBtn.disabled = false;
      importBtn.textContent = '⬆ Importer';
      if (importFile) importFile.value = '';
      if (xhr.status >= 200 && xhr.status < 300) {
        load();
      } else {
        let msg = 'Échec de l’import vidéo.';
        try {
          const j = JSON.parse(xhr.responseText);
          if (j && j.error) msg = j.error;
        } catch {}
        alert(msg);
      }
    };
    xhr.onerror = () => {
      importBtn.disabled = false;
      importBtn.textContent = '⬆ Importer';
      if (importFile) importFile.value = '';
      alert('Erreur réseau lors de l’import.');
    };
    xhr.send(file);
  }

  if (importBtn && importFile) {
    importBtn.addEventListener('click', () => importFile.click());
    importFile.addEventListener('change', () => {
      const file = importFile.files && importFile.files[0];
      if (file) uploadVideoFile(file);
    });
  }

  if (selectBtn) {
    selectBtn.addEventListener('click', () => setSelectMode(!selectMode));
  }
  if (selectCancelBtn) {
    selectCancelBtn.addEventListener('click', () => setSelectMode(false));
  }
  if (selectAllBtn) {
    selectAllBtn.addEventListener('click', () => {
      const allSelected = currentList.length > 0 && currentList.every((v) => selectedIds.has(v.id));
      if (allSelected) currentList.forEach((v) => selectedIds.delete(v.id));
      else currentList.forEach((v) => selectedIds.add(v.id));
      updateSelectBar();
      render();
    });
  }
  if (bulkTagBtn) {
    bulkTagBtn.addEventListener('click', async () => {
      if (!selectedIds.size) return;
      const raw = prompt('Tag à ajouter aux ' + selectedIds.size + ' vidéo(s) sélectionnée(s) :');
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
      if (!confirm(`Supprimer / retirer ${selectedIds.size} vidéo(s) sélectionnée(s) ?`)) return;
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
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (
        file &&
        (/\.(mp4|mkv|webm|mov|m4v|avi|ts|flv)$/i.test(file.name) ||
          (file.type && file.type.startsWith('video/')))
      ) {
        uploadVideoFile(file);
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
      document.body.classList.remove('search-open');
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
      try {
        await fetch('/api/logout', { method: 'POST' });
      } catch {
        /* ignore */
      }
      location.reload();
    });
  }

  document.addEventListener('downll:profile', () => {
    setSelectMode(false);
    load();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) load();
  });
  load();
})();
