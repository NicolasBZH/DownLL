'use strict';

/**
 * Coffre-fort de chiffrement à la demande pour DownLL (pur Node.js `crypto`).
 *
 * - Fichiers média individuels : format DLV1 (`AES-256-CTR` + `HMAC-SHA256`).
 *   Permet le déchiffrement à accès aléatoire (HTTP Range) sans réécrire de
 *   fichier en clair sur disque ni charger toute la vidéo en RAM.
 * - Archives chiffrées : format DLE1 (`.dlenc`, `AES-256-GCM` authentifié).
 * - Clé maître par profil (DEK aléatoire 32 octets) enveloppée par `scrypt`
 *   + `AES-256-GCM` dans `vaults.json`. La clé déverrouillée ne vit qu'en RAM.
 */

const crypto = require('crypto');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { Transform } = require('stream');

const MAGIC = Buffer.from('DLV1', 'ascii');
const VERSION = 1;
const HEADER_LEN = 88;
const MAC_OFFSET = 56;
const MAC_LEN = 32;

const ARC_MAGIC = Buffer.from('DLE1', 'ascii');
const ARC_HEADER_LEN = 32; // 4 magic + 16 salt + 12 iv
const ARC_TAG_LEN = 16;

const MASK_128 = (1n << 128n) - 1n;
const VAULT_FILE = 'vaults.json';

function makeErr(message, status = 400, code = undefined) {
  const e = new Error(message);
  e.status = status;
  if (code) e.code = code;
  return e;
}

function deriveFileKeys(masterKey, fileSalt) {
  const encKey = Buffer.from(crypto.hkdfSync('sha256', masterKey, fileSalt, 'dlv1-enc', 32));
  const macKey = Buffer.from(crypto.hkdfSync('sha256', masterKey, fileSalt, 'dlv1-mac', 32));
  return { encKey, macKey };
}

function addCounterToIv(baseIv, blockOffset) {
  let n = 0n;
  for (let i = 0; i < 16; i++) {
    n = (n << 8n) | BigInt(baseIv[i]);
  }
  n = (n + BigInt(blockOffset)) & MASK_128;
  const out = Buffer.alloc(16);
  for (let i = 15; i >= 0; i--) {
    out[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  return out;
}

async function readEncryptedHeader(filePath) {
  const fh = await fsp.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(HEADER_LEN);
    const { bytesRead } = await fh.read(buf, 0, HEADER_LEN, 0);
    if (bytesRead < HEADER_LEN) {
      throw makeErr('Fichier chiffré invalide ou tronqué.', 400);
    }
    if (!buf.subarray(0, 4).equals(MAGIC) || buf[4] !== VERSION) {
      throw makeErr('Format de fichier chiffré non reconnu.', 400);
    }
    const baseIv = Buffer.from(buf.subarray(8, 24));
    const plainSizeBig = buf.readBigUInt64BE(24);
    const fileSalt = Buffer.from(buf.subarray(32, 48));
    const mac = Buffer.from(buf.subarray(MAC_OFFSET, MAC_OFFSET + MAC_LEN));
    const headerPrefix = Buffer.from(buf.subarray(0, MAC_OFFSET));
    return {
      baseIv,
      plainSize: Number(plainSizeBig),
      fileSalt,
      mac,
      headerPrefix,
    };
  } finally {
    await fh.close();
  }
}

async function verifyEncryptedMac(filePath, header, macKey) {
  const hmac = crypto.createHmac('sha256', macKey);
  hmac.update(header.headerPrefix);
  await new Promise((resolve, reject) => {
    const rs = fs.createReadStream(filePath, { start: HEADER_LEN });
    rs.on('error', reject);
    rs.on('data', (chunk) => hmac.update(chunk));
    rs.on('end', resolve);
  });
  const computed = hmac.digest();
  if (computed.length !== header.mac.length || !crypto.timingSafeEqual(computed, header.mac)) {
    throw makeErr('Intégrité du fichier chiffré invalide (clé incorrecte ou fichier altéré).', 400);
  }
}

/** Chiffre srcPath -> dstPath (atomique via .tmp). */
async function encryptFile(srcPath, dstPath, masterKey) {
  if (!Buffer.isBuffer(masterKey) || masterKey.length !== 32) {
    throw makeErr('Clé de coffre invalide.', 400);
  }
  const st = await fsp.stat(srcPath);
  const plainSize = st.size;
  const baseIv = crypto.randomBytes(16);
  const fileSalt = crypto.randomBytes(16);
  const { encKey, macKey } = deriveFileKeys(masterKey, fileSalt);

  const header = Buffer.alloc(HEADER_LEN);
  MAGIC.copy(header, 0);
  header[4] = VERSION;
  baseIv.copy(header, 8);
  header.writeBigUInt64BE(BigInt(plainSize), 24);
  fileSalt.copy(header, 32);

  const hmac = crypto.createHmac('sha256', macKey);
  hmac.update(header.subarray(0, MAC_OFFSET));

  const tmpPath = `${dstPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const cipher = crypto.createCipheriv('aes-256-ctr', encKey, baseIv);
  const ws = fs.createWriteStream(tmpPath);
  const rs = fs.createReadStream(srcPath);

  try {
    await new Promise((resolve, reject) => {
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        rs.destroy();
        cipher.destroy();
        ws.destroy();
        reject(err);
      };
      rs.on('error', fail);
      cipher.on('error', fail);
      ws.on('error', fail);
      ws.write(header, (err) => {
        if (err) return fail(err);
        cipher.on('data', (chunk) => hmac.update(chunk));
        rs.pipe(cipher).pipe(ws);
      });
      ws.on('finish', () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      });
    });

    const mac = hmac.digest();
    const fh = await fsp.open(tmpPath, 'r+');
    try {
      await fh.write(mac, 0, MAC_LEN, MAC_OFFSET);
    } finally {
      await fh.close();
    }
    await fsp.rename(tmpPath, dstPath);
    encKey.fill(0);
    macKey.fill(0);
    return { plainSize };
  } catch (e) {
    encKey.fill(0);
    macKey.fill(0);
    await fsp.rm(tmpPath, { force: true }).catch(() => {});
    throw e;
  }
}

/** Déchiffre srcPath -> dstPath après vérification HMAC-SHA256 (atomique via .tmp). */
async function decryptFile(srcPath, dstPath, masterKey) {
  if (!Buffer.isBuffer(masterKey) || masterKey.length !== 32) {
    throw makeErr('Clé de coffre invalide.', 400);
  }
  const header = await readEncryptedHeader(srcPath);
  const { encKey, macKey } = deriveFileKeys(masterKey, header.fileSalt);
  const tmpPath = `${dstPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;

  try {
    await verifyEncryptedMac(srcPath, header, macKey);
    const decipher = crypto.createDecipheriv('aes-256-ctr', encKey, header.baseIv);
    const rs = fs.createReadStream(srcPath, { start: HEADER_LEN });
    const ws = fs.createWriteStream(tmpPath);
    await new Promise((resolve, reject) => {
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        rs.destroy();
        decipher.destroy();
        ws.destroy();
        reject(err);
      };
      rs.on('error', fail);
      decipher.on('error', fail);
      ws.on('error', fail);
      rs.pipe(decipher).pipe(ws);
      ws.on('finish', () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      });
    });
    await fsp.rename(tmpPath, dstPath);
    return { plainSize: header.plainSize };
  } catch (e) {
    await fsp.rm(tmpPath, { force: true }).catch(() => {});
    throw e;
  } finally {
    encKey.fill(0);
    macKey.fill(0);
  }
}

/** Déchiffre un fichier chiffré en mémoire (ex. photos et miniatures). */
async function decryptFileToBuffer(srcPath, masterKey, maxBytes = 64 * 1024 * 1024) {
  if (!Buffer.isBuffer(masterKey) || masterKey.length !== 32) {
    throw makeErr('Clé de coffre invalide.', 400);
  }
  const header = await readEncryptedHeader(srcPath);
  if (header.plainSize > maxBytes) {
    throw makeErr('Fichier trop volumineux pour le déchiffrement en mémoire.', 413);
  }
  const { encKey, macKey } = deriveFileKeys(masterKey, header.fileSalt);
  try {
    await verifyEncryptedMac(srcPath, header, macKey);
    const decipher = crypto.createDecipheriv('aes-256-ctr', encKey, header.baseIv);
    const chunks = [];
    await new Promise((resolve, reject) => {
      const rs = fs.createReadStream(srcPath, { start: HEADER_LEN });
      rs.on('error', reject);
      decipher.on('error', reject);
      decipher.on('data', (c) => chunks.push(c));
      decipher.on('end', resolve);
      rs.pipe(decipher);
    });
    return Buffer.concat(chunks);
  } finally {
    encKey.fill(0);
    macKey.fill(0);
  }
}

/** Crée un flux déchiffré pour la plage [start, end] inclusive (accès aléatoire AES-CTR). */
async function createDecryptedRangeStream(filePath, masterKey, start, end) {
  if (!Buffer.isBuffer(masterKey) || masterKey.length !== 32) {
    throw makeErr('Clé de coffre invalide.', 400);
  }
  const header = await readEncryptedHeader(filePath);
  const plainSize = header.plainSize;
  const { encKey, macKey } = deriveFileKeys(masterKey, header.fileSalt);
  macKey.fill(0);

  const safeStart = Math.max(0, Number(start) || 0);
  const safeEnd = Math.min(plainSize - 1, Number(end));
  if (plainSize === 0 || safeStart > safeEnd) {
    encKey.fill(0);
    throw makeErr('Plage invalide.', 416);
  }

  const blockIndex = BigInt(Math.floor(safeStart / 16));
  const skip = safeStart % 16;
  const wanted = safeEnd - safeStart + 1;
  const iv = addCounterToIv(header.baseIv, blockIndex);
  const readStart = HEADER_LEN + Number(blockIndex) * 16;
  const readEnd = HEADER_LEN + safeEnd;

  const rs = fs.createReadStream(filePath, { start: readStart, end: readEnd });
  const decipher = crypto.createDecipheriv('aes-256-ctr', encKey, iv);

  let toSkip = skip;
  let remaining = wanted;
  const slicer = new Transform({
    transform(chunk, _enc, cb) {
      let buf = chunk;
      if (toSkip > 0) {
        if (buf.length <= toSkip) {
          toSkip -= buf.length;
          return cb();
        }
        buf = buf.subarray(toSkip);
        toSkip = 0;
      }
      if (remaining <= 0) return cb();
      if (buf.length > remaining) {
        this.push(buf.subarray(0, remaining));
        remaining = 0;
      } else {
        this.push(buf);
        remaining -= buf.length;
      }
      cb();
    },
    flush(cb) {
      encKey.fill(0);
      cb();
    },
  });

  const destroyAll = () => {
    rs.destroy();
    decipher.destroy();
    encKey.fill(0);
  };
  rs.on('error', (err) => {
    destroyAll();
    slicer.destroy(err);
  });
  decipher.on('error', (err) => {
    destroyAll();
    slicer.destroy(err);
  });
  slicer.on('close', destroyAll);

  rs.pipe(decipher).pipe(slicer);
  return { stream: slicer, plainSize };
}

// ---------------------------------------------------------------------------
// Archives chiffrées DLE1 (.dlenc — AES-256-GCM)
// ---------------------------------------------------------------------------
async function encryptArchiveFile(srcPath, dstPath, password) {
  if (typeof password !== 'string' || password.length < 1) {
    throw makeErr('Mot de passe requis pour chiffrer l’archive.', 400);
  }
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(password, salt, 32);
  const header = Buffer.concat([ARC_MAGIC, salt, iv]);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(header);

  const tmpPath = `${dstPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const rs = fs.createReadStream(srcPath);
  const ws = fs.createWriteStream(tmpPath);

  try {
    await new Promise((resolve, reject) => {
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        rs.destroy();
        cipher.destroy();
        ws.destroy();
        reject(err);
      };
      rs.on('error', fail);
      cipher.on('error', fail);
      ws.on('error', fail);
      ws.write(header, (err) => {
        if (err) return fail(err);
        cipher.on('end', () => {
          try {
            ws.write(cipher.getAuthTag());
            ws.end();
          } catch (e) {
            fail(e);
          }
        });
        cipher.pipe(ws, { end: false });
        rs.pipe(cipher);
      });
      ws.on('finish', () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      });
    });
    await fsp.rename(tmpPath, dstPath);
  } catch (e) {
    await fsp.rm(tmpPath, { force: true }).catch(() => {});
    throw e;
  } finally {
    key.fill(0);
  }
}

async function decryptArchiveFile(srcPath, dstPath, password) {
  if (typeof password !== 'string' || password.length < 1) {
    throw makeErr('Mot de passe requis pour déchiffrer cette archive .dlenc.', 400);
  }
  const st = await fsp.stat(srcPath);
  if (st.size < ARC_HEADER_LEN + ARC_TAG_LEN) {
    throw makeErr('Archive .dlenc invalide ou tronquée.', 400);
  }
  const fh = await fsp.open(srcPath, 'r');
  let header;
  let tag;
  try {
    header = Buffer.alloc(ARC_HEADER_LEN);
    tag = Buffer.alloc(ARC_TAG_LEN);
    await fh.read(header, 0, ARC_HEADER_LEN, 0);
    await fh.read(tag, 0, ARC_TAG_LEN, st.size - ARC_TAG_LEN);
  } finally {
    await fh.close();
  }
  if (!header.subarray(0, 4).equals(ARC_MAGIC)) {
    throw makeErr('Format .dlenc invalide.', 400);
  }
  const salt = header.subarray(4, 20);
  const iv = header.subarray(20, 32);
  const key = crypto.scryptSync(password, salt, 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(header);
  decipher.setAuthTag(tag);

  const tmpPath = `${dstPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const dataEnd = st.size - ARC_TAG_LEN - 1;
  const rs = dataEnd >= ARC_HEADER_LEN ? fs.createReadStream(srcPath, { start: ARC_HEADER_LEN, end: dataEnd }) : null;
  const ws = fs.createWriteStream(tmpPath);

  try {
    await new Promise((resolve, reject) => {
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        if (rs) rs.destroy();
        decipher.destroy();
        ws.destroy();
        reject(err);
      };
      decipher.on('error', fail);
      ws.on('error', fail);
      decipher.pipe(ws);
      if (rs) {
        rs.on('error', fail);
        rs.pipe(decipher);
      } else {
        decipher.end();
      }
      ws.on('finish', () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      });
    });
    await fsp.rename(tmpPath, dstPath);
  } catch {
    await fsp.rm(tmpPath, { force: true }).catch(() => {});
    throw makeErr('Mot de passe incorrect ou archive .dlenc corrompue.', 400);
  } finally {
    key.fill(0);
  }
}

// ---------------------------------------------------------------------------
// Store de coffre-fort par profil (DEK enveloppée par scrypt + AES-256-GCM)
// ---------------------------------------------------------------------------
function wrapKey(dek, password) {
  const salt = crypto.randomBytes(16);
  const kek = crypto.scryptSync(String(password), salt, 32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', kek, iv);
  const enc = Buffer.concat([cipher.update(dek), cipher.final()]);
  const tag = cipher.getAuthTag();
  kek.fill(0);
  return {
    salt: salt.toString('hex'),
    wrapIv: iv.toString('hex'),
    wrapTag: tag.toString('hex'),
    wrappedKey: enc.toString('hex'),
  };
}

function unwrapKey(entry, password) {
  if (!entry || typeof password !== 'string' || !password.length) return null;
  let kek = null;
  try {
    const salt = Buffer.from(entry.salt, 'hex');
    const iv = Buffer.from(entry.wrapIv, 'hex');
    const tag = Buffer.from(entry.wrapTag, 'hex');
    const enc = Buffer.from(entry.wrappedKey, 'hex');
    kek = crypto.scryptSync(password, salt, 32);
    const decipher = crypto.createDecipheriv('aes-256-gcm', kek, iv);
    decipher.setAuthTag(tag);
    const dek = Buffer.concat([decipher.update(enc), decipher.final()]);
    return dek.length === 32 ? dek : null;
  } catch {
    return null;
  } finally {
    if (kek) kek.fill(0);
  }
}

function createVaultStore(mediaDir) {
  const filePath = path.join(mediaDir, VAULT_FILE);
  let loaded = false;
  let vaults = {};
  /** @type {Map<string, { key: Buffer, lastUsedAt: number, unlockedAt: number }>} */
  const unlocked = new Map();

  function load() {
    if (loaded) return;
    loaded = true;
    try {
      if (!fs.existsSync(filePath)) {
        vaults = {};
        return;
      }
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      vaults = parsed && typeof parsed.vaults === 'object' && parsed.vaults ? parsed.vaults : {};
    } catch {
      vaults = {};
    }
  }

  function save() {
    fs.mkdirSync(mediaDir, { recursive: true });
    const tmp = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ vaults }, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
  }

  function lock(profileId) {
    const pid = profileId || 'default';
    const cur = unlocked.get(pid);
    if (cur) {
      cur.key.fill(0);
      unlocked.delete(pid);
    }
  }

  function lockAll() {
    for (const pid of [...unlocked.keys()]) lock(pid);
  }

  // Balayage auto-verrouillage toutes les 60 s
  setInterval(() => {
    load();
    const now = Date.now();
    for (const [pid, state] of [...unlocked.entries()]) {
      const cfg = vaults[pid];
      const mins = cfg && Number.isFinite(cfg.autoLockMinutes) ? cfg.autoLockMinutes : 30;
      if (mins > 0 && now - state.lastUsedAt > mins * 60_000) {
        lock(pid);
      }
    }
  }, 60_000).unref();

  function isConfigured(profileId) {
    load();
    return !!vaults[profileId || 'default'];
  }

  function isUnlocked(profileId) {
    const pid = profileId || 'default';
    const cur = unlocked.get(pid);
    if (!cur) return false;
    load();
    const cfg = vaults[pid];
    const mins = cfg && Number.isFinite(cfg.autoLockMinutes) ? cfg.autoLockMinutes : 30;
    if (mins > 0 && Date.now() - cur.lastUsedAt > mins * 60_000) {
      lock(pid);
      return false;
    }
    return true;
  }

  function isAutoEncrypt(profileId) {
    load();
    const cfg = vaults[profileId || 'default'];
    return !!(cfg && cfg.autoEncrypt);
  }

  function getKey(profileId) {
    if (!isUnlocked(profileId)) return null;
    const cur = unlocked.get(profileId || 'default');
    if (!cur) return null;
    cur.lastUsedAt = Date.now();
    return cur.key;
  }

  function getStatus(profileId) {
    load();
    const pid = profileId || 'default';
    const cfg = vaults[pid];
    if (!cfg) {
      return { configured: false, unlocked: false, autoEncrypt: false, autoLockMinutes: 30 };
    }
    return {
      configured: true,
      unlocked: isUnlocked(pid),
      autoEncrypt: !!cfg.autoEncrypt,
      autoLockMinutes: Number.isFinite(cfg.autoLockMinutes) ? cfg.autoLockMinutes : 30,
      createdAt: cfg.createdAt || null,
    };
  }

  function setup(profileId, { password, autoEncrypt = false, autoLockMinutes = 30 } = {}) {
    load();
    const pid = profileId || 'default';
    if (vaults[pid]) {
      throw makeErr('Le coffre de ce profil est déjà configuré.', 409);
    }
    if (typeof password !== 'string' || password.length < 4) {
      throw makeErr('Mot de passe de coffre requis (minimum 4 caractères).', 400);
    }
    if (password.length > 128) {
      throw makeErr('Mot de passe trop long (max 128 caractères).', 400);
    }
    const dek = crypto.randomBytes(32);
    const wrapped = wrapKey(dek, password);
    const mins = Math.max(0, Math.min(1440, Math.round(Number(autoLockMinutes) || 0)));
    vaults[pid] = {
      ...wrapped,
      autoEncrypt: !!autoEncrypt,
      autoLockMinutes: Number.isFinite(Number(autoLockMinutes)) ? mins : 30,
      createdAt: Date.now(),
    };
    save();
    lock(pid);
    unlocked.set(pid, { key: dek, lastUsedAt: Date.now(), unlockedAt: Date.now() });
    return getStatus(pid);
  }

  function unlock(profileId, password) {
    load();
    const pid = profileId || 'default';
    const cfg = vaults[pid];
    if (!cfg) throw makeErr('Aucun coffre configuré pour ce profil.', 404);
    const dek = unwrapKey(cfg, password);
    if (!dek) throw makeErr('Mot de passe du coffre incorrect.', 403);
    lock(pid);
    unlocked.set(pid, { key: dek, lastUsedAt: Date.now(), unlockedAt: Date.now() });
    return getStatus(pid);
  }

  function tryUnlock(profileId, password) {
    try {
      if (!isConfigured(profileId) || !password) return false;
      unlock(profileId, password);
      return true;
    } catch {
      return false;
    }
  }

  function updateSettings(profileId, { autoEncrypt, autoLockMinutes, currentPassword, newPassword } = {}) {
    load();
    const pid = profileId || 'default';
    const cfg = vaults[pid];
    if (!cfg) throw makeErr('Aucun coffre configuré pour ce profil.', 404);

    if (newPassword !== undefined && newPassword !== '') {
      if (typeof newPassword !== 'string' || newPassword.length < 4 || newPassword.length > 128) {
        throw makeErr('Nouveau mot de passe invalide (4 à 128 caractères).', 400);
      }
      const dek = unwrapKey(cfg, currentPassword);
      if (!dek) throw makeErr('Mot de passe actuel du coffre incorrect.', 403);
      const wrapped = wrapKey(dek, newPassword);
      cfg.salt = wrapped.salt;
      cfg.wrapIv = wrapped.wrapIv;
      cfg.wrapTag = wrapped.wrapTag;
      cfg.wrappedKey = wrapped.wrappedKey;
      lock(pid);
      unlocked.set(pid, { key: dek, lastUsedAt: Date.now(), unlockedAt: Date.now() });
    }
    if (typeof autoEncrypt === 'boolean') cfg.autoEncrypt = autoEncrypt;
    if (autoLockMinutes !== undefined) {
      cfg.autoLockMinutes = Math.max(0, Math.min(1440, Math.round(Number(autoLockMinutes) || 0)));
    }
    save();
    return getStatus(pid);
  }

  function onProfileDeleted(profileId) {
    load();
    const pid = String(profileId || '').trim();
    if (!pid) return;
    lock(pid);
    if (vaults[pid]) {
      delete vaults[pid];
      save();
    }
  }

  return {
    isConfigured,
    isUnlocked,
    isAutoEncrypt,
    getKey,
    getStatus,
    setup,
    unlock,
    tryUnlock,
    lock,
    lockAll,
    updateSettings,
    onProfileDeleted,
  };
}

module.exports = {
  MAGIC,
  HEADER_LEN,
  addCounterToIv,
  readEncryptedHeader,
  encryptFile,
  decryptFile,
  decryptFileToBuffer,
  createDecryptedRangeStream,
  encryptArchiveFile,
  decryptArchiveFile,
  createVaultStore,
};
