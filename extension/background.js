'use strict';

/**
 * Service worker MV3 — détecteur de flux vidéo par onglet.
 * Repère HLS (.m3u8), DASH (.mpd), vidéos directes (.mp4/.webm/.m4v) et
 * lecteurs embarqués (Vimeo, Mux, Cloudflare Stream, Bunny, Dailymotion, Wistia).
 */

const STORE_KEY = 'downll_tab_streams';
const MAX_PER_TAB = 20;

const EMBED_RE = [
  /player\.vimeo\.com\/video\/\d+/i,
  /stream\.mux\.com\/[^/?#]+/i,
  /cloudflarestream\.com\/[^/?#]+/i,
  /iframe\.mediadelivery\.net\/(?:embed|play)\//i,
  /dailymotion\.com\/embed\/video\//i,
  /fast\.wistia\.(?:net|com)\/embed\/iframe\//i,
];

function classifyStream(url, contentType = '', contentLength = 0) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null;
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  const pathname = u.pathname.toLowerCase();
  if (host.endsWith('googlevideo.com') && pathname.includes('videoplayback')) return null;
  if (/\.(ts|m4s|aac|key|vtt|srt|jpg|jpeg|png|webp|gif|svg|css|js|woff2?)$/i.test(pathname)) return null;

  for (const re of EMBED_RE) {
    if (re.test(url)) {
      return { kind: 'EMBED', url, label: 'Lecteur vidéo', size: 0 };
    }
  }

  const ctype = String(contentType || '').split(';')[0].trim().toLowerCase();
  const len = Number(contentLength) || 0;

  if (/\.m3u8$/i.test(pathname) || ctype === 'application/vnd.apple.mpegurl' || ctype === 'application/x-mpegurl') {
    return { kind: 'HLS', url, label: 'HLS (.m3u8)', size: len };
  }
  if (/\.mpd$/i.test(pathname) || ctype === 'application/dash+xml') {
    return { kind: 'DASH', url, label: 'DASH (.mpd)', size: len };
  }
  const extMatch = /\.(mp4|webm|m4v)$/i.exec(pathname);
  const typeMatch = /^video\/(mp4|webm|x-m4v)$/i.exec(ctype);
  if (extMatch || typeMatch) {
    if (len > 0 && len < 150 * 1024) return null;
    const ext = (extMatch ? extMatch[1] : typeMatch[1] === 'x-m4v' ? 'm4v' : typeMatch[1]).toUpperCase();
    const sizeLabel = len > 0 ? ` · ${Math.max(1, Math.round(len / (1024 * 1024)))} Mo` : '';
    return { kind: ext, url, label: `${ext}${sizeLabel}`, size: len };
  }
  return null;
}

const memCache = new Map();

async function getTabStreams(tabId) {
  if (memCache.has(tabId)) return memCache.get(tabId);
  try {
    const data = await chrome.storage.session.get(STORE_KEY);
    const all = data[STORE_KEY] || {};
    const list = Array.isArray(all[String(tabId)]) ? all[String(tabId)] : [];
    memCache.set(tabId, list);
    return list;
  } catch {
    return [];
  }
}

async function setTabStreams(tabId, list) {
  memCache.set(tabId, list);
  try {
    const data = await chrome.storage.session.get(STORE_KEY);
    const all = data[STORE_KEY] || {};
    if (list.length) all[String(tabId)] = list;
    else delete all[String(tabId)];
    await chrome.storage.session.set({ [STORE_KEY]: all });
  } catch {}
  try {
    await chrome.action.setBadgeText({ tabId, text: list.length ? String(list.length) : '' });
    if (list.length) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#ff0000' });
    }
  } catch {}
}

async function recordStream(tabId, hit) {
  if (!tabId || tabId < 0 || !hit) return;
  const list = [...(await getTabStreams(tabId))];
  const existingIdx = list.findIndex((x) => x.url === hit.url);
  if (existingIdx >= 0) {
    if (hit.size > 0 && !(list[existingIdx].size > 0)) {
      list[existingIdx] = hit;
      await setTabStreams(tabId, list);
    }
    return;
  }
  if (list.length >= MAX_PER_TAB) return;
  list.push(hit);
  await setTabStreams(tabId, list);
}

chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    if (details.tabId < 0) return;
    const hit = classifyStream(details.url);
    if (hit) recordStream(details.tabId, hit);
  },
  { urls: ['<all_urls>'] }
);

chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    if (details.tabId < 0 || details.statusCode < 200 || details.statusCode >= 400) return;
    const hdrs = details.responseHeaders || [];
    let ctype = '';
    let clen = 0;
    for (const h of hdrs) {
      const name = String(h.name || '').toLowerCase();
      if (name === 'content-type') ctype = h.value || '';
      else if (name === 'content-length') clen = Number(h.value) || 0;
    }
    const hit = classifyStream(details.url, ctype, clen);
    if (hit) recordStream(details.tabId, hit);
  },
  { urls: ['<all_urls>'] },
  ['responseHeaders']
);

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url) {
    setTabStreams(tabId, []);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  setTabStreams(tabId, []);
  memCache.delete(tabId);
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== 'get-streams') return;
  getTabStreams(msg.tabId).then((streams) => sendResponse({ streams }));
  return true;
});
