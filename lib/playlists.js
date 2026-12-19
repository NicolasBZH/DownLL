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
          createdAt: Number(p.createdAt) || Date.now(),
          updatedAt: Number(p.updatedAt) || Number(p.createdAt) || Date.now(),
        }));
    } catch {
      playlists = [];
    }
  }

  function save() {
    fs.mkdirSync(mediaDir, { recursive: true });
    const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify({ playlists }, null, 2), 'utf8');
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

  function create({ name, description = '', kind = 'mixed', ownerId = 'default', items = [], sharedWith = [] } = {}) {
    load();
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
      createdAt: now,
      updatedAt: now,
    };
    playlists.push(p);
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
      save();
      return { deleted: true, unshared: false };
    }
    if (Array.isArray(p.sharedWith) && p.sharedWith.includes(pid)) {
      p.sharedWith = p.sharedWith.filter((x) => x !== pid);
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

  return {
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
