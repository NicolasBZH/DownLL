'use strict';

/**
 * Authentification minimale par mot de passe partagé.
 *
 * - Activée seulement si AUTH_PASSWORD est définie (sinon app ouverte = comportement historique).
 * - Pas de base, pas de session serveur : un cookie HttpOnly signé HMAC suffit.
 */

const crypto = require('crypto');

function resolvePassword() {
  if (process.env.AUTH_PIN !== undefined) {
    const raw = String(process.env.AUTH_PIN).trim();
    if (['', '0', 'off', 'false', 'none'].includes(raw.toLowerCase())) return '';
    return raw;
  }
  if (process.env.AUTH_PASSWORD !== undefined) {
    return String(process.env.AUTH_PASSWORD);
  }
  return '4566';
}

const PASSWORD = resolvePassword();
// Secret de signature : explicite, sinon dérivé du mot de passe/PIN (stable entre redémarrages).
const SECRET =
  process.env.AUTH_SECRET ||
  (PASSWORD ? crypto.createHash('sha256').update(`downll:${PASSWORD}`).digest('hex') : '');
const COOKIE = 'downll_auth';
const TTL_MS = parseInt(process.env.AUTH_TTL_MS || String(30 * 24 * 3600 * 1000), 10); // 30 j
const enabled = () => !!PASSWORD;
const isPinMode = () => /^\d{4}$/.test(PASSWORD);
// Jeton d'API (extension navigateur) : explicite, sinon dérivé du secret (stable entre redémarrages).
const API_TOKEN =
  process.env.DOWNLL_TOKEN ||
  (PASSWORD && SECRET
    ? crypto.createHmac('sha256', SECRET).update('downll-extension-token').digest('hex').slice(0, 32)
    : '');
const apiToken = () => API_TOKEN;

function sign(exp) {
  const mac = crypto.createHmac('sha256', SECRET).update(String(exp)).digest('hex');
  return `${exp}.${mac}`;
}

function timingEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function verifyToken(token) {
  if (!token) return false;
  const dot = token.indexOf('.');
  if (dot < 0) return false;
  const exp = Number(token.slice(0, dot));
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  return timingEqual(token, sign(exp));
}

function parseCookies(header) {
  const out = {};
  (header || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > -1) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  });
  return out;
}

/** Vérifie l'auth d'une requête HTTP (ou d'un upgrade WebSocket : même objet `req`). */
function isAuthed(req) {
  if (!enabled()) return true;
  // Jeton d'API (extension) : en-tête x-downll-token.
  const tok = req.headers && req.headers['x-downll-token'];
  if (API_TOKEN && tok && timingEqual(tok, API_TOKEN)) return true;
  return verifyToken(parseCookies(req.headers && req.headers.cookie)[COOKIE]);
}

function checkPassword(pw) {
  return enabled() && timingEqual(pw, PASSWORD);
}

function isHttps(req) {
  if (!req) return false;
  if (req.secure) return true;
  const proto = String((req.headers && req.headers['x-forwarded-proto']) || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return proto === 'https';
}

function issueCookie(res, req) {
  const token = sign(Date.now() + TTL_MS);
  const sec = isHttps(req) ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(TTL_MS / 1000)}${sec}`
  );
}

function clearCookie(res, req) {
  const sec = isHttps(req) ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${sec}`);
}

module.exports = {
  enabled,
  isPinMode,
  apiToken,
  isAuthed,
  checkPassword,
  issueCookie,
  clearCookie,
  isHttps,
  parseCookies,
  timingEqual,
};
