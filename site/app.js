/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Public Community Forum Engine v3.1.0
 *  Routes: #/feed | #/case/<id> | #/bedolaga | #/bedolaga/<id>
 *          #/create | #/integrate | #/extension | #/rules | #/roles (admin only)
 * ============================================================================
 */
(function initDonMatteoForum() {
  'use strict';

  const FALLBACK_REPO = 'DonMatteoVPN/DonMatteo-VPN-Blacklist';
  const TOKEN_KEY = 'dm_vpn_blacklist_gh_token_v3';
  const BEDOLAGA_PAGE_SIZE = 24;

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
      categories: [
        { id: 'sharing', icon: '🔑', label: 'Шаринг подписок / слив ключей' },
        { id: 'reselling', icon: '💸', label: 'Незаконная перепродажа' },
        { id: 'fraud', icon: '🚨', label: 'Фрод / Чарджбэк / Мошенничество' },
        { id: 'scanning', icon: '🛡', label: 'Сканирование нод / Абуз / DDoS' },
        { id: 'spam', icon: '📢', label: 'Спам / Вредительство в боте' },
        { id: 'other', icon: '📎', label: 'Другое нарушение' },
      ],
    },
    roles: { owner: 'DonMatteoVPN', admins: ['DonMatteoVPN'], moderators: [], trusted: ['DonMatteoVPN'] },
    index: { stats: {}, cases: [] },
    bedolagaMap: new Map(), // Map<telegramId, reason>
    bedolagaIds: [],
    extVersion: { version: '3.1.0', downloadUrl: 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip', changelog: [] },
    repoFull: FALLBACK_REPO,
    canPushDirectly: false,
    token: null,
    user: null,
    userAgeDays: 0,
    userRole: 'guest', // guest | newbie | member | trusted | moderator | admin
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
    if (val.startsWith('evidence/')) {
      return `https://raw.githubusercontent.com/${state.repoFull}/main/${val}`;
    }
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
      } catch {
        return false;
      }
    }
  }

  async function fetchJsonSafe(localPath, rawFallbackPath) {
    const bust = `t=${Date.now()}`;
    try {
      const res = await fetch(`${localPath}?${bust}`, { cache: 'no-store' });
      if (res.ok) return JSON.parse((await res.text()).replace(/^\uFEFF/, ''));
    } catch {}
    try {
      const res2 = await fetch(
        `https://raw.githubusercontent.com/${state.repoFull}/main/${rawFallbackPath}?${bust}`,
        { cache: 'no-store' }
      );
      if (res2.ok) return JSON.parse((await res2.text()).replace(/^\uFEFF/, ''));
    } catch {}
    return null;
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

  function closeMobileSidebar() {
    $('leftSidebar')?.classList.remove('open');
    $('sidebarBackdrop')?.classList.add('hidden');
  }

  // ---------------------------------------------------------------------------
  // Router
  // ---------------------------------------------------------------------------
  function navigateTo(hashPath) {
    closeMobileSidebar();
    window.location.hash = hashPath.startsWith('#') ? hashPath : `#${hashPath}`;
  }

  function activateView(viewId, navKey) {
    document.querySelectorAll('.view').forEach((el) => el.classList.add('hidden'));
    $(viewId)?.classList.remove('hidden');

    document.querySelectorAll('[data-nav]').forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-nav') === navKey);
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  async function handleRoute() {
    closeMobileSidebar();
    const rawHash = (window.location.hash || '').replace(/^#/, '');
    const normalized = rawHash.startsWith('/') ? rawHash : `/${rawHash}`;
    const [pathPart, queryPart] = normalized.split('?');
    const qs = new URLSearchParams(queryPart || '');

    const caseMatch = pathPart.match(/^\/case\/(\d{5,15})$/);
    if (caseMatch) {
      activateView('view-thread', 'feed-ALL');
      await renderThreadPage(caseMatch[1], false);
      return;
    }

    const bedItemMatch = pathPart.match(/^\/bedolaga\/(\d{5,15})$/);
    if (bedItemMatch) {
      activateView('view-thread', 'bedolaga');
      await renderThreadPage(bedItemMatch[1], true);
      return;
    }

    if (pathPart === '/bedolaga') {
      state.lastFeedRoute = '#/bedolaga';
      activateView('view-bedolaga', 'bedolaga');
      renderBedolagaPage();
      return;
    }

    if (pathPart === '/create' || pathPart === '/report' || pathPart === '/appeal') {
      activateView('view-create', '');
      const mode = (pathPart === '/appeal' || qs.get('mode') === 'appeal') ? 'appeal' : 'report';
      setupCreatePage(mode, qs.get('id') || '', qs.get('user') || '');
      return;
    }

    if (pathPart === '/integrate') {
      activateView('view-integrate', 'integrate');
      return;
    }

    if (pathPart === '/extension') {
      activateView('view-extension', 'extension');
      renderExtensionPage();
      return;
    }

    if (pathPart === '/rules' || pathPart === '/governance') {
      activateView('view-rules', 'rules');
      renderPublicRulesRoster();
      return;
    }

    if (pathPart === '/roles') {
      activateView('view-roles', 'roles');
      renderAdminRolesPage();
      return;
    }

    const statusParam = (qs.get('status') || 'ALL').toUpperCase();
    const catParam = qs.get('cat') || '';
    state.feedStatus = statusParam;
    state.feedCategory = catParam;
    state.lastFeedRoute = window.location.hash || '#/feed';

    const navKey = catParam ? `cat-${catParam}` : `feed-${statusParam}`;
    activateView('view-feed', navKey);
    renderFeed();
  }

  // ---------------------------------------------------------------------------
  // GitHub Auth & 4-Tier Role Resolution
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

  function computeUserRole(login, ageDays) {
    const lower = String(login || '').toLowerCase();
    const owner = String(state.roles.owner || 'DonMatteoVPN').toLowerCase();
    const admins = (state.roles.admins || []).map((x) => x.toLowerCase());
    const moderators = (state.roles.moderators || []).map((x) => x.toLowerCase());
    const trusted = (state.roles.trusted || []).map((x) => x.toLowerCase());
    const minAge = state.config?.governance?.minAccountAgeDays ?? 30;

    if (lower === owner || admins.includes(lower)) {
      return { key: 'admin', label: 'Управляющий · Вето + Роли', canDecideBans: true, canManageRoles: true };
    }
    if (moderators.includes(lower)) {
      return { key: 'moderator', label: 'Модератор · Решения по ЧС', canDecideBans: true, canManageRoles: false };
    }
    if (trusted.includes(lower)) {
      return { key: 'trusted', label: 'Админ VPN (×3)', canDecideBans: false, canManageRoles: false };
    }
    if (ageDays >= minAge) {
      return { key: 'member', label: 'Участник (×1)', canDecideBans: false, canManageRoles: false };
    }
    return { key: 'newbie', label: `Новичок (<${minAge} дн.)`, canDecideBans: false, canManageRoles: false };
  }

  function applyRoleState(roleInfo) {
    state.userRole = roleInfo.key;
    state.canDecideBans = Boolean(roleInfo.canDecideBans);
    state.canManageRoles = Boolean(roleInfo.canManageRoles);
    state.userRoleLabel = roleInfo.label;
  }

  async function hydrateAuth(token) {
    state.token = token || null;
    state.canPushDirectly = false;
    if (!state.token) {
      state.user = null;
      applyRoleState({ key: 'guest', label: '', canDecideBans: false, canManageRoles: false });
      renderAuthUi();
      return;
    }
    try {
      const u = await ghApi('/user');
      state.user = u;
      const createdMs = Date.parse(u.created_at || '');
      state.userAgeDays = Number.isFinite(createdMs) ? Math.floor((Date.now() - createdMs) / 86400000) : 0;
      applyRoleState(computeUserRole(u.login, state.userAgeDays));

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
      applyRoleState({ key: 'guest', label: '', canDecideBans: false, canManageRoles: false });
      renderAuthUi();
    }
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

    // Role Management tab is ONLY visible to users who have canManageRoles (owner / admins)!
    $('navRolesItem')?.classList.toggle('hidden', !state.canManageRoles);
  }

  // ---------------------------------------------------------------------------
  // Load Data (including clean flat bedolaga-upstream.json)
  // ---------------------------------------------------------------------------
  function parseBedolagaPayload(payload) {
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
        if (/^\d{5,15}$/.test(clean)) {
          map.set(clean, String(v || '').trim() || 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST');
        }
      }
    }
    return map;
  }

  async function loadAllData() {
    const [cfg, roles, idx, bed, extVer] = await Promise.all([
      fetchJsonSafe('data/config.json', 'data/config.json'),
      fetchJsonSafe('data/roles.json', 'data/roles.json'),
      fetchJsonSafe('data/index.json', 'data/index.json'),
      fetchJsonSafe('feeds/bedolaga-upstream.json', 'feeds/bedolaga-upstream.json'),
      fetchJsonSafe('extension/version.json', 'extension/version.json'),
    ]);

    if (cfg) {
      state.config = cfg;
      if (cfg.repoOwner && cfg.repoName) state.repoFull = `${cfg.repoOwner}/${cfg.repoName}`;
    }
    if (roles) {
      state.roles = {
        owner: roles.owner || 'DonMatteoVPN',
        admins: Array.isArray(roles.admins) ? roles.admins : ['DonMatteoVPN'],
        moderators: Array.isArray(roles.moderators) ? roles.moderators : [],
        trusted: Array.isArray(roles.trusted) ? roles.trusted : [],
      };
    }
    if (idx) state.index = idx;
    state.bedolagaMap = parseBedolagaPayload(bed);
    state.bedolagaIds = Array.from(state.bedolagaMap.keys()).sort((a, b) => Number(a) - Number(b));
    if (extVer) state.extVersion = extVer;

    if (state.user) {
      applyRoleState(computeUserRole(state.user.login, state.userAgeDays));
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

    if (state.extVersion?.version) {
      $('extVerSidebar').textContent = `v${state.extVersion.version}`;
    }
    $('statSyncFooter').textContent = s.bedolagaSyncedAt
      ? `BEDOLAGA sync: ${formatDate(s.bedolagaSyncedAt)}`
      : 'Синхронизация активна';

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
  // VIEW 1: Public Forum Feed (#/feed)
  // ---------------------------------------------------------------------------
  function renderFeed() {
    const listWrap = $('threadsList');
    let list = Array.isArray(state.index.cases) ? state.index.cases.slice() : [];

    const headingMap = {
      ALL: ['Лента форума', 'Все публичные темы с доказательствами, голосованием и историей.'],
      PENDING: ['Активные голосования', 'Открытые заявки, ожидающие кворума сообщества или решения модератора/управляющего.'],
      BANNED: ['Подтверждённый чёрный список', 'Пользователи с доказанными нарушениями — включены в blacklist.txt.'],
      APPEALED: ['Открытые апелляции', 'Пересмотр блокировок с контрдоказательствами.'],
      ARCHIVE: ['Архив решений', 'Неизменяемая история: разбаненные по апелляции и отклонённые заявки.'],
    };

    const [hTitle, hSub] = headingMap[state.feedStatus] || headingMap.ALL;
    $('feedHeading').textContent = state.feedCategory ? `Категория: ${getCategoryInfo(state.feedCategory).label}` : hTitle;
    $('feedSubheading').textContent = hSub;

    if (state.feedStatus === 'ARCHIVE') {
      list = list.filter((c) => c.status === 'UNBANNED' || c.status === 'REJECTED');
    } else if (state.feedStatus !== 'ALL') {
      list = list.filter((c) => c.status === state.feedStatus);
    }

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
          <div style="font-weight:800;color:#fff;font-size:15px;margin-bottom:6px;">В этой ленте пока нет тем</div>
          <p class="muted" style="max-width:440px;margin:0 auto 14px;">Создайте первую публичную тему с доказательствами — файлы автоматически сохранятся в папку пользователя в репозитории.</p>
          <a href="#/create" class="btn btn-primary btn-sm">+ Создать первую тему</a>
        </div>
      `;
      return;
    }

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

              <h3 class="thread-title">
                Telegram ID <span class="mono-id">${escapeHtml(c.telegramId)}</span>${escapeHtml(userLabel)}
              </h3>

              <p class="thread-excerpt">${escapeHtml(c.summary || 'Откройте тему для изучения подробностей и доказательств.')}</p>

              ${thumbs.length ? `
                <div class="thread-thumbs">
                  ${thumbs.map((p) => `<img class="thread-thumb" src="${escapeHtml(resolveProofUrl(p))}" alt="Пруф" loading="lazy" />`).join('')}
                  ${extraFiles > 0 ? `<div class="thread-thumb-more">+${extraFiles}</div>` : ''}
                </div>
              ` : ''}

              ${c.status === 'PENDING' || c.status === 'APPEALED'
                ? `<div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>`
                : ''}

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

  // ---------------------------------------------------------------------------
  // VIEW 2: Full Forum Thread + Live Comments + Admin/Moderator Verdict Panel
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
              <div style="margin-top:8px;font-size:14.5px;color:#e3e6f0;">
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
            Запись синхронизирована из <strong>BEDOLAGA-DEV/VPN-BLACKLIST</strong> в формате <code>${escapeHtml(tgId)} # ${escapeHtml(bedolagaReason)}</code> и включена в объединённый фид <code>feeds/blacklist-merged.txt</code>.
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

    const staffPanelTitle = state.userRole === 'admin'
      ? `⚡ Панель главного управляющего (@${escapeHtml(state.user.login)})`
      : `🛡 Панель модератора / судьи (@${escapeHtml(state.user.login)})`;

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
                · Автор темы: <strong>@${escapeHtml(fullCase.author || 'DonMatteoVPN')}</strong>
                · ${formatDate(fullCase.createdAt)}
              </div>
            </div>

            <div class="op-actions">
              <button class="btn btn-secondary btn-sm" id="copyIdBtn" type="button">Копировать ID</button>
              <a href="${escapeHtml(githubFolderUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">📁 Папка в GitHub ↗</a>
              <a href="#/create?id=${escapeHtml(fullCase.telegramId)}&user=${escapeHtml((fullCase.usernames || [])[0] || '')}" class="btn btn-secondary btn-sm">+ Добавить пруфы</a>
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
          <h3 class="card-h3" style="margin-bottom:10px;">🗳 ${isAppeal ? 'Голосование по апелляции' : 'Голосование сообщества за блокировку'}</h3>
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

        <!-- Both Chief Admins AND Moderators can decide bans/unbans! -->
        ${isVoting && state.canDecideBans ? `
        <div class="panel-card admin-role-card">
          <span class="badge ${state.userRole === 'admin' ? 'badge-red' : 'badge-orange'}" style="margin-bottom:6px;">${staffPanelTitle}</span>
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
          ${discussionIssueNum ? `
          <form id="commentForm" class="form-stack">
            <textarea id="commentTextarea" class="input textarea" rows="3" placeholder="Напишите комментарий, уточнение или приложите ссылку..." required></textarea>
            <div class="form-footer">
              <button id="postCommentBtn" class="btn btn-primary btn-sm" type="submit">Отправить комментарий</button>
            </div>
          </form>
          ` : ''}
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
        if (!state.token) { openModal('authModal'); showToast('Войдите через GitHub, чтобы оставить комментарий'); return; }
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
          showToast('Комментарий опубликован в теме!');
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
      const admins = new Set((state.roles.admins || []).map((x) => x.toLowerCase()));
      const mods = new Set((state.roles.moderators || []).map((x) => x.toLowerCase()));
      const trusted = new Set((state.roles.trusted || []).map((x) => x.toLowerCase()));

      listEl.innerHTML = comments
        .map((c) => {
          const login = c.user?.login || 'user';
          const low = login.toLowerCase();
          const roleTag = admins.has(low)
            ? '<span class="badge badge-red">Управляющий</span>'
            : mods.has(low)
              ? '<span class="badge badge-orange">Модератор</span>'
              : trusted.has(low)
                ? '<span class="badge badge-purple">Админ ×3</span>'
                : '<span class="badge badge-gray">Участник</span>';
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
  // VIEW 3: Dedicated BEDOLAGA-DEV Page (#/bedolaga) — shows exact ban reasons!
  // ---------------------------------------------------------------------------
  function renderBedolagaPage() {
    const grid = $('bedolagaCardsGrid');
    const pager = $('bedolagaPagination');
    const info = $('bedolagaSyncInfo');
    const syncedAt = state.index?.stats?.bedolagaSyncedAt;

    info.textContent = syncedAt
      ? `Обновлено: ${formatDate(syncedAt)} · Всего записей: ${state.bedolagaIds.length}`
      : `Всего записей: ${state.bedolagaIds.length}`;

    const q = state.bedolagaQuery.trim().toLowerCase();
    const filtered = q
      ? state.bedolagaIds.filter((id) => {
          const r = (state.bedolagaMap.get(id) || '').toLowerCase();
          return id.includes(q) || r.includes(q);
        })
      : state.bedolagaIds;

    if (!filtered.length) {
      grid.innerHTML = `<div class="empty-card">${state.bedolagaIds.length ? 'По вашему запросу ничего не найдено.' : 'Записи подтянутся после запуска workflow «Sync BEDOLAGA-DEV/VPN-BLACKLIST».'}</div>`;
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
  // VIEW 4: Create Topic / Direct Repo Upload (#/create)
  // ---------------------------------------------------------------------------
  function updateTargetFolderPreview() {
    const type = $('formType').value;
    const cat = type === 'appeal' ? 'appeals' : $('formCategory').value;
    const tgId = $('formTgId').value.replace(/\D/g, '') || '<TelegramID>';
    const user = sanitizeUsername($('formUsername').value);
    $('targetFolderPreview').textContent = `evidence/${cat}/${user ? `${tgId}_${user}` : tgId}/`;
  }

  function setupCreatePage(mode, prefillId = '', prefillUser = '') {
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
          <button class="icon-btn" data-remove-file="${item.id}" type="button" title="Убрать">✕</button>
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
        btn.textContent = `Загрузка файлов в репозиторий (${state.attachedFiles.length})...`;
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

      if (!state.token) {
        const ghUrl = new URL(`https://github.com/${state.repoFull}/issues/new`);
        ghUrl.searchParams.set('labels', type);
        ghUrl.searchParams.set('title', title);
        ghUrl.searchParams.set('body', issueBody);
        window.open(ghUrl.toString(), '_blank', 'noopener,noreferrer');
        showToast('Открыта предзаполненная форма на GitHub.');
        navigateTo('/feed');
        return;
      }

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
  // VIEW 7: Public Rules & Roster (#/rules)
  // ---------------------------------------------------------------------------
  function renderPublicRulesRoster() {
    const owner = String(state.roles.owner || 'DonMatteoVPN');
    const admins = state.roles.admins || [owner];
    const moderators = state.roles.moderators || [];
    const trusted = state.roles.trusted || [];

    const renderMiniList = (arr, emptyMsg, badgeClass, badgeText) => {
      if (!arr.length) return `<div class="muted">${emptyMsg}</div>`;
      return arr
        .map((login) => `
          <div class="member-row">
            <div class="member-left">
              <img class="member-ava" src="https://github.com/${encodeURIComponent(login)}.png?size=64" alt="" />
              <a class="link" style="color:#fff;font-weight:700;" href="https://github.com/${encodeURIComponent(login)}" target="_blank" rel="noopener noreferrer">@${escapeHtml(login)}</a>
            </div>
            <span class="badge ${badgeClass}">${badgeText}</span>
          </div>
        `)
        .join('');
    };

    $('publicAdminsList').innerHTML = renderMiniList(admins, 'Нет записей', 'badge-red', 'Управляющий');
    $('publicModeratorsList').innerHTML = renderMiniList(moderators, 'Пока не назначены', 'badge-orange', 'Модератор');
    $('publicTrustedList').innerHTML = renderMiniList(trusted, 'Пока не назначены', 'badge-purple', '×3');
  }

  // ---------------------------------------------------------------------------
  // VIEW 8: Admin-Only Role Management (#/roles)
  // ---------------------------------------------------------------------------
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

    const owner = String(state.roles.owner || 'DonMatteoVPN');
    const admins = state.roles.admins || [owner];
    const moderators = state.roles.moderators || [];
    const trusted = state.roles.trusted || [];

    $('adminsListContainer').innerHTML = admins
      .map((login) => {
        const isOwner = login.toLowerCase() === owner.toLowerCase();
        return `
          <div class="member-row">
            <div class="member-left">
              <img class="member-ava" src="https://github.com/${encodeURIComponent(login)}.png?size=64" alt="" />
              <div>
                <a class="link" style="color:#fff;font-weight:700;" href="https://github.com/${encodeURIComponent(login)}" target="_blank" rel="noopener noreferrer">@${escapeHtml(login)}</a>
                <div class="muted" style="font-size:11px;">${isOwner ? 'Владелец экосистемы' : 'Главный управляющий (баны + роли)'}</div>
              </div>
            </div>
            ${!isOwner
              ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">
                   <button class="btn btn-secondary btn-sm" data-role-action="to-moderator" data-target-user="${escapeHtml(login)}" type="button">→ Модератор</button>
                   <button class="btn btn-danger btn-sm" data-role-action="remove-admin" data-target-user="${escapeHtml(login)}" type="button">Снять</button>
                 </div>`
              : '<span class="badge badge-red">Владелец</span>'}
          </div>
        `;
      })
      .join('');

    $('moderatorsListContainer').innerHTML = moderators.length
      ? moderators
          .map((login) => `
            <div class="member-row">
              <div class="member-left">
                <img class="member-ava" src="https://github.com/${encodeURIComponent(login)}.png?size=64" alt="" />
                <div>
                  <a class="link" style="color:#fff;font-weight:700;" href="https://github.com/${encodeURIComponent(login)}" target="_blank" rel="noopener noreferrer">@${escapeHtml(login)}</a>
                  <div class="muted" style="font-size:11px;">Модератор — баны/разбаны без доступа к ролям</div>
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn btn-purple btn-sm" data-role-action="grant-admin" data-target-user="${escapeHtml(login)}" type="button">↑ Управляющий</button>
                <button class="btn btn-danger btn-sm" data-role-action="remove-moderator" data-target-user="${escapeHtml(login)}" type="button">Снять</button>
              </div>
            </div>
          `)
          .join('')
      : '<div class="muted">Модераторы пока не назначены. Выберите роль «Модератор / Судья» в форме выше.</div>';

    $('trustedListContainer').innerHTML = trusted.length
      ? trusted
          .map((login) => {
            const isStaff = admins.some((a) => a.toLowerCase() === login.toLowerCase()) ||
                            moderators.some((m) => m.toLowerCase() === login.toLowerCase());
            return `
              <div class="member-row">
                <div class="member-left">
                  <img class="member-ava" src="https://github.com/${encodeURIComponent(login)}.png?size=64" alt="" />
                  <div>
                    <a class="link" style="color:#fff;font-weight:700;" href="https://github.com/${encodeURIComponent(login)}" target="_blank" rel="noopener noreferrer">@${escapeHtml(login)}</a>
                    <div class="muted" style="font-size:11px;">Верифицированный админ VPN (вес голоса ×3)</div>
                  </div>
                </div>
                ${!isStaff
                  ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">
                       <button class="btn btn-secondary btn-sm" data-role-action="grant-moderator" data-target-user="${escapeHtml(login)}" type="button">↑ Модератор</button>
                       <button class="btn btn-danger btn-sm" data-role-action="remove-trusted" data-target-user="${escapeHtml(login)}" type="button">Снять</button>
                     </div>`
                  : '<span class="badge badge-purple">×3 балла</span>'}
              </div>
            `;
          })
          .join('')
      : '<div class="muted">Верифицированные админы пока не назначены.</div>';

    document.querySelectorAll('[data-role-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        updateRoleOnGitHub(btn.getAttribute('data-role-action'), btn.getAttribute('data-target-user'));
      });
    });
  }

  async function updateRoleOnGitHub(action, rawUsername) {
    if (!state.token || !state.canManageRoles) {
      showToast('Недостаточно прав для изменения ролей');
      return;
    }
    const cleanLogin = String(rawUsername || '').replace(/^@+/, '').trim();
    if (!cleanLogin) return;

    try {
      const ghUser = await ghApi(`/users/${encodeURIComponent(cleanLogin)}`);
      const canonical = ghUser.login;
      const lower = canonical.toLowerCase();

      const fileData = await ghApi(`/repos/${state.repoFull}/contents/data/roles.json`);
      const currentRoles = JSON.parse(decodeUtf8Base64(fileData.content).replace(/^\uFEFF/, ''));
      const ownerLower = String(currentRoles.owner || 'DonMatteoVPN').toLowerCase();

      const adminsMap = new Map((currentRoles.admins || []).map((u) => [u.toLowerCase(), u]));
      const modsMap = new Map((currentRoles.moderators || []).map((u) => [u.toLowerCase(), u]));
      const trustedMap = new Map((currentRoles.trusted || []).map((u) => [u.toLowerCase(), u]));

      if (action === 'grant-trusted') {
        trustedMap.set(lower, canonical);
      } else if (action === 'grant-moderator') {
        modsMap.set(lower, canonical);
        trustedMap.set(lower, canonical);
      } else if (action === 'to-moderator') {
        if (lower === ownerLower) { showToast('Нельзя понизить владельца'); return; }
        adminsMap.delete(lower);
        modsMap.set(lower, canonical);
        trustedMap.set(lower, canonical);
      } else if (action === 'grant-admin') {
        adminsMap.set(lower, canonical);
        modsMap.delete(lower);
        trustedMap.set(lower, canonical);
      } else if (action === 'remove-admin') {
        if (lower === ownerLower) { showToast('Нельзя удалить владельца'); return; }
        adminsMap.delete(lower);
      } else if (action === 'remove-moderator') {
        modsMap.delete(lower);
      } else if (action === 'remove-trusted') {
        if (lower === ownerLower) { showToast('Нельзя удалить владельца'); return; }
        trustedMap.delete(lower);
      }

      const nextRoles = {
        owner: currentRoles.owner || 'DonMatteoVPN',
        admins: Array.from(adminsMap.values()),
        moderators: Array.from(modsMap.values()),
        trusted: Array.from(trustedMap.values()),
      };

      await ghApi(`/repos/${state.repoFull}/contents/data/roles.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `chore(roles): ${action} @${canonical} by @${state.user.login}`,
          content: encodeUtf8Base64(JSON.stringify(nextRoles, null, 2) + '\n'),
          sha: fileData.sha,
          branch: 'main',
        }),
      });

      state.roles = nextRoles;
      renderPublicRulesRoster();
      renderAdminRolesPage();
      showToast(`Роль для @${canonical} обновлена в data/roles.json!`);
    } catch (err) {
      showToast(`Ошибка: ${err.message}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Global Search Dropdown & Right-Sidebar Quick ID Checker
  // ---------------------------------------------------------------------------
  function renderGlobalSearchDropdown(queryRaw) {
    const dd = $('globalSearchDropdown');
    const q = queryRaw.trim().toLowerCase().replace(/^@/, '');
    if (!q) { dd.classList.add('hidden'); return; }

    const caseHits = (state.index.cases || [])
      .filter((c) => [c.telegramId, ...(c.usernames || []), c.summary].join(' ').toLowerCase().includes(q))
      .slice(0, 5);
    const bedHits = state.bedolagaIds
      .filter((id) => id.includes(q) || (state.bedolagaMap.get(id) || '').toLowerCase().includes(q))
      .slice(0, 4);

    if (!caseHits.length && !bedHits.length) {
      const isId = /^\d{5,15}$/.test(q);
      dd.innerHTML = `
        <a class="search-hit" href="#/create?${isId ? `id=${encodeURIComponent(q)}` : `user=${encodeURIComponent(q)}`}">
          <span>Ничего не найдено по «${escapeHtml(q)}» — <strong>создать тему?</strong></span>
          <span class="badge badge-green">Чисто</span>
        </a>
      `;
      dd.classList.remove('hidden');
      return;
    }

    dd.innerHTML = [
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
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><strong>ID ${escapeHtml(id)}</strong> · ${escapeHtml((state.bedolagaMap.get(id) || '').slice(0, 48))}</span>
            <span class="badge badge-blue">📦 BEDOLAGA</span>
          </a>
        `),
    ].join('');
    dd.classList.remove('hidden');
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

  function bindEvents() {
    window.addEventListener('hashchange', handleRoute);

    $('mobileMenuBtn').addEventListener('click', () => {
      $('leftSidebar').classList.toggle('open');
      $('sidebarBackdrop').classList.toggle('hidden');
    });
    $('sidebarBackdrop').addEventListener('click', closeMobileSidebar);
    $('threadBackBtn').addEventListener('click', () => navigateTo(state.lastFeedRoute || '#/feed'));

    document.querySelectorAll('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', () => closeModal(el.getAttribute('data-close-modal')));
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        ['lightboxModal', 'authModal'].forEach(closeModal);
        $('globalSearchDropdown').classList.add('hidden');
      }
    });

    $('globalSearchInput').addEventListener('input', (e) => {
      state.feedSearch = e.target.value;
      renderGlobalSearchDropdown(e.target.value);
      if (!$('view-feed').classList.contains('hidden')) renderFeed();
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.topbar-search')) $('globalSearchDropdown').classList.add('hidden');
    });
    $('globalSearchDropdown').addEventListener('click', () => $('globalSearchDropdown').classList.add('hidden'));

    $('authLoginBtn').addEventListener('click', () => openModal('authModal'));
    $('authLogoutBtn').addEventListener('click', () => {
      localStorage.removeItem(TOKEN_KEY);
      hydrateAuth(null);
      showToast('Вы вышли из аккаунта GitHub');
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
        await hydrateAuth(pat);
        closeModal('authModal');
        showToast(`Добро пожаловать, @${state.user.login}!`);
      } catch (err) {
        state.token = null;
        errBox.textContent = `Неверный токен: ${err.message}`;
        errBox.classList.remove('hidden');
      }
    });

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
      showToast('Лента форума обновлена');
    });

    $('quickCheckBtn').addEventListener('click', runQuickCheck);
    $('quickCheckInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') runQuickCheck(); });

    $('bedolagaSearchInput').addEventListener('input', (e) => {
      state.bedolagaQuery = e.target.value;
      state.bedolagaPage = 1;
      renderBedolagaPage();
    });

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

    document.querySelectorAll('.copy-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = $(btn.getAttribute('data-copy'));
        if (!target) return;
        const ok = await copyTextReliable(target.textContent);
        if (ok) {
          const prev = btn.textContent;
          btn.textContent = '✓ Скопировано';
          showToast('Скопировано в буфер обмена');
          setTimeout(() => { btn.textContent = prev; }, 1600);
        }
      });
    });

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
      const login = $('roleUsernameInput').value.replace(/^@+/, '').trim();
      const level = $('roleLevelSelect').value;
      if (!login) return;
      const actionMap = { admin: 'grant-admin', moderator: 'grant-moderator', trusted: 'grant-trusted' };
      await updateRoleOnGitHub(actionMap[level] || 'grant-trusted', login);
      $('roleUsernameInput').value = '';
      $('roleUserPreview').classList.add('hidden');
    });
  }

  (async function boot() {
    bindEvents();
    const initialToken = captureOAuthHashToken();
    await loadAllData();
    await hydrateAuth(initialToken);
    await handleRoute();
  })();
})();
