'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PLAYLIST_FILE = 'playlists.json';
const VALID_KINDS = new Set(['mixed', 'video', 'audio', 'photo']);

function cleanKind(raw) {
  const k = String(raw || '').toLowerCase().trim();
  return VALID_KINDS.has(k) ? k : 'mixed';
}

function cleanName(raw) {
  return String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 60);
}

function cleanDescription(raw) {
  return String(raw || '').trim().slice(0, 300);
}

function uniqueStringArray(arr, max = 5000) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const x of arr) {
    const s = String(x || '').trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

function createPlaylistStore(mediaDir) {
  const filePath = path.join(mediaDir, PLAYLIST_FILE);
  let loaded = false;
  let playlists = [];
  // Rangement personnel : chaque profil a ses dossiers et ses épingles, y compris
  // pour les playlists que d'autres partagent avec lui.
  let folders = []; // { id, name, ownerId, createdAt }
  let places = {}; // { [profileId]: { [playlistId]: { folderId?, pinned? } } }

  function load() {
    if (loaded) return;
    loaded = true;
    try {
      if (!fs.existsSync(filePath)) {
        playlists = [];
        return;
      }
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.playlists) ? raw.playlists : []);
      playlists = list
        .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
        .map((p) => ({
          id: p.id,
          name: cleanName(p.name) || 'Playlist',
          description: cleanDescription(p.description),
          kind: cleanKind(p.kind),
          ownerId: typeof p.ownerId === 'string' && p.ownerId ? p.ownerId : 'default',
          sharedWith: uniqueStringArray(p.sharedWith, 200),
          items: uniqueStringArray(p.items, 5000),
          coverId: typeof p.coverId === 'string' && p.coverId ? p.coverId : null,
          createdAt: Number(p.createdAt) || Date.now(),
          updatedAt: Number(p.updatedAt) || Number(p.createdAt) || Date.now(),
        }));
      folders = (Array.isArray(raw?.folders) ? raw.folders : [])
        .filter((f) => f && typeof f.id === 'string' && cleanName(f.name) && typeof f.ownerId === 'string')
        .map((f) => ({ id: f.id, name: cleanName(f.name), ownerId: f.ownerId, createdAt: Number(f.createdAt) || Date.now() }));
      places = {};
      const rawPlaces = raw && typeof raw.places === 'object' && raw.places ? raw.places : {};
      for (const [pid, map] of Object.entries(rawPlaces)) {
        if (!map || typeof map !== 'object') continue;
        for (const [plId, pl] of Object.entries(map)) {
          if (pl && typeof pl === 'object') setPlace(pid, plId, { folderId: pl.folderId || null, pinned: !!pl.pinned });
        }
      }
    } catch {
      playlists = [];
      folders = [];
      places = {};
    }
  }

  function placeOf(pid, plId) {
    const map = Object.prototype.hasOwnProperty.call(places, pid) ? places[pid] : null;
    const pl = map && Object.prototype.hasOwnProperty.call(map, plId) ? map[plId] : null;
    return { folderId: (pl && pl.folderId) || null, pinned: !!(pl && pl.pinned) };
  }

  function setPlace(pid, plId, { folderId, pinned }) {
    if (pid === '__proto__' || plId === '__proto__') return;
    if (!Object.prototype.hasOwnProperty.call(places, pid)) places[pid] = {};
    if (!folderId && !pinned) delete places[pid][plId];
    else places[pid][plId] = { folderId: folderId || null, pinned: !!pinned };
    if (!Object.keys(places[pid]).length) delete places[pid];
  }

  function fail(message, status) {
    const err = new Error(message);
    err.status = status;
    throw err;
  }

  function save() {
    fs.mkdirSync(mediaDir, { recursive: true });
    const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify({ playlists, folders, places }, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  }

  function canView(p, profileId) {
    if (!p) return false;
    const pid = profileId || 'default';
    if (p.ownerId === pid) return true;
    return Array.isArray(p.sharedWith) && p.sharedWith.includes(pid);
  }

  function clone(p, viewerId) {
    const pid = viewerId || 'default';
    return {
      ...placeOf(pid, p.id),
      coverId: p.coverId || null,
      id: p.id,
      name: p.name,
      description: p.description || '',
      kind: cleanKind(p.kind),
      ownerId: p.ownerId,
      isOwner: p.ownerId === pid,
      sharedWith: [...(p.sharedWith || [])],
      items: [...(p.items || [])],
      itemCount: (p.items || []).length,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    };
  }

  function listForProfile(profileId) {
    load();
    const pid = profileId || 'default';
    return playlists
      .filter((p) => canView(p, pid))
      .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
      .map((p) => clone(p, pid));
  }

  function get(id, viewerId = null) {
    load();
    const p = playlists.find((x) => x.id === id);
    if (!p) return null;
    if (viewerId !== null && !canView(p, viewerId)) return null;
    return viewerId === null ? { ...p, sharedWith: [...p.sharedWith], items: [...p.items] } : clone(p, viewerId);
  }

  function create({ name, description = '', kind = 'mixed', ownerId = 'default', items = [], sharedWith = [], folderId = null } = {}) {
    load();
    if (folderId) requireFolder(folderId, ownerId);
    const cleaned = cleanName(name);
    if (!cleaned || cleaned.length > 60) {
      const err = new Error('Nom de playlist invalide (1 à 60 caractères).');
      err.status = 400;
      throw err;
    }
    const now = Date.now();
    const p = {
      id: 'pl_' + crypto.randomBytes(6).toString('hex'),
      name: cleaned,
      description: cleanDescription(description),
      kind: cleanKind(kind),
      ownerId: String(ownerId || 'default'),
      sharedWith: uniqueStringArray(sharedWith, 200).filter((x) => x !== String(ownerId || 'default')),
      items: uniqueStringArray(items, 5000),
      coverId: null,
      createdAt: now,
      updatedAt: now,
    };
    playlists.push(p);
    if (folderId) setPlace(p.ownerId, p.id, { folderId, pinned: false });
    save();
    return clone(p, p.ownerId);
  }

  function update(id, patch = {}, { profileId = 'default' } = {}) {
    load();
    const p = playlists.find((x) => x.id === id);
    if (!p) {
      const err = new Error('Playlist introuvable.');
      err.status = 404;
      throw err;
    }
    if (p.ownerId !== (profileId || 'default')) {
      const err = new Error('Seul le propriétaire peut modifier cette playlist.');
      err.status = 403;
      throw err;
    }
    let changed = false;
    if (patch.name !== undefined) {
      const cleaned = cleanName(patch.name);
      if (!cleaned) {
        const err = new Error('Nom de playlist invalide (1 à 60 caractères).');
        err.status = 400;
        throw err;
      }
      p.name = cleaned;
      changed = true;
    }
    if (patch.description !== undefined) {
      p.description = cleanDescription(patch.description);
      changed = true;
    }
    if (patch.kind !== undefined) {
      p.kind = cleanKind(patch.kind);
      changed = true;
    }
    if (Array.isArray(patch.items)) {
      p.items = uniqueStringArray(patch.items, 5000);
      changed = true;
    }
    if (Array.isArray(patch.addIds) && patch.addIds.length) {
      const set = new Set(p.items);
      for (const itemId of patch.addIds) {
        const s = String(itemId || '').trim();
        if (s && !set.has(s)) {
          set.add(s);
          p.items.push(s);
          changed = true;
        }
      }
    }
    if (Array.isArray(patch.removeIds) && patch.removeIds.length) {
      const rem = new Set(patch.removeIds.map((x) => String(x || '').trim()));
      const next = p.items.filter((x) => !rem.has(x));
      if (next.length !== p.items.length) {
        p.items = next;
        changed = true;
      }
    }
    if (patch.coverId !== undefined) {
      const cid = patch.coverId ? String(patch.coverId) : null;
      if (cid && !p.items.includes(cid)) fail('La couverture doit être un média de la playlist.', 400);
      p.coverId = cid;
      changed = true;
    }
    if (p.coverId && !p.items.includes(p.coverId)) p.coverId = null;
    if (Array.isArray(patch.sharedWith)) {
      p.sharedWith = uniqueStringArray(patch.sharedWith, 200).filter((x) => x !== p.ownerId);
      changed = true;
    }
    if (changed) {
      p.updatedAt = Date.now();
      save();
    }
    return clone(p, profileId || 'default');
  }

  function remove(id, { profileId = 'default' } = {}) {
    load();
    const idx = playlists.findIndex((x) => x.id === id);
    if (idx === -1) {
      const err = new Error('Playlist introuvable.');
      err.status = 404;
      throw err;
    }
    const p = playlists[idx];
    const pid = profileId || 'default';
    if (p.ownerId === pid) {
      playlists.splice(idx, 1);
      for (const owner of Object.keys(places)) setPlace(owner, id, {});
      save();
      return { deleted: true, unshared: false };
    }
    if (Array.isArray(p.sharedWith) && p.sharedWith.includes(pid)) {
      p.sharedWith = p.sharedWith.filter((x) => x !== pid);
      setPlace(pid, id, {});
      p.updatedAt = Date.now();
      save();
      return { deleted: false, unshared: true };
    }
    const err = new Error('Accès refusé.');
    err.status = 403;
    throw err;
  }

  function removeItemFromAll(itemId) {
    load();
    const id = String(itemId || '').trim();
    if (!id) return 0;
    let updatedCount = 0;
    for (const p of playlists) {
      const next = p.items.filter((x) => x !== id);
      if (next.length !== p.items.length) {
        p.items = next;
        if (p.coverId === id) p.coverId = null;
        p.updatedAt = Date.now();
        updatedCount++;
      }
    }
    if (updatedCount > 0) save();
    return updatedCount;
  }

  function onProfileDeleted(profileId, { deleteOwned = false } = {}) {
    load();
    const pid = String(profileId || '').trim();
    if (!pid) return;
    let dirty = false;
    if (folders.some((f) => f.ownerId === pid) || places[pid]) {
      folders = folders.filter((f) => f.ownerId !== pid);
      delete places[pid];
      dirty = true;
    }
    if (deleteOwned) {
      const before = playlists.length;
      playlists = playlists.filter((p) => p.ownerId !== pid);
      if (playlists.length !== before) dirty = true;
    } else {
      for (const p of playlists) {
        if (p.ownerId === pid) {
          p.ownerId = 'default';
          p.sharedWith = (p.sharedWith || []).filter((x) => x !== 'default' && x !== pid);
          dirty = true;
        }
      }
    }
    for (const p of playlists) {
      const before = p.sharedWith.length;
      p.sharedWith = p.sharedWith.filter((x) => x !== pid);
      if (p.sharedWith.length !== before) dirty = true;
    }
    if (dirty) save();
  }

  function hasSharedAccess(itemId, profileId) {
    load();
    const id = String(itemId || '').trim();
    const pid = profileId || 'default';
    if (!id) return false;
    return playlists.some(
      (p) => (p.ownerId === pid || (Array.isArray(p.sharedWith) && p.sharedWith.includes(pid))) && p.items.includes(id)
    );
  }

  function findByNameAndOwner(name, ownerId = 'default', kind = null) {
    load();
    const target = cleanName(name).toLowerCase();
    const pid = ownerId || 'default';
    if (!target) return null;
    const hit = playlists.find(
      (p) => p.ownerId === pid && p.name.toLowerCase() === target && (!kind || cleanKind(p.kind) === cleanKind(kind))
    );
    return hit ? clone(hit, pid) : null;
  }

  // --- Dossiers & épingles ---------------------------------------------------
  function requireFolder(id, profileId) {
    const f = folders.find((x) => x.id === id && x.ownerId === (profileId || 'default'));
    if (!f) fail('Dossier introuvable.', 404);
    return f;
  }

  function folderName(raw, pid, exceptId = null) {
    const name = cleanName(raw);
    if (!name) fail('Nom de dossier invalide (1 à 60 caractères).', 400);
    if (folders.some((f) => f.ownerId === pid && f.id !== exceptId && f.name.toLowerCase() === name.toLowerCase())) {
      fail('Un dossier porte déjà ce nom.', 409);
    }
    return name;
  }

  function listFolders(profileId) {
    load();
    const pid = profileId || 'default';
    return folders
      .filter((f) => f.ownerId === pid)
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
      .map((f) => ({ id: f.id, name: f.name, createdAt: f.createdAt }));
  }

  function createFolder(name, profileId) {
    load();
    const pid = profileId || 'default';
    const f = { id: 'fd_' + crypto.randomBytes(6).toString('hex'), name: folderName(name, pid), ownerId: pid, createdAt: Date.now() };
    folders.push(f);
    save();
    return { id: f.id, name: f.name, createdAt: f.createdAt };
  }

  function renameFolder(id, name, profileId) {
    load();
    const pid = profileId || 'default';
    const f = requireFolder(id, pid);
    f.name = folderName(name, pid, f.id);
    save();
    return { id: f.id, name: f.name, createdAt: f.createdAt };
  }

  // Les playlists du dossier ne sont pas supprimées : elles reviennent à la racine.
  function removeFolder(id, profileId) {
    load();
    const pid = profileId || 'default';
    requireFolder(id, pid);
    folders = folders.filter((f) => f.id !== id);
    for (const plId of Object.keys(places[pid] || {})) {
      const cur = placeOf(pid, plId);
      if (cur.folderId === id) setPlace(pid, plId, { folderId: null, pinned: cur.pinned });
    }
    save();
  }

  function place(plId, patch = {}, profileId = 'default') {
    load();
    const pid = profileId || 'default';
    const p = playlists.find((x) => x.id === plId);
    if (!p || !canView(p, pid)) fail('Playlist introuvable.', 404);
    const next = placeOf(pid, plId);
    if (patch.folderId !== undefined) next.folderId = patch.folderId ? requireFolder(String(patch.folderId), pid).id : null;
    if (patch.pinned !== undefined) next.pinned = !!patch.pinned;
    setPlace(pid, plId, next);
    save();
    return clone(p, pid);
  }

  return {
    listFolders,
    createFolder,
    renameFolder,
    removeFolder,
    place,
    listForProfile,
    get,
    create,
    update,
    remove,
    removeItemFromAll,
    onProfileDeleted,
    hasSharedAccess,
    findByNameAndOwner,
  };
}

module.exports = { createPlaylistStore };
