'use strict';

/**
 * Utilitaires partagés entre le navigateur SD (`lib/browser.js`) et HD (`lib/hd-browser.js`).
 */

const path = require('path');

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
const MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36';

// Anti-détection : exécuté dans chaque page AVANT son code, masque les signaux
// d'automatisation les plus courants (webdriver, plugins, langues, WebGL...).
function stealthScript() {
  try {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  } catch (e) {}
  try {
    Object.defineProperty(navigator, 'languages', { get: () => ['fr-FR', 'fr'] });
  } catch (e) {}
  try {
    Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
  } catch (e) {}
  try {
    window.chrome = window.chrome || { runtime: {} };
  } catch (e) {}
  try {
    const q = navigator.permissions && navigator.permissions.query;
    if (q) {
      navigator.permissions.query = (p) =>
        p && p.name === 'notifications'
          ? Promise.resolve({ state: Notification.permission })
          : q(p);
    }
  } catch (e) {}
  try {
    const gp = WebGLRenderingContext.prototype.getParameter;
    WebGLRenderingContext.prototype.getParameter = function (p) {
      if (p === 37445) return 'Intel Inc.';
      if (p === 37446) return 'Intel Iris OpenGL Engine';
      return gp.call(this, p);
    };
  } catch (e) {}
}

/** Convertit PROXY en option proxy Playwright (Chromium = socks5 sans auth). */
function torProxyFor(proxy) {
  return proxy ? { server: proxy.replace(/^socks5h/i, 'socks5').replace(/\/\/[^@/]*@/, '//') } : null;
}

/** Cookies Playwright -> fichier Netscape cookies.txt pour yt-dlp. */
function toNetscape(cookies) {
  const lines = ['# Netscape HTTP Cookie File', ''];
  for (const c of cookies || []) {
    const includeSub = c.domain && c.domain.startsWith('.') ? 'TRUE' : 'FALSE';
    const expires = Math.floor(c.expires && c.expires > 0 ? c.expires : 0);
    lines.push(
      [c.domain, includeSub, c.path || '/', c.secure ? 'TRUE' : 'FALSE', expires, c.name, c.value].join(
        '\t'
      )
    );
  }
  return lines.join('\n') + '\n';
}

/** Résout une saisie de barre d'adresse en URL ou requête DuckDuckGo. */
function resolveNavigationUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (!/\s/.test(s)) {
    if (/^(localhost(?::\d+)?(?:\/.*)?|(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)[\d.]+(?::\d+)?(?:\/.*)?)$/i.test(s)) {
      return 'http://' + s;
    }
    if (/^(?:(?:\d{1,3}\.){3}\d{1,3}|[a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::\d+)?(?:\/.*)?$/i.test(s)) {
      return 'https://' + s;
    }
  }
  return 'https://duckduckgo.com/?q=' + encodeURIComponent(s);
}

const AD_DOMAINS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adnxs.com',
  'taboola.com',
  'outbrain.com',
  'popads.net',
  'popcash.net',
  'exoclick.com',
  'trafficjunky.com',
  'juicyads.com',
  'propellerads.com',
  'adsterra.com',
  'hilltopads.net',
  'clickadu.com',
  'amazon-adsystem.com',
  'criteo.com',
  'pubmatic.com',
  'rubiconproject.com',
  'openx.net',
  'scorecardresearch.com',
  'hotjar.com',
  'mc.yandex.ru',
  'adservice.google.com',
  'pagead2.googlesyndication.com',
];

const SAFE_VIDEO_HOSTS = [
  'youtube.com',
  'youtu.be',
  'googlevideo.com',
  'ytimg.com',
  'vimeo.com',
  'dailymotion.com',
  'twitch.tv',
];

function hostMatches(host, domain) {
  return host === domain || host.endsWith('.' + domain);
}

/** Détermine si une requête réseau doit être bloquée par l'anti-pub / anti-popup. */
function isBlockedAdRequest(url, _resourceType) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return false;
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (SAFE_VIDEO_HOSTS.some((d) => hostMatches(host, d))) return false;
  return AD_DOMAINS.some((d) => hostMatches(host, d));
}

/** Détecte si une réponse HTTP correspond à un flux vidéo exploitable (HLS, DASH, MP4). */
function classifyMediaResponse(url, contentType = '', contentLength = 0) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null;
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  const pathname = u.pathname.toLowerCase();
  if (hostMatches(host, 'googlevideo.com') && pathname.includes('videoplayback')) return null;
  if (/\.(ts|m4s|aac|key|vtt|srt)$/i.test(pathname)) return null;

  const ctype = String(contentType || '').split(';')[0].trim().toLowerCase();
  const len = Number(contentLength) || 0;

  if (/\.m3u8$/i.test(pathname) || ctype === 'application/vnd.apple.mpegurl' || ctype === 'application/x-mpegurl') {
    return { kind: 'HLS', url, label: 'HLS (.m3u8)' };
  }
  if (/\.mpd$/i.test(pathname) || ctype === 'application/dash+xml') {
    return { kind: 'DASH', url, label: 'DASH (.mpd)' };
  }
  const extMatch = /\.(mp4|webm|m4v)$/i.exec(pathname);
  const typeMatch = /^video\/(mp4|webm|x-m4v)$/i.exec(ctype);
  if (extMatch || typeMatch) {
    if (len > 0 && len < 150 * 1024) return null;
    const ext = (extMatch ? extMatch[1] : typeMatch[1] === 'x-m4v' ? 'm4v' : typeMatch[1]).toUpperCase();
    return { kind: ext, url, label: `${ext}${len > 0 ? ' · ' + Math.round(len / (1024 * 1024)) + ' Mo' : ''}` };
  }
  return null;
}

/** Chemin de persistance des cookies / sessions navigateur d'un profil. */
function browserStatePath(mediaDir, profileId) {
  const safeId = String(profileId || 'default').replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
  return path.join(mediaDir, 'browser-sessions', `${safeId}.json`);
}

module.exports = {
  DESKTOP_UA,
  MOBILE_UA,
  stealthScript,
  torProxyFor,
  toNetscape,
  resolveNavigationUrl,
  isBlockedAdRequest,
  classifyMediaResponse,
  browserStatePath,
};
