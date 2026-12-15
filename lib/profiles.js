'use strict';

/**
 * Gestion des profils utilisateurs pour DownLL Tube.
 *
 * - Chaque profil dispose d'un nom, d'une couleur, d'un mot de passe optionnel
 *   (haché via scrypt) et d'une vidéothèque isolée (via ownerId / sharedWith).
 * - Persistance locale dans <MEDIA_DIR>/profiles.json sans base externe.
 * - Sélection mémorisée par cookie HttpOnly signé HMAC (`downll_profile`).
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const auth = require('./auth');

const COLORS = [
  '#ff0000',
  '#3ea6ff',
  '#2ba640',
  '#f59e0b',
  '#a855f7',
  '#ec4899',
  '#14b8a6',
  '#f97316',
];

const COOKIE_NAME = 'downll_profile';
const TTL_MS = 30 * 24 * 3600 * 1000; // 30 jours

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored) return true;
  if (typeof password !== 'string' || !password.length) return false;
  const parts = String(stored).split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  try {
    const actual = crypto.scryptSync(password, salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function toPublic(p) {
  return {
    id: p.id,
    name: p.name,
    color: p.color,
    hasPassword: !!p.passwordHash,
    isDefault: p.id === 'default',
    createdAt: p.createdAt,
  };
}

function createProfileStore(mediaDir, authSecret = '') {
  const filePath = path.join(mediaDir, 'profiles.json');
  let state = { cookieSecret: '', profiles: [] };

  function ensureDefault() {
    let def = state.profiles.find((p) => p.id === 'default');
    if (!def) {
      def = {
        id: 'default',
        name: 'Principal',
        color: COLORS[0],
        passwordHash: null,
        pwVersion: 0,
        createdAt: Date.now(),
      };
      state.profiles.unshift(def);
      return true;
    }
    return false;
  }

  function save() {
    fs.mkdirSync(mediaDir, { recursive: true });
    const tmp = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
  }

  function load() {
    let dirty = false;
    if (fs.existsSync(filePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (parsed && Array.isArray(parsed.profiles)) {
          state = {
            cookieSecret: typeof parsed.cookieSecret === 'string' ? parsed.cookieSecret : '',
            profiles: parsed.profiles
              .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
              .map((p) => ({
                id: String(p.id).replace(/[^a-zA-Z0-9_-]/g, '') || 'default',
                name: String(p.name).trim().slice(0, 32) || 'Profil',
                color: COLORS.includes(p.color) ? p.color : COLORS[0],
                passwordHash: typeof p.passwordHash === 'string' && p.passwordHash ? p.passwordHash : null,
                pwVersion: Number.isFinite(p.pwVersion) ? p.pwVersion : 0,
                createdAt: Number.isFinite(p.createdAt) ? p.createdAt : Date.now(),
              })),
          };
        }
      } catch {
        dirty = true;
      }
    } else {
      dirty = true;
    }
    if (!state.cookieSecret) {
      state.cookieSecret = crypto.randomBytes(32).toString('hex');
      dirty = true;
    }
    if (ensureDefault()) dirty = true;
    if (dirty && fs.existsSync(mediaDir)) {
      try {
        save();
      } catch {
        /* ignore si dossier non accessible */
      }
    }
  }

  load();

  function signKey() {
    return `${state.cookieSecret}:${authSecret}`;
  }

  function signToken(profile, exp) {
    const payload = `${profile.id}.${profile.pwVersion || 0}.${exp}`;
    const mac = crypto.createHmac('sha256', signKey()).update(payload).digest('hex');
    return `${payload}.${mac}`;
  }

  function verifyToken(token) {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 4) return null;
    const [id, verStr, expStr, mac] = parts;
    const exp = Number(expStr);
    const ver = Number(verStr);
    if (!Number.isFinite(exp) || exp < Date.now() || !Number.isFinite(ver)) return null;
    const p = get(id);
    if (!p || Number(p.pwVersion || 0) !== ver) return null;
    const expected = signToken(p, exp);
    if (!auth.timingEqual(token, expected)) return null;
    return p;
  }

  function get(id) {
    return state.profiles.find((p) => p.id === id) || null;
  }

  function has(id) {
    return !!get(id);
  }

  function listPublic() {
    return state.profiles.map(toPublic);
  }

  function nextColor() {
    const used = new Set(state.profiles.map((p) => p.color));
    return COLORS.find((c) => !used.has(c)) || COLORS[state.profiles.length % COLORS.length];
  }

  function create({ name, color, password } = {}) {
    const cleanName = String(name || '').trim().slice(0, 32);
    if (!cleanName) return { error: 'Nom de profil requis.', status: 400 };
    if (state.profiles.length >= 24) return { error: 'Nombre maximal de profils atteint (24).', status: 400 };
    if (state.profiles.some((p) => p.name.toLowerCase() === cleanName.toLowerCase())) {
      return { error: 'Un profil porte déjà ce nom.', status: 409 };
    }
    const cleanColor = COLORS.includes(color) ? color : nextColor();
    const pw = typeof password === 'string' ? password : '';
    if (pw.length > 128) return { error: 'Mot de passe trop long.', status: 400 };
    const profile = {
      id: `p_${crypto.randomBytes(6).toString('hex')}`,
      name: cleanName,
      color: cleanColor,
      passwordHash: pw ? hashPassword(pw) : null,
      pwVersion: pw ? 1 : 0,
      createdAt: Date.now(),
    };
    state.profiles.push(profile);
    save();
    return { profile: toPublic(profile), raw: profile };
  }

  function update(id, { name, color, password, currentPassword } = {}, { authenticatedId = null } = {}) {
    const p = get(id);
    if (!p) return { error: 'Profil introuvable.', status: 404 };
    const wantsPasswordChange = password !== undefined;
    const hasPw = !!p.passwordHash;
    if (hasPw) {
      if (wantsPasswordChange) {
        if (!verifyPassword(currentPassword, p.passwordHash)) {
          return { error: 'Mot de passe actuel incorrect.', status: 403 };
        }
      } else if (authenticatedId !== p.id && !verifyPassword(currentPassword, p.passwordHash)) {
        return { error: 'Mot de passe requis pour modifier ce profil.', status: 403 };
      }
    }
    if (typeof name === 'string') {
      const cleanName = name.trim().slice(0, 32);
      if (!cleanName) return { error: 'Nom de profil invalide.', status: 400 };
      if (state.profiles.some((o) => o.id !== p.id && o.name.toLowerCase() === cleanName.toLowerCase())) {
        return { error: 'Un autre profil porte déjà ce nom.', status: 409 };
      }
      p.name = cleanName;
    }
    if (typeof color === 'string' && COLORS.includes(color)) {
      p.color = color;
    }
    let pwChanged = false;
    if (wantsPasswordChange) {
      const pw = password == null ? '' : String(password);
      if (pw.length > 128) return { error: 'Mot de passe trop long.', status: 400 };
      p.passwordHash = pw ? hashPassword(pw) : null;
      p.pwVersion = (p.pwVersion || 0) + 1;
      pwChanged = true;
    }
    save();
    return { profile: toPublic(p), raw: p, pwChanged };
  }

  function remove(id, { password } = {}) {
    if (id === 'default') return { error: 'Le profil principal ne peut pas être supprimé.', status: 400 };
    const idx = state.profiles.findIndex((p) => p.id === id);
    if (idx < 0) return { error: 'Profil introuvable.', status: 404 };
    const p = state.profiles[idx];
    if (p.passwordHash && !verifyPassword(password, p.passwordHash)) {
      return { error: 'Mot de passe du profil incorrect.', status: 403 };
    }
    state.profiles.splice(idx, 1);
    save();
    return { ok: true, deletedId: id };
  }

  function verifyProfilePassword(id, password) {
    const p = get(id);
    if (!p) return false;
    return verifyPassword(password, p.passwordHash);
  }

  function resolveFromRequest(req) {
    const cookies = auth.parseCookies(req && req.headers && req.headers.cookie);
    const token = cookies[COOKIE_NAME];
    const matched = verifyToken(token);
    if (matched) {
      return { id: matched.id, profile: toPublic(matched), locked: false, hasCookie: true };
    }
    const def = get('default');
    if (def && !def.passwordHash) {
      return { id: def.id, profile: toPublic(def), locked: false, hasCookie: false };
    }
    return { id: null, profile: null, locked: true, hasCookie: false };
  }

  function setCookieHeader(res, value) {
    if (typeof res.append === 'function') res.append('Set-Cookie', value);
    else res.setHeader('Set-Cookie', value);
  }

  function issueCookie(res, req, profileOrId) {
    const p = typeof profileOrId === 'string' ? get(profileOrId) : get(profileOrId && profileOrId.id);
    if (!p) return;
    const token = signToken(p, Date.now() + TTL_MS);
    const sec = auth.isHttps(req) ? '; Secure' : '';
    setCookieHeader(
      res,
      `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(TTL_MS / 1000)}${sec}`
    );
  }

  function clearCookie(res, req) {
    const sec = auth.isHttps(req) ? '; Secure' : '';
    setCookieHeader(res, `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${sec}`);
  }

  return {
    COLORS,
    listPublic,
    get,
    has,
    create,
    update,
    remove,
    verifyProfilePassword,
    resolveFromRequest,
    issueCookie,
    clearCookie,
  };
}

module.exports = { createProfileStore, COLORS };
