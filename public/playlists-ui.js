/* DownLL — « Playlists & Dossiers » : panneau du menu ☰ (dossiers, épingles,
   grille ou liste), formulaire de création, ordre et couverture. */
'use strict';

(function () {
  const icon = (n) => window.DownLLUI.icon(n);
  const KINDS = [['video', 'Vidéo'], ['audio', 'Musique'], ['photo', 'Photo'], ['mixed', 'Mixte']];
  const MAX_ROWS = 300;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (tag === 'button') n.type = 'button';
    if (text != null) n.textContent = text;
    return n;
  }
  function pref(key, fallback) {
    try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
  }
  function savePref(key, value) {
    try { localStorage.setItem(key, value); } catch {}
  }
  const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
  const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  async function api(method, url, body) {
    const r = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Une erreur est survenue.');
    return d;
  }

  // Fenêtre (panneau du bas sur téléphone), retirée de la page à la fermeture.
  const opened = [];
  function dialog(title, onSubmit) {
    const back = document.activeElement;
    const bg = el('div', 'yt-modal-bg');
    const form = el('form', 'yt-modal yt-modal-lg pl-dialog');
    form.setAttribute('role', 'dialog');
    form.setAttribute('aria-modal', 'true');
    form.setAttribute('aria-label', title);
    const head = el('div', 'yt-modal-head');
    const x = el('button', 'yt-icon-btn');
    x.innerHTML = icon('close');
    x.setAttribute('aria-label', 'Fermer');
    head.append(el('h3', 'yt-modal-title', title), x);
    const body = el('div', 'pl-dialog-body');
    const actions = el('div', 'yt-modal-actions');
    const cancel = el('button', 'yt-btn', 'Annuler');
    const ok = el('button', 'yt-btn yt-btn-primary', 'Enregistrer');
    ok.type = 'submit';
    actions.append(cancel, ok);
    form.append(head, body, actions);
    bg.appendChild(form);
    const dlg = {
      body, ok, actions, form,
      close() {
        const i = opened.indexOf(dlg);
        if (i < 0) return;
        opened.splice(i, 1);
        bg.remove();
        if (back && back.isConnected) back.focus({ preventScroll: true });
      },
    };
    x.addEventListener('click', dlg.close);
    cancel.addEventListener('click', dlg.close);
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) dlg.close(); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (ok.disabled) return;
      ok.disabled = true;
      try { if ((await onSubmit()) !== false) dlg.close(); }
      finally { ok.disabled = false; }
    });
    opened.push(dlg);
    document.body.appendChild(bg);
    return dlg;
  }
  // En phase de capture : Échap ferme la fenêtre du dessus, sans fermer aussi le menu ☰.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !opened.length) return;
    e.stopPropagation();
    opened[opened.length - 1].close();
  }, true);

  function field(label, control) {
    const w = el('label', 'pl-field');
    w.append(el('span', '', label), control);
    return w;
  }
  function textInput(value, placeholder) {
    const i = el('input', 'yt-modal-input');
    i.type = 'text';
    i.maxLength = 60;
    i.value = value || '';
    i.placeholder = placeholder || '';
    i.autocomplete = 'off';
    return i;
  }

  function create(ctx) {
    const $ = (id) => document.getElementById(id);
    const list = $('plBrowse');
    const search = $('plSearch');
    const sortEl = $('plSort');
    const viewBtn = $('plViewBtn');
    const crumb = $('plCrumb');
    let folderId = null;
    let view = pref('downll-pl-view', 'grid') === 'list' ? 'list' : 'grid';
    sortEl.value = pref('downll-pl-sort', 'recent');
    if (!sortEl.value) sortEl.value = 'recent';

    const kindLabel = (p) => (KINDS.find((k) => k[0] === ctx.kindOf(p)) || KINDS[3])[1];
    const kindIcon = (k) => ({ audio: 'music', photo: 'photo', video: 'video' }[k] || 'list');
    const count = (p) => (p.itemCount != null ? p.itemCount : (p.items || []).length);
    const inFolder = (id) => ctx.playlists().filter((p) => p.folderId === id);
    const folder = (id) => ctx.folders().find((f) => f.id === id) || null;

    async function run(fn, done) {
      try {
        const out = await fn();
        await ctx.refresh();
        if (done) ctx.toast(done);
        return out === undefined ? true : out;
      } catch (e) {
        ctx.toast(e.message, true);
        return false;
      }
    }
    const patch = (p, body) => api('PATCH', '/api/playlists/' + encodeURIComponent(p.id), body);
    const place = (p, body) => api('PUT', `/api/playlists/${encodeURIComponent(p.id)}/place`, body);

    // --- Panneau du menu ☰ ----------------------------------------------------
    function sorted(items) {
      const by = {
        name: (a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }),
        count: (a, b) => count(b) - count(a),
        kind: (a, b) => kindLabel(a).localeCompare(kindLabel(b), 'fr') || a.name.localeCompare(b.name, 'fr'),
        recent: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
      }[sortEl.value];
      return [...items].sort(by);
    }

    function cover(urls, fallback) {
      const c = el('span', 'pl-cover' + (urls.length > 1 ? ' is-mosaic' : ''));
      if (!urls.length) c.innerHTML = icon(fallback);
      for (const u of urls) {
        const img = el('img');
        img.src = u;
        img.alt = '';
        img.loading = 'lazy';
        c.appendChild(img);
      }
      return c;
    }

    function tile({ cls, coverEl, name, meta, onOpen, onMore, badge, current }) {
      const w = el('div', 'pl-tile ' + (cls || ''));
      const open = el('button', 'pl-open');
      if (current) open.setAttribute('aria-current', 'true');
      open.title = name;
      if (badge) coverEl.insertAdjacentHTML('beforeend', `<span class="pl-badge">${icon(badge)}</span>`);
      const txt = el('span', 'pl-text');
      txt.append(el('span', 'pl-name', name), el('span', 'pl-meta', meta));
      open.append(coverEl, txt);
      open.addEventListener('click', onOpen);
      const more = el('button', 'pl-more');
      more.innerHTML = icon('more');
      more.setAttribute('aria-label', `Actions pour ${name}`);
      more.addEventListener('click', onMore);
      w.append(open, more);
      return w;
    }

    function playlistTile(p) {
      const k = ctx.kindOf(p);
      return tile({
        cls: p.id === ctx.activeId() ? 'active' : '',
        current: p.id === ctx.activeId(),
        coverEl: cover(p.coverUrl ? [p.coverUrl] : [], kindIcon(k)),
        badge: p.pinned ? 'pin' : p.isOwner === false ? 'users' : '',
        name: p.name,
        meta: `${kindLabel(p)} · ${count(p)}`,
        onOpen: () => ctx.open(p.id),
        onMore: () => openMenu(p),
      });
    }

    function folderTile(f) {
      const inside = inFolder(f.id);
      const urls = inside.map((p) => p.coverUrl).filter(Boolean).slice(0, 4);
      return tile({
        coverEl: cover(urls, 'folder'),
        badge: urls.length ? 'folder' : '',
        name: f.name,
        meta: plural(inside.length, 'playlist'),
        onOpen: () => { folderId = f.id; render(); list.scrollIntoView({ block: 'nearest' }); },
        onMore: () => openFolderMenu(f),
      });
    }

    function section(tiles) {
      if (!tiles.length) return;
      const g = el('div', 'pl-items is-' + view);
      g.append(...tiles);
      list.appendChild(g);
    }

    function empty(text, label, action) {
      const e = el('div', 'pl-empty');
      e.appendChild(el('p', '', text));
      if (label) {
        const b = el('button', 'yt-btn');
        window.DownLLUI.label(b, 'plus', label);
        b.addEventListener('click', action);
        e.appendChild(b);
      }
      list.appendChild(e);
    }

    function render() {
      if (folderId && !folder(folderId)) folderId = null;
      const q = fold(search.value.trim());
      const cur = q ? null : folder(folderId);
      viewBtn.innerHTML = icon(view === 'grid' ? 'list' : 'grid');
      const vl = view === 'grid' ? 'Afficher en liste' : 'Afficher en grille';
      viewBtn.title = vl;
      viewBtn.setAttribute('aria-label', vl);
      crumb.classList.toggle('hidden', !cur);
      if (cur) crumb.querySelector('.pl-crumb-name').textContent = cur.name;
      list.textContent = '';
      const all = ctx.playlists();
      const folders = [...ctx.folders()].sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));

      if (q) {
        const f = folders.filter((x) => fold(x.name).includes(q));
        const p = sorted(all.filter((x) => fold(x.name).includes(q)));
        section([...f.map(folderTile), ...p.map(playlistTile)]);
        if (!f.length && !p.length) empty('Aucun résultat.');
        return;
      }
      if (cur) {
        const items = sorted(inFolder(cur.id)).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
        section(items.map(playlistTile));
        if (!items.length) empty('Ce dossier est vide.', 'Ranger des playlists', () => openFolderContents(cur));
        return;
      }
      if (!all.length && !folders.length) {
        empty('Regroupe tes vidéos, musiques et photos.', 'Créer une playlist', () => openForm());
        return;
      }
      const pinned = sorted(all.filter((p) => p.pinned));
      const rest = sorted(all.filter((p) => !p.pinned && !p.folderId));
      // Une seule suite, sans titres : épinglées, dossiers, puis le reste.
      section([...pinned.map(playlistTile), ...folders.map(folderTile), ...rest.map(playlistTile)]);
    }

    // --- Menus ⋮ --------------------------------------------------------------
    function openMenu(p) {
      const own = p.isOwner !== false;
      const items = [];
      if (count(p)) items.push(['play', ctx.kindOf(p) === 'photo' ? 'Lancer le diaporama' : 'Tout lire', '', () => ctx.play(p)]);
      items.push(['pin', p.pinned ? 'Désépingler' : 'Épingler en haut', '', () =>
        run(() => place(p, { pinned: !p.pinned }), p.pinned ? 'Désépinglée' : 'Épinglée en haut')]);
      items.push(['folder', 'Ranger dans un dossier', folder(p.folderId) ? `Actuellement : ${folder(p.folderId).name}` : '', () => openMove(p)]);
      if (own) {
        items.push(['edit', 'Modifier', 'Nom, type et description', () => openForm({ playlist: p })]);
        if (count(p)) items.push(['photo', 'Choisir la couverture', '', () => openCover(p)]);
        if (count(p) > 1) items.push(['grip', 'Changer l’ordre', 'Fais glisser les médias', () => openReorder(p)]);
        items.push(['users', 'Partager à un profil', '', () => ctx.share(p)]);
      }
      items.push(['trash', own ? 'Supprimer' : 'Retirer de ma liste', own ? 'Les médias sont conservés' : '', () => ctx.remove(p), true]);
      ctx.sheet(p.name, items);
    }

    function openFolderMenu(f) {
      ctx.sheet(f.name, [
        ['list', 'Ranger des playlists', 'Choisis ce que contient le dossier', () => openFolderContents(f)],
        ['plus', 'Nouvelle playlist ici', '', () => openForm({ folderId: f.id })],
        ['edit', 'Renommer', '', () => openFolderForm(f)],
        ['trash', 'Supprimer le dossier', 'Les playlists sont conservées', async () => {
          if (!confirm(`Supprimer le dossier « ${f.name} » ? Ses playlists sont conservées.`)) return;
          await run(() => api('DELETE', '/api/playlist-folders/' + encodeURIComponent(f.id)), 'Dossier supprimé');
        }, true],
      ]);
    }

    function openMove(p) {
      const move = (id, name) => run(() => place(p, { folderId: id }), id ? `Rangée dans « ${name} »` : 'Sortie du dossier');
      const items = ctx.folders().filter((f) => f.id !== p.folderId)
        .map((f) => ['folder', f.name, plural(inFolder(f.id).length, 'playlist'), () => move(f.id, f.name)]);
      if (p.folderId) items.unshift(['close', 'Sortir du dossier', '', () => move(null)]);
      items.push(['plus', 'Nouveau dossier', '', () => openFolderForm(null, (f) => move(f.id, f.name))]);
      ctx.sheet(`Ranger « ${p.name} »`, items);
    }

    function openCreateMenu() {
      ctx.sheet('Créer', [
        ['playlist', 'Playlist', 'Vidéos, musiques ou mélange', () => openForm({ folderId })],
        ['photo', 'Album photo', '', () => openForm({ kind: 'photo', folderId })],
        ['folder', 'Dossier', 'Pour ranger des playlists et des albums', () => openFolderForm()],
      ]);
    }

    // --- Fenêtres ---------------------------------------------------------------
    function openFolderForm(f, then) {
      const name = textInput(f && f.name, 'Vacances, Musique du soir…');
      const d = dialog(f ? 'Renommer le dossier' : 'Nouveau dossier', async () => {
        const nm = name.value.trim();
        if (!nm) { name.focus(); return false; }
        const out = await run(
          () => (f ? api('PATCH', '/api/playlist-folders/' + encodeURIComponent(f.id), { name: nm }) : api('POST', '/api/playlist-folders', { name: nm })),
          then ? '' : f ? 'Dossier renommé' : 'Dossier créé'
        );
        if (!out) return false;
        if (then) await then(out.folder);
        else if (!f) { search.value = ''; folderId = out.folder.id; render(); }
      });
      if (!f) d.ok.textContent = 'Créer';
      d.body.appendChild(field('Nom du dossier', name));
      name.focus();
    }

    function openFolderContents(f) {
      const all = [...ctx.playlists()].sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
      const chosen = new Set(inFolder(f.id).map((p) => p.id));
      const before = new Set(chosen);
      const d = dialog(`Ranger dans « ${f.name} »`, () => run(async () => {
        for (const p of all) {
          if (chosen.has(p.id) !== before.has(p.id)) await place(p, { folderId: chosen.has(p.id) ? f.id : null });
        }
      }, 'Dossier mis à jour'));
      const box = el('div', 'pl-rows');
      for (const p of all) {
        const other = p.folderId && p.folderId !== f.id && folder(p.folderId);
        box.appendChild(checkRow(p.coverUrl, kindIcon(ctx.kindOf(p)), p.name,
          `${kindLabel(p)} · ${count(p)}${other ? ` · dans « ${other.name} »` : ''}`, chosen.has(p.id),
          (on) => { if (on) chosen.add(p.id); else chosen.delete(p.id); }));
      }
      if (!all.length) box.appendChild(el('p', 'pl-note', 'Tu n’as pas encore de playlist.'));
      d.body.appendChild(box);
    }

    function checkRow(img, fallback, name, meta, checked, onChange) {
      const row = el('label', 'yt-picker-row');
      const chk = el('input');
      chk.type = 'checkbox';
      chk.checked = checked;
      chk.addEventListener('change', () => onChange(chk.checked));
      row.append(chk, thumb(img, fallback), info(name, meta));
      return row;
    }
    function thumb(img, fallback) {
      const t = el('span', 'yt-picker-thumb');
      if (img) {
        const i = el('img');
        i.src = img;
        i.alt = '';
        i.loading = 'lazy';
        i.draggable = false;
        t.appendChild(i);
      } else t.innerHTML = icon(fallback);
      return t;
    }
    function info(name, meta) {
      const w = el('span', 'yt-pl-row-info');
      w.append(el('span', 'yt-pl-row-name', name), el('span', 'yt-pl-row-meta', meta));
      return w;
    }
    const mediaThumb = (v) => (v.thumb && !v.vaultLocked ? v.thumb : null);

    // Création, ou modification quand `playlist` est donné.
    function openForm({ playlist = null, kind = null, items = [], folderId: inId = null } = {}) {
      const chosen = new Set(items);
      let k = playlist ? ctx.kindOf(playlist) : kind || (items.length ? ctx.inferKind(items) : ctx.defaultKind());
      const name = textInput(playlist && playlist.name, 'Donne-lui un nom');
      const desc = textInput(playlist && playlist.description, 'Facultatif');
      desc.maxLength = 300;
      const where = el('select', 'yt-modal-input');
      where.append(new Option('Aucun dossier', ''), ...ctx.folders().map((f) => new Option(f.name, f.id)));
      where.value = (playlist ? playlist.folderId : inId) || '';

      const d = dialog(playlist ? 'Modifier la playlist' : 'Nouvelle playlist', async () => {
        const nm = name.value.trim();
        if (!nm) { name.focus(); ctx.toast('Donne un nom à la playlist.', true); return false; }
        if (playlist) {
          return !!(await run(async () => {
            await patch(playlist, { name: nm, description: desc.value, kind: k });
            if ((playlist.folderId || '') !== where.value) await place(playlist, { folderId: where.value || null });
          }, 'Playlist modifiée'));
        }
        const ids = [...chosen];
        // Un média d'un autre type a été ajouté : la playlist devient mixte.
        const real = ids.length && ctx.inferKind(ids) !== k ? 'mixed' : k;
        const out = await run(() => api('POST', '/api/playlists', {
          name: nm, description: desc.value, kind: real, items: ids, folderId: where.value || null,
        }), `« ${nm} » créée`);
        if (!out) return false;
        ctx.open(out.playlist.id);
      });

      const seg = el('div', 'pl-seg');
      seg.setAttribute('role', 'group');
      seg.setAttribute('aria-label', 'Type');
      const segBtns = KINDS.map(([id, label]) => {
        const b = el('button');
        window.DownLLUI.label(b, kindIcon(id), label);
        b.addEventListener('click', () => { k = id; paint(); });
        seg.appendChild(b);
        return [id, b];
      });
      d.body.append(field('Nom', name), seg);
      const extra = el('div', 'pl-two');
      extra.append(field('Dossier', where), field('Description', desc));
      d.body.appendChild(extra);

      const q = el('input', 'yt-modal-input');
      q.type = 'search';
      q.placeholder = 'Chercher un média à ajouter…';
      q.setAttribute('aria-label', 'Chercher un média à ajouter');
      const rows = el('div', 'pl-rows');
      const okLabel = () => {
        d.ok.textContent = playlist ? 'Enregistrer' : chosen.size ? `Créer avec ${plural(chosen.size, 'média')}` : 'Créer';
      };
      function paint() {
        for (const [id, b] of segBtns) b.setAttribute('aria-pressed', String(id === k));
        okLabel();
        if (playlist) return;
        const s = fold(q.value.trim());
        const found = ctx.videos().filter((v) =>
          (k === 'mixed' || ctx.mediaTypeOf(v) === k) && (!s || fold(v.title).includes(s) || fold(v.folder).includes(s)));
        rows.textContent = '';
        for (const v of found.slice(0, MAX_ROWS)) {
          rows.appendChild(checkRow(mediaThumb(v), kindIcon(ctx.mediaTypeOf(v)), v.title,
            [v.folder || v.category, ctx.fmtSize(v.size)].filter(Boolean).join(' · '), chosen.has(v.id),
            (on) => { if (on) chosen.add(v.id); else chosen.delete(v.id); okLabel(); }));
        }
        if (!found.length) rows.appendChild(el('p', 'pl-note', 'Aucun média de ce type.'));
        else if (found.length > MAX_ROWS) rows.appendChild(el('p', 'pl-note', `${found.length - MAX_ROWS} autres : précise ta recherche.`));
      }
      if (!playlist) {
        q.addEventListener('input', paint);
        // Entrée dans la recherche ne doit pas créer la playlist.
        q.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
        d.body.append(q, rows);
      }
      paint();
      name.focus();
    }

    async function itemsOf(p) {
      const d = await api('GET', '/api/playlists/' + encodeURIComponent(p.id));
      return d.items || [];
    }

    async function openCover(p) {
      let items;
      try { items = await itemsOf(p); } catch (e) { ctx.toast(e.message, true); return; }
      const withImg = items.filter(mediaThumb);
      if (!withImg.length) { ctx.toast('Aucun média de cette playlist n’a d’image.', true); return; }
      let picked = p.coverId || '';
      const d = dialog('Choisir la couverture', async () => !!(await run(() => patch(p, { coverId: picked || null }), 'Couverture enregistrée')));
      const g = el('div', 'pl-covers');
      const opts = [];
      const add = (id, label, img) => {
        const b = el('button', 'pl-cover-opt');
        b.title = label;
        b.setAttribute('aria-label', label);
        if (img) {
          const i = el('img');
          i.src = img;
          i.alt = '';
          i.loading = 'lazy';
          b.appendChild(i);
        } else b.appendChild(el('span', '', label));
        b.addEventListener('click', () => { picked = id; paint(); });
        opts.push([id, b]);
        g.appendChild(b);
      };
      const paint = () => opts.forEach(([id, b]) => b.setAttribute('aria-pressed', String(id === picked)));
      add('', 'Automatique', null);
      withImg.slice(0, MAX_ROWS).forEach((v) => add(v.id, v.title, mediaThumb(v)));
      paint();
      d.body.appendChild(g);
    }

    async function openReorder(p) {
      let items;
      try { items = await itemsOf(p); } catch (e) { ctx.toast(e.message, true); return; }
      const box = el('div', 'pl-rows pl-reorder');
      const d = dialog('Changer l’ordre', async () => !!(await run(
        () => patch(p, { items: [...box.children].map((r) => r.dataset.id) }), 'Ordre enregistré')));
      const note = el('p', 'pl-note', 'Fais glisser la poignée. Au clavier : flèches haut et bas.');
      for (const v of items) {
        const row = el('div', 'yt-picker-row');
        row.dataset.id = v.id;
        const grip = el('button', 'pl-grip');
        grip.innerHTML = icon('grip');
        grip.setAttribute('aria-label', `Déplacer ${v.title}`);
        row.append(thumb(mediaThumb(v), kindIcon(ctx.mediaTypeOf(v))), info(v.title, ''), grip);
        grip.addEventListener('keydown', (e) => {
          const up = e.key === 'ArrowUp';
          if (!up && e.key !== 'ArrowDown') return;
          e.preventDefault();
          const other = up ? row.previousElementSibling : row.nextElementSibling;
          if (!other) return;
          if (up) other.before(row); else other.after(row);
          grip.focus();
          row.scrollIntoView({ block: 'nearest' });
        });
        grip.addEventListener('pointerdown', (e) => startDrag(e, row, box));
        box.appendChild(row);
      }
      d.body.append(note, box);
    }

    // Glisser au doigt ou à la souris ; la liste défile seule près des bords.
    function startDrag(e, row, box) {
      if (e.button !== 0) return;
      e.preventDefault();
      const id = e.pointerId;
      let y = e.clientY;
      const grab = y - row.getBoundingClientRect().top;
      let raf = 0;
      row.classList.add('is-drag');
      const step = () => {
        const b = box.getBoundingClientRect();
        const edge = 48;
        if (y < b.top + edge) box.scrollTop -= Math.min(14, (b.top + edge - y) / 3);
        else if (y > b.bottom - edge) box.scrollTop += Math.min(14, (y - b.bottom + edge) / 3);
        row.style.transform = '';
        const mid = y - grab + row.offsetHeight / 2;
        for (let o = row.previousElementSibling; o; o = row.previousElementSibling) {
          const r = o.getBoundingClientRect();
          if (mid >= r.top + r.height / 2) break;
          o.before(row);
        }
        for (let o = row.nextElementSibling; o; o = row.nextElementSibling) {
          const r = o.getBoundingClientRect();
          if (mid <= r.top + r.height / 2) break;
          o.after(row);
        }
        row.style.transform = `translateY(${y - grab - row.getBoundingClientRect().top}px)`;
        raf = requestAnimationFrame(step);
      };
      const move = (ev) => { if (ev.pointerId === id) y = ev.clientY; };
      const end = (ev) => {
        if (ev.pointerId !== id) return;
        cancelAnimationFrame(raf);
        row.classList.remove('is-drag');
        row.style.transform = '';
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
      raf = requestAnimationFrame(step);
    }

    search.addEventListener('input', render);
    sortEl.addEventListener('change', () => { savePref('downll-pl-sort', sortEl.value); render(); });
    viewBtn.addEventListener('click', () => {
      view = view === 'grid' ? 'list' : 'grid';
      savePref('downll-pl-view', view);
      render();
    });
    crumb.querySelector('.pl-crumb-back').addEventListener('click', () => { folderId = null; render(); });
    crumb.querySelector('.pl-more').addEventListener('click', () => { const f = folder(folderId); if (f) openFolderMenu(f); });
    $('ytNewPlaylistBtn').addEventListener('click', openCreateMenu);

    return { render, openForm, openReorder, openCover };
  }

  window.DownLLPlaylists = { create };
})();
