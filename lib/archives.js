'use strict';

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const vault = require('./vault');

const ARCHIVE_EXTS = new Set(['.zip', '.cbz', '.rar', '.cbr', '.7z', '.tar', '.tgz', '.gz', '.bz2', '.xz', '.dlenc']);

const STORE_EXTS = new Set([
  '.mp4', '.m4v', '.mkv', '.webm', '.mov', '.avi', '.ts', '.flv',
  '.mp3', '.m4a', '.ogg', '.opus', '.wav', '.flac',
  '.jpg', '.jpeg', '.png', '.webp', '.gif',
  '.zip', '.cbz', '.rar', '.cbr', '.7z', '.gz', '.tgz', '.bz2', '.xz',
]);

const DEFAULT_MAX_FILES = 500;
const DEFAULT_MAX_BYTES = 4 * 1024 * 1024 * 1024; // 4 Go
const DEFAULT_MAX_PURE_ARCHIVE = 1.5 * 1024 * 1024 * 1024; // 1.5 Go pour lecture buffer pure

// ---------------------------------------------------------------------------
// Détection des utilitaires système (exécutée une fois au chargement)
// ---------------------------------------------------------------------------
function probeBin(candidates, args = ['--version'], matchRe = null) {
  for (const bin of candidates) {
    try {
      const r = spawnSync(bin, args, { encoding: 'utf8', timeout: 3000, windowsHide: true });
      if (r.error) continue;
      if (r.status === 0 || (matchRe && matchRe.test(`${r.stdout || ''}\n${r.stderr || ''}`))) {
        if (!matchRe || matchRe.test(`${r.stdout || ''}\n${r.stderr || ''}`)) return bin;
      }
    } catch {
      /* absent */
    }
  }
  return null;
}

const SEVEN_ZIP_BIN = probeBin(['7z', '7zz', '7za'], ['i'], /7-Zip/i);
const BSDTAR_BIN =
  probeBin(['bsdtar'], ['--version'], /bsdtar|libarchive/i) ||
  probeBin(['tar'], ['--version'], /bsdtar|libarchive/i);
const UNRAR_BIN = probeBin(['unrar', 'unrar-free', 'unar'], ['-v'], /unrar|unar/i);
const RAR_BIN = probeBin(['rar'], [], /RAR\s+\d/i);

function getCapabilities() {
  const extract = ['zip', 'cbz', 'tar', 'tar.gz', 'tgz', 'dlenc'];
  if (SEVEN_ZIP_BIN || BSDTAR_BIN) {
    extract.push('7z', 'tar.bz2', 'tar.xz');
  }
  if (SEVEN_ZIP_BIN || UNRAR_BIN || BSDTAR_BIN) {
    extract.push('rar', 'cbr');
  }
  const create = ['zip', 'tar.gz', 'tar', 'dlenc'];
  if (SEVEN_ZIP_BIN) create.push('7z');
  if (RAR_BIN) create.push('rar');
  const encryptedCreate = ['dlenc'];
  if (SEVEN_ZIP_BIN) encryptedCreate.push('zip', '7z');
  if (RAR_BIN) encryptedCreate.push('rar');
  return {
    extract,
    create,
    encryptedCreate,
    tools: {
      pureZip: true,
      pureTar: true,
      pureDlenc: true,
      sevenZip: !!SEVEN_ZIP_BIN,
      bsdtar: !!BSDTAR_BIN,
      unrar: !!UNRAR_BIN,
      rar: !!RAR_BIN,
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers noms / chemins
// ---------------------------------------------------------------------------
function archiveExt(name) {
  const lower = String(name || '').toLowerCase();
  if (lower.endsWith('.tar.gz')) return '.tar.gz';
  if (lower.endsWith('.tar.bz2')) return '.tar.bz2';
  if (lower.endsWith('.tar.xz')) return '.tar.xz';
  return path.extname(lower);
}

function isArchiveFileName(name) {
  const ext = archiveExt(name);
  return ['.tar.gz', '.tar.bz2', '.tar.xz', '.tgz', '.zip', '.cbz', '.rar', '.cbr', '.7z', '.dlenc'].includes(ext);
}

function normalizeTargetFormat(fmt) {
  const f = String(fmt || 'zip').toLowerCase().replace(/^\./, '').trim();
  if (f === 'dlenc') return 'dlenc';
  if (f === 'tgz' || f === 'tar.gz' || f === 'gz') return 'tar.gz';
  if (f === 'tar') return 'tar';
  if (f === '7z') return '7z';
  if (f === 'rar') return 'rar';
  return 'zip';
}

function sanitizeArchiveRelPath(raw) {
  if (typeof raw !== 'string') return null;
  if (raw.includes('\0')) return null;
  let s = raw.replace(/\\/g, '/').trim();
  s = s.replace(/^[a-zA-Z]:/, '');
  s = s.replace(/^\/+/, '');
  const parts = [];
  for (const seg of s.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') return null;
    const clean = seg.replace(/[:*?"<>|]/g, '_').trim();
    if (!clean || clean === '.' || clean === '..') return null;
    parts.push(clean);
  }
  return parts.length ? parts.join('/') : null;
}

function ensureInside(baseDir, relPath) {
  const resolvedBase = path.resolve(baseDir);
  const full = path.resolve(resolvedBase, relPath);
  if (full !== resolvedBase && !full.startsWith(resolvedBase + path.sep)) return null;
  return full;
}

// ---------------------------------------------------------------------------
// CRC32 (table-driven, supporte le calcul par morceaux)
// ---------------------------------------------------------------------------
let CRC_TABLE = null;
function crc32Update(crc, buf) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let c = crc ^ 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function runBin(bin, args, timeoutMs = 300_000, cwd = undefined) {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { windowsHide: true, cwd });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const done = (code, errMsg = '') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr: errMsg || stderr });
    };
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      done(-1, 'Délai dépassé');
    }, timeoutMs);
    child.stdout.on('data', (d) => { if (stdout.length < 16384) stdout += d.toString(); });
    child.stderr.on('data', (d) => { if (stderr.length < 16384) stderr += d.toString(); });
    child.on('error', (e) => done(-1, e.message));
    child.on('close', (code) => done(code));
  });
}

function makeErr(message, status = 400, code = undefined) {
  const e = new Error(message);
  e.status = status;
  if (code) e.code = code;
  return e;
}

// ---------------------------------------------------------------------------
// Extraction ZIP pure Node.js (gère Store/Deflate + Data Descriptor via CD)
// ---------------------------------------------------------------------------
async function extractZipPure(archivePath, outDir, opts = {}) {
  const maxFiles = opts.maxFiles || DEFAULT_MAX_FILES;
  const maxBytes = opts.maxBytes || DEFAULT_MAX_BYTES;
  const st = await fsp.stat(archivePath);
  if (st.size > DEFAULT_MAX_PURE_ARCHIVE) {
    throw makeErr('Archive trop volumineuse pour le lecteur interne.', 400, 'FALLBACK_CLI');
  }
  const buf = await fsp.readFile(archivePath);
  if (buf.length < 22) throw makeErr('Archive ZIP invalide ou tronquée.', 400);

  // Recherche de l'EOCD (0x06054b50) en partant de la fin
  const minPos = Math.max(0, buf.length - 65557);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw makeErr('Signature ZIP introuvable.', 400, 'FALLBACK_CLI');

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (totalEntries === 0xffff || cdOffset === 0xffffffff || cdOffset + cdSize > buf.length) {
    throw makeErr('Archive ZIP64 nécessite un outil système.', 400, 'FALLBACK_CLI');
  }

  const results = [];
  let totalWritten = 0;
  let pos = cdOffset;
  const baseAbs = path.resolve(outDir);

  for (let i = 0; i < totalEntries; i++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) {
      throw makeErr('En-tête central ZIP invalide.', 400, 'FALLBACK_CLI');
    }
    const flags = buf.readUInt16LE(pos + 8);
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const uncompSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const extAttrs = buf.readUInt32LE(pos + 38);
    const localOffset = buf.readUInt32LE(pos + 42);
    const rawName = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;

    if (flags & 0x01) {
      throw makeErr('Archive ZIP chiffrée (mot de passe requis).', 400, 'FALLBACK_CLI');
    }
    if (method !== 0 && method !== 8) {
      throw makeErr(`Méthode ZIP non supportée (${method}).`, 400, 'FALLBACK_CLI');
    }
    if (rawName.endsWith('/')) continue;
    // Ignorer les symlinks Unix (mode S_IFLNK = 0120000)
    const unixMode = (extAttrs >>> 16) & 0o170000;
    if (unixMode === 0o120000) continue;

    const relPath = sanitizeArchiveRelPath(rawName);
    if (!relPath) continue;
    if (results.length >= maxFiles) break;
    if (totalWritten + uncompSize > maxBytes) {
      throw makeErr('Archive dépassant la taille maximale autorisée.', 413);
    }

    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) {
      throw makeErr('En-tête local ZIP invalide.', 400, 'FALLBACK_CLI');
    }
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > buf.length) throw makeErr('Données ZIP tronquées.', 400);

    const compSlice = buf.subarray(dataStart, dataEnd);
    let data;
    if (method === 0) {
      data = compSlice;
    } else {
      const remaining = Math.max(1, maxBytes - totalWritten);
      data = zlib.inflateRawSync(compSlice, { maxOutputLength: remaining });
    }

    const absPath = ensureInside(baseAbs, relPath);
    if (!absPath) continue;
    await fsp.mkdir(path.dirname(absPath), { recursive: true });
    await fsp.writeFile(absPath, data);
    totalWritten += data.length;
    results.push({ relPath, absPath, size: data.length });
  }
  return results;
}

// ---------------------------------------------------------------------------
// Extraction TAR / TAR.GZ pure Node.js (supporte ustar, GNU LongLink, PAX)
// ---------------------------------------------------------------------------
function parsePaxHeaders(rawStr) {
  const out = {};
  let i = 0;
  while (i < rawStr.length) {
    const sp = rawStr.indexOf(' ', i);
    if (sp === -1) break;
    const len = parseInt(rawStr.slice(i, sp), 10);
    if (!Number.isFinite(len) || len <= 0) break;
    const rec = rawStr.slice(sp + 1, i + len - 1);
    const eq = rec.indexOf('=');
    if (eq > 0) out[rec.slice(0, eq)] = rec.slice(eq + 1);
    i += len;
  }
  return out;
}

function readTarString(header, start, len) {
  let end = start;
  const max = start + len;
  while (end < max && header[end] !== 0) end++;
  return header.subarray(start, end).toString('utf8');
}

async function extractTarPure(archivePath, outDir, opts = {}) {
  const maxFiles = opts.maxFiles || DEFAULT_MAX_FILES;
  const maxBytes = opts.maxBytes || DEFAULT_MAX_BYTES;
  const ext = archiveExt(archivePath);
  const st = await fsp.stat(archivePath);
  if (st.size > DEFAULT_MAX_PURE_ARCHIVE) {
    throw makeErr('Archive trop volumineuse pour le lecteur interne.', 400, 'FALLBACK_CLI');
  }
  let raw = await fsp.readFile(archivePath);
  if (ext === '.tar.gz' || ext === '.tgz' || ext === '.gz') {
    raw = zlib.gunzipSync(raw, { maxOutputLength: maxBytes });
  }

  const results = [];
  let totalWritten = 0;
  let offset = 0;
  let nextLongName = '';
  let nextPaxPath = '';
  const baseAbs = path.resolve(outDir);

  while (offset + 512 <= raw.length) {
    const hdr = raw.subarray(offset, offset + 512);
    offset += 512;
    let allZero = true;
    for (let i = 0; i < 512; i++) {
      if (hdr[i] !== 0) { allZero = false; break; }
    }
    if (allZero) break;

    const sizeStr = readTarString(hdr, 124, 12).trim();
    const size = sizeStr ? parseInt(sizeStr, 8) : 0;
    if (!Number.isFinite(size) || size < 0) throw makeErr('Taille d’entrée TAR invalide.', 400);
    const typeFlag = String.fromCharCode(hdr[156] || 48);
    const dataEnd = offset + size;
    const paddedNext = offset + Math.ceil(size / 512) * 512;
    if (dataEnd > raw.length) throw makeErr('Archive TAR tronquée.', 400);

    const payload = raw.subarray(offset, dataEnd);
    offset = paddedNext;

    if (typeFlag === 'L') {
      nextLongName = payload.toString('utf8').replace(/\0+$/, '');
      continue;
    }
    if (typeFlag === 'x') {
      const pax = parsePaxHeaders(payload.toString('utf8'));
      if (pax.path) nextPaxPath = pax.path;
      continue;
    }
    if (typeFlag === 'g') continue;

    const namePart = readTarString(hdr, 0, 100);
    const prefix = readTarString(hdr, 345, 155);
    const fullRaw = nextPaxPath || nextLongName || (prefix ? `${prefix}/${namePart}` : namePart);
    nextLongName = '';
    nextPaxPath = '';

    // Uniquement les fichiers réguliers ('0' ou '\0')
    if (typeFlag !== '0' && typeFlag !== '\0') continue;

    const relPath = sanitizeArchiveRelPath(fullRaw);
    if (!relPath) continue;
    if (results.length >= maxFiles) break;
    if (totalWritten + payload.length > maxBytes) {
      throw makeErr('Archive dépassant la taille maximale autorisée.', 413);
    }
    const absPath = ensureInside(baseAbs, relPath);
    if (!absPath) continue;
    await fsp.mkdir(path.dirname(absPath), { recursive: true });
    await fsp.writeFile(absPath, payload);
    totalWritten += payload.length;
    results.push({ relPath, absPath, size: payload.length });
  }
  return results;
}

// ---------------------------------------------------------------------------
// Walk sécurisé après extraction CLI (supprime symlinks, vérifie bornes)
// ---------------------------------------------------------------------------
async function collectSafeFiles(outDir, opts = {}) {
  const maxFiles = opts.maxFiles || DEFAULT_MAX_FILES;
  const maxBytes = opts.maxBytes || DEFAULT_MAX_BYTES;
  const baseAbs = path.resolve(outDir);
  const files = [];
  let totalBytes = 0;

  async function walk(dir) {
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      const lst = await fsp.lstat(full);
      if (lst.isSymbolicLink()) {
        await fsp.rm(full, { force: true }).catch(() => {});
        continue;
      }
      if (lst.isDirectory()) {
        await walk(full);
        continue;
      }
      if (!lst.isFile()) continue;
      if (full !== baseAbs && !full.startsWith(baseAbs + path.sep)) continue;
      const relRaw = path.relative(baseAbs, full);
      const relPath = sanitizeArchiveRelPath(relRaw);
      if (!relPath) continue;
      if (files.length >= maxFiles) return;
      totalBytes += lst.size;
      if (totalBytes > maxBytes) {
        throw makeErr('Archive dépassant la taille maximale autorisée.', 413);
      }
      files.push({ relPath, absPath: full, size: lst.size });
    }
  }

  await walk(baseAbs);
  return files;
}

// ---------------------------------------------------------------------------
// Extraction unifiée (pure Node.js puis fallback CLI 7z / unrar / bsdtar)
// ---------------------------------------------------------------------------
async function extractArchive(archivePath, outDir, opts = {}) {
  await fsp.mkdir(outDir, { recursive: true });
  const ext = archiveExt(archivePath);
  const password = String(opts.password || '');

  // 0. Format natif chiffré DLE1 (.dlenc = AES-256-GCM enveloppant un ZIP)
  if (ext === '.dlenc') {
    const tmpZip = path.join(path.dirname(outDir), `dlenc-inner-${crypto.randomBytes(4).toString('hex')}.zip`);
    try {
      await vault.decryptArchiveFile(archivePath, tmpZip, password);
      const files = await extractZipPure(tmpZip, outDir, opts);
      return { files, tool: 'pureDlenc' };
    } finally {
      await fsp.rm(tmpZip, { force: true }).catch(() => {});
    }
  }

  // 1. Essai pur Node.js si format compatible et sans mot de passe
  if (!password) {
    try {
      if (ext === '.zip' || ext === '.cbz') {
        const files = await extractZipPure(archivePath, outDir, opts);
        return { files, tool: 'pureZip' };
      }
      if (ext === '.tar' || ext === '.tar.gz' || ext === '.tgz') {
        const files = await extractTarPure(archivePath, outDir, opts);
        return { files, tool: 'pureTar' };
      }
    } catch (e) {
      if (e.code !== 'FALLBACK_CLI') throw e;
    }
  }

  // 2. Fallback CLI : 7z > unrar (pour .rar/.cbr) > bsdtar
  const attempts = [];
  if (SEVEN_ZIP_BIN) {
    attempts.push({
      name: 'sevenZip',
      bin: SEVEN_ZIP_BIN,
      args: ['x', '-y', `-o${outDir}`, ...(password ? [`-p${password}`] : ['-p']), archivePath],
    });
  }
  if ((ext === '.rar' || ext === '.cbr') && UNRAR_BIN) {
    const args =
      UNRAR_BIN === 'unar'
        ? ['-f', '-o', outDir, ...(password ? ['-p', password] : []), archivePath]
        : ['x', '-y', ...(password ? [`-p${password}`] : ['-p-']), archivePath, outDir + path.sep];
    attempts.push({ name: 'unrar', bin: UNRAR_BIN, args });
  }
  if (BSDTAR_BIN && !password) {
    attempts.push({
      name: 'bsdtar',
      bin: BSDTAR_BIN,
      args: ['-xf', archivePath, '-C', outDir],
    });
  }

  if (!attempts.length) {
    const caps = getCapabilities();
    throw makeErr(
      `Format ${ext || 'inconnu'} non pris en charge sur ce serveur (outils manquants). Formats disponibles : ${caps.extract.join(', ')}.`,
      501
    );
  }

  let lastErr = '';
  for (const att of attempts) {
    await fsp.rm(outDir, { recursive: true, force: true }).catch(() => {});
    await fsp.mkdir(outDir, { recursive: true });
    const r = await runBin(att.bin, att.args);
    if (r.code === 0) {
      const files = await collectSafeFiles(outDir, opts);
      return { files, tool: att.name };
    }
    lastErr = (r.stderr || r.stdout || '').trim().slice(0, 240);
  }

  if (/password|encrypted|wrong password/i.test(lastErr)) {
    throw makeErr('Archive protégée : mot de passe requis ou incorrect.', 400);
  }
  throw makeErr(`Échec de l’extraction (${ext})${lastErr ? ' : ' + lastErr : ''}`, 400);
}

// ---------------------------------------------------------------------------
// Création ZIP en streaming (flag 0x0808 : UTF-8 + Data Descriptor)
// ---------------------------------------------------------------------------
function writeStreamChunk(ws, buf) {
  return new Promise((resolve, reject) => {
    const ok = ws.write(buf, (err) => {
      if (err) reject(err);
    });
    if (ok) resolve();
    else ws.once('drain', resolve);
  });
}

function streamFileIntoZip(absPath, ws, useDeflate) {
  return new Promise((resolve, reject) => {
    let crc = 0;
    let uncompSize = 0;
    let compSize = 0;
    const rs = fs.createReadStream(absPath);
    const onErr = (err) => {
      rs.destroy();
      reject(err);
    };
    rs.on('error', onErr);

    if (!useDeflate) {
      rs.on('data', (chunk) => {
        crc = crc32Update(crc, chunk);
        uncompSize += chunk.length;
        compSize += chunk.length;
        if (!ws.write(chunk)) {
          rs.pause();
          ws.once('drain', () => rs.resume());
        }
      });
      rs.on('end', () => resolve({ crc: crc >>> 0, uncompSize, compSize }));
      return;
    }

    const def = zlib.createDeflateRaw({ level: 6 });
    rs.on('data', (chunk) => {
      crc = crc32Update(crc, chunk);
      uncompSize += chunk.length;
    });
    def.on('error', onErr);
    def.on('data', (chunk) => {
      compSize += chunk.length;
      if (!ws.write(chunk)) {
        def.pause();
        ws.once('drain', () => def.resume());
      }
    });
    def.on('end', () => resolve({ crc: crc >>> 0, uncompSize, compSize }));
    rs.pipe(def);
  });
}

async function createZipFile(entries, outPath) {
  const ws = fs.createWriteStream(outPath);
  const wsError = new Promise((_, reject) => ws.once('error', reject));
  try {
    const central = [];
    let offset = 0;

    for (const ent of entries) {
      const safeName = sanitizeArchiveRelPath(ent.archiveName);
      if (!safeName) continue;
      const nameBuf = Buffer.from(safeName, 'utf8');
      const ext = path.extname(safeName).toLowerCase();
      const useDeflate = !STORE_EXTS.has(ext);
      const method = useDeflate ? 8 : 0;

      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4); // version needed
      local.writeUInt16LE(0x0808, 6); // UTF-8 + data descriptor
      local.writeUInt16LE(method, 8);
      local.writeUInt16LE(0, 10);
      local.writeUInt16LE(0x21, 12);
      local.writeUInt32LE(0, 14); // crc (dans data descriptor)
      local.writeUInt32LE(0, 18); // compSize
      local.writeUInt32LE(0, 22); // uncompSize
      local.writeUInt16LE(nameBuf.length, 26);
      local.writeUInt16LE(0, 28);
      await writeStreamChunk(ws, local);
      await writeStreamChunk(ws, nameBuf);

      const { crc, uncompSize, compSize } = await streamFileIntoZip(ent.absPath, ws, useDeflate);

      const dd = Buffer.alloc(16);
      dd.writeUInt32LE(0x08074b50, 0);
      dd.writeUInt32LE(crc, 4);
      dd.writeUInt32LE(compSize, 8);
      dd.writeUInt32LE(uncompSize, 12);
      await writeStreamChunk(ws, dd);

      const cd = Buffer.alloc(46);
      cd.writeUInt32LE(0x02014b50, 0);
      cd.writeUInt16LE(20, 4);
      cd.writeUInt16LE(20, 6);
      cd.writeUInt16LE(0x0808, 8);
      cd.writeUInt16LE(method, 10);
      cd.writeUInt16LE(0, 12);
      cd.writeUInt16LE(0x21, 14);
      cd.writeUInt32LE(crc, 16);
      cd.writeUInt32LE(compSize, 20);
      cd.writeUInt32LE(uncompSize, 24);
      cd.writeUInt16LE(nameBuf.length, 28);
      cd.writeUInt16LE(0, 30);
      cd.writeUInt16LE(0, 32);
      cd.writeUInt16LE(0, 34);
      cd.writeUInt16LE(0, 36);
      cd.writeUInt32LE(0, 38);
      cd.writeUInt32LE(offset, 42);
      central.push(cd, nameBuf);

      offset += local.length + nameBuf.length + compSize + dd.length;
    }

    const centralBuf = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(0, 4);
    end.writeUInt16LE(0, 6);
    end.writeUInt16LE(central.length / 2, 8);
    end.writeUInt16LE(central.length / 2, 10);
    end.writeUInt32LE(centralBuf.length, 12);
    end.writeUInt32LE(offset, 16);
    end.writeUInt16LE(0, 20);

    await writeStreamChunk(ws, centralBuf);
    await writeStreamChunk(ws, end);
    await Promise.race([new Promise((res) => ws.end(res)), wsError]);
  } catch (e) {
    ws.destroy();
    await fsp.rm(outPath, { force: true }).catch(() => {});
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Création TAR / TAR.GZ en streaming (ustar + PAX si nom > 100 octets)
// ---------------------------------------------------------------------------
function makeTarHeader(name, size, typeFlag = '0') {
  const hdr = Buffer.alloc(512);
  const nameBuf = Buffer.from(name, 'utf8');
  nameBuf.copy(hdr, 0, 0, Math.min(100, nameBuf.length));
  hdr.write('0000644\0', 100, 'ascii');
  hdr.write('0000000\0', 108, 'ascii');
  hdr.write('0000000\0', 116, 'ascii');
  hdr.write(size.toString(8).padStart(11, '0') + '\0', 124, 'ascii');
  hdr.write(Math.floor(Date.now() / 1000).toString(8).padStart(11, '0') + '\0', 136, 'ascii');
  hdr.write('        ', 148, 'ascii'); // placeholder checksum
  hdr.write(typeFlag, 156, 'ascii');
  hdr.write('ustar\0', 257, 'ascii');
  hdr.write('00', 263, 'ascii');
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += hdr[i];
  hdr.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 'ascii');
  return hdr;
}

function makePaxPathBlock(relPath) {
  const body = `path=${relPath}\n`;
  let len = Buffer.byteLength(body, 'utf8') + 3;
  let rec = `${len} ${body}`;
  while (Buffer.byteLength(rec, 'utf8') !== len) {
    len = Buffer.byteLength(rec, 'utf8');
    rec = `${len} ${body}`;
  }
  const paxBuf = Buffer.from(rec, 'utf8');
  const hdr = makeTarHeader('PaxHeader/entry', paxBuf.length, 'x');
  const padLen = (512 - (paxBuf.length % 512)) % 512;
  return Buffer.concat([hdr, paxBuf, Buffer.alloc(padLen)]);
}

function streamRawFile(absPath, outStream) {
  return new Promise((resolve, reject) => {
    const rs = fs.createReadStream(absPath);
    let written = 0;
    rs.on('error', reject);
    rs.on('data', (chunk) => {
      written += chunk.length;
      if (!outStream.write(chunk)) {
        rs.pause();
        outStream.once('drain', () => rs.resume());
      }
    });
    rs.on('end', () => resolve(written));
  });
}

async function createTarFile(entries, outPath, gzip = false) {
  const fileWs = fs.createWriteStream(outPath);
  const sink = gzip ? zlib.createGzip({ level: 6 }) : fileWs;
  const donePromise = new Promise((resolve, reject) => {
    fileWs.once('finish', resolve);
    fileWs.once('error', reject);
    if (gzip) sink.once('error', reject);
  });
  if (gzip) sink.pipe(fileWs);

  try {
    for (const ent of entries) {
      const safeName = sanitizeArchiveRelPath(ent.archiveName);
      if (!safeName) continue;
      const st = await fsp.stat(ent.absPath);
      if (Buffer.byteLength(safeName, 'utf8') > 100) {
        await writeStreamChunk(sink, makePaxPathBlock(safeName));
      }
      await writeStreamChunk(sink, makeTarHeader(safeName, st.size, '0'));
      const written = await streamRawFile(ent.absPath, sink);
      const padLen = (512 - (written % 512)) % 512;
      if (padLen) await writeStreamChunk(sink, Buffer.alloc(padLen));
    }
    await writeStreamChunk(sink, Buffer.alloc(1024));
    sink.end();
    await donePromise;
  } catch (e) {
    sink.destroy();
    fileWs.destroy();
    await fsp.rm(outPath, { force: true }).catch(() => {});
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Création d'archive multi-formats (ZIP, TAR, TAR.GZ, 7Z, RAR)
// ---------------------------------------------------------------------------
async function stageEntries(entries, stageDir) {
  await fsp.mkdir(stageDir, { recursive: true });
  for (const ent of entries) {
    const safeName = sanitizeArchiveRelPath(ent.archiveName);
    if (!safeName) continue;
    const dst = ensureInside(stageDir, safeName);
    if (!dst) continue;
    await fsp.mkdir(path.dirname(dst), { recursive: true });
    try {
      await fsp.link(ent.absPath, dst);
    } catch {
      await fsp.copyFile(ent.absPath, dst);
    }
  }
}

async function createArchiveFromFiles(entries, outPath, format = 'zip', opts = {}) {
  if (!Array.isArray(entries) || !entries.length) {
    throw makeErr('Aucun fichier à archiver.', 400);
  }
  const fmt = normalizeTargetFormat(format);
  const password = String(opts.password || '');

  if (fmt === 'dlenc') {
    if (!password) {
      throw makeErr('Mot de passe requis pour créer une archive chiffrée .dlenc.', 400);
    }
    const tmpZip = path.join(path.dirname(outPath), `dlenc-src-${crypto.randomBytes(4).toString('hex')}.zip`);
    try {
      await createZipFile(entries, tmpZip);
      await vault.encryptArchiveFile(tmpZip, outPath, password);
      return { format: 'dlenc', ext: 'dlenc' };
    } finally {
      await fsp.rm(tmpZip, { force: true }).catch(() => {});
    }
  }
  if (fmt === 'zip' && !password) {
    await createZipFile(entries, outPath);
    return { format: 'zip', ext: 'zip' };
  }
  if (fmt === 'tar') {
    await createTarFile(entries, outPath, false);
    return { format: 'tar', ext: 'tar' };
  }
  if (fmt === 'tar.gz') {
    await createTarFile(entries, outPath, true);
    return { format: 'tar.gz', ext: 'tar.gz' };
  }

  const stageDir = path.join(path.dirname(outPath), `stage-${crypto.randomBytes(4).toString('hex')}`);
  try {
    await stageEntries(entries, stageDir);
    if (fmt === '7z' || (fmt === 'zip' && password)) {
      if (!SEVEN_ZIP_BIN) {
        throw makeErr(
          'Création .7z (ou ZIP chiffré) indisponible : installez 7zip sur le serveur.',
          501
        );
      }
      const args = ['a', fmt === 'zip' ? '-tzip' : '-t7z', '-y'];
      if (password) args.push(`-p${password}`);
      args.push(path.resolve(outPath), '.');
      const r = await runBin(SEVEN_ZIP_BIN, args, 600_000, stageDir);
      if (r.code !== 0) throw makeErr(`Échec de la création ${fmt} : ${r.stderr || r.stdout}`.slice(0, 260), 500);
      return { format: fmt, ext: fmt };
    }
    if (fmt === 'rar') {
      if (!RAR_BIN) {
        throw makeErr(
          'Création .rar indisponible sur ce serveur (binaire propriétaire rar requis). Utilisez ZIP, 7Z ou TAR.GZ.',
          501
        );
      }
      const r = await runBin(RAR_BIN, ['a', '-r', ...(password ? [`-p${password}`] : []), path.resolve(outPath), '.'], 600_000, stageDir);
      if (r.code !== 0) throw makeErr(`Échec de la création .rar : ${r.stderr || r.stdout}`.slice(0, 260), 500);
      return { format: 'rar', ext: 'rar' };
    }
  } finally {
    await fsp.rm(stageDir, { recursive: true, force: true }).catch(() => {});
  }
  throw makeErr(`Format cible non pris en charge : ${fmt}`, 400);
}

// ---------------------------------------------------------------------------
// Re-archivage / Conversion d'une archive vers un autre format
// ---------------------------------------------------------------------------
async function repackArchive(archivePath, workDir, targetFormat = 'zip', opts = {}) {
  const fmt = normalizeTargetFormat(targetFormat);
  const inDir = path.join(workDir, 'in');
  const extracted = await extractArchive(archivePath, inDir, opts);
  if (!extracted.files.length) {
    throw makeErr('Archive vide ou aucun fichier extractible.', 400);
  }
  const ext = fmt;
  const outPath = path.join(workDir, `repacked.${ext}`);
  const entries = extracted.files.map((f) => ({ absPath: f.absPath, archiveName: f.relPath }));
  await createArchiveFromFiles(entries, outPath, fmt, { password: opts.outPassword || '' });
  const st = await fsp.stat(outPath);
  return { outPath, fileCount: entries.length, size: st.size, ext, format: fmt };
}

module.exports = {
  ARCHIVE_EXTS,
  isArchiveFileName,
  archiveExt,
  normalizeTargetFormat,
  sanitizeArchiveRelPath,
  getCapabilities,
  extractArchive,
  createZipFile,
  createTarFile,
  createArchiveFromFiles,
  repackArchive,
};
