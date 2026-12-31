'use strict';

/**
 * DownLL — serveur de téléchargement vidéo basé sur yt-dlp.
 *
 * - Aucune base de données : l'état des jobs vit en mémoire (Map),
 *   les fichiers transitent par un dossier temporaire et sont supprimés
 *   après envoi (ou après expiration).
 * - yt-dlp est piloté en sous-processus (jamais via le shell -> pas
 *   d'injection de commande possible).
 */

const express = require('express');
const rateLimit = require('express-rate-limit');
const { spawn, spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const auth = require('./lib/auth');
const { createProfileStore } = require('./lib/profiles');
const { createPlaylistStore } = require('./lib/playlists');
const archives = require('./lib/archives');
const vault = require('./lib/vault');
const {
  VIDEO_EXTS,
  AUDIO_EXTS,
  PHOTO_EXTS,
  detectMediaType,
  mimeForExt,
  detectSourceSite,
  monthKey,
  autoClassify,
} = require('./lib/media-organizer');
const browser = require('./lib/browser');
const hdBrowser = require('./lib/hd-browser');
const { browserStatePath } = require('./lib/browser-utils');
const torControl = require('./lib/tor-control');
const { zip } = require('./lib/zip');

// ---------------------------------------------------------------------------
// Configuration (tout est surchargeable via variables d'environnement)
// ---------------------------------------------------------------------------
// Marqueur de version du code (visible dans /api/health et les messages de
// diagnostic) : permet de vérifier d'un coup d'œil quelle build tourne vraiment.
const BUILD = 'tube-1';
const PORT = parseInt(process.env.PORT || '3000', 10);
const YTDLP = process.env.YTDLP_PATH || 'yt-dlp';
const TMP_DIR = path.resolve(process.env.TMP_DIR || path.join(os.tmpdir(), 'downll'));
const FILE_TTL_MS = parseInt(process.env.FILE_TTL_MS || '3600000', 10); // 1 h
const INFO_TIMEOUT_MS = parseInt(process.env.INFO_TIMEOUT_MS || '45000', 10);
// Sonde de diagnostic (-J multi-clients) : plus longue, elle essaie plusieurs clients.
const PROBE_TIMEOUT_MS = parseInt(process.env.PROBE_TIMEOUT_MS || '120000', 10);
const MAX_DURATION_S = parseInt(process.env.MAX_DURATION_S || '0', 10); // 0 = illimité
const MAX_FILESIZE = process.env.MAX_FILESIZE || ''; // ex: "3G" (vide = illimité)
const MAX_CONCURRENT = parseInt(process.env.MAX_CONCURRENT || '3', 10);
const TRUST_PROXY = process.env.TRUST_PROXY || '1'; // derrière Caddy/Nginx
// Proxy sortant optionnel pour yt-dlp (Tor, VPN, proxy HTTP/SOCKS).
// Ex: "socks5h://tor:9050". Vide = auto-détection locale sur 9050/9150 (TOR=0 pour désactiver).
const CONFIGURED_PROXY = process.env.PROXY || '';
const TOR_AUTO_DETECT = process.env.TOR !== '0';
const TOR_CONTROL = process.env.TOR_CONTROL || '';
const TOR_CONTROL_PASSWORD = process.env.TOR_CONTROL_PASSWORD || '';
const TOR_CTL_HOST = TOR_CONTROL.split(':')[0] || '';
const TOR_CTL_PORT = parseInt(TOR_CONTROL.split(':')[1] || '9051', 10);
let detectedProxy = '';
let torEnabled = process.env.TOR_DEFAULT === '1';
// Impersonation TLS « navigateur » (nécessite curl_cffi côté yt-dlp).
// Ex: "chrome". Vide = désactivé. Contourne les blocages anti-bot (ex. 410
// PornHub). Activé par défaut dans l'image Docker (curl_cffi fourni).
const IMPERSONATE = process.env.IMPERSONATE || '';
// Navigateur intégré : exige l'auth (sinon ce serait un proxy ouvert) ET
// playwright installé. Désactivable explicitement avec BROWSER=0.
const BROWSER_ENABLED = auth.enabled() && browser.available && process.env.BROWSER !== '0';
// Mode HD (vidéo+son via ffmpeg/MSE) : nécessite le mode headful (Xvfb+PulseAudio).
const HD_ENABLED = BROWSER_ENABLED && hdBrowser.available && process.env.BROWSER_HEADFUL === '1';
// Jeton pour l'extension navigateur (en-tête x-downll-token). Nécessaire seulement
// si l'auth est activée ; sans auth, /api/download est ouvert et l'extension marche
// sans jeton. On propose donc l'extension dès que : auth désactivée OU jeton défini.
const DOWNLL_TOKEN = auth.apiToken();
const EXT_ENABLED = true;
// Bibliothèque « façon YouTube » : les vidéos terminées sont conservées sur disque
// (dossier MEDIA_DIR) et servies en streaming avec support du Range (recherche
// dans la vidéo). Désactivable avec TUBE=0.
const TUBE_ENABLED = process.env.TUBE !== '0';
const MEDIA_DIR = path.resolve(process.env.MEDIA_DIR || path.join(TMP_DIR, 'media'));
const LIB_TTL_MS = parseInt(process.env.LIB_TTL_MS || '0', 10); // 0 = conservé indef.
const MAX_MEDIA_GB = Math.max(0, parseFloat(process.env.MAX_MEDIA_GB || '0') || 0);
const MAX_MEDIA_BYTES = MAX_MEDIA_GB > 0 ? Math.round(MAX_MEDIA_GB * 1024 * 1024 * 1024) : 0;
const MAX_BATCH_URLS = Math.max(1, parseInt(process.env.MAX_BATCH_URLS || '50', 10) || 50);
const TOR_IP_URL = process.env.TOR_IP_URL || 'https://check.torproject.org/api/ip';
const HAS_FFMPEG = (() => {
  try {
    return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore', windowsHide: true }).status === 0;
  } catch {
    return false;
  }
})();
const HAS_FFPROBE = (() => {
  try {
    return spawnSync('ffprobe', ['-version'], { stdio: 'ignore', windowsHide: true }).status === 0;
  } catch {
    return false;
  }
})();

// ---------------------------------------------------------------------------
// État en mémoire
// ---------------------------------------------------------------------------
/** @type {Map<string, Job>} */
const jobs = new Map();
let activeDownloads = 0;
const queue = [];

fs.mkdirSync(TMP_DIR, { recursive: true });
if (TUBE_ENABLED) fs.mkdirSync(MEDIA_DIR, { recursive: true });
const profileStore = createProfileStore(MEDIA_DIR, process.env.AUTH_SECRET || '');
const playlistStore = createPlaylistStore(MEDIA_DIR);
const vaultStore = vault.createVaultStore(MEDIA_DIR);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function isValidUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const u = new URL(value.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function isPublicHttpUrl(value) {
  if (!isValidUrl(value)) return false;
  try {
    const host = new URL(value.trim()).hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (!host) return false;
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
    if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.)/.test(host)) return false;
    const m172 = /^172\.(\d+)\./.exec(host);
    if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return false;
    if (host === '::1' || /^(fc|fd|fe80)/i.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

const QUALITY_PRESETS = {
  best: { label: 'Meilleure', height: null },
  '2160': { label: '4K (2160p)', height: 2160 },
  '1440': { label: '2K (1440p)', height: 1440 },
  '1080': { label: '1080p', height: 1080 },
  '720': { label: '720p', height: 720 },
  '480': { label: '480p', height: 480 },
  audio: { label: 'Audio (MP3)', height: null, audioOnly: true },
};

function formatSelectorFor(quality) {
  const preset = QUALITY_PRESETS[quality] || QUALITY_PRESETS.best;
  if (preset.audioOnly) {
    return 'ba[ext=m4a]/ba/b';
  }
  if (!HAS_FFMPEG) {
    if (preset.height == null) return 'b[ext=mp4]/b';
    const h = preset.height;
    return `b[height<=${h}][ext=mp4]/b[height<=${h}]/b`;
  }
  if (preset.height == null) {
    return 'bv*+ba[acodec^=mp4a]/bv*+ba/b';
  }
  const h = preset.height;
  if (h > 1080) {
    return `bv*[height<=${h}]+ba[acodec^=mp4a]/bv*[height<=${h}]+ba/b[height<=${h}]`;
  }
  return `bv*[height<=${h}][vcodec^=avc1]+ba[acodec^=mp4a]/bv*[height<=${h}]+ba[acodec^=mp4a]/bv*[height<=${h}]+ba/b[height<=${h}]`;
}

function getActiveProxy() {
  return CONFIGURED_PROXY || detectedProxy;
}

function hasTorControl() {
  return !!(getActiveProxy() && TOR_CTL_HOST && Number.isFinite(TOR_CTL_PORT));
}

async function probeTor() {
  let active = CONFIGURED_PROXY;
  let reachable = false;
  if (active) {
    const parsed = torControl.parseProxy(active);
    if (parsed) {
      reachable = parsed.isSocks5
        ? await torControl.checkSocks5({ host: parsed.host, port: parsed.port })
        : await torControl.checkTcp({ host: parsed.host, port: parsed.port });
    }
  } else if (TOR_AUTO_DETECT) {
    detectedProxy = await torControl.detectLocalTor();
    active = detectedProxy;
    reachable = !!active;
  }
  if (!reachable) torEnabled = false;
  const parsed = torControl.parseProxy(active);
  return {
    available: !!active,
    reachable,
    enabled: torEnabled && reachable,
    proxy: parsed ? `${parsed.host}:${parsed.port}` : '',
    canNewIp: hasTorControl(),
  };
}

if (!CONFIGURED_PROXY && TOR_AUTO_DETECT) {
  probeTor().catch(() => {});
}

/**
 * Construit les arguments `--proxy` pour yt-dlp si un proxy est configuré.
 * Pour Tor (socks5), on injecte un identifiant SOCKS unique (`token`) afin de
 * forcer un circuit — et donc une IP de sortie — différent par requête
 * (Tor isole les flux par IsolateSOCKSAuth, actif par défaut).
 * @param {string} token  Jeton d'isolation (ex: id du job).
 * @returns {string[]}
 */
function proxyArgsFor(token) {
  const p = getActiveProxy();
  if (!p) return [];
  let url = p;
  // Sur un proxy SOCKS sans auth explicite, on rend le circuit unique par token.
  if (/^socks5h?:\/\//i.test(p) && !p.includes('@')) {
    url = p.replace(/^(socks5h?:\/\/)/i, `$1dll${token}:x@`);
  }
  return ['--proxy', url];
}

/** Args d'impersonation TLS pour yt-dlp (vide si non configuré). */
function impersonateArgs() {
  return IMPERSONATE ? ['--impersonate', IMPERSONATE] : [];
}

// Élargit les « player clients » YouTube. Le client `web` authentifié (cookies)
// ne renvoie souvent que des flux SABR sans URL téléchargeable -> « Requested
// format is not available ». Les clients `tv`/`web_safari` fournissent des formats
// téléchargeables, y compris pour les vidéos à restriction d'âge avec cookies.
// L'arg est ignoré par les autres extracteurs, donc sans effet hors YouTube.
const YT_PLAYER_CLIENTS = process.env.YT_PLAYER_CLIENTS || 'default,tv,web_safari';
function youtubeArgs() {
  return YT_PLAYER_CLIENTS ? ['--extractor-args', `youtube:player_client=${YT_PLAYER_CLIENTS}`] : [];
}

/** Args communs de sélection de source (impersonation, clients YT, cookies, proxy). */
function sourceArgs(job) {
  const a = [...impersonateArgs(), ...youtubeArgs()];
  if (job.cookiesFile) a.push('--cookies', job.cookiesFile);
  if (job.referer && isValidUrl(job.referer)) a.push('--referer', job.referer);
  if (job.userAgent) a.push('--user-agent', job.userAgent);
  if (job.proxy) a.push(...proxyArgsFor(job.id));
  return a;
}

/**
 * Sonde les formats réellement disponibles (via -J) quand le sélecteur n'a rien
 * trouvé. Permet de distinguer un flux protégé sans piste vidéo (SABR) d'un
 * simple souci de sélecteur, et de donner un message d'erreur actionnable.
 */
const PROBE_SIGNAL_RE = /sabr|po.?token|missing a url|only images|sign in|not a bot|nsig|player.?client|skipp|unavailable/i;

async function probeFormats(job) {
  // Sans --no-warnings : on veut justement les avertissements de yt-dlp.
  const args = ['-J', '--no-playlist', '--no-color', ...sourceArgs(job), job.url];
  const { stdout, stderr, code } = await runYtdlp(args, { timeoutMs: PROBE_TIMEOUT_MS });
  const notes = (stderr || '')
    .split('\n')
    .filter((l) => PROBE_SIGNAL_RE.test(l))
    .map((l) => l.replace(/^\s*(WARNING|ERROR):\s*(\[[\w.:-]+\]\s*)?/i, '').trim())
    .filter(Boolean)
    .slice(-3);
  let parsed = false;
  let total = 0;
  let heights = [];
  let hasVideo = false;
  if (code === 0 && stdout) {
    try {
      const data = JSON.parse(stdout);
      const fmts = Array.isArray(data.formats) ? data.formats : [];
      total = fmts.length;
      const vids = fmts.filter((f) => f.vcodec && f.vcodec !== 'none');
      hasVideo = vids.length > 0;
      heights = [...new Set(vids.map((f) => f.height).filter(Boolean))].sort((a, b) => b - a);
      parsed = true;
    } catch {
      /* JSON illisible : parsed reste false */
    }
  }
  return { ok: parsed, total, hasVideo, heights, notes };
}

/** Lance yt-dlp et renvoie {stdout, stderr, code} ; tue le process au timeout. */
function runYtdlp(args, { timeoutMs = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(YTDLP, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    let timer = null;
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error('timeout'));
      }, timeoutMs);
    }
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      resolve({ stdout, stderr, code });
    });
  });
}

// ---------------------------------------------------------------------------
// Création d'un job (utilisé par l'API ET par le navigateur intégré)
// ---------------------------------------------------------------------------
function createJob({ url, quality = 'best', proxy = false, cookiesFile = null, subtitles = false, ownerId = 'default', referer = null, userAgent = null, tags = [] }) {
  const id = crypto.randomBytes(9).toString('hex');
  const cleanUa = typeof userAgent === 'string' ? userAgent.replace(/[\r\n]/g, '').trim().slice(0, 300) || null : null;
  /** @type {Job} */
  const job = {
    id,
    url,
    quality: QUALITY_PRESETS[quality] ? quality : 'best',
    status: 'queued',
    percent: 0,
    phase: 'queued',
    speed: '',
    eta: '',
    fileName: null,
    filePath: null,
    videoId: null,
    title: null,
    thumbUrl: null,
    localThumbPath: null,
    localSubs: [],
    error: null,
    proc: null,
    canceled: false,
    proxy: !!proxy,
    subtitles: !!subtitles,
    cookiesFile,
    referer: referer && isValidUrl(referer) ? referer : null,
    userAgent: cleanUa,
    ownerId: profileStore.has(ownerId) ? ownerId : 'default',
    tags: sanitizeTags(tags),
    createdAt: Date.now(),
    readyAt: null,
  };
  jobs.set(id, job);
  queue.push(job);
  pump();
  return job;
}

// ---------------------------------------------------------------------------
// File d'attente de téléchargements (limite la concurrence)
// ---------------------------------------------------------------------------
function pump() {
  while (activeDownloads < MAX_CONCURRENT && queue.length > 0) {
    const job = queue.shift();
    if (!job || job.status !== 'queued') continue;
    activeDownloads++;
    startDownload(job).finally(() => {
      activeDownloads--;
      pump();
    });
  }
}

async function startDownload(job, { skipSubtitles = false } = {}) {
  job.status = 'downloading';
  const jobDir = path.join(TMP_DIR, job.id);
  await fsp.mkdir(jobDir, { recursive: true });

  const isAudio = job.quality === 'audio';
  const args = [
    '--no-playlist',
    '--newline',
    '--no-color',
    // Pas de --no-warnings : sur échec, les avertissements yt-dlp (SABR, PO-token,
    // « missing a url », « only images ») expliquent pourquoi aucun format ne matche.
    '--restrict-filenames',
    '--progress-template',
    'download:DLP %(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s',
    '-f',
    formatSelectorFor(job.quality),
  ];
  if (isAudio) {
    if (HAS_FFMPEG) args.push('-x', '--audio-format', 'mp3', '--audio-quality', '0');
  } else {
    args.push('--merge-output-format', 'mp4');
    if (HAS_FFMPEG) args.push('--postprocessor-args', 'Merger+ffmpeg:-movflags +faststart');
    if (job.proxy && TUBE_ENABLED) args.push('--write-thumbnail');
    if (job.subtitles && !skipSubtitles && TUBE_ENABLED) {
      args.push(
        '--write-subs',
        '--write-auto-subs',
        '--sub-langs',
        'fr,en,-live_chat',
        '--sub-format',
        'vtt/best',
        '--sleep-subtitles',
        '2'
      );
      if (HAS_FFMPEG) args.push('--convert-subs', 'vtt');
    }
  }
  args.push('-o', path.join(jobDir, '%(title)s.%(ext)s'));
  if (MAX_FILESIZE) args.push('--max-filesize', MAX_FILESIZE);
  if (MAX_DURATION_S > 0) args.push('--match-filter', `duration<=${MAX_DURATION_S}`);
  args.push(...sourceArgs(job), job.url);

  return new Promise((resolve) => {
    const child = spawn(YTDLP, args, { windowsHide: true });
    job.proc = child;
    let stderrTail = '';

    child.stdout.on('data', (chunk) => {
      const lines = chunk.toString().split(/\r?\n/);
      for (const line of lines) {
        const idx = line.indexOf('DLP ');
        if (idx !== -1) {
          const [pct, speed, eta] = line.slice(idx + 4).split('|');
          const m = /([\d.]+)\s*%/.exec(pct || '');
          if (m) job.percent = Math.min(100, parseFloat(m[1]));
          job.speed = (speed || '').trim();
          job.eta = (eta || '').trim();
          job.phase = 'download';
          continue;
        }
        // Post-traitement (fusion vidéo+audio, remux, fixup) : il a lieu après
        // le téléchargement, sans pourcentage -> on signale « finalisation ».
        if (/\[(Merger|VideoRemuxer|VideoConvertor|ExtractAudio|Fixup\w*|Embed\w*)\]/.test(line)) {
          job.phase = 'postprocess';
          job.speed = '';
          job.eta = '';
        }
      }
    });

    child.stderr.on('data', (d) => {
      stderrTail = (stderrTail + d.toString()).slice(-2000);
    });

    child.on('error', (err) => {
      job.status = 'error';
      job.error = `Impossible de lancer yt-dlp : ${err.message}`;
      resolve();
    });

    child.on('close', async (code) => {
      job.proc = null;
      if (job.canceled) {
        job.status = 'canceled';
        await cleanupJob(job);
        return resolve();
      }
      if (code !== 0) {
        const raw = stderrTail.trim() || `yt-dlp a quitté avec le code ${code}.`;
        if (job.subtitles && !skipSubtitles && /Unable to download video subtitles|subtitles.*429/i.test(raw)) {
          console.log(`[yt-dlp ${job.id}] sous-titres bloqués (429), reprise sans sous-titres…`);
          await fsp.rm(jobDir, { recursive: true, force: true }).catch(() => {});
          job.percent = 0;
          job.phase = 'download';
          await startDownload(job, { skipSubtitles: true });
          return resolve();
        }
        job.status = 'error';
        job.error = raw;
        // Sélecteur non satisfait : on sonde les formats réels et on renvoie
        // TOUJOURS un message versionné (le texte anglais brut ne peut plus fuiter :
        // s'il réapparaît tel quel, c'est que l'ancien code tourne encore).
        if (/requested format is not available/i.test(raw)) {
          // Avertissements yt-dlp du téléchargement lui-même (maintenant capturés).
          const dlSignals = raw
            .split('\n')
            .filter((l) => PROBE_SIGNAL_RE.test(l))
            .map((l) => l.replace(/^\s*(WARNING|ERROR):\s*(\[[\w.:-]+\]\s*)?/i, '').trim())
            .filter(Boolean);
          let p = null;
          try {
            p = await probeFormats(job);
          } catch (e) {
            console.log(`[diag ${BUILD} ${job.id}] sonde : ${e.message}`);
          }
          const notes = [...new Set([...(p ? p.notes : []), ...dlSignals])].slice(-3).join(' ; ');
          console.log(
            `[diag ${BUILD} ${job.id}] ${job.url} probe=${JSON.stringify(p)} dlSignals=${JSON.stringify(dlSignals)}`
          );
          const sabr = /sabr|missing a url|only images/i.test(raw + ' ' + notes);
          if (p && p.ok && p.hasVideo) {
            const res = p.heights.length ? p.heights.join('p, ') + 'p' : `${p.total} formats`;
            job.error = `[${BUILD}] Formats vidéo présents (${res}) mais sélection ratée — bug de sélecteur, signale-le.`;
          } else if (sabr) {
            job.error = `[${BUILD}] YouTube force le SABR (aucune URL de téléchargement direct) pour cette vidéo connectée → jeton PO requis.${notes ? ' Détail : ' + notes : ''}`;
          } else if (notes) {
            job.error = `[${BUILD}] Téléchargement refusé : ${notes}`;
          } else if (p && p.ok) {
            job.error = `[${BUILD}] Aucune piste vidéo (${p.total} formats vus, tous audio/protégés).`;
          } else {
            job.error = `[${BUILD}] Format indisponible ; diagnostic brut : ${raw.split('\n').filter(Boolean).slice(-1)[0] || 'n/a'}`;
          }
        }
        return resolve();
      }
      try {
        const allFiles = (await fsp.readdir(jobDir)).filter(
          (f) => !f.endsWith('.part') && !f.endsWith('.ytdl')
        );
        const imgRe = /\.(jpg|jpeg|png|webp)$/i;
        const sideRe = /\.(jpg|jpeg|png|webp|vtt|srt)$/i;
        const imgFile = allFiles.find((f) => imgRe.test(f));
        if (imgFile) job.localThumbPath = path.join(jobDir, imgFile);
        if (!isAudio) {
          for (const f of allFiles) {
            if (!/\.vtt$/i.test(f)) continue;
            const mSub = /\.([a-z]{2,3}(?:-[A-Za-z0-9]+)?)\.vtt$/i.exec(f);
            const rawLang = (mSub ? mSub[1] : 'fr').toLowerCase();
            const lang = rawLang.replace(/[^a-z0-9_-]/g, '') || 'fr';
            job.localSubs.push({
              lang,
              label: lang.toUpperCase(),
              path: path.join(jobDir, f),
            });
          }
        }
        const files = allFiles.filter((f) => !sideRe.test(f));
        let chosen = null;
        if (isAudio) {
          chosen =
            files.find((f) => /\.(mp3|m4a|opus|ogg)$/i.test(f)) ||
            null;
        } else {
          // On privilégie un .mp4 fusionné (sans suffixe .fNNN.mp4), sinon .mp4, sinon le plus gros fichier.
          chosen =
            files.find((f) => f.toLowerCase().endsWith('.mp4') && !/\.f\d+\.mp4$/i.test(f)) ||
            files.find((f) => f.toLowerCase().endsWith('.mp4')) ||
            null;
        }
        if (!chosen && files.length) {
          const sized = await Promise.all(
            files.map(async (f) => ({
              f,
              size: (await fsp.stat(path.join(jobDir, f))).size,
            }))
          );
          sized.sort((a, b) => b.size - a.size);
          chosen = sized[0].f;
        }
        if (!chosen) {
          job.status = 'error';
          job.error = 'Aucun fichier produit.';
          return resolve();
        }
        job.filePath = path.join(jobDir, chosen);
        job.fileName = chosen;
        job.percent = 100;
        job.phase = 'postprocess';
        // Bibliothèque « Tube » : on copie le média (vidéo ou audio) dans MEDIA_DIR avant de
        // passer à `done`, afin que `videoId` soit prêt dès la notification SSE.
        if (TUBE_ENABLED) job.videoId = await addToLibrary(job);
        job.status = 'done';
        job.readyAt = Date.now();
      } catch (e) {
        job.status = 'error';
        job.error = `Erreur post-traitement : ${e.message}`;
      }
      resolve();
    });
  });
}

async function cleanupJob(job) {
  jobs.delete(job.id);
  try {
    await fsp.rm(path.join(TMP_DIR, job.id), { recursive: true, force: true });
  } catch {
    /* ignore */
  }
  if (job.cookiesFile) {
    try {
      await fsp.rm(job.cookiesFile, { force: true });
    } catch {
      /* ignore */
    }
  }
}

// ---------------------------------------------------------------------------
// Bibliothèque « Tube » (façon YouTube) : les vidéos terminées sont copiées
// dans MEDIA_DIR avec leur miniature et servies en streaming (Range).
// Sans base de données : l'index est régénéré au démarrage depuis le disque.
// ---------------------------------------------------------------------------
/** @type {Map<string, Video>} */
const library = new Map();

/** Nom de fichier sûr : pas de `/` `\` ni de caractères dangereux. */
function safeName(name) {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || 'video.mp4';
}

async function uniqueDest(base, subDir = '') {
  const dir = subDir ? path.join(MEDIA_DIR, subDir) : MEDIA_DIR;
  if (subDir) await fsp.mkdir(dir, { recursive: true });
  const ext = path.extname(base);
  const stem = ext ? base.slice(0, -ext.length) : base;
  let dest = path.join(dir, base);
  let n = 1;
  while (true) {
    try {
      await fsp.access(dest);
      dest = path.join(dir, `${stem} (${n++})${ext}`);
    } catch {
      return dest; // libre
    }
  }
}

/** Identifiant déterministe dérivé du nom de fichier (survit au redémarrage). */
function videoIdFor(fileName) {
  return crypto.createHash('sha256').update(String(fileName)).digest('hex').slice(0, 18);
}

function metaPathFor(id) {
  return path.join(MEDIA_DIR, `${id}.json`);
}

function storyPathFor(id) {
  return path.join(MEDIA_DIR, `${id}.story.jpg`);
}

function storyMetaPathFor(id) {
  return path.join(MEDIA_DIR, `${id}.story.json`);
}

function sanitizeTags(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (out.length >= 10) break;
    const tag = String(item || '').replace(/^#+/, '').trim().slice(0, 32);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out;
}

function sanitizeSharedWith(raw, ownerId = 'default') {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const pid = String(item || '').trim();
    if (!pid || pid === ownerId || seen.has(pid) || !profileStore.has(pid)) continue;
    seen.add(pid);
    out.push(pid);
  }
  return out;
}

async function removeVideoFiles(v) {
  if (!v) return;
  playlistStore.removeItemFromAll(v.id);
  const plainPath = v.filePath ? v.filePath.replace(/\.enc$/i, '') : null;
  const thumbPath = v.thumb && v.mediaType !== 'photo' ? path.join(MEDIA_DIR, v.thumb) : null;
  const files = [
    v.filePath,
    plainPath && `${plainPath}.enc`,
    thumbPath,
    thumbPath && `${thumbPath}.enc`,
    metaPathFor(v.id),
    storyPathFor(v.id),
    storyMetaPathFor(v.id),
    ...(v.subs || []).map((s) => s && s.file && path.join(MEDIA_DIR, s.file)),
  ];
  await Promise.all(files.filter(Boolean).map((p) => fsp.rm(p, { force: true }).catch(() => {})));
}

async function encryptMediaItem(v, key) {
  if (!v || v.encrypted) return false;
  const encPath = `${v.filePath}.enc`;
  const { plainSize } = await vault.encryptFile(v.filePath, encPath, key);
  await fsp.rm(v.filePath, { force: true }).catch(() => {});
  v.filePath = encPath;
  v.encrypted = true;
  v.size = plainSize;

  if (v.thumb && v.mediaType !== 'photo') {
    const thumbPath = path.join(MEDIA_DIR, v.thumb);
    if (fs.existsSync(thumbPath)) {
      await vault.encryptFile(thumbPath, `${thumbPath}.enc`, key);
      await fsp.rm(thumbPath, { force: true }).catch(() => {});
      v.thumbEncrypted = true;
    }
  }
  await fsp.rm(storyPathFor(v.id), { force: true }).catch(() => {});
  await fsp.rm(storyMetaPathFor(v.id), { force: true }).catch(() => {});
  await saveVideoMeta(v);
  return true;
}

async function decryptMediaItem(v, key) {
  if (!v || !v.encrypted) return false;
  const plainPath = v.filePath.replace(/\.enc$/i, '');
  const { plainSize } = await vault.decryptFile(v.filePath, plainPath, key);
  await fsp.rm(v.filePath, { force: true }).catch(() => {});
  v.filePath = plainPath;
  v.encrypted = false;
  v.size = plainSize;

  if (v.thumb && v.thumbEncrypted) {
    const thumbPath = path.join(MEDIA_DIR, v.thumb);
    const thumbEncPath = `${thumbPath}.enc`;
    if (fs.existsSync(thumbEncPath)) {
      await vault.decryptFile(thumbEncPath, thumbPath, key);
      await fsp.rm(thumbEncPath, { force: true }).catch(() => {});
    }
    v.thumbEncrypted = false;
  }
  await saveVideoMeta(v);
  return true;
}

async function withPlaintextFile(v, key, fn) {
  if (!v.encrypted) return fn(v.filePath);
  const ext = path.extname(v.fileName || '') || '.bin';
  const tmpPath = path.join(TMP_DIR, `dec-${crypto.randomBytes(6).toString('hex')}${ext}`);
  try {
    await vault.decryptFile(v.filePath, tmpPath, key);
    return await fn(tmpPath);
  } finally {
    await fsp.rm(tmpPath, { force: true }).catch(() => {});
  }
}

function sanitizeFolderPath(raw) {
  if (typeof raw !== 'string') return '';
  const norm = archives.sanitizeArchiveRelPath(raw);
  return norm ? norm.slice(0, 120) : '';
}

async function saveVideoMeta(v) {
  try {
    const payload = {
      id: v.id,
      title: v.title,
      fileName: v.fileName,
      subDir: v.subDir || '',
      folder: v.folder || '',
      mediaType: v.mediaType || 'video',
      category: v.category || '',
      sourceSite: v.sourceSite || 'local',
      month: v.month || monthKey(v.addedAt),
      thumb: v.thumb,
      thumbEncrypted: !!v.thumbEncrypted,
      encrypted: !!v.encrypted,
      duration: v.duration,
      size: v.size || 0,
      favorite: !!v.favorite,
      tags: Array.isArray(v.tags) ? v.tags : [],
      subs: Array.isArray(v.subs) ? v.subs : [],
      ownerId: v.ownerId || 'default',
      sharedWith: Array.isArray(v.sharedWith) ? v.sharedWith : [],
      addedAt: v.addedAt,
    };
    await fsp.writeFile(metaPathFor(v.id), JSON.stringify(payload), 'utf8');
  } catch (e) {
    console.log(`[tube] échec d'écriture des métadonnées : ${e.message}`);
  }
}

function runCmd(bin, args, timeoutMs = 10000) {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { windowsHide: true });
    let stdout = '';
    let settled = false;
    const done = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout });
    };
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      done(-1);
    }, timeoutMs);
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.on('error', () => done(-1));
    child.on('close', (code) => done(code));
  });
}

async function probeMediaDuration(filePath) {
  if (!HAS_FFPROBE) return null;
  const { code, stdout } = await runCmd(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
    8000
  );
  if (code !== 0) return null;
  const d = parseFloat(String(stdout || '').trim());
  return Number.isFinite(d) && d > 0 && d <= 86400 ? Math.round(d) : null;
}

async function generateThumbWithFfmpeg(filePath, outPath, seekSec = 2) {
  if (!HAS_FFMPEG) return false;
  const { code } = await runCmd(
    'ffmpeg',
    ['-y', '-ss', String(seekSec), '-i', filePath, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', outPath],
    15000
  );
  if (code !== 0) return false;
  try {
    const st = await fsp.stat(outPath);
    if (st.size > 100) return true;
    await fsp.rm(outPath, { force: true }).catch(() => {});
  } catch {
    /* ignore */
  }
  return false;
}

function totalLibraryBytes() {
  let sum = 0;
  for (const v of library.values()) sum += v.size || 0;
  return sum;
}

async function enforceMediaQuota(protectedId) {
  if (!MAX_MEDIA_BYTES) return;
  let total = totalLibraryBytes();
  if (total <= MAX_MEDIA_BYTES) return;
  const sorted = [...library.values()]
    .filter((v) => v.id !== protectedId)
    .sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0));
  for (const v of sorted) {
    if (total <= MAX_MEDIA_BYTES) break;
    library.delete(v.id);
    total -= v.size || 0;
    await removeVideoFiles(v);
  }
}

/** Copie le média fini dans MEDIA_DIR (racine=vidéo, music/=audio, photos/=photo) et l'enregistre dans library. */
async function addToLibrary(job) {
  try {
    const rawName = safeName(job.fileName || `${job.id}.${job.quality === 'audio' ? 'mp3' : 'mp4'}`);
    const detected = detectMediaType(rawName);
    const mediaType = job.quality === 'audio' ? 'audio' : (detected || 'video');
    const subDir = mediaType === 'audio' ? 'music' : mediaType === 'photo' ? 'photos' : '';
    const dest = await uniqueDest(rawName, subDir);
    await fsp.copyFile(job.filePath, dest);
    const stat = await fsp.stat(dest);
    const fileName = path.basename(dest);
    const id = videoIdFor(subDir ? `${subDir}/${fileName}` : fileName);
    const ownerId = profileStore.has(job.ownerId) ? job.ownerId : 'default';
    const addedAt = Date.now();
    const sourceSite = detectSourceSite(job.url);
    const title = job.title || fileName.replace(/\.[^.]+$/, '').replace(/_/g, ' ');
    const video = {
      id,
      title,
      fileName,
      subDir,
      folder: sanitizeFolderPath(job.folder || ''),
      mediaType,
      category: '',
      sourceSite,
      month: monthKey(addedAt),
      filePath: dest,
      thumb: null,
      duration: null,
      size: stat.size || 0,
      favorite: false,
      tags: sanitizeTags(job.tags),
      subs: [],
      ownerId,
      sharedWith: [],
      addedAt,
    };
    if (Array.isArray(job.localSubs) && job.localSubs.length) {
      const seenLangs = new Set();
      for (const s of job.localSubs) {
        if (!s || !s.lang || seenLangs.has(s.lang)) continue;
        seenLangs.add(s.lang);
        const subFile = `${video.id}.${s.lang}.vtt`;
        try {
          await fsp.copyFile(s.path, path.join(MEDIA_DIR, subFile));
          video.subs.push({ lang: s.lang, label: s.label || s.lang.toUpperCase(), file: subFile });
        } catch {
          /* sous-titre facultatif */
        }
      }
    }
    if (mediaType !== 'photo') {
      if (job.localThumbPath) {
        try {
          let ext = path.extname(job.localThumbPath).toLowerCase();
          if (ext === '.jpeg' || !ext) ext = '.jpg';
          const thumbName = `${video.id}${ext}`;
          await fsp.copyFile(job.localThumbPath, path.join(MEDIA_DIR, thumbName));
          video.thumb = thumbName;
        } catch {
          /* miniature facultative */
        }
      } else if (!job.proxy && isValidUrl(job.thumbUrl)) {
        const thumbName = `${video.id}.jpg`;
        try {
          const r = await fetch(job.thumbUrl, { signal: AbortSignal.timeout(15000) });
          if (r.ok) {
            const buf = Buffer.from(await r.arrayBuffer());
            if (buf.length > 100) {
              await fsp.writeFile(path.join(MEDIA_DIR, thumbName), buf);
              video.thumb = thumbName;
            }
          }
        } catch {
          /* miniature facultative */
        }
      }
      if (HAS_FFPROBE) {
        video.duration = await probeMediaDuration(dest);
      }
      if (mediaType === 'video' && !video.thumb && HAS_FFMPEG) {
        const thumbName = `${video.id}.jpg`;
        const seek = video.duration && video.duration < 4 ? 0 : 2;
        if (await generateThumbWithFfmpeg(dest, path.join(MEDIA_DIR, thumbName), seek)) {
          video.thumb = thumbName;
        }
      }
    }
    const cls = autoClassify({
      title: video.title,
      mediaType: video.mediaType,
      duration: video.duration,
      sourceSite: video.sourceSite,
      fileName: video.fileName,
    });
    video.category = cls.category;
    if (cls.suggestedTags && cls.suggestedTags.length) {
      video.tags = sanitizeTags([...video.tags, ...cls.suggestedTags]);
    }
    library.set(video.id, video);
    if (vaultStore.isAutoEncrypt(video.ownerId)) {
      const vKey = vaultStore.getKey(video.ownerId);
      if (vKey) {
        try { await encryptMediaItem(video, vKey); } catch (encErr) {
          console.log(`[vault] auto-chiffrement ignoré : ${encErr.message}`);
        }
      }
    }
    await saveVideoMeta(video);
    await enforceMediaQuota(video.id);
    return video.id;
  } catch (e) {
    console.log(`[tube] échec d'ajout à la bibliothèque : ${e.message}`);
    return null;
  }
}

/** Enregistre une miniature JPEG (capturée par le lecteur) pour une vidéo. */
async function saveThumbFromBase64(id, dataUrl) {
  const v = library.get(id);
  if (!v || v.thumb) return null;
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 100) return null;
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const thumbName = `${v.id}.${ext}`;
  await fsp.writeFile(path.join(MEDIA_DIR, thumbName), buf);
  v.thumb = thumbName;
  await saveVideoMeta(v);
  return thumbName;
}

// Recharge l'index au démarrage (vidéos racine, music/, photos/ + sidecars <id>.json + miniatures).
if (TUBE_ENABLED) {
  try {
    const rootFiles = fs.readdirSync(MEDIA_DIR);
    const rootFileSet = new Set(rootFiles);
    const scanSources = [
      { subDir: '', dir: MEDIA_DIR, exts: VIDEO_EXTS, mediaType: 'video' },
      { subDir: 'music', dir: path.join(MEDIA_DIR, 'music'), exts: AUDIO_EXTS, mediaType: 'audio' },
      { subDir: 'photos', dir: path.join(MEDIA_DIR, 'photos'), exts: PHOTO_EXTS, mediaType: 'photo' },
    ];
    for (const src of scanSources) {
      let entries = [];
      try {
        entries = fs.readdirSync(src.dir);
      } catch {
        continue;
      }
      for (const f of entries) {
        const isEnc = f.toLowerCase().endsWith('.enc');
        const logicalFile = isEnc ? f.slice(0, -4) : f;
        const ext = path.extname(logicalFile).toLowerCase();
        if (!src.exts.has(ext)) continue;
        const fullPath = path.join(src.dir, f);
        try {
          if (!fs.statSync(fullPath).isFile()) continue;
        } catch {
          continue;
        }
        const id = videoIdFor(src.subDir ? `${src.subDir}/${logicalFile}` : logicalFile);
        let meta = {};
        if (rootFileSet.has(`${id}.json`)) {
          try {
            meta = JSON.parse(fs.readFileSync(metaPathFor(id), 'utf8')) || {};
          } catch {
            meta = {};
          }
        }
        let thumb = null;
        let thumbEncrypted = false;
        if (src.mediaType !== 'photo') {
          if (meta.thumb && rootFileSet.has(`${meta.thumb}.enc`)) {
            thumb = meta.thumb;
            thumbEncrypted = true;
          } else if (meta.thumb && rootFileSet.has(meta.thumb)) {
            thumb = meta.thumb;
            thumbEncrypted = !!meta.thumbEncrypted;
          } else {
            for (const tExt of ['jpg', 'png', 'webp']) {
              const cand = `${id}.${tExt}`;
              if (rootFileSet.has(`${cand}.enc`)) {
                thumb = cand;
                thumbEncrypted = true;
                break;
              }
              if (rootFileSet.has(cand)) {
                thumb = cand;
                break;
              }
            }
          }
        }
        let addedAt = Number(meta.addedAt);
        let fileSize = Number(meta.size);
        if (!Number.isFinite(addedAt) || addedAt <= 0 || !Number.isFinite(fileSize) || fileSize <= 0) {
          try {
            const st = fs.statSync(fullPath);
            if (!Number.isFinite(addedAt) || addedAt <= 0) addedAt = Math.round(st.mtimeMs);
            if (!Number.isFinite(fileSize) || fileSize <= 0) {
              fileSize = isEnc ? Math.max(0, st.size - vault.HEADER_LEN) : st.size;
            }
          } catch {
            if (!Number.isFinite(addedAt) || addedAt <= 0) addedAt = Date.now();
            if (!Number.isFinite(fileSize) || fileSize < 0) fileSize = 0;
          }
        }
        const duration = Number.isFinite(meta.duration) && meta.duration > 0 ? meta.duration : null;
        const subs = [];
        const seenSubFiles = new Set();
        if (Array.isArray(meta.subs)) {
          for (const s of meta.subs) {
            if (s && s.lang && s.file && rootFileSet.has(s.file) && !seenSubFiles.has(s.file)) {
              seenSubFiles.add(s.file);
              subs.push({ lang: String(s.lang), label: String(s.label || s.lang.toUpperCase()), file: String(s.file) });
            }
          }
        }
        const subPrefix = `${id}.`;
        for (const fn of rootFiles) {
          if (!fn.startsWith(subPrefix) || !fn.toLowerCase().endsWith('.vtt') || seenSubFiles.has(fn)) continue;
          const lang = fn.slice(subPrefix.length, -4).toLowerCase();
          if (!lang) continue;
          seenSubFiles.add(fn);
          subs.push({ lang, label: lang.toUpperCase(), file: fn });
        }
        const ownerId =
          typeof meta.ownerId === 'string' && profileStore.has(meta.ownerId) ? meta.ownerId : 'default';
        const title = meta.title || logicalFile.replace(/\.[^.]+$/, '').replace(/_/g, ' ');
        const mediaType = ['video', 'audio', 'photo'].includes(meta.mediaType) ? meta.mediaType : src.mediaType;
        const sourceSite = typeof meta.sourceSite === 'string' && meta.sourceSite ? meta.sourceSite : 'local';
        const month = typeof meta.month === 'string' && meta.month ? meta.month : monthKey(addedAt);
        const category =
          typeof meta.category === 'string' && meta.category
            ? meta.category
            : autoClassify({ title, mediaType, duration, sourceSite, fileName: logicalFile }).category;
        const item = {
          id,
          title,
          fileName: logicalFile,
          subDir: src.subDir,
          folder: sanitizeFolderPath(meta.folder || ''),
          mediaType,
          category,
          sourceSite,
          month,
          filePath: fullPath,
          encrypted: isEnc || !!meta.encrypted,
          thumb,
          thumbEncrypted,
          duration,
          size: fileSize,
          favorite: !!meta.favorite,
          tags: sanitizeTags(meta.tags),
          subs,
          ownerId,
          sharedWith: sanitizeSharedWith(meta.sharedWith, ownerId),
          addedAt,
        };
        library.set(id, item);
      }
    }
    if (library.size) console.log(`Bibliothèque Tube : ${library.size} média(s) rechargé(s).`);
  } catch {
    /* dossier vide ou illisible */
  }

  // Purge optionnelle des vidéos trop anciennes (LIB_TTL_MS).
  if (LIB_TTL_MS > 0) {
    setInterval(async () => {
      const now = Date.now();
      for (const v of [...library.values()]) {
        if (v.addedAt && now - v.addedAt > LIB_TTL_MS) {
          library.delete(v.id);
          await removeVideoFiles(v);
        }
      }
    }, 3600_000).unref();
  }

  // Purge des miniatures, sous-titres et métadonnées orphelins dont l'id n'existe plus.
  const IGNORE_MEDIA_ENTRIES = new Set(['profiles.json', 'playlists.json', 'vaults.json', 'photos', 'music', 'browser-sessions']);
  setInterval(async () => {
    try {
      const files = await fsp.readdir(MEDIA_DIR);
      for (const f of files) {
        if (IGNORE_MEDIA_ENTRIES.has(f)) continue;
        const m = /^([0-9a-f]{18})(?:\.[a-z0-9_-]+)?\.(jpg|jpeg|png|webp|json|vtt)(?:\.enc)?$/i.exec(f);
        if (m && !library.has(m[1])) {
          await fsp.rm(path.join(MEDIA_DIR, f), { force: true }).catch(() => {});
        }
      }
    } catch {
      /* dossier illisible : on ignore */
    }
  }, 86_400_000).unref();
}

// Nettoyage périodique des jobs expirés.
setInterval(() => {
  const now = Date.now();
  for (const job of jobs.values()) {
    const age = now - job.createdAt;
    const stale = job.status === 'done' && job.readyAt && now - job.readyAt > FILE_TTL_MS;
    if (stale || age > FILE_TTL_MS * 4) {
      if (job.proc) job.proc.kill('SIGKILL');
      cleanupJob(job);
    }
  }
}, 60_000).unref();

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', TRUST_PROXY === 'false' ? false : Number(TRUST_PROXY) || TRUST_PROXY);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
const jsonDefault = express.json({ limit: '256kb' }); // 256kb : marge pour un cookies.txt
app.use((req, res, next) => {
  if (req.path.startsWith('/api/tube/thumb/') || req.path.startsWith('/api/tube/sub/')) return next();
  return jsonDefault(req, res, next);
});

const apiWriteLimiter = rateLimit({
  windowMs: 60_000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) =>
    req.method === 'GET' ||
    req.method === 'HEAD' ||
    req.path === '/tube/upload' ||
    String(req.originalUrl || '').startsWith('/api/tube/upload'),
});
const uploadLimiter = rateLimit({
  windowMs: 60_000,
  max: 3000,
  standardHeaders: true,
  legacyHeaders: false,
});
const apiReadLimiter = rateLimit({
  windowMs: 60_000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method !== 'GET' && req.method !== 'HEAD',
});
const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
});
// CORS strictement limité aux extensions navigateur (Chrome/Firefox).
const EXT_ORIGIN_RE = /^(chrome|moz)-extension:\/\/[a-z0-9_-]+$/i;
app.use('/api/', (req, res, next) => {
  const origin = req.headers && req.headers.origin;
  if (origin && EXT_ORIGIN_RE.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-downll-token, X-File-Name, X-Profile-Id, X-Tags');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') return res.status(204).end();
  }
  next();
});
app.use('/api/', apiWriteLimiter, apiReadLimiter);

// --- Authentification (login/logout/health restent publics) ------------------
app.post('/api/login', loginLimiter, (req, res) => {
  if (!auth.enabled()) return res.json({ ok: true });
  const secret = req.body && (req.body.pin != null ? req.body.pin : req.body.password);
  if (!auth.checkPassword(secret)) {
    return res.status(401).json({ error: auth.isPinMode() ? 'Code PIN incorrect.' : 'Mot de passe incorrect.' });
  }
  auth.issueCookie(res, req);
  res.json({ ok: true });
});

app.post('/api/logout', (req, res) => {
  auth.clearCookie(res, req);
  res.json({ ok: true });
});

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    active: activeDownloads,
    jobs: jobs.size,
    proxy: !!getActiveProxy(),
    tor: {
      available: !!getActiveProxy(),
      enabled: torEnabled,
      canNewIp: hasTorControl(),
    },
    auth: auth.enabled(),
    pinMode: auth.isPinMode(),
    authed: auth.isAuthed(req),
    browser: BROWSER_ENABLED,
    hd: HD_ENABLED,
    ext: EXT_ENABLED,
    tube: TUBE_ENABLED,
    ffmpeg: HAS_FFMPEG,
    archives: archives.getCapabilities(),
    videos: library.size,
    build: BUILD,
  });
});

// --- Mur d'authentification (tout le reste) ----------------------------------
app.use((req, res, next) => {
  if (auth.isAuthed(req)) return next();
  if (req.path.startsWith('/api/')) {
    return res.status(401).json({ error: 'Authentification requise.' });
  }
  // Page : on sert l'écran de connexion (autonome, sans assets externes).
  res.status(401).sendFile(path.join(__dirname, 'public', 'login.html'));
});

// --- Contrôle Tor (ON/OFF global + nouvelle IP) ------------------------------
app.get('/api/tor', async (req, res) => {
  res.json(await probeTor());
});

app.post('/api/tor', async (req, res) => {
  const next = !!(req.body && req.body.enabled);
  if (next) {
    const st = await probeTor();
    if (!st.reachable) {
      torEnabled = false;
      return res.status(503).json({
        error: "Tor n'est pas joignable (démarre avec Docker ou lance Tor sur le port 9050/9150).",
        ...st,
        enabled: false,
      });
    }
    torEnabled = true;
    return res.json({ ok: true, ...st, enabled: true });
  }
  torEnabled = false;
  res.json({
    ok: true,
    available: !!getActiveProxy(),
    reachable: !!getActiveProxy(),
    enabled: false,
    canNewIp: hasTorControl(),
  });
});

app.post('/api/tor/newip', async (req, res) => {
  if (!hasTorControl()) {
    return res.status(503).json({
      error: "Changement d'IP indisponible (port de contrôle Tor non configuré).",
    });
  }
  try {
    await torControl.newIdentity({
      host: TOR_CTL_HOST,
      port: TOR_CTL_PORT,
      password: TOR_CONTROL_PASSWORD,
    });
    res.json({ ok: true });
  } catch (e) {
    res.status(503).json({ error: 'Échec nouvelle IP Tor : ' + e.message });
  }
});

app.get('/api/tor/ip', async (req, res) => {
  const st = await probeTor();
  if (!st.reachable) {
    return res.status(503).json({ error: 'Tor non joignable.' });
  }
  const active = getActiveProxy();
  const parsed = torControl.parseProxy(active);
  if (!parsed) return res.status(503).json({ error: 'Proxy Tor invalide.' });
  try {
    let raw;
    if (parsed.isSocks5) {
      const r = await torControl.socks5Fetch(TOR_IP_URL, {
        proxyHost: parsed.host,
        proxyPort: parsed.port,
        timeoutMs: 12000,
        maxBytes: 64 * 1024,
      });
      if (r.status < 200 || r.status >= 400) {
        return res.status(502).json({ error: `Vérification IP refusée (HTTP ${r.status}).` });
      }
      raw = r.body.toString('utf8');
    } else {
      const r = await fetch(TOR_IP_URL, { signal: AbortSignal.timeout(12000) });
      raw = await r.text();
    }
    const data = JSON.parse(raw);
    const ip = data.IP || data.ip || '';
    const isTor = typeof data.IsTor === 'boolean' ? data.IsTor : true;
    if (!ip) return res.status(502).json({ error: 'IP introuvable dans la réponse.' });
    res.json({ ok: true, ip, isTor });
  } catch (e) {
    res.status(502).json({ error: 'Impossible de vérifier l’IP Tor : ' + e.message });
  }
});

// Relais de miniature (évite de fuiter l'IP client ou de bloquer sur des sites filtrés).
app.get('/api/thumb-proxy', async (req, res) => {
  const url = String((req.query && req.query.url) || '').trim();
  if (!isPublicHttpUrl(url)) {
    return res.status(400).send('URL invalide.');
  }
  const useProxy = (req.query.proxy === '1' || torEnabled) && !!getActiveProxy();
  try {
    let status = 0;
    let ctype = '';
    let body;
    if (useProxy) {
      const parsed = torControl.parseProxy(getActiveProxy());
      if (parsed && parsed.isSocks5) {
        const r = await torControl.socks5Fetch(url, {
          proxyHost: parsed.host,
          proxyPort: parsed.port,
          timeoutMs: 12000,
          maxBytes: 5 * 1024 * 1024,
        });
        status = r.status;
        ctype = String(r.headers['content-type'] || '');
        body = r.body;
      }
    }
    if (body === undefined) {
      const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
      status = r.status;
      ctype = String(r.headers.get('content-type') || '');
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 5 * 1024 * 1024) return res.status(413).send('Miniature trop volumineuse.');
      body = buf;
    }
    if (status < 200 || status >= 400 || !/^image\//i.test(ctype)) {
      return res.status(422).send('Miniature invalide.');
    }
    res.set({
      'Content-Type': ctype.split(';')[0].trim(),
      'Cache-Control': 'private, max-age=300',
    });
    res.send(body);
  } catch {
    res.status(502).send('Échec du chargement de la miniature.');
  }
});

// --- Métadonnées de la vidéo (vidéo unique ou playlist) --------------------
app.post('/api/info', async (req, res) => {
  const url = (req.body && req.body.url || '').trim();
  const playlist = !!(req.body && req.body.playlist);
  const wantProxy = typeof (req.body && req.body.proxy) === 'boolean' ? req.body.proxy : torEnabled;
  const useProxy = wantProxy && !!getActiveProxy();
  if (!isValidUrl(url)) {
    return res.status(400).json({ error: 'URL invalide.' });
  }
  try {
    const args = ['-J'];
    if (playlist) args.push('--flat-playlist', '--playlist-end', String(MAX_BATCH_URLS));
    else args.push('--no-playlist');
    args.push('--no-warnings', '--no-color');
    args.push(...impersonateArgs());
    args.push(...youtubeArgs());
    if (useProxy) args.push(...proxyArgsFor(crypto.randomBytes(6).toString('hex')));
    args.push(url);
    const { stdout, stderr, code } = await runYtdlp(args, {
      timeoutMs: useProxy ? Math.max(INFO_TIMEOUT_MS, 90000) : INFO_TIMEOUT_MS,
    });
    if (code !== 0) {
      const detail = (stderr || '').split('\n').filter(Boolean).pop() || '';
      if (useProxy && /proxy|socks|connection refused|timed out/i.test(stderr || '')) {
        return res.status(502).json({
          error: 'Impossible de joindre le proxy Tor (vérifie qu’il est démarré ou désactive Tor).',
          detail,
        });
      }
      return res.status(422).json({
        error: 'Impossible de lire cette URL.',
        detail,
      });
    }
    const data = JSON.parse(stdout);
    if (playlist && Array.isArray(data.entries) && data.entries.length > 0) {
      const entries = [];
      for (const e of data.entries.slice(0, MAX_BATCH_URLS)) {
        if (!e) continue;
        let entryUrl = e.webpage_url || e.url || '';
        if (entryUrl && !isValidUrl(entryUrl) && e.id && /youtube/i.test(String(data.extractor_key || data.extractor || url))) {
          entryUrl = `https://www.youtube.com/watch?v=${e.id}`;
        }
        if (!isValidUrl(entryUrl)) continue;
        entries.push({
          url: entryUrl,
          title: e.title || 'Vidéo',
          duration: e.duration || null,
        });
      }
      if (entries.length > 0) {
        return res.json({
          isPlaylist: true,
          title: data.title || 'Playlist',
          uploader: data.uploader || data.channel || '',
          count: entries.length,
          entries,
        });
      }
    }
    const heights = [
      ...new Set(
        (data.formats || [])
          .filter((f) => f.vcodec && f.vcodec !== 'none' && f.height)
          .map((f) => f.height)
      ),
    ].sort((a, b) => b - a);
    res.json({
      title: data.title || 'Vidéo',
      uploader: data.uploader || data.channel || '',
      duration: data.duration || null,
      thumbnail: data.thumbnail || null,
      extractor: data.extractor_key || data.extractor || '',
      maxHeight: heights[0] || null,
    });
  } catch (e) {
    let msg = e.message;
    if (e.message === 'timeout') msg = 'Délai dépassé en lisant l’URL.';
    else if (e.code === 'ENOENT') msg = 'yt-dlp est introuvable sur le serveur (binaire non installé).';
    res.status(500).json({ error: msg });
  }
});

// --- Lancement d'un téléchargement -------------------------------------------
app.post('/api/download', (req, res) => {
  const url = (req.body && req.body.url || '').trim();
  const quality = (req.body && req.body.quality) || 'best';
  const wantProxy = typeof (req.body && req.body.proxy) === 'boolean' ? req.body.proxy : torEnabled;
  const useProxy = wantProxy && !!getActiveProxy();
  if (!isValidUrl(url)) {
    return res.status(400).json({ error: 'URL invalide.' });
  }
  if (!QUALITY_PRESETS[quality]) {
    return res.status(400).json({ error: 'Qualité inconnue.' });
  }
  // Cookies optionnels (extension navigateur) : texte Netscape -> fichier --cookies.
  let cookiesFile = null;
  const cookiesText = req.body && typeof req.body.cookies === 'string' ? req.body.cookies : '';
  if (cookiesText && cookiesText.length < 200000 && /\t/.test(cookiesText)) {
    cookiesFile = path.join(TMP_DIR, `cookies-${crypto.randomBytes(6).toString('hex')}.txt`);
    try {
      fs.writeFileSync(cookiesFile, cookiesText);
    } catch {
      cookiesFile = null;
    }
  }
  const subtitles = !!(req.body && req.body.subtitles);
  const prof = profileStore.resolveFromRequest(req);
  let ownerId = prof.id || 'default';
  const reqPid = req.body && typeof req.body.profileId === 'string' ? req.body.profileId.trim() : '';
  if (reqPid && profileStore.has(reqPid)) {
    const target = profileStore.get(reqPid);
    if (!target.passwordHash || prof.id === reqPid) {
      ownerId = reqPid;
    }
  }
  const tags = req.body && Array.isArray(req.body.tags) ? req.body.tags : [];
  const rawRef = req.body && typeof req.body.referer === 'string' ? req.body.referer.trim() : '';
  const referer = isValidUrl(rawRef) ? rawRef : null;
  const userAgent = req.body && typeof req.body.userAgent === 'string' ? req.body.userAgent : null;
  const job = createJob({ url, quality, proxy: useProxy, cookiesFile, subtitles, ownerId, referer, userAgent, tags });
  // Titre + miniature (si fournis par le client après /api/info) : servis tels quels
  // dans la bibliothèque « Tube ». isValidUrl bloque toute miniature non-HTTP(S).
  const t = req.body && req.body.title;
  if (typeof t === 'string' && t.trim()) job.title = t.trim().slice(0, 200);
  const th = req.body && req.body.thumbnail;
  if (typeof th === 'string' && isValidUrl(th)) job.thumbUrl = th.trim();
  res.json({ jobId: job.id });
});

// --- Lancement par lot (playlist ou liste d'URLs) -----------------------------
app.post('/api/download-batch', (req, res) => {
  const rawUrls = req.body && Array.isArray(req.body.urls) ? req.body.urls : [];
  const quality = (req.body && req.body.quality) || 'best';
  const wantProxy = typeof (req.body && req.body.proxy) === 'boolean' ? req.body.proxy : torEnabled;
  const useProxy = wantProxy && !!getActiveProxy();
  if (!QUALITY_PRESETS[quality]) {
    return res.status(400).json({ error: 'Qualité inconnue.' });
  }
  const items = [];
  for (const entry of rawUrls) {
    if (items.length >= MAX_BATCH_URLS) break;
    const u = typeof entry === 'string' ? entry.trim() : String((entry && entry.url) || '').trim();
    if (!isValidUrl(u)) continue;
    const title = entry && typeof entry === 'object' && typeof entry.title === 'string' ? entry.title.trim().slice(0, 200) : '';
    items.push({ url: u, title });
  }
  if (!items.length) {
    return res.status(400).json({ error: 'Aucune URL valide.' });
  }
  const prof = profileStore.resolveFromRequest(req);
  const ownerId = prof.id || 'default';
  const jobIds = items.map((item) => {
    const job = createJob({ url: item.url, quality, proxy: useProxy, ownerId });
    if (item.title) job.title = item.title;
    return job.id;
  });
  res.json({ ok: true, count: jobIds.length, jobIds });
});

// --- Annulation d'un téléchargement ------------------------------------------
app.post('/api/cancel/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job introuvable.' });
  // Déjà terminé : rien à annuler, on renvoie l'état tel quel.
  if (job.status === 'done' || job.status === 'error' || job.status === 'canceled') {
    return res.json({ ok: true, status: job.status });
  }
  job.canceled = true;
  job.status = 'canceled';
  if (job.proc) {
    // Le SIGKILL déclenche le handler `close` -> cleanupJob + libère un slot.
    job.proc.kill('SIGKILL');
  } else {
    // Encore en file d'attente (pump l'ignorera) : on nettoie tout de suite.
    cleanupJob(job);
  }
  res.json({ ok: true, status: 'canceled' });
});

// --- Réessai et nettoyage des jobs -------------------------------------------
app.post('/api/retry/:id', async (req, res) => {
  const old = jobs.get(req.params.id);
  if (!old) return res.status(404).json({ error: 'Job introuvable.' });
  if (old.status === 'queued' || old.status === 'downloading') {
    return res.status(400).json({ error: 'Ce téléchargement est encore actif.' });
  }
  const next = createJob({
    url: old.url,
    quality: old.quality,
    proxy: old.proxy,
    subtitles: old.subtitles,
    ownerId: old.ownerId || 'default',
  });
  next.title = old.title;
  next.thumbUrl = old.thumbUrl;
  await cleanupJob(old);
  res.json({ ok: true, jobId: next.id });
});

app.delete('/api/jobs', async (req, res) => {
  let removed = 0;
  for (const j of [...jobs.values()]) {
    if (j.status === 'done' || j.status === 'error' || j.status === 'canceled') {
      await cleanupJob(j);
      removed++;
    }
  }
  res.json({ ok: true, removed });
});

// --- Liste de tous les téléchargements (y compris ceux lancés par l'extension) -
app.get('/api/jobs', (req, res) => {
  const list = [...jobs.values()]
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((j) => ({
      id: j.id,
      url: j.url,
      quality: j.quality,
      status: j.status,
      percent: j.percent,
      phase: j.phase,
      speed: j.speed,
      eta: j.eta,
      fileName: j.fileName,
      videoId: j.videoId,
      ownerId: j.ownerId || 'default',
      error: j.error,
      proxy: j.proxy,
      createdAt: j.createdAt,
    }));
  res.json({ jobs: list });
});

// --- Progression en temps réel (SSE) -----------------------------------------
app.get('/api/progress/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).end();
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  if (res.flushHeaders) res.flushHeaders();

  const send = () => {
    res.write(
      `data: ${JSON.stringify({
        status: job.status,
        percent: job.percent,
        phase: job.phase,
        speed: job.speed,
        eta: job.eta,
        fileName: job.fileName,
        videoId: job.videoId,
        error: job.error,
      })}\n\n`
    );
  };
  send();
  const iv = setInterval(() => {
    send();
    if (job.status === 'done' || job.status === 'error' || job.status === 'canceled') {
      clearInterval(iv);
      res.end();
    }
  }, 500);
  req.on('close', () => clearInterval(iv));
});

// --- Récupération du fichier --------------------------------------------------
app.get('/api/file/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job || job.status !== 'done' || !job.filePath) {
    return res.status(404).send('Fichier introuvable ou expiré.');
  }
  if (TUBE_ENABLED && job.videoId) {
    // Le fichier vit aussi dans la bibliothèque : on streamme sans supprimer
    // (l'original dans TMP_DIR sera nettoyé par le TTL ; la copie MEDIA_DIR reste).
    return streamVideoFile(req, res, job.filePath, job.fileName, false);
  }
  res.download(job.filePath, job.fileName, (err) => {
    // On supprime le fichier après l'envoi (réussi ou non) pour ne rien conserver.
    if (!err) cleanupJob(job);
  });
});

// --- Profils utilisateurs (vidéothèques séparées + partage) ------------------
function requireProfile(req, res) {
  const st = profileStore.resolveFromRequest(req);
  if (st.locked || !st.id) {
    res.status(403).json({ error: 'Profil verrouillé.', needsProfileAuth: true });
    return null;
  }
  return st;
}

function canViewVideo(v, profileId) {
  if (!v || !profileId) return false;
  if (v.ownerId === profileId) return true;
  return Array.isArray(v.sharedWith) && v.sharedWith.includes(profileId);
}

function canReadMedia(v, profileId) {
  if (canViewVideo(v, profileId)) return true;
  if (!v || !profileId) return false;
  return playlistStore.hasSharedAccess(v.id, profileId);
}

app.get('/api/profiles', (req, res) => {
  const st = profileStore.resolveFromRequest(req);
  const ownedCounts = new Map();
  const sharedCounts = new Map();
  for (const v of library.values()) {
    const oid = v.ownerId || 'default';
    ownedCounts.set(oid, (ownedCounts.get(oid) || 0) + 1);
    for (const sid of v.sharedWith || []) {
      sharedCounts.set(sid, (sharedCounts.get(sid) || 0) + 1);
    }
  }
  const profiles = profileStore.listPublic().map((p) => ({
    ...p,
    videoCount: ownedCounts.get(p.id) || 0,
    sharedCount: sharedCounts.get(p.id) || 0,
  }));
  res.json({
    activeId: st.id,
    activeProfile: st.profile,
    locked: st.locked,
    colors: profileStore.COLORS,
    profiles,
  });
});

app.post('/api/profiles', (req, res) => {
  const { name, color, password } = req.body || {};
  const created = profileStore.create({ name, color, password });
  if (created.error) return res.status(created.status || 400).json({ error: created.error });
  res.status(201).json({ ok: true, profile: created.profile });
});

app.post('/api/profiles/select', (req, res) => {
  const { id, password } = req.body || {};
  const p = profileStore.get(String(id || ''));
  if (!p) return res.status(404).json({ error: 'Profil introuvable.' });
  if (!profileStore.verifyProfilePassword(p.id, password)) {
    return res.status(403).json({
      error: password ? 'Mot de passe du profil incorrect.' : 'Mot de passe requis pour ce profil.',
      needsPassword: true,
    });
  }
  profileStore.issueCookie(res, req, p);
  vaultStore.tryUnlock(p.id, password);
  const pub = profileStore.listPublic().find((x) => x.id === p.id);
  res.json({ ok: true, activeId: p.id, activeProfile: pub, vault: vaultStore.getStatus(p.id) });
});

app.patch('/api/profiles/:id', (req, res) => {
  const st = profileStore.resolveFromRequest(req);
  const updated = profileStore.update(req.params.id, req.body || {}, { authenticatedId: st.id });
  if (updated.error) return res.status(updated.status || 400).json({ error: updated.error });
  if (updated.pwChanged && st.id === updated.profile.id) {
    profileStore.issueCookie(res, req, updated.raw);
  }
  res.json({ ok: true, profile: updated.profile });
});

app.delete('/api/profiles/:id', async (req, res) => {
  const id = String(req.params.id || '');
  const cur = profileStore.resolveFromRequest(req);
  const pw = (req.body && req.body.password) || (req.query && req.query.password);
  const removed = profileStore.remove(id, { password: pw });
  if (removed.error) return res.status(removed.status || 400).json({ error: removed.error });
  const deleteVideos = req.query.deleteVideos === '1' || !!(req.body && req.body.deleteVideos);
  for (const v of [...library.values()]) {
    if (v.ownerId === id) {
      if (deleteVideos) {
        library.delete(v.id);
        await removeVideoFiles(v);
      } else {
        v.ownerId = 'default';
        v.sharedWith = (v.sharedWith || []).filter((x) => x !== 'default' && x !== id);
        await saveVideoMeta(v);
      }
    } else if (Array.isArray(v.sharedWith) && v.sharedWith.includes(id)) {
      v.sharedWith = v.sharedWith.filter((x) => x !== id);
      await saveVideoMeta(v);
    }
  }
  if (cur.id === id) {
    const def = profileStore.get('default');
    if (def && !def.passwordHash) profileStore.issueCookie(res, req, def);
    else profileStore.clearCookie(res, req);
  }
  await fsp.rm(browserStatePath(MEDIA_DIR, id), { force: true }).catch(() => {});
  playlistStore.onProfileDeleted(id, { deleteOwned: deleteVideos });
  vaultStore.onProfileDeleted(id);
  res.json({ ok: true });
});

// --- Bibliothèque « Tube » (façon YouTube) --------------------------------------
const ALLOWED_UPLOAD_EXTS = new Set([...VIDEO_EXTS, ...AUDIO_EXTS, ...PHOTO_EXTS]);
const storyboardLocks = new Map();

function convertSrtToVtt(raw) {
  let txt = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (/^WEBVTT(?:\s|$)/i.test(txt)) return txt + '\n';
  txt = txt.replace(/(\d{1,2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  return `WEBVTT\n\n${txt}\n`;
}

function libraryEntry(v, viewerId = 'default') {
  const ownerId = v.ownerId || 'default';
  const owner = profileStore.get(ownerId) || profileStore.get('default');
  const isOwner = ownerId === viewerId;
  const mediaType = ['video', 'audio', 'photo'].includes(v.mediaType) ? v.mediaType : 'video';
  const fallbackCat = mediaType === 'photo' ? 'Photos' : mediaType === 'audio' ? 'Musique' : 'Vidéos';
  const encrypted = !!v.encrypted;
  const vaultLocked = !!(encrypted && !vaultStore.isUnlocked(ownerId));
  return {
    id: v.id,
    title: v.title,
    mediaType,
    folder: v.folder || '',
    category: v.category || fallbackCat,
    sourceSite: v.sourceSite || 'local',
    month: v.month || monthKey(v.addedAt),
    encrypted,
    vaultLocked,
    fileUrl: `/api/tube/stream/${v.id}`,
    thumb: vaultLocked ? null : (mediaType === 'photo' || v.thumb ? `/api/tube/thumb/${v.id}` : null),
    duration: v.duration || null,
    size: v.size || 0,
    favorite: !!v.favorite,
    tags: Array.isArray(v.tags) ? v.tags : [],
    subs: Array.isArray(v.subs)
      ? v.subs.map((s) => ({
          lang: s.lang,
          label: s.label,
          url: `/api/tube/sub/${v.id}/${encodeURIComponent(s.lang)}`,
        }))
      : [],
    ownerId,
    isOwner,
    sharedWith: isOwner ? (Array.isArray(v.sharedWith) ? v.sharedWith : []) : [],
    sharedBy: !isOwner && owner ? { id: owner.id, name: owner.name, color: owner.color } : null,
    addedAt: v.addedAt,
    url: `/watch/${v.id}`,
  };
}

app.get('/api/tube/videos', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const visible = [...library.values()]
    .filter((v) => canViewVideo(v, prof.id))
    .sort((a, b) => b.addedAt - a.addedAt);
  let profileBytes = 0;
  for (const v of visible) {
    if (v.ownerId === prof.id) profileBytes += v.size || 0;
  }
  res.json({
    videos: visible.map((v) => libraryEntry(v, prof.id)),
    totalBytes: profileBytes,
    globalBytes: totalLibraryBytes(),
    maxBytes: MAX_MEDIA_BYTES,
    activeProfile: prof.profile,
  });
});

app.get('/api/tube/sub/:id/:lang', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).end();
  const prof = requireProfile(req, res);
  if (!prof) return;
  const v = library.get(req.params.id);
  if (!v || !canReadMedia(v, prof.id) || !Array.isArray(v.subs)) return res.status(404).end();
  const lang = String(req.params.lang || '').toLowerCase();
  const sub = v.subs.find((s) => s.lang.toLowerCase() === lang);
  if (!sub || !sub.file) return res.status(404).end();
  res.set({ 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'private, max-age=86400' });
  res.sendFile(path.join(MEDIA_DIR, sub.file));
});

app.post('/api/tube/sub/:id', express.json({ limit: '2mb' }), async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const v = library.get(req.params.id);
  if (!v || !canViewVideo(v, prof.id)) return res.status(404).json({ error: 'Vidéo introuvable.' });
  if (v.ownerId !== prof.id) return res.status(403).json({ error: 'Seul le propriétaire peut ajouter des sous-titres.' });
  const rawLang = String((req.body && req.body.lang) || 'fr').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 12) || 'fr';
  const rawLabel = String((req.body && req.body.label) || rawLang.toUpperCase()).trim().slice(0, 24) || rawLang.toUpperCase();
  const rawContent = req.body && req.body.content;
  if (typeof rawContent !== 'string' || !rawContent.trim()) {
    return res.status(400).json({ error: 'Contenu de sous-titres vide.' });
  }
  const vtt = convertSrtToVtt(rawContent);
  const subFile = `${v.id}.${rawLang}.vtt`;
  await fsp.writeFile(path.join(MEDIA_DIR, subFile), vtt, 'utf8');
  if (!Array.isArray(v.subs)) v.subs = [];
  const idx = v.subs.findIndex((s) => s.lang.toLowerCase() === rawLang);
  const item = { lang: rawLang, label: rawLabel, file: subFile };
  if (idx >= 0) v.subs[idx] = item;
  else v.subs.push(item);
  await saveVideoMeta(v);
  res.json({ ok: true, subs: libraryEntry(v, prof.id).subs });
});

function requireVaultKey(v, res) {
  if (!v || !v.encrypted) return { ok: true, key: null };
  const ownerId = v.ownerId || 'default';
  const key = vaultStore.getKey(ownerId);
  if (!key) {
    res.status(423).json({ error: 'Coffre verrouillé. Déverrouille-le pour accéder à ce média.', vaultLocked: true });
    return { ok: false, key: null };
  }
  return { ok: true, key };
}

function streamEncryptedFile(req, res, filePath, fileName, inline, key) {
  vault.readEncryptedHeader(filePath)
    .then(async (hdr) => {
      const total = hdr.plainSize;
      const type = mimeForExt(fileName);
      const range = req.headers.range;
      res.set({
        'Content-Type': type,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
        'Content-Disposition':
          (inline ? 'inline' : 'attachment') +
          `; filename*=UTF-8''${encodeURIComponent(fileName || 'video.mp4')}`,
      });
      if (!range) {
        res.set({ 'Content-Length': String(total) });
        if (req.method === 'HEAD') return res.end();
        if (total === 0) return res.end();
        const { stream } = await vault.createDecryptedRangeStream(filePath, key, 0, total - 1);
        stream.on('error', () => {
          if (!res.headersSent) res.status(500).end();
          else res.destroy();
        });
        res.on('close', () => stream.destroy());
        return stream.pipe(res);
      }
      if (total === 0) return res.status(416).set({ 'Content-Range': 'bytes */0' }).end();
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!m || (!m[1] && !m[2])) return res.status(416).set({ 'Content-Range': `bytes */${total}` }).end();
      let start;
      let end;
      if (!m[1]) {
        const suffix = parseInt(m[2], 10);
        if (!suffix || suffix <= 0) return res.status(416).set({ 'Content-Range': `bytes */${total}` }).end();
        start = Math.max(0, total - suffix);
        end = total - 1;
      } else {
        start = parseInt(m[1], 10);
        end = m[2] ? Math.min(parseInt(m[2], 10), total - 1) : total - 1;
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= total || start > end) {
        return res.status(416).set({ 'Content-Range': `bytes */${total}` }).end();
      }
      res.status(206);
      res.set({
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': String(end - start + 1),
      });
      if (req.method === 'HEAD') return res.end();
      const { stream } = await vault.createDecryptedRangeStream(filePath, key, start, end);
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.destroy();
      });
      res.on('close', () => stream.destroy());
      stream.pipe(res);
    })
    .catch(() => {
      if (!res.headersSent) res.status(404).send('Fichier introuvable ou illisible.');
    });
}

app.get('/api/tube/mp3/:id', async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const v = library.get(req.params.id);
  if (!v || !canViewVideo(v, prof.id)) return res.status(404).json({ error: 'Vidéo introuvable.' });
  if (v.mediaType === 'photo') return res.status(400).json({ error: 'Extraction MP3 impossible pour une photo.' });
  if (!HAS_FFMPEG) {
    return res.status(503).json({ error: 'ffmpeg requis sur le serveur pour extraire le MP3.' });
  }
  const vk = requireVaultKey(v, res);
  if (!vk.ok) return;
  const tmpOut = path.join(TMP_DIR, `mp3-${v.id}-${crypto.randomBytes(4).toString('hex')}.mp3`);
  const cleanup = () => fsp.rm(tmpOut, { force: true }).catch(() => {});
  let code = -1;
  try {
    ({ code } = await withPlaintextFile(v, vk.key, (srcPath) =>
      runCmd('ffmpeg', ['-y', '-i', srcPath, '-vn', '-c:a', 'libmp3lame', '-q:a', '2', tmpOut], 120_000)
    ));
  } catch (e) {
    await cleanup();
    return res.status(e.status || 500).json({ error: e.message || 'Échec de l’extraction MP3.' });
  }
  if (code !== 0) {
    await cleanup();
    return res.status(500).json({ error: 'Échec de l’extraction MP3.' });
  }
  const base = safeName(v.title).replace(/\.mp4$/i, '') || 'audio';
  res.download(tmpOut, `${base}.mp3`, () => cleanup());
});

app.get('/api/tube/clip/:id', async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const v = library.get(req.params.id);
  if (!v || !canViewVideo(v, prof.id)) return res.status(404).json({ error: 'Vidéo introuvable.' });
  if (v.mediaType === 'photo' || v.mediaType === 'audio') {
    return res.status(400).json({ error: 'Découpe vidéo indisponible pour ce type de média.' });
  }
  if (!HAS_FFMPEG) {
    return res.status(503).json({ error: 'ffmpeg requis sur le serveur pour découper un extrait.' });
  }
  const start = Number(req.query && req.query.start);
  const end = Number(req.query && req.query.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end - start > 3600) {
    return res.status(400).json({ error: 'Bornes de découpe invalides.' });
  }
  const vk = requireVaultKey(v, res);
  if (!vk.ok) return;
  const tmpOut = path.join(TMP_DIR, `clip-${v.id}-${crypto.randomBytes(4).toString('hex')}.mp4`);
  const cleanup = () => fsp.rm(tmpOut, { force: true }).catch(() => {});
  let code = -1;
  try {
    ({ code } = await withPlaintextFile(v, vk.key, (srcPath) =>
      runCmd('ffmpeg', ['-y', '-ss', String(start), '-to', String(end), '-i', srcPath, '-c', 'copy', '-movflags', '+faststart', tmpOut], 120_000)
    ));
  } catch (e) {
    await cleanup();
    return res.status(e.status || 500).json({ error: e.message || 'Échec de la découpe vidéo.' });
  }
  if (code !== 0) {
    await cleanup();
    return res.status(500).json({ error: 'Échec de la découpe vidéo.' });
  }
  const base = safeName(v.title).replace(/\.mp4$/i, '') || 'clip';
  res.download(tmpOut, `${base}_clip.mp4`, () => cleanup());
});

async function ensureStoryboard(v) {
  const imgPath = storyPathFor(v.id);
  const metaPath = storyMetaPathFor(v.id);
  try {
    const [metaRaw] = await Promise.all([fsp.readFile(metaPath, 'utf8'), fsp.access(imgPath)]);
    const parsed = JSON.parse(metaRaw);
    if (parsed && parsed.count > 0) return parsed;
  } catch {
    /* à générer */
  }
  if (storyboardLocks.has(v.id)) return storyboardLocks.get(v.id);
  const work = (async () => {
    let dur = v.duration;
    if (!dur && HAS_FFPROBE) {
      dur = await probeMediaDuration(v.filePath);
      if (dur) {
        v.duration = dur;
        saveVideoMeta(v).catch(() => {});
      }
    }
    const maxFrames = 40;
    const cols = 5;
    const interval = Math.max(2, Math.ceil((dur || 120) / maxFrames));
    const estFrames = Math.max(1, Math.min(maxFrames, Math.ceil((dur || 120) / interval)));
    const rows = Math.max(1, Math.ceil(estFrames / cols));
    const width = 160;
    const height = 90;
    const vf = `fps=1/${interval},scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,tile=${cols}x${rows}`;
    const { code } = await runCmd(
      'ffmpeg',
      ['-y', '-i', v.filePath, '-vf', vf, '-frames:v', '1', '-q:v', '6', imgPath],
      60_000
    );
    if (code !== 0) {
      await fsp.rm(imgPath, { force: true }).catch(() => {});
      return null;
    }
    const info = {
      url: `/api/tube/storyboard/${v.id}/img`,
      width,
      height,
      cols,
      rows,
      count: estFrames,
      interval,
    };
    await fsp.writeFile(metaPath, JSON.stringify(info), 'utf8');
    return info;
  })().finally(() => storyboardLocks.delete(v.id));
  storyboardLocks.set(v.id, work);
  return work;
}

app.get('/api/tube/storyboard/:id', async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const v = library.get(req.params.id);
  if (!v || !canViewVideo(v, prof.id)) return res.status(404).json({ error: 'Vidéo introuvable.' });
  if (v.mediaType === 'photo' || v.mediaType === 'audio' || !HAS_FFMPEG || v.encrypted) return res.status(204).end();
  const info = await ensureStoryboard(v).catch(() => null);
  if (!info) return res.status(204).end();
  res.json(info);
});

app.get('/api/tube/storyboard/:id/img', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).end();
  const prof = requireProfile(req, res);
  if (!prof) return;
  const v = library.get(req.params.id);
  if (!v || !canViewVideo(v, prof.id)) return res.status(404).end();
  const imgPath = storyPathFor(v.id);
  if (!fs.existsSync(imgPath)) return res.status(404).end();
  res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' });
  res.sendFile(imgPath);
});

app.get('/api/tube/thumb/:id', async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).end();
  const prof = requireProfile(req, res);
  if (!prof) return;
  const v = library.get(req.params.id);
  if (!v || !canReadMedia(v, prof.id)) return res.status(404).end();
  if (v.mediaType === 'photo') {
    if (v.encrypted) {
      const vk = requireVaultKey(v, res);
      if (!vk.ok) return;
      try {
        const buf = await vault.decryptFileToBuffer(v.filePath, vk.key);
        res.set({ 'Content-Type': mimeForExt(v.fileName), 'Cache-Control': 'no-store' });
        return res.end(buf);
      } catch {
        return res.status(500).end();
      }
    }
    res.set({ 'Content-Type': mimeForExt(v.filePath), 'Cache-Control': 'private, max-age=86400' });
    return res.sendFile(v.filePath);
  }
  if (!v.thumb) return res.status(404).end();
  if (v.thumbEncrypted) {
    const vk = requireVaultKey({ encrypted: true, ownerId: v.ownerId }, res);
    if (!vk.ok) return;
    try {
      const buf = await vault.decryptFileToBuffer(path.join(MEDIA_DIR, `${v.thumb}.enc`), vk.key);
      res.set({ 'Content-Type': mimeForExt(v.thumb), 'Cache-Control': 'no-store' });
      return res.end(buf);
    } catch {
      return res.status(404).end();
    }
  }
  res.set({ 'Content-Type': mimeForExt(v.thumb), 'Cache-Control': 'private, max-age=86400' });
  res.sendFile(path.join(MEDIA_DIR, v.thumb));
});

// Le lecteur de la page watch capture une image de la vidéo (canvas) et
// l'envoie ici quand aucune miniature distante n'existe déjà.
app.post('/api/tube/thumb/:id', express.json({ limit: '3mb' }), async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const v = library.get(req.params.id);
  if (!v || !canViewVideo(v, prof.id)) return res.status(404).json({ error: 'Vidéo introuvable.' });
  try {
    const name = await saveThumbFromBase64(req.params.id, req.body && req.body.dataUrl);
    if (!name) return res.status(400).json({ error: 'Image invalide.' });
    res.json({ ok: true, thumb: `/api/tube/thumb/${v.id}` });
  } catch (e) {
    res.status(500).json({ error: 'Échec de la miniature.' });
  }
});

// Durée (secondes) relevée par le lecteur, pour l'afficher sur la vignette.
app.post('/api/tube/duration/:id', express.json({ limit: '1kb' }), (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const v = library.get(req.params.id);
  const d = Number(req.body && req.body.seconds);
  if (!v || !canViewVideo(v, prof.id)) return res.status(404).json({ error: 'Vidéo introuvable.' });
  if (!Number.isFinite(d) || d <= 0 || d > 86400) return res.status(400).json({ error: 'Durée invalide.' });
  v.duration = Math.round(d);
  saveVideoMeta(v).catch(() => {});
  res.json({ ok: true });
});

// Auto-organisation (catégorie, mois, source et tags suggérés) sur les médias du profil.
app.post('/api/tube/auto-organize', async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const onlyMissing = !!(req.body && req.body.onlyMissing);
  let updated = 0;
  const categories = {};
  for (const v of library.values()) {
    if (v.ownerId !== prof.id) continue;
    const cls = autoClassify({
      title: v.title,
      mediaType: v.mediaType || 'video',
      duration: v.duration,
      sourceSite: v.sourceSite || 'local',
      fileName: v.fileName,
    });
    const nextMonth = v.month || monthKey(v.addedAt);
    const nextSource = v.sourceSite || 'local';
    let changed = false;
    if ((!onlyMissing || !v.category) && v.category !== cls.category) {
      v.category = cls.category;
      changed = true;
    }
    if (v.month !== nextMonth) {
      v.month = nextMonth;
      changed = true;
    }
    if (v.sourceSite !== nextSource) {
      v.sourceSite = nextSource;
      changed = true;
    }
    if (cls.suggestedTags && cls.suggestedTags.length) {
      const merged = sanitizeTags([...(v.tags || []), ...cls.suggestedTags]);
      if (merged.length !== (v.tags || []).length) {
        v.tags = merged;
        changed = true;
      }
    }
    const catKey = v.category || cls.category;
    categories[catKey] = (categories[catKey] || 0) + 1;
    if (changed) {
      await saveVideoMeta(v);
      updated++;
    }
  }
  res.json({ ok: true, updated, categories });
});

// --- Coffre-fort de chiffrement à la demande ---------------------------------
app.get('/api/vault/status', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  let encryptedCount = 0;
  let plainCount = 0;
  for (const v of library.values()) {
    if (v.ownerId !== prof.id) continue;
    if (v.encrypted) encryptedCount++;
    else plainCount++;
  }
  res.json({
    ...vaultStore.getStatus(prof.id),
    encryptedCount,
    plainCount,
  });
});

app.post('/api/vault/setup', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  try {
    const status = vaultStore.setup(prof.id, req.body || {});
    res.status(201).json({ ok: true, vault: status });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

app.post('/api/vault/unlock', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  try {
    const status = vaultStore.unlock(prof.id, (req.body && req.body.password) || '');
    res.json({ ok: true, vault: status });
  } catch (e) {
    res.status(e.status || 403).json({ error: e.message });
  }
});

app.post('/api/vault/lock', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  vaultStore.lock(prof.id);
  res.json({ ok: true, vault: vaultStore.getStatus(prof.id) });
});

app.patch('/api/vault/settings', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  try {
    const status = vaultStore.updateSettings(prof.id, req.body || {});
    res.json({ ok: true, vault: status });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

app.post('/api/tube/:id/encrypt', async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const v = library.get(req.params.id);
  if (!v || !canViewVideo(v, prof.id)) return res.status(404).json({ error: 'Média introuvable.' });
  if (v.ownerId !== prof.id) return res.status(403).json({ error: 'Seul le propriétaire peut chiffrer ce média.' });
  const key = vaultStore.getKey(prof.id);
  if (!key) return res.status(423).json({ error: 'Déverrouille ton coffre avant de chiffrer.', vaultLocked: true, vaultConfigured: vaultStore.isConfigured(prof.id) });
  try {
    await encryptMediaItem(v, key);
    res.json({ ok: true, video: libraryEntry(v, prof.id) });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Échec du chiffrement.' });
  }
});

app.post('/api/tube/:id/decrypt', async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const v = library.get(req.params.id);
  if (!v || !canViewVideo(v, prof.id)) return res.status(404).json({ error: 'Média introuvable.' });
  if (v.ownerId !== prof.id) return res.status(403).json({ error: 'Seul le propriétaire peut déchiffrer ce média.' });
  const key = vaultStore.getKey(prof.id);
  if (!key) return res.status(423).json({ error: 'Déverrouille ton coffre avant de déchiffrer.', vaultLocked: true, vaultConfigured: vaultStore.isConfigured(prof.id) });
  try {
    await decryptMediaItem(v, key);
    res.json({ ok: true, video: libraryEntry(v, prof.id) });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message || 'Échec du déchiffrement.' });
  }
});

app.post('/api/playlists/:id/encrypt', async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const pl = playlistStore.get(req.params.id, prof.id);
  if (!pl) return res.status(404).json({ error: 'Playlist introuvable.' });
  const key = vaultStore.getKey(prof.id);
  if (!key) return res.status(423).json({ error: 'Déverrouille ton coffre avant de chiffrer.', vaultLocked: true, vaultConfigured: vaultStore.isConfigured(prof.id) });
  let affected = 0;
  let skipped = 0;
  for (const vid of pl.items || []) {
    const v = library.get(vid);
    if (!v || v.ownerId !== prof.id) { skipped++; continue; }
    if (!v.encrypted) {
      await encryptMediaItem(v, key);
      affected++;
    }
  }
  res.json({ ok: true, affected, skipped });
});

app.post('/api/playlists/:id/decrypt', async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const pl = playlistStore.get(req.params.id, prof.id);
  if (!pl) return res.status(404).json({ error: 'Playlist introuvable.' });
  const key = vaultStore.getKey(prof.id);
  if (!key) return res.status(423).json({ error: 'Déverrouille ton coffre avant de déchiffrer.', vaultLocked: true, vaultConfigured: vaultStore.isConfigured(prof.id) });
  let affected = 0;
  let skipped = 0;
  for (const vid of pl.items || []) {
    const v = library.get(vid);
    if (!v || v.ownerId !== prof.id) { skipped++; continue; }
    if (v.encrypted) {
      await decryptMediaItem(v, key);
      affected++;
    }
  }
  res.json({ ok: true, affected, skipped });
});

// Actions groupées sur plusieurs médias (suppression, tag, partage, ajout playlist, chiffrement).
app.post('/api/tube/bulk', async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const { action, ids, tag, profileIds, playlistId } = req.body || {};
  if (!Array.isArray(ids) || !['delete', 'tag', 'share', 'playlist', 'encrypt', 'decrypt'].includes(action)) {
    return res.status(400).json({ error: 'Action groupée invalide.' });
  }
  const cleanTags = action === 'tag' ? sanitizeTags([tag]) : [];
  if (action === 'tag' && !cleanTags.length) {
    return res.status(400).json({ error: 'Tag invalide.' });
  }
  let vaultKey = null;
  if (action === 'encrypt' || action === 'decrypt') {
    vaultKey = vaultStore.getKey(prof.id);
    if (!vaultKey) {
      return res.status(423).json({
        error: 'Déverrouille ton coffre avant cette action.',
        vaultLocked: true,
        vaultConfigured: vaultStore.isConfigured(prof.id),
      });
    }
  }
  const uniqueIds = [...new Set(ids.map((x) => String(x || '')).filter(Boolean))].slice(0, 2000);
  if (action === 'playlist') {
    if (!playlistId) return res.status(400).json({ error: 'Playlist manquante.' });
    const viewable = uniqueIds.filter((vid) => {
      const v = library.get(vid);
      return v && canViewVideo(v, prof.id);
    });
    const skipped = uniqueIds.length - viewable.length;
    try {
      const playlist = playlistStore.update(String(playlistId), { addIds: viewable }, { profileId: prof.id });
      return res.json({ ok: true, affected: viewable.length, skipped, playlist });
    } catch (e) {
      return res.status(e.status || 400).json({ error: e.message });
    }
  }
  let affected = 0;
  let skipped = 0;
  for (const vid of uniqueIds) {
    const v = library.get(vid);
    if (!v || !canViewVideo(v, prof.id)) {
      skipped++;
      continue;
    }
    if (action === 'encrypt') {
      if (v.ownerId !== prof.id) { skipped++; continue; }
      if (!v.encrypted) {
        await encryptMediaItem(v, vaultKey);
        affected++;
      }
      continue;
    }
    if (action === 'decrypt') {
      if (v.ownerId !== prof.id) { skipped++; continue; }
      if (v.encrypted) {
        await decryptMediaItem(v, vaultKey);
        affected++;
      }
      continue;
    }
    if (action === 'delete') {
      if (v.ownerId === prof.id) {
        library.delete(v.id);
        await removeVideoFiles(v);
      } else {
        v.sharedWith = (v.sharedWith || []).filter((x) => x !== prof.id);
        await saveVideoMeta(v);
      }
      affected++;
    } else if (action === 'tag') {
      if (v.ownerId !== prof.id) {
        skipped++;
        continue;
      }
      v.tags = sanitizeTags([...(v.tags || []), ...cleanTags]);
      await saveVideoMeta(v);
      affected++;
    } else if (action === 'share') {
      if (v.ownerId !== prof.id) {
        skipped++;
        continue;
      }
      v.sharedWith = sanitizeSharedWith(profileIds, v.ownerId);
      await saveVideoMeta(v);
      affected++;
    }
  }
  res.json({ ok: true, affected, skipped });
});

// Import direct d'un média local (vidéo, audio → music/, photo → photos/) dans Tube.
app.post('/api/tube/upload', uploadLimiter, async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) {
    req.resume();
    return;
  }
  let uploadOwnerId = prof.id;
  const reqPid = String(req.headers['x-profile-id'] || '').trim();
  if (reqPid && profileStore.has(reqPid)) {
    const target = profileStore.get(reqPid);
    if (!target.passwordHash || prof.id === reqPid) uploadOwnerId = reqPid;
  }
  if (vaultStore.isAutoEncrypt(uploadOwnerId) && !vaultStore.isUnlocked(uploadOwnerId)) {
    req.resume();
    return res.status(423).json({ error: 'Déverrouille ton coffre avant d’importer dans un profil chiffré.', vaultLocked: true });
  }
  let uploadTags = [];
  if (req.headers['x-tags']) {
    let rawTags = String(req.headers['x-tags']);
    try { rawTags = decodeURIComponent(rawTags); } catch {}
    uploadTags = sanitizeTags(rawTags.split(','));
  }
  let uploadFolder = '';
  if (req.headers['x-folder-path']) {
    let rawFolder = String(req.headers['x-folder-path']);
    try { rawFolder = decodeURIComponent(rawFolder); } catch {}
    uploadFolder = sanitizeFolderPath(rawFolder);
  }

  let rawName = String(req.headers['x-file-name'] || 'video.mp4');
  try {
    rawName = decodeURIComponent(rawName);
  } catch {
    /* garde brut */
  }
  let cleaned = safeName(rawName);
  let parsedExt = path.extname(cleaned).toLowerCase();
  if (!parsedExt) {
    const ctype = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const EXT_BY_MIME = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/gif': '.gif',
      'image/avif': '.avif',
      'image/bmp': '.bmp',
      'image/tiff': '.tiff',
      'image/heic': '.heic',
      'image/heif': '.heif',
      'image/svg+xml': '.svg',
      'audio/mpeg': '.mp3',
      'audio/mp4': '.m4a',
      'audio/ogg': '.ogg',
      'audio/opus': '.opus',
      'audio/wav': '.wav',
      'audio/flac': '.flac',
      'video/mp4': '.mp4',
      'video/webm': '.webm',
      'video/quicktime': '.mov',
      'video/x-matroska': '.mkv',
    };
    const inferred = EXT_BY_MIME[ctype];
    if (inferred) {
      cleaned = safeName(`${cleaned}${inferred}`);
      parsedExt = inferred;
    }
  }
  if (parsedExt && !ALLOWED_UPLOAD_EXTS.has(parsedExt)) {
    req.resume();
    return res.status(415).json({ error: `Format non pris en charge (${parsedExt}).` });
  }
  const mediaType = detectMediaType(cleaned) || 'video';
  const subDir = mediaType === 'audio' ? 'music' : mediaType === 'photo' ? 'photos' : '';
  const needsConvert = mediaType === 'video' && !!parsedExt && parsedExt !== '.mp4';
  if (needsConvert && !HAS_FFMPEG) {
    req.resume();
    return res.status(415).json({
      error: 'ffmpeg requis sur le serveur pour importer ce format vidéo (seul MP4 est supporté sans ffmpeg).',
    });
  }
  const targetBase =
    mediaType === 'video' && (needsConvert || !parsedExt)
      ? `${cleaned.replace(/\.[^.]+$/, '')}.mp4`
      : cleaned;
  let dest;
  try {
    dest = await uniqueDest(targetBase, subDir);
  } catch (e) {
    req.resume();
    return res.status(500).json({ error: 'Impossible de préparer le fichier.' });
  }

  const writeTarget = needsConvert
    ? path.join(TMP_DIR, `upload-${crypto.randomBytes(6).toString('hex')}${parsedExt}`)
    : dest;
  const ws = fs.createWriteStream(writeTarget);
  let written = 0;
  let aborted = false;

  const cleanupPartial = () => {
    fsp.rm(writeTarget, { force: true }).catch(() => {});
    if (needsConvert) fsp.rm(dest, { force: true }).catch(() => {});
  };

  req.on('aborted', () => {
    aborted = true;
    ws.destroy();
    cleanupPartial();
  });

  req.on('data', (chunk) => {
    written += chunk.length;
    if (MAX_MEDIA_BYTES > 0 && written > MAX_MEDIA_BYTES) {
      aborted = true;
      req.unpipe(ws);
      ws.destroy();
      cleanupPartial();
      if (!res.headersSent) res.status(413).json({ error: 'Fichier supérieur au quota disque Tube.' });
    }
  });

  ws.on('error', () => {
    aborted = true;
    cleanupPartial();
    if (!res.headersSent) res.status(500).json({ error: 'Échec de l’enregistrement.' });
  });

  ws.on('finish', async () => {
    if (aborted) return;
    if (written === 0) {
      cleanupPartial();
      return res.status(400).json({ error: 'Fichier vide.' });
    }
    let finalSize = written;
    if (needsConvert) {
      let { code } = await runCmd(
        'ffmpeg',
        ['-y', '-i', writeTarget, '-c', 'copy', '-movflags', '+faststart', dest],
        180_000
      );
      if (code !== 0) {
        ({ code } = await runCmd(
          'ffmpeg',
          [
            '-y', '-i', writeTarget,
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
            '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart',
            dest,
          ],
          600_000
        ));
      }
      await fsp.rm(writeTarget, { force: true }).catch(() => {});
      if (code !== 0) {
        await fsp.rm(dest, { force: true }).catch(() => {});
        return res.status(500).json({ error: 'Échec de la conversion vidéo en MP4.' });
      }
      try {
        finalSize = (await fsp.stat(dest)).size;
      } catch {
        finalSize = written;
      }
    }
    const fileName = path.basename(dest);
    const id = videoIdFor(subDir ? `${subDir}/${fileName}` : fileName);
    const addedAt = Date.now();
    const title = fileName.replace(/\.[^.]+$/, '').replace(/_/g, ' ');
    const video = {
      id,
      title,
      fileName,
      subDir,
      folder: uploadFolder,
      mediaType,
      category: '',
      sourceSite: 'local',
      month: monthKey(addedAt),
      filePath: dest,
      thumb: null,
      duration: null,
      size: finalSize,
      favorite: false,
      tags: uploadTags,
      subs: [],
      ownerId: uploadOwnerId,
      sharedWith: [],
      addedAt,
    };
    if (mediaType !== 'photo' && HAS_FFPROBE) {
      video.duration = await probeMediaDuration(dest);
    }
    if (mediaType === 'video' && HAS_FFMPEG) {
      const thumbName = `${id}.jpg`;
      const seek = video.duration && video.duration < 4 ? 0 : 2;
      if (await generateThumbWithFfmpeg(dest, path.join(MEDIA_DIR, thumbName), seek)) {
        video.thumb = thumbName;
      }
    }
    const cls = autoClassify({
      title: video.title,
      mediaType: video.mediaType,
      duration: video.duration,
      sourceSite: video.sourceSite,
      fileName: video.fileName,
    });
    video.category = cls.category;
    if (!uploadTags.length && cls.suggestedTags && cls.suggestedTags.length) {
      video.tags = sanitizeTags(cls.suggestedTags);
    }
    library.set(video.id, video);
    if (vaultStore.isAutoEncrypt(uploadOwnerId)) {
      const vk = vaultStore.getKey(uploadOwnerId);
      if (vk) await encryptMediaItem(video, vk);
    }
    await saveVideoMeta(video);
    await enforceMediaQuota(video.id);
    res.status(201).json({ ok: true, video: libraryEntry(video, uploadOwnerId) });
  });

  req.pipe(ws);
});

// Helper commun pour ingérer un fichier média extrait d'une archive.
async function ingestExtractedFile({ srcPath, originalName, ownerId, tags = [], folder = '', sourceSite = 'archive' }) {
  const cleaned = safeName(originalName);
  const ext = path.extname(cleaned).toLowerCase();
  const mediaType = detectMediaType(cleaned);
  if (!mediaType || !ALLOWED_UPLOAD_EXTS.has(ext)) return null;
  const subDir = mediaType === 'audio' ? 'music' : mediaType === 'photo' ? 'photos' : '';
  const needsConvert = mediaType === 'video' && ext !== '.mp4';
  if (needsConvert && !HAS_FFMPEG) return null;

  const targetBase = needsConvert ? `${cleaned.replace(/\.[^.]+$/, '')}.mp4` : cleaned;
  const dest = await uniqueDest(targetBase, subDir);
  if (needsConvert) {
    let { code } = await runCmd(
      'ffmpeg',
      ['-y', '-i', srcPath, '-c', 'copy', '-movflags', '+faststart', dest],
      180_000
    );
    if (code !== 0) {
      ({ code } = await runCmd(
        'ffmpeg',
        ['-y', '-i', srcPath, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', dest],
        600_000
      ));
    }
    if (code !== 0) {
      await fsp.rm(dest, { force: true }).catch(() => {});
      return null;
    }
  } else {
    await fsp.copyFile(srcPath, dest);
  }
  const st = await fsp.stat(dest);
  const fileName = path.basename(dest);
  const id = videoIdFor(subDir ? `${subDir}/${fileName}` : fileName);
  const addedAt = Date.now();
  const title = fileName.replace(/\.[^.]+$/, '').replace(/_/g, ' ');
  const item = {
    id,
    title,
    fileName,
    subDir,
    folder: sanitizeFolderPath(folder),
    mediaType,
    category: '',
    sourceSite: sourceSite || 'archive',
    month: monthKey(addedAt),
    filePath: dest,
    thumb: null,
    duration: null,
    size: st.size || 0,
    favorite: false,
    tags: sanitizeTags(tags),
    subs: [],
    ownerId: profileStore.has(ownerId) ? ownerId : 'default',
    sharedWith: [],
    addedAt,
  };
  if (mediaType !== 'photo' && HAS_FFPROBE) {
    item.duration = await probeMediaDuration(dest);
  }
  if (mediaType === 'video' && HAS_FFMPEG) {
    const thumbName = `${id}.jpg`;
    const seek = item.duration && item.duration < 4 ? 0 : 2;
    if (await generateThumbWithFfmpeg(dest, path.join(MEDIA_DIR, thumbName), seek)) {
      item.thumb = thumbName;
    }
  }
  const cls = autoClassify({
    title: item.title,
    mediaType: item.mediaType,
    duration: item.duration,
    sourceSite: item.sourceSite,
    fileName: item.fileName,
  });
  item.category = cls.category;
  if (!item.tags.length && cls.suggestedTags && cls.suggestedTags.length) {
    item.tags = sanitizeTags(cls.suggestedTags);
  }
  library.set(item.id, item);
  if (vaultStore.isAutoEncrypt(item.ownerId)) {
    const vk = vaultStore.getKey(item.ownerId);
    if (vk) await encryptMediaItem(item, vk);
  }
  await saveVideoMeta(item);
  await enforceMediaQuota(item.id);
  return item;
}

// --- Archives : capacités, import/extraction, création et re-archivage -------
app.get('/api/archives/capabilities', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  res.json(archives.getCapabilities());
});

app.post('/api/tube/import-archive', async (req, res) => {
  if (!TUBE_ENABLED) {
    req.resume();
    return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  }
  const prof = requireProfile(req, res);
  if (!prof) {
    req.resume();
    return;
  }
  let uploadOwnerId = prof.id;
  const reqPid = String(req.headers['x-profile-id'] || '').trim();
  if (reqPid && profileStore.has(reqPid)) {
    const target = profileStore.get(reqPid);
    if (!target.passwordHash || prof.id === reqPid) uploadOwnerId = reqPid;
  }
  if (vaultStore.isAutoEncrypt(uploadOwnerId) && !vaultStore.isUnlocked(uploadOwnerId)) {
    req.resume();
    return res.status(423).json({ error: 'Déverrouille ton coffre avant d’importer dans un profil chiffré.', vaultLocked: true });
  }
  let uploadTags = [];
  if (req.headers['x-tags']) {
    let rawTags = String(req.headers['x-tags']);
    try { rawTags = decodeURIComponent(rawTags); } catch {}
    uploadTags = sanitizeTags(rawTags.split(','));
  }
  let rawName = String(req.headers['x-file-name'] || 'archive.zip');
  try { rawName = decodeURIComponent(rawName); } catch {}
  const cleanedName = safeName(rawName);
  if (!archives.isArchiveFileName(cleanedName)) {
    req.resume();
    return res.status(415).json({ error: `Format d’archive non pris en charge (${cleanedName}).` });
  }
  let archivePassword = '';
  if (req.headers['x-archive-password']) {
    try { archivePassword = decodeURIComponent(String(req.headers['x-archive-password'])); } catch {
      archivePassword = String(req.headers['x-archive-password']);
    }
  }
  let outPassword = '';
  if (req.headers['x-out-password']) {
    try { outPassword = decodeURIComponent(String(req.headers['x-out-password'])); } catch {
      outPassword = String(req.headers['x-out-password']);
    }
  }
  const createPlaylists = String(req.headers['x-create-playlist'] ?? '1') !== '0';

  const ext = archives.archiveExt(cleanedName);
  const workDir = path.join(TMP_DIR, `arc-imp-${crypto.randomBytes(6).toString('hex')}`);
  const archivePath = path.join(workDir, `upload${ext}`);
  const extractDir = path.join(workDir, 'out');
  await fsp.mkdir(workDir, { recursive: true });

  const ws = fs.createWriteStream(archivePath);
  let written = 0;
  let aborted = false;
  const maxArcBytes = MAX_MEDIA_BYTES > 0 ? MAX_MEDIA_BYTES : 4 * 1024 * 1024 * 1024;
  const cleanupWork = () => fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});

  req.on('aborted', () => {
    aborted = true;
    ws.destroy();
    cleanupWork();
  });
  req.on('data', (chunk) => {
    written += chunk.length;
    if (written > maxArcBytes) {
      aborted = true;
      req.unpipe(ws);
      ws.destroy();
      cleanupWork();
      if (!res.headersSent) res.status(413).json({ error: 'Archive supérieure à la limite autorisée.' });
    }
  });
  ws.on('error', () => {
    aborted = true;
    cleanupWork();
    if (!res.headersSent) res.status(500).json({ error: 'Échec de réception de l’archive.' });
  });

  ws.on('finish', async () => {
    if (aborted) return;
    if (written === 0) {
      await cleanupWork();
      return res.status(400).json({ error: 'Archive vide.' });
    }
    try {
      const { files } = await archives.extractArchive(archivePath, extractDir, {
        password: archivePassword,
        maxFiles: 500,
        maxBytes: maxArcBytes,
      });
      const archiveBase = cleanedName.slice(0, cleanedName.length - ext.length).replace(/[_-]+/g, ' ').trim() || 'Archive';
      const imported = [];
      let skippedCount = 0;
      const folderGroups = new Map();

      for (const f of files) {
        const parts = f.relPath.split('/');
        const baseFile = parts.pop();
        const relFolder = parts.join('/');
        const folderLabel = relFolder ? sanitizeFolderPath(relFolder) : sanitizeFolderPath(archiveBase);
        const item = await ingestExtractedFile({
          srcPath: f.absPath,
          originalName: baseFile,
          ownerId: uploadOwnerId,
          tags: uploadTags,
          folder: folderLabel,
          sourceSite: 'archive',
        });
        if (!item) {
          skippedCount++;
          continue;
        }
        imported.push(item);
        const gKey = relFolder || archiveBase;
        if (!folderGroups.has(gKey)) folderGroups.set(gKey, { name: parts.length ? parts[parts.length - 1] : archiveBase, ids: [] });
        folderGroups.get(gKey).ids.push(item.id);
      }

      const createdPlaylists = [];
      if (createPlaylists && imported.length > 0) {
        for (const grp of folderGroups.values()) {
          if (!grp.ids.length) continue;
          const kind = inferPlaylistKind(grp.ids);
          const plName = String(grp.name || archiveBase).trim().slice(0, 60) || 'Archive';
          const existing = playlistStore.findByNameAndOwner(plName, uploadOwnerId, kind);
          if (existing) {
            const updated = playlistStore.update(existing.id, { addIds: grp.ids }, { profileId: uploadOwnerId });
            createdPlaylists.push(decoratePlaylist(updated, uploadOwnerId));
          } else {
            const created = playlistStore.create({
              name: plName,
              ownerId: uploadOwnerId,
              kind,
              items: grp.ids,
            });
            createdPlaylists.push(decoratePlaylist(created, uploadOwnerId));
          }
        }
      }

      res.status(201).json({
        ok: true,
        importedCount: imported.length,
        skippedCount,
        videos: imported.map((v) => libraryEntry(v, uploadOwnerId)),
        playlists: createdPlaylists,
      });
    } catch (e) {
      res.status(e.status || 400).json({ error: e.message || 'Échec de l’extraction de l’archive.' });
    } finally {
      await cleanupWork();
    }
  });

  req.pipe(ws);
});

app.post('/api/archives/create', async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const body = req.body || {};
  const format = archives.normalizeTargetFormat(body.format || 'zip');
  const groupByType = body.groupByType !== false;

  let items = [];
  let defaultName = 'downll-archive';
  if (body.playlistId) {
    const pl = playlistStore.get(String(body.playlistId), prof.id);
    if (!pl) return res.status(404).json({ error: 'Playlist introuvable.' });
    defaultName = pl.name;
    items = (pl.items || []).map((id) => library.get(id)).filter(Boolean);
  } else if (Array.isArray(body.ids)) {
    const seen = new Set();
    for (const rawId of body.ids) {
      const id = String(rawId || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const v = library.get(id);
      if (v && canReadMedia(v, prof.id)) items.push(v);
    }
  }
  if (!items.length) {
    return res.status(400).json({ error: 'Aucun média valide à archiver.' });
  }

  const distinctTypes = new Set(items.map((v) => v.mediaType || 'video'));
  const useSubfolders = groupByType && distinctTypes.size > 1;
  const password = typeof body.password === 'string' ? body.password : '';
  const workDir = path.join(TMP_DIR, `arc-exp-${crypto.randomBytes(6).toString('hex')}`);
  const outPath = path.join(workDir, `export.${format}`);
  const cleanup = () => fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});

  // Vérifier que tous les médias chiffrés sont déverrouillés avant d'archiver
  for (const v of items) {
    if (v.encrypted) {
      const vk = requireVaultKey(v, res);
      if (!vk.ok) return;
    }
  }

  try {
    await fsp.mkdir(workDir, { recursive: true });
    const decDir = path.join(workDir, 'dec');
    const usedNames = new Set();
    const entries = [];
    for (const v of items) {
      const t = v.mediaType || 'video';
      const sub = useSubfolders ? (t === 'photo' ? 'photos/' : t === 'audio' ? 'music/' : 'videos/') : '';
      const rawFile = safeName(v.fileName || `${v.title}.${t === 'photo' ? 'jpg' : t === 'audio' ? 'mp3' : 'mp4'}`);
      const ext = path.extname(rawFile);
      const stem = ext ? rawFile.slice(0, -ext.length) : rawFile;
      let cand = `${sub}${rawFile}`;
      let n = 1;
      while (usedNames.has(cand.toLowerCase())) {
        cand = `${sub}${stem} (${n++})${ext}`;
      }
      usedNames.add(cand.toLowerCase());
      let absPath = v.filePath;
      if (v.encrypted) {
        await fsp.mkdir(decDir, { recursive: true });
        absPath = path.join(decDir, `${crypto.randomBytes(4).toString('hex')}-${rawFile}`);
        await vault.decryptFile(v.filePath, absPath, vaultStore.getKey(v.ownerId || 'default'));
      }
      entries.push({ absPath, archiveName: cand });
    }

    const baseName = safeName(String(body.name || defaultName)).replace(/\.(zip|rar|7z|tar\.gz|tgz|tar|dlenc)$/i, '') || 'downll-archive';
    const built = await archives.createArchiveFromFiles(entries, outPath, format, { password });
    res.download(outPath, `${baseName}.${built.ext}`, () => cleanup());
  } catch (e) {
    await cleanup();
    res.status(e.status || 500).json({ error: e.message || 'Échec de création de l’archive.' });
  }
});

app.post('/api/archives/repack', async (req, res) => {
  if (!TUBE_ENABLED) {
    req.resume();
    return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  }
  const prof = requireProfile(req, res);
  if (!prof) {
    req.resume();
    return;
  }
  let rawName = String(req.headers['x-file-name'] || 'archive.zip');
  try { rawName = decodeURIComponent(rawName); } catch {}
  const cleanedName = safeName(rawName);
  if (!archives.isArchiveFileName(cleanedName)) {
    req.resume();
    return res.status(415).json({ error: `Format d’archive source non pris en charge (${cleanedName}).` });
  }
  const targetFormat = archives.normalizeTargetFormat(req.headers['x-target-format'] || 'zip');
  let archivePassword = '';
  if (req.headers['x-archive-password']) {
    try { archivePassword = decodeURIComponent(String(req.headers['x-archive-password'])); } catch {
      archivePassword = String(req.headers['x-archive-password']);
    }
  }
  let outPassword = '';
  if (req.headers['x-out-password']) {
    try { outPassword = decodeURIComponent(String(req.headers['x-out-password'])); } catch {
      outPassword = String(req.headers['x-out-password']);
    }
  }

  const ext = archives.archiveExt(cleanedName);
  const workDir = path.join(TMP_DIR, `arc-rpk-${crypto.randomBytes(6).toString('hex')}`);
  const archivePath = path.join(workDir, `in${ext}`);
  const cleanup = () => fsp.rm(workDir, { recursive: true, force: true }).catch(() => {});
  await fsp.mkdir(workDir, { recursive: true });

  const ws = fs.createWriteStream(archivePath);
  let written = 0;
  let aborted = false;
  const maxArcBytes = MAX_MEDIA_BYTES > 0 ? MAX_MEDIA_BYTES : 4 * 1024 * 1024 * 1024;

  req.on('aborted', () => {
    aborted = true;
    ws.destroy();
    cleanup();
  });
  req.on('data', (chunk) => {
    written += chunk.length;
    if (written > maxArcBytes) {
      aborted = true;
      req.unpipe(ws);
      ws.destroy();
      cleanup();
      if (!res.headersSent) res.status(413).json({ error: 'Archive supérieure à la limite autorisée.' });
    }
  });
  ws.on('error', () => {
    aborted = true;
    cleanup();
    if (!res.headersSent) res.status(500).json({ error: 'Échec de réception.' });
  });
  ws.on('finish', async () => {
    if (aborted) return;
    if (written === 0) {
      await cleanup();
      return res.status(400).json({ error: 'Archive vide.' });
    }
    try {
      const out = await archives.repackArchive(archivePath, workDir, targetFormat, {
        password: archivePassword,
        outPassword,
        maxFiles: 500,
        maxBytes: maxArcBytes,
      });
      const baseName = cleanedName.slice(0, cleanedName.length - ext.length) || 'archive';
      res.download(out.outPath, `${baseName}.${out.ext}`, () => cleanup());
    } catch (e) {
      await cleanup();
      res.status(e.status || 400).json({ error: e.message || 'Échec de conversion de l’archive.' });
    }
  });
  req.pipe(ws);
});

// Partage d'une vidéo avec d'autres profils (propriétaire uniquement).
app.post('/api/tube/:id/share', async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const v = library.get(req.params.id);
  if (!v || !canViewVideo(v, prof.id)) return res.status(404).json({ error: 'Vidéo introuvable.' });
  if (v.ownerId !== prof.id) {
    return res.status(403).json({ error: 'Seul le propriétaire peut partager cette vidéo.' });
  }
  const profileIds = req.body && Array.isArray(req.body.profileIds) ? req.body.profileIds : [];
  v.sharedWith = sanitizeSharedWith(profileIds, v.ownerId);
  await saveVideoMeta(v);
  res.json({ ok: true, video: libraryEntry(v, prof.id) });
});

// Renommage, favori ou tags d'une vidéo de la bibliothèque (propriétaire uniquement).
app.patch('/api/tube/:id', async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const v = library.get(req.params.id);
  if (!v || !canViewVideo(v, prof.id)) return res.status(404).json({ error: 'Vidéo introuvable.' });
  if (v.ownerId !== prof.id) {
    return res.status(403).json({ error: 'Seul le propriétaire de cette vidéo peut la modifier.' });
  }
  const body = req.body || {};
  const hasTitle = typeof body.title === 'string';
  const hasFav = typeof body.favorite === 'boolean';
  const hasTags = Array.isArray(body.tags);
  const hasCategory = typeof body.category === 'string';
  if (!hasTitle && !hasFav && !hasTags && !hasCategory) {
    return res.status(400).json({ error: 'Modification invalide.' });
  }
  if (hasTitle) {
    const title = body.title.trim().slice(0, 200);
    if (!title) return res.status(400).json({ error: 'Titre invalide.' });
    v.title = title;
  }
  if (hasFav) {
    v.favorite = body.favorite;
  }
  if (hasTags) {
    v.tags = sanitizeTags(body.tags);
  }
  if (hasCategory) {
    v.category = body.category.trim().slice(0, 40);
  }
  await saveVideoMeta(v);
  res.json({ ok: true, video: libraryEntry(v, prof.id) });
});

// Suppression d'une vidéo (propriétaire = suppression disque ; destinataire = retrait du partage).
app.delete('/api/tube/:id', async (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const v = library.get(req.params.id);
  if (!v || !canViewVideo(v, prof.id)) return res.status(404).json({ error: 'Vidéo introuvable.' });
  if (v.ownerId === prof.id) {
    library.delete(v.id);
    await removeVideoFiles(v);
    return res.json({ ok: true });
  }
  v.sharedWith = (v.sharedWith || []).filter((x) => x !== prof.id);
  await saveVideoMeta(v);
  res.json({ ok: true, unshared: true });
});

// --- Playlists (multi-médias + partage inter-profils) -------------------------
function inferPlaylistKind(itemIds) {
  const types = new Set();
  for (const id of itemIds || []) {
    const v = library.get(id);
    if (!v) continue;
    types.add(['video', 'audio', 'photo'].includes(v.mediaType) ? v.mediaType : 'video');
  }
  if (types.size === 1) return [...types][0];
  return 'mixed';
}

function decoratePlaylist(p, viewerId) {
  const owner = profileStore.get(p.ownerId) || profileStore.get('default');
  const validItems = (p.items || []).filter((id) => {
    const v = library.get(id);
    return v && (canViewVideo(v, viewerId) || p.ownerId === viewerId || (p.sharedWith || []).includes(viewerId));
  });
  let coverUrl = null;
  // Couverture choisie d'abord, sinon le premier média qui a une image.
  const coverOrder = p.coverId && validItems.includes(p.coverId) ? [p.coverId, ...validItems] : validItems;
  for (const id of coverOrder) {
    const v = library.get(id);
    if (v && !(v.encrypted && !vaultStore.isUnlocked(v.ownerId || 'default')) && (v.mediaType === 'photo' || v.thumb)) {
      coverUrl = `/api/tube/thumb/${v.id}`;
      break;
    }
  }
  return {
    ...p,
    kind: p.kind || 'mixed',
    coverUrl,
    items: validItems,
    itemCount: validItems.length,
    sharedWith: p.isOwner ? p.sharedWith : [],
    sharedBy: !p.isOwner && owner ? { id: owner.id, name: owner.name, color: owner.color } : null,
  };
}

app.get('/api/playlists', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const list = playlistStore.listForProfile(prof.id).map((p) => decoratePlaylist(p, prof.id));
  res.json({ playlists: list, folders: playlistStore.listFolders(prof.id) });
});

app.get('/api/playlists/:id', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const raw = playlistStore.get(req.params.id, prof.id);
  if (!raw) return res.status(404).json({ error: 'Playlist introuvable.' });
  const playlist = decoratePlaylist(raw, prof.id);
  const items = playlist.items
    .map((id) => library.get(id))
    .filter(Boolean)
    .map((v) => libraryEntry(v, prof.id));
  res.json({ playlist, items });
});

app.post('/api/playlists', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const body = req.body || {};
  const rawItems = Array.isArray(body.items) ? body.items : [];
  const items = rawItems.filter((id) => {
    const v = library.get(String(id || ''));
    return v && canViewVideo(v, prof.id);
  });
  try {
    const kind = body.kind ? String(body.kind) : (items.length ? inferPlaylistKind(items) : 'mixed');
    if (body.reuseExisting) {
      const existing = playlistStore.findByNameAndOwner(body.name, prof.id, kind);
      if (existing) {
        const updated = playlistStore.update(existing.id, { addIds: items }, { profileId: prof.id });
        return res.status(200).json({ ok: true, reused: true, playlist: decoratePlaylist(updated, prof.id) });
      }
    }
    const created = playlistStore.create({
      name: body.name,
      description: body.description,
      kind,
      ownerId: prof.id,
      items,
      sharedWith: sanitizeSharedWith(body.sharedWith, prof.id),
      folderId: body.folderId ? String(body.folderId) : null,
    });
    res.status(201).json({ ok: true, playlist: decoratePlaylist(created, prof.id) });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

app.patch('/api/playlists/:id', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  const body = req.body || {};
  const patch = {};
  if (body.name !== undefined) patch.name = body.name;
  if (body.description !== undefined) patch.description = body.description;
  if (body.kind !== undefined) patch.kind = body.kind;
  if (body.coverId !== undefined) patch.coverId = body.coverId;
  if (Array.isArray(body.items)) {
    patch.items = body.items.map((x) => String(x || '')).filter((id) => {
      const v = library.get(id);
      return v && canViewVideo(v, prof.id);
    });
  }
  if (Array.isArray(body.addIds)) {
    patch.addIds = body.addIds.map((x) => String(x || '')).filter((id) => {
      const v = library.get(id);
      return v && canViewVideo(v, prof.id);
    });
  }
  if (Array.isArray(body.removeIds)) patch.removeIds = body.removeIds;
  if (Array.isArray(body.sharedWith)) {
    patch.sharedWith = sanitizeSharedWith(body.sharedWith, prof.id);
  }
  try {
    const updated = playlistStore.update(req.params.id, patch, { profileId: prof.id });
    res.json({ ok: true, playlist: decoratePlaylist(updated, prof.id) });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

// Rangement personnel (dossier, épingle) : ouvert aussi à qui a reçu la playlist en partage.
function playlistRoute(handler) {
  return (req, res) => {
    if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
    const prof = requireProfile(req, res);
    if (!prof) return;
    try {
      handler(req, res, prof);
    } catch (e) {
      res.status(e.status || 400).json({ error: e.message });
    }
  };
}
app.put('/api/playlists/:id/place', playlistRoute((req, res, prof) => {
  const { folderId, pinned } = req.body || {};
  res.json({ ok: true, playlist: decoratePlaylist(playlistStore.place(req.params.id, { folderId, pinned }, prof.id), prof.id) });
}));
app.post('/api/playlist-folders', playlistRoute((req, res, prof) => {
  res.status(201).json({ ok: true, folder: playlistStore.createFolder((req.body || {}).name, prof.id) });
}));
app.patch('/api/playlist-folders/:id', playlistRoute((req, res, prof) => {
  res.json({ ok: true, folder: playlistStore.renameFolder(req.params.id, (req.body || {}).name, prof.id) });
}));
app.delete('/api/playlist-folders/:id', playlistRoute((req, res, prof) => {
  playlistStore.removeFolder(req.params.id, prof.id);
  res.json({ ok: true });
}));

app.delete('/api/playlists/:id', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).json({ error: 'Bibliothèque désactivée.' });
  const prof = requireProfile(req, res);
  if (!prof) return;
  try {
    const out = playlistStore.remove(req.params.id, { profileId: prof.id });
    res.json({ ok: true, ...out });
  } catch (e) {
    res.status(e.status || 400).json({ error: e.message });
  }
});

// Page « watch » (façon YouTube) : sert la page vidéo ; les assets sont absolus.
app.get('/watch/:id', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).send('Bibliothèque désactivée.');
  res.sendFile(path.join(__dirname, 'public', 'watch.html'));
});

// Page d'accueil de la bibliothèque (grille façon YouTube).
app.get('/tube', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).send('Bibliothèque désactivée.');
  res.sendFile(path.join(__dirname, 'public', 'tube.html'));
});

// Lecture de la vidéo (streaming avec support Range : la barre de recherche
// d'un <video> envoie des requêtes « Range: bytes=... »).
app.get('/api/tube/stream/:id', (req, res) => {
  if (!TUBE_ENABLED) return res.status(404).send('Bibliothèque désactivée.');
  const prof = requireProfile(req, res);
  if (!prof) return;
  const v = library.get(req.params.id);
  if (!v || !canReadMedia(v, prof.id)) return res.status(404).send('Vidéo introuvable.');
  const inline = req.query.download !== '1' && req.query.download !== 'true';
  if (v.encrypted) {
    const vk = requireVaultKey(v, res);
    if (!vk.ok) return;
    return streamEncryptedFile(req, res, v.filePath, v.fileName, inline, vk.key);
  }
  streamVideoFile(req, res, v.filePath, v.fileName, inline);
});

/**
 * Sert un fichier vidéo en acceptant les requêtes Range (indispensable au
 * streaming <video> : le navigateur « saute » dans le fichier).
 * @param {boolean} inline  true = lecture dans le navigateur, false = téléchargement.
 */
function streamVideoFile(req, res, filePath, fileName, inline) {
  fsp.stat(filePath)
    .then((stat) => {
      const total = stat.size;
      const type = mimeForExt(filePath);
      const range = req.headers.range;
      res.set({
        'Content-Type': type,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache',
        'Content-Disposition':
          (inline ? 'inline' : 'attachment') +
          `; filename*=UTF-8''${encodeURIComponent(fileName || 'video.mp4')}`,
      });
      if (!range) {
        res.set({ 'Content-Length': String(total) });
        if (req.method === 'HEAD') return res.end();
        const stream = fs.createReadStream(filePath);
        stream.on('error', () => {
          if (!res.headersSent) res.status(500).end();
          else res.destroy();
        });
        res.on('close', () => stream.destroy());
        return stream.pipe(res);
      }
      if (total === 0) {
        res.status(416).set({ 'Content-Range': 'bytes */0' }).end();
        return;
      }
      // Formats « bytes=start-end », « bytes=start- » ou « bytes=-suffix ».
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!m || (!m[1] && !m[2])) {
        res.status(416).set({ 'Content-Range': `bytes */${total}` }).end();
        return;
      }
      let start;
      let end;
      if (!m[1]) {
        const suffix = parseInt(m[2], 10);
        if (!suffix || suffix <= 0) {
          res.status(416).set({ 'Content-Range': `bytes */${total}` }).end();
          return;
        }
        start = Math.max(0, total - suffix);
        end = total - 1;
      } else {
        start = parseInt(m[1], 10);
        end = m[2] ? Math.min(parseInt(m[2], 10), total - 1) : total - 1;
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= total || start > end) {
        res.status(416).set({ 'Content-Range': `bytes */${total}` }).end();
        return;
      }
      res.status(206);
      res.set({
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': String(end - start + 1),
      });
      if (req.method === 'HEAD') return res.end();
      const stream = fs.createReadStream(filePath, { start, end });
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.destroy();
      });
      res.on('close', () => stream.destroy());
      stream.pipe(res);
    })
    .catch(() => res.status(404).send('Fichier introuvable.'));
}

// --- Extension navigateur : ZIP pré-configuré (URL + jeton injectés) ---------
app.get('/api/extension.zip', (req, res) => {
  if (!EXT_ENABLED) return res.status(404).end();
  try {
    const extDir = path.join(__dirname, 'extension');
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const config = `self.DOWNLL_DEFAULTS = ${JSON.stringify({ url: `${proto}://${host}`, token: DOWNLL_TOKEN })};\n`;
    const files = [
      { name: 'manifest.json', data: fs.readFileSync(path.join(extDir, 'manifest.json')) },
      { name: 'background.js', data: fs.readFileSync(path.join(extDir, 'background.js')) },
      { name: 'popup.html', data: fs.readFileSync(path.join(extDir, 'popup.html')) },
      { name: 'popup.js', data: fs.readFileSync(path.join(extDir, 'popup.js')) },
      { name: 'icon128.png', data: fs.readFileSync(path.join(extDir, 'icon128.png')) },
      { name: 'config.js', data: Buffer.from(config, 'utf8') },
    ];
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="downll-extension.zip"');
    res.end(zip(files));
  } catch (e) {
    res.status(500).json({ error: 'Extension indisponible : ' + e.message });
  }
});

// --- Statique + PWA -----------------------------------------------------------
app.use(
  express.static(path.join(__dirname, 'public'), {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache');
    },
  })
);

const server = app.listen(PORT, () => {
  console.log(`DownLL en écoute sur http://localhost:${PORT}`);
  console.log(`Dossier temporaire : ${TMP_DIR}`);
  console.log(`Authentification : ${auth.enabled() ? 'activée' : 'désactivée'}`);
  if (!HAS_FFMPEG) {
    console.log('Attention : ffmpeg introuvable — téléchargement limité aux formats pré-fusionnés (audio+vidéo).');
  }
});

// --- Navigateur intégré (WebSocket /ws/browser et /ws/hd) --------------------
let browserHandle = { enabled: false };
let hdHandle = { enabled: false };
if (BROWSER_ENABLED) {
  const opts = {
    isAuthed: auth.isAuthed,
    createDownloadJob: createJob,
    proxy: CONFIGURED_PROXY,
    getProxy: getActiveProxy,
    tmpDir: TMP_DIR,
    mediaDir: MEDIA_DIR,
    resolveProfileId: (req) => profileStore.resolveFromRequest(req).id || 'default',
  };
  browserHandle = browser.setup(opts);
  if (HD_ENABLED) hdHandle = hdBrowser.setup(opts);
  // Un seul écouteur d'upgrade WebSocket -> route par chemin (/ws/browser, /ws/hd).
  server.on('upgrade', (req, socket, head) => {
    if (browserHandle.handleUpgrade && browserHandle.handleUpgrade(req, socket, head)) return;
    if (hdHandle.handleUpgrade && hdHandle.handleUpgrade(req, socket, head)) return;
    socket.destroy();
  });
  if (browserHandle.enabled) {
    console.log('Navigateur intégré : activé.' + (hdHandle.enabled ? ' (+ mode HD son/vidéo)' : ''));
  }
} else if (auth.enabled() && !browser.available) {
  console.log('Navigateur intégré : indisponible (playwright non installé).');
} else if (!auth.enabled()) {
  console.log('Navigateur intégré : désactivé (nécessite AUTH_PIN / AUTH_PASSWORD).');
}

// ---------------------------------------------------------------------------
// Arrêt propre : on tue les yt-dlp en cours et on ferme le serveur avant de
// rendre la main à systemd/Docker (sinon les sous-processus restent orphelins).
// ---------------------------------------------------------------------------
let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${signal} reçu — arrêt en cours…`);
  for (const job of jobs.values()) {
    if (job.proc) {
      try {
        job.proc.kill('SIGKILL');
      } catch {
        /* déjà mort */
      }
    }
  }
  if (browserHandle.shutdown) browserHandle.shutdown();
  if (hdHandle.shutdown) hdHandle.shutdown();
  vaultStore.lockAll();
  server.close(() => process.exit(0));
  // Filet de sécurité si des connexions (SSE ouvertes) tardent à se fermer.
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

/**
 * @typedef {Object} Video
 * @property {string} id
 * @property {string} title
 * @property {string} fileName
 * @property {string} filePath
 * @property {string|null} thumb
 * @property {number} addedAt
 */

/**
 * @typedef {Object} Job
 * @property {string} id
 * @property {string} url
 * @property {string} quality
 * @property {'queued'|'downloading'|'done'|'error'|'canceled'} status
 * @property {number} percent
 * @property {'queued'|'download'|'postprocess'} phase
 * @property {string} speed
 * @property {string} eta
 * @property {string|null} fileName
 * @property {string|null} filePath
 * @property {string|null} videoId
 * @property {string|null} title
 * @property {string|null} thumbUrl
 * @property {string|null} error
 * @property {import('child_process').ChildProcess|null} proc
 * @property {boolean} canceled
 * @property {boolean} proxy
 * @property {string|null} cookiesFile
 * @property {number} createdAt
 * @property {number|null} readyAt
 */
