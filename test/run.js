'use strict';

/**
 * Suite de tests automatisés de DownLL (`npm test`).
 * Couvre : syntaxe JS, auth HTTPS Secure, bibliothèque Tube (persistance, Range,
 * renommage, upload, quota, suppression), Tor (SOCKS5 + ControlPort + /api/tor/ip
 * + /api/thumb-proxy anti-SSRF), lots/audio et intégrité UI/player.
 */

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SERVER_JS = path.join(ROOT, 'server.js');

// ---------------------------------------------------------------------------
// 1. Vérification syntaxique de tous les fichiers JS
// ---------------------------------------------------------------------------
function checkSyntax() {
  const dirs = ['', 'lib', 'public', 'extension', 'scripts', 'test'];
  let count = 0;
  for (const d of dirs) {
    const fullDir = path.join(ROOT, d);
    if (!fs.existsSync(fullDir)) continue;
    for (const f of fs.readdirSync(fullDir)) {
      if (!f.endsWith('.js')) continue;
      const p = path.join(fullDir, f);
      const r = spawnSync(process.execPath, ['--check', p], { encoding: 'utf8' });
      assert.strictEqual(r.status, 0, `Erreur syntaxe dans ${p}:\n${r.stderr}`);
      count++;
    }
  }
  console.log(`[1/7] Syntaxe JS OK (${count} fichiers)`);
}

// ---------------------------------------------------------------------------
// 2. Vérification UI / Player / DOM
// ---------------------------------------------------------------------------
function checkUiAndPlayerAssets() {
  const indexHtml = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const requiredIndexIds = [
    'form', 'url', 'analyze', 'result', 'thumb', 'title', 'sub', 'qualities',
    'download', 'saveToTube', 'progress', 'barFill', 'progressText', 'cancel',
    'getfile', 'watchInTube', 'error', 'downloads', 'dlList', 'dlRefresh',
    'install', 'extBtn', 'extHint', 'iosHint', 'iosHintClose', 'proxyRow',
    'proxyToggle', 'playlistToggle', 'batchToggleBtn', 'batchCard', 'batchUrls',
    'batchQuality', 'batchStart', 'tabDl', 'tabBrowser', 'tabTube', 'logout',
    'view-dl', 'view-browser', 'ytMenuBtn', 'ytSidebarBg', 'torBtn', 'torNewIpBtn',
    'bvBack', 'bvForward', 'bvReload', 'bvForm', 'bvUrl', 'bvQuality',
    'bvTorRow', 'bvTor', 'bvNewIp', 'bvHd', 'bvKeyboard', 'bvDownload',
    'bvCanvas', 'bvVideo', 'bvKeys', 'bvStatus',
    'bvShell', 'bvTabs', 'bvTabAdd', 'bvBookmarks', 'bvBookmarkBtn',
    'bvAdblock', 'bvMobile', 'bvPrivate', 'bvClearCookies', 'bvPaste',
    'bvMute', 'bvFullscreen', 'bvStreamBadge', 'bvDlMenu', 'bvDlQuality',
    'bvDlSubs', 'bvDlPage', 'bvStreamList',
    'bvMenuBtn', 'bvToolsMenu', 'bvDlServer', 'bvJobToast', 'bvStateBadges',
  ];
  for (const id of requiredIndexIds) {
    assert.ok(new RegExp(`id=["']${id}["']`).test(indexHtml), `ID manquant #${id} dans public/index.html`);
  }
  assert.ok(/<div class="quality">[\s\S]*id="qualities"[\s\S]*<\/div>/.test(indexHtml));

  for (const rel of ['public/index.html', 'public/tube.html', 'public/watch.html']) {
    const h = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(h.includes('id="torBtn"') && h.includes('src="/tor-ui.js"'), `${rel} doit inclure tor-ui.js`);
    assert.ok(h.includes('id="profileBtn"') && h.includes('src="/profile-ui.js"'), `${rel} doit inclure profile-ui.js`);
    assert.ok(h.includes('yt-bottom-nav'), `${rel} doit inclure yt-bottom-nav`);
  }

  const tubeHtml = fs.readFileSync(path.join(ROOT, 'public', 'tube.html'), 'utf8');
  for (const needle of [
    'data-filter="shared"', 'data-filter="video"', 'data-filter="audio"',
    'data-filter="photo"', 'data-filter="unwatched"', 'id="ytSelectBtn"',
    'id="ytSelectBar"', 'id="ytBulkShare"', 'id="ytGroupBy"', 'id="ytAutoOrgBtn"',
    'id="ytNewPlaylistBtn"', 'id="ytBulkPlaylist"', 'id="ytLightbox"',
    'id="ytAudioBar"', 'id="ytPlaylistHeader"', 'id="ytPlaylistModal"',
    'id="ytImportFolderBtn"', 'id="ytImportFolder"', 'id="ytArchiveBtn"',
    'id="ytArchiveModal"', 'id="ytPlArchive"', 'id="ytBulkArchive"',
    'id="ytCollectionsStrip"', 'id="ytLbSlideshow"', 'id="ytVaultBtn"',
    'id="ytVaultModal"', 'id="ytPlEncrypt"', 'id="ytPlDecrypt"',
    'id="ytBulkEncrypt"', 'id="ytBulkDecrypt"', 'id="ytArcExportPw"',
    'data-filter="encrypted"', 'id="ytSelectAllChk"', 'id="ytHomeViewBtn"',
    'id="ytImportMenuBtn"', 'id="ytPlAddItems"', 'id="ytPickerModal"',
    'id="ytCardMenu"', 'id="ytPlModalSearch"', 'id="plBrowse"', 'id="plSearch"',
    'id="plSort"', 'id="plViewBtn"', 'id="ytPlReorder"', 'src="/playlists-ui.js"',
  ]) {
    assert.ok(tubeHtml.includes(needle), `tube.html manque ${needle}`);
  }

  const watchHtml = fs.readFileSync(path.join(ROOT, 'public', 'watch.html'), 'utf8');
  for (const needle of [
    'src="/player.js"', 'DownLLPlayer.attach', 'playsinline', 'webkit-playsinline',
    'ytAutoplay', 'ytRename', 'ytFav', 'ytShare', 'ytTheater', 'ytClipPanel',
    'ytMp3', 'ytTags', 'ytProfileShare', 'ytSubUpload', 'ytSubFile', 'ytSharedBadge',
    'ytAddPlaylist', 'ytPlaylistModal', 'ytEncryptToggle',
  ]) {
    assert.ok(watchHtml.includes(needle), `watch.html manque ${needle}`);
  }

  const loginHtml = fs.readFileSync(path.join(ROOT, 'public', 'login.html'), 'utf8');
  for (const needle of ['pin-dots', 'data-digit', 'pinSection', 'pwSection']) {
    assert.ok(loginHtml.includes(needle), `login.html manque ${needle}`);
  }

  const tubeCss = fs.readFileSync(path.join(ROOT, 'public', 'tube.css'), 'utf8');
  for (const sel of [
    '.vp-bar', '.vp-progress-wrap', '.vp-seek-ripple', '.vp-fs', '.vp-menu',
    '.vp-fs-top', '.vp-sleep-select', '.vp-unlock-btn', '.vp-cc-btn',
    '.vp-tooltip-thumb', '.yt-bottom-nav', '.yt-tor-btn', '.yt-toast',
    '.yt-profile-btn', '.yt-modal', '.yt-select-bar', '.yt-card-checkbox',
    '.yt-home-section', '.yt-shelf-row', '.yt-actions-bar', '.yt-card-more',
    '.yt-action-sheet',
  ]) {
    assert.ok(tubeCss.includes(sel), `tube.css manque ${sel}`);
  }
  assert.ok(!tubeCss.includes('.vp-center'), 'tube.css ne doit plus contenir .vp-center');

  const playerJs = fs.readFileSync(path.join(ROOT, 'public', 'player.js'), 'utf8');
  assert.ok(!playerJs.includes('vp-center') && !playerJs.includes('vp-play-big'), 'player.js ne doit plus avoir de boutons au centre');
  assert.ok(
    playerJs.includes('vp-fs-title') && playerJs.includes('vp-sleep-select') &&
    playerJs.includes('vp-lock-btn') && playerJs.includes('vp-unlock-btn') &&
    playerJs.includes('vp-cc-btn') && playerJs.includes('setStoryboard'),
    'player.js manque des contrôles attendus'
  );

  const swJs = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');
  assert.ok(swJs.includes('downll-v35') && swJs.includes("'/profile-ui.js'"), 'sw.js doit mettre à jour le cache');

  const sdJs = fs.readFileSync(path.join(ROOT, 'lib', 'browser.js'), 'utf8');
  assert.ok(
    sdJs.includes('bufferedAmount') && sdJs.includes('startAudioStream') && sdJs.includes('canAudio'),
    'lib/browser.js doit inclure le backpressure et le flux audio temps réel'
  );

  const hdJs = fs.readFileSync(path.join(ROOT, 'lib', 'hd-browser.js'), 'utf8');
  assert.ok(
    hdJs.includes("case 'touch':") && hdJs.includes('session.profileDir') &&
    hdJs.includes('tab-new') && hdJs.includes('tab-switch') && hdJs.includes('tab-close') &&
    hdJs.includes('PULSE_LATENCY_MSEC') && hdJs.includes('low_delay'),
    'hd-browser.js doit supporter tactile, onglets, nettoyage profileDir et basse latence'
  );

  const entrypointSh = fs.readFileSync(path.join(ROOT, 'docker-entrypoint.sh'), 'utf8');
  assert.ok(
    entrypointSh.includes('PULSE_LATENCY_MSEC=20') && entrypointSh.includes('default-fragment-size-msec = 10'),
    'docker-entrypoint.sh doit configurer PulseAudio basse latence'
  );

  const serverJs = fs.readFileSync(SERVER_JS, 'utf8');
  assert.ok(
    !serverJs.includes('tv_embedded') && !serverJs.includes('fr.*,fr,en.*,en'),
    'server.js ne doit plus utiliser tv_embedded ni fr.*,fr,en.*,en'
  );
  assert.ok(
    serverJs.includes('--sleep-subtitles') && serverJs.includes('skipSubtitles'),
    'server.js doit inclure --sleep-subtitles et le repli skipSubtitles'
  );

  const genIconsJs = fs.readFileSync(path.join(ROOT, 'scripts', 'gen-icons.js'), 'utf8');
  assert.ok(!genIconsJs.includes('5b -> 7c'), 'gen-icons.js doit utiliser le thème sombre/rouge');

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'manifest.json'), 'utf8'));
  assert.ok(manifest.share_target && manifest.share_target.action === '/', 'manifest.json doit définir share_target');

  const appJs = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  assert.ok(appJs.includes("'2160'") && appJs.includes("'1440'"), 'app.js doit proposer 4K/2K');
  assert.ok(indexHtml.includes('value="2160"') && indexHtml.includes('value="1440"') && indexHtml.includes('id="pasteBtn"') && indexHtml.includes('id="dlClear"') && indexHtml.includes('id="subsToggle"'), 'index.html manque un élément attendu');

  const extHtml = fs.readFileSync(path.join(ROOT, 'extension', 'popup.html'), 'utf8');
  for (const needle of [
    'id="quality"', 'id="tor"', 'id="subs"', 'id="profile"', 'id="profilePw"',
    'id="tags"', 'id="progWrap"', 'id="doneActions"', 'id="openTube"', 'id="dlDevice"',
    'id="source"', 'id="rescan"', 'id="dlRelay"', 'id="dlLocal"',
  ]) {
    assert.ok(extHtml.includes(needle), `extension/popup.html manque ${needle}`);
  }
  const serverSrc = fs.readFileSync(SERVER_JS, 'utf8');
  assert.ok(serverSrc.includes("'background.js'") && serverSrc.includes("'--user-agent'"), 'server.js doit inclure background.js et --user-agent');

  const legacy = ['#0f1226', '#5b8cff', '#7c3ad6', '#1d2142', '#11142e'];
  for (const rel of ['public/index.html', 'public/style.css', 'public/login.html', 'public/manifest.json', 'extension/popup.html']) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8').toLowerCase();
    for (const hex of legacy) assert.ok(!txt.includes(hex), `Ancienne couleur ${hex} trouvée dans ${rel}`);
  }
  console.log('[2/7] Intégrité UI, DOM & Player OK');
}

function checkBrowserUtils() {
  const bu = require('../lib/browser-utils');
  assert.strictEqual(bu.resolveNavigationUrl('https://youtube.com/watch?v=1'), 'https://youtube.com/watch?v=1');
  assert.strictEqual(bu.resolveNavigationUrl('vimeo.com/123'), 'https://vimeo.com/123');
  assert.strictEqual(bu.resolveNavigationUrl('localhost:3000/tube'), 'http://localhost:3000/tube');
  assert.strictEqual(
    bu.resolveNavigationUrl('concert live hd'),
    'https://duckduckgo.com/?q=concert%20live%20hd'
  );

  assert.strictEqual(bu.isBlockedAdRequest('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js'), true);
  assert.strictEqual(bu.isBlockedAdRequest('https://popads.net/pop.js'), true);
  assert.strictEqual(bu.isBlockedAdRequest('https://www.youtube.com/watch?v=abc'), false);
  assert.strictEqual(bu.isBlockedAdRequest('https://rr1---sn.googlevideo.com/videoplayback'), false);

  assert.strictEqual(bu.classifyMediaResponse('https://cdn.example.com/live/master.m3u8').kind, 'HLS');
  assert.strictEqual(
    bu.classifyMediaResponse('https://cdn.example.com/stream', 'application/dash+xml').kind,
    'DASH'
  );
  assert.strictEqual(
    bu.classifyMediaResponse('https://cdn.example.com/video.mp4', 'video/mp4', 2 * 1024 * 1024).kind,
    'MP4'
  );
  assert.strictEqual(bu.classifyMediaResponse('https://cdn.example.com/seg1.ts', 'video/mp2t', 500000), null);
  assert.strictEqual(
    bu.classifyMediaResponse('https://rr1.googlevideo.com/videoplayback?itag=18', 'video/mp4', 9000000),
    null
  );
  assert.strictEqual(bu.torProxyFor('socks5h://user:pw@tor:9050').server, 'socks5://tor:9050');
  assert.ok(bu.toNetscape([{ domain: '.example.com', path: '/', secure: true, expires: 123, name: 'sid', value: 'abc' }]).includes('sid\tabc'));
  assert.ok(bu.browserStatePath('/data/media', 'p_abc../123').endsWith(path.join('browser-sessions', 'p_abc123.json')));
  const mo = require('../lib/media-organizer');
  assert.strictEqual(mo.detectMediaType('clip.mp4'), 'video');
  assert.strictEqual(mo.detectMediaType('song.mp3'), 'audio');
  assert.strictEqual(mo.detectMediaType('pic.JPG'), 'photo');
  assert.strictEqual(mo.detectMediaType('notes.txt'), null);
  assert.strictEqual(mo.detectSourceSite('https://www.youtube.com/watch?v=abc'), 'YouTube');
  assert.strictEqual(mo.detectSourceSite('https://m.tiktok.com/@a/video/1'), 'TikTok');
  assert.strictEqual(mo.detectSourceSite(''), 'local');
  assert.strictEqual(mo.autoClassify({ mediaType: 'photo', fileName: 'Screenshot_2026.png' }).category, 'Photos');
  assert.ok(mo.autoClassify({ mediaType: 'photo', fileName: 'Screenshot_2026.png' }).suggestedTags.includes('Capture'));
  assert.strictEqual(mo.autoClassify({ mediaType: 'audio', title: 'Track Remix', duration: 200 }).category, 'Musique');
  assert.ok(mo.autoClassify({ mediaType: 'audio', title: 'Track Remix', duration: 200 }).suggestedTags.includes('Remix'));
  assert.strictEqual(mo.autoClassify({ mediaType: 'audio', title: 'Episode 42', duration: 1800 }).category, 'Podcast');
  assert.strictEqual(mo.autoClassify({ mediaType: 'video', title: 'Fast clip', duration: 30 }).category, 'Shorts');
  assert.strictEqual(mo.autoClassify({ mediaType: 'video', title: 'Minecraft gameplay', duration: 600 }).category, 'Gaming');
  assert.strictEqual(mo.autoClassify({ mediaType: 'video', title: 'Comment installer Docker', duration: 400 }).category, 'Tutoriels');
  console.log('[3/8] Utilitaires navigateur & media-organizer OK');
}

async function checkArchivesModule() {
  const arc = require('../lib/archives');
  assert.strictEqual(arc.isArchiveFileName('pack.zip'), true);
  assert.strictEqual(arc.isArchiveFileName('album.rar'), true);
  assert.strictEqual(arc.isArchiveFileName('backup.tar.gz'), true);
  assert.strictEqual(arc.isArchiveFileName('video.mp4'), false);
  assert.strictEqual(arc.sanitizeArchiveRelPath('../../etc/passwd'), null);
  assert.strictEqual(arc.sanitizeArchiveRelPath('C:\\photos\\img.jpg'), 'photos/img.jpg');
  assert.strictEqual(arc.sanitizeArchiveRelPath('/music/song.mp3'), 'music/song.mp3');

  const caps = arc.getCapabilities();
  assert.ok(caps.create.includes('zip') && caps.create.includes('tar.gz') && caps.create.includes('tar'));
  assert.ok(caps.extract.includes('zip') && caps.extract.includes('tar.gz') && caps.extract.includes('tar'));

  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'downll-test-arc-'));
  try {
    const srcA = path.join(tmpBase, 'note.txt');
    const srcB = path.join(tmpBase, 'bin.jpg');
    const contentA = Buffer.from('Bonjour DownLL UTF-8 éàç !'.repeat(40), 'utf8');
    const contentB = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
    fs.writeFileSync(srcA, contentA);
    fs.writeFileSync(srcB, contentB);
    const entries = [
      { absPath: srcA, archiveName: 'docs/note.txt' },
      { absPath: srcB, archiveName: 'photos/été.jpg' },
    ];

    // Roundtrip ZIP (Deflate + Store + Data Descriptor)
    const zipPath = path.join(tmpBase, 'test.zip');
    await arc.createZipFile(entries, zipPath);
    const zipOut = path.join(tmpBase, 'zip_out');
    const zExt = await arc.extractArchive(zipPath, zipOut);
    assert.strictEqual(zExt.files.length, 2);
    assert.deepStrictEqual(fs.readFileSync(path.join(zipOut, 'docs', 'note.txt')), contentA);
    assert.deepStrictEqual(fs.readFileSync(path.join(zipOut, 'photos', 'été.jpg')), contentB);

    // Roundtrip TAR & TAR.GZ
    const tarPath = path.join(tmpBase, 'test.tar');
    await arc.createTarFile(entries, tarPath, false);
    const tarOut = path.join(tmpBase, 'tar_out');
    const tExt = await arc.extractArchive(tarPath, tarOut);
    assert.strictEqual(tExt.files.length, 2);
    assert.deepStrictEqual(fs.readFileSync(path.join(tarOut, 'docs', 'note.txt')), contentA);

    const tgzPath = path.join(tmpBase, 'test.tar.gz');
    await arc.createTarFile(entries, tgzPath, true);
    const tgzOut = path.join(tmpBase, 'tgz_out');
    const gExt = await arc.extractArchive(tgzPath, tgzOut);
    assert.strictEqual(gExt.files.length, 2);
    assert.deepStrictEqual(fs.readFileSync(path.join(tgzOut, 'photos', 'été.jpg')), contentB);

    // Repack ZIP -> TAR.GZ
    const rpk = await arc.repackArchive(zipPath, path.join(tmpBase, 'rpk'), 'tar.gz');
    assert.strictEqual(rpk.fileCount, 2);
    assert.strictEqual(rpk.ext, 'tar.gz');
    assert.ok(fs.existsSync(rpk.outPath) && rpk.size > 0);
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
  console.log('[4/9] Module archives (ZIP/TAR/TAR.GZ, zip-slip, repack) OK');
}

async function checkVaultModule() {
  const vault = require('../lib/vault');
  const arc = require('../lib/archives');
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'downll-test-vault-'));
  try {
    const store = vault.createVaultStore(tmpBase);
    assert.strictEqual(store.isConfigured('default'), false);
    const st = store.setup('default', { password: 'vault-password-123', autoEncrypt: false, autoLockMinutes: 30 });
    assert.strictEqual(st.configured, true);
    assert.strictEqual(st.unlocked, true);
    const key = store.getKey('default');
    assert.ok(Buffer.isBuffer(key) && key.length === 32);

    // Chiffrement & déchiffrement fichier + test d'intégrité HMAC
    const src = path.join(tmpBase, 'sample.bin');
    const enc = path.join(tmpBase, 'sample.bin.enc');
    const dec = path.join(tmpBase, 'sample.dec');
    const plain = Buffer.alloc(1024);
    for (let i = 0; i < plain.length; i++) plain[i] = (i * 31 + 7) & 0xff;
    fs.writeFileSync(src, plain);

    await vault.encryptFile(src, enc, key);
    assert.ok(!fs.readFileSync(enc).equals(plain));
    await vault.decryptFile(enc, dec, key);
    assert.deepStrictEqual(fs.readFileSync(dec), plain);

    // Test plages Range non alignées sur 16 octets
    for (const [s, e] of [[0, 15], [7, 31], [16, 63], [17, 120], [1014, 1023]]) {
      const { stream } = await vault.createDecryptedRangeStream(enc, key, s, e);
      const chunks = [];
      for await (const c of stream) chunks.push(c);
      assert.deepStrictEqual(Buffer.concat(chunks), plain.subarray(s, e + 1), `Range ${s}-${e} incorrecte`);
    }

    // Détection d'altération HMAC
    const tampered = Buffer.from(fs.readFileSync(enc));
    tampered[tampered.length - 1] ^= 0xff;
    const tamperedPath = path.join(tmpBase, 'tampered.enc');
    fs.writeFileSync(tamperedPath, tampered);
    let tamperFailed = false;
    try { await vault.decryptFile(tamperedPath, path.join(tmpBase, 'bad.dec'), key); } catch { tamperFailed = true; }
    assert.strictEqual(tamperFailed, true, 'HMAC doit rejeter un fichier altéré');

    // Verrouillage + mauvais mdp + changement mdp (re-wrap DEK)
    store.lock('default');
    assert.strictEqual(store.isUnlocked('default'), false);
    assert.strictEqual(store.getKey('default'), null);
    let badPw = false;
    try { store.unlock('default', 'wrong-pw'); } catch (e) { badPw = e.status === 403; }
    assert.strictEqual(badPw, true);
    store.unlock('default', 'vault-password-123');
    store.updateSettings('default', { currentPassword: 'vault-password-123', newPassword: 'new-password-456' });
    store.lock('default');
    store.unlock('default', 'new-password-456');
    const decAfterRewrap = await vault.decryptFileToBuffer(enc, store.getKey('default'));
    assert.deepStrictEqual(decAfterRewrap, plain);

    // Archive chiffrée .dlenc (AES-256-GCM) roundtrip + mauvais mdp
    const dlencPath = path.join(tmpBase, 'secret.dlenc');
    await arc.createArchiveFromFiles([{ absPath: src, archiveName: 'secret/sample.bin' }], dlencPath, 'dlenc', { password: 'arc-secret-pw' });
    let arcBadPw = false;
    try { await arc.extractArchive(dlencPath, path.join(tmpBase, 'dl_bad'), { password: 'nope' }); } catch { arcBadPw = true; }
    assert.strictEqual(arcBadPw, true);
    const dlExt = await arc.extractArchive(dlencPath, path.join(tmpBase, 'dl_ok'), { password: 'arc-secret-pw' });
    assert.strictEqual(dlExt.files.length, 1);
    assert.deepStrictEqual(fs.readFileSync(dlExt.files[0].absPath), plain);
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
  console.log('[5/9] Coffre-fort (AES-256-CTR Range, HMAC, DEK re-wrap, .dlenc) OK');
}

// ---------------------------------------------------------------------------
// Helpers HTTP / Serveur
// ---------------------------------------------------------------------------
function req(port, urlPath, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const hdrs = { ...headers };
    let payload = body;
    if (body && typeof body === 'object' && !Buffer.isBuffer(body)) {
      payload = JSON.stringify(body);
      hdrs['Content-Type'] = hdrs['Content-Type'] || 'application/json';
      hdrs['Content-Length'] = Buffer.byteLength(payload);
    } else if (Buffer.isBuffer(body)) {
      hdrs['Content-Length'] = body.length;
    }
    const r = http.request({ host: '127.0.0.1', port, path: urlPath, method, headers: hdrs }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(buf.toString('utf8')); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, body: buf, text: buf.toString('utf8'), json });
      });
    });
    r.on('error', reject);
    if (payload != null) r.write(payload);
    r.end();
  });
}

function startServer(port, env = {}) {
  const merged = {
    ...process.env,
    PORT: String(port),
    BROWSER: '0',
    AUTH_PASSWORD: '',
    ...env,
  };
  for (const [k, v] of Object.entries(merged)) {
    if (v === undefined) delete merged[k];
  }
  return spawn(process.execPath, [SERVER_JS], {
    cwd: ROOT,
    env: merged,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitHealth(port) {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await req(port, '/api/health');
      if (r.status === 200) return r.json;
    } catch {
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  throw new Error('Serveur non prêt à temps');
}

async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  await new Promise((resolve) => {
    const t = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} resolve(); }, 3000);
    child.once('exit', () => { clearTimeout(t); resolve(); });
    try { child.kill('SIGTERM'); } catch { resolve(); }
  });
}

// ---------------------------------------------------------------------------
// 3. Tests Tube : persistance, Range, renommage, upload, quota, TUNE=0
// ---------------------------------------------------------------------------
async function testTubeAndQuota() {
  const PORT = 3461;
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'downll-test-tube-'));
  const tmpDir = path.join(tmpBase, 'tmp');
  const mediaDir = path.join(tmpBase, 'media');
  fs.mkdirSync(tmpDir, { recursive: true });
  fs.mkdirSync(mediaDir, { recursive: true });

  const sampleBuf = Buffer.concat(
    Array.from({ length: 800 }, () => Buffer.from(Array.from({ length: 256 }, (_, i) => i)))
  ); // 204800 bytes (~0.2 Mo)
  fs.writeFileSync(path.join(mediaDir, 'Sample_One.mp4'), sampleBuf);

  let child = startServer(PORT, { TMP_DIR: tmpDir, MEDIA_DIR: mediaDir, TUBE: '1' });
  try {
    const h = await waitHealth(PORT);
    assert.strictEqual(h.tube, true);
    assert.strictEqual(h.videos, 1);

    let r = await req(PORT, '/api/tube/videos');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.videos.length, 1);
    const vid = r.json.videos[0].id;
    assert.strictEqual(r.json.videos[0].size, sampleBuf.length);
    assert.strictEqual(r.json.totalBytes, sampleBuf.length);

    // Renommage, favoris & tags
    r = await req(PORT, `/api/tube/${vid}`, {
      method: 'PATCH',
      body: { title: 'Nouveau Titre', favorite: true, tags: ['Musique', 'Tuto', 'musique', '#Clip'] },
    });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.video.title, 'Nouveau Titre');
    assert.strictEqual(r.json.video.favorite, true);
    assert.deepStrictEqual(r.json.video.tags, ['Musique', 'Tuto', 'Clip']);

    // Miniature + durée + sous-titre VTT + persistance au redémarrage
    const png = 'data:image/png;base64,' + Buffer.alloc(150, 0x42).toString('base64');
    assert.strictEqual((await req(PORT, `/api/tube/thumb/${vid}`, { method: 'POST', body: { dataUrl: png } })).status, 200);
    assert.strictEqual((await req(PORT, `/api/tube/duration/${vid}`, { method: 'POST', body: { seconds: 90 } })).status, 200);
    fs.writeFileSync(path.join(mediaDir, `${vid}.fr.vtt`), 'WEBVTT\n\n00:00.000 --> 00:02.000\nBonjour\n');

    await stopServer(child);
    child = startServer(PORT, { TMP_DIR: tmpDir, MEDIA_DIR: mediaDir, TUBE: '1' });
    await waitHealth(PORT);

    r = await req(PORT, '/api/tube/videos');
    assert.strictEqual(r.json.videos[0].id, vid);
    assert.strictEqual(r.json.videos[0].title, 'Nouveau Titre');
    assert.strictEqual(r.json.videos[0].favorite, true);
    assert.deepStrictEqual(r.json.videos[0].tags, ['Musique', 'Tuto', 'Clip']);
    assert.strictEqual(r.json.videos[0].subs.length, 1);
    assert.strictEqual(r.json.videos[0].subs[0].lang, 'fr');
    assert.strictEqual(r.json.videos[0].duration, 90);
    assert.strictEqual(r.json.videos[0].thumb, `/api/tube/thumb/${vid}`);

    r = await req(PORT, `/api/tube/sub/${vid}/fr`);
    assert.strictEqual(r.status, 200);
    assert.match(String(r.headers['content-type'] || ''), /text\/vtt/);
    assert.ok(r.text.includes('WEBVTT'));

    // Endpoints MP3 / Clip & nettoyage / retry jobs
    const mp3Res = await req(PORT, `/api/tube/mp3/${vid}`);
    assert.ok(mp3Res.status === 503 || mp3Res.status === 200);
    assert.strictEqual((await req(PORT, `/api/tube/mp3/unknown`)).status, 404);
    const clipBad = await req(PORT, `/api/tube/clip/${vid}?start=20&end=10`);
    assert.ok(clipBad.status === 400 || clipBad.status === 503);
    assert.strictEqual((await req(PORT, `/api/tube/clip/unknown?start=0&end=5`)).status, 404);
    assert.strictEqual((await req(PORT, '/api/retry/nonexistent', { method: 'POST' })).status, 404);
    const clrRes = await req(PORT, '/api/jobs', { method: 'DELETE' });
    assert.strictEqual(clrRes.status, 200);
    assert.strictEqual(clrRes.json.ok, true);

    // Streaming & Range
    r = await req(PORT, `/api/tube/stream/${vid}`);
    assert.strictEqual(r.status, 200);
    assert.match(r.headers['content-disposition'], /^inline;/);
    assert.ok(r.body.equals(sampleBuf));

    r = await req(PORT, `/api/tube/stream/${vid}?download=1`);
    assert.strictEqual(r.status, 200);
    assert.match(r.headers['content-disposition'], /^attachment;/);

    r = await req(PORT, `/api/tube/stream/${vid}`, { headers: { Range: 'bytes=100-199' } });
    assert.strictEqual(r.status, 206);
    assert.ok(r.body.equals(sampleBuf.subarray(100, 200)));

    r = await req(PORT, `/api/tube/stream/${vid}`, { headers: { Range: 'bytes=-10' } });
    assert.strictEqual(r.status, 206);
    assert.ok(r.body.equals(sampleBuf.subarray(sampleBuf.length - 10)));

    r = await req(PORT, `/api/tube/stream/${vid}`, { headers: { Range: 'bytes=100-999999999' } });
    assert.strictEqual(r.status, 206);
    assert.ok(r.body.equals(sampleBuf.subarray(100)));

    r = await req(PORT, `/api/tube/stream/${vid}`, { headers: { Range: 'bytes=999999999-' } });
    assert.strictEqual(r.status, 416);

    // Upload MP4 direct
    const uploadBuf = Buffer.alloc(4096, 0x7a);
    r = await req(PORT, '/api/tube/upload', {
      method: 'POST',
      headers: { 'X-File-Name': encodeURIComponent('Mon Import.mp4') },
      body: uploadBuf,
    });
    assert.strictEqual(r.status, 201);
    const vid2 = r.json.video.id;
    assert.strictEqual(r.json.video.size, uploadBuf.length);

    // Rafale 70 GET (pas de 429)
    const burst = await Promise.all(Array.from({ length: 70 }, () => req(PORT, '/api/tube/videos')));
    assert.ok(burst.every((x) => x.status === 200));

    // Suppression
    assert.strictEqual((await req(PORT, `/api/tube/${vid}`, { method: 'DELETE' })).status, 200);
    assert.strictEqual((await req(PORT, `/api/tube/${vid2}`, { method: 'DELETE' })).status, 200);
    assert.deepStrictEqual(
      fs.readdirSync(mediaDir).filter((x) => !['profiles.json', 'playlists.json', 'vaults.json', 'photos', 'music'].includes(x)),
      []
    );

    // Quota disque MAX_MEDIA_GB (ex. 0.0001 Go ~ 107 Ko) : l'ancienne vidéo est purgée
    await stopServer(child);
    child = startServer(PORT, { TMP_DIR: tmpDir, MEDIA_DIR: mediaDir, TUBE: '1', MAX_MEDIA_GB: '0.0001' });
    await waitHealth(PORT);
    const chunkA = Buffer.alloc(70000, 0x11);
    const chunkB = Buffer.alloc(70000, 0x22);
    const upA = await req(PORT, '/api/tube/upload', { method: 'POST', headers: { 'X-File-Name': 'A.mp4' }, body: chunkA });
    assert.strictEqual(upA.status, 201);
    await new Promise((r2) => setTimeout(r2, 20));
    const upB = await req(PORT, '/api/tube/upload', { method: 'POST', headers: { 'X-File-Name': 'B.mp4' }, body: chunkB });
    assert.strictEqual(upB.status, 201);
    const listAfterQuota = (await req(PORT, '/api/tube/videos')).json.videos;
    assert.strictEqual(listAfterQuota.length, 1);
    assert.strictEqual(listAfterQuota[0].id, upB.json.video.id);

    // TUBE=0
    await stopServer(child);
    child = startServer(PORT, { TMP_DIR: tmpDir, MEDIA_DIR: mediaDir, TUBE: '0' });
    await waitHealth(PORT);
    assert.strictEqual((await req(PORT, '/tube')).status, 404);
    assert.strictEqual((await req(PORT, '/api/tube/videos')).status, 404);

    console.log('[4/7] Tube, Range, Rename, Upload & Quota OK');
  } finally {
    await stopServer(child);
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// 4. Tests Tor (tunnel SOCKS5 réel, ControlPort, /api/tor/ip, /api/thumb-proxy) + Batch + Auth HTTPS
// ---------------------------------------------------------------------------
async function testTorBatchAndAuth() {
  const PORT = 3462;
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'downll-test-tor-'));
  const tmpDir = path.join(tmpBase, 'tmp');
  const mediaDir = path.join(tmpBase, 'media');
  fs.mkdirSync(tmpDir, { recursive: true });
  fs.mkdirSync(mediaDir, { recursive: true });

  // Serveur HTTP cible simulant check.torproject.org/api/ip
  const mockIpServer = http.createServer((rq, rs) => {
    rs.setHeader('Content-Type', 'application/json');
    rs.end(JSON.stringify({ IsTor: true, IP: '185.220.101.42' }));
  });
  await new Promise((r) => mockIpServer.listen(0, '127.0.0.1', r));
  const mockIpPort = mockIpServer.address().port;

  // Tunnel SOCKS5 local capable de relayer CONNECT vers 127.0.0.1:mockIpPort
  const socksServer = net.createServer((client) => {
    client.on('error', () => {});
    let stage = 0;
    let buf = Buffer.alloc(0);
    let remote = null;
    client.on('data', (chunk) => {
      if (stage === 2 && remote) {
        remote.write(chunk);
        return;
      }
      buf = Buffer.concat([buf, chunk]);
      if (stage === 0 && buf.length >= 3) {
        buf = buf.subarray(3);
        stage = 1;
        client.write(Buffer.from([0x05, 0x00]));
      }
      if (stage === 1 && buf.length >= 7) {
        const atyp = buf[3];
        if (atyp === 0x03) {
          const len = buf[4];
          if (buf.length < 7 + len) return;
          const port = buf.readUInt16BE(5 + len);
          const rest = buf.subarray(7 + len);
          stage = 2;
          remote = net.connect({ host: '127.0.0.1', port }, () => {
            client.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 127, 0, 0, 1, 0, 0]));
            if (rest.length) remote.write(rest);
          });
          remote.on('data', (d) => { if (!client.destroyed) client.write(d); });
          remote.on('end', () => client.end());
          remote.on('error', () => client.destroy());
          client.on('end', () => remote && remote.end());
        }
      }
    });
  });

  const ctlServer = net.createServer((sock) => {
    sock.on('error', () => {});
    let buf = '';
    sock.on('data', (c) => {
      buf += c.toString();
      let nl;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line.startsWith('AUTHENTICATE') || line === 'SIGNAL NEWNYM') sock.write('250 OK\r\n');
        else if (line === 'QUIT') { sock.write('250 OK\r\n'); sock.end(); }
      }
    });
  });

  await new Promise((r) => socksServer.listen(0, '127.0.0.1', r));
  await new Promise((r) => ctlServer.listen(0, '127.0.0.1', r));
  const socksPort = socksServer.address().port;
  const ctlPort = ctlServer.address().port;

  let child = startServer(PORT, {
    TMP_DIR: tmpDir,
    MEDIA_DIR: mediaDir,
    PROXY: `socks5h://127.0.0.1:${socksPort}`,
    TOR_CONTROL: `127.0.0.1:${ctlPort}`,
    TOR_CONTROL_PASSWORD: 'pw',
    TOR_IP_URL: `http://127.0.0.1:${mockIpPort}/api/ip`,
    AUTH_PASSWORD: 'secret',
    TRUST_PROXY: '1',
  });

  try {
    await waitHealth(PORT);

    // 1. Auth cookie HTTPS Secure flag
    const unauth = await req(PORT, '/api/tor');
    assert.strictEqual(unauth.status, 401);

    const loginHttp = await req(PORT, '/api/login', { method: 'POST', body: { password: 'secret' } });
    assert.strictEqual(loginHttp.status, 200);
    const cookieHttp = String(loginHttp.headers['set-cookie'] || '');
    assert.ok(!/;\s*Secure/i.test(cookieHttp), 'HTTP ne doit pas mettre Secure');

    const loginHttps = await req(PORT, '/api/login', {
      method: 'POST',
      headers: { 'X-Forwarded-Proto': 'https' },
      body: { password: 'secret' },
    });
    assert.strictEqual(loginHttps.status, 200);
    const cookieHttps = String(loginHttps.headers['set-cookie'] || '');
    assert.ok(/;\s*Secure/i.test(cookieHttps), 'HTTPS doit ajouter Secure au cookie');
    const authCookie = cookieHttps.split(';')[0];

    // 2. Tor endpoints + IP check via tunnel SOCKS5
    let r = await req(PORT, '/api/tor', { method: 'POST', headers: { Cookie: authCookie }, body: { enabled: true } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.enabled, true);

    r = await req(PORT, '/api/tor/ip', { headers: { Cookie: authCookie } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.ip, '185.220.101.42');
    assert.strictEqual(r.json.isTor, true);

    r = await req(PORT, '/api/tor/newip', { method: 'POST', headers: { Cookie: authCookie } });
    assert.strictEqual(r.status, 200);

    // 3. Anti-SSRF sur /api/thumb-proxy
    r = await req(PORT, '/api/thumb-proxy?url=' + encodeURIComponent('http://127.0.0.1:3462/api/health'), {
      headers: { Cookie: authCookie },
    });
    assert.strictEqual(r.status, 400);

    // 4. Validation /api/download-batch (4K, 2K, audio acceptés dans QUALITY_PRESETS)
    for (const q of ['2160', '1440', 'audio']) {
      r = await req(PORT, '/api/download-batch', {
        method: 'POST',
        headers: { Cookie: authCookie },
        body: { urls: ['not-a-url'], quality: q },
      });
      assert.strictEqual(r.status, 400);
      assert.strictEqual(r.json.error, 'Aucune URL valide.', `Qualité ${q} refusée`);
    }

    console.log('[5/7] Tor SOCKS5 tunnel, Exit IP, Auth Secure cookie, SSRF & Batch OK');
  } finally {
    await stopServer(child);
    try { socksServer.close(); } catch {}
    try { ctlServer.close(); } catch {}
    try { mockIpServer.close(); } catch {}
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// 5. PIN 4566 par défaut, en-têtes sécurité & Profils (isolement, partage, mdp, bulk, SRT)
// ---------------------------------------------------------------------------
async function testDefaultPinAndProfiles() {
  const PORT = 3463;
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'downll-test-prof-'));
  const tmpDir = path.join(tmpBase, 'tmp');
  const mediaDir = path.join(tmpBase, 'media');
  fs.mkdirSync(tmpDir, { recursive: true });
  fs.mkdirSync(mediaDir, { recursive: true });

  // Serveur sans AUTH_PIN ni AUTH_PASSWORD -> PIN par défaut 4566
  let child = startServer(PORT, {
    TMP_DIR: tmpDir,
    MEDIA_DIR: mediaDir,
    TUBE: '1',
    AUTH_PASSWORD: undefined,
    AUTH_PIN: undefined,
  });

  try {
    await waitHealth(PORT);
    const hRes = await req(PORT, '/api/health');
    assert.strictEqual(hRes.status, 200);
    assert.strictEqual(hRes.json.auth, true);
    assert.strictEqual(hRes.json.pinMode, true);
    assert.strictEqual(hRes.json.authed, false);
    assert.strictEqual(hRes.headers['x-content-type-options'], 'nosniff');
    assert.strictEqual(hRes.headers['x-frame-options'], 'SAMEORIGIN');
    assert.strictEqual(hRes.headers['referrer-policy'], 'no-referrer');
    assert.strictEqual(hRes.headers['x-powered-by'], undefined);

    assert.strictEqual((await req(PORT, '/api/tube/videos')).status, 401);
    assert.strictEqual((await req(PORT, '/api/login', { method: 'POST', body: { pin: '0000' } })).status, 401);

    const loginRes = await req(PORT, '/api/login', { method: 'POST', body: { pin: '4566' } });
    assert.strictEqual(loginRes.status, 200);
    const authCookie = String(loginRes.headers['set-cookie'][0] || '').split(';')[0];
    assert.ok(authCookie.startsWith('downll_auth='));

    // Liste initiale : profil Principal par défaut
    let r = await req(PORT, '/api/profiles', { headers: { Cookie: authCookie } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.activeId, 'default');
    assert.strictEqual(r.json.profiles.length, 1);

    // Upload d'une vidéo dans Principal
    const bufA = Buffer.alloc(4096, 0x33);
    r = await req(PORT, '/api/tube/upload', {
      method: 'POST',
      headers: { Cookie: authCookie, 'X-File-Name': 'Principal_Vid.mp4' },
      body: bufA,
    });
    assert.strictEqual(r.status, 201);
    const vidA = r.json.video.id;

    // Création profil Alice (libre) & Bob (protégé par mot de passe)
    const aliceRes = await req(PORT, '/api/profiles', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { name: 'Alice' },
    });
    assert.strictEqual(aliceRes.status, 201);
    const aliceId = aliceRes.json.profile.id;

    const bobRes = await req(PORT, '/api/profiles', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { name: 'Bob', password: 'secret123' },
    });
    assert.strictEqual(bobRes.status, 201);
    assert.strictEqual(bobRes.json.profile.hasPassword, true);
    const bobId = bobRes.json.profile.id;

    // Verrouillage mot de passe de Bob
    assert.strictEqual(
      (await req(PORT, '/api/profiles/select', {
        method: 'POST',
        headers: { Cookie: authCookie },
        body: { id: bobId },
      })).status,
      403
    );
    assert.strictEqual(
      (await req(PORT, '/api/profiles/select', {
        method: 'POST',
        headers: { Cookie: authCookie },
        body: { id: bobId, password: 'wrong' },
      })).status,
      403
    );
    const bobSel = await req(PORT, '/api/profiles/select', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { id: bobId, password: 'secret123' },
    });
    assert.strictEqual(bobSel.status, 200);
    const bobProfCookie = String(bobSel.headers['set-cookie'][0] || '').split(';')[0];
    const bobCookies = `${authCookie}; ${bobProfCookie}`;

    // Isolement de Bob avant partage
    r = await req(PORT, '/api/tube/videos', { headers: { Cookie: bobCookies } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.videos.length, 0);
    assert.strictEqual((await req(PORT, `/api/tube/stream/${vidA}`, { headers: { Cookie: bobCookies } })).status, 404);

    // Partage de Principal -> Bob
    r = await req(PORT, `/api/tube/${vidA}/share`, {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { profileIds: [bobId] },
    });
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(r.json.video.sharedWith, [bobId]);

    // Bob voit la vidéo partagée, la stream, ne peut pas la renommer, peut la retirer sans affecter Principal
    r = await req(PORT, '/api/tube/videos', { headers: { Cookie: bobCookies } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.videos.length, 1);
    assert.strictEqual(r.json.videos[0].isOwner, false);
    assert.strictEqual(r.json.videos[0].sharedBy.name, 'Principal');

    assert.strictEqual((await req(PORT, `/api/tube/stream/${vidA}`, { headers: { Cookie: bobCookies } })).status, 200);
    assert.strictEqual(
      (await req(PORT, `/api/tube/${vidA}`, {
        method: 'PATCH',
        headers: { Cookie: bobCookies },
        body: { title: 'Interdit' },
      })).status,
      403
    );
    const unshareRes = await req(PORT, `/api/tube/${vidA}`, { method: 'DELETE', headers: { Cookie: bobCookies } });
    assert.strictEqual(unshareRes.status, 200);
    assert.strictEqual(unshareRes.json.unshared, true);
    assert.strictEqual((await req(PORT, '/api/tube/videos', { headers: { Cookie: bobCookies } })).json.videos.length, 0);
    assert.strictEqual((await req(PORT, '/api/tube/videos', { headers: { Cookie: authCookie } })).json.videos.length, 1);

    // Import sous-titres .srt convertis en WEBVTT
    r = await req(PORT, `/api/tube/sub/${vidA}`, {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { lang: 'fr', content: '1\n00:00:01,500 --> 00:00:03,000\nSalut\n' },
    });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.subs[0].lang, 'fr');
    const subRes = await req(PORT, `/api/tube/sub/${vidA}/fr`, { headers: { Cookie: authCookie } });
    assert.strictEqual(subRes.status, 200);
    assert.ok(subRes.text.includes('WEBVTT') && subRes.text.includes('00:00:01.500 --> 00:00:03.000'));

    // Actions groupées (bulk tag, share, delete)
    const upB = await req(PORT, '/api/tube/upload', {
      method: 'POST',
      headers: { Cookie: authCookie, 'X-File-Name': 'Second.mp4' },
      body: Buffer.alloc(2048, 0x44),
    });
    assert.strictEqual(upB.status, 201);
    const vidB = upB.json.video.id;
    r = await req(PORT, '/api/tube/bulk', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { action: 'tag', ids: [vidA, vidB], tag: 'Collection' },
    });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.affected, 2);
    r = await req(PORT, '/api/tube/bulk', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { action: 'share', ids: [vidA], profileIds: [aliceId] },
    });
    assert.strictEqual(r.status, 200);
    r = await req(PORT, '/api/tube/bulk', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { action: 'delete', ids: [vidB] },
    });
    assert.strictEqual(r.status, 200);

    // Upload non-MP4 sans ffmpeg + Storyboard
    const mkvRes = await req(PORT, '/api/tube/upload', {
      method: 'POST',
      headers: { Cookie: authCookie, 'X-File-Name': 'clip.mkv' },
      body: Buffer.alloc(1024, 0x55),
    });
    assert.ok(mkvRes.status === 415 || mkvRes.status === 201 || mkvRes.status === 500);
    const sbRes = await req(PORT, `/api/tube/storyboard/${vidA}`, { headers: { Cookie: authCookie } });
    assert.ok(sbRes.status === 204 || sbRes.status === 200);

    // Extension Chrome : /api/health -> ext:true, ZIP pré-configuré, CORS & x-downll-token
    assert.strictEqual((await req(PORT, '/api/health')).json.ext, true);
    const zipRes = await req(PORT, '/api/extension.zip', { headers: { Cookie: authCookie } });
    assert.strictEqual(zipRes.status, 200);
    const zipText = zipRes.body.toString('latin1');
    assert.ok(zipText.includes('background.js'), 'extension.zip doit inclure background.js');
    const tokMatch = /"token":"([0-9a-f]{32})"/.exec(zipText);
    assert.ok(tokMatch && tokMatch[1], 'extension.zip doit contenir un token dérivé dans config.js');
    const extToken = tokMatch[1];

    const corsExt = await req(PORT, '/api/download', {
      method: 'OPTIONS',
      headers: { Origin: 'chrome-extension://abcdefghijklmnop' },
    });
    assert.strictEqual(corsExt.status, 204);
    assert.strictEqual(corsExt.headers['access-control-allow-origin'], 'chrome-extension://abcdefghijklmnop');
    assert.strictEqual(corsExt.headers['access-control-allow-credentials'], 'true');

    const corsEvil = await req(PORT, '/api/download', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' },
    });
    assert.strictEqual(corsEvil.headers['access-control-allow-origin'], undefined);

    const extDl = await req(PORT, '/api/download', {
      method: 'POST',
      headers: { 'x-downll-token': extToken },
      body: {
        url: 'invalid',
        profileId: aliceId,
        tags: ['ExtTest'],
        referer: 'https://example.com/post',
        userAgent: 'Mozilla/5.0 Chrome/125.0',
      },
    });
    assert.strictEqual(extDl.status, 400, 'x-downll-token valide doit passer le mur auth (400 URL invalide)');

    const extRelay = await req(PORT, '/api/tube/upload', {
      method: 'POST',
      headers: {
        'x-downll-token': extToken,
        'X-File-Name': encodeURIComponent('Relay_PC.mp4'),
        'X-Profile-Id': aliceId,
        'X-Tags': encodeURIComponent('Relais,PC'),
      },
      body: Buffer.alloc(1024, 0x66),
    });
    assert.strictEqual(extRelay.status, 201);
    assert.strictEqual(extRelay.json.video.ownerId, aliceId);
    assert.deepStrictEqual(extRelay.json.video.tags, ['Relais', 'PC']);

    // Persistance des profils au redémarrage + suppression sécurisée
    await stopServer(child);
    child = startServer(PORT, {
      TMP_DIR: tmpDir,
      MEDIA_DIR: mediaDir,
      TUBE: '1',
      AUTH_PASSWORD: undefined,
      AUTH_PIN: undefined,
    });
    await waitHealth(PORT);
    r = await req(PORT, '/api/profiles', { headers: { Cookie: authCookie } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.profiles.length, 3);

    assert.strictEqual(
      (await req(PORT, `/api/profiles/${bobId}`, {
        method: 'DELETE',
        headers: { Cookie: authCookie },
        body: { password: 'bad' },
      })).status,
      403
    );
    assert.strictEqual(
      (await req(PORT, `/api/profiles/${bobId}`, {
        method: 'DELETE',
        headers: { Cookie: authCookie },
        body: { password: 'secret123' },
      })).status,
      200
    );

    console.log('[6/7] PIN 4566, En-têtes sécurité, Profils, Partage, Bulk & SRT OK');
  } finally {
    await stopServer(child);
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// 6. Multi-médias (photos/musique), auto-organisation & playlists (+ partage/persistance)
// ---------------------------------------------------------------------------
async function testMultiMediaAndPlaylists() {
  const PORT = 3464;
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'downll-test-mm-'));
  const tmpDir = path.join(tmpBase, 'tmp');
  const mediaDir = path.join(tmpBase, 'media');
  fs.mkdirSync(tmpDir, { recursive: true });
  fs.mkdirSync(mediaDir, { recursive: true });

  let child = startServer(PORT, {
    TMP_DIR: tmpDir,
    MEDIA_DIR: mediaDir,
    TUBE: '1',
    AUTH_PASSWORD: undefined,
    AUTH_PIN: undefined,
  });

  try {
    await waitHealth(PORT);
    const loginRes = await req(PORT, '/api/login', { method: 'POST', body: { pin: '4566' } });
    assert.strictEqual(loginRes.status, 200);
    const authCookie = String(loginRes.headers['set-cookie'][0] || '').split(';')[0];

    // 1. Upload photo -> MEDIA_DIR/photos/
    const jpgBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
    let r = await req(PORT, '/api/tube/upload', {
      method: 'POST',
      headers: { Cookie: authCookie, 'X-File-Name': 'Screenshot_Vacances.jpg' },
      body: jpgBuf,
    });
    assert.strictEqual(r.status, 201);
    const photo = r.json.video;
    assert.strictEqual(photo.mediaType, 'photo');
    assert.strictEqual(photo.category, 'Photos');
    assert.ok(photo.tags.includes('Capture'));
    assert.ok(fs.existsSync(path.join(mediaDir, 'photos', 'Screenshot_Vacances.jpg')));
    const thumbPhoto = await req(PORT, `/api/tube/thumb/${photo.id}`, { headers: { Cookie: authCookie } });
    assert.strictEqual(thumbPhoto.status, 200);
    assert.strictEqual(thumbPhoto.headers['content-type'], 'image/jpeg');

    // 2. Upload musique -> MEDIA_DIR/music/
    const mp3Buf = Buffer.alloc(2048, 0x41);
    r = await req(PORT, '/api/tube/upload', {
      method: 'POST',
      headers: { Cookie: authCookie, 'X-File-Name': 'Summer_Remix.mp3' },
      body: mp3Buf,
    });
    assert.strictEqual(r.status, 201);
    const audio = r.json.video;
    assert.strictEqual(audio.mediaType, 'audio');
    assert.strictEqual(audio.category, 'Musique');
    assert.ok(audio.tags.includes('Remix'));
    assert.ok(fs.existsSync(path.join(mediaDir, 'music', 'Summer_Remix.mp3')));

    // 3. Upload vidéo + auto-organize
    r = await req(PORT, '/api/tube/upload', {
      method: 'POST',
      headers: { Cookie: authCookie, 'X-File-Name': 'Minecraft_Gameplay_Test.mp4' },
      body: Buffer.alloc(2048, 0x55),
    });
    assert.strictEqual(r.status, 201);
    const vid = r.json.video;
    assert.strictEqual(vid.mediaType, 'video');
    assert.strictEqual(vid.category, 'Gaming');

    // Changement manuel puis auto-organize
    await req(PORT, `/api/tube/${vid.id}`, {
      method: 'PATCH',
      headers: { Cookie: authCookie },
      body: { category: 'Autre' },
    });
    r = await req(PORT, '/api/tube/auto-organize', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: {},
    });
    assert.strictEqual(r.status, 200);
    assert.ok(r.json.updated >= 1);
    assert.strictEqual(r.json.categories.Gaming, 1);

    // 4. Création profil secondaire + Playlists CRUD + bulk + partage
    const p2Res = await req(PORT, '/api/profiles', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { name: 'Claire' },
    });
    assert.strictEqual(p2Res.status, 201);
    const claireId = p2Res.json.profile.id;
    const claireSel = await req(PORT, '/api/profiles/select', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { id: claireId },
    });
    const claireCookies = `${authCookie}; ${String(claireSel.headers['set-cookie'][0] || '').split(';')[0]}`;

    // Création playlist dans Principal
    r = await req(PORT, '/api/playlists', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { name: 'Favoris Mix', items: [vid.id] },
    });
    assert.strictEqual(r.status, 201);
    const plId = r.json.playlist.id;
    assert.ok(plId.startsWith('pl_'));

    // Bulk add photo + audio à la playlist
    r = await req(PORT, '/api/tube/bulk', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { action: 'playlist', ids: [photo.id, audio.id], playlistId: plId },
    });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.json.affected, 2);
    assert.strictEqual(r.json.playlist.items.length, 3);

    // Réordonnancement
    r = await req(PORT, `/api/playlists/${plId}`, {
      method: 'PATCH',
      headers: { Cookie: authCookie },
      body: { items: [audio.id, photo.id, vid.id] },
    });
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(r.json.playlist.items, [audio.id, photo.id, vid.id]);

    // Claire ne voit pas la playlist avant partage
    assert.strictEqual((await req(PORT, '/api/playlists', { headers: { Cookie: claireCookies } })).json.playlists.length, 0);

    // Partage playlist vers Claire
    r = await req(PORT, `/api/playlists/${plId}`, {
      method: 'PATCH',
      headers: { Cookie: authCookie },
      body: { sharedWith: [claireId] },
    });
    assert.strictEqual(r.status, 200);

    // Claire voit la playlist, lit ses éléments et son stream, mais ne peut pas la modifier (403)
    const clairePls = await req(PORT, '/api/playlists', { headers: { Cookie: claireCookies } });
    assert.strictEqual(clairePls.json.playlists.length, 1);
    assert.strictEqual(clairePls.json.playlists[0].isOwner, false);
    const clairePlDetail = await req(PORT, `/api/playlists/${plId}`, { headers: { Cookie: claireCookies } });
    assert.strictEqual(clairePlDetail.status, 200);
    assert.strictEqual(clairePlDetail.json.items.length, 3);
    assert.strictEqual((await req(PORT, `/api/tube/stream/${audio.id}`, { headers: { Cookie: claireCookies } })).status, 200);
    assert.strictEqual(
      (await req(PORT, `/api/playlists/${plId}`, {
        method: 'PATCH',
        headers: { Cookie: claireCookies },
        body: { name: 'Hack' },
      })).status,
      403
    );

    // Dossiers, épingles et couverture (rangement propre à chaque profil)
    const api = (method, url, body, cookie = authCookie) => req(PORT, url, { method, headers: { Cookie: cookie }, body });
    r = await api('POST', '/api/playlist-folders', { name: 'Vacances' });
    assert.strictEqual(r.status, 201);
    const fdId = r.json.folder.id;
    assert.strictEqual((await api('POST', '/api/playlist-folders', { name: 'vacances' })).status, 409);
    assert.strictEqual((await api('POST', '/api/playlist-folders', { name: '  ' })).status, 400);
    r = await api('PUT', `/api/playlists/${plId}/place`, { folderId: fdId, pinned: true });
    assert.ok(r.json.playlist.pinned && r.json.playlist.folderId === fdId);
    let claireView = (await api('GET', '/api/playlists', undefined, claireCookies)).json;
    assert.deepStrictEqual(claireView.folders, []);
    assert.ok(!claireView.playlists[0].pinned && !claireView.playlists[0].folderId);
    assert.strictEqual((await api('PUT', `/api/playlists/${plId}/place`, { folderId: fdId }, claireCookies)).status, 404);
    assert.strictEqual((await api('PUT', `/api/playlists/${plId}/place`, { pinned: true }, claireCookies)).status, 200);
    assert.strictEqual((await api('PATCH', `/api/playlist-folders/${fdId}`, { name: 'Hack' }, claireCookies)).status, 404);
    assert.strictEqual((await api('PATCH', `/api/playlist-folders/${fdId}`, { name: 'Voyages' })).json.folder.name, 'Voyages');
    assert.strictEqual((await api('PATCH', `/api/playlists/${plId}`, { coverId: 'inconnu' })).status, 400);
    r = await api('PATCH', `/api/playlists/${plId}`, { coverId: photo.id });
    assert.ok(r.json.playlist.coverUrl.endsWith(photo.id));

    // Persistance au redémarrage
    await stopServer(child);
    child = startServer(PORT, {
      TMP_DIR: tmpDir,
      MEDIA_DIR: mediaDir,
      TUBE: '1',
      AUTH_PASSWORD: undefined,
      AUTH_PIN: undefined,
    });
    await waitHealth(PORT);
    const reFd = (await api('GET', '/api/playlists')).json;
    assert.strictEqual(reFd.folders[0].name, 'Voyages');
    assert.ok(reFd.playlists[0].pinned && reFd.playlists[0].folderId === fdId && reFd.playlists[0].coverId === photo.id);
    assert.strictEqual((await api('DELETE', `/api/playlist-folders/${fdId}`)).status, 200);
    r = (await api('GET', '/api/playlists')).json;
    assert.ok(r.folders.length === 0 && r.playlists.length === 1 && r.playlists[0].folderId === null && r.playlists[0].pinned);
    const reloadedVids = (await req(PORT, '/api/tube/videos', { headers: { Cookie: authCookie } })).json.videos;
    assert.strictEqual(reloadedVids.length, 3);
    assert.ok(reloadedVids.some((x) => x.id === photo.id && x.mediaType === 'photo'));
    assert.ok(reloadedVids.some((x) => x.id === audio.id && x.mediaType === 'audio'));
    const reloadedPl = (await req(PORT, '/api/playlists', { headers: { Cookie: authCookie } })).json.playlists;
    assert.strictEqual(reloadedPl.length, 1);
    assert.deepStrictEqual(reloadedPl[0].items, [audio.id, photo.id, vid.id]);

    // Suppression d'un média -> retrait automatique de la playlist
    assert.strictEqual((await req(PORT, `/api/tube/${photo.id}`, { method: 'DELETE', headers: { Cookie: authCookie } })).status, 200);
    const afterDelPl = (await req(PORT, `/api/playlists/${plId}`, { headers: { Cookie: authCookie } })).json.playlist;
    assert.deepStrictEqual(afterDelPl.items, [audio.id, vid.id]);
    assert.strictEqual(afterDelPl.coverId, null);

    // Suppression de la playlist
    assert.strictEqual((await req(PORT, `/api/playlists/${plId}`, { method: 'DELETE', headers: { Cookie: authCookie } })).status, 200);
    assert.strictEqual((await req(PORT, '/api/playlists', { headers: { Cookie: authCookie } })).json.playlists.length, 0);

    // 5. Upload avec X-Folder-Path + dossiers/playlists typés (photo/audio/video) + coverUrl
    r = await req(PORT, '/api/tube/upload', {
      method: 'POST',
      headers: {
        Cookie: authCookie,
        'X-File-Name': 'Plage.jpg',
        'X-Folder-Path': encodeURIComponent('Vacances 2026'),
      },
      body: jpgBuf,
    });
    assert.strictEqual(r.status, 201);
    const plage = r.json.video;
    assert.strictEqual(plage.folder, 'Vacances 2026');

    r = await req(PORT, '/api/playlists', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { name: 'Album Vacances', kind: 'photo', items: [plage.id] },
    });
    assert.strictEqual(r.status, 201);
    assert.strictEqual(r.json.playlist.kind, 'photo');
    assert.strictEqual(r.json.playlist.coverUrl, `/api/tube/thumb/${plage.id}`);

    // 6. Archives API : capabilities, import-archive (ZIP multi-dossiers), create & repack
    const capsRes = await req(PORT, '/api/archives/capabilities', { headers: { Cookie: authCookie } });
    assert.strictEqual(capsRes.status, 200);
    assert.ok(capsRes.json.create.includes('zip') && capsRes.json.create.includes('tar.gz'));

    const arc = require('../lib/archives');
    const arcTmp = path.join(tmpBase, 'arc_fixture');
    fs.mkdirSync(arcTmp, { recursive: true });
    const fPhoto = path.join(arcTmp, 'sunset.jpg');
    const fMusic = path.join(arcTmp, 'chill.mp3');
    const fVideo = path.join(arcTmp, 'clip.mp4');
    fs.writeFileSync(fPhoto, jpgBuf);
    fs.writeFileSync(fMusic, Buffer.alloc(1024, 0x77));
    fs.writeFileSync(fVideo, Buffer.alloc(1024, 0x88));
    const sampleZip = path.join(arcTmp, 'bundle.zip');
    await arc.createZipFile([
      { absPath: fPhoto, archiveName: 'MesPhotos/sunset.jpg' },
      { absPath: fMusic, archiveName: 'MaMusique/chill.mp3' },
      { absPath: fVideo, archiveName: 'MesVideos/clip.mp4' },
    ], sampleZip);

    const impRes = await req(PORT, '/api/tube/import-archive', {
      method: 'POST',
      headers: {
        Cookie: authCookie,
        'X-File-Name': 'bundle.zip',
        'X-Create-Playlist': '1',
      },
      body: fs.readFileSync(sampleZip),
    });
    assert.strictEqual(impRes.status, 201);
    assert.strictEqual(impRes.json.importedCount, 3);
    assert.strictEqual(impRes.json.playlists.length, 3);
    assert.ok(impRes.json.playlists.some((p) => p.name === 'MesPhotos' && p.kind === 'photo'));
    assert.ok(impRes.json.playlists.some((p) => p.name === 'MaMusique' && p.kind === 'audio'));
    assert.ok(impRes.json.playlists.some((p) => p.name === 'MesVideos' && p.kind === 'video'));
    assert.ok(fs.existsSync(path.join(mediaDir, 'photos', 'sunset.jpg')));
    assert.ok(fs.existsSync(path.join(mediaDir, 'music', 'chill.mp3')));

    // Export ZIP depuis la playlist photo
    const photoPl = impRes.json.playlists.find((p) => p.kind === 'photo');
    const expZipRes = await req(PORT, '/api/archives/create', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { playlistId: photoPl.id, format: 'zip', name: 'export-photos' },
    });
    assert.strictEqual(expZipRes.status, 200);
    assert.ok(expZipRes.body.length > 50);

    // Export TAR.GZ depuis la liste des médias importés
    const expTgzRes = await req(PORT, '/api/archives/create', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { ids: impRes.json.videos.map((v) => v.id), format: 'tar.gz', name: 'export-all' },
    });
    assert.strictEqual(expTgzRes.status, 200);
    const savedTgz = path.join(arcTmp, 'exported.tar.gz');
    fs.writeFileSync(savedTgz, expTgzRes.body);
    const verifyTgz = await arc.extractArchive(savedTgz, path.join(arcTmp, 'verify_tgz'));
    assert.strictEqual(verifyTgz.files.length, 3);

    // Repack ZIP -> TAR.GZ -> ZIP
    const rpkTgz = await req(PORT, '/api/archives/repack', {
      method: 'POST',
      headers: { Cookie: authCookie, 'X-File-Name': 'bundle.zip', 'X-Target-Format': 'tar.gz' },
      body: fs.readFileSync(sampleZip),
    });
    assert.strictEqual(rpkTgz.status, 200);
    const rpkZip = await req(PORT, '/api/archives/repack', {
      method: 'POST',
      headers: { Cookie: authCookie, 'X-File-Name': 'bundle.tar.gz', 'X-Target-Format': 'zip' },
      body: rpkTgz.body,
    });
    assert.strictEqual(rpkZip.status, 200);
    const savedRpkZip = path.join(arcTmp, 'repacked.zip');
    fs.writeFileSync(savedRpkZip, rpkZip.body);
    const verifyRpk = await arc.extractArchive(savedRpkZip, path.join(arcTmp, 'verify_rpk'));
    assert.strictEqual(verifyRpk.files.length, 3);

    console.log('[8/9] Multi-médias, Dossiers typés, Import/Export/Repack Archives OK');

    // 7. Coffre-fort E2E : chiffrement/déchiffrement média, playlist, bulk, .dlenc, auto-chiffrement profil
    let vr = await req(PORT, '/api/vault/setup', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { password: 'my-vault-pw', autoEncrypt: false, autoLockMinutes: 30 },
    });
    assert.strictEqual(vr.status, 201);
    assert.strictEqual(vr.json.vault.unlocked, true);

    // Chiffrement d'une photo & d'une vidéo
    const encPhotoRes = await req(PORT, `/api/tube/${plage.id}/encrypt`, { method: 'POST', headers: { Cookie: authCookie } });
    assert.strictEqual(encPhotoRes.status, 200);
    assert.strictEqual(encPhotoRes.json.video.encrypted, true);
    assert.ok(fs.existsSync(path.join(mediaDir, 'photos', 'Plage.jpg.enc')));
    assert.ok(!fs.existsSync(path.join(mediaDir, 'photos', 'Plage.jpg')));

    // Chiffrement via playlist (audio/video/photo)
    const encPlRes = await req(PORT, `/api/playlists/${photoPl.id}/encrypt`, { method: 'POST', headers: { Cookie: authCookie } });
    assert.strictEqual(encPlRes.status, 200);
    assert.strictEqual(encPlRes.json.affected, 1);

    // Chiffrement bulk d'un audio et d'une vidéo
    const clipItem = impRes.json.videos.find((x) => x.mediaType === 'video');
    const bulkEnc = await req(PORT, '/api/tube/bulk', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { action: 'encrypt', ids: [clipItem.id] },
    });
    assert.strictEqual(bulkEnc.status, 200);
    assert.strictEqual(bulkEnc.json.affected, 1);

    // Verrouillage -> 423 sur stream et thumb, thumb:null dans la liste
    await req(PORT, '/api/vault/lock', { method: 'POST', headers: { Cookie: authCookie } });
    assert.strictEqual((await req(PORT, `/api/tube/stream/${clipItem.id}`, { headers: { Cookie: authCookie } })).status, 423);
    assert.strictEqual((await req(PORT, `/api/tube/thumb/${plage.id}`, { headers: { Cookie: authCookie } })).status, 423);
    const lockedList = (await req(PORT, '/api/tube/videos', { headers: { Cookie: authCookie } })).json.videos;
    const lockedPlage = lockedList.find((x) => x.id === plage.id);
    assert.strictEqual(lockedPlage.vaultLocked, true);
    assert.strictEqual(lockedPlage.thumb, null);

    // Déverrouillage -> Range streaming 206 exact & thumb photo 200 image/jpeg
    const unlRes = await req(PORT, '/api/vault/unlock', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { password: 'my-vault-pw' },
    });
    assert.strictEqual(unlRes.status, 200);
    const rangeRes = await req(PORT, `/api/tube/stream/${clipItem.id}`, {
      headers: { Cookie: authCookie, Range: 'bytes=17-120' },
    });
    assert.strictEqual(rangeRes.status, 206);
    assert.strictEqual(rangeRes.body.length, 104);
    assert.deepStrictEqual(rangeRes.body, Buffer.alloc(104, 0x88));
    const decThumb = await req(PORT, `/api/tube/thumb/${plage.id}`, { headers: { Cookie: authCookie } });
    assert.strictEqual(decThumb.status, 200);
    assert.strictEqual(decThumb.headers['content-type'], 'image/jpeg');
    assert.deepStrictEqual(decThumb.body, jpgBuf);

    // Export d'archive chiffrée .dlenc depuis des médias chiffrés (déchiffrés en vol)
    const expDlenc = await req(PORT, '/api/archives/create', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { ids: [plage.id, clipItem.id], format: 'dlenc', name: 'vault-export', password: 'dlenc-password' },
    });
    assert.strictEqual(expDlenc.status, 200);
    // Import sans bon mdp -> 400 ; avec bon mdp -> 201
    const badDlenc = await req(PORT, '/api/tube/import-archive', {
      method: 'POST',
      headers: { Cookie: authCookie, 'X-File-Name': 'vault-export.dlenc', 'X-Archive-Password': 'wrong' },
      body: expDlenc.body,
    });
    assert.strictEqual(badDlenc.status, 400);
    const okDlenc = await req(PORT, '/api/tube/import-archive', {
      method: 'POST',
      headers: { Cookie: authCookie, 'X-File-Name': 'vault-export.dlenc', 'X-Archive-Password': 'dlenc-password', 'X-Create-Playlist': '0' },
      body: expDlenc.body,
    });
    assert.strictEqual(okDlenc.status, 201);
    assert.strictEqual(okDlenc.json.importedCount, 2);

    // Déchiffrement à la demande
    const decClip = await req(PORT, `/api/tube/${clipItem.id}/decrypt`, { method: 'POST', headers: { Cookie: authCookie } });
    assert.strictEqual(decClip.status, 200);
    assert.strictEqual(decClip.json.video.encrypted, false);

    // Profil chiffré automatique + persistance au redémarrage + auto-unlock via /api/profiles/select
    const secretProfRes = await req(PORT, '/api/profiles', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { name: 'Secret', password: 'prof-vault-pw' },
    });
    assert.strictEqual(secretProfRes.status, 201);
    const secretId = secretProfRes.json.profile.id;
    const selSec = await req(PORT, '/api/profiles/select', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { id: secretId, password: 'prof-vault-pw' },
    });
    const secCookies = `${authCookie}; ${String(selSec.headers['set-cookie'][0] || '').split(';')[0]}`;
    await req(PORT, '/api/vault/setup', {
      method: 'POST',
      headers: { Cookie: secCookies },
      body: { password: 'prof-vault-pw', autoEncrypt: true },
    });
    const autoEncUp = await req(PORT, '/api/tube/upload', {
      method: 'POST',
      headers: { Cookie: secCookies, 'X-File-Name': 'Prive.jpg' },
      body: jpgBuf,
    });
    assert.strictEqual(autoEncUp.status, 201);
    assert.strictEqual(autoEncUp.json.video.encrypted, true);
    assert.ok(fs.existsSync(path.join(mediaDir, 'photos', 'Prive.jpg.enc')));

    await stopServer(child);
    child = startServer(PORT, { TMP_DIR: tmpDir, MEDIA_DIR: mediaDir, TUBE: '1', AUTH_PASSWORD: undefined, AUTH_PIN: undefined });
    await waitHealth(PORT);
    // Re-sélection du profil Secret -> auto-déverrouillage du coffre lié au mdp du profil
    const resel = await req(PORT, '/api/profiles/select', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { id: secretId, password: 'prof-vault-pw' },
    });
    assert.strictEqual(resel.status, 200);
    assert.strictEqual(resel.json.vault.unlocked, true);
    const secAfter = await req(PORT, '/api/tube/videos', { headers: { Cookie: secCookies } });
    assert.ok(secAfter.json.videos.some((v) => v.id === autoEncUp.json.video.id && v.encrypted && !v.vaultLocked));

    // 8. Formats photo étendus (.avif / .jfif), rafale 65 uploads (0 HTTP 429) & reuseExisting playlist
    const avifUp = await req(PORT, '/api/tube/upload', {
      method: 'POST',
      headers: { Cookie: authCookie, 'X-File-Name': 'test.avif', 'X-Folder-Path': 'Album Burst' },
      body: jpgBuf,
    });
    assert.strictEqual(avifUp.status, 201);
    assert.strictEqual(avifUp.json.video.mediaType, 'photo');
    const jfifUp = await req(PORT, '/api/tube/upload', {
      method: 'POST',
      headers: { Cookie: authCookie, 'X-File-Name': 'test.jfif', 'X-Folder-Path': 'Album Burst' },
      body: jpgBuf,
    });
    assert.strictEqual(jfifUp.status, 201);
    assert.strictEqual(jfifUp.json.video.mediaType, 'photo');

    const burstUploads = await Promise.all(
      Array.from({ length: 65 }, (_, idx) =>
        req(PORT, '/api/tube/upload', {
          method: 'POST',
          headers: { Cookie: authCookie, 'X-File-Name': `burst_${idx}.jpg`, 'X-Folder-Path': 'Album Burst' },
          body: jpgBuf,
        })
      )
    );
    assert.ok(burstUploads.every((x) => x.status === 201), 'Une rafale de 65 uploads photo ne doit pas déclencher 429');

    const reuse1 = await req(PORT, '/api/playlists', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: { name: 'Album Burst', kind: 'photo', items: [avifUp.json.video.id], reuseExisting: true },
    });
    assert.strictEqual(reuse1.status, 201);
    const reuse2 = await req(PORT, '/api/playlists', {
      method: 'POST',
      headers: { Cookie: authCookie },
      body: {
        name: 'Album Burst',
        kind: 'photo',
        items: [jfifUp.json.video.id, ...burstUploads.map((x) => x.json.video.id)],
        reuseExisting: true,
      },
    });
    assert.strictEqual(reuse2.status, 200);
    assert.strictEqual(reuse2.json.reused, true);
    assert.strictEqual(reuse2.json.playlist.id, reuse1.json.playlist.id);
    assert.strictEqual(reuse2.json.playlist.items.length, 67);

    console.log('[9/9] Coffre-fort E2E + Photos (.avif/.jfif, rafale 65 uploads, reuseExisting) OK');
  } finally {
    await stopServer(child);
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
}

(async () => {
  checkSyntax();
  checkUiAndPlayerAssets();
  checkBrowserUtils();
  await checkArchivesModule();
  await checkVaultModule();
  await testTubeAndQuota();
  await testTorBatchAndAuth();
  await testDefaultPinAndProfiles();
  await testMultiMediaAndPlaylists();
  console.log('ALL_NPM_TESTS_PASSED');
})();
