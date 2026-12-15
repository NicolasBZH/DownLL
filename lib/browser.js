'use strict';

/**
 * Navigateur distant intégré (SD — frames JPEG via screencast CDP).
 *
 * Prend en charge : multi-onglets, anti-pub / anti-popups, sniffer de flux
 * vidéo (.m3u8/.mpd/.mp4), sessions persistantes par profil (ou mode privé),
 * vue Mobile / PC, recherche web intelligente, Tor et tactile natif.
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

const MAX_SESSIONS = parseInt(process.env.MAX_BROWSER_SESSIONS || '2', 10);
const IDLE_MS = parseInt(process.env.BROWSER_IDLE_MS || '300000', 10); // 5 min
const NAV_TIMEOUT = parseInt(process.env.BROWSER_NAV_TIMEOUT_MS || '30000', 10);

const TOR_CONTROL = process.env.TOR_CONTROL || '';
const TOR_CONTROL_PASSWORD = process.env.TOR_CONTROL_PASSWORD || '';
const TOR_CTL_HOST = TOR_CONTROL.split(':')[0] || '';
const TOR_CTL_PORT = parseInt(TOR_CONTROL.split(':')[1] || '9051', 10);

const QUALITY = {
  low: { minSide: 540, quality: 45, everyNth: 2 },
  auto: { minSide: 720, quality: 62, everyNth: 1 },
  high: { minSide: 960, quality: 80, everyNth: 1 },
};
const MAX_DIM = 1920;
const HD_SINK = process.env.HD_SINK || 'hd';
const CAN_AUDIO = process.env.BROWSER_HEADFUL === '1' && !!process.env.PULSE_SERVER;

function setup({ isAuthed, createDownloadJob, proxy, getProxy, tmpDir, mediaDir, resolveProfileId }) {
  if (!playwright) {
    console.log('Navigateur intégré désactivé (playwright non installé).');
    return { enabled: false };
  }
  const { WebSocketServer } = require('ws');
  const wss = new WebSocketServer({ noServer: true });
  const resolveProxy = () => (typeof getProxy === 'function' ? getProxy() : proxy);
  const hasControl = () => !!resolveProxy() && !!TOR_CONTROL && !!TOR_CONTROL_PASSWORD;

  let browser = null;
  let launching = null;
  const sessions = new Set();

  async function getBrowser() {
    if (browser) return browser;
    if (!launching) {
      const headful = process.env.BROWSER_HEADFUL === '1';
      const args = [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-blink-features=AutomationControlled',
      ];
      if (headful) args.push('--autoplay-policy=no-user-gesture-required');
      const launchOpts = {
        headless: !headful,
        ignoreDefaultArgs: ['--enable-automation'],
        args,
      };
      if (headful) {
        launchOpts.env = { ...process.env, PULSE_SINK: HD_SINK, PULSE_LATENCY_MSEC: '20' };
      }
      launching = playwright.chromium
        .launch(launchOpts)
        .then((b) => {
          browser = b;
          launching = null;
          b.on('disconnected', () => {
            browser = null;
          });
          return b;
        });
    }
    return launching;
  }

  function handleUpgrade(req, socket, head) {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return false;
    }
    if (url.pathname !== '/ws/browser') return false;
    if (!isAuthed(req)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return true;
    }
    if (sessions.size >= MAX_SESSIONS) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
      socket.destroy();
      return true;
    }
    wss.handleUpgrade(req, socket, head, (ws) => handleConnection(ws, url, req));
    return true;
  }

  function sendJSON(session, obj) {
    if (session.ws.readyState === 1) session.ws.send(JSON.stringify(obj));
  }

  function findTabByPage(session, page) {
    return session.tabs.find((t) => t.page === page) || null;
  }

  async function sendUrl(session) {
    if (!session.page || session.page.isClosed()) return;
    sendJSON(session, {
      type: 'url',
      url: session.page.url(),
      title: await session.page.title().catch(() => ''),
    });
  }

  function sendStreams(session) {
    const tab = findTabByPage(session, session.page);
    sendJSON(session, { type: 'streams', streams: tab ? tab.streams : [] });
  }

  async function sendTabs(session) {
    const activeTab = findTabByPage(session, session.page);
    const list = [];
    for (const t of session.tabs) {
      if (t.page.isClosed()) continue;
      const title = await t.page.title().catch(() => '');
      const u = t.page.url();
      list.push({
        id: t.id,
        url: u,
        title: title || (u && u !== 'about:blank' ? u.replace(/^https?:\/\//i, '').slice(0, 32) : 'Nouvel onglet'),
      });
    }
    sendJSON(session, { type: 'tabs', activeId: activeTab ? activeTab.id : null, tabs: list });
  }

  async function startScreencast(session) {
    const q = QUALITY[session.qualityLevel] || QUALITY.auto;
    await session.cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: q.quality,
      maxWidth: session.width,
      maxHeight: session.height,
      everyNthFrame: q.everyNth,
    });
  }

  function stopAudioStream(session) {
    if (session.audioProc) {
      try {
        session.audioProc.kill('SIGKILL');
      } catch {}
      session.audioProc = null;
    }
    session.audioEnabled = false;
  }

  function startAudioStream(session) {
    if (!CAN_AUDIO || session.closing || session.audioProc) return;
    session.audioEnabled = true;
    let carry = Buffer.alloc(0);
    const ff = spawn(
      'ffmpeg',
      [
        '-loglevel', 'error',
        '-fflags', 'nobuffer',
        '-flags', 'low_delay',
        '-f', 'pulse',
        '-fragment_size', '256',
        '-i', `${HD_SINK}.monitor`,
        '-ac', '2',
        '-ar', '24000',
        '-f', 's16le',
        'pipe:1',
      ],
      { env: { ...process.env, PULSE_LATENCY_MSEC: '20' }, windowsHide: true }
    );
    session.audioProc = ff;
    ff.stdout.on('data', (chunk) => {
      if (session.closing || !session.audioEnabled || session.ws.readyState !== 1) return;
      const combined = carry.length ? Buffer.concat([carry, chunk]) : chunk;
      const alignedLen = combined.length - (combined.length % 4);
      carry = combined.subarray(alignedLen);
      if (alignedLen <= 0 || session.ws.bufferedAmount > 256 * 1024) return;
      try {
        const pkt = Buffer.allocUnsafe(1 + alignedLen);
        pkt[0] = 0x02;
        combined.copy(pkt, 1, 0, alignedLen);
        session.ws.send(pkt);
      } catch {}
    });
    ff.on('error', () => {
      if (session.audioProc === ff) session.audioProc = null;
    });
    ff.on('close', () => {
      if (session.audioProc === ff) session.audioProc = null;
    });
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
        if (!tab.streams.some((s) => s.url === hit.url) && tab.streams.length < 15) {
          tab.streams.push(hit);
          if (session.page === page) sendStreams(session);
        }
      } catch {
        /* réponse ignorée */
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
    await page.setViewportSize({ width: session.width, height: session.height }).catch(() => {});
    const cdp = await session.context.newCDPSession(page);
    session.cdp = cdp;
    cdp.on('Page.screencastFrame', async (frame) => {
      if (session.cdp !== cdp || session.closing) return;
      try {
        await cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId });
      } catch {
        /* ignore */
      }
      if (session.ws.readyState !== 1 || session.ws.bufferedAmount > 512 * 1024) return;
      try {
        const raw = Buffer.from(frame.data, 'base64');
        const pkt = Buffer.allocUnsafe(1 + raw.length);
        pkt[0] = 0x01;
        raw.copy(pkt, 1);
        session.ws.send(pkt);
      } catch {
        /* socket fermé */
      }
    });
    await startScreencast(session);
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
        const p = await session.context.newPage();
        await attachPage(session, p);
        await p.goto('about:blank').catch(() => {});
      }
    } catch {
      /* ignore */
    }
  }

  async function handleConnection(ws, url, req) {
    const activeProxy = resolveProxy();
    const tor = url.searchParams.get('tor') === '1' && !!activeProxy;
    const mobile = url.searchParams.get('mobile') === '1';
    const adblock = url.searchParams.get('adblock') !== '0';
    const persist = url.searchParams.get('persist') !== '0';
    const profileId = typeof resolveProfileId === 'function' ? resolveProfileId(req) : 'default';
    const stateFile = mediaDir && persist ? browserStatePath(mediaDir, profileId) : null;

    const session = {
      ws,
      tor,
      mobile,
      adblock,
      persist,
      profileId,
      stateFile,
      adBlockedCount: 0,
      context: null,
      page: null,
      cdp: null,
      audioProc: null,
      audioEnabled: false,
      tabs: [],
      nextTabId: 1,
      idleTimer: null,
      closing: false,
      dispW: mobile ? 412 : 1024,
      dispH: mobile ? 780 : 640,
      width: mobile ? 412 : 1280,
      height: mobile ? 780 : 720,
      qualityLevel: 'auto',
    };
    sessions.add(session);

    const bumpIdle = () => {
      clearTimeout(session.idleTimer);
      session.idleTimer = setTimeout(() => closeSession(session), IDLE_MS);
    };

    try {
      const b = await getBrowser();
      const ctxOpts = {
        viewport: { width: session.width, height: session.height },
        locale: 'fr-FR',
        timezoneId: 'Europe/Paris',
        userAgent: mobile ? MOBILE_UA : DESKTOP_UA,
        isMobile: mobile,
        hasTouch: true,
      };
      if (tor) ctxOpts.proxy = torProxyFor(activeProxy);
      if (stateFile) {
        try {
          await fsp.access(stateFile);
          ctxOpts.storageState = stateFile;
        } catch {
          /* pas de session précédente */
        }
      }
      session.context = await b.newContext(ctxOpts);
      await session.context.addInitScript(stealthScript).catch(() => {});
      await session.context.route('**/*', (route) => {
        const reqUrl = route.request().url();
        const rType = route.request().resourceType();
        if (session.adblock && isBlockedAdRequest(reqUrl, rType)) {
          session.adBlockedCount++;
          sendJSON(session, { type: 'ad-blocked', count: session.adBlockedCount });
          return route.abort().catch(() => {});
        }
        return route.continue().catch(() => {});
      });

      const page = await session.context.newPage();
      await attachPage(session, page);

      session.context.on('page', async (newPage) => {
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

      sendJSON(session, {
        type: 'ready',
        tor,
        canNewIp: tor && hasControl(),
        canAudio: CAN_AUDIO,
        adblock: session.adblock,
        mobile: session.mobile,
        persist: session.persist,
      });
      sendUrl(session);
      sendTabs(session);
    } catch (e) {
      sendJSON(session, { type: 'error', message: 'Démarrage du navigateur impossible : ' + e.message });
      return closeSession(session);
    }

    ws.on('message', (data, isBinary) => {
      bumpIdle();
      handleMessage(session, data, isBinary).catch((e) =>
        sendJSON(session, { type: 'error', message: e.message })
      );
    });
    ws.on('close', () => closeSession(session));
    ws.on('error', () => closeSession(session));
    bumpIdle();
  }

  async function handleMessage(session, data, isBinary) {
    if (isBinary) return;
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
        await page
          .goto(target, { waitUntil: 'domcontentloaded' })
          .catch((e) => sendJSON(session, { type: 'error', message: 'Navigation : ' + e.message }));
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
        const p = await session.context.newPage();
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
        await session.context.clearCookies().catch(() => {});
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
      case 'resize':
        await handleResize(session, msg);
        break;
      case 'quality':
        await handleQuality(session, msg);
        break;
      case 'audio':
        if (msg.enabled) startAudioStream(session);
        else stopAudioStream(session);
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
    const x = Math.round(Math.min(1, Math.max(0, msg.fx || 0)) * session.width);
    const y = Math.round(Math.min(1, Math.max(0, msg.fy || 0)) * session.height);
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
    const map = { start: 'touchStart', move: 'touchMove', end: 'touchEnd', cancel: 'touchCancel' };
    const type = map[msg.phase];
    if (!type) return;
    const touchPoints =
      type === 'touchEnd' || type === 'touchCancel'
        ? []
        : (msg.points || []).map((p) => ({
            x: Math.round(Math.min(1, Math.max(0, p.fx || 0)) * session.width),
            y: Math.round(Math.min(1, Math.max(0, p.fy || 0)) * session.height),
            id: p.id | 0,
          }));
    await session.cdp.send('Input.dispatchTouchEvent', { type, touchPoints }).catch(() => {});
  }

  async function applyVideo(session) {
    const q = QUALITY[session.qualityLevel] || QUALITY.auto;
    const dw = session.dispW;
    const dh = session.dispH;
    const scale = session.mobile ? 1 : Math.min(1.5, Math.max(0.5, q.minSide / Math.min(dw, dh)));
    let rw = Math.round(dw * scale);
    let rh = Math.round(dh * scale);
    const over = Math.max(rw / MAX_DIM, rh / MAX_DIM, 1);
    rw = Math.round(rw / over);
    rh = Math.round(rh / over);
    session.width = rw;
    session.height = rh;
    try {
      await session.cdp.send('Page.stopScreencast').catch(() => {});
      await session.page.setViewportSize({ width: rw, height: rh });
      await startScreencast(session);
    } catch {
      /* ignore */
    }
  }

  async function handleResize(session, msg) {
    const dw = Math.max(240, Math.min(2000, msg.width | 0));
    const dh = Math.max(180, Math.min(2000, msg.height | 0));
    if (dw === session.dispW && dh === session.dispH) return;
    session.dispW = dw;
    session.dispH = dh;
    await applyVideo(session);
  }

  async function handleQuality(session, msg) {
    const level = QUALITY[msg.level] ? msg.level : 'auto';
    if (level === session.qualityLevel) return;
    session.qualityLevel = level;
    await applyVideo(session);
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
      const cookies = await session.context.cookies();
      if (cookies.length) {
        cookiesFile = path.join(tmpDir, `cookies-${crypto.randomBytes(6).toString('hex')}.txt`);
        await fsp.writeFile(cookiesFile, toNetscape(cookies));
      }
    } catch {
      /* on télécharge quand même sans cookies */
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
      await torControl.newIdentity({
        host: TOR_CTL_HOST,
        port: TOR_CTL_PORT,
        password: TOR_CONTROL_PASSWORD,
      });
      await session.page.reload().catch(() => {});
      sendJSON(session, { type: 'newip', ok: true });
    } catch (e) {
      sendJSON(session, { type: 'error', message: 'Tor (nouvelle IP) : ' + e.message });
    }
  }

  async function closeSession(session) {
    if (session.closing) return;
    session.closing = true;
    stopAudioStream(session);
    sessions.delete(session);
    clearTimeout(session.idleTimer);
    if (session.stateFile && session.context) {
      try {
        await fsp.mkdir(path.dirname(session.stateFile), { recursive: true });
        await session.context.storageState({ path: session.stateFile });
      } catch {
        /* ignore */
      }
    }
    try {
      if (session.context) await session.context.close();
    } catch {
      /* ignore */
    }
    try {
      session.ws.close();
    } catch {
      /* ignore */
    }
  }

  async function shutdown() {
    for (const s of sessions) await closeSession(s);
    try {
      if (browser) await browser.close();
    } catch {
      /* ignore */
    }
  }

  return { enabled: true, handleUpgrade, shutdown };
}

module.exports = {
  setup,
  available: !!playwright,
  REAL_UA: DESKTOP_UA,
  stealthScript,
  torProxyFor,
};
