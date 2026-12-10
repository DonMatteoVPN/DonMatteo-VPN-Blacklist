/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Multi-Page Portal Engine v2.0.0
 *  Routes: #/registry | #/case/<id> | #/bedolaga | #/bedolaga/<id>
 *          #/report | #/appeal | #/integrate | #/governance
 * ============================================================================
 */
(function initDonMatteoBlacklistPortal() {
  'use strict';

  const FALLBACK_REPO = 'DonMatteoVPN/DonMatteo-VPN-Blacklist';
  const TOKEN_KEY = 'dm_vpn_blacklist_gh_token_v2';
  const BEDOLAGA_PAGE_SIZE = 24;

  const STATUS_META = {
    BANNED: { label: 'В чёрном списке', badge: 'dm-badge-red', icon: '🔴' },
    PENDING: { label: 'Идёт голосование', badge: 'dm-badge-amber', icon: '🟡' },
    APPEALED: { label: 'На апелляции', badge: 'dm-badge-purple', icon: '🟣' },
    UNBANNED: { label: 'Разбанен (апелляция)', badge: 'dm-badge-green', icon: '🟢' },
    REJECTED: { label: 'Заявка отклонена', badge: 'dm-badge-gray', icon: '⚪' },
    BEDOLAGA: { label: 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST', badge: 'dm-badge-blue', icon: '📦' },
  };

  const EVENT_LABELS = {
    REPORT_OPENED: 'Подана заявка на блокировку',
    APPEAL_OPENED: 'Подана апелляция',
    AUTO_BANNED: 'Автоматический бан по кворуму сообщества',
    AUTO_REJECTED: 'Заявка отклонена автоматически',
    AUTO_UNBANNED: 'Разбанен по кворуму апелляции',
    AUTO_APPEAL_DENIED: 'Апелляция отклонена автоматически',
    ADMIN_BANNED: 'Заблокирован главным управляющим',
    ADMIN_REJECTED: 'Заявка отклонена главным управляющим',
    ADMIN_UNBANNED: 'Разбанен главным управляющим',
    ADMIN_APPEAL_DENIED: 'Апелляция отклонена управляющим',
  };

  const state = {
    config: null,
    roles: { owner: 'DonMatteoVPN', admins: ['DonMatteoVPN'], trusted: ['DonMatteoVPN'] },
    index: { stats: {}, cases: [] },
    bedolaga: { ids: [], count: 0, syncedAt: null, addedSinceLastSync: [], removedSinceLastSync: [] },
    repoFull: FALLBACK_REPO,
    canPushDirectly: false,
    filter: 'ALL',
    searchQuery: '',
    bedolagaQuery: '',
    bedolagaPage: 1,
    token: null,
    user: null,
    userAgeDays: 0,
    userRole: 'guest',
    userRoleLabel: '',
    attachedFiles: [],
  };

  const $ = (id) => document.getElementById(id);

  function showToast(msg, durationMs = 3600) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.remove('dm-hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => t.classList.add('dm-hidden'), durationMs);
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
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 Б';
    if (bytes < 1024) return `${bytes} Б`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
  }

  function getCategoryLabel(catId) {
    const cats = state.config?.categories || [];
    const found = cats.find((c) => c.id === catId);
    return found ? found.label : catId || 'Другое';
  }

  function sanitizeUsername(raw) {
    return String(raw || '').replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 64);
  }

  function buildFolderPath(category, tgId, username) {
    const cleanId = String(tgId || '').replace(/\D/g, '') || '000000000';
    const cleanUser = sanitizeUsername(username);
    const folder = cleanUser ? `${cleanId}_${cleanUser}` : cleanId;
    return `evidence/${category || 'other'}/${folder}`;
  }

  function resolveProofDisplayUrl(rawItem) {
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

  async function fetchJsonSafe(localPath, rawFallbackPath) {
    const bust = `t=${Date.now()}`;
    try {
      const res = await fetch(`${localPath}?${bust}`, { cache: 'no-store' });
      if (res.ok) return await res.json();
    } catch {}
    try {
      const res2 = await fetch(
        `https://raw.githubusercontent.com/${state.repoFull}/main/${rawFallbackPath}?${bust}`,
        { cache: 'no-store' }
      );
      if (res2.ok) return await res2.json();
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
    if (!res.ok) {
      throw new Error(json?.message || `GitHub API HTTP ${res.status}`);
    }
    return json;
  }

  function encodeUtf8Base64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }

  function decodeUtf8Base64(b64) {
    const clean = String(b64 || '').replace(/\s+/g, '');
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  // ---------------------------------------------------------------------------
  // Multi-Page Router (#/registry, #/case/<id>, #/bedolaga, #/report, etc.)
  // ---------------------------------------------------------------------------
  function navigateTo(hashPath) {
    window.location.hash = hashPath;
  }

  function showOnlyPage(pageId, navKey) {
    document.querySelectorAll('.dm-page').forEach((sec) => sec.classList.add('dm-hidden'));
    $(pageId)?.classList.remove('dm-hidden');

    document.querySelectorAll('[data-route]').forEach((link) => {
      link.classList.toggle('dm-nav-active', link.getAttribute('data-route') === navKey);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleRoute() {
    const rawHash = (window.location.hash || '').replace(/^#/, '');

    // Legacy compatibility: #case/123 -> #/case/123
    const normalized = rawHash.startsWith('/') ? rawHash : `/${rawHash}`;
    const [pathPart, queryPart] = normalized.split('?');
    const qs = new URLSearchParams(queryPart || '');

    const caseMatch = pathPart.match(/^\/case\/(\d{5,15})$/);
    if (caseMatch) {
      showOnlyPage('page-case', 'registry');
      await renderCaseDossierPage(caseMatch[1], false);
      return;
    }

    const bedItemMatch = pathPart.match(/^\/bedolaga\/(\d{5,15})$/);
    if (bedItemMatch) {
      showOnlyPage('page-case', 'bedolaga');
      await renderCaseDossierPage(bedItemMatch[1], true);
      return;
    }

    if (pathPart === '/bedolaga') {
      showOnlyPage('page-bedolaga', 'bedolaga');
      renderBedolagaSection();
      return;
    }

    if (pathPart === '/report' || pathPart === '/appeal') {
      showOnlyPage('page-report', 'report');
      setupReportPage(
        pathPart === '/appeal' ? 'appeal' : 'report',
        qs.get('id') || '',
        qs.get('user') || ''
      );
      return;
    }

    if (pathPart === '/integrate') {
      showOnlyPage('page-integrate', 'integrate');
      return;
    }

    if (pathPart === '/governance') {
      showOnlyPage('page-governance', 'governance');
      renderGovernanceLists();
      return;
    }

    showOnlyPage('page-registry', 'registry');
  }

  // ---------------------------------------------------------------------------
  // GitHub Auth & Permissions Detection
  // ---------------------------------------------------------------------------
  function captureOAuthHashToken() {
    const hash = window.location.hash || '';
    const m = hash.match(/oauth_token=([^&]+)/);
    if (m) {
      const token = decodeURIComponent(m[1]);
      localStorage.setItem(TOKEN_KEY, token);
      history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/registry`);
      return token;
    }
    return localStorage.getItem(TOKEN_KEY);
  }

  function computeUserRole(login, ageDays) {
    const lower = String(login || '').toLowerCase();
    const owner = String(state.roles.owner || 'DonMatteoVPN').toLowerCase();
    const admins = (state.roles.admins || []).map((x) => x.toLowerCase());
    const trusted = (state.roles.trusted || []).map((x) => x.toLowerCase());
    const minAge = state.config?.governance?.minAccountAgeDays ?? 30;

    if (lower === owner || admins.includes(lower)) {
      return { key: 'admin', label: 'Главный управляющий · Вето', weight: 3 };
    }
    if (trusted.includes(lower)) {
      return { key: 'trusted', label: 'Верифицированный админ (×3)', weight: 3 };
    }
    if (ageDays >= minAge) {
      return { key: 'member', label: 'Участник сообщества (×1)', weight: 1 };
    }
    return { key: 'newbie', label: `Новичок (<${minAge} дн. · голос 0)`, weight: 0 };
  }

  async function hydrateAuth(token) {
    state.token = token || null;
    state.canPushDirectly = false;
    if (!state.token) {
      state.user = null;
      state.userRole = 'guest';
      renderAuthUi();
      return;
    }
    try {
      const u = await ghApi('/user');
      state.user = u;
      const createdMs = Date.parse(u.created_at || '');
      state.userAgeDays = Number.isFinite(createdMs)
        ? Math.floor((Date.now() - createdMs) / 86400000)
        : 0;
      const roleInfo = computeUserRole(u.login, state.userAgeDays);
      state.userRole = roleInfo.key;
      state.userRoleLabel = roleInfo.label;

      try {
        const repoInfo = await ghApi(`/repos/${state.repoFull}`);
        state.canPushDirectly = Boolean(repoInfo?.permissions?.push || repoInfo?.permissions?.admin);
      } catch {
        state.canPushDirectly = state.userRole === 'admin';
      }

      renderAuthUi();
      renderGovernanceLists();
    } catch {
      localStorage.removeItem(TOKEN_KEY);
      state.token = null;
      state.user = null;
      state.userRole = 'guest';
      renderAuthUi();
    }
  }

  function renderAuthUi() {
    const loginBtn = $('authLoginBtn');
    const chip = $('userChip');
    if (state.user) {
      loginBtn.classList.add('dm-hidden');
      chip.classList.remove('dm-hidden');
      $('userAvatar').src = state.user.avatar_url;
      $('userLogin').textContent = `@${state.user.login}`;
      $('userRoleBadge').textContent = state.userRoleLabel || '';
    } else {
      loginBtn.classList.remove('dm-hidden');
      chip.classList.add('dm-hidden');
    }

    const workerUrl = (state.config?.oauthWorkerUrl || '').trim();
    if (workerUrl) {
      $('oauthMissingHint')?.classList.add('dm-hidden');
    } else {
      $('oauthMissingHint')?.classList.remove('dm-hidden');
    }

    if (state.userRole === 'admin') {
      $('adminRoleManager')?.classList.remove('dm-hidden');
    } else {
      $('adminRoleManager')?.classList.add('dm-hidden');
    }
  }

  // ---------------------------------------------------------------------------
  // Load & Render Data
  // ---------------------------------------------------------------------------
  async function loadAllData() {
    const [cfg, roles, idx, bed] = await Promise.all([
      fetchJsonSafe('data/config.json', 'data/config.json'),
      fetchJsonSafe('data/roles.json', 'data/roles.json'),
      fetchJsonSafe('data/index.json', 'data/index.json'),
      fetchJsonSafe('feeds/bedolaga-upstream.json', 'feeds/bedolaga-upstream.json'),
    ]);

    if (cfg) {
      state.config = cfg;
      if (cfg.repoOwner && cfg.repoName) {
        state.repoFull = `${cfg.repoOwner}/${cfg.repoName}`;
      }
    }
    if (roles) state.roles = roles;
    if (idx) state.index = idx;
    if (bed) state.bedolaga = bed;

    if (state.user) {
      const roleInfo = computeUserRole(state.user.login, state.userAgeDays);
      state.userRole = roleInfo.key;
      state.userRoleLabel = roleInfo.label;
      renderAuthUi();
    }

    renderStats();
    renderCases();
    renderBedolagaSection();
    renderGovernanceLists();
  }

  function renderStats() {
    const s = state.index.stats || {};
    $('statBanned').textContent = s.banned ?? 0;
    $('statPending').textContent = s.pending ?? 0;
    $('statAppealed').textContent = s.appealed ?? 0;
    $('statArchive').textContent = (s.unbanned ?? 0) + (s.rejected ?? 0);
    $('statBedolaga').textContent = state.bedolaga.count ?? s.bedolagaCount ?? 0;

    if (state.bedolaga.syncedAt) {
      $('statBedolagaSync').textContent = `Обновлено: ${formatDate(state.bedolaga.syncedAt)}`;
      $('bedolagaUpdatedLabel').textContent = `Последняя проверка: ${formatDate(state.bedolaga.syncedAt)} · Всего ID: ${state.bedolaga.count}`;
    } else {
      $('bedolagaUpdatedLabel').textContent = 'Запустится автоматически после первого запуска GitHub Actions';
    }
  }

  function renderCases() {
    const grid = $('casesGrid');
    const q = state.searchQuery.trim().toLowerCase().replace(/^@/, '');

    let list = Array.isArray(state.index.cases) ? state.index.cases.slice() : [];
    if (state.filter !== 'ALL') {
      list = list.filter((c) => c.status === state.filter);
    }
    if (q) {
      list = list.filter((c) => {
        const hay = [
          c.telegramId,
          ...(c.usernames || []),
          c.category,
          getCategoryLabel(c.category),
          c.summary,
        ].join(' ').toLowerCase();
        return hay.includes(q);
      });
    }

    if (!list.length) {
      grid.innerHTML = `
        <div class="dm-empty">
          <p style="margin-bottom:12px;">В этом разделе пока нет кейсов DonMatteo Eco System.</p>
          <a href="#/report" class="dm-btn dm-btn-primary dm-btn-sm">+ Подать первую заявку с доказательствами</a>
        </div>
      `;
      return;
    }

    const banQuorum = state.config?.governance?.banQuorumScore ?? 6;
    const appealQuorum = state.config?.governance?.appealQuorumScore ?? 8;

    grid.innerHTML = list
      .map((c) => {
        const meta = STATUS_META[c.status] || STATUS_META.PENDING;
        const quorum = c.status === 'APPEALED' ? appealQuorum : banQuorum;
        const scoreFor = c.votes?.scoreFor || 0;
        const scoreAgainst = c.votes?.scoreAgainst || 0;
        const pct = Math.min(100, Math.round((scoreFor / Math.max(1, quorum)) * 100));
        const userStr = (c.usernames || []).length
          ? c.usernames.map((u) => `@${u}`).join(', ')
          : 'username не указан';

        return `
          <article class="dm-case-card" data-open-case="${escapeHtml(c.telegramId)}">
            <div class="dm-case-top">
              <div>
                <span class="dm-case-id">ID: ${escapeHtml(c.telegramId)}</span>
                <span class="dm-case-user">${escapeHtml(userStr)}</span>
              </div>
              <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
                <span class="dm-badge ${meta.badge}">${meta.icon} ${meta.label}</span>
                ${c.inBedolagaUpstream ? '<span class="dm-badge dm-badge-blue">📦 Также в BEDOLAGA-DEV</span>' : ''}
              </div>
            </div>
            <p class="dm-case-summary">${escapeHtml(c.summary || 'Откройте карточку для просмотра доказательств.')}</p>
            ${
              c.status === 'PENDING' || c.status === 'APPEALED'
                ? `<div>
                    <div style="display:flex;justify-content:space-between;font-size:11px;color:#b8b0d8;margin-bottom:4px;">
                      <span>ЗА: <strong>${scoreFor}</strong> / ${quorum}</span>
                      <span>ПРОТИВ: <strong>${scoreAgainst}</strong></span>
                    </div>
                    <div class="dm-progress-bar"><div class="dm-progress-fill" style="width:${pct}%"></div></div>
                  </div>`
                : ''
            }
            <div class="dm-case-meta">
              <span>📎 Файлов: ${c.evidenceCount || 0} · 🕒 Событий: ${c.timelineCount || 0}</span>
              <span>Открыть карточку →</span>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-open-case]').forEach((el) => {
      el.addEventListener('click', () => navigateTo(`/case/${el.getAttribute('data-open-case')}`));
    });
  }

  // ---------------------------------------------------------------------------
  // Dedicated Page: BEDOLAGA-DEV/VPN-BLACKLIST (#/bedolaga)
  // ---------------------------------------------------------------------------
  function renderBedolagaSection() {
    const grid = $('bedolagaGrid');
    const pager = $('bedolagaPager');
    const q = state.bedolagaQuery.trim();
    const allIds = Array.isArray(state.bedolaga.ids) ? state.bedolaga.ids : [];
    const filtered = q ? allIds.filter((id) => String(id).includes(q)) : allIds;

    if (!filtered.length) {
      grid.innerHTML = allIds.length
        ? '<div class="dm-empty">По вашему запросу в базе BEDOLAGA-DEV/VPN-BLACKLIST ничего не найдено.</div>'
        : '<div class="dm-empty">Снимок BEDOLAGA-DEV/VPN-BLACKLIST загрузится автоматически после запуска workflow «Sync BEDOLAGA-DEV/VPN-BLACKLIST» в GitHub Actions.</div>';
      pager.classList.add('dm-hidden');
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
        return `
          <div class="dm-bedolaga-card" data-open-bed="${escapeHtml(id)}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <span class="dm-bedolaga-id">ID: ${escapeHtml(id)}</span>
              ${unbanned
                ? '<span class="dm-badge dm-badge-green">🟢 Разбанен у нас</span>'
                : '<span class="dm-badge dm-badge-blue">📦 BEDOLAGA-DEV</span>'}
            </div>
            <div style="font-size:12px;color:#a69ec9;">
              Бан из <strong>BEDOLAGA-DEV/VPN-BLACKLIST</strong>
              ${linked ? ` · Досье (${escapeHtml(linked.status)})` : ''}
            </div>
            <div class="dm-bedolaga-actions">
              <span style="font-size:12px;color:#7dd3fc;font-weight:700;">Открыть карточку →</span>
            </div>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-open-bed]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-open-bed');
        const hasCase = (state.index.cases || []).some((c) => String(c.telegramId) === String(id));
        navigateTo(hasCase ? `/case/${id}` : `/bedolaga/${id}`);
      });
    });

    if (totalPages > 1) {
      pager.classList.remove('dm-hidden');
      pager.innerHTML = `
        <button class="dm-btn dm-btn-ghost dm-btn-sm" id="bedPrevBtn" ${state.bedolagaPage <= 1 ? 'disabled' : ''} type="button">← Назад</button>
        <span class="dm-muted">Страница ${state.bedolagaPage} из ${totalPages} (всего ${filtered.length})</span>
        <button class="dm-btn dm-btn-ghost dm-btn-sm" id="bedNextBtn" ${state.bedolagaPage >= totalPages ? 'disabled' : ''} type="button">Вперёд →</button>
      `;
      $('bedPrevBtn')?.addEventListener('click', () => {
        state.bedolagaPage -= 1;
        renderBedolagaSection();
      });
      $('bedNextBtn')?.addEventListener('click', () => {
        state.bedolagaPage += 1;
        renderBedolagaSection();
      });
    } else {
      pager.classList.add('dm-hidden');
    }
  }

  // ---------------------------------------------------------------------------
  // Full User Case Dossier Page (#/case/<id> & #/bedolaga/<id>)
  // ---------------------------------------------------------------------------
  async function renderCaseDossierPage(tgId, isBedolagaOnly) {
    const container = $('casePageContainer');
    $('caseBreadcrumbTrail').textContent = isBedolagaOnly
      ? `База BEDOLAGA-DEV / Telegram ID ${tgId}`
      : `Реестр / Досье Telegram ID ${tgId}`;

    container.innerHTML = '<div class="dm-empty">Загрузка карточки пользователя и доказательств...</div>';

    const fullCase = await fetchJsonSafe(`data/cases/${tgId}.json`, `data/cases/${tgId}.json`);
    const inBedolaga = (state.bedolaga.ids || []).includes(String(tgId));

    // If it's a pure BEDOLAGA-DEV entry without local case yet -> render rich dedicated BEDOLAGA dossier page!
    if (!fullCase) {
      if (!inBedolaga) {
        container.innerHTML = `
          <div class="dm-empty">
            <p style="margin-bottom:12px;">Карточка для Telegram ID <strong>${escapeHtml(tgId)}</strong> не найдена.</p>
            <a href="#/report?id=${escapeHtml(tgId)}" class="dm-btn dm-btn-primary dm-btn-sm">+ Создать заявку с доказательствами</a>
          </div>
        `;
        return;
      }

      container.innerHTML = `
        <div class="dm-case-hero-card">
          <div class="dm-case-hero-top">
            <div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
                <span class="dm-badge dm-badge-blue">📦 Бан из BEDOLAGA-DEV/VPN-BLACKLIST</span>
              </div>
              <h1 class="dm-case-hero-id">Telegram ID: ${escapeHtml(tgId)}</h1>
              <p class="dm-muted" style="margin-top:4px;">Запись автоматически синхронизирована из внешнего репозитория <strong>BEDOLAGA-DEV/VPN-BLACKLIST</strong>.</p>
            </div>
            <div class="dm-section-actions">
              <a href="#/report?id=${escapeHtml(tgId)}" class="dm-btn dm-btn-primary">+ Добавить доказательства в папку</a>
              <a href="#/appeal?id=${escapeHtml(tgId)}" class="dm-btn dm-btn-purple">🟣 Подать апелляцию</a>
            </div>
          </div>
          <div class="dm-notice">
            Этот ID включён в объединённый список <code>feeds/blacklist-merged.txt</code> с пометкой источника <strong>BEDOLAGA-DEV/VPN-BLACKLIST</strong>.
            Если у вас есть скриншоты или логи по этому пользователю — прикрепите их, и в репозитории создастся персональная папка с доказательствами.
          </div>
        </div>
      `;
      return;
    }

    const meta = STATUS_META[fullCase.status] || STATUS_META.PENDING;
    const isVoting = Boolean(fullCase.activeIssue && (fullCase.status === 'PENDING' || fullCase.status === 'APPEALED'));
    const isAppeal = fullCase.status === 'APPEALED';
    const quorum = isAppeal
      ? (state.config?.governance?.appealQuorumScore ?? 8)
      : (state.config?.governance?.banQuorumScore ?? 6);

    const scoreFor = fullCase.votes?.scoreFor || 0;
    const scoreAgainst = fullCase.votes?.scoreAgainst || 0;
    const pct = Math.min(100, Math.round((scoreFor / Math.max(1, quorum)) * 100));
    const folderRel = fullCase.evidenceFolder || buildFolderPath(fullCase.category, fullCase.telegramId, (fullCase.usernames || [])[0] || '');
    const githubFolderUrl = `https://github.com/${state.repoFull}/tree/main/${folderRel}`;

    const proofs = fullCase.evidence || [];
    const evidenceCardsHtml = proofs.map((rawItem, idx) => {
      const url = resolveProofDisplayUrl(rawItem);
      const fileName = rawItem.split('/').pop() || `Файл #${idx + 1}`;
      if (isImageProof(url)) {
        return `
          <div class="dm-ev-card">
            <img class="dm-ev-img" src="${escapeHtml(url)}" alt="${escapeHtml(fileName)}" data-lightbox-url="${escapeHtml(url)}" data-lightbox-name="${escapeHtml(fileName)}" loading="lazy" />
            <div class="dm-ev-caption">
              <span title="${escapeHtml(fileName)}">${escapeHtml(fileName)}</span>
              <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">↗</a>
            </div>
          </div>
        `;
      }
      return `<a class="dm-ev-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">📄 ${escapeHtml(fileName)} ↗</a>`;
    }).join('');

    const timelineHtml = (fullCase.timeline || []).slice().reverse().map((ev) => `
      <div class="dm-tl-item">
        <div class="dm-tl-head">
          <strong>${escapeHtml(EVENT_LABELS[ev.type] || ev.type)}</strong>
          <span class="dm-tl-time">${formatDate(ev.at)} · @${escapeHtml(ev.actor || 'system')}</span>
          ${ev.issueUrl ? `<a href="${escapeHtml(ev.issueUrl)}" target="_blank" rel="noopener noreferrer" style="color:#7dd3fc;font-size:11.5px;">Issue #${ev.issueNumber} ↗</a>` : ''}
        </div>
        ${ev.note ? `<div class="dm-muted" style="font-size:12.5px;">${escapeHtml(ev.note)}</div>` : ''}
      </div>
    `).join('');

    const votersHtml = (fullCase.votes?.voters || []).length
      ? (fullCase.votes.voters || []).map((v) => `
          <span class="dm-badge ${v.vote === 'for' ? 'dm-badge-green' : 'dm-badge-red'}" style="margin:2px;">
            ${v.vote === 'for' ? '👍' : '👎'} @${escapeHtml(v.login)} (${v.weight > 0 ? `+${v.weight}` : '0'})
          </span>
        `).join('')
      : '<span class="dm-muted">Голосов пока нет — вы можете стать первым.</span>';

    container.innerHTML = `
      <div class="dm-case-hero-card">
        <div class="dm-case-hero-top">
          <div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
              <span class="dm-badge ${meta.badge}">${meta.icon} ${meta.label}</span>
              <span class="dm-badge dm-badge-orange">${escapeHtml(getCategoryLabel(fullCase.category))}</span>
              ${fullCase.inBedolagaUpstream || inBedolaga ? '<span class="dm-badge dm-badge-blue">📦 Также бан из BEDOLAGA-DEV/VPN-BLACKLIST</span>' : ''}
            </div>
            <h1 class="dm-case-hero-id">Telegram ID: ${escapeHtml(fullCase.telegramId)}</h1>
            <div style="font-size:14px;color:#7dd3fc;margin-top:4px;">
              Username: ${(fullCase.usernames || []).length ? fullCase.usernames.map((u) => `@${escapeHtml(u)}`).join(', ') : 'не указан'}
            </div>
          </div>

          <div class="dm-section-actions">
            <a href="${escapeHtml(githubFolderUrl)}" target="_blank" rel="noopener noreferrer" class="dm-btn dm-btn-ghost dm-btn-sm">
              📁 Папка в GitHub ↗
            </a>
            <a href="#/report?id=${escapeHtml(fullCase.telegramId)}&user=${escapeHtml((fullCase.usernames || [])[0] || '')}" class="dm-btn dm-btn-ghost dm-btn-sm">
              + Добавить пруфы
            </a>
            ${fullCase.status === 'BANNED'
              ? `<a href="#/appeal?id=${escapeHtml(fullCase.telegramId)}&user=${escapeHtml((fullCase.usernames || [])[0] || '')}" class="dm-btn dm-btn-purple dm-btn-sm">🟣 Подать апелляцию</a>`
              : ''}
          </div>
        </div>

        <p style="font-size:14.5px;color:#e6e0fa;margin-bottom:10px;">${escapeHtml(fullCase.summary || '—')}</p>
        <div class="dm-folder-preview">
          <span>Каталог доказательств в репозитории:</span>
          <code>${escapeHtml(folderRel)}/</code>
        </div>
      </div>

      <div class="dm-case-two-col">
        <div>
          <div class="dm-detail-box">
            <h4>Галерея доказательств из папки пользователя (${proofs.length})</h4>
            ${evidenceCardsHtml ? `<div class="dm-evidence-grid">${evidenceCardsHtml}</div>` : '<span class="dm-muted">Файлы доказательств ещё не загружены.</span>'}
          </div>

          <div class="dm-detail-box">
            <h4>Неизменяемая хронология событий (${(fullCase.timeline || []).length})</h4>
            <div class="dm-timeline">${timelineHtml || '<span class="dm-muted">Нет событий.</span>'}</div>
          </div>
        </div>

        <div>
          ${isVoting ? `
          <div class="dm-detail-box">
            <h4>${isAppeal ? 'Голосование по апелляции' : 'Голосование за блокировку'}</h4>
            <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:6px;flex-wrap:wrap;gap:6px;">
              <span>ЗА: <strong>${scoreFor}</strong> из ${quorum} баллов</span>
              <span>ПРОТИВ: <strong>${scoreAgainst}</strong></span>
              <span>До: ${formatDate(fullCase.activeIssue.expiresAt)}</span>
            </div>
            <div class="dm-progress-bar" style="height:8px;"><div class="dm-progress-fill" style="width:${pct}%"></div></div>
            <div class="dm-vote-actions">
              <button class="dm-btn dm-btn-success dm-btn-sm" id="voteForBtn" type="button">
                👍 ${isAppeal ? 'Разбанить (+1)' : 'Поддержать бан (+1)'}
              </button>
              <button class="dm-btn dm-btn-danger dm-btn-sm" id="voteAgainstBtn" type="button">
                👎 ${isAppeal ? 'Оставить бан (-1)' : 'Отклонить жалобу (-1)'}
              </button>
              <a class="dm-btn dm-btn-ghost dm-btn-sm" href="${escapeHtml(fullCase.activeIssue.url)}" target="_blank" rel="noopener noreferrer">
                Issue #${fullCase.activeIssue.number} ↗
              </a>
            </div>
            <div style="margin-top:12px;">${votersHtml}</div>
          </div>
          ` : `
          <div class="dm-detail-box">
            <h4>Статус голосования</h4>
            <p class="dm-muted">Активного голосования по этому кейсу сейчас нет. Итоговый статус зафиксирован в реестре.</p>
          </div>
          `}

          ${isVoting && state.userRole === 'admin' ? `
          <div class="dm-detail-box dm-admin-box">
            <h4>⚡ Панель главного управляющего (@${escapeHtml(state.user.login)})</h4>
            <input id="adminReasonInput" type="text" placeholder="Комментарий к решению (запишется в историю)..." style="width:100%;padding:9px 11px;border-radius:9px;border:1px solid rgba(255,255,255,0.16);background:#090716;color:#fff;font-size:12.5px;" />
            <div class="dm-admin-row">
              ${isAppeal
                ? `<button class="dm-btn dm-btn-success dm-btn-sm" data-admin-cmd="/unban" type="button">✅ Одобрить апелляцию (Разбан)</button>
                   <button class="dm-btn dm-btn-danger dm-btn-sm" data-admin-cmd="/deny" type="button">🔴 Отклонить апелляцию</button>`
                : `<button class="dm-btn dm-btn-danger dm-btn-sm" data-admin-cmd="/ban" type="button">🔨 Забанить мгновенно</button>
                   <button class="dm-btn dm-btn-ghost dm-btn-sm" data-admin-cmd="/reject" type="button">⚪ Отклонить заявку</button>`
              }
            </div>
          </div>
          ` : ''}
        </div>
      </div>
    `;

    // Bind lightbox on proof images
    container.querySelectorAll('[data-lightbox-url]').forEach((img) => {
      img.addEventListener('click', () => {
        const u = img.getAttribute('data-lightbox-url');
        const n = img.getAttribute('data-lightbox-name');
        $('lightboxImg').src = u;
        $('lightboxCaption').textContent = n;
        $('lightboxOrigLink').href = u;
        openModal('lightboxModal');
      });
    });

    if (isVoting) {
      const issueNum = fullCase.activeIssue.number;
      $('voteForBtn')?.addEventListener('click', () => castVote(issueNum, '+1'));
      $('voteAgainstBtn')?.addEventListener('click', () => castVote(issueNum, '-1'));
      container.querySelectorAll('[data-admin-cmd]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const cmd = btn.getAttribute('data-admin-cmd');
          const note = $('adminReasonInput')?.value.trim() || '';
          sendAdminDecision(issueNum, cmd, note);
        });
      });
    }
  }

  async function castVote(issueNumber, reactionContent) {
    if (!state.token) {
      openModal('authModal');
      showToast('Войдите через GitHub, чтобы проголосовать');
      return;
    }
    try {
      await ghApi(`/repos/${state.repoFull}/issues/${issueNumber}/reactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: reactionContent }),
      });
      showToast('Голос принят! GitHub Actions пересчитает кворум автоматически.');
    } catch (err) {
      showToast(`Ошибка голосования: ${err.message}`);
    }
  }

  async function sendAdminDecision(issueNumber, command, note) {
    if (!state.token) {
      openModal('authModal');
      return;
    }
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
  // Report / Appeal Page + Direct File Upload into Repository Folders
  // ---------------------------------------------------------------------------
  function updateTargetFolderPreview() {
    const type = $('formType').value;
    const cat = type === 'appeal' ? 'appeals' : $('formCategory').value;
    const tgId = $('formTgId').value.replace(/\D/g, '') || '<TelegramID>';
    const user = sanitizeUsername($('formUsername').value);
    const folder = user ? `${tgId}_${user}` : tgId;
    $('targetFolderPreview').textContent = `evidence/${cat}/${folder}/`;
  }

  function setupReportPage(mode, prefillId = '', prefillUser = '') {
    const isAppeal = mode === 'appeal';
    $('formType').value = isAppeal ? 'appeal' : 'report';
    $('modeReportBtn').classList.toggle('dm-mode-active', !isAppeal);
    $('modeAppealBtn').classList.toggle('dm-mode-active', isAppeal);
    $('submitPageTitle').textContent = isAppeal
      ? 'Подать апелляцию на разбан'
      : 'Подать заявку на блокировку';
    $('reasonLabel').textContent = isAppeal
      ? 'Объяснение и контрдоказательства *'
      : 'Подробное описание нарушения *';
    $('categoryFieldWrap').classList.toggle('dm-hidden', isAppeal);

    if (prefillId) $('formTgId').value = prefillId;
    if (prefillUser) $('formUsername').value = `@${prefillUser.replace(/^@+/, '')}`;
    $('submitNotice').classList.add('dm-hidden');
    updateTargetFolderPreview();
  }

  function addFilesToQueue(fileList) {
    for (const file of Array.from(fileList || [])) {
      if (file.size > 10 * 1024 * 1024) {
        showToast(`Файл ${file.name} больше 10 МБ и пропущен`);
        continue;
      }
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
    if (!state.attachedFiles.length) {
      list.innerHTML = '';
      return;
    }
    list.innerHTML = state.attachedFiles
      .map((item) => `
        <div class="dm-attached-item">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            ${item.previewUrl ? `<img class="dm-attached-thumb" src="${item.previewUrl}" alt="" />` : '<span>📄</span>'}
            <div style="min-width:0;">
              <div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(item.file.name)}</div>
              <div class="dm-muted" style="font-size:11px;">${formatBytes(item.file.size)}</div>
            </div>
          </div>
          <button class="dm-icon-btn" data-remove-file="${item.id}" type="button" title="Убрать">✕</button>
        </div>
      `)
      .join('');

    list.querySelectorAll('[data-remove-file]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-remove-file');
        state.attachedFiles = state.attachedFiles.filter((f) => f.id !== id);
        renderAttachedFiles();
      });
    });
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  /**
   * Uploads attached proof files directly into GitHub repository folder:
   * evidence/<category>/<tgId>_<username>/<file>
   * 1) Direct GitHub Contents API if user has push permissions (Admin/Collaborator)
   * 2) Cloudflare Worker /upload-evidence if configured
   * 3) Automatic user GitHub Fork + judge.mjs auto-mirroring into main repo (zero 3rd party!)
   */
  async function uploadFilesDirectlyToGitHub(category, tgId, username) {
    if (!state.attachedFiles.length) return { urls: [], repoPaths: [] };
    if (!state.token) {
      throw new Error('Для загрузки файлов в репозиторий войдите через GitHub.');
    }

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

      // Method 1: Direct commit to main repo if user has write access
      if (state.canPushDirectly) {
        await ghApi(`/repos/${state.repoFull}/contents/${targetPath}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: `evidence(${category}): upload ${safeName} for ${tgId}`,
            content: base64,
            branch: 'main',
          }),
        });
        uploadedUrls.push(`https://raw.githubusercontent.com/${state.repoFull}/main/${targetPath}`);
        repoPaths.push(targetPath);
        continue;
      }

      // Method 2: Via OAuth Worker direct repo commit
      if (workerUrl) {
        try {
          const wRes = await fetch(`${workerUrl}/upload-evidence`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${state.token}`,
            },
            body: JSON.stringify({
              telegramId: tgId,
              username,
              category,
              fileName: safeName,
              contentBase64: base64,
            }),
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

      // Method 3: Pure GitHub Fork staging -> judge.mjs automatically mirrors into main repo!
      const fork = await ghApi(`/repos/${state.repoFull}/forks`, { method: 'POST' });
      const forkFull = fork.full_name;
      const defaultBranch = fork.default_branch || 'main';

      // Wait briefly if fork was just created
      for (let attempt = 0; attempt < 4; attempt += 1) {
        try {
          await ghApi(`/repos/${forkFull}/contents/${targetPath}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: `evidence(${category}): stage ${safeName} for ${tgId}`,
              content: base64,
              branch: defaultBranch,
            }),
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

  async function handleFormSubmit(ev) {
    ev.preventDefault();
    const type = $('formType').value;
    const tgId = $('formTgId').value.replace(/\D/g, '');
    const username = sanitizeUsername($('formUsername').value);
    const category = type === 'appeal' ? 'appeals' : $('formCategory').value;
    const reason = $('formReason').value.trim();
    const extraLinks = $('formEvidence').value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => /^https?:\/\//i.test(l));

    const notice = $('submitNotice');
    if (!/^\d{5,15}$/.test(tgId)) {
      notice.textContent = 'Укажите корректный числовой Telegram ID (от 5 до 15 цифр).';
      notice.className = 'dm-notice dm-notice-err';
      return;
    }
    if (!state.attachedFiles.length && !extraLinks.length) {
      notice.textContent = 'Прикрепите хотя бы один файл доказательства (скриншот/лог) или укажите ссылку.';
      notice.className = 'dm-notice dm-notice-err';
      return;
    }

    const btn = $('submitFormBtn');
    btn.disabled = true;

    try {
      let uploaded = { urls: [], repoPaths: [] };
      if (state.attachedFiles.length) {
        if (!state.token) {
          openModal('authModal');
          throw new Error('Войдите через GitHub, чтобы загрузить файлы в папку репозитория.');
        }
        btn.textContent = `Загрузка файлов в репозиторий (${state.attachedFiles.length})...`;
        uploaded = await uploadFilesDirectlyToGitHub(category, tgId, username);
      }

      const allEvidence = [...uploaded.urls, ...extraLinks];
      const folderRel = buildFolderPath(category, tgId, username);

      const payload = {
        type,
        telegramId: tgId,
        username,
        category,
        evidenceFolder: folderRel,
        reason,
        evidence: allEvidence,
        repoFiles: uploaded.repoPaths,
      };

      const title = type === 'appeal'
        ? `[APPEAL] Разблокировка Telegram ID ${tgId}`
        : `[REPORT] Блокировка Telegram ID ${tgId}${username ? ` (@${username})` : ''}`;

      const issueBody = [
        `### ${type === 'appeal' ? '🟣 Апелляция на разблокировку' : '🔴 Заявка на блокировку'}`,
        '',
        `- **Telegram ID:** \`${tgId}\``,
        username ? `- **Username:** @${username}` : null,
        `- **Категория:** ${getCategoryLabel(category)}`,
        `- **Папка доказательств в репозитории:** \`${folderRel}/\``,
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
        navigateTo('/registry');
        return;
      }

      btn.textContent = 'Создание карточки в реестре...';
      const created = await ghApi(`/repos/${state.repoFull}/issues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, body: issueBody, labels: [type] }),
      });

      state.attachedFiles = [];
      renderAttachedFiles();
      $('formReason').value = '';
      $('formEvidence').value = '';

      showToast(`Заявка #${created.number} создана! Файлы сохранены в ${folderRel}/.`);
      navigateTo('/registry');
    } catch (err) {
      notice.textContent = `Ошибка: ${err.message}`;
      notice.className = 'dm-notice dm-notice-err';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Загрузить доказательства и отправить заявку';
    }
  }

  // ---------------------------------------------------------------------------
  // On-Site Role & Access Management for Chief Admin (#/governance)
  // ---------------------------------------------------------------------------
  function renderGovernanceLists() {
    const adminsWrap = $('adminsListContainer');
    const trustedWrap = $('trustedListContainer');
    if (!adminsWrap || !trustedWrap) return;

    const owner = String(state.roles.owner || 'DonMatteoVPN');
    const admins = Array.isArray(state.roles.admins) ? state.roles.admins : [owner];
    const trusted = Array.isArray(state.roles.trusted) ? state.roles.trusted : [];
    const isAdmin = state.userRole === 'admin';

    adminsWrap.innerHTML = admins
      .map((login) => {
        const isOwner = login.toLowerCase() === owner.toLowerCase();
        return `
          <div class="dm-member-row">
            <div class="dm-member-info">
              <img class="dm-member-avatar" src="https://github.com/${encodeURIComponent(login)}.png?size=64" alt="" />
              <div>
                <a href="https://github.com/${encodeURIComponent(login)}" target="_blank" rel="noopener noreferrer" style="color:#fff;font-weight:700;text-decoration:none;">@${escapeHtml(login)}</a>
                <div class="dm-muted" style="font-size:11px;">${isOwner ? 'Владелец экосистемы' : 'Главный управляющий'}</div>
              </div>
            </div>
            ${isAdmin && !isOwner
              ? `<div style="display:flex;gap:6px;">
                   <button class="dm-btn dm-btn-ghost dm-btn-sm" data-role-action="demote" data-target-user="${escapeHtml(login)}" type="button">Понизить до ×3</button>
                   <button class="dm-btn dm-btn-danger dm-btn-sm" data-role-action="remove-admin" data-target-user="${escapeHtml(login)}" type="button">Снять</button>
                 </div>`
              : '<span class="dm-badge dm-badge-red">Вето</span>'}
          </div>
        `;
      })
      .join('');

    trustedWrap.innerHTML = trusted.length
      ? trusted
          .map((login) => {
            const alsoAdmin = admins.some((a) => a.toLowerCase() === login.toLowerCase());
            return `
              <div class="dm-member-row">
                <div class="dm-member-info">
                  <img class="dm-member-avatar" src="https://github.com/${encodeURIComponent(login)}.png?size=64" alt="" />
                  <div>
                    <a href="https://github.com/${encodeURIComponent(login)}" target="_blank" rel="noopener noreferrer" style="color:#fff;font-weight:700;text-decoration:none;">@${escapeHtml(login)}</a>
                    <div class="dm-muted" style="font-size:11px;">Верифицированный админ VPN (голос ×3)</div>
                  </div>
                </div>
                ${isAdmin && !alsoAdmin
                  ? `<div style="display:flex;gap:6px;">
                       <button class="dm-btn dm-btn-purple dm-btn-sm" data-role-action="promote" data-target-user="${escapeHtml(login)}" type="button">↑ Управляющий</button>
                       <button class="dm-btn dm-btn-danger dm-btn-sm" data-role-action="remove-trusted" data-target-user="${escapeHtml(login)}" type="button">Снять</button>
                     </div>`
                  : '<span class="dm-badge dm-badge-purple">×3 балла</span>'}
              </div>
            `;
          })
          .join('')
      : '<div class="dm-muted">Пока нет назначенных верифицированных админов.</div>';

    document.querySelectorAll('[data-role-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-role-action');
        const target = btn.getAttribute('data-target-user');
        updateRoleOnGitHub(action, target);
      });
    });
  }

  async function updateRoleOnGitHub(action, rawUsername) {
    if (!state.token || state.userRole !== 'admin') {
      showToast('Только главный управляющий может изменять права');
      return;
    }

    const cleanLogin = String(rawUsername || '').replace(/^@+/, '').trim();
    if (!cleanLogin) return;

    try {
      // Verify GitHub account exists and get canonical login casing
      const ghUser = await ghApi(`/users/${encodeURIComponent(cleanLogin)}`);
      const canonical = ghUser.login;
      const lower = canonical.toLowerCase();

      // Read latest data/roles.json with SHA for atomic commit
      const fileData = await ghApi(`/repos/${state.repoFull}/contents/data/roles.json`);
      const currentRoles = JSON.parse(decodeUtf8Base64(fileData.content));
      const ownerLower = String(currentRoles.owner || 'DonMatteoVPN').toLowerCase();

      const adminsSet = new Map((currentRoles.admins || []).map((u) => [u.toLowerCase(), u]));
      const trustedSet = new Map((currentRoles.trusted || []).map((u) => [u.toLowerCase(), u]));

      if (action === 'grant-trusted') {
        trustedSet.set(lower, canonical);
      } else if (action === 'grant-admin' || action === 'promote') {
        adminsSet.set(lower, canonical);
        trustedSet.set(lower, canonical);
      } else if (action === 'demote') {
        if (lower === ownerLower) {
          showToast('Нельзя понизить владельца экосистемы');
          return;
        }
        adminsSet.delete(lower);
        trustedSet.set(lower, canonical);
      } else if (action === 'remove-admin') {
        if (lower === ownerLower) {
          showToast('Нельзя удалить владельца экосистемы');
          return;
        }
        adminsSet.delete(lower);
      } else if (action === 'remove-trusted') {
        if (lower === ownerLower) {
          showToast('Нельзя удалить владельца экосистемы');
          return;
        }
        trustedSet.delete(lower);
      }

      const nextRoles = {
        owner: currentRoles.owner || 'DonMatteoVPN',
        admins: Array.from(adminsSet.values()),
        trusted: Array.from(trustedSet.values()),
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
      renderGovernanceLists();
      showToast(`Права для @${canonical} обновлены в репозитории! Портал пересоберётся через ~20 секунд.`);
    } catch (err) {
      showToast(`Ошибка изменения роли: ${err.message}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Quick Check Box & Modals
  // ---------------------------------------------------------------------------
  function runQuickCheck() {
    const raw = $('quickCheckInput').value.trim().replace(/^@/, '');
    const out = $('quickCheckResult');
    if (!raw) {
      out.classList.add('dm-hidden');
      return;
    }

    const lower = raw.toLowerCase();
    const found = (state.index.cases || []).find(
      (c) =>
        String(c.telegramId) === raw ||
        (c.usernames || []).some((u) => u.toLowerCase() === lower)
    );
    const inBedolaga = (state.bedolaga.ids || []).includes(raw);

    out.classList.remove('dm-hidden');
    if (found) {
      const meta = STATUS_META[found.status] || STATUS_META.PENDING;
      out.innerHTML = `
        <div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
            <span class="dm-badge ${meta.badge}">${meta.icon} ${meta.label}</span>
            ${inBedolaga ? '<span class="dm-badge dm-badge-blue">📦 Также бан из BEDOLAGA-DEV/VPN-BLACKLIST</span>' : ''}
          </div>
          <div style="font-weight:800;">Telegram ID: ${escapeHtml(found.telegramId)}</div>
          <div class="dm-muted" style="font-size:12.5px;">${escapeHtml(found.summary || getCategoryLabel(found.category))}</div>
        </div>
        <a href="#/case/${escapeHtml(found.telegramId)}" class="dm-btn dm-btn-primary dm-btn-sm">Открыть страницу досье →</a>
      `;
    } else if (inBedolaga) {
      out.innerHTML = `
        <div>
          <span class="dm-badge dm-badge-blue" style="margin-bottom:6px;">📦 Бан из BEDOLAGA-DEV/VPN-BLACKLIST</span>
          <div style="font-weight:800;">Telegram ID: ${escapeHtml(raw)}</div>
          <div class="dm-muted" style="font-size:12.5px;">Присутствует в синхронизированной базе BEDOLAGA-DEV/VPN-BLACKLIST.</div>
        </div>
        <a href="#/bedolaga/${escapeHtml(raw)}" class="dm-btn dm-btn-primary dm-btn-sm">Открыть карточку →</a>
      `;
    } else {
      const isDigits = /^\d{5,15}$/.test(raw);
      const param = isDigits ? `id=${encodeURIComponent(raw)}` : `user=${encodeURIComponent(raw)}`;
      out.innerHTML = `
        <div>
          <span class="dm-badge dm-badge-green" style="margin-bottom:6px;">✅ Чисто</span>
          <div style="font-weight:800;">Запрос «${escapeHtml(raw)}» не найден в чёрном списке</div>
          <div class="dm-muted" style="font-size:12.5px;">Совпадений нет ни в DonMatteo Eco System, ни в BEDOLAGA-DEV/VPN-BLACKLIST.</div>
        </div>
        <a href="#/report?${param}" class="dm-btn dm-btn-ghost dm-btn-sm">+ Подать жалобу</a>
      `;
    }
  }

  function openModal(id) { $(id)?.classList.remove('dm-hidden'); }
  function closeModal(id) { $(id)?.classList.add('dm-hidden'); }

  function bindEvents() {
    window.addEventListener('hashchange', handleRoute);

    document.querySelectorAll('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', () => closeModal(el.getAttribute('data-close-modal')));
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') ['lightboxModal', 'authModal'].forEach(closeModal);
    });

    $('authLoginBtn').addEventListener('click', () => openModal('authModal'));
    $('authLogoutBtn').addEventListener('click', () => {
      localStorage.removeItem(TOKEN_KEY);
      hydrateAuth(null);
      showToast('Вы вышли из аккаунта GitHub');
    });

    $('oauthStartBtn').addEventListener('click', () => {
      const worker = (state.config?.oauthWorkerUrl || '').replace(/\/$/, '');
      if (!worker) {
        $('oauthMissingHint').classList.remove('dm-hidden');
        showToast('Укажите URL Cloudflare Worker в data/config.json или войдите по PAT');
        return;
      }
      window.location.href = `${worker}/login`;
    });

    $('patLoginBtn').addEventListener('click', async () => {
      const pat = $('patInput').value.trim();
      const errBox = $('authError');
      if (!pat) {
        errBox.textContent = 'Введите GitHub Personal Access Token.';
        errBox.classList.remove('dm-hidden');
        return;
      }
      errBox.classList.add('dm-hidden');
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
        errBox.classList.remove('dm-hidden');
      }
    });

    // Report / Appeal Page controls
    $('modeReportBtn').addEventListener('click', () => setupReportPage('report'));
    $('modeAppealBtn').addEventListener('click', () => setupReportPage('appeal'));
    $('formTgId').addEventListener('input', updateTargetFolderPreview);
    $('formUsername').addEventListener('input', updateTargetFolderPreview);
    $('formCategory').addEventListener('change', updateTargetFolderPreview);
    $('submitForm').addEventListener('submit', handleFormSubmit);

    // Drag & drop + file picker + Ctrl+V screenshot paste
    const dropZone = $('dropZone');
    const fileInput = $('evidenceFileInput');
    $('selectFilesBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      fileInput.click();
    });
    dropZone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
      addFilesToQueue(e.target.files);
      fileInput.value = '';
    });
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('dm-dragover');
    });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dm-dragover'));
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('dm-dragover');
      addFilesToQueue(e.dataTransfer?.files);
    });
    document.addEventListener('paste', (e) => {
      if ($('page-report')?.classList.contains('dm-hidden')) return;
      const items = e.clipboardData?.items || [];
      const pasted = [];
      for (const item of items) {
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f) pasted.push(f);
        }
      }
      if (pasted.length) {
        addFilesToQueue(pasted);
        showToast(`Вставлено файлов из буфера: ${pasted.length}`);
      }
    });

    // Role Management Form (Chief Admin)
    $('checkGhUserBtn')?.addEventListener('click', async () => {
      const login = $('roleUsernameInput').value.replace(/^@+/, '').trim();
      const preview = $('roleUserPreview');
      if (!login) return;
      try {
        const u = await ghApi(`/users/${encodeURIComponent(login)}`);
        const days = Math.floor((Date.now() - Date.parse(u.created_at)) / 86400000);
        preview.classList.remove('dm-hidden');
        preview.innerHTML = `
          <img class="dm-member-avatar" src="${escapeHtml(u.avatar_url)}" alt="" />
          <div>
            <strong>@${escapeHtml(u.login)}</strong>
            <div class="dm-muted" style="font-size:12px;">Аккаунт создан: ${formatDate(u.created_at)} (${days} дн.)</div>
          </div>
        `;
      } catch (err) {
        preview.classList.remove('dm-hidden');
        preview.innerHTML = `<span style="color:#ff9eb0;">Пользователь не найден: ${escapeHtml(err.message)}</span>`;
      }
    });

    $('grantRoleForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const login = $('roleUsernameInput').value.replace(/^@+/, '').trim();
      const level = $('roleLevelSelect').value;
      if (!login) return;
      await updateRoleOnGitHub(level === 'admin' ? 'grant-admin' : 'grant-trusted', login);
      $('roleUsernameInput').value = '';
      $('roleUserPreview').classList.add('dm-hidden');
    });

    // Registry & Search Controls
    $('quickCheckBtn').addEventListener('click', runQuickCheck);
    $('quickCheckInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') runQuickCheck();
    });
    $('registrySearch').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderCases();
    });
    $('bedolagaSearch').addEventListener('input', (e) => {
      state.bedolagaQuery = e.target.value;
      state.bedolagaPage = 1;
      renderBedolagaSection();
    });
    document.querySelectorAll('.dm-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.dm-tab').forEach((t) => t.classList.remove('dm-tab-active'));
        tab.classList.add('dm-tab-active');
        state.filter = tab.getAttribute('data-filter');
        renderCases();
      });
    });
    $('refreshDataBtn').addEventListener('click', async () => {
      await loadAllData();
      showToast('Реестр обновлён');
    });
    document.querySelectorAll('.dm-copy-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = $(btn.getAttribute('data-copy-target'));
        if (!target) return;
        try {
          await navigator.clipboard.writeText(target.textContent);
          showToast('Скопировано в буфер обмена');
        } catch {
          showToast('Скопируйте текст вручную');
        }
      });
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
