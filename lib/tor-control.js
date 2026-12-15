'use strict';

/**
 * Petit client du port de contrôle de Tor et sonde/tunnel SOCKS5 :
 * - `newIdentity` envoie SIGNAL NEWNYM pour forcer de nouveaux circuits (nouvelle IP).
 * - `parseProxy` / `checkSocks5` / `detectLocalTor` vérifient qu'un proxy Tor est joignable.
 * - `socks5Connect` / `socks5Fetch` effectuent des requêtes HTTP/HTTPS via SOCKS5 (DNS distant).
 */

const http = require('http');
const https = require('https');
const net = require('net');
const tls = require('tls');

/**
 * @param {{host:string, port:number, password:string, timeoutMs?:number}} opts
 * @returns {Promise<void>}
 */
function newIdentity({ host, port, password, timeoutMs = 8000 }) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host, port });
    let step = 0; // 0 = attend la réponse AUTHENTICATE, 1 = attend NEWNYM
    let buf = '';
    let settled = false;

    const finish = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        sock.destroy();
      } catch {
        /* ignore */
      }
      err ? reject(err) : resolve();
    };
    const timer = setTimeout(() => finish(new Error('timeout')), timeoutMs);

    sock.on('connect', () => {
      sock.write(`AUTHENTICATE "${String(password || '').replace(/(["\\])/g, '\\$1')}"\r\n`);
    });
    sock.on('data', (d) => {
      buf += d.toString();
      let nl;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        if (step === 0) {
          if (/^250/.test(line)) {
            step = 1;
            sock.write('SIGNAL NEWNYM\r\n');
          } else {
            return finish(new Error('authentification refusée'));
          }
        } else if (step === 1) {
          if (/^250/.test(line)) {
            try {
              sock.write('QUIT\r\n');
            } catch {
              /* ignore */
            }
            return finish();
          }
          return finish(new Error('NEWNYM refusé'));
        }
      }
    });
    sock.on('error', (e) => finish(e));
  });
}

/**
 * Parse une URL de proxy (ex: "socks5h://tor:9050").
 * @param {string} proxyUrl
 * @returns {{host:string, port:number, isSocks5:boolean}|null}
 */
function parseProxy(proxyUrl) {
  if (typeof proxyUrl !== 'string' || !proxyUrl.trim()) return null;
  try {
    const u = new URL(proxyUrl.trim());
    const proto = u.protocol.toLowerCase();
    if (proto !== 'socks5h:' && proto !== 'socks5:' && proto !== 'http:' && proto !== 'https:') {
      return null;
    }
    const host = u.hostname;
    const isSocks5 = proto === 'socks5h:' || proto === 'socks5:';
    const port = parseInt(u.port || (isSocks5 ? '9050' : proto === 'https:' ? '443' : '80'), 10);
    if (!host || !Number.isFinite(port) || port <= 0 || port > 65535) return null;
    return { host, port, isSocks5 };
  } catch {
    return null;
  }
}

/**
 * Vérifie qu'un serveur SOCKS5 répond correctement au handshake initial.
 * @param {{host:string, port:number, timeoutMs?:number}} opts
 * @returns {Promise<boolean>}
 */
function checkSocks5({ host, port, timeoutMs = 1500 }) {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port });
    let settled = false;
    let buf = Buffer.alloc(0);

    const done = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        sock.destroy();
      } catch {
        /* ignore */
      }
      resolve(ok);
    };
    const timer = setTimeout(() => done(false), timeoutMs);

    sock.on('connect', () => {
      sock.write(Buffer.from([0x05, 0x01, 0x00]));
    });
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (buf.length >= 2) {
        done(buf[0] === 0x05 && (buf[1] === 0x00 || buf[1] === 0x02));
      }
    });
    sock.on('error', () => done(false));
    sock.on('close', () => done(false));
  });
}

/**
 * Vérifie qu'un port TCP répond (pour les proxys non-SOCKS5).
 * @param {{host:string, port:number, timeoutMs?:number}} opts
 * @returns {Promise<boolean>}
 */
function checkTcp({ host, port, timeoutMs = 1500 }) {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port });
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        sock.destroy();
      } catch {
        /* ignore */
      }
      resolve(ok);
    };
    const timer = setTimeout(() => done(false), timeoutMs);
    sock.on('connect', () => done(true));
    sock.on('error', () => done(false));
  });
}

/**
 * Détecte un service Tor local (daemon 9050 ou Tor Browser 9150).
 * @param {number} timeoutMs
 * @returns {Promise<string>}
 */
async function detectLocalTor(timeoutMs = 700) {
  for (const port of [9050, 9150]) {
    if (await checkSocks5({ host: '127.0.0.1', port, timeoutMs })) {
      return `socks5h://127.0.0.1:${port}`;
    }
  }
  return '';
}

/**
 * Ouvre un tunnel TCP vers targetHost:targetPort via un proxy SOCKS5 (ATYP=domain).
 * @param {{proxyHost:string, proxyPort:number, targetHost:string, targetPort:number, timeoutMs?:number}} opts
 * @returns {Promise<net.Socket>}
 */
function socks5Connect({ proxyHost, proxyPort, targetHost, targetPort, timeoutMs = 15000 }) {
  return new Promise((resolve, reject) => {
    const hostBuf = Buffer.from(String(targetHost), 'utf8');
    if (hostBuf.length === 0 || hostBuf.length > 255) {
      return reject(new Error('Nom d’hôte invalide pour SOCKS5'));
    }

    const sock = net.connect({ host: proxyHost, port: proxyPort });
    let stage = 0; // 0 = greeting reply, 1 = connect reply
    let buf = Buffer.alloc(0);
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      sock.removeListener('data', onData);
      sock.removeListener('error', onErr);
      sock.removeListener('close', onClose);
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        sock.destroy();
      } catch {
        /* ignore */
      }
      reject(err);
    };

    const timer = setTimeout(() => fail(new Error('SOCKS5 timeout')), timeoutMs);

    const onErr = (e) => fail(e);
    const onClose = () => fail(new Error('SOCKS5 connection closed'));

    const onData = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (stage === 0) {
        if (buf.length < 2) return;
        if (buf[0] !== 0x05 || buf[1] !== 0x00) {
          return fail(new Error('SOCKS5 handshake refusé'));
        }
        buf = buf.subarray(2);
        stage = 1;
        const reqBuf = Buffer.alloc(7 + hostBuf.length);
        reqBuf[0] = 0x05; // VER
        reqBuf[1] = 0x01; // CMD = CONNECT
        reqBuf[2] = 0x00; // RSV
        reqBuf[3] = 0x03; // ATYP = DOMAINNAME
        reqBuf[4] = hostBuf.length;
        hostBuf.copy(reqBuf, 5);
        reqBuf.writeUInt16BE(targetPort, 5 + hostBuf.length);
        sock.write(reqBuf);
      }

      if (stage === 1) {
        if (buf.length < 4) return;
        if (buf[0] !== 0x05 || buf[1] !== 0x00) {
          return fail(new Error(`SOCKS5 CONNECT échoué (code ${buf[1]})`));
        }
        const atyp = buf[3];
        let replyLen;
        if (atyp === 0x01) replyLen = 10;
        else if (atyp === 0x04) replyLen = 22;
        else if (atyp === 0x03) {
          if (buf.length < 5) return;
          replyLen = 7 + buf[4];
        } else {
          return fail(new Error(`SOCKS5 ATYP inconnu (${atyp})`));
        }
        if (buf.length < replyLen) return;
        const extra = buf.subarray(replyLen);
        settled = true;
        cleanup();
        if (extra.length) sock.unshift(extra);
        resolve(sock);
      }
    };

    sock.on('connect', () => {
      sock.write(Buffer.from([0x05, 0x01, 0x00]));
    });
    sock.on('data', onData);
    sock.on('error', onErr);
    sock.on('close', onClose);
  });
}

/**
 * Effectue une requête HTTP/HTTPS GET à travers un proxy SOCKS5 (gère les redirections).
 * @param {string} urlStr
 * @param {{proxyHost:string, proxyPort:number, timeoutMs?:number, maxBytes?:number, maxRedirects?:number}} opts
 * @returns {Promise<{status:number, headers:object, body:Buffer}>}
 */
async function socks5Fetch(
  urlStr,
  { proxyHost, proxyPort, timeoutMs = 15000, maxBytes = 5 * 1024 * 1024, maxRedirects = 3 }
) {
  let currentUrl = urlStr;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const u = new URL(currentUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      throw new Error('Protocole non supporté');
    }
    const isHttps = u.protocol === 'https:';
    const targetPort = parseInt(u.port || (isHttps ? '443' : '80'), 10);
    const sock = await socks5Connect({
      proxyHost,
      proxyPort,
      targetHost: u.hostname,
      targetPort,
      timeoutMs,
    });

    const result = await new Promise((resolve, reject) => {
      let settled = false;
      let streamSock = sock;
      const done = (err, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) {
          try { streamSock.destroy(); } catch {}
          reject(err);
        } else {
          resolve(val);
        }
      };
      const timer = setTimeout(() => done(new Error('SOCKS5 fetch timeout')), timeoutMs);

      const sendRequest = (conn) => {
        const mod = isHttps ? https : http;
        const req = mod.request(
          {
            hostname: u.hostname,
            port: targetPort,
            path: u.pathname + u.search,
            method: 'GET',
            createConnection: () => conn,
            headers: {
              Host: u.host,
              'User-Agent': 'Mozilla/5.0',
              Accept: '*/*',
              Connection: 'close',
            },
          },
          (res) => {
            const chunks = [];
            let total = 0;
            res.on('data', (c) => {
              total += c.length;
              if (total > maxBytes) {
                res.destroy();
                return done(new Error('Réponse trop volumineuse'));
              }
              chunks.push(c);
            });
            res.on('end', () => {
              try { conn.destroy(); } catch {}
              done(null, {
                status: res.statusCode || 0,
                headers: res.headers || {},
                body: Buffer.concat(chunks),
              });
            });
            res.on('error', (e) => done(e));
          }
        );
        req.on('error', (e) => done(e));
        req.end();
      };

      if (isHttps) {
        streamSock = tls.connect({ socket: sock, servername: u.hostname }, () => {
          sendRequest(streamSock);
        });
        streamSock.on('error', (e) => done(e));
      } else {
        sendRequest(sock);
      }
    });

    if (
      result.status >= 300 &&
      result.status < 400 &&
      result.headers.location &&
      hop < maxRedirects
    ) {
      currentUrl = new URL(result.headers.location, currentUrl).href;
      continue;
    }
    return result;
  }
  throw new Error('Trop de redirections');
}

module.exports = {
  newIdentity,
  parseProxy,
  checkSocks5,
  checkTcp,
  detectLocalTor,
  socks5Connect,
  socks5Fetch,
};
