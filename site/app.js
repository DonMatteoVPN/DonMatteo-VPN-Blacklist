/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Community Blacklist Platform Engine v7.0.0
 *  - Same-Folder & Same-Branch Proof Merging + Multi-Reporter Tracking (`reporters[]`)
 *  - Multi-Source External Blacklist Aggregator (BEDOLAGA-DEV + Custom Lists)
 *  - Working Bell Modal, Telegram Bot Link & Admin Mandatory Role Notifications
 *  - Granular Delegated Roles, Ban/Unban History & Ultra-Modern Responsive UX
 * ============================================================================
 */
(function initDonMatteoForumV5() {
  'use strict';

  const FALLBACK_REPO = 'DonMatteoVPN/DonMatteo-VPN-Blacklist';
  const UPSTREAM_RAW_URL = 'https://raw.githubusercontent.com/BEDOLAGA-DEV/VPN-BLACKLIST/main/blacklist.txt';
  const TOKEN_KEY = 'dm_vpn_blacklist_gh_token_v3';
  const TG_SESSION_KEY = 'dm_vpn_blacklist_tg_jwt_v55';
  const GUEST_KEY = 'dm_forum_guest_mode_v41';
  const GUEST_LOCAL_KEY = 'dm_forum_guest_mode_local_v6723';

  function setGuestModeEnabled(enabled) {
    try {
      if (enabled) {
        sessionStorage.setItem(GUEST_KEY, '1');
        localStorage.setItem(GUEST_LOCAL_KEY, '1');
      } else {
        sessionStorage.removeItem(GUEST_KEY);
        localStorage.removeItem(GUEST_LOCAL_KEY);
      }
    } catch (_) {}
  }

  function isGuestModeEnabled() {
    try {
      if (sessionStorage.getItem('dm_manual_logout_v53') === '1') return false;
      return sessionStorage.getItem(GUEST_KEY) === '1' || localStorage.getItem(GUEST_LOCAL_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  const SIDEBAR_PREF_KEY = 'dm_forum_sidebar_collapsed_v4';
  const NOTIF_PREF_KEY = 'dm_tg_notif_prefs_v50';
  const BEDOLAGA_PAGE_SIZE = 24;

  const DEFAULT_ROLE_DEFS = [
    { id: 'admin', name: 'Главный управляющий', icon: '👑', color: '#ef4444', voteWeight: 3, canDecideBans: true, canManageRoles: true, canManageCategories: true, canManageSources: true, canManageSettings: true, canApproveRoleRequests: true, canApproveSourceRequests: true, canDirectUnban: true, canBulkUnban: true, canEditVerdictComment: true, canManageUsers: true, canBanUsers: true, canModerateForum: true, canPinTopics: true, canManageForumCategories: true, canAccessPrivateForum: true, assignableRoles: [], system: true },
    { id: 'moderator', name: 'Модератор / Судья', icon: '🛡', color: '#f97316', voteWeight: 2, canDecideBans: true, canManageRoles: false, canManageCategories: false, canManageSources: false, canManageSettings: false, canApproveRoleRequests: false, canApproveSourceRequests: false, canDirectUnban: false, canBulkUnban: false, canEditVerdictComment: false, canManageUsers: false, canBanUsers: false, canModerateForum: true, canPinTopics: true, canManageForumCategories: false, canAccessPrivateForum: true, assignableRoles: ['trusted'], system: true },
    { id: 'trusted', name: 'Верифицированный админ VPN', icon: '⭐', color: '#a855f7', voteWeight: 3, canDecideBans: false, canManageRoles: false, canManageCategories: false, canManageSources: false, canManageSettings: false, canApproveRoleRequests: false, canApproveSourceRequests: false, canDirectUnban: false, canBulkUnban: false, canEditVerdictComment: false, canManageUsers: false, canBanUsers: false, canModerateForum: false, canPinTopics: false, canManageForumCategories: false, canAccessPrivateForum: true, assignableRoles: [], system: true },
  ];

  const MANDATORY_EVENT_OPTIONS = [
    { key: 'newReport', label: 'Новые жалобы' },
    { key: 'newProof', label: 'Новые пруфы / дубли' },
    { key: 'newAppeal', label: 'Новые апелляции' },
    { key: 'banDecided', label: 'Вынесение бана' },
    { key: 'unbanDecided', label: 'Снятие бана' },
    { key: 'externalSync', label: 'Обновление внешних баз' },
    { key: 'incomingRequest', label: 'Входящие заявки (роли / списки)' },
    { key: 'forumReply', label: 'Форум: ответы в темах' },
    { key: 'forumMention', label: 'Форум: @упоминания' },
    { key: 'forumSolution', label: 'Форум: лучший ответ' },
    { key: 'forumCategoryTopic', label: 'Форум: новые темы' },
    { key: 'forumModerationReport', label: 'Форум: жалобы на посты' },
    { key: 'caseComment', label: 'Комментарии в кейсах ЧС' },
  ];


  const UI_ICONS = {
    copy: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    folder: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
    scale: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18"/><path d="M5 7h14"/><path d="M3 14l2-7 2 7a2 2 0 0 1-4 0z"/><path d="M17 14l2-7 2 7a2 2 0 0 1-4 0z"/></svg>',
    clip: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>',
    upload: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
    send: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>',
    thumbUp: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg>',
    thumbDown: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17"/></svg>',
    ext: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    ban: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>',
    unlock: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>',
    xCircle: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
    check: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
    edit: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
    trash: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
    shieldAlert: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
    reopen: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>',
    lock: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    login: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>',
    sync: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
    archive: '<svg class="ui-ico ui-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg>',
  };

  const STATUS_META = {
    BANNED: { label: 'В чёрном списке', badge: 'badge-red', icon: '<span class="sdot sdot-red"></span>' },
    TIER3: { label: 'Tier 3 · Мало пруфов', badge: 'badge-orange', icon: '<span class="sdot sdot-orange"></span>' },
    PENDING: { label: 'На голосовании', badge: 'badge-amber', icon: '<span class="sdot sdot-amber"></span>' },
    APPEALED: { label: 'На апелляции', badge: 'badge-purple', icon: '<span class="sdot sdot-purple"></span>' },
    UNBANNED: { label: 'Разбанен', badge: 'badge-green', icon: '<span class="sdot sdot-green"></span>' },
    REJECTED: { label: 'Отклонена', badge: 'badge-gray', icon: '<span class="sdot sdot-gray"></span>' },
  };

  const EVENT_LABELS = {
    REPORT_OPENED: 'Подана жалоба на блокировку',
    REPORT_MERGED: 'Присоединилась дополнительная жалоба и пруфы',
    PROOF_ADDED: 'Добавлены доказательства в единую папку',
    APPEAL_OPENED: 'Подана апелляция на разбан',
    AUTO_BANNED: 'Автоматический бан по кворуму сообщества',
    AUTO_TIER3: 'Авто-перенос в Tier 3 (недобор кворума · Max)',
    AUTO_REVOTE_STARTED: 'Запущено повторное голосование (голоса сохранены)',
    AUTO_TIER3_EXPIRED: 'Истёк срок наблюдения в Tier 3 (в архив)',
    AUTO_REJECTED: 'Заявка отклонена автоматически',
    AUTO_UNBANNED: 'Разбанен по кворуму апелляции',
    AUTO_APPEAL_DENIED: 'Апелляция отклонена автоматически',
    ADMIN_BANNED: 'Заблокирован главным управляющим',
    ADMIN_TIER3: 'Перенесён в Tier 3 главным управляющим',
    ADMIN_REJECTED: 'Заявка отклонена главным управляющим',
    ADMIN_UNBANNED: 'Бан снят главным управляющим',
    ADMIN_APPEAL_DENIED: 'Апелляция отклонена главным управляющим',
    MOD_BANNED: 'Заблокирован модератором',
    MOD_TIER3: 'Перенесён в Tier 3 модератором',
    MOD_REJECTED: 'Заявка отклонена модератором',
    MOD_UNBANNED: 'Бан снят модератором',
    MOD_APPEAL_DENIED: 'Апелляция отклонена модератором',
    ADMIN_REOPENED: 'Обращение переоткрыто главным управляющим',
    MOD_REOPENED: 'Обращение переоткрыто модератором',
    REPORTER_ADDED: 'Добавлен заявитель',
    REPORTER_REMOVED: 'Убран заявитель',
  };

  const state = {
    config: {
      repoOwner: 'DonMatteoVPN',
      repoName: 'DonMatteo-VPN-Blacklist',
      oauthWorkerUrl: '',
      upstreamBlacklistUrl: UPSTREAM_RAW_URL,
      notificationBotUrl: '',
      telegramAuthUrl: '',
      telegramBotUsername: '',
      telegramMiniAppEnabled: true,
      mandatoryNotifications: { admin: ['newReport', 'newAppeal', 'newProof'], moderator: ['newReport', 'newAppeal', 'newProof'] },
      externalSources: [{ id: 'bedolaga', name: 'BEDOLAGA-DEV/VPN-BLACKLIST', url: UPSTREAM_RAW_URL, repoUrl: 'https://github.com/BEDOLAGA-DEV/VPN-BLACKLIST', enabled: true, system: true }],
      categories: [
        { id: 'sharing', icon: '🔑', label: 'Шаринг / слив ключей' },
        { id: 'trial_abuse', icon: '🎁', label: 'Абуз триала / бонусов' },
        { id: 'multiacc', icon: '👥', label: 'Мультиаккаунты' },
        { id: 'reselling', icon: '💸', label: 'Перепродажа подписок' },
        { id: 'fraud', icon: '🚨', label: 'Фрод / чарджбэк / скам' },
        { id: 'scanning', icon: '🛡', label: 'Скан нод / DDoS / абуз' },
        { id: 'torrents', icon: '🧲', label: 'Торренты / DMCA' },
        { id: 'bugabuse', icon: '🐞', label: 'Багоюз / обход лимитов' },
        { id: 'spam', icon: '📢', label: 'Спам / вредительство' },
        { id: 'other', icon: '📎', label: 'Другое нарушение' },
      ],
    },
    roles: {
      owner: 'DonMatteoVPN',
      roleDefinitions: DEFAULT_ROLE_DEFS.map((r) => ({ ...r })),
      assignments: { 'DonMatteoVPN': 'admin' },
    },
    links: { version: 1, byGithub: {}, byTelegram: {} },
    index: { stats: {}, cases: [] },
    externalMap: new Map(), // id -> { reason, sources: [{ id, name, reason }] }
    externalIds: [],
    externalSources: [],
    externalSourceFilter: 'ALL',
    externalSourceLabel: 'Синхронизировано',
    extVersion: { version: '5.0.0', downloadUrl: 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip', changelog: [] },
    repoFull: FALLBACK_REPO,
    canPushDirectly: false,
    authMode: null,
    tgInitData: '',
    tgWebAppUser: null,
    token: null,
    user: null,
    userAgeDays: 0,
    userRoleObj: null,
    canDecideBans: false,
    canManageRoles: false,
    canManageCategories: false,
    canManageSources: false,
    canManageSettings: false,
    canApproveRoleRequests: false,
    canApproveSourceRequests: false,
    canDirectUnban: false,
    canBulkUnban: false,
    canEditVerdictComment: false,
    canManageUsers: false,
    canBanUsers: false,
    assignableRoles: [],
    usersStore: { version: 1, users: {}, bans: {} },
    adminUsersList: [],
    onlineGuests: 0,
    onlineAuthed: 0,
    activeManageTab: '',
    userRoleLabel: '',
    feedStatus: 'ALL',
    feedCategory: '',
    feedSort: 'newest',
    feedSearch: '',
    bedolagaQuery: '',
    openExternalAccordions: new Set(),
    externalPagesBySource: {},
    attachedFiles: [],
    inlineProofFiles: [],
    lastFeedRoute: '#/feed',
    activeThreadContext: null,
    livePollTimer: null,
    etagCache: new Map(),
    liveOverlays: new Map(), // tgId -> { evidence: [], reporters: [], emails: [], comments: [] }
    vpsMode: false,
    vpsInfo: null,
    vpsEventSource: null,
    activeCaseId: null,
    activeIsExternalRoute: false,
    pendingDeleteCase: null,
    unbans: { version: 1, updatedAt: null, entries: {} },
    extFilterMode: 'all',
    extViewMode: 'sources',
    extSortMode: 'default',
    extNormalizeReasons: true,
    openReasonGroups: new Set(),
    extReasonPages: {},
    selectedBulkExtIds: new Set(),
    feedOnlyNoReason: false,
    selectedBulkFeedIds: new Set(),
    pendingBulkUnban: null,
    showAllSidebarCats: false,
    showAllStatReporters: false,
    feedReporter: '',
    portalAlerts: [],
    portalInboxFilter: 'all',
    portalAlertsTimer: null,
    sourceReqsTab: 'active',
    roleReqsTab: 'active',
    reqCollapseOverrides: {},
    inFlightAppActions: new Set(),
    syncingSources: new Set(),
    pendingRoleReqCount: 0,
    pendingSourceReqCount: 0,
    myRoleRequestsCache: [],
    legacyPublicReqCount: 0,
    audienceSummary: null,
    adminAuditLogs: [],
    bulkCheckFilter: 'all',
    bulkCheckRows: [],
  };

  const $ = (id) => document.getElementById(id);

  function showToast(msg, ms = 3800) {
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


  function linkifySafeHtml(rawText) {
    const str = String(rawText ?? '');
    if (!str) return '';
    const urlRx = /(https?:\/\/[^\s<>"']+)/gi;
    let out = '';
    let lastIdx = 0;
    let m;
    while ((m = urlRx.exec(str)) !== null) {
      if (m.index > lastIdx) out += escapeHtml(str.slice(lastIdx, m.index));
      let href = m[1];
      let trail = '';
      while (/[.,;:!?)]$/.test(href)) {
        trail = href.slice(-1) + trail;
        href = href.slice(0, -1);
      }
      const safeHref = escapeHtml(href);
      out += `<a class="ext-inline-link" href="${safeHref}" target="_blank" rel="noopener noreferrer" data-stop-open="1">${safeHref}</a>`;
      if (trail) out += escapeHtml(trail);
      lastIdx = m.index + m[1].length;
    }
    if (lastIdx < str.length) out += escapeHtml(str.slice(lastIdx));
    return out;
  }

  function getCaseExternalSourceNames(c) {
    if (!c) return [];
    const names = [];
    const seen = new Set();
    const pushName = (raw) => {
      const s = String(raw || '').trim();
      if (s && !seen.has(s.toLowerCase())) { seen.add(s.toLowerCase()); names.push(s); }
    };
    if (Array.isArray(c.externalSources)) {
      for (const s of c.externalSources) pushName(typeof s === 'string' ? s : (s?.name || s?.id));
    }
    if (!names.length && state.externalMap) {
      for (const oneId of getCaseTelegramIds(c)) {
        const ext = state.externalMap.get(String(oneId));
        if (ext && Array.isArray(ext.sources)) {
          for (const s of ext.sources) pushName(s?.name || s?.id);
        }
      }
    }
    if (!names.length && c.inBedolagaUpstream) {
      const bed = (state.externalSources || []).find((s) => s.id === 'bedolaga');
      pushName(bed?.name || 'BEDOLAGA-DEV/VPN-BLACKLIST');
    }
    return names;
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

  function canonicalizeReporterToken(raw, mode = 'auto') {
    const s = String(raw || '').trim();
    if (!s) return '';
    // Explicit prefixes always take priority
    const mGh = s.match(/^gh:(.+)$/i);
    if (mGh) {
      const gh = mGh[1].replace(/^@+/, '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 64);
      return gh || '';
    }
    const mTgId = s.match(/^(?:@?tg:)?(\d{5,15})$/i);
    if (mTgId) return `tg:${mTgId[1]}`;
    const mTgUser = s.match(/^tg:@?([A-Za-z0-9_]{3,64})$/i);
    if (mTgUser) return `tg:@${mTgUser[1]}`;

    const clean = s.replace(/^@+/, '').trim();
    if (!clean || /^(unknown|system)$/i.test(clean)) return '';

    if (mode === 'tg') {
      const u = clean.replace(/[^A-Za-z0-9_]/g, '').slice(0, 64);
      return u.length >= 2 ? `tg:@${u}` : '';
    }
    if (mode === 'github') {
      const gh = clean.replace(/[^A-Za-z0-9-]/g, '').slice(0, 64);
      return gh || '';
    }
    // auto mode: if starts with @ check known GH logins, else treat as TG username
    if (s.startsWith('@')) {
      const low = clean.toLowerCase();
      const knownGh = Boolean(
        Object.keys(state.roles?.assignments || {}).some((k) => k.toLowerCase() === low) ||
        Object.values(state.usersStore?.users || {}).some((u) => String(u?.githubLogin || '').toLowerCase() === low) ||
        (state.user && String(state.user.linkedGithub || state.user.login || '').toLowerCase() === low)
      );
      if (!knownGh) {
        const u = clean.replace(/[^A-Za-z0-9_]/g, '').slice(0, 64);
        return u.length >= 2 ? `tg:@${u}` : '';
      }
    }
    return clean.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  }

  function parseReporterInputTokens(raw, mode = 'tg') {
    const parts = String(raw || '').split(/[\s,;]+/);
    const out = [];
    const seen = new Set();
    for (const p of parts) {
      const tok = canonicalizeReporterToken(p, mode);
      if (!tok) continue;
      const key = tok.toLowerCase();
      if (!seen.has(key)) { seen.add(key); out.push(tok); }
    }
    return out;
  }

  function describeReporter(raw) {
    const tok = String(raw || '').trim();
    const low = tok.toLowerCase();
    const mTgId = tok.match(/^tg:(\d{5,15})$/i);
    if (mTgId) {
      const id = mTgId[1];
      const ios = isIosClient();
      return {
        token: `tg:${id}`,
        key: `tg:${id}`,
        kind: 'tg_id',
        display: `ID ${id}`,
        shortLabel: `ID ${id}`,
        initials: 'TG',
        href: ios ? `tg://user?id=${id}` : `tg://openmessage?user_id=${id}`,
        isDeepLink: true,
        avatarUrl: '',
        isExternalTg: true,
      };
    }
    const mTgUser = tok.match(/^tg:@?([A-Za-z0-9_]{2,64})$/i);
    if (mTgUser) {
      const uname = mTgUser[1];
      return {
        token: `tg:@${uname}`,
        key: `tg:@${uname.toLowerCase()}`,
        kind: 'tg_user',
        display: `@${uname}`,
        shortLabel: `@${uname}`,
        initials: uname.slice(0, 2).toUpperCase(),
        href: `https://t.me/${encodeURIComponent(uname)}`,
        isDeepLink: false,
        avatarUrl: '',
        isExternalTg: true,
      };
    }
    const cleanGh = tok.replace(/^@+/, '');
    const initials = (cleanGh.slice(0, 2) || 'GH').toUpperCase();
    return {
      token: cleanGh,
      key: low.replace(/^@+/, ''),
      kind: 'github',
      display: `@${cleanGh}`,
      shortLabel: `@${cleanGh}`,
      initials,
      href: `https://github.com/${encodeURIComponent(cleanGh)}`,
      isDeepLink: false,
      avatarUrl: `https://github.com/${encodeURIComponent(cleanGh)}.png?size=48`,
      isExternalTg: false,
    };
  }

  function renderReporterAvatarHtml(info, sizeCls = '') {
    if (info.isExternalTg) {
      return `<span class="rep-tg-avatar ${sizeCls}" title="${escapeHtml(info.display)} (Telegram)" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg></span>`;
    }
    return `<img class="rep-gh-avatar ${sizeCls}" src="${escapeHtml(info.avatarUrl)}" alt="" data-fallback-initials="${escapeHtml(info.initials)}" title="${escapeHtml(info.display)}" />`;
  }

  function getCaseReporters(c) {
    if (Array.isArray(c?.reporters) && c.reporters.length) {
      const out = [];
      const seen = new Set();
      for (const raw of c.reporters) {
        const s = String(raw || '').trim();
        if (!s) continue;
        const k = s.toLowerCase();
        if (!seen.has(k)) { seen.add(k); out.push(s); }
      }
      if (out.length) return out;
    }
    return [c?.author || 'DonMatteoVPN'];
  }

  function getCurrentUserReporterKeys() {
    if (!state.user) return new Set();
    const keys = new Set();
    const addKey = (v) => {
      const clean = String(v || '').trim().toLowerCase();
      if (!clean) return;
      keys.add(clean);
      keys.add(clean.replace(/^@+/, ''));
    };
    const gh = state.user.linkedGithub || (state.authMode !== 'telegram' ? state.user.login : '');
    if (gh) addKey(gh);
    if (state.user.login) addKey(state.user.login);
    const tid = String(state.user.telegramId || '').replace(/\D/g, '');
    if (tid) { addKey(tid); addKey(`tg:${tid}`); }
    const uname = String(state.user.username || '').replace(/^@+/, '');
    if (uname) { addKey(`tg:@${uname}`); addKey(`tg:${uname}`); }
    // Also check links.json byGithub
    if (gh && state.links?.byGithub) {
      const rec = Object.entries(state.links.byGithub).find(([k]) => k.toLowerCase() === gh.toLowerCase())?.[1];
      if (rec?.telegramId) addKey(`tg:${String(rec.telegramId).replace(/\D/g, '')}`);
      if (rec?.username) addKey(`tg:@${String(rec.username).replace(/^@+/, '')}`);
    }
    return keys;
  }

  function caseMatchesReporterFilter(c, filterToken) {
    if (!filterToken) return true;
    const targetLow = String(filterToken).trim().toLowerCase();
    const targetNoAt = targetLow.replace(/^@+/, '');
    const targetBare = targetNoAt.replace(/^tg:@?/, '');
    return getCaseReporters(c).some((r) => {
      const rl = String(r).trim().toLowerCase();
      if (rl === targetLow || rl.replace(/^@+/, '') === targetNoAt) return true;
      // Allow matching plain numeric ID or @username against tg: token when searching/filtering
      if (rl === `tg:${targetBare}` || rl === `tg:@${targetBare}`) return true;
      return false;
    });
  }

  function renderReporterChipsHtml(reporters, showRemove = false) {
    return (Array.isArray(reporters) ? reporters : []).map((u) => {
      const info = describeReporter(u);
      const safeTok = escapeHtml(info.token);
      return `
        <span class="reporter-chip-wrap${info.isExternalTg ? ' is-tg' : ''}">
          <a class="reporter-chip${info.isExternalTg ? ' is-tg' : ''}" href="${escapeHtml(info.href)}"${info.isDeepLink ? '' : ' target="_blank" rel="noopener noreferrer"'} title="${info.isExternalTg ? 'Открыть заявителя в Telegram' : 'Открыть профиль на GitHub'}">
            ${renderReporterAvatarHtml(info, 'rep-av-sm')}
            <span>${escapeHtml(info.display)}</span>
            ${info.isExternalTg ? '<span class="rep-tg-tag">TG</span>' : ''}
          </a>
          <button class="reporter-chip-filter" type="button" data-filter-reporter="${safeTok}" title="Показать все жалобы от ${escapeHtml(info.display)}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16" y2="16"/></svg>
          </button>
          ${showRemove ? `<button class="reporter-chip-rm" type="button" data-remove-reporter="${safeTok}" title="Убрать заявителя ${escapeHtml(info.display)}">✕</button>` : ''}
        </span>
      `;
    }).join('');
  }

  function renderReportersMiniHtml(reporters) {
    const list = Array.isArray(reporters) && reporters.length ? reporters : ['DonMatteoVPN'];
    const infos = list.slice(0, 4).map(describeReporter);
    const avatars = infos.map((info) => renderReporterAvatarHtml(info, 'rep-av-stack')).join('');
    const first = infos[0] || describeReporter('DonMatteoVPN');
    const label = list.length === 1
      ? escapeHtml(first.shortLabel)
      : `${escapeHtml(first.shortLabel)} и ещё ${list.length - 1}`;
    const pillClass = list.length > 1 ? 'reporters-pill multi' : 'reporters-pill';
    return `
      <div class="reporters-row">
        <span class="avatar-stack">${avatars}</span>
        <span class="author-name">${label}</span>
        ${list.length > 1 ? `<span class="${pillClass}">Жалоб: ${list.length}</span>` : ''}
      </div>
    `;
  }

  function getCategoryInfo(catId) {
    const cats = state.config?.categories || [];
    const found = cats.find((c) => c.id === catId);
    if (found) return found;
    if (catId === 'appeals') return { id: 'appeals', icon: '🟣', label: 'Апелляция' };
    return { id: catId || 'other', icon: '📎', label: catId || 'Другое' };
  }

  function isSyntheticCaseKey(raw) {
    return /^(?:email|tg)-[a-z0-9._-]{2,64}$/i.test(String(raw || '').trim());
  }

  function isValidCaseKey(raw) {
    const clean = String(raw || '').trim();
    return /^\d{5,15}$/.test(clean) || isSyntheticCaseKey(clean);
  }

  function fnv1aHex(str) {
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    const s = String(str || '');
    for (let i = 0; i < s.length; i += 1) {
      const ch = s.charCodeAt(i);
      h1 ^= ch;
      h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= (ch + i) & 0xff;
      h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
    }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0').slice(0, 4);
  }

  function computeSyntheticCaseKey({ emails = [], usernames = [] } = {}) {
    const cleanEmails = Array.isArray(emails) ? emails.map((e) => String(e || '').trim().toLowerCase()).filter(Boolean) : [];
    if (cleanEmails.length) {
      const primary = cleanEmails[0];
      const localSlug = primary.split('@')[0].replace(/[^a-z0-9_-]/g, '').slice(0, 18) || 'user';
      return `email-${localSlug}-${fnv1aHex(primary)}`;
    }
    const cleanUsers = Array.isArray(usernames) ? usernames.map((u) => sanitizeUsername(u).toLowerCase()).filter(Boolean) : [];
    if (cleanUsers.length) {
      return `tg-${cleanUsers[0].slice(0, 40)}`;
    }
    return '';
  }

  function formatCasePrimaryTitle(c, { htmlMode = false } = {}) {
    const ids = getCaseTelegramIds(c);
    const key = String(c?.telegramId || '');
    if (ids.length) {
      if (!htmlMode) return `Telegram ID ${ids[0]}`;
      const extraIds = ids.length > 1 ? ` <span class="badge badge-orange" title="Связанные ID: ${escapeHtml(ids.join(', '))}">+${ids.length - 1} ID</span>` : '';
      return `Telegram ID <span class="mono-id">${escapeHtml(key || ids[0])}</span>${extraIds}`;
    }
    const em = Array.isArray(c?.emails) && c.emails.length ? String(c.emails[0]) : '';
    const un = Array.isArray(c?.usernames) && c.usernames.length ? `@${String(c.usernames[0]).replace(/^@+/, '')}` : '';
    if (em) {
      return htmlMode
        ? `Email <span class="mono-id">${escapeHtml(em)}</span>`
        : `Email ${em}`;
    }
    if (un) {
      return htmlMode
        ? `Telegram <span class="mono-id">${escapeHtml(un)}</span>`
        : `Telegram ${un}`;
    }
    return htmlMode ? `Кейс <span class="mono-id">${escapeHtml(key)}</span>` : `Кейс ${key}`;
  }

  function parseTelegramIdsInput(raw) {
    const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/);
    const out = [];
    const seen = new Set();
    for (const part of arr) {
      const clean = String(part || '').replace(/\D/g, '');
      if (/^\d{5,15}$/.test(clean) && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }
    return out;
  }

  function parseUsernamesInput(raw) {
    const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/);
    const out = [];
    const seen = new Set();
    for (const part of arr) {
      const clean = sanitizeUsername(part);
      const low = clean.toLowerCase();
      if (clean.length >= 3 && !seen.has(low)) {
        seen.add(low);
        out.push(clean);
      }
    }
    return out;
  }

  function parseMixedAccountsInput(raw) {
    const tokens = String(raw || '').split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
    const telegramIds = [];
    const usernames = [];
    const seenIds = new Set();
    const seenUsers = new Set();
    for (const t of tokens) {
      if (/^\d{5,15}$/.test(t)) {
        if (!seenIds.has(t)) { seenIds.add(t); telegramIds.push(t); }
      } else {
        const u = sanitizeUsername(t);
        if (u.length >= 3 && !/^\d+$/.test(u) && !seenUsers.has(u.toLowerCase())) {
          seenUsers.add(u.toLowerCase());
          usernames.push(u);
        }
      }
    }
    return { telegramIds, usernames };
  }

  function getCaseTelegramIds(c) {
    if (!c) return [];
    return parseTelegramIdsInput([c.telegramId, ...(Array.isArray(c.telegramIds) ? c.telegramIds : [])]);
  }

  function parseEmailsInput(raw) {
    const out = new Set();
    for (const part of String(raw || '').split(/[\s,;]+/)) {
      const em = part.trim().toLowerCase();
      if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(em) && em.length <= 120) out.add(em);
    }
    return Array.from(out);
  }

  function sanitizeUsername(raw) {
    return String(raw || '').replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 64);
  }

  function buildFolderPath(category, tgId, username) {
    const raw = String(tgId || '').trim();
    const cleanId = /^\d{5,15}$/.test(raw)
      ? raw
      : (isSyntheticCaseKey(raw) ? raw.toLowerCase() : (raw.replace(/\D/g, '') || '000000000'));
    const cleanUser = sanitizeUsername(username);
    return `evidence/${category || 'other'}/${cleanUser ? `${cleanId}_${cleanUser}` : cleanId}`;
  }

  function canonicalProofKey(rawItem) {
    let val = String(rawItem || '').trim();
    if (!val) return '';
    val = val.replace(/^\/+(?=evidence\/)/i, '');
    const rawRx = new RegExp(`^https?:\\/\\/raw\\.githubusercontent\\.com\\/${String(state.repoFull || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\/(?:refs\\/heads\\/)?main\\/(evidence\\/[^?#\\s]+)`, 'i');
    const m = val.match(rawRx);
    if (m) return m[1];
    const genericEv = val.match(/^https?:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/(?:refs\/heads\/)?main\/(evidence\/[^?#\s]+)/i);
    if (genericEv && /^evidence\//i.test(genericEv[1])) return genericEv[1];
    return val.replace(/\/+$/, '');
  }

  function dedupeProofRefs(items) {
    const byKey = new Map();
    for (const raw of (Array.isArray(items) ? items : [])) {
      const val = String(raw || '').trim();
      if (!val) continue;
      const key = canonicalProofKey(val);
      if (!key) continue;
      if (!byKey.has(key)) {
        byKey.set(key, key.startsWith('evidence/') ? key : val);
      } else {
        const cur = byKey.get(key);
        if (!cur.startsWith('evidence/') && key.startsWith('evidence/')) byKey.set(key, key);
      }
    }
    return Array.from(byKey.values());
  }

  function resolveProofUrl(rawItem) {
    const key = canonicalProofKey(rawItem);
    const val = key.startsWith('evidence/') ? key : String(rawItem || '').trim();
    if (val.startsWith('evidence/')) {
      return state.vpsMode ? `/${val}` : `https://raw.githubusercontent.com/${state.repoFull}/main/${val}`;
    }
    return val;
  }
  async function detectVpsRuntime() {
    // On GitHub Pages (*.github.io), stay 100% in pure GitHub mode with zero extra requests!
    if (/\.github\.io$/i.test(window.location.hostname || '')) {
      state.vpsMode = false;
      return false;
    }
    try {
      const res = await fetch('/api/vps/info', { cache: 'no-store' });
      if (!res.ok) return false;
      const data = await res.json();
      if (data && data.ok && data.mode === 'vps') {
        state.vpsMode = true;
        state.vpsInfo = data;
        return true;
      }
    } catch {}
    state.vpsMode = false;
    return false;
  }

  async function vpsApi(path, options = {}) {
    const method = String(options.method || 'GET').toUpperCase();
    const res = await fetch(path, {
      cache: method === 'GET' ? 'no-store' : 'default',
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.error || `VPS API HTTP ${res.status}`);
    return data;
  }

  function connectVpsRealtimeStream() {
    if (!state.vpsMode || typeof EventSource === 'undefined') return;
    if (state.vpsEventSource) { try { state.vpsEventSource.close(); } catch {} }
    try {
      const es = new EventSource('/api/vps/events');
      state.vpsEventSource = es;
      es.onmessage = async (ev) => {
        try {
          const msg = JSON.parse(ev.data || '{}');
          if (!msg || !msg.type || msg.type === 'connected') return;

          if (msg.type === 'comment_created' && state.activeThreadContext && Number(msg.issueNumber) === Number(state.activeThreadContext.issueNum)) {
            const listEl = $('threadCommentsList');
            if (listEl && msg.comment) {
              const cid = String(msg.comment.id || '');
              if (!cid || !listEl.querySelector(`[data-comment-id="${cid}"]`)) {
                if (listEl.querySelector('.muted') && !listEl.querySelector('.comment-item')) {
                  listEl.innerHTML = renderSingleCommentHtml(msg.comment);
                } else {
                  listEl.insertAdjacentHTML('beforeend', renderSingleCommentHtml(msg.comment));
                }
                bindLightboxOn(listEl);
              }
            }
            if (msg.telegramId && String(msg.telegramId) === String(state.activeThreadContext.tgId)) {
              syncLiveThreadData(msg.telegramId, msg.issueNumber, state.activeThreadContext.quorum, state.activeThreadContext.isAppeal, false);
            }
            return;
          }

          if (msg.type === 'votes_updated' && state.activeThreadContext && Number(msg.issueNumber) === Number(state.activeThreadContext.issueNum)) {
            syncLiveThreadData(state.activeThreadContext.tgId, msg.issueNumber, state.activeThreadContext.quorum, state.activeThreadContext.isAppeal, false);
            return;
          }

          if (msg.type === 'case_deleted') {
            await loadAllData();
            if (state.activeThreadContext && String(msg.telegramId) === String(state.activeThreadContext.tgId)) {
              navigateTo('/feed');
            } else if (!$('view-feed')?.classList.contains('hidden')) {
              renderFeed();
            }
            return;
          }
          if (msg.type === 'case_updated' || msg.type === 'feed_updated' || msg.type === 'config_updated') {
            await loadAllData();
            refreshPortalPriorityAlerts();
            if (!$('view-feed')?.classList.contains('hidden')) renderFeed();
            if (state.activeThreadContext && !$('view-thread')?.classList.contains('hidden') && (!msg.telegramId || String(msg.telegramId) === String(state.activeThreadContext.tgId))) {
              renderThreadPage(state.activeThreadContext.tgId, false);
            }
            return;
          }

          if (msg.type === 'requests_updated') {
            refreshPortalPriorityAlerts();
            if (!$('view-roles')?.classList.contains('hidden')) {
            if (state.canApproveRoleRequests) loadPendingRoleRequests();
            if (state.canApproveSourceRequests) loadPendingSourceRequests();
            }
          }
        } catch {}
      };
    } catch {}
  }


  function isImageProof(url) {
    return /\.(png|jpe?g|webp|gif|bmp)(\?.*)?$/i.test(url) ||
      /github\.com\/user-attachments\/assets|user-images\.githubusercontent\.com/i.test(url);
  }

  async function copyTextReliable(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
        return true;
      } catch { return false; }
    }
  }

  async function fetchTextSafe(localPath, rawFallbackPath) {
    const bust = `t=${Date.now()}`;
    if (state.vpsMode) {
      try {
        const resLocal = await fetch(`/${String(localPath).replace(/^\/+/, '')}?${bust}`, { cache: 'no-store' });
        if (resLocal.ok) return (await resLocal.text()).replace(/^\uFEFF/, '');
      } catch {}
      return null;
    }

    // For authenticated GitHub users, read mutable small repo JSONs directly from GitHub Contents API
    // (ZERO Fastly 5-minute CDN lag — updates appear in < 1 second after commit!)
    if (
      rawFallbackPath &&
      !rawFallbackPath.startsWith('https://') &&
      state.token &&
      state.authMode !== 'telegram' &&
      /^(data\/|extension\/version\.json$)/i.test(rawFallbackPath)
    ) {
      try {
        const apiUrl = `https://api.github.com/repos/${state.repoFull}/contents/${rawFallbackPath}?ref=main&_=${Date.now()}`;
        const resApi = await fetch(apiUrl, {
          cache: 'no-store',
          headers: {
            Accept: 'application/vnd.github.raw+json',
            Authorization: `Bearer ${state.token}`,
          },
        });
        if (resApi.ok) return (await resApi.text()).replace(/^\uFEFF/, '');
        if (resApi.status === 404) return null;
      } catch {}
    }

    // Fallback to raw.githubusercontent.com (guests / large feeds)
    if (rawFallbackPath) {
      try {
        const url = rawFallbackPath.startsWith('https://')
          ? `${rawFallbackPath}?${bust}`
          : `https://raw.githubusercontent.com/${state.repoFull}/main/${rawFallbackPath}?${bust}`;
        const resRaw = await fetch(url, { cache: 'no-store' });
        if (resRaw.ok) return (await resRaw.text()).replace(/^\uFEFF/, '');
      } catch {}
    }
    try {
      const res = await fetch(`${localPath}?${bust}`, { cache: 'no-store' });
      if (res.ok) return (await res.text()).replace(/^\uFEFF/, '');
    } catch {}
    return null;
  }

  async function fetchJsonSafe(localPath, rawFallbackPath) {
    const txt = await fetchTextSafe(localPath, rawFallbackPath);
    if (!txt) return null;
    try { return JSON.parse(txt); } catch { return null; }
  }

  async function ghApi(endpoint, options = {}) {
    let url = endpoint.startsWith('https://') ? endpoint : `https://api.github.com${endpoint}`;
    const method = String(options.method || 'GET').toUpperCase();
    if (method === 'GET' && !(state.token && state.authMode !== 'telegram')) {
      const proxied = await tryProxyReadOnlyGithubEndpoint(endpoint).catch(() => null);
      if (proxied !== null) return proxied;
      if (Date.now() < ghAnonRateLimitedUntil && /\/issues(\?|\/|$)/.test(url)) return [];
    }
    // Bust GitHub Contents API 60s edge cache on all GET /contents/ calls so SHA is always live!
    if (method === 'GET' && /\/contents\//.test(url) && !/[?&](_|_cb)=/.test(url)) {
      url += `${url.includes('?') ? '&' : '?'}ref=main&_=${Date.now()}`;
    }
    const headers = {
      Accept: 'application/vnd.github+json',
      ...(state.token && state.authMode !== 'telegram' ? { Authorization: `Bearer ${state.token}` } : {}),
      ...(options.headers || {}),
    };
    const res = await fetch(url, { cache: method === 'GET' ? 'no-store' : 'default', ...options, headers });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch {}
    if (!res.ok) {
      if (res.status === 403 && method === 'GET' && /\/issues(\?|\/|$)/.test(url) && !(state.token && state.authMode !== 'telegram')) {
        ghAnonRateLimitedUntil = Date.now() + 10 * 60_000;
        return [];
      }
      const e = new Error(json?.message || `GitHub API HTTP ${res.status}`);
      e.status = res.status;
      throw e;
    }
    return json;
  }

  async function commitRepoJsonWithRetry({ repoPath, defaultValue = null, mutate, message, maxRetries = 4 }) {
    let lastErr = null;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      let currentObj = null;
      let fileSha = null;
      try {
        const f = await ghApi(`/repos/${state.repoFull}/contents/${repoPath}?ref=main&_cb=${Date.now()}_${attempt}`);
        fileSha = f?.sha || null;
        currentObj = JSON.parse(decodeUtf8Base64(f.content).replace(/^\uFEFF/, ''));
      } catch (readErr) {
        if (readErr && readErr.status && readErr.status !== 404) throw readErr;
        if (defaultValue === null) throw readErr;
        currentObj = JSON.parse(JSON.stringify(defaultValue));
      }

      const nextObj = await mutate(currentObj);
      if (nextObj === null) return currentObj;

      try {
        await ghApi(`/repos/${state.repoFull}/contents/${repoPath}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: typeof message === 'function' ? message(nextObj) : message,
            content: encodeUtf8Base64(JSON.stringify(nextObj, null, 2) + '\n'),
            ...(fileSha ? { sha: fileSha } : {}),
            branch: 'main',
          }),
        });
        return nextObj;
      } catch (putErr) {
        lastErr = putErr;
        const msg = String(putErr?.message || '');
        const isShaConflict = putErr?.status === 409 || putErr?.status === 422 || /is at [0-9a-f]{40} but expected|does not match/i.test(msg);
        if (!isShaConflict || attempt >= maxRetries) throw putErr;
        await new Promise((r) => setTimeout(r, 260 * (attempt + 1)));
      }
    }
    throw lastErr;
  }

  let ghAnonRateLimitedUntil = 0;

  async function tryProxyReadOnlyGithubEndpoint(endpoint) {
    const hasGhToken = Boolean(state.token && state.authMode !== 'telegram');
    if (hasGhToken) return null;
    const tgBase = getTelegramBackendUrl();
    if (!tgBase) return null;
    const ep = String(endpoint || '');

    // 1. /repos/<owner>/<repo>/issues?state=...&labels=...&per_page=...
    const mIss = ep.match(/\/issues(?:\?([^#]*))?$/);
    if (mIss && !/\/issues\/\d+/.test(ep)) {
      const qs = mIss[1] ? `?${mIss[1]}` : '';
      const r = await fetch(`${tgBase}/api/issues${qs}`, { cache: 'no-store' });
      if (r.ok) {
        const d = await r.json().catch(() => null);
        if (Array.isArray(d?.issues)) return d.issues;
        if (Array.isArray(d)) return d;
      }
      return [];
    }

    // 2. /repos/<owner>/<repo>/issues/<num>/comments?...
    const mCom = ep.match(/\/issues\/(\d+)\/comments(?:\?([^#]*))?$/);
    if (mCom) {
      const p = new URLSearchParams(mCom[2] || '');
      p.set('issue', mCom[1]);
      const r = await fetch(`${tgBase}/api/issue-comments?${p.toString()}`, { cache: 'no-store' });
      if (r.ok) {
        const d = await r.json().catch(() => null);
        if (Array.isArray(d?.items)) return d.items;
      }
      return [];
    }

    // 3. /repos/<owner>/<repo>/issues/<num>/reactions?...
    const mRea = ep.match(/\/issues\/(\d+)\/reactions(?:\?([^#]*))?$/);
    if (mRea) {
      const p = new URLSearchParams(mRea[2] || '');
      p.set('issue', mRea[1]);
      const r = await fetch(`${tgBase}/api/issue-reactions?${p.toString()}`, { cache: 'no-store' });
      if (r.ok) {
        const d = await r.json().catch(() => null);
        if (Array.isArray(d?.items)) return d.items;
      }
      return [];
    }
    return null;
  }

  // ETag-aware GET for background live polling: proxies via Telegram Auth server when no GitHub token is active!
  async function ghApiConditional(endpoint) {
    const proxied = await tryProxyReadOnlyGithubEndpoint(endpoint).catch(() => null);
    if (proxied !== null) {
      const prevJson = state.etagCache.get(`proxy:${endpoint}`)?.json || '';
      const nextJson = JSON.stringify(proxied);
      state.etagCache.set(`proxy:${endpoint}`, { json: nextJson, data: proxied });
      return { modified: nextJson !== prevJson, data: proxied };
    }

    const hasGhToken = Boolean(state.token && state.authMode !== 'telegram');
    const url = endpoint.startsWith('https://') ? endpoint : `https://api.github.com${endpoint}`;
    const cached = state.etagCache.get(url);
    if (!hasGhToken && Date.now() < ghAnonRateLimitedUntil) {
      return { modified: false, data: cached?.data || [] };
    }
    const headers = {
      Accept: 'application/vnd.github+json',
      ...(hasGhToken ? { Authorization: `Bearer ${state.token}` } : {}),
      ...(hasGhToken && cached?.etag ? { 'If-None-Match': cached.etag } : {}),
    };
    const res = await fetch(url, { cache: 'no-store', headers });
    if (res.status === 304 && cached) {
      return { modified: false, data: cached.data };
    }
    if (res.status === 403 && !hasGhToken) {
      ghAnonRateLimitedUntil = Date.now() + 10 * 60_000;
      return { modified: false, data: cached?.data || [] };
    }
    if (!res.ok) throw new Error(`GitHub API HTTP ${res.status}`);
    const data = await res.json();
    const etag = res.headers.get('etag');
    if (etag) state.etagCache.set(url, { etag, data });
    return { modified: true, data };
  }

  function invalidateEtagFor(substr) {
    for (const k of Array.from(state.etagCache.keys())) {
      if (k.includes(substr)) state.etagCache.delete(k);
    }
  }


  const OPT_CASES_KEY = 'dm_opt_cases_v64';

  function loadOptimisticCases() {
    try {
      const raw = JSON.parse(sessionStorage.getItem(OPT_CASES_KEY) || '{}');
      const now = Date.now();
      const valid = {};
      for (const [k, v] of Object.entries(raw || {})) {
        if (v && v._exp && now < v._exp) valid[k] = v;
      }
      return valid;
    } catch { return {}; }
  }

  function saveOptimisticCase(caseObj) {
    if (!caseObj || !caseObj.telegramId) return;
    try {
      const cur = loadOptimisticCases();
      cur[String(caseObj.telegramId)] = { ...caseObj, isOptimistic: true, _exp: Date.now() + 10 * 60_000 };
      sessionStorage.setItem(OPT_CASES_KEY, JSON.stringify(cur));
    } catch {}
  }

  function recomputeIndexStatsFromCases(casesArr) {
    const arr = Array.isArray(casesArr) ? casesArr : [];
    state.index = {
      ...(state.index || {}),
      cases: arr,
      stats: {
        ...(state.index?.stats || {}),
        totalCases: arr.length,
        pending: arr.filter((x) => x.status === 'PENDING').length,
        appealed: arr.filter((x) => x.status === 'APPEALED').length,
        banned: arr.filter((x) => x.status === 'BANNED').length,
        unbanned: arr.filter((x) => x.status === 'UNBANNED').length,
        rejected: arr.filter((x) => x.status === 'REJECTED').length,
      },
    };
  }

  const OPT_VERDICTS_KEY = 'dm_opt_verdicts_v64';
  const OPT_DELETED_KEY = 'dm_opt_deleted_v65';

  function loadOptimisticDeletedIds() {
    try {
      const raw = JSON.parse(sessionStorage.getItem(OPT_DELETED_KEY) || '{}');
      const now = Date.now();
      const out = new Set();
      for (const [k, exp] of Object.entries(raw || {})) {
        if (exp && now < exp) out.add(String(k));
      }
      return out;
    } catch { return new Set(); }
  }

  function markOptimisticDeleted(idList) {
    try {
      const raw = JSON.parse(sessionStorage.getItem(OPT_DELETED_KEY) || '{}');
      const exp = Date.now() + 10 * 60_000;
      for (const id of parseTelegramIdsInput(idList)) {
        raw[id] = exp;
        state.liveOverlays.delete(id);
      }
      sessionStorage.setItem(OPT_DELETED_KEY, JSON.stringify(raw));

      // Remove from optimistic cases & verdicts too
      const oc = loadOptimisticCases();
      const ov = loadOptimisticVerdicts();
      for (const id of parseTelegramIdsInput(idList)) {
        delete oc[id];
        delete ov[id];
      }
      sessionStorage.setItem(OPT_CASES_KEY, JSON.stringify(oc));
      sessionStorage.setItem(OPT_VERDICTS_KEY, JSON.stringify(ov));
    } catch {}
  }

  function loadOptimisticVerdicts() {
    try {
      const raw = JSON.parse(sessionStorage.getItem(OPT_VERDICTS_KEY) || '{}');
      const now = Date.now();
      const valid = {};
      for (const [k, v] of Object.entries(raw || {})) {
        if (v && v._exp && now < v._exp) valid[k] = v;
      }
      return valid;
    } catch { return {}; }
  }

  function saveOptimisticVerdict(tgId, verdictPatch) {
    const id = String(tgId || '').replace(/\D/g, '');
    if (!id) return;
    try {
      const cur = loadOptimisticVerdicts();
      cur[id] = { ...verdictPatch, _exp: Date.now() + 10 * 60_000 };
      sessionStorage.setItem(OPT_VERDICTS_KEY, JSON.stringify(cur));
      // Also update cached optimistic case if present
      const optCases = loadOptimisticCases();
      if (optCases[id]) {
        optCases[id] = {
          ...optCases[id],
          status: verdictPatch.status,
          activeIssue: null,
          hadPastBan: Boolean(optCases[id].hadPastBan || verdictPatch.status === 'BANNED'),
          lastVerdict: verdictPatch.lastVerdict || optCases[id].lastVerdict,
          updatedAt: verdictPatch.updatedAt || new Date().toISOString(),
        };
        sessionStorage.setItem(OPT_CASES_KEY, JSON.stringify(optCases));
      }
    } catch {}
  }

  function applyOptimisticVerdictsToCases(casesArr) {
    const verdicts = loadOptimisticVerdicts();
    const keys = Object.keys(verdicts);
    if (!keys.length) return casesArr;
    return (Array.isArray(casesArr) ? casesArr : []).map((c) => {
      const v = verdicts[String(c.telegramId)];
      if (!v) return c;
      const caseMs = Date.parse(c.updatedAt || '') || 0;
      const verdMs = Date.parse(v.updatedAt || '') || 0;
      if (verdMs >= caseMs - 2000) {
        return {
          ...c,
          status: v.status,
          activeIssue: v.activeIssue !== undefined ? v.activeIssue : null,
          hadPastBan: Boolean(c.hadPastBan || v.status === 'BANNED'),
          lastVerdict: v.lastVerdict || c.lastVerdict,
          reporters: Array.isArray(v.reporters) ? v.reporters : c.reporters,
          reporterCount: Array.isArray(v.reporters) ? v.reporters.length : c.reporterCount,
          timeline: v.timelineEvent
            ? [...(Array.isArray(c.timeline) ? c.timeline : []), v.timelineEvent]
            : c.timeline,
          timelineCount: Math.max(c.timelineCount || 0, (c.timelineCount || 0) + (v.timelineEvent ? 1 : 0)),
          updatedAt: v.updatedAt,
        };
      }
      return c;
    });
  }

  function notifyExtensionDataChanged() {
    try {
      window.postMessage({ source: 'dm-portal', type: 'PORTAL_DATA_CHANGED' }, window.location.origin);
    } catch {}
  }

  function recordLiveOverlay(tgId, patch) {
    const id = String(tgId || '').replace(/\D/g, '');
    if (!id) return;
    const prev = state.liveOverlays.get(id) || { evidence: [], reporters: [], emails: [], telegramIds: [], usernames: [], comments: [], additions: [] };
    const next = {
      evidence: dedupeProofRefs([...prev.evidence, ...(patch.evidence || [])]),
      reporters: Array.from(new Set([...prev.reporters, ...(patch.reporters || [])])),
      emails: Array.from(new Set([...prev.emails, ...(patch.emails || [])])),
      telegramIds: parseTelegramIdsInput([...prev.telegramIds, ...(patch.telegramIds || [])]),
      usernames: parseUsernamesInput([...prev.usernames, ...(patch.usernames || [])]),
      comments: [...prev.comments, ...(patch.comments || [])],
      additions: [...(prev.additions || []), ...(patch.additions || [])],
    };
    state.liveOverlays.set(id, next);
  }

  function extractProofsAndMetaFromComments(comments) {
    const extraProofs = [];
    const extraReporters = [];
    const extraEmails = [];
    const extraTelegramIds = [];
    const extraUsernames = [];
    const extraAdditions = [];
    for (const c of (Array.isArray(comments) ? comments : [])) {
      const login = String(c?.user?.login || '').trim();
      const body = String(c?.body || '');
      const pm = body.match(/<!--\s*DM_PROOF_ADDITION\s*([\s\S]*?)\s*-->/);
      if (pm) {
        try {
          const parsed = JSON.parse(pm[1]);
          const actor = String(parsed.actor || login || '').trim();
          if (parsed.isComplaint !== false && actor) extraReporters.push(actor);
          for (const u of [...(parsed.repoFiles || []), ...(parsed.evidence || [])]) {
            if (u) extraProofs.push(String(u).trim());
          }
          for (const em of (parsed.emails || [])) {
            if (em) extraEmails.push(String(em).trim().toLowerCase());
          }
          const addIds = parseTelegramIdsInput(parsed.telegramIds || []);
          const addUsers = parseUsernamesInput(parsed.usernames || []);
          for (const aid of addIds) extraTelegramIds.push(aid);
          for (const au of addUsers) extraUsernames.push(au);
          const noteStr = String(parsed.note || '').trim();
          const addEmails = (parsed.emails || []).map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);
          if (noteStr || addIds.length || addUsers.length || addEmails.length) {
            extraAdditions.push({
              key: `comment:${c?.id || `${actor}:${c?.created_at || ''}`}`,
              actor: actor || 'member',
              at: c?.created_at || '',
              note: noteStr,
              telegramIds: addIds,
              usernames: addUsers,
              emails: addEmails,
            });
          }
        } catch {}
      } else if (/(github\.com\/user-attachments\/assets|user-images\.githubusercontent\.com)/i.test(body)) {
        if (login) extraReporters.push(login);
        for (const u of (body.match(/https?:\/\/[^\s)>"']+/g) || [])) extraProofs.push(u);
      }
    }
    return {
      extraProofs: dedupeProofRefs(extraProofs),
      extraReporters: Array.from(new Set(extraReporters)),
      extraEmails: Array.from(new Set(extraEmails)),
      extraTelegramIds: parseTelegramIdsInput(extraTelegramIds),
      extraUsernames: parseUsernamesInput(extraUsernames),
      extraAdditions,
    };
  }

  function collectCaseAdditions(fullCase, extraAdditions = []) {
    const out = [];
    const seen = new Set();
    const pushItem = (it) => {
      if (!it) return;
      const actor = String(it.actor || 'member').replace(/^@+/, '').trim();
      const note = String(it.note || '').trim();
      const tgIds = parseTelegramIdsInput(it.telegramIds || []);
      const uNames = parseUsernamesInput(it.usernames || []);
      const ems = Array.from(new Set((it.emails || []).map((x) => String(x || '').trim().toLowerCase()).filter(Boolean)));
      if (!note && !tgIds.length && !uNames.length && !ems.length) return;
      if (note === 'Добавлены новые доказательства в закрытую ветку' && !tgIds.length && !uNames.length && !ems.length) return;
      const normKey = `${actor.toLowerCase()}::${note.replace(/\s+/g, ' ').trim().toLowerCase()}`;
      if (seen.has(normKey)) return;
      seen.add(normKey);
      out.push({ actor, at: it.at || '', note, telegramIds: tgIds, usernames: uNames, emails: ems });
    };
    for (const ev of (Array.isArray(fullCase?.timeline) ? fullCase.timeline : [])) {
      if (!ev || (ev.type !== 'REPORT_MERGED' && ev.type !== 'PROOF_ADDED')) continue;
      pushItem({ actor: ev.actor, at: ev.at, note: ev.note, telegramIds: ev.telegramIds, usernames: ev.usernames, emails: ev.emails });
    }
    for (const it of (Array.isArray(extraAdditions) ? extraAdditions : [])) pushItem(it);
    return out;
  }

  function renderSummaryAdditionsHtml(additions) {
    const list = Array.isArray(additions) ? additions : [];
    if (!list.length) return '';
    return `
      <div class="proof-additions-box">
        <div class="proof-additions-title">Дополнения к описанию (${list.length})</div>
        ${list.map((it) => `
          <div class="proof-addition-item">
            <div class="proof-addition-head">
              <strong>@${escapeHtml(it.actor || 'member')}</strong>
              ${it.at ? `<span class="muted" style="font-size:11.5px;">${formatDate(it.at)}</span>` : ''}
            </div>
            ${it.note ? `<div class="proof-addition-text">${linkifySafeHtml(it.note)}</div>` : ''}
            ${(it.telegramIds?.length || it.usernames?.length || it.emails?.length) ? `
              <div class="proof-addition-meta">
                ${it.telegramIds?.length ? `<span class="badge badge-orange">Доп. ID: ${escapeHtml(it.telegramIds.join(', '))}</span>` : ''}
                ${it.usernames?.length ? `<span class="badge badge-blue">Доп. @: ${escapeHtml(it.usernames.map((u) => `@${u}`).join(', '))}</span>` : ''}
                ${it.emails?.length ? `<span class="badge badge-purple">Email: ${escapeHtml(it.emails.join(', '))}</span>` : ''}
              </div>
            ` : ''}
          </div>
        `).join('')}
      </div>
    `;
  }

  function stopLivePolling() {
    if (state.livePollTimer) {
      clearInterval(state.livePollTimer);
      state.livePollTimer = null;
    }
  }

  function buildFeedCasesSignature(casesArr) {
    return (Array.isArray(casesArr) ? casesArr : [])
      .map((c) => {
        const idsLen = getCaseTelegramIds(c).length;
        return `${c.telegramId}:${c.status}:${c.updatedAt || ''}:${c.lastVerdict?.note || ''}:${c.lastVerdict?.at || ''}:${c.evidenceCount || 0}:${c.commentCount || 0}:${idsLen}`;
      })
      .sort()
      .join('|');
  }

  function buildCaseThreadSignature(c) {
    if (!c) return '';
    return `${c.telegramId}:${c.status}:${c.updatedAt || ''}:${c.lastVerdict?.type || ''}:${c.lastVerdict?.note || ''}:${c.lastVerdict?.at || ''}:${(c.evidence || []).length}:${getCaseTelegramIds(c).join(',')}:${(c.activeIssue?.number || '')}`;
  }

  function isUserTypingInThread() {
    const el = document.activeElement;
    if (!el) return false;
    const id = String(el.id || '');
    if (['commentTextarea', 'editVerdictNoteInput', 'adminReasonInput', 'reopenReasonInput', 'inlineProofNote', 'inlineProofAccounts', 'inlineProofEmail', 'addReporterInput'].includes(id)) return true;
    const editForm = $('editVerdictNoteForm');
    if (editForm && !editForm.classList.contains('hidden')) return true;
    const repPanel = $('editReportersPanel');
    if (repPanel && !repPanel.classList.contains('hidden')) return true;
    return false;
  }

  function startThreadLivePolling(tgId, issueNum, quorum, isAppeal, initialCaseSig = '') {
    stopLivePolling();
    const cleanId = String(tgId || '');
    state.activeThreadContext = { tgId: cleanId, issueNum: issueNum || null, quorum, isAppeal, lastCaseSig: initialCaseSig || '' };
    if (state.vpsMode) return;

    const intervalMs = state.token ? 12000 : 35000;
    state.livePollTimer = setInterval(async () => {
      const isMiniAppView = document.body.classList.contains('tg-miniapp') || Boolean(window.Telegram?.WebApp?.initData);
      if (!isMiniAppView && document.visibilityState !== 'visible') return;
      if ($('view-thread')?.classList.contains('hidden')) { stopLivePolling(); return; }
      if (!state.activeThreadContext || String(state.activeThreadContext.tgId) !== cleanId) return;
      if (issueNum) {
        await syncLiveThreadData(cleanId, issueNum, quorum, isAppeal, true);
      }
      try {
        const freshCase = await fetchJsonSafe(`data/cases/${cleanId}.json`, `data/cases/${cleanId}.json`);
        if (freshCase && freshCase.telegramId) {
          const nextSig = buildCaseThreadSignature(freshCase);
          if (nextSig && state.activeThreadContext.lastCaseSig && nextSig !== state.activeThreadContext.lastCaseSig) {
            state.activeThreadContext.lastCaseSig = nextSig;
            const optVerds = loadOptimisticVerdicts();
            const vObj = optVerds[cleanId];
            const freshMs = Date.parse(freshCase.updatedAt || '') || 0;
            const verdMs = vObj ? (Date.parse(vObj.updatedAt || '') || 0) : 0;
            if (!vObj || freshMs >= verdMs - 1000) {
              const nextCases = (state.index.cases || []).map((x) => String(x.telegramId) === cleanId ? {
                ...x,
                status: freshCase.status,
                activeIssue: freshCase.activeIssue || null,
                hadPastBan: Boolean(freshCase.hadPastBan || x.hadPastBan || freshCase.status === 'BANNED'),
                lastVerdict: freshCase.lastVerdict || x.lastVerdict,
                telegramIds: getCaseTelegramIds(freshCase),
                usernames: freshCase.usernames || x.usernames,
                evidenceCount: Math.max(x.evidenceCount || 0, (freshCase.evidence || []).length),
                updatedAt: freshCase.updatedAt || x.updatedAt,
              } : x);
              recomputeIndexStatsFromCases(nextCases);
              renderSidebarAndStats();
              if (!isUserTypingInThread()) {
                await renderThreadPage(cleanId, Boolean(state.activeIsExternalRoute));
              }
            }
          } else if (!state.activeThreadContext.lastCaseSig) {
            state.activeThreadContext.lastCaseSig = nextSig;
          }
        }
      } catch {}
    }, intervalMs);
  }

  function startFeedLivePolling() {
    stopLivePolling();
    state.activeThreadContext = null;
    if (state.vpsMode) return;
    let lastFeedSig = buildFeedCasesSignature(state.index?.cases || []);
    const intervalMs = state.token ? 18000 : 45000;
    state.livePollTimer = setInterval(async () => {
      const isMiniAppView = document.body.classList.contains('tg-miniapp') || Boolean(window.Telegram?.WebApp?.initData);
      if (!isMiniAppView && document.visibilityState !== 'visible') return;
      if ($('view-feed')?.classList.contains('hidden')) { stopLivePolling(); return; }
      let changed = false;
      try {
        const freshIdx = await fetchJsonSafe('data/index.json', 'data/index.json');
        if (freshIdx && Array.isArray(freshIdx.cases)) {
          const delSet = loadOptimisticDeletedIds();
          const cleaned = freshIdx.cases.filter((c) => !delSet.has(String(c.telegramId)) && !isExternalOnlyUnbanRecord(c));
          const mergedWithOpt = applyOptimisticVerdictsToCases(cleaned);
          const nextSig = buildFeedCasesSignature(mergedWithOpt);
          if (nextSig !== lastFeedSig) {
            lastFeedSig = nextSig;
            state.index = { ...freshIdx, cases: mergedWithOpt };
            recomputeIndexStatsFromCases(mergedWithOpt);
            changed = true;
          }
        }
      } catch {}
      try {
        const res = await ghApiConditional(`/repos/${state.repoFull}/issues?state=open&per_page=100`);
        if (res.modified && Array.isArray(res.data)) {
          mergeLiveIssuesIntoIndex(res.data);
          lastFeedSig = buildFeedCasesSignature(state.index?.cases || []);
          changed = true;
        }
      } catch {}
      if (changed) {
        renderSidebarAndStats();
        renderFeed();
        refreshPortalPriorityAlerts();
      }
    }, intervalMs);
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
  // Adaptive Sidebar Toggle
  // ---------------------------------------------------------------------------
  function isMobileViewport() { return window.innerWidth <= 860; }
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
          canManageCategories: Boolean(d.canManageCategories ?? prev.canManageCategories ?? d.canManageRoles),
          canManageSources: Boolean(d.canManageSources ?? prev.canManageSources ?? d.canManageRoles),
          canManageSettings: Boolean(d.canManageSettings ?? prev.canManageSettings ?? d.canManageRoles),
          canApproveRoleRequests: Boolean(d.canApproveRoleRequests ?? prev.canApproveRoleRequests ?? d.canManageRoles),
          canApproveSourceRequests: Boolean(d.canApproveSourceRequests ?? prev.canApproveSourceRequests ?? d.canManageRoles),
          canDirectUnban: Boolean(d.canDirectUnban ?? prev.canDirectUnban ?? d.canManageRoles),
          canBulkUnban: Boolean(d.canBulkUnban ?? prev.canBulkUnban ?? d.canManageRoles),
          canEditVerdictComment: Boolean(d.canEditVerdictComment ?? prev.canEditVerdictComment ?? d.canManageRoles),
          canManageUsers: Boolean(d.canManageUsers ?? prev.canManageUsers ?? d.canManageRoles),
          canBanUsers: Boolean(d.canBanUsers ?? prev.canBanUsers ?? d.canManageRoles),
          canModerateForum: Boolean(d.canModerateForum ?? prev.canModerateForum ?? d.canManageRoles),
          canPinTopics: Boolean(d.canPinTopics ?? prev.canPinTopics ?? d.canManageRoles),
          canManageForumCategories: Boolean(d.canManageForumCategories ?? prev.canManageForumCategories ?? d.canManageRoles),
          canAccessPrivateForum: Boolean(d.canAccessPrivateForum ?? prev.canAccessPrivateForum ?? d.canManageRoles),
          assignableRoles: Array.isArray(d.assignableRoles)
            ? Array.from(new Set(d.assignableRoles.map((x) => String(x).toLowerCase()).filter(Boolean)))
            : (Array.isArray(prev.assignableRoles) ? prev.assignableRoles.slice() : []),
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

  function collectIdentityCandidates(login, extraCandidates = []) {
    const set = new Set();
    const queue = [];
    const pushCand = (raw) => {
      const clean = String(raw || '').replace(/^@+/, '').trim().toLowerCase();
      if (!clean || set.has(clean)) return;
      set.add(clean);
      queue.push(clean);
    };
    pushCand(login);
    for (const ex of (Array.isArray(extraCandidates) ? extraCandidates : [])) pushCand(ex);

    const curLogin = String(state.user?.login || '').replace(/^@+/, '').trim().toLowerCase();
    const curRawTg = String(state.user?.rawTelegramLogin || '').replace(/^@+/, '').trim().toLowerCase();
    const curTgId = String(state.user?.telegramId || '').replace(/\D/g, '');
    if (state.user && (set.has(curLogin) || (curRawTg && set.has(curRawTg)) || (curTgId && (set.has(curTgId) || set.has(`tg:${curTgId}`))))) {
      pushCand(state.user.login);
      pushCand(state.user.rawTelegramLogin);
      pushCand(state.user.linkedGithub);
      if (curTgId) { pushCand(curTgId); pushCand(`tg:${curTgId}`); }
    }

    while (queue.length) {
      const cand = queue.shift();
      const tgMatch = cand.match(/^(?:tg:)?(\d{5,15})$/);
      if (tgMatch) {
        const tid = tgMatch[1];
        pushCand(tid);
        pushCand(`tg:${tid}`);
        const linkedGh = state.links?.byTelegram?.[tid];
        if (linkedGh) pushCand(linkedGh);
      } else {
        for (const [gh, rec] of Object.entries(state.links?.byGithub || {})) {
          if (gh.toLowerCase() === cand && rec?.telegramId) {
            const tid = String(rec.telegramId).replace(/\D/g, '');
            if (tid) { pushCand(tid); pushCand(`tg:${tid}`); }
          }
        }
      }
    }
    return Array.from(set);
  }

  function getAssignedRoleForLogin(login, extraCandidates = []) {
    const candidates = collectIdentityCandidates(login, extraCandidates);
    if (!candidates.length) return null;
    const ownerLower = String(state.roles.owner || 'DonMatteoVPN').toLowerCase();
    if (candidates.includes(ownerLower)) {
      return getRoleDefById('admin') || DEFAULT_ROLE_DEFS[0];
    }
    const candSet = new Set(candidates);
    let bestDef = null;
    for (const [u, rId] of Object.entries(state.roles.assignments || {})) {
      const uLow = String(u || '').replace(/^@+/, '').trim().toLowerCase();
      const uNorm = /^\d{5,15}$/.test(uLow) ? `tg:${uLow}` : uLow;
      if (candSet.has(uLow) || candSet.has(uNorm)) {
        const def = getRoleDefById(rId);
        if (!def) continue;
        if (
          !bestDef ||
          (def.canManageRoles && !bestDef.canManageRoles) ||
          (Boolean(def.canManageRoles) === Boolean(bestDef.canManageRoles) && Number(def.voteWeight || 0) > Number(bestDef.voteWeight || 0))
        ) {
          bestDef = def;
        }
      }
    }
    return bestDef;
  }

  function getCurrentUserMandatoryEvents() {
    if (!state.userRoleObj?.id) return [];
    const list = state.config?.mandatoryNotifications?.[String(state.userRoleObj.id).toLowerCase()];
    return Array.isArray(list) ? list : [];
  }

  // ---------------------------------------------------------------------------
  // Multi-Source External Blacklists Loader
  // ---------------------------------------------------------------------------
  function parseBlacklistTxt(txt, srcId, srcName) {
    const map = new Map();
    if (!txt) return map;
    for (const rawLine of txt.split(/\r?\n/)) {
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const m = trimmed.match(/^(\d{5,15})(?:\s*(?:#|[-—|:]|\s)\s*(.*))?$/);
      if (!m) continue;
      const id = m[1];
      const reason = String(m[2] || '').replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim() || `Бан из ${srcName}`;
      if (!map.has(id)) map.set(id, { reason, sources: [{ id: srcId, name: srcName, reason }] });
    }
    return map;
  }

  async function loadExternalResilient() {
    const extJson = await fetchJsonSafe('feeds/external-sources.json', 'feeds/external-sources.json');
    if (extJson && typeof extJson === 'object' && Array.isArray(extJson.sources)) {
      const map = new Map();
      for (const [id, info] of Object.entries(extJson.entries || {})) {
        const clean = String(id).replace(/\D/g, '');
        if (!/^\d{5,15}$/.test(clean)) continue;
        map.set(clean, {
          reason: String(info.reason || 'Внешний чёрный список'),
          trustTier: String(info.trustTier || '').toLowerCase() === 'verified' ? 'verified' : 'unverified',
          sourceCount: Math.max(1, Number(info.sourceCount || (Array.isArray(info.sources) ? info.sources.length : 1))),
          consensus: Boolean(info.consensus),
          verifiedSources: Array.isArray(info.verifiedSources) ? info.verifiedSources : [],
          unverifiedSources: Array.isArray(info.unverifiedSources) ? info.unverifiedSources : [],
          sources: Array.isArray(info.sources) ? info.sources : [{ id: 'external', name: 'External', reason: info.reason || '' }],
        });
      }
      state.externalSources = extJson.sources;
      const enabledCount = state.externalSources.filter((s) => s.enabled !== false).length;
      state.externalSourceLabel = enabledCount ? `Подключено источников: ${enabledCount}` : 'Внешние базы отключены';
      return map;
    }

    const bedJson = await fetchJsonSafe('feeds/bedolaga-upstream.json', 'feeds/bedolaga-upstream.json');
    if (bedJson && typeof bedJson === 'object' && Object.keys(bedJson).length > 0) {
      const map = new Map();
      const entries = Array.isArray(bedJson.ids)
        ? bedJson.ids.map((id) => [String(id), 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST'])
        : Object.entries(bedJson);
      for (const [k, v] of entries) {
        const clean = String(k).replace(/\D/g, '');
        if (/^\d{5,15}$/.test(clean)) {
          const r = String(v || 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST');
          map.set(clean, { reason: r, sources: [{ id: 'bedolaga', name: 'BEDOLAGA-DEV/VPN-BLACKLIST', reason: r }] });
        }
      }
      state.externalSources = [{ id: 'external', name: 'Внешняя база', enabled: true, status: 'ok', count: map.size }];
      state.externalSourceLabel = 'Локальное зеркало (JSON)';
      return map;
    }

    try {
      const res = await fetch(`${state.config?.upstreamBlacklistUrl || UPSTREAM_RAW_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const map = parseBlacklistTxt(await res.text(), 'bedolaga', 'BEDOLAGA-DEV/VPN-BLACKLIST');
        state.externalSources = [{ id: 'external', name: 'Внешняя база', enabled: true, status: 'ok', count: map.size }];
        state.externalSourceLabel = 'Прямой поток BEDOLAGA-DEV/VPN-BLACKLIST';
        return map;
      }
    } catch {}

    state.externalSources = [];
    state.externalSourceLabel = 'Ожидание синхронизации';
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
    stopLivePolling();
    document.querySelectorAll('.view').forEach((el) => el.classList.add('hidden'));
    $(viewId)?.classList.remove('hidden');
    document.querySelectorAll('[data-nav]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-nav') === navKey));
    document.querySelectorAll('[data-mnav]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-mnav') === mobileKey));
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  async function handleRoute() {
    try {
      await handleRouteInner();
    } catch (err) {
      console.error('[RouteError]', err);
      activateView('view-feed', 'feed-ALL', 'feed');
      try { renderFeed(); } catch {}
      showToast(`Ошибка отображения: ${err?.message || 'попробуйте обновить'}`);
    }
    syncAuthGateAndGuards();
    try { renderPortalPriorityBar(); } catch {}
  }

  async function handleRouteInner() {
    closeMobileDrawer();
    const rawHash = (window.location.hash || '').replace(/^#/, '');
    const normalized = rawHash.startsWith('/') ? rawHash : `/${rawHash}`;
    const [pathPart, queryPart] = normalized.split('?');
    const qs = new URLSearchParams(queryPart || '');

    const caseMatch = pathPart.match(/^\/case\/([0-9]{5,15}|(?:email|tg)-[a-z0-9._-]{2,64})$/i);
    if (caseMatch) { activateView('view-thread', 'feed-ALL', 'feed'); await renderThreadPage(caseMatch[1], false); return; }

    const bedItemMatch = pathPart.match(/^\/bedolaga\/(\d{5,15})$/);
    if (bedItemMatch) { activateView('view-thread', 'bedolaga', 'bedolaga'); await renderThreadPage(bedItemMatch[1], true); return; }

    if (pathPart === '/forum') { activateView('view-forum', 'forum', 'forum'); syncDynamicBotLinks(); await window.DM_FORUM?.renderForumListView(); return; }
    if (pathPart === '/forum/new') { activateView('view-forum-create', 'forum', 'forum'); await window.DM_FORUM?.renderForumCreateView(); return; }
    const forumTopicMatch = pathPart.match(/^\/forum\/topic\/(\d+)$/);
    if (forumTopicMatch) { activateView('view-forum-topic', 'forum', 'forum'); await window.DM_FORUM?.renderForumTopicView(forumTopicMatch[1]); return; }
    const profileMatch = pathPart.match(/^\/profile\/([^/]+)$/);
    if (profileMatch) { activateView('view-profile', 'forum', ''); await window.DM_FORUM?.renderProfileView(decodeURIComponent(profileMatch[1])); return; }

    if (pathPart === '/bulk') { activateView('view-bulk', 'bulk', 'bulk'); syncDynamicBotLinks(); renderBulkCheckPage(); return; }
    if (pathPart === '/bedolaga') {
      state.lastFeedRoute = '#/bedolaga';
      const wantsSrcApply = qs.get('apply') === 'source';
      activateView('view-bedolaga', wantsSrcApply ? 'apply-source' : 'bedolaga', 'bedolaga');
      renderExternalDirectoryPage();
      loadMyApplications('source-request');
      if (wantsSrcApply) {
        setTimeout(() => {
          if (!state.token || !state.user) {
            openModal('authModal');
          } else {
            autofillTelegramContactFields();
            syncSourceRequestBtnVisibility();
            const card = $('sourceRequestCard');
            if (card) { card.classList.remove('hidden'); card.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
          }
        }, 120);
      }
      return;
    }

    if (pathPart === '/create' || pathPart === '/report' || pathPart === '/appeal') {
      activateView('view-create', '', 'create');
      const mode = (pathPart === '/appeal' || qs.get('mode') === 'appeal') ? 'appeal' : 'report';
      setupCreatePage(mode, qs.get('id') || '', qs.get('user') || '');
      return;
    }

    if (pathPart === '/integrate') { activateView('view-integrate', 'integrate', ''); return; }
    if (pathPart === '/extension') { activateView('view-extension', 'extension', ''); renderExtensionPage(); return; }
    if (pathPart === '/rules' || pathPart === '/governance') {
      const wantsRoleApply = qs.get('apply') === 'role';
      activateView('view-rules', wantsRoleApply ? 'apply-role' : 'rules', 'rules');
      syncDynamicBotLinks();
      renderPublicRulesRoster();
      loadMyApplications('role-request');
      if (wantsRoleApply) {
        setTimeout(() => {
          if (!state.token || !state.user) {
            $('rulesGuestRolesNotice')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          } else {
            autofillTelegramContactFields();
            $('roleRequestForm')?.classList.remove('hidden');
            $('roleReqMsg')?.classList.add('hidden');
            syncRoleApplyCardVisibility(state.myRoleRequestsCache);
            $('roleApplyCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 120);
      }
      return;
    }
    if (pathPart === '/roles') { activateView('view-roles', 'roles', ''); renderAdminRolesPage(); return; }

    const statusParam = (qs.get('status') || 'ALL').toUpperCase();
    const catParam = qs.get('cat') || '';
    const repParam = qs.get('reporter') || '';
    state.feedStatus = statusParam;
    state.feedCategory = catParam;
    state.feedReporter = repParam;
    state.lastFeedRoute = window.location.hash || '#/feed';

    activateView('view-feed', catParam ? `cat-${catParam}` : `feed-${statusParam}`, 'feed');
    renderFeed();
    startFeedLivePolling();
  }

  // ---------------------------------------------------------------------------
  // GitHub Auth & Permissions
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Telegram Mini App (WebApp SDK) & Telegram Auth Integration (v7.0.0)
  // ---------------------------------------------------------------------------
  const TG_AUTH_URL_STORAGE_KEY = 'dm_vpn_blacklist_tg_auth_url_v6725';

  function getTelegramBackendUrl() {
    const cfgUrl = String(state.config?.telegramAuthUrl || '').trim().replace(/\/+$/, '');
    if (cfgUrl) {
      try { localStorage.setItem(TG_AUTH_URL_STORAGE_KEY, cfgUrl); } catch {}
      return cfgUrl;
    }
    try {
      const saved = String(localStorage.getItem(TG_AUTH_URL_STORAGE_KEY) || '').trim().replace(/\/+$/, '');
      if (saved) return saved;
    } catch {}
    return '';
  }

  function decodeJwtPayloadSafe(jwtToken) {
    try {
      const parts = String(jwtToken || '').split('.');
      if (parts.length !== 3) return null;
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
      const raw = atob(b64 + pad);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
      return JSON.parse(new TextDecoder('utf-8').decode(bytes));
    } catch {
      return null;
    }
  }

  async function tgBackendApi(path, options = {}) {
    const base = getTelegramBackendUrl();
    if (!base) throw new Error('Telegram Auth Backend URL не настроен в data/config.json');
    const res = await fetch(`${base}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(state.authMode === 'telegram' && state.token ? { Authorization: `Bearer ${state.token}` } : {}),
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      const err = new Error(data.error || `Telegram Auth HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function syncDynamicBotLinks() {
    const botUser = String(state.config?.telegramBotUsername || '').trim().replace(/^@+/, '');
    const botUrl = String(state.config?.notificationBotUrl || '').trim() || (botUser ? `https://t.me/${botUser}` : '');
    const miniAppUrl = botUser ? `https://t.me/${botUser}?start=app` : botUrl;
    const handleText = botUser ? `@${botUser}` : 'Telegram-бот';
    document.querySelectorAll('[data-bot-handle]').forEach((el) => {
      el.textContent = handleText;
    });
    document.querySelectorAll('[data-bot-href]').forEach((el) => {
      if (botUrl) {
        el.setAttribute('href', botUrl);
        if (/^https?:\/\//i.test(botUrl)) {
          el.setAttribute('target', '_blank');
          el.setAttribute('rel', 'noopener');
        }
      } else {
        el.setAttribute('href', '#/rules');
        el.removeAttribute('target');
      }
    });
    document.querySelectorAll('[data-miniapp-href]').forEach((el) => {
      if (miniAppUrl) {
        el.setAttribute('href', miniAppUrl);
        if (/^https?:\/\//i.test(miniAppUrl)) {
          el.setAttribute('target', '_blank');
          el.setAttribute('rel', 'noopener');
        }
      } else {
        el.setAttribute('href', '#/rules');
        el.removeAttribute('target');
      }
    });
  }

  function usePrivateRequestsApi() {
    return Boolean(!state.vpsMode && getTelegramBackendUrl() && state.token);
  }

  async function privateReqApi(path, options = {}) {
    const base = getTelegramBackendUrl();
    if (!base) throw new Error('Не задан URL сервера для приватных заявок (telegramAuthUrl)');
    if (!state.token) throw new Error('Требуется авторизация');
    const res = await fetch(`${base}${path}`, {
      cache: 'no-store',
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.token}`,
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      const e = new Error(data.error || `HTTP ${res.status}`);
      e.status = res.status;
      e.code = data.code || '';
      e.data = data;
      throw e;
    }
    return data;
  }

  function getAutoTelegramContactForCurrentUser() {
    if (!state.user) return '';
    if (state.user.username) {
      const u = String(state.user.username).replace(/^@+/, '').trim();
      if (u) return `@${u}`;
    }
    if (state.tgWebAppUser?.username) {
      const u = String(state.tgWebAppUser.username).replace(/^@+/, '').trim();
      if (u) return `@${u}`;
    }
    if (state.user.telegramId) {
      const tid = String(state.user.telegramId).replace(/\D/g, '');
      if (tid) return `tg:${tid}`;
    }
    if (state.tgWebAppUser?.id) {
      const tid = String(state.tgWebAppUser.id).replace(/\D/g, '');
      if (tid) return `tg:${tid}`;
    }
    const linked = getLinkedTelegramForGithub(state.user.login);
    if (linked?.username) return `@${String(linked.username).replace(/^@+/, '').trim()}`;
    if (linked?.telegramId) return `tg:${String(linked.telegramId).replace(/\D/g, '')}`;
    return '';
  }

  function autofillTelegramContactFields() {
    const autoTg = getAutoTelegramContactForCurrentUser();
    const roleTgInput = $('reqRoleTelegram');
    const roleHint = $('reqRoleTelegramAutoHint');
    if (roleTgInput && autoTg && (!roleTgInput.value.trim() || roleTgInput.dataset.autofilled === '1')) {
      roleTgInput.value = autoTg;
      roleTgInput.dataset.autofilled = '1';
      if (roleHint) {
        roleHint.textContent = 'Подставлено автоматически из вашего профиля Telegram (можно изменить).';
        roleHint.classList.remove('hidden');
      }
    } else if (roleHint && !autoTg) {
      roleHint.classList.add('hidden');
    }
    const srcContactInput = $('reqSrcContact');
    if (srcContactInput && autoTg && !srcContactInput.value.trim()) {
      srcContactInput.value = autoTg;
    }
  }

  function getLinkedGithubForTelegramId(tgId) {
    const clean = String(tgId || '').replace(/\D/g, '');
    if (!clean) return null;
    return state.links?.byTelegram?.[clean] || null;
  }

  function getLinkedTelegramForGithub(ghLogin) {
    const lower = String(ghLogin || '').toLowerCase();
    if (!lower) return null;
    for (const [gh, rec] of Object.entries(state.links?.byGithub || {})) {
      if (gh.toLowerCase() === lower && rec?.telegramId) return rec;
    }
    return null;
  }

  async function hydrateTelegramSession(jwtToken) {
    if (!jwtToken) return false;
    const claims = decodeJwtPayloadSafe(jwtToken);
    if (!claims || (!claims.id && !claims.sub && !claims.login)) {
      localStorage.removeItem(TG_SESSION_KEY);
      return false;
    }
    if (claims.exp && Number(claims.exp) * 1000 < Date.now() - 60_000) {
      localStorage.removeItem(TG_SESSION_KEY);
      return false;
    }

    state.authMode = 'telegram';
    state.token = jwtToken;
    localStorage.setItem(TG_SESSION_KEY, jwtToken);
    setGuestModeEnabled(false);
    sessionStorage.removeItem('dm_manual_logout_v53');

    let u = {
      id: String(claims.id || claims.sub || ''),
      login: String(claims.login || `tg:${claims.id || claims.sub || ''}`),
      displayName: String(claims.displayName || claims.name || claims.firstName || claims.username || claims.login || 'Telegram'),
      username: String(claims.username || claims.preferred_username || ''),
      avatar_url: String(claims.avatar_url || claims.photoUrl || claims.picture || ''),
      linkedGithub: claims.linkedGithub || null,
    };

    if (getTelegramBackendUrl()) {
      try {
        const res = await tgBackendApi('/auth/me', { method: 'GET' });
        if (res && res.user) {
          u = { ...u, ...res.user };
        }
      } catch (err) {
        if (err && Number(err.status) === 401) {
          localStorage.removeItem(TG_SESSION_KEY);
          state.token = '';
          state.authMode = '';
          state.user = null;
          if (extractTelegramWebAppInitData()) {
            return await loginWithTelegramMiniApp(true);
          }
          renderAuthUi();
          syncAuthGateAndGuards();
          return false;
        }
      }
    }

    const linkedGh = u.linkedGithub || getLinkedGithubForTelegramId(u.id) || null;
    state.user = {
      login: linkedGh || u.login,
      rawTelegramLogin: u.login,
      linkedGithub: linkedGh,
      displayName: u.displayName || u.login,
      username: u.username || '',
      telegramId: u.id,
      avatar_url: u.avatar_url || (linkedGh ? `https://github.com/${encodeURIComponent(linkedGh)}.png?size=64` : 'assets/dm-blacklist-128.png'),
    };
    state.userAgeDays = 365;
    state.canPushDirectly = false;
    applyResolvedPermissions(resolveCurrentUserPermissions(linkedGh || u.login, 365));
    try {
      window.postMessage({ source: 'dm-portal', type: 'PORTAL_TG_SESSION', sessionToken: jwtToken }, window.location.origin);
    } catch {}
    $('authGate')?.classList.add('hidden');
    closeModal('authModal');
    renderAuthUi();
    syncAuthGateAndGuards();
    syncPlatformBanUi();
    autofillTelegramContactFields();
    hydrateCachedPortalAlerts();
    renderPublicRulesRoster();
    renderAdminRolesPage();
    refreshPortalPriorityAlerts();
    return true;
  }

  async function loginWithTelegramMiniApp(silent = false) {
    const base = getTelegramBackendUrl();
    if (!base) {
      if (!silent) showToast('Ошибка входа через Telegram: не указан URL сервера Auth в настройках');
      return false;
    }
    const initData = state.tgInitData || extractTelegramWebAppInitData();
    if (initData) state.tgInitData = initData;
    if (!initData) {
      if (!silent) showToast('Ошибка входа через Telegram: Telegram не передал initData в Mini App (откройте бота заново через меню / кнопку Mini App)');
      return false;
    }
    try {
      const res = await fetch(`${base}/auth/webapp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData }),
      });
      const rawText = await res.text().catch(() => '');
      let data = {};
      try { data = rawText ? JSON.parse(rawText) : {}; } catch {}
      if (!res.ok) {
        throw new Error(data.error || rawText.slice(0, 140) || `HTTP ${res.status}`);
      }
      if (!data.ok || !data.sessionToken) {
        throw new Error(data.error || `Сервер вернул некорректный ответ (${rawText.slice(0, 120) || 'пустой ответ'})`);
      }
      await hydrateTelegramSession(data.sessionToken);
      closeModal('authModal');
      if (!silent) showToast(`✈️ Вход через Telegram выполнен: ${state.user?.displayName || state.user?.login}`);
      return true;
    } catch (err) {
      if (!silent) showToast(`Ошибка входа через Telegram: ${err.message}`);
      return false;
    }
  }

  function mountTelegramLoginWidgets() {
    const base = getTelegramBackendUrl();
    const inMiniApp = Boolean(state.tgInitData || state.tgWebAppUser);
    const showBox = Boolean(base);

    $('gateTelegramAuthBox')?.classList.toggle('hidden', !showBox);
    $('modalTelegramAuthBox')?.classList.toggle('hidden', !showBox);
    $('gateTelegramMiniAppBtn')?.classList.toggle('hidden', !(base && inMiniApp));
    $('modalTelegramMiniAppBtn')?.classList.toggle('hidden', !(base && inMiniApp));
    $('gateTelegramOidcBtn')?.classList.toggle('hidden', !(base && !inMiniApp));
    $('modalTelegramOidcBtn')?.classList.toggle('hidden', !(base && !inMiniApp));
    $('createGuardTelegramBtn')?.classList.toggle('hidden', !showBox);
    $('rulesGuestTgBtn')?.classList.toggle('hidden', !showBox);
    if ($('rulesGuestNoticeDesc')) {
      $('rulesGuestNoticeDesc').textContent = showBox
        ? 'Войдите через GitHub или Telegram, чтобы отправить заявку в команду. Состав участников ролей доступен только обладателям ролей.'
        : 'Войдите через GitHub, чтобы отправить заявку в команду. Состав участников ролей доступен только обладателям ролей.';
    }
    if ($('createAuthGuardDesc')) {
      $('createAuthGuardDesc').textContent = showBox
        ? 'В гостевом режиме доступен только просмотр и чтение. Чтобы подать жалобу на блокировку или открыть апелляцию с доказательствами, войдите через GitHub или Telegram.'
        : 'В гостевом режиме доступен только просмотр и чтение. Чтобы подать жалобу на блокировку или открыть апелляцию с доказательствами, войдите через GitHub.';
    }
  }

  function startTelegramOidcLogin() {
    const base = getTelegramBackendUrl();
    if (!base) { showToast('Укажите URL сервера Telegram OIDC в настройках форума'); return; }
    window.location.href = `${base}/auth/telegram/start`;
  }

  function openAccountModal() {
    if (!state.user || !state.token) { openModal('authModal'); return; }
    $('accLinkMsg')?.classList.add('hidden');

    const isTgMode = state.authMode === 'telegram';
    const ghLogin = isTgMode ? (state.user.linkedGithub || null) : state.user.login;
    const tgRec = isTgMode
      ? { telegramId: state.user.telegramId, username: state.user.username, displayName: state.user.displayName }
      : getLinkedTelegramForGithub(state.user.login);
    const hasBackend = Boolean(getTelegramBackendUrl());

    const accAva = $('accAvatar');
    if (accAva) {
      const nextSrc = state.user.avatar_url || 'assets/dm-blacklist-128.png';
      accAva.onerror = () => accAva.classList.add('hidden');
      accAva.src = nextSrc;
      accAva.classList.toggle('hidden', !nextSrc);
    }
    $('accPrimaryName').textContent = isTgMode ? (state.user.displayName || state.user.rawTelegramLogin) : `@${state.user.login}`;
    $('accRoleStatus').textContent = state.userRoleLabel ? `Роль: ${state.userRoleLabel}` : 'Роль: Участник';
    $('accAuthMethodBadge').textContent = isTgMode ? 'Вход: Telegram' : 'Вход: GitHub';
    $('accAuthMethodBadge').className = `badge ${isTgMode ? 'badge-blue' : 'badge-green'}`;

    // GitHub Card
    if (ghLogin) {
      $('accGithubState').textContent = `@${ghLogin}${isTgMode ? ' (объединён с Telegram)' : ' (текущая сессия)'}`;
      $('accGithubBadge').textContent = 'Подключён';
      $('accGithubBadge').className = 'badge badge-green';
      $('accLinkGithubFormWrap')?.classList.add('hidden');
    } else {
      $('accGithubState').textContent = 'Не привязан — объедините с Telegram, чтобы входить любым способом под одним аккаунтом';
      $('accGithubBadge').textContent = 'Не привязан';
      $('accGithubBadge').className = 'badge badge-gray';
      $('accLinkGithubFormWrap')?.classList.toggle('hidden', !hasBackend);
    }

    // Telegram Card (no technical details when disabled — simply show inactive status!)
    if (tgRec && tgRec.telegramId) {
      $('accTelegramState').textContent = `ID ${tgRec.telegramId}${tgRec.username ? ` (@${tgRec.username})` : ''}${!isTgMode ? ' (объединён с GitHub)' : ' (текущая сессия)'}`;
      $('accTelegramBadge').textContent = 'Подключён';
      $('accTelegramBadge').className = 'badge badge-blue';
      $('accLinkTelegramActions')?.classList.add('hidden');
    } else if (!hasBackend) {
      $('accTelegramState').textContent = 'Этот способ входа и привязки пока неактивен';
      $('accTelegramBadge').textContent = 'Неактивен';
      $('accTelegramBadge').className = 'badge badge-gray';
      $('accLinkTelegramActions')?.classList.add('hidden');
    } else {
      $('accTelegramState').textContent = 'Не привязан — объедините с GitHub, чтобы входить любым способом без потери прав';
      $('accTelegramBadge').textContent = 'Не привязан';
      $('accTelegramBadge').className = 'badge badge-gray';
      $('accLinkTelegramActions')?.classList.remove('hidden');
      $('accLinkTgMiniAppBtn')?.classList.toggle('hidden', !state.tgInitData);
      $('accLinkTgOidcBtn')?.classList.toggle('hidden', Boolean(state.tgInitData));
    }

    const isLinked = Boolean(ghLogin && tgRec && tgRec.telegramId);
    $('accUnlinkBtn')?.classList.toggle('hidden', !(isLinked && hasBackend));
    openModal('accountModal');
  }

  function extractTelegramWebAppInitData() {
    const tg = window.Telegram?.WebApp;
    if (tg && typeof tg.initData === 'string' && tg.initData.trim()) {
      return tg.initData.trim();
    }
    // Fallback: extract `tgWebAppData` from URL hash or query string if Telegram launched Mini App with hash params
    const combined = `${window.location.search || ''}&${window.location.hash || ''}`;
    const m = combined.match(/tgWebAppData=([^&#]+)/);
    if (m && m[1]) {
      try {
        const decoded = decodeURIComponent(m[1]);
        if (/hash=/.test(decoded)) return decoded;
      } catch {}
    }
    return '';
  }

  function initTelegramMiniAppEnvironment() {
    const tg = window.Telegram?.WebApp;
    const initData = extractTelegramWebAppInitData();
    const unsafeUser = tg?.initDataUnsafe?.user || null;
    if (!initData && !unsafeUser) return;
    state.tgInitData = initData;
    state.tgWebAppUser = unsafeUser;
    document.body.classList.add('tg-miniapp');
    try {
      tg?.ready?.();
      tg?.expand?.();
      if (typeof tg?.setHeaderColor === 'function') tg.setHeaderColor('#09090b');
      if (typeof tg?.setBackgroundColor === 'function') tg.setBackgroundColor('#09090b');
    } catch {}
    if (!getTelegramBackendUrl() && !localStorage.getItem(TOKEN_KEY)) {
      sessionStorage.setItem(GUEST_KEY, '1');
    }
  }

  async function submitCommunityIssue({ title, body, labels }) {
    const pBan = getCurrentUserPlatformBan();
    if (pBan) throw new Error(`Ваш аккаунт заблокирован на платформе: ${pBan.reason || 'доступ ограничен'}`);
    if (state.vpsMode) {
      return vpsApi('/api/vps/issues', { method: 'POST', body: JSON.stringify({ title, body, labels }) });
    }
    if (state.authMode === 'telegram') {
      return tgBackendApi('/api/issues', {
        method: 'POST',
        body: JSON.stringify({ title, body, labels }),
      });
    }
    return ghApi(`/repos/${state.repoFull}/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, body, labels }),
    });
  }

  async function submitCommunityComment(issueNumber, body) {
    const pBan = getCurrentUserPlatformBan();
    if (pBan) throw new Error(`Ваш аккаунт заблокирован на платформе: ${pBan.reason || 'доступ ограничен'}`);
    if (state.vpsMode) {
      return vpsApi('/api/vps/comments', { method: 'POST', body: JSON.stringify({ issueNumber, body }) });
    }
    if (state.authMode === 'telegram') {
      return tgBackendApi('/api/comments', {
        method: 'POST',
        body: JSON.stringify({ issueNumber, body }),
      });
    }
    return ghApi(`/repos/${state.repoFull}/issues/${issueNumber}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    });
  }

  function captureOAuthHashToken() {
    const combined = `${window.location.hash || ''}&${window.location.search || ''}`;
    const mErr = combined.match(/tg_error=([^&#]+)/);
    if (mErr) {
      const errMsg = decodeURIComponent(mErr[1]);
      showToast(`Telegram OIDC: ${errMsg}`, 6000);
      const errEl = $('gateTelegramError');
      if (errEl) {
        errEl.textContent = `Ошибка входа Telegram: ${errMsg}`;
        errEl.classList.remove('hidden');
      }
      history.replaceState(null, '', `${window.location.pathname}#/feed`);
    }
    const mLinked = combined.match(/tg_linked=([^&#]+)/);
    if (mLinked) {
      showToast(`Telegram ID ${decodeURIComponent(mLinked[1])} успешно привязан к вашему GitHub!`, 4800);
      history.replaceState(null, '', `${window.location.pathname}#/feed`);
    }
    const mTg = combined.match(/tg_token=([^&#]+)/);
    if (mTg) {
      const tgJwt = decodeURIComponent(mTg[1]);
      localStorage.setItem(TG_SESSION_KEY, tgJwt);
      localStorage.removeItem(TOKEN_KEY);
      setGuestModeEnabled(false);
      history.replaceState(null, '', `${window.location.pathname}#/feed`);
      try {
        window.postMessage({ source: 'dm-portal', type: 'PORTAL_TG_SESSION', sessionToken: tgJwt }, window.location.origin);
      } catch {}
      return null;
    }
    const m = combined.match(/oauth_token=([^&#]+)/);
    if (m) {
      const token = decodeURIComponent(m[1]);
      localStorage.setItem(TOKEN_KEY, token);
      setGuestModeEnabled(false);
      history.replaceState(null, '', `${window.location.pathname}#/feed`);
      return token;
    }
    return localStorage.getItem(TOKEN_KEY);
  }

  function resolveCurrentUserPermissions(login, ageDays) {
    const assigned = getAssignedRoleForLogin(login);
    const minAge = state.config?.governance?.minAccountAgeDays ?? 30;
    if (assigned) {
      const fullRoles = Boolean(assigned.canManageRoles);
      return {
        roleObj: assigned,
        canDecideBans: Boolean(assigned.canDecideBans),
        canManageRoles: fullRoles,
        canManageCategories: Boolean(fullRoles || assigned.canManageCategories),
        canManageSources: Boolean(fullRoles || assigned.canManageSources),
        canManageSettings: Boolean(fullRoles || assigned.canManageSettings),
        canApproveRoleRequests: Boolean(fullRoles || assigned.canApproveRoleRequests),
        canApproveSourceRequests: Boolean(fullRoles || assigned.canApproveSourceRequests),
        canDirectUnban: Boolean(fullRoles || assigned.canDirectUnban),
        canBulkUnban: Boolean(fullRoles || assigned.canBulkUnban),
        canEditVerdictComment: Boolean(fullRoles || assigned.canEditVerdictComment),
        canManageUsers: Boolean(fullRoles || assigned.canManageUsers || assigned.canBanUsers),
        canBanUsers: Boolean(fullRoles || assigned.canBanUsers),
        canModerateForum: Boolean(fullRoles || assigned.canModerateForum),
        canPinTopics: Boolean(fullRoles || assigned.canPinTopics || assigned.canModerateForum),
        canManageForumCategories: Boolean(fullRoles || assigned.canManageForumCategories),
        canAccessPrivateForum: Boolean(fullRoles || assigned.canAccessPrivateForum || assigned.canModerateForum),
        assignableRoles: fullRoles
          ? (state.roles.roleDefinitions || []).map((d) => d.id)
          : (Array.isArray(assigned.assignableRoles) ? assigned.assignableRoles.slice() : []),
        label: `${assigned.icon} ${assigned.name} (+${assigned.voteWeight})`,
      };
    }
    const noPerms = { roleObj: null, canDecideBans: false, canManageRoles: false, canManageCategories: false, canManageSources: false, canManageSettings: false, canApproveRoleRequests: false, canApproveSourceRequests: false, canDirectUnban: false, canBulkUnban: false, canEditVerdictComment: false, canManageUsers: false, canBanUsers: false, canModerateForum: false, canPinTopics: false, canManageForumCategories: false, canAccessPrivateForum: false, assignableRoles: [] };
    if (ageDays >= minAge) {
      return { ...noPerms, label: 'Участник (+1)' };
    }
    return { ...noPerms, label: `Новичок (<${minAge} дн.)` };
  }

  function applyResolvedPermissions(perm) {
    state.userRoleObj = perm.roleObj;
    state.canDecideBans = Boolean(perm.canDecideBans);
    state.canManageRoles = Boolean(perm.canManageRoles);
    state.canManageCategories = Boolean(perm.canManageCategories);
    state.canManageSources = Boolean(perm.canManageSources);
    state.canManageSettings = Boolean(perm.canManageSettings);
    state.canApproveRoleRequests = Boolean(perm.canApproveRoleRequests);
    state.canApproveSourceRequests = Boolean(perm.canApproveSourceRequests);
    state.canDirectUnban = Boolean(perm.canDirectUnban);
    state.canBulkUnban = Boolean(perm.canBulkUnban);
    state.canEditVerdictComment = Boolean(perm.canEditVerdictComment);
    state.canManageUsers = Boolean(perm.canManageUsers || perm.canBanUsers || perm.canManageRoles);
    state.canBanUsers = Boolean(perm.canBanUsers || perm.canManageRoles);
    state.canModerateForum = Boolean(perm.canModerateForum || perm.canManageRoles);
    state.canPinTopics = Boolean(perm.canPinTopics || perm.canModerateForum || perm.canManageRoles);
    state.canManageForumCategories = Boolean(perm.canManageForumCategories || perm.canManageRoles);
    state.canAccessPrivateForum = Boolean(perm.canAccessPrivateForum || perm.canModerateForum || perm.canManageRoles);
    state.assignableRoles = Array.isArray(perm.assignableRoles) ? perm.assignableRoles : [];
    state.userRoleLabel = perm.label || '';
  }

  function hasAnyManagementAccess() {
    return Boolean(
      state.canManageRoles ||
      state.canManageCategories ||
      state.canManageSources ||
      state.canManageSettings ||
      state.canApproveRoleRequests ||
      state.canApproveSourceRequests ||
      state.canManageUsers ||
      state.canBanUsers ||
      (state.assignableRoles && state.assignableRoles.length > 0)
    );
  }

  async function syncRemoteNotifPrefsOnLogin() {
    if (!state.token || !state.user) return;
    const worker = (state.config?.oauthWorkerUrl || '').replace(/\/$/, '');
    if (worker) {
      try {
        const res = await fetch(`${worker}/notifications/me`, { headers: { Authorization: `Bearer ${state.token}` } });
        if (res.ok) {
          const data = await res.json();
          if (data?.prefs) {
            localStorage.setItem(NOTIF_PREF_KEY, JSON.stringify(data.prefs));
            updateBellDot();
            return;
          }
        }
      } catch {}
    }
    updateBellDot();
  }

  const USER_CACHE_KEY = 'dm_vpn_blacklist_gh_user_cache_v65';

  let authHydrateSeq = 0;

  async function hydrateAuth(token, fallbackUser = null) {
    const mySeq = ++authHydrateSeq;
    state.token = token || null;
    state.authMode = token ? 'github' : null;
    state.canPushDirectly = false;
    if (!state.token) {
      state.user = null;
      localStorage.removeItem(USER_CACHE_KEY);
      try { if (document.documentElement) delete document.documentElement.dataset.dmPortalAuthed; } catch {}
      applyResolvedPermissions({ roleObj: null, canDecideBans: false, canManageRoles: false, canManageCategories: false, canManageSources: false, canManageSettings: false, assignableRoles: [], label: '' });
      renderAuthUi();
      return;
    }

    // Immediate optimistic hydration from extension user or localStorage cache so UI never stalls in guest mode!
    let seedUser = fallbackUser;
    if (!seedUser || !seedUser.login) {
      try { seedUser = JSON.parse(localStorage.getItem(USER_CACHE_KEY) || 'null'); } catch {}
    }
    if (seedUser && seedUser.login && !state.user) {
      state.user = seedUser;
      try { localStorage.setItem(USER_CACHE_KEY, JSON.stringify(seedUser)); } catch {}
      const seedCreatedMs = Date.parse(seedUser.created_at || '');
      state.userAgeDays = Number.isFinite(seedCreatedMs) ? Math.floor((Date.now() - seedCreatedMs) / 86400000) : 365;
      applyResolvedPermissions(resolveCurrentUserPermissions(seedUser.login, state.userAgeDays));
      state.canPushDirectly = state.canManageRoles;
      try { if (document.documentElement) document.documentElement.dataset.dmPortalAuthed = '1'; } catch {}
      renderAuthUi();
    }

    try {
      const u = await ghApi('/user');
      if (mySeq !== authHydrateSeq) return;
      state.user = u;
      try {
        localStorage.setItem(USER_CACHE_KEY, JSON.stringify(u));
        if (document.documentElement) document.documentElement.dataset.dmPortalAuthed = '1';
      } catch {}
      const createdMs = Date.parse(u.created_at || '');
      state.userAgeDays = Number.isFinite(createdMs) ? Math.floor((Date.now() - createdMs) / 86400000) : 0;
      applyResolvedPermissions(resolveCurrentUserPermissions(u.login, state.userAgeDays));

      try {
        const repoInfo = await ghApi(`/repos/${state.repoFull}`);
        state.canPushDirectly = Boolean(repoInfo?.permissions?.push || repoInfo?.permissions?.admin);
      } catch {
        state.canPushDirectly = state.canManageRoles;
      }

      renderAuthUi();
      autofillTelegramContactFields();
      hydrateCachedPortalAlerts();
      renderPublicRulesRoster();
      renderAdminRolesPage();
      await syncRemoteNotifPrefsOnLogin();
      await refreshPortalPriorityAlerts();
    } catch (err) {
      if (mySeq !== authHydrateSeq) return;
      // Only wipe saved GitHub session on genuine HTTP 401 (revoked/invalid token).
      if (err && err.status === 401) {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_CACHE_KEY);
        state.token = null;
        state.user = null;
        try {
          if (document.documentElement) {
            delete document.documentElement.dataset.dmExtAuthed;
            delete document.documentElement.dataset.dmPortalAuthed;
          }
          window.postMessage({ source: 'dm-portal', type: 'PORTAL_TOKEN_INVALID' }, window.location.origin);
        } catch {}
        applyResolvedPermissions({ roleObj: null, canDecideBans: false, canManageRoles: false, canManageCategories: false, canManageSources: false, canManageSettings: false, assignableRoles: [], label: '' });
        renderAuthUi();
        showToast('Сессия GitHub истекла или отозвана — войдите заново.');
        return;
      }

      // Transient network/VPN/5xx error (e.g. right after PC boot): keep user logged in from fallback/cache!
      let cachedUser = seedUser;
      if (!cachedUser || !cachedUser.login) {
        try { cachedUser = JSON.parse(localStorage.getItem(USER_CACHE_KEY) || 'null'); } catch {}
      }
      if (cachedUser && cachedUser.login) {
        state.user = cachedUser;
        const createdMs = Date.parse(cachedUser.created_at || '');
        state.userAgeDays = Number.isFinite(createdMs) ? Math.floor((Date.now() - createdMs) / 86400000) : 365;
        applyResolvedPermissions(resolveCurrentUserPermissions(cachedUser.login, state.userAgeDays));
        state.canPushDirectly = state.canManageRoles;
        try { if (document.documentElement) document.documentElement.dataset.dmPortalAuthed = '1'; } catch {}
        renderAuthUi();
        renderPublicRulesRoster();
        renderAdminRolesPage();
        // Silently retry live GitHub verification once network stabilizes
        const retryTok = state.token;
        setTimeout(() => {
          if (state.token === retryTok && navigator.onLine) {
            ghApi('/user').then((liveU) => {
              if (!liveU || !liveU.login || state.token !== retryTok) return;
              state.user = liveU;
              try { localStorage.setItem(USER_CACHE_KEY, JSON.stringify(liveU)); } catch {}
              const cm = Date.parse(liveU.created_at || '');
              state.userAgeDays = Number.isFinite(cm) ? Math.floor((Date.now() - cm) / 86400000) : 365;
              applyResolvedPermissions(resolveCurrentUserPermissions(liveU.login, state.userAgeDays));
              renderAuthUi();
            }).catch(() => {});
          }
        }, 12000);
      } else {
        try { if (document.documentElement) delete document.documentElement.dataset.dmExtAuthed; } catch {}
        renderAuthUi();
      }
    }
  }

  function syncAuthGateAndGuards() {
    const isAuthed = Boolean(state.user);
    const isGuestChosen = !isAuthed && isGuestModeEnabled();
    const extHydrating = document.documentElement?.dataset?.dmExtAuthed === '1' && Boolean(localStorage.getItem(TOKEN_KEY));
    $('authGate')?.classList.toggle('hidden', isAuthed || isGuestChosen || extHydrating);
    if (isAuthed) closeModal('authModal');
    $('guestPill')?.classList.toggle('hidden', isAuthed || !isGuestChosen);
    $('createAuthGuard')?.classList.toggle('hidden', isAuthed);
    $('createFormCard')?.classList.toggle('hidden', !isAuthed);
  }

  function renderAuthUi() {
    const loginBtn = $('authLoginBtn');
    const chip = $('userChip');
    if (state.user) {
      loginBtn.classList.add('hidden');
      chip.classList.remove('hidden');
      const uAva = $('userAvatar');
      if (uAva) {
        const nextU = state.user.avatar_url || '';
        uAva.onerror = () => uAva.classList.add('hidden');
        if (nextU) { uAva.src = nextU; uAva.classList.remove('hidden'); }
        else { uAva.removeAttribute('src'); uAva.classList.add('hidden'); }
      }
      $('userLogin').textContent = state.authMode === 'telegram' ? (state.user.linkedGithub ? `@${state.user.linkedGithub}` : (state.user.displayName || state.user.login)) : `@${state.user.login}`;
      $('userRoleBadge').textContent = state.userRoleLabel || '';
    } else {
      loginBtn.classList.remove('hidden');
      chip.classList.add('hidden');
    }
    const hasWorker = Boolean((state.config?.oauthWorkerUrl || '').trim() || (state.vpsMode && state.vpsInfo?.githubOAuthConfigured));
    $('oauthStartBtn')?.classList.toggle('hidden', !hasWorker);
    $('oauthDivider')?.classList.toggle('hidden', !hasWorker);
    $('gateOauthBtn')?.classList.toggle('hidden', !hasWorker);
    $('gatePatToggleBtn')?.classList.toggle('hidden', !hasWorker);
    $('gatePatBox')?.classList.toggle('hidden', hasWorker);
    $('oauthMissingHint')?.classList.toggle('hidden', hasWorker);
    const canAccessHub = hasAnyManagementAccess();
    $('navRolesItem')?.classList.toggle('hidden', !canAccessHub);
    if (canAccessHub) {
      $('navRolesLabel').textContent = 'Управление';
      $('navRolesBadge').textContent = state.canManageRoles ? 'ADMIN' : 'STAFF';
    } else {
      state.pendingRoleReqCount = 0;
      state.pendingSourceReqCount = 0;
    }
    updateAdminRequestBadges();
    mountTelegramLoginWidgets();
    updateBellDot();
    syncAuthGateAndGuards();
    syncPlatformBanUi();
    renderPublicRulesRoster();
  }

  // ---------------------------------------------------------------------------
  // Load All Portal Data (with Live Open GitHub Issues Merge)
  // ---------------------------------------------------------------------------
  function mergeLiveIssuesIntoIndex(liveIssues) {
    if (!Array.isArray(liveIssues) || !liveIssues.length) return false;
    const existingCases = Array.isArray(state.index.cases) ? state.index.cases.slice() : [];
    const byTgId = new Map(existingCases.map((c) => [String(c.telegramId), { ...c }]));
    let changedLive = false;

    const deletedSet = loadOptimisticDeletedIds();
    for (const iss of liveIssues) {
      if (!iss || iss.pull_request) continue;
      const labels = (iss.labels || []).map((l) => String(l.name || '').toLowerCase());
      if (labels.includes('status:deleted')) continue;
      if (!labels.includes('report') && !labels.includes('appeal')) continue;

      const body = String(iss.body || '');
      let tgId = ''; let telegramIds = []; let usernames = []; let emails = []; let category = labels.includes('appeal') ? 'appeals' : 'other'; let reason = ''; let evidence = []; let folderOverride = '';
      const mData = body.match(/<!--\s*DM_BLACKLIST_DATA\s*([\s\S]*?)\s*-->/);
      if (mData) {
        try {
          const p = JSON.parse(mData[1]);
          telegramIds = parseTelegramIdsInput([p.telegramId, ...(Array.isArray(p.telegramIds) ? p.telegramIds : [])]);
          usernames = parseUsernamesInput([p.username, ...(Array.isArray(p.usernames) ? p.usernames : [])]);
          emails = parseEmailsInput((p.emails || p.email || []).join ? (p.emails || []).join(',') : String(p.emails || p.email || ''));
          const explicitKey = String(p.caseKey || p.telegramId || '').trim();
          tgId = telegramIds[0] || (isSyntheticCaseKey(explicitKey) ? explicitKey.toLowerCase() : computeSyntheticCaseKey({ emails, usernames }));
          if (p.category) category = String(p.category);
          if (p.evidenceFolder && /^evidence\//.test(String(p.evidenceFolder))) folderOverride = String(p.evidenceFolder).trim();
          reason = String(p.reason || '').trim();
          const rawEv = (Array.isArray(p.repoFiles) && p.repoFiles.length) ? p.repoFiles : (Array.isArray(p.evidence) ? p.evidence : []);
          evidence = dedupeProofRefs ? dedupeProofRefs(rawEv) : Array.from(new Set(rawEv.filter(Boolean)));
        } catch {}
      }
      if (!tgId) {
        const sanitizedBody = body
          .replace(/^Telegram\s*\([^\n]*tg:[0-9]{4,15}[^\n]*$/gim, '')
          .replace(/https?:\/\/\S+/gi, ' ');
        const mId = (iss.title || '').match(/\b([0-9]{5,15})\b/) || sanitizedBody.match(/(?:Telegram\s*ID|TG\s*ID)\s*[:\n]+\s*`?([0-9]{5,15})`?/i);
        tgId = mId ? mId[1] : computeSyntheticCaseKey({ emails, usernames });
        if (mId && !telegramIds.length) telegramIds = [mId[1]];
      }
      if (!tgId || deletedSet.has(tgId)) continue;

      const isAppeal = labels.includes('appeal') || /^\[APPEAL\]/i.test(iss.title || '');
      const reporter = iss.user?.login || 'DonMatteoVPN';
      const cur = byTgId.get(tgId);
      if (!cur) {
        byTgId.set(tgId, {
          telegramId: tgId,
          telegramIds,
          usernames,
          emails,
          status: isAppeal ? 'APPEALED' : 'PENDING',
          inBedolagaUpstream: false,
          bedolagaReason: '',
          category,
          author: reporter,
          reporters: [reporter],
          reporterCount: 1,
          evidenceFolder: folderOverride || buildFolderPath(category, tgId, usernames[0] || ''),
          summary: reason || (iss.title || '').replace(/^\[(REPORT|APPEAL)\]\s*/i, '').slice(0, 280),
          evidence,
          evidenceCount: evidence.length || (body.match(/https?:\/\/[^\s)>\"']+/g) || []).length,
          previewImages: evidence.filter((u) => isImageProof(resolveProofUrl(u))).slice(0, 3),
          commentCount: iss.comments || 0,
          latestIssueNumber: iss.number,
          timelineCount: 1,
          activeIssue: { number: iss.number, type: isAppeal ? 'appeal' : 'report', url: iss.html_url, author: reporter, createdAt: iss.created_at, expiresAt: '' },
          votes: { scoreFor: 0, scoreAgainst: 0, voterCount: 0 },
          createdAt: iss.created_at,
          updatedAt: iss.updated_at || iss.created_at,
        });
        changedLive = true;
      } else {
        const reps = getCaseReporters(cur);
        if (!isAppeal && !reps.some((u) => u.toLowerCase() === reporter.toLowerCase())) {
          reps.push(reporter);
          cur.reporters = reps;
          cur.reporterCount = reps.length;
          changedLive = true;
        }
        if ((iss.comments || 0) > (cur.commentCount || 0)) {
          cur.commentCount = iss.comments;
          changedLive = true;
        }
        if (!cur.activeIssue) {
          cur.activeIssue = { number: iss.number, type: isAppeal ? 'appeal' : 'report', url: iss.html_url, author: reporter, createdAt: iss.created_at, expiresAt: '' };
          cur.latestIssueNumber = iss.number;
          changedLive = true;
        }
      }
    }

    // Merge session-persisted optimistic cases so brand-new complaints never vanish before CDN updates!
    for (const [optId, optC] of Object.entries(loadOptimisticCases())) {
      if (!byTgId.has(optId)) {
        byTgId.set(optId, { ...optC });
        changedLive = true;
      }
    }

    // Apply local optimistic overlays (instant visibility before GitHub API/CDN settles)
    for (const [ovId, ov] of state.liveOverlays.entries()) {
      const c = byTgId.get(ovId);
      if (!c) continue;
      if (ov.reporters.length) {
        c.reporters = Array.from(new Set([...getCaseReporters(c), ...ov.reporters]));
        c.reporterCount = c.reporters.length;
      }
      if (ov.emails.length) c.emails = Array.from(new Set([...(c.emails || []), ...ov.emails]));
      if (ov.evidence.length) {
        const mergedEv = Array.from(new Set([...(c.evidence || []), ...ov.evidence]));
        c.evidence = mergedEv;
        c.evidenceCount = Math.max(c.evidenceCount || 0, mergedEv.length);
        c.previewImages = mergedEv.filter((u) => isImageProof(resolveProofUrl(u))).slice(0, 3);
      }
      changedLive = true;
    }

    const verdictsMap = loadOptimisticVerdicts();
    for (const [vId, vObj] of Object.entries(verdictsMap)) {
      const c = byTgId.get(vId);
      if (!c) continue;
      if ((Date.parse(vObj.updatedAt || '') || 0) >= (Date.parse(c.updatedAt || '') || 0) - 2000) {
        c.status = vObj.status;
        c.activeIssue = vObj.activeIssue !== undefined ? vObj.activeIssue : null;
        c.hadPastBan = Boolean(c.hadPastBan || vObj.status === 'BANNED');
        if (vObj.lastVerdict) c.lastVerdict = vObj.lastVerdict;
        c.updatedAt = vObj.updatedAt;
        changedLive = true;
      }
    }

    if (changedLive) {
      const mergedArr = Array.from(byTgId.values()).filter((c) => !deletedSet.has(String(c.telegramId))).sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));
      state.index = {
        ...state.index,
        cases: mergedArr,
        stats: {
          ...(state.index.stats || {}),
          totalCases: mergedArr.length,
          pending: mergedArr.filter((x) => x.status === 'PENDING').length,
          appealed: mergedArr.filter((x) => x.status === 'APPEALED').length,
          banned: mergedArr.filter((x) => x.status === 'BANNED').length,
          unbanned: mergedArr.filter((x) => x.status === 'UNBANNED').length,
          rejected: mergedArr.filter((x) => x.status === 'REJECTED').length,
        },
      };
    }
    return changedLive;
  }

  async function loadAllData() {
    const [cfg, rawRoles, rawLinks, rawUnbans, rawUsersStore, idx, extVer] = await Promise.all([
      fetchJsonSafe('data/config.json', 'data/config.json'),
      fetchJsonSafe('data/roles.json', 'data/roles.json'),
      fetchJsonSafe('data/links.json', 'data/links.json'),
      fetchJsonSafe('data/unbans.json', 'data/unbans.json'),
      fetchJsonSafe('data/users.json', 'data/users.json'),
      fetchJsonSafe('data/index.json', 'data/index.json'),
      fetchJsonSafe('extension/version.json', 'extension/version.json'),
    ]);

    if (cfg) {
      state.config = { ...state.config, ...cfg };
      if (cfg.repoOwner && cfg.repoName) state.repoFull = `${cfg.repoOwner}/${cfg.repoName}`;
    }
    syncDynamicBotLinks();
    state.roles = normalizeRolesData(rawRoles);
    if (rawLinks && typeof rawLinks === 'object') {
      state.links = {
        version: 1,
        byGithub: rawLinks.byGithub && typeof rawLinks.byGithub === 'object' ? rawLinks.byGithub : {},
        byTelegram: rawLinks.byTelegram && typeof rawLinks.byTelegram === 'object' ? rawLinks.byTelegram : {},
      };
    }
    if (idx) {
      const delSet = loadOptimisticDeletedIds();
      state.index = idx;
      if (Array.isArray(state.index.cases)) {
        const cleanedCases = state.index.cases.filter((c) => !delSet.has(String(c.telegramId)) && !isExternalOnlyUnbanRecord(c));
        if (cleanedCases.length !== state.index.cases.length) {
          recomputeIndexStatsFromCases(cleanedCases);
        }
      }
    }
    const savedOpt = Object.values(loadOptimisticCases());
    if (savedOpt.length) {
      const existingIds = new Set((state.index.cases || []).map((c) => String(c.telegramId)));
      let added = false;
      const merged = (state.index.cases || []).slice();
      for (const oc of savedOpt) {
        if (!existingIds.has(String(oc.telegramId))) { merged.unshift(oc); added = true; }
      }
      if (added) recomputeIndexStatsFromCases(merged);
    }
    if (rawUsersStore && typeof rawUsersStore === 'object') {
      state.usersStore = { version: 1, users: rawUsersStore.users || {}, bans: rawUsersStore.bans || {} };
    }
    if (rawUnbans && typeof rawUnbans === 'object') {
      state.unbans = {
        version: 1,
        updatedAt: rawUnbans.updatedAt || null,
        entries: rawUnbans.entries && typeof rawUnbans.entries === 'object' ? rawUnbans.entries : {},
      };
    }
    if (extVer) state.extVersion = extVer;

    if (!state.vpsMode) {
      try {
        let liveIssues = null;
        const tgBase = getTelegramBackendUrl();
        const hasGhAuth = Boolean(state.token && state.authMode !== 'telegram');
        if (tgBase && !hasGhAuth) {
          try {
            const proxyRes = await fetch(`${tgBase}/api/issues`, { cache: 'no-store' });
            if (proxyRes.ok) {
              const proxyData = await proxyRes.json().catch(() => null);
              if (Array.isArray(proxyData?.issues)) liveIssues = proxyData.issues;
              else if (Array.isArray(proxyData)) liveIssues = proxyData;
            }
          } catch {}
        }
        if (!liveIssues && hasGhAuth) {
          liveIssues = await ghApi(`/repos/${state.repoFull}/issues?state=open&per_page=100`);
        }
        if (Array.isArray(liveIssues)) {
          mergeLiveIssuesIntoIndex(liveIssues);
        }
      } catch {}
    }

    if (Array.isArray(state.index?.cases) && Object.keys(loadOptimisticVerdicts()).length) {
      recomputeIndexStatsFromCases(applyOptimisticVerdictsToCases(state.index.cases));
    }
    state.externalMap = await loadExternalResilient();
    state.externalIds = Array.from(state.externalMap.keys()).sort((a, b) => Number(a) - Number(b));

    if (state.user) {
      applyResolvedPermissions(resolveCurrentUserPermissions(state.user.login, state.userAgeDays));
      renderAuthUi();
    }
    renderSidebarAndStats();
  }

  function renderSidebarAndStats() {
    const s = state.index.stats || {};
    const cases = state.index.cases || [];
    const total = s.totalCases ?? cases.length;
    const banned = s.banned ?? cases.filter((c) => c.status === 'BANNED').length;
    const pending = s.pending ?? cases.filter((c) => c.status === 'PENDING').length;
    const appealed = s.appealed ?? cases.filter((c) => c.status === 'APPEALED').length;
    const archive = (s.unbanned ?? 0) + (s.rejected ?? 0);
    const activeSrcs = (state.externalSources || []).filter((x) => x.enabled !== false).length || 1;

    // Exact deduplicated active bans, tiers, whitelist, unbans & consensus counts across forum + external sources
    const whitelistSet = new Set();
    for (const it of (Array.isArray(state.config?.systemWhitelist) ? state.config.systemWhitelist : [])) {
      const clean = String(typeof it === 'object' ? it?.id : it || '').replace(/\D/g, '');
      if (/^\d{4,15}$/.test(clean)) whitelistSet.add(clean);
    }
    const cfgTierMap = new Map(
      (Array.isArray(state.config?.externalSources) ? state.config.externalSources : []).map((x) => [
        String(x?.id || '').toLowerCase(),
        String(x?.trustTier || '').toLowerCase() === 'verified' ? 'verified' : 'unverified',
      ])
    );
    const consensusMin = Math.max(2, Number(state.config?.externalPolicy?.consensusMinSources) || 2);

    const caseByIdMap = getCaseByAnyIdMap();
    const dmActiveBanIds = new Set();
    const dmTier3ForumIds = new Set();
    const allUnbannedIds = new Set();
    const acquittedIds = new Set();
    const pardonedIds = new Set();
    const verifiedOnlyUnbannedIds = new Set();
    const activeEmailSet = new Set();
    const nowMs = Date.now();
    let tempBansCount = 0;
    let recidivistCount = 0;
    let tier3ForumCasesCount = 0;

    for (const c of cases) {
      if (c.isRecidivist || Number(c.banCount || 0) > 1) recidivistCount += 1;
      if (c.status === 'BANNED' && c.expiresAt && Date.parse(c.expiresAt) > nowMs) tempBansCount += 1;
      if (c.status === 'TIER3') tier3ForumCasesCount += 1;
      const cIds = getCaseTelegramIds(c).map((x) => String(x)).filter((x) => !whitelistSet.has(x));
      if (c.status === 'BANNED' || (c.status === 'APPEALED' && c.appealFromStatus !== 'TIER3')) {
        for (const oneId of cIds) dmActiveBanIds.add(oneId);
        const hasSynthetic = isSyntheticCaseKey(c.telegramId);
        if (cIds.length > 0 || hasSynthetic) {
          for (const em of (c.emails || [])) {
            const cleanEm = String(em || '').trim().toLowerCase();
            if (cleanEm) activeEmailSet.add(cleanEm);
          }
        }
      } else if (c.status === 'TIER3' || (c.status === 'APPEALED' && c.appealFromStatus === 'TIER3')) {
        for (const oneId of cIds) dmTier3ForumIds.add(oneId);
      } else if (c.status === 'UNBANNED') {
        const isAcq = isCaseAcquitted(c);
        for (const oneId of cIds) {
          allUnbannedIds.add(oneId);
          if (isAcq) { acquittedIds.add(oneId); pardonedIds.delete(oneId); }
          else if (!acquittedIds.has(oneId)) pardonedIds.add(oneId);
        }
      }
    }
    for (const id of Array.from(dmTier3ForumIds)) {
      if (dmActiveBanIds.has(id) || allUnbannedIds.has(id)) dmTier3ForumIds.delete(id);
    }
    for (const [rawUid, rec] of Object.entries(state.unbans?.entries || {})) {
      const cleanUid = String(rawUid || '').replace(/\D/g, '');
      if (!/^\d{5,15}$/.test(cleanUid) || whitelistSet.has(cleanUid) || dmActiveBanIds.has(cleanUid)) continue;
      const linked = caseByIdMap.get(cleanUid);
      if (linked && (linked.status === 'BANNED' || linked.status === 'APPEALED')) {
        const bMs = Date.parse(linked.updatedAt || '') || 0;
        const uMs = Date.parse(rec?.at || '') || 0;
        if (bMs > uMs + 5000) continue;
      }
      const sc = rec?.scope === 'verified_only'
        ? 'verified_only'
        : (rec?.scope === 'all'
          ? 'all'
          : (/без доказательств|доказательств нет|ссылка не выдает доказательств|необоснован/i.test(String(rec?.reason || '')) ? 'verified_only' : 'all'));
      if (sc === 'all') {
        allUnbannedIds.add(cleanUid);
        verifiedOnlyUnbannedIds.delete(cleanUid);
        if (String(rec?.unbanReasonType || '').toLowerCase() === 'acquitted') {
          acquittedIds.add(cleanUid);
          pardonedIds.delete(cleanUid);
        } else if (!acquittedIds.has(cleanUid)) {
          pardonedIds.add(cleanUid);
        }
      } else if (!allUnbannedIds.has(cleanUid)) {
        verifiedOnlyUnbannedIds.add(cleanUid);
      }
    }
    for (const [optId, optV] of Object.entries(loadOptimisticVerdicts())) {
      const cleanOpt = String(optId || '').replace(/\D/g, '');
      if (!cleanOpt || whitelistSet.has(cleanOpt)) continue;
      if (optV?.status === 'UNBANNED') {
        dmActiveBanIds.delete(cleanOpt);
        verifiedOnlyUnbannedIds.delete(cleanOpt);
        allUnbannedIds.add(cleanOpt);
        const acq = String(optV?.unbanReasonType || optV?.lastVerdict?.unbanReasonType || '').toLowerCase() === 'acquitted';
        if (acq) { acquittedIds.add(cleanOpt); pardonedIds.delete(cleanOpt); }
        else if (!acquittedIds.has(cleanOpt)) pardonedIds.add(cleanOpt);
      } else if (optV?.status === 'BANNED' || optV?.status === 'APPEALED') {
        allUnbannedIds.delete(cleanOpt);
        acquittedIds.delete(cleanOpt);
        pardonedIds.delete(cleanOpt);
        verifiedOnlyUnbannedIds.delete(cleanOpt);
        dmActiveBanIds.add(cleanOpt);
      }
    }

    const tier2ActiveSet = new Set();
    const tier3ActiveSet = new Set();
    const verifiedMergedSet = new Set(dmActiveBanIds);
    const consensusSet = new Set(dmActiveBanIds);
    const maxSet = new Set(dmActiveBanIds);
    const extRawTotal = state.externalIds.length || s.externalTotal || s.bedolagaCount || 0;

    for (const extId of state.externalIds) {
      const cleanExt = String(extId || '').replace(/\D/g, '');
      if (!cleanExt || whitelistSet.has(cleanExt) || allUnbannedIds.has(cleanExt)) continue;
      const info = state.externalMap.get(cleanExt) || {};
      const srcs = Array.isArray(info.sources) ? info.sources : [];
      const hasVerifiedSrc = srcs.length
        ? srcs.some((src) => (cfgTierMap.get(String(src?.id || '').toLowerCase()) || String(src?.trustTier || '').toLowerCase()) === 'verified')
        : (String(info.trustTier || '').toLowerCase() === 'verified');
      const srcCount = Math.max(1, Number(info.sourceCount || srcs.length || 1));
      const isConsensus = Boolean(info.consensus || srcCount >= consensusMin);
      if (hasVerifiedSrc) {
        if (!verifiedOnlyUnbannedIds.has(cleanExt)) {
          tier2ActiveSet.add(cleanExt);
          verifiedMergedSet.add(cleanExt);
          consensusSet.add(cleanExt);
          maxSet.add(cleanExt);
        }
      } else {
        tier3ActiveSet.add(cleanExt);
        maxSet.add(cleanExt);
        if (isConsensus) consensusSet.add(cleanExt);
      }
    }

    for (const t3Id of dmTier3ForumIds) {
      maxSet.add(t3Id);
      const extInfo = state.externalMap.get(t3Id);
      if (extInfo && (1 + Math.max(1, Number(extInfo.sourceCount || (extInfo.sources || []).length || 1))) >= consensusMin) {
        consensusSet.add(t3Id);
      }
    }
    const tier3CombinedSet = new Set([...tier3ActiveSet, ...dmTier3ForumIds]);

    const tier1Count = dmActiveBanIds.size;
    const tier2Count = tier2ActiveSet.size;
    const tier3Count = tier3CombinedSet.size;
    const verifiedMergedCount = verifiedMergedSet.size;
    const consensusCount = consensusSet.size;
    const maxCount = maxSet.size;
    const extActiveCount = tier2Count + tier3ActiveSet.size;
    const emailsCount = activeEmailSet.size;
    const quarantinedCount = (state.externalSources || []).filter((x) => x.status === 'quarantined').length;
    const extFullUnbannedCount = state.externalIds.filter((id) => allUnbannedIds.has(String(id))).length;

    $('cntAll').textContent = total;
    $('cntPending').textContent = pending;
    $('cntBanned').textContent = banned;
    if ($('cntTier3Forum')) {
      $('cntTier3Forum').textContent = String(tier3ForumCasesCount);
      $('cntTier3Forum').setAttribute('title', `Жалоб портала в статусе Tier 3 (мало пруфов): ${tier3ForumCasesCount}. Внешние Tier 3 (${tier3ActiveSet.size}) — в разделе «Внешние базы».`);
    }
    $('cntAppealed').textContent = appealed;
    $('cntArchive').textContent = archive;
    $('cntBedolaga').textContent = extActiveCount;
    $('cntBedolaga')?.setAttribute('title', `Активных во внешних базах: ${extActiveCount} (Tier 2: ${tier2Count}, Tier 3 внешн.: ${tier3ActiveSet.size}, Tier 3 форум: ${dmTier3ForumIds.size}; снято из чистых: ${verifiedOnlyUnbannedIds.size}, полных разбанов: ${extFullUnbannedCount}, всего в выгрузке: ${extRawTotal})`);

    // Accepted / Rejected complaint stats across forum cases
    const acceptedCases = cases.filter((c) => c.status === 'BANNED' || c.status === 'APPEALED' || (c.status === 'UNBANNED' && c.hadPastBan));
    const acceptedCount = acceptedCases.length;
    const acceptedLaterUnbanned = acceptedCases.filter((c) => c.status === 'UNBANNED').length;
    const rejectedCount = cases.filter((c) => c.status === 'REJECTED').length;
    const decidedTotal = acceptedCount + rejectedCount;
    const accPct = decidedTotal > 0 ? Math.round((acceptedCount / decidedTotal) * 100) : 0;
    const rejPct = decidedTotal > 0 ? (100 - accPct) : 0;

    const setElTxt = (id, v) => { const el = $(id); if (el) el.textContent = String(v); };
    setElTxt('statTotalActiveBans', maxCount);
    setElTxt('statBanned', tier1Count);
    setElTxt('statBannedLabel', `Tier 1 · ${banned} кейс.`);
    setElTxt('statTier2Ext', tier2Count);
    setElTxt('statBedolaga', tier3Count);
    $('kpiExtActiveCard')?.setAttribute('title', `Всего активных в Tier 3: ${tier3Count} (внешние базы: ${tier3ActiveSet.size}, жалобы портала: ${dmTier3ForumIds.size}). Включены в blacklist-max.txt.`);
    setElTxt('statConsensus', consensusCount);
    setElTxt('statConsensusLabel', `Консенсус (≥ ${consensusMin})`);
    setElTxt('statWhitelist', whitelistSet.size);
    setElTxt('statPending', pending);
    setElTxt('statAppealed', appealed);
    setElTxt('statAcquitted', acquittedIds.size);
    setElTxt('statPardoned', pardonedIds.size);
    setElTxt('statTempBans', tempBansCount);
    setElTxt('statRecidivists', recidivistCount);
    setElTxt('statAcceptedComplaints', acceptedCount);
    setElTxt('statRejectedComplaints', rejectedCount);
    setElTxt('statVerifiedOnlyUnbanned', verifiedOnlyUnbannedIds.size);
    const effBanQ = s.effectiveBanQuorum ?? state.config?.governance?.banQuorumScore ?? 12;
    const effAppQ = s.effectiveAppealQuorum ?? state.config?.governance?.appealQuorumScore ?? 12;
    setElTxt('statQuorumInfo', `бан ${effBanQ} / апел. ${effAppQ}`);
    const qPill = $('statQuarantinePill');
    if (qPill) {
      qPill.classList.toggle('hidden', quarantinedCount <= 0);
      setElTxt('statQuarantinedSources', quarantinedCount);
    }
    const qModeLabel = (s.quorumMode || state.config?.governance?.quorumMode) === 'dynamic' ? 'динамический' : 'фиксированный';
    $('statQuorumPill')?.setAttribute('title', `Режим кворума: ${qModeLabel} · бан: ${effBanQ}, апелляция: ${effAppQ}${s.activeUsersWindow ? ` · активных за ${s.quorumWindowDays || 7} дн.: ${s.activeUsersWindow}` : ''}`);

    // Identical live counts & consensus label in BOTH #/integrate and right-sidebar «Экспорт и API-фиды»
    setElTxt('intConsensusBadge', `Консенсус · ≥ ${consensusMin} баз`);
    setElTxt('expConsensusLabel', `Консенсус (≥ ${consensusMin})`);
    setElTxt('intCntTier1', `${tier1Count} ID`);
    setElTxt('expCntTier1', tier1Count);
    setElTxt('intCntVerifiedMerged', `${verifiedMergedCount} ID`);
    setElTxt('expCntVerifiedMerged', verifiedMergedCount);
    setElTxt('intCntConsensus', `${consensusCount} ID`);
    setElTxt('expCntConsensus', consensusCount);
    setElTxt('intCntMax', `${maxCount} ID`);
    setElTxt('expCntMax', maxCount);
    setElTxt('intCntEmails', `${emailsCount} Email`);
    setElTxt('expCntEmails', emailsCount);
    setElTxt('intCntJson', `${maxCount} записей`);
    setElTxt('expCntJson', maxCount);

    $('kpiAcceptedCard')?.setAttribute('title', `Принятые жалобы: ${acceptedCount} (в ЧС: ${banned}, на апелляции: ${appealed}, позже разбанено: ${acceptedLaterUnbanned})`);
    $('kpiRejectedCard')?.setAttribute('title', `Отклонённые жалобы: ${rejectedCount}`);
    const vWrap = $('statVerdictBarWrap');
    if (vWrap) {
      vWrap.classList.toggle('hidden', decidedTotal === 0);
      if (decidedTotal > 0) {
        if ($('statVerdictSummary')) $('statVerdictSummary').textContent = `Принято ${acceptedCount} · Отклонено ${rejectedCount}`;
        if ($('statVerdictPct')) $('statVerdictPct').textContent = `${accPct}% одобр.`;
        if ($('statVerdictFillAcc')) $('statVerdictFillAcc').style.width = `${accPct}%`;
        if ($('statVerdictFillRej')) $('statVerdictFillRej').style.width = `${rejPct}%`;
      }
    }

    // Personal complaints & joined-cases counter only (no global reporter leaderboard)
    const repSec = $('statReportersSection');
    const mySlotEl = $('statMyReportsSlot');
    if (repSec && mySlotEl) {
      if (state.user) {
        const myKeys = getCurrentUserReporterKeys();
        const myCases = cases.filter((c) => getCaseReporters(c).some((r) => {
          const inf = describeReporter(r);
          return myKeys.has(inf.key) || myKeys.has(String(r).toLowerCase().replace(/^@+/, ''));
        }));
        const myAccepted = myCases.filter((c) => c.status === 'BANNED' || c.status === 'APPEALED' || (c.status === 'UNBANNED' && c.hadPastBan)).length;
        const myRejected = myCases.filter((c) => c.status === 'REJECTED').length;
        const myToken = state.user.linkedGithub || state.user.login;
        const isMineActive = Boolean(state.feedReporter && myKeys.has(state.feedReporter.toLowerCase().replace(/^@+/, '')));
        repSec.classList.remove('hidden');
        if ($('statReportersCountPill')) $('statReportersCountPill').textContent = String(myCases.length);
        mySlotEl.innerHTML = `
          <button type="button" class="stat-my-reports-btn${isMineActive ? ' active' : ''}" data-stat-reporter="${escapeHtml(myToken)}" title="Показать ваши жалобы и ветки, где вы присоединились">
            <span>Мои жалобы и участия</span>
            <strong>${myCases.length}</strong>
          </button>
          <div class="stat-my-meta">Принято: <strong>${myAccepted}</strong> · Отклонено: <strong>${myRejected}</strong></div>
        `;
        mySlotEl.querySelector('[data-stat-reporter]')?.addEventListener('click', () => {
          if (isMineActive) navigateTo('/feed');
          else navigateTo(`/feed?reporter=${encodeURIComponent(myToken)}`);
        });
      } else {
        repSec.classList.add('hidden');
        mySlotEl.innerHTML = '';
      }
    }

    $('kpiTotalActiveCard')?.setAttribute('title', `Всего уникальных ID в Max-фиде: ${maxCount} (Tier 1: ${tier1Count} · Tier 2: ${tier2Count} · Tier 3: ${tier3Count} · снято только из чистых: ${verifiedOnlyUnbannedIds.size})`);
    $('kpiForumTier1Card')?.setAttribute('title', `Tier 1 (DonMatteo с пруфами): ${tier1Count} уникальных ID в ${banned} кейсах`);
    $('kpiExtTier2Card')?.setAttribute('title', `Внешние Tier 2 (проверенные с пруфами): ${tier2Count} активных ID`);
    $('kpiExtActiveCard')?.setAttribute('title', `Внешние Tier 3 (без строгих пруфов, в Max): ${tier3Count} активных ID (снято только из чистых: ${verifiedOnlyUnbannedIds.size})`);
    $('kpiConsensusCard')?.setAttribute('title', `Консенсус (≥ ${consensusMin} независимых баз + Tier 1/2): ${consensusCount} ID`);
    $('kpiWhitelistCard')?.setAttribute('title', `Системный белый список: ${whitelistSet.size} ID (исключены из ВСЕХ фидов, включая Max)`);
    $('kpiAcquittedCard')?.setAttribute('title', `Оправдано (невиновность доказана): ${acquittedIds.size} ID (полностью сняты)`);
    $('kpiPardonedCard')?.setAttribute('title', `Помиловано / истёк срок: ${pardonedIds.size} ID (полностью сняты; ранее в ЧС)`);

    if (state.extVersion?.version) $('extVerSidebar').textContent = `v${state.extVersion.version}`;
    $('statSyncFooter').textContent = s.bedolagaSyncedAt
      ? `Источников: ${activeSrcs} · ${formatDate(s.bedolagaSyncedAt)}`
      : `${state.externalSourceLabel} (${extActiveCount})`;
    const mergedDescEl = $('mergedFeedDynamicDesc');
    if (mergedDescEl) {
      const activeVerifiedExt = (state.externalSources || []).filter((x) => x.enabled !== false && String(x.trustTier || '').toLowerCase() === 'verified');
      if (activeVerifiedExt.length) {
        const listStr = activeVerifiedExt.map((x) => `${x.name} (${x.count ?? 0})`).join(', ');
        mergedDescEl.innerHTML = `Объединяет проверенную базу DonMatteo и внешние базы с доказательствами (<strong>${activeVerifiedExt.length}</strong>): <code>${escapeHtml(listStr)}</code>. Зеркальный путь: <code>feeds/blacklist-verified.txt</code>. Разбаненные по апелляции автоматически исключаются.`;
      } else {
        mergedDescEl.innerHTML = 'Объединяет проверенную базу DonMatteo и внешние базы с доказательствами (<code>trustTier: "verified"</code>, пока не подключены). Зеркальный путь: <code>feeds/blacklist-verified.txt</code>.';
      }
    }
    const baseFeedUrl = (state.vpsMode && window.location?.origin)
      ? window.location.origin
      : `https://raw.githubusercontent.com/${state.repoFull}/refs/heads/main`;
    setElTxt('urlVerifiedOnly', `${baseFeedUrl}/blacklist.txt`);
    setElTxt('urlMergedOnly', `${baseFeedUrl}/feeds/blacklist-merged.txt`);
    setElTxt('urlConsensusOnly', `${baseFeedUrl}/feeds/blacklist-consensus.txt`);
    setElTxt('urlMaxOnly', `${baseFeedUrl}/feeds/blacklist-max.txt`);
    setElTxt('urlEmailsOnly', `${baseFeedUrl}/feeds/emails-blacklist.txt`);
    setElTxt('jsonFeedCode', `${baseFeedUrl}/feeds/blacklist.json`);
    setElTxt('envVerifiedCode', `BLACKLIST_CHECK_ENABLED=true\nBLACKLIST_GITHUB_URL=${baseFeedUrl}/blacklist.txt`);
    setElTxt('envMergedCode', `BLACKLIST_CHECK_ENABLED=true\nBLACKLIST_GITHUB_URL=${baseFeedUrl}/feeds/blacklist-merged.txt`);
    setElTxt('envConsensusCode', `BLACKLIST_CHECK_ENABLED=true\nBLACKLIST_GITHUB_URL=${baseFeedUrl}/feeds/blacklist-consensus.txt`);
    setElTxt('envMaxCode', `BLACKLIST_CHECK_ENABLED=true\nBLACKLIST_GITHUB_URL=${baseFeedUrl}/feeds/blacklist-max.txt`);
    document.querySelectorAll('[data-copy-feed-url][data-feed-path]').forEach((btn) => {
      const relPath = btn.getAttribute('data-feed-path');
      if (relPath) btn.setAttribute('data-copy-feed-url', `${baseFeedUrl}/${relPath}`);
    });

    if ($('heroKickerText')) {
      $('heroKickerText').textContent = state.vpsMode ? 'Режим VPS Real-Time (SQLite WAL + SSE)' : 'Открытый реестр сообщества с пруфами в Git';
    }
    if ($('heroExtSourcesCount')) {
      $('heroExtSourcesCount').textContent = String(activeSrcs);
    }

    const cats = state.config?.categories || [];
    const maxVisibleCats = 10;
    const catRows = cats.map((cat, idx) => ({
      cat,
      idx,
      count: cases.filter((c) => c.category === cat.id).length,
      isActive: state.feedCategory === cat.id,
    }));
    const needsCollapse = catRows.length > maxVisibleCats;
    const visibleRows = (needsCollapse && !state.showAllSidebarCats)
      ? catRows.filter((r) => r.idx < maxVisibleCats || r.count > 0 || r.isActive)
      : catRows;
    const hiddenCatsCount = catRows.length - visibleRows.length;

    $('categoryNavList').innerHTML = visibleRows
      .map(({ cat, count, isActive }) => `
        <a href="#/feed?cat=${encodeURIComponent(cat.id)}" data-nav="cat-${escapeHtml(cat.id)}" class="nav-item cat-nav-item${isActive ? ' active' : ''}" title="${escapeHtml(cat.label)}">
          <span class="nav-main cat-nav-main"><span class="nav-ico cat-nav-ico"><span class="sdot ${count > 0 ? 'sdot-orange' : 'sdot-gray'}"></span></span><span class="nav-txt cat-nav-label">${escapeHtml(cat.label)}</span></span>
          <span class="nav-count${count > 0 ? ' nav-count-nonzero' : ''}">${count}</span>
        </a>
      `)
      .join('') + (needsCollapse ? `
        <button id="toggleSidebarCatsBtn" class="cat-more-btn" type="button">
          ${state.showAllSidebarCats ? 'Свернуть категории ▴' : `Показать ещё категории (+${hiddenCatsCount}) ▾`}
        </button>
      ` : '');

    $('toggleSidebarCatsBtn')?.addEventListener('click', () => {
      state.showAllSidebarCats = !state.showAllSidebarCats;
      renderSidebarAndStats();
    });

    const formCatSel = $('formCategory');
    if (formCatSel && cats.length) {
      const prevVal = formCatSel.value;
      formCatSel.innerHTML = cats
        .map((cat) => `<option value="${escapeHtml(cat.id)}">${escapeHtml(cat.icon || '📎')} ${escapeHtml(cat.id)} — ${escapeHtml(cat.label)}</option>`)
        .join('');
      if (cats.some((c) => c.id === prevVal)) formCatSel.value = prevVal;
    }
  }

  // ---------------------------------------------------------------------------
  // VIEW 1: Feed (with Multi-Reporter Avatar Stacks & Unban History)
  // ---------------------------------------------------------------------------
  function formatShortDateOnly(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('ru-RU');
  }

  function isCaseAcquitted(c) {
    if (!c) return false;
    const t = String(c.unbanReasonType || c.lastVerdict?.unbanReasonType || '').toLowerCase();
    if (t === 'acquitted') return true;
    if (t === 'pardoned' || t === 'verified_only') return false;
    const lvType = String(c.lastVerdict?.type || '').toUpperCase();
    return lvType.includes('APPEAL_APPROVED') || lvType.includes('ACQUITTED');
  }

  function getUnbanBadgeHtml(c) {
    if (!c || c.status !== 'UNBANNED') return '';
    if (isCaseAcquitted(c)) {
      return '<span class="badge badge-acquitted" title="Невиновность доказана через апелляцию или проверку">✓ Оправдан (невиновность доказана)</span>';
    }
    return '<span class="badge badge-pardoned" title="Бан снят администрацией или истёк срок; ранее находился в ЧС">📜 Ранее в ЧС · Помилован</span>';
  }

  function getTempBanAndRecidivismHtml(c) {
    if (!c) return '';
    const bits = [];
    if (c.status === 'BANNED' && c.expiresAt) {
      const ds = formatShortDateOnly(c.expiresAt);
      if (ds) bits.push(`<span class="badge badge-tempban" title="Временный бан с автоматическим снятием">⏳ До ${escapeHtml(ds)}</span>`);
    }
    if (c.isRecidivist || Number(c.banCount) > 1) {
      const cnt = Math.max(2, Number(c.banCount) || 2);
      bits.push(`<span class="badge badge-recidivist" title="Повторное нарушение — авто-перманент">🔥 Рецидив ×${cnt}</span>`);
    }
    return bits.join('');
  }

  function getEffectiveQuorumsClient() {
    const g = state.config?.governance || {};
    const dyn = state.audienceSummary?.quorums || state.audienceSummary?.dynamicQuorum || null;
    if (dyn && Number(dyn.banQuorum) > 0) {
      return {
        mode: dyn.mode || g.quorumMode || 'fixed',
        banQuorum: Number(dyn.banQuorum) || (g.banQuorumScore ?? 6),
        appealQuorum: Number(dyn.appealQuorum) || (g.appealQuorumScore ?? 8),
        activeBase: Number(dyn.basisValue ?? dyn.activeBase ?? state.audienceSummary?.activeUsersWindow ?? 0),
        windowDays: Number(dyn.windowDays || g.dynamicQuorum?.windowDays || 7),
      };
    }
    const st = state.index?.stats || {};
    if (Number(st.effectiveBanQuorum) > 0) {
      return {
        mode: st.quorumMode || g.quorumMode || 'fixed',
        banQuorum: Number(st.effectiveBanQuorum) || (g.banQuorumScore ?? 6),
        appealQuorum: Number(st.effectiveAppealQuorum) || (g.appealQuorumScore ?? 8),
        activeBase: Number(st.quorumBasisValue ?? 0),
        windowDays: Number(st.quorumWindowDays || g.dynamicQuorum?.windowDays || 7),
      };
    }
    return {
      mode: 'fixed',
      banQuorum: Number(g.banQuorumScore ?? 6),
      appealQuorum: Number(g.appealQuorumScore ?? 8),
      activeBase: 0,
      windowDays: Number(g.dynamicQuorum?.windowDays || 7),
    };
  }

  function getSystemWhitelistSetClient() {
    const set = new Set();
    for (const item of (Array.isArray(state.config?.systemWhitelist) ? state.config.systemWhitelist : [])) {
      const clean = String(typeof item === 'object' ? item?.id : item || '').replace(/\D/g, '');
      if (/^\d{4,15}$/.test(clean)) set.add(clean);
    }
    return set;
  }

  function getSourceHealthBadgeHtml(rt) {
    const h = rt?.health;
    if (!h || typeof h.score !== 'number') return '';
    const g = String(h.grade || 'C').toUpperCase();
    const cls = g === 'A' ? 'badge-health-a' : (g === 'B' ? 'badge-health-b' : (g === 'C' ? 'badge-health-c' : 'badge-health-d'));
    const tip = `Причины: ${h.reasonPct ?? 0}% · Пруфы: ${h.proofPct ?? 0}% · Совпад. с DM: ${h.confirmedByDonMatteo ?? 0} · Оправдано: ${h.acquittedCount ?? 0} · Помиловано: ${h.pardonedCount ?? 0} · Пересечений: ${h.overlapCount ?? 0}`;
    return `<span class="badge ${cls}" title="${escapeHtml(tip)}">Здоровье: ${escapeHtml(g)} · ${h.score}/100</span>`;
  }

  function getSourceQuarantineHtml(src, rt) {
    if (!rt || rt.status !== 'quarantined') return '';
    const qInfo = rt.quarantine || {};
    const dAbs = qInfo.deltaAbs ?? rt.quarantineDelta ?? '?';
    const dPct = qInfo.deltaPct ?? rt.quarantineDeltaPct ?? '?';
    return `<span class="badge badge-quarantine" title="Обновление заблокировано анти-отравлением. Работает безопасный кэш.">🚧 На карантине (+${escapeHtml(String(dAbs))} / +${escapeHtml(String(dPct))}%)</span>`;
  }

  function renderFeed() {
    const listWrap = $('threadsList');
    let list = Array.isArray(state.index.cases) ? state.index.cases.slice() : [];

    const headingMap = {
      ALL: ['Лента жалоб', 'Общий антифрод-реестр с доказательствами: фиксируются не только нарушители VPN, но и любые скамеры, мошенники и ненадёжные сервисы.'],
      PENDING: ['Активные голосования', 'Открытые жалобы, ожидающие кворума сообщества или решения модератора/управляющего.'],
      BANNED: ['Подтверждённый чёрный список', 'Пользователи и сервисы с доказанными нарушениями — включены в чистый blacklist.txt (Tier 1).'],
      TIER3: ['Tier 3 · жалобы портала (мало пруфов)', 'Жалобы пользователей нашего портала, по которым не хватило доказательств для строгого ЧС (Tier 1) или не набрался кворум. Попадают только в blacklist-max.txt. Записи Tier 3 из сторонних списков находятся в разделе «Внешние базы».'],
      APPEALED: ['Открытые апелляции', 'Пересмотр блокировок с контрдоказательствами.'],
      ACCEPTED: ['Принятые жалобы', 'Кейсы, по которым жалоба подтвердилась и пользователь был внесён в чёрный список.'],
      REJECTED: ['Отклонённые жалобы', 'Жалобы, отклонённые голосованием или решением модерации.'],
      ACQUITTED: ['Оправданные пользователи', 'Кейсы со снятым баном и доказанной невиновностью (через апелляцию или проверку).'],
      PARDONED: ['Помилованные (ранее в ЧС)', 'Кейсы, где бан снят администрацией или истёк срок без доказательства невиновности.'],
      TEMP: ['Временные баны', 'Активные блокировки с установленным сроком автоматического снятия.'],
      RECIDIVIST: ['Рецидивисты', 'Кейсы с повторными нарушениями (banCount > 1).'],
      ARCHIVE: ['Архив и история разбанов', 'Неизменяемая история: разбаненные (исключены из активных списков ботов) и отклонённые жалобы.'],
    };

    const [hTitle, hSub] = headingMap[state.feedStatus] || headingMap.ALL;
    const repInfoFilter = state.feedReporter ? describeReporter(state.feedReporter) : null;
    $('feedHeading').textContent = state.feedCategory
      ? `Категория: ${getCategoryInfo(state.feedCategory).label}`
      : (repInfoFilter ? `Жалобы от ${repInfoFilter.display}` : hTitle);
    $('feedSubheading').textContent = hSub;

    if (state.feedStatus === 'ARCHIVE') list = list.filter((c) => c.status === 'UNBANNED' || c.status === 'REJECTED');
    else if (state.feedStatus === 'ACCEPTED') list = list.filter((c) => c.status === 'BANNED' || c.status === 'APPEALED' || (c.status === 'UNBANNED' && c.hadPastBan));
    else if (state.feedStatus === 'ACQUITTED') list = list.filter((c) => c.status === 'UNBANNED' && isCaseAcquitted(c));
    else if (state.feedStatus === 'PARDONED') list = list.filter((c) => c.status === 'UNBANNED' && !isCaseAcquitted(c));
    else if (state.feedStatus === 'TEMP') list = list.filter((c) => c.status === 'BANNED' && Boolean(c.expiresAt) && Date.parse(c.expiresAt) > Date.now());
    else if (state.feedStatus === 'RECIDIVIST') list = list.filter((c) => Boolean(c.isRecidivist) || Number(c.banCount || 0) > 1);
    else if (state.feedStatus !== 'ALL') list = list.filter((c) => c.status === state.feedStatus);
    if (state.feedCategory) list = list.filter((c) => c.category === state.feedCategory);
    if (state.feedReporter) list = list.filter((c) => caseMatchesReporterFilter(c, state.feedReporter));
    if (state.feedOnlyNoReason) list = list.filter((c) => isWeakLocalCaseReason(c));
    $('feedNoReasonBtn')?.classList.toggle('active', Boolean(state.feedOnlyNoReason));

    const q = state.feedSearch.trim().toLowerCase().replace(/^@/, '');
    if (q) {
      list = list.filter((c) => {
        const repFlat = getCaseReporters(c).flatMap((r) => [r, describeReporter(r).display]);
        const hay = [...getCaseTelegramIds(c), ...(c.usernames || []), ...(c.emails || []), ...repFlat, c.category, getCategoryInfo(c.category).label, c.summary, c.lastVerdict?.note || ''].join(' ').toLowerCase();
        return hay.includes(q);
      });
    }

    const hasFilter = state.feedStatus !== 'ALL' || Boolean(state.feedCategory) || Boolean(state.feedReporter) || Boolean(q) || Boolean(state.feedOnlyNoReason);
    $('activeFilterBar').classList.toggle('hidden', !hasFilter);
    if (hasFilter) {
      const parts = [];
      if (state.feedStatus !== 'ALL') parts.push(`Раздел: ${hTitle}`);
      if (state.feedCategory) parts.push(`Категория: ${getCategoryInfo(state.feedCategory).label}`);
      if (repInfoFilter) parts.push(`Заявитель: ${repInfoFilter.display}${repInfoFilter.isExternalTg ? ' (TG)' : ''}`);
      if (q) parts.push(`Поиск: «${q}»`);
      if (state.feedOnlyNoReason) parts.push('Без обоснования / пруфов');
      $('activeFilterLabel').textContent = parts.join(' · ');
    }

    if (state.feedSort === 'voting') {
      list = list.filter((c) => c.status === 'PENDING' || c.status === 'APPEALED');
      list.sort((a, b) => (b.votes?.scoreFor || 0) - (a.votes?.scoreFor || 0));
    } else if (state.feedSort === 'reporters') {
      list.sort((a, b) => getCaseReporters(b).length - getCaseReporters(a).length);
    } else if (state.feedSort === 'top') {
      list.sort((a, b) => ((b.votes?.scoreFor || 0) - (b.votes?.scoreAgainst || 0)) - ((a.votes?.scoreFor || 0) - (a.votes?.scoreAgainst || 0)));
    } else if (state.feedSort === 'proofs') {
      list.sort((a, b) => (b.evidenceCount || 0) - (a.evidenceCount || 0));
    } else {
      list.sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));
    }

    const bannedInList = list.filter((c) => c.status === 'BANNED' || c.status === 'APPEALED');
    const showFeedBulk = Boolean(state.canBulkUnban && (state.feedStatus === 'BANNED' || state.selectedBulkFeedIds.size > 0 || (state.feedOnlyNoReason && bannedInList.length > 0)));
    if ($('feedBulkBar')) {
      $('feedBulkBar').classList.toggle('hidden', !showFeedBulk);
      if (showFeedBulk) {
        const selCnt = state.selectedBulkFeedIds.size;
        $('feedBulkCountBadge').textContent = `Выбрано: ${selCnt}`;
        $('feedBulkSelectAllBtn').innerHTML = `${UI_ICONS.check}<span>Выбрать все в ЧС (${bannedInList.length})</span>`;
        $('feedBulkUnbanBtn').disabled = selCnt === 0;
        $('feedBulkUnbanBtn').innerHTML = `${UI_ICONS.unlock}<span>Массово разбанить${selCnt ? ` (${selCnt})` : ''}</span>`;
      }
    }

    if (!list.length) {
      if (state.feedStatus === 'TIER3' && !state.feedCategory && !state.feedReporter && !q) {
        const extT3 = Number(state.index?.stats?.tier3ActiveCount || state.externalIds?.length || 0);
        listWrap.innerHTML = `
          <div class="empty-card">
            <div style="font-weight:800;color:#fff;font-size:15px;margin-bottom:6px;">Среди жалоб портала пока нет записей уровня Tier 3</div>
            <p class="muted" style="max-width:520px;margin:0 auto 14px;">Сюда попадают только жалобы с нашего портала, которым не хватило пруфов для строгого ЧС (Tier 1) или кворума на голосовании. Все записи Tier 3 из подключённых сторонних списков (сейчас ${extT3}) находятся в разделе «Внешние базы».</p>
            <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
              <a href="#/bedolaga" class="btn btn-secondary btn-sm">🌐 Открыть внешние базы (${extT3})</a>
              <a href="#/create" class="btn btn-primary btn-sm">+ Подать жалобу</a>
            </div>
          </div>
        `;
      } else {
        listWrap.innerHTML = `
          <div class="empty-card">
            
            <div style="font-weight:800;color:#fff;font-size:15px;margin-bottom:6px;">В этом разделе пока нет записей</div>
            <p class="muted" style="max-width:460px;margin:0 auto 14px;">Подайте первую жалобу с доказательствами — файлы сохранятся в папку пользователя в GitHub, а ниже доступны объединённые внешние базы.</p>
            <a href="#/create" class="btn btn-primary btn-sm">+ Подать первую жалобу</a>
          </div>
        `;
      }
    } else {
      const eq = getEffectiveQuorumsClient();
      const banQuorum = eq.banQuorum;
      const appealQuorum = eq.appealQuorum;
      const eqHint = eq.mode === 'dynamic' ? ` (авто · живых: ${eq.activeBase})` : '';

      listWrap.innerHTML = list
        .map((c) => {
          const meta = STATUS_META[c.status] || STATUS_META.PENDING;
          const cat = getCategoryInfo(c.category);
          const reporters = getCaseReporters(c);
          const scoreFor = c.votes?.scoreFor || 0;
          const scoreAgainst = c.votes?.scoreAgainst || 0;
          const totalScore = scoreFor + scoreAgainst;
          const quorum = c.status === 'APPEALED' ? appealQuorum : banQuorum;
          const pctFor = totalScore > 0 ? Math.round((scoreFor / totalScore) * 100) : 0;
          const pctAgainst = totalScore > 0 ? (100 - pctFor) : 0;
          const minRatioPct = Math.round(((c.status === 'APPEALED' ? state.config?.governance?.appealMinApprovalRatio : state.config?.governance?.banMinApprovalRatio) ?? 0.75) * 100);
          const scoreColor = totalScore === 0 ? '' : (pctFor >= minRatioPct ? 'vote-score-for' : (pctAgainst >= minRatioPct ? 'vote-score-against' : ''));
          const userLabel = (c.usernames || []).length ? ` (${c.usernames.map((u) => `@${u}`).join(', ')})` : '';
          const thumbs = (c.previewImages || []).slice(0, 3);
          const extraFiles = Math.max(0, (c.evidenceCount || 0) - thumbs.length);

          const canSelectFeedBulk = Boolean(state.canBulkUnban && (c.status === 'BANNED' || c.status === 'APPEALED'));
          const isFeedSel = canSelectFeedBulk && state.selectedBulkFeedIds.has(String(c.telegramId));
          return `
            <article class="thread-card${isFeedSel ? ' bulk-selected' : ''}" data-open-thread="${escapeHtml(c.telegramId)}">
              ${(c.status === 'PENDING' || c.status === 'APPEALED') ? `
              <div class="thread-vote-col" title="ЗА: ${scoreFor} (${pctFor}%) · ПРОТИВ: ${scoreAgainst} (${pctAgainst}%) · Кворум: ${totalScore}/${quorum}${eqHint}">
                <span class="vote-arrow">ЗА</span>
                <span class="vote-score ${scoreColor}">${pctFor}%</span>
                <span class="vote-sub">${totalScore} / ${quorum}</span>
              </div>` : `
              <div class="thread-vote-col verdict-tile ${c.status === 'BANNED' ? 'verdict-banned' : (c.status === 'TIER3' ? 'verdict-tier3' : (c.status === 'UNBANNED' ? 'verdict-unbanned' : 'verdict-rejected'))}" title="Итоговое решение: ${escapeHtml(meta.label)}${totalScore > 0 ? ` · ЗА: ${scoreFor} / ПРОТИВ: ${scoreAgainst}` : ''}">
                <span class="verdict-svg-wrap" aria-hidden="true">${c.status === 'BANNED'
                  ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><line x1="8.5" y1="8.5" x2="15.5" y2="15.5"/><line x1="15.5" y1="8.5" x2="8.5" y2="15.5"/></svg>'
                  : (c.status === 'TIER3'
                    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>'
                    : (c.status === 'UNBANNED'
                      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="8.5 12 11 14.5 15.5 9.5"/></svg>'
                      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="9" y1="9" x2="15" y2="15"/><line x1="15" y1="9" x2="9" y2="15"/></svg>'))}</span>
                <span class="verdict-svg-label">${c.status === 'BANNED' ? 'В ЧС' : (c.status === 'TIER3' ? 'TIER 3' : (c.status === 'UNBANNED' ? (isCaseAcquitted(c) ? 'ОПРАВД.' : 'ПОМИЛ.') : 'ОТКЛ.'))}</span>
              </div>`}
              <div class="thread-body">
                <div class="thread-meta-top">
                  <div class="thread-author-row">
                    ${canSelectFeedBulk ? `<label class="bulk-cb-wrap" title="Выбрать для массового разбана" data-stop-open="1"><input class="bulk-cb" type="checkbox" data-feed-bulk-cb="${escapeHtml(c.telegramId)}" ${isFeedSel ? 'checked' : ''} /></label>` : ''}
                    ${renderReportersMiniHtml(reporters)}
                    <span>·</span>
                    <span>${formatDate(c.updatedAt)}</span>
                  </div>
                  <div class="thread-badges">
                    <span class="badge ${meta.badge}">${meta.icon} ${meta.label}</span>
                    ${getUnbanBadgeHtml(c)}
                    ${getTempBanAndRecidivismHtml(c)}
                    <span class="badge badge-gray">${escapeHtml(cat.label)}</span>
                    ${(c.emails || []).length ? `<span class="badge badge-purple" title="${escapeHtml(c.emails.join(', '))}">Email: ${escapeHtml(c.emails[0])}${c.emails.length > 1 ? ` +${c.emails.length - 1}` : ''}</span>` : ''}
                    ${(() => { const sNames = getCaseExternalSourceNames(c); return sNames.length ? `<span class="badge badge-blue" title="Источник: ${escapeHtml(sNames.join(' + '))}">База: ${escapeHtml(sNames.join(' + '))}</span>` : ''; })()}
                  </div>
                </div>
                ${(() => `<h3 class="thread-title">${formatCasePrimaryTitle(c, { htmlMode: true })}${escapeHtml(userLabel)}</h3>`)()}
                <p class="thread-excerpt">${linkifySafeHtml(c.summary || 'Откройте карточку для просмотра доказательств и истории.')}</p>
                ${c.lastVerdict ? `
                  <div class="verdict-history-banner ${c.status === 'BANNED' ? 'banned' : ''}">
                    <strong>Вердикт: ${escapeHtml(EVENT_LABELS[c.lastVerdict.type] || c.lastVerdict.type)}</strong> · @${escapeHtml(c.lastVerdict.actor || 'system')} · ${formatDate(c.lastVerdict.at)}${c.lastVerdict.note ? ` — «${escapeHtml(c.lastVerdict.note)}»` : ''}
                  </div>
                ` : ''}
                ${thumbs.length ? `
                  <div class="thread-thumbs">
                    ${thumbs.map((p) => `<img class="thread-thumb" src="${escapeHtml(resolveProofUrl(p))}" alt="Пруф" loading="lazy" />`).join('')}
                    ${extraFiles > 0 ? `<div class="thread-thumb-more">+${extraFiles}</div>` : ''}
                  </div>
                ` : ''}
                ${c.status === 'PENDING' || c.status === 'APPEALED'
                  ? `<div class="progress-track progress-split" title="ЗА: ${pctFor}% · ПРОТИВ: ${pctAgainst}% · Кворум: ${totalScore}/${quorum}"><div class="progress-fill-for" style="width:${pctFor}%"></div><div class="progress-fill-against" style="width:${pctAgainst}%"></div></div>` : ''}
                <div class="thread-footer">
                  <div class="thread-stats">
                    <span>Заявителей: <strong>${reporters.length}</strong></span>
                    <span>Пруфов: <strong>${c.evidenceCount || 0}</strong></span>
                    <span>Комментариев: <strong>${c.commentCount || 0}</strong></span>
                    <span>Событий: <strong>${c.timelineCount || 0}</strong></span>
                  </div>
                  <span class="thread-open-cta">Открыть досье →</span>
                </div>
              </div>
            </article>
          `;
        })
        .join('');

      listWrap.querySelectorAll('[data-stop-open]').forEach((el) => {
        el.addEventListener('click', (e) => e.stopPropagation());
      });
      listWrap.querySelectorAll('[data-feed-bulk-cb]').forEach((cb) => {
        cb.addEventListener('change', (e) => {
          e.stopPropagation();
          const id = cb.getAttribute('data-feed-bulk-cb');
          if (cb.checked) state.selectedBulkFeedIds.add(id);
          else state.selectedBulkFeedIds.delete(id);
          renderFeed();
        });
      });
      listWrap.querySelectorAll('[data-open-thread]').forEach((card) => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('[data-stop-open]')) return;
          navigateTo(`/case/${card.getAttribute('data-open-thread')}`);
        });
      });
    }

  }

  // ---------------------------------------------------------------------------
  // VIEW 2: Full Dossier + All Reporters Box + Inline Proof Adder + Staff Ban/Unban
  // ---------------------------------------------------------------------------

  function renderProofCardsHtml(proofs) {
    return dedupeProofRefs(proofs || []).map((rawItem, idx) => {
      const url = resolveProofUrl(rawItem);
      const name = String(rawItem).split('/').pop() || `proof-${idx + 1}`;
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
      return `<a class="ev-file-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${UI_ICONS.clip}<span>${escapeHtml(name)}</span></a>`;
    }).join('');
  }


  const lbZoom = {
    scale: 1,
    renderedScale: 1,
    minScale: 1,
    maxScale: 10,
    baseW: 0,
    baseH: 0,
    naturalW: 0,
    naturalH: 0,
    x: 0,
    y: 0,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragOrigX: 0,
    dragOrigY: 0,
    pinching: false,
    pinchStartDist: 0,
    pinchStartScale: 1,
    pinchLastMidX: 0,
    pinchLastMidY: 0,
    lastTapAt: 0,
    lastTapX: 0,
    lastTapY: 0,
    settleTimer: null,
  };

  function recomputeLightboxMetrics() {
    const stage = $('lightboxStage');
    const img = $('lightboxImg');
    if (!stage || !img) return;
    const sw = Math.max(120, stage.clientWidth || window.innerWidth - 16);
    const sh = Math.max(120, stage.clientHeight || window.innerHeight - 120);
    const nw = img.naturalWidth || img.offsetWidth || sw;
    const nh = img.naturalHeight || img.offsetHeight || sh;
    lbZoom.naturalW = nw;
    lbZoom.naturalH = nh;
    const fitRatio = Math.min(sw / nw, sh / nh, 1);
    lbZoom.baseW = Math.max(1, Math.round(nw * fitRatio));
    lbZoom.baseH = Math.max(1, Math.round(nh * fitRatio));
    const nativeScale = Math.max(nw / lbZoom.baseW, nh / lbZoom.baseH, 1);
    lbZoom.maxScale = Math.max(8, Math.min(20, Math.ceil(nativeScale * 2.5)));
  }

  function clampLightboxPan() {
    if (lbZoom.scale <= 1.005) {
      lbZoom.scale = 1;
      lbZoom.x = 0;
      lbZoom.y = 0;
      return;
    }
    const stage = $('lightboxStage');
    const img = $('lightboxImg');
    if (!stage || !img) return;
    if (!lbZoom.baseW || !lbZoom.baseH) recomputeLightboxMetrics();
    const sw = stage.clientWidth || window.innerWidth;
    const sh = stage.clientHeight || window.innerHeight;
    const iw = (lbZoom.baseW || img.offsetWidth || sw) * lbZoom.scale;
    const ih = (lbZoom.baseH || img.offsetHeight || sh) * lbZoom.scale;
    const maxX = Math.max(0, (iw - sw) / 2 + 28);
    const maxY = Math.max(0, (ih - sh) / 2 + 28);
    lbZoom.x = Math.max(-maxX, Math.min(maxX, lbZoom.x));
    lbZoom.y = Math.max(-maxY, Math.min(maxY, lbZoom.y));
  }

  function commitCrispLightboxResolution() {
    const img = $('lightboxImg');
    if (!img) return;
    if (!lbZoom.baseW || !lbZoom.baseH) recomputeLightboxMetrics();
    if (!lbZoom.baseW || !lbZoom.baseH) return;
    const w = Math.max(1, Math.round(lbZoom.baseW * lbZoom.scale));
    const h = Math.max(1, Math.round(lbZoom.baseH * lbZoom.scale));
    img.classList.add('is-sized');
    img.style.width = `${w}px`;
    img.style.height = `${h}px`;
    lbZoom.renderedScale = lbZoom.scale;
    img.style.transform = lbZoom.scale > 1.01
      ? `translate(${lbZoom.x.toFixed(1)}px, ${lbZoom.y.toFixed(1)}px)`
      : 'none';
  }

  function applyLightboxTransform(instant = false) {
    const img = $('lightboxImg');
    if (!img) return;
    if (!lbZoom.baseW || !lbZoom.baseH) recomputeLightboxMetrics();
    clampLightboxPan();
    img.classList.toggle('is-zoomed', lbZoom.scale > 1.01);
    img.classList.toggle('is-dragging', lbZoom.dragging);
    img.classList.toggle('is-pinching', lbZoom.pinching);

    if (lbZoom.settleTimer) { clearTimeout(lbZoom.settleTimer); lbZoom.settleTimer = null; }

    if (lbZoom.pinching && lbZoom.renderedScale > 0) {
      const relScale = lbZoom.scale / lbZoom.renderedScale;
      img.style.transform = `translate3d(${lbZoom.x.toFixed(1)}px, ${lbZoom.y.toFixed(1)}px, 0) scale(${relScale.toFixed(4)})`;
    } else if (instant && lbZoom.dragging && Math.abs(lbZoom.scale - lbZoom.renderedScale) < 0.005) {
      img.style.transform = `translate(${lbZoom.x.toFixed(1)}px, ${lbZoom.y.toFixed(1)}px)`;
    } else {
      commitCrispLightboxResolution();
    }

    const pct = Math.round(lbZoom.scale * 100);
    if ($('lbZoomResetBtn')) $('lbZoomResetBtn').textContent = `${pct}%`;
    if ($('lbZoomOutBtn')) $('lbZoomOutBtn').disabled = lbZoom.scale <= lbZoom.minScale + 0.01;
    if ($('lbZoomInBtn')) $('lbZoomInBtn').disabled = lbZoom.scale >= lbZoom.maxScale - 0.01;
  }

  function resetLightboxZoom(instant = true) {
    lbZoom.scale = 1;
    lbZoom.renderedScale = 1;
    lbZoom.x = 0;
    lbZoom.y = 0;
    lbZoom.dragging = false;
    lbZoom.pinching = false;
    if (lbZoom.settleTimer) { clearTimeout(lbZoom.settleTimer); lbZoom.settleTimer = null; }
    recomputeLightboxMetrics();
    applyLightboxTransform(instant);
  }

  function setLightboxZoom(targetScale, focalX, focalY, instant = false) {
    if (!lbZoom.baseW || !lbZoom.baseH) recomputeLightboxMetrics();
    const oldScale = lbZoom.scale;
    const nextScale = Math.max(lbZoom.minScale, Math.min(lbZoom.maxScale, targetScale));
    if (Math.abs(nextScale - oldScale) < 0.001) {
      applyLightboxTransform(instant);
      return;
    }
    const stage = $('lightboxStage');
    if (stage && Number.isFinite(focalX) && Number.isFinite(focalY)) {
      const rect = stage.getBoundingClientRect();
      const dx = focalX - (rect.left + rect.width / 2);
      const dy = focalY - (rect.top + rect.height / 2);
      const ratio = nextScale / oldScale;
      lbZoom.x = dx - (dx - lbZoom.x) * ratio;
      lbZoom.y = dy - (dy - lbZoom.y) * ratio;
    }
    lbZoom.scale = nextScale;
    applyLightboxTransform(instant);
  }

  function openLightbox(url, name) {
    const img = $('lightboxImg');
    if (!img || !url) return;
    lbZoom.baseW = 0;
    lbZoom.baseH = 0;
    lbZoom.scale = 1;
    lbZoom.renderedScale = 1;
    lbZoom.x = 0;
    lbZoom.y = 0;
    img.classList.remove('is-sized', 'is-zoomed', 'is-dragging', 'is-pinching');
    img.style.width = '';
    img.style.height = '';
    img.style.transform = 'none';
    if ($('lightboxCaption')) $('lightboxCaption').textContent = name || '';
    if ($('lightboxOrigLink')) $('lightboxOrigLink').href = url;
    openModal('lightboxModal');
    img.onerror = () => img.classList.add('hidden');
    img.classList.remove('hidden');
    img.src = url;
    if (img.complete && img.naturalWidth) {
      requestAnimationFrame(() => resetLightboxZoom(true));
    }
  }

  function bindLightboxZoomEvents() {
    const stage = $('lightboxStage');
    const img = $('lightboxImg');
    if (!stage || !img || stage.dataset.zoomBound) return;
    stage.dataset.zoomBound = '1';

    img.addEventListener('load', () => {
      requestAnimationFrame(() => resetLightboxZoom(true));
    });
    window.addEventListener('resize', () => {
      if ($('lightboxModal')?.classList.contains('hidden')) return;
      recomputeLightboxMetrics();
      applyLightboxTransform(true);
    });

    $('lbZoomInBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      setLightboxZoom(lbZoom.scale * 1.45, NaN, NaN, false);
    });
    $('lbZoomOutBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      setLightboxZoom(lbZoom.scale / 1.45, NaN, NaN, false);
    });
    $('lbZoomResetBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      resetLightboxZoom(false);
    });
    $('lbZoomNativeBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!lbZoom.baseW || !lbZoom.baseH) recomputeLightboxMetrics();
      const nativeScale = lbZoom.baseW ? Math.max(lbZoom.naturalW / lbZoom.baseW, 2) : 2.5;
      if (Math.abs(lbZoom.scale - nativeScale) < 0.15) resetLightboxZoom(false);
      else setLightboxZoom(nativeScale, NaN, NaN, false);
    });

    // Desktop: Mouse wheel & trackpad pinch zoom toward cursor
    stage.addEventListener('wheel', (e) => {
      if ($('lightboxModal')?.classList.contains('hidden')) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : (1 / 1.18);
      setLightboxZoom(lbZoom.scale * factor, e.clientX, e.clientY, true);
    }, { passive: false });

    // Desktop: Double-click toggles 100% <-> 250% at cursor
    stage.addEventListener('dblclick', (e) => {
      if (e.target !== img) return;
      e.preventDefault();
      if (lbZoom.scale > 1.15) resetLightboxZoom(false);
      else setLightboxZoom(Math.min(lbZoom.maxScale, Math.max(2.6, lbZoom.baseW ? lbZoom.naturalW / lbZoom.baseW : 2.6)), e.clientX, e.clientY, false);
    });

    // Desktop: Click empty dark area outside image closes modal when not zoomed
    stage.addEventListener('click', (e) => {
      if (e.target === stage && lbZoom.scale <= 1.01) {
        closeModal('lightboxModal');
      }
    });

    // Desktop: Mouse drag to pan when zoomed
    img.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || lbZoom.scale <= 1.01) return;
      e.preventDefault();
      lbZoom.dragging = true;
      lbZoom.dragStartX = e.clientX;
      lbZoom.dragStartY = e.clientY;
      lbZoom.dragOrigX = lbZoom.x;
      lbZoom.dragOrigY = lbZoom.y;
      applyLightboxTransform(true);
    });
    window.addEventListener('mousemove', (e) => {
      if (!lbZoom.dragging) return;
      lbZoom.x = lbZoom.dragOrigX + (e.clientX - lbZoom.dragStartX);
      lbZoom.y = lbZoom.dragOrigY + (e.clientY - lbZoom.dragStartY);
      applyLightboxTransform(true);
    });
    window.addEventListener('mouseup', () => {
      if (!lbZoom.dragging) return;
      lbZoom.dragging = false;
      applyLightboxTransform(false);
    });

    // Mobile / Touch: 2-finger pinch-to-zoom, 1-finger pan & double-tap zoom!
    const getTouchDist = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    stage.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        lbZoom.lastTapAt = 0;
        lbZoom.dragging = false;
        lbZoom.pinching = true;
        lbZoom.pinchStartDist = Math.max(10, getTouchDist(e.touches[0], e.touches[1]));
        lbZoom.pinchStartScale = lbZoom.scale;
        lbZoom.pinchLastMidX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        lbZoom.pinchLastMidY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        applyLightboxTransform(true);
      } else if (e.touches.length === 1) {
        const t = e.touches[0];
        const now = Date.now();
        const distPrev = Math.hypot(t.clientX - lbZoom.lastTapX, t.clientY - lbZoom.lastTapY);
        if (now - lbZoom.lastTapAt < 300 && distPrev < 42 && e.target === img) {
          e.preventDefault();
          lbZoom.lastTapAt = 0;
          if (lbZoom.scale > 1.15) resetLightboxZoom(false);
          else setLightboxZoom(Math.min(lbZoom.maxScale, Math.max(2.8, lbZoom.baseW ? lbZoom.naturalW / lbZoom.baseW : 2.8)), t.clientX, t.clientY, false);
          return;
        }
        lbZoom.lastTapAt = now;
        lbZoom.lastTapX = t.clientX;
        lbZoom.lastTapY = t.clientY;

        if (lbZoom.scale > 1.01) {
          e.preventDefault();
          lbZoom.dragging = true;
          lbZoom.dragStartX = t.clientX;
          lbZoom.dragStartY = t.clientY;
          lbZoom.dragOrigX = lbZoom.x;
          lbZoom.dragOrigY = lbZoom.y;
          applyLightboxTransform(true);
        }
      }
    }, { passive: false });

    stage.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2 && lbZoom.pinching) {
        e.preventDefault();
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        lbZoom.x += (midX - lbZoom.pinchLastMidX);
        lbZoom.y += (midY - lbZoom.pinchLastMidY);
        lbZoom.pinchLastMidX = midX;
        lbZoom.pinchLastMidY = midY;
        const nextScale = lbZoom.pinchStartScale * (dist / lbZoom.pinchStartDist);
        setLightboxZoom(nextScale, midX, midY, true);
      } else if (e.touches.length === 1 && lbZoom.dragging && lbZoom.scale > 1.01) {
        e.preventDefault();
        const t = e.touches[0];
        lbZoom.x = lbZoom.dragOrigX + (t.clientX - lbZoom.dragStartX);
        lbZoom.y = lbZoom.dragOrigY + (t.clientY - lbZoom.dragStartY);
        applyLightboxTransform(true);
      }
    }, { passive: false });

    stage.addEventListener('touchend', (e) => {
      if (e.touches.length < 2 && lbZoom.pinching) {
        lbZoom.pinching = false;
        if (e.touches.length === 1 && lbZoom.scale > 1.01) {
          lbZoom.dragging = true;
          lbZoom.dragStartX = e.touches[0].clientX;
          lbZoom.dragStartY = e.touches[0].clientY;
          lbZoom.dragOrigX = lbZoom.x;
          lbZoom.dragOrigY = lbZoom.y;
        }
        applyLightboxTransform(false);
      }
      if (e.touches.length === 0) {
        lbZoom.dragging = false;
        lbZoom.pinching = false;
        applyLightboxTransform(false);
      }
    });

    stage.addEventListener('touchcancel', () => {
      lbZoom.dragging = false;
      lbZoom.pinching = false;
      applyLightboxTransform(false);
    });
  }

  function bindLightboxOn(container) {
    if (!container) return;
    container.querySelectorAll('[data-lb-url]').forEach((img) => {
      if (img.dataset.lbBound) return;
      img.dataset.lbBound = '1';
      img.addEventListener('click', () => {
        openLightbox(img.getAttribute('data-lb-url'), img.getAttribute('data-lb-name'));
      });
    });
  }

  function isSystemCaseComment(rawBody) {
    const raw = String(rawBody || '').trim();
    if (!raw) return true;
    if (/<!--\s*DM_PROOF_ADDITION\s*[\s\S]*?-->/i.test(raw)) return true;
    if (/<!--\s*DM_APP_CHAT\s*[\s\S]*?-->/i.test(raw)) return true;
    const stripped = raw
      .replace(/^Telegram\s*\([^)]*\)\s*·\s*привязан к GitHub\s*\*\*@?[^*]+\*\*\s*\n*/i, '')
      .replace(/^Telegram:\s*[^\n]*\n*/i, '')
      .trim();
    if (/^\/(ban|unban|reject|deny|approve|reopen|delete)\b/i.test(stripped)) return true;
    if (/^(?:📎|🔨|✅|🚫|⚖️)\s*\*\*(?:Жалоба и доказательства|Решение|Апелляция)/i.test(stripped)) return true;
    return false;
  }

  function formatCleanCommentBody(rawBody) {
    let s = String(rawBody || '')
      .replace(/<!--\s*DM_PROOF_ADDITION[\s\S]*?-->/g, '')
      .replace(/<!--\s*DM_APP_CHAT[\s\S]*?-->/g, '')
      .replace(/\r\n/g, '\n');

    // Strip Telegram bridge header line like: Telegram (Дмитрий, `tg:447355632`) · привязан к GitHub **@DonMatteoVPN**
    s = s.replace(/^Telegram\s*\([^)]*\)\s*·\s*привязан к GitHub\s*\*\*@?[^*]+\*\*\s*\n*/i, '');
    s = s.replace(/^Telegram:\s*[^\n]*\n*/i, '');

    // Clean proof-addition heading so it reads naturally without ### or 📎
    s = s.replace(/^#{1,6}\s*📎?\s*Дополнительная жалоба и доказательства от\s*@?[^\n]+/im, 'Дополнительная жалоба и доказательства');

    // Clean markdown formatting marks while keeping readable text
    s = s
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/^-\s*\*\*([^*]+):\*\*/gm, '$1:')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return s;
  }

  function renderSingleCommentHtml(c) {
    const rawBody = String(c.body || '');
    const rawLogin = String(c.user?.login || 'user').trim();
    const linkedMatch = rawBody.match(/^Telegram\s*\([^)]*\)\s*·\s*привязан к GitHub\s*\*\*@?([A-Za-z0-9_-]+)\*\*/i);
    const plainTgMatch = rawBody.match(/^Telegram:\s*([^(\n]+)/i);
    const isTgBridge = !linkedMatch && (/^tg:/i.test(rawLogin) || Boolean(plainTgMatch));
    const effectiveLogin = linkedMatch ? linkedMatch[1] : rawLogin.replace(/^@+/, '');
    const displayLogin = linkedMatch
      ? `@${linkedMatch[1]}`
      : (plainTgMatch ? plainTgMatch[1].trim() : (isTgBridge ? 'Участник' : `@${rawLogin.replace(/^@+/, '')}`));
    const roleDef = isTgBridge ? null : getAssignedRoleForLogin(effectiveLogin);
    const roleTag = roleDef ? renderRoleBadgeHtml(roleDef, true) : '<span class="badge badge-gray">Участник</span>';
    const cleaned = formatCleanCommentBody(rawBody);
    const imgUrls = [];
    const textOnly = cleaned.replace(/!\[[^\]]*\]\((https?:\/\/[^)]+)\)/g, (_m, u) => { imgUrls.push(u); return ''; }).trim();
    const thumbsHtml = imgUrls.length
      ? `<div class="thread-thumbs" style="margin-top:8px;">${imgUrls.map((u) => `<img class="thread-thumb" src="${escapeHtml(u)}" alt="Пруф" data-lb-url="${escapeHtml(u)}" data-lb-name="proof" loading="lazy" style="cursor:zoom-in;" />`).join('')}</div>`
      : '';
    const avatarHtml = isTgBridge
      ? `<span class="rep-tg-avatar rep-av-sm" title="${escapeHtml(displayLogin)}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg></span>`
      : `<img class="mini-avatar" src="${escapeHtml((linkedMatch ? `https://github.com/${encodeURIComponent(effectiveLogin)}.png?size=48` : c.user?.avatar_url) || `https://github.com/${encodeURIComponent(effectiveLogin)}.png?size=48`)}" alt="" onerror="this.onerror=null;this.src='assets/dm-blacklist-128.png'" />`;
    const quotePreview = textOnly.replace(/\s+/g, ' ').slice(0, 180);
    const quoteBtnHtml = state.token
      ? `<button type="button" class="btn btn-xs btn-ghost case-quote-btn" data-case-quote-author="${escapeHtml(displayLogin.replace(/^@/, ''))}" data-case-quote-text="${escapeHtml(quotePreview)}" title="Цитировать комментарий">❝ Цитировать</button>`
      : '';
    return `
      <div class="comment-item" data-comment-id="${escapeHtml(c.id || '')}">
        <div class="comment-head">
          <div class="comment-user">
            ${avatarHtml}
            <span>${escapeHtml(displayLogin)}</span>
            ${roleTag}
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${quoteBtnHtml}
            <span class="muted" style="font-size:11.5px;">${formatDate(c.created_at)}</span>
          </div>
        </div>
        ${textOnly ? `<div class="comment-text">${window.DM_MD ? window.DM_MD.render(textOnly) : linkifySafeHtml(textOnly)}</div>` : ''}
        ${thumbsHtml}
      </div>
    `;
  }

  function renderCommentsIntoDom(comments) {
    const listEl = $('threadCommentsList');
    if (!listEl) return;
    const visible = (Array.isArray(comments) ? comments : []).filter((c) => !isSystemCaseComment(c?.body));
    if (!visible.length) {
      listEl.innerHTML = '<div class="muted">Комментариев пока нет — начните обсуждение первым.</div>';
      return;
    }
    listEl.innerHTML = visible.map(renderSingleCommentHtml).join('');
    bindLightboxOn(listEl);
    if (window.DM_MD?.bindInteractive) {
      window.DM_MD.bindInteractive(listEl, (src, alt) => openLightbox(src, alt));
    }
    listEl.querySelectorAll('.case-quote-btn').forEach((btn) => {
      if (btn.dataset.dmBound === '1') return;
      btn.dataset.dmBound = '1';
      btn.addEventListener('click', () => {
        const ta = $('commentTextarea');
        if (!ta) return;
        const author = btn.getAttribute('data-case-quote-author') || 'user';
        const snippet = String(btn.getAttribute('data-case-quote-text') || '').trim();
        const quoteBlock = `> **@${author}:** ${snippet}\n\n`;
        ta.value = `${ta.value ? `${ta.value.replace(/\s+$/, '')}\n\n` : ''}${quoteBlock}`;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        ta.focus();
        ta.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
  }

  function applyLiveCommentsAndProofsToThreadDom(tgId, comments) {
    renderCommentsIntoDom(comments);
    const { extraProofs, extraReporters, extraEmails, extraTelegramIds, extraAdditions } = extractProofsAndMetaFromComments(comments);
    const overlay = state.liveOverlays.get(String(tgId)) || { evidence: [], reporters: [], emails: [], telegramIds: [], additions: [] };
    const allNewProofs = dedupeProofRefs([...extraProofs, ...(overlay.evidence || [])]);
    const allNewReporters = Array.from(new Set([...extraReporters, ...(overlay.reporters || [])]));
    const allNewEmails = Array.from(new Set([...extraEmails, ...(overlay.emails || [])]));
    const allNewAdditions = [...(extraAdditions || []), ...(overlay.additions || [])];

    // Update Evidence Gallery DOM live using canonical deduplication (never duplicate raw vs relative paths!)
    const evWrap = $('threadEvidenceContainer');
    if (evWrap && allNewProofs.length) {
      const baseProofs = JSON.parse(evWrap.getAttribute('data-base-proofs') || '[]');
      const combined = dedupeProofRefs([...baseProofs, ...allNewProofs]);
      const curCount = Number(evWrap.getAttribute('data-rendered-count') || 0);
      if (combined.length !== curCount) {
        evWrap.setAttribute('data-rendered-count', String(combined.length));
        evWrap.innerHTML = `<div class="evidence-grid" style="margin-top:10px;">${renderProofCardsHtml(combined)}</div>`;
        bindLightboxOn(evWrap);
        if ($('threadEvidenceCountTitle')) $('threadEvidenceCountTitle').textContent = `Доказательства (${combined.length})`;
      }
    }

    // Render proof additions directly inside the main description block (deduplicated!)
    const addWrap = $('threadSummaryAdditions');
    if (addWrap) {
      const baseCaseObj = (state.index?.cases || []).find((x) => String(x.telegramId) === String(tgId)) || null;
      const mergedAdds = collectCaseAdditions(baseCaseObj || { timeline: [] }, allNewAdditions);
      addWrap.innerHTML = renderSummaryAdditionsHtml(mergedAdds);
    }

    // Update Reporters Strip live honoring reportersRemoved!
    const repBox = $('threadReportersBox');
    if (repBox && allNewReporters.length) {
      const baseReps = JSON.parse(repBox.getAttribute('data-base-reporters') || '[]');
      const removedSet = new Set(JSON.parse(repBox.getAttribute('data-removed-reporters') || '[]').map((x) => String(x).toLowerCase()));
      const filteredNewReps = allNewReporters.filter((r) => !removedSet.has(String(r || '').replace(/^@+/, '').trim().toLowerCase()));
      const combinedReps = Array.from(new Set([...baseReps, ...filteredNewReps]));
      const curReps = Number(repBox.getAttribute('data-rendered-reps') || 0);
      if (combinedReps.length > curReps) {
        repBox.setAttribute('data-rendered-reps', String(combinedReps.length));
        const canEditReps = Boolean(state.canDecideBans || state.canManageRoles);
        const editOpen = Boolean($('editReportersPanel') && !$('editReportersPanel').classList.contains('hidden'));
        const chipsListEl = $('threadReportersChipsList');
        const cntLabelEl = $('threadReportersCountLabel');
        if (cntLabelEl) cntLabelEl.textContent = `Заявители (${combinedReps.length}):`;
        if (chipsListEl) {
          chipsListEl.innerHTML = renderReporterChipsHtml(combinedReps, canEditReps && editOpen);
          bindReporterChipActions(chipsListEl, tgId);
        } else {
          repBox.innerHTML = `<span id="threadReportersCountLabel" style="font-size:12px;font-weight:700;color:var(--text-2);">Заявители (${combinedReps.length}):</span><div id="threadReportersChipsList" class="reporters-chips-list">${renderReporterChipsHtml(combinedReps, false)}</div>`;
          bindReporterChipActions(repBox, tgId);
        }
      }
    }

    if ((extraTelegramIds.length || overlay.telegramIds?.length) && $('threadIdsHeading')) {
      const baseIds = JSON.parse($('threadIdsHeading').getAttribute('data-base-ids') || '[]');
      const combinedIds = parseTelegramIdsInput([...baseIds, ...extraTelegramIds, ...(overlay.telegramIds || [])]);
      if (combinedIds.length > baseIds.length) {
        $('threadIdsHeading').setAttribute('data-base-ids', JSON.stringify(combinedIds));
        $('threadIdsHeading').innerHTML = `Telegram ID: ${combinedIds.map((id) => `<code>${escapeHtml(id)}</code>`).join(' ')}${combinedIds.length > 1 ? ` <span class="badge badge-orange" style="vertical-align:middle;">Аккаунтов: ${combinedIds.length}</span>` : ''}`;
      }
    }

    if (allNewEmails.length && $('threadEmailsInline')) {
      const baseEmails = JSON.parse($('threadEmailsInline').getAttribute('data-base-emails') || '[]');
      const combinedEm = Array.from(new Set([...baseEmails, ...allNewEmails]));
      $('threadEmailsInline').innerHTML = ` · Email: <strong style="color:#d8b4fe;">${combinedEm.map((e) => escapeHtml(e)).join(', ')}</strong>`;
    }
  }

  function computeLiveTallyFromReactions(reactions) {
    const byUser = new Map();
    const memberW = Number(state.config?.governance?.memberVoteWeight ?? 1);
    for (const r of (Array.isArray(reactions) ? reactions : [])) {
      if (r.content !== '+1' && r.content !== '-1') continue;
      const login = r.user?.login;
      if (!login) continue;
      const lower = login.toLowerCase();
      if (byUser.has(lower) && byUser.get(lower).content !== r.content) {
        byUser.set(lower, { conflict: true, login });
        continue;
      }
      byUser.set(lower, { content: r.content, login });
    }
    let scoreFor = 0; let scoreAgainst = 0; const voters = [];
    for (const [, v] of byUser.entries()) {
      if (v.conflict) continue;
      const roleDef = getAssignedRoleForLogin(v.login);
      const weight = roleDef ? Number(roleDef.voteWeight ?? 1) : memberW;
      if (v.content === '+1') scoreFor += weight;
      if (v.content === '-1') scoreAgainst += weight;
      voters.push({ login: v.login, vote: v.content === '+1' ? 'for' : 'against', weight });
    }
    return { scoreFor, scoreAgainst, voters };
  }

  async function syncLiveThreadData(tgId, issueNum, quorum, isAppeal, conditional = true) {
    if (!issueNum) return;
    try {
      const cRes = state.vpsMode
        ? { modified: true, data: await vpsApi(`/api/vps/issues/${issueNum}/comments`) }
        : (conditional ? await ghApiConditional(`/repos/${state.repoFull}/issues/${issueNum}/comments?per_page=100`) : { modified: true, data: await ghApi(`/repos/${state.repoFull}/issues/${issueNum}/comments?per_page=100`) });
      if (cRes.modified || !conditional) {
        applyLiveCommentsAndProofsToThreadDom(tgId, cRes.data);
      }

      if ($('threadVotersBox')) {
        const rRes = state.vpsMode
          ? { modified: true, data: await vpsApi(`/api/vps/issues/${issueNum}/reactions`) }
          : (conditional ? await ghApiConditional(`/repos/${state.repoFull}/issues/${issueNum}/reactions?per_page=100`) : { modified: true, data: await ghApi(`/repos/${state.repoFull}/issues/${issueNum}/reactions?per_page=100`) });
        if (rRes.modified || !conditional) {
          const tally = computeLiveTallyFromReactions(rRes.data);
          const total = tally.scoreFor + tally.scoreAgainst;
          const pctFor = total > 0 ? Math.round((tally.scoreFor / total) * 100) : 0;
          const pctAgainst = total > 0 ? (100 - pctFor) : 0;
          if ($('threadScoreForVal')) $('threadScoreForVal').textContent = String(tally.scoreFor);
          if ($('threadPctForVal')) $('threadPctForVal').textContent = `${pctFor}%`;
          if ($('threadScoreAgainstVal')) $('threadScoreAgainstVal').textContent = String(tally.scoreAgainst);
          if ($('threadPctAgainstVal')) $('threadPctAgainstVal').textContent = `${pctAgainst}%`;
          if ($('threadTotalQuorumVal')) $('threadTotalQuorumVal').textContent = `${total} / ${quorum}`;
          if ($('threadQuorumBadge')) $('threadQuorumBadge').classList.toggle('hidden', total < quorum);
          if ($('threadVoteBarFor')) $('threadVoteBarFor').style.width = `${pctFor}%`;
          if ($('threadVoteBarAgainst')) $('threadVoteBarAgainst').style.width = `${pctAgainst}%`;
          $('threadVotersBox').innerHTML = tally.voters.length
            ? tally.voters.map((v) => `
                <span class="badge ${v.vote === 'for' ? 'badge-green' : 'badge-red'}" style="margin:2px;">
                  ${v.vote === 'for' ? 'ЗА' : 'ПРОТИВ'} · @${escapeHtml(v.login)} (${v.weight > 0 ? `+${v.weight}` : '0'})
                </span>
              `).join('')
            : '<span class="muted">Голосов пока нет — вы можете проголосовать первым.</span>';
        }
      }
    } catch {}
  }

  function isIosClient() {
    const plat = String(window.Telegram?.WebApp?.platform || '').toLowerCase();
    if (plat === 'ios') return true;
    return /iPad|iPhone|iPod/i.test(navigator.userAgent || '');
  }

  function buildTelegramProfileTarget(telegramId, usernames = []) {
    const cleanId = String(telegramId || '').replace(/\D/g, '');
    const cleanUsers = (Array.isArray(usernames) ? usernames : [])
      .map((u) => String(u || '').replace(/^@+/, '').trim())
      .filter((u) => /^[A-Za-z0-9_]{3,64}$/.test(u));
    // Prefer opening by numeric Telegram ID (works even if @username is absent, deleted, or changed!)
    // Telegram Desktop & Android support `tg://openmessage?user_id=<ID>`, iOS supports `tg://user?id=<ID>`.
    if (/^\d{5,15}$/.test(cleanId)) {
      const url = isIosClient()
        ? `tg://user?id=${cleanId}`
        : `tg://openmessage?user_id=${cleanId}`;
      return {
        url,
        isDeepLink: true,
        title: `Открыть в Telegram по ID ${cleanId}`,
      };
    }
    if (cleanUsers.length) {
      return {
        url: `https://t.me/${encodeURIComponent(cleanUsers[0])}`,
        isDeepLink: false,
        title: `Открыть @${cleanUsers[0]} в Telegram`,
      };
    }
    return null;
  }

  function openTelegramProfileUrl(url, isDeepLink = false, fallbackUsername = '', fallbackTgId = '') {
    if (!url) return;
    const tg = window.Telegram?.WebApp;
    const cleanU = String(fallbackUsername || '').replace(/^@+/, '').trim();
    const cleanId = String(fallbackTgId || '').replace(/\D/g, '');
    const tmeUrl = cleanU
      ? `https://t.me/${encodeURIComponent(cleanU)}`
      : (/^\d{5,15}$/.test(cleanId) ? `https://t.me/c/${cleanId}` : '');

    if (tg) {
      if (/^https:\/\/t\.me\//i.test(url) && typeof tg.openTelegramLink === 'function') {
        try { tg.openTelegramLink(url); return; } catch {}
      }
      if (isDeepLink || /^tg:\/\//i.test(url)) {
        if (tmeUrl && /^https:\/\/t\.me\/[A-Za-z0-9_]+$/i.test(tmeUrl) && typeof tg.openTelegramLink === 'function') {
          try { tg.openTelegramLink(tmeUrl); return; } catch {}
        }
        if (typeof tg.openLink === 'function') {
          try { tg.openLink(url); return; } catch {}
        }
      }
    }

    if (isDeepLink || /^tg:\/\//i.test(url)) {
      window.location.href = url;
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function renderThreadPage(tgId, isExternalRoute) {
    const wrap = $('threadContainer');
    state.activeCaseId = String(tgId || '');
    state.activeIsExternalRoute = Boolean(isExternalRoute);
    state.inlineProofFiles = [];
    const liveEntry = (state.index.cases || []).find((c) => String(c.telegramId).toLowerCase() === String(tgId).toLowerCase() || getCaseTelegramIds(c).includes(String(tgId)))
      || Object.values(loadOptimisticCases()).find((c) => String(c.telegramId).toLowerCase() === String(tgId).toLowerCase() || getCaseTelegramIds(c).includes(String(tgId))) || null;
    const breadcrumbLabel = liveEntry ? formatCasePrimaryTitle(liveEntry) : (isSyntheticCaseKey(tgId) ? `Кейс ${tgId}` : `ID ${tgId}`);
    $('threadBreadcrumb').textContent = isExternalRoute
      ? `Внешние базы / Telegram ID ${tgId}`
      : `Лента жалоб / ${breadcrumbLabel}`;
    wrap.innerHTML = '<div class="empty-card">Загрузка карточки, доказательств и истории...</div>';
    const canonicalId = liveEntry ? String(liveEntry.telegramId) : String(tgId);
    state.activeCaseId = canonicalId;
    const extInfo = state.externalMap.get(String(tgId)) || state.externalMap.get(canonicalId) || null;
    let fullCase = null;

    // For brand-new optimistic cases, render immediately in 0ms without blocking on 404 JSON fetches!
    if (!(liveEntry && liveEntry.isOptimistic && !state.vpsMode)) {
      fullCase = await fetchJsonSafe(`data/cases/${canonicalId}.json`, `data/cases/${canonicalId}.json`);
    }

    if (fullCase && isExternalOnlyUnbanRecord(fullCase)) { fullCase = null; }
    if (!fullCase && liveEntry) {
      fullCase = {
        ...liveEntry,
        evidence: Array.from(new Set([...(liveEntry.evidence || []), ...(liveEntry.previewImages || [])])),
        timeline: Array.isArray(liveEntry.timeline) && liveEntry.timeline.length ? liveEntry.timeline : [{
          type: liveEntry.status === 'APPEALED' ? 'APPEAL_OPENED' : 'REPORT_OPENED',
          at: liveEntry.createdAt,
          actor: liveEntry.author,
          issueNumber: liveEntry.activeIssue?.number,
          issueUrl: liveEntry.activeIssue?.url,
          note: liveEntry.summary,
        }],
      };
    }

    if (!fullCase) {
      if (!extInfo) {
        wrap.innerHTML = `
          <div class="empty-card">
            <p style="margin-bottom:12px;">Досье для Telegram ID <strong>${escapeHtml(tgId)}</strong> не найдено.</p>
            <a href="#/create?id=${escapeHtml(tgId)}" class="btn btn-primary btn-sm">+ Подать жалобу с доказательствами</a>
          </div>
        `;
        return;
      }

      const srcListHtml = (extInfo.sources || []).map((s) => `<span class="badge badge-blue">${escapeHtml(s.name)}</span>`).join(' ');
      const staffExtName = state.userRoleObj ? `${state.userRoleObj.icon} ${state.userRoleObj.name}` : 'Главный управляющий';
      const extUnbanRec = getUnbanRecordForId(tgId);
      wrap.innerHTML = `
        <div class="stack-cards">
          <div class="panel-card">
            <div class="op-header">
              <div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">${srcListHtml}</div>
                <h1 class="op-title">Telegram ID: <code>${escapeHtml(tgId)}</code></h1>
                <div style="margin-top:10px;font-size:14.5px;color:#e6eaf5;">
                  <strong>Причина бана:</strong> ${linkifySafeHtml(extInfo.reason)}
                </div>
              </div>
              <div class="op-actions">
                ${(() => {
                  const tgProf = buildTelegramProfileTarget(tgId, []);
                  return tgProf
                    ? `<a href="${escapeHtml(tgProf.url)}" id="openTgProfileBtn" data-tg-deep="${tgProf.isDeepLink ? '1' : '0'}" class="btn btn-tg btn-sm btn-tg-icon" title="${escapeHtml(tgProf.title)}" aria-label="${escapeHtml(tgProf.title)}"${tgProf.isDeepLink ? '' : ' target="_blank" rel="noopener noreferrer"'}>${UI_ICONS.send}</a>`
                    : '';
                })()}
                <button class="btn btn-secondary btn-sm" id="copyIdBtn" type="button">${UI_ICONS.copy}<span>Копировать ID</span></button>
                <a href="#/create?id=${escapeHtml(tgId)}" class="btn btn-primary btn-sm">${UI_ICONS.shieldAlert}<span>Подать жалобу / Пруфы</span></a>
                <a href="#/create?mode=appeal&id=${escapeHtml(tgId)}" class="btn btn-purple btn-sm">${UI_ICONS.scale}<span>Подать апелляцию</span></a>
              </div>
            </div>
            <div class="alert">
              Запись синхронизирована из подключённых внешних списков и включена в <code>feeds/blacklist-merged.txt</code> и <code>feeds/external-merged.txt</code>. При снятии бана или одобрении апелляции этот ID автоматически исключается из активных списков и подсветки расширения с сохранением истории.
            </div>
          </div>

          ${extUnbanRec ? `
          <div class="verdict-closed-card verdict-unbanned">
            <div class="verdict-closed-head">
              <span class="verdict-closed-title">${UI_ICONS.unlock}<span>Разбанен администратором · Исключён из списков</span></span>
              <span class="badge badge-green">Разбанен</span>
            </div>
            <div class="verdict-closed-meta">
              <strong>@${escapeHtml(extUnbanRec.actor || 'admin')}</strong> · ${formatDate(extUnbanRec.at)}
            </div>
            <div class="verdict-note-row">
              <div id="verdictNoteDisplay" class="verdict-closed-note" style="margin-top:0;">
                ${extUnbanRec.reason ? `Комментарий к решению: «${linkifySafeHtml(extUnbanRec.reason)}»` : '<span class="muted">Комментарий к решению не указан</span>'}
              </div>
              ${state.canEditVerdictComment ? `<button id="toggleEditVerdictNoteBtn" class="btn btn-secondary btn-xs" type="button">${UI_ICONS.edit}<span>Изменить комментарий</span></button>` : ''}
            </div>
            ${state.canEditVerdictComment ? `
            <div id="editVerdictNoteForm" class="verdict-edit-inline hidden">
              <div class="quick-form">
                <input id="editVerdictNoteInput" class="input input-sm" type="text" value="${escapeHtml(extUnbanRec.reason || '')}" placeholder="Введите новый комментарий к решению..." />
                <button id="saveVerdictNoteBtn" class="btn btn-primary btn-xs" type="button">${UI_ICONS.check}<span>Сохранить</span></button>
                <button id="cancelVerdictNoteBtn" class="btn btn-secondary btn-xs" type="button">Отмена</button>
              </div>
            </div>
            ` : ''}
          </div>
          ` : (state.canDirectUnban ? `
          <div class="panel-card admin-role-card">
            <span class="badge badge-orange" style="margin-bottom:6px;">${escapeHtml(staffExtName)} (@${escapeHtml(state.user.login)}) · Снятие бана из сторонних баз</span>
            <p class="muted" style="font-size:12.5px;margin:4px 0 10px;">
              Исключит <code>${escapeHtml(tgId)}</code> напрямую без апелляции из <code>feeds/blacklist-merged.txt</code>, <code>feeds/external-merged.txt</code>, <code>feeds/blacklist.json</code> и активной подсветки расширения Chrome, сохранив отметку «Разбанен» в архиве.
            </p>
            <div class="form-stack">
              <div class="form-grid-2">
                <input id="extUnbanReasonInput" class="input input-sm" type="text" placeholder="Причина снятия бана из сторонних баз (необязательно)..." />
                <select id="extUnbanScopeSelect" class="input input-sm">
                  <option value="acquitted">✓ Оправдан — снять ВЕЗДЕ</option>
                  <option value="pardoned">📜 Помилован — снять ВЕЗДЕ (пометка «Ранее в ЧС»)</option>
                  <option value="verified_only">Только базы с пруфами (оставить в Max)</option>
                </select>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button class="btn btn-success btn-sm" id="directUnbanExternalBtn" type="button">${UI_ICONS.unlock}<span>Снять бан (исключить из сторонних баз)</span></button>
              </div>
            </div>
          </div>
          ` : '')}
        </div>
      `;
      $('copyIdBtn')?.addEventListener('click', async () => { if (await copyTextReliable(tgId)) showToast(`ID ${tgId} скопирован`); });
      $('openTgProfileBtn')?.addEventListener('click', (e) => {
        const href = $('openTgProfileBtn').getAttribute('href');
        const isDeep = $('openTgProfileBtn').getAttribute('data-tg-deep') === '1';
        if (window.Telegram?.WebApp) {
          e.preventDefault();
          openTelegramProfileUrl(href, isDeep, '', tgId);
        }
      });
      bindVerdictNoteEditor(tgId, true, true);
      $('directUnbanExternalBtn')?.addEventListener('click', async () => {
        const note = ($('extUnbanReasonInput')?.value || '').trim();
        const choice = $('extUnbanScopeSelect')?.value || 'pardoned';
        const scope = choice === 'verified_only' ? 'verified_only' : 'all';
        const unbanType = choice === 'acquitted' ? 'acquitted' : (choice === 'verified_only' ? 'verified_only' : 'pardoned');
        await executeDirectAdminUnban({
          tgId,
          fullCase: null,
          extInfo,
          note,
          scope,
          unbanType,
          isExternalRoute: true,
          triggerBtn: $('directUnbanExternalBtn'),
        });
      });
      return;
    }

    const optVerd = loadOptimisticVerdicts()[String(fullCase.telegramId)];
    if (optVerd && (Date.parse(optVerd.updatedAt || '') || 0) >= (Date.parse(fullCase.updatedAt || '') || 0) - 2000) {
      fullCase = {
        ...fullCase,
        status: optVerd.status,
        activeIssue: optVerd.activeIssue !== undefined ? optVerd.activeIssue : null,
        hadPastBan: Boolean(fullCase.hadPastBan || optVerd.status === 'BANNED'),
        lastVerdict: optVerd.lastVerdict || fullCase.lastVerdict,
        updatedAt: optVerd.updatedAt,
        timeline: optVerd.timelineEvent && !(fullCase.timeline || []).some((e) => e.eventKey === optVerd.timelineEvent.eventKey)
          ? [...(fullCase.timeline || []), optVerd.timelineEvent]
          : (fullCase.timeline || []),
      };
    }

    if (fullCase.status === 'APPEALED') {
      const hitA = (state.portalAlerts || []).find((a) => !a.read && a.route === `/case/${fullCase.telegramId}`);
      if (hitA) markPortalAlertRead(hitA.key, false);
    }
    const meta = STATUS_META[fullCase.status] || STATUS_META.PENDING;
    const cat = getCategoryInfo(fullCase.category);
    const reporters = getCaseReporters(fullCase);
    const isVoting = Boolean(fullCase.activeIssue && (fullCase.status === 'PENDING' || fullCase.status === 'APPEALED'));
    const isTier3Status = fullCase.status === 'TIER3';
    const isClosedDecision = ['BANNED', 'REJECTED', 'UNBANNED', 'TIER3'].includes(fullCase.status) && !isVoting;
    const finalVerdict = fullCase.lastVerdict || (fullCase.timeline || []).slice().reverse().find((ev) => ev && /^((ADMIN|MOD|AUTO)_(BANNED|REJECTED|UNBANNED|APPEAL_DENIED|TIER3))$/.test(ev.type || '')) || null;
    const isAppeal = fullCase.status === 'APPEALED';
    const eqThread = getEffectiveQuorumsClient();
    const quorum = isAppeal ? eqThread.appealQuorum : eqThread.banQuorum;
    const eqThreadLabel = eqThread.mode === 'dynamic' ? ` · авто, живых: ${eqThread.activeBase}` : '';
    const scoreFor = fullCase.votes?.scoreFor || 0;
    const scoreAgainst = fullCase.votes?.scoreAgainst || 0;
    const totalScore = scoreFor + scoreAgainst;
    const pctFor = totalScore > 0 ? Math.round((scoreFor / totalScore) * 100) : 0;
    const pctAgainst = totalScore > 0 ? (100 - pctFor) : 0;
    const minRatioPct = Math.round(((isAppeal ? state.config?.governance?.appealMinApprovalRatio : state.config?.governance?.banMinApprovalRatio) ?? 0.75) * 100);
    const folderRel = fullCase.evidenceFolder || buildFolderPath(fullCase.category, fullCase.telegramId, (fullCase.usernames || [])[0] || '');
    const githubFolderUrl = `https://github.com/${state.repoFull}/tree/main/${folderRel}`;
    const discussionIssueNum = fullCase.activeIssue?.number || fullCase.latestIssueNumber || (fullCase.timeline || []).slice().reverse().find((e) => e.issueNumber)?.issueNumber || null;

    const overlay = state.liveOverlays.get(String(fullCase.telegramId)) || { evidence: [], reporters: [], emails: [], telegramIds: [], usernames: [], additions: [] };
    const removedRepsSet = new Set((Array.isArray(fullCase.reportersRemoved) ? fullCase.reportersRemoved : []).map((x) => String(x).toLowerCase()));
    if (overlay.reporters.length) {
      const filteredOvReps = overlay.reporters.filter((r) => !removedRepsSet.has(String(r || '').replace(/^@+/, '').trim().toLowerCase()));
      fullCase.reporters = Array.from(new Set([...reporters, ...filteredOvReps]));
    }
    if (overlay.emails.length) fullCase.emails = Array.from(new Set([...(fullCase.emails || []), ...overlay.emails]));
    if (overlay.telegramIds?.length) fullCase.telegramIds = parseTelegramIdsInput([...getCaseTelegramIds(fullCase), ...overlay.telegramIds]);
    if (overlay.usernames?.length) fullCase.usernames = parseUsernamesInput([...(fullCase.usernames || []), ...overlay.usernames]);
    const allCaseIds = getCaseTelegramIds(fullCase);
    const mergedReporters = getCaseReporters(fullCase);
    const initialAdditions = collectCaseAdditions(fullCase, overlay.additions || []);
    const proofs = dedupeProofRefs([...(fullCase.evidence || []), ...(overlay.evidence || [])]);
    const proofsHtml = renderProofCardsHtml(proofs);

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

    const canManageCaseReporters = Boolean(state.canDecideBans || state.canManageRoles);
    const reportersChipsHtml = renderReporterChipsHtml(mergedReporters, false);

    const staffRoleName = state.userRoleObj ? `${state.userRoleObj.icon} ${state.userRoleObj.name}` : 'Модерация';

    wrap.innerHTML = `
      <div class="stack-cards">
        <div class="panel-card">
          <div class="op-header">
            <div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
                <span class="badge ${meta.badge}">${meta.icon} ${meta.label}</span>
                ${getUnbanBadgeHtml(fullCase)}
                ${getTempBanAndRecidivismHtml(fullCase)}
                <span class="badge badge-gray">${escapeHtml(cat.label)}</span>
                ${extInfo ? `<span class="badge badge-blue">🌐 ${(extInfo.sources || []).map((s) => escapeHtml(s.name)).join(' + ')}</span>` : ''}
              </div>
              <h1 id="threadIdsHeading" data-base-ids="${escapeHtml(JSON.stringify(allCaseIds))}" class="op-title">${isSyntheticCaseKey(fullCase.telegramId) && !(allCaseIds.some((x) => /^\d{5,15}$/.test(String(x)))) ? ((fullCase.emails || []).length ? `Email: <code>${escapeHtml(fullCase.emails[0])}</code>` : `Аккаунт: <code>${escapeHtml(fullCase.telegramId)}</code>`) : `Telegram ID: ${allCaseIds.map((id) => `<code>${escapeHtml(id)}</code>`).join(' ')}`}${allCaseIds.length > 1 ? ` <span class="badge badge-orange" style="vertical-align:middle;">Аккаунтов: ${allCaseIds.length}</span>` : ''}</h1>
              <div class="muted" style="margin-top:4px;">
                Username: ${(fullCase.usernames || []).length
                  ? fullCase.usernames.map((u) => {
                      const clean = String(u || '').replace(/^@+/, '').trim();
                      return `<a class="link tg-inline-profile-link" href="https://t.me/${encodeURIComponent(clean)}" target="_blank" rel="noopener noreferrer" style="color:#7dd3fc;font-weight:700;" title="Открыть @${escapeHtml(clean)} в Telegram">@${escapeHtml(clean)}</a>`;
                    }).join(', ')
                  : '<strong style="color:#7dd3fc;">не указан</strong>'}
                <span id="threadEmailsInline" data-base-emails="${escapeHtml(JSON.stringify(fullCase.emails || []))}">${(fullCase.emails || []).length ? ` · Email: <strong style="color:#d8b4fe;">${fullCase.emails.map((e) => escapeHtml(e)).join(', ')}</strong>` : ''}</span>
                · Создано: ${formatDate(fullCase.createdAt)}
              </div>
            </div>

            <div class="op-actions">
              ${(() => {
                const tgProf = buildTelegramProfileTarget(fullCase.telegramId, fullCase.usernames);
                return tgProf
                  ? `<a href="${escapeHtml(tgProf.url)}" id="openTgProfileBtn" data-tg-deep="${tgProf.isDeepLink ? '1' : '0'}" class="btn btn-tg btn-sm btn-tg-icon" title="${escapeHtml(tgProf.title)}" aria-label="${escapeHtml(tgProf.title)}"${tgProf.isDeepLink ? '' : ' target="_blank" rel="noopener noreferrer"'}>${UI_ICONS.send}</a>`
                  : '';
              })()}
              <button class="btn btn-secondary btn-sm" id="copyIdBtn" type="button">${UI_ICONS.copy}<span>Копировать ID</span></button>
              <a href="${escapeHtml(githubFolderUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">${UI_ICONS.folder}<span>Папка в GitHub</span></a>
              ${(fullCase.status === 'BANNED' || fullCase.status === 'TIER3')
                ? `<a href="#/create?mode=appeal&id=${escapeHtml(fullCase.telegramId)}&user=${escapeHtml((fullCase.usernames || [])[0] || '')}" class="btn btn-purple btn-sm">Подать апелляцию</a>`
                : ''}
            </div>
          </div>

          <!-- All Complainants / Reporters Strip -->
          <div id="threadReportersBox" class="reporters-detail-box" data-base-reporters="${escapeHtml(JSON.stringify(mergedReporters))}" data-removed-reporters="${escapeHtml(JSON.stringify(fullCase.reportersRemoved || []))}" data-rendered-reps="${mergedReporters.length}">
            <div class="reporters-detail-head">
              <span id="threadReportersCountLabel" style="font-size:12px;font-weight:700;color:var(--text-2);">Заявители (${mergedReporters.length}):</span>
              ${canManageCaseReporters ? `<button id="toggleEditReportersBtn" class="btn btn-secondary btn-xs" type="button">+ Указать заявителя</button>` : ''}
            </div>
            <div id="threadReportersChipsList" class="reporters-chips-list">${reportersChipsHtml}</div>
            ${canManageCaseReporters ? `
            <div id="editReportersPanel" class="reporters-edit-panel hidden">
              <div class="reporters-edit-hint">Укажите заявителей по <strong>@username</strong> или числовому <strong>Telegram ID</strong> (можно несколько через запятую), даже если их нет на форуме.</div>
              <div class="reporters-edit-row">
                <select id="addReporterModeSelect" class="input input-sm reporters-mode-sel">
                  <option value="tg">Telegram (@username / ID)</option>
                  <option value="github">GitHub логин</option>
                  <option value="auto">Автоопределение</option>
                </select>
                <input id="addReporterInput" class="input input-sm" type="text" placeholder="@Aershovs, 8993636379..." style="flex:1;min-width:180px;" />
                <button id="addReporterSaveBtn" class="btn btn-primary btn-xs" type="button">${UI_ICONS.check}<span>Добавить</span></button>
                <button id="closeEditReportersBtn" class="btn btn-secondary btn-xs" type="button">Готово</button>
              </div>
            </div>
            ` : ''}
          </div>

          <div class="op-body">${linkifySafeHtml(fullCase.summary || '—')}<div id="threadSummaryAdditions">${renderSummaryAdditionsHtml(initialAdditions)}</div></div>
          ${isTier3Status ? `
          <div class="tier3-info-banner">
            <strong>🟠 Статус Tier 3 — недостаточно доказательств для 100% ЧС (только <code>blacklist-max.txt</code>)</strong><br />
            ${fullCase.nextRevoteAt
              ? `Кейс ожидает повторного голосования (раунд ${(Number(fullCase.revoteRound) || 1) + 1} / ${1 + Number(state.config?.governance?.maxRevoteRounds ?? 2)}) — запуск <strong>${escapeHtml(formatDate(fullCase.nextRevoteAt))}</strong> или сразу при добавлении новых доказательств. Все прежние голоса сохранены.`
              : (fullCase.tier3ExpiresAt
                ? `Финальный раунд завершён без кворума. Запись хранится в <code>Max</code> до <strong>${escapeHtml(formatDate(fullCase.tier3ExpiresAt))}</strong>, после чего без новых пруфов уйдёт в архив.`
                : 'Запись находится в <code>blacklist-max.txt</code> бессрочно до решения администратора, новых доказательств или апелляции.')}
          </div>
          ` : ''}
          ${isClosedDecision ? `
          <div class="verdict-closed-card verdict-${fullCase.status.toLowerCase()}">
            <div class="verdict-closed-head">
              <span class="verdict-closed-title">${UI_ICONS.lock}<span>Обращение закрыто · Решение принято</span></span>
              <span class="badge ${meta.badge}">${meta.icon} ${meta.label}</span>
            </div>
            <div class="verdict-closed-meta">
              ${finalVerdict
                ? `<strong>${escapeHtml(EVENT_LABELS[finalVerdict.type] || finalVerdict.type)}</strong> · @${escapeHtml(finalVerdict.actor || 'system')} · ${formatDate(finalVerdict.at)}`
                : `Итоговый статус: <strong>${escapeHtml(meta.label)}</strong>`}
            </div>
            <div class="verdict-note-row">
              <div id="verdictNoteDisplay" class="verdict-closed-note" style="margin-top:0;">
                ${finalVerdict?.note ? `Комментарий к решению: «${linkifySafeHtml(finalVerdict.note)}»` : '<span class="muted">Комментарий к решению не указан</span>'}
              </div>
              ${state.canEditVerdictComment ? `<button id="toggleEditVerdictNoteBtn" class="btn btn-secondary btn-xs" type="button">${UI_ICONS.edit}<span>Изменить комментарий</span></button>` : ''}
            </div>
            ${state.canEditVerdictComment ? `
            <div id="editVerdictNoteForm" class="verdict-edit-inline hidden">
              <div class="quick-form">
                <input id="editVerdictNoteInput" class="input input-sm" type="text" value="${escapeHtml(finalVerdict?.note || '')}" placeholder="Введите новый комментарий к решению..." />
                <button id="saveVerdictNoteBtn" class="btn btn-primary btn-xs" type="button">${UI_ICONS.check}<span>Сохранить</span></button>
                <button id="cancelVerdictNoteBtn" class="btn btn-secondary btn-xs" type="button">Отмена</button>
              </div>
            </div>
            ` : ''}
            <div class="muted" style="font-size:12px;margin-top:6px;">
              ${fullCase.status === 'BANNED'
                ? 'Голосование завершено. Обсуждение в комментариях открыто для всех авторизованных участников; для пересмотра блокировки можно подать апелляцию.'
                : 'Голосование завершено, но обсуждение в комментариях остаётся открытым для авторизованных участников форума.'}
            </div>
          </div>
          ` : ''}
          ${extInfo ? `<div class="alert" style="margin-bottom:12px;"><strong>Запись во внешних базах (${escapeHtml((extInfo.sources || []).map((s) => s.name).join(' + ') || 'внешняя')}):</strong> ${linkifySafeHtml(extInfo.reason)}</div>` : ''}

          <div class="folder-bar">
            <span>Папка доказательств:</span>
            <code>${escapeHtml(folderRel)}/</code>
          </div>
        </div>

        <!-- Proofs Gallery + Same-Folder / Same-Branch Proof Addition Panel -->
        <div class="panel-card">
          <div class="code-card-top">
            <h3 id="threadEvidenceCountTitle" class="card-h3">Доказательства (${proofs.length})</h3>
            <span class="muted" style="font-size:12px;">Все файлы хранятся в <code>${escapeHtml(folderRel)}/</code></span>
          </div>
          <div id="threadEvidenceContainer" data-base-proofs="${escapeHtml(JSON.stringify(proofs))}" data-rendered-count="${proofs.length}">${proofsHtml ? `<div class="evidence-grid" style="margin-top:10px;">${proofsHtml}</div>` : '<span class="muted">Файлы доказательств ещё не приложены.</span>'}</div>

          ${((isClosedDecision && !state.canDecideBans && !state.canManageRoles) || getCurrentUserPlatformBan()) ? '' : (state.token ? `
          <div class="inline-proof-box">
            <div class="inline-proof-title">${isClosedDecision ? 'Добавить доказательства / доп. ID (администратор)' : 'Добавить доказательства / присоединиться к жалобе'}</div>
            <p class="muted" style="font-size:12px;margin-bottom:10px;">
              Новые файлы загрузятся прямо в <code>${escapeHtml(folderRel)}/</code> и прикрепятся к текущей ветке без создания дублей, а ваш аккаунт <strong>@${escapeHtml(state.user.login)}</strong> добавится в список пожаловавшихся.
            </p>
            <div class="form-stack">
              <div class="form-grid-2">
                <input id="inlineProofAccounts" class="input input-sm" type="text" placeholder="Доп. Telegram ID или @username твинков (через запятую)" />
                <input id="inlineProofEmail" class="input input-sm" type="text" placeholder="Email нарушителя (через запятую — необязательно)" />
              </div>
              <textarea id="inlineProofNote" class="input input-sm textarea" rows="2" placeholder="Опишите ваш эпизод нарушения или комментарий к новым пруфам..."></textarea>
              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                <input id="inlineProofInput" type="file" accept="image/*,.txt,.log,.pdf,.json" multiple hidden />
                <button id="inlinePickFilesBtn" class="btn btn-secondary btn-sm" type="button">${UI_ICONS.clip}<span>Выбрать файлы</span></button>
                <button id="inlineUploadProofBtn" class="btn btn-primary btn-sm" type="button">${UI_ICONS.upload}<span>Загрузить в эту ветку</span></button>
              </div>
              <div id="inlineProofFilesList" class="attached-list"></div>
            </div>
          </div>
          ` : `
          <div class="alert" style="margin-top:12px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <span>Войдите через GitHub, чтобы догрузить доказательства или присоединиться к жалобе.</span>
            <button class="btn btn-primary btn-xs" id="proofLoginBtn" type="button">${UI_ICONS.login}<span>Войти через GitHub</span></button>
          </div>
          `)}
        </div>

        ${isVoting ? `
        <div class="panel-card">
          <h3 class="card-h3" style="margin-bottom:10px;">${isAppeal ? 'Голосование по апелляции' : 'Голосование сообщества'}</h3>
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
            <span style="color:#6ee7b7;">ЗА: <strong id="threadScoreForVal">${scoreFor}</strong> (<span id="threadPctForVal">${pctFor}%</span>)</span>
            <span style="color:#fca5a5;">ПРОТИВ: <strong id="threadScoreAgainstVal">${scoreAgainst}</strong> (<span id="threadPctAgainstVal">${pctAgainst}%</span>)</span>
            <span>Кворум: <strong id="threadTotalQuorumVal">${totalScore} / ${quorum}</strong> <span class="muted">(порог ${minRatioPct}%${eqThreadLabel})</span> <span id="threadQuorumBadge" class="badge badge-green ${totalScore >= quorum ? '' : 'hidden'}">Набран</span></span>
            ${fullCase.activeIssue.expiresAt ? `<span class="muted">До: ${formatDate(fullCase.activeIssue.expiresAt)}</span>` : ''}
          </div>
          <div class="progress-track progress-split" style="height:8px;margin-bottom:12px;"><div id="threadVoteBarFor" class="progress-fill-for" style="width:${pctFor}%"></div><div id="threadVoteBarAgainst" class="progress-fill-against" style="width:${pctAgainst}%"></div></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
            <button class="btn btn-success btn-sm" id="voteForBtn" type="button">${UI_ICONS.thumbUp}<span>За: ${isAppeal ? 'Разбанить' : 'Поддержать бан'}</span></button>
            <button class="btn btn-danger btn-sm" id="voteAgainstBtn" type="button">${UI_ICONS.thumbDown}<span>Против: ${isAppeal ? 'Оставить бан' : 'Отклонить жалобу'}</span></button>
            <a class="btn btn-secondary btn-sm" href="${escapeHtml(fullCase.activeIssue.url)}" target="_blank" rel="noopener noreferrer">${UI_ICONS.ext}<span>Открыть на GitHub</span></a>
          </div>
          <div id="threadVotersBox">${votersHtml}</div>
        </div>
        ` : ''}

        <!-- Staff Controls: Open case = Ban/Reject/Unban; Closed case = Reopen ONLY (+ Delete for Main Admin) -->
        ${state.canDecideBans ? (isClosedDecision ? `
        <div class="panel-card admin-role-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
            <span class="badge badge-gray">${escapeHtml(staffRoleName)} (@${escapeHtml(state.user.login)}) · Обращение закрыто</span>
          </div>
          <p class="muted" style="font-size:12.5px;margin-bottom:10px;">
            ${fullCase.status === 'BANNED' && state.canDirectUnban
              ? 'По этому обращению вынесен бан. Администратор может снять бан напрямую без апелляции (история и пруфы сохранятся в архиве) либо переоткрыть карточку.'
              : 'По этому обращению уже вынесено решение — голосование завершено, но обсуждение и добавление доказательств/ID для администрации доступны. Вы можете переоткрыть карточку.'}
          </p>
          <div class="form-stack">
            <div class="form-grid-2">
              <input id="reopenReasonInput" class="input input-sm" type="text" placeholder="${fullCase.status === 'BANNED' && state.canDirectUnban ? 'Причина снятия бана или переоткрытия (сохранится в хронологии)...' : 'Причина переоткрытия (сохранится в хронологии, необязательно)...'}" />
              ${fullCase.status === 'BANNED' && state.canDirectUnban ? `
              <select id="directUnbanTypeSelect" class="input input-sm">
                <option value="acquitted">✓ Оправдан (невиновность доказана)</option>
                <option value="pardoned">📜 Помилован (ранее в ЧС)</option>
              </select>` : ''}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${fullCase.status === 'TIER3' ? `<button class="btn btn-danger btn-sm" data-admin-cmd="/ban" type="button">${UI_ICONS.ban}<span>Повысить до Tier 1 (ЧС)</span></button>` : ''}
              ${(fullCase.status === 'BANNED' || fullCase.status === 'TIER3') && state.canDirectUnban ? `<button class="btn btn-success btn-sm" id="directUnbanCaseBtn" type="button">${UI_ICONS.unlock}<span>Снять бан напрямую</span></button>` : ''}
              <button class="btn btn-primary btn-sm" id="reopenCaseBtn" type="button">${UI_ICONS.reopen}<span>${fullCase.status === 'TIER3' ? 'Запустить голосование' : 'Переоткрыть обращение'}</span></button>
              ${fullCase.status === 'TIER3' ? `<button class="btn btn-secondary btn-sm" data-admin-cmd="/reject" type="button">${UI_ICONS.xCircle}<span>В архив</span></button>` : ''}
              ${state.canManageRoles ? `<button class="btn btn-danger btn-sm" id="adminDeleteCaseBtn" type="button" style="margin-left:auto;">${UI_ICONS.trash}<span>Удалить обращение</span></button>` : ''}
            </div>
          </div>
        </div>
        ` : `
        <div class="panel-card admin-role-card">
          <span class="badge badge-orange" style="margin-bottom:6px;">${escapeHtml(staffRoleName)} (@${escapeHtml(state.user.login)}) · Выдача и снятие бана</span>
          <div class="form-stack" style="margin-top:8px;">
            <div class="form-grid-2">
              <input id="adminReasonInput" class="input input-sm" type="text" placeholder="Причина решения (сохранится в истории кейса и поиске)..." />
              ${fullCase.status === 'APPEALED' ? `
              <select id="staffUnbanTypeSelect" class="input input-sm">
                <option value="acquitted">✓ Оправдан (невиновность доказана)</option>
                <option value="pardoned">📜 Помилован (ранее в ЧС)</option>
              </select>` : `
              <select id="staffBanDurationSelect" class="input input-sm">
                <option value="0">Срок бана: Навсегда (перманентный)</option>
                ${(Array.isArray(state.config?.governance?.tempBanPresetDays) ? state.config.governance.tempBanPresetDays : [7, 30, 90, 180]).map((d) => `<option value="${Number(d)}">Временный: ${Number(d)} дн.</option>`).join('')}
              </select>`}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${fullCase.status === 'APPEALED'
                ? `<button class="btn btn-success btn-sm" data-admin-cmd="/unban" type="button">${UI_ICONS.unlock}<span>Снять бан</span></button>
                   <button class="btn btn-danger btn-sm" data-admin-cmd="/deny" type="button">${UI_ICONS.ban}<span>Оставить в бане</span></button>`
                : `<button class="btn btn-danger btn-sm" data-admin-cmd="/ban" type="button">${UI_ICONS.ban}<span>В ЧС (Tier 1)</span></button>
                   <button class="btn btn-secondary btn-sm" data-admin-cmd="/tier3" type="button" title="Недостаточно доказательств для 100% ЧС — только в blacklist-max.txt"><span>🟠 В Tier 3 (Max)</span></button>
                   <button class="btn btn-secondary btn-sm" data-admin-cmd="/reject" type="button">${UI_ICONS.xCircle}<span>Отклонить жалобу</span></button>`
              }
              ${state.canManageRoles ? `<button class="btn btn-danger btn-sm" id="adminDeleteCaseBtn" type="button" style="margin-left:auto;">${UI_ICONS.trash}<span>Удалить обращение</span></button>` : ''}
            </div>
          </div>
        </div>
        `) : ''}

        <div class="panel-card">
          <div class="code-card-top">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><h3 class="card-h3">Обсуждение</h3>${discussionIssueNum ? `${isClosedDecision ? '<span class="badge badge-gray">Решение принято</span>' : ''}<span class="badge badge-green"><span class="live-dot"></span>Live · обсуждение открыто</span>` : ''}</div>
            ${discussionIssueNum ? `<a class="link" style="font-size:12px;" href="https://github.com/${state.repoFull}/issues/${discussionIssueNum}" target="_blank" rel="noopener noreferrer">Issue #${discussionIssueNum} ↗</a>` : ''}
          </div>
          <div id="threadCommentsList" class="comments-list">
            <div class="muted">${discussionIssueNum ? 'Загрузка комментариев...' : 'Обсуждение откроется после публикации Issue.'}</div>
          </div>
          ${discussionIssueNum
            ? (getCurrentUserPlatformBan()
                ? `<div class="alert alert-err" style="font-size:12px;">Ваш аккаунт заблокирован на платформе — отправка комментариев отключена.</div>`
                : (state.token
                    ? `<form id="commentForm" class="form-stack">
                        <div id="caseCommentEditorMount"><textarea id="commentTextarea" class="input textarea" rows="3" placeholder="Напишите комментарий..." required></textarea></div>
                        <div class="form-footer"><button id="postCommentBtn" class="btn btn-primary btn-sm" type="submit">${UI_ICONS.send}<span>Отправить комментарий</span></button></div>
                      </form>`
                    : `<div class="alert" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                        <span>Гостевой режим (только чтение). Войдите, чтобы участвовать в обсуждении.</span>
                        <button class="btn btn-primary btn-xs" id="threadLoginBtn" type="button">${UI_ICONS.login}<span>Войти</span></button>
                      </div>`))
            : ''}
        </div>

        <div class="panel-card">
          <h3 class="card-h3" style="margin-bottom:12px;">Хронология кейса (${(fullCase.timeline || []).length})</h3>
          <div class="timeline">${timelineHtml || '<span class="muted">Нет событий.</span>'}</div>
        </div>
      </div>
    `;

    $('copyIdBtn')?.addEventListener('click', async () => { if (await copyTextReliable(fullCase.telegramId)) showToast(`ID ${fullCase.telegramId} скопирован`); });
    $('openTgProfileBtn')?.addEventListener('click', (e) => {
      const href = $('openTgProfileBtn').getAttribute('href');
      const isDeep = $('openTgProfileBtn').getAttribute('data-tg-deep') === '1';
      const firstU = (fullCase.usernames || [])[0] || '';
      if (window.Telegram?.WebApp) {
        e.preventDefault();
        openTelegramProfileUrl(href, isDeep, firstU, fullCase.telegramId);
      }
    });
    wrap.querySelectorAll('.tg-inline-profile-link').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (window.Telegram?.WebApp) {
          e.preventDefault();
          openTelegramProfileUrl(el.getAttribute('href'), false);
        }
      });
    });
    bindVerdictNoteEditor(fullCase.telegramId, isExternalRoute, false);
    bindCaseReportersEditor(fullCase, isExternalRoute);
    $('threadLoginBtn')?.addEventListener('click', () => openModal('authModal'));
    $('proofLoginBtn')?.addEventListener('click', () => openModal('authModal'));

    bindLightboxOn(wrap);

    // Inline Same-Folder & Same-Branch Proof Addition
    if (state.token) {
      const renderInlineQueue = () => {
        const box = $('inlineProofFilesList');
        if (!box) return;
        box.innerHTML = state.inlineProofFiles.map((item) => `
          <div class="attached-item">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              ${item.previewUrl ? `<img class="attached-thumb" src="${item.previewUrl}" alt="" />` : '<span>📄</span>'}
              <span style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(item.file.name)} (${formatBytes(item.file.size)})</span>
            </div>
            <button class="icon-btn icon-btn-sm" data-rm-inline="${item.id}" type="button">✕</button>
          </div>
        `).join('');
        box.querySelectorAll('[data-rm-inline]').forEach((b) => {
          b.addEventListener('click', () => {
            state.inlineProofFiles = state.inlineProofFiles.filter((f) => f.id !== b.getAttribute('data-rm-inline'));
            renderInlineQueue();
          });
        });
      };

      $('inlinePickFilesBtn')?.addEventListener('click', () => $('inlineProofInput')?.click());
      $('inlineProofInput')?.addEventListener('change', (e) => {
        for (const file of Array.from(e.target.files || [])) {
          if (file.size > 10 * 1024 * 1024) { showToast(`Файл ${file.name} больше 10 МБ`); continue; }
          state.inlineProofFiles.push({
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            file,
            previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
          });
        }
        e.target.value = '';
        renderInlineQueue();
      });

      $('inlineUploadProofBtn')?.addEventListener('click', async () => {
        const note = $('inlineProofNote')?.value.trim() || '';
        const addedEmails = parseEmailsInput($('inlineProofEmail')?.value || '');
        const addedAccs = parseMixedAccountsInput($('inlineProofAccounts')?.value || '');
        if (!state.inlineProofFiles.length && !note && !addedEmails.length && !addedAccs.telegramIds.length && !addedAccs.usernames.length) {
          showToast('Прикрепите файлы, укажите доп. аккаунты или напишите описание');
          return;
        }
        const btn = $('inlineUploadProofBtn');
        btn.disabled = true;
        btn.textContent = 'Загрузка в папку...';
        try {
          const uploaded = await uploadFileListToFolder(state.inlineProofFiles, folderRel, fullCase.category, fullCase.telegramId, (fullCase.usernames || [])[0] || '');
          const commentBody = [
            `### 📎 Дополнительная жалоба и доказательства от @${state.user.login}`,
            addedEmails.length ? `\n- **Email:** ${addedEmails.join(', ')}` : '',
            note ? `\n${note}` : '',
            uploaded.urls.length ? '\n' + uploaded.urls.map((u) => (isImageProof(u) ? `![proof](${u})` : `- ${u}`)).join('\n') : '',
            (addedAccs.telegramIds.length ? `\n- **Доп. Telegram ID:** ${addedAccs.telegramIds.map((x) => `\`${x}\``).join(', ')}` : ''),
            (addedAccs.usernames.length ? `\n- **Доп. Username:** ${addedAccs.usernames.map((u) => `@${u}`).join(', ')}` : ''),
            `\n<!-- DM_PROOF_ADDITION ${JSON.stringify({ actor: state.user.login, note, telegramIds: addedAccs.telegramIds, usernames: addedAccs.usernames, emails: addedEmails, isComplaint: true, repoFiles: uploaded.repoPaths, evidence: uploaded.urls })} -->`,
          ].filter(Boolean).join('\n');

          if (discussionIssueNum) {
            await submitCommunityComment(discussionIssueNum, commentBody);
          } else {
            const created = await submitCommunityIssue({
              title: `[REPORT] Блокировка Telegram ID ${fullCase.telegramId}`,
              body: `${commentBody}\n<!-- DM_BLACKLIST_DATA ${JSON.stringify({ type: 'report', telegramId: fullCase.telegramId, telegramIds: Array.from(new Set([...getCaseTelegramIds(fullCase), ...addedAccs.telegramIds])), username: (fullCase.usernames || [])[0] || '', usernames: Array.from(new Set([...(fullCase.usernames || []), ...addedAccs.usernames])), emails: Array.from(new Set([...(fullCase.emails || []), ...addedEmails])), category: fullCase.category, reason: note || fullCase.summary, evidence: uploaded.urls, repoFiles: uploaded.repoPaths })} -->`,
              labels: ['report'],
            });
            if (created?.number) fullCase.latestIssueNumber = created.number;
          }

          const newProofRefs = dedupeProofRefs(uploaded.repoPaths.length ? uploaded.repoPaths : uploaded.urls);
          const newAdds = (note || addedAccs.telegramIds.length || addedAccs.usernames.length || addedEmails.length)
            ? [{ actor: state.user.login, at: new Date().toISOString(), note, telegramIds: addedAccs.telegramIds, usernames: addedAccs.usernames, emails: addedEmails }]
            : [];
          recordLiveOverlay(fullCase.telegramId, {
            evidence: newProofRefs,
            reporters: [state.user.login],
            telegramIds: addedAccs.telegramIds,
            usernames: addedAccs.usernames,
            emails: addedEmails,
            additions: newAdds,
          });
          applyLiveCommentsAndProofsToThreadDom(fullCase.telegramId, []);
          invalidateEtagFor(`/issues/${discussionIssueNum}`);

          state.inlineProofFiles = [];
          renderInlineQueue();
          if ($('inlineProofNote')) $('inlineProofNote').value = '';
          if ($('inlineProofEmail')) $('inlineProofEmail').value = '';
          if ($('inlineProofAccounts')) $('inlineProofAccounts').value = '';
          notifyExtensionDataChanged();
          showToast(`Пруфы добавлены в ${folderRel}/ — уже отображаются в карточке!`);
          if (discussionIssueNum) {
            await syncLiveThreadData(fullCase.telegramId, discussionIssueNum, quorum, isAppeal, false);
          }
        } catch (err) {
          showToast(`Ошибка: ${err.message}`);
        } finally {
          btn.disabled = false;
          btn.textContent = 'Загрузить в эту ветку';
        }
      });
    }

    if (isVoting) {
      const issueNum = fullCase.activeIssue.number;
      $('voteForBtn')?.addEventListener('click', () => castVote(issueNum, '+1'));
      $('voteAgainstBtn')?.addEventListener('click', () => castVote(issueNum, '-1'));
    }




    // Main Admin Direct Unban without appeal & without deleting case!
    $('directUnbanCaseBtn')?.addEventListener('click', async () => {
      const note = ($('reopenReasonInput')?.value || '').trim();
      const unbanType = $('directUnbanTypeSelect')?.value || 'acquitted';
      await executeDirectAdminUnban({
        tgId: fullCase.telegramId,
        fullCase,
        extInfo,
        note,
        scope: 'all',
        unbanType,
        isExternalRoute,
        triggerBtn: $('directUnbanCaseBtn'),
      });
    });

    // Staff Reopen Closed Case button (Admin & roles with canDecideBans)
    $('reopenCaseBtn')?.addEventListener('click', async () => {
      if (!state.canDecideBans || !state.token) return;
      const btn = $('reopenCaseBtn');
      const note = ($('reopenReasonInput')?.value || '').trim();
      const targetIssueNum = discussionIssueNum || fullCase.latestIssueNumber || null;
      const wasBanned = fullCase.status === 'BANNED';
      const reopenStatus = wasBanned ? 'APPEALED' : 'PENDING';
      const reopenType = wasBanned ? 'appeal' : 'report';
      const origHtml = btn.innerHTML;
      btn.disabled = true;
      btn.textContent = 'Переоткрытие...';

      try {
        if (state.vpsMode) {
          const resp = await vpsApi('/api/vps/staff/decision', {
            method: 'POST',
            body: JSON.stringify({ telegramId: fullCase.telegramId, command: '/reopen', note, issueNumber: targetIssueNum || 0 }),
          });
          const nowR = resp?.updatedAt || new Date().toISOString();
          saveOptimisticVerdict(fullCase.telegramId, {
            status: resp?.status || reopenStatus,
            activeIssue: resp?.activeIssue || { number: targetIssueNum || 0, type: reopenType, url: `https://github.com/${state.repoFull}/issues/${targetIssueNum || 0}`, author: fullCase.author || state.user.login, createdAt: nowR },
            updatedAt: nowR,
          });
          recomputeIndexStatsFromCases(applyOptimisticVerdictsToCases(state.index.cases || []));
          renderSidebarAndStats();
          notifyExtensionDataChanged();
          showToast('Обращение переоткрыто!');
          await loadAllData();
          await renderThreadPage(fullCase.telegramId, isExternalRoute);
          return;
        }

        if (state.authMode === 'telegram' && getTelegramBackendUrl()) {
          const resp = await tgBackendApi('/api/staff/decision', {
            method: 'POST',
            body: JSON.stringify({ telegramId: fullCase.telegramId, command: '/reopen', note, issueNumber: targetIssueNum || 0 }),
          });
          const nowR = resp?.updatedAt || new Date().toISOString();
          saveOptimisticVerdict(fullCase.telegramId, {
            status: resp?.status || reopenStatus,
            activeIssue: resp?.activeIssue || { number: targetIssueNum || 0, type: reopenType, url: `https://github.com/${state.repoFull}/issues/${targetIssueNum || 0}`, author: fullCase.author || state.user.login, createdAt: nowR },
            updatedAt: nowR,
          });
          invalidateEtagFor('/issues?state=open');
          recomputeIndexStatsFromCases(applyOptimisticVerdictsToCases(state.index.cases || []));
          renderSidebarAndStats();
          notifyExtensionDataChanged();
          showToast('Обращение переоткрыто!');
          await loadAllData();
          await renderThreadPage(fullCase.telegramId, isExternalRoute);
          return;
        }

        const nowIso = new Date().toISOString();
        const winHours = wasBanned ? (state.config?.governance?.appealVotingWindowHours ?? 48) : (state.config?.governance?.banVotingWindowHours ?? 24);
        const expiresAt = new Date(Date.now() + winHours * 3600_000).toISOString();
        const prefix = state.canManageRoles ? 'ADMIN' : 'MOD';
        const reopenEv = {
          eventKey: `reopen-${Date.now()}`,
          type: `${prefix}_REOPENED`,
          at: nowIso,
          actor: state.user.login,
          issueNumber: targetIssueNum || undefined,
          note: note || 'Обращение переоткрыто для повторного рассмотрения',
        };

        let activeIssNum = targetIssueNum;
        let activeIssUrl = targetIssueNum ? `https://github.com/${state.repoFull}/issues/${targetIssueNum}` : '';

        if (activeIssNum) {
          if (state.canPushDirectly) {
            await ghApi(`/repos/${state.repoFull}/issues/${activeIssNum}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ state: 'open' }),
            }).catch(() => {});
            for (const staleLbl of ['status:banned', 'status:rejected', 'status:unbanned', 'status:appeal-denied']) {
              await ghApi(`/repos/${state.repoFull}/issues/${activeIssNum}/labels/${encodeURIComponent(staleLbl)}`, { method: 'DELETE' }).catch(() => {});
            }
          }
          await ghApi(`/repos/${state.repoFull}/issues/${activeIssNum}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ body: note ? `/reopen ${note}` : '/reopen Обращение переоткрыто для повторного рассмотрения' }),
          });
        } else {
          const payload = {
            type: reopenType,
            telegramId: fullCase.telegramId,
            telegramIds: getCaseTelegramIds(fullCase),
            username: (fullCase.usernames || [])[0] || '',
            usernames: fullCase.usernames || [],
            emails: fullCase.emails || [],
            category: fullCase.category || 'other',
            evidenceFolder: folderRel,
            reason: note || fullCase.summary || 'Повторное рассмотрение обращения',
            evidence: fullCase.evidence || [],
          };
          const created = await ghApi(`/repos/${state.repoFull}/issues`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: `[${wasBanned ? 'APPEAL' : 'REPORT'}] Повторное рассмотрение Telegram ID ${fullCase.telegramId}`,
              body: `### Переоткрытие обращения (@${state.user.login})\n\n${note || fullCase.summary || ''}\n\n<!-- DM_BLACKLIST_DATA ${JSON.stringify(payload)} -->`,
              labels: [reopenType],
            }),
          });
          activeIssNum = created.number;
          activeIssUrl = created.html_url;
        }

        const newActiveIssue = {
          number: activeIssNum,
          type: reopenType,
          url: activeIssUrl,
          author: fullCase.author || state.user.login,
          createdAt: nowIso,
          expiresAt,
        };

        if (state.canPushDirectly) {
          const casePath = `data/cases/${fullCase.telegramId}.json`;
          let latestCase = null;
          let fileSha = null;
          try {
            const fileObj = await ghApi(`/repos/${state.repoFull}/contents/${casePath}`);
            fileSha = fileObj.sha;
            latestCase = JSON.parse(decodeUtf8Base64(fileObj.content).replace(/^\uFEFF/, ''));
          } catch {
            latestCase = { ...fullCase };
          }
          latestCase.status = reopenStatus;
          latestCase.activeIssue = newActiveIssue;
          latestCase.latestIssueNumber = activeIssNum;
          latestCase.updatedAt = nowIso;
          latestCase.timeline = Array.isArray(latestCase.timeline) ? latestCase.timeline : [];
          latestCase.timeline.push(reopenEv);
          await ghApi(`/repos/${state.repoFull}/contents/${casePath}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: `chore(judge): /reopen ${fullCase.telegramId} by @${state.user.login}`,
              content: encodeUtf8Base64(JSON.stringify(latestCase, null, 2) + '\n'),
              ...(fileSha ? { sha: fileSha } : {}),
              branch: 'main',
            }),
          });
        }

        saveOptimisticVerdict(fullCase.telegramId, {
          status: reopenStatus,
          activeIssue: newActiveIssue,
          updatedAt: nowIso,
          timelineEvent: reopenEv,
        });
        invalidateEtagFor('/issues?state=open');
        recomputeIndexStatsFromCases(applyOptimisticVerdictsToCases(state.index.cases || []));
        renderSidebarAndStats();
        notifyExtensionDataChanged();

        showToast(`Обращение по ID ${fullCase.telegramId} переоткрыто (${wasBanned ? 'На апелляции' : 'На голосовании'})!`);
        await renderThreadPage(fullCase.telegramId, isExternalRoute);
      } catch (err) {
        showToast(`Ошибка переоткрытия: ${err.message}`);
        btn.disabled = false;
        btn.innerHTML = origHtml;
      }
    });

    // Main Admin Permanent Case Erasure button
    $('adminDeleteCaseBtn')?.addEventListener('click', () => {
      if (!state.canManageRoles) return;
      state.pendingDeleteCase = {
        telegramId: String(fullCase.telegramId),
        telegramIds: getCaseTelegramIds(fullCase),
        evidenceFolder: folderRel,
        issueNumber: fullCase.activeIssue?.number || discussionIssueNum || null,
        summary: fullCase.summary || '',
      };
      $('deleteCaseSummary').innerHTML = `Вы собираетесь полностью стереть обращение по Telegram ID <code>${escapeHtml(state.pendingDeleteCase.telegramIds.join(', '))}</code> (папка <code>${escapeHtml(folderRel)}/</code>).`;
      if ($('deleteCaseReasonInput')) $('deleteCaseReasonInput').value = '';
      $('deleteCaseProgressMsg')?.classList.add('hidden');
      openModal('deleteCaseModal');
    });

    // Direct Staff Ban / Unban / Reject controls (for both Admins & Moderators)
    wrap.querySelectorAll('[data-admin-cmd]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cmd = btn.getAttribute('data-admin-cmd');
        const note = $('adminReasonInput')?.value.trim() || '';
        const targetIssueNum = fullCase.activeIssue?.number || discussionIssueNum || null;
        const allStaffBtns = Array.from(wrap.querySelectorAll('[data-admin-cmd]'));
        allStaffBtns.forEach((b) => { b.disabled = true; });
        const origHtml = btn.innerHTML;
        btn.textContent = 'Применение...';

        try {
          const wasAppealLocal = fullCase.status === 'APPEALED' || fullCase.activeIssue?.type === 'appeal';
          const isTier3Local = cmd === '/tier3' || cmd === '/ban3';
          const appealBackLocal = fullCase.appealFromStatus === 'TIER3' ? 'TIER3' : 'BANNED';
          const fallbackNextStatus = isTier3Local
            ? 'TIER3'
            : ((cmd === '/unban' || (cmd === '/approve' && wasAppealLocal))
              ? 'UNBANNED'
              : ((cmd === '/ban' || (cmd === '/approve' && !wasAppealLocal))
                ? 'BANNED'
                : ((cmd === '/deny' && wasAppealLocal) ? appealBackLocal : 'REJECTED')));
          const prefixLocal = state.canManageRoles ? 'ADMIN' : 'MOD';
          const fallbackEvType = isTier3Local
            ? `${prefixLocal}_TIER3`
            : (fallbackNextStatus === 'UNBANNED'
              ? `${prefixLocal}_UNBANNED`
              : (cmd === '/deny' && wasAppealLocal ? `${prefixLocal}_APPEAL_DENIED` : (fallbackNextStatus === 'BANNED' ? `${prefixLocal}_BANNED` : `${prefixLocal}_REJECTED`)));

          const durationDays = Number($('staffBanDurationSelect')?.value || 0);
          const unbanType = $('staffUnbanTypeSelect')?.value || (wasAppealLocal ? 'acquitted' : 'pardoned');

          if (state.vpsMode) {
            const resp = await vpsApi('/api/vps/staff/decision', {
              method: 'POST',
              body: JSON.stringify({ telegramId: fullCase.telegramId, command: cmd, note, issueNumber: targetIssueNum || 0, durationDays, unbanType }),
            });
            const nowD = resp?.updatedAt || new Date().toISOString();
            const lv = resp?.lastVerdict || { eventKey: `opt-${Date.now()}`, type: fallbackEvType, actor: state.user.linkedGithub || state.user.login, at: nowD, note: note || 'Решение вынесено', unbanReasonType: resp?.unbanReasonType || null };
            saveOptimisticVerdict(fullCase.telegramId, { status: resp?.status || fallbackNextStatus, activeIssue: null, updatedAt: nowD, lastVerdict: lv, timelineEvent: lv });
            recomputeIndexStatsFromCases(applyOptimisticVerdictsToCases(state.index.cases || []));
            renderSidebarAndStats();
            notifyExtensionDataChanged();
            showToast(`Решение ${cmd} применено мгновенно!`);
            await loadAllData();
            await renderThreadPage(fullCase.telegramId, isExternalRoute);
            return;
          }

          if (state.authMode === 'telegram' && getTelegramBackendUrl()) {
            const resp = await tgBackendApi('/api/staff/decision', {
              method: 'POST',
              body: JSON.stringify({ telegramId: fullCase.telegramId, command: cmd, note, issueNumber: targetIssueNum || 0, durationDays, unbanType }),
            });
            const nowD = resp?.updatedAt || new Date().toISOString();
            const actorDisp = state.user.linkedGithub || state.user.login;
            const lv = resp?.lastVerdict || { eventKey: `opt-${Date.now()}`, type: fallbackEvType, actor: actorDisp, at: nowD, note: note || 'Решение вынесено через Telegram-сессию' };
            saveOptimisticVerdict(fullCase.telegramId, { status: resp?.status || fallbackNextStatus, activeIssue: null, updatedAt: nowD, lastVerdict: lv, timelineEvent: lv });
            invalidateEtagFor('/issues?state=open');
            recomputeIndexStatsFromCases(applyOptimisticVerdictsToCases(state.index.cases || []));
            renderSidebarAndStats();
            notifyExtensionDataChanged();
            showToast(`Решение ${cmd} применено от имени @${actorDisp}!`);
            await loadAllData();
            await renderThreadPage(fullCase.telegramId, isExternalRoute);
            return;
          }

          // Compute exact target status & timeline event type
          const wasAppeal = fullCase.status === 'APPEALED' || fullCase.activeIssue?.type === 'appeal';
          let nextStatus = fullCase.status;
          let verdictSuffix = 'REJECTED';
          if (cmd === '/tier3' || cmd === '/ban3') {
            nextStatus = 'TIER3';
            verdictSuffix = 'TIER3';
          } else if (cmd === '/unban' || (cmd === '/approve' && wasAppeal)) {
            nextStatus = 'UNBANNED';
            verdictSuffix = 'UNBANNED';
          } else if (cmd === '/ban' || (cmd === '/approve' && !wasAppeal)) {
            nextStatus = 'BANNED';
            verdictSuffix = 'BANNED';
          } else if (cmd === '/deny' && wasAppeal) {
            nextStatus = fullCase.appealFromStatus === 'TIER3' ? 'TIER3' : 'BANNED';
            verdictSuffix = 'APPEAL_DENIED';
          } else if (cmd === '/reject' || cmd === '/deny') {
            nextStatus = 'REJECTED';
            verdictSuffix = 'REJECTED';
          }

          const prefix = state.canManageRoles ? 'ADMIN' : 'MOD';
          const evType = `${prefix}_${verdictSuffix}`;
          const nowIso = new Date().toISOString();
          const defaultNote = nextStatus === 'UNBANNED'
            ? 'Бан снят через панель форума'
            : (nextStatus === 'BANNED' ? 'Заблокирован решением модерации' : 'Жалоба отклонена и перенесена в архив');
          const timelineEv = {
            eventKey: `direct-${Date.now()}`,
            type: evType,
            at: nowIso,
            actor: state.user.login,
            issueNumber: targetIssueNum || undefined,
            note: note || defaultNote,
          };

          // 1. Always post command comment on issue if present (this triggers judge.yml ONCE!)
          let triggeredByComment = false;
          if (targetIssueNum) {
            await sendStaffDecision(targetIssueNum, cmd, note);
            triggeredByComment = true;
          }

          // 2. If owner/collaborator has direct push access: write data/cases/<id>.json + close Issue immediately!
          if (state.canPushDirectly) {
            const casePath = `data/cases/${fullCase.telegramId}.json`;
            let latestCase = null;
            let fileSha = null;
            try {
              const fileObj = await ghApi(`/repos/${state.repoFull}/contents/${casePath}`);
              fileSha = fileObj.sha;
              latestCase = JSON.parse(decodeUtf8Base64(fileObj.content).replace(/^\uFEFF/, ''));
            } catch {
              // Case JSON not committed yet (brand-new complaint) — build from current fullCase!
              latestCase = {
                ...fullCase,
                evidence: Array.from(new Set(fullCase.evidence || [])),
                reporters: getCaseReporters(fullCase),
                timeline: Array.isArray(fullCase.timeline) ? fullCase.timeline.slice() : [],
              };
            }

            latestCase.status = nextStatus;
            latestCase.activeIssue = null;
            latestCase.hadPastBan = Boolean(latestCase.hadPastBan || nextStatus === 'BANNED');
            latestCase.updatedAt = nowIso;
            latestCase.timeline = Array.isArray(latestCase.timeline) ? latestCase.timeline : [];
            latestCase.timeline.push(timelineEv);

            await ghApi(`/repos/${state.repoFull}/contents/${casePath}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                message: `chore(judge): ${cmd} ${fullCase.telegramId} by @${state.user.login}`,
                content: encodeUtf8Base64(JSON.stringify(latestCase, null, 2) + '\n'),
                ...(fileSha ? { sha: fileSha } : {}),
                branch: 'main',
              }),
            });

            // Close the GitHub Issue immediately so open-issues queries never resurrect it as PENDING!
            if (targetIssueNum) {
              const labelMap = { BANNED: 'status:banned', TIER3: 'status:tier3', REJECTED: 'status:rejected', UNBANNED: 'status:unbanned' };
              await ghApi(`/repos/${state.repoFull}/issues/${targetIssueNum}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ state: 'closed' }),
              }).catch(() => {});
              if (labelMap[nextStatus]) {
                await ghApi(`/repos/${state.repoFull}/issues/${targetIssueNum}/labels`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ labels: [labelMap[nextStatus]] }),
                }).catch(() => {});
              }
            }

            // Dispatch judge.yml ONLY if we did NOT already trigger it via comment (eliminates duplicate runs!)
            if (!triggeredByComment) {
              await ghApi(`/repos/${state.repoFull}/actions/workflows/judge.yml/dispatches`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ref: 'main' }),
              }).catch(() => {});
            }
          }

          // 3. INSTANT optimistic state update (0ms move to «Чёрный список» or «Архив и разбаны»!)
          saveOptimisticVerdict(fullCase.telegramId, {
            status: nextStatus,
            updatedAt: nowIso,
            lastVerdict: { type: evType, actor: state.user.login, at: nowIso, note: timelineEv.note },
            timelineEvent: timelineEv,
          });
          invalidateEtagFor('/issues?state=open');
          recomputeIndexStatsFromCases(applyOptimisticVerdictsToCases(state.index.cases || []));
          renderSidebarAndStats();
          notifyExtensionDataChanged();

          const toastMap = {
            BANNED: `ID ${fullCase.telegramId} перенесён в «Чёрный список»!`,
            TIER3: `ID ${fullCase.telegramId} перенесён в «Tier 3 · жалобы (мало пруфов)»!`,
            REJECTED: `Жалоба по ID ${fullCase.telegramId} отклонена и перенесена в «Архив и разбаны»!`,
            UNBANNED: `Бан с ID ${fullCase.telegramId} снят — карточка перенесена в «Архив и разбаны»!`,
          };
          showToast(toastMap[nextStatus] || `Статус ID ${fullCase.telegramId} изменён на ${nextStatus}!`);
          await renderThreadPage(fullCase.telegramId, isExternalRoute);
        } catch (err) {
          showToast(`Ошибка применения решения: ${err.message}`);
          allStaffBtns.forEach((b) => { b.disabled = false; });
          btn.innerHTML = origHtml;
        }
      });
    });

    startThreadLivePolling(fullCase.telegramId, discussionIssueNum, quorum, isAppeal, buildCaseThreadSignature(fullCase));
    if (discussionIssueNum) {
      syncLiveThreadData(fullCase.telegramId, discussionIssueNum, quorum, isAppeal, false);
      const commentMount = $('caseCommentEditorMount');
      let commentEditorApi = null;
      if (commentMount && window.DM_MD?.mountEditor) {
        const canUpload = Boolean(state.token && (state.vpsMode || getTelegramBackendUrl()));
        commentEditorApi = window.DM_MD.mountEditor(commentMount, {
          id: 'commentTextarea',
          rows: 3,
          maxLength: 10000,
          placeholder: 'Напишите комментарий (Markdown, @логин, ||спойлер||, Ctrl+V для скриншота)...',
          onOpenLightbox: (src, alt) => openLightbox(src, alt),
          onError: (msg) => showToast(`Ошибка: ${msg}`),
          ...(canUpload ? {
            onUploadFile: async (file) => {
              const dataUrl = await new Promise((resolve, reject) => {
                const fr = new FileReader();
                fr.onload = () => resolve(String(fr.result || ''));
                fr.onerror = () => reject(new Error('Не удалось прочитать файл'));
                fr.readAsDataURL(file);
              });
              const base = state.vpsMode ? '' : getTelegramBackendUrl();
              const res = await fetch(`${base}/api/forum/upload`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}` },
                body: JSON.stringify({ name: file.name || 'screenshot.png', dataUrl }),
              });
              const d = await res.json().catch(() => ({}));
              if (!res.ok || !d.ok) throw new Error(d.error || `HTTP ${res.status}`);
              return { name: d.name || file.name, url: d.url };
            },
          } : {}),
        });
      }
      $('commentForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!state.token) { openModal('authModal'); return; }
        const text = (commentEditorApi ? commentEditorApi.getValue() : ($('commentTextarea')?.value || '')).trim();
        if (!text) return;
        const btn = $('postCommentBtn');
        btn.disabled = true; btn.textContent = 'Отправка...';
        try {
          const createdComment = await submitCommunityComment(discussionIssueNum, text);
          if (commentEditorApi) commentEditorApi.clear();
          else if ($('commentTextarea')) $('commentTextarea').value = '';
          invalidateEtagFor(`/issues/${discussionIssueNum}/comments`);

          // Instant Optimistic Append (visible in 0ms without page reload!)
          const listEl = $('threadCommentsList');
          if (listEl) {
            const optimisticObj = (createdComment && createdComment.body) ? createdComment : {
              id: createdComment?.id || `local_${Date.now()}`,
              body: text,
              created_at: new Date().toISOString(),
              user: { login: state.user.login, avatar_url: state.user.avatar_url },
            };
            if (listEl.querySelector('.muted') && !listEl.querySelector('.comment-item')) {
              listEl.innerHTML = renderSingleCommentHtml(optimisticObj);
            } else {
              listEl.insertAdjacentHTML('beforeend', renderSingleCommentHtml(optimisticObj));
            }
            bindLightboxOn(listEl);
          }
          showToast('Комментарий опубликован!');
          // Silent server sync after 1.5s to ensure canonical list & any parallel comments
          setTimeout(() => syncLiveThreadData(fullCase.telegramId, discussionIssueNum, quorum, isAppeal, false), 1500);
        } catch (err) { showToast(`Ошибка: ${err.message}`); }
        finally { btn.disabled = false; btn.textContent = 'Отправить комментарий'; }
      });
    }
  }

  async function loadIssueComments(issueNum) {
    const listEl = $('threadCommentsList');
    if (!listEl) return;
    try {
      const comments = await ghApi(`/repos/${state.repoFull}/issues/${issueNum}/comments?per_page=100`);
      const visible = (Array.isArray(comments) ? comments : []).filter((c) => !isSystemCaseComment(c?.body));
      if (!visible.length) {
        listEl.innerHTML = '<div class="muted">Комментариев пока нет — начните обсуждение первым.</div>';
        return;
      }
      listEl.innerHTML = visible.map(renderSingleCommentHtml).join('');
    } catch {
      listEl.innerHTML = '<div class="muted">Не удалось загрузить комментарии из GitHub API.</div>';
    }
  }

  async function castVote(issueNumber, reactionContent) {
    if (!state.token) { openModal('authModal'); showToast('Войдите, чтобы проголосовать'); return; }
    try {
      if (state.vpsMode) {
        await vpsApi('/api/vps/vote', { method: 'POST', body: JSON.stringify({ issueNumber, content: reactionContent }) });
      } else {
        await ghApi(`/repos/${state.repoFull}/issues/${issueNumber}/reactions`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: reactionContent }),
        });
      }
      invalidateEtagFor(`/issues/${issueNumber}/reactions`);
      showToast('Ваш голос учтён!');
      if (state.activeThreadContext && state.activeThreadContext.issueNum === issueNumber) {
        await syncLiveThreadData(
          state.activeThreadContext.tgId,
          issueNumber,
          state.activeThreadContext.quorum,
          state.activeThreadContext.isAppeal,
          false
        );
      }
    } catch (err) { showToast(`Ошибка голосования: ${err.message}`); }
  }

  async function sendStaffDecision(issueNumber, command, note) {
    if (!state.token || !state.canDecideBans) { openModal('authModal'); return; }
    try {
      await ghApi(`/repos/${state.repoFull}/issues/${issueNumber}/comments`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: note ? `${command} ${note}` : command }),
      });
      showToast(`Команда ${command} отправлена! Вердикт применится автоматически.`);
    } catch (err) { showToast(`Ошибка: ${err.message}`); }
  }

  // ---------------------------------------------------------------------------
  // VIEW 3: Multi-Source External Directory (#/bedolaga)
  // ---------------------------------------------------------------------------

  const GENERIC_REASON_STUBS = new Set([
    '', '-', '—', '–', '...', 'нет', 'нет причины', 'без причины', 'без обоснования',
    'причина не указана', 'не указано', 'не указана', 'unknown', 'хз',
    'бан', 'ban', 'banned', 'чс', 'тест', 'test', 'n/a', 'na', 'none', 'null', 'other', 'другое',
  ]);

  function stripLinksFromReason(reason) {
    return String(reason || '')
      .replace(/https?:\/\/\S+/gi, ' ')
      .replace(/(^|\s)@[a-zA-Z][a-zA-Z0-9_]{2,31}\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isWeakExternalReason(reason) {
    const raw = String(reason || '').trim();
    if (!raw) return true;
    const lowRaw = raw.toLowerCase();
    if (GENERIC_REASON_STUBS.has(lowRaw)) return true;
    if (/^(бан из |внешний ч[её]рный список|внешняя база)/i.test(raw)) return true;

    const cleaned = stripLinksFromReason(raw);
    if (!cleaned) return true; // Только ссылка / @username без текстовой причины

    const lowClean = cleaned
      .toLowerCase()
      .replace(/^[и,.\s;:!?\-—–/\\|()\[\]]+|[,.\s;:!?\-—–/\\|()\[\]]+$/gi, '');
    if (GENERIC_REASON_STUBS.has(lowClean)) return true;

    // Любая реальная текстовая причина (включая «шаринг», «скам», «атака», «мультиакк», «ddos», «фрод»)
    // считается обоснованием, если содержит хотя бы 3 буквы и не является заглушкой
    const letterCount = lowClean.replace(/[^a-zа-яё]/gi, '').length;
    if (letterCount < 3) return true;
    return false;
  }

  function isWeakLocalCaseReason(c) {
    if (!c) return false;
    const summary = String(c.summary || '').trim();
    const evCount = Number(c.evidenceCount || (Array.isArray(c.evidence) ? c.evidence.length : 0));
    return evCount === 0 || isWeakExternalReason(summary);
  }

  function normalizeReasonForGroup(reason, normalizeLinks) {
    const raw = String(reason || '').replace(/\s+/g, ' ').trim();
    if (!raw) return { key: '__empty__', label: 'Без обоснования (пусто)' };
    if (!normalizeLinks) {
      return { key: raw.toLowerCase(), label: raw };
    }
    const stripped = stripLinksFromReason(raw)
      .replace(/^[и,\-—–:;\s]+/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!stripped) {
      return { key: '__link_only__', label: 'Только ссылка без текстового обоснования' };
    }
    return {
      key: stripped.toLowerCase(),
      label: stripped.charAt(0).toUpperCase() + stripped.slice(1),
    };
  }


  function isExternalOnlyUnbanRecord(c) {
    if (!c) return false;
    if (c.externalOnlyUnban) return true;
    if (c.status === 'UNBANNED' && c.category === 'appeals' && Number(c.evidenceCount || 0) === 0) {
      const hasExt = Boolean(c.inBedolagaUpstream || (Array.isArray(c.externalSources) && c.externalSources.length > 0));
      const tl = Array.isArray(c.timeline) ? c.timeline : [];
      const hasCommEv = tl.some((ev) => ev && ['REPORT_OPENED', 'REPORT_MERGED', 'APPEAL_OPENED', 'AUTO_BANNED', 'ADMIN_BANNED', 'MOD_BANNED'].includes(ev.type || ''));
      if (hasExt && !hasCommEv) return true;
    }
    return false;
  }

  function getCaseByAnyIdMap() {
    const m = new Map();
    for (const c of (state.index.cases || [])) {
      for (const oneId of getCaseTelegramIds(c)) m.set(String(oneId), c);
    }
    return m;
  }

  function getUnbanRecordForId(tgId, caseByIdMap = null) {
    const clean = String(tgId || '').replace(/\D/g, '');
    if (!clean) return null;
    const optV = loadOptimisticVerdicts()[clean];
    if (optV && optV.status === 'UNBANNED') {
      return {
        telegramId: clean,
        at: optV.updatedAt,
        actor: optV.lastVerdict?.actor || 'admin',
        reason: optV.lastVerdict?.note || 'Разбанен администратором',
      };
    }
    const linked = caseByIdMap ? caseByIdMap.get(clean) : findExistingCaseById(clean);
    if (linked && linked.status === 'UNBANNED') {
      return {
        telegramId: clean,
        at: linked.lastVerdict?.at || linked.updatedAt,
        actor: linked.lastVerdict?.actor || 'admin',
        reason: linked.lastVerdict?.note || 'Разбанен',
      };
    }
    const bulkRec = state.unbans?.entries?.[clean] || null;
    if (bulkRec) {
      if (linked && (linked.status === 'BANNED' || linked.status === 'APPEALED')) {
        const bMs = Date.parse(linked.updatedAt || '') || 0;
        const uMs = Date.parse(bulkRec.at || '') || 0;
        if (bMs > uMs + 5000) return null;
      }
      return bulkRec;
    }
    return null;
  }

  function sortRecordsInsideSource(recs, sortMode) {
    const arr = recs.slice();
    if (sortMode === 'weak_first') {
      arr.sort((a, b) => {
        if (a.weakReason !== b.weakReason) return a.weakReason ? -1 : 1;
        return Number(a.id) - Number(b.id);
      });
    } else if (sortMode === 'reason_asc') {
      arr.sort((a, b) => {
        const cmp = String(a.srcReason || '').localeCompare(String(b.srcReason || ''), 'ru', { sensitivity: 'base' });
        return cmp !== 0 ? cmp : (Number(a.id) - Number(b.id));
      });
    } else if (sortMode === 'id_asc') {
      arr.sort((a, b) => Number(a.id) - Number(b.id));
    }
    return arr;
  }

  function sortReasonGroupsInsideSource(groups, sortMode) {
    const arr = groups.slice();
    if (sortMode === 'weak_first') {
      arr.sort((a, b) => {
        if (a.weak !== b.weak) return a.weak ? -1 : 1;
        if (b.activeIds.length !== a.activeIds.length) return b.activeIds.length - a.activeIds.length;
        return b.records.length - a.records.length;
      });
    } else if (sortMode === 'reason_asc') {
      arr.sort((a, b) => String(a.label || '').localeCompare(String(b.label || ''), 'ru', { sensitivity: 'base' }));
    } else if (sortMode === 'id_asc') {
      arr.sort((a, b) => Number(a.records[0]?.id || 0) - Number(b.records[0]?.id || 0));
    } else {
      arr.sort((a, b) => {
        if (b.activeIds.length !== a.activeIds.length) return b.activeIds.length - a.activeIds.length;
        return b.records.length - a.records.length;
      });
    }
    return arr;
  }

  function renderExternalDirectoryPage() {
    const container = $('externalAccordionsList');
    if (!container) return;
    const syncedAt = state.index?.stats?.bedolagaSyncedAt;

    const syncAllDirBtn = $('syncAllExternalDirBtn');
    if (syncAllDirBtn) {
      syncAllDirBtn.classList.toggle('hidden', !canSyncExternalSources());
    }

    const runtimeById = new Map((state.externalSources || []).map((s) => [String(s.id || '').toLowerCase(), s]));
    const cfgSources = Array.isArray(state.config?.externalSources)
      ? state.config.externalSources.filter((s) => s.enabled !== false).map((s) => {
          const rt = runtimeById.get(String(s.id || '').toLowerCase());
          return { ...s, ...(rt || {}), name: s.name || rt?.name || s.id, url: s.url || rt?.url || '', enabled: s.enabled !== false };
        })
      : (state.externalSources || []).filter((s) => s.enabled !== false);
    const sourcesList = cfgSources;

    const caseById = getCaseByAnyIdMap();
    const wlSet = new Set();
    for (const it of (Array.isArray(state.config?.systemWhitelist) ? state.config.systemWhitelist : [])) {
      const clean = String(typeof it === 'object' ? it?.id : it || '').replace(/\D/g, '');
      if (/^\d{4,15}$/.test(clean)) wlSet.add(clean);
    }
    const q = state.bedolagaQuery.trim().toLowerCase();

    const allRecords = state.externalIds.map((id) => {
      const cleanId = String(id);
      const info = state.externalMap.get(id) || { reason: '', sources: [] };
      const inWhitelist = wlSet.has(cleanId);
      const unbanRec = getUnbanRecordForId(id, caseById);
      const unbanned = Boolean(unbanRec);
      const reason = String(info.reason || '').trim();
      const weakReason = isWeakExternalReason(reason);
      const srcs = Array.isArray(info.sources) ? info.sources : [];
      const trustTier = String(info.trustTier || '').toLowerCase() === 'verified' ? 'verified' : 'unverified';
      const sourceCount = Math.max(1, Number(info.sourceCount || srcs.length || 1));
      const consensus = Boolean(info.consensus || sourceCount >= 2);
      const rawEntry = state.unbans?.entries?.[cleanId];
      const unbanScope = unbanRec
        ? (unbanRec.scope || rawEntry?.scope || (/без доказательств|доказательств нет|ссылка не выдает доказательств|необоснован/i.test(String(unbanRec.reason || rawEntry?.reason || '')) ? 'verified_only' : 'all'))
        : null;
      const unbannedFull = Boolean(unbanRec && unbanScope !== 'verified_only');
      const unbannedVerifiedOnly = Boolean(unbanRec && unbanScope === 'verified_only');
      const isActiveInFeeds = !inWhitelist && !unbannedFull && !(trustTier === 'verified' && unbannedVerifiedOnly);
      return { id: cleanId, info, reason, weakReason, inWhitelist, unbanned, unbannedFull, unbannedVerifiedOnly, isActiveInFeeds, unbanRec, unbanScope, trustTier, sourceCount, consensus, srcs };
    });

    const totalAll = allRecords.length;
    const totalUnbanned = allRecords.filter((r) => r.unbanned).length;
    const totalFullUnbanned = allRecords.filter((r) => r.unbannedFull).length;
    const totalVerOnly = allRecords.filter((r) => r.unbannedVerifiedOnly).length;
    const totalActive = allRecords.filter((r) => r.isActiveInFeeds).length;
    const totalNoReason = allRecords.filter((r) => r.isActiveInFeeds && r.weakReason).length;

    $('bedolagaSourceBadge').textContent = totalVerOnly > 0
      ? `Баз: ${sourcesList.length} · Активных (Max): ${totalActive} · В Max (снято из чистых): ${totalVerOnly} · Разбанено: ${totalFullUnbanned}`
      : `Баз: ${sourcesList.length} · Активных: ${totalActive} · Разбанено: ${totalFullUnbanned}`;
    $('bedolagaSyncInfo').textContent = syncedAt
      ? `Синхронизация: ${formatDate(syncedAt)} · Всего записей: ${totalAll}`
      : `Подгружено записей: ${totalAll}`;

    if ($('extCntAll')) $('extCntAll').textContent = String(totalAll);
    if ($('extCntActive')) $('extCntActive').textContent = String(totalActive);
    if ($('extCntNoReason')) $('extCntNoReason').textContent = String(totalNoReason);
    if ($('extCntUnbanned')) $('extCntUnbanned').textContent = String(totalUnbanned);

    document.querySelectorAll('[data-ext-filter]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-ext-filter') === state.extFilterMode);
    });
    document.querySelectorAll('[data-ext-view]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-ext-view') === state.extViewMode);
    });
    if ($('extSortSelect')) $('extSortSelect').value = state.extSortMode || 'default';
    $('extReasonOptionsRow')?.classList.toggle('hidden', state.extViewMode !== 'reasons');
    if ($('extNormalizeReasonsCb')) $('extNormalizeReasonsCb').checked = Boolean(state.extNormalizeReasons);

    const filteredRecords = allRecords.filter((rec) => {
      if (state.extFilterMode === 'active' && !rec.isActiveInFeeds) return false;
      if (state.extFilterMode === 'no_reason' && (!rec.isActiveInFeeds || !rec.weakReason)) return false;
      if (state.extFilterMode === 'unbanned' && !rec.unbanned) return false;
      if (q) {
        const srcNames = rec.srcs.map((s) => `${s.name} ${s.id}`).join(' ');
        const hay = `${rec.id} ${rec.reason} ${srcNames}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const activeFilteredIds = filteredRecords.filter((r) => !r.unbannedFull && !r.inWhitelist).map((r) => r.id);

    for (const selId of Array.from(state.selectedBulkExtIds)) {
      const recObj = allRecords.find((x) => x.id === selId);
      if (recObj ? (recObj.unbannedFull || recObj.inWhitelist) : Boolean(getUnbanRecordForId(selId, caseById))) {
        state.selectedBulkExtIds.delete(selId);
      }
    }

    const bulkBar = $('extBulkBar');
    if (bulkBar) {
      bulkBar.classList.toggle('hidden', !state.canBulkUnban);
      if (state.canBulkUnban) {
        const selCnt = state.selectedBulkExtIds.size;
        $('extBulkCountBadge').textContent = `Выбрано: ${selCnt}`;
        $('extBulkSelectFilteredBtn').innerHTML = `${UI_ICONS.check}<span>Выбрать отфильтрованные (${activeFilteredIds.length})</span>`;
        $('extBulkSelectFilteredBtn').disabled = activeFilteredIds.length === 0;
        $('extBulkClearBtn').disabled = selCnt === 0;
        $('extBulkUnbanBtn').disabled = selCnt === 0;
        $('extBulkUnbanBtn').innerHTML = `${UI_ICONS.unlock}<span>Массово разбанить${selCnt ? ` (${selCnt})` : ''}</span>`;
      }
    }

    if (!filteredRecords.length && (!sourcesList.length || q || state.extFilterMode !== 'all')) {
      if ($('extReasonGroupsMeta')) $('extReasonGroupsMeta').textContent = 'Групп: 0';
      container.innerHTML = `<div class="empty-card">${totalAll ? 'По выбранному фильтру или запросу совпадений нет.' : 'Внешние базы пока не загружены.'}</div>`;
      return;
    }

    const renderBedCardHtml = (rec, srcBadgeText, reasonText) => {
      const canSelect = Boolean(state.canBulkUnban && !rec.unbannedFull && !rec.inWhitelist);
      const isSel = canSelect && state.selectedBulkExtIds.has(rec.id);
      return `
        <div class="bed-card${isSel ? ' bulk-selected' : ''}" data-bed-id="${escapeHtml(rec.id)}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <div style="display:flex;align-items:center;gap:7px;min-width:0;">
              ${canSelect ? `<label class="bulk-cb-wrap" title="Выбрать для массового разбана" data-stop-bed="1"><input class="bulk-cb" type="checkbox" data-ext-bulk-cb="${escapeHtml(rec.id)}" ${isSel ? 'checked' : ''} /></label>` : ''}
              <span class="bed-id">${escapeHtml(rec.id)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;justify-content:flex-end;">
              ${rec.weakReason && rec.isActiveInFeeds ? '<span class="badge badge-amber" title="Слабое или пустое обоснование">Без обосн.</span>' : ''}
              ${rec.unbanned ? `<span class="badge ${(() => { const ur = rec.unbanRec || state.unbans?.entries?.[String(rec.id)]; return ur?.unbanReasonType === 'acquitted' ? 'badge-acquitted' : (rec.unbanScope === 'verified_only' ? 'badge-amber' : 'badge-pardoned'); })()}">${(() => { const ur = rec.unbanRec || state.unbans?.entries?.[String(rec.id)]; return rec.unbanScope === 'verified_only' ? 'Снят (в Max)' : (ur?.unbanReasonType === 'acquitted' ? '✓ Оправдан' : '📜 Помилован'); })()}</span>` : `<span class="badge ${rec.trustTier === 'verified' ? 'badge-tier-verified' : 'badge-tier-unverified'}">${rec.trustTier === 'verified' ? '🟢 ' : '🟠 '}${escapeHtml(srcBadgeText)}</span>`}
              ${!rec.unbannedFull && (rec.srcs?.length || 0) >= 2 ? `<span class="badge badge-consensus">🔥 ×${rec.srcs.length}</span>` : ''}
            </div>
          </div>
          <div class="muted" style="font-size:12px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;" title="${escapeHtml(reasonText)}">${linkifySafeHtml(reasonText || 'Причина не указана')}</div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:auto;padding-top:4px;">
            <span style="font-size:12px;color:var(--accent);font-weight:700;">Открыть карточку →</span>
            ${state.canDirectUnban && !rec.unbannedFull && !rec.inWhitelist ? `<button class="btn btn-success btn-xs" data-quick-ext-unban="${escapeHtml(rec.id)}" type="button">${UI_ICONS.unlock}<span>Снять бан</span></button>` : ''}
          </div>
        </div>
      `;
    };

    // Always organize top-level sections by each external database (`sourcesList`)!
    const showEmptySources = !q && state.extFilterMode === 'all';
    const groupedBySource = sourcesList.map((src) => {
      const srcRecs = filteredRecords
        .filter((rec) => rec.srcs.some((s) => s.id === src.id))
        .map((rec) => {
          const srcRec = rec.srcs.find((s) => s.id === src.id);
          const srcReason = String(srcRec?.reason || rec.reason || '').trim();
          return {
            ...rec,
            srcReason,
            weakReason: isWeakExternalReason(srcReason),
          };
        });
      return { src, recs: srcRecs };
    }).filter((g) => g.recs.length > 0 || showEmptySources);

    if (!groupedBySource.length) {
      if ($('extReasonGroupsMeta')) $('extReasonGroupsMeta').textContent = 'Групп: 0';
      container.innerHTML = '<div class="empty-card">В подключённых базах совпадений по фильтру нет.</div>';
      return;
    }

    let totalReasonGroupsCount = 0;
    const allReasonGroupRefs = []; // [{ compositeKey, activeIds, label, srcName }]
    const sourceActiveIdsMap = new Map();

    const sourcesHtml = groupedBySource.map(({ src, recs }) => {
      const isSourceOpen = state.openExternalAccordions.has(src.id);
      const syncLabel = src.syncedAt ? `Обновлено: ${formatDate(src.syncedAt)}` : 'Актуально';
      const activeIdsInSrc = recs.filter((r) => r.isActiveInFeeds).map((r) => r.id);
      const selectableIdsInSrc = recs.filter((r) => !r.unbannedFull && !r.inWhitelist).map((r) => r.id);
      sourceActiveIdsMap.set(src.id, selectableIdsInSrc);
      const fullUnbannedInSrc = recs.filter((r) => r.unbannedFull).length;
      const verOnlyInSrc = recs.filter((r) => r.unbannedVerifiedOnly).length;
      const allSrcSelected = selectableIdsInSrc.length > 0 && selectableIdsInSrc.every((id) => state.selectedBulkExtIds.has(id));

      let innerBodyHtml = '';

      if (state.extViewMode === 'reasons') {
        // Group strictly INSIDE this specific database (`src`)!
        const groupsMap = new Map();
        for (const rec of recs) {
          const norm = normalizeReasonForGroup(rec.srcReason, state.extNormalizeReasons);
          const compositeKey = `${src.id}::${norm.key}`;
          if (!groupsMap.has(compositeKey)) {
            groupsMap.set(compositeKey, {
              compositeKey,
              rawKey: norm.key,
              label: norm.label,
              weak: rec.weakReason,
              records: [],
              activeIds: [],
            });
          }
          const g = groupsMap.get(compositeKey);
          g.records.push(rec);
          if (rec.isActiveInFeeds) g.activeIds.push(rec.id);
        }

        const sortedGroups = sortReasonGroupsInsideSource(Array.from(groupsMap.values()), state.extSortMode);
        totalReasonGroupsCount += sortedGroups.length;

        if (isSourceOpen) {
          const renderedGroups = sortedGroups.map((g) => {
            const gIdx = allReasonGroupRefs.length;
            allReasonGroupRefs.push({
              compositeKey: g.compositeKey,
              activeIds: g.activeIds,
              label: g.label,
              srcName: src.name,
            });

            const isGroupOpen = state.openReasonGroups.has(g.compositeKey);
            const sortedGroupRecs = isGroupOpen ? sortRecordsInsideSource(g.records, state.extSortMode === 'default' ? 'id_asc' : state.extSortMode) : [];
            const totalPages = Math.max(1, Math.ceil(g.records.length / BEDOLAGA_PAGE_SIZE));
            let curPage = state.extReasonPages[g.compositeKey] || 1;
            if (curPage > totalPages) curPage = totalPages;
            state.extReasonPages[g.compositeKey] = curPage;
            const start = (curPage - 1) * BEDOLAGA_PAGE_SIZE;
            const slice = isGroupOpen ? sortedGroupRecs.slice(start, start + BEDOLAGA_PAGE_SIZE) : [];
            const unbannedInGroup = g.records.length - g.activeIds.length;
            const allGroupSelected = g.activeIds.length > 0 && g.activeIds.every((id) => state.selectedBulkExtIds.has(id));

            const groupCardsHtml = isGroupOpen ? `
              <div class="ext-acc-body">
                <div class="bedolaga-grid">
                  ${slice.map((rec) => renderBedCardHtml(rec, src.id, rec.srcReason || `Бан из ${src.name}`)).join('')}
                </div>
                ${totalPages > 1 ? `
                  <div class="pagination">
                    <button class="btn btn-secondary btn-sm" data-rg-prev="${gIdx}" ${curPage <= 1 ? 'disabled' : ''} type="button">← Назад</button>
                    <span class="muted">Стр. ${curPage} из ${totalPages} (${g.records.length})</span>
                    <button class="btn btn-secondary btn-sm" data-rg-next="${gIdx}" ${curPage >= totalPages ? 'disabled' : ''} type="button">Вперёд →</button>
                  </div>
                ` : ''}
              </div>
            ` : '';

            return `
              <div class="ext-accordion ${isGroupOpen ? 'open' : ''}">
                <div class="reason-group-head-row">
                  <button class="reason-group-toggle" data-toggle-rg="${gIdx}" type="button">
                    <div style="min-width:0;">
                      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px;">
                        <span class="badge ${g.activeIds.length > 0 ? 'badge-blue' : 'badge-green'}">Активных: ${g.activeIds.length}</span>
                        ${unbannedInGroup > 0 ? `<span class="badge badge-green">Разбанено: ${unbannedInGroup}</span>` : ''}
                        ${g.weak ? '<span class="badge badge-amber">Без обоснования</span>' : ''}
                      </div>
                      <div class="reason-group-title">${escapeHtml(g.label)}</div>
                    </div>
                    <span class="ext-acc-arrow">${isGroupOpen ? '▴' : '▾'}</span>
                  </button>
                  ${state.canBulkUnban && g.activeIds.length > 0 ? `
                    <div class="reason-group-actions">
                      <button class="btn btn-secondary btn-xs" data-select-rg="${gIdx}" type="button">${UI_ICONS.check}<span>${allGroupSelected ? 'Снять группу' : 'Выбрать группу'}</span></button>
                      <button class="btn btn-success btn-xs" data-unban-rg="${gIdx}" type="button">${UI_ICONS.unlock}<span>Разбанить группу (${g.activeIds.length})</span></button>
                    </div>
                  ` : ''}
                </div>
                ${groupCardsHtml}
              </div>
            `;
          }).join('');

          innerBodyHtml = `<div class="ext-nested-reasons">${renderedGroups}</div>`;
        }
      } else if (isSourceOpen) {
        // Flat paginated list sorted strictly inside this specific database (`src`)!
        const sortedRecs = sortRecordsInsideSource(recs, state.extSortMode);
        const totalPages = Math.max(1, Math.ceil(sortedRecs.length / BEDOLAGA_PAGE_SIZE));
        let curPage = state.externalPagesBySource[src.id] || 1;
        if (curPage > totalPages) curPage = totalPages;
        state.externalPagesBySource[src.id] = curPage;
        const start = (curPage - 1) * BEDOLAGA_PAGE_SIZE;
        const slice = sortedRecs.slice(start, start + BEDOLAGA_PAGE_SIZE);

        innerBodyHtml = slice.length
          ? `<div class="bedolaga-grid">
              ${slice.map((rec) => renderBedCardHtml(rec, src.id, rec.srcReason || `Бан из ${src.name}`)).join('')}
            </div>
            ${totalPages > 1 ? `
              <div class="pagination">
                <button class="btn btn-secondary btn-sm" data-acc-prev="${escapeHtml(src.id)}" ${curPage <= 1 ? 'disabled' : ''} type="button">← Назад</button>
                <span class="muted">Стр. ${curPage} из ${totalPages} (${sortedRecs.length})</span>
                <button class="btn btn-secondary btn-sm" data-acc-next="${escapeHtml(src.id)}" ${curPage >= totalPages ? 'disabled' : ''} type="button">Вперёд →</button>
              </div>
            ` : ''}`
          : '<div class="muted">В этой базе совпадений нет.</div>';
      }

      const groupCountPill = state.extViewMode === 'reasons'
        ? (() => {
            const gKeys = new Set(recs.map((r) => normalizeReasonForGroup(r.srcReason, state.extNormalizeReasons).key));
            return `<span class="badge badge-gray">Обоснований: ${gKeys.size}</span>`;
          })()
        : '';

      return `
        <div class="ext-accordion ${isSourceOpen ? 'open' : ''}">
          <div class="ext-acc-head-wrap">
            <button class="ext-acc-head" data-toggle-acc="${escapeHtml(src.id)}" type="button">
              <div class="ext-acc-left">
                <div class="ext-acc-title-row">
                  <span class="ext-acc-title">${escapeHtml(src.name)}</span>
                  <span class="badge ${String(src.trustTier || '').toLowerCase() === 'verified' ? 'badge-blue' : 'badge-tier-unverified'}">${String(src.trustTier || '').toLowerCase() === 'verified' ? `Активных: ${activeIdsInSrc.length}` : `Активных (Max): ${activeIdsInSrc.length}`}</span>
                  ${verOnlyInSrc > 0 ? `<span class="badge badge-amber" title="Сняты только из чистых фидов (остаются в Max)">Снято из чистых: ${verOnlyInSrc}</span>` : ''}
                  ${fullUnbannedInSrc > 0 ? `<span class="badge badge-green">Разбанено: ${fullUnbannedInSrc}</span>` : ''}
                  ${groupCountPill}
                  ${getSourceHealthBadgeHtml(src)}
                  ${getSourceQuarantineHtml(src, src)}
                  ${src.status === 'error' ? '<span class="badge badge-amber">Кэш (ошибка сети)</span>' : ''}
                </div>
                <span class="ext-acc-meta">${escapeHtml(syncLabel)} · Всего в выборке: ${recs.length}</span>
              </div>
              <div class="ext-acc-right">
                <span class="ext-acc-chevron">${isSourceOpen ? '▴' : '▾'}</span>
              </div>
            </button>
            ${(canSyncExternalSources() || (state.canBulkUnban && selectableIdsInSrc.length > 0)) ? `
              <div class="ext-src-actions">
                ${(src.status === 'quarantined' && canSyncExternalSources()) ? `
                  <button class="btn btn-danger btn-xs" data-approve-quarantine="${escapeHtml(src.id)}" type="button" title="Принять новое содержимое базы, сняв авто-карантин">Одобрить обновление</button>
                ` : ''}
                ${canSyncExternalSources() ? `
                  <button class="btn btn-secondary btn-xs" data-sync-ext-src="${escapeHtml(src.id)}" type="button" title="Синхронизировать эту внешнюю базу сейчас" ${state.syncingSources.has(src.id) ? 'disabled' : ''}>${UI_ICONS.sync}<span>${state.syncingSources.has(src.id) ? 'Синхр...' : 'Синхронизировать'}</span></button>
                ` : ''}
                ${state.canBulkUnban && selectableIdsInSrc.length > 0 ? `
                  <button class="btn btn-secondary btn-xs" data-select-src="${escapeHtml(src.id)}" type="button">${UI_ICONS.check}<span>${allSrcSelected ? 'Снять базу' : `Выбрать базу (${selectableIdsInSrc.length})`}</span></button>
                ` : ''}
              </div>
            ` : ''}
          </div>
          ${isSourceOpen ? `<div class="ext-acc-body">${innerBodyHtml}</div>` : ''}
        </div>
      `;
    }).join('');

    if ($('extReasonGroupsMeta')) {
      $('extReasonGroupsMeta').textContent = `Баз: ${groupedBySource.length} · Групп обоснований: ${totalReasonGroupsCount} · Записей: ${filteredRecords.length}`;
    }

    container.innerHTML = sourcesHtml;

    // Bind Top-Level Database Accordions & Per-Database Selection
    container.querySelectorAll('[data-toggle-acc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.getAttribute('data-toggle-acc');
        if (state.openExternalAccordions.has(sid)) state.openExternalAccordions.delete(sid);
        else state.openExternalAccordions.add(sid);
        renderExternalDirectoryPage();
      });
    });
    container.querySelectorAll('[data-approve-quarantine]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const sid = btn.getAttribute('data-approve-quarantine');
        if (!sid) return;
        await triggerExternalSourcesSync(sid, btn, { bypassQuarantine: true });
      });
    });
    container.querySelectorAll('[data-sync-ext-src]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const sid = btn.getAttribute('data-sync-ext-src');
        if (!sid) return;
        await triggerExternalSourcesSync(sid, btn);
      });
    });
    container.querySelectorAll('[data-select-src]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const sid = btn.getAttribute('data-select-src');
        const ids = sourceActiveIdsMap.get(sid) || [];
        if (!ids.length) return;
        const allSel = ids.every((id) => state.selectedBulkExtIds.has(id));
        if (allSel) ids.forEach((id) => state.selectedBulkExtIds.delete(id));
        else ids.forEach((id) => state.selectedBulkExtIds.add(id));
        renderExternalDirectoryPage();
      });
    });
    container.querySelectorAll('[data-acc-prev]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.getAttribute('data-acc-prev');
        state.externalPagesBySource[sid] = Math.max(1, (state.externalPagesBySource[sid] || 1) - 1);
        renderExternalDirectoryPage();
      });
    });
    container.querySelectorAll('[data-acc-next]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.getAttribute('data-acc-next');
        state.externalPagesBySource[sid] = (state.externalPagesBySource[sid] || 1) + 1;
        renderExternalDirectoryPage();
      });
    });

    // Bind Per-Database Reason Groups
    container.querySelectorAll('[data-toggle-rg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = allReasonGroupRefs[Number(btn.getAttribute('data-toggle-rg'))];
        if (!g) return;
        if (state.openReasonGroups.has(g.compositeKey)) state.openReasonGroups.delete(g.compositeKey);
        else state.openReasonGroups.add(g.compositeKey);
        renderExternalDirectoryPage();
      });
    });
    container.querySelectorAll('[data-select-rg]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const g = allReasonGroupRefs[Number(btn.getAttribute('data-select-rg'))];
        if (!g) return;
        const allSel = g.activeIds.every((id) => state.selectedBulkExtIds.has(id));
        if (allSel) g.activeIds.forEach((id) => state.selectedBulkExtIds.delete(id));
        else g.activeIds.forEach((id) => state.selectedBulkExtIds.add(id));
        renderExternalDirectoryPage();
      });
    });
    container.querySelectorAll('[data-unban-rg]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const g = allReasonGroupRefs[Number(btn.getAttribute('data-unban-rg'))];
        if (!g || !g.activeIds.length) return;
        openBulkUnbanModal(g.activeIds, `Массовый разбан [${g.srcName}]: «${g.label.slice(0, 80)}»`, 'external');
      });
    });
    container.querySelectorAll('[data-rg-prev]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = allReasonGroupRefs[Number(btn.getAttribute('data-rg-prev'))];
        if (!g) return;
        state.extReasonPages[g.compositeKey] = Math.max(1, (state.extReasonPages[g.compositeKey] || 1) - 1);
        renderExternalDirectoryPage();
      });
    });
    container.querySelectorAll('[data-rg-next]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = allReasonGroupRefs[Number(btn.getAttribute('data-rg-next'))];
        if (!g) return;
        state.extReasonPages[g.compositeKey] = (state.extReasonPages[g.compositeKey] || 1) + 1;
        renderExternalDirectoryPage();
      });
    });

    // Shared Card Controls
    container.querySelectorAll('[data-stop-bed]').forEach((el) => {
      el.addEventListener('click', (e) => e.stopPropagation());
    });
    container.querySelectorAll('[data-ext-bulk-cb]').forEach((cb) => {
      cb.addEventListener('change', (e) => {
        e.stopPropagation();
        const id = cb.getAttribute('data-ext-bulk-cb');
        if (cb.checked) state.selectedBulkExtIds.add(id);
        else state.selectedBulkExtIds.delete(id);
        renderExternalDirectoryPage();
      });
    });
    container.querySelectorAll('[data-quick-ext-unban]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (btn.dataset.armed !== '1') {
          btn.dataset.armed = '1';
          btn.textContent = 'Подтвердить?';
          setTimeout(() => {
            if (btn.isConnected && btn.dataset.armed === '1' && !btn.disabled) {
              delete btn.dataset.armed;
              btn.innerHTML = `${UI_ICONS.unlock}<span>Снять бан</span>`;
            }
          }, 3500);
          return;
        }
        delete btn.dataset.armed;
        const id = btn.getAttribute('data-quick-ext-unban');
        await executeDirectAdminUnban({
          tgId: id,
          fullCase: caseById.get(String(id)) || null,
          extInfo: state.externalMap.get(String(id)) || null,
          note: '',
          fromDirectory: true,
          triggerBtn: btn,
        });
      });
    });
    container.querySelectorAll('[data-bed-id]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-stop-bed]') || e.target.closest('[data-stop-open]') || e.target.closest('[data-quick-ext-unban]')) return;
        const id = el.getAttribute('data-bed-id');
        navigateTo(caseById.has(String(id)) ? `/case/${id}` : `/bedolaga/${id}`);
      });
    });
  }

  // ---------------------------------------------------------------------------
  // VIEW 4: Submit Complaint / Appeal (Auto-Merges Duplicate IDs into Same Folder & Branch!)
  // ---------------------------------------------------------------------------
  function findExistingCaseById(tgIdOrList) {
    const arr = Array.isArray(tgIdOrList) ? tgIdOrList : String(tgIdOrList || '').split(/[\s,;]+/);
    const rawKeys = new Set(arr.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean));
    const wanted = new Set(parseTelegramIdsInput(tgIdOrList));
    if (!wanted.size && !rawKeys.size) return null;
    return (state.index.cases || []).find((c) => {
      if (rawKeys.has(String(c.telegramId || '').toLowerCase())) return true;
      return getCaseTelegramIds(c).some((id) => wanted.has(id));
    }) || null;
  }

  function findExistingCaseByIdentity({ telegramIds = [], emails = [], usernames = [] } = {}) {
    const byId = findExistingCaseById(telegramIds);
    if (byId) return byId;
    const wantEmails = new Set((emails || []).map((e) => String(e || '').trim().toLowerCase()).filter(Boolean));
    if (wantEmails.size) {
      const byEm = (state.index.cases || []).find((c) => Array.isArray(c.emails) && c.emails.some((e) => wantEmails.has(String(e).trim().toLowerCase())));
      if (byEm) return byEm;
    }
    const wantUsers = new Set((usernames || []).map((u) => sanitizeUsername(u).toLowerCase()).filter(Boolean));
    if (wantUsers.size && !telegramIds.length && !wantEmails.size) {
      const byUn = (state.index.cases || []).find((c) => Array.isArray(c.usernames) && c.usernames.some((u) => wantUsers.has(sanitizeUsername(u).toLowerCase())));
      if (byUn) return byUn;
    }
    return null;
  }

  function updateTargetFolderPreview() {
    const type = $('formType').value;
    const tgIds = parseTelegramIdsInput($('formTgId').value);
    const users = parseUsernamesInput($('formUsername').value);
    const emails = parseEmailsInput($('formEmail')?.value || '');
    const tgId = tgIds[0] || computeSyntheticCaseKey({ emails, usernames: users });
    const user = users[0] || '';
    const existing = type === 'report' ? findExistingCaseByIdentity({ telegramIds: tgIds, emails, usernames: users }) : null;
    const banner = $('existingCaseBanner');

    if (existing && existing.evidenceFolder) {
      $('targetFolderPreview').textContent = `${existing.evidenceFolder}/`;
      const reps = getCaseReporters(existing);
      if (banner) {
        banner.classList.remove('hidden');
        banner.innerHTML = existing.activeIssue?.type === 'report'
          ? `🔗 <strong>По Telegram ID <code>${escapeHtml(tgId)}</code> уже открыта жалоба (Issue #${existing.activeIssue.number}, заявителей: ${reps.length}).</strong> Дубль не создастся — ваши доказательства загрузятся в ту же папку <code>${escapeHtml(existing.evidenceFolder)}/</code> и ветку, а вы добавитесь в список пожаловавшихся!`
          : `📁 <strong>По Telegram ID <code>${escapeHtml(tgId)}</code> уже есть папка доказательств <code>${escapeHtml(existing.evidenceFolder)}/</code>.</strong> Новые файлы будут сохранены строго в неё же.`;
      }
      if ($('submitTopicBtn')) {
        $('submitTopicBtn').textContent = existing.activeIssue?.type === 'report'
          ? 'Присоединиться к жалобе и добавить пруфы'
          : 'Отправить жалобу';
      }
      return;
    }

    banner?.classList.add('hidden');
    if ($('submitTopicBtn')) $('submitTopicBtn').textContent = type === 'appeal' ? 'Подать апелляцию' : 'Отправить жалобу';
    const cat = type === 'appeal' ? 'appeals' : $('formCategory').value;
    $('targetFolderPreview').textContent = `evidence/${cat}/${user && !isSyntheticCaseKey(tgId) ? `${tgId || '<ID_или_Email>'}_${user}` : (tgId || '<ID_или_Email>')}/`;
  }

  function setupCreatePage(mode, prefillId = '', prefillUser = '') {
    syncAuthGateAndGuards();
    const isAppeal = mode === 'appeal';
    $('formType').value = isAppeal ? 'appeal' : 'report';
    $('modeReportBtn').classList.toggle('active', !isAppeal);
    $('modeAppealBtn').classList.toggle('active', isAppeal);
    $('createTitle').textContent = isAppeal ? 'Подать апелляцию на разбан' : 'Подать жалобу на нарушителя';
    $('reasonLabel').innerHTML = isAppeal ? 'Объяснение и контрдоказательства <b class="req-star">*</b>' : 'Подробное описание нарушения <b class="req-star">*</b>';
    $('categoryFieldWrap').classList.toggle('hidden', isAppeal);
    $('emailFieldWrap')?.classList.toggle('span-full', isAppeal);
    if (prefillId) $('formTgId').value = prefillId;
    if (prefillUser) $('formUsername').value = `@${prefillUser.replace(/^@+/, '')}`;
    $('createFormNotice').classList.add('hidden');
    updateTargetFolderPreview();
  }

  function addFilesToQueue(fileList) {
    for (const file of Array.from(fileList || [])) {
      if (file.size > 10 * 1024 * 1024) { showToast(`Файл ${file.name} больше 10 МБ`); continue; }
      state.attachedFiles.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
      });
    }
    renderAttachedFiles();
  }

  function renderAttachedFiles() {
    const list = $('attachedFilesList');
    if (!state.attachedFiles.length) { list.innerHTML = ''; return; }
    list.innerHTML = state.attachedFiles.map((item) => `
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
    `).join('');
    list.querySelectorAll('[data-remove-file]').forEach((b) => {
      b.addEventListener('click', () => { state.attachedFiles = state.attachedFiles.filter((f) => f.id !== b.getAttribute('data-remove-file')); renderAttachedFiles(); });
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

  async function uploadFileListToFolder(fileItems, targetFolder, category, tgId, username) {
    if (!fileItems.length) return { urls: [], repoPaths: [] };
    if (!state.token) throw new Error('Войдите через GitHub для загрузки файлов.');

    const folderRel = targetFolder || buildFolderPath(category, tgId, username);
    const workerUrl = (state.config?.oauthWorkerUrl || '').replace(/\/$/, '');
    const uploadedUrls = [];
    const repoPaths = [];

    for (let i = 0; i < fileItems.length; i += 1) {
      const { file } = fileItems[i];
      const base64 = await fileToBase64(file);
      const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
      const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 72) || `proof_${i + 1}.png`;
      const targetPath = `${folderRel}/${stamp}_${i + 1}_${safeName}`;

      if (state.vpsMode) {
        const vpsUp = await vpsApi('/api/vps/upload-evidence', {
          method: 'POST',
          body: JSON.stringify({ telegramId: tgId, username, category, targetFolder: folderRel, fileName: safeName, contentBase64: base64 }),
        });
        if (vpsUp.rawUrl) {
          uploadedUrls.push(vpsUp.rawUrl);
          if (vpsUp.path) repoPaths.push(vpsUp.path);
          continue;
        }
      }

      if (state.authMode === 'telegram') {
        const tgUp = await tgBackendApi('/api/upload-evidence', {
          method: 'POST',
          body: JSON.stringify({ telegramId: tgId, username, category, targetFolder: folderRel, fileName: safeName, contentBase64: base64 }),
        });
        if (tgUp.rawUrl) {
          uploadedUrls.push(tgUp.rawUrl);
          if (tgUp.path) repoPaths.push(tgUp.path);
          continue;
        }
      }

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
            body: JSON.stringify({ telegramId: tgId, username, category, targetFolder: folderRel, fileName: safeName, contentBase64: base64 }),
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
      showToast('Подавать жалобы и апелляции могут только авторизованные пользователи');
      return;
    }

    const type = $('formType').value;
    const telegramIds = parseTelegramIdsInput($('formTgId').value);
    const usernames = parseUsernamesInput($('formUsername').value);
    const username = usernames[0] || '';
    const emails = parseEmailsInput($('formEmail')?.value || '');
    const syntheticKey = !telegramIds.length ? computeSyntheticCaseKey({ emails, usernames }) : '';
    const tgId = telegramIds[0] || syntheticKey;
    const category = type === 'appeal' ? 'appeals' : $('formCategory').value;
    const reason = $('formReason').value.trim();
    const extraLinks = $('formEvidenceLinks').value.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^https?:\/\//i.test(l));

    const notice = $('createFormNotice');
    if (!telegramIds.length && !(emails.length || (type === 'report' && usernames.length))) {
      notice.textContent = 'Укажите корректный числовой Telegram ID (5–15 цифр) или Email нарушителя (можно также @username для жалобы).';
      notice.className = 'alert alert-err';
      return;
    }
    if (!state.attachedFiles.length && !extraLinks.length) {
      notice.textContent = 'Прикрепите хотя бы один файл доказательства (скриншот/лог) или укажите ссылку.';
      notice.className = 'alert alert-err';
      return;
    }

    const existingCase = type === 'report' ? findExistingCaseByIdentity({ telegramIds, emails, usernames }) : null;
    const primaryTargetId = existingCase ? String(existingCase.telegramId) : tgId;
    const folderRel = existingCase?.evidenceFolder || buildFolderPath(category, primaryTargetId, username);
    const mergeIntoIssueNum = (existingCase && (existingCase.activeIssue?.type === 'report' ? existingCase.activeIssue.number : (existingCase.status === 'BANNED' ? existingCase.latestIssueNumber : null))) || null;

    const btn = $('submitTopicBtn');
    btn.disabled = true;

    try {
      let uploaded = { urls: [], repoPaths: [] };
      if (state.attachedFiles.length) {
        btn.textContent = `Загрузка файлов (${state.attachedFiles.length})...`;
        uploaded = await uploadFileListToFolder(state.attachedFiles, folderRel, existingCase?.category || category, tgId, username);
      }

      const allEvidence = Array.from(new Set([...uploaded.urls, ...extraLinks]));

      if (mergeIntoIssueNum) {
        // ZERO DUPLICATE ISSUE: attach complaint + proofs directly to the existing open Issue & same folder!
        btn.textContent = `Объединение с веткой #${mergeIntoIssueNum}...`;
        const commentBody = [
          `### 👥 Дополнительная жалоба от @${state.user.login}`,
          '',
          `- **Папка доказательств:** \`${folderRel}/\``,
          emails.length ? `- **Email:** ${emails.join(', ')}` : '',
          '',
          reason,
          '',
          allEvidence.length ? allEvidence.map((u) => (isImageProof(u) ? `![evidence](${u})` : `- ${u}`)).join('\n') : '',
          '',
          `<!-- DM_PROOF_ADDITION ${JSON.stringify({ actor: state.user.login, note: reason, telegramIds, usernames, emails, isComplaint: true, repoFiles: uploaded.repoPaths, evidence: allEvidence })} -->`,
        ].filter(Boolean).join('\n');

        await submitCommunityComment(mergeIntoIssueNum, commentBody);

        // Optimistically update local case state so reporter count jumps immediately!
        const reps = getCaseReporters(existingCase);
        if (!reps.some((u) => u.toLowerCase() === state.user.login.toLowerCase())) reps.push(state.user.login);
        existingCase.reporters = reps;
        existingCase.reporterCount = reps.length;
        existingCase.evidenceCount = (existingCase.evidenceCount || 0) + allEvidence.length;
        existingCase.telegramIds = parseTelegramIdsInput([...getCaseTelegramIds(existingCase), ...telegramIds]);
        existingCase.usernames = parseUsernamesInput([...(existingCase.usernames || []), ...usernames]);
        recordLiveOverlay(primaryTargetId, {
          evidence: dedupeProofRefs(uploaded.repoPaths.length ? uploaded.repoPaths : allEvidence),
          reporters: [state.user.login],
          telegramIds,
          usernames,
          emails,
          additions: [{ actor: state.user.login, at: new Date().toISOString(), note: reason, telegramIds, usernames, emails }],
        });
        invalidateEtagFor(`/issues/${mergeIntoIssueNum}`);

        state.attachedFiles = []; renderAttachedFiles();
        $('formReason').value = ''; $('formEvidenceLinks').value = ''; if ($('formEmail')) $('formEmail').value = '';
        notifyExtensionDataChanged();
        btn.disabled = false;
        showToast(`Ваша жалоба и пруфы объединены с веткой #${mergeIntoIssueNum} (заявителей: ${reps.length})!`);
        navigateTo(`/case/${primaryTargetId}`);
        return;
      }

      // Create brand-new Issue
      btn.textContent = 'Отправка жалобы...';
      const payload = { type, telegramId: tgId, caseKey: tgId, telegramIds, username, usernames, emails, category, evidenceFolder: folderRel, reason, evidence: allEvidence, repoFiles: uploaded.repoPaths };
      const targetTitleLabel = telegramIds.length
        ? `Telegram ID ${telegramIds[0]}${username ? ` (@${username})` : ''}`
        : (emails.length ? `Email ${emails[0]}${username ? ` (@${username})` : ''}` : `Telegram @${username}`);
      const title = type === 'appeal'
        ? `[APPEAL] Разблокировка ${targetTitleLabel}`
        : `[REPORT] Блокировка ${targetTitleLabel}`;

      const issueBody = [
        `### ${type === 'appeal' ? '🟣 Апелляция на разблокировку' : '🔴 Жалоба на блокировку'}`,
        '',
        telegramIds.length
          ? `- **Telegram ID:** ${telegramIds.map((id) => `\`${id}\``).join(', ')}`
          : `- **Telegram ID:** — (без Telegram, ключ кейса: \`${tgId}\`)`,
        usernames.length ? `- **Username:** ${usernames.map((u) => `@${u}`).join(', ')}` : null,
        emails.length ? `- **Email:** ${emails.join(', ')}` : null,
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

      const created = await submitCommunityIssue({ title, body: issueBody, labels: [type] });

      // Instant optimistic case registration so it appears in 0ms without waiting for judge.yml!
      const nowIso = new Date().toISOString();
      const proofRefs = uploaded.repoPaths.length ? uploaded.repoPaths : allEvidence;
      recordLiveOverlay(tgId, { evidence: proofRefs, reporters: [state.user.login], emails });
      const optCase = {
        telegramId: tgId,
        telegramIds,
        usernames,
        emails,
        status: type === 'appeal' ? 'APPEALED' : 'PENDING',
        inBedolagaUpstream: false,
        category,
        author: state.user.login,
        reporters: [state.user.login],
        reporterCount: 1,
        evidenceFolder: folderRel,
        summary: reason.slice(0, 280),
        evidence: proofRefs,
        evidenceCount: proofRefs.length,
        previewImages: proofRefs.filter((u) => isImageProof(resolveProofUrl(u))).slice(0, 3),
        commentCount: 0,
        latestIssueNumber: created.number,
        timelineCount: 1,
        activeIssue: { number: created.number, type, url: created.html_url, author: state.user.login, createdAt: nowIso, expiresAt: '' },
        votes: { scoreFor: 0, scoreAgainst: 0, voterCount: 0 },
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const curList = (state.index.cases || []).filter((c) => String(c.telegramId) !== String(tgId));
      curList.unshift(optCase);
      saveOptimisticCase(optCase);
      recomputeIndexStatsFromCases(curList);
      renderSidebarAndStats();
      invalidateEtagFor('/issues?state=open');
      notifyExtensionDataChanged();

      state.attachedFiles = []; renderAttachedFiles();
      $('formTgId').value = ''; $('formUsername').value = '';
      $('formReason').value = ''; $('formEvidenceLinks').value = ''; if ($('formEmail')) $('formEmail').value = '';
      btn.disabled = false;
      updateTargetFolderPreview();

      showToast(`Жалоба #${created.number} опубликована и сразу доступна на портале и в расширении!`);
      const targetHash = `#/case/${tgId}`;
      if (window.location.hash === targetHash) await handleRoute();
      else navigateTo(targetHash);
    } catch (err) {
      notice.textContent = `Ошибка: ${err.message}`;
      notice.className = 'alert alert-err';
      btn.disabled = false;
      updateTargetFolderPreview();
    }
  }

  // ---------------------------------------------------------------------------
  // VIEW 6 & 7: Extension & Public Rules Roster
  // ---------------------------------------------------------------------------
  function renderExtensionPage() {
    const v = state.extVersion || {};
    if (v.version) $('extLatestBadge').textContent = `Актуальная версия v${v.version}`;
    if (v.downloadUrl) $('extDownloadLink').href = v.downloadUrl;
    const notes = Array.isArray(v.changelog) && v.changelog.length ? v.changelog : ['Push-уведомления для модераторов', 'Поддержка сторонних списков и автообновление'];
    $('extChangelogList').innerHTML = notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('');
  }

  function buildCompactRolePermPills(def) {
    if (def.canManageRoles) {
      return ['Полное управление', 'Баны и разбаны', 'Роли и настройки', 'Заявки и списки'];
    }
    const pills = [];
    if (def.canDecideBans) pills.push('Баны и разбаны');
    const assignableNames = (def.assignableRoles || []).map((id) => getRoleDefById(id)?.name || id);
    if (assignableNames.length) pills.push(`Выдаёт: ${assignableNames.join(', ')}`);
    if (def.canApproveRoleRequests && def.canApproveSourceRequests) pills.push('Заявки на роли и списки');
    else if (def.canApproveRoleRequests) pills.push('Заявки на роли');
    else if (def.canApproveSourceRequests) pills.push('Заявки на списки');
    if (def.canManageSources) pills.push('Внешние списки');
    if (def.canManageCategories) pills.push('Категории');
    if (def.canDirectUnban || def.canBulkUnban) pills.push('Прямой разбан');
    if (def.canEditVerdictComment) pills.push('Правка вердиктов');
    if (def.canManageSettings) pills.push('Настройки');
    if (def.canManageUsers && def.canBanUsers) pills.push('Пользователи и баны');
    else if (def.canManageUsers) pills.push('Пользователи');
    else if (def.canBanUsers) pills.push('Бан доступа');
    if (def.canModerateForum) pills.push('Модерация форума');
    else if (def.canPinTopics) pills.push('Закреп тем');
    if (def.canManageForumCategories) pills.push('Разделы форума');
    if (def.canAccessPrivateForum) pills.push('Закрытые разделы');
    if (!pills.length) pills.push(`Повышенный вес голоса (+${def.voteWeight})`);
    return pills;
  }

  function renderCompactRoleMemberPill(rawUser) {
    const uStr = String(rawUser || '').trim();
    const tgMatch = uStr.match(/^(?:tg:)?(\d{5,15})$/i);
    if (tgMatch) {
      const tid = tgMatch[1];
      const linkedGh = getLinkedGithubForTelegramId(tid);
      const ava = linkedGh ? `https://github.com/${encodeURIComponent(linkedGh)}.png?size=48` : 'assets/dm-blacklist-128.png';
      const label = linkedGh ? `@${linkedGh}` : `tg:${tid}`;
      const href = linkedGh ? `https://github.com/${encodeURIComponent(linkedGh)}` : `tg://user?id=${tid}`;
      const extAttr = linkedGh ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `<a class="role-member-pill" href="${escapeHtml(href)}"${extAttr} title="${escapeHtml(linkedGh ? `${label} ↔ tg:${tid}` : `Telegram ID ${tid}`)}"><img class="role-member-ava" src="${escapeHtml(ava)}" alt="" /><span>${escapeHtml(label)}</span></a>`;
    }
    return `<a class="role-member-pill" href="https://github.com/${encodeURIComponent(uStr)}" target="_blank" rel="noopener noreferrer"><img class="role-member-ava" src="https://github.com/${encodeURIComponent(uStr)}.png?size=48" alt="" onerror="this.onerror=null;this.src='assets/dm-blacklist-128.png'" /><span>@${escapeHtml(uStr)}</span></a>`;
  }

  function renderPublicRulesRoster() {
    const guestNotice = $('rulesGuestRolesNotice');
    const authedSec = $('rulesAuthedSection');
    const wrap = $('publicRolesRoster');
    const visPill = $('publicRolesVisibilityPill');
    if (!wrap) return;

    const isAuthed = Boolean(state.user && state.token);
    // Strict privacy: ONLY users with an assigned role see the team roster!
    // Guests and ordinary logged-in participants without a role NEVER see members.
    const canSeeRoster = Boolean(isAuthed && state.userRoleObj);

    guestNotice?.classList.toggle('hidden', isAuthed);
    authedSec?.classList.toggle('hidden', !isAuthed);
    if (isAuthed) {
      autofillTelegramContactFields();
      syncRoleApplyCardVisibility(state.myRoleRequestsCache);
    }

    if (visPill) {
      visPill.textContent = canSeeRoster
        ? 'Состав команды открыт (ваша роль)'
        : 'Состав скрыт · только для участников с ролью';
      visPill.className = `badge ${canSeeRoster ? 'badge-blue' : 'badge-gray'}`;
    }

    const defs = state.roles.roleDefinitions || [];
    const assignments = state.roles.assignments || {};

    // Populate Role Application selector when authenticated (exclude system admin role)
    const reqSel = $('reqRoleSelect');
    if (reqSel && isAuthed) {
      const requestable = defs.filter((d) => d.id !== 'admin');
      reqSel.innerHTML = requestable.map((d) =>
        `<option value="${escapeHtml(d.id)}">${escapeHtml(d.icon)} ${escapeHtml(d.name)} (+${d.voteWeight} к голосу${d.canDecideBans ? ', модерация' : ''})</option>`
      ).join('');
    }

    wrap.innerHTML = defs.map((def) => {
      const color = def.color || '#64748b';
      const permPills = buildCompactRolePermPills(def);
      const members = canSeeRoster
        ? Object.entries(assignments).filter(([, rId]) => rId === def.id).map(([u]) => u)
        : [];

      const rosterHtml = canSeeRoster
        ? `
          <div class="role-members-strip">
            <div class="role-members-label">Состав (${members.length})</div>
            ${members.length
              ? `<div class="role-members-pills">${members.map(renderCompactRoleMemberPill).join('')}</div>`
              : '<span class="role-members-empty">Пока нет участников</span>'}
          </div>
        `
        : '';

      return `
        <article class="role-compact-card" style="--role-accent:${escapeHtml(color)};">
          <div class="role-compact-head">
            <div class="role-compact-title">
              <span class="role-compact-ico" aria-hidden="true">${escapeHtml(def.icon || '🏷️')}</span>
              <span class="role-compact-name">${escapeHtml(def.name)}</span>
            </div>
            <span class="role-weight-pill" title="Вес голоса">+${escapeHtml(String(def.voteWeight))}</span>
          </div>
          <div class="role-perms-row">
            ${permPills.map((p) => `<span class="role-perm-pill">${escapeHtml(p)}</span>`).join('')}
          </div>
          ${rosterHtml}
        </article>
      `;
    }).join('');
  }

  // ---------------------------------------------------------------------------
  // Community Applications: Role Requests & External Blacklist Source Requests
  // ---------------------------------------------------------------------------
  function syncRoleApplyCardVisibility(myRoleIssues = null) {
    const cardEl = $('roleApplyCard');
    const toggleBtn = $('toggleRoleReqFormBtn');
    const formEl = $('roleRequestForm');
    const msgBox = $('roleReqMsg');
    const list = Array.isArray(myRoleIssues) ? myRoleIssues : (Array.isArray(state.myRoleRequestsCache) ? state.myRoleRequestsCache : []);
    if (!cardEl) return;

    const nonDeleted = list.filter((iss) => iss && !iss.pull_request && !isRequestDeleted(iss));
    const blockingReq = nonDeleted.find((iss) => getRequestStageFromIssue(iss) !== 'reject');
    if (blockingReq) {
      cardEl.classList.add('hidden');
      formEl?.classList.add('hidden');
      return;
    }

    cardEl.classList.remove('hidden');
    const rejectedOne = nonDeleted.sort((a, b) => (Date.parse(b.updated_at || b.created_at || '') || 0) - (Date.parse(a.updated_at || a.created_at || '') || 0))[0];
    let rejNoteEl = cardEl.querySelector('[data-prev-reject-notice]');
    if (rejectedOne && getRequestStageFromIssue(rejectedOne) === 'reject') {
      const lastRejChat = Array.isArray(rejectedOne?.payload?.chat)
        ? rejectedOne.payload.chat.slice().reverse().find((m) => m && m.action === 'reject')
        : null;
      const rejReason = String(lastRejChat?.message || rejectedOne?.payload?.previousRejectReason || '').trim() || 'Причина отказа не указана.';
      const span = toggleBtn?.querySelector('span');
      if (span) span.textContent = 'Подать повторную заявку';
      if (!rejNoteEl) {
        rejNoteEl = document.createElement('div');
        rejNoteEl.setAttribute('data-prev-reject-notice', '1');
        rejNoteEl.className = 'alert alert-err';
        rejNoteEl.style.marginTop = '10px';
        rejNoteEl.style.fontSize = '12px';
        const topBar = cardEl.querySelector('.code-card-top');
        if (topBar) topBar.insertAdjacentElement('afterend', rejNoteEl);
        else cardEl.prepend(rejNoteEl);
      }
      rejNoteEl.innerHTML = `<strong>Предыдущая заявка #${escapeHtml(String(rejectedOne.number))} была отклонена.</strong> Причина отказа: «${escapeHtml(rejReason)}». При повторной отправке ветка продолжится без дублей.`;
      if (msgBox && formEl && !formEl.classList.contains('hidden')) {
        msgBox.textContent = `Повторная заявка по #${rejectedOne.number} (причина прошлого отказа: «${rejReason}»).`;
        msgBox.className = 'alert alert-err';
      }
    } else {
      if (rejNoteEl) rejNoteEl.remove();
      const span = toggleBtn?.querySelector('span');
      if (span) span.textContent = 'Подать заявку на роль';
    }
  }

  function getLatestRejectedSourceRequest(mySourceIssues = null) {
    const list = Array.isArray(mySourceIssues)
      ? mySourceIssues
      : (Array.isArray(state.mySourceRequestsCache) ? state.mySourceRequestsCache : []);
    const rejected = list
      .filter((iss) => iss && !iss.pull_request && !isRequestDeleted(iss) && getRequestStageFromIssue(iss) === 'reject')
      .sort((a, b) => (Date.parse(b.updated_at || b.created_at || '') || 0) - (Date.parse(a.updated_at || a.created_at || '') || 0));
    return rejected[0] || null;
  }

  function syncSourceRequestBtnVisibility(mySourceIssues = null) {
    const openBtn = $('openSourceRequestBtn');
    const cardEl = $('sourceRequestCard');
    if (!openBtn) return;
    const list = Array.isArray(mySourceIssues)
      ? mySourceIssues
      : (Array.isArray(state.mySourceRequestsCache) ? state.mySourceRequestsCache : []);
    const nonDeleted = list.filter((iss) => iss && !iss.pull_request && !isRequestDeleted(iss));
    const hasPending = nonDeleted.some((iss) => {
      const stage = getRequestStageFromIssue(iss);
      return iss.state !== 'closed' && stage !== 'reject' && stage !== 'approve' && stage !== 'archived';
    });
    openBtn.classList.toggle('hidden', hasPending);
    if (hasPending) {
      cardEl?.classList.add('hidden');
      return;
    }

    const rejectedOne = getLatestRejectedSourceRequest(nonDeleted);
    if (!cardEl) return;
    let noticeEl = cardEl.querySelector('[data-src-prev-reject-notice]');
    if (rejectedOne) {
      const p = parseSourceRequestIssuePayload(rejectedOne);
      const chatArr = Array.isArray(rejectedOne?.payload?.chat) ? rejectedOne.payload.chat : [];
      const lastRejChat = chatArr.slice().reverse().find((m) => m && m.action === 'reject');
      const rejReason = String(lastRejChat?.message || rejectedOne?.payload?.previousRejectReason || '').trim() || 'Причина отказа не указана.';
      const prevUrl = String(p.url || '').trim();
      const prevName = String(p.name || rejectedOne.title || '').trim();
      if (!noticeEl) {
        noticeEl = document.createElement('div');
        noticeEl.setAttribute('data-src-prev-reject-notice', '1');
        noticeEl.className = 'alert alert-err';
        noticeEl.style.marginBottom = '10px';
        noticeEl.style.fontSize = '12px';
        const formEl = $('sourceRequestForm') || cardEl.querySelector('form');
        if (formEl) cardEl.insertBefore(noticeEl, formEl);
        else cardEl.prepend(noticeEl);
      }
      noticeEl.innerHTML = `<strong>Предыдущая заявка #${escapeHtml(String(rejectedOne.number))} была отклонена.</strong>`
        + (prevName ? ` База: <strong>${escapeHtml(prevName)}</strong>.` : '')
        + (prevUrl ? `<br/>Ваша предыдущая ссылка: <code>${escapeHtml(prevUrl)}</code>` : '')
        + `<br/>Причина отказа: «${escapeHtml(rejReason)}». При повторной отправке вся прошлая информация и причина отказа зафиксируются для администратора.`;
    } else if (noticeEl) {
      noticeEl.remove();
    }
  }

  async function handleRoleRequestSubmit(ev) {
    ev.preventDefault();
    if (!state.token || !state.user) { openModal('authModal'); return; }

    const roleId = $('reqRoleSelect')?.value || '';
    const tgContact = $('reqRoleTelegram')?.value.trim() || getAutoTelegramContactForCurrentUser();
    const reason = $('reqRoleReason')?.value.trim() || '';
    const msgBox = $('roleReqMsg');
    if (!roleId || !tgContact || !reason) {
      msgBox.textContent = 'Заполните все обязательные поля заявки.';
      msgBox.className = 'alert alert-err';
      return;
    }

    const roleDef = getRoleDefById(roleId);
    const btn = $('submitRoleReqBtn');
    btn.disabled = true; btn.textContent = 'Отправка...';

    try {
      const applicantTgId = String(state.user?.telegramId || state.tgWebAppUser?.id || '').replace(/\D/g, '');
      const payload = {
        applicant: state.user.login,
        applicantTelegramId: applicantTgId,
        roleId,
        roleName: roleDef?.name || roleId,
        telegram: tgContact,
        reason,
        createdAt: new Date().toISOString(),
      };
      const title = `[ROLE] Заявка на роль «${roleDef?.name || roleId}» от @${state.user.login}`;

      if (usePrivateRequestsApi()) {
        const resp = await privateReqApi('/api/private-requests', {
          method: 'POST',
          body: JSON.stringify({ kind: 'role-request', title, payload }),
        });
        $('reqRoleReason').value = '';
        autofillTelegramContactFields();
        const isResub = resp.mode === 'resubmitted';
        msgBox.textContent = isResub
          ? `✅ Повторная заявка #${resp.number} отправлена (приватный чат)!`
          : `✅ Приватная заявка на роль #${resp.number} отправлена! Переписка скрыта от GitHub.`;
        msgBox.className = 'alert';
        showToast(isResub
          ? `Повторная заявка #${resp.number} отправлена (приватный чат)!`
          : `Приватная заявка на роль #${resp.number} отправлена! Переписка скрыта от GitHub.`);
        await loadMyApplications('role-request');
        if (state.canApproveRoleRequests) loadPendingRoleRequests();
        refreshPortalPriorityAlerts();
        return;
      }

      const body = [
        `### 🙋 Заявка на роль: ${roleDef ? `${roleDef.icon} ${roleDef.name}` : roleId}`,
        '',
        `- **Кандидат:** @${state.user.login}`,
        `- **Telegram для связи:** ${tgContact}`,
        `- **Желаемая роль:** \`${roleId}\``,
        '',
        '### Описание / Опыт',
        reason,
        '',
        `<!-- DM_ROLE_REQUEST ${JSON.stringify(payload)} -->`,
      ].join('\n');

      const created = await submitCommunityIssue({ title, body, labels: ['role-request'] });
      $('reqRoleReason').value = '';
      autofillTelegramContactFields();
      msgBox.textContent = `✅ Заявка #${created.number} отправлена! Администратор рассмотрит её в панели управления.`;
      msgBox.className = 'alert';
      showToast(`Заявка на роль #${created.number} отправлена!`);
      await loadMyApplications('role-request');
      if (state.canApproveRoleRequests) loadPendingRoleRequests();
      refreshPortalPriorityAlerts();
    } catch (err) {
      if (err && err.code === 'ROLE_REQUEST_EXISTS') {
        msgBox.textContent = err.message;
        msgBox.className = 'alert';
        showToast(err.message);
        await loadMyApplications('role-request');
        return;
      }
      msgBox.textContent = `Ошибка отправки: ${err.message}`;
      msgBox.className = 'alert alert-err';
    } finally {
      btn.disabled = false; btn.textContent = 'Отправить заявку на роль';
    }
  }

  function canSyncExternalSources() {
    return Boolean(state.token && (state.canApproveSourceRequests || state.canManageRoles));
  }

  function updateAdminRequestBadges() {
    const roleCnt = (state.token && state.canApproveRoleRequests) ? Math.max(0, Number(state.pendingRoleReqCount || 0)) : 0;
    const srcCnt = (state.token && state.canApproveSourceRequests) ? Math.max(0, Number(state.pendingSourceReqCount || 0)) : 0;
    const total = roleCnt + srcCnt;

    const setPill = (id, count) => {
      const el = $(id);
      if (!el) return;
      el.textContent = count > 99 ? '99+' : String(count);
      el.classList.toggle('hidden', count <= 0);
    };
    setPill('navRolesReqCount', total);
    setPill('bottomMenuReqBadge', total);
    setPill('rolesTabAssignCount', roleCnt);
    setPill('rolesTabSourcesCount', srcCnt);
    setPill('pendingRoleReqsCountBadge', roleCnt);
    setPill('pendingSourceReqsCountBadge', srcCnt);
  }

  function parseRoleRequestIssuePayload(iss) {
    const m = String(iss?.body || '').match(/<!--\s*DM_ROLE_REQUEST\s*([\s\S]*?)\s*-->/);
    let p = { applicant: iss?.user?.login || 'user', roleId: 'trusted', telegram: '', reason: iss?.body || '' };
    if (m) { try { p = { ...p, ...JSON.parse(m[1]) }; } catch {} }
    if (iss?.payload && typeof iss.payload === 'object') p = { ...p, ...iss.payload };
    return p;
  }

  function parseSourceRequestIssuePayload(iss) {
    const m = String(iss?.body || '').match(/<!--\s*DM_SOURCE_REQUEST\s*([\s\S]*?)\s*-->/);
    let p = { applicant: iss?.user?.login || 'user', id: `ext_${iss?.number}`, name: iss?.title || '', url: '', repoUrl: '', contact: '', desc: '' };
    if (m) { try { p = { ...p, ...JSON.parse(m[1]) }; } catch {} }
    if (iss?.payload && typeof iss.payload === 'object') p = { ...p, ...iss.payload };
    return p;
  }

  function normalizeExternalSourceUrl(rawUrl) {
    let u = String(rawUrl || '').trim();
    if (!u) return '';
    u = u.replace(/#.*$/, '').replace(/\?.*$/, '');
    const ghBlob = u.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
    if (ghBlob) u = `https://raw.githubusercontent.com/${ghBlob[1]}/${ghBlob[2]}/${ghBlob[3]}`;
    u = u.replace(/^https?:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/refs\/heads\/(.+)$/i, 'https://raw.githubusercontent.com/$1/$2/$3');
    return u.replace(/\/+$/, '').toLowerCase();
  }

  function findExistingConfiguredSource(rawUrl, rawName = '', rawRepoUrl = '') {
    const normUrl = normalizeExternalSourceUrl(rawUrl);
    const normRepo = normalizeExternalSourceUrl(rawRepoUrl);
    const nameLow = String(rawName || '').trim().toLowerCase();
    const list = Array.isArray(state.config?.externalSources) ? state.config.externalSources : [];
    for (const src of list) {
      if (!src) continue;
      if (normUrl && normalizeExternalSourceUrl(src.url) === normUrl) return src;
      if (normRepo && src.repoUrl && normalizeExternalSourceUrl(src.repoUrl) === normRepo) return src;
      if (nameLow && String(src.name || '').trim().toLowerCase() === nameLow && !normUrl) return src;
    }
    return null;
  }

  async function handleSourceRequestSubmit(ev) {
    ev.preventDefault();
    if (!state.token || !state.user) { openModal('authModal'); return; }

    const name = $('reqSrcName')?.value.trim() || '';
    const url = $('reqSrcUrl')?.value.trim() || '';
    const repoUrl = $('reqSrcRepo')?.value.trim() || '';
    const contact = $('reqSrcContact')?.value.trim() || '';
    const desc = $('reqSrcDesc')?.value.trim() || '';
    const msgBox = $('sourceReqMsg');

    if (!name || !/^https?:\/\//i.test(url) || !desc) {
      msgBox.textContent = 'Укажите название, корректный URL (https://...) и описание списка.';
      msgBox.className = 'alert alert-err';
      return;
    }

    const trustTier = ($('reqSrcTrustTier')?.value === 'verified') ? 'verified' : 'unverified';
    const rulesAgreeCb = $('reqSrcRulesAgree');
    if (rulesAgreeCb && !rulesAgreeCb.checked) {
      msgBox.textContent = trustTier === 'verified'
        ? 'Подтвердите, что в вашей базе указаны причина бана и ссылка на доказательство для каждой записи.'
        : 'Подтвердите, что понимаете маркировку базы как Tier 3 («без строгих пруфов») для фида blacklist-max.txt.';
      msgBox.className = 'alert alert-err';
      rulesAgreeCb.focus();
      return;
    }

    const btn = $('submitSourceReqBtn');
    btn.disabled = true; btn.textContent = 'Проверка...';

    try {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 28) || `ext_${Date.now().toString(36)}`;
      const normUrl = normalizeExternalSourceUrl(url);
      const normRepo = normalizeExternalSourceUrl(repoUrl);
      const myLoginLow = String(state.user.login || '').toLowerCase();
      const applicantTgId = String(state.user?.telegramId || state.tgWebAppUser?.id || '').replace(/\D/g, '');

      // 1. Always check if this database is ALREADY connected in config.externalSources BEFORE sending!
      const alreadyAdded = findExistingConfiguredSource(url, name, repoUrl);
      if (alreadyAdded) {
        const statusTxt = alreadyAdded.enabled === false ? 'отключена (на паузе)' : 'уже подключена и активна';
        msgBox.textContent = `ℹ️ База «${alreadyAdded.name}» (${alreadyAdded.id}) ${statusTxt} в системе. Повторная заявка не создана.`;
        msgBox.className = 'alert';
        showToast(`Эта база уже есть в списке (${alreadyAdded.name})!`);
        return;
      }

      if (usePrivateRequestsApi()) {
        const prevRejectedSrc = getLatestRejectedSourceRequest(state.mySourceRequestsCache);
        const prevSrcParsed = prevRejectedSrc ? parseSourceRequestIssuePayload(prevRejectedSrc) : null;
        const prevSrcChat = Array.isArray(prevRejectedSrc?.payload?.chat) ? prevRejectedSrc.payload.chat : [];
        const prevRejMsg = prevSrcChat.slice().reverse().find((m) => m && m.action === 'reject');
        const prevRejReason = prevRejectedSrc
          ? (String(prevRejMsg?.message || prevRejectedSrc?.payload?.previousRejectReason || '').trim() || 'Причина отказа не указана.')
          : '';
        const srcPayload = {
          applicant: state.user.login,
          applicantTelegramId: state.user.telegramId || '',
          id: slug,
          name,
          url,
          repoUrl,
          contact,
          trustTier,
          desc,
          ...(prevRejectedSrc ? {
            previousRejectedRequestNumber: prevRejectedSrc.number,
            previousRejectedName: prevSrcParsed?.name || prevRejectedSrc.title || '',
            previousRejectedUrl: prevSrcParsed?.url || '',
            previousRejectReason: prevRejReason,
          } : {}),
          createdAt: new Date().toISOString(),
        };
        const title = `[SOURCE] Добавить внешний список «${name}» от @${state.user.login}`;
        const resp = await privateReqApi('/api/private-requests', {
          method: 'POST',
          body: JSON.stringify({ kind: 'source-request', title, payload: srcPayload }),
        });
        if (resp.mode === 'exists_open') {
          const rNum = resp.request?.number;
          msgBox.textContent = `ℹ️ Заявка на эту базу уже есть (#${rNum}). Новая ветка не создана.`;
          msgBox.className = 'alert';
          showToast(`Заявка уже существует (#${rNum})`);
          return;
        }
        if (resp.mode === 'exists_rejected') {
          const rNum = resp.request?.number;
          msgBox.textContent = `⚠️ Заявка на эту базу уже подавалась (#${rNum}) и ранее была отклонена. Причина отказа: «${resp.previousRejectReason || 'не указана'}». Новая ветка не создана.`;
          msgBox.className = 'alert alert-err';
          showToast(`База ранее была отклонена (#${rNum})`);
          return;
        }
        $('reqSrcName').value = ''; $('reqSrcUrl').value = '';
        $('reqSrcRepo').value = ''; $('reqSrcDesc').value = '';
        if ($('reqSrcRulesAgree')) $('reqSrcRulesAgree').checked = false;
        autofillTelegramContactFields();
        if (resp.mode === 'resubmitted') {
          msgBox.textContent = `🔄 Заявка #${resp.number} повторно открыта на рассмотрение как продолжение существующей приватной ветки. Причина предыдущего отказа: «${resp.previousRejectReason || 'не указана'}».`;
          msgBox.className = 'alert';
          showToast(`Заявка #${resp.number} повторно подана!`);
        } else if (resp.mode === 'appended') {
          msgBox.textContent = `ℹ️ Заявка на эту базу уже существует (#${resp.number}). Ваше сообщение добавлено в существующий приватный чат.`;
          msgBox.className = 'alert';
          showToast(`Сообщение добавлено в заявку #${resp.number}`);
        } else {
          msgBox.textContent = `✅ Приватная заявка #${resp.number} отправлена! Переписка скрыта от посторонних и GitHub.`;
          msgBox.className = 'alert';
          showToast(`Приватная заявка на базу #${resp.number} отправлена!`);
        }
        await loadMyApplications('source-request');
        if (state.canApproveSourceRequests) loadPendingSourceRequests();
        refreshPortalPriorityAlerts();
        return;
      }

      // 2. Check existing source-request issues to avoid duplicate branches/threads
      let existingIssues = [];
      try {
        existingIssues = state.vpsMode
          ? await vpsApi(`/api/vps/requests?kind=source-request&${state.canApproveSourceRequests ? 'state=all' : 'mine=1'}`)
          : await ghApi(`/repos/${state.repoFull}/issues?state=all&labels=source-request&per_page=80`);
      } catch {
        existingIssues = [];
      }

      const matchIss = (Array.isArray(existingIssues) ? existingIssues : []).find((iss) => {
        if (!iss || iss.pull_request || isRequestDeleted(iss)) return false;
        const p = parseSourceRequestIssuePayload(iss);
        const pUrl = normalizeExternalSourceUrl(p.url);
        const pRepo = normalizeExternalSourceUrl(p.repoUrl);
        if (normUrl && pUrl && pUrl === normUrl) return true;
        if (normRepo && pRepo && pRepo === normRepo) return true;
        if (p.id && slug && String(p.id).toLowerCase() === slug && (!pUrl || pUrl === normUrl)) return true;
        return false;
      });

      if (matchIss) {
        const mp = parseSourceRequestIssuePayload(matchIss);
        const stage = getRequestStageFromIssue(matchIss);
        const isOwner = String(mp.applicant || matchIss.user?.login || '').toLowerCase() === myLoginLow;
        const msgs = await fetchApplicationChatMessages(matchIss).catch(() => []);
        const latestReject = msgs.slice().reverse().find((m) => m.action === 'reject');
        const latestStageMsg = msgs.slice().reverse().find((m) => m.action === 'needs_revision' || m.action === 'clarification');

        // Case A: Already rejected earlier -> allow resubmission as a CONTINUATION of the SAME thread & show previous rejection reason to BOTH user & admin!
        if (stage === 'reject' || (!stage && matchIss.state === 'closed' && latestReject)) {
          const reasonTxt = String(latestReject?.message || '').trim() || 'Причина отклонения не указана.';
          const resubmitMsg = `Повторная подача на рассмотрение (продолжение заявки #${matchIss.number})
Причина предыдущего отказа: «${reasonTxt}»

Комментарий / исправления заявителя:
${desc}`;
          let reopened = false;

          if (isOwner || state.canApproveSourceRequests || state.canManageSources) {
            // Reopen the SAME issue instead of creating a duplicate
            try {
              if (state.vpsMode) {
                await vpsApi('/api/vps/requests/manage', {
                  method: 'POST',
                  body: JSON.stringify({
                    issueNumber: Number(matchIss.number),
                    kind: 'source-request',
                    state: 'open',
                    addLabels: ['status:resubmitted'],
                    removeLabels: ['status:rejected', 'status:archived', 'status:needs-revision', 'status:clarification'],
                    previousRejectReason: reasonTxt,
                  }),
                });
                reopened = true;
              } else if (state.authMode === 'telegram') {
                await tgBackendApi('/api/requests/resubmit', {
                  method: 'POST',
                  body: JSON.stringify({
                    issueNumber: Number(matchIss.number),
                    kind: 'source-request',
                    previousRejectReason: reasonTxt,
                  }),
                });
                reopened = true;
              } else if (state.canApproveSourceRequests || state.canManageSources) {
                await manageApplicationIssue(matchIss.number, {
                  kind: 'source-request',
                  state: 'open',
                  addLabels: ['status:resubmitted'],
                  removeLabels: ['status:rejected', 'status:archived', 'status:needs-revision', 'status:clarification'],
                });
                reopened = true;
              }
            } catch {}

            await postApplicationChatMessage(matchIss.number, {
              kind: 'source-request',
              action: 'resubmit',
              role: 'applicant',
              message: resubmitMsg,
              updatedUrl: url,
              previousRejectReason: reasonTxt,
            }).catch(() => {});
          }

          setReqCollapsed(matchIss.number, false);
          $('reqSrcName').value = ''; $('reqSrcUrl').value = '';
          $('reqSrcRepo').value = ''; $('reqSrcContact').value = ''; $('reqSrcDesc').value = '';
          if ($('reqSrcRulesAgree')) $('reqSrcRulesAgree').checked = false;
          msgBox.textContent = (isOwner || state.canApproveSourceRequests || state.canManageSources)
            ? (reopened
                ? `🔄 Заявка #${matchIss.number} повторно открыта на рассмотрение как продолжение существующей ветки (новая заявка не создана). Причина предыдущего отказа: «${reasonTxt}» — она также отображена администратору.`
                : `🔄 Ваша повторная подача добавлена в ту же заявку #${matchIss.number} (новая заявка не создана). Причина предыдущего отказа: «${reasonTxt}». Администратор получит уведомление и увидит причину предыдущего отказа.`)
            : `⚠️ Заявка на эту базу уже подавалась (#${matchIss.number}) и ранее была отклонена. Причина отклонения: «${reasonTxt}». Новая ветка не создана.`;
          msgBox.className = 'alert';
          showToast(`Заявка #${matchIss.number} повторно отправлена на рассмотрение!`);
          if (isOwner) loadMyApplications('source-request');
          if (state.canApproveSourceRequests) loadPendingSourceRequests();
          return;
        }

        // Case B: In progress / needs_revision / clarification -> notify status & route reply to the SAME thread
        const stageLabels = {
          needs_revision: 'На доработке',
          clarification: 'Запрошено пояснение',
          archived: 'В истории (закрыта)',
          approve: 'Одобрена',
        };
        const effStage = stage || (latestStageMsg?.action || '');
        const statusLabel = stageLabels[effStage] || (matchIss.state === 'closed' ? 'Закрыта' : 'На рассмотрении');
        const commentHint = latestStageMsg?.message ? ` Комментарий проверяющего: «${String(latestStageMsg.message).slice(0, 220)}».` : '';

        if (isOwner && matchIss.state !== 'closed') {
          await postApplicationChatMessage(matchIss.number, {
            kind: 'source-request',
            action: 'message',
            role: 'applicant',
            message: `Повторное обращение / дополнение по заявке: ${desc}`,
            updatedUrl: url,
          }).catch(() => {});
        }

        msgBox.textContent = (isOwner && matchIss.state !== 'closed')
          ? `ℹ️ Заявка на эту базу уже есть (#${matchIss.number}) и находится в статусе «${statusLabel}».${commentHint} Новая ветка не создана — ваше сообщение отправлено в существующую заявку #${matchIss.number}.`
          : `ℹ️ Заявка на эту базу уже есть (#${matchIss.number}) и находится в статусе «${statusLabel}».${commentHint} Новая ветка не создана.`;
        msgBox.className = 'alert';
        showToast(`Заявка уже существует (#${matchIss.number} · ${statusLabel})`);
        if (isOwner) loadMyApplications('source-request');
        return;
      }

      // 3. No duplicates found -> create a brand new source-request issue
      btn.textContent = 'Отправка...';
      const payload = {
        applicant: state.user.login,
        id: slug,
        name,
        url,
        repoUrl,
        contact,
        trustTier,
        desc,
        createdAt: new Date().toISOString(),
      };
      const body = [
        `### 🌐 Заявка на подключение стороннего чёрного списка`,
        '',
        `- **Название:** ${name}`,
        `- **URL файла:** ${url}`,
        `- **Уровень доверия:** ${trustTier === 'verified' ? 'Verified (с пруфами)' : 'Unverified (без строгих пруфов)'}`,
        repoUrl ? `- **Репозиторий / сайт:** ${repoUrl}` : null,
        contact ? `- **Контакт автора:** ${contact}` : null,
        `- **Заявитель (GitHub):** @${state.user.login}`,
        '',
        '### Описание',
        desc,
        '',
        `<!-- DM_SOURCE_REQUEST ${JSON.stringify(payload)} -->`,
      ].filter((x) => x !== null).join('\n');

      const created = await submitCommunityIssue({
        title: `[SOURCE] Добавить внешний список «${name}» от @${state.user.login}`,
        body,
        labels: ['source-request'],
      });

      $('reqSrcName').value = ''; $('reqSrcUrl').value = '';
      $('reqSrcRepo').value = ''; $('reqSrcContact').value = ''; $('reqSrcDesc').value = '';
      if ($('reqSrcRulesAgree')) $('reqSrcRulesAgree').checked = false;
      msgBox.textContent = `✅ Заявка #${created.number} отправлена! После одобрения администратором ваш список автоматически подключится к общей базе.`;
      msgBox.className = 'alert';
      showToast(`Заявка на добавление списка #${created.number} отправлена!`);
      loadMyApplications('source-request');
    } catch (err) {
      msgBox.textContent = `Ошибка отправки: ${err.message}`;
      msgBox.className = 'alert alert-err';
    } finally {
      btn.disabled = false; btn.textContent = 'Отправить заявку на добавление';
    }
  }

  async function inspectSubmittedSourceUrl(rawUrl) {
    let fetchUrl = String(rawUrl || '').trim();
    const blobM = fetchUrl.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
    if (blobM) fetchUrl = `https://raw.githubusercontent.com/${blobM[1]}/${blobM[2]}/${blobM[3]}`;
    const res = await fetch(fetchUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = (await res.text()).replace(/^\uFEFF/, '').trim();
    const entries = [];
    const seen = new Set();

    if (text.startsWith('{') || text.startsWith('[')) {
      const parsed = JSON.parse(text);
      const addOne = (idRaw, rRaw) => {
        const id = String(idRaw || '').replace(/\D/g, '');
        if (/^\d{5,15}$/.test(id) && !seen.has(id)) {
          seen.add(id);
          entries.push({ id, reason: String(rRaw || '').trim() });
        }
      };
      if (Array.isArray(parsed)) parsed.forEach((it) => typeof it === 'object' ? addOne(it?.telegramId || it?.telegram_id || it?.id, it?.reason) : addOne(it, ''));
      else if (Array.isArray(parsed.entries)) parsed.entries.forEach((e) => addOne(e?.telegramId || e?.id, e?.reason));
      else if (Array.isArray(parsed.ids)) parsed.ids.forEach((id) => addOne(id, ''));
      else Object.entries(parsed).forEach(([k, v]) => /^\d{5,15}$/.test(k) && addOne(k, typeof v === 'string' ? v : v?.reason));
    } else {
      for (const line of text.split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith('#') || t.startsWith('//')) continue;
        const m = t.match(/^["']?(\d{5,15})["']?(?:\s*(?:#|[-—|:;,]|\s)\s*(.*))?$/);
        if (m && !seen.has(m[1])) {
          seen.add(m[1]);
          entries.push({ id: m[1], reason: String(m[2] || '').replace(/^#+\s*/, '').trim() });
        }
      }
    }

    let weakCount = 0;
    let withProofUrlCount = 0;
    const reasonCounts = new Map();
    for (const e of entries) {
      if (isWeakExternalReason(e.reason)) weakCount += 1;
      if (/https?:\/\/\S+/i.test(String(e.reason || ''))) withProofUrlCount += 1;
      const g = normalizeReasonForGroup(e.reason, true);
      reasonCounts.set(g.label, (reasonCounts.get(g.label) || 0) + 1);
    }
    const justifiedCount = entries.length - weakCount;
    const missingProofUrlCount = entries.length - withProofUrlCount;
    const topReasons = Array.from(reasonCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);
    return {
      total: entries.length,
      justifiedCount,
      weakCount,
      justifiedPct: entries.length ? Math.round((justifiedCount / entries.length) * 100) : 0,
      withProofUrlCount,
      missingProofUrlCount,
      proofUrlPct: entries.length ? Math.round((withProofUrlCount / entries.length) * 100) : 0,
      topReasons,
      samples: entries.slice(0, 5),
    };
  }

  function renderSourceAuditHtml(report) {
    if (!report) return '<span class="muted">Нет данных проверки.</span>';
    const topHtml = report.topReasons.length
      ? `<div class="muted" style="font-size:11.5px;margin-bottom:6px;">Топ причин: ${report.topReasons.map(([lbl, cnt]) => `<strong>${escapeHtml(lbl)}</strong> (${cnt})`).join(' · ')}</div>`
      : '';
    const sampleHtml = report.samples.length
      ? `<div class="src-audit-samples">${report.samples.map((s) => `<div><code>${escapeHtml(s.id)}</code> — ${s.reason ? linkifySafeHtml(s.reason.slice(0, 120)) : '<span class="badge badge-amber">без причины</span>'}</div>`).join('')}</div>`
      : '<div class="muted">Подходящие Telegram ID не найдены в файле.</div>';
    return `
      <div class="src-audit-stats">
        <span class="badge badge-blue">Всего ID: ${report.total}</span>
        <span class="badge badge-green">С причиной: ${report.justifiedCount} (${report.justifiedPct}%)</span>
        <span class="badge ${report.weakCount > 0 ? 'badge-amber' : 'badge-gray'}">Без причины: ${report.weakCount}</span>
        <span class="badge ${report.missingProofUrlCount === 0 && report.total > 0 ? 'badge-green' : 'badge-amber'}">Со ссылкой на док-во: ${report.withProofUrlCount} (${report.proofUrlPct}%)</span>
        <span class="badge ${report.missingProofUrlCount > 0 ? 'badge-red' : 'badge-gray'}">Без ссылки: ${report.missingProofUrlCount}</span>
      </div>
      ${topHtml}
      ${sampleHtml}
    `;
  }

  const REQ_COLLAPSE_STORAGE_KEY = 'dm_req_collapse_overrides_v6743';
  try {
    const savedOverrides = JSON.parse(localStorage.getItem(REQ_COLLAPSE_STORAGE_KEY) || '{}');
    if (savedOverrides && typeof savedOverrides === 'object') state.reqCollapseOverrides = savedOverrides;
  } catch {}

  function saveReqCollapseOverrides() {
    try { localStorage.setItem(REQ_COLLAPSE_STORAGE_KEY, JSON.stringify(state.reqCollapseOverrides || {})); } catch {}
  }

  function getIssueLabelSet(iss) {
    const set = new Set();
    for (const l of (Array.isArray(iss?.labels) ? iss.labels : [])) {
      const name = typeof l === 'string' ? l : (l?.name || '');
      if (name) set.add(String(name).trim().toLowerCase());
    }
    if (iss?.payload?.reviewStage === 'needs_revision') set.add('status:needs-revision');
    if (iss?.payload?.reviewStage === 'clarification') set.add('status:clarification');
    if (iss?.payload?.reviewStage === 'approve') set.add('status:approved');
    if (iss?.payload?.reviewStage === 'reject') set.add('status:rejected');
    if (iss?.payload?.reviewStage === 'resubmitted') set.add('status:resubmitted');
    if (iss?.payload?.archived) set.add('status:archived');
    if (iss?.payload?.deleted) set.add('status:deleted');
    return set;
  }

  function isRequestDeleted(iss) {
    return getIssueLabelSet(iss).has('status:deleted') || Boolean(iss?.payload?.deleted);
  }

  function getRequestStageFromIssue(iss) {
    const labels = getIssueLabelSet(iss);
    if (labels.has('status:approved')) return 'approve';
    if (labels.has('status:rejected')) return 'reject';
    if (labels.has('status:archived')) return 'archived';
    if (labels.has('status:needs-revision')) return 'needs_revision';
    if (labels.has('status:clarification')) return 'clarification';
    if (labels.has('status:resubmitted')) return 'resubmitted';
    if (iss?.state === 'closed') return 'closed';
    return '';
  }

  function getRequestBucket(iss) {
    const labels = getIssueLabelSet(iss);
    if (labels.has('status:resubmitted')) return 'active';
    if (iss?.state === 'closed' || labels.has('status:archived')) return 'history';
    if (labels.has('status:needs-revision') || labels.has('status:clarification')) return 'waiting';
    return 'active';
  }

  function isReqCollapsed(issNumber, bucket) {
    const key = String(issNumber);
    if (Object.prototype.hasOwnProperty.call(state.reqCollapseOverrides, key)) {
      return Boolean(state.reqCollapseOverrides[key]);
    }
    return bucket === 'waiting' || bucket === 'history';
  }

  function setReqCollapsed(issNumber, collapsed) {
    state.reqCollapseOverrides[String(issNumber)] = Boolean(collapsed);
    saveReqCollapseOverrides();
  }

  async function triggerExternalSourcesSync(sourceId = '', btnEl = null, opts = {}) {
    if (!state.token) {
      if (!opts.silent) showToast('Войдите в аккаунт для запуска синхронизации');
      return { ok: false };
    }
    if (!opts.silent && !canSyncExternalSources()) {
      showToast('Синхронизация доступна только проверяющим заявки на базы и главному администратору');
      return { ok: false };
    }
    const cleanId = String(sourceId || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const lockKey = cleanId || '__all__';
    if (state.syncingSources.has(lockKey)) return { ok: false, busy: true };
    state.syncingSources.add(lockKey);

    const prevHtml = btnEl ? btnEl.innerHTML : '';
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.innerHTML = `${UI_ICONS.sync}<span>Синхронизация...</span>`;
      btnEl.querySelector('svg')?.classList.add('dm-spin');
    }

    try {
      let result = null;
      if (state.vpsMode) {
        result = await vpsApi('/api/vps/sync-sources', {
          method: 'POST',
          body: JSON.stringify({ sourceId: cleanId || '', bypassQuarantine: Boolean(opts.bypassQuarantine) }),
        });
        await loadAllData();
        renderExternalSourcesManager();
        if (!$('view-bedolaga')?.classList.contains('hidden')) renderExternalDirectoryPage();
        if (!opts.silent) {
          showToast(cleanId
            ? `База «${cleanId}» синхронизирована (всего ${result.totalUnique} записей)!`
            : `Все внешние списки синхронизированы (${result.totalUnique} записей)!`);
        }
        return result;
      }

      if (state.authMode === 'telegram') {
        result = await tgBackendApi('/api/admin/sync-sources', {
          method: 'POST',
          body: JSON.stringify({ sourceId: cleanId || '', force: true, bypassQuarantine: Boolean(opts.bypassQuarantine) }),
        });
        if (result?.mode === 'direct') {
          await loadAllData();
          renderExternalSourcesManager();
          if (!$('view-bedolaga')?.classList.contains('hidden')) renderExternalDirectoryPage();
          if (!opts.silent) {
            showToast(cleanId
              ? `База «${cleanId}» синхронизирована напрямую (${result.totalUnique} записей)!`
              : `Внешние списки синхронизированы (${result.totalUnique} записей)!`);
          }
          return result;
        }
        if (!opts.silent) {
          showToast(cleanId
            ? `Синхронизация базы «${cleanId}» запущена! Данные обновятся через ~25–40 сек.`
            : 'Синхронизация всех внешних баз запущена! Данные обновятся через ~25–40 сек.');
        }
        setTimeout(() => {
          loadAllData().then(() => {
            renderExternalSourcesManager();
            if (!$('view-bedolaga')?.classList.contains('hidden')) renderExternalDirectoryPage();
          }).catch(() => {});
        }, 28000);
        return result;
      }

      await ghApi(`/repos/${state.repoFull}/actions/workflows/sync-upstream.yml/dispatches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ref: 'main',
          inputs: {
            source_id: cleanId || '',
            force: 'true',
            ...(opts.bypassQuarantine ? { bypass_quarantine: cleanId || 'all' } : {}),
          },
        }),
      });
      if (!opts.silent) {
        showToast(cleanId
          ? `Синхронизация базы «${cleanId}» запущена! Данные обновятся через ~25–40 сек.`
          : 'Синхронизация всех внешних баз запущена! Данные обновятся через ~25–40 сек.');
      }
      setTimeout(() => {
        loadAllData().then(() => {
          renderExternalSourcesManager();
          if (!$('view-bedolaga')?.classList.contains('hidden')) renderExternalDirectoryPage();
        }).catch(() => {});
      }, 28000);
      return { ok: true, mode: 'workflow' };
    } catch (err) {
      if (!opts.silent) showToast(`Ошибка запуска: ${err.message}`);
      return { ok: false, error: err.message };
    } finally {
      state.syncingSources.delete(lockKey);
      if (btnEl && btnEl.isConnected) {
        btnEl.disabled = false;
        btnEl.innerHTML = prevHtml;
      }
    }
  }

  async function manageApplicationIssue(issueNumber, { kind = 'source-request', state: nextState = null, stateReason = undefined, addLabels = [], removeLabels = [] } = {}) {
    const num = Number(issueNumber);
    if (!Number.isInteger(num) || num <= 0) throw new Error('Некорректный номер заявки');

    if (state.vpsMode) {
      return vpsApi('/api/vps/requests/manage', {
        method: 'POST',
        body: JSON.stringify({ issueNumber: num, kind, state: nextState, stateReason, addLabels, removeLabels }),
      });
    }

    if (usePrivateRequestsApi()) {
      return privateReqApi('/api/private-requests/manage', {
        method: 'POST',
        body: JSON.stringify({ issueNumber: num, kind, state: nextState, stateReason, addLabels, removeLabels }),
      });
    }

    if (Array.isArray(addLabels) && addLabels.length) {
      await ghApi(`/repos/${state.repoFull}/issues/${num}/labels`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ labels: addLabels }),
      });
    }
    for (const lbl of (Array.isArray(removeLabels) ? removeLabels : [])) {
      await ghApi(`/repos/${state.repoFull}/issues/${num}/labels/${encodeURIComponent(lbl)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
    if (nextState === 'open' || nextState === 'closed') {
      await ghApi(`/repos/${state.repoFull}/issues/${num}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: nextState, ...(stateReason ? { state_reason: stateReason } : {}) }),
      });
    }
    return { ok: true };
  }

  function promptRejectReasonModal(title, initialValue = '') {
    return new Promise((resolve) => {
      const existing = document.getElementById('dmRejectReasonModal');
      if (existing) existing.remove();

      const overlay = document.createElement('div');
      overlay.id = 'dmRejectReasonModal';
      overlay.className = 'modal';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.innerHTML = `
        <div class="modal-backdrop"></div>
        <div class="modal-card" style="max-width:460px;">
          <div class="modal-head">
            <div>
              <div class="modal-kicker">ПРИЧИНА ОТКАЗА</div>
              <h3 class="modal-title">${escapeHtml(title || 'Отклонить заявку')}</h3>
            </div>
            <button class="icon-btn icon-btn-sm" type="button" data-rej-cancel>✕</button>
          </div>
          <div class="modal-body" style="display:flex;flex-direction:column;gap:10px;">
            <label class="field">
              <span>Укажите причину отказа (увидит заявитель и сохранится в истории)</span>
              <textarea id="dmRejectReasonInput" class="input textarea" rows="3" placeholder="Например: не указан действующий VPN-сервис или недостаточно данных...">${escapeHtml(initialValue || '')}</textarea>
            </label>
            <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">
              <button class="btn btn-secondary btn-sm" type="button" data-rej-cancel>Отмена</button>
              <button class="btn btn-danger btn-sm" type="button" data-rej-confirm>${UI_ICONS.xCircle}<span>Подтвердить отказ</span></button>
            </div>
          </div>
        </div>
      `;

      const cleanup = (val) => {
        overlay.remove();
        resolve(val);
      };

      overlay.querySelector('.modal-backdrop')?.addEventListener('click', () => cleanup(null));
      overlay.querySelectorAll('[data-rej-cancel]').forEach((b) => b.addEventListener('click', () => cleanup(null)));
      overlay.querySelector('[data-rej-confirm]')?.addEventListener('click', () => {
        const inp = overlay.querySelector('#dmRejectReasonInput');
        cleanup((inp?.value || '').trim());
      });
      overlay.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') cleanup(null);
      });

      document.body.appendChild(overlay);
      const ta = overlay.querySelector('#dmRejectReasonInput');
      setTimeout(() => { ta?.focus(); ta?.setSelectionRange(ta.value.length, ta.value.length); }, 20);
    });
  }

  const APP_STAGE_BADGES = {
    needs_revision: '<span class="badge badge-amber">На доработке</span>',
    clarification: '<span class="badge badge-blue">Запрос пояснений</span>',
    approve: '<span class="badge badge-green">Одобрена</span>',
    reject: '<span class="badge badge-red">Отклонена</span>',
    resubmitted: '<span class="badge badge-purple">Повторная подача</span>',
    archived: '<span class="badge badge-gray">В истории</span>',
    closed: '<span class="badge badge-gray">Закрыта</span>',
  };

  async function postApplicationChatMessage(issueNumber, { kind = 'source-request', action = 'message', role = 'reviewer', message = '', updatedUrl = '', updatedName = '', updatedRepoUrl = '', updatedContact = '', updatedDesc = '', previousRejectReason = '' }) {
    const actionPrefix = {
      approve: 'Одобрено',
      reject: 'Отклонено',
      resubmit: 'Повторная подача на рассмотрение',
      needs_revision: 'Отправлено на доработку',
      clarification: 'Запрос пояснений',
      message: role === 'reviewer' ? 'Ответ проверяющего' : 'Сообщение заявителя',
    }[action] || 'Сообщение';

    if (state.vpsMode) {
      const r = await vpsApi('/api/vps/requests/chat', {
        method: 'POST',
        body: JSON.stringify({ issueNumber: Number(issueNumber), action, message, updatedUrl, updatedName: updatedName || undefined, updatedRepoUrl: updatedRepoUrl || undefined, updatedContact: updatedContact || undefined, updatedDesc: updatedDesc || undefined, previousRejectReason: previousRejectReason || undefined }),
      });
      notifyExtensionDataChanged();
      return r;
    }

    if (usePrivateRequestsApi()) {
      const r = await privateReqApi('/api/private-requests/chat', {
        method: 'POST',
        body: JSON.stringify({ issueNumber: Number(issueNumber), kind, action, role, message, updatedUrl, updatedName: updatedName || undefined, updatedRepoUrl: updatedRepoUrl || undefined, updatedContact: updatedContact || undefined, updatedDesc: updatedDesc || undefined, previousRejectReason: previousRejectReason || undefined }),
      });
      notifyExtensionDataChanged();
      return r;
    }

    const payload = {
      actor: state.user.login,
      role,
      action,
      message,
      updatedUrl: updatedUrl || undefined,
      previousRejectReason: previousRejectReason || undefined,
      at: new Date().toISOString(),
    };
    const body = `**${actionPrefix}** (@${state.user.login}):\n\n${message || '—'}${updatedUrl ? `\n\nОбновлённая ссылка: ${updatedUrl}` : ''}\n\n<!-- DM_APP_CHAT ${JSON.stringify(payload)} -->`;
    await submitCommunityComment(Number(issueNumber), body);

    if (role === 'reviewer' && (action === 'needs_revision' || action === 'clarification')) {
      const addLbl = action === 'needs_revision' ? 'status:needs-revision' : 'status:clarification';
      const rmLbl = action === 'needs_revision' ? 'status:clarification' : 'status:needs-revision';
      await manageApplicationIssue(issueNumber, { kind, addLabels: [addLbl], removeLabels: [rmLbl] }).catch(() => {});
    }
    notifyExtensionDataChanged();
  }

  async function fetchApplicationChatMessages(iss, opts = {}) {
    if (state.vpsMode) {
      if (opts.live) {
        try {
          const reqKind = iss?.kind || 'source-request';
          const isApprover = reqKind === 'role-request' ? state.canApproveRoleRequests : state.canApproveSourceRequests;
          const rows = await vpsApi(`/api/vps/requests?kind=${encodeURIComponent(reqKind)}&${isApprover ? 'state=all' : 'mine=1'}`);
          const hit = (Array.isArray(rows) ? rows : []).find((r) => Number(r?.number) === Number(iss?.number));
          if (hit?.payload) {
            iss.payload = hit.payload;
            iss.state = hit.state || iss.state;
          }
        } catch {}
      }
      return Array.isArray(iss?.payload?.chat) ? iss.payload.chat : [];
    }
    if (usePrivateRequestsApi() && (iss?.private || opts.live)) {
      if (opts.live) {
        try {
          const kind = iss?.kind || 'source-request';
          const res = await privateReqApi(`/api/private-requests?kind=${encodeURIComponent(kind)}&state=all`);
          const rows = Array.isArray(res?.requests) ? res.requests : [];
          const hit = rows.find((r) => Number(r?.number) === Number(iss?.number));
          if (hit) {
            iss.private = true;
            iss.payload = hit.payload || iss.payload;
            iss.state = hit.state || iss.state;
          }
        } catch {}
      }
      if (Array.isArray(iss?.payload?.chat)) return iss.payload.chat;
    }
    try {
      const comments = await ghApi(`/repos/${state.repoFull}/issues/${iss.number}/comments?per_page=80`);
      const out = [];
      for (const c of (Array.isArray(comments) ? comments : [])) {
        const m = String(c?.body || '').match(/<!--\s*DM_APP_CHAT\s*([\s\S]*?)\s*-->/);
        if (m) {
          try {
            const p = JSON.parse(m[1]);
            out.push({ id: c.id, actor: p.actor || c.user?.login || 'user', role: p.role || 'reviewer', action: p.action || 'message', message: p.message || '', at: p.at || c.created_at });
            continue;
          } catch {}
        }
        const clean = String(c?.body || '').trim();
        if (clean) out.push({ id: c.id, actor: c.user?.login || 'user', role: 'reviewer', action: 'message', message: clean, at: c.created_at });
      }
      return out;
    } catch { return []; }
  }

  function renderApplicationChatHtml(messages) {
    if (!Array.isArray(messages) || !messages.length) {
      return '<div class="muted" style="font-size:11.5px;">Сообщений пока нет — напишите пояснение или вопрос здесь.</div>';
    }
    const actionLabel = { approve: 'Одобрено', reject: 'Отклонено', resubmit: 'Повторная подача', needs_revision: 'На доработку', clarification: 'Запрос пояснений', message: '' };
    return messages.map((m) => `
      <div class="app-chat-msg ${m.role === 'applicant' ? 'from-applicant' : 'from-reviewer'}">
        <div class="app-chat-msg-top">
          <span><strong>@${escapeHtml(m.actor)}</strong> ${m.role === 'applicant' ? '<span class="badge badge-blue" style="font-size:9.5px;padding:0 5px;">Заявитель</span>' : '<span class="badge badge-orange" style="font-size:9.5px;padding:0 5px;">Проверяющий</span>'} ${actionLabel[m.action] ? `<span class="badge badge-gray" style="font-size:9.5px;padding:0 5px;">${escapeHtml(actionLabel[m.action])}</span>` : ''}</span>
          <span class="muted">${formatDate(m.at)}</span>
        </div>
        <div class="app-chat-msg-body">${linkifySafeHtml(m.message || '')}</div>
      </div>
    `).join('');
  }

  async function hydrateAndBindAppChat(containerEl, iss, viewerRole, onReload, kind = 'source-request') {
    const listBox = containerEl.querySelector(`[data-app-chat-list="${iss.number}"]`);
    const stageSlot = containerEl.querySelector(`[data-app-stage-slot="${iss.number}"]`);
    const initialStage = getRequestStageFromIssue(iss);
    if (stageSlot && initialStage && APP_STAGE_BADGES[initialStage]) {
      stageSlot.innerHTML = APP_STAGE_BADGES[initialStage];
    }
    if (listBox) {
      const msgs = await fetchApplicationChatMessages(iss);
      listBox.innerHTML = renderApplicationChatHtml(msgs);
      listBox.scrollTop = listBox.scrollHeight;
      const cardElCheck = listBox.closest('.req-item-card');
      if (!cardElCheck || !cardElCheck.classList.contains('is-collapsed')) {
        markRequestChatAlertsRead(iss.number, msgs);
      }
      const latestStage = msgs.slice().reverse().find((m) => m.action && m.action !== 'message')?.action || '';
      if (stageSlot && !initialStage && latestStage && APP_STAGE_BADGES[latestStage]) {
        stageSlot.innerHTML = APP_STAGE_BADGES[latestStage];
      }
      // Show previous rejection reason banner clearly for both reviewer & applicant
      const prevRejectMsg = msgs.slice().reverse().find((m) => m.action === 'reject');
      const prevRejectReason = String(prevRejectMsg?.message || iss?.payload?.previousRejectReason || '').trim();
      const cardEl = listBox.closest('.req-item-card');
      const bodyWrap = cardEl?.querySelector('.req-card-body-wrap') || cardEl;
      if (bodyWrap && prevRejectReason) {
        let banner = bodyWrap.querySelector(`[data-prev-reject-banner="${iss.number}"]`);
        if (!banner) {
          banner = document.createElement('div');
          banner.setAttribute('data-prev-reject-banner', String(iss.number));
          banner.className = 'alert alert-err';
          banner.style.fontSize = '12px';
          banner.style.padding = '8px 11px';
          banner.innerHTML = `<strong>Причина предыдущего отказа:</strong> ${escapeHtml(prevRejectReason)}`;
          const chatBox = bodyWrap.querySelector('.app-chat-box');
          if (chatBox) bodyWrap.insertBefore(banner, chatBox);
          else bodyWrap.appendChild(banner);
        }
      }
    }

    const sendBtn = containerEl.querySelector(`[data-app-chat-send="${iss.number}"]`);
    const inp = containerEl.querySelector(`[data-app-chat-input="${iss.number}"]`);
    if (sendBtn && inp) {
      sendBtn.addEventListener('click', async () => {
        const lockKey = `chat:${iss.number}`;
        if (state.inFlightAppActions.has(lockKey)) return;
        const text = inp.value.trim();
        if (!text) { showToast('Введите сообщение'); return; }
        state.inFlightAppActions.add(lockKey);
        sendBtn.disabled = true; sendBtn.textContent = '...';
        try {
          const chatResp = await postApplicationChatMessage(iss.number, { kind, action: 'message', role: viewerRole, message: text });
          inp.value = '';
          if (chatResp?.request?.payload) iss.payload = chatResp.request.payload;
          if (chatResp?.notified) {
            showToast('Сообщение отправлено! Уведомление доставлено в Telegram.');
          } else if (chatResp?.notifyError) {
            showToast(`Сохранено в приватном чате. Telegram: ${chatResp.notifyError} (нужно нажать /start в боте)`, 5200);
          } else {
            showToast('Сообщение отправлено в приватный чат.');
          }
          const updated = await fetchApplicationChatMessages(iss);
          if (listBox) {
            listBox.innerHTML = renderApplicationChatHtml(updated);
            listBox.scrollTop = listBox.scrollHeight;
            listBox.dataset.lastChatSig = updated.map((m) => `${m.id || ''}:${m.at || ''}:${m.action || ''}:${m.message || ''}`).join('|');
          }
        } catch (err) { showToast(`Ошибка отправки: ${err.message}`); }
        finally {
          state.inFlightAppActions.delete(lockKey);
          sendBtn.disabled = false;
          sendBtn.innerHTML = `${UI_ICONS.send}<span>Отправить</span>`;
        }
      });
    }

    // Reviewer status actions: needs_revision & clarification (auto-collapses & moves card to Waiting tab!)
    for (const act of ['needs_revision', 'clarification']) {
      const actBtn = containerEl.querySelector(`[data-app-act="${act}"][data-app-iss="${iss.number}"]`);
      if (actBtn) {
        actBtn.addEventListener('click', async () => {
          const lockKey = `req:${iss.number}`;
          if (state.inFlightAppActions.has(lockKey)) return;
          const text = (inp?.value || '').trim();
          if (!text) {
            showToast(act === 'needs_revision' ? 'Напишите в поле чата ниже, что нужно доработать' : 'Напишите в поле чата ниже ваш вопрос заявителю');
            inp?.focus();
            return;
          }
          state.inFlightAppActions.add(lockKey);
          const card = actBtn.closest('.req-item-card');
          const allBtns = card ? Array.from(card.querySelectorAll('button')) : [actBtn];
          allBtns.forEach((b) => { b.disabled = true; });
          try {
            await postApplicationChatMessage(iss.number, { kind, action: act, role: 'reviewer', message: text });
            if (inp) inp.value = '';
            setReqCollapsed(iss.number, true);
            showToast(act === 'needs_revision'
              ? 'Отправлено на доработку! Заявка свёрнута и перенесена в «На доработке / Пояснения».'
              : 'Запрос пояснений отправлен! Заявка свёрнута и перенесена в «На доработке / Пояснения».');
            if (typeof onReload === 'function') onReload();
          } catch (err) {
            showToast(`Ошибка: ${err.message}`);
            allBtns.forEach((b) => { b.disabled = false; });
          } finally {
            state.inFlightAppActions.delete(lockKey);
          }
        });
      }
    }

    // Live real-time polling for visible private chats (every 4.5s, without reloading the page)
    if (listBox && iss?.number) {
      const chatKey = `${kind}:${iss.number}`;
      if (window.__dmAppChatPollers && window.__dmAppChatPollers[chatKey]) {
        clearInterval(window.__dmAppChatPollers[chatKey]);
      }
      window.__dmAppChatPollers = window.__dmAppChatPollers || {};
      const computeSig = (arr) => (Array.isArray(arr) ? arr : [])
        .map((m) => `${m.id || ''}:${m.at || ''}:${m.action || ''}:${m.message || ''}`)
        .join('|');
      const initialMsgs = Array.isArray(iss?.payload?.chat) ? iss.payload.chat : [];
      if (initialMsgs.length) listBox.dataset.lastChatSig = computeSig(initialMsgs);

      window.__dmAppChatPollers[chatKey] = setInterval(async () => {
        if (!listBox.isConnected) {
          clearInterval(window.__dmAppChatPollers[chatKey]);
          delete window.__dmAppChatPollers[chatKey];
          return;
        }
        const isMiniAppView = document.body.classList.contains('tg-miniapp') || Boolean(window.Telegram?.WebApp?.initData);
        if (!isMiniAppView && document.visibilityState !== 'visible') return;
        if (state.inFlightAppActions.has(`chat:${iss.number}`) || state.inFlightAppActions.has(`req:${iss.number}`)) return;
        try {
          const fresh = await fetchApplicationChatMessages(iss, { live: true });
          const nextSig = computeSig(fresh);
          if (!nextSig || nextSig === listBox.dataset.lastChatSig) return;
          const nearBottom = (listBox.scrollHeight - listBox.scrollTop - listBox.clientHeight) < 48;
          listBox.dataset.lastChatSig = nextSig;
          listBox.innerHTML = renderApplicationChatHtml(fresh);
          if (nearBottom) listBox.scrollTop = listBox.scrollHeight;
          const cardElLive = listBox.closest('.req-item-card');
          if (!cardElLive || !cardElLive.classList.contains('is-collapsed')) {
            markRequestChatAlertsRead(iss.number, fresh);
          }
          const prevStage = listBox.dataset.lastStage || getRequestStageFromIssue(iss) || '';
          const latestStage = fresh.slice().reverse().find((m) => m.action && m.action !== 'message')?.action || '';
          const effectiveStage = latestStage || getRequestStageFromIssue(iss) || '';
          listBox.dataset.lastStage = effectiveStage;
          if (stageSlot && effectiveStage && APP_STAGE_BADGES[effectiveStage]) {
            stageSlot.innerHTML = APP_STAGE_BADGES[effectiveStage];
          }
          if (viewerRole === 'applicant' && effectiveStage !== prevStage && typeof onReload === 'function') {
            if (kind === 'source-request' && effectiveStage === 'needs_revision') {
              const revBox = listBox.closest('.req-item-card')?.querySelector('[data-src-revision-box]');
              const activeInRev = revBox && revBox.contains(document.activeElement);
              if (!activeInRev) onReload();
            } else if (effectiveStage === 'reject' && iss.state === 'closed') {
              onReload();
            }
          }
          refreshPortalPriorityAlerts().catch(() => {});
        } catch {}
      }, 3500);

      if (!window.__dmAppChatFocusBound) {
        window.__dmAppChatFocusBound = true;
        const wakeChats = () => {
          const pollers = window.__dmAppChatPollers || {};
          Object.keys(pollers).forEach((k) => {
            if (!state.token || !state.user) return;
          });
          if (state.token && state.user) refreshPortalPriorityAlerts().catch(() => {});
        };
        window.addEventListener('focus', wakeChats);
        window.addEventListener('pageshow', wakeChats);
      }
    }
  }

  function renderRequestFilterTabsHtml(barId, activeTab, counts) {
    const bar = $(barId);
    if (!bar) return;
    const tabs = [
      { id: 'active', label: 'Новые / в работе', count: counts.active },
      { id: 'waiting', label: 'На доработке / Пояснения', count: counts.waiting },
      { id: 'history', label: 'История', count: counts.history },
    ];
    bar.innerHTML = tabs.map((t) => `
      <button class="req-filter-tab${activeTab === t.id ? ' active' : ''}" data-req-tab="${t.id}" type="button">
        <span>${t.label}</span>
        <span class="req-tab-cnt">${t.count}</span>
      </button>
    `).join('');
  }

  function bindCommonRequestCardControls(listEl, kind, onReload) {
    // Collapse / Expand toggle
    listEl.querySelectorAll('[data-toggle-collapse-req]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const issNum = btn.getAttribute('data-toggle-collapse-req');
        const card = btn.closest('.req-item-card');
        if (!card || !issNum) return;
        const willCollapse = !card.classList.contains('is-collapsed');
        card.classList.toggle('is-collapsed', willCollapse);
        setReqCollapsed(issNum, willCollapse);
        btn.textContent = willCollapse ? 'Развернуть ▾' : 'Свернуть ▴';
        if (!willCollapse) {
          markRequestChatAlertsRead(issNum);
        }
      });
    });

    // Move to History (archive without rejection spam)
    listEl.querySelectorAll('[data-archive-req-iss]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const issNum = btn.getAttribute('data-archive-req-iss');
        const lockKey = `req:${issNum}`;
        if (state.inFlightAppActions.has(lockKey)) return;
        state.inFlightAppActions.add(lockKey);
        const card = btn.closest('.req-item-card');
        const allBtns = card ? Array.from(card.querySelectorAll('button')) : [btn];
        allBtns.forEach((b) => { b.disabled = true; });
        try {
          await manageApplicationIssue(issNum, {
            kind,
            state: 'closed',
            stateReason: 'completed',
            addLabels: ['status:archived'],
            removeLabels: ['status:needs-revision', 'status:clarification', 'status:resubmitted'],
          });
          setReqCollapsed(issNum, true);
          showToast(`Заявка #${issNum} перемещена в историю.`);
          onReload();
        } catch (err) {
          showToast(`Ошибка: ${err.message}`);
          allBtns.forEach((b) => { b.disabled = false; });
        } finally {
          state.inFlightAppActions.delete(lockKey);
        }
      });
    });

    // Reopen from History back to Active
    listEl.querySelectorAll('[data-reopen-req-iss]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const issNum = btn.getAttribute('data-reopen-req-iss');
        const lockKey = `req:${issNum}`;
        if (state.inFlightAppActions.has(lockKey)) return;
        state.inFlightAppActions.add(lockKey);
        const card = btn.closest('.req-item-card');
        const allBtns = card ? Array.from(card.querySelectorAll('button')) : [btn];
        allBtns.forEach((b) => { b.disabled = true; });
        try {
          await manageApplicationIssue(issNum, {
            kind,
            state: 'open',
            removeLabels: ['status:archived', 'status:rejected', 'status:approved', 'status:needs-revision', 'status:clarification'],
          });
          setReqCollapsed(issNum, false);
          showToast(`Заявка #${issNum} возвращена в работу.`);
          onReload();
        } catch (err) {
          showToast(`Ошибка: ${err.message}`);
          allBtns.forEach((b) => { b.disabled = false; });
        } finally {
          state.inFlightAppActions.delete(lockKey);
        }
      });
    });

    // Delete request permanently (2-click confirm, safe in Mini App & browser)
    listEl.querySelectorAll('[data-delete-req-iss]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const issNum = btn.getAttribute('data-delete-req-iss');
        if (btn.dataset.armed !== '1') {
          btn.dataset.armed = '1';
          btn.innerHTML = `${UI_ICONS.trash}<span>Точно удалить?</span>`;
          setTimeout(() => {
            if (btn.isConnected && btn.dataset.armed === '1' && !btn.disabled) {
              delete btn.dataset.armed;
              btn.innerHTML = `${UI_ICONS.trash}<span>Удалить</span>`;
            }
          }, 4500);
          return;
        }
        delete btn.dataset.armed;
        const lockKey = `req:${issNum}`;
        if (state.inFlightAppActions.has(lockKey)) return;
        state.inFlightAppActions.add(lockKey);
        const card = btn.closest('.req-item-card');
        const allBtns = card ? Array.from(card.querySelectorAll('button')) : [btn];
        allBtns.forEach((b) => { b.disabled = true; });
        try {
          await manageApplicationIssue(issNum, {
            kind,
            state: 'closed',
            stateReason: 'not_planned',
            addLabels: ['status:deleted'],
          });
          showToast(`Заявка #${issNum} удалена.`);
          onReload();
        } catch (err) {
          showToast(`Ошибка удаления: ${err.message}`);
          allBtns.forEach((b) => { b.disabled = false; });
          btn.innerHTML = `${UI_ICONS.trash}<span>Удалить</span>`;
        } finally {
          state.inFlightAppActions.delete(lockKey);
        }
      });
    });
  }

  async function loadMyApplications(kind) {
    const isRole = kind === 'role-request';
    const cardEl = $(isRole ? 'myRoleRequestsCard' : 'mySourceRequestsCard');
    const listEl = $(isRole ? 'myRoleRequestsList' : 'mySourceRequestsList');
    if (!cardEl || !listEl) return;
    if (!state.token || !state.user) {
      cardEl.classList.add('hidden');
      listEl.innerHTML = '';
      if (!isRole) syncSourceRequestBtnVisibility([]);
      return;
    }

    try {
      const rawIssues = state.vpsMode
        ? await vpsApi(`/api/vps/requests?kind=${kind}&mine=1`)
        : (usePrivateRequestsApi()
          ? (await privateReqApi(`/api/private-requests?kind=${kind}&mine=1`)).requests
          : await ghApi(`/repos/${state.repoFull}/issues?state=all&labels=${kind}&per_page=40`));
      const myLoginLow = String(state.user.login || '').toLowerCase();
      const myTgId = String(state.user?.telegramId || '').replace(/\D/g, '');
      const markerRx = isRole ? /<!--\s*DM_ROLE_REQUEST\s*([\s\S]*?)\s*-->/ : /<!--\s*DM_SOURCE_REQUEST\s*([\s\S]*?)\s*-->/;

      // STRICT PRIVACY: filter strictly to non-deleted applications owned by the logged-in user!
      const mineAll = (Array.isArray(rawIssues) ? rawIssues : []).filter((iss) => {
        if (!iss || iss.pull_request || isRequestDeleted(iss)) return false;
        if (usePrivateRequestsApi() || state.vpsMode) return true;
        let applicant = String(iss.payload?.applicant || iss.user?.login || '').toLowerCase();
        const m = String(iss.body || '').match(markerRx);
        if (m) { try { const p = JSON.parse(m[1]); if (p?.applicant) applicant = String(p.applicant).toLowerCase(); } catch {} }
        const appTg = String(iss.payload?.applicantTelegramId || '').replace(/\D/g, '');
        return applicant === myLoginLow || (myTgId && appTg && appTg === myTgId);
      });

      if (isRole) {
        state.myRoleRequestsCache = mineAll;
        syncRoleApplyCardVisibility(mineAll);
      } else {
        state.mySourceRequestsCache = mineAll;
        syncSourceRequestBtnVisibility(mineAll);
      }

      const mine = mineAll.filter((iss) => !(iss.state === 'closed' && getRequestStageFromIssue(iss) === 'reject'));

      if (!mine.length) {
        cardEl.classList.add('hidden');
        listEl.innerHTML = '';
        if (!isRole) syncSourceRequestBtnVisibility(mineAll);
        return;
      }

      cardEl.classList.remove('hidden');
      listEl.innerHTML = mine.map((iss) => {
        const m = String(iss.body || '').match(markerRx);
        let p = iss.payload || {};
        if (m) { try { p = { ...p, ...JSON.parse(m[1]) }; } catch {} }
        const isClosed = iss.state === 'closed';
        return `
          <div class="req-item-card">
            <div class="req-item-top">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong>${escapeHtml(isRole ? `Заявка на роль: ${p.roleId || ''}` : (p.name || iss.title))}</strong>
                <span class="badge ${isClosed ? 'badge-gray' : 'badge-green'}">${isClosed ? 'Закрыта' : 'На рассмотрении'}</span>
                <span data-app-stage-slot="${iss.number}"></span>
              </div>
              <span class="muted" style="font-size:11.5px;">#${iss.number} · ${formatDate(iss.created_at)}</span>
            </div>
            ${!isRole && p.url ? `<div class="muted" style="font-size:11.5px;word-break:break-all;">URL: ${linkifySafeHtml(p.url)}</div>` : ''}
            ${!isRole && !isClosed && getRequestStageFromIssue(iss) === 'needs_revision' ? `
              <div class="src-revision-box" data-src-revision-box="${iss.number}">
                <div class="src-revision-title">Исправить заявку и отправить на повторную проверку</div>
                <div class="create-grid-2">
                  <label class="field-modern">
                    <span class="field-label">Название списка</span>
                    <input class="input input-sm" type="text" data-rev-name="${iss.number}" value="${escapeHtml(p.name || '')}" />
                  </label>
                  <label class="field-modern">
                    <span class="field-label">Прямая RAW-ссылка (.txt / .csv / .json)</span>
                    <input class="input input-sm" type="url" data-rev-url="${iss.number}" value="${escapeHtml(p.url || '')}" />
                  </label>
                  <label class="field-modern">
                    <span class="field-label">Репозиторий / сайт</span>
                    <input class="input input-sm" type="url" data-rev-repo="${iss.number}" value="${escapeHtml(p.repoUrl || '')}" />
                  </label>
                  <label class="field-modern">
                    <span class="field-label">Контакт Telegram</span>
                    <input class="input input-sm" type="text" data-rev-contact="${iss.number}" value="${escapeHtml(p.contact || '')}" />
                  </label>
                </div>
                <label class="field-modern" style="margin-top:8px;">
                  <span class="field-label">Описание / что исправлено</span>
                  <textarea class="input input-sm textarea" rows="2" data-rev-desc="${iss.number}">${escapeHtml(p.desc || '')}</textarea>
                </label>
                <label class="src-rules-agree" style="margin-top:8px;">
                  <input type="checkbox" data-rev-agree="${iss.number}" required />
                  <span>Подтверждаю, что в списке указаны <strong>причина бана</strong> и <strong>ссылка на доказательство</strong></span>
                </label>
                <div style="display:flex;justify-content:flex-end;margin-top:8px;">
                  <button class="btn btn-primary btn-xs" type="button" data-rev-submit="${iss.number}">Отправить исправленную заявку</button>
                </div>
              </div>
            ` : ''}
            <div class="app-chat-box">
              <div class="app-chat-head">
                <span>Приватный чат с администрацией</span>
                <span class="muted">Live-обновление · Telegram и расширение</span>
              </div>
              <div class="app-chat-list" data-app-chat-list="${iss.number}"><div class="muted" style="font-size:11.5px;">Загрузка переписки...</div></div>
              ${!isClosed ? `
              <div class="app-chat-reply-row">
                <input class="input input-sm" style="flex:1;min-width:180px;" type="text" data-app-chat-input="${iss.number}" placeholder="Напишите пояснение или ответ проверяющему..." />
                <button class="btn btn-primary btn-xs" data-app-chat-send="${iss.number}" type="button">${UI_ICONS.send}<span>Отправить</span></button>
              </div>
              ` : '<div class="muted" style="font-size:11.5px;">Заявка закрыта — переписка доступна только для чтения.</div>'}
            </div>
          </div>
        `;
      }).join('');

      for (const iss of mine) {
        hydrateAndBindAppChat(listEl, iss, 'applicant', () => loadMyApplications(kind), kind);
      }

      if (!isRole) {
        listEl.querySelectorAll('[data-rev-submit]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const issNum = btn.getAttribute('data-rev-submit');
            const lockKey = `rev:${issNum}`;
            if (state.inFlightAppActions.has(lockKey)) return;
            const revName = (listEl.querySelector(`[data-rev-name="${issNum}"]`)?.value || '').trim();
            const revUrl = (listEl.querySelector(`[data-rev-url="${issNum}"]`)?.value || '').trim();
            const revRepo = (listEl.querySelector(`[data-rev-repo="${issNum}"]`)?.value || '').trim();
            const revContact = (listEl.querySelector(`[data-rev-contact="${issNum}"]`)?.value || '').trim();
            const revDesc = (listEl.querySelector(`[data-rev-desc="${issNum}"]`)?.value || '').trim();
            const agreed = Boolean(listEl.querySelector(`[data-rev-agree="${issNum}"]`)?.checked);
            if (!revName || !/^https?:\/\//i.test(revUrl)) {
              showToast('Укажите корректное название и прямую ссылку (https://...)');
              return;
            }
            if (!agreed) {
              showToast('Подтвердите обязательные правила (причина бана и ссылка на доказательство)');
              return;
            }
            state.inFlightAppActions.add(lockKey);
            btn.disabled = true; btn.textContent = 'Отправка...';
            try {
              const resp = await postApplicationChatMessage(issNum, {
                kind: 'source-request',
                action: 'resubmit',
                role: 'applicant',
                message: `Заявка скорректирована и отправлена на повторную проверку.\nНовый URL: ${revUrl}${revDesc ? `\nОписание: ${revDesc}` : ''}`,
                updatedUrl: revUrl,
                updatedName: revName,
                updatedRepoUrl: revRepo,
                updatedContact: revContact,
                updatedDesc: revDesc,
              });
              await manageApplicationIssue(issNum, {
                kind: 'source-request',
                state: 'open',
                addLabels: ['status:resubmitted'],
                removeLabels: ['status:needs-revision', 'status:clarification', 'status:archived'],
              }).catch(() => {});
              if (resp?.notified) showToast('Исправленная заявка отправлена! Уведомление доставлено в Telegram.');
              else showToast('Исправленная заявка отправлена на повторную проверку.');
              await loadMyApplications('source-request');
              if (state.canApproveSourceRequests) loadPendingSourceRequests();
              refreshPortalPriorityAlerts();
            } catch (err) {
              showToast(`Ошибка: ${err.message}`);
              btn.disabled = false;
              btn.textContent = 'Отправить исправленную заявку';
            } finally {
              state.inFlightAppActions.delete(lockKey);
            }
          });
        });
      }
    } catch (err) {
      if (usePrivateRequestsApi()) {
        cardEl.classList.remove('hidden');
        const isOldServer = Number(err?.status) === 404 || /^not found/i.test(String(err?.message || '').trim());
        listEl.innerHTML = isOldServer
          ? '<div class="alert" style="font-size:12px;">Раздел заявок сейчас временно недоступен — идёт обновление. Попробуйте зайти чуть позже.</div>'
          : '<div class="alert" style="font-size:12px;">Не удалось загрузить заявки. Попробуйте обновить страницу чуть позже.</div>';
      } else {
        cardEl.classList.add('hidden');
      }
    }
  }

  async function checkLegacyPublicRequestsButton() {
    const btns = [$('migrateLegacyReqsBtn'), $('migrateLegacySrcReqsBtn')].filter(Boolean);
    if (!btns.length) return;
    if (!usePrivateRequestsApi() || !state.canManageRoles) {
      btns.forEach((b) => b.classList.add('hidden'));
      return;
    }
    try {
      const r = await privateReqApi('/api/admin/legacy-requests-count', { method: 'GET' });
      const cnt = Number(r?.count || 0);
      state.legacyPublicReqCount = cnt;
      btns.forEach((b) => {
        b.classList.toggle('hidden', cnt <= 0);
        b.textContent = `Скрыть старые заявки (${cnt})`;
      });
    } catch {
      btns.forEach((b) => b.classList.add('hidden'));
    }
  }

  async function runLegacyRequestsMigration(btnEl) {
    if (!usePrivateRequestsApi() || !state.canManageRoles) return;
    if (btnEl && btnEl.dataset.armed !== '1') {
      btnEl.dataset.armed = '1';
      btnEl.textContent = 'Точно перенести и очистить?';
      setTimeout(() => {
        if (btnEl.isConnected && btnEl.dataset.armed === '1' && !btnEl.disabled) {
          delete btnEl.dataset.armed;
          btnEl.textContent = `Скрыть старые заявки (${state.legacyPublicReqCount || ''})`;
        }
      }, 5000);
      return;
    }
    if (btnEl) { delete btnEl.dataset.armed; btnEl.disabled = true; btnEl.textContent = 'Перенос...'; }
    try {
      const res = await privateReqApi('/api/admin/migrate-legacy-requests', { method: 'POST', body: '{}' });
      showToast(`Готово! Перенесено заявок: ${res.migrated}, удалено публичных комментов: ${res.wipedComments}.`);
      checkLegacyPublicRequestsButton();
      loadPendingRoleRequests();
      loadPendingSourceRequests();
      refreshPortalPriorityAlerts();
    } catch (err) {
      showToast(`Ошибка переноса: ${err.message}`);
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  }

  async function loadPendingRoleRequests() {
    const cardEl = $('pendingRoleRequestsCard');
    const listEl = $('pendingRoleRequestsList');
    if (!listEl) return;
    if (!state.canApproveRoleRequests) {
      cardEl?.classList.add('hidden');
      listEl.innerHTML = '';
      return;
    }
    cardEl?.classList.remove('hidden');
    listEl.innerHTML = '<div class="muted">Загрузка заявок...</div>';
    try {
      const issues = state.vpsMode
        ? await vpsApi('/api/vps/requests?kind=role-request&state=all')
        : (usePrivateRequestsApi()
          ? (await privateReqApi('/api/private-requests?kind=role-request&state=all')).requests
          : await ghApi(`/repos/${state.repoFull}/issues?state=all&labels=role-request&per_page=60`));
      await checkLegacyPublicRequestsButton().catch(() => {});
      const allItems = (Array.isArray(issues) ? issues : []).filter((i) => i && !i.pull_request && !isRequestDeleted(i));

      const buckets = { active: [], waiting: [], history: [] };
      for (const iss of allItems) {
        buckets[getRequestBucket(iss)].push(iss);
      }
      if (!Object.prototype.hasOwnProperty.call(buckets, state.roleReqsTab)) {
        state.roleReqsTab = 'active';
      }
      state.pendingRoleReqCount = buckets.active.length + buckets.waiting.length;
      updateAdminRequestBadges();

      renderRequestFilterTabsHtml('roleReqsFilterBar', state.roleReqsTab, {
        active: buckets.active.length,
        waiting: buckets.waiting.length,
        history: buckets.history.length,
      });
      $('roleReqsFilterBar')?.querySelectorAll('[data-req-tab]').forEach((tBtn) => {
        tBtn.addEventListener('click', () => {
          state.roleReqsTab = tBtn.getAttribute('data-req-tab') || 'active';
          loadPendingRoleRequests();
        });
      });

      const items = buckets[state.roleReqsTab] || [];
      if (!items.length) {
        const legacyHint = (state.roleReqsTab === 'active' && state.legacyPublicReqCount > 0 && state.canManageRoles)
          ? `<div class="alert" style="margin-top:8px;font-size:12px;">Найдено старых заявок на GitHub: <strong>${state.legacyPublicReqCount}</strong>. Нажмите <strong>«Скрыть старые заявки (${state.legacyPublicReqCount})»</strong> выше, чтобы перенести их в приватное хранилище и очистить публичные комментарии.</div>`
          : '';
        const emptyMsg = state.roleReqsTab === 'active'
          ? 'Новых открытых заявок на роли сейчас нет.'
          : (state.roleReqsTab === 'waiting' ? 'Нет заявок на доработке или ожидающих пояснений.' : 'История заявок на роли пуста.');
        listEl.innerHTML = `<div class="muted">${emptyMsg}</div>${legacyHint}`;
        return;
      }

      listEl.innerHTML = items.map((iss) => {
        const m = String(iss.body || '').match(/<!--\s*DM_ROLE_REQUEST\s*([\s\S]*?)\s*-->/);
        let p = { applicant: iss.user?.login || 'user', roleId: 'trusted', telegram: '', reason: iss.body || '' };
        if (m) { try { p = { ...p, ...JSON.parse(m[1]) }; } catch {} }
        if (iss.payload && typeof iss.payload === 'object') {
          p = { ...p, ...iss.payload };
        }
        const def = getRoleDefById(p.roleId);
        const targetIsAdmin = String(p.roleId || '').toLowerCase() === 'admin';
        const canApprove = state.canManageRoles || (state.canApproveRoleRequests && !targetIsAdmin);
        const bucket = getRequestBucket(iss);
        const collapsed = isReqCollapsed(iss.number, bucket);
        const isHistory = bucket === 'history';
        const stage = getRequestStageFromIssue(iss);
        return `
          <div class="req-item-card${collapsed ? ' is-collapsed' : ''}${isHistory ? ' is-history' : ''}" data-req-card="${iss.number}">
            <div class="req-item-top">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <img class="mini-avatar" src="https://github.com/${encodeURIComponent(p.applicant)}.png?size=48" alt="" />
                <strong>@${escapeHtml(p.applicant)}</strong>
                <span class="muted">→</span>
                ${def ? renderRoleBadgeHtml(def, true) : `<span class="badge badge-gray">${escapeHtml(p.roleId)}</span>`}
                ${p.telegram ? `<span class="badge badge-blue">TG: ${escapeHtml(p.telegram)}</span>` : ''}
                <span data-app-stage-slot="${iss.number}">${stage && APP_STAGE_BADGES[stage] ? APP_STAGE_BADGES[stage] : ''}</span>
              </div>
              <div class="req-top-right">
                <button class="btn btn-secondary btn-xs" data-toggle-collapse-req="${iss.number}" type="button">${collapsed ? 'Развернуть ▾' : 'Свернуть ▴'}</button>
                <a class="link" style="font-size:11.5px;" href="${escapeHtml(iss.html_url)}" target="_blank" rel="noopener noreferrer">Issue #${iss.number} ↗</a>
              </div>
            </div>
            <div class="req-card-body-wrap">
              <div class="req-item-body">${linkifySafeHtml(p.reason || '')}</div>
              <div class="req-item-actions" style="flex-wrap:wrap;">
                ${!isHistory ? (canApprove
                  ? `<button class="btn btn-success btn-xs" data-approve-role-iss="${iss.number}" data-req-user="${escapeHtml(p.applicant)}" data-req-role="${escapeHtml(p.roleId)}" type="button">${UI_ICONS.check}<span>Одобрить и выдать</span></button>
                     <button class="btn btn-secondary btn-xs" data-app-act="clarification" data-app-iss="${iss.number}" type="button">Запросить пояснения</button>
                     <button class="btn btn-secondary btn-xs" data-app-act="needs_revision" data-app-iss="${iss.number}" type="button">На доработку</button>
                     <button class="btn btn-secondary btn-xs" data-archive-req-iss="${iss.number}" type="button" title="Переместить заявку в историю без отправки уведомления об отказе">${UI_ICONS.archive}<span>В историю</span></button>
                     <button class="btn btn-danger btn-xs" data-reject-role-iss="${iss.number}" type="button">${UI_ICONS.xCircle}<span>Отклонить</span></button>
                     <button class="btn btn-danger btn-xs" data-delete-req-iss="${iss.number}" type="button">${UI_ICONS.trash}<span>Удалить</span></button>`
                  : '<span class="badge badge-gray">Нет прав выдавать эту роль</span>')
                : `<button class="btn btn-secondary btn-xs" data-reopen-req-iss="${iss.number}" type="button">${UI_ICONS.reopen}<span>Вернуть в работу</span></button>
                   <button class="btn btn-danger btn-xs" data-delete-req-iss="${iss.number}" type="button">${UI_ICONS.trash}<span>Удалить</span></button>`}
              </div>
              <div class="app-chat-box">
                <div class="app-chat-head">
                  <span>Внутренний чат с @${escapeHtml(p.applicant)}</span>
                  <span class="muted">Приватно · уведомление уйдёт в Telegram и расширение</span>
                </div>
                <div class="app-chat-list" data-app-chat-list="${iss.number}"><div class="muted" style="font-size:11.5px;">Загрузка чата...</div></div>
                ${!isHistory ? `
                <div class="app-chat-reply-row">
                  <input class="input input-sm" style="flex:1;min-width:180px;" type="text" data-app-chat-input="${iss.number}" placeholder="Комментарий, запрос пояснений или причина решения..." />
                  <button class="btn btn-primary btn-xs" data-app-chat-send="${iss.number}" type="button">${UI_ICONS.send}<span>Отправить</span></button>
                </div>` : '<div class="muted" style="font-size:11.5px;">Заявка в истории — чат доступен только для чтения.</div>'}
              </div>
            </div>
          </div>
        `;
      }).join('');

      bindCommonRequestCardControls(listEl, 'role-request', loadPendingRoleRequests);
      for (const iss of items) {
        hydrateAndBindAppChat(listEl, iss, 'reviewer', loadPendingRoleRequests, 'role-request');
      }

      listEl.querySelectorAll('[data-approve-role-iss]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const issNum = btn.getAttribute('data-approve-role-iss');
          const lockKey = `req:${issNum}`;
          if (state.inFlightAppActions.has(lockKey)) return;
          const user = btn.getAttribute('data-req-user');
          const rId = btn.getAttribute('data-req-role');
          const note = (listEl.querySelector(`[data-app-chat-input="${issNum}"]`)?.value || '').trim();
          state.inFlightAppActions.add(lockKey);
          const card = btn.closest('.req-item-card');
          const allBtns = card ? Array.from(card.querySelectorAll('button')) : [btn];
          allBtns.forEach((b) => { b.disabled = true; });
          btn.textContent = 'Выдача...';
          try {
            const nextAssignments = { ...state.roles.assignments };
            for (const k of Object.keys(nextAssignments)) { if (k.toLowerCase() === user.toLowerCase()) delete nextAssignments[k]; }
            nextAssignments[user] = rId;
            await saveRolesChange({
              op: 'assign', targetLogin: user, roleId: rId, fromRoleRequest: true,
              nextRolesObj: { ...state.roles, assignments: nextAssignments },
              commitMsg: `chore(roles): approve role ${rId} for @${user} (issue #${issNum}) by @${state.user.login}`,
            });
            await manageApplicationIssue(issNum, {
              kind: 'role-request',
              state: 'closed',
              stateReason: 'completed',
              addLabels: ['status:approved'],
              removeLabels: ['status:needs-revision', 'status:clarification', 'status:resubmitted'],
            });
            await postApplicationChatMessage(issNum, {
              kind: 'role-request',
              action: 'approve',
              role: 'reviewer',
              message: note || `Заявка одобрена! Роль «${rId}» выдана пользователю @${user}.`,
            }).catch(() => {});
            setReqCollapsed(issNum, true);
            showToast(`Роль выдана @${user}! Заявка перенесена в историю.`);
            loadPendingRoleRequests();
          } catch (err) {
            showToast(`Ошибка: ${err.message}`);
            allBtns.forEach((b) => { b.disabled = false; });
            btn.innerHTML = `${UI_ICONS.check}<span>Одобрить и выдать</span>`;
          } finally {
            state.inFlightAppActions.delete(lockKey);
          }
        });
      });

      listEl.querySelectorAll('[data-reject-role-iss]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const issNum = btn.getAttribute('data-reject-role-iss');
          const lockKey = `req:${issNum}`;
          if (state.inFlightAppActions.has(lockKey)) return;
          const chatInp = listEl.querySelector(`[data-app-chat-input="${issNum}"]`);
          const prefill = (chatInp?.value || '').trim();
          const reason = await promptRejectReasonModal(`Отклонить заявку на роль #${issNum}`, prefill);
          if (reason === null) return;
          if (!reason) { showToast('Укажите причину отказа'); return; }
          state.inFlightAppActions.add(lockKey);
          const card = btn.closest('.req-item-card');
          const allBtns = card ? Array.from(card.querySelectorAll('button')) : [btn];
          allBtns.forEach((b) => { b.disabled = true; });
          try {
            await manageApplicationIssue(issNum, {
              kind: 'role-request',
              state: 'closed',
              stateReason: 'not_planned',
              addLabels: ['status:rejected'],
              removeLabels: ['status:needs-revision', 'status:clarification', 'status:resubmitted'],
            });
            await postApplicationChatMessage(issNum, {
              kind: 'role-request',
              action: 'reject',
              role: 'reviewer',
              message: reason,
            }).catch(() => {});
            if (chatInp) chatInp.value = '';
            setReqCollapsed(issNum, true);
            showToast('Заявка отклонена, причина отправлена заявителю.');
            loadPendingRoleRequests();
          } catch (err) {
            showToast(`Ошибка: ${err.message}`);
            allBtns.forEach((b) => { b.disabled = false; });
          } finally {
            state.inFlightAppActions.delete(lockKey);
          }
        });
      });
    } catch (err) {
      const isOldServer = Number(err?.status) === 404 || /^not found/i.test(String(err?.message || '').trim());
      const hint = isOldServer && usePrivateRequestsApi()
        ? '<div class="alert alert-err" style="margin-top:8px;font-size:12px;">Сборка сервера заявок на Vercel не обновилась до актуальной версии (маршрут приватных заявок не найден). Откройте логи последнего Error-деплоя в Vercel, исправьте причину или выполните повторный деплой после снятия лимита и проверьте <code>/health</code>.</div>'
        : '';
      listEl.innerHTML = `<div class="muted">Не удалось загрузить заявки: ${escapeHtml(err.message)}</div>${hint}`;
    }
  }

  async function loadPendingSourceRequests() {
    const cardEl = $('pendingSourceRequestsCard');
    const listEl = $('pendingSourceRequestsList');
    if (!listEl) return;
    if (!state.canApproveSourceRequests) {
      cardEl?.classList.add('hidden');
      listEl.innerHTML = '';
      return;
    }
    cardEl?.classList.remove('hidden');
    listEl.innerHTML = '<div class="muted">Загрузка заявок и проверка предложенных списков...</div>';
    try {
      const issues = state.vpsMode
        ? await vpsApi('/api/vps/requests?kind=source-request&state=all')
        : (usePrivateRequestsApi()
          ? (await privateReqApi('/api/private-requests?kind=source-request&state=all')).requests
          : await ghApi(`/repos/${state.repoFull}/issues?state=all&labels=source-request&per_page=60`));
      await checkLegacyPublicRequestsButton().catch(() => {});
      const allItems = (Array.isArray(issues) ? issues : []).filter((i) => i && !i.pull_request && !isRequestDeleted(i));

      const buckets = { active: [], waiting: [], history: [] };
      for (const iss of allItems) {
        buckets[getRequestBucket(iss)].push(iss);
      }
      if (!Object.prototype.hasOwnProperty.call(buckets, state.sourceReqsTab)) {
        state.sourceReqsTab = 'active';
      }
      state.pendingSourceReqCount = buckets.active.length + buckets.waiting.length;
      updateAdminRequestBadges();

      renderRequestFilterTabsHtml('sourceReqsFilterBar', state.sourceReqsTab, {
        active: buckets.active.length,
        waiting: buckets.waiting.length,
        history: buckets.history.length,
      });
      $('sourceReqsFilterBar')?.querySelectorAll('[data-req-tab]').forEach((tBtn) => {
        tBtn.addEventListener('click', () => {
          state.sourceReqsTab = tBtn.getAttribute('data-req-tab') || 'active';
          loadPendingSourceRequests();
        });
      });

      const items = buckets[state.sourceReqsTab] || [];
      if (!items.length) {
        const legacyHint = (state.sourceReqsTab === 'active' && state.legacyPublicReqCount > 0 && state.canManageRoles)
          ? `<div class="alert" style="margin-top:8px;font-size:12px;">Найдено старых заявок на GitHub: <strong>${state.legacyPublicReqCount}</strong>. Нажмите <strong>«Скрыть старые заявки (${state.legacyPublicReqCount})»</strong> выше, чтобы перенести их в приватное хранилище и очистить публичные комментарии.</div>`
          : '';
        const emptyMsg = state.sourceReqsTab === 'active'
          ? 'Новых открытых заявок на подключение списков сейчас нет.'
          : (state.sourceReqsTab === 'waiting' ? 'Нет заявок на доработке или ожидающих пояснений.' : 'История заявок на подключение списков пуста.');
        listEl.innerHTML = `<div class="muted">${emptyMsg}</div>${legacyHint}`;
        return;
      }

      const parsedItems = items.map((iss) => {
        const m = String(iss.body || '').match(/<!--\s*DM_SOURCE_REQUEST\s*([\s\S]*?)\s*-->/);
        let p = { applicant: iss.user?.login || 'user', id: `ext_${iss.number}`, name: iss.title, url: '', repoUrl: '', contact: '', desc: '' };
        if (m) { try { p = { ...p, ...JSON.parse(m[1]) }; } catch {} }
        if (iss.payload && typeof iss.payload === 'object') p = { ...p, ...iss.payload };
        return { iss, p };
      });

      listEl.innerHTML = parsedItems.map(({ iss, p }) => {
        const bucket = getRequestBucket(iss);
        const collapsed = isReqCollapsed(iss.number, bucket);
        const isHistory = bucket === 'history';
        const stage = getRequestStageFromIssue(iss);
        return `
          <div class="req-item-card${collapsed ? ' is-collapsed' : ''}${isHistory ? ' is-history' : ''}" data-req-card="${iss.number}">
            <div class="req-item-top">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong>${escapeHtml(p.name)}</strong>
                <code>${escapeHtml(p.id)}</code>
                <span class="muted">от @${escapeHtml(p.applicant)}</span>
                ${p.contact ? `<span class="badge badge-blue">TG: ${escapeHtml(p.contact)}</span>` : ''}
                <span data-app-stage-slot="${iss.number}">${stage && APP_STAGE_BADGES[stage] ? APP_STAGE_BADGES[stage] : ''}</span>
              </div>
              <div class="req-top-right">
                <button class="btn btn-secondary btn-xs" data-toggle-collapse-req="${iss.number}" type="button">${collapsed ? 'Развернуть ▾' : 'Свернуть ▴'}</button>
                <a class="link" style="font-size:11.5px;" href="${escapeHtml(iss.html_url)}" target="_blank" rel="noopener noreferrer">Issue #${iss.number} ↗</a>
              </div>
            </div>
            <div class="req-card-body-wrap">
              <div class="muted" style="font-size:11.5px;word-break:break-all;">URL: ${linkifySafeHtml(p.url)}</div>
              <div class="req-item-body">${linkifySafeHtml(p.desc || '')}</div>

              <!-- Live Audit Box of Submitted External List -->
              <div class="src-audit-box" data-src-audit-box="${iss.number}">
                <span class="muted">Проверка файла списка (подсчёт записей с обоснованием и без)...</span>
              </div>

              <div class="req-item-actions" style="flex-wrap:wrap;">
                ${!isHistory ? `
                  <button class="btn btn-success btn-xs" data-approve-src-iss="${iss.number}" data-src-payload="${escapeHtml(JSON.stringify(p))}" type="button">${UI_ICONS.check}<span>Подключить</span></button>
                  <button class="btn btn-secondary btn-xs" data-recheck-src-iss="${iss.number}" data-recheck-url="${escapeHtml(p.url)}" type="button">Перепроверить файл</button>
                  <button class="btn btn-secondary btn-xs" data-app-act="clarification" data-app-iss="${iss.number}" type="button">Запросить пояснения</button>
                  <button class="btn btn-secondary btn-xs" data-app-act="needs_revision" data-app-iss="${iss.number}" type="button">На доработку</button>
                  <button class="btn btn-secondary btn-xs" data-archive-req-iss="${iss.number}" type="button" title="Переместить заявку в историю без отправки уведомления об отказе">${UI_ICONS.archive}<span>В историю</span></button>
                  <button class="btn btn-danger btn-xs" data-reject-src-iss="${iss.number}" type="button">${UI_ICONS.xCircle}<span>Отклонить</span></button>
                  <button class="btn btn-danger btn-xs" data-delete-req-iss="${iss.number}" type="button">${UI_ICONS.trash}<span>Удалить</span></button>
                ` : `
                  <button class="btn btn-secondary btn-xs" data-recheck-src-iss="${iss.number}" data-recheck-url="${escapeHtml(p.url)}" type="button">Проверить файл</button>
                  <button class="btn btn-secondary btn-xs" data-reopen-req-iss="${iss.number}" type="button">${UI_ICONS.reopen}<span>Вернуть в работу</span></button>
                  <button class="btn btn-danger btn-xs" data-delete-req-iss="${iss.number}" type="button">${UI_ICONS.trash}<span>Удалить</span></button>
                `}
              </div>

              <div class="app-chat-box">
                <div class="app-chat-head">
                  <span>Внутренний чат с @${escapeHtml(p.applicant)}</span>
                  <span class="muted">Приватно · уведомление уйдёт в Telegram и расширение</span>
                </div>
                <div class="app-chat-list" data-app-chat-list="${iss.number}"><div class="muted" style="font-size:11.5px;">Загрузка чата...</div></div>
                ${!isHistory ? `
                <div class="app-chat-reply-row">
                  <input class="input input-sm" style="flex:1;min-width:180px;" type="text" data-app-chat-input="${iss.number}" placeholder="Комментарий, замечания по обоснованиям или причина решения..." />
                  <button class="btn btn-primary btn-xs" data-app-chat-send="${iss.number}" type="button">${UI_ICONS.send}<span>Отправить</span></button>
                </div>` : '<div class="muted" style="font-size:11.5px;">Заявка в истории — чат доступен только для чтения.</div>'}
              </div>
            </div>
          </div>
        `;
      }).join('');

      bindCommonRequestCardControls(listEl, 'source-request', loadPendingSourceRequests);

      const runAuditFor = async (issNum, url) => {
        const box = listEl.querySelector(`[data-src-audit-box="${issNum}"]`);
        if (!box) return;
        if (!url) { box.innerHTML = '<span class="badge badge-red">Ссылка не указана</span>'; return; }
        box.innerHTML = '<span class="muted">Загрузка и анализ содержимого списка...</span>';
        try {
          const rep = await inspectSubmittedSourceUrl(url);
          box.innerHTML = renderSourceAuditHtml(rep);
        } catch (err) {
          box.innerHTML = `<span class="badge badge-red">Ошибка загрузки файла: ${escapeHtml(err.message)}</span> <span class="muted">(убедитесь, что указана прямая RAW-ссылка с CORS)</span>`;
        }
      };

      for (const { iss, p } of parsedItems) {
        const bucket = getRequestBucket(iss);
        if (!isReqCollapsed(iss.number, bucket)) {
          runAuditFor(iss.number, p.url);
        } else {
          const box = listEl.querySelector(`[data-src-audit-box="${iss.number}"]`);
          if (box) box.innerHTML = '<span class="muted">Нажмите «Перепроверить файл» или разверните карточку для проверки.</span>';
          const toggleBtn = listEl.querySelector(`[data-toggle-collapse-req="${iss.number}"]`);
          if (toggleBtn) {
            toggleBtn.addEventListener('click', () => {
              if (!toggleBtn.dataset.auditLoaded) {
                toggleBtn.dataset.auditLoaded = '1';
                runAuditFor(iss.number, p.url);
              }
            });
          }
        }
        hydrateAndBindAppChat(listEl, iss, 'reviewer', loadPendingSourceRequests, 'source-request');
      }

      listEl.querySelectorAll('[data-recheck-src-iss]').forEach((btn) => {
        btn.addEventListener('click', () => runAuditFor(btn.getAttribute('data-recheck-src-iss'), btn.getAttribute('data-recheck-url')));
      });

      listEl.querySelectorAll('[data-approve-src-iss]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const issNum = btn.getAttribute('data-approve-src-iss');
          const lockKey = `req:${issNum}`;
          if (state.inFlightAppActions.has(lockKey)) return;
          const p = JSON.parse(btn.getAttribute('data-src-payload'));
          const note = (listEl.querySelector(`[data-app-chat-input="${issNum}"]`)?.value || '').trim();
          state.inFlightAppActions.add(lockKey);
          const card = btn.closest('.req-item-card');
          const allBtns = card ? Array.from(card.querySelectorAll('button')) : [btn];
          allBtns.forEach((b) => { b.disabled = true; });
          btn.textContent = 'Подключение...';
          try {
            const cur = Array.isArray(state.config?.externalSources) ? state.config.externalSources.map((s) => ({ ...s })) : [];
            const normApproveUrl = normalizeExternalSourceUrl(p.url);
            const dupSource = cur.find((s) => normApproveUrl && normalizeExternalSourceUrl(s.url) === normApproveUrl);
            if (dupSource) {
              await manageApplicationIssue(issNum, {
                kind: 'source-request',
                state: 'closed',
                stateReason: 'completed',
                addLabels: ['status:approved'],
                removeLabels: ['status:needs-revision', 'status:clarification', 'status:resubmitted'],
              });
              await postApplicationChatMessage(issNum, {
                kind: 'source-request',
                action: 'approve',
                role: 'reviewer',
                message: note || `Эта база уже подключена под ID «${dupSource.id}» (${dupSource.name}). Дубликат не создавался.`,
              }).catch(() => {});
              setReqCollapsed(issNum, true);
              showToast(`База уже подключена под ID «${dupSource.id}» — дубликат не создан!`);
              loadPendingSourceRequests();
              return;
            }
            let slug = String(p.id || 'ext').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 28) || `ext_${issNum}`;
            if (cur.some((s) => s.id === slug)) slug = `${slug}_${issNum}`;
            cur.push({ id: slug, name: p.name, url: p.url, repoUrl: p.repoUrl || '', author: String(p.applicant || '').replace(/^@+/, '').trim(), contact: String(p.contact || '').trim(), format: 'auto', enabled: true, system: false });

            await saveConfigChange({
              externalSources: cur,
              fromSourceRequest: true,
              commitMsg: `chore(sources): approve external list "${p.name}" (issue #${issNum}) by @${state.user.login}`,
            });
            await manageApplicationIssue(issNum, {
              kind: 'source-request',
              state: 'closed',
              stateReason: 'completed',
              addLabels: ['status:approved'],
              removeLabels: ['status:needs-revision', 'status:clarification', 'status:resubmitted'],
            });
            await postApplicationChatMessage(issNum, {
              kind: 'source-request',
              action: 'approve',
              role: 'reviewer',
              message: note || `Список «${p.name}» подключён под ID ${slug}! Синхронизация и объединение запустятся автоматически.`,
            }).catch(() => {});
            setReqCollapsed(issNum, true);
            showToast(`Список «${p.name}» подключён! Заявка перенесена в историю.`);
            renderExternalSourcesManager();
            triggerExternalSourcesSync(slug, null, { silent: true }).catch(() => {});
            loadPendingSourceRequests();
          } catch (err) {
            showToast(`Ошибка: ${err.message}`);
            allBtns.forEach((b) => { b.disabled = false; });
            btn.innerHTML = `${UI_ICONS.check}<span>Подключить</span>`;
          } finally {
            state.inFlightAppActions.delete(lockKey);
          }
        });
      });

      listEl.querySelectorAll('[data-reject-src-iss]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const issNum = btn.getAttribute('data-reject-src-iss');
          const lockKey = `req:${issNum}`;
          if (state.inFlightAppActions.has(lockKey)) return;
          const chatInp = listEl.querySelector(`[data-app-chat-input="${issNum}"]`);
          const prefill = (chatInp?.value || '').trim();
          const reason = await promptRejectReasonModal(`Отклонить заявку на список #${issNum}`, prefill);
          if (reason === null) return;
          if (!reason) { showToast('Укажите причину отказа'); return; }
          state.inFlightAppActions.add(lockKey);
          const card = btn.closest('.req-item-card');
          const allBtns = card ? Array.from(card.querySelectorAll('button')) : [btn];
          allBtns.forEach((b) => { b.disabled = true; });
          try {
            await manageApplicationIssue(issNum, {
              kind: 'source-request',
              state: 'closed',
              stateReason: 'not_planned',
              addLabels: ['status:rejected'],
              removeLabels: ['status:needs-revision', 'status:clarification', 'status:resubmitted'],
            });
            await postApplicationChatMessage(issNum, {
              kind: 'source-request',
              action: 'reject',
              role: 'reviewer',
              message: reason,
            }).catch(() => {});
            if (chatInp) chatInp.value = '';
            setReqCollapsed(issNum, true);
            showToast('Заявка отклонена, причина отправлена заявителю.');
            loadPendingSourceRequests();
          } catch (err) {
            showToast(`Ошибка: ${err.message}`);
            allBtns.forEach((b) => { b.disabled = false; });
          } finally {
            state.inFlightAppActions.delete(lockKey);
          }
        });
      });
    } catch (err) {
      const isOldServer = Number(err?.status) === 404 || /^not found/i.test(String(err?.message || '').trim());
      const hint = isOldServer && usePrivateRequestsApi()
        ? '<div class="alert alert-err" style="margin-top:8px;font-size:12px;">Сборка сервера заявок на Vercel не обновилась до актуальной версии (маршрут приватных заявок не найден). Откройте логи последнего Error-деплоя в Vercel, исправьте причину или выполните повторный деплой после снятия лимита и проверьте <code>/health</code>.</div>'
        : '';
      listEl.innerHTML = `<div class="muted">Не удалось загрузить заявки: ${escapeHtml(err.message)}</div>${hint}`;
    }
  }

  // ---------------------------------------------------------------------------
  // VIEW 8: 5-Tab Management Hub (Roles, Constructor, Categories, Sources, Settings)
  // ---------------------------------------------------------------------------
  function buildSyncedRolesPayload(nextRolesObj) {
    const admins = []; const moderators = []; const trusted = [];
    const defMap = new Map(nextRolesObj.roleDefinitions.map((d) => [d.id, d]));
    for (const [u, rId] of Object.entries(nextRolesObj.assignments || {})) {
      const def = defMap.get(rId);
      if (!def) continue;
      if (def.canManageRoles) { admins.push(u); trusted.push(u); }
      else if (def.canDecideBans) { moderators.push(u); trusted.push(u); }
      else if (def.voteWeight > 1) { trusted.push(u); }
    }
    return {
      owner: nextRolesObj.owner || 'DonMatteoVPN',
      roleDefinitions: nextRolesObj.roleDefinitions,
      assignments: nextRolesObj.assignments,
      admins: Array.from(new Set(admins)),
      moderators: Array.from(new Set(moderators)),
      trusted: Array.from(new Set(trusted)),
    };
  }

  async function saveRolesChange({ op, targetLogin, roleId, fromRoleRequest = false, nextRolesObj, commitMsg }) {
    if (state.vpsMode) {
      const data = await vpsApi('/api/vps/admin/update-roles', {
        method: 'POST',
        body: JSON.stringify({ op, targetLogin, roleId, fromRoleRequest: Boolean(fromRoleRequest), rolesPayload: op === 'replace_full' ? buildSyncedRolesPayload(nextRolesObj) : undefined, commitMessage: commitMsg }),
      });
      state.roles = normalizeRolesData(data.roles);
    } else if (state.authMode === 'telegram' && getTelegramBackendUrl()) {
      const data = await tgBackendApi('/api/admin/update-roles', {
        method: 'POST',
        body: JSON.stringify({ op, targetLogin, roleId, fromRoleRequest: Boolean(fromRoleRequest), rolesPayload: op === 'replace_full' ? buildSyncedRolesPayload(nextRolesObj) : undefined, commitMessage: commitMsg }),
      });
      state.roles = normalizeRolesData(data.roles);
    } else if (state.canPushDirectly) {
      const payload = buildSyncedRolesPayload(nextRolesObj);
      await commitRepoJsonWithRetry({
        repoPath: 'data/roles.json',
        defaultValue: payload,
        message: commitMsg,
        mutate: () => payload,
      });
      state.roles = normalizeRolesData(payload);
    } else {
      const worker = (state.config?.oauthWorkerUrl || '').replace(/\/$/, '');
      if (!worker) throw new Error('Для делегированных ролей нужен подключённый Cloudflare Worker.');
      const res = await fetch(`${worker}/admin/update-roles`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}` },
        body: JSON.stringify({ op, targetLogin, roleId, fromRoleRequest: Boolean(fromRoleRequest), rolesPayload: op === 'replace_full' ? buildSyncedRolesPayload(nextRolesObj) : undefined, commitMessage: commitMsg }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      state.roles = normalizeRolesData(data.roles);
    }
    if (state.user) { applyResolvedPermissions(resolveCurrentUserPermissions(state.user.login, state.userAgeDays)); renderAuthUi(); }
    renderPublicRulesRoster();
    renderAdminRolesPage();
  }

  async function saveConfigChange({ categories, externalSources, fromSourceRequest = false, governance, notificationBotUrl, githubClientId, oauthWorkerUrl, telegramAuthUrl, telegramBotUsername, telegramMiniAppEnabled, mandatoryNotifications, serviceName, shortName, pagesUrl, systemWhitelist, externalPolicy, forumConfig, ensureFolderSlug, commitMsg }) {
    const nextCfg = {
      ...state.config,
      ...(categories !== undefined ? { categories } : {}),
      ...(externalSources !== undefined ? { externalSources } : {}),
      ...(notificationBotUrl !== undefined ? { notificationBotUrl } : {}),
      ...(githubClientId !== undefined ? { githubClientId } : {}),
      ...(oauthWorkerUrl !== undefined ? { oauthWorkerUrl } : {}),
      ...(telegramAuthUrl !== undefined ? { telegramAuthUrl } : {}),
      ...(telegramBotUsername !== undefined ? { telegramBotUsername } : {}),
      ...(telegramMiniAppEnabled !== undefined ? { telegramMiniAppEnabled } : {}),
      ...(mandatoryNotifications !== undefined ? { mandatoryNotifications } : {}),
      ...(serviceName !== undefined ? { serviceName } : {}),
      ...(shortName !== undefined ? { shortName } : {}),
      ...(pagesUrl !== undefined ? { pagesUrl } : {}),
      ...(systemWhitelist !== undefined ? { systemWhitelist } : {}),
      ...(externalPolicy !== undefined ? { externalPolicy: { ...(state.config.externalPolicy || {}), ...externalPolicy } } : {}),
      ...(forumConfig !== undefined ? { forumConfig: { ...(state.config.forumConfig || {}), ...forumConfig } } : {}),
      ...(governance !== undefined ? { governance: { ...(state.config.governance || {}), ...governance } } : {}),
    };
    const cfgBodyObj = { categories, externalSources, fromSourceRequest: Boolean(fromSourceRequest), governance, notificationBotUrl, githubClientId, oauthWorkerUrl, telegramAuthUrl, telegramBotUsername, telegramMiniAppEnabled, mandatoryNotifications, serviceName, shortName, pagesUrl, systemWhitelist, externalPolicy, forumConfig, ensureFolderSlug, commitMessage: commitMsg };

    if (state.vpsMode) {
      const data = await vpsApi('/api/vps/admin/update-config', {
        method: 'POST',
        body: JSON.stringify(cfgBodyObj),
      });
      state.config = data.config || nextCfg;
    } else if (state.authMode === 'telegram' && getTelegramBackendUrl()) {
      const data = await tgBackendApi('/api/admin/update-config', {
        method: 'POST',
        body: JSON.stringify(cfgBodyObj),
      });
      state.config = data.config || nextCfg;
    } else if (state.canPushDirectly) {
      await commitRepoJsonWithRetry({
        repoPath: 'data/config.json',
        defaultValue: nextCfg,
        message: commitMsg,
        mutate: () => nextCfg,
      });
      if (ensureFolderSlug) {
        const keepPath = `evidence/${ensureFolderSlug}/.gitkeep`;
        try { await ghApi(`/repos/${state.repoFull}/contents/${keepPath}`); } catch {
          await ghApi(`/repos/${state.repoFull}/contents/${keepPath}`, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: `chore(evidence): create folder evidence/${ensureFolderSlug}/`, content: '', branch: 'main' }),
          });
        }
      }
      state.config = nextCfg;
    } else {
      const worker = (state.config?.oauthWorkerUrl || '').replace(/\/$/, '');
      if (!worker) throw new Error('Для сохранения без push-прав нужен подключённый Cloudflare Worker.');
      const res = await fetch(`${worker}/admin/update-config`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}` },
        body: JSON.stringify({ categories, externalSources, fromSourceRequest: Boolean(fromSourceRequest), governance, notificationBotUrl, mandatoryNotifications, ensureFolderSlug, commitMessage: commitMsg }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      state.config = data.config || nextCfg;
    }

    syncDynamicBotLinks();
    renderSidebarAndStats();
    renderCategoriesManager();
    renderExternalSourcesManager();
    renderSettingsForm();
  }

  function switchManageTab(tabKey) {
    state.activeManageTab = tabKey;
    const map = {
      assign: ['rolesTabAssign', 'rolesAssignPanel'],
      builder: ['rolesTabBuilder', 'rolesBuilderPanel'],
      categories: ['rolesTabCategories', 'rolesCategoriesPanel'],
      sources: ['rolesTabSources', 'rolesSourcesPanel'],
      forum: ['rolesTabForum', 'rolesForumPanel'],
      users: ['rolesTabUsers', 'rolesUsersPanel'],
      audit: ['rolesTabAudit', 'rolesAuditPanel'],
      settings: ['rolesTabSettings', 'rolesSettingsPanel'],
    };
    for (const [k, [tabId, panelId]] of Object.entries(map)) {
      $(tabId)?.classList.toggle('active', k === tabKey);
      $(panelId)?.classList.toggle('hidden', k !== tabKey);
    }
    if (tabKey === 'forum') window.DM_FORUM?.renderAdminForumTab();
    if (tabKey === 'sources') window.DM_FORUM?.renderAdminWhitelistAndPolicy();
    if (tabKey === 'audit') loadAdminAuditLog();
  }

  function renderAssignableRolesCheckboxes(selectedIds = [], excludeRoleId = '') {
    const wrap = $('assignableRolesCheckboxes');
    if (!wrap) return;
    const selectedSet = new Set((selectedIds || []).map((x) => String(x).toLowerCase()));
    wrap.innerHTML = (state.roles.roleDefinitions || []).map((def) => {
      const disabled = def.id === 'admin' || def.id === excludeRoleId;
      return `
        <label class="delegation-pill" style="${disabled ? 'opacity:0.5;' : ''}">
          <input type="checkbox" class="assignable-role-cb" value="${escapeHtml(def.id)}" ${selectedSet.has(def.id) ? 'checked' : ''} ${disabled ? 'disabled' : ''} />
          <span>${escapeHtml(def.icon)} <strong>${escapeHtml(def.name)}</strong> (+${def.voteWeight})</span>
        </label>
      `;
    }).join('');
  }

  function renderCategoriesManager() {
    const list = $('categoriesManageList');
    if (!list) return;
    const cats = state.config?.categories || [];
    list.innerHTML = cats.map((cat) => `
      <div class="member-row">
        <div class="member-left">
          <span style="font-size:20px;">${escapeHtml(cat.icon || '📎')}</span>
          <div>
            <div style="font-weight:700;color:#fff;">${escapeHtml(cat.label)}</div>
            <div class="muted" style="font-size:11.5px;">Папка: <code>evidence/${escapeHtml(cat.id)}/</code></div>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-secondary btn-xs" data-edit-cat="${escapeHtml(cat.id)}" type="button">${UI_ICONS.edit}<span>Изменить</span></button>
          ${cats.length > 1 && cat.id !== 'other' ? `<button class="btn btn-danger btn-xs" data-delete-cat="${escapeHtml(cat.id)}" type="button">${UI_ICONS.trash}<span>Удалить</span></button>` : ''}
        </div>
      </div>
    `).join('');

    list.querySelectorAll('[data-edit-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = (state.config?.categories || []).find((c) => c.id === btn.getAttribute('data-edit-cat'));
        if (!cat) return;
        $('editCatId').value = cat.id;
        $('catFormTitle').textContent = `Редактирование категории: ${cat.label}`;
        $('catSlugInput').value = cat.id; $('catSlugInput').disabled = true;
        $('catIconInput').value = cat.icon || '📁';
        $('catLabelInput').value = cat.label;
        $('catFolderPreview').textContent = `evidence/${cat.id}/`;
        $('saveCatBtn').textContent = 'Сохранить изменения';
        $('cancelEditCatBtn').classList.remove('hidden');
      });
    });

    list.querySelectorAll('[data-delete-cat]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-delete-cat');
        const nextCats = (state.config?.categories || []).filter((c) => c.id !== id);
        if (!nextCats.length) return;
        try {
          await saveConfigChange({ categories: nextCats, commitMsg: `chore(categories): remove ${id} by @${state.user.login}` });
          showToast(`Категория «${id}» удалена`);
        } catch (err) { showToast(`Ошибка: ${err.message}`); }
      });
    });
  }

  function resetCategoryForm() {
    $('editCatId').value = '';
    $('catFormTitle').textContent = 'Создать категорию нарушения (папку в репозитории)';
    $('catSlugInput').value = ''; $('catSlugInput').disabled = false;
    $('catIconInput').value = '📁'; $('catLabelInput').value = '';
    $('catFolderPreview').textContent = 'evidence/<папка>/';
    $('saveCatBtn').textContent = '+ Добавить категорию';
    $('cancelEditCatBtn').classList.add('hidden');
  }

  function renderExternalSourcesManager() {
    const list = $('externalSourcesManageList');
    if (!list) return;
    const configured = Array.isArray(state.config?.externalSources)
      ? state.config.externalSources
      : [{ id: 'bedolaga', name: 'BEDOLAGA-DEV/VPN-BLACKLIST', url: UPSTREAM_RAW_URL, repoUrl: 'https://github.com/BEDOLAGA-DEV/VPN-BLACKLIST', enabled: true, system: true }];
    const runtimeById = new Map((state.externalSources || []).map((s) => [String(s.id || '').toLowerCase(), s]));

    if (!configured.length) {
      list.innerHTML = '<div class="muted">Подключённых внешних баз нет. Добавьте источник в форме выше.</div>';
      return;
    }

    list.innerHTML = configured.map((src) => {
      const rt = runtimeById.get(String(src.id || '').toLowerCase());
      const countTxt = rt ? `${rt.count} ID` : 'ожидает синхр.';
      const syncDateTxt = rt?.syncedAt ? `Обновлено: ${formatDate(rt.syncedAt)}` : 'Ещё не синхронизирована';
      const statusBadge = src.enabled === false
        ? '<span class="badge badge-gray">Выключен</span>'
        : (rt?.status === 'quarantined'
          ? getSourceQuarantineHtml(src, rt)
          : (rt?.status === 'error' ? `<span class="badge badge-red" title="${escapeHtml(rt?.error || '')}">Ошибка · кэш ${countTxt}</span>` : `<span class="badge badge-green">Активен · ${countTxt}</span>`));
      const healthBadge = getSourceHealthBadgeHtml(rt);
      const h = rt?.health;
      const healthMetaLine = h
        ? `<div class="src-sync-meta-line">Причины: <strong>${h.reasonPct ?? 0}%</strong> · Пруфы: <strong>${h.proofPct ?? 0}%</strong> · Совпад. с DM: <strong>${h.confirmedByDonMatteo ?? 0}</strong> · Оправдано: <strong>${h.acquittedCount ?? 0}</strong> · Помиловано: <strong>${h.pardonedCount ?? 0}</strong></div>`
        : '';
      return `
        <div class="member-row">
          <div class="member-left" style="flex-direction:column;align-items:flex-start;gap:4px;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong style="color:#fff;">${escapeHtml(src.name)}</strong>
              <code>${escapeHtml(src.id)}</code>
              ${statusBadge}
              ${healthBadge}
              ${src.trustTier === 'verified' ? '<span class="badge badge-tier-verified">🟢 Tier 2 · С пруфами</span>' : '<span class="badge badge-tier-unverified">🟠 Tier 3 · Без строгих пруфов</span>'}
              ${src.system ? '<span class="badge badge-gray">Системная</span>' : ''}
              ${src.author ? `<span class="badge badge-purple" title="Получает обязательные уведомления при апелляциях">Автор: @${escapeHtml(src.author)}</span>` : ''}
            </div>
            <div class="muted" style="font-size:11.5px;word-break:break-all;">${escapeHtml(src.url)}</div>
            <div class="src-sync-meta-line">
              <span>${escapeHtml(syncDateTxt)}</span>
              ${rt?.error ? `<span style="color:#fca5a5;">· Ошибка: ${escapeHtml(rt.error)}</span>` : ''}
            </div>
            ${healthMetaLine}
          </div>
          <div class="src-manage-actions">
            ${(rt?.status === 'quarantined' && canSyncExternalSources()) ? `<button class="btn btn-danger btn-xs" data-approve-quarantine-src="${escapeHtml(src.id)}" type="button" title="Снять карантин и применить новое обновление">Одобрить обновление</button>` : ''}
            ${(src.enabled !== false && canSyncExternalSources()) ? `<button class="btn btn-secondary btn-xs" data-sync-src="${escapeHtml(src.id)}" type="button" title="Синхронизировать эту базу сейчас" ${state.syncingSources.has(src.id) ? 'disabled' : ''}>${UI_ICONS.sync}<span>${state.syncingSources.has(src.id) ? 'Синхр...' : 'Синхронизировать'}</span></button>` : ''}
            <button class="btn btn-secondary btn-xs" data-toggle-src="${escapeHtml(src.id)}" type="button">${src.enabled === false ? 'Включить' : 'Пауза'}</button>
            <button class="btn btn-secondary btn-xs" data-edit-src="${escapeHtml(src.id)}" type="button">${UI_ICONS.edit}<span>Изменить</span></button>
            ${!src.system ? `<button class="btn btn-danger btn-xs" data-delete-src="${escapeHtml(src.id)}" type="button">${UI_ICONS.trash}<span>Удалить</span></button>` : ''}
          </div>
        </div>
      `;
    }).join('');

    list.querySelectorAll('[data-approve-quarantine-src]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-approve-quarantine-src');
        if (!id) return;
        await triggerExternalSourcesSync(id, btn, { bypassQuarantine: true });
      });
    });

    list.querySelectorAll('[data-sync-src]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-sync-src');
        if (!id) return;
        await triggerExternalSourcesSync(id, btn);
      });
    });

    list.querySelectorAll('[data-toggle-src]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-toggle-src');
        const next = configured.map((s) => (s.id === id ? { ...s, enabled: s.enabled === false } : { ...s }));
        btn.disabled = true;
        try {
          await saveConfigChange({ externalSources: next, commitMsg: `chore(sources): toggle ${id} by @${state.user.login}` });
          showToast('Статус источника обновлён! Синхронизация запустится автоматически.');
          triggerExternalSourcesSync('', null, { silent: true }).catch(() => {});
        } catch (err) { showToast(`Ошибка: ${err.message}`); btn.disabled = false; }
      });
    });

    list.querySelectorAll('[data-edit-src]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const src = configured.find((s) => s.id === btn.getAttribute('data-edit-src'));
        if (!src) return;
        $('editSourceId').value = src.id;
        $('sourceFormTitle').textContent = `Редактирование источника: ${src.name}`;
        $('srcNameInput').value = src.name;
        $('srcIdInput').value = src.id; $('srcIdInput').disabled = true;
        $('srcUrlInput').value = src.url;
        $('srcRepoUrlInput').value = src.repoUrl || '';
        if ($('srcAuthorInput')) $('srcAuthorInput').value = src.author || '';
        if ($('srcAuthorContactInput')) $('srcAuthorContactInput').value = src.contact || '';
        if ($('srcTrustTierSelect')) $('srcTrustTierSelect').value = src.trustTier === 'verified' ? 'verified' : 'unverified';
        $('saveSourceBtn').textContent = 'Сохранить изменения';
        $('cancelEditSourceBtn').classList.remove('hidden');
        const syncTopSpan = $('triggerSyncSourcesBtn')?.querySelector('span');
        if (syncTopSpan) syncTopSpan.textContent = 'Синхронизировать эту базу';
        $('addSourceCard')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    });

    list.querySelectorAll('[data-delete-src]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-delete-src');
        if (btn.dataset.armed !== '1') {
          btn.dataset.armed = '1';
          btn.innerHTML = `${UI_ICONS.trash}<span>Точно удалить?</span>`;
          setTimeout(() => {
            if (btn.isConnected && btn.dataset.armed === '1' && !btn.disabled) {
              delete btn.dataset.armed;
              btn.innerHTML = `${UI_ICONS.trash}<span>Удалить</span>`;
            }
          }, 4500);
          return;
        }
        delete btn.dataset.armed;
        btn.disabled = true;
        const targetSrc = configured.find((s) => s.id === id);
        const next = configured.filter((s) => s.id !== id);
        try {
          await saveConfigChange({ externalSources: next, commitMsg: `chore(sources): remove ${id} by @${state.user.login}` });
          // Immediately prune deleted source from in-memory catalog so UI reflects removal right away!
          state.externalSources = (state.externalSources || []).filter((s) => String(s.id || '').toLowerCase() !== String(id).toLowerCase());
          for (const [uid, info] of Array.from(state.externalMap.entries())) {
            const rem = (info.sources || []).filter((s) => String(s.id || '').toLowerCase() !== String(id).toLowerCase());
            if (!rem.length) state.externalMap.delete(uid);
            else state.externalMap.set(uid, { ...info, sources: rem, reason: rem[0]?.reason || info.reason });
          }
          state.externalIds = Array.from(state.externalMap.keys());
          if ($('editSourceId')?.value === id) resetSourceForm();
          renderExternalSourcesManager();
          if (!$('view-bedolaga')?.classList.contains('hidden')) renderExternalDirectoryPage();
          showToast(`Внешняя база «${targetSrc?.name || id}» удалена! Запущена пересборка объединённого списка.`);
          triggerExternalSourcesSync('', null, { silent: true }).catch(() => {});
        } catch (err) {
          showToast(`Ошибка удаления: ${err.message}`);
          btn.disabled = false;
          btn.innerHTML = `${UI_ICONS.trash}<span>Удалить</span>`;
        }
      });
    });
  }

  function resetSourceForm() {
    $('editSourceId').value = '';
    $('sourceFormTitle').textContent = 'Подключить сторонний чёрный список';
    $('srcNameInput').value = '';
    $('srcIdInput').value = ''; $('srcIdInput').disabled = false;
    $('srcUrlInput').value = ''; $('srcRepoUrlInput').value = '';
      if ($('srcAuthorInput')) $('srcAuthorInput').value = '';
      if ($('srcAuthorContactInput')) $('srcAuthorContactInput').value = '';
    $('saveSourceBtn').textContent = '+ Добавить источник';
    $('cancelEditSourceBtn').classList.add('hidden');
    const syncTopSpan = $('triggerSyncSourcesBtn')?.querySelector('span');
    if (syncTopSpan) syncTopSpan.textContent = 'Синхронизировать все базы';
  }

  function renderMandatoryNotifMatrix() {
    const wrap = $('mandatoryNotifMatrix');
    if (!wrap) return;
    const defs = state.roles.roleDefinitions || [];
    const mandMap = state.config?.mandatoryNotifications || {};

    wrap.innerHTML = defs.map((def) => {
      const selected = new Set(Array.isArray(mandMap[def.id]) ? mandMap[def.id] : []);
      return `
        <div class="mand-role-row">
          <div class="mand-role-head">
            ${renderRoleBadgeHtml(def, true)}
            <span class="muted" style="font-size:11.5px;">Выбрано обязательных: ${selected.size}</span>
          </div>
          <div class="mand-events-grid">
            ${MANDATORY_EVENT_OPTIONS.map((ev) => `
              <label class="check-item" style="font-size:12px;">
                <input type="checkbox" class="mand-matrix-cb" data-role-id="${escapeHtml(def.id)}" value="${escapeHtml(ev.key)}" ${selected.has(ev.key) ? 'checked' : ''} />
                <span>${escapeHtml(ev.label)}</span>
              </label>
            `).join('')}
          </div>
        </div>
      `;
    }).join('');
  }


  function refreshTelegramAuthSettingsPreview() {
    const rawUrl = ($('setTelegramAuthUrl')?.value || '').trim().replace(/\/+$/, '');
    const badge = $('tgAuthStatusBadge');
    const originEl = $('bfOriginPreview');
    const cbEl = $('bfCallbackPreview');

    if (originEl) originEl.textContent = window.location.origin;
    if (badge) {
      const valid = /^https?:\/\//i.test(rawUrl);
      badge.textContent = valid ? 'Активна' : 'Отключена';
      badge.className = `badge ${valid ? 'badge-green' : 'badge-gray'}`;
    }
    if (cbEl) {
      cbEl.textContent = /^https?:\/\//i.test(rawUrl)
        ? `${rawUrl}/auth/telegram/callback`
        : 'Укажите URL сервера выше (например: https://your-app.vercel.app)';
    }
  }

  async function checkTelegramAuthBackendHealth() {
    const rawUrl = ($('setTelegramAuthUrl')?.value || '').trim().replace(/\/+$/, '');
    const box = $('tgAuthHealthBox');
    const btn = $('checkTgAuthBtn');
    if (!box) return;
    if (!/^https?:\/\//i.test(rawUrl)) {
      box.textContent = 'Введите корректный HTTPS URL вашего сервера (например: https://your-app.vercel.app).';
      box.className = 'alert alert-err';
      return;
    }

    if (btn) { btn.disabled = true; btn.textContent = 'Проверка...'; }
    box.textContent = `Подключение к ${rawUrl}/health...`;
    box.className = 'alert';

    try {
      const res = await fetch(`${rawUrl}/health?setup_bot=1`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);

      const oidcOk = data.oidcConfigured ? 'OIDC: готов' : 'OIDC: не заданы Client ID/Secret';
      const miniOk = data.miniAppConfigured ? 'Mini App: готов' : 'Mini App: не задан BOT_TOKEN';
      const ghOk = data.githubConfigured ? 'GitHub Token: готов' : 'GitHub Token: не задан';
      const botOk = data.botWebhookConfigured ? 'Бот /start: готов' : 'Бот /start: не настроен';
      const allReady = Boolean(data.oidcConfigured && data.miniAppConfigured && data.githubConfigured);

      box.textContent = `${allReady ? 'Сервер готов к работе' : 'Сервер доступен, но не все переменные заполнены'} (v${data.version || '?'}, ${data.runtime || 'server'}) · ${oidcOk} · ${miniOk} · ${ghOk} · ${botOk}`;
      box.className = allReady ? 'alert' : 'alert alert-warn';
      if (data.redirectUri && $('bfCallbackPreview')) $('bfCallbackPreview').textContent = data.redirectUri;
    } catch (err) {
      box.textContent = `Не удалось подключиться к серверу: ${err.message}. Проверьте URL и настройки HTTPS/CORS.`;
      box.className = 'alert alert-err';
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Проверить сервер'; }
    }
  }

  function renderSettingsForm() {
    const g = state.config?.governance || {};
    if ($('setNotifBotUrl')) $('setNotifBotUrl').value = state.config?.notificationBotUrl || '';
    if ($('setGithubClientId')) $('setGithubClientId').value = state.config?.githubClientId || '';
    if ($('setOauthWorkerUrl')) $('setOauthWorkerUrl').value = state.config?.oauthWorkerUrl || '';
    if ($('setTelegramAuthUrl')) $('setTelegramAuthUrl').value = state.config?.telegramAuthUrl || '';
    if ($('setTelegramBotUsername')) $('setTelegramBotUsername').value = state.config?.telegramBotUsername || '';
    if ($('setTelegramMiniAppEnabled')) $('setTelegramMiniAppEnabled').checked = state.config?.telegramMiniAppEnabled !== false;
    if ($('setMinAgeDays')) {
      $('setMinAgeDays').value = g.minAccountAgeDays ?? 30;
      $('setMemberWeight').value = g.memberVoteWeight ?? 1;
      $('setBanQuorum').value = g.banQuorumScore ?? 6;
      $('setBanRatio').value = Math.round((g.banMinApprovalRatio ?? 0.75) * 100);
      $('setBanHours').value = g.banVotingWindowHours ?? 24;
      $('setAppealQuorum').value = g.appealQuorumScore ?? 8;
      $('setAppealRatio').value = Math.round((g.appealMinApprovalRatio ?? 0.75) * 100);
      $('setAppealHours').value = g.appealVotingWindowHours ?? 48;
      if ($('setAppealCooldown')) $('setAppealCooldown').value = g.appealCooldownDays ?? 14;
    }
    if ($('setServiceName')) $('setServiceName').value = state.config?.serviceName || '';
    if ($('setShortName')) $('setShortName').value = state.config?.shortName || '';
    if ($('setPagesUrl')) $('setPagesUrl').value = state.config?.pagesUrl || '';
    const dq = g.dynamicQuorum || {};
    if ($('setQuorumMode')) $('setQuorumMode').value = g.quorumMode === 'fixed' ? 'fixed' : 'dynamic';
    if ($('setDynWindowDays')) $('setDynWindowDays').value = dq.windowDays ?? 7;
    if ($('setDynBasis')) $('setDynBasis').value = dq.basis || 'active_users';
    if ($('setDynBanPct')) $('setDynBanPct').value = dq.banPercent ?? 35;
    if ($('setDynMinBan')) $('setDynMinBan').value = dq.minBanQuorum ?? 3;
    if ($('setDynMaxBan')) $('setDynMaxBan').value = dq.maxBanQuorum ?? 25;
    if ($('setDynAppealPct')) $('setDynAppealPct').value = dq.appealPercent ?? 45;
    if ($('setDynMinAppeal')) $('setDynMinAppeal').value = dq.minAppealQuorum ?? 4;
    if ($('setDynMaxAppeal')) $('setDynMaxAppeal').value = dq.maxAppealQuorum ?? 35;
    if ($('setAutoPermRecidivism')) $('setAutoPermRecidivism').checked = g.autoPermanentOnRecidivism !== false;
    if ($('setAutoTier3Partial')) $('setAutoTier3Partial').checked = g.autoTier3OnPartialQuorum !== false;
    if ($('setPartialMinScore')) $('setPartialMinScore').value = g.partialQuorumMinScore ?? 2;
    if ($('setPartialMinRatio')) $('setPartialMinRatio').value = Math.round((g.partialQuorumMinRatio ?? 0.7) * 100);
    if ($('setRevoteEnabled')) $('setRevoteEnabled').checked = g.revoteEnabled !== false;
    if ($('setRevoteDelayHours')) $('setRevoteDelayHours').value = g.revoteDelayHours ?? 72;
    if ($('setMaxRevoteRounds')) $('setMaxRevoteRounds').value = g.maxRevoteRounds ?? 2;
    if ($('setRevoteOnNewEvidence')) $('setRevoteOnNewEvidence').checked = g.revoteOnNewEvidence !== false;
    if ($('setTier3TtlDays')) $('setTier3TtlDays').value = g.tier3TtlDays ?? 90;
    if ($('setBotLookupEnabled')) $('setBotLookupEnabled').checked = state.config?.botLookupEnabled !== false;
    updateDynamicQuorumPreview();
    renderWebhooksManager();
    renderMandatoryNotifMatrix();
    refreshTelegramAuthSettingsPreview();
    $('tgAuthHealthBox')?.classList.add('hidden');
  }

  function updateDynamicQuorumPreview() {
    const box = $('dynQuorumPreview');
    if (!box) return;
    const mode = $('setQuorumMode')?.value || 'dynamic';
    if (mode === 'fixed') {
      const bq = Number($('setBanQuorum')?.value || 6);
      const aq = Number($('setAppealQuorum')?.value || 8);
      box.innerHTML = `Режим <strong>Фиксированный</strong>: кворум бана <strong>${bq}</strong> · апелляции <strong>${aq}</strong> (не зависит от активности).`;
      return;
    }
    const aud = state.audienceSummary || {};
    const basis = $('setDynBasis')?.value || 'active_users';
    const winDays = Math.max(1, Number($('setDynWindowDays')?.value || 7));
    const baseVal = basis === 'active_weight'
      ? Number(aud.activeWeightWindow ?? aud.activeUsersWindow ?? 0)
      : (basis === 'online_plus_active'
        ? Number((aud.onlineAuthed || 0) + (aud.activeUsersWindow || 0))
        : Number(aud.activeUsersWindow ?? state.adminUsersList?.filter((u) => Number(u.activeDays7d || 0) > 0).length ?? 0));
    const banPct = Math.max(5, Number($('setDynBanPct')?.value || 35));
    const appPct = Math.max(5, Number($('setDynAppealPct')?.value || 45));
    const minB = Math.max(1, Number($('setDynMinBan')?.value || 3));
    const maxB = Math.max(minB, Number($('setDynMaxBan')?.value || 25));
    const minA = Math.max(1, Number($('setDynMinAppeal')?.value || 4));
    const maxA = Math.max(minA, Number($('setDynMaxAppeal')?.value || 35));
    const effB = Math.min(maxB, Math.max(minB, Math.ceil((baseVal * banPct) / 100)));
    const effA = Math.min(maxA, Math.max(minA, Math.ceil((baseVal * appPct) / 100)));
    box.innerHTML = `Предпросмотр (окно ${winDays} дн. · база сейчас: <strong>${baseVal}</strong>): кворум бана <strong>${effB}</strong> (${banPct}%, рамки ${minB}–${maxB}) · апелляции <strong>${effA}</strong> (${appPct}%, рамки ${minA}–${maxA}).`;
  }

  function renderWebhooksManager() {
    const wrap = $('webhooksListContainer');
    if (!wrap) return;
    const list = Array.isArray(state.config?.webhooks) ? state.config.webhooks : [];
    if (!list.length) {
      wrap.innerHTML = '<div class="muted" style="font-size:12.5px;">Webhooks пока не добавлены.</div>';
      return;
    }
    wrap.innerHTML = list.map((wh, idx) => `
      <div class="member-row">
        <div class="member-left" style="flex-direction:column;align-items:flex-start;gap:3px;min-width:0;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong style="color:#fff;">${escapeHtml(wh.name || `Webhook #${idx + 1}`)}</strong>
            <span class="badge ${wh.enabled === false ? 'badge-gray' : 'badge-green'}">${wh.enabled === false ? 'Пауза' : 'Активен'}</span>
            ${wh.secret ? '<span class="badge badge-purple">HMAC</span>' : ''}
          </div>
          <div class="muted" style="font-size:11.5px;word-break:break-all;">${escapeHtml(wh.url || '')}</div>
          <div class="muted" style="font-size:11px;">События: ${escapeHtml((wh.events || ['*']).join(', '))}</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-secondary btn-xs" type="button" data-wh-toggle="${idx}">${wh.enabled === false ? 'Включить' : 'Пауза'}</button>
          <button class="btn btn-danger btn-xs" type="button" data-wh-del="${idx}">Удалить</button>
        </div>
      </div>
    `).join('');
    wrap.querySelectorAll('[data-wh-toggle]').forEach((b) => {
      b.addEventListener('click', async () => {
        const i = Number(b.getAttribute('data-wh-toggle'));
        const next = list.map((w, idx) => (idx === i ? { ...w, enabled: w.enabled === false } : { ...w }));
        try {
          await saveConfigChange({ webhooks: next, commitMsg: `chore(webhooks): toggle #${i}` });
          renderWebhooksManager();
          showToast('Статус webhook обновлён');
        } catch (err) { showToast(`Ошибка: ${err.message}`); }
      });
    });
    wrap.querySelectorAll('[data-wh-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        const i = Number(b.getAttribute('data-wh-del'));
        const next = list.filter((_, idx) => idx !== i);
        try {
          await saveConfigChange({ webhooks: next, commitMsg: `chore(webhooks): remove #${i}` });
          renderWebhooksManager();
          showToast('Webhook удалён');
        } catch (err) { showToast(`Ошибка: ${err.message}`); }
      });
    });
  }


  function getCurrentUserPlatformBan() {
    if (!state.user) return null;
    if (state.user.platformBanned) return { reason: state.user.banReason || 'Доступ к форуму ограничен администрацией' };
    const bans = state.usersStore?.bans || {};
    const cands = new Set(collectIdentityCandidates(state.user.login, [state.user.rawTelegramLogin, state.user.linkedGithub, state.user.telegramId]));
    for (const [k, rec] of Object.entries(bans)) {
      if (!rec || rec.active === false) continue;
      const kl = String(k || '').replace(/^@+/, '').trim().toLowerCase();
      if (cands.has(kl)) return rec;
      if (rec.githubLogin && cands.has(String(rec.githubLogin).toLowerCase())) return rec;
      if (rec.telegramId) {
        const tid = String(rec.telegramId).replace(/\D/g, '');
        if (tid && (cands.has(tid) || cands.has(`tg:${tid}`))) return rec;
      }
    }
    return null;
  }

  function syncPlatformBanUi() {
    const ban = getCurrentUserPlatformBan();
    const banner = $('platformBannedBanner');
    if (banner) {
      if (ban) {
        banner.textContent = `⛔ Ваш аккаунт заблокирован на платформе (${ban.reason || 'доступ ограничен администрацией'}). Доступ к сервису полностью ограничен.`;
        banner.classList.remove('hidden');
      } else banner.classList.add('hidden');
    }
    let overlay = $('platformBannedOverlay');
    if (ban && state.user) {
      document.body.classList.add('platform-banned');
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'platformBannedOverlay';
        overlay.className = 'platform-banned-overlay';
        overlay.setAttribute('role', 'alertdialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.innerHTML = `
          <div class="platform-banned-card">
            <div class="platform-banned-icon">⛔</div>
            <h2>Доступ ограничен</h2>
            <p id="platformBannedReasonText"></p>
            <button id="platformBannedLogoutBtn" class="btn btn-danger btn-sm" type="button">Выйти из аккаунта</button>
          </div>
        `;
        document.body.appendChild(overlay);
        overlay.querySelector('#platformBannedLogoutBtn')?.addEventListener('click', () => {
          $('authLogoutBtn')?.click();
        });
      }
      const rt = overlay.querySelector('#platformBannedReasonText');
      if (rt) rt.textContent = `Ваш аккаунт заблокирован на платформе. Причина: ${ban.reason || 'доступ ограничен администрацией'}. Использование форума, бота, Mini App и расширения приостановлено.`;
      overlay.classList.remove('hidden');
    } else {
      document.body.classList.remove('platform-banned');
      if (overlay) overlay.classList.add('hidden');
    }
  }

  function getOrCreatePresenceSid() {
    try {
      let sid = sessionStorage.getItem('dm_presence_sid_v6740');
      if (!sid) { sid = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`; sessionStorage.setItem('dm_presence_sid_v6740', sid); }
      return sid;
    } catch { return `s_${Date.now().toString(36)}`; }
  }

  function getApiBaseAuto() {
    return state.vpsMode ? '' : getTelegramBackendUrl();
  }

  function updateSidebarOnlinePill(aud) {
    const pill = $('sidebarOnlinePill');
    const txt = $('sidebarOnlineText');
    if (!pill || !txt) return;
    if (!aud) { pill.classList.add('hidden'); return; }
    const g = Number(aud.onlineGuests || 0);
    const a = Number(aud.onlineAuthed || 0);
    txt.textContent = `Онлайн: ${g + a} (г: ${g}, авт: ${a})`;
    pill.classList.remove('hidden');
  }

  async function refreshAudienceSummary() {
    const base = getApiBaseAuto();
    if (!state.vpsMode && !base) return;
    try {
      const res = await fetch(`${base}/api/audience/summary`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (data && data.ok) {
        state.audienceSummary = data;
        state.onlineGuests = Number(data.onlineGuests || 0);
        state.onlineAuthed = Number(data.onlineAuthed || 0);
        updateSidebarOnlinePill(data);
        updateDynamicQuorumPreview();
      }
    } catch {}
  }

  async function sendPresenceHeartbeat() {
    const base = getApiBaseAuto();
    if (!state.vpsMode && !base) return;
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (state.token) headers.Authorization = `Bearer ${state.token}`;
      const res = await fetch(`${base}/api/presence`, { method: 'POST', headers, body: JSON.stringify({ sid: getOrCreatePresenceSid() }) });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data && data.ok) {
          state.onlineGuests = Number(data.onlineGuests || 0);
          state.onlineAuthed = Number(data.onlineAuthed || 0);
          if ($('usersOnlineGuestsVal')) $('usersOnlineGuestsVal').textContent = String(state.onlineGuests);
          if ($('usersOnlineAuthedVal')) $('usersOnlineAuthedVal').textContent = String(state.onlineAuthed);
          updateSidebarOnlinePill(data);
          if (state.user && typeof data.banned === 'boolean') {
            const changedBan = Boolean(state.user.platformBanned) !== data.banned;
            state.user.platformBanned = data.banned;
            state.user.banReason = data.banReason || '';
            if (changedBan) syncPlatformBanUi();
          }
        }
      }
    } catch {}
  }

  function renderAdminUsersList() {
    const wrap = $('usersListContainer');
    if (!wrap) return;
    const q = ($('usersSearchInput')?.value || '').trim().toLowerCase();
    const regF = $('usersRegFilter')?.value || 'all';
    const stF = $('usersStatusFilter')?.value || 'all';
    const sortBy = $('usersSortSelect')?.value || 'lastSeen';

    const all = Array.isArray(state.adminUsersList) ? state.adminUsersList : [];
    const aud = state.audienceSummary || {};
    if ($('usersOnlineGuestsVal')) $('usersOnlineGuestsVal').textContent = String(state.onlineGuests || aud.onlineGuests || 0);
    if ($('usersOnlineAuthedVal')) $('usersOnlineAuthedVal').textContent = String(state.onlineAuthed || aud.onlineAuthed || 0);
    if ($('usersGuestsHistoryVal')) $('usersGuestsHistoryVal').textContent = `${Number(aud.guestsToday ?? aud.guests24h ?? 0)} / ${Number(aud.guests7d || 0)}`;
    const dyn = aud.quorums || aud.dynamicQuorum || null;
    const activeBase = Number(dyn?.basisValue ?? dyn?.activeBase ?? aud.activeUsersWindow ?? 0);
    if ($('usersActiveBaseLabel')) $('usersActiveBaseLabel').textContent = `Живых за ${Number(dyn?.windowDays || state.config?.governance?.dynamicQuorum?.windowDays || 7)}д (база)`;
    if ($('usersActiveBaseVal')) $('usersActiveBaseVal').textContent = String(activeBase);
    if ($('usersTotalVal')) $('usersTotalVal').textContent = String(all.length);
    if ($('usersBannedVal')) $('usersBannedVal').textContent = String(all.filter((u) => u.banned).length);
    const dqBanner = $('usersDynamicQuorumBanner');
    if (dqBanner) {
      if (dyn) {
        dqBanner.innerHTML = dyn.mode === 'dynamic'
          ? `⚡ <strong>Авто-кворум активен:</strong> база <strong>${activeBase}</strong> (окно ${dyn.windowDays} дн.) → Бан: <strong>${dyn.banQuorum}</strong> · Апелляция: <strong>${dyn.appealQuorum}</strong>`
          : `📌 <strong>Фиксированный кворум:</strong> Бан: <strong>${dyn.banQuorum}</strong> · Апелляция: <strong>${dyn.appealQuorum}</strong>`;
        dqBanner.classList.remove('hidden');
      } else dqBanner.classList.add('hidden');
    }

    const freqMeta = {
      daily: { lbl: '🔥 Постоянный', cls: 'badge-green' },
      active: { lbl: '🟢 Активный', cls: 'badge-blue' },
      rare: { lbl: '🟡 Редкий', cls: 'badge-amber' },
      inactive: { lbl: '⚪ Неактивный', cls: 'badge-gray' },
    };

    const list = all.filter((u) => {
      if (regF !== 'all' && u.regType !== regF) return false;
      if (stF === 'active' && u.banned) return false;
      if (stF === 'banned' && !u.banned) return false;
      if (q) {
        const hay = `${u.githubLogin || ''} ${u.telegramId || ''} ${u.username || ''} ${u.displayName || ''} ${u.roleName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => {
      if (sortBy === 'banned' && a.banned !== b.banned) return a.banned ? -1 : 1;
      if (sortBy === 'visits') return (Number(b.visitCount || 0) - Number(a.visitCount || 0)) || ((Number(b.activeDays7d || 0)) - (Number(a.activeDays7d || 0)));
      if (sortBy === 'name') return String(a.displayName || a.githubLogin || a.key).localeCompare(String(b.displayName || b.githubLogin || b.key), 'ru');
      if (sortBy === 'firstSeen') return (Date.parse(b.firstSeenAt || '') || 0) - (Date.parse(a.firstSeenAt || '') || 0);
      return (Date.parse(b.lastSeenAt || '') || 0) - (Date.parse(a.lastSeenAt || '') || 0);
    });

    if (!list.length) { wrap.innerHTML = '<div class="muted">Пользователи по выбранному фильтру не найдены.</div>'; return; }

    const canBan = Boolean(state.canBanUsers || state.canManageRoles);
    wrap.innerHTML = list.map((u) => {
      const regBadge = u.regType === 'both'
        ? '<span class="badge badge-green">GitHub + Telegram</span>'
        : (u.regType === 'telegram' ? '<span class="badge badge-blue">Telegram</span>' : '<span class="badge badge-gray">GitHub</span>');
      const roleBadge = u.roleName ? `<span class="badge badge-orange">${escapeHtml(u.roleIcon || '')} ${escapeHtml(u.roleName)}</span>` : '';
      const banBadge = u.banned ? '<span class="badge badge-red">Заблокирован</span>' : '';
      const fMeta = freqMeta[u.frequency] || freqMeta.inactive;
      const freqBadge = `<span class="badge ${fMeta.cls}">${fMeta.lbl}</span>`;
      const ava = u.avatarUrl || 'assets/dm-blacklist-128.png';
      const title = u.githubLogin ? `@${u.githubLogin}` : (u.displayName || u.key);
      const visitPart = `Визитов: ${Number(u.visitCount || 0)} · ${Number(u.activeDays7d || 0)}д/7д`;
      const subParts = [u.telegramId ? `TG ID: ${u.telegramId}` : null, u.username ? `@${u.username}` : null, visitPart, u.lastSeenAt ? `Вход: ${formatDate(u.lastSeenAt)}` : null].filter(Boolean).join(' · ');
      return `
        <div class="user-admin-row ${u.banned ? 'is-banned' : ''}">
          <div class="member-left">
            <img class="member-ava" src="${escapeHtml(ava)}" alt="" onerror="this.onerror=null;this.src='assets/dm-blacklist-128.png'" />
            <div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                ${u.isOnline ? '<span class="user-online-dot" title="Онлайн"></span>' : ''}
                <strong style="color:#fff;">${escapeHtml(title)}</strong>${regBadge}${roleBadge}${freqBadge}${banBadge}
              </div>
              <div class="user-admin-meta">
                <span>${escapeHtml(subParts || 'Зарегистрирован на платформе')}</span>
                ${u.banned && u.banReason ? `<span style="color:#fca5a5;">· Причина: ${escapeHtml(u.banReason)}</span>` : ''}
              </div>
            </div>
          </div>
          ${canBan && !u.isOwner ? `<button class="btn ${u.banned ? 'btn-success' : 'btn-danger'} btn-xs" type="button" data-user-ban-action="${u.banned ? 'unban' : 'ban'}" data-user-key="${escapeHtml(u.key)}" data-user-gh="${escapeHtml(u.githubLogin || '')}" data-user-tg="${escapeHtml(u.telegramId || '')}">${u.banned ? 'Разблокировать' : 'Заблокировать'}</button>` : ''}
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('[data-user-ban-action]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const action = btn.getAttribute('data-user-ban-action');
        const key = btn.getAttribute('data-user-key');
        const githubLogin = btn.getAttribute('data-user-gh');
        const telegramId = btn.getAttribute('data-user-tg');
        let reason = '';
        if (action === 'ban') {
          const inp = window.prompt('Укажите причину блокировки доступа к форуму и инфраструктуре (необязательно):', '');
          if (inp === null) return;
          reason = inp.trim();
        }
        btn.disabled = true;
        try {
          const base = getApiBaseAuto();
          if (!state.vpsMode && !base) throw new Error('Не настроен URL сервера Auth');
          const res = await fetch(`${base}/api/admin/users/ban`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}` },
            body: JSON.stringify({ action, key, githubLogin, telegramId, reason }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
          showToast(action === 'ban' ? 'Пользователь заблокирован на платформе' : 'Блокировка снята');
          await loadAdminUsersPanel();
        } catch (err) { showToast(`Ошибка: ${err.message}`); btn.disabled = false; }
      });
    });
  }

  async function loadAdminUsersPanel() {
    const wrap = $('usersListContainer');
    if (!wrap || !(state.canManageUsers || state.canBanUsers || state.canManageRoles)) return;
    const base = getApiBaseAuto();
    if (!state.vpsMode && !base) { wrap.innerHTML = '<div class="muted">Укажите URL сервера Telegram Auth в Настройках.</div>'; return; }
    try {
      const [usersRes, audRes] = await Promise.all([
        fetch(`${base}/api/admin/users`, { cache: 'no-store', headers: { Authorization: `Bearer ${state.token}` } }),
        fetch(`${base}/api/audience/summary`, { cache: 'no-store' }).catch(() => null),
      ]);
      const data = await usersRes.json().catch(() => ({}));
      if (!usersRes.ok || !data.ok) throw new Error(data.error || `HTTP ${usersRes.status}`);
      if (audRes && audRes.ok) {
        const aud = await audRes.json().catch(() => null);
        if (aud && aud.ok) { state.audienceSummary = aud; updateSidebarOnlinePill(aud); }
      } else if (data.audience) {
        state.audienceSummary = data.audience;
      }
      state.onlineGuests = Number(data.onlineGuests ?? state.audienceSummary?.onlineGuests ?? 0);
      state.onlineAuthed = Number(data.onlineAuthed ?? state.audienceSummary?.onlineAuthed ?? 0);
      state.adminUsersList = Array.isArray(data.users) ? data.users : [];
      renderAdminUsersList();
      updateDynamicQuorumPreview();
    } catch (err) { wrap.innerHTML = `<div class="muted" style="color:#fca5a5;">Не удалось загрузить пользователей: ${escapeHtml(err.message)}</div>`; }
  }

  function renderAdminAuditLog() {
    const wrap = $('auditLogList');
    if (!wrap) return;
    const q = ($('auditSearchInput')?.value || '').trim().toLowerCase();
    const actF = $('auditActionFilter')?.value || 'all';
    const items = (Array.isArray(state.adminAuditLogs) ? state.adminAuditLogs : []).filter((row) => {
      const act = String(row.action || '');
      if (actF !== 'all' && !act.startsWith(actF)) return false;
      if (q) {
        const hay = `${act} ${row.actor || ''} ${row.target || ''} ${row.summary || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (!items.length) {
      wrap.innerHTML = '<div class="muted">Записей в журнале по выбранному фильтру пока нет.</div>';
      return;
    }
    wrap.innerHTML = items.map((row) => `
      <div class="audit-row">
        <div class="audit-row-top">
          <span class="badge badge-blue">${escapeHtml(row.action || 'event')}</span>
          <strong>@${escapeHtml(row.actor || 'system')}</strong>
          ${row.target ? `<code class="mono-id">${escapeHtml(String(row.target))}</code>` : ''}
          <span class="muted" style="margin-left:auto;font-size:11.5px;">${formatDate(row.createdAt || row.at || row.created_at)}</span>
        </div>
        <div class="audit-row-body">${escapeHtml(row.summary || '')}</div>
      </div>
    `).join('');
  }

  async function loadAdminAuditLog() {
    const wrap = $('auditLogList');
    if (!wrap) return;
    const base = getApiBaseAuto();
    if (!state.vpsMode && !base) { wrap.innerHTML = '<div class="muted">Журнал доступен при подключённом сервере (VPS или Telegram Auth Backend).</div>'; return; }
    try {
      const res = await fetch(`${base}/api/admin/audit-log?limit=200`, { cache: 'no-store', headers: { Authorization: `Bearer ${state.token}` } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      state.adminAuditLogs = Array.isArray(data.items || data.entries || data.logs) ? (data.items || data.entries || data.logs) : [];
      renderAdminAuditLog();
    } catch (err) {
      wrap.innerHTML = `<div class="muted" style="color:#fca5a5;">Не удалось загрузить журнал: ${escapeHtml(err.message)}</div>`;
    }
  }

  function renderAdminRolesPage() {
    const denied = $('rolesDeniedCard');
    const content = $('rolesAdminContent');
    if (!denied || !content) return;

    const canAssignDirect = state.canManageRoles || (state.assignableRoles && state.assignableRoles.length > 0);
    const canSeeAssignTab = canAssignDirect || state.canApproveRoleRequests;
    const canSeeSourcesTab = state.canManageSources || state.canApproveSourceRequests;
    if (!hasAnyManagementAccess()) {
      denied.classList.remove('hidden');
      content.classList.add('hidden');
      return;
    }

    denied.classList.add('hidden');
    content.classList.remove('hidden');
    $('rolesViewKicker').textContent = state.canManageRoles
      ? 'Главный управляющий · Полный доступ'
      : `${state.userRoleObj?.name || 'Модерация'} · Делегированные права`;

    $('rolesTabAssign').classList.toggle('hidden', !canSeeAssignTab);
    $('rolesTabBuilder').classList.toggle('hidden', !state.canManageRoles);
    $('rolesTabCategories').classList.toggle('hidden', !state.canManageCategories);
    const canUsersTab = Boolean(state.canManageUsers || state.canBanUsers || state.canManageRoles);
    $('rolesTabSources').classList.toggle('hidden', !canSeeSourcesTab);
    $('rolesTabForum')?.classList.toggle('hidden', !(state.canManageForumCategories || state.canModerateForum || state.canManageSettings || state.canManageRoles));
    $('rolesTabUsers')?.classList.toggle('hidden', !canUsersTab);
    $('rolesTabAudit')?.classList.toggle('hidden', !canUsersTab);
    $('rolesTabSettings').classList.toggle('hidden', !state.canManageSettings);

    // Strictly scope sub-cards inside Assign & Sources tabs!
    $('grantRoleCard')?.classList.toggle('hidden', !canAssignDirect);
    $('pendingRoleRequestsCard')?.classList.toggle('hidden', !state.canApproveRoleRequests);
    $('addSourceCard')?.classList.toggle('hidden', !state.canManageSources);
    $('triggerSyncSourcesBtn')?.classList.toggle('hidden', !canSyncExternalSources());
    $('pendingSourceRequestsCard')?.classList.toggle('hidden', !state.canApproveSourceRequests);
    updateAdminRequestBadges();

    const allowedTabs = [
      canSeeAssignTab ? 'assign' : null,
      state.canManageRoles ? 'builder' : null,
      state.canManageCategories ? 'categories' : null,
      canSeeSourcesTab ? 'sources' : null,
      (state.canManageForumCategories || state.canModerateForum || state.canManageSettings || state.canManageRoles) ? 'forum' : null,
      canUsersTab ? 'users' : null,
      canUsersTab ? 'audit' : null,
      state.canManageSettings ? 'settings' : null,
    ].filter(Boolean);

    switchManageTab(allowedTabs.includes(state.activeManageTab) ? state.activeManageTab : allowedTabs[0]);

    const defs = state.roles.roleDefinitions || [];
    const assignments = state.roles.assignments || {};
    const ownerLower = String(state.roles.owner || 'DonMatteoVPN').toLowerCase();
    const allowedAssignSet = new Set(state.canManageRoles ? defs.map((d) => d.id) : state.assignableRoles);

    const assignableDefs = defs.filter((d) => allowedAssignSet.has(d.id));
    if ($('roleLevelSelect')) {
      $('roleLevelSelect').innerHTML = assignableDefs
        .map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.icon)} ${escapeHtml(d.name)} (+${d.voteWeight}${d.canDecideBans ? ', баны' : ''})</option>`)
        .join('');
    }
    if ($('assignScopeHint')) {
      $('assignScopeHint').textContent = state.canManageRoles
        ? 'Вы можете назначать и снимать любые системные и пользовательские роли.'
        : `Вашей роли разрешено выдавать и снимать: ${assignableDefs.map((d) => `${d.icon} ${d.name}`).join(', ')}.`;
    }

    $('roleAssignmentsGroups').innerHTML = defs.map((def) => {
      const users = Object.entries(assignments).filter(([, rId]) => rId === def.id).map(([u]) => u);
      const canTouch = allowedAssignSet.has(def.id);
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
                        ${(() => {
                          const tgMatch = String(u).match(/^(?:tg:)?(\d{5,15})$/i);
                          if (tgMatch) {
                            const tid = tgMatch[1];
                            const linkedGh = getLinkedGithubForTelegramId(tid);
                            const ava = linkedGh ? `https://github.com/${encodeURIComponent(linkedGh)}.png?size=64` : 'assets/dm-blacklist-128.png';
                            return `<img class="member-ava" src="${ava}" alt="" onerror="this.onerror=null;this.src='assets/dm-blacklist-128.png'" /><div><span style="color:#fff;font-weight:700;">tg:${escapeHtml(tid)}</span> <span class="badge badge-blue" style="font-size:10px;padding:1px 5px;">TG</span>${linkedGh ? ` <span class="muted" style="font-size:11px;">↔ @${escapeHtml(linkedGh)}</span>` : ''}<div class="muted" style="font-size:11px;">+${def.voteWeight} к голосу</div></div>`;
                          }
                          const linkedTg = getLinkedTelegramForGithub(u);
                          return `<img class="member-ava" src="https://github.com/${encodeURIComponent(u)}.png?size=64" alt="" onerror="this.onerror=null;this.src='assets/dm-blacklist-128.png'" /><div><a class="link" style="color:#fff;font-weight:700;" href="https://github.com/${encodeURIComponent(u)}" target="_blank" rel="noopener noreferrer">@${escapeHtml(u)}</a>${linkedTg?.telegramId ? ` <span class="muted" style="font-size:11px;">↔ tg:${escapeHtml(linkedTg.telegramId)}</span>` : ''}<div class="muted" style="font-size:11px;">${isOwner ? 'Владелец экосистемы' : `+${def.voteWeight} к голосу`}</div></div>`;
                        })()}
                      </div>
                      ${isOwner ? '<span class="badge badge-red">Владелец</span>' : (canTouch ? `<button class="btn btn-danger btn-xs" data-unassign-user="${escapeHtml(u)}" type="button">Снять роль</button>` : '<span class="badge badge-gray">Только просмотр</span>')}
                    </div>
                  `;
                }).join('')
              : '<div class="muted">Нет пользователей с этой ролью.</div>'}
          </div>
        </div>
      `;
    }).join('');

    $('roleAssignmentsGroups').querySelectorAll('[data-unassign-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = btn.getAttribute('data-unassign-user');
        const nextAssignments = { ...state.roles.assignments };
        delete nextAssignments[target];
        try {
          await saveRolesChange({ op: 'unassign', targetLogin: target, nextRolesObj: { ...state.roles, assignments: nextAssignments }, commitMsg: `chore(roles): remove role from @${target} by @${state.user.login}` });
          showToast(`Роль снята с @${target}`);
        } catch (err) { showToast(`Ошибка: ${err.message}`); }
      });
    });

    if (state.canManageRoles) {
      if (!$('editRoleId').value) renderAssignableRolesCheckboxes([], '');
      $('roleDefsList').innerHTML = defs.map((def) => {
        const delegatedNames = (def.assignableRoles || []).map((id) => { const td = getRoleDefById(id); return td ? `${td.icon} ${td.name}` : id; });
        const bits = [
          def.canDecideBans ? '🔨 Баны/разбаны' : null,
          def.canManageRoles ? '👑 Все роли' : (delegatedNames.length ? `🎯 Выдаёт: ${delegatedNames.join(', ')}` : null),
          def.canManageCategories ? '📁 Категории' : null,
          def.canApproveRoleRequests ? 'Заявки на роли' : null,
          def.canApproveSourceRequests ? 'Заявки на списки' : null,
          def.canDirectUnban ? 'Прямой разбан' : null,
          def.canBulkUnban ? 'Массовый разбан' : null,
          def.canEditVerdictComment ? 'Правка вердикта' : null,
          def.canManageSources ? 'Внешние списки' : null,
          def.canManageSettings ? '⚙️ Настройки' : null,
          def.canManageUsers ? '👥 Пользователи' : null,
          def.canBanUsers ? '🚫 Бан доступа' : null,
          def.canModerateForum ? '💬 Модерация форума' : null,
          def.canPinTopics ? '📌 Закреп тем' : null,
          def.canManageForumCategories ? '📂 Разделы форума' : null,
          def.canAccessPrivateForum ? '🔒 Закрытые разделы' : null,
        ].filter(Boolean);
        return `
          <div class="member-row">
            <div class="member-left" style="flex-wrap:wrap;gap:8px;">
              ${renderRoleBadgeHtml(def, true)}
              <span class="muted" style="font-size:12px;">${escapeHtml(bits.join(' · ') || 'Только вес голоса')}</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn btn-secondary btn-xs" data-edit-role="${escapeHtml(def.id)}" type="button">${UI_ICONS.edit}<span>Настроить</span></button>
              ${!def.system ? `<button class="btn btn-danger btn-xs" data-delete-role="${escapeHtml(def.id)}" type="button">${UI_ICONS.trash}<span>Удалить</span></button>` : ''}
            </div>
          </div>
        `;
      }).join('');

      $('roleDefsList').querySelectorAll('[data-edit-role]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const def = getRoleDefById(btn.getAttribute('data-edit-role'));
          if (!def) return;
          $('editRoleId').value = def.id;
          $('builderFormTitle').textContent = `Настройка роли: ${def.name}`;
          $('newRoleName').value = def.name;
          $('newRoleIcon').value = def.icon || '🏷';
          $('newRoleWeight').value = def.voteWeight;
          $('newRoleColor').value = def.color || '#38bdf8';
          $('newRoleCanDecide').checked = Boolean(def.canDecideBans);
          $('newRoleCanManageCategories').checked = Boolean(def.canManageCategories);
          $('newRoleCanApproveRoleReqs').checked = Boolean(def.canApproveRoleRequests);
          $('newRoleCanApproveSourceReqs').checked = Boolean(def.canApproveSourceRequests);
          $('newRoleCanDirectUnban').checked = Boolean(def.canDirectUnban);
          $('newRoleCanBulkUnban').checked = Boolean(def.canBulkUnban);
          $('newRoleCanEditVerdict').checked = Boolean(def.canEditVerdictComment);
          $('newRoleCanManageSources').checked = Boolean(def.canManageSources);
          $('newRoleCanManageSettings').checked = Boolean(def.canManageSettings);
          if ($('newRoleCanManageUsers')) $('newRoleCanManageUsers').checked = Boolean(def.canManageUsers);
          if ($('newRoleCanBanUsers')) $('newRoleCanBanUsers').checked = Boolean(def.canBanUsers);
          if ($('newRoleCanModerateForum')) $('newRoleCanModerateForum').checked = Boolean(def.canModerateForum);
          if ($('newRoleCanPinTopics')) $('newRoleCanPinTopics').checked = Boolean(def.canPinTopics);
          if ($('newRoleCanManageForumCategories')) $('newRoleCanManageForumCategories').checked = Boolean(def.canManageForumCategories);
          if ($('newRoleCanAccessPrivateForum')) $('newRoleCanAccessPrivateForum').checked = Boolean(def.canAccessPrivateForum);
          $('newRoleCanManage').checked = Boolean(def.canManageRoles);
          $('newRoleCanManage').disabled = def.id === 'admin';
          renderAssignableRolesCheckboxes(def.assignableRoles || [], def.id);
          $('saveRoleDefBtn').textContent = 'Сохранить изменения';
          $('cancelEditRoleBtn').classList.remove('hidden');
          $('rolesBuilderPanel').scrollIntoView({ behavior: 'smooth' });
        });
      });

      $('roleDefsList').querySelectorAll('[data-delete-role]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const rId = btn.getAttribute('data-delete-role');
          const nextDefs = state.roles.roleDefinitions.filter((d) => d.id !== rId).map((d) => ({ ...d, assignableRoles: (d.assignableRoles || []).filter((x) => x !== rId) }));
          const nextAssign = {};
          for (const [u, assignedId] of Object.entries(state.roles.assignments)) { if (assignedId !== rId) nextAssign[u] = assignedId; }
          try {
            await saveRolesChange({ op: 'replace_full', nextRolesObj: { ...state.roles, roleDefinitions: nextDefs, assignments: nextAssign }, commitMsg: `chore(roles): delete role ${rId} by @${state.user.login}` });
            showToast('Пользовательская роль удалена');
          } catch (err) { showToast(`Ошибка: ${err.message}`); }
        });
      });
    }

    if (state.canManageCategories) renderCategoriesManager();
    if (state.canApproveRoleRequests) loadPendingRoleRequests();
    else if ($('pendingRoleRequestsList')) $('pendingRoleRequestsList').innerHTML = '';
    if (canSeeSourcesTab) renderExternalSourcesManager();
    if (state.canApproveSourceRequests) loadPendingSourceRequests();
    else if ($('pendingSourceRequestsList')) $('pendingSourceRequestsList').innerHTML = '';
    if (state.canManageSettings) renderSettingsForm();
  }

  function resetRoleBuilderForm() {
    $('editRoleId').value = '';
    $('builderFormTitle').textContent = 'Создать новую роль';
    $('newRoleName').value = ''; $('newRoleIcon').value = '⚡'; $('newRoleWeight').value = '2'; $('newRoleColor').value = '#38bdf8';
    $('newRoleCanDecide').checked = false; $('newRoleCanManageCategories').checked = false;
    $('newRoleCanApproveRoleReqs').checked = false; $('newRoleCanApproveSourceReqs').checked = false;
    $('newRoleCanDirectUnban').checked = false; $('newRoleCanBulkUnban').checked = false; $('newRoleCanEditVerdict').checked = false;
    $('newRoleCanManageSources').checked = false; $('newRoleCanManageSettings').checked = false;
    if ($('newRoleCanManageUsers')) $('newRoleCanManageUsers').checked = false;
    if ($('newRoleCanBanUsers')) $('newRoleCanBanUsers').checked = false;
    if ($('newRoleCanModerateForum')) $('newRoleCanModerateForum').checked = false;
    if ($('newRoleCanPinTopics')) $('newRoleCanPinTopics').checked = false;
    if ($('newRoleCanManageForumCategories')) $('newRoleCanManageForumCategories').checked = false;
    if ($('newRoleCanAccessPrivateForum')) $('newRoleCanAccessPrivateForum').checked = false;
    $('newRoleCanManage').checked = false; $('newRoleCanManage').disabled = false;
    renderAssignableRolesCheckboxes([], '');
    $('saveRoleDefBtn').textContent = '+ Сохранить роль';
    $('cancelEditRoleBtn').classList.add('hidden');
  }

  // ---------------------------------------------------------------------------
  // Search & Quick Check (Includes Past-Ban / Unban History!)
  // ---------------------------------------------------------------------------
  function buildSearchHitsHtml(queryRaw) {
    const q = queryRaw.trim().toLowerCase().replace(/^@/, '');
    if (!q) return '';

    const caseHits = (state.index.cases || [])
      .filter((c) => [...getCaseTelegramIds(c), ...(c.usernames || []), ...(c.emails || []), ...(c.reporters || []), c.summary, c.lastVerdict?.note || ''].join(' ').toLowerCase().includes(q))
      .slice(0, 5);
    const extHits = state.externalIds
      .filter((id) => {
        const info = state.externalMap.get(id);
        return id.includes(q) || (info?.reason || '').toLowerCase().includes(q);
      })
      .slice(0, 5);

    if (!caseHits.length && !extHits.length) {
      const isId = /^\d{5,15}$/.test(q);
      return `
        <a class="search-hit" href="#/create?${isId ? `id=${encodeURIComponent(q)}` : `user=${encodeURIComponent(q)}`}">
          <span>Ничего не найдено по «${escapeHtml(q)}» — <strong>подать жалобу?</strong></span>
          <span class="badge badge-green">Чисто</span>
        </a>
      `;
    }

    return [
      ...caseHits.map((c) => {
        const meta = STATUS_META[c.status] || STATUS_META.PENDING;
        const repCnt = getCaseReporters(c).length;
        return `
          <a class="search-hit" href="#/case/${escapeHtml(c.telegramId)}">
            <span><strong>ID ${escapeHtml(c.telegramId)}</strong> ${(c.usernames || []).length ? `@${escapeHtml(c.usernames[0])}` : ''}${repCnt > 1 ? ` · 👥 ${repCnt}` : ''}</span>
            <span class="badge ${meta.badge}">${meta.icon} ${meta.label}${c.status === 'UNBANNED' && c.hadPastBan ? ' (был в ЧС)' : ''}</span>
          </a>
        `;
      }),
      ...extHits.filter((id) => !caseHits.some((c) => String(c.telegramId) === String(id))).map((id) => {
        const info = state.externalMap.get(id);
        return `
          <a class="search-hit" href="#/bedolaga/${escapeHtml(id)}">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><strong>ID ${escapeHtml(id)}</strong> · ${escapeHtml((info?.reason || '').slice(0, 52))}</span>
            <span class="badge badge-blue">🌐 Внешняя</span>
          </a>
        `;
      }),
    ].join('');
  }

  function runBulkCheck() {
    const rawText = $('bulkCheckInput')?.value || '';
    const tokens = Array.from(new Set(
      rawText
        .split(/[\s,;\t]+/)
        .map((x) => x.trim().replace(/^@+/, ''))
        .filter((x) => x.length >= 2)
    )).slice(0, 1000);

    const sumWrap = $('bulkCheckSummaryWrap');
    if (!tokens.length) {
      if (sumWrap) sumWrap.classList.add('hidden');
      state.bulkCheckRows = [];
      return;
    }

    const wlSet = getSystemWhitelistSetClient();
    const cases = Array.isArray(state.index?.cases) ? state.index.cases : [];
    const caseById = new Map();
    const caseByUser = new Map();
    const caseByEmail = new Map();
    for (const c of cases) {
      for (const id of getCaseTelegramIds(c)) caseById.set(id, c);
      for (const u of (c.usernames || [])) caseByUser.set(String(u).replace(/^@+/, '').toLowerCase(), c);
      for (const e of (c.emails || [])) caseByEmail.set(String(e).toLowerCase(), c);
    }
    const unbansMap = state.unbans?.entries || {};

    const rows = tokens.map((tok) => {
      const cleanDigits = tok.replace(/\D/g, '');
      const low = tok.toLowerCase();
      if (/^\d{4,15}$/.test(cleanDigits) && wlSet.has(cleanDigits)) {
        return { query: tok, id: cleanDigits, bucket: 'whitelist', label: '🛡 Белый список', badge: 'badge-green', details: 'Системный аккаунт Telegram', link: '' };
      }
      const found = (/^\d{5,15}$/.test(cleanDigits) ? caseById.get(cleanDigits) : null) || caseByUser.get(low) || caseByEmail.get(low) || null;
      if (found) {
        if (found.status === 'BANNED') {
          const extra = [found.expiresAt ? `до ${formatShortDateOnly(found.expiresAt)}` : '', (found.isRecidivist || Number(found.banCount) > 1) ? `Рецидив ×${Math.max(2, Number(found.banCount) || 2)}` : ''].filter(Boolean).join(', ');
          return { query: tok, id: String(found.telegramId), bucket: 'tier1', label: '🔴 Tier 1 · ЧС', badge: 'badge-red', details: `${found.summary || 'Подтверждён с пруфами'}${extra ? ` (${extra})` : ''}`, link: `#/case/${found.telegramId}` };
        }
        if (found.status === 'TIER3') {
          return { query: tok, id: String(found.telegramId), bucket: 'tier3', label: '🟠 Tier 3 · Форум (мало пруфов)', badge: 'badge-tier-unverified', details: found.summary || 'В Tier 3 (только blacklist-max.txt)', link: `#/case/${found.telegramId}` };
        }
        if (found.status === 'PENDING' || found.status === 'APPEALED') {
          return { query: tok, id: String(found.telegramId), bucket: 'tier4', label: found.status === 'APPEALED' ? '🟣 Tier 4 · Апелляция' : '🟣 Tier 4 · Проверка', badge: 'badge-purple', details: found.summary || 'На голосовании сообщества', link: `#/case/${found.telegramId}` };
        }
        if (found.status === 'UNBANNED') {
          const acq = isCaseAcquitted(found);
          return { query: tok, id: String(found.telegramId), bucket: acq ? 'acquitted' : 'pardoned', label: acq ? '✓ Оправдан' : '📜 Помилован', badge: acq ? 'badge-acquitted' : 'badge-pardoned', details: found.lastVerdict?.note || (acq ? 'Невиновность доказана' : 'Ранее был в ЧС'), link: `#/case/${found.telegramId}` };
        }
      }
      const extInfo = (/^\d{5,15}$/.test(cleanDigits) ? state.externalMap.get(cleanDigits) : null) || state.externalMap.get(tok) || null;
      if (extInfo) {
        const ub = unbansMap[cleanDigits] || unbansMap[tok] || null;
        if (ub && ub.scope !== 'verified_only') {
          const acq = ub.unbanReasonType === 'acquitted';
          return { query: tok, id: cleanDigits || tok, bucket: acq ? 'acquitted' : 'pardoned', label: acq ? '✓ Оправдан' : '📜 Помилован', badge: acq ? 'badge-acquitted' : 'badge-pardoned', details: ub.reason || 'Снят из внешних баз', link: `/#/bedolaga/${encodeURIComponent(cleanDigits || tok)}`.replace(/^\/#/, '#') };
        }
        const isVer = String(extInfo.trustTier || '').toLowerCase() === 'verified';
        if (isVer && ub?.scope === 'verified_only') {
          return { query: tok, id: cleanDigits || tok, bucket: 'pardoned', label: '📜 Снят (только Tier 2)', badge: 'badge-pardoned', details: ub.reason || '', link: `#/bedolaga/${encodeURIComponent(cleanDigits || tok)}` };
        }
        const srcs = (extInfo.sources || []).map((s) => s.name || s.id).join(' + ') || 'Внешняя база';
        return {
          query: tok,
          id: cleanDigits || tok,
          bucket: isVer ? 'tier2' : 'tier3',
          label: isVer ? '🔵 Tier 2 · Пруфы' : '🟠 Tier 3 · Без пруфов',
          badge: isVer ? 'badge-tier-verified' : 'badge-tier-unverified',
          details: `${srcs}: ${extInfo.reason || 'без описания'}`,
          link: `#/bedolaga/${encodeURIComponent(cleanDigits || tok)}`,
        };
      }
      return { query: tok, id: /^\d{5,15}$/.test(cleanDigits) ? cleanDigits : '', bucket: 'clean', label: '✅ Чистый', badge: 'badge-green', details: 'Совпадений не найдено', link: '' };
    });

    state.bulkCheckRows = rows;
    state.bulkCheckFilter = 'all';
    if (sumWrap) sumWrap.classList.remove('hidden');
    $('bulkCheckCsvBtn')?.classList.remove('hidden');
    $('bulkCheckCopyBadBtn')?.classList.remove('hidden');
    renderBulkCheckResults();
  }

  function renderBulkCheckResults() {
    const rows = Array.isArray(state.bulkCheckRows) ? state.bulkCheckRows : [];
    const sumGrid = $('bulkCheckSummaryGrid');
    const fltRow = $('bulkCheckFilterRow');
    const resWrap = $('bulkCheckResults');
    if (!sumGrid || !fltRow || !resWrap) return;
    const cnt = (b) => rows.filter((r) => r.bucket === b).length;
    const tiles = [
      ['all', 'Всего', rows.length, ''],
      ['tier1', 'Tier 1 ЧС', cnt('tier1'), 'is-red'],
      ['tier2', 'Tier 2 Пруфы', cnt('tier2'), 'is-blue'],
      ['tier3', 'Tier 3 Без пруфов', cnt('tier3'), 'is-amber'],
      ['tier4', 'Tier 4 Голосование', cnt('tier4'), 'is-purple'],
      ['acquitted', 'Оправданы', cnt('acquitted'), 'is-green'],
      ['pardoned', 'Помилованы', cnt('pardoned'), 'is-slate'],
      ['whitelist', 'Whitelist', cnt('whitelist'), 'is-green'],
      ['clean', 'Чистые', cnt('clean'), 'is-green'],
    ];
    sumGrid.innerHTML = tiles.slice(1).map(([k, lbl, n, cls]) => `<button type="button" class="bulk-sum-tile ${cls} ${state.bulkCheckFilter === k ? 'active' : ''}" data-bulk-flt="${k}"><strong>${n}</strong><span>${lbl}</span></button>`).join('');
    fltRow.innerHTML = tiles.filter(([, , n], i) => i === 0 || n > 0).map(([k, lbl, n]) => `<button type="button" class="sort-tab ${state.bulkCheckFilter === k ? 'active' : ''}" data-bulk-flt="${k}">${lbl} (${n})</button>`).join('');
    const shown = state.bulkCheckFilter === 'all' ? rows : rows.filter((r) => r.bucket === state.bulkCheckFilter);
    resWrap.innerHTML = shown.length
      ? `<table class="bulk-table"><thead><tr><th>Запрос</th><th>Статус</th><th>Детали</th><th></th></tr></thead><tbody>${shown.map((r) => `<tr><td><code class="mono-id">${escapeHtml(r.query)}</code></td><td><span class="badge ${r.badge}">${r.label}</span></td><td class="muted">${escapeHtml(String(r.details || '').slice(0, 140))}</td><td>${r.link ? `<a class="link" href="${escapeHtml(r.link)}">Открыть →</a>` : ''}</td></tr>`).join('')}</tbody></table>`
      : '<div class="muted">Нет записей для выбранного фильтра.</div>';
    document.querySelectorAll('[data-bulk-flt]').forEach((b) => {
      b.addEventListener('click', () => {
        state.bulkCheckFilter = b.getAttribute('data-bulk-flt') || 'all';
        renderBulkCheckResults();
      });
    });
  }

  function renderBulkCheckPage() {
    if ((state.bulkCheckRows || []).length) {
      $('bulkCheckSummaryWrap')?.classList.remove('hidden');
      renderBulkCheckResults();
    }
  }

  function runQuickCheck() {
    const raw = $('quickCheckInput').value.trim().replace(/^@/, '');
    const out = $('quickCheckResult');
    if (!raw) { out.classList.add('hidden'); return; }

    const lower = raw.toLowerCase();
    const wlSet = getSystemWhitelistSetClient();
    const cleanDigits = raw.replace(/\D/g, '');
    const found = (state.index.cases || []).find((c) => getCaseTelegramIds(c).includes(raw) || (c.usernames || []).some((u) => u.toLowerCase() === lower) || (c.emails || []).some((em) => em.toLowerCase() === lower));
    const extInfo = state.externalMap.get(raw) || null;

    out.classList.remove('hidden');
    if (/^\d{4,15}$/.test(cleanDigits) && wlSet.has(cleanDigits)) {
      out.innerHTML = `<span class="badge badge-green" style="margin-bottom:6px;">🛡 Системный Whitelist</span><div class="muted">ID ${escapeHtml(cleanDigits)} защищён системным белым списком и исключён из всех фидов.</div>`;
    } else if (found) {
      const meta = STATUS_META[found.status] || STATUS_META.PENDING;
      const repCnt = getCaseReporters(found).length;
      out.innerHTML = `
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px;">
          <span class="badge ${meta.badge}">${meta.icon} ${meta.label}</span>
          ${getUnbanBadgeHtml(found)}
          ${getTempBanAndRecidivismHtml(found)}
        </div>
        <div style="font-weight:800;margin-bottom:3px;">ID: ${escapeHtml(found.telegramId)} ${repCnt > 1 ? `· 👥 Жалоб: ${repCnt}` : ''}</div>
        <a href="#/case/${escapeHtml(found.telegramId)}" class="btn btn-primary btn-sm btn-full">Открыть досье →</a>
      `;
    } else if (extInfo) {
      const srcName = (extInfo.sources || []).map((s) => s.name).join(' + ') || 'Внешняя база';
      out.innerHTML = `
        <span class="badge badge-blue" style="margin-bottom:6px;">🌐 ${escapeHtml(srcName)}</span>
        <div style="font-weight:800;margin-bottom:3px;">ID: ${escapeHtml(raw)}</div>
        <div class="muted" style="font-size:11.5px;margin-bottom:7px;">${escapeHtml(extInfo.reason)}</div>
        <a href="#/bedolaga/${escapeHtml(raw)}" class="btn btn-primary btn-sm btn-full">Открыть карточку →</a>
      `;
    } else {
      out.innerHTML = `
        <span class="badge badge-green" style="margin-bottom:6px;">Чисто</span>
        <div class="muted" style="margin-bottom:6px;">«${escapeHtml(raw)}» не найден в чёрных списках.</div>
        <a href="#/create?${/^\d{5,15}$/.test(raw) ? `id=${encodeURIComponent(raw)}` : `user=${encodeURIComponent(raw)}`}" class="btn btn-secondary btn-sm btn-full">+ Подать жалобу</a>
      `;
    }
  }

  // ---------------------------------------------------------------------------
  // Per-User Telegram Notifications Modal + Mandatory Role Locks + Worker Sync
  // ---------------------------------------------------------------------------
  function defaultNotifPrefs() {
    return {
      enabled: true,
      extEnabled: true,
      chatId: '',
      events: { newReport: true, newProof: true, banDecided: true, newAppeal: true, unbanDecided: true, externalSync: false, incomingRequest: true, forumReply: true, forumMention: true, forumSolution: true, forumCategoryTopic: false, forumModerationReport: true, caseComment: true },
      extEvents: { newReport: true, newProof: true, banDecided: true, newAppeal: true, unbanDecided: false, incomingRequest: true, forumReply: true, forumMention: true, forumSolution: true, forumCategoryTopic: false, forumModerationReport: true, caseComment: true },
      categories: [],
      watchedIds: [],
    };
  }

  function loadUserNotifPrefs() {
    const base = defaultNotifPrefs();
    try {
      const saved = JSON.parse(localStorage.getItem(NOTIF_PREF_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        return {
          ...base, ...saved,
          events: { ...base.events, ...(saved.events || {}) },
          extEvents: { ...base.extEvents, ...(saved.extEvents || {}) },
          categories: Array.isArray(saved.categories) ? saved.categories : [],
          watchedIds: Array.isArray(saved.watchedIds) ? saved.watchedIds : [],
        };
      }
    } catch {}
    return base;
  }

  function updateBellDot() {
    const prefs = loadUserNotifPrefs();
    const active = Boolean(prefs.enabled && /^-?\d{5,20}$/.test(String(prefs.chatId || '').trim()));
    $('notifActiveDot')?.classList.toggle('hidden', !active);
  }


  function getPortalInboxStorageKey() {
    const login = String(state.user?.linkedGithub || state.user?.login || '').trim().toLowerCase();
    return login ? `dm_portal_inbox_v674_${login}` : '';
  }

  function getPortalAlertsCacheKey() {
    const login = String(state.user?.linkedGithub || state.user?.login || '').trim().toLowerCase();
    return login ? `dm_portal_alerts_cache_v6747_${login}` : '';
  }

  function saveCachedPortalAlerts(list) {
    const key = getPortalAlertsCacheKey();
    if (!key) return;
    try {
      localStorage.setItem(key, JSON.stringify((Array.isArray(list) ? list : []).slice(0, 120)));
    } catch {}
  }

  function hydrateCachedPortalAlerts() {
    const key = getPortalAlertsCacheKey();
    if (!key) return;
    try {
      const raw = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(raw) && raw.length) {
        const { readKeys, dismissedKeys } = loadPortalInboxState();
        state.portalAlerts = raw
          .filter((a) => a && a.key && !dismissedKeys.has(String(a.key)))
          .map((a) => ({ ...a, read: Boolean(a.read || readKeys.has(String(a.key))) }));
        renderPortalPriorityBar();
      }
    } catch {}
  }

  function loadPortalInboxState() {
    const key = getPortalInboxStorageKey();
    if (!key) return { readKeys: new Set(), dismissedKeys: new Set() };
    try {
      const raw = JSON.parse(localStorage.getItem(key) || '{}');
      return {
        readKeys: new Set(Array.isArray(raw.readKeys) ? raw.readKeys.map(String) : []),
        dismissedKeys: new Set(Array.isArray(raw.dismissedKeys) ? raw.dismissedKeys.map(String) : []),
      };
    } catch {
      return { readKeys: new Set(), dismissedKeys: new Set() };
    }
  }

  function normalizeInboxKey(rawKey) {
    const s = String(rawKey || '').trim().toLowerCase();
    if (!s) return '';
    let m = s.match(/^(?:portal_chat|requestchat):(\d+):(.+)$/);
    if (m) return `chat:${m[1]}:${m[2]}`;
    m = s.match(/^(?:portal_req|incomingrequest):(?:role-request|source-request):(\d+)(?::(resubmitted|needs_revision|clarification|open))?/);
    if (m) return `req:${m[1]}:${m[2] || 'open'}`;
    m = s.match(/^(?:portal_appeal|newappeal):(\d+):(.+)$/);
    if (m) return `appeal:${m[1]}:${m[2]}`;
    return s;
  }

  function broadcastInboxSyncToExtension(readKeys = [], dismissedKeys = [], markAllRead = false) {
    const login = String(state.user?.linkedGithub || state.user?.login || '').trim().toLowerCase();
    try {
      window.postMessage({
        source: 'dm-portal',
        type: 'PORTAL_INBOX_STATE',
        readKeys: Array.from(readKeys).slice(-300),
        dismissedKeys: Array.from(dismissedKeys).slice(-300),
        markAllRead: Boolean(markAllRead),
      }, window.location.origin);
    } catch {}
    if (login) {
      try {
        localStorage.setItem(`dm_portal_inbox_sync_${login}`, JSON.stringify({
          at: Date.now(),
          readKeys: Array.from(readKeys).slice(-300),
          dismissedKeys: Array.from(dismissedKeys).slice(-300),
          markAllRead: Boolean(markAllRead),
        }));
      } catch {}
    }
  }

  function savePortalInboxState(readSet, dismissedSet, syncOpts = null) {
    const key = getPortalInboxStorageKey();
    if (!key) return;
    const readArr = Array.from(readSet).slice(-500);
    const disArr = Array.from(dismissedSet).slice(-500);
    try {
      localStorage.setItem(key, JSON.stringify({ readKeys: readArr, dismissedKeys: disArr }));
    } catch {}
    if (syncOpts) {
      broadcastInboxSyncToExtension(syncOpts.readKeys || readArr, syncOpts.dismissedKeys || disArr, Boolean(syncOpts.markAllRead));
    }
  }

  function syncPortalInboxServer(apiPath, payload) {
    const base = state.vpsMode ? '' : getTelegramBackendUrl();
    if (!state.token || (!state.vpsMode && !base)) return;
    fetch(`${base}${apiPath}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}` },
      body: JSON.stringify(payload || {}),
    }).catch(() => {});
  }

  function markPortalAlertRead(alertKey, silent = false) {
    if (!alertKey) return;
    const { readKeys, dismissedKeys } = loadPortalInboxState();
    readKeys.add(String(alertKey));
    savePortalInboxState(readKeys, dismissedKeys, { readKeys: [String(alertKey)] });
    state.portalAlerts = state.portalAlerts.map((a) => (a.key === alertKey ? { ...a, read: true } : a));
    saveCachedPortalAlerts(state.portalAlerts);
    syncPortalInboxServer('/api/notifications/inbox/read', { keys: [String(alertKey)] });
    if (!silent) {
      renderPortalPriorityBar();
      if (!$('portalInboxModal')?.classList.contains('hidden')) renderPortalInboxModal();
    }
  }

  function markRequestChatAlertsRead(issueNumber, messages = null, { onlyIncoming = false } = {}) {
    const numStr = String(issueNumber || '').trim();
    if (!numStr || !state.user) return;
    const myLoginLow = String(state.user?.linkedGithub || state.user?.login || '').replace(/^@+/, '').trim().toLowerCase();
    const { readKeys, dismissedKeys } = loadPortalInboxState();
    const keysToMark = new Set();

    if (Array.isArray(messages)) {
      for (const cm of messages) {
        if (!cm) continue;
        if (onlyIncoming && myLoginLow && String(cm.actor || '').toLowerCase() === myLoginLow) continue;
        const msgKey = `portal_chat:${numStr}:${cm.id || cm.at}`;
        keysToMark.add(msgKey);
      }
    }

    let changed = false;
    state.portalAlerts = (state.portalAlerts || []).map((a) => {
      if (!a || a.read) return a;
      const isMatchKey = keysToMark.has(String(a.key || ''));
      const isMatchPrefix = !Array.isArray(messages) && String(a.key || '').startsWith(`portal_chat:${numStr}:`);
      if (isMatchKey || isMatchPrefix) {
        readKeys.add(String(a.key));
        changed = true;
        return { ...a, read: true };
      }
      return a;
    });

    if (changed) {
      savePortalInboxState(readKeys, dismissedKeys, { readKeys: Array.from(keysToMark) });
      saveCachedPortalAlerts(state.portalAlerts);
      renderPortalPriorityBar();
      if (!$('portalInboxModal')?.classList.contains('hidden')) renderPortalInboxModal();
    }
  }

  function dismissPortalAlert(alertKey) {
    if (!alertKey) return;
    const { readKeys, dismissedKeys } = loadPortalInboxState();
    dismissedKeys.add(String(alertKey));
    savePortalInboxState(readKeys, dismissedKeys, { dismissedKeys: [String(alertKey)] });
    syncPortalInboxServer('/api/notifications/inbox/dismiss', { keys: [String(alertKey)] });
    state.portalAlerts = state.portalAlerts.filter((a) => a.key !== alertKey);
    saveCachedPortalAlerts(state.portalAlerts);
    renderPortalPriorityBar();
    if (!$('portalInboxModal')?.classList.contains('hidden')) renderPortalInboxModal();
  }

  function markAllPortalAlertsRead() {
    const { readKeys, dismissedKeys } = loadPortalInboxState();
    const allKeys = state.portalAlerts.map((a) => String(a.key));
    for (const k of allKeys) readKeys.add(k);
    savePortalInboxState(readKeys, dismissedKeys, { readKeys: allKeys, markAllRead: true });
    syncPortalInboxServer('/api/notifications/inbox/read', { markAll: true, keys: allKeys });
    state.portalAlerts = state.portalAlerts.map((a) => ({ ...a, read: true }));
    saveCachedPortalAlerts(state.portalAlerts);
    renderPortalPriorityBar();
    renderPortalInboxModal();
  }

  function clearReadPortalAlerts() {
    const { readKeys, dismissedKeys } = loadPortalInboxState();
    for (const a of state.portalAlerts) {
      if (a.read) dismissedKeys.add(String(a.key));
    }
    const cleared = state.portalAlerts.filter((a) => a.read).map((a) => String(a.key));
    savePortalInboxState(readKeys, dismissedKeys, { dismissedKeys: cleared });
    if (cleared.length) syncPortalInboxServer('/api/notifications/inbox/dismiss', { keys: cleared });
    state.portalAlerts = state.portalAlerts.filter((a) => !a.read);
    saveCachedPortalAlerts(state.portalAlerts);
    renderPortalPriorityBar();
    renderPortalInboxModal();
  }

  function getPortalAppealStakeholderForCase(c) {
    if (!c || c.status !== 'APPEALED') return null;
    const loginLow = String(state.user?.linkedGithub || state.user?.login || '').replace(/^@+/, '').trim().toLowerCase();
    if (!loginLow) return null;

    const parseLogins = (raw) => (Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/))
      .map((x) => String(x || '').replace(/^@+/, '').trim().toLowerCase()).filter(Boolean);

    const compSet = new Set(parseLogins([c.author, ...(Array.isArray(c.reporters) ? c.reporters : [])]));
    const isComplaintAuthor = compSet.has(loginLow);

    const caseSourceNames = getCaseExternalSourceNames(c).map((s) => s.toLowerCase());
    const caseSourceIds = new Set();
    if (Array.isArray(c.externalSources)) {
      for (const s of c.externalSources) caseSourceIds.add(String(typeof s === 'object' ? (s.id || s.name) : s).toLowerCase());
    }
    for (const oneId of getCaseTelegramIds(c)) {
      const ext = state.externalMap?.get(String(oneId));
      if (ext && Array.isArray(ext.sources)) {
        for (const s of ext.sources) caseSourceIds.add(String(s.id || s.name).toLowerCase());
      }
    }
    if (c.inBedolagaUpstream) caseSourceIds.add('bedolaga');

    const ownedSources = [];
    for (const cfgSrc of (Array.isArray(state.config?.externalSources) ? state.config.externalSources : [])) {
      const cid = String(cfgSrc?.id || '').toLowerCase();
      const cname = String(cfgSrc?.name || '').toLowerCase();
      const hit = (cid && caseSourceIds.has(cid)) || (cname && caseSourceNames.includes(cname));
      if (!hit) continue;
      if (parseLogins([cfgSrc.author, ...(Array.isArray(cfgSrc.authors) ? cfgSrc.authors : [])]).includes(loginLow)) {
        ownedSources.push(String(cfgSrc.name || cfgSrc.id));
      }
    }

    if (!isComplaintAuthor && !ownedSources.length) return null;
    if (isComplaintAuthor && ownedSources.length) {
      return { badge: 'АПЕЛЛЯЦИЯ · ВАША ЖАЛОБА И БАЗА', sourceNames: ownedSources };
    }
    if (isComplaintAuthor) {
      return { badge: 'АПЕЛЛЯЦИЯ · ВАША ЖАЛОБА', sourceNames: [] };
    }
    return { badge: 'АПЕЛЛЯЦИЯ · ВАША ВНЕШНЯЯ БАЗА', sourceNames: ownedSources };
  }

  async function refreshPortalPriorityAlerts() {
    if (!state.token || !state.user) {
      state.portalAlerts = [];
      renderPortalPriorityBar();
      return;
    }

    const { readKeys, dismissedKeys } = loadPortalInboxState();
    const myLoginLow = String(state.user?.linkedGithub || state.user?.login || '').replace(/^@+/, '').trim().toLowerCase();
    const collected = [];

    // 1. Personal Appeal Alerts (complaint author OR external list author)
    for (const c of (state.index?.cases || [])) {
      if (!c || c.status !== 'APPEALED') continue;
      const st = getPortalAppealStakeholderForCase(c);
      if (!st) continue;
      const tgId = String(c.telegramId);
      const uPart = (c.usernames || []).length ? ` (@${c.usernames[0]})` : '';
      const key = `portal_appeal:${tgId}:${c.activeIssue?.number || c.latestIssueNumber || c.updatedAt || ''}`;
      if (dismissedKeys.has(key)) continue;

      const srcNote = st.sourceNames.length ? `База: ${st.sourceNames.join(', ')} · ` : '';
      collected.push({
        key,
        kind: 'appeal',
        badge: st.badge,
        title: `Открыта апелляция по Telegram ID ${tgId}${uPart}`,
        body: `${srcNote}${String(c.summary || 'Проверьте контрдоказательства и проголосуйте в карточке.').slice(0, 180)}`,
        route: `/case/${tgId}`,
        at: c.activeIssue?.createdAt || c.updatedAt || new Date().toISOString(),
        read: readKeys.has(key),
      });
    }

    // 2. Private Application Chat & Status Updates (role-request & source-request)
    let reqFetchOk = false;
    try {
      let accessibleIssues = [];
      if (state.vpsMode) {
        accessibleIssues = await vpsApi('/api/vps/requests?all_accessible=1');
        reqFetchOk = true;
      } else if (usePrivateRequestsApi()) {
        const pr = await privateReqApi('/api/private-requests?kind=all&state=all');
        accessibleIssues = Array.isArray(pr?.requests) ? pr.requests : [];
        reqFetchOk = true;
      } else {
        const [rRes, sRes] = await Promise.all([
          ghApiConditional(`/repos/${state.repoFull}/issues?state=all&labels=role-request&per_page=60`),
          ghApiConditional(`/repos/${state.repoFull}/issues?state=all&labels=source-request&per_page=60`),
        ]);
        const rArr = Array.isArray(rRes.data) ? rRes.data.map((x) => ({ ...x, _kind: 'role-request' })) : [];
        const sArr = Array.isArray(sRes.data) ? sRes.data.map((x) => ({ ...x, _kind: 'source-request' })) : [];
        accessibleIssues = [...rArr, ...sArr];
        reqFetchOk = true;
      }

      let liveRoleActive = 0;
      let liveSourceActive = 0;

      for (const iss of (Array.isArray(accessibleIssues) ? accessibleIssues : [])) {
        if (!iss || iss.pull_request || isRequestDeleted(iss)) continue;
        const labels = (iss.labels || []).map((l) => String(l.name || '').toLowerCase());
        const kind = iss.kind || iss._kind || (labels.includes('role-request') ? 'role-request' : 'source-request');
        const isRoleReq = kind === 'role-request';
        const isApprover = isRoleReq ? state.canApproveRoleRequests : state.canApproveSourceRequests;

        const reqPayload = isRoleReq ? parseRoleRequestIssuePayload(iss) : parseSourceRequestIssuePayload(iss);
        const applicantLow = String(reqPayload.applicant || iss.user?.login || '').replace(/^@+/, '').trim().toLowerCase();
        const isMyApp = Boolean(myLoginLow && applicantLow === myLoginLow);

        if (!isApprover && !isMyApp) continue;

        let chatMessages = [];
        if (state.vpsMode || iss.private || (usePrivateRequestsApi() && Array.isArray(iss.payload?.chat))) {
          chatMessages = Array.isArray(iss.payload?.chat) ? iss.payload.chat : [];
        } else if ((iss.comments || 0) > 0) {
          try {
            const cRes = await ghApiConditional(`/repos/${state.repoFull}/issues/${iss.number}/comments?per_page=50`);
            for (const cm of (Array.isArray(cRes.data) ? cRes.data : [])) {
              const m = String(cm?.body || '').match(/<!--\s*DM_APP_CHAT\s*([\s\S]*?)\s*-->/);
              if (!m) continue;
              try {
                const parsed = JSON.parse(m[1]);
                chatMessages.push({
                  id: cm.id,
                  actor: parsed.actor || cm.user?.login || 'user',
                  role: parsed.role || 'reviewer',
                  action: parsed.action || 'message',
                  message: parsed.message || '',
                  at: parsed.at || cm.created_at,
                });
              } catch {}
            }
          } catch {}
        }

        const issBucket = getRequestBucket(iss);
        const issStage = getRequestStageFromIssue(iss);
        if (isApprover && issBucket !== 'history') {
          if (isRoleReq) liveRoleActive += 1;
          else liveSourceActive += 1;

          const hasResubmitChat = chatMessages.some((cm) => cm && cm.action === 'resubmit');
          const reqKey = `portal_req:${kind}:${iss.number}:${issStage || 'open'}`;
          if (!(issStage === 'resubmitted' && hasResubmitChat) && !dismissedKeys.has(reqKey)) {
            const stageBadge = issStage === 'resubmitted'
              ? 'ПОВТОРНАЯ ЗАЯВКА'
              : (issStage === 'needs_revision'
                ? 'НА ДОРАБОТКЕ'
                : (issStage === 'clarification'
                  ? 'ОЖИДАЕТ ПОЯСНЕНИЙ'
                  : (isRoleReq ? 'ЗАЯВКА НА РОЛЬ' : 'ЗАЯВКА НА БАЗУ')));
            collected.push({
              key: reqKey,
              kind: 'request',
              badge: stageBadge,
              title: isRoleReq
                ? `Заявка на роль #${iss.number} от @${reqPayload.applicant}`
                : `Заявка на базу «${reqPayload.name || iss.title}» (#${iss.number}) от @${reqPayload.applicant}`,
              body: isRoleReq
                ? String(reqPayload.reason || 'Ожидает рассмотрения в разделе «Выдача ролей».').slice(0, 180)
                : String(reqPayload.url || 'Ожидает проверки в разделе «Внешние списки».').slice(0, 180),
              route: '/roles',
              manageTab: isRoleReq ? 'assign' : 'sources',
              reqTab: issBucket,
              at: iss.updated_at || iss.created_at || new Date().toISOString(),
              read: readKeys.has(reqKey),
            });
          }
        }

        const actionBadges = {
          approve: 'ЗАЯВКА ОДОБРЕНА',
          reject: 'ЗАЯВКА ОТКЛОНЕНА',
          resubmit: 'ПОВТОРНАЯ ПОДАЧА',
          needs_revision: 'НА ДОРАБОТКУ',
          clarification: 'ЗАПРОС ПОЯСНЕНИЙ',
          message: 'ЧАТ ПО ЗАЯВКЕ · ЛС',
        };

        for (const cm of chatMessages) {
          const senderLow = String(cm.actor || '').toLowerCase();
          if (senderLow === myLoginLow) continue; // Don't alert user about their own message
          const key = `portal_chat:${iss.number}:${cm.id || cm.at}`;
          if (dismissedKeys.has(key)) continue;

          const targetRoute = isMyApp && !isApprover ? (isRoleReq ? '/rules' : '/bedolaga') : '/roles';
          collected.push({
            key,
            kind: 'chat',
            badge: actionBadges[cm.action] || 'ЧАТ ПО ЗАЯВКЕ · ЛС',
            title: `${iss.title || `Заявка #${iss.number}`} (от @${cm.actor})`,
            body: String(cm.message || 'Новое личное сообщение по заявке.').slice(0, 180),
            route: targetRoute,
            manageTab: isRoleReq ? 'assign' : 'sources',
            reqTab: issBucket,
            at: cm.at || iss.updated_at || iss.created_at,
            read: readKeys.has(key),
          });
        }
      }

      if (state.canApproveRoleRequests) state.pendingRoleReqCount = liveRoleActive;
      if (state.canApproveSourceRequests) state.pendingSourceReqCount = liveSourceActive;
      updateAdminRequestBadges();
    } catch {
      reqFetchOk = false;
    }

    // Preserve previous unread request/chat alerts if live fetch failed transiently (never wipe bell badge!)
    if (!reqFetchOk && Array.isArray(state.portalAlerts) && state.portalAlerts.length) {
      for (const prev of state.portalAlerts) {
        if (!prev || prev.kind === 'appeal' || dismissedKeys.has(prev.key)) continue;
        if (!collected.some((x) => x.key === prev.key)) {
          collected.push({ ...prev, read: Boolean(prev.read || readKeys.has(prev.key)) });
        }
      }
    }

    // Sort newest first, unread on top
    collected.sort((a, b) => {
      if (a.read !== b.read) return a.read ? 1 : -1;
      return (Date.parse(b.at || '') || 0) - (Date.parse(a.at || '') || 0);
    });

    // 3. Merge unified server inbox events (forum replies, @mentions, solutions, moderation reports)
    const inboxBase = state.vpsMode ? '' : getTelegramBackendUrl();
    if (state.token && (state.vpsMode || inboxBase)) {
      try {
        const ir = await fetch(`${inboxBase}/api/notifications/inbox`, {
          headers: { Authorization: `Bearer ${state.token}` },
          cache: 'no-store',
        });
        if (ir.ok) {
          const idata = await ir.json().catch(() => null);
          if (idata && Array.isArray(idata.items)) {
            const seenKeys = new Set(collected.map((x) => x.key));
            for (const ev of idata.items) {
              if (!ev || !ev.key || seenKeys.has(ev.key) || dismissedKeys.has(ev.key)) continue;
              seenKeys.add(ev.key);
              collected.push({
                key: ev.key,
                kind: ev.kind || 'forumReply',
                badge: ev.badge || 'ФОРУМ',
                title: ev.title || 'Уведомление',
                body: ev.body || '',
                route: ev.route || '/forum',
                at: ev.at || new Date().toISOString(),
                read: Boolean(ev.read || readKeys.has(ev.key)),
              });
            }
            collected.sort((a, b) => (Date.parse(b.at || '') || 0) - (Date.parse(a.at || '') || 0));
          }
        }
      } catch {}
    }

    state.portalAlerts = collected;
    saveCachedPortalAlerts(collected);
    renderPortalPriorityBar();
    if (!$('portalInboxModal')?.classList.contains('hidden')) renderPortalInboxModal();
  }

  function renderPortalPriorityBar() {
    const bar = $('portalPriorityBar');
    const badgeEl = $('portalUnreadBadge');
    const unread = (state.portalAlerts || []).filter((a) => !a.read);

    if (badgeEl) {
      badgeEl.textContent = unread.length > 99 ? '99+' : String(unread.length);
      badgeEl.classList.toggle('hidden', unread.length === 0);
    }

    if (!bar) return;
    // Keep request/chat alerts inside the bell inbox modal; hide duplicate top banners on pages
    const hashPath = String(window.location.hash || '').replace(/^#/, '').split('?')[0];
    const isMiniApp = document.body.classList.contains('tg-miniapp') || Boolean(window.Telegram?.WebApp?.initData);
    const barAlerts = unread.filter((a) => {
      if (!a) return false;
      if (a.kind === 'request' || a.kind === 'chat') return false;
      if (isMiniApp && a.kind !== 'appeal') return false;
      if (a.kind === 'appeal' && hashPath === a.route) return false;
      return true;
    });

    if (!state.token || !state.user || !barAlerts.length) {
      bar.classList.add('hidden');
      bar.innerHTML = '';
      return;
    }

    bar.classList.remove('hidden');
    const shown = barAlerts.slice(0, 4);
    const extraCount = barAlerts.length - shown.length;

    bar.innerHTML = shown.map((a) => `
      <div class="pp-banner ${a.kind === 'appeal' ? 'pp-appeal' : (a.kind === 'request' ? 'pp-request' : 'pp-chat')}">
        <div class="pp-banner-main">
          <div class="pp-banner-top">
            <span class="badge ${a.kind === 'appeal' ? 'badge-purple' : (a.kind === 'request' ? 'badge-orange' : 'badge-blue')}">${escapeHtml(a.badge)}</span>
            <span class="pp-banner-title">${escapeHtml(a.title)}</span>
            <span class="muted" style="font-size:11px;">· ${formatDate(a.at)}</span>
          </div>
          <div class="pp-banner-desc">${escapeHtml(a.body)}</div>
        </div>
        <div class="pp-banner-actions">
          <button class="btn btn-primary btn-xs" data-pp-open="${escapeHtml(a.key)}" data-pp-route="${escapeHtml(a.route)}" data-pp-tab="${escapeHtml(a.manageTab || '')}" data-pp-reqtab="${escapeHtml(a.reqTab || '')}" type="button">Открыть →</button>
          <button class="btn btn-secondary btn-xs" data-pp-read="${escapeHtml(a.key)}" type="button" title="Отметить прочитанным">${UI_ICONS.check}<span>Прочитано</span></button>
          <button class="icon-btn icon-btn-sm" data-pp-dismiss="${escapeHtml(a.key)}" type="button" title="Закрыть навсегда">✕</button>
        </div>
      </div>
    `).join('') + (extraCount > 0 ? `
      <div style="display:flex;justify-content:flex-end;">
        <button id="ppShowAllInboxBtn" class="btn btn-secondary btn-xs" type="button">Показать все непрочитанные уведомления (+${extraCount})</button>
      </div>
    ` : '');

    bar.querySelectorAll('[data-pp-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.getAttribute('data-pp-open');
        const route = btn.getAttribute('data-pp-route');
        const mTab = btn.getAttribute('data-pp-tab') || 'assign';
        const rTab = btn.getAttribute('data-pp-reqtab') || '';
        markPortalAlertRead(k, false);
        if (route === '/roles') {
          if (rTab) {
            if (mTab === 'sources') state.sourceReqsTab = rTab;
            else if (mTab === 'assign') state.roleReqsTab = rTab;
          }
          state.activeManageTab = mTab;
          switchManageTab(mTab);
        }
        navigateTo(route);
      });
    });
    bar.querySelectorAll('[data-pp-read]').forEach((btn) => {
      btn.addEventListener('click', () => markPortalAlertRead(btn.getAttribute('data-pp-read'), false));
    });
    bar.querySelectorAll('[data-pp-dismiss]').forEach((btn) => {
      btn.addEventListener('click', () => dismissPortalAlert(btn.getAttribute('data-pp-dismiss')));
    });
    $('ppShowAllInboxBtn')?.addEventListener('click', openPortalInboxModal);
  }

  function renderPortalInboxModal() {
    const listEl = $('portalInboxList');
    if (!listEl) return;
    const all = state.portalAlerts || [];
    const unread = all.filter((a) => !a.read);
    const read = all.filter((a) => a.read);

    if ($('pInboxCntAll')) $('pInboxCntAll').textContent = String(all.length);
    if ($('pInboxCntUnread')) $('pInboxCntUnread').textContent = String(unread.length);
    if ($('pInboxCntRead')) $('pInboxCntRead').textContent = String(read.length);

    document.querySelectorAll('[data-pinbox-filter]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-pinbox-filter') === state.portalInboxFilter);
    });
    if ($('pInboxMarkAllReadBtn')) $('pInboxMarkAllReadBtn').disabled = unread.length === 0;
    if ($('pInboxClearReadBtn')) $('pInboxClearReadBtn').disabled = read.length === 0;

    if (!state.token || !state.user) {
      listEl.innerHTML = '<div class="empty-card">Войдите через GitHub или Telegram, чтобы видеть персональные уведомления по вашим жалобам, базам и заявкам.</div>';
      return;
    }

    const filtered = state.portalInboxFilter === 'unread'
      ? unread
      : (state.portalInboxFilter === 'read'
        ? read
        : (state.portalInboxFilter === 'forum'
          ? all.filter((a) => String(a.kind || '').startsWith('forum'))
          : (state.portalInboxFilter === 'case'
            ? all.filter((a) => a.kind === 'appeal' || a.kind === 'case' || a.kind === 'caseComment')
            : (state.portalInboxFilter === 'request'
              ? all.filter((a) => a.kind === 'request' || a.kind === 'chat')
              : all))));

    if (!filtered.length) {
      listEl.innerHTML = `<div class="empty-card">${all.length ? 'В выбранном фильтре уведомлений нет.' : 'Личных уведомлений по апелляциям и чату заявок пока нет.'}</div>`;
      return;
    }

    listEl.innerHTML = filtered.map((a) => `
      <div class="pinbox-item ${a.read ? 'read' : 'unread'} ${a.kind === 'appeal' ? 'pp-appeal' : (a.kind === 'request' ? 'pp-request' : 'pp-chat')}">
        <div class="pp-banner-main">
          <div class="pp-banner-top">
            <span class="badge ${a.kind === 'appeal' ? 'badge-purple' : (a.kind === 'request' ? 'badge-orange' : 'badge-blue')}">${escapeHtml(a.badge)}</span>
            <span class="badge ${a.read ? 'badge-gray' : 'badge-orange'}">${a.read ? 'Прочитано' : 'Новое'}</span>
            <span class="pp-banner-title">${escapeHtml(a.title)}</span>
            <span class="muted" style="font-size:11px;">· ${formatDate(a.at)}</span>
          </div>
          <div class="pp-banner-desc">${escapeHtml(a.body)}</div>
        </div>
        <div class="pp-banner-actions">
          <button class="btn btn-primary btn-xs" data-pinbox-open="${escapeHtml(a.key)}" data-pinbox-route="${escapeHtml(a.route)}" data-pinbox-tab="${escapeHtml(a.manageTab || '')}" data-pinbox-reqtab="${escapeHtml(a.reqTab || '')}" type="button">Перейти →</button>
          ${!a.read ? `<button class="btn btn-secondary btn-xs" data-pinbox-read="${escapeHtml(a.key)}" type="button" title="Отметить прочитанным">${UI_ICONS.check}</button>` : ''}
          <button class="icon-btn icon-btn-sm" data-pinbox-dismiss="${escapeHtml(a.key)}" type="button" title="Закрыть навсегда">✕</button>
        </div>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-pinbox-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.getAttribute('data-pinbox-open');
        const route = btn.getAttribute('data-pinbox-route');
        const mTab = btn.getAttribute('data-pinbox-tab') || 'assign';
        const rTab = btn.getAttribute('data-pinbox-reqtab') || '';
        markPortalAlertRead(k, false);
        closeModal('portalInboxModal');
        if (route === '/roles') {
          if (rTab) {
            if (mTab === 'sources') state.sourceReqsTab = rTab;
            else if (mTab === 'assign') state.roleReqsTab = rTab;
          }
          state.activeManageTab = mTab;
          switchManageTab(mTab);
        }
        navigateTo(route);
      });
    });
    listEl.querySelectorAll('[data-pinbox-read]').forEach((btn) => {
      btn.addEventListener('click', () => markPortalAlertRead(btn.getAttribute('data-pinbox-read'), false));
    });
    listEl.querySelectorAll('[data-pinbox-dismiss]').forEach((btn) => {
      btn.addEventListener('click', () => dismissPortalAlert(btn.getAttribute('data-pinbox-dismiss')));
    });
  }

  function openPortalInboxModal() {
    renderPortalInboxModal();
    openModal('portalInboxModal');
    refreshPortalPriorityAlerts();
  }

  function updateNotifLivePreview() {
    const prevEl = $('notifLivePreviewText');
    if (!prevEl) return;
    const rawIds = ($('notifWatchedIds')?.value || '').trim();
    const idSample = rawIds ? rawIds.split(/[\s,;]+/).filter(Boolean)[0] : '123456789';
    const checkedCats = Array.from(document.querySelectorAll('.notif-cat-cb:checked')).map((el) => el.value);
    const catLabel = checkedCats.length ? checkedCats.join(', ') : 'Все категории';
    const enabled = $('notifEnabled')?.checked !== false;
    prevEl.textContent = enabled
      ? `🟡 Новая жалоба на блокировку\n━━━━━━━━━━━━━━━━━━━━\n👤 Telegram ID: ${idSample} (@baduser)\n📂 Категория: ${catLabel}\n📌 Статус: PENDING · 👥 Пожаловались (2)\n🗳 Голоса: 👍 3 · 👎 0 · 📎 Пруфов: 2\n💬 «Массовый слив ключей доступа»`
      : '🔕 Уведомления в Telegram отключены.';
  }

  function openNotifModal() {
    const prefs = loadUserNotifPrefs();
    const mandatory = getCurrentUserMandatoryEvents();
    $('notifSaveMsg')?.classList.add('hidden');

    const botUrl = String(state.config?.notificationBotUrl || '').trim();
    const botLink = $('notifBotLink');
    if (botLink) {
      if (botUrl && /^https?:\/\//i.test(botUrl)) {
        botLink.href = botUrl;
        botLink.textContent = `Запустить бота (${botUrl.replace(/^https?:\/\//i, '')}) ↗`;
        botLink.classList.remove('disabled');
      } else {
        botLink.href = '#/roles';
        botLink.textContent = 'Ссылка на бота не задана админом (Настройки → Ссылка на бота)';
      }
    }
    if ($('notifSyncScopeHint')) {
      $('notifSyncScopeHint').textContent = (state.user && state.token)
        ? `Аккаунт @${state.user.login} · Синхронизация с сервером`
        : 'Войдите через GitHub или Telegram для серверной доставки';
    }

    const mandBanner = $('notifMandatoryBanner');
    if (mandBanner) {
      if (mandatory.length > 0 && state.userRoleObj) {
        mandBanner.classList.remove('hidden');
        mandBanner.innerHTML = `🔒 Для вашей роли <strong>${escapeHtml(state.userRoleObj.icon)} ${escapeHtml(state.userRoleObj.name)}</strong> администратор включил обязательные уведомления (${mandatory.length}). Просто укажите ваш Telegram Chat ID и сохраните.`;
      } else {
        mandBanner.classList.add('hidden');
      }
    }

    $('notifChatId').value = prefs.chatId || (state.tgWebAppUser?.id ? String(state.tgWebAppUser.id) : (state.user?.telegramId ? String(state.user.telegramId) : ''));
    $('notifEnabled').checked = mandatory.length > 0 ? true : (prefs.enabled !== false);
    $('notifEnabled').disabled = mandatory.length > 0;
    if ($('notifExtEnabled')) {
      $('notifExtEnabled').checked = mandatory.length > 0 ? true : (prefs.extEnabled !== false);
      $('notifExtEnabled').disabled = mandatory.length > 0;
    }

    const evMap = [
      ['newReport', 'evNewReport', 'extEvNewReport', true, true],
      ['newProof', 'evNewProof', 'extEvNewProof', true, true],
      ['banDecided', 'evBanDecided', 'extEvBanDecided', true, true],
      ['newAppeal', 'evNewAppeal', 'extEvNewAppeal', true, true],
      ['unbanDecided', 'evUnbanDecided', 'extEvUnbanDecided', true, false],
      ['externalSync', 'evExternalSync', null, false, false],
      ['incomingRequest', 'evIncomingRequest', 'extEvIncomingRequest', true, true],
      ['forumReply', 'evForumReply', 'extEvForumReply', true, true],
      ['forumMention', 'evForumMention', 'extEvForumMention', true, true],
      ['forumSolution', 'evForumSolution', 'extEvForumSolution', true, true],
      ['forumCategoryTopic', 'evForumCategoryTopic', 'extEvForumCategoryTopic', false, false],
      ['forumModerationReport', 'evForumModerationReport', 'extEvForumModerationReport', true, true],
      ['caseComment', 'evCaseComment', 'extEvCaseComment', true, true],
    ];
    const canSeeIncomingAlerts = Boolean(state.canApproveRoleRequests || state.canApproveSourceRequests);
    $('evIncomingRequestWrap')?.classList.toggle('hidden', !canSeeIncomingAlerts);
    for (const [k, tgCbId, extCbId, tgDef, extDef] of evMap) {
      const isMand = mandatory.includes(k);
      const tgCb = $(tgCbId);
      if (tgCb) {
        tgCb.checked = isMand ? true : (prefs.events?.[k] !== undefined ? Boolean(prefs.events[k]) : tgDef);
        tgCb.disabled = isMand;
      }
      if (extCbId && $(extCbId)) {
        $(extCbId).checked = isMand ? true : (prefs.extEvents?.[k] !== undefined ? Boolean(prefs.extEvents[k]) : extDef);
        $(extCbId).disabled = isMand;
      }
      document.querySelector(`[data-mand-pill="${k}"]`)?.classList.toggle('hidden', !isMand);
    }

    $('notifWatchedIds').value = (prefs.watchedIds || []).join(', ');
    const selectedCats = new Set(prefs.categories || []);
    $('notifCategoriesBox').innerHTML = (state.config?.categories || []).map((c) => `
      <label class="delegation-pill">
        <input type="checkbox" class="notif-cat-cb" value="${escapeHtml(c.id)}" ${selectedCats.has(c.id) ? 'checked' : ''} />
        <span>${escapeHtml(c.label)}</span>
      </label>
    `).join('');
    $('notifCategoriesBox').querySelectorAll('.notif-cat-cb').forEach((cb) => cb.addEventListener('change', updateNotifLivePreview));

    updateNotifLivePreview();
    openModal('notifModal');
  }

  async function saveUserNotifPrefs(ev) {
    ev.preventDefault();
    const chatId = $('notifChatId').value.trim();
    const msgBox = $('notifSaveMsg');
    const mandatory = getCurrentUserMandatoryEvents();
    const enabled = mandatory.length > 0 ? true : $('notifEnabled').checked;
    const extEnabled = mandatory.length > 0 ? true : ($('notifExtEnabled') ? $('notifExtEnabled').checked : true);

    if (enabled && !/^-?\d{5,20}$/.test(chatId)) {
      msgBox.textContent = 'Укажите корректный числовой Telegram Chat ID (например, 123456789) или снимите галочку «Telegram», если нужны уведомления только в расширении.';
      msgBox.className = 'alert alert-err';
      return;
    }

    const events = {
      newReport: mandatory.includes('newReport') || $('evNewReport').checked,
      newProof: mandatory.includes('newProof') || $('evNewProof').checked,
      banDecided: mandatory.includes('banDecided') || $('evBanDecided').checked,
      newAppeal: mandatory.includes('newAppeal') || $('evNewAppeal').checked,
      unbanDecided: mandatory.includes('unbanDecided') || $('evUnbanDecided').checked,
      externalSync: mandatory.includes('externalSync') || $('evExternalSync').checked,
      incomingRequest: (state.canApproveRoleRequests || state.canApproveSourceRequests) ? (mandatory.includes('incomingRequest') || $('evIncomingRequest').checked) : false,
      forumReply: mandatory.includes('forumReply') || Boolean($('evForumReply')?.checked),
      forumMention: mandatory.includes('forumMention') || Boolean($('evForumMention')?.checked),
      forumSolution: mandatory.includes('forumSolution') || Boolean($('evForumSolution')?.checked),
      forumCategoryTopic: mandatory.includes('forumCategoryTopic') || Boolean($('evForumCategoryTopic')?.checked),
      forumModerationReport: mandatory.includes('forumModerationReport') || Boolean($('evForumModerationReport')?.checked),
      caseComment: mandatory.includes('caseComment') || Boolean($('evCaseComment')?.checked),
    };
    const extEvents = {
      newReport: mandatory.includes('newReport') || ($('extEvNewReport') ? $('extEvNewReport').checked : true),
      newProof: mandatory.includes('newProof') || ($('extEvNewProof') ? $('extEvNewProof').checked : true),
      banDecided: mandatory.includes('banDecided') || ($('extEvBanDecided') ? $('extEvBanDecided').checked : true),
      newAppeal: mandatory.includes('newAppeal') || ($('extEvNewAppeal') ? $('extEvNewAppeal').checked : true),
      unbanDecided: mandatory.includes('unbanDecided') || ($('extEvUnbanDecided') ? $('extEvUnbanDecided').checked : false),
      incomingRequest: (state.canApproveRoleRequests || state.canApproveSourceRequests) ? (mandatory.includes('incomingRequest') || ($('extEvIncomingRequest') ? $('extEvIncomingRequest').checked : true)) : false,
      forumReply: mandatory.includes('forumReply') || Boolean($('extEvForumReply')?.checked),
      forumMention: mandatory.includes('forumMention') || Boolean($('extEvForumMention')?.checked),
      forumSolution: mandatory.includes('forumSolution') || Boolean($('extEvForumSolution')?.checked),
      forumCategoryTopic: mandatory.includes('forumCategoryTopic') || Boolean($('extEvForumCategoryTopic')?.checked),
      forumModerationReport: mandatory.includes('forumModerationReport') || Boolean($('extEvForumModerationReport')?.checked),
      caseComment: mandatory.includes('caseComment') || Boolean($('extEvCaseComment')?.checked),
    };

    const prefs = {
      enabled, extEnabled, chatId, events, extEvents,
      categories: Array.from(document.querySelectorAll('.notif-cat-cb:checked')).map((el) => el.value),
      watchedIds: Array.from(new Set($('notifWatchedIds').value.split(/[\s,;]+/).map((x) => x.replace(/\D/g, '')).filter((x) => /^\d{5,15}$/.test(x)))),
      updatedAt: new Date().toISOString(),
    };

    // Push per-event extension channel settings directly to the Chrome Extension bridge!
    try {
      window.postMessage({
        source: 'dm-portal',
        type: 'PORTAL_EXT_PREFS_SYNC',
        prefs: { desktopEnabled: extEnabled, events: extEvents },
      }, window.location.origin);
    } catch {}

    const saveBtn = $('notifSaveBtn');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Сохранение...';
    localStorage.setItem(NOTIF_PREF_KEY, JSON.stringify(prefs));
    updateBellDot();

    try {
      if (state.token && state.user) {
        const worker = (state.config?.oauthWorkerUrl || '').replace(/\/$/, '');
        let modeUsed = '';

        if (state.vpsMode) {
          await vpsApi('/api/vps/notifications/save', { method: 'POST', body: JSON.stringify(prefs) });
          modeUsed = 'vps';
        } else if (state.authMode === 'telegram' && getTelegramBackendUrl()) {
          await tgBackendApi('/api/notifications/save', { method: 'POST', body: JSON.stringify(prefs) });
          modeUsed = 'tg-server';
        }

        if (worker) {
          try {
            const wRes = await fetch(`${worker}/notifications/save`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}` },
              body: JSON.stringify(prefs),
            });
            if (wRes.ok) modeUsed = 'worker';
          } catch {}
        }

        if (!modeUsed && state.canPushDirectly) {
          await commitRepoJsonWithRetry({
            repoPath: 'data/notifications.json',
            defaultValue: { subscribers: {} },
            message: `chore(notify): update Telegram prefs for @${state.user.login}`,
            mutate: (cur) => {
              const store = cur && typeof cur === 'object' ? cur : { subscribers: {} };
              store.subscribers = store.subscribers && typeof store.subscribers === 'object' ? store.subscribers : {};
              store.subscribers[state.user.login] = { ...prefs, login: state.user.login };
              return store;
            },
          });
          modeUsed = 'direct';
        }

        if (!modeUsed) {
          await ghApi(`/repos/${state.repoFull}/issues`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: `[NOTIFY] Подписка @${state.user.login}`,
              body: `Автоматическая заявка на сохранение настроек Telegram-уведомлений (закроется ботом через ~15 сек).\n\n<!-- DM_NOTIFY_PREFS ${JSON.stringify({ ...prefs, sendTest: true })} -->`,
              labels: ['notify-prefs'],
            }),
          });
          modeUsed = 'serverless-issue';
        }

        msgBox.textContent = modeUsed === 'serverless-issue'
          ? '✅ Заявка на подписку отправлена через GitHub Actions (без сервера)! Через ~15 сек бот сохранит настройки и пришлёт подтверждение в Telegram.'
          : '✅ Подписка сохранена! Бот будет присылать выбранные уведомления в Telegram.';
        msgBox.className = 'alert';
      } else {
        msgBox.textContent = '⚠️ Сохранено локально. Войдите через GitHub, чтобы подключить доставку в Telegram.';
        msgBox.className = 'alert alert-warn';
      }
      showToast('Настройки уведомлений сохранены');
    } catch (err) {
      msgBox.textContent = `Ошибка сохранения: ${err.message}`;
      msgBox.className = 'alert alert-err';
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Сохранить все настройки';
    }
  }

  async function sendTestTelegramAlert() {
    const chatId = $('notifChatId').value.trim();
    const msgBox = $('notifSaveMsg');
    if (!state.token || !state.user) {
      msgBox.textContent = 'Войдите через GitHub для отправки тестового уведомления.';
      msgBox.className = 'alert alert-warn';
      return;
    }
    if (!/^-?\d{5,20}$/.test(chatId)) {
      msgBox.textContent = 'Сначала укажите ваш числовой Telegram Chat ID.';
      msgBox.className = 'alert alert-err';
      return;
    }

    const btn = $('notifTestBtn');
    btn.disabled = true; btn.textContent = 'Отправка...';
    const worker = (state.config?.oauthWorkerUrl || '').replace(/\/$/, '');

    try {
      if (state.vpsMode) {
        await vpsApi('/api/vps/notifications/test', { method: 'POST', body: JSON.stringify({ chatId }) });
        msgBox.textContent = 'Тестовое сообщение мгновенно отправлено в Telegram с вашего VPS!';
        msgBox.className = 'alert';
        return;
      }
      if (state.authMode === 'telegram' && getTelegramBackendUrl()) {
        await tgBackendApi('/api/notifications/test', { method: 'POST', body: JSON.stringify({ chatId }) });
        msgBox.textContent = '✅ Тестовое сообщение мгновенно отправлено в Telegram (с кнопкой Mini App)!';
        msgBox.className = 'alert';
        return;
      }
      if (worker) {
        try {
          const res = await fetch(`${worker}/notifications/test`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}` },
            body: JSON.stringify({ chatId }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.ok) {
            msgBox.textContent = '✅ Тестовое сообщение мгновенно отправлено в Telegram! Проверьте чат с ботом.';
            msgBox.className = 'alert';
            return;
          }
        } catch {}
      }

      if (state.canPushDirectly) {
        await ghApi(`/repos/${state.repoFull}/actions/workflows/notify-telegram.yml/dispatches`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ref: 'main', inputs: { test_chat_id: chatId, test_login: state.user.login } }),
        });
        msgBox.textContent = '✅ Тест запущен через GitHub Actions (без Cloudflare)! Сообщение придёт в Telegram через ~15–20 секунд.';
        msgBox.className = 'alert';
        return;
      }

      await ghApi(`/repos/${state.repoFull}/issues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `[NOTIFY-TEST] Проверка бота для @${state.user.login}`,
          body: `Тестовый запрос уведомления (закроется автоматически).\n\n<!-- DM_NOTIFY_PREFS ${JSON.stringify({ action: 'test_only', chatId, sendTest: true })} -->`,
          labels: ['notify-prefs'],
        }),
      });
      msgBox.textContent = '✅ Тест отправлен через GitHub Actions (без сервера)! Сообщение придёт в Telegram через ~15–20 секунд.';
      msgBox.className = 'alert';
    } catch (err) {
      msgBox.textContent = `Ошибка теста: ${err.message}`;
      msgBox.className = 'alert alert-err';
    } finally {
      btn.disabled = false; btn.textContent = 'Отправить тест';
    }
  }


  async function openFeedPreview(relPath, title, fmt) {
    const baseFeedUrl = (state.vpsMode && window.location?.origin)
      ? window.location.origin
      : `https://raw.githubusercontent.com/${state.repoFull}/refs/heads/main`;
    const rawUrl = `${baseFeedUrl}/${relPath}`;
    const copyUrl = rawUrl;

    $('feedPreviewTitle').textContent = `${title} (${fmt})`;
    $('feedPreviewMeta').textContent = `Файл: ${relPath} · Загрузка...`;
    $('feedPreviewContent').textContent = 'Загрузка содержимого...';
    $('feedPreviewRawLink').href = rawUrl;
    $('feedPreviewDownloadLink').href = rawUrl;
    $('feedPreviewDownloadLink').setAttribute('download', relPath.split('/').pop() || 'feed.txt');
    $('feedPreviewCopyUrlBtn').setAttribute('data-feed-copy-val', copyUrl);
    openModal('feedPreviewModal');

    const txt = await fetchTextSafe(relPath, relPath);
    if (!txt) {
      $('feedPreviewMeta').textContent = `Файл ${relPath} пока пуст или не синхронизирован.`;
      $('feedPreviewContent').textContent = 'Нет данных. Запустите синхронизацию в панели управления.';
      return;
    }

    const lines = txt.split(/\r?\n/);
    const maxLines = 250;
    const truncated = lines.length > maxLines;
    $('feedPreviewMeta').textContent = `${relPath} · Строк: ${lines.length} · Размер: ${formatBytes(new Blob([txt]).size)}`;
    $('feedPreviewContent').textContent = truncated
      ? `${lines.slice(0, maxLines).join('\n')}\n\n... показаны первые ${maxLines} из ${lines.length} строк. Нажмите «Скачать» или «RAW ↗» для полного файла.`
      : txt;
  }


  async function executePermanentCaseDeletion() {
    const target = state.pendingDeleteCase;
    if (!target || !state.canManageRoles || !state.token) return;
    const reason = ($('deleteCaseReasonInput')?.value || '').trim();
    const btn = $('confirmDeleteCaseBtn');
    const prog = $('deleteCaseProgressMsg');
    btn.disabled = true;
    btn.textContent = 'Удаление...';
    if (prog) {
      prog.textContent = 'Удаление карточки, доказательств и закрытие Issue...';
      prog.className = 'alert';
    }

    try {
      const primaryId = String(target.telegramId);
      const allTargetIds = parseTelegramIdsInput([primaryId, ...(target.telegramIds || [])]);

      if (state.vpsMode) {
        await vpsApi('/api/vps/admin/delete-case', {
          method: 'POST',
          body: JSON.stringify({ telegramId: primaryId, reason }),
        });
      } else if (state.authMode === 'telegram' && getTelegramBackendUrl()) {
        await tgBackendApi('/api/admin/delete-case', {
          method: 'POST',
          body: JSON.stringify({
            telegramId: primaryId,
            evidenceFolder: target.evidenceFolder,
            issueNumber: target.issueNumber || 0,
            reason,
          }),
        });
      } else {
        // Pure GitHub mode: delete case JSON + all files in evidence folder + close & mark issues status:deleted!
        if (state.canPushDirectly) {
          // 1. Delete data/cases/<primaryId>.json
          try {
            const cf = await ghApi(`/repos/${state.repoFull}/contents/data/cases/${primaryId}.json`);
            if (cf?.sha) {
              await ghApi(`/repos/${state.repoFull}/contents/data/cases/${primaryId}.json`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  message: `chore(admin): erase case ${primaryId} by @${state.user.login}`,
                  sha: cf.sha,
                  branch: 'main',
                }),
              });
            }
          } catch {}

          // 2. Delete all files inside evidenceFolder/
          if (target.evidenceFolder && target.evidenceFolder.startsWith('evidence/') && !target.evidenceFolder.includes('..')) {
            try {
              const items = await ghApi(`/repos/${state.repoFull}/contents/${target.evidenceFolder}`);
              for (const it of (Array.isArray(items) ? items : [])) {
                if (it?.type === 'file' && it.path && it.sha) {
                  await ghApi(`/repos/${state.repoFull}/contents/${it.path}`, {
                    method: 'DELETE',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      message: `chore(admin): delete evidence ${it.name} for ${primaryId}`,
                      sha: it.sha,
                      branch: 'main',
                    }),
                  }).catch(() => {});
                }
              }
            } catch {}
          }
        }

        // 3. Close target issue & any open issues matching this ID with status:deleted
        const issueNumsToClose = new Set();
        if (target.issueNumber) issueNumsToClose.add(Number(target.issueNumber));
        try {
          const openIss = await ghApi(`/repos/${state.repoFull}/issues?state=open&per_page=100`);
          for (const iss of (Array.isArray(openIss) ? openIss : [])) {
            if (!iss || iss.pull_request) continue;
            const text = `${iss.title || ''} ${iss.body || ''}`;
            if (allTargetIds.some((id) => text.includes(id))) issueNumsToClose.add(Number(iss.number));
          }
        } catch {}

        for (const num of issueNumsToClose) {
          await ghApi(`/repos/${state.repoFull}/issues/${num}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ body: `/delete ${reason || 'Удалено главным администратором через портал'}` }),
          }).catch(() => {});
          if (state.canPushDirectly) {
            await ghApi(`/repos/${state.repoFull}/issues/${num}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ state: 'closed', labels: ['status:deleted'] }),
            }).catch(() => {});
          }
        }

        // 4. Rebuild feeds & index cleanly via judge.yml (if no comment already triggered it)
        if (state.canPushDirectly && !issueNumsToClose.size) {
          await ghApi(`/repos/${state.repoFull}/actions/workflows/judge.yml/dispatches`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ref: 'main' }),
          }).catch(() => {});
        }
      }

      // 5. Instant 0ms removal from UI, sessionStorage & Chrome Extension!
      markOptimisticDeleted(allTargetIds);
      invalidateEtagFor('/issues?state=open');
      recomputeIndexStatsFromCases((state.index.cases || []).filter((c) => !allTargetIds.includes(String(c.telegramId))));
      renderSidebarAndStats();
      notifyExtensionDataChanged();

      closeModal('deleteCaseModal');
      state.pendingDeleteCase = null;
      showToast(`Обращение по ID ${primaryId} полностью удалено.`);
      navigateTo('/feed');
    } catch (err) {
      if (prog) {
        prog.textContent = `Ошибка удаления: ${err.message}`;
        prog.className = 'alert alert-err';
      }
    } finally {
      btn.disabled = false;
      btn.innerHTML = `${UI_ICONS.trash}<span>Удалить безвозвратно</span>`;
    }
  }


  async function executeDirectAdminUnban({ tgId, fullCase = null, extInfo = null, note = '', scope = 'all', unbanType = 'pardoned', isExternalRoute = false, fromDirectory = false, triggerBtn = null }) {
    if (!state.canDirectUnban || !state.token) {
      showToast('Недостаточно прав для прямого снятия бана.');
      return false;
    }
    const cleanId = String(fullCase?.telegramId || tgId || '').replace(/\D/g, '');
    if (!/^\d{5,15}$/.test(cleanId)) {
      showToast('Некорректный Telegram ID');
      return false;
    }

    const origHtml = triggerBtn ? triggerBtn.innerHTML : '';
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.textContent = 'Снятие бана...';
    }

    const effectiveCase = (fullCase && !isExternalOnlyUnbanRecord(fullCase)) ? fullCase : null;
    const isExternalOnly = !effectiveCase;
    const nowIso = new Date().toISOString();
    const finalNote = String(note || '').trim() || (
      isExternalOnly
        ? 'Бан из сторонних баз снят напрямую администратором (без апелляции)'
        : 'Бан снят напрямую администратором (без апелляции)'
    );
    const timelineEv = {
      eventKey: `direct-unban-${Date.now()}`,
      type: 'ADMIN_UNBANNED',
      at: nowIso,
      actor: state.user.login,
      note: finalNote,
    };

    try {
      if (state.vpsMode) {
        const res = await vpsApi('/api/vps/staff/decision', {
          method: 'POST',
          body: JSON.stringify({
            telegramId: cleanId,
            command: '/unban',
            note: finalNote,
            directUnban: true,
            externalUnban: isExternalOnly,
            scope,
            unbanType,
            externalInfo: extInfo || null,
            issueNumber: effectiveCase?.activeIssue?.number || effectiveCase?.latestIssueNumber || 0,
          }),
        });
        if (res.unbans) state.unbans = res.unbans;
        await loadAllData();
        notifyExtensionDataChanged();
        showToast(isExternalOnly
          ? `ID ${cleanId} разбанен и оставлен во «Внешних базах» с пометкой «Разбанен»!`
          : `Бан с ID ${cleanId} снят напрямую! Карточка перенесена в «Архив и разбаны».`);
        if (fromDirectory) renderExternalDirectoryPage();
        else if (isExternalOnly) await renderThreadPage(cleanId, true);
        else await renderThreadPage(cleanId, isExternalRoute);
        return true;
      }

      if (state.authMode === 'telegram' && getTelegramBackendUrl()) {
        const res = await tgBackendApi('/api/staff/decision', {
          method: 'POST',
          body: JSON.stringify({
            telegramId: cleanId,
            command: '/unban',
            note: finalNote,
            directUnban: true,
            externalUnban: isExternalOnly,
            scope,
            unbanType,
            externalInfo: extInfo || null,
            issueNumber: effectiveCase?.activeIssue?.number || effectiveCase?.latestIssueNumber || 0,
          }),
        });
        if (res.unbans) state.unbans = res.unbans;
        await loadAllData();
        notifyExtensionDataChanged();
        showToast(isExternalOnly
          ? `ID ${cleanId} разбанен и оставлен во «Внешних базах» с пометкой «Разбанен»!`
          : `Бан с ID ${cleanId} снят напрямую!`);
        if (fromDirectory) renderExternalDirectoryPage();
        else if (isExternalOnly) await renderThreadPage(cleanId, true);
        else await renderThreadPage(cleanId, isExternalRoute);
        return true;
      }

      if (!state.canPushDirectly) {
        throw new Error('Для прямого снятия бана без апелляции нужен GitHub-токен владельца/администратора с правом записи в репозиторий (public_repo).');
      }

      // -----------------------------------------------------------------------
      // BRANCH A: External-Only Record (no community case) -> save strictly in
      // `data/unbans.json` (just like mass unban!) so it stays ONLY in External Lists!
      // -----------------------------------------------------------------------
      if (isExternalOnly) {
        const unbansStore = await commitRepoJsonWithRetry({
          repoPath: 'data/unbans.json',
          defaultValue: { version: 1, updatedAt: null, entries: {} },
          message: `chore(judge): direct external /unban ${cleanId} by @${state.user.login}`,
          mutate: (cur) => {
            const store = cur && typeof cur === 'object' ? cur : { version: 1, updatedAt: null, entries: {} };
            store.entries = store.entries && typeof store.entries === 'object' ? store.entries : {};
            store.entries[cleanId] = {
              telegramId: cleanId,
              at: nowIso,
              actor: state.user.login,
              reason: finalNote,
              scope,
              unbanReasonType: unbanType,
              originalReason: String(extInfo?.reason || '').slice(0, 260),
              sources: Array.isArray(extInfo?.sources) ? extInfo.sources.map((s) => s.name || s.id) : [],
            };
            store.updatedAt = nowIso;
            return store;
          },
        });

        await ghApi(`/repos/${state.repoFull}/actions/workflows/judge.yml/dispatches`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ref: 'main' }),
        }).catch(() => {});

        state.unbans = unbansStore;
        state.selectedBulkExtIds.delete(cleanId);
        renderSidebarAndStats();
        notifyExtensionDataChanged();

        showToast(`ID ${cleanId} разбанен и оставлен во «Внешних чёрных списках» с пометкой «Разбанен»!`);
        if (fromDirectory) {
          renderExternalDirectoryPage();
        } else {
          await renderThreadPage(cleanId, true);
        }
        return true;
      }

      // -----------------------------------------------------------------------
      // BRANCH B: Community Case exists (`effectiveCase`) -> update `data/cases/<id>.json`
      // and move to «Архив и разбаны» with full history preserved!
      // -----------------------------------------------------------------------
      const casePath = `data/cases/${cleanId}.json`;
      const fallbackCaseObj = {
        ...effectiveCase,
        telegramIds: getCaseTelegramIds(effectiveCase),
        evidence: Array.from(new Set(effectiveCase.evidence || [])),
        reporters: getCaseReporters(effectiveCase),
        timeline: Array.isArray(effectiveCase.timeline) ? effectiveCase.timeline.slice() : [],
      };
      const latestCase = await commitRepoJsonWithRetry({
        repoPath: casePath,
        defaultValue: fallbackCaseObj,
        message: `chore(judge): direct /unban ${cleanId} by @${state.user.login}`,
        mutate: (cur) => {
          const obj = cur && typeof cur === 'object' ? cur : JSON.parse(JSON.stringify(fallbackCaseObj));
          obj.status = 'UNBANNED';
          obj.activeIssue = null;
          obj.hadPastBan = true;
          obj.updatedAt = nowIso;
          if (extInfo) {
            obj.inBedolagaUpstream = Boolean(obj.inBedolagaUpstream || (extInfo.sources || []).some((s) => s.id === 'bedolaga'));
            if (!Array.isArray(obj.externalSources) || !obj.externalSources.length) {
              obj.externalSources = extInfo.sources || [];
            }
            if (!obj.bedolagaReason && extInfo.reason) obj.bedolagaReason = extInfo.reason;
          }
          obj.timeline = Array.isArray(obj.timeline) ? obj.timeline : [];
          if (!obj.timeline.some((e) => e.eventKey === timelineEv.eventKey)) obj.timeline.push(timelineEv);
          return obj;
        },
      });

      const activeIssNum = effectiveCase?.activeIssue?.number || null;
      if (activeIssNum) {
        await ghApi(`/repos/${state.repoFull}/issues/${activeIssNum}/comments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body: `/unban ${finalNote}` }),
        }).catch(() => {});
        await ghApi(`/repos/${state.repoFull}/issues/${activeIssNum}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state: 'closed' }),
        }).catch(() => {});
        await ghApi(`/repos/${state.repoFull}/issues/${activeIssNum}/labels`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ labels: ['status:unbanned'] }),
        }).catch(() => {});
      } else {
        await ghApi(`/repos/${state.repoFull}/actions/workflows/judge.yml/dispatches`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ref: 'main' }),
        }).catch(() => {});
      }

      const caseForIndex = {
        telegramId: cleanId,
        telegramIds: getCaseTelegramIds(latestCase),
        usernames: latestCase.usernames || [],
        emails: latestCase.emails || [],
        status: 'UNBANNED',
        hadPastBan: true,
        inBedolagaUpstream: Boolean(latestCase.inBedolagaUpstream),
        externalSources: latestCase.externalSources || [],
        bedolagaReason: latestCase.bedolagaReason || '',
        category: latestCase.category || 'appeals',
        author: latestCase.author || state.user.login,
        reporters: getCaseReporters(latestCase),
        reporterCount: getCaseReporters(latestCase).length,
        evidenceFolder: latestCase.evidenceFolder || buildFolderPath('appeals', cleanId, ''),
        summary: (latestCase.summary || '').slice(0, 280),
        evidence: latestCase.evidence || [],
        evidenceCount: (latestCase.evidence || []).length,
        previewImages: (latestCase.evidence || []).filter((u) => isImageProof(resolveProofUrl(u))).slice(0, 3),
        commentCount: latestCase.commentCount || 0,
        latestIssueNumber: latestCase.latestIssueNumber || null,
        timelineCount: latestCase.timeline.length,
        timeline: latestCase.timeline,
        activeIssue: null,
        votes: { scoreFor: 0, scoreAgainst: 0, voterCount: 0 },
        lastVerdict: { type: 'ADMIN_UNBANNED', actor: state.user.login, at: nowIso, note: finalNote },
        createdAt: latestCase.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const curCases = (state.index.cases || []).slice();
      const idxPos = curCases.findIndex((c) => getCaseTelegramIds(c).includes(cleanId));
      if (idxPos >= 0) curCases[idxPos] = { ...curCases[idxPos], ...caseForIndex };
      else curCases.unshift(caseForIndex);

      saveOptimisticVerdict(cleanId, {
        status: 'UNBANNED',
        activeIssue: null,
        updatedAt: nowIso,
        lastVerdict: caseForIndex.lastVerdict,
        timelineEvent: timelineEv,
      });
      recomputeIndexStatsFromCases(applyOptimisticVerdictsToCases(curCases));
      renderSidebarAndStats();
      notifyExtensionDataChanged();

      showToast(`Бан с ID ${cleanId} снят напрямую! Карточка перенесена в «Архив и разбаны».`);
      if (fromDirectory) renderExternalDirectoryPage();
      else await renderThreadPage(cleanId, isExternalRoute);
      return true;
    } catch (err) {
      showToast(`Ошибка снятия бана: ${err.message}`);
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.innerHTML = origHtml;
      }
      return false;
    }
  }

  function openBulkUnbanModal(idList, defaultReason, scope) {
    if (!state.canBulkUnban || !state.token) {
      showToast('Недостаточно прав для массового разбана.');
      return;
    }
    const cleanIds = parseTelegramIdsInput(idList);
    if (!cleanIds.length) {
      showToast('Выберите хотя бы один Telegram ID для разбана');
      return;
    }
    state.pendingBulkUnban = { ids: cleanIds, scope: scope || 'external' };
    $('bulkUnbanModalTitle').textContent = `Массовый разбан (${cleanIds.length} ID)`;
    $('bulkUnbanSummary').textContent = `Будет снят бан для ${cleanIds.length} выбранных Telegram ID. Действие записывается в единый реестр data/unbans.json за 1 коммит.`;
    const preview = cleanIds.slice(0, 30).join(', ') + (cleanIds.length > 30 ? ` ... и ещё ${cleanIds.length - 30} ID` : '');
    $('bulkUnbanIdsPreview').textContent = preview;
    if ($('bulkUnbanReasonInput')) $('bulkUnbanReasonInput').value = defaultReason || '';
    $('bulkUnbanProgressMsg')?.classList.add('hidden');
    openModal('bulkUnbanModal');
  }

  async function executeBulkAdminUnban() {
    const job = state.pendingBulkUnban;
    if (!job || !job.ids?.length || !state.canBulkUnban || !state.token) return;
    const btn = $('confirmBulkUnbanBtn');
    const prog = $('bulkUnbanProgressMsg');
    const reason = ($('bulkUnbanReasonInput')?.value || '').trim() || 'Массовый разбан администратором';
    const rawChoice = $('bulkUnbanScopeSelect')?.value || 'pardoned';
    const scope = rawChoice === 'verified_only' ? 'verified_only' : 'all';
    const unbanType = rawChoice === 'acquitted' ? 'acquitted' : (rawChoice === 'verified_only' ? 'verified_only' : 'pardoned');
    const origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = `Разбан (${job.ids.length})...`;
    if (prog) {
      prog.textContent = `Запись ${job.ids.length} исключений в data/unbans.json (${unbanType} / ${scope})...`;
      prog.className = 'alert';
    }

    const nowIso = new Date().toISOString();
    const caseById = getCaseByAnyIdMap();
    const payloadItems = job.ids.map((id) => {
      const extInfo = state.externalMap.get(id) || null;
      const localC = caseById.get(id) || null;
      return {
        telegramId: id,
        scope,
        unbanType,
        originalReason: String(extInfo?.reason || localC?.summary || '').slice(0, 240),
        sources: extInfo ? (extInfo.sources || []).map((s) => s.name || s.id) : (localC ? ['DonMatteo Eco System'] : []),
      };
    });

    try {
      if (state.vpsMode) {
        const res = await vpsApi('/api/vps/admin/bulk-unban', {
          method: 'POST',
          body: JSON.stringify({ items: payloadItems, reason, scope, unbanType }),
        });
        if (res.unbans) state.unbans = res.unbans;
        await loadAllData();
      } else if (state.authMode === 'telegram' && getTelegramBackendUrl()) {
        const res = await tgBackendApi('/api/admin/bulk-unban', {
          method: 'POST',
          body: JSON.stringify({ items: payloadItems, reason, scope, unbanType }),
        });
        if (res.unbans) state.unbans = res.unbans;
      } else {
        if (!state.canPushDirectly) {
          throw new Error('Для массового разбана нужен GitHub-токен владельца/администратора с правом записи в репозиторий (public_repo).');
        }

        const unbansStore = await commitRepoJsonWithRetry({
          repoPath: 'data/unbans.json',
          defaultValue: { version: 1, updatedAt: null, entries: {} },
          message: `chore(judge): bulk /unban ${payloadItems.length} IDs by @${state.user.login}`,
          mutate: (cur) => {
            const store = cur && typeof cur === 'object' ? cur : { version: 1, updatedAt: null, entries: {} };
            store.entries = store.entries && typeof store.entries === 'object' ? store.entries : {};
            for (const it of payloadItems) {
              store.entries[it.telegramId] = {
                telegramId: it.telegramId,
                at: nowIso,
                actor: state.user.login,
                reason,
                scope: it.scope || scope,
                unbanReasonType: it.unbanType || unbanType,
                originalReason: it.originalReason,
                sources: it.sources,
              };
            }
            store.updatedAt = nowIso;
            return store;
          },
        });

        await ghApi(`/repos/${state.repoFull}/actions/workflows/judge.yml/dispatches`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ref: 'main' }),
        }).catch(() => {});

        state.unbans = unbansStore;
      }

      const idSet = new Set(job.ids);
      const nextCases = (state.index.cases || []).map((c) => {
        if (!getCaseTelegramIds(c).some((oneId) => idSet.has(oneId))) return c;
        if (c.status !== 'BANNED' && c.status !== 'APPEALED') return c;
        const ev = { eventKey: `bulk-unban-${Date.now()}-${c.telegramId}`, type: 'ADMIN_UNBANNED', at: nowIso, actor: state.user.login, note: reason };
        saveOptimisticVerdict(c.telegramId, {
          status: 'UNBANNED',
          activeIssue: null,
          updatedAt: nowIso,
          lastVerdict: { type: 'ADMIN_UNBANNED', actor: state.user.login, at: nowIso, note: reason },
          timelineEvent: ev,
        });
        return {
          ...c,
          status: 'UNBANNED',
          hadPastBan: true,
          activeIssue: null,
          updatedAt: nowIso,
          lastVerdict: { type: 'ADMIN_UNBANNED', actor: state.user.login, at: nowIso, note: reason },
        };
      });
      recomputeIndexStatsFromCases(nextCases);
      renderSidebarAndStats();

      job.ids.forEach((id) => {
        state.selectedBulkExtIds.delete(id);
        state.selectedBulkFeedIds.delete(id);
      });
      notifyExtensionDataChanged();

      closeModal('bulkUnbanModal');
      state.pendingBulkUnban = null;
      showToast(`Массовый разбан выполнен: исключено ${job.ids.length} ID! Фиды и расширение обновятся автоматически.`);
      if (!$('view-bedolaga')?.classList.contains('hidden')) renderExternalDirectoryPage();
      if (!$('view-feed')?.classList.contains('hidden')) renderFeed();
    } catch (err) {
      if (prog) {
        prog.textContent = `Ошибка массового разбана: ${err.message}`;
        prog.className = 'alert alert-err';
      }
    } finally {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  }


  async function executeEditVerdictComment(tgId, newNote, isExternalOnly = false, opts = {}) {
    if (!state.canEditVerdictComment || !state.token) {
      showToast('Недостаточно прав для редактирования комментария к решению.');
      return false;
    }
    const cleanId = String(tgId || '').replace(/\D/g, '');
    const trimmed = String(newNote || '').trim();
    const nowEdit = new Date().toISOString();
    const existingCase = (state.index?.cases || []).find((c) => String(c.telegramId) === cleanId) || null;
    const applyOptimisticNote = (serverResp) => {
      const stamp = serverResp?.updatedAt || nowEdit;
      const baseLv = serverResp?.lastVerdict || existingCase?.lastVerdict || {
        type: existingCase?.status === 'UNBANNED' ? 'ADMIN_UNBANNED' : (existingCase?.status === 'REJECTED' ? 'ADMIN_REJECTED' : 'ADMIN_BANNED'),
        actor: state.user?.linkedGithub || state.user?.login || 'admin',
        at: stamp,
      };
      const nextLv = { ...baseLv, note: trimmed, editedBy: state.user?.linkedGithub || state.user?.login || 'admin', editedAt: stamp };
      if (existingCase || serverResp?.lastVerdict) {
        saveOptimisticVerdict(cleanId, {
          status: serverResp?.caseObj?.status || existingCase?.status || 'BANNED',
          activeIssue: existingCase?.activeIssue !== undefined ? existingCase.activeIssue : null,
          updatedAt: stamp,
          lastVerdict: nextLv,
        });
        const nextCases = (state.index.cases || []).map((c) =>
          String(c.telegramId) === cleanId ? { ...c, lastVerdict: nextLv, updatedAt: stamp } : c
        );
        recomputeIndexStatsFromCases(nextCases);
        renderSidebarAndStats();
      }
    };

    if (state.vpsMode) {
      const resp = await vpsApi('/api/vps/staff/edit-verdict-comment', {
        method: 'POST',
        body: JSON.stringify({ telegramId: cleanId, note: trimmed }),
      });
      applyOptimisticNote(resp);
      await loadAllData();
      if (!opts?.skipRender && !$('view-thread')?.classList.contains('hidden')) {
        await renderThreadPage(String(state.activeCaseId || cleanId), Boolean(state.activeIsExternalRoute)).catch(() => {});
      }
      notifyExtensionDataChanged();
      return true;
    }

    if (state.authMode === 'telegram' && getTelegramBackendUrl()) {
      const resp = await tgBackendApi('/api/staff/edit-verdict-comment', {
        method: 'POST',
        body: JSON.stringify({ telegramId: cleanId, note: trimmed }),
      });
      applyOptimisticNote(resp);
      await loadAllData();
      if (!opts?.skipRender && !$('view-thread')?.classList.contains('hidden')) {
        await renderThreadPage(String(state.activeCaseId || cleanId), Boolean(state.activeIsExternalRoute)).catch(() => {});
      }
      notifyExtensionDataChanged();
      return true;
    }

    if (!state.canPushDirectly) {
      throw new Error('Для редактирования комментария в GitHub-режиме нужен токен с правом записи в репозиторий (public_repo).');
    }

    let updatedCase = null;
    try {
      const casePath = `data/cases/${cleanId}.json`;
      const fileObj = await ghApi(`/repos/${state.repoFull}/contents/${casePath}`);
      const latestCase = JSON.parse(decodeUtf8Base64(fileObj.content).replace(/^\uFEFF/, ''));
      const tl = Array.isArray(latestCase.timeline) ? latestCase.timeline : [];
      let patchedEv = null;
      for (let i = tl.length - 1; i >= 0; i -= 1) {
        if (tl[i] && /^((ADMIN|MOD|AUTO)_(BANNED|REJECTED|UNBANNED|APPEAL_DENIED))$/.test(tl[i].type || '')) {
          tl[i].note = trimmed;
          tl[i].editedBy = state.user.login;
          tl[i].editedAt = nowEdit;
          patchedEv = tl[i];
          break;
        }
      }
      if (!patchedEv) {
        patchedEv = { eventKey: `verdict-note-${Date.now()}`, type: latestCase.status === 'BANNED' ? 'ADMIN_BANNED' : (latestCase.status === 'UNBANNED' ? 'ADMIN_UNBANNED' : 'ADMIN_REJECTED'), at: nowEdit, actor: state.user.login, note: trimmed };
        tl.push(patchedEv);
      }
      latestCase.lastVerdict = { ...patchedEv };
      latestCase.updatedAt = nowEdit;
      await ghApi(`/repos/${state.repoFull}/contents/${casePath}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `chore(judge): edit verdict comment for ${cleanId} by @${state.user.login}`,
          content: encodeUtf8Base64(JSON.stringify(latestCase, null, 2) + '\n'),
          sha: fileObj.sha,
          branch: 'main',
        }),
      });
      updatedCase = latestCase;
    } catch {}

    // Also update data/unbans.json if this ID exists there (with automatic 409 SHA retry)
    if (state.unbans?.entries?.[cleanId]) {
      try {
        const store = await commitRepoJsonWithRetry({
          repoPath: 'data/unbans.json',
          defaultValue: { version: 1, updatedAt: null, entries: {} },
          message: `chore(judge): edit unban comment for ${cleanId} by @${state.user.login}`,
          mutate: (cur) => {
            if (!cur?.entries?.[cleanId]) return null;
            cur.entries[cleanId].reason = trimmed;
            cur.updatedAt = nowEdit;
            return cur;
          },
        });
        if (store) state.unbans = store;
      } catch {}
    }

    if (!updatedCase && !state.unbans?.entries?.[cleanId]) {
      throw new Error('Файл кейса не найден в репозитории.');
    }

    await ghApi(`/repos/${state.repoFull}/actions/workflows/judge.yml/dispatches`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: 'main' }),
    }).catch(() => {});

    // Instant optimistic update in UI
    if (updatedCase) {
      saveOptimisticVerdict(cleanId, {
        status: updatedCase.status,
        activeIssue: null,
        updatedAt: nowEdit,
        lastVerdict: updatedCase.lastVerdict,
      });
      const nextCases = (state.index.cases || []).map((c) =>
        String(c.telegramId) === cleanId
          ? { ...c, lastVerdict: updatedCase.lastVerdict, updatedAt: nowEdit }
          : c
      );
      recomputeIndexStatsFromCases(nextCases);
    }
    notifyExtensionDataChanged();
    return true;
  }

  function bindVerdictNoteEditor(tgId, isExternalRoute, isExternalOnly) {
    $('toggleEditVerdictNoteBtn')?.addEventListener('click', () => {
      $('editVerdictNoteForm')?.classList.toggle('hidden');
      $('editVerdictNoteInput')?.focus();
    });
    $('cancelVerdictNoteBtn')?.addEventListener('click', () => {
      $('editVerdictNoteForm')?.classList.add('hidden');
    });
    $('saveVerdictNoteBtn')?.addEventListener('click', async () => {
      const btn = $('saveVerdictNoteBtn');
      const val = ($('editVerdictNoteInput')?.value || '').trim();
      btn.disabled = true; btn.textContent = 'Сохранение...';
      try {
        await executeEditVerdictComment(tgId, val, isExternalOnly, { skipRender: true });
        showToast('Комментарий к решению обновлён!');
        await renderThreadPage(tgId, isExternalRoute);
      } catch (err) {
        showToast(`Ошибка: ${err.message}`);
        btn.disabled = false; btn.innerHTML = `${UI_ICONS.check}<span>Сохранить</span>`;
      }
    });
  }

  async function executeUpdateCaseReporters(tgId, action, reporterTokens) {
    if (!state.token || (!state.canDecideBans && !state.canManageRoles)) {
      throw new Error('Недостаточно прав для редактирования заявителей.');
    }
    const cleanId = String(tgId || '').replace(/\D/g, '');
    const tokens = Array.from(new Set((Array.isArray(reporterTokens) ? reporterTokens : [reporterTokens]).map((x) => String(x || '').trim()).filter(Boolean)));
    if (!tokens.length) throw new Error('Не указаны заявители.');

    const nowRep = new Date().toISOString();
    const actorDisp = state.user?.linkedGithub || state.user?.login || 'admin';
    const existingCase = (state.index?.cases || []).find((c) => String(c.telegramId) === cleanId) || null;

    const applyLocalReporters = (nextReporters, stamp = nowRep) => {
      if (!Array.isArray(nextReporters)) return;
      saveOptimisticVerdict(cleanId, {
        status: existingCase?.status || 'BANNED',
        activeIssue: existingCase?.activeIssue !== undefined ? existingCase.activeIssue : null,
        updatedAt: stamp,
        lastVerdict: existingCase?.lastVerdict || undefined,
        reporters: nextReporters,
      });
      if (state.liveOverlays.has(cleanId)) {
        const ov = state.liveOverlays.get(cleanId);
        ov.reporters = action === 'remove'
          ? ov.reporters.filter((r) => !tokens.some((t) => t.toLowerCase() === r.toLowerCase()))
          : Array.from(new Set([...ov.reporters, ...tokens]));
        state.liveOverlays.set(cleanId, ov);
      }
      const nextCases = (state.index.cases || []).map((c) =>
        String(c.telegramId) === cleanId
          ? { ...c, reporters: nextReporters, reporterCount: nextReporters.length, updatedAt: stamp }
          : c
      );
      recomputeIndexStatsFromCases(nextCases);
      renderSidebarAndStats();
    };

    if (state.vpsMode) {
      const resp = await vpsApi('/api/vps/staff/reporters', {
        method: 'POST',
        body: JSON.stringify({ telegramId: cleanId, action, reporters: tokens }),
      });
      if (Array.isArray(resp?.reporters)) applyLocalReporters(resp.reporters, resp.updatedAt || nowRep);
      await loadAllData();
      notifyExtensionDataChanged();
      return resp?.reporters || null;
    }

    if (state.authMode === 'telegram' && getTelegramBackendUrl()) {
      try {
        const resp = await tgBackendApi('/api/staff/reporters', {
          method: 'POST',
          body: JSON.stringify({ telegramId: cleanId, action, reporters: tokens }),
        });
        if (Array.isArray(resp?.reporters)) applyLocalReporters(resp.reporters, resp.updatedAt || nowRep);
        await loadAllData();
        notifyExtensionDataChanged();
        return resp?.reporters || null;
      } catch (err) {
        if (Number(err?.status) !== 404 && !/not found/i.test(String(err?.message || ''))) throw err;
        if (!state.canPushDirectly) {
          throw new Error('Сервер ещё не обновлён до v6.7.65+ (404 на /api/staff/reporters). Обновите деплой сервера или войдите с токеном репозитория.');
        }
      }
    }

    if (!state.canPushDirectly) {
      throw new Error('В GitHub-режиме нужен токен с правом записи в репозиторий (public_repo) или вход через Telegram.');
    }

    const casePath = `data/cases/${cleanId}.json`;
    const fileObj = await ghApi(`/repos/${state.repoFull}/contents/${casePath}`);
    const latestCase = JSON.parse(decodeUtf8Base64(fileObj.content).replace(/^\uFEFF/, ''));
    const curReps = getCaseReporters(latestCase);
    const removedSet = new Set((Array.isArray(latestCase.reportersRemoved) ? latestCase.reportersRemoved : []).map((x) => String(x).toLowerCase()));
    let nextReps = curReps.slice();
    const tl = Array.isArray(latestCase.timeline) ? latestCase.timeline : [];

    if (action === 'add') {
      for (const t of tokens) {
        const tlKey = t.toLowerCase();
        removedSet.delete(tlKey);
        if (!nextReps.some((r) => r.toLowerCase() === tlKey)) {
          nextReps.push(t);
          tl.push({
            eventKey: `rep-add-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            type: 'REPORTER_ADDED',
            at: nowRep,
            actor: actorDisp,
            targetReporter: t,
            note: `Указан заявитель: ${describeReporter(t).display}`,
          });
        }
      }
    } else if (action === 'remove') {
      const rmLow = new Set(tokens.map((x) => x.toLowerCase()));
      nextReps = nextReps.filter((r) => !rmLow.has(r.toLowerCase()));
      for (const t of tokens) {
        removedSet.add(t.toLowerCase());
        tl.push({
          eventKey: `rep-rm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'REPORTER_REMOVED',
          at: nowRep,
          actor: actorDisp,
          targetReporter: t,
          note: `Убран заявитель: ${describeReporter(t).display}`,
        });
      }
    }

    latestCase.reporters = nextReps;
    latestCase.reportersRemoved = Array.from(removedSet);
    latestCase.timeline = tl;
    latestCase.updatedAt = nowRep;

    await ghApi(`/repos/${state.repoFull}/contents/${casePath}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `chore(judge): ${action} reporters for ${cleanId} by @${actorDisp}`,
        content: encodeUtf8Base64(JSON.stringify(latestCase, null, 2) + '\n'),
        sha: fileObj.sha,
        branch: 'main',
      }),
    });

    await ghApi(`/repos/${state.repoFull}/actions/workflows/judge.yml/dispatches`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: 'main' }),
    }).catch(() => {});

    applyLocalReporters(nextReps, nowRep);
    notifyExtensionDataChanged();
    return nextReps;
  }

  function bindReporterChipActions(containerEl, tgId) {
    if (!containerEl) return;
    containerEl.querySelectorAll('[data-filter-reporter]').forEach((btn) => {
      if (btn.dataset.repFilterBound) return;
      btn.dataset.repFilterBound = '1';
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const tok = btn.getAttribute('data-filter-reporter') || '';
        navigateTo(`/feed?reporter=${encodeURIComponent(tok)}`);
      });
    });
    containerEl.querySelectorAll('[data-remove-reporter]').forEach((btn) => {
      if (btn.dataset.repRmBound) return;
      btn.dataset.repRmBound = '1';
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const tok = btn.getAttribute('data-remove-reporter') || '';
        btn.disabled = true;
        try {
          await executeUpdateCaseReporters(tgId, 'remove', [tok]);
          showToast(`Заявитель ${describeReporter(tok).display} убран`);
          await renderThreadPage(tgId, Boolean(state.activeIsExternalRoute));
          // Re-open panel for quick multi-edit
          const panel = $('editReportersPanel');
          if (panel) {
            panel.classList.remove('hidden');
            const chips = $('threadReportersChipsList');
            const repBox = $('threadReportersBox');
            const cur = JSON.parse(repBox?.getAttribute('data-base-reporters') || '[]');
            if (chips) {
              chips.innerHTML = renderReporterChipsHtml(cur, true);
              bindReporterChipActions(chips, tgId);
            }
          }
        } catch (err) {
          showToast(`Ошибка: ${err.message}`);
          btn.disabled = false;
        }
      });
    });
  }

  function bindCaseReportersEditor(fullCase, isExternalRoute) {
    const repBox = $('threadReportersBox');
    if (!repBox) return;
    bindReporterChipActions(repBox, fullCase.telegramId);
    const toggleBtn = $('toggleEditReportersBtn');
    const panel = $('editReportersPanel');
    const closeBtn = $('closeEditReportersBtn');
    const saveBtn = $('addReporterSaveBtn');
    const inp = $('addReporterInput');
    const modeSel = $('addReporterModeSelect');

    const rerenderChips = (showRm) => {
      const chipsList = $('threadReportersChipsList');
      if (!chipsList) return;
      const cur = JSON.parse(repBox.getAttribute('data-base-reporters') || '[]');
      chipsList.innerHTML = renderReporterChipsHtml(cur, showRm);
      bindReporterChipActions(chipsList, fullCase.telegramId);
    };

    toggleBtn?.addEventListener('click', () => {
      if (!panel) return;
      const willOpen = panel.classList.contains('hidden');
      panel.classList.toggle('hidden', !willOpen);
      rerenderChips(willOpen);
      if (willOpen) inp?.focus();
    });

    closeBtn?.addEventListener('click', () => {
      panel?.classList.add('hidden');
      rerenderChips(false);
    });

    const handleAdd = async () => {
      const raw = (inp?.value || '').trim();
      const mode = modeSel?.value || 'tg';
      const tokens = parseReporterInputTokens(raw, mode);
      if (!tokens.length) {
        showToast('Укажите @username, числовой Telegram ID или логин GitHub');
        inp?.focus();
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = 'Сохранение...';
      try {
        await executeUpdateCaseReporters(fullCase.telegramId, 'add', tokens);
        if (inp) inp.value = '';
        showToast(`Добавлено заявителей: ${tokens.map((t) => describeReporter(t).display).join(', ')}`);
        await renderThreadPage(fullCase.telegramId, isExternalRoute);
      } catch (err) {
        showToast(`Ошибка: ${err.message}`);
        saveBtn.disabled = false;
        saveBtn.innerHTML = `${UI_ICONS.check}<span>Добавить</span>`;
      }
    };

    saveBtn?.addEventListener('click', handleAdd);
    inp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); handleAdd(); }
    });
  }

  function openModal(id) { $(id)?.classList.remove('hidden'); }
  function closeModal(id) { $(id)?.classList.add('hidden'); if (id === 'lightboxModal') resetLightboxZoom(true); }

  // ---------------------------------------------------------------------------
  // Event Bindings (Every Single Control Verified!)
  // ---------------------------------------------------------------------------
  function bindEvents() {
    window.addEventListener('hashchange', handleRoute);
    document.addEventListener('error', (ev) => {
      const img = ev.target;
      if (!img || img.tagName !== 'IMG' || !img.dataset?.fallbackInitials) return;
      const span = document.createElement('span');
      const isStack = img.classList.contains('rep-av-stack');
      const isXs = img.classList.contains('rep-av-xs');
      span.className = `rep-init-avatar${isStack ? ' rep-av-stack' : (isXs ? ' rep-av-xs' : ' rep-av-sm')}`;
      span.textContent = img.dataset.fallbackInitials.slice(0, 2);
      if (img.title) span.title = img.title;
      img.replaceWith(span);
    }, true);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (state.activeThreadContext && !$('view-thread')?.classList.contains('hidden')) {
        syncLiveThreadData(
          state.activeThreadContext.tgId,
          state.activeThreadContext.issueNum,
          state.activeThreadContext.quorum,
          state.activeThreadContext.isAppeal,
          true
        );
      } else if (!$('view-feed')?.classList.contains('hidden')) {
        Promise.all([
          fetchJsonSafe('data/index.json', 'data/index.json').catch(() => null),
          ghApiConditional(`/repos/${state.repoFull}/issues?state=open&per_page=100`).catch(() => ({ modified: false })),
        ]).then(([freshIdx, r]) => {
          let dirty = false;
          if (freshIdx && Array.isArray(freshIdx.cases)) {
            const delSet = loadOptimisticDeletedIds();
            const merged = applyOptimisticVerdictsToCases(freshIdx.cases.filter((c) => !delSet.has(String(c.telegramId)) && !isExternalOnlyUnbanRecord(c)));
            state.index = { ...freshIdx, cases: merged };
            recomputeIndexStatsFromCases(merged);
            dirty = true;
          }
          if (r?.modified && Array.isArray(r.data)) {
            mergeLiveIssuesIntoIndex(r.data);
            dirty = true;
          }
          if (dirty) { renderSidebarAndStats(); renderFeed(); }
        }).catch(() => {});
      }
    });

    $('menuToggleBtn').addEventListener('click', toggleMenu);
    $('bottomMenuBtn').addEventListener('click', toggleMenu);
    $('closeSidebarBtn').addEventListener('click', closeMobileDrawer);
    $('sidebarBackdrop').addEventListener('click', closeMobileDrawer);
    window.addEventListener('storage', (e) => {
      if (!e || !e.key || !e.newValue) return;
      const login = String(state.user?.linkedGithub || state.user?.login || '').trim().toLowerCase();
      if (!login || e.key !== `dm_portal_inbox_sync_${login}`) return;
      try {
        const payload = JSON.parse(e.newValue);
        const { readKeys, dismissedKeys } = loadPortalInboxState();
        for (const k of (payload.dismissedKeys || [])) { dismissedKeys.add(String(k)); readKeys.add(String(k)); }
        for (const k of (payload.readKeys || [])) { readKeys.add(String(k)); }
        const normDis = new Set(Array.from(dismissedKeys).map(normalizeInboxKey).filter(Boolean));
        const normRead = new Set(Array.from(readKeys).map(normalizeInboxKey).filter(Boolean));
        state.portalAlerts = (state.portalAlerts || [])
          .filter((a) => !dismissedKeys.has(a.key) && !normDis.has(normalizeInboxKey(a.key)))
          .map((a) => ({ ...a, read: Boolean(payload.markAllRead || a.read || readKeys.has(a.key) || normRead.has(normalizeInboxKey(a.key))) }));
        saveCachedPortalAlerts(state.portalAlerts);
        renderPortalPriorityBar();
        if (!$('portalInboxModal')?.classList.contains('hidden')) renderPortalInboxModal();
      } catch {}
    });
    $('threadBackBtn').addEventListener('click', () => navigateTo(state.lastFeedRoute || '#/feed'));

    // Modals & Hotkeys
    document.querySelectorAll('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', () => closeModal(el.getAttribute('data-close-modal')));
    });
    bindLightboxZoomEvents();
    document.addEventListener('keydown', (e) => {
      const lbOpen = !$('lightboxModal')?.classList.contains('hidden');
      if (e.key === 'Escape') {
        ['lightboxModal', 'authModal', 'notifModal', 'portalInboxModal', 'feedPreviewModal', 'accountModal', 'deleteCaseModal', 'bulkUnbanModal'].forEach(closeModal);
        $('globalSearchDropdown').classList.add('hidden');
        closeMobileDrawer();
      } else if (lbOpen && (e.key === '+' || e.key === '=')) {
        e.preventDefault();
        setLightboxZoom(lbZoom.scale * 1.35, NaN, NaN, false);
      } else if (lbOpen && (e.key === '-' || e.key === '_')) {
        e.preventDefault();
        setLightboxZoom(lbZoom.scale / 1.35, NaN, NaN, false);
      } else if (lbOpen && e.key === '0') {
        e.preventDefault();
        resetLightboxZoom(false);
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
      if (e.target.closest('#notifSettingsBtn')) openNotifModal();
      if (e.target.closest('#portalInboxBtn')) openPortalInboxModal();
    });
    $('globalSearchDropdown').addEventListener('click', () => $('globalSearchDropdown').classList.add('hidden'));

    // In-Portal Priority Inbox Modal Controls
    $('openNotifSettingsFromInboxBtn')?.addEventListener('click', () => {
      closeModal('portalInboxModal');
      openNotifModal();
    });
    document.querySelectorAll('[data-pinbox-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.portalInboxFilter = btn.getAttribute('data-pinbox-filter') || 'all';
        renderPortalInboxModal();
      });
    });
    $('pInboxMarkAllReadBtn')?.addEventListener('click', markAllPortalAlertsRead);
    $('pInboxClearReadBtn')?.addEventListener('click', clearReadPortalAlerts);

    // Notification Modal Controls
    $('notifPrefsForm')?.addEventListener('submit', saveUserNotifPrefs);
    $('notifTestBtn')?.addEventListener('click', sendTestTelegramAlert);
    $('notifEnabled')?.addEventListener('change', updateNotifLivePreview);
    $('notifWatchedIds')?.addEventListener('input', updateNotifLivePreview);
    $('notifResetBtn')?.addEventListener('click', () => {
      localStorage.removeItem(NOTIF_PREF_KEY);
      updateBellDot();
      openNotifModal();
      showToast('Настройки уведомлений сброшены');
    });

    // Auth & Entry Gateway
    $('authLoginBtn').addEventListener('click', () => openModal('authModal'));
    // Account Profile Modal & GitHub <-> Telegram Linking
    $('accountProfileBtn')?.addEventListener('click', openAccountModal);
    $('confirmDeleteCaseBtn')?.addEventListener('click', executePermanentCaseDeletion);
    $('gateTelegramOidcBtn')?.addEventListener('click', startTelegramOidcLogin);
    $('modalTelegramOidcBtn')?.addEventListener('click', startTelegramOidcLogin);

    $('accLinkTgOidcBtn')?.addEventListener('click', async () => {
      if (!state.token || state.authMode !== 'github') return;
      const base = getTelegramBackendUrl();
      if (!base) { showToast('Сервер Telegram OIDC не настроен'); return; }
      const btn = $('accLinkTgOidcBtn'); btn.disabled = true;
      try {
        const res = await fetch(`${base}/auth/link/start-from-github`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ githubToken: state.token }),
        });
        const rawText = await res.text().catch(() => '');
        let data = {};
        try { data = rawText ? JSON.parse(rawText) : {}; } catch {}
        if (!res.ok) {
          throw new Error(data.error || rawText.slice(0, 120) || `HTTP ${res.status}`);
        }
        if (!data.ok || !data.authorizeUrl) {
          throw new Error(data.error || 'Сервер вернул ответ без authorizeUrl (проверьте деплой telegram-miniapp-server на Vercel)');
        }
        window.location.href = data.authorizeUrl;
      } catch (err) {
        $('accLinkMsg').textContent = `Ошибка привязки Telegram: ${err.message}`;
        $('accLinkMsg').className = 'alert alert-err';
        btn.disabled = false;
      }
    });

    $('accLinkTgMiniAppBtn')?.addEventListener('click', async () => {
      if (!state.token || state.authMode !== 'github' || !state.tgInitData) return;
      const base = getTelegramBackendUrl();
      const btn = $('accLinkTgMiniAppBtn'); btn.disabled = true;
      try {
        const res = await fetch(`${base}/auth/link/webapp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ githubToken: state.token, initData: state.tgInitData }),
        });
        const rawText = await res.text().catch(() => '');
        let data = {};
        try { data = rawText ? JSON.parse(rawText) : {}; } catch {}
        if (!res.ok || !data.ok) {
          throw new Error(data.error || rawText.slice(0, 120) || `HTTP ${res.status}`);
        }
        if (data.links) state.links = data.links;
        $('accLinkMsg').textContent = 'Аккаунт Telegram успешно привязан к вашему GitHub!';
        $('accLinkMsg').className = 'alert';
        openAccountModal();
      } catch (err) {
        $('accLinkMsg').textContent = `Ошибка: ${err.message}`;
        $('accLinkMsg').className = 'alert alert-err';
      } finally { btn.disabled = false; }
    });

    $('accLinkGhSubmitBtn')?.addEventListener('click', async () => {
      const ghTok = $('accLinkGhTokenInput')?.value.trim() || '';
      if (!ghTok) { showToast('Вставьте ваш GitHub токен (read:user)'); return; }
      const btn = $('accLinkGhSubmitBtn'); btn.disabled = true; btn.textContent = 'Проверка...';
      try {
        const data = await tgBackendApi('/auth/link/github', {
          method: 'POST',
          body: JSON.stringify({ githubToken: ghTok }),
        });
        if (data.links) state.links = data.links;
        $('accLinkGhTokenInput').value = '';
        if (data.sessionToken) await hydrateTelegramSession(data.sessionToken);
        $('accLinkMsg').textContent = `GitHub @${data.user?.linkedGithub || ''} привязан! Все права и роли наследованы.`;
        $('accLinkMsg').className = 'alert';
        openAccountModal();
      } catch (err) {
        $('accLinkMsg').textContent = `Ошибка привязки GitHub: ${err.message}`;
        $('accLinkMsg').className = 'alert alert-err';
      } finally { btn.disabled = false; btn.textContent = 'Привязать GitHub'; }
    });

    $('accUnlinkBtn')?.addEventListener('click', async () => {
      const base = getTelegramBackendUrl();
      if (!base) return;
      const btn = $('accUnlinkBtn'); btn.disabled = true;
      try {
        if (state.authMode === 'telegram') {
          const data = await tgBackendApi('/auth/link/unlink', { method: 'POST', body: '{}' });
          if (data.links) state.links = data.links;
          if (data.sessionToken) await hydrateTelegramSession(data.sessionToken);
        } else {
          const res = await fetch(`${base}/auth/link/unlink-github`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ githubToken: state.token }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
          if (data.links) state.links = data.links;
        }
        showToast('Привязка аккаунтов удалена');
        openAccountModal();
      } catch (err) {
        $('accLinkMsg').textContent = `Ошибка: ${err.message}`;
        $('accLinkMsg').className = 'alert alert-err';
      } finally { btn.disabled = false; }
    });

    $('gateTelegramMiniAppBtn')?.addEventListener('click', () => loginWithTelegramMiniApp(false));
    $('modalTelegramMiniAppBtn')?.addEventListener('click', () => loginWithTelegramMiniApp(false));
    $('createGuardLoginBtn')?.addEventListener('click', () => { try { window.postMessage({ source: 'dm-portal', type: 'REQUEST_EXT_AUTH', force: true }, window.location.origin); } catch {} openModal('authModal'); });
    $('createGuardTelegramBtn')?.addEventListener('click', () => {
      if (state.tgInitData && getTelegramBackendUrl()) {
        loginWithTelegramMiniApp(false);
      } else {
        startTelegramOidcLogin();
      }
    });
    $('authLogoutBtn').addEventListener('click', () => {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(TG_SESSION_KEY);
      setGuestModeEnabled(false);
      sessionStorage.setItem('dm_manual_logout_v53', '1');
      try { delete document.documentElement.dataset.dmExtAuthed; window.postMessage({ source: 'dm-portal', type: 'PORTAL_LOGOUT' }, window.location.origin); } catch {}
      hydrateAuth(null);
      showToast('Вы вышли из аккаунта GitHub');
    });
    async function handleExtensionAuthToken(incomingToken, incomingUser = null) {
      const tok = String(incomingToken || localStorage.getItem(TOKEN_KEY) || '').trim();
      if (!tok) return;
      $('authGate')?.classList.add('hidden');
      closeModal('authModal');
      setGuestModeEnabled(false);
      sessionStorage.removeItem('dm_manual_logout_v53');
      if (incomingUser && incomingUser.login) {
        try { localStorage.setItem(USER_CACHE_KEY, JSON.stringify(incomingUser)); } catch {}
      }
      if (tok === state.token && state.user) {
        syncAuthGateAndGuards();
        return;
      }
      localStorage.setItem(TOKEN_KEY, tok);
      const wasLoggedOut = !state.user;
      await hydrateAuth(tok, incomingUser);
      $('authGate')?.classList.add('hidden');
      closeModal('authModal');
      syncAuthGateAndGuards();
      if (state.user && wasLoggedOut) {
        showToast(`Вход выполнен через расширение: @${state.user.login}`);
        if (!$('view-roles')?.classList.contains('hidden')) renderAdminRolesPage();
        if (!$('view-bedolaga')?.classList.contains('hidden')) { renderExternalDirectoryPage(); loadMyApplications('source-request'); }
        if (!$('view-rules')?.classList.contains('hidden')) { renderPublicRulesRoster(); loadMyApplications('role-request'); }
      }
    }

    window.addEventListener('message', (ev) => {
      if (ev.origin !== window.location.origin || !ev.data || ev.data.source !== 'dm-ext-auth-bridge') return;
      if (data.type === 'EXT_INBOX_STATE_SYNC' && data.inboxState) {
        const { readKeys, dismissedKeys } = loadPortalInboxState();
        const incRead = Array.isArray(data.inboxState.readKeys) ? data.inboxState.readKeys.map(String) : [];
        const incDis = Array.isArray(data.inboxState.dismissedKeys) ? data.inboxState.dismissedKeys.map(String) : [];
        for (const k of incDis) { dismissedKeys.add(k); readKeys.add(k); }
        for (const k of incRead) { readKeys.add(k); }
        savePortalInboxState(readKeys, dismissedKeys);
        const normDis = new Set(Array.from(dismissedKeys).map(normalizeInboxKey).filter(Boolean));
        const normRead = new Set(Array.from(readKeys).map(normalizeInboxKey).filter(Boolean));
        const markAll = Boolean(data.inboxState.markAllRead);
        state.portalAlerts = (state.portalAlerts || [])
          .filter((a) => {
            const nk = normalizeInboxKey(a.key);
            return !dismissedKeys.has(a.key) && (!nk || !normDis.has(nk));
          })
          .map((a) => {
            const nk = normalizeInboxKey(a.key);
            return { ...a, read: Boolean(markAll || a.read || readKeys.has(a.key) || (nk && normRead.has(nk))) };
          });
        saveCachedPortalAlerts(state.portalAlerts);
        renderPortalPriorityBar();
        if (!$('portalInboxModal')?.classList.contains('hidden')) renderPortalInboxModal();
        return;
      }
      if (ev.data.type === 'EXT_AUTH_READY') {
        handleExtensionAuthToken(ev.data.token, ev.data.user || null);
      } else if (ev.data.type === 'EXT_TG_AUTH_READY' && ev.data.sessionToken) {
        if (!state.user || state.authMode === 'telegram') {
          hydrateTelegramSession(ev.data.sessionToken);
        }
      }
    });
    window.addEventListener('dm-ext-auth-ready', (ev) => {
      handleExtensionAuthToken(ev?.detail?.token, ev?.detail?.user || null);
    });
    window.addEventListener('focus', () => {
      if (!state.user && sessionStorage.getItem('dm_manual_logout_v53') !== '1') {
        try { window.postMessage({ source: 'dm-portal', type: 'REQUEST_EXT_AUTH' }, window.location.origin); } catch {}
      }
    });
    $('gateOauthBtn')?.addEventListener('click', () => {
      if (state.vpsMode && state.vpsInfo?.githubOAuthConfigured) { window.location.href = '/auth/github/start'; return; }
      const worker = (state.config?.oauthWorkerUrl || '').replace(/\/$/, '');
      if (!worker) { $('gatePatBox')?.classList.remove('hidden'); return; }
      window.location.href = `${worker}/login`;
    });
    $('gateGuestBtn')?.addEventListener('click', () => {
      setGuestModeEnabled(true);
      closeModal('authModal');
      syncAuthGateAndGuards();
      showToast('Вы вошли в гостевом режиме (только просмотр и чтение)');
    });
    $('gatePatToggleBtn')?.addEventListener('click', () => $('gatePatBox')?.classList.toggle('hidden'));
    $('gatePatLoginBtn')?.addEventListener('click', async () => {
      const pat = $('gatePatInput').value.trim();
      const errBox = $('gatePatError');
      if (!pat) { errBox.textContent = 'Введите GitHub Personal Access Token.'; errBox.classList.remove('hidden'); return; }
      errBox.classList.add('hidden');
      try {
        state.token = pat; await ghApi('/user');
        localStorage.setItem(TOKEN_KEY, pat); setGuestModeEnabled(false);
        await hydrateAuth(pat);
        showToast(`Добро пожаловать, @${state.user.login}!`);
      } catch (err) { state.token = null; errBox.textContent = `Неверный токен: ${err.message}`; errBox.classList.remove('hidden'); }
    });
    $('oauthStartBtn').addEventListener('click', () => {
      if (state.vpsMode && state.vpsInfo?.githubOAuthConfigured) { window.location.href = '/auth/github/start'; return; }
      const worker = (state.config?.oauthWorkerUrl || '').replace(/\/$/, '');
      if (!worker) { $('oauthMissingHint').classList.remove('hidden'); return; }
      window.location.href = `${worker}/login`;
    });
    $('patLoginBtn').addEventListener('click', async () => {
      const pat = $('patInput').value.trim();
      const errBox = $('authError');
      if (!pat) { errBox.textContent = 'Введите GitHub Personal Access Token.'; errBox.classList.remove('hidden'); return; }
      errBox.classList.add('hidden');
      try {
        state.token = pat; await ghApi('/user');
        localStorage.setItem(TOKEN_KEY, pat); setGuestModeEnabled(false);
        await hydrateAuth(pat); closeModal('authModal');
        showToast(`Добро пожаловать, @${state.user.login}!`);
      } catch (err) { state.token = null; errBox.textContent = `Неверный токен: ${err.message}`; errBox.classList.remove('hidden'); }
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
    $('clearFilterBtn').addEventListener('click', () => { state.feedSearch = ''; state.feedOnlyNoReason = false; state.feedReporter = ''; $('globalSearchInput').value = ''; navigateTo('/feed'); });
    $('refreshFeedBtn').addEventListener('click', async () => { await loadAllData(); renderFeed(); showToast('Лента и базы обновлены'); });

    $('quickCheckBtn').addEventListener('click', runQuickCheck);
    $('quickCheckInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') runQuickCheck(); });
    $('bedolagaSearchInput').addEventListener('input', (e) => {
      state.bedolagaQuery = e.target.value;
      state.externalPagesBySource = {};
      state.extReasonPages = {};
      autoOpenMatchingAccordionsForFilter();
      renderExternalDirectoryPage();
    });
    // Audit Filters, Reason Grouping & Bulk Unban Controls
    $('confirmBulkUnbanBtn')?.addEventListener('click', executeBulkAdminUnban);

    $('feedNoReasonBtn')?.addEventListener('click', () => {
      state.feedOnlyNoReason = !state.feedOnlyNoReason;
      renderFeed();
    });
    $('feedBulkSelectAllBtn')?.addEventListener('click', () => {
      const cases = (state.index.cases || []).filter((c) => {
        if (c.status !== 'BANNED' && c.status !== 'APPEALED') return false;
        if (state.feedCategory && c.category !== state.feedCategory) return false;
        if (state.feedOnlyNoReason && !isWeakLocalCaseReason(c)) return false;
        return true;
      });
      cases.forEach((c) => state.selectedBulkFeedIds.add(String(c.telegramId)));
      renderFeed();
    });
    $('feedBulkClearBtn')?.addEventListener('click', () => {
      state.selectedBulkFeedIds.clear();
      renderFeed();
    });
    $('feedBulkUnbanBtn')?.addEventListener('click', () => {
      openBulkUnbanModal(Array.from(state.selectedBulkFeedIds), state.feedOnlyNoReason ? 'Массовый разбан: кейсы без обоснования/пруфов' : 'Массовый разбан администратором', 'feed');
    });


  function autoOpenMatchingAccordionsForFilter() {
    const q = state.bedolagaQuery.trim().toLowerCase();
    const shouldAutoOpen = Boolean(q || state.extFilterMode !== 'all');
    if (!shouldAutoOpen) {
      state.openExternalAccordions.clear();
      state.openReasonGroups.clear();
      return;
    }

    const caseById = getCaseByAnyIdMap();
    const matchedSrcs = new Set();
    const matchedCompositeReasons = [];
    const seenReasons = new Set();

    for (const id of state.externalIds) {
      const info = state.externalMap.get(id) || { reason: '', sources: [] };
      const unbanned = Boolean(getUnbanRecordForId(id, caseById));
      const weak = isWeakExternalReason(info.reason);
      if (state.extFilterMode === 'active' && unbanned) continue;
      if (state.extFilterMode === 'no_reason' && (unbanned || !weak)) continue;
      if (state.extFilterMode === 'unbanned' && !unbanned) continue;
      const srcs = Array.isArray(info.sources) ? info.sources : [];
      if (q) {
        const hay = `${id} ${info.reason || ''} ${srcs.map((s) => `${s.name} ${s.id}`).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      srcs.forEach((s) => {
        if (!s?.id) return;
        matchedSrcs.add(s.id);
        const norm = normalizeReasonForGroup(s.reason || info.reason, state.extNormalizeReasons);
        const cKey = `${s.id}::${norm.key}`;
        if (!seenReasons.has(cKey)) {
          seenReasons.add(cKey);
          matchedCompositeReasons.push(cKey);
        }
      });
    }

    state.openExternalAccordions = matchedSrcs;
    state.openReasonGroups = new Set(matchedCompositeReasons.slice(0, 8));
  }

    document.querySelectorAll('[data-ext-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.extFilterMode = btn.getAttribute('data-ext-filter') || 'all';
        state.externalPagesBySource = {};
        state.extReasonPages = {};
        autoOpenMatchingAccordionsForFilter();
        renderExternalDirectoryPage();
      });
    });
    document.querySelectorAll('[data-ext-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.extViewMode = btn.getAttribute('data-ext-view') || 'sources';
        if (state.extViewMode === 'reasons' && state.openExternalAccordions.size === 0) {
          const configured = (state.externalSources || []).filter((s) => s.enabled !== false);
          const firstSrc = configured[0] || (state.config?.externalSources || [])[0] || { id: 'bedolaga' };
          if (firstSrc?.id) state.openExternalAccordions.add(firstSrc.id);
        }
        renderExternalDirectoryPage();
      });
    });
    $('extSortSelect')?.addEventListener('change', (e) => {
      state.extSortMode = e.target.value || 'default';
      state.externalPagesBySource = {};
      state.extReasonPages = {};
      renderExternalDirectoryPage();
    });
    $('extNormalizeReasonsCb')?.addEventListener('change', (e) => {
      state.extNormalizeReasons = Boolean(e.target.checked);
      state.openReasonGroups.clear();
      state.extReasonPages = {};
      renderExternalDirectoryPage();
    });
    $('extBulkSelectFilteredBtn')?.addEventListener('click', () => {
      const caseById = getCaseByAnyIdMap();
      const q = state.bedolagaQuery.trim().toLowerCase();
      for (const id of state.externalIds) {
        if (getUnbanRecordForId(id, caseById)) continue;
        const info = state.externalMap.get(id) || { reason: '', sources: [] };
        if (state.extFilterMode === 'no_reason' && !isWeakExternalReason(info.reason)) continue;
        if (state.extFilterMode === 'unbanned') continue;
        if (q) {
          const hay = `${id} ${info.reason || ''} ${(info.sources || []).map((s) => `${s.name} ${s.id}`).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        state.selectedBulkExtIds.add(String(id));
      }
      renderExternalDirectoryPage();
    });
    $('extBulkClearBtn')?.addEventListener('click', () => {
      state.selectedBulkExtIds.clear();
      renderExternalDirectoryPage();
    });
    $('extBulkUnbanBtn')?.addEventListener('click', () => {
      const defReason = state.extFilterMode === 'no_reason'
        ? 'Массовый разбан: записи из сторонних баз без обоснования'
        : 'Массовый разбан записей из сторонних баз';
      openBulkUnbanModal(Array.from(state.selectedBulkExtIds), defReason, 'external');
    });

    $('expandAllSourcesBtn')?.addEventListener('click', () => {
      const list = (state.externalSources || []).length ? state.externalSources : [{ id: 'bedolaga' }];
      list.forEach((s) => state.openExternalAccordions.add(s.id));
      if (state.extViewMode === 'reasons') {
        for (const id of state.externalIds) {
          const info = state.externalMap.get(id);
          for (const s of (info?.sources || [])) {
            if (!s?.id) continue;
            const norm = normalizeReasonForGroup(s.reason || info?.reason || '', state.extNormalizeReasons);
            state.openReasonGroups.add(`${s.id}::${norm.key}`);
          }
        }
      }
      renderExternalDirectoryPage();
    });
    $('collapseAllSourcesBtn')?.addEventListener('click', () => {
      state.openExternalAccordions.clear();
      state.openReasonGroups.clear();
      renderExternalDirectoryPage();
    });

    // Create Complaint Form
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
      for (const item of (e.clipboardData?.items || [])) { if (item.kind === 'file') { const f = item.getAsFile(); if (f) pasted.push(f); } }
      if (pasted.length) { addFilesToQueue(pasted); showToast(`Добавлено файлов из буфера: ${pasted.length}`); }
    });

    document.querySelectorAll('.copy-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = $(btn.getAttribute('data-copy'));
        if (!target) return;
        if (await copyTextReliable(target.textContent)) {
          const prev = btn.textContent; btn.textContent = '✓ Скопировано';
          showToast('Скопировано в буфер обмена');
          setTimeout(() => { btn.textContent = prev; }, 1600);
        }
      });
    });

    // Enterprise Export Feeds Widget & Preview Modal
    document.querySelectorAll('[data-preview-feed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openFeedPreview(
          btn.getAttribute('data-preview-feed'),
          btn.getAttribute('data-feed-title') || 'Фид',
          btn.getAttribute('data-feed-fmt') || 'TXT'
        );
      });
    });
    document.querySelectorAll('[data-copy-feed-url]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const u = btn.getAttribute('data-copy-feed-url');
        if (u && await copyTextReliable(u)) showToast('Ссылка на фид скопирована в буфер');
      });
    });
    $('feedPreviewCopyUrlBtn')?.addEventListener('click', async () => {
      const u = $('feedPreviewCopyUrlBtn').getAttribute('data-feed-copy-val');
      if (u && await copyTextReliable(u)) showToast('Ссылка скопирована в буфер');
    });

    // Guest -> Extension guide & Rules login
    $('gateExtGuideLink')?.addEventListener('click', () => { setGuestModeEnabled(true); syncAuthGateAndGuards(); });
    $('modalExtGuideLink')?.addEventListener('click', () => closeModal('authModal'));
    $('accExtGuideLink')?.addEventListener('click', () => closeModal('accountModal'));
    $('rulesGuestLoginBtn')?.addEventListener('click', () => openModal('authModal'));
    $('rulesGuestTgBtn')?.addEventListener('click', () => {
      if (state.tgInitData && getTelegramBackendUrl()) loginWithTelegramMiniApp(false);
      else startTelegramOidcLogin();
    });
    $('rulesQuickApplyRoleBtn')?.addEventListener('click', () => {
      if (!state.token || !state.user) { openModal('authModal'); return; }
      autofillTelegramContactFields();
      $('roleRequestForm')?.classList.remove('hidden');
      $('roleReqMsg')?.classList.add('hidden');
      syncRoleApplyCardVisibility(state.myRoleRequestsCache);
      $('roleApplyCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    // Role Application Form
    $('reqRoleTelegram')?.addEventListener('input', () => {
      if ($('reqRoleTelegram')) delete $('reqRoleTelegram').dataset.autofilled;
    });
    $('toggleRoleReqFormBtn')?.addEventListener('click', () => {
      autofillTelegramContactFields();
      $('roleRequestForm')?.classList.toggle('hidden');
      $('roleReqMsg')?.classList.add('hidden');
      syncRoleApplyCardVisibility(state.myRoleRequestsCache);
    });
    $('cancelRoleReqBtn')?.addEventListener('click', () => $('roleRequestForm')?.classList.add('hidden'));
    $('roleRequestForm')?.addEventListener('submit', handleRoleRequestSubmit);
    $('refreshRoleReqsBtn')?.addEventListener('click', loadPendingRoleRequests);
    $('migrateLegacyReqsBtn')?.addEventListener('click', (e) => runLegacyRequestsMigration(e.currentTarget));
    $('migrateLegacySrcReqsBtn')?.addEventListener('click', (e) => runLegacyRequestsMigration(e.currentTarget));

    // External Source Application Form
    $('openSourceRequestBtn')?.addEventListener('click', () => {
      if (!state.token || !state.user) { openModal('authModal'); return; }
      autofillTelegramContactFields();
      syncSourceRequestBtnVisibility();
      $('sourceRequestCard')?.classList.toggle('hidden');
    });
    $('closeSourceReqCardBtn')?.addEventListener('click', () => $('sourceRequestCard')?.classList.add('hidden'));
    $('cancelSourceReqBtn')?.addEventListener('click', () => $('sourceRequestCard')?.classList.add('hidden'));
    $('sourceRequestForm')?.addEventListener('submit', handleSourceRequestSubmit);
    $('refreshSourceReqsBtn')?.addEventListener('click', loadPendingSourceRequests);

    // 5-Tab Management Hub Controls
    $('rolesTabAssign')?.addEventListener('click', () => switchManageTab('assign'));
    $('rolesTabBuilder')?.addEventListener('click', () => switchManageTab('builder'));
    $('rolesTabCategories')?.addEventListener('click', () => switchManageTab('categories'));
    $('rolesTabSources')?.addEventListener('click', () => switchManageTab('sources'));
    $('rolesTabForum')?.addEventListener('click', () => switchManageTab('forum'));
    $('rolesTabUsers')?.addEventListener('click', () => { switchManageTab('users'); loadAdminUsersPanel(); });
    $('rolesTabAudit')?.addEventListener('click', () => { switchManageTab('audit'); loadAdminAuditLog(); });
    $('rolesTabSettings')?.addEventListener('click', () => switchManageTab('settings'));
    $('refreshAuditBtn')?.addEventListener('click', loadAdminAuditLog);
    $('auditSearchInput')?.addEventListener('input', renderAdminAuditLog);
    $('auditActionFilter')?.addEventListener('change', renderAdminAuditLog);

    $('bulkCheckRunBtn')?.addEventListener('click', runBulkCheck);
    $('bulkCheckClearBtn')?.addEventListener('click', () => {
      if ($('bulkCheckInput')) $('bulkCheckInput').value = '';
      state.bulkCheckRows = [];
      $('bulkCheckSummaryWrap')?.classList.add('hidden');
      $('bulkCheckCsvBtn')?.classList.add('hidden');
      $('bulkCheckCopyBadBtn')?.classList.add('hidden');
    });
    $('bulkCheckCsvBtn')?.addEventListener('click', () => {
      const rows = state.bulkCheckRows || [];
      if (!rows.length) return;
      const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const csv = '\uFEFF' + ['Запрос,ID,Статус,Детали', ...rows.map((r) => [r.query, r.id, r.label.replace(/[\u{1F300}-\u{1FAFF}✓]/gu, '').trim(), r.details].map(esc).join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'donmatteo-bulk-check.csv'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('CSV-отчёт скачан');
    });
    $('bulkCheckCopyBadBtn')?.addEventListener('click', async () => {
      const badIds = Array.from(new Set((state.bulkCheckRows || []).filter((r) => ['tier1', 'tier2', 'tier3'].includes(r.bucket) && r.id).map((r) => r.id)));
      if (!badIds.length) { showToast('Активных ЧС ID в списке нет'); return; }
      if (await copyTextReliable(badIds.join('\n'))) showToast(`Скопировано ЧС ID: ${badIds.length}`);
    });

    ['setQuorumMode', 'setDynWindowDays', 'setDynBasis', 'setDynBanPct', 'setDynMinBan', 'setDynMaxBan', 'setDynAppealPct', 'setDynMinAppeal', 'setDynMaxAppeal', 'setBanQuorum', 'setAppealQuorum'].forEach((id) => {
      $(id)?.addEventListener('input', updateDynamicQuorumPreview);
      $(id)?.addEventListener('change', updateDynamicQuorumPreview);
    });

    $('addWebhookBtn')?.addEventListener('click', async () => {
      const name = ($('newWhName')?.value || '').trim();
      const url = ($('newWhUrl')?.value || '').trim();
      const secret = ($('newWhSecret')?.value || '').trim();
      const events = Array.from(document.querySelectorAll('.new-wh-ev:checked')).map((c) => c.value);
      if (!/^https?:\/\//i.test(url)) { showToast('Укажите корректный URL webhook (http:// или https://)'); return; }
      const cur = Array.isArray(state.config?.webhooks) ? state.config.webhooks : [];
      const next = [...cur, { name: name || 'Webhook', url, secret, events: events.length ? events : ['*'], enabled: true }];
      try {
        await saveConfigChange({ webhooks: next, commitMsg: `chore(webhooks): add ${name || url}` });
        if ($('newWhName')) $('newWhName').value = '';
        if ($('newWhUrl')) $('newWhUrl').value = '';
        if ($('newWhSecret')) $('newWhSecret').value = '';
        renderWebhooksManager();
        showToast('Webhook добавлен!');
      } catch (err) { showToast(`Ошибка: ${err.message}`); }
    });
    $('testWebhookBtn')?.addEventListener('click', async () => {
      const base = getApiBaseAuto();
      if (!state.vpsMode && !base) { showToast('Для теста нужен подключённый VPS или Telegram Auth сервер'); return; }
      const url = ($('newWhUrl')?.value || '').trim() || (state.config?.webhooks?.[0]?.url || '');
      const secret = ($('newWhSecret')?.value || '').trim() || (state.config?.webhooks?.[0]?.secret || '');
      if (!/^https?:\/\//i.test(url)) { showToast('Введите URL webhook для теста или добавьте его в список'); return; }
      try {
        const res = await fetch(`${base}/api/admin/webhooks/test`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${state.token}` },
          body: JSON.stringify({ url, secret }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
        showToast(`Тест отправлен (HTTP ${data.status || 200})`);
      } catch (err) { showToast(`Ошибка теста: ${err.message}`); }
    });
    $('inspectSrcUrlBtn')?.addEventListener('click', async () => {
      const urlVal = $('reqSrcUrl')?.value.trim() || '';
      const box = $('reqSrcAuditBox');
      if (!box) return;
      if (!/^https?:\/\//i.test(urlVal)) { box.classList.remove('hidden'); box.innerHTML = '<span style="color:#fca5a5;">Укажите корректный URL файла (https://...).</span>'; return; }
      box.classList.remove('hidden'); box.innerHTML = '<span class="muted">Проверка файла...</span>';
      try {
        const rep = await inspectSubmittedSourceUrl(urlVal);
        box.innerHTML = renderSourceAuditHtml(rep);
      } catch (err) { box.innerHTML = `<span style="color:#fca5a5;">Не удалось проверить файл: ${escapeHtml(err.message)}</span>`; }
    });
    $('reqSrcTrustTier')?.addEventListener('change', (e) => {
      const isVer = e.target.value === 'verified';
      const txt = $('reqSrcRulesAgreeText');
      if (txt) txt.innerHTML = isVer
        ? 'Подтверждаю, что в моей базе указаны <strong>причина бана</strong> и <strong>ссылка на доказательство</strong> для каждой записи (Tier 2)'
        : 'Понимаю, что база будет подключена как <strong>Tier 3 («без строгих пруфов»)</strong> в фид <code>blacklist-max.txt</code> с отдельной маркировкой';
    });
    $('refreshUsersBtn')?.addEventListener('click', loadAdminUsersPanel);
    $('usersSearchInput')?.addEventListener('input', renderAdminUsersList);
    $('usersRegFilter')?.addEventListener('change', renderAdminUsersList);
    $('usersStatusFilter')?.addEventListener('change', renderAdminUsersList);
    $('usersSortSelect')?.addEventListener('change', renderAdminUsersList);

    document.querySelectorAll('.preset-dot').forEach((dot) => dot.addEventListener('click', () => { $('newRoleColor').value = dot.getAttribute('data-color'); }));
    $('cancelEditRoleBtn')?.addEventListener('click', resetRoleBuilderForm);
    $('cancelEditCatBtn')?.addEventListener('click', resetCategoryForm);
    $('cancelEditSourceBtn')?.addEventListener('click', resetSourceForm);

    $('catSlugInput')?.addEventListener('input', (e) => {
      const clean = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
      $('catFolderPreview').textContent = `evidence/${clean || '<папка>'}/`;
    });

    $('checkGhUserBtn')?.addEventListener('click', async () => {
      const raw = $('roleUsernameInput').value.replace(/^@+/, '').trim();
      const preview = $('roleUserPreview');
      if (!raw) return;
      const tgM = raw.match(/^(?:tg:)?(\d{5,15})$/i);
      if (tgM) {
        const tid = tgM[1];
        const linkedGh = getLinkedGithubForTelegramId(tid);
        preview.classList.remove('hidden');
        preview.innerHTML = `<img class="member-ava" src="${linkedGh ? `https://github.com/${encodeURIComponent(linkedGh)}.png?size=64` : 'assets/dm-blacklist-128.png'}" alt="" /><div><strong>tg:${escapeHtml(tid)}</strong> <span class="badge badge-blue">Telegram</span><div class="muted" style="font-size:12px;">${linkedGh ? `Объединён с GitHub: @${escapeHtml(linkedGh)}` : 'Назначение роли напрямую по Telegram ID'}</div></div>`;
        return;
      }
      try {
        const u = await ghApi(`/users/${encodeURIComponent(raw)}`);
        const days = Math.floor((Date.now() - Date.parse(u.created_at)) / 86400000);
        const linkedTg = getLinkedTelegramForGithub(u.login);
        preview.classList.remove('hidden');
        preview.innerHTML = `<img class="member-ava" src="${escapeHtml(u.avatar_url)}" alt="" /><div><strong>@${escapeHtml(u.login)}</strong><div class="muted" style="font-size:12px;">Создан: ${formatDate(u.created_at)} (${days} дн.)${linkedTg?.telegramId ? ` · Telegram ID: ${escapeHtml(linkedTg.telegramId)}` : ''}</div></div>`;
      } catch (err) { preview.classList.remove('hidden'); preview.innerHTML = `<span style="color:#fca5a5;">Не найден: ${escapeHtml(err.message)}</span>`; }
    });

    $('grantRoleForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.token || !(state.canManageRoles || state.assignableRoles.length)) { showToast('Недостаточно прав'); return; }
      const rawLogin = $('roleUsernameInput').value.replace(/^@+/, '').trim();
      const roleId = $('roleLevelSelect').value;
      if (!rawLogin || !roleId) return;
      if (!state.canManageRoles && !state.assignableRoles.includes(roleId)) { showToast('У вашей роли нет права выдавать эту роль'); return; }
      const btn = $('grantRoleBtn'); btn.disabled = true; btn.textContent = 'Сохранение...';
      try {
        let canonical = '';
        const tgM = rawLogin.match(/^(?:tg:)?(\d{5,15})$/i);
        if (tgM) {
          canonical = `tg:${tgM[1]}`;
        } else {
          const ghUser = await ghApi(`/users/${encodeURIComponent(rawLogin)}`);
          canonical = ghUser.login;
        }
        const nextAssignments = { ...state.roles.assignments };
        for (const k of Object.keys(nextAssignments)) {
          const kl = k.toLowerCase();
          if (kl === canonical.toLowerCase() || (tgM && kl === tgM[1])) delete nextAssignments[k];
        }
        nextAssignments[canonical] = roleId;
        await saveRolesChange({ op: 'assign', targetLogin: canonical, roleId, nextRolesObj: { ...state.roles, assignments: nextAssignments }, commitMsg: `chore(roles): assign ${roleId} to ${canonical} by @${state.user.login}` });
        $('roleUsernameInput').value = ''; $('roleUserPreview').classList.add('hidden');
        showToast(`Роль выдана пользователю ${canonical.startsWith('tg:') ? canonical : '@' + canonical}!`);
      } catch (err) { showToast(`Ошибка: ${err.message}`); }
      finally { btn.disabled = false; btn.textContent = 'Выдать роль'; }
    });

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
      const canManageCategories = canManageRoles || $('newRoleCanManageCategories').checked;
      const canApproveRoleRequests = canManageRoles || $('newRoleCanApproveRoleReqs').checked;
      const canApproveSourceRequests = canManageRoles || $('newRoleCanApproveSourceReqs').checked;
      const canDirectUnban = canManageRoles || $('newRoleCanDirectUnban').checked;
      const canBulkUnban = canManageRoles || $('newRoleCanBulkUnban').checked;
      const canEditVerdictComment = canManageRoles || $('newRoleCanEditVerdict').checked;
      const canManageSources = canManageRoles || $('newRoleCanManageSources').checked;
      const canManageSettings = canManageRoles || $('newRoleCanManageSettings').checked;
      const canManageUsers = canManageRoles || Boolean($('newRoleCanManageUsers')?.checked);
      const canBanUsers = canManageRoles || Boolean($('newRoleCanBanUsers')?.checked);
      const canModerateForum = canManageRoles || Boolean($('newRoleCanModerateForum')?.checked);
      const canPinTopics = canManageRoles || Boolean($('newRoleCanPinTopics')?.checked);
      const canManageForumCategories = canManageRoles || Boolean($('newRoleCanManageForumCategories')?.checked);
      const canAccessPrivateForum = canManageRoles || Boolean($('newRoleCanAccessPrivateForum')?.checked);
      const assignableRoles = Array.from(document.querySelectorAll('.assignable-role-cb:checked')).map((el) => el.value);
      if (!name) return;

      const btn = $('saveRoleDefBtn'); btn.disabled = true; btn.textContent = 'Сохранение...';
      try {
        const nextDefs = state.roles.roleDefinitions.map((d) => ({ ...d }));
        const permFields = { name, icon, voteWeight, color, canDecideBans, canManageRoles, canManageCategories, canManageSources, canManageSettings, canApproveRoleRequests, canApproveSourceRequests, canDirectUnban, canBulkUnban, canEditVerdictComment, canManageUsers, canBanUsers, canModerateForum, canPinTopics, canManageForumCategories, canAccessPrivateForum, assignableRoles };
        if (editId) {
          const idx = nextDefs.findIndex((d) => d.id === editId);
          if (idx >= 0) nextDefs[idx] = { ...nextDefs[idx], ...permFields };
        } else {
          const slugBase = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `role-${Date.now().toString(36)}`;
          const newId = nextDefs.some((d) => d.id === slugBase) ? `${slugBase}-${Date.now().toString(36).slice(-3)}` : slugBase;
          nextDefs.push({ id: newId, ...permFields, system: false });
        }
        await saveRolesChange({ op: 'replace_full', nextRolesObj: { ...state.roles, roleDefinitions: nextDefs }, commitMsg: `chore(roles): ${editId ? 'update' : 'create'} role "${name}" by @${state.user.login}` });
        resetRoleBuilderForm();
        showToast(`Роль «${name}» (+${voteWeight}) сохранена!`);
      } catch (err) { showToast(`Ошибка: ${err.message}`); }
      finally { btn.disabled = false; btn.textContent = '+ Сохранить роль'; }
    });

    $('categoryForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.token || !state.canManageCategories) return;
      const editId = $('editCatId').value.trim();
      const rawSlug = ($('catSlugInput').value || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
      const icon = ($('catIconInput').value.trim() || '📁').slice(0, 4);
      const label = $('catLabelInput').value.trim();
      if (!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(rawSlug) || !label) return;
      const btn = $('saveCatBtn'); btn.disabled = true; btn.textContent = 'Сохранение...';
      try {
        const nextCats = (state.config?.categories || []).map((c) => ({ ...c }));
        if (editId) { const i = nextCats.findIndex((c) => c.id === editId); if (i >= 0) nextCats[i] = { id: editId, icon, label }; }
        else { if (nextCats.some((c) => c.id === rawSlug)) throw new Error('Такая папка уже существует'); nextCats.push({ id: rawSlug, icon, label }); }
        await saveConfigChange({ categories: nextCats, ensureFolderSlug: editId ? null : rawSlug, commitMsg: `chore(categories): ${editId ? 'update' : 'add'} ${rawSlug} by @${state.user.login}` });
        resetCategoryForm();
        showToast(editId ? `Категория «${label}» обновлена!` : `Категория и папка evidence/${rawSlug}/ созданы!`);
      } catch (err) { showToast(`Ошибка: ${err.message}`); }
      finally { btn.disabled = false; btn.textContent = '+ Добавить категорию'; }
    });

    // External Blacklist Sources Form & Manual Sync Trigger
    $('externalSourceForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.token || !state.canManageSources) return;
      const editId = $('editSourceId').value.trim();
      const name = $('srcNameInput').value.trim();
      const rawId = ($('srcIdInput').value || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
      const url = $('srcUrlInput').value.trim();
      const repoUrl = $('srcRepoUrlInput').value.trim();
      const author = ($('srcAuthorInput')?.value || '').trim().replace(/^@+/, '');
      const contact = ($('srcAuthorContactInput')?.value || '').trim();
      const trustTier = ($('srcTrustTierSelect')?.value === 'verified') ? 'verified' : 'unverified';
      if (!name || !/^[a-z0-9][a-z0-9_-]{1,31}$/.test(rawId) || !/^https?:\/\//i.test(url)) {
        showToast('Проверьте название, латинский ID и URL источника');
        return;
      }
      const btn = $('saveSourceBtn'); btn.disabled = true; btn.textContent = 'Сохранение...';
      try {
        const cur = Array.isArray(state.config?.externalSources)
          ? state.config.externalSources.map((s) => ({ ...s }))
          : [{ id: 'bedolaga', name: 'BEDOLAGA-DEV/VPN-BLACKLIST', url: UPSTREAM_RAW_URL, repoUrl: 'https://github.com/BEDOLAGA-DEV/VPN-BLACKLIST', trustTier: 'unverified', enabled: true, system: true }];
        if (editId) {
          const i = cur.findIndex((s) => s.id === editId);
          if (i >= 0) cur[i] = { ...cur[i], name, url, repoUrl, author, contact, trustTier };
        } else {
          if (cur.some((s) => s.id === rawId)) throw new Error(`Источник с ID "${rawId}" уже существует`);
          cur.push({ id: rawId, name, url, repoUrl, author, contact, trustTier, format: 'auto', enabled: true, system: false });
        }
        await saveConfigChange({ externalSources: cur, commitMsg: `chore(sources): ${editId ? 'update' : 'add'} ${rawId} by @${state.user.login}` });
        resetSourceForm();
        showToast(`Источник «${name}» сохранён! GitHub Actions объединит списки через ~30 сек.`);
      } catch (err) { showToast(`Ошибка: ${err.message}`); }
      finally { btn.disabled = false; btn.textContent = '+ Добавить источник'; }
    });

    $('triggerSyncSourcesBtn')?.addEventListener('click', async (e) => {
      const targetEditId = ($('editSourceId')?.value || '').trim();
      await triggerExternalSourcesSync(targetEditId, e.currentTarget);
    });
    $('syncAllExternalDirBtn')?.addEventListener('click', async (e) => {
      await triggerExternalSourcesSync('', e.currentTarget);
    });

    // Admin Telegram OIDC Live Preview, Health Check & Copy Buttons
    $('setTelegramAuthUrl')?.addEventListener('input', refreshTelegramAuthSettingsPreview);
    $('checkTgAuthBtn')?.addEventListener('click', checkTelegramAuthBackendHealth);
    $('copyBfOriginBtn')?.addEventListener('click', async () => {
      const val = $('bfOriginPreview')?.textContent?.trim();
      if (val && await copyTextReliable(val)) showToast('Allowed Origin скопирован');
    });
    $('copyBfCallbackBtn')?.addEventListener('click', async () => {
      const val = $('bfCallbackPreview')?.textContent?.trim();
      if (!val || !/^https?:\/\//i.test(val)) { showToast('Сначала укажите URL сервера авторизации'); return; }
      if (await copyTextReliable(val)) showToast('Redirect URI (Callback) скопирован');
    });

    // Forum Governance Settings + Telegram Bot URL + Mandatory Role Notifications Matrix
    $('forumSettingsForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.token || !state.canManageSettings) return;
      const btn = $('saveSettingsBtn'); btn.disabled = true; btn.textContent = 'Сохранение...';
      try {
        const notificationBotUrl = ($('setNotifBotUrl')?.value || '').trim();
        const githubClientId = ($('setGithubClientId')?.value || '').trim();
        const oauthWorkerUrl = ($('setOauthWorkerUrl')?.value || '').trim();
        const telegramAuthUrl = ($('setTelegramAuthUrl')?.value || '').trim().replace(/\/+$/, '');
        try { if (telegramAuthUrl) localStorage.setItem(TG_AUTH_URL_STORAGE_KEY, telegramAuthUrl); } catch {}
        const telegramBotUsername = ($('setTelegramBotUsername')?.value || '').trim().replace(/^@+/, '');
        const telegramMiniAppEnabled = $('setTelegramMiniAppEnabled') ? $('setTelegramMiniAppEnabled').checked : true;
        const mandatoryNotifications = {};
        document.querySelectorAll('.mand-matrix-cb:checked').forEach((cb) => {
          const rId = cb.getAttribute('data-role-id');
          if (!mandatoryNotifications[rId]) mandatoryNotifications[rId] = [];
          mandatoryNotifications[rId].push(cb.value);
        });
        const governance = {
          ...(state.config?.governance || {}),
          minAccountAgeDays: Math.max(0, parseInt($('setMinAgeDays').value, 10) || 0),
          memberVoteWeight: Math.max(0, parseInt($('setMemberWeight').value, 10) || 0),
          banQuorumScore: Math.max(1, parseInt($('setBanQuorum').value, 10) || 6),
          banMinApprovalRatio: Math.min(1, Math.max(0.5, (parseInt($('setBanRatio').value, 10) || 75) / 100)),
          banVotingWindowHours: Math.max(1, parseInt($('setBanHours').value, 10) || 24),
          appealQuorumScore: Math.max(1, parseInt($('setAppealQuorum').value, 10) || 8),
          appealMinApprovalRatio: Math.min(1, Math.max(0.5, (parseInt($('setAppealRatio').value, 10) || 75) / 100)),
          appealVotingWindowHours: Math.max(1, parseInt($('setAppealHours').value, 10) || 48),
          appealCooldownDays: Math.max(0, parseInt($('setAppealCooldown')?.value, 10) || 14),
          quorumMode: $('setQuorumMode')?.value === 'fixed' ? 'fixed' : 'dynamic',
          dynamicQuorum: {
            windowDays: Math.max(1, Math.min(90, parseInt($('setDynWindowDays')?.value, 10) || 7)),
            basis: ['active_users', 'active_weight', 'online_plus_active'].includes($('setDynBasis')?.value) ? $('setDynBasis').value : 'active_users',
            banPercent: Math.max(5, Math.min(200, parseInt($('setDynBanPct')?.value, 10) || 35)),
            appealPercent: Math.max(5, Math.min(200, parseInt($('setDynAppealPct')?.value, 10) || 45)),
            minBanQuorum: Math.max(1, parseInt($('setDynMinBan')?.value, 10) || 3),
            maxBanQuorum: Math.max(1, parseInt($('setDynMaxBan')?.value, 10) || 25),
            minAppealQuorum: Math.max(1, parseInt($('setDynMinAppeal')?.value, 10) || 4),
            maxAppealQuorum: Math.max(1, parseInt($('setDynMaxAppeal')?.value, 10) || 35),
          },
          autoPermanentOnRecidivism: Boolean($('setAutoPermRecidivism')?.checked),
          autoTier3OnPartialQuorum: Boolean($('setAutoTier3Partial')?.checked),
          partialQuorumMinScore: Math.max(1, Math.min(100, parseInt($('setPartialMinScore')?.value, 10) || 2)),
          partialQuorumMinRatio: Math.min(1, Math.max(0.5, (parseInt($('setPartialMinRatio')?.value, 10) || 70) / 100)),
          revoteEnabled: Boolean($('setRevoteEnabled')?.checked),
          revoteDelayHours: Math.max(1, Math.min(720, parseInt($('setRevoteDelayHours')?.value, 10) || 72)),
          maxRevoteRounds: Math.max(0, Math.min(10, parseInt($('setMaxRevoteRounds')?.value, 10) ?? 2)),
          revoteOnNewEvidence: Boolean($('setRevoteOnNewEvidence')?.checked),
          tier3TtlDays: Math.max(0, Math.min(3650, Number.isNaN(parseInt($('setTier3TtlDays')?.value, 10)) ? 90 : parseInt($('setTier3TtlDays')?.value, 10))),
        };
        const botLookupEnabled = Boolean($('setBotLookupEnabled')?.checked);
        const serviceName = ($('setServiceName')?.value || '').trim() || undefined;
        const shortName = ($('setShortName')?.value || '').trim() || undefined;
        const pagesUrl = ($('setPagesUrl')?.value || '').trim() || undefined;
        await saveConfigChange({
          governance,
          botLookupEnabled,
          notificationBotUrl,
          githubClientId,
          oauthWorkerUrl,
          telegramAuthUrl,
          telegramBotUsername,
          telegramMiniAppEnabled,
          mandatoryNotifications,
          serviceName,
          shortName,
          pagesUrl,
          commitMsg: `chore(settings): update governance, bot URL & mandatory notifications by @${state.user.login}`,
        });
        showToast('Настройки, ссылка на бота и обязательные уведомления сохранены!');
      } catch (err) { showToast(`Ошибка: ${err.message}`); }
      finally { btn.disabled = false; btn.textContent = 'Сохранить все настройки'; }
    });
  }

  (async function boot() {
    restoreSidebarPref();
    await detectVpsRuntime();
    initTelegramMiniAppEnvironment();
    bindEvents();
    try { window.postMessage({ source: 'dm-portal', type: 'REQUEST_EXT_AUTH' }, window.location.origin); } catch {}
    let initialToken = captureOAuthHashToken();
    await loadAllData();
    initTelegramMiniAppEnvironment();
    mountTelegramLoginWidgets();
    if (state.vpsMode) connectVpsRealtimeStream();
    if (!state.vpsMode) {
      state.portalAlertsTimer = setInterval(() => {
        const isMiniAppTick = document.body.classList.contains('tg-miniapp') || Boolean(window.Telegram?.WebApp?.initData);
        if ((isMiniAppTick || document.visibilityState === 'visible') && state.token && state.user) {
          refreshPortalPriorityAlerts();
        }
      }, 40000);
    }
    const savedTgJwt = localStorage.getItem(TG_SESSION_KEY) || '';
    const hasFreshOAuthHash = /(?:^|[&#])oauth_token=/.test(`${window.location.hash || ''}&${window.location.search || ''}`);
    if (!initialToken) initialToken = state.token || localStorage.getItem(TOKEN_KEY);
    if (savedTgJwt && !hasFreshOAuthHash) {
      $('authGate')?.classList.add('hidden');
      closeModal('authModal');
      const ok = await hydrateTelegramSession(localStorage.getItem(TG_SESSION_KEY));
      if (!ok && state.tgInitData) {
        await loginWithTelegramMiniApp(true);
      }
      if (!state.user && !state.token) await hydrateAuth(null);
    } else if (initialToken) {
      $('authGate')?.classList.add('hidden');
      closeModal('authModal');
      await hydrateAuth(initialToken);
    } else if ((state.tgInitData || state.tgWebAppUser) && getTelegramBackendUrl()) {
      $('authGate')?.classList.add('hidden');
      closeModal('authModal');
      let ok = await loginWithTelegramMiniApp(true);
      if (!ok) {
        await new Promise((r) => setTimeout(r, 400));
        initTelegramMiniAppEnvironment();
        ok = await loginWithTelegramMiniApp(true);
      }
      if (!ok && !state.token) await hydrateAuth(null);
    } else if (localStorage.getItem(TG_SESSION_KEY) && getTelegramBackendUrl()) {
      const ok = await hydrateTelegramSession(localStorage.getItem(TG_SESSION_KEY));
      if (!ok && !state.token) await hydrateAuth(null);
    } else if (!state.token) {
      await hydrateAuth(null);
      for (const delay of [500, 1800]) {
        setTimeout(() => {
          if (!state.user && sessionStorage.getItem('dm_manual_logout_v53') !== '1') {
            try { window.postMessage({ source: 'dm-portal', type: 'REQUEST_EXT_AUTH' }, window.location.origin); } catch {}
          }
        }, delay);
      }
    }
    syncAuthGateAndGuards();
    renderAuthUi();
    // Expose context bridge for site/forum.js & start Smart Live Engine (v7.0.0)
    window.DM_FORUM_CTX = {
      getToken: () => state.token || '',
      getUserLogin: () => state.user?.linkedGithub || state.user?.login || '',
      isVps: () => Boolean(state.vpsMode),
      getTelegramBackendUrl,
      getConfig: () => state.config,
      getRoleDefById,
      renderRoleBadgeHtml,
      canModerateForum: () => Boolean(state.canModerateForum || state.canManageRoles),
      canPinTopics: () => Boolean(state.canPinTopics || state.canModerateForum || state.canManageRoles),
      isAdmin: () => Boolean(state.canManageRoles),
      saveConfigChange,
      navigateTo,
      openAuthModal: () => openModal('authModal'),
      openLightbox,
      showToast,
      formatDate,
    };
    window.DM_LIVE?.start(() => ({
      apiBase: state.vpsMode ? '' : getTelegramBackendUrl(),
      token: state.token || '',
      isVps: Boolean(state.vpsMode),
      intervalMs: Number(state.config?.forumConfig?.livePulseIntervalMs || 3000),
    }));
    window.addEventListener('dm:live:inbox', () => { if (state.token && state.user) refreshPortalPriorityAlerts(); });
    window.addEventListener('dm:live:read_sync', () => { if (state.token && state.user) refreshPortalPriorityAlerts(); });
    window.DM_FORUM?.loadCategories?.();
    await handleRoute();
    syncAuthGateAndGuards();
    sendPresenceHeartbeat();
    refreshAudienceSummary();
    setInterval(sendPresenceHeartbeat, 60_000);
    setInterval(refreshAudienceSummary, 60_000);
  })();
})();
