/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Web Portal Application v1.0.0
 *  Live Search, Evidence Viewer, Dedicated BEDOLAGA-DEV Section, 1-Click Voting
 * ============================================================================
 */
(function initDonMatteoBlacklistPortal() {
  'use strict';

  const FALLBACK_REPO = 'DonMatteoVPN/DonMatteo-VPN-Blacklist';
  const TOKEN_KEY = 'dm_vpn_blacklist_gh_token_v1';
  const BEDOLAGA_PAGE_SIZE = 24;

  const STATUS_META = {
    BANNED: { label: 'В чёрном списке', badge: 'dm-badge-red', icon: '🔴' },
    PENDING: { label: 'Идёт голосование', badge: 'dm-badge-amber', icon: '🟡' },
    APPEALED: { label: 'На апелляции', badge: 'dm-badge-purple', icon: '🟣' },
    UNBANNED: { label: 'Разбанен (апелляция)', badge: 'dm-badge-green', icon: '🟢' },
    REJECTED: { label: 'Заявка отклонена', badge: 'dm-badge-gray', icon: '⚪' },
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
    roles: { admins: ['DonMatteoVPN'], trusted: ['DonMatteoVPN'] },
    index: { stats: {}, cases: [] },
    bedolaga: { ids: [], count: 0, syncedAt: null, addedSinceLastSync: [], removedSinceLastSync: [] },
    repoFull: FALLBACK_REPO,
    filter: 'ALL',
    searchQuery: '',
    bedolagaQuery: '',
    bedolagaPage: 1,
    token: null,
    user: null,
    userAgeDays: 0,
    userRole: 'guest',
    userRoleLabel: '',
  };

  const $ = (id) => document.getElementById(id);

  function showToast(msg, durationMs = 3400) {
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

  function getCategoryLabel(catId) {
    const cats = state.config?.categories || [];
    const found = cats.find((c) => c.id === catId);
    return found ? found.label : catId || 'Другое';
  }

  function isImageUrl(url) {
    return /\.(png|jpe?g|webp|gif|bmp)(\?.*)?$/i.test(url) ||
      /i\.ibb\.co|i\.imgur\.com|user-images\.githubusercontent\.com|github\.com\/user-attachments\/assets/i.test(url);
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

  // ---------------------------------------------------------------------------
  // GitHub Auth (Cloudflare OAuth + PAT Fallback)
  // ---------------------------------------------------------------------------
  function captureOAuthHashToken() {
    const hash = window.location.hash || '';
    const m = hash.match(/oauth_token=([^&]+)/);
    if (m) {
      const token = decodeURIComponent(m[1]);
      localStorage.setItem(TOKEN_KEY, token);
      history.replaceState(null, '', window.location.pathname + window.location.search);
      return token;
    }
    return localStorage.getItem(TOKEN_KEY);
  }

  function computeUserRole(login, ageDays) {
    const lower = String(login || '').toLowerCase();
    const admins = (state.roles.admins || []).map((x) => x.toLowerCase());
    const trusted = (state.roles.trusted || []).map((x) => x.toLowerCase());
    const minAge = state.config?.governance?.minAccountAgeDays ?? 30;

    if (admins.includes(lower)) return { key: 'admin', label: 'Главный управляющий · Вето', weight: 3 };
    if (trusted.includes(lower)) return { key: 'trusted', label: 'Верифицированный админ (×3)', weight: 3 };
    if (ageDays >= minAge) return { key: 'member', label: 'Участник сообщества (×1)', weight: 1 };
    return { key: 'newbie', label: `Новичок (<${minAge} дн. · голос 0)`, weight: 0 };
  }

  async function hydrateAuth(token) {
    state.token = token || null;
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
      renderAuthUi();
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
      $('uploadDropWrap')?.classList.remove('dm-hidden');
    } else {
      $('oauthMissingHint')?.classList.remove('dm-hidden');
      $('uploadDropWrap')?.classList.add('dm-hidden');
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
      $('bedolagaUpdatedLabel').textContent = 'Синхронизация запустится автоматически после публикации в GitHub Actions';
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
          <button class="dm-btn dm-btn-primary dm-btn-sm" id="emptyReportBtn" type="button">+ Подать первую заявку с доказательствами</button>
        </div>
      `;
      $('emptyReportBtn')?.addEventListener('click', () => openSubmitModal('report'));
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
          <article class="dm-case-card" data-case-id="${escapeHtml(c.telegramId)}">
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
            <p class="dm-case-summary">${escapeHtml(c.summary || 'Подробности и доказательства внутри кейса.')}</p>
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
              <span>📎 Пруфов: ${c.evidenceCount || 0} · 🕒 Событий: ${c.timelineCount || 0}</span>
              <span>${formatDate(c.updatedAt)}</span>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-case-id]').forEach((el) => {
      el.addEventListener('click', () => openCaseModal(el.getAttribute('data-case-id')));
    });
  }

  // ---------------------------------------------------------------------------
  // Dedicated Section: BEDOLAGA-DEV/VPN-BLACKLIST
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
        : '<div class="dm-empty">Снимок BEDOLAGA-DEV/VPN-BLACKLIST загрузится автоматически сразу после первого запуска workflow «Sync BEDOLAGA-DEV/VPN-BLACKLIST» в GitHub Actions.</div>';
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
          <div class="dm-bedolaga-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <span class="dm-bedolaga-id">ID: ${escapeHtml(id)}</span>
              ${unbanned
                ? '<span class="dm-badge dm-badge-green">🟢 Разбанен у нас</span>'
                : '<span class="dm-badge dm-badge-blue">📦 BEDOLAGA-DEV</span>'}
            </div>
            <div style="font-size:11.5px;color:#a69ec9;">
              Бан из <strong>BEDOLAGA-DEV/VPN-BLACKLIST</strong>
              ${linked ? ` · Есть досье (${escapeHtml(linked.status)})` : ''}
            </div>
            <div class="dm-bedolaga-actions">
              ${linked
                ? `<button class="dm-btn dm-btn-primary dm-btn-sm" data-open-case="${escapeHtml(id)}" type="button">Открыть досье</button>`
                : `<button class="dm-btn dm-btn-ghost dm-btn-sm" data-add-proof="${escapeHtml(id)}" type="button">+ Доказательства</button>
                   <button class="dm-btn dm-btn-purple dm-btn-sm" data-appeal-bedolaga="${escapeHtml(id)}" type="button">Апелляция</button>`
              }
            </div>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-open-case]').forEach((b) =>
      b.addEventListener('click', () => openCaseModal(b.getAttribute('data-open-case')))
    );
    grid.querySelectorAll('[data-add-proof]').forEach((b) =>
      b.addEventListener('click', () => openSubmitModal('report', b.getAttribute('data-add-proof'), ''))
    );
    grid.querySelectorAll('[data-appeal-bedolaga]').forEach((b) =>
      b.addEventListener('click', () => openSubmitModal('appeal', b.getAttribute('data-appeal-bedolaga'), ''))
    );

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
  // Instant Lookup Box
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
            ${inBedolaga ? '<span class="dm-badge dm-badge-blue">📦 Также бан с BEDOLAGA-DEV/VPN-BLACKLIST</span>' : ''}
          </div>
          <div style="font-weight:800;">Telegram ID: ${escapeHtml(found.telegramId)}</div>
          <div class="dm-muted" style="font-size:12.5px;">${escapeHtml(found.summary || getCategoryLabel(found.category))}</div>
        </div>
        <button class="dm-btn dm-btn-primary dm-btn-sm" id="quickOpenCaseBtn" type="button">Открыть досье и пруфы →</button>
      `;
      $('quickOpenCaseBtn').addEventListener('click', () => openCaseModal(found.telegramId));
    } else if (inBedolaga) {
      out.innerHTML = `
        <div>
          <span class="dm-badge dm-badge-blue" style="margin-bottom:6px;">📦 Бан из BEDOLAGA-DEV/VPN-BLACKLIST</span>
          <div style="font-weight:800;">Telegram ID: ${escapeHtml(raw)}</div>
          <div class="dm-muted" style="font-size:12.5px;">Присутствует в синхронизированной базе BEDOLAGA-DEV/VPN-BLACKLIST и объединённом фиде.</div>
        </div>
        <div style="display:flex;gap:7px;">
          <button class="dm-btn dm-btn-ghost dm-btn-sm" id="quickAddProofBtn" type="button">+ Доказательства</button>
          <button class="dm-btn dm-btn-purple dm-btn-sm" id="quickAppealBedBtn" type="button">Апелляция</button>
        </div>
      `;
      $('quickAddProofBtn').addEventListener('click', () => openSubmitModal('report', raw, ''));
      $('quickAppealBedBtn').addEventListener('click', () => openSubmitModal('appeal', raw, ''));
    } else {
      out.innerHTML = `
        <div>
          <span class="dm-badge dm-badge-green" style="margin-bottom:6px;">✅ Чисто</span>
          <div style="font-weight:800;">Запрос «${escapeHtml(raw)}» не найден в чёрном списке</div>
          <div class="dm-muted" style="font-size:12.5px;">Совпадений нет ни в DonMatteo Eco System, ни в BEDOLAGA-DEV/VPN-BLACKLIST.</div>
        </div>
        <button class="dm-btn dm-btn-ghost dm-btn-sm" id="quickReportCleanBtn" type="button">Подать жалобу</button>
      `;
      $('quickReportCleanBtn').addEventListener('click', () => {
        const isDigits = /^\d{5,15}$/.test(raw);
        openSubmitModal('report', isDigits ? raw : '', isDigits ? '' : raw);
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Case Detail Modal + Voting + Chief Admin Panel
  // ---------------------------------------------------------------------------
  async function openCaseModal(tgId) {
    const modal = $('caseModal');
    const body = $('caseModalBody');
    $('caseModalTitle').textContent = `Telegram ID: ${tgId}`;
    body.innerHTML = '<div class="dm-muted">Загрузка досье и доказательств...</div>';
    modal.classList.remove('dm-hidden');

    const fullCase = await fetchJsonSafe(`data/cases/${tgId}.json`, `data/cases/${tgId}.json`);
    if (!fullCase) {
      body.innerHTML = '<div class="dm-notice dm-notice-err">Не удалось загрузить файл кейса.</div>';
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

    const evidenceItems = (fullCase.evidence || []).map((url) => {
      if (isImageUrl(url)) {
        return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"><img class="dm-ev-img" src="${escapeHtml(url)}" alt="Доказательство" loading="lazy" /></a>`;
      }
      return `<a class="dm-ev-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">🔗 ${escapeHtml(url)}</a>`;
    }).join('');

    const timelineHtml = (fullCase.timeline || []).slice().reverse().map((ev) => `
      <div class="dm-tl-item">
        <div class="dm-tl-head">
          <strong>${escapeHtml(EVENT_LABELS[ev.type] || ev.type)}</strong>
          <span class="dm-tl-time">${formatDate(ev.at)} · @${escapeHtml(ev.actor || 'system')}</span>
          ${ev.issueUrl ? `<a href="${escapeHtml(ev.issueUrl)}" target="_blank" rel="noopener noreferrer" style="color:#7dd3fc;font-size:11px;">Issue #${ev.issueNumber} ↗</a>` : ''}
        </div>
        ${ev.note ? `<div class="dm-muted" style="font-size:12px;">${escapeHtml(ev.note)}</div>` : ''}
      </div>
    `).join('');

    const votersHtml = (fullCase.votes?.voters || []).length
      ? (fullCase.votes.voters || []).map((v) => `
          <span class="dm-badge ${v.vote === 'for' ? 'dm-badge-green' : 'dm-badge-red'}" style="margin:2px;">
            ${v.vote === 'for' ? '👍' : '👎'} @${escapeHtml(v.login)} (${v.weight > 0 ? `+${v.weight}` : '0'})
          </span>
        `).join('')
      : '<span class="dm-muted">Голосов пока нет — вы можете стать первым.</span>';

    body.innerHTML = `
      <div class="dm-detail-grid">
        <div class="dm-detail-box">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <span class="dm-badge ${meta.badge}">${meta.icon} ${meta.label}</span>
              ${fullCase.inBedolagaUpstream ? '<span class="dm-badge dm-badge-blue">📦 Также бан из BEDOLAGA-DEV/VPN-BLACKLIST</span>' : ''}
            </div>
            <span class="dm-muted">Категория: <strong style="color:#fff;">${escapeHtml(getCategoryLabel(fullCase.category))}</strong></span>
          </div>
          <div style="font-size:13px;margin-bottom:8px;">
            <strong>История юзернеймов:</strong>
            ${(fullCase.usernames || []).length ? fullCase.usernames.map((u) => `@${escapeHtml(u)}`).join(', ') : 'не указаны'}
          </div>
          <p style="font-size:13.5px;color:#e3ddf7;">${escapeHtml(fullCase.summary || '—')}</p>
          ${fullCase.status === 'BANNED'
            ? `<div style="margin-top:12px;">
                <button class="dm-btn dm-btn-purple dm-btn-sm" id="caseAppealBtn" type="button">🟣 Подать апелляцию на разбан</button>
              </div>`
            : ''}
        </div>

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
              Обсуждение на GitHub ↗
            </a>
          </div>
          <div style="margin-top:12px;">${votersHtml}</div>
        </div>
        ` : ''}

        ${isVoting && state.userRole === 'admin' ? `
        <div class="dm-detail-box dm-admin-box">
          <h4>⚡ Панель главного управляющего (@${escapeHtml(state.user.login)})</h4>
          <input id="adminReasonInput" type="text" placeholder="Комментарий к решению (запишется в историю)..." style="width:100%;padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.16);background:#090716;color:#fff;font-size:12.5px;" />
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

        <div class="dm-detail-box">
          <h4>Доказательства (${(fullCase.evidence || []).length})</h4>
          ${evidenceItems ? `<div class="dm-evidence-grid">${evidenceItems}</div>` : '<span class="dm-muted">Ссылки на скриншоты не приложены.</span>'}
        </div>

        <div class="dm-detail-box">
          <h4>Неизменяемая хронология (${(fullCase.timeline || []).length})</h4>
          <div class="dm-timeline">${timelineHtml || '<span class="dm-muted">Нет событий.</span>'}</div>
        </div>
      </div>
    `;

    $('caseAppealBtn')?.addEventListener('click', () => {
      closeModal('caseModal');
      openSubmitModal('appeal', fullCase.telegramId, (fullCase.usernames || [])[0] || '');
    });

    if (isVoting) {
      const issueNum = fullCase.activeIssue.number;
      $('voteForBtn')?.addEventListener('click', () => castVote(issueNum, '+1'));
      $('voteAgainstBtn')?.addEventListener('click', () => castVote(issueNum, '-1'));
      body.querySelectorAll('[data-admin-cmd]').forEach((btn) => {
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
      closeModal('caseModal');
    } catch (err) {
      showToast(`Ошибка: ${err.message}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Submit Report / Appeal Modal
  // ---------------------------------------------------------------------------
  function openSubmitModal(type, prefillId = '', prefillUser = '') {
    const isAppeal = type === 'appeal';
    $('formType').value = isAppeal ? 'appeal' : 'report';
    $('submitModalKicker').textContent = isAppeal ? 'ПЕРЕСМОТР РЕШЕНИЯ' : 'НОВАЯ ЗАЯВКА';
    $('submitModalTitle').textContent = isAppeal
      ? 'Подать апелляцию на разбан'
      : 'Подать заявку на блокировку';
    $('reasonLabel').textContent = isAppeal
      ? 'Объяснение и контрдоказательства *'
      : 'Подробное описание нарушения *';

    $('categoryFieldWrap').classList.toggle('dm-hidden', isAppeal);
    $('usernameFieldWrap').classList.toggle('dm-hidden', isAppeal);

    $('formTgId').value = prefillId;
    $('formUsername').value = prefillUser ? `@${prefillUser.replace(/^@+/, '')}` : '';
    $('formReason').value = '';
    $('formEvidence').value = '';
    $('submitNotice').classList.add('dm-hidden');

    openModal('submitModal');
  }

  async function handleFormSubmit(ev) {
    ev.preventDefault();
    const type = $('formType').value;
    const tgId = $('formTgId').value.replace(/\D/g, '');
    const username = $('formUsername').value.replace(/^@+/, '').trim();
    const category = $('formCategory').value;
    const reason = $('formReason').value.trim();
    const evidence = $('formEvidence').value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => /^https?:\/\//i.test(l));

    const notice = $('submitNotice');
    if (!/^\d{5,15}$/.test(tgId)) {
      notice.textContent = 'Укажите корректный числовой Telegram ID (от 5 до 15 цифр).';
      notice.className = 'dm-notice dm-notice-err';
      return;
    }
    if (!evidence.length) {
      notice.textContent = 'Приложите минимум одну рабочую ссылку на скриншот или доказательство (https://...).';
      notice.className = 'dm-notice dm-notice-err';
      return;
    }

    const payload = {
      type,
      telegramId: tgId,
      username,
      category: type === 'appeal' ? 'appeal' : category,
      reason,
      evidence,
    };

    const title = type === 'appeal'
      ? `[APPEAL] Разблокировка Telegram ID ${tgId}`
      : `[REPORT] Блокировка Telegram ID ${tgId}${username ? ` (@${username})` : ''}`;

    const issueBody = [
      `### ${type === 'appeal' ? '🟣 Апелляция на разблокировку' : '🔴 Заявка на блокировку'}`,
      '',
      `- **Telegram ID:** \`${tgId}\``,
      username ? `- **Username:** @${username}` : null,
      type === 'report' ? `- **Категория:** ${getCategoryLabel(category)}` : null,
      '',
      '### Описание',
      reason,
      '',
      '### Доказательства',
      ...evidence.map((u) => (isImageUrl(u) ? `![evidence](${u})` : `- ${u}`)),
      '',
      `<!-- DM_BLACKLIST_DATA ${JSON.stringify(payload)} -->`,
    ].filter((x) => x !== null).join('\n');

    if (!state.token) {
      const ghUrl = new URL(`https://github.com/${state.repoFull}/issues/new`);
      ghUrl.searchParams.set('labels', type);
      ghUrl.searchParams.set('title', title);
      ghUrl.searchParams.set('body', issueBody);
      window.open(ghUrl.toString(), '_blank', 'noopener,noreferrer');
      showToast('Открыта предзаполненная форма на GitHub. После отправки кейс появится в реестре.');
      closeModal('submitModal');
      return;
    }

    const btn = $('submitFormBtn');
    btn.disabled = true;
    btn.textContent = 'Публикация...';

    try {
      const created = await ghApi(`/repos/${state.repoFull}/issues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, body: issueBody, labels: [type] }),
      });
      showToast(`Заявка #${created.number} опубликована! Авто-судья добавит её в реестр через ~20 секунд.`);
      closeModal('submitModal');
    } catch (err) {
      notice.textContent = `Ошибка отправки: ${err.message}`;
      notice.className = 'dm-notice dm-notice-err';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Отправить в реестр';
    }
  }

  async function handleEvidenceUpload(file) {
    const workerUrl = (state.config?.oauthWorkerUrl || '').replace(/\/$/, '');
    if (!workerUrl || !state.token || !file) return;
    const statusEl = $('uploadStatusText');
    statusEl.textContent = 'Загрузка скриншота...';
    try {
      const b64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const res = await fetch(`${workerUrl}/upload`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${state.token}`,
        },
        body: JSON.stringify({ imageBase64: b64 }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) throw new Error(data.error || 'Upload error');
      const area = $('formEvidence');
      area.value = area.value.trim() ? `${area.value.trim()}\n${data.url}` : data.url;
      statusEl.textContent = 'Скриншот добавлен!';
    } catch (err) {
      statusEl.textContent = `Не удалось загрузить: ${err.message}`;
    }
  }

  function openModal(id) { $(id)?.classList.remove('dm-hidden'); }
  function closeModal(id) { $(id)?.classList.add('dm-hidden'); }

  function handleDeepLinks() {
    const hash = window.location.hash || '';
    const caseMatch = hash.match(/^#case\/(\d{5,15})/);
    if (caseMatch) {
      openCaseModal(caseMatch[1]);
      return;
    }
    const bedMatch = hash.match(/^#bedolaga\/(\d{5,15})/);
    if (bedMatch) {
      $('quickCheckInput').value = bedMatch[1];
      runQuickCheck();
      return;
    }
    if (hash.startsWith('#report')) {
      const qs = new URLSearchParams(hash.split('?')[1] || '');
      openSubmitModal('report', qs.get('id') || '', qs.get('user') || '');
    }
  }

  function bindEvents() {
    document.querySelectorAll('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', () => closeModal(el.getAttribute('data-close-modal')));
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') ['caseModal', 'submitModal', 'authModal'].forEach(closeModal);
    });

    $('openReportTopBtn').addEventListener('click', () => openSubmitModal('report'));
    $('openAppealTopBtn').addEventListener('click', () => openSubmitModal('appeal'));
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

    $('submitForm').addEventListener('submit', handleFormSubmit);
    $('evidenceFileInput')?.addEventListener('change', (e) => {
      if (e.target.files?.[0]) handleEvidenceUpload(e.target.files[0]);
    });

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
          showToast('Конфиг .env скопирован в буфер обмена');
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
    handleDeepLinks();
  })();
})();
