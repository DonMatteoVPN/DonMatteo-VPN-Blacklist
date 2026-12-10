/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Modern Adaptive Public Forum Engine v4.0.0
 *  - PC Sidebar Collapse + Mobile Drawer + Mobile Bottom Bar + Mobile Search
 *  - Live 3-Layer BEDOLAGA-DEV Loader (shows all 1200+ original bans & reasons!)
 *  - Dynamic Custom Role Builder with Configurable +N Vote Weights
 * ============================================================================
 */
(function initDonMatteoForumV4() {
  'use strict';

  const FALLBACK_REPO = 'DonMatteoVPN/DonMatteo-VPN-Blacklist';
  const UPSTREAM_RAW_URL = 'https://raw.githubusercontent.com/BEDOLAGA-DEV/VPN-BLACKLIST/main/blacklist.txt';
  const TOKEN_KEY = 'dm_vpn_blacklist_gh_token_v3';
  const GUEST_KEY = 'dm_forum_guest_mode_v41';
  const SIDEBAR_PREF_KEY = 'dm_forum_sidebar_collapsed_v4';
  const BEDOLAGA_PAGE_SIZE = 24;

  const DEFAULT_ROLE_DEFS = [
    { id: 'admin', name: 'Главный управляющий', icon: '👑', color: '#ef4444', voteWeight: 3, canDecideBans: true, canManageRoles: true, system: true },
    { id: 'moderator', name: 'Модератор / Судья', icon: '🛡', color: '#f97316', voteWeight: 2, canDecideBans: true, canManageRoles: false, system: true },
    { id: 'trusted', name: 'Верифицированный админ VPN', icon: '⭐', color: '#a855f7', voteWeight: 3, canDecideBans: false, canManageRoles: false, system: true },
  ];

  const STATUS_META = {
    BANNED: { label: 'В чёрном списке', badge: 'badge-red', icon: '🔴' },
    PENDING: { label: 'На голосовании', badge: 'badge-amber', icon: '🟡' },
    APPEALED: { label: 'На апелляции', badge: 'badge-purple', icon: '🟣' },
    UNBANNED: { label: 'Разбанен', badge: 'badge-green', icon: '🟢' },
    REJECTED: { label: 'Отклонена', badge: 'badge-gray', icon: '⚪' },
  };

  const EVENT_LABELS = {
    REPORT_OPENED: 'Создана тема (жалоба на бан)',
    APPEAL_OPENED: 'Подана апелляция на разбан',
    AUTO_BANNED: 'Автоматический бан по кворуму сообщества',
    AUTO_REJECTED: 'Заявка отклонена автоматически',
    AUTO_UNBANNED: 'Разбанен по кворуму апелляции',
    AUTO_APPEAL_DENIED: 'Апелляция отклонена автоматически',
    ADMIN_BANNED: 'Заблокирован главным управляющим',
    ADMIN_REJECTED: 'Заявка отклонена главным управляющим',
    ADMIN_UNBANNED: 'Разбанен главным управляющим',
    ADMIN_APPEAL_DENIED: 'Апелляция отклонена главным управляющим',
    MOD_BANNED: 'Заблокирован модератором',
    MOD_REJECTED: 'Заявка отклонена модератором',
    MOD_UNBANNED: 'Разбанен модератором',
    MOD_APPEAL_DENIED: 'Апелляция отклонена модератором',
  };

  const state = {
    config: {
      repoOwner: 'DonMatteoVPN',
      repoName: 'DonMatteo-VPN-Blacklist',
      oauthWorkerUrl: 'https://donmatteo-blacklist-oauth.donmatteogame.workers.dev',
      upstreamBlacklistUrl: UPSTREAM_RAW_URL,
      categories: [
        { id: 'sharing', icon: '🔑', label: 'Шаринг подписок / слив ключей' },
        { id: 'reselling', icon: '💸', label: 'Незаконная перепродажа' },
        { id: 'fraud', icon: '🚨', label: 'Фрод / Чарджбэк / Мошенничество' },
        { id: 'scanning', icon: '🛡', label: 'Сканирование нод / Абуз / DDoS' },
        { id: 'spam', icon: '📢', label: 'Спам / Вредительство в боте' },
        { id: 'other', icon: '📎', label: 'Другое нарушение' },
      ],
    },
    roles: {
      owner: 'DonMatteoVPN',
      roleDefinitions: DEFAULT_ROLE_DEFS.map((r) => ({ ...r })),
      assignments: { 'DonMatteoVPN': 'admin' },
    },
    index: { stats: {}, cases: [] },
    bedolagaMap: new Map(),
    bedolagaIds: [],
    bedolagaSourceLabel: 'Синхронизировано',
    extVersion: { version: '4.0.0', downloadUrl: 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip', changelog: [] },
    repoFull: FALLBACK_REPO,
    canPushDirectly: false,
    token: null,
    user: null,
    userAgeDays: 0,
    userRoleObj: null,
    canDecideBans: false,
    canManageRoles: false,
    userRoleLabel: '',
    feedStatus: 'ALL',
    feedCategory: '',
    feedSort: 'newest',
    feedSearch: '',
    bedolagaQuery: '',
    bedolagaPage: 1,
    attachedFiles: [],
    lastFeedRoute: '#/feed',
  };

  const $ = (id) => document.getElementById(id);

  function showToast(msg, ms = 3600) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => t.classList.add('hidden'), ms);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDate(iso) {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat('ru-RU', {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
      }).format(new Date(iso));
    } catch { return iso; }
  }

  function formatBytes(b) {
    if (!b) return '0 Б';
    if (b < 1024) return `${b} Б`;
    if (b < 1048576) return `${(b / 1024).toFixed(1)} КБ`;
    return `${(b / 1048576).toFixed(2)} МБ`;
  }

  function hexToRgba(hex, alpha) {
    const clean = String(hex || '#38bdf8').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return `rgba(56, 189, 248, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function renderRoleBadgeHtml(def, showWeight = false) {
    const c = def.color || '#38bdf8';
    const bg = hexToRgba(c, 0.16);
    const bd = hexToRgba(c, 0.42);
    const weightTxt = showWeight ? ` (+${def.voteWeight})` : '';
    return `<span class="role-custom-badge" style="background:${bg};border:1px solid ${bd};color:${escapeHtml(c)};">${escapeHtml(def.icon || '🏷')} ${escapeHtml(def.name)}${weightTxt}</span>`;
  }

  function getCategoryInfo(catId) {
    const cats = state.config?.categories || [];
    const found = cats.find((c) => c.id === catId);
    if (found) return found;
    if (catId === 'appeals') return { id: 'appeals', icon: '🟣', label: 'Апелляция' };
    return { id: catId || 'other', icon: '📎', label: catId || 'Другое' };
  }

  function sanitizeUsername(raw) {
    return String(raw || '').replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 64);
  }

  function buildFolderPath(category, tgId, username) {
    const cleanId = String(tgId || '').replace(/\D/g, '') || '000000000';
    const cleanUser = sanitizeUsername(username);
    return `evidence/${category || 'other'}/${cleanUser ? `${cleanId}_${cleanUser}` : cleanId}`;
  }

  function resolveProofUrl(rawItem) {
    const val = String(rawItem || '').trim();
    if (val.startsWith('evidence/')) return `https://raw.githubusercontent.com/${state.repoFull}/main/${val}`;
    return val;
  }

  function isImageProof(url) {
    return /\.(png|jpe?g|webp|gif|bmp)(\?.*)?$/i.test(url) ||
      /github\.com\/user-attachments\/assets|user-images\.githubusercontent\.com/i.test(url);
  }

  async function copyTextReliable(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        return true;
      } catch { return false; }
    }
  }

  async function fetchTextSafe(localPath, rawFallbackPath) {
    const bust = `t=${Date.now()}`;
    try {
      const res = await fetch(`${localPath}?${bust}`, { cache: 'no-store' });
      if (res.ok) return (await res.text()).replace(/^\uFEFF/, '');
    } catch {}
    if (rawFallbackPath) {
      try {
        const url = rawFallbackPath.startsWith('https://')
          ? `${rawFallbackPath}?${bust}`
          : `https://raw.githubusercontent.com/${state.repoFull}/main/${rawFallbackPath}?${bust}`;
        const res2 = await fetch(url, { cache: 'no-store' });
        if (res2.ok) return (await res2.text()).replace(/^\uFEFF/, '');
      } catch {}
    }
    return null;
  }

  async function fetchJsonSafe(localPath, rawFallbackPath) {
    const txt = await fetchTextSafe(localPath, rawFallbackPath);
    if (!txt) return null;
    try { return JSON.parse(txt); } catch { return null; }
  }

  async function ghApi(endpoint, options = {}) {
    const url = endpoint.startsWith('https://') ? endpoint : `https://api.github.com${endpoint}`;
    const headers = {
      Accept: 'application/vnd.github+json',
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
      ...(options.headers || {}),
    };
    const res = await fetch(url, { ...options, headers });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch {}
    if (!res.ok) throw new Error(json?.message || `GitHub API HTTP ${res.status}`);
    return json;
  }

  function encodeUtf8Base64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function decodeUtf8Base64(b64) {
    const bin = atob(String(b64 || '').replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  // ---------------------------------------------------------------------------
  // Adaptive Sidebar Toggle (Works on BOTH Desktop AND Mobile!)
  // ---------------------------------------------------------------------------
  function isMobileViewport() {
    return window.innerWidth <= 860;
  }

  function closeMobileDrawer() {
    $('leftSidebar')?.classList.remove('open');
    $('sidebarBackdrop')?.classList.add('hidden');
  }

  function toggleMenu() {
    if (isMobileViewport()) {
      const opening = !$('leftSidebar').classList.contains('open');
      $('leftSidebar').classList.toggle('open', opening);
      $('sidebarBackdrop').classList.toggle('hidden', !opening);
    } else {
      const collapsed = document.body.classList.toggle('sidebar-collapsed');
      $('menuToggleBtn')?.classList.toggle('active', collapsed);
      localStorage.setItem(SIDEBAR_PREF_KEY, collapsed ? '1' : '0');
    }
  }

  function restoreSidebarPref() {
    if (!isMobileViewport() && localStorage.getItem(SIDEBAR_PREF_KEY) === '1') {
      document.body.classList.add('sidebar-collapsed');
      $('menuToggleBtn')?.classList.add('active');
    }
  }

  // ---------------------------------------------------------------------------
  // Dynamic Roles Helpers
  // ---------------------------------------------------------------------------
  function normalizeRolesData(raw) {
    const owner = String(raw?.owner || 'DonMatteoVPN');
    const defsMap = new Map();
    for (const d of DEFAULT_ROLE_DEFS) defsMap.set(d.id, { ...d });
    if (Array.isArray(raw?.roleDefinitions)) {
      for (const d of raw.roleDefinitions) {
        if (!d || !d.id) continue;
        const id = String(d.id).toLowerCase();
        const prev = defsMap.get(id) || {};
        defsMap.set(id, {
          id,
          name: String(d.name || prev.name || id),
          icon: String(d.icon || prev.icon || '🏷'),
          color: String(d.color || prev.color || '#38bdf8'),
          voteWeight: Math.max(0, Number(d.voteWeight ?? prev.voteWeight ?? 1)),
          canDecideBans: Boolean(d.canDecideBans ?? prev.canDecideBans),
          canManageRoles: Boolean(d.canManageRoles ?? prev.canManageRoles),
          system: Boolean(prev.system || d.system),
        });
      }
    }

    const assignments = {};
    for (const u of (raw?.trusted || [])) assignments[u] = 'trusted';
    for (const u of (raw?.moderators || [])) assignments[u] = 'moderator';
    for (const u of (raw?.admins || [])) assignments[u] = 'admin';
    for (const [u, rId] of Object.entries(raw?.assignments || {})) {
      const cleanId = String(rId || '').toLowerCase();
      if (defsMap.has(cleanId)) assignments[u] = cleanId;
    }
    assignments[owner] = 'admin';

    return { owner, roleDefinitions: Array.from(defsMap.values()), assignments };
  }

  function getRoleDefById(roleId) {
    return (state.roles.roleDefinitions || []).find((d) => d.id === String(roleId || '').toLowerCase()) || null;
  }

  function getAssignedRoleForLogin(login) {
    const lower = String(login || '').toLowerCase();
    if (!lower) return null;
    if (lower === String(state.roles.owner || 'DonMatteoVPN').toLowerCase()) {
      return getRoleDefById('admin') || DEFAULT_ROLE_DEFS[0];
    }
    for (const [u, rId] of Object.entries(state.roles.assignments || {})) {
      if (u.toLowerCase() === lower) return getRoleDefById(rId);
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // 3-Layer Resilient BEDOLAGA-DEV Parser (JSON -> TXT -> Live GitHub Raw)
  // ---------------------------------------------------------------------------
  function parseBlacklistTxt(txt) {
    const map = new Map();
    if (!txt) return map;
    for (const rawLine of txt.split(/\r?\n/)) {
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const m = trimmed.match(/^(\d{5,15})(?:\s*(?:#|[-—|:]|\s)\s*(.*))?$/);
      if (!m) continue;
      const id = m[1];
      const reason = String(m[2] || '').replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim();
      if (!map.has(id) || (!map.get(id) && reason)) {
        map.set(id, reason || 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST');
      }
    }
    return map;
  }

  function parseBedolagaJson(payload) {
    const map = new Map();
    if (!payload || typeof payload !== 'object') return map;
    if (Array.isArray(payload.ids)) {
      for (const id of payload.ids) {
        const clean = String(id).replace(/\D/g, '');
        if (/^\d{5,15}$/.test(clean)) map.set(clean, 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST');
      }
    } else {
      for (const [k, v] of Object.entries(payload)) {
        const clean = String(k).replace(/\D/g, '');
        if (/^\d{5,15}$/.test(clean)) map.set(clean, String(v || '').trim() || 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST');
      }
    }
    return map;
  }

  async function loadBedolagaResilient() {
    // 1. Try local/repo JSON snapshot
    const jsonData = await fetchJsonSafe('feeds/bedolaga-upstream.json', 'feeds/bedolaga-upstream.json');
    let map = parseBedolagaJson(jsonData);
    if (map.size > 0) {
      state.bedolagaSourceLabel = 'Локальное зеркало (JSON)';
      return map;
    }

    // 2. Try local/repo TXT snapshot
    const txtData = await fetchTextSafe('feeds/bedolaga-upstream.txt', 'feeds/bedolaga-upstream.txt');
    map = parseBlacklistTxt(txtData);
    if (map.size > 0) {
      state.bedolagaSourceLabel = 'Локальное зеркало (TXT)';
      return map;
    }

    // 3. Direct live fallback from original BEDOLAGA-DEV/VPN-BLACKLIST!
    const liveUrl = state.config?.upstreamBlacklistUrl || UPSTREAM_RAW_URL;
    try {
      const res = await fetch(`${liveUrl}?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        map = parseBlacklistTxt(await res.text());
        if (map.size > 0) {
          state.bedolagaSourceLabel = 'Прямой поток из BEDOLAGA-DEV/VPN-BLACKLIST';
          return map;
        }
      }
    } catch {}

    state.bedolagaSourceLabel = 'Ожидание синхронизации';
    return new Map();
  }

  // ---------------------------------------------------------------------------
  // Router
  // ---------------------------------------------------------------------------
  function navigateTo(hashPath) {
    closeMobileDrawer();
    window.location.hash = hashPath.startsWith('#') ? hashPath : `#${hashPath}`;
  }

  function activateView(viewId, navKey, mobileKey = '') {
    document.querySelectorAll('.view').forEach((el) => el.classList.add('hidden'));
    $(viewId)?.classList.remove('hidden');

    document.querySelectorAll('[data-nav]').forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-nav') === navKey);
    });
    document.querySelectorAll('[data-mnav]').forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-mnav') === mobileKey);
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  async function handleRoute() {
    closeMobileDrawer();
    const rawHash = (window.location.hash || '').replace(/^#/, '');
    const normalized = rawHash.startsWith('/') ? rawHash : `/${rawHash}`;
    const [pathPart, queryPart] = normalized.split('?');
    const qs = new URLSearchParams(queryPart || '');

    const caseMatch = pathPart.match(/^\/case\/(\d{5,15})$/);
    if (caseMatch) {
      activateView('view-thread', 'feed-ALL', 'feed');
      await renderThreadPage(caseMatch[1], false);
      return;
    }

    const bedItemMatch = pathPart.match(/^\/bedolaga\/(\d{5,15})$/);
    if (bedItemMatch) {
      activateView('view-thread', 'bedolaga', 'bedolaga');
      await renderThreadPage(bedItemMatch[1], true);
      return;
    }

    if (pathPart === '/bedolaga') {
      state.lastFeedRoute = '#/bedolaga';
      activateView('view-bedolaga', 'bedolaga', 'bedolaga');
      renderBedolagaPage();
      return;
    }

    if (pathPart === '/create' || pathPart === '/report' || pathPart === '/appeal') {
      activateView('view-create', '', 'create');
      const mode = (pathPart === '/appeal' || qs.get('mode') === 'appeal') ? 'appeal' : 'report';
      setupCreatePage(mode, qs.get('id') || '', qs.get('user') || '');
      return;
    }

    if (pathPart === '/integrate') {
      activateView('view-integrate', 'integrate', '');
      return;
    }

    if (pathPart === '/extension') {
      activateView('view-extension', 'extension', '');
      renderExtensionPage();
      return;
    }

    if (pathPart === '/rules' || pathPart === '/governance') {
      activateView('view-rules', 'rules', 'rules');
      renderPublicRulesRoster();
      return;
    }

    if (pathPart === '/roles') {
      activateView('view-roles', 'roles', '');
      renderAdminRolesPage();
      return;
    }

    const statusParam = (qs.get('status') || 'ALL').toUpperCase();
    const catParam = qs.get('cat') || '';
    state.feedStatus = statusParam;
    state.feedCategory = catParam;
    state.lastFeedRoute = window.location.hash || '#/feed';

    const navKey = catParam ? `cat-${catParam}` : `feed-${statusParam}`;
    activateView('view-feed', navKey, 'feed');
    renderFeed();
  }

  // ---------------------------------------------------------------------------
  // GitHub Auth
  // ---------------------------------------------------------------------------
  function captureOAuthHashToken() {
    const hash = window.location.hash || '';
    const m = hash.match(/oauth_token=([^&]+)/);
    if (m) {
      const token = decodeURIComponent(m[1]);
      localStorage.setItem(TOKEN_KEY, token);
      history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/feed`);
      return token;
    }
    return localStorage.getItem(TOKEN_KEY);
  }

  function resolveCurrentUserPermissions(login, ageDays) {
    const assigned = getAssignedRoleForLogin(login);
    const minAge = state.config?.governance?.minAccountAgeDays ?? 30;
    if (assigned) {
      return {
        roleObj: assigned,
        canDecideBans: Boolean(assigned.canDecideBans),
        canManageRoles: Boolean(assigned.canManageRoles),
        label: `${assigned.icon} ${assigned.name} (+${assigned.voteWeight})`,
      };
    }
    if (ageDays >= minAge) {
      return { roleObj: null, canDecideBans: false, canManageRoles: false, label: 'Участник (+1)' };
    }
    return { roleObj: null, canDecideBans: false, canManageRoles: false, label: `Новичок (<${minAge} дн.)` };
  }

  async function hydrateAuth(token) {
    state.token = token || null;
    state.canPushDirectly = false;
    if (!state.token) {
      state.user = null;
      state.userRoleObj = null;
      state.canDecideBans = false;
      state.canManageRoles = false;
      state.userRoleLabel = '';
      renderAuthUi();
      return;
    }
    try {
      const u = await ghApi('/user');
      state.user = u;
      const createdMs = Date.parse(u.created_at || '');
      state.userAgeDays = Number.isFinite(createdMs) ? Math.floor((Date.now() - createdMs) / 86400000) : 0;
      const perm = resolveCurrentUserPermissions(u.login, state.userAgeDays);
      state.userRoleObj = perm.roleObj;
      state.canDecideBans = perm.canDecideBans;
      state.canManageRoles = perm.canManageRoles;
      state.userRoleLabel = perm.label;

      try {
        const repoInfo = await ghApi(`/repos/${state.repoFull}`);
        state.canPushDirectly = Boolean(repoInfo?.permissions?.push || repoInfo?.permissions?.admin);
      } catch {
        state.canPushDirectly = state.canManageRoles;
      }

      renderAuthUi();
      renderPublicRulesRoster();
      renderAdminRolesPage();
    } catch {
      localStorage.removeItem(TOKEN_KEY);
      state.token = null;
      state.user = null;
      state.canDecideBans = false;
      state.canManageRoles = false;
      renderAuthUi();
    }
  }

  function syncAuthGateAndGuards() {
    const isAuthed = Boolean(state.user && state.token);
    const isGuestChosen = sessionStorage.getItem(GUEST_KEY) === '1';

    // Show Welcome Auth/Guest Gateway on first visit if not authenticated and guest not chosen
    $('authGate')?.classList.toggle('hidden', isAuthed || isGuestChosen);
    $('guestPill')?.classList.toggle('hidden', isAuthed || !isGuestChosen);

    // Strictly lock Create Topic / Appeal page for guests
    $('createAuthGuard')?.classList.toggle('hidden', isAuthed);
    $('createFormCard')?.classList.toggle('hidden', !isAuthed);
  }

  function renderAuthUi() {
    const loginBtn = $('authLoginBtn');
    const chip = $('userChip');
    if (state.user) {
      loginBtn.classList.add('hidden');
      chip.classList.remove('hidden');
      $('userAvatar').src = state.user.avatar_url;
      $('userLogin').textContent = `@${state.user.login}`;
      $('userRoleBadge').textContent = state.userRoleLabel || '';
    } else {
      loginBtn.classList.remove('hidden');
      chip.classList.add('hidden');
    }

    const workerUrl = (state.config?.oauthWorkerUrl || '').trim();
    $('oauthMissingHint')?.classList.toggle('hidden', Boolean(workerUrl));
    $('navRolesItem')?.classList.toggle('hidden', !state.canManageRoles);
    syncAuthGateAndGuards();
  }

  // ---------------------------------------------------------------------------
  // Load All Portal Data
  // ---------------------------------------------------------------------------
  async function loadAllData() {
    const [cfg, rawRoles, idx, extVer] = await Promise.all([
      fetchJsonSafe('data/config.json', 'data/config.json'),
      fetchJsonSafe('data/roles.json', 'data/roles.json'),
      fetchJsonSafe('data/index.json', 'data/index.json'),
      fetchJsonSafe('extension/version.json', 'extension/version.json'),
    ]);

    if (cfg) {
      state.config = cfg;
      if (cfg.repoOwner && cfg.repoName) state.repoFull = `${cfg.repoOwner}/${cfg.repoName}`;
    }
    state.roles = normalizeRolesData(rawRoles);
    if (idx) state.index = idx;
    if (extVer) state.extVersion = extVer;

    // Resilient 3-layer BEDOLAGA-DEV load (always populates original bans!)
    state.bedolagaMap = await loadBedolagaResilient();
    state.bedolagaIds = Array.from(state.bedolagaMap.keys()).sort((a, b) => Number(a) - Number(b));

    if (state.user) {
      const perm = resolveCurrentUserPermissions(state.user.login, state.userAgeDays);
      state.userRoleObj = perm.roleObj;
      state.canDecideBans = perm.canDecideBans;
      state.canManageRoles = perm.canManageRoles;
      state.userRoleLabel = perm.label;
      renderAuthUi();
    }

    renderSidebarAndStats();
  }

  function renderSidebarAndStats() {
    const s = state.index.stats || {};
    const total = s.totalCases ?? (state.index.cases || []).length;
    const banned = s.banned ?? 0;
    const pending = s.pending ?? 0;
    const appealed = s.appealed ?? 0;
    const archive = (s.unbanned ?? 0) + (s.rejected ?? 0);
    const bedCount = state.bedolagaIds.length || s.bedolagaCount || 0;

    $('cntAll').textContent = total;
    $('cntPending').textContent = pending;
    $('cntBanned').textContent = banned;
    $('cntAppealed').textContent = appealed;
    $('cntArchive').textContent = archive;
    $('cntBedolaga').textContent = bedCount;

    $('statBanned').textContent = banned;
    $('statPending').textContent = pending;
    $('statAppealed').textContent = appealed;
    $('statBedolaga').textContent = bedCount;

    if (state.extVersion?.version) $('extVerSidebar').textContent = `v${state.extVersion.version}`;
    $('statSyncFooter').textContent = s.bedolagaSyncedAt
      ? `BEDOLAGA: ${formatDate(s.bedolagaSyncedAt)}`
      : `${state.bedolagaSourceLabel} (${bedCount})`;

    const cats = state.config?.categories || [];
    const cases = state.index.cases || [];
    $('categoryNavList').innerHTML = cats
      .map((cat) => {
        const count = cases.filter((c) => c.category === cat.id).length;
        return `
          <a href="#/feed?cat=${encodeURIComponent(cat.id)}" data-nav="cat-${escapeHtml(cat.id)}" class="nav-item">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(cat.icon || '📎')} ${escapeHtml(cat.label)}</span>
            <span class="nav-count">${count}</span>
          </a>
        `;
      })
      .join('');
  }

  // ---------------------------------------------------------------------------
  // VIEW 1: Public Forum Feed + Live BEDOLAGA-DEV Preview Strip
  // ---------------------------------------------------------------------------
  function renderFeed() {
    const listWrap = $('threadsList');
    let list = Array.isArray(state.index.cases) ? state.index.cases.slice() : [];

    const headingMap = {
      ALL: ['Лента форума', 'Публичные темы с доказательствами, открытым голосованием и синхронизированной базой BEDOLAGA-DEV.'],
      PENDING: ['Активные голосования', 'Открытые заявки, ожидающие кворума сообщества или решения модератора/управляющего.'],
      BANNED: ['Подтверждённый чёрный список', 'Пользователи с доказанными нарушениями — включены в blacklist.txt.'],
      APPEALED: ['Открытые апелляции', 'Пересмотр блокировок с контрдоказательствами.'],
      ARCHIVE: ['Архив решений', 'Неизменяемая история: разбаненные по апелляции и отклонённые заявки.'],
    };

    const [hTitle, hSub] = headingMap[state.feedStatus] || headingMap.ALL;
    $('feedHeading').textContent = state.feedCategory ? `Категория: ${getCategoryInfo(state.feedCategory).label}` : hTitle;
    $('feedSubheading').textContent = hSub;

    if (state.feedStatus === 'ARCHIVE') list = list.filter((c) => c.status === 'UNBANNED' || c.status === 'REJECTED');
    else if (state.feedStatus !== 'ALL') list = list.filter((c) => c.status === state.feedStatus);

    if (state.feedCategory) list = list.filter((c) => c.category === state.feedCategory);

    const q = state.feedSearch.trim().toLowerCase().replace(/^@/, '');
    if (q) {
      list = list.filter((c) => {
        const hay = [c.telegramId, ...(c.usernames || []), c.category, getCategoryInfo(c.category).label, c.summary].join(' ').toLowerCase();
        return hay.includes(q);
      });
    }

    const hasFilter = state.feedStatus !== 'ALL' || Boolean(state.feedCategory) || Boolean(q);
    $('activeFilterBar').classList.toggle('hidden', !hasFilter);
    if (hasFilter) {
      const parts = [];
      if (state.feedStatus !== 'ALL') parts.push(`Раздел: ${hTitle}`);
      if (state.feedCategory) parts.push(`Категория: ${getCategoryInfo(state.feedCategory).label}`);
      if (q) parts.push(`Поиск: «${q}»`);
      $('activeFilterLabel').textContent = parts.join(' · ');
    }

    if (state.feedSort === 'voting') {
      list = list.filter((c) => c.status === 'PENDING' || c.status === 'APPEALED');
      list.sort((a, b) => (b.votes?.scoreFor || 0) - (a.votes?.scoreFor || 0));
    } else if (state.feedSort === 'top') {
      list.sort((a, b) => ((b.votes?.scoreFor || 0) - (b.votes?.scoreAgainst || 0)) - ((a.votes?.scoreFor || 0) - (a.votes?.scoreAgainst || 0)));
    } else if (state.feedSort === 'proofs') {
      list.sort((a, b) => (b.evidenceCount || 0) - (a.evidenceCount || 0));
    } else {
      list.sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));
    }

    if (!list.length) {
      listWrap.innerHTML = `
        <div class="empty-card">
          <div style="font-size:28px;margin-bottom:8px;">💬</div>
          <div style="font-weight:800;color:#fff;font-size:15px;margin-bottom:6px;">Тем форума DonMatteo пока нет</div>
          <p class="muted" style="max-width:460px;margin:0 auto 14px;">Создайте первую тему с доказательствами — файлы сохранятся в папку пользователя в GitHub, а ниже уже доступны подгруженные записи из BEDOLAGA-DEV.</p>
          <a href="#/create" class="btn btn-primary btn-sm">+ Создать первую тему</a>
        </div>
      `;
    } else {
      const banQuorum = state.config?.governance?.banQuorumScore ?? 6;
      const appealQuorum = state.config?.governance?.appealQuorumScore ?? 8;

      listWrap.innerHTML = list
        .map((c) => {
          const meta = STATUS_META[c.status] || STATUS_META.PENDING;
          const cat = getCategoryInfo(c.category);
          const author = c.author || 'DonMatteoVPN';
          const scoreFor = c.votes?.scoreFor || 0;
          const scoreAgainst = c.votes?.scoreAgainst || 0;
          const netScore = scoreFor - scoreAgainst;
          const quorum = c.status === 'APPEALED' ? appealQuorum : banQuorum;
          const pct = Math.min(100, Math.round((scoreFor / Math.max(1, quorum)) * 100));
          const userLabel = (c.usernames || []).length ? ` (${c.usernames.map((u) => `@${u}`).join(', ')})` : '';
          const thumbs = (c.previewImages || []).slice(0, 3);
          const extraFiles = Math.max(0, (c.evidenceCount || 0) - thumbs.length);

          return `
            <article class="thread-card" data-open-thread="${escapeHtml(c.telegramId)}">
              <div class="thread-vote-col">
                <span class="vote-arrow">▲</span>
                <span class="vote-score">${netScore >= 0 ? `+${netScore}` : netScore}</span>
                <span class="vote-sub">${scoreFor} / ${quorum}</span>
              </div>
              <div class="thread-body">
                <div class="thread-meta-top">
                  <div class="thread-author-row">
                    <img class="mini-avatar" src="https://github.com/${encodeURIComponent(author)}.png?size=48" alt="" />
                    <span class="author-name">@${escapeHtml(author)}</span>
                    <span>·</span>
                    <span>${formatDate(c.updatedAt)}</span>
                  </div>
                  <div class="thread-badges">
                    <span class="badge ${meta.badge}">${meta.icon} ${meta.label}</span>
                    <span class="badge badge-gray">${escapeHtml(cat.icon || '📎')} ${escapeHtml(cat.label)}</span>
                    ${c.inBedolagaUpstream ? '<span class="badge badge-blue">📦 BEDOLAGA-DEV</span>' : ''}
                  </div>
                </div>
                <h3 class="thread-title">Telegram ID <span class="mono-id">${escapeHtml(c.telegramId)}</span>${escapeHtml(userLabel)}</h3>
                <p class="thread-excerpt">${escapeHtml(c.summary || 'Откройте тему для изучения подробностей и доказательств.')}</p>
                ${thumbs.length ? `
                  <div class="thread-thumbs">
                    ${thumbs.map((p) => `<img class="thread-thumb" src="${escapeHtml(resolveProofUrl(p))}" alt="Пруф" loading="lazy" />`).join('')}
                    ${extraFiles > 0 ? `<div class="thread-thumb-more">+${extraFiles}</div>` : ''}
                  </div>
                ` : ''}
                ${c.status === 'PENDING' || c.status === 'APPEALED'
                  ? `<div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>` : ''}
                <div class="thread-footer">
                  <div class="thread-stats">
                    <span>📎 Файлов: <strong>${c.evidenceCount || 0}</strong></span>
                    <span>💬 Комментариев: <strong>${c.commentCount || 0}</strong></span>
                    <span>🕒 Событий: <strong>${c.timelineCount || 0}</strong></span>
                  </div>
                  <span class="thread-open-cta">Открыть тему →</span>
                </div>
              </div>
            </article>
          `;
        })
        .join('');

      listWrap.querySelectorAll('[data-open-thread]').forEach((card) => {
        card.addEventListener('click', () => navigateTo(`/case/${card.getAttribute('data-open-thread')}`));
      });
    }

    // Show live imported BEDOLAGA-DEV preview strip right inside the main Feed!
    const strip = $('feedBedolagaStrip');
    const showStrip = state.bedolagaIds.length > 0 && (state.feedStatus === 'ALL' || state.feedStatus === 'BANNED') && !state.feedCategory;
    strip.classList.toggle('hidden', !showStrip);

    if (showStrip) {
      const filteredBed = q
        ? state.bedolagaIds.filter((id) => id.includes(q) || (state.bedolagaMap.get(id) || '').toLowerCase().includes(q))
        : state.bedolagaIds;
      $('stripBedolagaCount').textContent = filteredBed.length;

      // Show latest 12 entries (prioritizing ones with detailed reasons)
      const previewSlice = filteredBed.slice(-12).reverse();
      $('feedBedolagaGrid').innerHTML = previewSlice
        .map((id) => {
          const reason = state.bedolagaMap.get(id) || 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST';
          return `
            <div class="bed-card" data-strip-bed="${escapeHtml(id)}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <span class="bed-id">${escapeHtml(id)}</span>
                <span class="badge badge-blue">📦 BEDOLAGA</span>
              </div>
              <div class="muted" style="font-size:12px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;" title="${escapeHtml(reason)}">
                ${escapeHtml(reason)}
              </div>
              <div style="font-size:11.5px;color:var(--accent);font-weight:700;margin-top:auto;">Открыть карточку →</div>
            </div>
          `;
        })
        .join('');

      $('feedBedolagaGrid').querySelectorAll('[data-strip-bed]').forEach((el) => {
        el.addEventListener('click', () => navigateTo(`/bedolaga/${el.getAttribute('data-strip-bed')}`));
      });
    }
  }

  // ---------------------------------------------------------------------------
  // VIEW 2: Full Forum Thread / Dossier (#/case/<id> & #/bedolaga/<id>)
  // ---------------------------------------------------------------------------
  async function renderThreadPage(tgId, isBedolagaRoute) {
    const wrap = $('threadContainer');
    $('threadBreadcrumb').textContent = isBedolagaRoute
      ? `База BEDOLAGA-DEV / Telegram ID ${tgId}`
      : `Лента форума / Тема ID ${tgId}`;
    wrap.innerHTML = '<div class="empty-card">Загрузка темы, доказательств и обсуждения...</div>';

    const fullCase = await fetchJsonSafe(`data/cases/${tgId}.json`, `data/cases/${tgId}.json`);
    const inBedolaga = state.bedolagaMap.has(String(tgId));
    const bedolagaReason = inBedolaga ? state.bedolagaMap.get(String(tgId)) : '';

    if (!fullCase) {
      if (!inBedolaga) {
        wrap.innerHTML = `
          <div class="empty-card">
            <p style="margin-bottom:12px;">Тема для Telegram ID <strong>${escapeHtml(tgId)}</strong> не найдена.</p>
            <a href="#/create?id=${escapeHtml(tgId)}" class="btn btn-primary btn-sm">+ Создать тему с доказательствами</a>
          </div>
        `;
        return;
      }

      wrap.innerHTML = `
        <div class="panel-card">
          <div class="op-header">
            <div>
              <span class="badge badge-blue" style="margin-bottom:8px;">📦 Бан из BEDOLAGA-DEV/VPN-BLACKLIST</span>
              <h1 class="op-title">Telegram ID: <code>${escapeHtml(tgId)}</code></h1>
              <div style="margin-top:10px;font-size:14.5px;color:#e6eaf5;">
                <strong>Причина бана:</strong> ${escapeHtml(bedolagaReason)}
              </div>
            </div>
            <div class="op-actions">
              <button class="btn btn-secondary btn-sm" id="copyIdBtn" type="button">Копировать ID</button>
              <a href="#/create?id=${escapeHtml(tgId)}" class="btn btn-primary btn-sm">+ Добавить доказательства</a>
              <a href="#/create?mode=appeal&id=${escapeHtml(tgId)}" class="btn btn-purple btn-sm">🟣 Подать апелляцию</a>
            </div>
          </div>
          <div class="alert">
            Запись синхронизирована из <strong>BEDOLAGA-DEV/VPN-BLACKLIST</strong> в оригинальном формате <code>${escapeHtml(tgId)} # ${escapeHtml(bedolagaReason)}</code> и включена в объединённый список <code>feeds/blacklist-merged.txt</code>.
          </div>
        </div>
      `;
      $('copyIdBtn')?.addEventListener('click', async () => {
        if (await copyTextReliable(tgId)) showToast(`ID ${tgId} скопирован`);
      });
      return;
    }

    const meta = STATUS_META[fullCase.status] || STATUS_META.PENDING;
    const cat = getCategoryInfo(fullCase.category);
    const isVoting = Boolean(fullCase.activeIssue && (fullCase.status === 'PENDING' || fullCase.status === 'APPEALED'));
    const isAppeal = fullCase.status === 'APPEALED';
    const quorum = isAppeal ? (state.config?.governance?.appealQuorumScore ?? 8) : (state.config?.governance?.banQuorumScore ?? 6);
    const scoreFor = fullCase.votes?.scoreFor || 0;
    const scoreAgainst = fullCase.votes?.scoreAgainst || 0;
    const pct = Math.min(100, Math.round((scoreFor / Math.max(1, quorum)) * 100));
    const folderRel = fullCase.evidenceFolder || buildFolderPath(fullCase.category, fullCase.telegramId, (fullCase.usernames || [])[0] || '');
    const githubFolderUrl = `https://github.com/${state.repoFull}/tree/main/${folderRel}`;
    const discussionIssueNum = fullCase.activeIssue?.number || fullCase.latestIssueNumber || (fullCase.timeline || []).slice().reverse().find((e) => e.issueNumber)?.issueNumber || null;

    const proofs = fullCase.evidence || [];
    const proofsHtml = proofs.map((rawItem, idx) => {
      const url = resolveProofUrl(rawItem);
      const name = rawItem.split('/').pop() || `proof-${idx + 1}`;
      if (isImageProof(url)) {
        return `
          <div class="ev-card">
            <img class="ev-img" src="${escapeHtml(url)}" alt="${escapeHtml(name)}" data-lb-url="${escapeHtml(url)}" data-lb-name="${escapeHtml(name)}" loading="lazy" />
            <div class="ev-cap">
              <span title="${escapeHtml(name)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(name)}</span>
              <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">↗</a>
            </div>
          </div>
        `;
      }
      return `<a class="ev-file-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">📄 ${escapeHtml(name)} ↗</a>`;
    }).join('');

    const votersHtml = (fullCase.votes?.voters || []).length
      ? (fullCase.votes.voters || []).map((v) => `
          <span class="badge ${v.vote === 'for' ? 'badge-green' : 'badge-red'}" style="margin:2px;">
            ${v.vote === 'for' ? '👍' : '👎'} @${escapeHtml(v.login)} (${v.weight > 0 ? `+${v.weight}` : '0'})
          </span>
        `).join('')
      : '<span class="muted">Голосов пока нет — вы можете проголосовать первым.</span>';

    const timelineHtml = (fullCase.timeline || []).slice().reverse().map((ev) => `
      <div class="tl-item">
        <div class="tl-head">
          <strong>${escapeHtml(EVENT_LABELS[ev.type] || ev.type)}</strong>
          <span class="tl-time">${formatDate(ev.at)} · @${escapeHtml(ev.actor || 'system')}</span>
          ${ev.issueUrl ? `<a class="link" style="font-size:11.5px;" href="${escapeHtml(ev.issueUrl)}" target="_blank" rel="noopener noreferrer">Issue #${ev.issueNumber} ↗</a>` : ''}
        </div>
        ${ev.note ? `<div class="muted" style="font-size:12.5px;margin-top:2px;">${escapeHtml(ev.note)}</div>` : ''}
      </div>
    `).join('');

    const staffRoleName = state.userRoleObj ? `${state.userRoleObj.icon} ${state.userRoleObj.name}` : 'Модерация';

    wrap.innerHTML = `
      <div class="stack-cards">
        <div class="panel-card">
          <div class="op-header">
            <div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
                <span class="badge ${meta.badge}">${meta.icon} ${meta.label}</span>
                <span class="badge badge-gray">${escapeHtml(cat.icon || '📎')} ${escapeHtml(cat.label)}</span>
                ${fullCase.inBedolagaUpstream || inBedolaga ? '<span class="badge badge-blue">📦 Также в BEDOLAGA-DEV</span>' : ''}
              </div>
              <h1 class="op-title">Telegram ID: <code>${escapeHtml(fullCase.telegramId)}</code></h1>
              <div class="muted" style="margin-top:4px;">
                Username: <strong style="color:#7dd3fc;">${(fullCase.usernames || []).length ? fullCase.usernames.map((u) => `@${escapeHtml(u)}`).join(', ') : 'не указан'}</strong>
                · Автор: <strong>@${escapeHtml(fullCase.author || 'DonMatteoVPN')}</strong>
                · ${formatDate(fullCase.createdAt)}
              </div>
            </div>

            <div class="op-actions">
              <button class="btn btn-secondary btn-sm" id="copyIdBtn" type="button">Копировать ID</button>
              <a href="${escapeHtml(githubFolderUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">📁 Папка в GitHub ↗</a>
              <a href="#/create?id=${escapeHtml(fullCase.telegramId)}&user=${escapeHtml((fullCase.usernames || [])[0] || '')}" class="btn btn-secondary btn-sm">+ Пруфы</a>
              ${fullCase.status === 'BANNED'
                ? `<a href="#/create?mode=appeal&id=${escapeHtml(fullCase.telegramId)}&user=${escapeHtml((fullCase.usernames || [])[0] || '')}" class="btn btn-purple btn-sm">🟣 Апелляция</a>`
                : ''}
            </div>
          </div>

          <div class="op-body">${escapeHtml(fullCase.summary || '—')}</div>
          ${bedolagaReason ? `<div class="alert" style="margin-bottom:12px;">📦 <strong>Причина в BEDOLAGA-DEV:</strong> ${escapeHtml(bedolagaReason)}</div>` : ''}

          <div class="folder-bar">
            <span>📁 Папка с доказательствами:</span>
            <code>${escapeHtml(folderRel)}/</code>
          </div>
        </div>

        <div class="panel-card">
          <h3 class="card-h3" style="margin-bottom:12px;">📎 Доказательства (${proofs.length})</h3>
          ${proofsHtml ? `<div class="evidence-grid">${proofsHtml}</div>` : '<span class="muted">Файлы доказательств ещё не приложены.</span>'}
        </div>

        ${isVoting ? `
        <div class="panel-card">
          <h3 class="card-h3" style="margin-bottom:10px;">🗳 ${isAppeal ? 'Голосование по апелляции' : 'Голосование сообщества'}</h3>
          <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px;flex-wrap:wrap;gap:6px;">
            <span>ЗА: <strong>${scoreFor}</strong> / ${quorum} баллов</span>
            <span>ПРОТИВ: <strong>${scoreAgainst}</strong></span>
            <span class="muted">До: ${formatDate(fullCase.activeIssue.expiresAt)}</span>
          </div>
          <div class="progress-track" style="height:8px;margin-bottom:12px;"><div class="progress-fill" style="width:${pct}%"></div></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
            <button class="btn btn-success btn-sm" id="voteForBtn" type="button">👍 ${isAppeal ? 'Разбанить' : 'Поддержать бан'}</button>
            <button class="btn btn-danger btn-sm" id="voteAgainstBtn" type="button">👎 ${isAppeal ? 'Оставить бан' : 'Отклонить жалобу'}</button>
            <a class="btn btn-secondary btn-sm" href="${escapeHtml(fullCase.activeIssue.url)}" target="_blank" rel="noopener noreferrer">Открыть на GitHub ↗</a>
          </div>
          <div>${votersHtml}</div>
        </div>
        ` : ''}

        ${isVoting && state.canDecideBans ? `
        <div class="panel-card admin-role-card">
          <span class="badge badge-orange" style="margin-bottom:6px;">${escapeHtml(staffRoleName)} (@${escapeHtml(state.user.login)}) · Решение по кейсу</span>
          <div class="form-stack" style="margin-top:8px;">
            <input id="adminReasonInput" class="input input-sm" type="text" placeholder="Комментарий к решению (запишется в историю)..." />
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${isAppeal
                ? `<button class="btn btn-success btn-sm" data-admin-cmd="/unban" type="button">✅ Одобрить апелляцию (Разбан)</button>
                   <button class="btn btn-danger btn-sm" data-admin-cmd="/deny" type="button">🔴 Отклонить апелляцию</button>`
                : `<button class="btn btn-danger btn-sm" data-admin-cmd="/ban" type="button">🔨 Забанить мгновенно</button>
                   <button class="btn btn-secondary btn-sm" data-admin-cmd="/reject" type="button">⚪ Отклонить заявку</button>`
              }
            </div>
          </div>
        </div>
        ` : ''}

        <div class="panel-card">
          <div class="code-card-top">
            <h3 class="card-h3">💬 Обсуждение темы</h3>
            ${discussionIssueNum ? `<a class="link" style="font-size:12px;" href="https://github.com/${state.repoFull}/issues/${discussionIssueNum}" target="_blank" rel="noopener noreferrer">Issue #${discussionIssueNum} ↗</a>` : ''}
          </div>
          <div id="threadCommentsList" class="comments-list">
            <div class="muted">${discussionIssueNum ? 'Загрузка комментариев...' : 'Обсуждение откроется после публикации Issue.'}</div>
          </div>
          ${discussionIssueNum
            ? (state.token
                ? `<form id="commentForm" class="form-stack">
                    <textarea id="commentTextarea" class="input textarea" rows="3" placeholder="Напишите комментарий или приложите уточнение..." required></textarea>
                    <div class="form-footer">
                      <button id="postCommentBtn" class="btn btn-primary btn-sm" type="submit">Отправить комментарий</button>
                    </div>
                  </form>`
                : `<div class="alert" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                    <span>👁 Гостевой режим (только чтение). Войдите через GitHub, чтобы комментировать и голосовать.</span>
                    <button class="btn btn-primary btn-xs" id="threadLoginBtn" type="button">Войти через GitHub</button>
                  </div>`)
            : ''}
        </div>

        <div class="panel-card">
          <h3 class="card-h3" style="margin-bottom:12px;">🕒 Неизменяемая история (${(fullCase.timeline || []).length})</h3>
          <div class="timeline">${timelineHtml || '<span class="muted">Нет событий.</span>'}</div>
        </div>
      </div>
    `;

    $('copyIdBtn')?.addEventListener('click', async () => {
      if (await copyTextReliable(fullCase.telegramId)) showToast(`ID ${fullCase.telegramId} скопирован`);
    });
    $('threadLoginBtn')?.addEventListener('click', () => openModal('authModal'));
    wrap.querySelectorAll('[data-lb-url]').forEach((img) => {
      img.addEventListener('click', () => {
        $('lightboxImg').src = img.getAttribute('data-lb-url');
        $('lightboxCaption').textContent = img.getAttribute('data-lb-name');
        $('lightboxOrigLink').href = img.getAttribute('data-lb-url');
        openModal('lightboxModal');
      });
    });

    if (isVoting) {
      const issueNum = fullCase.activeIssue.number;
      $('voteForBtn')?.addEventListener('click', () => castVote(issueNum, '+1'));
      $('voteAgainstBtn')?.addEventListener('click', () => castVote(issueNum, '-1'));
      wrap.querySelectorAll('[data-admin-cmd]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sendStaffDecision(issueNum, btn.getAttribute('data-admin-cmd'), $('adminReasonInput')?.value.trim() || '');
        });
      });
    }

    if (discussionIssueNum) {
      loadIssueComments(discussionIssueNum);
      $('commentForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!state.token) { openModal('authModal'); showToast('Войдите через GitHub, чтобы комментировать'); return; }
        const text = $('commentTextarea').value.trim();
        if (!text) return;
        const btn = $('postCommentBtn');
        btn.disabled = true;
        btn.textContent = 'Отправка...';
        try {
          await ghApi(`/repos/${state.repoFull}/issues/${discussionIssueNum}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ body: text }),
          });
          $('commentTextarea').value = '';
          showToast('Комментарий опубликован!');
          await loadIssueComments(discussionIssueNum);
        } catch (err) {
          showToast(`Ошибка: ${err.message}`);
        } finally {
          btn.disabled = false;
          btn.textContent = 'Отправить комментарий';
        }
      });
    }
  }

  async function loadIssueComments(issueNum) {
    const listEl = $('threadCommentsList');
    if (!listEl) return;
    try {
      const comments = await ghApi(`/repos/${state.repoFull}/issues/${issueNum}/comments?per_page=100`);
      if (!Array.isArray(comments) || !comments.length) {
        listEl.innerHTML = '<div class="muted">Комментариев пока нет — начните обсуждение первым.</div>';
        return;
      }
      listEl.innerHTML = comments
        .map((c) => {
          const login = c.user?.login || 'user';
          const roleDef = getAssignedRoleForLogin(login);
          const roleTag = roleDef ? renderRoleBadgeHtml(roleDef, true) : '<span class="badge badge-gray">Участник</span>';
          return `
            <div class="comment-item">
              <div class="comment-head">
                <div class="comment-user">
                  <img class="mini-avatar" src="${escapeHtml(c.user?.avatar_url || '')}" alt="" />
                  <span>@${escapeHtml(login)}</span>
                  ${roleTag}
                </div>
                <span class="muted" style="font-size:11.5px;">${formatDate(c.created_at)}</span>
              </div>
              <div class="comment-text">${escapeHtml(c.body || '')}</div>
            </div>
          `;
        })
        .join('');
    } catch {
      listEl.innerHTML = '<div class="muted">Не удалось загрузить комментарии из GitHub API.</div>';
    }
  }

  async function castVote(issueNumber, reactionContent) {
    if (!state.token) { openModal('authModal'); showToast('Войдите через GitHub, чтобы проголосовать'); return; }
    try {
      await ghApi(`/repos/${state.repoFull}/issues/${issueNumber}/reactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: reactionContent }),
      });
      showToast('Ваш голос учтён! Судья обновит счётчик через ~20 секунд.');
    } catch (err) {
      showToast(`Ошибка голосования: ${err.message}`);
    }
  }

  async function sendStaffDecision(issueNumber, command, note) {
    if (!state.token || !state.canDecideBans) { openModal('authModal'); return; }
    try {
      await ghApi(`/repos/${state.repoFull}/issues/${issueNumber}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: note ? `${command} ${note}` : command }),
      });
      showToast(`Команда ${command} отправлена! Вердикт применится через ~20 секунд.`);
    } catch (err) {
      showToast(`Ошибка: ${err.message}`);
    }
  }

  // ---------------------------------------------------------------------------
  // VIEW 3: Dedicated BEDOLAGA-DEV Page (#/bedolaga)
  // ---------------------------------------------------------------------------
  function renderBedolagaPage() {
    const grid = $('bedolagaCardsGrid');
    const pager = $('bedolagaPagination');
    const info = $('bedolagaSyncInfo');
    const syncedAt = state.index?.stats?.bedolagaSyncedAt;

    $('bedolagaSourceBadge').textContent = `${state.bedolagaSourceLabel} · ${state.bedolagaIds.length} ID`;
    info.textContent = syncedAt
      ? `Синхронизация: ${formatDate(syncedAt)} · Всего: ${state.bedolagaIds.length}`
      : `Подгружено записей: ${state.bedolagaIds.length}`;

    const q = state.bedolagaQuery.trim().toLowerCase();
    const filtered = q
      ? state.bedolagaIds.filter((id) => id.includes(q) || (state.bedolagaMap.get(id) || '').toLowerCase().includes(q))
      : state.bedolagaIds;

    if (!filtered.length) {
      grid.innerHTML = `<div class="empty-card">${state.bedolagaIds.length ? 'По вашему запросу ничего не найдено.' : 'Не удалось загрузить базу BEDOLAGA-DEV.'}</div>`;
      pager.classList.add('hidden');
      return;
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / BEDOLAGA_PAGE_SIZE));
    if (state.bedolagaPage > totalPages) state.bedolagaPage = totalPages;
    const start = (state.bedolagaPage - 1) * BEDOLAGA_PAGE_SIZE;
    const slice = filtered.slice(start, start + BEDOLAGA_PAGE_SIZE);
    const caseById = new Map((state.index.cases || []).map((c) => [String(c.telegramId), c]));

    grid.innerHTML = slice
      .map((id) => {
        const linked = caseById.get(String(id));
        const unbanned = linked && linked.status === 'UNBANNED';
        const reason = state.bedolagaMap.get(id) || 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST';
        return `
          <div class="bed-card" data-bed-id="${escapeHtml(id)}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <span class="bed-id">${escapeHtml(id)}</span>
              ${unbanned ? '<span class="badge badge-green">🟢 Разбанен</span>' : '<span class="badge badge-blue">📦 BEDOLAGA</span>'}
            </div>
            <div class="muted" style="font-size:12px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;" title="${escapeHtml(reason)}">
              ${escapeHtml(reason)}
            </div>
            <div style="font-size:12px;color:var(--accent);font-weight:700;margin-top:auto;">Открыть карточку →</div>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-bed-id]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-bed-id');
        navigateTo(caseById.has(String(id)) ? `/case/${id}` : `/bedolaga/${id}`);
      });
    });

    if (totalPages > 1) {
      pager.classList.remove('hidden');
      pager.innerHTML = `
        <button class="btn btn-secondary btn-sm" id="bedPrevBtn" ${state.bedolagaPage <= 1 ? 'disabled' : ''} type="button">← Назад</button>
        <span class="muted">Стр. ${state.bedolagaPage} из ${totalPages} (${filtered.length})</span>
        <button class="btn btn-secondary btn-sm" id="bedNextBtn" ${state.bedolagaPage >= totalPages ? 'disabled' : ''} type="button">Вперёд →</button>
      `;
      $('bedPrevBtn')?.addEventListener('click', () => { state.bedolagaPage -= 1; renderBedolagaPage(); });
      $('bedNextBtn')?.addEventListener('click', () => { state.bedolagaPage += 1; renderBedolagaPage(); });
    } else {
      pager.classList.add('hidden');
    }
  }

  // ---------------------------------------------------------------------------
  // VIEW 4: Create Topic / Appeal (#/create)
  // ---------------------------------------------------------------------------
  function updateTargetFolderPreview() {
    const type = $('formType').value;
    const cat = type === 'appeal' ? 'appeals' : $('formCategory').value;
    const tgId = $('formTgId').value.replace(/\D/g, '') || '<TelegramID>';
    const user = sanitizeUsername($('formUsername').value);
    $('targetFolderPreview').textContent = `evidence/${cat}/${user ? `${tgId}_${user}` : tgId}/`;
  }

  function setupCreatePage(mode, prefillId = '', prefillUser = '') {
    syncAuthGateAndGuards();
    const isAppeal = mode === 'appeal';
    $('formType').value = isAppeal ? 'appeal' : 'report';
    $('modeReportBtn').classList.toggle('active', !isAppeal);
    $('modeAppealBtn').classList.toggle('active', isAppeal);
    $('createTitle').textContent = isAppeal ? 'Создать тему: апелляция на разбан' : 'Создать тему: жалоба на нарушителя';
    $('reasonLabel').textContent = isAppeal ? 'Объяснение и контрдоказательства *' : 'Подробное описание нарушения *';
    $('categoryFieldWrap').classList.toggle('hidden', isAppeal);

    if (prefillId) $('formTgId').value = prefillId;
    if (prefillUser) $('formUsername').value = `@${prefillUser.replace(/^@+/, '')}`;
    $('createFormNotice').classList.add('hidden');
    updateTargetFolderPreview();
  }

  function addFilesToQueue(fileList) {
    for (const file of Array.from(fileList || [])) {
      if (file.size > 10 * 1024 * 1024) { showToast(`Файл ${file.name} больше 10 МБ`); continue; }
      const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
      state.attachedFiles.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl,
      });
    }
    renderAttachedFiles();
  }

  function renderAttachedFiles() {
    const list = $('attachedFilesList');
    if (!state.attachedFiles.length) { list.innerHTML = ''; return; }
    list.innerHTML = state.attachedFiles
      .map((item) => `
        <div class="attached-item">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            ${item.previewUrl ? `<img class="attached-thumb" src="${item.previewUrl}" alt="" />` : '<span>📄</span>'}
            <div style="min-width:0;">
              <div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(item.file.name)}</div>
              <div class="muted" style="font-size:11px;">${formatBytes(item.file.size)}</div>
            </div>
          </div>
          <button class="icon-btn icon-btn-sm" data-remove-file="${item.id}" type="button" title="Убрать">✕</button>
        </div>
      `)
      .join('');
    list.querySelectorAll('[data-remove-file]').forEach((b) => {
      b.addEventListener('click', () => {
        state.attachedFiles = state.attachedFiles.filter((f) => f.id !== b.getAttribute('data-remove-file'));
        renderAttachedFiles();
      });
    });
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => { const s = String(r.result || ''); const i = s.indexOf(','); resolve(i >= 0 ? s.slice(i + 1) : s); };
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }

  async function uploadFilesDirectlyToGitHub(category, tgId, username) {
    if (!state.attachedFiles.length) return { urls: [], repoPaths: [] };
    if (!state.token) throw new Error('Войдите через GitHub для загрузки файлов в репозиторий.');

    const folderRel = buildFolderPath(category, tgId, username);
    const workerUrl = (state.config?.oauthWorkerUrl || '').replace(/\/$/, '');
    const uploadedUrls = [];
    const repoPaths = [];

    for (let i = 0; i < state.attachedFiles.length; i += 1) {
      const { file } = state.attachedFiles[i];
      const base64 = await fileToBase64(file);
      const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
      const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 72) || `proof_${i + 1}.png`;
      const targetPath = `${folderRel}/${stamp}_${i + 1}_${safeName}`;

      if (state.canPushDirectly) {
        await ghApi(`/repos/${state.repoFull}/contents/${targetPath}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: `evidence(${category}): upload ${safeName} for ${tgId}`, content: base64, branch: 'main' }),
        });
        uploadedUrls.push(`https://raw.githubusercontent.com/${state.repoFull}/main/${targetPath}`);
        repoPaths.push(targetPath);
        continue;
      }

      if (workerUrl) {
        try {
          const wRes = await fetch(`${workerUrl}/upload-evidence`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}` },
            body: JSON.stringify({ telegramId: tgId, username, category, fileName: safeName, contentBase64: base64 }),
          });
          if (wRes.ok) {
            const wData = await wRes.json();
            if (wData.rawUrl) {
              uploadedUrls.push(wData.rawUrl);
              if (wData.path) repoPaths.push(wData.path);
              continue;
            }
          }
        } catch {}
      }

      const fork = await ghApi(`/repos/${state.repoFull}/forks`, { method: 'POST' });
      const forkFull = fork.full_name;
      const defaultBranch = fork.default_branch || 'main';
      for (let attempt = 0; attempt < 4; attempt += 1) {
        try {
          await ghApi(`/repos/${forkFull}/contents/${targetPath}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: `evidence(${category}): stage ${safeName}`, content: base64, branch: defaultBranch }),
          });
          uploadedUrls.push(`https://raw.githubusercontent.com/${forkFull}/${defaultBranch}/${targetPath}`);
          break;
        } catch (e) {
          if (attempt === 3) throw e;
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    }
    return { urls: uploadedUrls, repoPaths };
  }

  async function handleCreateTopicSubmit(ev) {
    ev.preventDefault();
    if (!state.token || !state.user) {
      openModal('authModal');
      showToast('Создавать жалобы и апелляции могут только авторизованные пользователи');
      return;
    }
    const type = $('formType').value;
    const tgId = $('formTgId').value.replace(/\D/g, '');
    const username = sanitizeUsername($('formUsername').value);
    const category = type === 'appeal' ? 'appeals' : $('formCategory').value;
    const reason = $('formReason').value.trim();
    const extraLinks = $('formEvidenceLinks').value.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^https?:\/\//i.test(l));

    const notice = $('createFormNotice');
    if (!/^\d{5,15}$/.test(tgId)) {
      notice.textContent = 'Укажите корректный числовой Telegram ID (от 5 до 15 цифр).';
      notice.className = 'alert alert-err';
      return;
    }
    if (!state.attachedFiles.length && !extraLinks.length) {
      notice.textContent = 'Прикрепите хотя бы один файл доказательства (скриншот/лог) или укажите ссылку.';
      notice.className = 'alert alert-err';
      return;
    }

    const btn = $('submitTopicBtn');
    btn.disabled = true;

    try {
      let uploaded = { urls: [], repoPaths: [] };
      if (state.attachedFiles.length) {
        if (!state.token) { openModal('authModal'); throw new Error('Войдите через GitHub, чтобы загрузить файлы в папку репозитория.'); }
        btn.textContent = `Загрузка файлов (${state.attachedFiles.length})...`;
        uploaded = await uploadFilesDirectlyToGitHub(category, tgId, username);
      }

      const allEvidence = [...uploaded.urls, ...extraLinks];
      const folderRel = buildFolderPath(category, tgId, username);
      const payload = { type, telegramId: tgId, username, category, evidenceFolder: folderRel, reason, evidence: allEvidence, repoFiles: uploaded.repoPaths };
      const title = type === 'appeal'
        ? `[APPEAL] Разблокировка Telegram ID ${tgId}`
        : `[REPORT] Блокировка Telegram ID ${tgId}${username ? ` (@${username})` : ''}`;

      const issueBody = [
        `### ${type === 'appeal' ? '🟣 Апелляция на разблокировку' : '🔴 Заявка на блокировку'}`,
        '',
        `- **Telegram ID:** \`${tgId}\``,
        username ? `- **Username:** @${username}` : null,
        `- **Категория:** ${getCategoryInfo(category).label}`,
        `- **Папка доказательств:** \`${folderRel}/\``,
        '',
        '### Описание',
        reason,
        '',
        '### Доказательства',
        ...allEvidence.map((u) => (isImageProof(u) ? `![evidence](${u})` : `- ${u}`)),
        '',
        `<!-- DM_BLACKLIST_DATA ${JSON.stringify(payload)} -->`,
      ].filter((x) => x !== null).join('\n');



      btn.textContent = 'Публикация темы...';
      const created = await ghApi(`/repos/${state.repoFull}/issues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, body: issueBody, labels: [type] }),
      });

      state.attachedFiles = [];
      renderAttachedFiles();
      $('formReason').value = '';
      $('formEvidenceLinks').value = '';
      showToast(`Тема #${created.number} опубликована! Появится в ленте через ~20 сек.`);
      navigateTo('/feed');
    } catch (err) {
      notice.textContent = `Ошибка: ${err.message}`;
      notice.className = 'alert alert-err';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Опубликовать тему на форуме';
    }
  }

  // ---------------------------------------------------------------------------
  // VIEW 6: Extension Page (#/extension)
  // ---------------------------------------------------------------------------
  function renderExtensionPage() {
    const v = state.extVersion || {};
    if (v.version) $('extLatestBadge').textContent = `Актуальная версия v${v.version}`;
    if (v.downloadUrl) $('extDownloadLink').href = v.downloadUrl;
    const notes = Array.isArray(v.changelog) && v.changelog.length
      ? v.changelog
      : ['Автоматическое OTA-обновление базы и проверка версий', 'Отображение причин бана из BEDOLAGA-DEV'];
    $('extChangelogList').innerHTML = notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('');
  }

  // ---------------------------------------------------------------------------
  // VIEW 7: Public Rules & Dynamic Role Roster (#/rules)
  // ---------------------------------------------------------------------------
  function renderPublicRulesRoster() {
    const wrap = $('publicRolesRoster');
    if (!wrap) return;
    const defs = state.roles.roleDefinitions || [];
    const assignments = state.roles.assignments || {};

    wrap.innerHTML = defs
      .map((def) => {
        const members = Object.entries(assignments)
          .filter(([, rId]) => rId === def.id)
          .map(([u]) => u);
        const perms = [
          `+${def.voteWeight} к голосу`,
          def.canDecideBans ? 'решения по банам/разбанам' : null,
          def.canManageRoles ? 'управление ролями' : null,
        ].filter(Boolean).join(' · ');

        return `
          <div class="panel-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
              ${renderRoleBadgeHtml(def, true)}
              <span class="muted" style="font-size:12px;">${escapeHtml(perms)}</span>
            </div>
            <div class="members-list">
              ${members.length
                ? members.map((u) => `
                    <div class="member-row">
                      <div class="member-left">
                        <img class="member-ava" src="https://github.com/${encodeURIComponent(u)}.png?size=64" alt="" />
                        <a class="link" style="color:#fff;font-weight:700;" href="https://github.com/${encodeURIComponent(u)}" target="_blank" rel="noopener noreferrer">@${escapeHtml(u)}</a>
                      </div>
                      <span class="muted" style="font-size:12px;">+${def.voteWeight} голоса</span>
                    </div>
                  `).join('')
                : '<div class="muted">Пока нет участников с этой ролью.</div>'}
            </div>
          </div>
        `;
      })
      .join('');
  }

  // ---------------------------------------------------------------------------
  // VIEW 8: Admin-Only Dynamic Role Constructor & Assignments (#/roles)
  // ---------------------------------------------------------------------------
  function saveRolesObjectToGitHub(nextRolesObj, commitMsg) {
    // Keep legacy arrays in sync for full backwards compatibility
    const admins = [];
    const moderators = [];
    const trusted = [];
    const defMap = new Map(nextRolesObj.roleDefinitions.map((d) => [d.id, d]));

    for (const [u, rId] of Object.entries(nextRolesObj.assignments || {})) {
      const def = defMap.get(rId);
      if (!def) continue;
      if (def.canManageRoles) { admins.push(u); trusted.push(u); }
      else if (def.canDecideBans) { moderators.push(u); trusted.push(u); }
      else if (def.voteWeight > 1) { trusted.push(u); }
    }

    const payload = {
      owner: nextRolesObj.owner || 'DonMatteoVPN',
      roleDefinitions: nextRolesObj.roleDefinitions,
      assignments: nextRolesObj.assignments,
      admins: Array.from(new Set(admins)),
      moderators: Array.from(new Set(moderators)),
      trusted: Array.from(new Set(trusted)),
    };

    return ghApi(`/repos/${state.repoFull}/contents/data/roles.json`).then((fileData) =>
      ghApi(`/repos/${state.repoFull}/contents/data/roles.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: commitMsg,
          content: encodeUtf8Base64(JSON.stringify(payload, null, 2) + '\n'),
          sha: fileData.sha,
          branch: 'main',
        }),
      }).then(() => {
        state.roles = normalizeRolesData(payload);
        renderPublicRulesRoster();
        renderAdminRolesPage();
      })
    );
  }

  function renderAdminRolesPage() {
    const denied = $('rolesDeniedCard');
    const content = $('rolesAdminContent');
    if (!denied || !content) return;

    if (!state.canManageRoles) {
      denied.classList.remove('hidden');
      content.classList.add('hidden');
      return;
    }

    denied.classList.add('hidden');
    content.classList.remove('hidden');

    const defs = state.roles.roleDefinitions || [];
    const assignments = state.roles.assignments || {};
    const ownerLower = String(state.roles.owner || 'DonMatteoVPN').toLowerCase();

    // Populate dynamic role selector dropdown
    const sel = $('roleLevelSelect');
    if (sel) {
      sel.innerHTML = defs
        .map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.icon)} ${escapeHtml(d.name)} (+${d.voteWeight} к голосу${d.canDecideBans ? ', баны/разбаны' : ''}${d.canManageRoles ? ', роли' : ''})</option>`)
        .join('');
    }

    // Panel A: User Assignments grouped by Role
    $('roleAssignmentsGroups').innerHTML = defs
      .map((def) => {
        const users = Object.entries(assignments)
          .filter(([, rId]) => rId === def.id)
          .map(([u]) => u);
        return `
          <div class="panel-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
              ${renderRoleBadgeHtml(def, true)}
              <span class="muted" style="font-size:12px;">Участников: ${users.length}</span>
            </div>
            <div class="members-list">
              ${users.length
                ? users.map((u) => {
                    const isOwner = u.toLowerCase() === ownerLower;
                    return `
                      <div class="member-row">
                        <div class="member-left">
                          <img class="member-ava" src="https://github.com/${encodeURIComponent(u)}.png?size=64" alt="" />
                          <div>
                            <a class="link" style="color:#fff;font-weight:700;" href="https://github.com/${encodeURIComponent(u)}" target="_blank" rel="noopener noreferrer">@${escapeHtml(u)}</a>
                            <div class="muted" style="font-size:11px;">${isOwner ? 'Владелец экосистемы' : `+${def.voteWeight} к голосу`}</div>
                          </div>
                        </div>
                        ${isOwner
                          ? '<span class="badge badge-red">Владелец</span>'
                          : `<button class="btn btn-danger btn-xs" data-unassign-user="${escapeHtml(u)}" type="button">Снять роль</button>`}
                      </div>
                    `;
                  }).join('')
                : '<div class="muted">Нет пользователей с этой ролью.</div>'}
            </div>
          </div>
        `;
      })
      .join('');

    $('roleAssignmentsGroups').querySelectorAll('[data-unassign-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = btn.getAttribute('data-unassign-user');
        const nextAssignments = { ...state.roles.assignments };
        delete nextAssignments[target];
        try {
          await saveRolesObjectToGitHub(
            { ...state.roles, assignments: nextAssignments },
            `chore(roles): remove role from @${target} by @${state.user.login}`
          );
          showToast(`Роль снята с @${target}`);
        } catch (err) {
          showToast(`Ошибка: ${err.message}`);
        }
      });
    });

    // Panel B: Existing Role Definitions (Edit +N voteWeight / Permissions / Delete Custom Roles)
    $('roleDefsList').innerHTML = defs
      .map((def) => `
        <div class="member-row">
          <div class="member-left" style="flex-wrap:wrap;">
            ${renderRoleBadgeHtml(def, true)}
            <span class="muted" style="font-size:12px;">
              ${def.canDecideBans ? '✅ Баны/разбаны' : '— Без вето'} ·
              ${def.canManageRoles ? '👑 Управляет ролями' : '🔒 Без доступа к ролям'}
            </span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-xs" data-edit-role="${escapeHtml(def.id)}" type="button">✏️ Изменить (+ голоса)</button>
            ${!def.system
              ? `<button class="btn btn-danger btn-xs" data-delete-role="${escapeHtml(def.id)}" type="button">Удалить</button>`
              : ''}
          </div>
        </div>
      `)
      .join('');

    $('roleDefsList').querySelectorAll('[data-edit-role]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const def = getRoleDefById(btn.getAttribute('data-edit-role'));
        if (!def) return;
        $('editRoleId').value = def.id;
        $('builderFormTitle').textContent = `Редактирование роли: ${def.name}`;
        $('newRoleName').value = def.name;
        $('newRoleIcon').value = def.icon || '🏷';
        $('newRoleWeight').value = def.voteWeight;
        $('newRoleColor').value = def.color || '#38bdf8';
        $('newRoleCanDecide').checked = Boolean(def.canDecideBans);
        $('newRoleCanManage').checked = Boolean(def.canManageRoles);
        $('newRoleCanManage').disabled = def.id === 'admin';
        $('saveRoleDefBtn').textContent = 'Сохранить изменения';
        $('cancelEditRoleBtn').classList.remove('hidden');
        $('rolesBuilderPanel').scrollIntoView({ behavior: 'smooth' });
      });
    });

    $('roleDefsList').querySelectorAll('[data-delete-role]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const rId = btn.getAttribute('data-delete-role');
        const nextDefs = state.roles.roleDefinitions.filter((d) => d.id !== rId);
        const nextAssign = {};
        for (const [u, assignedId] of Object.entries(state.roles.assignments)) {
          if (assignedId !== rId) nextAssign[u] = assignedId;
        }
        try {
          await saveRolesObjectToGitHub(
            { ...state.roles, roleDefinitions: nextDefs, assignments: nextAssign },
            `chore(roles): delete custom role ${rId} by @${state.user.login}`
          );
          showToast('Пользовательская роль удалена');
        } catch (err) {
          showToast(`Ошибка: ${err.message}`);
        }
      });
    });
  }

  function resetRoleBuilderForm() {
    $('editRoleId').value = '';
    $('builderFormTitle').textContent = 'Создать новую роль';
    $('newRoleName').value = '';
    $('newRoleIcon').value = '⚡';
    $('newRoleWeight').value = '2';
    $('newRoleColor').value = '#38bdf8';
    $('newRoleCanDecide').checked = false;
    $('newRoleCanManage').checked = false;
    $('newRoleCanManage').disabled = false;
    $('saveRoleDefBtn').textContent = '+ Сохранить роль';
    $('cancelEditRoleBtn').classList.add('hidden');
  }

  // ---------------------------------------------------------------------------
  // Search Results Renderer (Shared by Desktop Topbar & Mobile Search Drawer)
  // ---------------------------------------------------------------------------
  function buildSearchHitsHtml(queryRaw) {
    const q = queryRaw.trim().toLowerCase().replace(/^@/, '');
    if (!q) return '';

    const caseHits = (state.index.cases || [])
      .filter((c) => [c.telegramId, ...(c.usernames || []), c.summary].join(' ').toLowerCase().includes(q))
      .slice(0, 5);
    const bedHits = state.bedolagaIds
      .filter((id) => id.includes(q) || (state.bedolagaMap.get(id) || '').toLowerCase().includes(q))
      .slice(0, 5);

    if (!caseHits.length && !bedHits.length) {
      const isId = /^\d{5,15}$/.test(q);
      return `
        <a class="search-hit" href="#/create?${isId ? `id=${encodeURIComponent(q)}` : `user=${encodeURIComponent(q)}`}">
          <span>Ничего не найдено по «${escapeHtml(q)}» — <strong>создать тему?</strong></span>
          <span class="badge badge-green">Чисто</span>
        </a>
      `;
    }

    return [
      ...caseHits.map((c) => {
        const meta = STATUS_META[c.status] || STATUS_META.PENDING;
        return `
          <a class="search-hit" href="#/case/${escapeHtml(c.telegramId)}">
            <span><strong>ID ${escapeHtml(c.telegramId)}</strong> ${(c.usernames || []).length ? `@${escapeHtml(c.usernames[0])}` : ''}</span>
            <span class="badge ${meta.badge}">${meta.icon} ${meta.label}</span>
          </a>
        `;
      }),
      ...bedHits
        .filter((id) => !caseHits.some((c) => String(c.telegramId) === String(id)))
        .map((id) => `
          <a class="search-hit" href="#/bedolaga/${escapeHtml(id)}">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><strong>ID ${escapeHtml(id)}</strong> · ${escapeHtml((state.bedolagaMap.get(id) || '').slice(0, 52))}</span>
            <span class="badge badge-blue">📦 BEDOLAGA</span>
          </a>
        `),
    ].join('');
  }

  function runQuickCheck() {
    const raw = $('quickCheckInput').value.trim().replace(/^@/, '');
    const out = $('quickCheckResult');
    if (!raw) { out.classList.add('hidden'); return; }

    const lower = raw.toLowerCase();
    const found = (state.index.cases || []).find(
      (c) => String(c.telegramId) === raw || (c.usernames || []).some((u) => u.toLowerCase() === lower)
    );
    const inBedolaga = state.bedolagaMap.has(raw);

    out.classList.remove('hidden');
    if (found) {
      const meta = STATUS_META[found.status] || STATUS_META.PENDING;
      out.innerHTML = `
        <span class="badge ${meta.badge}" style="margin-bottom:6px;">${meta.icon} ${meta.label}</span>
        <div style="font-weight:800;margin-bottom:4px;">ID: ${escapeHtml(found.telegramId)}</div>
        <a href="#/case/${escapeHtml(found.telegramId)}" class="btn btn-primary btn-sm btn-full">Открыть тему →</a>
      `;
    } else if (inBedolaga) {
      const reason = state.bedolagaMap.get(raw) || 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST';
      out.innerHTML = `
        <span class="badge badge-blue" style="margin-bottom:6px;">📦 Бан из BEDOLAGA-DEV</span>
        <div style="font-weight:800;margin-bottom:3px;">ID: ${escapeHtml(raw)}</div>
        <div class="muted" style="font-size:11.5px;margin-bottom:7px;">${escapeHtml(reason)}</div>
        <a href="#/bedolaga/${escapeHtml(raw)}" class="btn btn-primary btn-sm btn-full">Открыть карточку →</a>
      `;
    } else {
      const isId = /^\d{5,15}$/.test(raw);
      out.innerHTML = `
        <span class="badge badge-green" style="margin-bottom:6px;">✅ Чисто</span>
        <div class="muted" style="margin-bottom:6px;">«${escapeHtml(raw)}» не найден в чёрном списке.</div>
        <a href="#/create?${isId ? `id=${encodeURIComponent(raw)}` : `user=${encodeURIComponent(raw)}`}" class="btn btn-secondary btn-sm btn-full">+ Подать жалобу</a>
      `;
    }
  }

  function openModal(id) { $(id)?.classList.remove('hidden'); }
  function closeModal(id) { $(id)?.classList.add('hidden'); }

  // ---------------------------------------------------------------------------
  // Event Bindings (Every Single Button Verified!)
  // ---------------------------------------------------------------------------
  function bindEvents() {
    window.addEventListener('hashchange', handleRoute);

    // Working Menu Toggle (PC collapse + Mobile slide-over)
    $('menuToggleBtn').addEventListener('click', toggleMenu);
    $('bottomMenuBtn').addEventListener('click', toggleMenu);
    $('closeSidebarBtn').addEventListener('click', closeMobileDrawer);
    $('sidebarBackdrop').addEventListener('click', closeMobileDrawer);
    $('threadBackBtn').addEventListener('click', () => navigateTo(state.lastFeedRoute || '#/feed'));

    // Mobile Search Panel
    $('mobileSearchBtn').addEventListener('click', () => {
      $('mobileSearchPanel').classList.toggle('hidden');
      if (!$('mobileSearchPanel').classList.contains('hidden')) $('mobileSearchInput').focus();
    });
    $('mobileSearchClose').addEventListener('click', () => {
      $('mobileSearchPanel').classList.add('hidden');
      $('mobileSearchResults').classList.add('hidden');
    });
    $('mobileSearchInput').addEventListener('input', (e) => {
      const html = buildSearchHitsHtml(e.target.value);
      const box = $('mobileSearchResults');
      box.innerHTML = html;
      box.classList.toggle('hidden', !html);
    });
    $('mobileSearchResults').addEventListener('click', () => {
      $('mobileSearchPanel').classList.add('hidden');
      $('mobileSearchResults').classList.add('hidden');
    });

    // Modals & Keyboard shortcut '/' for Search
    document.querySelectorAll('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', () => closeModal(el.getAttribute('data-close-modal')));
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        ['lightboxModal', 'authModal'].forEach(closeModal);
        $('globalSearchDropdown').classList.add('hidden');
        closeMobileDrawer();
      } else if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        $('globalSearchInput')?.focus();
      }
    });

    // Desktop Live Search
    $('globalSearchInput').addEventListener('input', (e) => {
      state.feedSearch = e.target.value;
      const html = buildSearchHitsHtml(e.target.value);
      const dd = $('globalSearchDropdown');
      dd.innerHTML = html;
      dd.classList.toggle('hidden', !html);
      if (!$('view-feed').classList.contains('hidden')) renderFeed();
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.topbar-search')) $('globalSearchDropdown').classList.add('hidden');
    });
    $('globalSearchDropdown').addEventListener('click', () => $('globalSearchDropdown').classList.add('hidden'));

    // Auth & Entry Gateway
    $('authLoginBtn').addEventListener('click', () => openModal('authModal'));
    $('createGuardLoginBtn')?.addEventListener('click', () => openModal('authModal'));
    $('authLogoutBtn').addEventListener('click', () => {
      localStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(GUEST_KEY);
      hydrateAuth(null);
      showToast('Вы вышли из аккаунта GitHub');
    });

    $('gateOauthBtn')?.addEventListener('click', () => {
      const worker = (state.config?.oauthWorkerUrl || '').replace(/\/$/, '');
      if (!worker) { $('gatePatBox')?.classList.remove('hidden'); showToast('Войдите по GitHub Token (PAT)'); return; }
      window.location.href = `${worker}/login`;
    });
    $('gateGuestBtn')?.addEventListener('click', () => {
      sessionStorage.setItem(GUEST_KEY, '1');
      syncAuthGateAndGuards();
      showToast('Вы вошли в гостевом режиме (только просмотр и чтение)');
    });
    $('gatePatToggleBtn')?.addEventListener('click', () => {
      $('gatePatBox')?.classList.toggle('hidden');
    });
    $('gatePatLoginBtn')?.addEventListener('click', async () => {
      const pat = $('gatePatInput').value.trim();
      const errBox = $('gatePatError');
      if (!pat) { errBox.textContent = 'Введите GitHub Personal Access Token.'; errBox.classList.remove('hidden'); return; }
      errBox.classList.add('hidden');
      try {
        state.token = pat;
        await ghApi('/user');
        localStorage.setItem(TOKEN_KEY, pat);
        sessionStorage.removeItem(GUEST_KEY);
        await hydrateAuth(pat);
        showToast(`Добро пожаловать, @${state.user.login}!`);
      } catch (err) {
        state.token = null;
        errBox.textContent = `Неверный токен: ${err.message}`;
        errBox.classList.remove('hidden');
      }
    });
    $('oauthStartBtn').addEventListener('click', () => {
      const worker = (state.config?.oauthWorkerUrl || '').replace(/\/$/, '');
      if (!worker) { $('oauthMissingHint').classList.remove('hidden'); showToast('Укажите URL Worker в data/config.json'); return; }
      window.location.href = `${worker}/login`;
    });
    $('patLoginBtn').addEventListener('click', async () => {
      const pat = $('patInput').value.trim();
      const errBox = $('authError');
      if (!pat) { errBox.textContent = 'Введите GitHub Personal Access Token.'; errBox.classList.remove('hidden'); return; }
      errBox.classList.add('hidden');
      try {
        state.token = pat;
        await ghApi('/user');
        localStorage.setItem(TOKEN_KEY, pat);
        sessionStorage.removeItem(GUEST_KEY);
        await hydrateAuth(pat);
        closeModal('authModal');
        showToast(`Добро пожаловать, @${state.user.login}!`);
      } catch (err) {
        state.token = null;
        errBox.textContent = `Неверный токен: ${err.message}`;
        errBox.classList.remove('hidden');
      }
    });

    // Feed Controls
    document.querySelectorAll('.sort-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.sort-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        state.feedSort = tab.getAttribute('data-sort');
        renderFeed();
      });
    });
    $('clearFilterBtn').addEventListener('click', () => {
      state.feedSearch = '';
      $('globalSearchInput').value = '';
      navigateTo('/feed');
    });
    $('refreshFeedBtn').addEventListener('click', async () => {
      await loadAllData();
      renderFeed();
      showToast('Лента форума и база обновлены');
    });

    // Quick Check & BEDOLAGA Search
    $('quickCheckBtn').addEventListener('click', runQuickCheck);
    $('quickCheckInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') runQuickCheck(); });
    $('bedolagaSearchInput').addEventListener('input', (e) => {
      state.bedolagaQuery = e.target.value;
      state.bedolagaPage = 1;
      renderBedolagaPage();
    });

    // Create Topic & Dropzone
    $('modeReportBtn').addEventListener('click', () => setupCreatePage('report'));
    $('modeAppealBtn').addEventListener('click', () => setupCreatePage('appeal'));
    $('formTgId').addEventListener('input', updateTargetFolderPreview);
    $('formUsername').addEventListener('input', updateTargetFolderPreview);
    $('formCategory').addEventListener('change', updateTargetFolderPreview);
    $('createTopicForm').addEventListener('submit', handleCreateTopicSubmit);

    const dropZone = $('dropZone');
    const fileInput = $('evidenceFileInput');
    $('selectFilesBtn').addEventListener('click', (e) => { e.stopPropagation(); fileInput.click(); });
    dropZone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => { addFilesToQueue(e.target.files); fileInput.value = ''; });
    dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('dragover'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
    dropZone.addEventListener('drop', (e) => { e.preventDefault(); dropZone.classList.remove('dragover'); addFilesToQueue(e.dataTransfer?.files); });
    document.addEventListener('paste', (e) => {
      if ($('view-create')?.classList.contains('hidden')) return;
      const pasted = [];
      for (const item of (e.clipboardData?.items || [])) {
        if (item.kind === 'file') { const f = item.getAsFile(); if (f) pasted.push(f); }
      }
      if (pasted.length) { addFilesToQueue(pasted); showToast(`Добавлено файлов из буфера: ${pasted.length}`); }
    });

    // Copy buttons
    document.querySelectorAll('.copy-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = $(btn.getAttribute('data-copy'));
        if (!target) return;
        if (await copyTextReliable(target.textContent)) {
          const prev = btn.textContent;
          btn.textContent = '✓ Скопировано';
          showToast('Скопировано в буфер обмена');
          setTimeout(() => { btn.textContent = prev; }, 1600);
        }
      });
    });

    // Admin Role Manager Tabs (Assign vs Constructor)
    $('rolesTabAssign')?.addEventListener('click', () => {
      $('rolesTabAssign').classList.add('active');
      $('rolesTabBuilder').classList.remove('active');
      $('rolesAssignPanel').classList.remove('hidden');
      $('rolesBuilderPanel').classList.add('hidden');
    });
    $('rolesTabBuilder')?.addEventListener('click', () => {
      $('rolesTabBuilder').classList.add('active');
      $('rolesTabAssign').classList.remove('active');
      $('rolesBuilderPanel').classList.remove('hidden');
      $('rolesAssignPanel').classList.add('hidden');
    });

    document.querySelectorAll('.preset-dot').forEach((dot) => {
      dot.addEventListener('click', () => {
        $('newRoleColor').value = dot.getAttribute('data-color');
      });
    });

    $('cancelEditRoleBtn')?.addEventListener('click', resetRoleBuilderForm);

    // Check GitHub account & Assign Role
    $('checkGhUserBtn')?.addEventListener('click', async () => {
      const login = $('roleUsernameInput').value.replace(/^@+/, '').trim();
      const preview = $('roleUserPreview');
      if (!login) return;
      try {
        const u = await ghApi(`/users/${encodeURIComponent(login)}`);
        const days = Math.floor((Date.now() - Date.parse(u.created_at)) / 86400000);
        preview.classList.remove('hidden');
        preview.innerHTML = `
          <img class="member-ava" src="${escapeHtml(u.avatar_url)}" alt="" />
          <div>
            <strong>@${escapeHtml(u.login)}</strong>
            <div class="muted" style="font-size:12px;">Создан: ${formatDate(u.created_at)} (${days} дн.)</div>
          </div>
        `;
      } catch (err) {
        preview.classList.remove('hidden');
        preview.innerHTML = `<span style="color:#fca5a5;">Не найден: ${escapeHtml(err.message)}</span>`;
      }
    });

    $('grantRoleForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.token || !state.canManageRoles) { showToast('Недостаточно прав'); return; }
      const rawLogin = $('roleUsernameInput').value.replace(/^@+/, '').trim();
      const roleId = $('roleLevelSelect').value;
      if (!rawLogin || !roleId) return;

      const btn = $('grantRoleBtn');
      btn.disabled = true;
      btn.textContent = 'Сохранение...';
      try {
        const ghUser = await ghApi(`/users/${encodeURIComponent(rawLogin)}`);
        const canonical = ghUser.login;
        const nextAssignments = { ...state.roles.assignments };
        // Remove any old casing entry
        for (const k of Object.keys(nextAssignments)) {
          if (k.toLowerCase() === canonical.toLowerCase()) delete nextAssignments[k];
        }
        nextAssignments[canonical] = roleId;
        await saveRolesObjectToGitHub(
          { ...state.roles, assignments: nextAssignments },
          `chore(roles): assign role ${roleId} to @${canonical} by @${state.user.login}`
        );
        $('roleUsernameInput').value = '';
        $('roleUserPreview').classList.add('hidden');
        showToast(`Роль выдана пользователю @${canonical}!`);
      } catch (err) {
        showToast(`Ошибка: ${err.message}`);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Выдать роль';
      }
    });

    // Create / Edit Custom Role + Vote Weight
    $('createRoleDefForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.token || !state.canManageRoles) { showToast('Недостаточно прав'); return; }

      const editId = $('editRoleId').value.trim();
      const name = $('newRoleName').value.trim();
      const icon = ($('newRoleIcon').value.trim() || '🏷').slice(0, 4);
      const voteWeight = Math.max(0, Math.min(50, parseInt($('newRoleWeight').value, 10) || 0));
      const color = $('newRoleColor').value || '#38bdf8';
      const canDecideBans = $('newRoleCanDecide').checked;
      const canManageRoles = editId === 'admin' ? true : $('newRoleCanManage').checked;

      if (!name) return;

      const btn = $('saveRoleDefBtn');
      btn.disabled = true;
      btn.textContent = 'Сохранение...';
      try {
        const nextDefs = state.roles.roleDefinitions.map((d) => ({ ...d }));
        if (editId) {
          const idx = nextDefs.findIndex((d) => d.id === editId);
          if (idx >= 0) {
            nextDefs[idx] = { ...nextDefs[idx], name, icon, voteWeight, color, canDecideBans, canManageRoles };
          }
        } else {
          const slugBase = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `role-${Date.now().toString(36)}`;
          const newId = nextDefs.some((d) => d.id === slugBase) ? `${slugBase}-${Date.now().toString(36).slice(-3)}` : slugBase;
          nextDefs.push({ id: newId, name, icon, color, voteWeight, canDecideBans, canManageRoles, system: false });
        }

        await saveRolesObjectToGitHub(
          { ...state.roles, roleDefinitions: nextDefs },
          `chore(roles): ${editId ? 'update' : 'create'} role "${name}" (+${voteWeight}) by @${state.user.login}`
        );
        resetRoleBuilderForm();
        showToast(`Роль «${name}» (+${voteWeight} к голосу) сохранена в data/roles.json!`);
      } catch (err) {
        showToast(`Ошибка: ${err.message}`);
      } finally {
        btn.disabled = false;
        btn.textContent = '+ Сохранить роль';
      }
    });
  }

  (async function boot() {
    restoreSidebarPref();
    bindEvents();
    const initialToken = captureOAuthHashToken();
    await loadAllData();
    await hydrateAuth(initialToken);
    await handleRoute();
  })();
})();
