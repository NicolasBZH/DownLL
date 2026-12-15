'use strict';

/**
 * Navigateur HD « + son » : Chromium sur écran virtuel Xvfb + ffmpeg (H.264/AAC).
 * Aligne le tactile CDP, le suivi multi-onglets, le nettoyage des profils
 * temporaires, l'anti-pub, le sniffer de flux et la persistance par profil.
 */

const { spawn } = require('child_process');
const crypto = require('crypto');
const fsp = require('fs/promises');
const path = require('path');
const torControl = require('./tor-control');
const {
  DESKTOP_UA,
  MOBILE_UA,
  stealthScript,
  torProxyFor,
  toNetscape,
  resolveNavigationUrl,
  isBlockedAdRequest,
  classifyMediaResponse,
  browserStatePath,
} = require('./browser-utils');

let playwright = null;
try {
  playwright = require('playwright');
} catch {
  playwright = null;
}

const HD_DISPLAY = process.env.HD_DISPLAY || ':100';
const HD_SINK = process.env.HD_SINK || 'hd';
const HD_W = parseInt(process.env.HD_WIDTH || '1280', 10);
const HD_H = parseInt(process.env.HD_HEIGHT || '720', 10);
const HD_CHROME = 80;
const HD_DISP_H = HD_H + HD_CHROME;
const IDLE_MS = parseInt(process.env.BROWSER_IDLE_MS || '300000', 10);
const NAV_TIMEOUT = parseInt(process.env.BROWSER_NAV_TIMEOUT_MS || '30000', 10);

const TOR_CONTROL = process.env.TOR_CONTROL || '';
const TOR_CONTROL_PASSWORD = process.env.TOR_CONTROL_PASSWORD || '';
const TOR_CTL_HOST = TOR_CONTROL.split(':')[0] || '';
const TOR_CTL_PORT = parseInt(TOR_CONTROL.split(':')[1] || '9051', 10);

function setup({ isAuthed, createDownloadJob, proxy, getProxy, tmpDir, mediaDir, resolveProfileId }) {
  if (!playwright || process.env.BROWSER_HEADFUL !== '1') {
    return { enabled: false };
  }
  const { WebSocketServer } = require('ws');
  const wss = new WebSocketServer({ noServer: true });
  const resolveProxy = () => (typeof getProxy === 'function' ? getProxy() : proxy);
  const hasControl = () => !!resolveProxy() && !!TOR_CONTROL && !!TOR_CONTROL_PASSWORD;
  let active = null;

  function handleUpgrade(req, socket, head) {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return false;
    }
    if (url.pathname !== '/ws/hd') return false;
    if (!isAuthed(req)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return true;
    }
    if (active) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
      socket.destroy();
      return true;
    }
    wss.handleUpgrade(req, socket, head, (ws) => startHd(ws, url, req));
    return true;
  }

  const sendJSON = (s, o) => s.ws.readyState === 1 && s.ws.send(JSON.stringify(o));

  function findTabByPage(s, page) {
    return s.tabs.find((t) => t.page === page) || null;
  }

  async function sendUrl(s) {
    if (!s.page || s.page.isClosed()) return;
    sendJSON(s, { type: 'url', url: s.page.url(), title: await s.page.title().catch(() => '') });
  }

  function sendStreams(s) {
    const tab = findTabByPage(s, s.page);
    sendJSON(s, { type: 'streams', streams: tab ? tab.streams : [] });
  }

  async function sendTabs(s) {
    const activeTab = findTabByPage(s, s.page);
    const list = [];
    for (const t of s.tabs) {
      if (t.page.isClosed()) continue;
      const title = await t.page.title().catch(() => '');
      const u = t.page.url();
      list.push({
        id: t.id,
        url: u,
        title: title || (u && u !== 'about:blank' ? u.replace(/^https?:\/\//i, '').slice(0, 32) : 'Nouvel onglet'),
      });
    }
    sendJSON(s, { type: 'tabs', activeId: activeTab ? activeTab.id : null, tabs: list });
  }

  function bindTabEvents(session, page) {
    let tab = findTabByPage(session, page);
    if (!tab) {
      tab = { id: session.nextTabId++, page, streams: [], bound: false };
      session.tabs.push(tab);
    }
    if (tab.bound) return tab;
    tab.bound = true;

    page.setDefaultNavigationTimeout(NAV_TIMEOUT);
    page.on('framenavigated', (f) => {
      if (f !== page.mainFrame()) return;
      tab.streams = [];
      sendTabs(session);
      if (session.page === page) {
        sendUrl(session);
        sendStreams(session);
      }
    });
    page.on('load', () => {
      sendTabs(session);
      if (session.page === page) sendUrl(session);
    });
    page.on('response', (res) => {
      try {
        const hdrs = res.headers();
        const hit = classifyMediaResponse(
          res.url(),
          hdrs['content-type'] || '',
          hdrs['content-length'] || 0
        );
        if (!hit) return;
        if (!tab.streams.some((st) => st.url === hit.url) && tab.streams.length < 15) {
          tab.streams.push(hit);
          if (session.page === page) sendStreams(session);
        }
      } catch {
        /* ignore */
      }
    });
    page.on('close', () => onPageClose(session, page));
    return tab;
  }

  async function attachPage(session, page) {
    if (session.cdp) {
      try {
        await session.cdp.detach();
      } catch {
        /* ignore */
      }
      session.cdp = null;
    }
    bindTabEvents(session, page);
    session.page = page;
    await page.bringToFront().catch(() => {});
    session.cdp = await session.ctx.newCDPSession(page);
    sendUrl(session);
    sendStreams(session);
    sendTabs(session);
  }

  async function onPageClose(session, page) {
    session.tabs = session.tabs.filter((t) => t.page !== page && !t.page.isClosed());
    if (session.closing) return;
    if (session.page !== page) {
      sendTabs(session);
      return;
    }
    const others = session.tabs.map((t) => t.page);
    try {
      if (others.length) {
        await attachPage(session, others[others.length - 1]);
      } else {
        const p = await session.ctx.newPage();
        await attachPage(session, p);
        await p.goto('about:blank').catch(() => {});
      }
    } catch {
      /* ignore */
    }
  }

  async function startHd(ws, url, req) {
    const activeProxy = resolveProxy();
    const tor = url.searchParams.get('tor') === '1' && !!activeProxy;
    const mobile = url.searchParams.get('mobile') === '1';
    const adblock = url.searchParams.get('adblock') !== '0';
    const persist = url.searchParams.get('persist') !== '0';
    const profileId = typeof resolveProfileId === 'function' ? resolveProfileId(req) : 'default';
    const stateFile = mediaDir && persist ? browserStatePath(mediaDir, profileId) : null;
    const profileDir = path.join(tmpDir, 'hd-profile-' + crypto.randomBytes(4).toString('hex'));

    const session = {
      ws,
      tor,
      mobile,
      adblock,
      persist,
      profileId,
      stateFile,
      profileDir,
      adBlockedCount: 0,
      ctx: null,
      page: null,
      cdp: null,
      tabs: [],
      nextTabId: 1,
      ff: null,
      idleTimer: null,
      closing: false,
    };
    active = session;
    const bump = () => {
      clearTimeout(session.idleTimer);
      session.idleTimer = setTimeout(() => closeHd(session), IDLE_MS);
    };

    try {
      const ctxOpts = {
        headless: false,
        ignoreDefaultArgs: ['--enable-automation'],
        env: { ...process.env, DISPLAY: HD_DISPLAY, PULSE_SINK: HD_SINK, PULSE_LATENCY_MSEC: '20', TZ: 'Europe/Paris' },
        viewport: null,
        locale: 'fr-FR',
        userAgent: mobile ? MOBILE_UA : DESKTOP_UA,
        hasTouch: true,
        args: [
          '--no-sandbox',
          '--disable-dev-shm-usage',
          '--disable-blink-features=AutomationControlled',
          '--window-position=0,0',
          `--window-size=${HD_W},${HD_DISP_H}`,
          '--autoplay-policy=no-user-gesture-required',
        ],
      };
      if (tor) ctxOpts.proxy = torProxyFor(activeProxy);
      session.ctx = await playwright.chromium.launchPersistentContext(profileDir, ctxOpts);
      await session.ctx.addInitScript(stealthScript).catch(() => {});

      if (stateFile) {
        try {
          const saved = JSON.parse(await fsp.readFile(stateFile, 'utf8'));
          if (saved && Array.isArray(saved.cookies) && saved.cookies.length) {
            await session.ctx.addCookies(saved.cookies).catch(() => {});
          }
        } catch {
          /* pas d'état précédent */
        }
      }

      await session.ctx.route('**/*', (route) => {
        const reqUrl = route.request().url();
        const rType = route.request().resourceType();
        if (session.adblock && isBlockedAdRequest(reqUrl, rType)) {
          session.adBlockedCount++;
          sendJSON(session, { type: 'ad-blocked', count: session.adBlockedCount });
          return route.abort().catch(() => {});
        }
        return route.continue().catch(() => {});
      });

      const firstPage = session.ctx.pages()[0] || (await session.ctx.newPage());
      await attachPage(session, firstPage);

      const chromeH = await firstPage
        .evaluate(() => Math.max(0, (window.outerHeight || 0) - (window.innerHeight || 0)))
        .catch(() => HD_CHROME);
      session.cropY = Math.min(Math.max(0, Math.round(chromeH) + 2), HD_DISP_H - HD_H);

      session.ctx.on('page', async (newPage) => {
        try {
          const initUrl = newPage.url();
          if (session.adblock && isBlockedAdRequest(initUrl, 'document')) {
            session.adBlockedCount++;
            sendJSON(session, { type: 'ad-blocked', count: session.adBlockedCount });
            await newPage.close().catch(() => {});
            return;
          }
          await attachPage(session, newPage);
        } catch {
          /* ignore */
        }
      });

      startFfmpeg(session);

      sendJSON(session, {
        type: 'ready',
        tor,
        canNewIp: tor && hasControl(),
        w: HD_W,
        h: HD_H,
        adblock: session.adblock,
        mobile: session.mobile,
        persist: session.persist,
      });
      sendUrl(session);
      sendTabs(session);
    } catch (e) {
      sendJSON(session, { type: 'error', message: 'HD : ' + e.message });
      return closeHd(session);
    }

    ws.on('message', (data, isBinary) => {
      bump();
      if (!isBinary) handleMsg(session, data).catch((e) => sendJSON(session, { type: 'error', message: e.message }));
    });
    ws.on('close', () => closeHd(session));
    ws.on('error', () => closeHd(session));
    bump();
  }

  function startFfmpeg(session) {
    const cropY = session.cropY || 0;
    const ff = spawn(
      'ffmpeg',
      [
        '-loglevel', 'error',
        '-probesize', '32',
        '-analyzeduration', '0',
        '-fflags', '+nobuffer+flush_packets',
        '-flags', 'low_delay',
        '-thread_queue_size', '64',
        '-f', 'x11grab', '-draw_mouse', '1', '-video_size', `${HD_W}x${HD_DISP_H}`, '-framerate', '30', '-i', HD_DISPLAY,
        '-thread_queue_size', '64',
        '-f', 'pulse', '-fragment_size', '256', '-i', `${HD_SINK}.monitor`,
        '-vf', `crop=${HD_W}:${HD_H}:0:${cropY}`,
        '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p',
        '-profile:v', 'baseline', '-g', '15', '-bf', '0',
        '-x264-params', 'sliced-threads=1:sync-lookahead=0:bframes=0:rc-lookahead=0',
        '-c:a', 'aac', '-b:a', '128k', '-ar', '44100',
        '-max_interleave_delta', '0',
        '-movflags', '+frag_keyframe+empty_moov+default_base_moof',
        '-frag_duration', '30000',
        '-flush_packets', '1',
        '-f', 'mp4', 'pipe:1',
      ],
      { env: { ...process.env, PULSE_LATENCY_MSEC: '20' }, windowsHide: true }
    );
    session.ff = ff;
    ff.stdout.on('data', (chunk) => {
      if (session.ws.readyState === 1 && session.ws.bufferedAmount < 4 * 1024 * 1024) {
        try {
          session.ws.send(chunk);
        } catch {
          /* socket fermé */
        }
      }
    });
    ff.stderr.on('data', () => {});
    ff.on('close', () => {
      if (!session.closing) closeHd(session);
    });
  }

  async function handleMsg(session, data) {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }
    const page = session.page;
    if (!page) return;
    switch (msg.type) {
      case 'navigate': {
        const target = resolveNavigationUrl(msg.url);
        if (!target) break;
        await page.goto(target, { waitUntil: 'domcontentloaded' }).catch((e) =>
          sendJSON(session, { type: 'error', message: 'Navigation : ' + e.message })
        );
        break;
      }
      case 'back':
        await page.goBack().catch(() => {});
        break;
      case 'forward':
        await page.goForward().catch(() => {});
        break;
      case 'reload':
        await page.reload().catch(() => {});
        break;
      case 'tab-new': {
        const p = await session.ctx.newPage();
        await attachPage(session, p);
        if (msg.url) {
          const target = resolveNavigationUrl(msg.url);
          if (target) await p.goto(target, { waitUntil: 'domcontentloaded' }).catch(() => {});
        }
        break;
      }
      case 'tab-switch': {
        const tab = session.tabs.find((t) => t.id === msg.id && !t.page.isClosed());
        if (tab) await attachPage(session, tab.page);
        break;
      }
      case 'tab-close': {
        const tab = session.tabs.find((t) => t.id === msg.id && !t.page.isClosed());
        if (tab) await tab.page.close().catch(() => {});
        break;
      }
      case 'adblock':
        session.adblock = !!msg.enabled;
        sendJSON(session, { type: 'adblock', enabled: session.adblock, count: session.adBlockedCount });
        break;
      case 'clear-cookies': {
        await session.ctx.clearCookies().catch(() => {});
        for (const t of session.tabs) {
          if (!t.page.isClosed()) {
            await t.page.evaluate(() => {
              try { localStorage.clear(); sessionStorage.clear(); } catch {}
            }).catch(() => {});
          }
        }
        if (mediaDir) {
          await fsp.rm(browserStatePath(mediaDir, session.profileId), { force: true }).catch(() => {});
        }
        sendJSON(session, { type: 'cookies-cleared' });
        break;
      }
      case 'mouse':
        await handleMouse(session, msg);
        break;
      case 'wheel':
        await page.mouse.wheel(msg.dx || 0, msg.dy || 0).catch(() => {});
        break;
      case 'touch':
        await handleTouch(session, msg);
        break;
      case 'text':
        await page.keyboard.insertText(String(msg.text || '')).catch(() => {});
        break;
      case 'key':
        await page.keyboard.press(String(msg.key || '')).catch(() => {});
        break;
      case 'download':
        await handleDownload(session, msg);
        break;
      case 'newip':
        await handleNewIp(session);
        break;
    }
  }

  async function handleMouse(session, msg) {
    const m = session.page.mouse;
    const x = Math.round(Math.min(1, Math.max(0, msg.fx || 0)) * HD_W);
    const y = Math.round(Math.min(1, Math.max(0, msg.fy || 0)) * HD_H);
    const button = msg.button === 'right' ? 'right' : msg.button === 'middle' ? 'middle' : 'left';
    if (msg.action === 'move') await m.move(x, y).catch(() => {});
    else if (msg.action === 'down') {
      await m.move(x, y).catch(() => {});
      await m.down({ button }).catch(() => {});
    } else if (msg.action === 'up') await m.up({ button }).catch(() => {});
    else if (msg.action === 'click') {
      await m.move(x, y).catch(() => {});
      await m.down({ button }).catch(() => {});
      await m.up({ button }).catch(() => {});
    }
  }

  async function handleTouch(session, msg) {
    if (!session.cdp) return;
    const map = { start: 'touchStart', move: 'touchMove', end: 'touchEnd', cancel: 'touchCancel' };
    const type = map[msg.phase];
    if (!type) return;
    const touchPoints =
      type === 'touchEnd' || type === 'touchCancel'
        ? []
        : (msg.points || []).map((p) => ({
            x: Math.round(Math.min(1, Math.max(0, p.fx || 0)) * HD_W),
            y: Math.round(Math.min(1, Math.max(0, p.fy || 0)) * HD_H),
            id: p.id | 0,
          }));
    await session.cdp.send('Input.dispatchTouchEvent', { type, touchPoints }).catch(() => {});
  }

  async function handleDownload(session, msg = {}) {
    const pageUrl = session.page.url();
    const targetUrl = msg.url && /^https?:\/\//i.test(String(msg.url)) ? String(msg.url) : pageUrl;
    if (!/^https?:\/\//i.test(targetUrl)) {
      sendJSON(session, { type: 'error', message: 'Aucune page à télécharger.' });
      return;
    }
    const referer = msg.url && /^https?:\/\//i.test(pageUrl) ? pageUrl : null;
    let cookiesFile = null;
    try {
      const cookies = await session.ctx.cookies();
      if (cookies.length) {
        cookiesFile = path.join(tmpDir, `cookies-${crypto.randomBytes(6).toString('hex')}.txt`);
        await fsp.writeFile(cookiesFile, toNetscape(cookies));
      }
    } catch {
      /* sans cookies */
    }
    const pageTitle = await session.page.title().catch(() => '');
    const job = createDownloadJob({
      url: targetUrl,
      quality: typeof msg.quality === 'string' ? msg.quality : 'best',
      proxy: session.tor,
      cookiesFile,
      subtitles: !!msg.subtitles,
      ownerId: session.profileId,
      referer,
    });
    const target = msg.target === 'device' ? 'device' : 'server';
    if (pageTitle && pageTitle.trim()) job.title = pageTitle.trim().slice(0, 200);
    sendJSON(session, {
      type: 'download-started',
      jobId: job.id,
      url: targetUrl,
      target,
      title: job.title || '',
    });
  }

  async function handleNewIp(session) {
    if (!session.tor || !hasControl()) {
      sendJSON(session, { type: 'error', message: 'Changement d’IP indisponible (Tor requis).' });
      return;
    }
    try {
      await torControl.newIdentity({ host: TOR_CTL_HOST, port: TOR_CTL_PORT, password: TOR_CONTROL_PASSWORD });
      await session.page.reload().catch(() => {});
      sendJSON(session, { type: 'newip', ok: true });
    } catch (e) {
      sendJSON(session, { type: 'error', message: 'Tor : ' + e.message });
    }
  }

  async function closeHd(session) {
    if (session.closing) return;
    session.closing = true;
    if (active === session) active = null;
    clearTimeout(session.idleTimer);
    if (session.stateFile && session.ctx) {
      try {
        await fsp.mkdir(path.dirname(session.stateFile), { recursive: true });
        await session.ctx.storageState({ path: session.stateFile });
      } catch {
        /* ignore */
      }
    }
    try {
      if (session.ff) session.ff.kill('SIGKILL');
    } catch {
      /* ignore */
    }
    try {
      if (session.ctx) await session.ctx.close();
    } catch {
      /* ignore */
    }
    if (session.profileDir) {
      await fsp.rm(session.profileDir, { recursive: true, force: true }).catch(() => {});
    }
    try {
      session.ws.close();
    } catch {
      /* ignore */
    }
  }

  async function shutdown() {
    if (active) await closeHd(active);
  }

  return { enabled: true, handleUpgrade, shutdown };
}

module.exports = { setup, available: !!playwright };
