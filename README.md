# DownLL

Site de téléchargement vidéo (**MP4**) basé sur [yt-dlp](https://github.com/yt-dlp/yt-dlp).

- ⚡ **Sans base de données** — l'état des téléchargements vit en mémoire, les
  fichiers transitent par un dossier temporaire et sont supprimés après envoi.
- 📺 **Bibliothèque « Tube » multi-médias** — les **vidéos**, **musiques**
  (`music/`) et **photos** (`photos/`) s'organisent automatiquement sur disque
  et dans l'interface sombre façon YouTube (`/tube`) : classement automatique
  (`✨ Auto-trier` par catégorie, source, mois et tags suggérés), tri avancé
  (date, titre, durée, taille), regroupement (type, catégorie, mois, source),
  **playlists / dossiers typés** (playlists vidéo, playlists musique, albums
  photo avec diaporama, partage inter-profils), visionneuse photo (**Lightbox**),
  mini-lecteur **audio** persistant, **import de dossiers** et **archives**
  (dé-archivage et re-archivage **ZIP**, **TAR**, **TAR.GZ**, **7Z**, **RAR**
  et format chiffré natif **`.dlenc` AES-256-GCM**), **coffre-fort chiffré à
  la demande** (`AES-256-CTR` + `HMAC-SHA256`, streaming `Range` à la volée,
  par média, par playlist/dossier, en sélection multiple ou en mode profil
  chiffré automatique), lecteur vidéo personnalisé compatible mobile (double-tap `±10s`, appui long `2×`,
  verrouillage d'écran, minuteur, aperçu storyboard, sous-titres `.vtt`/`.srt`),
  favoris, tags/collections, extraction **MP3**, découpe **Clip**, sélection
  multiple et import multi-fichiers par glisser-déposer (`.mp4`, `.mkv`, `.webm`,
  `.mov`, `.mp3`, `.m4a`, `.ogg`, `.opus`, `.wav`, `.flac`, `.jpg`, `.jpeg`,
  `.png`, `.webp`, `.gif`).
- 👥 **Profils & Partage** — vidéothèques séparées par profil, mot de passe
  optionnel par profil et partage ciblé de vidéos entre profils.
- 📲 **PWA installable en un clic** sur mobile (« Ajouter à l'écran d'accueil »,
  cible de partage Android) et thème sombre unifié.
- 🌐 **Tous les sites yt-dlp** (YouTube, Vimeo, X/Twitter, TikTok, SoundCloud…) :
  qualité jusqu'en **4K (2160p)** / **2K (1440p)**, **Audio (MP3)**, playlists et
  téléchargements par lot.
- 🧅 **Tor ON/OFF intégré** — interrupteur global dans la barre supérieure, suivi
  d'IP de sortie et renouvellement de circuit à la volée.
- 🔒 **Accès protégé par code PIN à 4 chiffres** (`4566` par défaut, configurable
  via `AUTH_PIN`) ; yt-dlp est appelé en sous-processus (pas de shell), avec
  en-têtes de sécurité HTTP et limitation de débit.

---

## Architecture

```
Navigateur (PWA)  ──►  Express (server.js)  ──►  yt-dlp + ffmpeg  ──►  fichier MP4
        ▲                      │
        └──── progression SSE ─┘
```

| Endpoint                 | Rôle                                            |
| ------------------------ | ----------------------------------------------- |
| `POST /api/info`         | Métadonnées (titre, miniature, durée, qualités) |
| `POST /api/download`     | Démarre un job, renvoie un `jobId`              |
| `GET  /api/progress/:id` | Progression en temps réel (Server-Sent Events)  |
| `POST /api/cancel/:id`   | Annule un job (file d'attente ou en cours)      |
| `GET  /api/file/:id`     | Sert le MP4 puis supprime le fichier            |

L'app écoute en HTTP sur `127.0.0.1:3000`. **Le HTTPS, le domaine et le
certificat sont gérés par ton panel** (reverse-proxy) — c'est ce HTTPS qui rend
l'installation PWA possible sur mobile.

---

## Déploiement sur serveur Debian / Ubuntu (sans Docker)

Prérequis : un accès root/sudo. Node, ffmpeg et yt-dlp sont installés par le
script.

```bash
# 1. Récupérer le projet (emplacement conseillé : /opt/downll)
sudo git clone <ton-repo> /opt/downll
cd /opt/downll

# 2. Installer (deps système + Node + yt-dlp + service systemd)
sudo bash deploy/install.sh
```

Le service est alors actif et écoute sur `http://127.0.0.1:3000` :

```bash
systemctl status downll      # état
journalctl -u downll -f      # logs en direct
```

### 3. Brancher ton panel (reverse-proxy + HTTPS)

Crée le domaine dans ton panel et fais pointer son reverse-proxy vers
`http://127.0.0.1:3000`.

**Point critique : désactive le buffering du proxy**, sinon la barre de
progression (SSE) et le téléchargement du fichier restent bloqués jusqu'à la
fin.

- Reverse-proxy **Go** maison (ex. nlaunchpanel) : mets `FlushInterval = -1` sur
  ton `httputil.ReverseProxy` et `WriteTimeout = 0` sur le `http.Server`.
  Référence complète : [`deploy/reverse-proxy.go.example`](deploy/reverse-proxy.go.example).
- **nginx** : `proxy_buffering off;` + timeouts longs.
  Voir [`deploy/nginx-downll.conf.example`](deploy/nginx-downll.conf.example).

Ouvre ensuite `https://ton-domaine` sur ton téléphone → **« Ajouter à l'écran
d'accueil »** (Android/Chrome : bouton « Installer » ; iOS/Safari : Partager →
Sur l'écran d'accueil).

### Mettre à jour plus tard

```bash
cd /opt/downll
sudo bash deploy/update.sh   # git pull + npm install + maj yt-dlp + restart
```

> **yt-dlp se met à jour tout seul.** `install.sh` installe yt-dlp sur le canal
> **nightly** (les correctifs YouTube & co — erreurs « HTTP 410 Gone » — y
> arrivent avant le stable) et active un **timer systemd quotidien**
> (`downll-ytdlp-update.timer`). Vérifier / forcer :
>
> ```bash
> systemctl list-timers downll-ytdlp-update.timer
> sudo systemctl start downll-ytdlp-update.service   # maj immédiate
> ```

---

## Tester rapidement avec Docker (Windows / Mac / Linux)

Pour **tester** l'app sans rien installer (yt-dlp et ffmpeg sont fournis par
l'image), il y a un chemin Docker. Ce n'est **pas** le mode de production
(prod = systemd ci-dessus), c'est juste pour essayer en local.

Sur **Windows** : double-clic sur **`test-docker.cmd`** (ou en ligne de commande) :

```powershell
.\scripts\docker-test.ps1            # build + démarre + ouvre le navigateur
.\scripts\docker-test.ps1 -Port 8080 # si le port 3000 est déjà pris
.\scripts\docker-test.ps1 -Tor       # + sidecar Tor (case « Via Tor »)
.\scripts\docker-test.ps1 -Rebuild   # reconstruit sans cache (yt-dlp tout neuf)
.\scripts\docker-test.ps1 -Logs      # logs en direct
.\scripts\docker-test.ps1 -Down       # arrêt + suppression du conteneur
```

Sur **Mac/Linux** (ou sans le script) :

```bash
docker compose up -d --build   # puis http://localhost:3000
docker compose logs -f
docker compose down
```

> Sur `localhost`, Chrome considère le contexte comme sécurisé : la PWA est donc
> testable et installable même sans HTTPS. (Depuis un téléphone, il faut le
> déploiement serveur derrière ton panel.)

> **yt-dlp dans Docker.** L'image embarque le canal **nightly**, et l'entrypoint
> le **met à jour à chaque démarrage** du conteneur (corrige les « HTTP 410
> Gone » sans rebuild). Pour le rafraîchir : `docker compose restart`. Pour
> désactiver l'auto-update : variable d'env `YTDLP_AUTOUPDATE=0`.

---

## Développement local (Windows / Mac / Linux)

Prérequis : **Node ≥ 18**, **yt-dlp** et **ffmpeg** accessibles dans le `PATH`.

```powershell
# Windows (winget)
winget install yt-dlp.yt-dlp
winget install Gyan.FFmpeg

npm install      # installe les deps + génère les icônes
npm start        # http://localhost:3000
```

Sur Mac/Linux : `brew install yt-dlp ffmpeg` (ou `pipx install yt-dlp`), puis
`npm install && npm start`.

> En `http://localhost` la PWA est testable, mais l'installation depuis un
> téléphone exige HTTPS (donc le déploiement serveur ci-dessus, derrière ton
> panel).

---

## Proxy / Tor (optionnel)

DownLL peut router yt-dlp via un **proxy sortant** (Tor, VPN, proxy SOCKS/HTTP),
défini par la variable `PROXY` (ex. `socks5h://tor:9050`). Quand elle est
définie, une case **« Via Tor »** apparaît dans l'interface : chaque
téléchargement (et son analyse) peut être routé — ou non — via le proxy. Sur un
proxy SOCKS, DownLL **isole le circuit par job** → une IP de sortie différente à
chaque téléchargement.

**En Docker**, un sidecar Tor prêt à l'emploi est fourni (lancé seulement si tu
empiles l'override) :

```bash
docker compose -f docker-compose.yml -f docker-compose.tor.yml up -d --build
```

**En bare-metal** : installe Tor (`apt-get install tor`) puis ajoute
`Environment=PROXY=socks5h://127.0.0.1:9050` dans le service systemd.

> ⚠️ **Limite importante** : les nœuds de sortie Tor sont largement bloqués par
> les grosses plateformes (YouTube, Instagram, X…) — attends-toi à des captchas
> ou des refus (« confirme que tu n'es pas un robot »). Tor reste utile pour des
> sites de niche ou un contournement géographique, mais il est **lent**. Pour un
> usage fiable façon VPN, un proxy/VPN payant via la même variable `PROXY` est
> préférable.

### Impersonation navigateur (anti-bot)

Certains sites renvoient des erreurs (typiquement **`HTTP Error 410: Gone`**) aux
clients qui n'ont pas une **empreinte TLS de navigateur**. yt-dlp sait imiter un
navigateur via [`curl_cffi`](https://github.com/yt-dlp/yt-dlp#impersonation) :
l'image Docker l'embarque et active `IMPERSONATE=chrome` par défaut (idem en
bare-metal, `install.sh` installe `curl_cffi`). Vider `IMPERSONATE` pour désactiver.

> **Cas PornHub (bloqué en France).** Deux obstacles cumulés : l'anti-bot (→
> impersonation, déjà active) **et** un blocage géographique des médias en France.
> Recette qui marche : garder l'impersonation **et cocher « Via Tor »** (IP hors
> France). C'est gratuit. Sans Tor, l'analyse passe mais le téléchargement peut
> échouer (« No video formats found »).

---

## Navigateur intégré (option)

Depuis la **barre de menu en haut**, l'onglet **« 🌐 Navigateur »** pilote un
**vrai Chromium côté serveur** (Playwright), streamé dans la page :
- **Navigation complète** : multi-onglets (`+`, bascule, fermeture), barre
  d'adresse intelligente (URL directe ou recherche DuckDuckGo), favoris rapides,
  vue **Mobile / PC**, **plein écran**, **clavier mobile** (IME) + raccourcis
  clavier (`Ctrl+A/C/V/X/Z/Y`) et bouton **Coller**.
- **Anti-pub & Anti-popups** (`🛡`) : bloque les régies et fenêtres surgissantes
  tout en préservant la lecture vidéo.
- **Détecteur de flux vidéo** : repère automatiquement les flux `.m3u8` (HLS),
  `.mpd` (DASH) et `.mp4` chargés par la page (badge sur **⬇**) et permet de
  choisir la qualité (`4K`, `2K`, `1080p`, `Audio MP3`, sous-titres) avant de
  lancer la capture vers le profil actif.
- **Sessions par profil & Mode privé** (`🕵️` / `🧹`) : conserve les connexions
  (cookies/localStorage) par profil DownLL, avec mode privé ou effacement en un clic.
- **Tor** (`Tor` + **🔄** nouvelle IP) et **mode HD + son** (720p H.264/AAC via Xvfb).

**Activation** : activé automatiquement dès que l'accès est protégé (`AUTH_PIN=4566` par défaut, ou `AUTH_PASSWORD`). En Docker :

```bash
AUTH_PIN=4566 docker compose up -d --build
# test local Windows : .\scripts\docker-test.ps1 -Auth 4566
```

**Nouvelle IP (Tor).** Quand le navigateur tourne via Tor, un bouton **🔄** dans
la barre renouvelle le circuit (`SIGNAL NEWNYM` via le port de contrôle Tor) →
nouvelle IP de sortie, puis recharge la page. Le port de contrôle est activé par
l'override Tor (`TOR_CONTROL_PASSWORD`, défaut `downll-tor`, réseau Docker interne).
*(Pour les téléchargements, l'IP change déjà automatiquement à chaque job.)*

**Anti-détection.** Le navigateur applique des correctifs *stealth* (masque
`navigator.webdriver`, UA réaliste, fuseau/locale FR…) et tourne par défaut en
**mode visible (headful) via Xvfb** (`BROWSER_HEADFUL=1`), bien moins détectable
que headless — ça passe même le « trafic exceptionnel » de Google. Mettre
`BROWSER_HEADFUL=0` pour revenir en headless (plus léger, mais plus repérable).

**Mode HD + son.** Un bouton **HD** dans la barre bascule du flux d'images (SD,
léger) vers un **vrai flux vidéo H.264 + audio AAC** : ffmpeg capture l'écran
(Xvfb) et le son (PulseAudio) du Chromium, encode en MP4 fragmenté envoyé en
**WebSocket** et lu par `MediaSource` dans une `<video>` → **fluide + SON**, le
tout en TCP (aucun port UDP, contrairement au WebRTC). Une session HD à la fois,
720p, latence **~1,5 s** (l'audio PulseAudio en est le plancher — la vidéo seule
serait ~0,6 s). Pour de l'**interaction à faible latence**, le mode **SD** (images,
sans son) reste plus réactif. Nécessite `BROWSER_HEADFUL=1` (défaut en Docker).

> ⚠️ **À savoir.** L'image embarque Chromium + Xvfb (~+450 Mo). Chaque session
> active consomme ~0,5–1 Go de RAM (`MAX_BROWSER_SESSIONS` limite le parallélisme,
> GC auto après 5 min d'inactivité). Le rendu est *streamé* : net mais pas
> natif-lisse, surtout via Tor. **Ne jamais exposer sans `AUTH_PASSWORD`.**

### Vidéos à restriction d'âge / login (extension navigateur)

Certaines vidéos (YouTube « confirme ton âge », contenus derrière connexion)
exigent les **cookies d'une session connectée**. L'[extension DownLL](extension/)
(Chrome/Brave/Edge) ajoute un bouton **« Télécharger cette page »** qui lit
l'URL + tes cookies (dont les `HttpOnly`) **de ton propre navigateur** et les
envoie à ton serveur → yt-dlp les réutilise. Nécessite `DOWNLL_TOKEN` côté serveur.
Voir [`extension/README.md`](extension/README.md). *(Tu peux aussi passer un
`cookies.txt` via `/api/download` — champ `cookies`.)*

---

## Configuration (variables d'environnement)

Définies dans le service systemd ([`deploy/downll.service`](deploy/downll.service)).

| Variable          | Défaut         | Description                                  |
| ----------------- | -------------- | -------------------------------------------- |
| `PORT`            | `3000`         | Port d'écoute (local)                        |
| `YTDLP_PATH`      | `yt-dlp`       | Chemin du binaire yt-dlp                     |
| `TMP_DIR`         | `<tmp>/downll` | Dossier des fichiers temporaires             |
| `FILE_TTL_MS`     | `3600000`      | Durée de vie d'un fichier prêt (1 h)         |
| `MAX_CONCURRENT`  | `3`            | Téléchargements simultanés max               |
| `MAX_DURATION_S`  | `0`            | Refuse les vidéos plus longues (secondes)    |
| `MAX_FILESIZE`    | *(vide)*       | Ex. `4G` — taille max par téléchargement     |
| `INFO_TIMEOUT_MS` | `45000`        | Délai max d'analyse d'une URL                |
| `TRUST_PROXY`     | `1`            | Confiance au reverse-proxy du panel          |
| `PROXY`           | *(vide)*       | Proxy sortant yt-dlp (Tor/VPN/SOCKS/HTTP)    |
| `IMPERSONATE`     | `chrome`*      | Impersonation TLS navigateur (curl_cffi)     |
| `AUTH_PIN`        | `4566`         | Code PIN de connexion (`off` pour désactiver l'auth) |
| `AUTH_PASSWORD`   | *(vide)*       | Surcharge texte éventuelle (priorité à `AUTH_PIN` si défini) |
| `DOWNLL_TOKEN`    | *(vide)*       | Jeton pour l'extension navigateur ([`extension/`](extension/)) |
| `MAX_BROWSER_SESSIONS` | `2`       | Sessions de navigateur distant simultanées   |
| `BROWSER_HEADFUL` | `1` (Docker)   | Navigateur visible via Xvfb (anti-détection) |
| `TUBE`            | `1`            | Bibliothèque « Tube » (`/tube`, `/watch`) — `0` pour désactiver |
| `MEDIA_DIR`       | `<tmp>/downll/media` | Dossier des vidéos et `profiles.json` (`/var/lib/downll/media` sous systemd) |
| `LIB_TTL_MS`      | `0`            | Conservation des vidéos (ms) ; `0` = indéfinie |
| `MAX_MEDIA_GB`    | `0`            | Quota disque max de `MEDIA_DIR` en Go (`0` = illimité) |
| `TOR_DEFAULT`     | `0`            | `1` pour activer Tor dès le démarrage        |
| `MAX_BATCH_URLS`  | `50`           | Nombre max d'URLs par lot ou playlist        |

\* `chrome` en Docker et via `install.sh`. Le serveur seul (sans curl_cffi) doit
laisser `IMPERSONATE` vide, sinon yt-dlp échoue faute de backend d'impersonation.

### Tests automatisés

```bash
npm test
```

Exécute les vérifications syntaxiques, d'intégrité UI/DOM/player, du PIN par défaut (`4566`), des profils (isolation, partage, mots de passe), de la bibliothèque Tube et du tunnel Tor SOCKS5.

---

## Notes légales

Cet outil est destiné au téléchargement de contenus pour lesquels tu disposes
des droits nécessaires. Respecte le droit d'auteur et les conditions
d'utilisation des plateformes.
