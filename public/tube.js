/* DownLL Tube — bibliothèque multi-médias, dossiers/playlists typés, import dossier & archives. */
'use strict';

(function () {
  const grid = document.getElementById('ytGrid');
  const empty = document.getElementById('ytEmpty');
  const search = document.getElementById('ytSearch');
  const searchToggle = document.getElementById('ytSearchToggle');
  const searchBack = document.getElementById('ytSearchBack');
  const mainEl = document.querySelector('.yt-main');
  const bnavDlBadge = document.getElementById('bnavDlBadge');
  const menuBtn = document.getElementById('ytMenuBtn');
  const sidebarBg = document.getElementById('ytSidebarBg');
  const sideHome = document.getElementById('ytSideHome');
  const newPlaylistBtn = document.getElementById('ytNewPlaylistBtn');
  const plListVideo = document.getElementById('ytPlListVideo');
  const plListAudio = document.getElementById('ytPlListAudio');
  const plListPhoto = document.getElementById('ytPlListPhoto');
  const plListMixed = document.getElementById('ytPlListMixed');
  const plMixedWrap = document.getElementById('ytPlMixedWrap');
  const collectionsStrip = document.getElementById('ytCollectionsStrip');
  const logoutBtn = document.getElementById('ytLogout');
  const sortEl = document.getElementById('ytSort');
  const groupEl = document.getElementById('ytGroupBy');
  const autoOrgBtn = document.getElementById('ytAutoOrgBtn');
  const homeViewBtn = document.getElementById('ytHomeViewBtn');
  const vaultBtn = document.getElementById('ytVaultBtn');
  const usageEl = document.getElementById('ytUsage');
  const importMenuBtn = document.getElementById('ytImportMenuBtn');
  const importMenuLabel = document.getElementById('ytImportMenuLabel');
  const importMenu = document.getElementById('ytImportMenu');
  const importBtn = document.getElementById('ytImportBtn');
  const importFile = document.getElementById('ytImportFile');
  const importFolderBtn = document.getElementById('ytImportFolderBtn');
  const importFolder = document.getElementById('ytImportFolder');
  const archiveBtn = document.getElementById('ytArchiveBtn');
  const selectBtn = document.getElementById('ytSelectBtn');
  const selectAllChk = document.getElementById('ytSelectAllChk');
  const selectBar = document.getElementById('ytSelectBar');
  const selectCount = document.getElementById('ytSelectCount');
  const selectAllBtn = document.getElementById('ytSelectAll');
  const bulkPlaylistBtn = document.getElementById('ytBulkPlaylist');
  const bulkEncryptBtn = document.getElementById('ytBulkEncrypt');
  const bulkDecryptBtn = document.getElementById('ytBulkDecrypt');
  const bulkArchiveBtn = document.getElementById('ytBulkArchive');
  const bulkTagBtn = document.getElementById('ytBulkTag');
  const bulkShareBtn = document.getElementById('ytBulkShare');
  const bulkDeleteBtn = document.getElementById('ytBulkDelete');
  const selectCancelBtn = document.getElementById('ytSelectCancel');
  const tagChipsEl = document.getElementById('ytTagChips');
  const chips = Array.from(document.querySelectorAll('.yt-chip'));

  // En-tête de playlist active
  const plHeader = document.getElementById('ytPlaylistHeader');
  const plEyebrow = plHeader ? plHeader.querySelector('.yt-pl-eyebrow') : null;
  const plTitle = document.getElementById('ytPlTitle');
  const plDesc = document.getElementById('ytPlDesc');
  const plMeta = document.getElementById('ytPlMeta');
  const plPlayBtn = document.getElementById('ytPlPlay');
  const plAddItemsBtn = document.getElementById('ytPlAddItems');
  const plShuffleBtn = document.getElementById('ytPlShuffle');
  const plEncryptBtn = document.getElementById('ytPlEncrypt');
  const plDecryptBtn = document.getElementById('ytPlDecrypt');
  const plArchiveBtn = document.getElementById('ytPlArchive');
  const plRenameBtn = document.getElementById('ytPlRename');
  const plShareBtn = document.getElementById('ytPlShare');
  const plDeleteBtn = document.getElementById('ytPlDelete');
  const plCloseBtn = document.getElementById('ytPlClose');

  // Modal ajout playlist
  const plModal = document.getElementById('ytPlaylistModal');
  const plModalTitle = document.getElementById('ytPlModalTitle');
  const plModalClose = document.getElementById('ytPlModalClose');
  const plModalSearch = document.getElementById('ytPlModalSearch');
  const plModalList = document.getElementById('ytPlModalList');
  const plModalForm = document.getElementById('ytPlModalForm');
  const plModalNewName = document.getElementById('ytPlModalNewName');
  const plModalKind = document.getElementById('ytPlModalKind');
  const plModalDone = document.getElementById('ytPlModalDone');

  // Modal sélecteur de médias (depuis une playlist active)
  const pickerModal = document.getElementById('ytPickerModal');
  const pickerClose = document.getElementById('ytPickerClose');
  const pickerCancel = document.getElementById('ytPickerCancel');
  const pickerSearch = document.getElementById('ytPickerSearch');
  const pickerType = document.getElementById('ytPickerType');
  const pickerSelectAll = document.getElementById('ytPickerSelectAll');
  const pickerList = document.getElementById('ytPickerList');
  const pickerSave = document.getElementById('ytPickerSave');

  // Menu d'actions carte (popover / bottom-sheet)
  const cardMenu = document.getElementById('ytCardMenu');
  const cardMenuTitle = document.getElementById('ytCardMenuTitle');
  const cardMenuClose = document.getElementById('ytCardMenuClose');
  const cardMenuList = document.getElementById('ytCardMenuList');

  // Modal partage playlist
  const plShareModal = document.getElementById('ytPlShareModal');
  const plShareClose = document.getElementById('ytPlShareClose');
  const plShareList = document.getElementById('ytPlShareList');
  const plShareSave = document.getElementById('ytPlShareSave');

  // Modal Archives
  const arcModal = document.getElementById('ytArchiveModal');
  const arcClose = document.getElementById('ytArcClose');
  const arcTabImportBtn = document.getElementById('ytArcTabImportBtn');
  const arcTabExportBtn = document.getElementById('ytArcTabExportBtn');
  const arcTabImport = document.getElementById('ytArcTabImport');
  const arcTabExport = document.getElementById('ytArcTabExport');
  const arcImportFile = document.getElementById('ytArcImportFile');
  const arcImportPw = document.getElementById('ytArcImportPw');
  const arcCreatePl = document.getElementById('ytArcCreatePl');
  const arcStatus = document.getElementById('ytArcStatus');
  const arcImportGo = document.getElementById('ytArcImportGo');
  const arcExportSource = document.getElementById('ytArcExportSource');
  const arcExportName = document.getElementById('ytArcExportName');
  const arcExportFormat = document.getElementById('ytArcExportFormat');
  const arcExportPw = document.getElementById('ytArcExportPw');
  const arcExportGo = document.getElementById('ytArcExportGo');
  const arcRepackFile = document.getElementById('ytArcRepackFile');
  const arcRepackPw = document.getElementById('ytArcRepackPw');
  const arcRepackFormat = document.getElementById('ytArcRepackFormat');
  const arcRepackOutPw = document.getElementById('ytArcRepackOutPw');
  const arcCapNote = document.getElementById('ytArcCapNote');
  const arcRepackGo = document.getElementById('ytArcRepackGo');

  // Modal Coffre-fort
  const vaultModal = document.getElementById('ytVaultModal');
  const vaultClose = document.getElementById('ytVaultClose');
  const vaultBody = document.getElementById('ytVaultBody');

  // Lightbox photo
  const lb = document.getElementById('ytLightbox');
  const lbImg = document.getElementById('ytLbImg');
  const lbTitle = document.getElementById('ytLbTitle');
  const lbMeta = document.getElementById('ytLbMeta');
  const lbPrev = document.getElementById('ytLbPrev');
  const lbNext = document.getElementById('ytLbNext');
  const lbSlideshow = document.getElementById('ytLbSlideshow');
  const lbZoom = document.getElementById('ytLbZoom');
  const lbFav = document.getElementById('ytLbFav');
  const lbPlaylist = document.getElementById('ytLbPlaylist');
  const lbTag = document.getElementById('ytLbTag');
  const lbShare = document.getElementById('ytLbShare');
  const lbDl = document.getElementById('ytLbDl');
  const lbDelete = document.getElementById('ytLbDelete');
  const lbClose = document.getElementById('ytLbClose');

  // Mini-lecteur audio
  const audioBar = document.getElementById('ytAudioBar');
  const audioEl = document.getElementById('ytAudioEl');
  const abArt = document.getElementById('ytAbArt');
  const abTitle = document.getElementById('ytAbTitle');
  const abSub = document.getElementById('ytAbSub');
  const abShuffle = document.getElementById('ytAbShuffle');
  const abPrev = document.getElementById('ytAbPrev');
  const abPlay = document.getElementById('ytAbPlay');
  const abNext = document.getElementById('ytAbNext');
  const abLoop = document.getElementById('ytAbLoop');
  const abCur = document.getElementById('ytAbCur');
  const abDur = document.getElementById('ytAbDur');
  const abSeek = document.getElementById('ytAbSeek');
  const abDl = document.getElementById('ytAbDl');
  const abClose = document.getElementById('ytAbClose');

  let allVideos = [];
  let playlists = [];
  let activePlaylist = null;
  let activePlaylistItems = [];
  let activePlaylistId = new URLSearchParams(location.search).get('playlist') || '';
  let currentList = [];
  let filter = 'all';
  let activeTag = '';
  let sortMode = 'newest';
  let groupMode = 'none';
  let homeSectionsMode = true;
  let suggestionSeed = 1;
  let selectMode = false;
  let lastCheckedIdx = -1;
  const selectedIds = new Set();
  let suppressNextClick = false;
  let plModalTargetIds = [];
  let archiveCaps = { extract: ['zip', 'tar', 'tar.gz', 'dlenc'], create: ['zip', 'tar.gz', 'tar', 'dlenc'], tools: {} };
  let vaultStatus = { configured: false, unlocked: false, autoEncrypt: false, autoLockMinutes: 30, encryptedCount: 0, plainCount: 0 };

  // État lightbox
  let lbItems = [];
  let lbIndex = 0;
  let lbSlideshowTimer = null;

  // État lecteur audio
  let audioQueue = [];
  let audioIndex = -1;
  let audioShuffle = false;
  let audioLoop = false;

  const SVG_ICONS = {
    up: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
    down: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
    minus: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
    video: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><polygon points="10 9 15 12 10 15 10 9"/></svg>',
    music: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    photo: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
    playlist: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 6h10M11 12h10M11 18h10M4 15v6M1 18h6"/></svg>',
    list: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>',
    folder: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
    lock: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    unlock: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>',
    star: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
    starFill: '<svg class="yt-ico" viewBox="0 0 24 24" fill="#ffd54f" stroke="#ffd54f" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
    share: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    edit: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
    trash: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
    play: '<svg class="yt-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
    pause: '<svg class="yt-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',
    more: '<svg class="yt-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>',
    clock: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    sparkles: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3z"/></svg>',
    bolt: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    sections: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>',
    grid: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>',
    library: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    plus: '<svg class="yt-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  };

  function iconSpan(name, cls = '') {
    const sp = document.createElement('span');
    sp.className = cls || 'yt-side-pl-icon';
    sp.innerHTML = SVG_ICONS[name] || SVG_ICONS.list;
    return sp;
  }

  function setBtnIconLabel(btn, iconName, label) {
    if (!btn) return;
    btn.innerHTML = SVG_ICONS[iconName] || '';
    const sp = document.createElement('span');
    sp.textContent = label;
    btn.appendChild(sp);
  }

  function closeImportMenu() {
    if (importMenu) importMenu.classList.add('hidden');
    if (importMenuBtn) importMenuBtn.setAttribute('aria-expanded', 'false');
  }

  function closeCardMenu() {
    if (cardMenu) cardMenu.classList.add('hidden');
  }

  function openCardMenu(v) {
    if (!cardMenu || !cardMenuList || !v) return;
    const isOwner = v.isOwner !== false;
    cardMenuTitle.textContent = v.title || 'Média';
    cardMenuList.innerHTML = '';

    const addItem = (iconName, title, sub, onClick, isDanger = false) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'yt-menu-item' + (isDanger ? ' is-danger' : '');
      btn.innerHTML = SVG_ICONS[iconName] || '';
      const txt = document.createElement('span');
      txt.className = 'yt-menu-text';
      const st = document.createElement('strong');
      st.textContent = title;
      txt.appendChild(st);
      if (sub) {
        const sm = document.createElement('small');
        sm.textContent = sub;
        txt.appendChild(sm);
      }
      btn.appendChild(txt);
      btn.addEventListener('click', () => {
        closeCardMenu();
        onClick();
      });
      cardMenuList.appendChild(btn);
    };

    // Ordre de la playlist : le menu se rouvre pour enchaîner les déplacements.
    const pos = activePlaylist && activePlaylist.isOwner !== false
      ? activePlaylistItems.findIndex((x) => x.id === v.id) : -1;
    if (pos >= 0) {
      const total = activePlaylistItems.length;
      const move = async (delta) => { await movePlaylistItem(pos, delta); openCardMenu(v); };
      const where = `Position ${pos + 1} sur ${total}`;
      if (pos > 0) addItem('up', 'Monter', where, () => move(-1));
      if (pos < total - 1) addItem('down', 'Descendre', where, () => move(1));
      addItem('minus', 'Retirer de la playlist', 'Le média est conservé', () => removeFromActivePlaylist(v.id));
    }

    addItem('playlist', mediaTypeOf(v) === 'photo' ? 'Ajouter à un album' : 'Ajouter à une playlist', 'Organiser dans un dossier', () => openPlaylistModal([v.id]));

    if (isOwner) {
      addItem(v.favorite ? 'starFill' : 'star', v.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris', '', async () => {
        const r = await fetch('/api/tube/' + encodeURIComponent(v.id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ favorite: !v.favorite }),
        });
        if (r.ok) {
          toast(v.favorite ? 'Retiré des favoris' : 'Ajouté aux favoris');
          load();
        }
      });

      addItem(v.encrypted ? 'unlock' : 'lock', v.encrypted ? 'Déchiffrer' : 'Chiffrer (AES-256)', v.encrypted ? 'Remettre en clair sur disque' : 'Protéger dans le coffre', async () => {
        const r = await fetch(`/api/tube/${encodeURIComponent(v.id)}/${v.encrypted ? 'decrypt' : 'encrypt'}`, { method: 'POST' });
        if (r.status === 423) { openVaultModal(); return; }
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { toast(d.error || 'Échec.', true); return; }
        toast(v.encrypted ? 'Média déchiffré' : 'Média chiffré (AES-256)');
        await load();
      });

      addItem('share', 'Partager à un profil', '', () => {
        if (window.DownLLProfiles) window.DownLLProfiles.openShareModal([v.id], v.sharedWith || [], () => load());
      });

      addItem('edit', 'Renommer', '', async () => {
        const next = prompt('Nouveau titre :', v.title);
        if (!next || !next.trim() || next.trim() === v.title) return;
        const r = await fetch('/api/tube/' + encodeURIComponent(v.id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: next.trim() }),
        });
        if (r.ok) load();
      });
    }

    addItem('trash', isOwner ? 'Supprimer définitivement' : 'Retirer de ma bibliothèque', '', async () => {
      const q = isOwner
        ? 'Supprimer définitivement \u00ab ' + v.title + ' \u00bb ?'
        : 'Retirer \u00ab ' + v.title + ' \u00bb de ta bibliothèque ?';
      if (!confirm(q)) return;
      const r = await fetch('/api/tube/' + encodeURIComponent(v.id), { method: 'DELETE' });
      if (r.ok) load();
    }, true);

    cardMenu.classList.remove('hidden');
  }

  let pickerSelectedIds = new Set();
  function closePickerModal() {
    if (pickerModal) pickerModal.classList.add('hidden');
    pickerSelectedIds.clear();
  }

  function updatePickerSaveBtn() {
    if (pickerSave) {
      pickerSave.textContent = `Ajouter (${pickerSelectedIds.size})`;
      pickerSave.disabled = pickerSelectedIds.size === 0;
    }
  }

  function renderPickerList() {
    if (!pickerList || !activePlaylist) return;
    const existing = new Set(activePlaylist.items || []);
    const q = ((pickerSearch && pickerSearch.value) || '').trim().toLowerCase();
    const tFilter = (pickerType && pickerType.value) || 'all';
    const candidates = allVideos.filter((v) => {
      if (existing.has(v.id)) return false;
      if (tFilter !== 'all' && mediaTypeOf(v) !== tFilter) return false;
      if (q && !(v.title || '').toLowerCase().includes(q) && !(v.folder || '').toLowerCase().includes(q)) return false;
      return true;
    });
    pickerList.innerHTML = '';
    if (pickerSelectAll) {
      const allSel = candidates.length > 0 && candidates.every((c) => pickerSelectedIds.has(c.id));
      pickerSelectAll.checked = allSel;
      pickerSelectAll.disabled = candidates.length === 0;
    }
    if (!candidates.length) {
      const emptyP = document.createElement('p');
      emptyP.style.cssText = 'color:var(--yt-muted);font-size:13px;padding:12px 4px;margin:0;';
      emptyP.textContent = 'Aucun autre média disponible pour ce filtre.';
      pickerList.appendChild(emptyP);
      updatePickerSaveBtn();
      return;
    }
    for (const v of candidates) {
      const row = document.createElement('label');
      row.className = 'yt-picker-row';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = pickerSelectedIds.has(v.id);
      chk.addEventListener('change', () => {
        if (chk.checked) pickerSelectedIds.add(v.id);
        else pickerSelectedIds.delete(v.id);
        updatePickerSaveBtn();
      });
      const thumb = document.createElement('div');
      thumb.className = 'yt-picker-thumb';
      if (v.thumb && !v.vaultLocked) {
        const img = document.createElement('img');
        img.src = v.thumb;
        img.alt = '';
        img.loading = 'lazy';
        thumb.appendChild(img);
      } else {
        thumb.innerHTML = SVG_ICONS[mediaTypeOf(v) === 'audio' ? 'music' : mediaTypeOf(v) === 'photo' ? 'photo' : 'video'];
      }
      const info = document.createElement('div');
      info.className = 'yt-pl-row-info';
      const nm = document.createElement('div');
      nm.className = 'yt-pl-row-name';
      nm.textContent = v.title;
      const meta = document.createElement('div');
      meta.className = 'yt-pl-row-meta';
      meta.textContent = [v.folder || v.category, fmtSize(v.size)].filter(Boolean).join(' · ');
      info.append(nm, meta);
      row.append(chk, thumb, info);
      pickerList.appendChild(row);
    }
    updatePickerSaveBtn();
  }

  function openPickerModal() {
    if (!pickerModal || !activePlaylist) return;
    pickerSelectedIds.clear();
    if (pickerSearch) pickerSearch.value = '';
    const k = kindOfPlaylist(activePlaylist);
    if (pickerType) pickerType.value = ['photo', 'audio', 'video'].includes(k) ? k : 'all';
    renderPickerList();
    pickerModal.classList.remove('hidden');
  }

  const KIND_ICON = { video: 'video', audio: 'music', photo: 'photo', mixed: 'list' };
  const KIND_LABEL = { video: 'Playlist vidéo', audio: 'Playlist musique', photo: 'Album / Dossier photo', mixed: 'Playlist mixte' };
  const SUPPORTED_EXT_RE = /\.(mp4|mkv|webm|mov|m4v|avi|ts|flv|mp3|m4a|ogg|opus|wav|flac|jpg|jpeg|jfif|png|webp|gif|avif|bmp|tif|tiff|heic|heif|svg|ico)$/i;
  const ARCHIVE_EXT_RE = /\.(zip|cbz|rar|cbr|7z|tar|tgz|tar\.gz|tar\.bz2|tar\.xz|dlenc)$/i;

  try {
    const savedSort = localStorage.getItem('downll_sort');
    const savedGroup = localStorage.getItem('downll_group');
    if (savedSort && sortEl && sortEl.querySelector(`option[value="${savedSort}"]`)) {
      sortMode = savedSort;
      sortEl.value = savedSort;
    }
    if (savedGroup && groupEl && groupEl.querySelector(`option[value="${savedGroup}"]`)) {
      groupMode = savedGroup;
      groupEl.value = savedGroup;
    }
    const savedHome = localStorage.getItem('downll_home_sections');
    if (savedHome === '0') homeSectionsMode = false;
  } catch {}

  function toast(msg, isErr) {
    const existing = document.querySelector('.yt-toast');
    if (existing) existing.remove();
    const t = document.createElement('div');
    t.className = 'yt-toast' + (isErr ? ' is-err' : '');
    t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => {
      t.classList.remove('show');
      setTimeout(() => t.remove(), 250);
    }, 3000);
  }

  function mediaTypeOf(v) {
    return v && ['video', 'audio', 'photo'].includes(v.mediaType) ? v.mediaType : 'video';
  }

  function kindOfPlaylist(p) {
    return p && ['video', 'audio', 'photo', 'mixed'].includes(p.kind) ? p.kind : 'mixed';
  }

  function inferKindFromIds(ids) {
    const types = new Set();
    for (const id of ids || []) {
      const v = allVideos.find((x) => x.id === id) || activePlaylistItems.find((x) => x.id === id);
      if (v) types.add(mediaTypeOf(v));
    }
    return types.size === 1 ? [...types][0] : 'mixed';
  }

  function fmtSize(bytes) {
    if (!bytes || bytes <= 0) return '';
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' Ko';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '') + ' Mo';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2).replace(/\.00$/, '') + ' Go';
  }

  function fmtDate(ts) {
    if (!ts) return '';
    const days = Math.floor((Date.now() - ts) / 86400000);
    if (days <= 0) return "aujourd'hui";
    if (days === 1) return 'hier';
    if (days < 31) return `il y a ${days} j`;
    if (days < 365) return `il y a ${Math.floor(days / 30)} mois`;
    return new Date(ts).toLocaleDateString('fr-FR');
  }

  function fmtMonth(key) {
    if (!key || !/^\d{4}-\d{2}$/.test(key)) return key || 'Inconnu';
    const [y, m] = key.split('-').map(Number);
    const d = new Date(y, m - 1, 1);
    const s = d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function fmtDuration(sec) {
    if (!sec || sec <= 0) return null;
    const s = Math.floor(sec % 60);
    const m = Math.floor((sec / 60) % 60);
    const h = Math.floor(sec / 3600);
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  function isWatched(v) {
    if (mediaTypeOf(v) !== 'video') return false;
    try {
      const savedPos = parseFloat(localStorage.getItem('downll_pos_' + v.id));
      return Number.isFinite(savedPos) && savedPos > 5;
    } catch {
      return false;
    }
  }

  function getWatchedProgress(v) {
    if (mediaTypeOf(v) !== 'video') return { pos: 0, pct: 0 };
    try {
      const pos = parseFloat(localStorage.getItem('downll_pos_' + v.id));
      if (!Number.isFinite(pos) || pos <= 5) return { pos: 0, pct: 0 };
      const pct = v.duration > 0 ? Math.min(100, Math.round((pos / v.duration) * 100)) : 0;
      return { pos, pct };
    } catch {
      return { pos: 0, pct: 0 };
    }
  }

  function hashScore(str, seed) {
    let h = seed * 2654435761;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 1597334677);
    }
    return ((h >>> 0) % 1000) / 1000;
  }

  function buildSuggestions(items, max = 8) {
    const candidates = items.filter((v) => !v.vaultLocked);
    if (!candidates.length) return [];
    const favCats = new Set();
    const favTags = new Set();
    for (const v of candidates) {
      if (!v.favorite) continue;
      if (v.category) favCats.add(v.category.toLowerCase());
      for (const t of v.tags || []) favTags.add(String(t).toLowerCase());
    }
    const weekAgo = Date.now() - 7 * 86400000;
    return candidates
      .map((v) => {
        let score = 0;
        if (mediaTypeOf(v) === 'video' && !isWatched(v)) score += 2.2;
        if (v.category && favCats.has(v.category.toLowerCase())) score += 2.5;
        if ((v.tags || []).some((t) => favTags.has(String(t).toLowerCase()))) score += 1.8;
        if (v.addedAt && v.addedAt < weekAgo) score += 1.0;
        score += hashScore(v.id || v.title || '', suggestionSeed) * 3.0;
        return { v, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, max)
      .map((x) => x.v);
  }

  function syncCardCheckboxes(id, checked) {
    document.querySelectorAll(`.yt-card[data-id="${CSS.escape(id)}"]`).forEach((card) => {
      card.classList.toggle('selected', checked);
    });
    document.querySelectorAll(`.yt-card-checkbox[data-id="${CSS.escape(id)}"]`).forEach((box) => {
      box.checked = checked;
    });
  }

  // Met les cartes à jour sans redessiner la grille : la position des carrousels est conservée.
  function syncAllCards() {
    document.querySelectorAll('.yt-card[data-id]').forEach((card) => {
      const on = selectedIds.has(card.dataset.id);
      card.classList.toggle('selected', on);
      const box = card.querySelector('.yt-card-checkbox');
      if (box) box.checked = on;
    });
  }

  function activateFilterChip(filterName) {
    filter = filterName || 'all';
    activeTag = '';
    activePlaylistId = '';
    activePlaylist = null;
    activePlaylistItems = [];
    syncPlaylistUrl('');
    chips.forEach((x) => x.classList.toggle('active', (x.dataset.filter || 'all') === filter));
    renderTagChips();
    renderSidebarPlaylists();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function buildShelfSection({ title, icon, items, totalCount, compact = false, moreLabel = 'Tout voir', onMore = null, extraAction = null }) {
    const sec = document.createElement('section');
    sec.className = 'yt-home-section';

    const head = document.createElement('div');
    head.className = 'yt-home-head';

    const tw = document.createElement('div');
    tw.className = 'yt-home-title-wrap';
    const h = document.createElement('h2');
    h.className = 'yt-home-title';
    if (icon && SVG_ICONS[icon]) {
      const ic = document.createElement('span');
      ic.style.cssText = 'display:inline-flex;vertical-align:-3px;margin-right:7px;opacity:.9;';
      ic.innerHTML = SVG_ICONS[icon];
      h.appendChild(ic);
    }
    h.appendChild(document.createTextNode(title));
    const cnt = document.createElement('span');
    cnt.className = 'yt-group-count';
    cnt.textContent = String(totalCount != null ? totalCount : items.length);
    tw.append(h, cnt);

    const actions = document.createElement('div');
    actions.className = 'yt-home-actions';
    if (extraAction && extraAction.label && typeof extraAction.onClick === 'function') {
      const ex = document.createElement('button');
      ex.type = 'button';
      ex.className = 'yt-home-more';
      ex.textContent = extraAction.label;
      ex.addEventListener('click', extraAction.onClick);
      actions.appendChild(ex);
    }
    if (typeof onMore === 'function') {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'yt-home-more';
      more.textContent = moreLabel;
      more.addEventListener('click', onMore);
      actions.appendChild(more);
    }
    head.append(tw, actions);

    const wrap = document.createElement('div');
    wrap.className = 'yt-shelf-wrap';
    const row = document.createElement('div');
    row.className = 'yt-shelf-row' + (compact ? ' is-compact' : '');
    for (const v of items) row.appendChild(makeCard(v, -1));

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'yt-shelf-nav prev';
    prevBtn.setAttribute('aria-label', 'Précédent');
    prevBtn.textContent = '‹';
    prevBtn.addEventListener('click', () => row.scrollBy({ left: -600, behavior: 'smooth' }));

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'yt-shelf-nav next';
    nextBtn.setAttribute('aria-label', 'Suivant');
    nextBtn.textContent = '›';
    nextBtn.addEventListener('click', () => row.scrollBy({ left: 600, behavior: 'smooth' }));

    wrap.append(prevBtn, row, nextBtn);
    sec.append(head, wrap);
    return sec;
  }

  function renderHomeSections(list) {
    const inProgress = list
      .filter((v) => {
        const p = getWatchedProgress(v);
        return p.pos > 5 && (!v.duration || p.pct < 95);
      })
      .slice(0, 8);
    if (inProgress.length) {
      grid.appendChild(
        buildShelfSection({
          icon: 'play',
          title: 'Reprendre la lecture',
          items: inProgress,
          totalCount: inProgress.length,
        })
      );
    }

    const recent = list.slice(0, 8);
    if (recent.length) {
      grid.appendChild(
        buildShelfSection({
          icon: 'clock',
          title: 'Derniers ajouts',
          items: recent,
          totalCount: list.length,
          moreLabel: 'Grille complète',
          onMore: () => {
            homeSectionsMode = false;
            try { localStorage.setItem('downll_home_sections', '0'); } catch {}
            render();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          },
        })
      );
    }

    const favsAll = list.filter((v) => v.favorite);
    if (favsAll.length) {
      grid.appendChild(
        buildShelfSection({
          icon: 'starFill',
          title: 'Favoris',
          items: favsAll.slice(0, 8),
          totalCount: favsAll.length,
          onMore: favsAll.length > 8 ? () => activateFilterChip('favorites') : null,
        })
      );
    }

    const suggestions = buildSuggestions(list, 8);
    if (suggestions.length >= 2) {
      grid.appendChild(
        buildShelfSection({
          icon: 'sparkles',
          title: 'Suggestions pour toi',
          items: suggestions,
          totalCount: suggestions.length,
          extraAction: {
            label: 'Actualiser',
            onClick: () => {
              suggestionSeed += 1;
              render();
            },
          },
        })
      );
    }

    const shortsAll = list.filter(
      (v) => mediaTypeOf(v) === 'video' && (v.category === 'Shorts' || (v.duration > 0 && v.duration <= 65))
    );
    if (shortsAll.length) {
      grid.appendChild(
        buildShelfSection({
          icon: 'bolt',
          title: 'Shorts',
          items: shortsAll.slice(0, 10),
          totalCount: shortsAll.length,
          compact: true,
        })
      );
    }

    const audioAll = list.filter((v) => mediaTypeOf(v) === 'audio');
    if (audioAll.length) {
      grid.appendChild(
        buildShelfSection({
          icon: 'music',
          title: 'Musiques & Podcasts',
          items: audioAll.slice(0, 8),
          totalCount: audioAll.length,
          extraAction: {
            label: 'Tout écouter',
            onClick: () => playAudioTrack(audioAll[0], audioAll),
          },
          onMore: () => activateFilterChip('audio'),
        })
      );
    }

    const photoAll = list.filter((v) => mediaTypeOf(v) === 'photo');
    if (photoAll.length) {
      grid.appendChild(
        buildShelfSection({
          icon: 'photo',
          title: 'Photos récentes',
          items: photoAll.slice(0, 10),
          totalCount: photoAll.length,
          compact: true,
          extraAction: {
            label: 'Diaporama',
            onClick: () => openLightbox(photoAll[0], photoAll, true),
          },
          onMore: () => activateFilterChip('photo'),
        })
      );
    }

    const sharedAll = list.filter((v) => v.isOwner === false);
    if (sharedAll.length) {
      grid.appendChild(
        buildShelfSection({
          icon: 'share',
          title: 'Partagés avec moi',
          items: sharedAll.slice(0, 8),
          totalCount: sharedAll.length,
          onMore: () => activateFilterChip('shared'),
        })
      );
    }

    // Grille complète en bas pour ne rien masquer
    const allSec = document.createElement('section');
    allSec.className = 'yt-home-section';
    const allHead = document.createElement('div');
    allHead.className = 'yt-home-head';
    const allTw = document.createElement('div');
    allTw.className = 'yt-home-title-wrap';
    const allTitle = document.createElement('h2');
    allTitle.className = 'yt-home-title';
    const libIc = document.createElement('span');
    libIc.style.cssText = 'display:inline-flex;vertical-align:-3px;margin-right:7px;opacity:.9;';
    libIc.innerHTML = SVG_ICONS.library;
    allTitle.append(libIc, document.createTextNode('Toute la bibliothèque'));
    const allCnt = document.createElement('span');
    allCnt.className = 'yt-group-count';
    allCnt.textContent = String(list.length);
    allTw.append(allTitle, allCnt);
    allHead.appendChild(allTw);
    const allGrid = document.createElement('div');
    allGrid.className = 'yt-group-grid';
    for (const v of list) allGrid.appendChild(makeCard(v, -1));
    allSec.append(allHead, allGrid);
    grid.appendChild(allSec);
  }

  function updateSelectBar() {
    const showBar = selectMode || selectedIds.size > 0;
    if (selectBar) selectBar.classList.toggle('hidden', !showBar);
    document.body.classList.toggle('select-mode', showBar);
    if (selectCount) {
      const n = selectedIds.size;
      selectCount.textContent = n ? `${n} sélectionné${n > 1 ? 's' : ''}` : 'Touche les médias à choisir';
    }
    const emptySel = selectedIds.size === 0;
    if (bulkPlaylistBtn) bulkPlaylistBtn.disabled = emptySel;
    if (bulkEncryptBtn) bulkEncryptBtn.disabled = emptySel;
    if (bulkDecryptBtn) bulkDecryptBtn.disabled = emptySel;
    if (bulkArchiveBtn) bulkArchiveBtn.disabled = emptySel;
    if (bulkTagBtn) bulkTagBtn.disabled = emptySel;
    if (bulkShareBtn) bulkShareBtn.disabled = emptySel;
    if (bulkDeleteBtn) bulkDeleteBtn.disabled = emptySel;
    // Chiffrer / Déchiffrer : seulement l'action utile à la sélection en cours.
    const picked = allVideos.filter((v) => selectedIds.has(v.id));
    if (bulkEncryptBtn) bulkEncryptBtn.classList.toggle('hidden', picked.length > 0 && picked.every((v) => v.encrypted));
    if (bulkDecryptBtn) bulkDecryptBtn.classList.toggle('hidden', !picked.some((v) => v.encrypted));
    if (selectAllChk) {
      const total = currentList.length;
      const checkedCount = currentList.filter((v) => selectedIds.has(v.id)).length;
      selectAllChk.disabled = total === 0;
      selectAllChk.checked = total > 0 && checkedCount === total;
      selectAllChk.indeterminate = checkedCount > 0 && checkedCount < total;
    }
  }

  function setSelectMode(on) {
    selectMode = !!on;
    if (!selectMode) {
      selectedIds.clear();
      lastCheckedIdx = -1;
    }
    if (selectBtn) selectBtn.classList.toggle('active', selectMode);
    syncAllCards();
    updateSelectBar();
  }

  function syncPlaylistUrl(plId) {
    const url = new URL(location.href);
    if (plId) url.searchParams.set('playlist', plId);
    else url.searchParams.delete('playlist');
    history.replaceState(null, '', url.pathname + url.search);
  }

  // --- Coffre-fort de chiffrement à la demande -------------------------------
  function renderVaultBtn() {
    if (!vaultBtn) return;
    vaultBtn.classList.remove('is-locked', 'is-unlocked');
    if (!vaultStatus.configured) {
      setBtnIconLabel(vaultBtn, 'lock', 'Coffre');
      vaultBtn.title = 'Configurer le chiffrement à la demande';
    } else if (vaultStatus.unlocked) {
      setBtnIconLabel(vaultBtn, 'unlock', 'Coffre');
      vaultBtn.title = 'Coffre déverrouillé (cliquer pour gérer / verrouiller)';
      vaultBtn.classList.add('is-unlocked');
    } else {
      setBtnIconLabel(vaultBtn, 'lock', 'Verrouillé');
      vaultBtn.title = 'Coffre verrouillé — cliquer pour déverrouiller';
      vaultBtn.classList.add('is-locked');
    }
  }

  async function loadVaultStatus() {
    try {
      const r = await fetch('/api/vault/status');
      if (r.ok) {
        vaultStatus = await r.json();
        renderVaultBtn();
      }
    } catch {}
  }

  function closeVaultModal() {
    if (vaultModal) vaultModal.classList.add('hidden');
  }

  function openVaultModal() {
    if (!vaultModal || !vaultBody) return;
    loadVaultStatus().then(() => {
      renderVaultModal();
      vaultModal.classList.remove('hidden');
    });
  }

  function renderVaultModal() {
    if (!vaultBody) return;
    vaultBody.innerHTML = '';

    const stats = document.createElement('div');
    stats.className = 'yt-vault-stats';
    stats.textContent = `${vaultStatus.encryptedCount || 0} chiffré(s) · ${vaultStatus.plainCount || 0} en clair`;
    vaultBody.appendChild(stats);

    if (!vaultStatus.configured) {
      const help = document.createElement('p');
      help.className = 'yt-arc-help';
      help.textContent = 'Crée un coffre-fort AES-256 pour chiffrer tes vidéos, photos et musiques sur le disque. La clé déverrouillée ne reste qu’en RAM.';
      const warn = document.createElement('p');
      warn.className = 'yt-vault-warn';
      warn.textContent = 'Attention : mot de passe perdu = fichiers chiffrés irrécupérables.';
      const form = document.createElement('form');
      form.className = 'yt-arc-panel';
      const pw = document.createElement('input');
      pw.type = 'password';
      pw.className = 'yt-modal-input';
      pw.placeholder = 'Mot de passe du coffre (min. 4 caractères)';
      pw.minLength = 4;
      pw.required = true;
      const autoRow = document.createElement('label');
      autoRow.className = 'yt-pl-modal-row';
      const autoChk = document.createElement('input');
      autoChk.type = 'checkbox';
      const autoTxt = document.createElement('span');
      autoTxt.textContent = 'Chiffrer automatiquement les nouveaux médias';
      autoRow.append(autoChk, autoTxt);
      const lockLbl = document.createElement('label');
      lockLbl.className = 'yt-arc-label';
      lockLbl.textContent = 'Verrouillage auto après inactivité';
      const lockSel = document.createElement('select');
      lockSel.className = 'yt-modal-input';
      [[5, '5 min'], [15, '15 min'], [30, '30 min'], [60, '1 heure'], [0, 'Jamais']].forEach(([val, lbl]) => {
        const o = document.createElement('option');
        o.value = String(val);
        o.textContent = lbl;
        if (val === 30) o.selected = true;
        lockSel.appendChild(o);
      });
      lockLbl.appendChild(lockSel);
      const err = document.createElement('div');
      err.className = 'yt-arc-status is-err hidden';
      const submit = document.createElement('button');
      submit.type = 'submit';
      submit.className = 'yt-btn yt-btn-primary';
      submit.textContent = 'Activer le coffre-fort';
      form.append(pw, autoRow, lockLbl, err, submit);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        submit.disabled = true;
        err.classList.add('hidden');
        try {
          const r = await fetch('/api/vault/setup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              password: pw.value,
              autoEncrypt: autoChk.checked,
              autoLockMinutes: Number(lockSel.value),
            }),
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error || 'Activation impossible.');
          toast('Coffre-fort activé et déverrouillé');
          await load();
          closeVaultModal();
        } catch (ex) {
          err.textContent = ex.message;
          err.classList.remove('hidden');
          submit.disabled = false;
        }
      });
      vaultBody.append(help, warn, form);
      return;
    }

    if (!vaultStatus.unlocked) {
      const help = document.createElement('p');
      help.className = 'yt-arc-help';
      help.textContent = 'Saisis le mot de passe pour déverrouiller tes médias chiffrés (lecture streaming, miniatures, chiffrement/déchiffrement).';
      const form = document.createElement('form');
      form.className = 'yt-arc-panel';
      const pw = document.createElement('input');
      pw.type = 'password';
      pw.className = 'yt-modal-input';
      pw.placeholder = 'Mot de passe du coffre';
      pw.required = true;
      const err = document.createElement('div');
      err.className = 'yt-arc-status is-err hidden';
      const submit = document.createElement('button');
      submit.type = 'submit';
      submit.className = 'yt-btn yt-btn-primary';
      submit.innerHTML = SVG_ICONS.unlock + '<span>Déverrouiller</span>';
      form.append(pw, err, submit);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        submit.disabled = true;
        err.classList.add('hidden');
        try {
          const r = await fetch('/api/vault/unlock', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: pw.value }),
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error || 'Mot de passe incorrect.');
          toast('Coffre déverrouillé');
          await load();
          closeVaultModal();
        } catch (ex) {
          err.textContent = ex.message;
          err.classList.remove('hidden');
          submit.disabled = false;
        }
      });
      vaultBody.append(help, form);
      setTimeout(() => pw.focus(), 20);
      return;
    }

    // État déverrouillé : tableau de bord complet
    const actionsRow = document.createElement('div');
    actionsRow.className = 'yt-arc-row';
    const lockBtn = document.createElement('button');
    lockBtn.type = 'button';
    lockBtn.className = 'yt-btn yt-btn-primary';
    lockBtn.innerHTML = SVG_ICONS.lock + '<span>Verrouiller maintenant</span>';
    lockBtn.addEventListener('click', async () => {
      await fetch('/api/vault/lock', { method: 'POST' });
      toast('Coffre verrouillé');
      await load();
      closeVaultModal();
    });
    const encAllBtn = document.createElement('button');
    encAllBtn.type = 'button';
    encAllBtn.className = 'yt-btn';
    encAllBtn.innerHTML = SVG_ICONS.lock + '<span>Tout chiffrer</span>';
    encAllBtn.addEventListener('click', async () => {
      const ids = allVideos.filter((v) => v.isOwner !== false && !v.encrypted).map((v) => v.id);
      if (!ids.length) { toast('Tous tes médias sont déjà chiffrés.'); return; }
      if (!confirm(`Chiffrer ${ids.length} média(s) sur disque ?`)) return;
      const r = await fetch('/api/tube/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'encrypt', ids }),
      });
      if (r.ok) {
        const d = await r.json();
        toast(`${d.affected} média(s) chiffré(s)`);
        await load();
        renderVaultModal();
      }
    });
    const decAllBtn = document.createElement('button');
    decAllBtn.type = 'button';
    decAllBtn.className = 'yt-btn';
    decAllBtn.innerHTML = SVG_ICONS.unlock + '<span>Tout déchiffrer</span>';
    decAllBtn.addEventListener('click', async () => {
      const ids = allVideos.filter((v) => v.isOwner !== false && v.encrypted).map((v) => v.id);
      if (!ids.length) { toast('Aucun média chiffré.'); return; }
      if (!confirm(`Déchiffrer ${ids.length} média(s) en clair sur disque ?`)) return;
      const r = await fetch('/api/tube/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'decrypt', ids }),
      });
      if (r.ok) {
        const d = await r.json();
        toast(`${d.affected} média(s) déchiffré(s)`);
        await load();
        renderVaultModal();
      }
    });
    actionsRow.append(lockBtn, encAllBtn, decAllBtn);

    const sep = document.createElement('div');
    sep.className = 'yt-arc-sep';

    const autoRow = document.createElement('label');
    autoRow.className = 'yt-pl-modal-row';
    const autoChk = document.createElement('input');
    autoChk.type = 'checkbox';
    autoChk.checked = !!vaultStatus.autoEncrypt;
    autoChk.addEventListener('change', async () => {
      await fetch('/api/vault/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoEncrypt: autoChk.checked }),
      });
      vaultStatus.autoEncrypt = autoChk.checked;
      toast(autoChk.checked ? 'Auto-chiffrement activé' : 'Auto-chiffrement désactivé');
    });
    const autoTxt = document.createElement('span');
    autoTxt.textContent = 'Chiffrer automatiquement les nouveaux imports / téléchargements';
    autoRow.append(autoChk, autoTxt);

    const lockLbl = document.createElement('label');
    lockLbl.className = 'yt-arc-label';
    lockLbl.textContent = 'Verrouillage auto après inactivité';
    const lockSel = document.createElement('select');
    lockSel.className = 'yt-modal-input';
    [[5, '5 min'], [15, '15 min'], [30, '30 min'], [60, '1 heure'], [0, 'Jamais']].forEach(([val, lbl]) => {
      const o = document.createElement('option');
      o.value = String(val);
      o.textContent = lbl;
      if (val === vaultStatus.autoLockMinutes) o.selected = true;
      lockSel.appendChild(o);
    });
    lockSel.addEventListener('change', async () => {
      await fetch('/api/vault/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoLockMinutes: Number(lockSel.value) }),
      });
      vaultStatus.autoLockMinutes = Number(lockSel.value);
      toast('Délai de verrouillage mis à jour');
    });
    lockLbl.appendChild(lockSel);

    const pwSep = document.createElement('div');
    pwSep.className = 'yt-arc-sep';
    const pwHead = document.createElement('div');
    pwHead.className = 'yt-arc-subhead';
    pwHead.textContent = 'Changer le mot de passe du coffre';
    const pwForm = document.createElement('form');
    pwForm.className = 'yt-arc-panel';
    const curPw = document.createElement('input');
    curPw.type = 'password';
    curPw.className = 'yt-modal-input';
    curPw.placeholder = 'Mot de passe actuel';
    curPw.required = true;
    const newPw = document.createElement('input');
    newPw.type = 'password';
    newPw.className = 'yt-modal-input';
    newPw.placeholder = 'Nouveau mot de passe (min. 4 caractères)';
    newPw.minLength = 4;
    newPw.required = true;
    const pwBtn = document.createElement('button');
    pwBtn.type = 'submit';
    pwBtn.className = 'yt-btn';
    pwBtn.textContent = 'Mettre à jour la clé';
    pwForm.append(curPw, newPw, pwBtn);
    pwForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const r = await fetch('/api/vault/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: curPw.value, newPassword: newPw.value }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.error || 'Échec du changement', true); return; }
      curPw.value = '';
      newPw.value = '';
      toast('Mot de passe du coffre modifié');
    });

    vaultBody.append(actionsRow, sep, autoRow, lockLbl, pwSep, pwHead, pwForm);
  }

  // --- Capacités archives ----------------------------------------------------
  function populateFormatSelect(sel) {
    if (!sel) return;
    const allFmts = [
      { value: 'zip', label: 'ZIP (.zip)' },
      { value: 'dlenc', label: 'DLENC (.dlenc · Chiffré)' },
      { value: 'tar.gz', label: 'TAR.GZ (.tar.gz)' },
      { value: 'tar', label: 'TAR (.tar)' },
      { value: '7z', label: '7Z (.7z)' },
      { value: 'rar', label: 'RAR (.rar)' },
    ];
    const allowed = new Set(archiveCaps.create || ['zip', 'tar.gz', 'tar', 'dlenc']);
    sel.innerHTML = '';
    for (const f of allFmts) {
      const opt = document.createElement('option');
      opt.value = f.value;
      const ok = allowed.has(f.value);
      opt.textContent = ok ? f.label : `${f.label} (indispo)`;
      opt.disabled = !ok;
      sel.appendChild(opt);
    }
    if (arcCapNote) {
      const extList = (archiveCaps.extract || []).join(', ').toUpperCase();
      const crtList = (archiveCaps.create || []).join(', ').toUpperCase();
      arcCapNote.textContent = `Extraction : ${extList} · Création : ${crtList}`;
    }
  }

  async function loadArchiveCapabilities() {
    try {
      const r = await fetch('/api/archives/capabilities');
      if (r.ok) archiveCaps = await r.json();
    } catch {}
    populateFormatSelect(arcExportFormat);
    populateFormatSelect(arcRepackFormat);
  }

  // --- Playlists API & UI ----------------------------------------------------
  async function loadPlaylists() {
    try {
      const r = await fetch('/api/playlists');
      if (!r.ok) return;
      const d = await r.json();
      playlists = Array.isArray(d.playlists) ? d.playlists : [];
      if (activePlaylistId) {
        const stillExists = playlists.some((p) => p.id === activePlaylistId);
        if (!stillExists) {
          activePlaylistId = '';
          activePlaylist = null;
          activePlaylistItems = [];
          syncPlaylistUrl('');
        } else {
          await loadActivePlaylist(activePlaylistId);
        }
      }
      renderSidebarPlaylists();
    } catch {}
  }

  async function loadActivePlaylist(plId) {
    try {
      const r = await fetch('/api/playlists/' + encodeURIComponent(plId));
      if (!r.ok) {
        activePlaylistId = '';
        activePlaylist = null;
        activePlaylistItems = [];
        syncPlaylistUrl('');
        return;
      }
      const d = await r.json();
      activePlaylist = d.playlist || null;
      activePlaylistItems = Array.isArray(d.items) ? d.items : [];
    } catch {}
  }

  async function openPlaylist(plId) {
    activePlaylistId = plId;
    syncPlaylistUrl(plId);
    await loadActivePlaylist(plId);
    renderSidebarPlaylists();
    closeSidebar();
    render();
  }

  function makeSidebarPlaylistBtn(p) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'yt-side-pl' + (p.id === activePlaylistId ? ' active' : '');
    b.title = p.name;
    const ic = iconSpan(p.isOwner === false ? 'share' : (KIND_ICON[kindOfPlaylist(p)] || 'list'));
    const nm = document.createElement('span');
    nm.className = 'yt-side-pl-name';
    nm.textContent = p.name;
    const ct = document.createElement('span');
    ct.className = 'yt-side-pl-count';
    ct.textContent = String(p.itemCount != null ? p.itemCount : (p.items || []).length);
    b.append(ic, nm, ct);
    b.addEventListener('click', () => openPlaylist(p.id));
    return b;
  }

  function renderSidebarGroup(el, items, emptyText) {
    if (!el) return;
    el.innerHTML = '';
    if (!items.length) {
      if (emptyText) {
        const hint = document.createElement('div');
        hint.className = 'yt-side-pl-empty';
        hint.textContent = emptyText;
        el.appendChild(hint);
      }
      return;
    }
    for (const p of items) el.appendChild(makeSidebarPlaylistBtn(p));
  }

  function renderSidebarPlaylists() {
    if (sideHome) sideHome.classList.toggle('active', !activePlaylistId);
    const vids = playlists.filter((p) => kindOfPlaylist(p) === 'video');
    const auds = playlists.filter((p) => kindOfPlaylist(p) === 'audio');
    const phos = playlists.filter((p) => kindOfPlaylist(p) === 'photo');
    const mixs = playlists.filter((p) => kindOfPlaylist(p) === 'mixed');
    renderSidebarGroup(plListVideo, vids, 'Aucune playlist');
    renderSidebarGroup(plListAudio, auds, 'Aucune playlist');
    renderSidebarGroup(plListPhoto, phos, 'Aucun album');
    renderSidebarGroup(plListMixed, mixs, '');
    if (plMixedWrap) plMixedWrap.classList.toggle('hidden', mixs.length === 0);
  }

  function renderCollectionsStrip() {
    if (!collectionsStrip) return;
    if (activePlaylist || !['all', 'photo', 'audio', 'video'].includes(filter)) {
      collectionsStrip.classList.add('hidden');
      collectionsStrip.innerHTML = '';
      return;
    }
    const matching = filter === 'all' ? playlists : playlists.filter((p) => kindOfPlaylist(p) === filter);
    if (filter === 'all' && !matching.length) {
      collectionsStrip.classList.add('hidden');
      collectionsStrip.innerHTML = '';
      return;
    }
    collectionsStrip.innerHTML = '';
    collectionsStrip.classList.remove('hidden');
    collectionsStrip.classList.toggle('is-empty', !matching.length);

    for (const p of matching) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'yt-col-card';
      const cover = document.createElement('div');
      cover.className = 'yt-col-cover';
      if (p.coverUrl) {
        const img = document.createElement('img');
        img.src = p.coverUrl;
        img.alt = '';
        img.loading = 'lazy';
        cover.appendChild(img);
      } else {
        cover.innerHTML = SVG_ICONS[KIND_ICON[kindOfPlaylist(p)] || 'list'];
      }
      const body = document.createElement('div');
      body.className = 'yt-col-body';
      const t = document.createElement('div');
      t.className = 'yt-col-title';
      t.textContent = p.name;
      const m = document.createElement('div');
      m.className = 'yt-col-meta';
      const cnt = p.itemCount != null ? p.itemCount : (p.items || []).length;
      m.textContent = `${cnt} élément${cnt > 1 ? 's' : ''}` + (p.isOwner === false ? ' · Partagé' : '');
      body.append(t, m);
      card.append(cover, body);
      card.addEventListener('click', () => openPlaylist(p.id));
      collectionsStrip.appendChild(card);
    }

    if (filter !== 'all') {
      const addCard = document.createElement('button');
      addCard.type = 'button';
      addCard.className = 'yt-col-card is-new';
      addCard.textContent =
        filter === 'photo' ? '+ Nouvel album photo' : filter === 'audio' ? '+ Playlist musique' : '+ Playlist vidéo';
      addCard.addEventListener('click', () => createPlaylistPrompt([], filter));
      collectionsStrip.appendChild(addCard);
    }
  }

  function renderPlaylistHeader() {
    if (!plHeader) return;
    if (!activePlaylist) {
      plHeader.classList.add('hidden');
      return;
    }
    plHeader.classList.remove('hidden');
    const isOwner = activePlaylist.isOwner !== false;
    const kind = kindOfPlaylist(activePlaylist);
    if (plEyebrow) plEyebrow.textContent = KIND_LABEL[kind] || 'Playlist';
    if (plPlayBtn) {
      setBtnIconLabel(plPlayBtn, 'play', kind === 'photo' ? 'Diaporama' : kind === 'audio' ? 'Tout écouter' : 'Tout lire');
    }
    plTitle.textContent = activePlaylist.name;
    if (activePlaylist.description) {
      plDesc.textContent = activePlaylist.description;
      plDesc.classList.remove('hidden');
    } else {
      plDesc.classList.add('hidden');
    }
    const count = activePlaylistItems.length;
    const parts = [`${count} élément${count > 1 ? 's' : ''}`];
    if (!isOwner && activePlaylist.sharedBy) {
      parts.push('Partagée par ' + activePlaylist.sharedBy.name);
    } else if (Array.isArray(activePlaylist.sharedWith) && activePlaylist.sharedWith.length) {
      parts.push(`Partagée avec ${activePlaylist.sharedWith.length} profil${activePlaylist.sharedWith.length > 1 ? 's' : ''}`);
    }
    plMeta.textContent = parts.join(' · ');
    if (plRenameBtn) plRenameBtn.classList.toggle('hidden', !isOwner);
    if (plShareBtn) plShareBtn.classList.toggle('hidden', !isOwner);
    if (plDeleteBtn) plDeleteBtn.textContent = isOwner ? 'Supprimer' : 'Retirer';
  }

  async function createPlaylistPrompt(initialItems = [], forcedKind = null) {
    const label =
      forcedKind === 'photo'
        ? 'Nom du nouvel album / dossier photo :'
        : forcedKind === 'audio'
          ? 'Nom de la nouvelle playlist musique :'
          : forcedKind === 'video'
            ? 'Nom de la nouvelle playlist vidéo :'
            : 'Nom de la nouvelle playlist :';
    const name = prompt(label);
    if (!name || !name.trim()) return null;
    const kind = forcedKind || (initialItems.length ? inferKindFromIds(initialItems) : (['photo', 'audio', 'video'].includes(filter) ? filter : 'mixed'));
    try {
      const r = await fetch('/api/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), items: initialItems, kind }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Échec création playlist');
      toast(`« ${d.playlist.name} » créée`);
      await loadPlaylists();
      renderCollectionsStrip();
      return d.playlist;
    } catch (e) {
      toast(e.message, true);
      return null;
    }
  }

  function openPlaylistModal(targetIds) {
    plModalTargetIds = [...new Set((targetIds || []).filter(Boolean))];
    if (!plModal || !plModalTargetIds.length) return;
    if (plModalSearch) plModalSearch.value = '';
    const targetKind = inferKindFromIds(plModalTargetIds);
    plModalTitle.textContent =
      plModalTargetIds.length > 1
        ? `Ajouter ${plModalTargetIds.length} éléments à…`
        : targetKind === 'photo'
          ? 'Ajouter à un album photo'
          : targetKind === 'audio'
            ? 'Ajouter à une playlist musique'
            : 'Ajouter à une playlist';
    renderPlaylistModalList();
    plModal.classList.remove('hidden');
    if (plModalSearch) setTimeout(() => plModalSearch.focus(), 30);
  }

  function closePlaylistModal() {
    if (plModal) plModal.classList.add('hidden');
    plModalTargetIds = [];
  }

  function renderPlaylistModalList() {
    if (!plModalList) return;
    plModalList.innerHTML = '';
    const q = ((plModalSearch && plModalSearch.value) || '').trim().toLowerCase();
    const targetKind = inferKindFromIds(plModalTargetIds);
    const owned = playlists
      .filter((p) => p.isOwner !== false)
      .filter((p) => !q || (p.name || '').toLowerCase().includes(q))
      .sort((a, b) => {
        const aMatch = kindOfPlaylist(a) === targetKind ? 0 : 1;
        const bMatch = kindOfPlaylist(b) === targetKind ? 0 : 1;
        if (aMatch !== bMatch) return aMatch - bMatch;
        return (a.name || '').localeCompare(b.name || '', 'fr');
      });
    if (!owned.length) {
      const p = document.createElement('p');
      p.style.cssText = 'color:var(--yt-muted);font-size:13px;margin:6px 0;';
      p.textContent = q
        ? `Aucune playlist trouvée pour « ${q} ».`
        : 'Aucune playlist / dossier pour le moment — créez-en un ci-dessous.';
      plModalList.appendChild(p);
      return;
    }
    for (const pl of owned) {
      const row = document.createElement('label');
      const itemsSet = new Set(pl.items || []);
      const inCount = plModalTargetIds.filter((id) => itemsSet.has(id)).length;
      const allIn = inCount === plModalTargetIds.length && plModalTargetIds.length > 0;
      const partial = inCount > 0 && inCount < plModalTargetIds.length;
      row.className = 'yt-pl-modal-row' + (allIn ? ' is-active' : '');

      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = allIn;
      chk.indeterminate = partial;
      chk.addEventListener('change', async () => {
        chk.disabled = true;
        try {
          const payload = chk.checked ? { addIds: plModalTargetIds } : { removeIds: plModalTargetIds };
          const r = await fetch('/api/playlists/' + encodeURIComponent(pl.id), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (!r.ok) throw new Error();
          const d = await r.json();
          pl.items = d.playlist.items;
          pl.itemCount = d.playlist.itemCount;
          row.classList.toggle('is-active', chk.checked);
          cnt.textContent = `${KIND_LABEL[kindOfPlaylist(pl)] || 'Playlist'} · ${pl.itemCount}`;
          if (activePlaylistId === pl.id) await loadActivePlaylist(pl.id);
          renderSidebarPlaylists();
          renderCollectionsStrip();
          if (activePlaylistId === pl.id) render();
          toast(chk.checked ? `Ajouté à « ${pl.name} »` : `Retiré de « ${pl.name} »`);
        } catch {
          chk.checked = !chk.checked;
          toast('Erreur mise à jour playlist', true);
        } finally {
          chk.disabled = false;
        }
      });

      const th = document.createElement('span');
      th.className = 'yt-pl-row-thumb';
      if (pl.coverUrl) {
        const img = document.createElement('img');
        img.src = pl.coverUrl;
        img.alt = '';
        th.appendChild(img);
      } else {
        th.innerHTML = SVG_ICONS[KIND_ICON[kindOfPlaylist(pl)] || 'list'];
      }

      const info = document.createElement('span');
      info.className = 'yt-pl-row-info';
      const nm = document.createElement('span');
      nm.className = 'yt-pl-row-name';
      nm.textContent = pl.name;
      const cnt = document.createElement('span');
      cnt.className = 'yt-pl-row-meta';
      const countNum = pl.itemCount != null ? pl.itemCount : (pl.items || []).length;
      cnt.textContent = `${KIND_LABEL[kindOfPlaylist(pl)] || 'Playlist'} · ${countNum}`;
      info.append(nm, cnt);

      row.append(chk, th, info);
      plModalList.appendChild(row);
    }
  }

  function openPlShareModal() {
    if (!activePlaylist || !plShareModal || !plShareList) return;
    plShareList.innerHTML = '';
    const st = window.DownLLProfiles ? window.DownLLProfiles.getState() : null;
    const profiles = (st && st.profiles) ? st.profiles : [];
    const others = profiles.filter((p) => p.id !== activePlaylist.ownerId);
    const current = new Set(activePlaylist.sharedWith || []);
    if (!others.length) {
      const p = document.createElement('p');
      p.style.cssText = 'color:var(--muted);font-size:13px;';
      p.textContent = 'Aucun autre profil disponible.';
      plShareList.appendChild(p);
    } else {
      for (const prof of others) {
        const row = document.createElement('label');
        row.className = 'yt-pl-modal-row';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.value = prof.id;
        chk.checked = current.has(prof.id);
        const dot = document.createElement('span');
        dot.style.cssText = `width:10px;height:10px;border-radius:50%;background:${prof.color || '#3ea6ff'};flex-shrink:0;`;
        const nm = document.createElement('span');
        nm.textContent = prof.name;
        row.append(chk, dot, nm);
        plShareList.appendChild(row);
      }
    }
    plShareModal.classList.remove('hidden');
  }

  // --- Archives : UI, import/extraction, export et re-archivage --------------
  function setArchiveStatus(msg, isErr) {
    if (!arcStatus) return;
    if (!msg) {
      arcStatus.classList.add('hidden');
      arcStatus.textContent = '';
      return;
    }
    arcStatus.textContent = msg;
    arcStatus.classList.toggle('is-err', !!isErr);
    arcStatus.classList.remove('hidden');
  }

  function switchArchiveTab(tab) {
    const isImport = tab !== 'export';
    if (arcTabImportBtn) {
      arcTabImportBtn.classList.toggle('active', isImport);
      arcTabImportBtn.setAttribute('aria-selected', isImport ? 'true' : 'false');
    }
    if (arcTabExportBtn) {
      arcTabExportBtn.classList.toggle('active', !isImport);
      arcTabExportBtn.setAttribute('aria-selected', !isImport ? 'true' : 'false');
    }
    if (arcTabImport) arcTabImport.classList.toggle('hidden', !isImport);
    if (arcTabExport) arcTabExport.classList.toggle('hidden', isImport);
  }

  function openArchiveModal(tab = 'import', defaultSource = null) {
    if (!arcModal) return;
    switchArchiveTab(tab);
    setArchiveStatus('');
    if (arcExportSource) {
      if (defaultSource) arcExportSource.value = defaultSource;
      else if (activePlaylist) arcExportSource.value = 'playlist';
      else if (selectedIds.size > 0) arcExportSource.value = 'selected';
      else if (['photo', 'audio', 'video'].includes(filter)) arcExportSource.value = filter;
      else arcExportSource.value = 'all';
    }
    if (arcExportName && !arcExportName.value.trim()) {
      arcExportName.value = activePlaylist ? activePlaylist.name : 'downll-media';
    }
    arcModal.classList.remove('hidden');
  }

  function closeArchiveModal() {
    if (arcModal) arcModal.classList.add('hidden');
  }

  function triggerBlobDownload(blob, fallbackName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fallbackName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function filenameFromDisposition(header, fallback) {
    const m = /filename\*=UTF-8''([^;]+)/i.exec(header || '') || /filename="([^"]+)"/i.exec(header || '');
    if (!m) return fallback;
    try { return decodeURIComponent(m[1]); } catch { return m[1]; }
  }

  function importArchiveFile(file, password = '', createPl = true) {
    if (!file) return Promise.resolve(false);
    return new Promise((resolve) => {
      if (arcImportGo) arcImportGo.disabled = true;
      setArchiveStatus('Envoi de l’archive 0%…');
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/tube/import-archive');
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name || 'archive.zip'));
      xhr.setRequestHeader('X-Create-Playlist', createPl ? '1' : '0');
      if (password) xhr.setRequestHeader('X-Archive-Password', encodeURIComponent(password));
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) {
          const pct = Math.round((ev.loaded / ev.total) * 100);
          setArchiveStatus(pct >= 100 ? 'Extraction et classement en cours…' : `Envoi de l’archive ${pct}%…`);
        }
      };
      xhr.onload = async () => {
        if (arcImportGo) arcImportGo.disabled = false;
        let d = {};
        try { d = JSON.parse(xhr.responseText || '{}'); } catch {}
        if (xhr.status >= 200 && xhr.status < 300) {
          const plCount = Array.isArray(d.playlists) ? d.playlists.length : 0;
          const msg = `${d.importedCount || 0} média(s) importé(s)` +
            (plCount ? ` · ${plCount} dossier(s)/playlist(s)` : '') +
            (d.skippedCount ? ` (${d.skippedCount} ignoré(s))` : '');
          setArchiveStatus(msg, false);
          toast(msg);
          if (arcImportFile) arcImportFile.value = '';
          await load();
          resolve(true);
        } else {
          const err = d.error || 'Échec de l’extraction de l’archive.';
          setArchiveStatus(err, true);
          toast(err, true);
          resolve(false);
        }
      };
      xhr.onerror = () => {
        if (arcImportGo) arcImportGo.disabled = false;
        setArchiveStatus('Erreur réseau lors de l’envoi de l’archive.', true);
        resolve(false);
      };
      xhr.send(file);
    });
  }

  async function createAndDownloadArchive({ ids = null, playlistId = null, format = 'zip', name = 'downll-media', password = '' }) {
    try {
      if (format === 'dlenc' && !password) {
        toast('Mot de passe requis pour le format chiffré .dlenc.', true);
        return;
      }
      toast('Création de l’archive en cours…');
      const r = await fetch('/api/archives/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, playlistId, format, name, password }),
      });
      if (r.status === 423) {
        openVaultModal();
        return;
      }
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.error || 'Échec de création de l’archive.');
      }
      const blob = await r.blob();
      const fname = filenameFromDisposition(r.headers.get('Content-Disposition'), `${name}.${format}`);
      triggerBlobDownload(blob, fname);
      toast(`Archive prête : ${fname}`);
    } catch (e) {
      toast(e.message, true);
    }
  }

  async function repackArchiveFile(file, targetFormat, password = '', outPassword = '') {
    if (!file) return;
    if (targetFormat === 'dlenc' && !outPassword) {
      toast('Mot de passe de sortie requis pour convertir en .dlenc.', true);
      return;
    }
    if (arcRepackGo) arcRepackGo.disabled = true;
    try {
      toast('Conversion de l’archive en cours…');
      const r = await fetch('/api/archives/repack', {
        method: 'POST',
        headers: {
          'X-File-Name': encodeURIComponent(file.name || 'archive.zip'),
          'X-Target-Format': targetFormat || 'zip',
          ...(password ? { 'X-Archive-Password': encodeURIComponent(password) } : {}),
          ...(outPassword ? { 'X-Out-Password': encodeURIComponent(outPassword) } : {}),
        },
        body: file,
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.error || 'Échec de conversion de l’archive.');
      }
      const blob = await r.blob();
      const fname = filenameFromDisposition(r.headers.get('Content-Disposition'), `archive.${targetFormat}`);
      triggerBlobDownload(blob, fname);
      toast(`Convertie : ${fname}`);
    } catch (e) {
      toast(e.message, true);
    } finally {
      if (arcRepackGo) arcRepackGo.disabled = false;
    }
  }

  // --- Lecteur audio persistant ----------------------------------------------
  function renderAudioState() {
    if (!abPlay || !audioEl) return;
    abPlay.innerHTML = audioEl.paused ? SVG_ICONS.play : SVG_ICONS.pause;
    if (abShuffle) abShuffle.setAttribute('aria-pressed', audioShuffle ? 'true' : 'false');
    if (abLoop) abLoop.setAttribute('aria-pressed', audioLoop ? 'true' : 'false');
  }

  function playAudioTrack(item, queueList) {
    if (!audioBar || !audioEl || !item) return;
    if (Array.isArray(queueList) && queueList.length) {
      audioQueue = queueList.filter((x) => mediaTypeOf(x) === 'audio');
    } else if (!audioQueue.some((x) => x.id === item.id)) {
      audioQueue = [item];
    }
    audioIndex = audioQueue.findIndex((x) => x.id === item.id);
    if (audioIndex < 0) {
      audioQueue.push(item);
      audioIndex = audioQueue.length - 1;
    }
    const track = audioQueue[audioIndex];
    audioEl.src = track.fileUrl || ('/api/tube/stream/' + track.id);
    audioEl.play().catch(() => {});
    abTitle.textContent = track.title || 'Audio';
    abSub.textContent = [track.category || 'Musique', fmtDuration(track.duration)].filter(Boolean).join(' · ');
    if (track.thumb) {
      abArt.innerHTML = '';
      const img = document.createElement('img');
      img.src = track.thumb;
      img.alt = '';
      abArt.appendChild(img);
    } else {
      abArt.innerHTML = SVG_ICONS.music;
    }
    abDl.href = (track.fileUrl || ('/api/tube/stream/' + track.id)) + '?download=1';
    audioBar.classList.remove('hidden');
    document.body.classList.add('has-audio-bar');
    renderAudioState();
  }

  function stepAudio(dir) {
    if (!audioQueue.length) return;
    if (audioShuffle && audioQueue.length > 1) {
      let next = audioIndex;
      while (next === audioIndex) next = Math.floor(Math.random() * audioQueue.length);
      playAudioTrack(audioQueue[next], audioQueue);
      return;
    }
    let next = audioIndex + dir;
    if (next >= audioQueue.length) next = 0;
    if (next < 0) next = audioQueue.length - 1;
    playAudioTrack(audioQueue[next], audioQueue);
  }

  if (audioEl) {
    audioEl.addEventListener('play', renderAudioState);
    audioEl.addEventListener('pause', renderAudioState);
    audioEl.addEventListener('loadedmetadata', () => {
      if (abDur) abDur.textContent = fmtDuration(audioEl.duration) || '0:00';
      if (abSeek) abSeek.max = String(Math.max(1, audioEl.duration || 1));
    });
    audioEl.addEventListener('timeupdate', () => {
      if (abCur) abCur.textContent = fmtDuration(audioEl.currentTime) || '0:00';
      if (abSeek && !abSeek.dataset.dragging) abSeek.value = String(audioEl.currentTime || 0);
    });
    audioEl.addEventListener('ended', () => {
      if (audioLoop) {
        audioEl.currentTime = 0;
        audioEl.play().catch(() => {});
        return;
      }
      if (audioQueue.length > 1) stepAudio(1);
      else renderAudioState();
    });
  }
  if (abPlay) {
    abPlay.addEventListener('click', () => {
      if (!audioEl.src) return;
      if (audioEl.paused) audioEl.play().catch(() => {});
      else audioEl.pause();
    });
  }
  if (abPrev) abPrev.addEventListener('click', () => stepAudio(-1));
  if (abNext) abNext.addEventListener('click', () => stepAudio(1));
  if (abShuffle) {
    abShuffle.addEventListener('click', () => {
      audioShuffle = !audioShuffle;
      renderAudioState();
    });
  }
  if (abLoop) {
    abLoop.addEventListener('click', () => {
      audioLoop = !audioLoop;
      renderAudioState();
    });
  }
  if (abSeek) {
    abSeek.addEventListener('pointerdown', () => { abSeek.dataset.dragging = '1'; });
    abSeek.addEventListener('pointerup', () => { delete abSeek.dataset.dragging; });
    abSeek.addEventListener('input', () => {
      if (audioEl && Number.isFinite(Number(abSeek.value))) audioEl.currentTime = Number(abSeek.value);
    });
  }
  if (abClose) {
    abClose.addEventListener('click', () => {
      if (audioEl) {
        audioEl.pause();
        audioEl.removeAttribute('src');
        audioEl.load();
      }
      if (audioBar) audioBar.classList.add('hidden');
      document.body.classList.remove('has-audio-bar');
    });
  }

  // --- Lightbox Photo (+ diaporama) ------------------------------------------
  function stopSlideshow() {
    if (lbSlideshowTimer) {
      clearInterval(lbSlideshowTimer);
      lbSlideshowTimer = null;
    }
    if (lbSlideshow) {
      lbSlideshow.innerHTML = SVG_ICONS.play;
      lbSlideshow.classList.remove('is-active');
      lbSlideshow.title = 'Diaporama';
    }
  }

  function startSlideshow() {
    stopSlideshow();
    if (lbItems.length < 2) return;
    lbSlideshowTimer = setInterval(() => stepLightbox(1), 3500);
    if (lbSlideshow) {
      lbSlideshow.innerHTML = SVG_ICONS.pause;
      lbSlideshow.classList.add('is-active');
      lbSlideshow.title = 'Arrêter le diaporama';
    }
  }

  function renderLightbox() {
    if (!lb || !lbItems.length) return;
    const item = lbItems[lbIndex];
    if (!item) return;
    lbImg.classList.remove('zoomed');
    lbImg.src = item.fileUrl || item.thumb || ('/api/tube/stream/' + item.id);
    lbImg.alt = item.title || '';
    lbTitle.textContent = item.title || 'Photo';
    lbMeta.textContent = [
      `${lbIndex + 1} / ${lbItems.length}`,
      item.folder || item.category,
      fmtSize(item.size),
      fmtDate(item.addedAt),
    ].filter(Boolean).join(' · ');
    lbDl.href = (item.fileUrl || ('/api/tube/stream/' + item.id)) + '?download=1';
    if (lbFav) lbFav.innerHTML = SVG_ICONS[item.favorite ? 'starFill' : 'star'];
    const isOwner = item.isOwner !== false;
    if (lbFav) lbFav.classList.toggle('hidden', !isOwner);
    if (lbTag) lbTag.classList.toggle('hidden', !isOwner);
    if (lbShare) lbShare.classList.toggle('hidden', !isOwner);
    if (lbPrev) lbPrev.classList.toggle('hidden', lbItems.length < 2);
    if (lbNext) lbNext.classList.toggle('hidden', lbItems.length < 2);
    if (lbSlideshow) lbSlideshow.classList.toggle('hidden', lbItems.length < 2);
  }

  function openLightbox(item, pool, autoSlideshow = false) {
    lbItems = (pool || currentList).filter((x) => mediaTypeOf(x) === 'photo');
    lbIndex = Math.max(0, lbItems.findIndex((x) => x.id === item.id));
    renderLightbox();
    lb.classList.remove('hidden');
    if (autoSlideshow) startSlideshow();
    else stopSlideshow();
  }

  function closeLightbox() {
    stopSlideshow();
    if (!lb) return;
    lb.classList.add('hidden');
    lbImg.classList.remove('zoomed');
    lbImg.removeAttribute('src');
  }

  function stepLightbox(dir) {
    if (lbItems.length < 2) return;
    lbIndex = (lbIndex + dir + lbItems.length) % lbItems.length;
    renderLightbox();
  }

  if (lbClose) lbClose.addEventListener('click', closeLightbox);
  if (lbPrev) lbPrev.addEventListener('click', () => stepLightbox(-1));
  if (lbNext) lbNext.addEventListener('click', () => stepLightbox(1));
  if (lbSlideshow) {
    lbSlideshow.addEventListener('click', () => {
      if (lbSlideshowTimer) stopSlideshow();
      else startSlideshow();
    });
  }
  // Téléphone : glisser pour changer de photo, vers le bas pour fermer.
  if (lb) {
    let t0 = null;
    lb.addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      const ok = e.touches.length === 1 && e.target.closest('.yt-lb-stage') && !lbImg.classList.contains('zoomed');
      t0 = ok ? { x: t.clientX, y: t.clientY } : null;
    }, { passive: true });
    // Geste géré ici : sinon l'élan du glissement fait ignorer le toucher suivant.
    lb.addEventListener('touchmove', (e) => {
      if (t0 && e.touches.length === 1 && e.cancelable) e.preventDefault();
      else t0 = null;
    }, { passive: false });
    lb.addEventListener('touchend', (e) => {
      if (!t0) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - t0.x;
      const dy = t.clientY - t0.y;
      t0 = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) stepLightbox(dx < 0 ? 1 : -1);
      else if (dy > 90 && dy > Math.abs(dx) * 1.5) closeLightbox();
    });
  }
  if (lbZoom) lbZoom.addEventListener('click', () => lbImg.classList.toggle('zoomed'));
  if (lbImg) lbImg.addEventListener('click', () => lbImg.classList.toggle('zoomed'));
  if (lbFav) {
    lbFav.addEventListener('click', async () => {
      const item = lbItems[lbIndex];
      if (!item) return;
      const r = await fetch('/api/tube/' + encodeURIComponent(item.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ favorite: !item.favorite }),
      });
      if (r.ok) {
        item.favorite = !item.favorite;
        renderLightbox();
        load();
      }
    });
  }
  if (lbPlaylist) {
    lbPlaylist.addEventListener('click', () => {
      const item = lbItems[lbIndex];
      if (item) openPlaylistModal([item.id]);
    });
  }
  if (lbTag) {
    lbTag.addEventListener('click', async () => {
      const item = lbItems[lbIndex];
      if (!item) return;
      const raw = prompt('Ajouter un tag à cette photo :');
      if (!raw || !raw.trim()) return;
      const clean = raw.replace(/^#+/, '').trim();
      const nextTags = [...(item.tags || []), clean];
      const r = await fetch('/api/tube/' + encodeURIComponent(item.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tags: nextTags }),
      });
      if (r.ok) {
        const d = await r.json();
        item.tags = d.video.tags;
        load();
      }
    });
  }
  if (lbShare) {
    lbShare.addEventListener('click', () => {
      const item = lbItems[lbIndex];
      if (item && window.DownLLProfiles) {
        window.DownLLProfiles.openShareModal([item.id], item.sharedWith || [], () => load());
      }
    });
  }
  if (lbDelete) {
    lbDelete.addEventListener('click', async () => {
      const item = lbItems[lbIndex];
      if (!item) return;
      if (!confirm(`Supprimer / retirer « ${item.title} » ?`)) return;
      const r = await fetch('/api/tube/' + encodeURIComponent(item.id), { method: 'DELETE' });
      if (r.ok) {
        lbItems.splice(lbIndex, 1);
        if (!lbItems.length) closeLightbox();
        else {
          lbIndex = lbIndex % lbItems.length;
          renderLightbox();
        }
        load();
      }
    });
  }

  // --- Reorder / remove inside active playlist -------------------------------
  async function movePlaylistItem(idx, delta) {
    if (!activePlaylist || activePlaylist.isOwner === false) return;
    const ids = activePlaylistItems.map((x) => x.id);
    const target = idx + delta;
    if (target < 0 || target >= ids.length) return;
    const [moved] = ids.splice(idx, 1);
    ids.splice(target, 0, moved);
    const r = await fetch('/api/playlists/' + encodeURIComponent(activePlaylist.id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: ids }),
    });
    if (r.ok) {
      await loadActivePlaylist(activePlaylist.id);
      render();
    }
  }

  async function removeFromActivePlaylist(itemId) {
    if (!activePlaylist || activePlaylist.isOwner === false) return;
    const r = await fetch('/api/playlists/' + encodeURIComponent(activePlaylist.id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ removeIds: [itemId] }),
    });
    if (r.ok) {
      await loadActivePlaylist(activePlaylist.id);
      await loadPlaylists();
      render();
    }
  }

  // --- Card builder ----------------------------------------------------------
  function makeCard(v, idxInList = -1) {
    const type = mediaTypeOf(v);
    const isOwner = v.isOwner !== false;
    const a = document.createElement('a');
    a.className = 'yt-card' + (selectedIds.has(v.id) ? ' selected' : '');
    a.dataset.id = v.id;
    const baseHref = v.url || ('/watch/' + v.id);
    const params = new URLSearchParams();
    if (activePlaylistId) params.set('playlist', activePlaylistId);
    else if (activeTag) params.set('tag', activeTag);
    const qs = params.toString();
    a.href = type === 'video' ? (baseHref + (qs ? '?' + qs : '')) : '#';

    let lpTimer = null;
    let lpStart = null;
    let touchCard = false;
    a.addEventListener('pointerdown', (e) => {
      touchCard = e.pointerType === 'touch';
      if (selectMode || e.button !== 0 || e.target.closest('button')) return;
      lpStart = { x: e.clientX, y: e.clientY };
      lpTimer = setTimeout(() => {
        lpTimer = null;
        suppressNextClick = true;
        selectedIds.add(v.id);
        setSelectMode(true);
      }, 500);
    });
    a.addEventListener('pointermove', (e) => {
      if (!lpTimer || !lpStart) return;
      if (Math.hypot(e.clientX - lpStart.x, e.clientY - lpStart.y) > 10) {
        clearTimeout(lpTimer);
        lpTimer = null;
      }
    });
    const cancelLp = () => {
      if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
    };
    a.addEventListener('pointerup', () => {
      cancelLp();
      // Selon le téléphone, aucun clic ne suit un appui long : ne pas avaler le suivant.
      if (suppressNextClick) setTimeout(() => { suppressNextClick = false; }, 60);
    });
    // Appui long tactile = sélection, pas le menu de lien du système.
    a.addEventListener('contextmenu', (e) => { if (touchCard) e.preventDefault(); });
    a.addEventListener('pointercancel', () => { cancelLp(); suppressNextClick = false; });
    a.addEventListener('click', (e) => {
      if (e.target.closest('button, input, label')) {
        return;
      }
      if (suppressNextClick) {
        suppressNextClick = false;
        e.preventDefault();
        return;
      }
      if (selectMode) {
        e.preventDefault();
        if (selectedIds.has(v.id)) selectedIds.delete(v.id);
        else selectedIds.add(v.id);
        syncCardCheckboxes(v.id, selectedIds.has(v.id));
        updateSelectBar();
        return;
      }
      if (v.vaultLocked) {
        e.preventDefault();
        openVaultModal();
        return;
      }
      if (type === 'photo') {
        e.preventDefault();
        openLightbox(v, currentList);
        return;
      }
      if (type === 'audio') {
        e.preventDefault();
        playAudioTrack(v, currentList);
      }
    });

    const wrap = document.createElement('div');
    wrap.className = 'yt-thumb-wrap';

    const chkInput = document.createElement('input');
    chkInput.type = 'checkbox';
    chkInput.className = 'yt-card-checkbox';
    chkInput.dataset.id = v.id;
    chkInput.setAttribute('aria-label', 'Sélectionner ' + (v.title || 'ce média'));
    chkInput.checked = selectedIds.has(v.id);
    chkInput.addEventListener('click', (e) => {
      e.stopPropagation();
      const myIdx = currentList.findIndex((x) => x.id === v.id);
      if (e.shiftKey && lastCheckedIdx >= 0 && myIdx >= 0) {
        const start = Math.min(lastCheckedIdx, myIdx);
        const end = Math.max(lastCheckedIdx, myIdx);
        for (let k = start; k <= end; k++) {
          if (chkInput.checked) selectedIds.add(currentList[k].id);
          else selectedIds.delete(currentList[k].id);
          syncCardCheckboxes(currentList[k].id, chkInput.checked);
        }
        lastCheckedIdx = myIdx;
        updateSelectBar();
        return;
      }
      if (chkInput.checked) selectedIds.add(v.id);
      else selectedIds.delete(v.id);
      lastCheckedIdx = myIdx;
      syncCardCheckboxes(v.id, chkInput.checked);
      if (chkInput.checked && !selectMode) setSelectMode(true);
      else updateSelectBar();
    });
    wrap.appendChild(chkInput);

    if (v.vaultLocked) {
      const ph = document.createElement('div');
      ph.className = 'yt-thumb-placeholder is-locked';
      ph.innerHTML = SVG_ICONS.lock + '<span>Verrouillé</span>';
      wrap.appendChild(ph);
    } else if (v.thumb) {
      const img = document.createElement('img');
      img.className = 'yt-thumb';
      img.src = v.thumb;
      img.alt = '';
      img.loading = 'lazy';
      wrap.appendChild(img);
    } else {
      const ph = document.createElement('div');
      ph.className = 'yt-thumb-placeholder' + (type === 'audio' ? ' is-audio' : '');
      ph.innerHTML = SVG_ICONS[type === 'audio' ? 'music' : 'video'];
      wrap.appendChild(ph);
    }

    if (type !== 'video' || (v.category && v.category !== 'Vidéos')) {
      const tb = document.createElement('span');
      tb.className = 'yt-type-badge';
      tb.textContent =
        type === 'photo' ? 'Photo' : type === 'audio' ? (v.category || 'Musique') : v.category;
      wrap.appendChild(tb);
    }

    const dur = fmtDuration(v.duration);
    if (dur && type !== 'photo') {
      const badge = document.createElement('span');
      badge.className = 'yt-duration';
      badge.textContent = dur;
      wrap.appendChild(badge);
    }

    if (type === 'video') {
      try {
        const savedPos = parseFloat(localStorage.getItem('downll_pos_' + v.id));
        if (Number.isFinite(savedPos) && savedPos > 5 && v.duration > 0) {
          const pct = Math.min(100, Math.max(2, Math.round((savedPos / v.duration) * 100)));
          const prog = document.createElement('div');
          prog.className = 'yt-card-progress';
          const fill = document.createElement('div');
          fill.className = 'yt-card-progress-fill';
          fill.style.width = pct + '%';
          prog.appendChild(fill);
          wrap.appendChild(prog);
        }
      } catch {}
    }

    if (v.encrypted) {
      const eb = document.createElement('span');
      eb.className = 'yt-enc-badge';
      eb.textContent = v.vaultLocked ? 'Verrouillé' : 'Chiffré';
      wrap.appendChild(eb);
    }

    if (activePlaylist && activePlaylist.isOwner !== false && idxInList >= 0 && !search.value.trim()) {
      const reorder = document.createElement('div');
      reorder.className = 'yt-pl-reorder';
      const up = document.createElement('button');
      up.type = 'button';
      up.title = 'Monter';
      up.textContent = '↑';
      up.disabled = idxInList === 0;
      up.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        movePlaylistItem(idxInList, -1);
      });
      const down = document.createElement('button');
      down.type = 'button';
      down.title = 'Descendre';
      down.textContent = '↓';
      down.disabled = idxInList >= activePlaylistItems.length - 1;
      down.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        movePlaylistItem(idxInList, 1);
      });
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.title = 'Retirer de la playlist';
      rm.textContent = '−';
      rm.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        removeFromActivePlaylist(v.id);
      });
      reorder.append(up, down, rm);
      wrap.appendChild(reorder);
    }

    const row = document.createElement('div');
    row.className = 'yt-card-row';

    const avatar = document.createElement('div');
    avatar.className = 'yt-avatar is-' + type;
    if (type === 'photo') avatar.innerHTML = SVG_ICONS.photo;
    else if (type === 'audio') avatar.innerHTML = SVG_ICONS.music;
    else avatar.textContent = (v.title || '?').trim().charAt(0).toUpperCase();

    const info = document.createElement('div');
    info.className = 'yt-card-info';

    const title = document.createElement('h3');
    title.className = 'yt-card-title';
    title.textContent = v.title;

    const meta = document.createElement('div');
    meta.className = 'yt-card-meta';
    meta.textContent = [
      v.folder || '',
      v.sourceSite && v.sourceSite !== 'local' ? v.sourceSite : '',
      fmtDate(v.addedAt),
      fmtSize(v.size),
    ].filter(Boolean).join(' · ');

    info.append(title, meta);
    if (!isOwner && v.sharedBy) {
      const sh = document.createElement('div');
      sh.className = 'yt-card-shared';
      sh.textContent = 'Partagé par ' + v.sharedBy.name;
      sh.style.borderColor = v.sharedBy.color || '#3ea6ff';
      info.appendChild(sh);
    }
    if (Array.isArray(v.tags) && v.tags.length) {
      const tagsBox = document.createElement('div');
      tagsBox.className = 'yt-card-tags';
      for (const t of v.tags.slice(0, 3)) {
        const pill = document.createElement('span');
        pill.className = 'yt-tag-pill';
        pill.textContent = '#' + t;
        tagsBox.appendChild(pill);
      }
      info.appendChild(tagsBox);
    }

    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'yt-card-more';
    moreBtn.title = 'Plus d’options';
    moreBtn.setAttribute('aria-label', 'Actions pour ' + (v.title || 'ce média'));
    moreBtn.innerHTML = SVG_ICONS.more;
    moreBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openCardMenu(v);
    });

    row.append(avatar, info, moreBtn);
    a.append(wrap, row);
    return a;
  }

  function renderTagChips() {
    if (!tagChipsEl) return;
    const tagMap = new Map();
    for (const v of allVideos) {
      for (const t of v.tags || []) {
        const key = String(t).toLowerCase();
        if (!tagMap.has(key)) tagMap.set(key, t);
      }
    }
    if (activeTag && !tagMap.has(activeTag.toLowerCase())) activeTag = '';
    tagChipsEl.innerHTML = '';
    for (const [, label] of tagMap) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'yt-chip' + (activeTag.toLowerCase() === label.toLowerCase() ? ' active' : '');
      b.textContent = '#' + label;
      b.addEventListener('click', () => {
        if (activeTag.toLowerCase() === label.toLowerCase()) activeTag = '';
        else {
          activeTag = label;
          chips.forEach((x) => x.classList.remove('active'));
        }
        renderTagChips();
        render();
      });
      tagChipsEl.appendChild(b);
    }
  }

  function sortItems(list) {
    return [...list].sort((a, b) => {
      if (sortMode === 'oldest') return (a.addedAt || 0) - (b.addedAt || 0);
      if (sortMode === 'title') return (a.title || '').localeCompare(b.title || '', 'fr');
      if (sortMode === 'title_desc') return (b.title || '').localeCompare(a.title || '', 'fr');
      if (sortMode === 'duration_desc' || sortMode === 'duration') return (b.duration || 0) - (a.duration || 0);
      if (sortMode === 'duration_asc') return (a.duration || 0) - (b.duration || 0);
      if (sortMode === 'size_desc') return (b.size || 0) - (a.size || 0);
      if (sortMode === 'size_asc') return (a.size || 0) - (b.size || 0);
      return (b.addedAt || 0) - (a.addedAt || 0);
    });
  }

  function groupKeyAndLabel(v) {
    if (groupMode === 'type') {
      const t = mediaTypeOf(v);
      if (t === 'photo') return { key: '2-photo', label: 'Photos' };
      if (t === 'audio') return { key: '1-audio', label: 'Musiques' };
      return { key: '0-video', label: 'Vidéos' };
    }
    if (groupMode === 'category') {
      const c = v.category || (mediaTypeOf(v) === 'photo' ? 'Photos' : mediaTypeOf(v) === 'audio' ? 'Musique' : 'Vidéos');
      return { key: c, label: c };
    }
    if (groupMode === 'folder') {
      const f = v.folder || '';
      return { key: f || 'zzz-root', label: f ? f : 'Racine' };
    }
    if (groupMode === 'month') {
      const m = v.month || 'Inconnu';
      return { key: m, label: fmtMonth(m) };
    }
    if (groupMode === 'source') {
      const s = v.sourceSite || 'local';
      return { key: s, label: s === 'local' ? 'Import local' : s };
    }
    return { key: 'all', label: '' };
  }

  function render() {
    renderPlaylistHeader();
    renderCollectionsStrip();
    const q = (search.value || '').trim().toLowerCase();
    let list = activePlaylist ? [...activePlaylistItems] : [...allVideos];

    if (q) {
      list = list.filter((v) => {
        const title = (v.title || '').toLowerCase();
        const cat = (v.category || '').toLowerCase();
        const src = (v.sourceSite || '').toLowerCase();
        const fld = (v.folder || '').toLowerCase();
        const tags = (v.tags || []).join(' ').toLowerCase();
        return title.includes(q) || cat.includes(q) || src.includes(q) || fld.includes(q) || tags.includes(q);
      });
    }
    if (activeTag) {
      const target = activeTag.toLowerCase();
      list = list.filter((v) => (v.tags || []).some((t) => String(t).toLowerCase() === target));
    } else if (filter === 'video' || filter === 'audio' || filter === 'photo') {
      list = list.filter((v) => mediaTypeOf(v) === filter);
    } else if (filter === 'recent') {
      const weekAgo = Date.now() - 7 * 86400000;
      list = list.filter((v) => v.addedAt && v.addedAt >= weekAgo);
    } else if (filter === 'unwatched') {
      list = list.filter((v) => mediaTypeOf(v) === 'video' && !isWatched(v));
    } else if (filter === 'favorites') {
      list = list.filter((v) => v.favorite);
    } else if (filter === 'encrypted') {
      list = list.filter((v) => !!v.encrypted);
    } else if (filter === 'shared') {
      list = list.filter((v) => v.isOwner === false);
    }

    if (!activePlaylist) list = sortItems(list);
    currentList = list;

    const canShowHome = !activePlaylist && !q && !activeTag && filter === 'all' && groupMode === 'none' && sortMode === 'newest';
    const useHomeSections = canShowHome && homeSectionsMode && list.length > 3;
    if (homeViewBtn) {
      homeViewBtn.classList.toggle('hidden', !canShowHome);
      homeViewBtn.classList.toggle('active', homeSectionsMode);
      setBtnIconLabel(homeViewBtn, homeSectionsMode ? 'sections' : 'grid', homeSectionsMode ? 'Vue : sections' : 'Vue : grille');
    }

    grid.innerHTML = '';
    grid.classList.toggle('is-grouped', !activePlaylist && groupMode !== 'none');
    grid.classList.toggle('is-home-sections', useHomeSections);
    // Présentation adaptée au contenu : mosaïque pour les photos, liste pour la musique.
    const shownKind = activePlaylist ? kindOfPlaylist(activePlaylist) : filter;
    grid.classList.toggle('is-photos', shownKind === 'photo');
    grid.classList.toggle('is-audio', shownKind === 'audio');

    if (!list.length) {
      updateSelectBar();
      empty.classList.remove('hidden');
      empty.querySelector('.yt-empty-title').textContent = q
        ? 'Aucun résultat pour « ' + q + ' »'
        : activePlaylist
          ? 'Ce dossier / playlist est vide'
          : filter === 'photo'
            ? 'Aucune photo pour l\u2019instant'
            : filter === 'audio'
              ? 'Aucune musique pour l\u2019instant'
              : filter === 'unwatched'
                ? 'Toutes tes vidéos ont été commencées'
                : filter === 'recent'
                  ? 'Aucun média ajouté ces 7 derniers jours'
                  : filter === 'favorites'
                    ? 'Aucun favori pour l\u2019instant'
                    : filter === 'shared'
                      ? 'Aucun média partagé avec ce profil'
                      : 'Aucun média pour l\u2019instant';
      return;
    }
    empty.classList.add('hidden');

    if (useHomeSections) {
      renderHomeSections(list);
      updateSelectBar();
      return;
    }

    if (!activePlaylist && groupMode !== 'none') {
      const groups = new Map();
      for (const v of list) {
        const g = groupKeyAndLabel(v);
        if (!groups.has(g.key)) groups.set(g.key, { label: g.label, items: [] });
        groups.get(g.key).items.push(v);
      }
      const entries = [...groups.entries()].sort((a, b) => {
        if (groupMode === 'month') return b[0].localeCompare(a[0]);
        return a[0].localeCompare(b[0], 'fr');
      });
      for (const [, g] of entries) {
        const sec = document.createElement('section');
        sec.className = 'yt-group-section';
        const h = document.createElement('h2');
        h.className = 'yt-group-head';
        h.textContent = g.label;
        const cnt = document.createElement('span');
        cnt.className = 'yt-group-count';
        cnt.textContent = String(g.items.length);
        h.appendChild(cnt);
        const subGrid = document.createElement('div');
        subGrid.className = 'yt-group-grid';
        for (const v of g.items) subGrid.appendChild(makeCard(v, -1));
        sec.append(h, subGrid);
        grid.appendChild(sec);
      }
    } else {
      for (let i = 0; i < list.length; i++) {
        grid.appendChild(makeCard(list[i], activePlaylist ? i : -1));
      }
    }
    updateSelectBar();
  }

  async function load() {
    try {
      const r = await fetch('/api/tube/videos');
      if (r.status === 401) { location.reload(); return; }
      if (r.status === 403) {
        allVideos = [];
        currentList = [];
        playlists = [];
        renderSidebarPlaylists();
        render();
        return;
      }
      const d = await r.json();
      allVideos = d.videos || [];
      const validIds = new Set(allVideos.map((v) => v.id));
      for (const id of [...selectedIds]) {
        if (!validIds.has(id)) selectedIds.delete(id);
      }
      if (usageEl) {
        const count = allVideos.length;
        const used = fmtSize(d.totalBytes || 0);
        const cap = d.maxBytes ? ' / ' + fmtSize(d.maxBytes) : '';
        usageEl.textContent = count
          ? `${count} média${count > 1 ? 's' : ''}${used ? ' · ' + used + cap : ''}`
          : '';
      }
      updateSelectBar();
      renderTagChips();
      await Promise.all([loadPlaylists(), loadVaultStatus()]);
      render();
    } catch {}
  }

  // --- Import multi-fichiers & dossiers (avec création auto de playlists) ----
  function isSupportedUploadFile(file) {
    if (!file) return false;
    if (SUPPORTED_EXT_RE.test(file.name || '')) return true;
    const t = String(file.type || '');
    return t.startsWith('video/') || t.startsWith('audio/') || t.startsWith('image/');
  }

  function uploadSingleFile(file, labelPrefix, folderPath = '') {
    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/tube/upload');
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name || 'media.mp4'));
      if (folderPath) xhr.setRequestHeader('X-Folder-Path', encodeURIComponent(folderPath));
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && importMenuLabel) {
          const pct = Math.round((ev.loaded / ev.total) * 100);
          importMenuLabel.textContent = pct >= 100 ? `${labelPrefix}…` : `${labelPrefix} ${pct}%`;
        }
      };
      xhr.onload = () => {
        let d = {};
        try { d = JSON.parse(xhr.responseText || '{}'); } catch {}
        if (xhr.status >= 200 && xhr.status < 300) resolve({ ok: true, video: d.video });
        else resolve({ ok: false, error: `${file.name} : ${d.error || 'Échec de l’import.'}` });
      };
      xhr.onerror = () => resolve({ ok: false, error: `${file.name} : erreur réseau` });
      xhr.send(file);
    });
  }

  async function uploadFiles(items, createFolderPlaylists = false) {
    // items peut être une FileList ou un tableau [{ file, folder }]
    const list = Array.from(items || [])
      .map((entry) => {
        if (entry && entry.file) return entry;
        const rel = String((entry && entry.webkitRelativePath) || '');
        const parts = rel ? rel.replace(/\\/g, '/').split('/').filter(Boolean) : [];
        if (parts.length > 1) parts.pop();
        return { file: entry, folder: parts.join('/') };
      })
      .filter((x) => isSupportedUploadFile(x.file));

    if (!list.length || !importBtn) return;
    importBtn.disabled = true;
    if (importFolderBtn) importFolderBtn.disabled = true;
    const errors = [];
    const folderGroups = new Map();
    const fallbackFolder = 'Dossier ' + new Date().toLocaleDateString('fr-FR').replace(/\//g, '-');

    for (let i = 0; i < list.length; i++) {
      const { file, folder } = list[i];
      const effectiveFolder = createFolderPlaylists ? (folder || fallbackFolder) : folder;
      const prefix = list.length > 1 ? `Import ${i + 1}/${list.length}` : 'Import';
      if (importMenuLabel) importMenuLabel.textContent = `${prefix}…`;
      const res = await uploadSingleFile(file, prefix, effectiveFolder);
      if (!res.ok) {
        errors.push(res.error);
      } else if (createFolderPlaylists && res.video && res.video.id) {
        if (!folderGroups.has(effectiveFolder)) {
          folderGroups.set(effectiveFolder, { ids: [], types: new Set() });
        }
        const grp = folderGroups.get(effectiveFolder);
        grp.ids.push(res.video.id);
        grp.types.add(mediaTypeOf(res.video));
      }
    }

    const createdPlaylists = [];
    if (createFolderPlaylists && folderGroups.size > 0) {
      for (const [folderPath, grp] of folderGroups.entries()) {
        if (!grp.ids.length) continue;
        const segs = folderPath.split('/').filter(Boolean);
        const name = (segs[segs.length - 1] || folderPath).slice(0, 60);
        const kind = grp.types.size === 1 ? [...grp.types][0] : 'mixed';
        try {
          const pr = await fetch('/api/playlists', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, kind, items: grp.ids, reuseExisting: true }),
          });
          const pd = await pr.json().catch(() => ({}));
          if (!pr.ok) {
            errors.push(`Album « ${name} » : ${pd.error || 'échec de création'}`);
          } else if (pd.playlist) {
            createdPlaylists.push(pd.playlist);
          }
        } catch {
          errors.push(`Album « ${name} » : erreur réseau`);
        }
      }
    }

    importBtn.disabled = false;
    if (importMenuLabel) importMenuLabel.textContent = 'Importer';
    if (importFolderBtn) importFolderBtn.disabled = false;
    if (importFile) importFile.value = '';
    if (importFolder) importFolder.value = '';
    await load();

    if (errors.length) {
      toast(`${errors.length} erreur(s) lors de l’import`, true);
      alert(errors.slice(0, 10).join('\n') + (errors.length > 10 ? `\n… (${errors.length - 10} autres)` : ''));
    } else {
      toast(`${list.length} fichier${list.length > 1 ? 's' : ''} importé${list.length > 1 ? 's' : ''}` + (createdPlaylists.length ? ` · ${createdPlaylists.length} dossier(s)/album(s)` : ''));
    }

    if (createdPlaylists.length === 1) {
      await openPlaylist(createdPlaylists[0].id);
    } else if (createdPlaylists.length > 1) {
      const kinds = new Set(createdPlaylists.map((p) => kindOfPlaylist(p)));
      if (kinds.size === 1) {
        const onlyKind = [...kinds][0];
        if (['photo', 'audio', 'video'].includes(onlyKind)) {
          filter = onlyKind;
          chips.forEach((x) => x.classList.toggle('active', x.dataset.filter === onlyKind));
          render();
        }
      }
    }
  }

  async function traverseEntry(entry, prefix = '') {
    if (!entry) return [];
    if (entry.isFile) {
      return new Promise((resolve) => {
        entry.file(
          (file) => resolve([{ file, folder: prefix }]),
          () => resolve([])
        );
      });
    }
    if (entry.isDirectory) {
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      const reader = entry.createReader();
      const allEntries = [];
      while (true) {
        const batch = await new Promise((resolve) => {
          reader.readEntries(resolve, () => resolve([]));
        });
        if (!batch || !batch.length) break;
        allEntries.push(...batch);
      }
      const out = [];
      for (const child of allEntries) out.push(...(await traverseEntry(child, nextPrefix)));
      return out;
    }
    return [];
  }

  // --- Events ----------------------------------------------------------------
  search.addEventListener('input', render);

  if (sortEl) {
    sortEl.addEventListener('change', () => {
      sortMode = sortEl.value || 'newest';
      try { localStorage.setItem('downll_sort', sortMode); } catch {}
      render();
    });
  }
  if (groupEl) {
    groupEl.addEventListener('change', () => {
      groupMode = groupEl.value || 'none';
      try { localStorage.setItem('downll_group', groupMode); } catch {}
      render();
    });
  }
  if (autoOrgBtn) {
    autoOrgBtn.addEventListener('click', async () => {
      autoOrgBtn.disabled = true;
      autoOrgBtn.textContent = 'Tri en cours…';
      try {
        const r = await fetch('/api/tube/auto-organize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'Échec auto-tri');
        toast(d.updated ? `${d.updated} média(s) classé(s) automatiquement` : 'Bibliothèque déjà bien organisée !');
        await load();
      } catch (e) {
        toast(e.message, true);
      } finally {
        autoOrgBtn.disabled = false;
        setBtnIconLabel(autoOrgBtn, 'sparkles', 'Auto-trier');
      }
    });
  }

  if (importMenuBtn && importMenu) {
    importMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = importMenu.classList.contains('hidden');
      importMenu.classList.toggle('hidden', !willOpen);
      importMenuBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    document.addEventListener('click', (e) => {
      if (!importMenu.contains(e.target) && e.target !== importMenuBtn) closeImportMenu();
    });
  }

  if (cardMenuClose) cardMenuClose.addEventListener('click', closeCardMenu);
  if (cardMenu) cardMenu.addEventListener('click', (e) => { if (e.target === cardMenu) closeCardMenu(); });

  if (importBtn && importFile) {
    importBtn.addEventListener('click', () => { closeImportMenu(); importFile.click(); });
    importFile.addEventListener('change', () => {
      if (importFile.files && importFile.files.length) uploadFiles(importFile.files, false);
    });
  }
  if (importFolderBtn && importFolder) {
    importFolderBtn.addEventListener('click', () => { closeImportMenu(); importFolder.click(); });
    importFolder.addEventListener('change', () => {
      if (importFolder.files && importFolder.files.length) uploadFiles(importFolder.files, true);
    });
  }

  if (homeViewBtn) {
    homeViewBtn.addEventListener('click', () => {
      homeSectionsMode = !homeSectionsMode;
      try { localStorage.setItem('downll_home_sections', homeSectionsMode ? '1' : '0'); } catch {}
      render();
    });
  }
  if (vaultBtn) vaultBtn.addEventListener('click', openVaultModal);
  if (vaultClose) vaultClose.addEventListener('click', closeVaultModal);
  if (vaultModal) vaultModal.addEventListener('click', (e) => { if (e.target === vaultModal) closeVaultModal(); });

  // Archive modal events
  if (archiveBtn) archiveBtn.addEventListener('click', () => { closeImportMenu(); openArchiveModal('import'); });
  if (arcClose) arcClose.addEventListener('click', closeArchiveModal);
  if (arcModal) arcModal.addEventListener('click', (e) => { if (e.target === arcModal) closeArchiveModal(); });
  if (arcTabImportBtn) arcTabImportBtn.addEventListener('click', () => switchArchiveTab('import'));
  if (arcTabExportBtn) arcTabExportBtn.addEventListener('click', () => switchArchiveTab('export'));
  if (arcImportGo) {
    arcImportGo.addEventListener('click', () => {
      const f = arcImportFile && arcImportFile.files && arcImportFile.files[0];
      if (!f) { setArchiveStatus('Choisis d’abord un fichier archive.', true); return; }
      importArchiveFile(f, arcImportPw ? arcImportPw.value : '', !arcCreatePl || arcCreatePl.checked);
    });
  }
  if (arcExportGo) {
    arcExportGo.addEventListener('click', () => {
      const src = arcExportSource ? arcExportSource.value : 'all';
      const fmt = arcExportFormat ? arcExportFormat.value : 'zip';
      const name = (arcExportName && arcExportName.value.trim()) || 'downll-media';
      const pw = arcExportPw ? arcExportPw.value : '';
      if (src === 'playlist') {
        if (!activePlaylist) { toast('Aucune playlist active.', true); return; }
        createAndDownloadArchive({ playlistId: activePlaylist.id, format: fmt, name, password: pw });
        return;
      }
      if (src === 'selected') {
        if (!selectedIds.size) { toast('Aucun élément sélectionné.', true); return; }
        createAndDownloadArchive({ ids: [...selectedIds], format: fmt, name, password: pw });
        return;
      }
      const list = src === 'all' ? allVideos : allVideos.filter((v) => mediaTypeOf(v) === src);
      if (!list.length) { toast('Aucun média dans cette catégorie.', true); return; }
      createAndDownloadArchive({ ids: list.map((v) => v.id), format: fmt, name, password: pw });
    });
  }
  if (arcRepackGo) {
    arcRepackGo.addEventListener('click', () => {
      const f = arcRepackFile && arcRepackFile.files && arcRepackFile.files[0];
      if (!f) { toast('Choisis une archive source.', true); return; }
      repackArchiveFile(
        f,
        arcRepackFormat ? arcRepackFormat.value : 'zip',
        arcRepackPw ? arcRepackPw.value : '',
        arcRepackOutPw ? arcRepackOutPw.value : ''
      );
    });
  }

  // Playlist buttons
  if (sideHome) {
    sideHome.addEventListener('click', (e) => {
      if (!activePlaylistId) return;
      e.preventDefault();
      activePlaylistId = '';
      activePlaylist = null;
      activePlaylistItems = [];
      syncPlaylistUrl('');
      renderSidebarPlaylists();
      render();
    });
  }
  if (newPlaylistBtn) newPlaylistBtn.addEventListener('click', () => createPlaylistPrompt([]));
  document.querySelectorAll('[data-pl-kind]').forEach((btn) => {
    btn.addEventListener('click', () => createPlaylistPrompt([], btn.dataset.plKind));
  });
  if (plCloseBtn) {
    plCloseBtn.addEventListener('click', () => {
      activePlaylistId = '';
      activePlaylist = null;
      activePlaylistItems = [];
      syncPlaylistUrl('');
      renderSidebarPlaylists();
      render();
    });
  }
  if (plEncryptBtn) {
    plEncryptBtn.addEventListener('click', async () => {
      if (!activePlaylist) return;
      const r = await fetch(`/api/playlists/${encodeURIComponent(activePlaylist.id)}/encrypt`, { method: 'POST' });
      if (r.status === 423) { openVaultModal(); return; }
      const d = await r.json().catch(() => ({}));
      if (r.ok) { toast(`${d.affected || 0} média(s) chiffré(s)`); await load(); }
      else toast(d.error || 'Échec du chiffrement', true);
    });
  }
  if (plDecryptBtn) {
    plDecryptBtn.addEventListener('click', async () => {
      if (!activePlaylist) return;
      const r = await fetch(`/api/playlists/${encodeURIComponent(activePlaylist.id)}/decrypt`, { method: 'POST' });
      if (r.status === 423) { openVaultModal(); return; }
      const d = await r.json().catch(() => ({}));
      if (r.ok) { toast(`${d.affected || 0} média(s) déchiffré(s)`); await load(); }
      else toast(d.error || 'Échec du déchiffrement', true);
    });
  }
  if (plArchiveBtn) {
    plArchiveBtn.addEventListener('click', () => {
      if (!activePlaylist) return;
      openArchiveModal('export', 'playlist');
    });
  }
  if (plRenameBtn) {
    plRenameBtn.addEventListener('click', async () => {
      if (!activePlaylist) return;
      const next = prompt('Nouveau nom :', activePlaylist.name);
      if (!next || !next.trim() || next.trim() === activePlaylist.name) return;
      const r = await fetch('/api/playlists/' + encodeURIComponent(activePlaylist.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: next.trim() }),
      });
      if (r.ok) {
        await loadPlaylists();
        render();
      }
    });
  }
  if (plShareBtn) plShareBtn.addEventListener('click', openPlShareModal);
  if (plShareClose) plShareClose.addEventListener('click', () => plShareModal.classList.add('hidden'));
  if (plShareModal) plShareModal.addEventListener('click', (e) => { if (e.target === plShareModal) plShareModal.classList.add('hidden'); });
  if (plShareSave) {
    plShareSave.addEventListener('click', async () => {
      if (!activePlaylist) return;
      const checked = Array.from(plShareList.querySelectorAll('input[type="checkbox"]:checked')).map((i) => i.value);
      const r = await fetch('/api/playlists/' + encodeURIComponent(activePlaylist.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sharedWith: checked }),
      });
      if (r.ok) {
        plShareModal.classList.add('hidden');
        toast('Partage mis à jour');
        await loadPlaylists();
        render();
      }
    });
  }
  if (plDeleteBtn) {
    plDeleteBtn.addEventListener('click', async () => {
      if (!activePlaylist) return;
      const isOwner = activePlaylist.isOwner !== false;
      const msg = isOwner
        ? `Supprimer « ${activePlaylist.name} » ? (Les médias sont conservés.)`
        : `Retirer « ${activePlaylist.name} » ?`;
      if (!confirm(msg)) return;
      const r = await fetch('/api/playlists/' + encodeURIComponent(activePlaylist.id), { method: 'DELETE' });
      if (r.ok) {
        activePlaylistId = '';
        activePlaylist = null;
        activePlaylistItems = [];
        syncPlaylistUrl('');
        await loadPlaylists();
        render();
      }
    });
  }
  if (plPlayBtn) {
    plPlayBtn.addEventListener('click', () => {
      if (!activePlaylistItems.length) return;
      const first = activePlaylistItems[0];
      const kind = kindOfPlaylist(activePlaylist);
      if (kind === 'photo') {
        openLightbox(first, activePlaylistItems, true);
        return;
      }
      const t = mediaTypeOf(first);
      if (t === 'video') location.href = `/watch/${first.id}?playlist=${encodeURIComponent(activePlaylist.id)}`;
      else if (t === 'audio') playAudioTrack(first, activePlaylistItems);
      else openLightbox(first, activePlaylistItems);
    });
  }
  if (plShuffleBtn) {
    plShuffleBtn.addEventListener('click', () => {
      if (!activePlaylistItems.length) return;
      const rnd = activePlaylistItems[Math.floor(Math.random() * activePlaylistItems.length)];
      const t = mediaTypeOf(rnd);
      if (t === 'video') location.href = `/watch/${rnd.id}?playlist=${encodeURIComponent(activePlaylist.id)}`;
      else if (t === 'audio') {
        audioShuffle = true;
        playAudioTrack(rnd, activePlaylistItems);
      } else openLightbox(rnd, activePlaylistItems, true);
    });
  }

  // Modal ajout playlist events
  if (plModalClose) plModalClose.addEventListener('click', closePlaylistModal);
  if (plModalDone) plModalDone.addEventListener('click', closePlaylistModal);
  if (plModalSearch) plModalSearch.addEventListener('input', renderPlaylistModalList);
  if (plModal) plModal.addEventListener('click', (e) => { if (e.target === plModal) closePlaylistModal(); });
  if (plModalForm) {
    plModalForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nm = (plModalNewName.value || '').trim();
      if (!nm) return;
      const chosenKind = plModalKind ? plModalKind.value : 'auto';
      const kind = chosenKind === 'auto' ? inferKindFromIds(plModalTargetIds) : chosenKind;
      const r = await fetch('/api/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: nm, kind, items: plModalTargetIds, reuseExisting: true }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.error || 'Échec création playlist', true); return; }
      plModalNewName.value = '';
      if (plModalSearch) plModalSearch.value = '';
      toast(`Ajouté à « ${d.playlist.name} »`);
      await loadPlaylists();
      renderCollectionsStrip();
      renderPlaylistModalList();
    });
  }

  // Modal sélecteur de médias depuis une playlist active
  if (plAddItemsBtn) plAddItemsBtn.addEventListener('click', openPickerModal);
  if (pickerClose) pickerClose.addEventListener('click', closePickerModal);
  if (pickerCancel) pickerCancel.addEventListener('click', closePickerModal);
  if (pickerModal) pickerModal.addEventListener('click', (e) => { if (e.target === pickerModal) closePickerModal(); });
  if (pickerSearch) pickerSearch.addEventListener('input', renderPickerList);
  if (pickerType) pickerType.addEventListener('change', renderPickerList);
  if (pickerSelectAll) {
    pickerSelectAll.addEventListener('change', () => {
      if (!activePlaylist) return;
      const existing = new Set(activePlaylist.items || []);
      const q = ((pickerSearch && pickerSearch.value) || '').trim().toLowerCase();
      const tFilter = (pickerType && pickerType.value) || 'all';
      const candidates = allVideos.filter((v) => {
        if (existing.has(v.id)) return false;
        if (tFilter !== 'all' && mediaTypeOf(v) !== tFilter) return false;
        if (q && !(v.title || '').toLowerCase().includes(q) && !(v.folder || '').toLowerCase().includes(q)) return false;
        return true;
      });
      for (const c of candidates) {
        if (pickerSelectAll.checked) pickerSelectedIds.add(c.id);
        else pickerSelectedIds.delete(c.id);
      }
      renderPickerList();
    });
  }
  if (pickerSave) {
    pickerSave.addEventListener('click', async () => {
      if (!activePlaylist || !pickerSelectedIds.size) return;
      pickerSave.disabled = true;
      try {
        const r = await fetch('/api/playlists/' + encodeURIComponent(activePlaylist.id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ addIds: [...pickerSelectedIds] }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'Échec de l’ajout');
        toast(`${pickerSelectedIds.size} média(s) ajouté(s) à « ${activePlaylist.name} »`);
        closePickerModal();
        await loadActivePlaylist(activePlaylist.id);
        await loadPlaylists();
        render();
      } catch (e) {
        toast(e.message, true);
        updatePickerSaveBtn();
      }
    });
  }

  // Bulk actions
  if (selectBtn) selectBtn.addEventListener('click', () => setSelectMode(!selectMode));
  if (selectAllChk) {
    selectAllChk.addEventListener('change', () => {
      if (selectAllChk.checked) currentList.forEach((v) => selectedIds.add(v.id));
      else selectedIds.clear();
      lastCheckedIdx = -1;
      syncAllCards();
      updateSelectBar();
    });
  }
  if (selectCancelBtn) selectCancelBtn.addEventListener('click', () => setSelectMode(false));
  if (selectAllBtn) {
    selectAllBtn.addEventListener('click', () => {
      const allSelected = currentList.length > 0 && currentList.every((v) => selectedIds.has(v.id));
      if (allSelected) currentList.forEach((v) => selectedIds.delete(v.id));
      else currentList.forEach((v) => selectedIds.add(v.id));
      updateSelectBar();
      render();
    });
  }
  if (bulkPlaylistBtn) bulkPlaylistBtn.addEventListener('click', () => { if (selectedIds.size) openPlaylistModal([...selectedIds]); });
  if (bulkEncryptBtn) {
    bulkEncryptBtn.addEventListener('click', async () => {
      if (!selectedIds.size) return;
      const r = await fetch('/api/tube/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'encrypt', ids: [...selectedIds] }),
      });
      if (r.status === 423) { openVaultModal(); return; }
      const d = await r.json().catch(() => ({}));
      if (r.ok) { toast(`${d.affected || 0} média(s) chiffré(s)`); setSelectMode(false); await load(); }
      else toast(d.error || 'Échec du chiffrement', true);
    });
  }
  if (bulkDecryptBtn) {
    bulkDecryptBtn.addEventListener('click', async () => {
      if (!selectedIds.size) return;
      const r = await fetch('/api/tube/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'decrypt', ids: [...selectedIds] }),
      });
      if (r.status === 423) { openVaultModal(); return; }
      const d = await r.json().catch(() => ({}));
      if (r.ok) { toast(`${d.affected || 0} média(s) déchiffré(s)`); setSelectMode(false); await load(); }
      else toast(d.error || 'Échec du déchiffrement', true);
    });
  }
  if (bulkArchiveBtn) bulkArchiveBtn.addEventListener('click', () => { if (selectedIds.size) openArchiveModal('export', 'selected'); });
  if (bulkTagBtn) {
    bulkTagBtn.addEventListener('click', async () => {
      if (!selectedIds.size) return;
      const raw = prompt('Tag à ajouter aux ' + selectedIds.size + ' élément(s) sélectionné(s) :');
      if (!raw || !raw.trim()) return;
      const r = await fetch('/api/tube/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'tag', ids: [...selectedIds], tag: raw.trim() }),
      });
      if (r.ok) { setSelectMode(false); load(); }
    });
  }
  if (bulkShareBtn) {
    bulkShareBtn.addEventListener('click', () => {
      if (!selectedIds.size || !window.DownLLProfiles) return;
      window.DownLLProfiles.openShareModal([...selectedIds], [], () => { setSelectMode(false); load(); });
    });
  }
  if (bulkDeleteBtn) {
    bulkDeleteBtn.addEventListener('click', async () => {
      if (!selectedIds.size) return;
      if (!confirm(`Supprimer / retirer ${selectedIds.size} élément(s) sélectionné(s) ?`)) return;
      const r = await fetch('/api/tube/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', ids: [...selectedIds] }),
      });
      if (r.ok) { setSelectMode(false); load(); }
    });
  }

  // Drag & drop (fichiers, dossiers via webkitGetAsEntry, et archives)
  if (mainEl) {
    mainEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      mainEl.classList.add('yt-drop-active');
    });
    mainEl.addEventListener('dragleave', (e) => {
      if (!mainEl.contains(e.relatedTarget)) mainEl.classList.remove('yt-drop-active');
    });
    mainEl.addEventListener('drop', async (e) => {
      e.preventDefault();
      mainEl.classList.remove('yt-drop-active');
      const dt = e.dataTransfer;
      if (!dt) return;
      // Cas dossier glissé-déposé
      if (dt.items && dt.items.length && typeof dt.items[0].webkitGetAsEntry === 'function') {
        const entries = Array.from(dt.items).map((it) => it.webkitGetAsEntry()).filter(Boolean);
        const hasDir = entries.some((en) => en.isDirectory);
        if (hasDir) {
          const collected = [];
          for (const en of entries) collected.push(...(await traverseEntry(en, '')));
          await uploadFiles(collected, true);
          return;
        }
      }
      const files = Array.from(dt.files || []);
      if (!files.length) return;
      const arcFile = files.find((f) => ARCHIVE_EXT_RE.test(f.name || ''));
      if (arcFile && files.length === 1) {
        openArchiveModal('import');
        importArchiveFile(arcFile, '', true);
        return;
      }
      await uploadFiles(files, false);
    });
  }

  chips.forEach((c) => c.addEventListener('click', () => {
    chips.forEach((x) => x.classList.remove('active'));
    c.classList.add('active');
    filter = c.dataset.filter || 'all';
    activeTag = '';
    renderTagChips();
    render();
  }));

  function closeSidebar() {
    document.body.classList.remove('sidebar-open');
    sidebarBg.classList.add('hidden');
  }
  menuBtn.addEventListener('click', () => {
    if (window.innerWidth <= 800) {
      const open = document.body.classList.toggle('sidebar-open');
      sidebarBg.classList.toggle('hidden', !open);
    } else {
      document.body.classList.toggle('sidebar-collapsed');
    }
  });
  sidebarBg.addEventListener('click', closeSidebar);
  if (searchToggle) {
    searchToggle.addEventListener('click', () => {
      document.body.classList.add('search-open');
      search.focus();
    });
  }
  if (searchBack) searchBack.addEventListener('click', () => document.body.classList.remove('search-open'));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeSidebar();
      closeImportMenu();
      closeCardMenu();
      closePlaylistModal();
      closePickerModal();
      closeArchiveModal();
      closeVaultModal();
      closeLightbox();
      if (plShareModal) plShareModal.classList.add('hidden');
      document.body.classList.remove('search-open');
    } else if (lb && !lb.classList.contains('hidden')) {
      if (e.key === 'ArrowLeft') stepLightbox(-1);
      else if (e.key === 'ArrowRight') stepLightbox(1);
    }
  });

  fetch('/api/health')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d && d.auth && logoutBtn) logoutBtn.classList.remove('hidden');
      if (d) window.DownLLUI.showBrowserLinks(!!d.browser);
      if (d && d.archives) {
        archiveCaps = d.archives;
        populateFormatSelect(arcExportFormat);
        populateFormatSelect(arcRepackFormat);
      }
      if (d && bnavDlBadge && d.active > 0) {
        bnavDlBadge.textContent = String(d.active);
        bnavDlBadge.classList.remove('hidden');
      }
    })
    .catch(() => {});

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try { await fetch('/api/logout', { method: 'POST' }); } catch {}
      location.reload();
    });
  }

  let knownProfileId = null;
  document.addEventListener('downll:profile', (e) => {
    const nextId = (e.detail && e.detail.activeId) || null;
    const firstLoad = knownProfileId === null;
    knownProfileId = nextId;
    // Simple chargement de la page : garder la playlist demandée dans l'adresse.
    if (firstLoad) { load(); return; }
    activePlaylistId = '';
    activePlaylist = null;
    activePlaylistItems = [];
    syncPlaylistUrl('');
    setSelectMode(false);
    load();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) load();
  });
  loadArchiveCapabilities();
  load();
})();
