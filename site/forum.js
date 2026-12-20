/**
 * DonMatteo Eco System — VPN Blacklist v7.0.0
 * Full Live Community Forum, Topic View, Polls, Quotes, Reactions,
 * User Profiles, Admin Forum Settings & System Whitelist Manager.
 */
(function initDmForum() {
  const fState = {
    categories: [],
    limits: { maxTitleLength: 140, maxBodyLength: 15000, maxTagsPerTopic: 5, maxAttachmentsPerPost: 6, maxPollOptions: 8 },
    reactions: ['👍', '🔥', '👀', '❤️', '🎯'],
    activeCategory: 'all',
    activeTag: '',
    activeSort: 'active',
    searchQ: '',
    bookmarkedOnly: false,
    solvedOnly: false,
    page: 1,
    topics: [],
    total: 0,
    currentTopic: null,
    currentTopicId: 0,
    replyEditor: null,
    createEditor: null,
    quotePost: null,
    typingMap: new Map(), // login -> exp
  };

  const getCtx = () => window.DM_FORUM_CTX || {};
  const esc = (s) => (window.DM_MD?.escapeHtml ? window.DM_MD.escapeHtml(s) : String(s || ''));
  const fmtDate = (iso) => {
    try { return getCtx().formatDate ? getCtx().formatDate(iso) : new Date(iso).toLocaleString('ru-RU'); } catch { return ''; }
  };
  const toast = (m) => { if (getCtx().showToast) getCtx().showToast(m); };
  const apiBase = () => {
    const c = getCtx();
    if (c.isVps && c.isVps()) return '';
    return c.getTelegramBackendUrl ? (c.getTelegramBackendUrl() || '') : '';
  };

  async function forumApi(path, opts = {}) {
    const base = apiBase();
    const isVps = Boolean(getCtx().isVps && getCtx().isVps());
    if (!base && !isVps) throw new Error('Для работы форума нужен подключённый бэкенд (Vercel / VPS).');
    const token = getCtx().getToken ? getCtx().getToken() : '';
    const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${base}${path}`, { ...opts, headers, cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  async function uploadForumImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const dataUrl = String(reader.result || '');
          const resp = await forumApi('/api/forum/upload', {
            method: 'POST',
            body: JSON.stringify({ filename: file.name || 'screenshot.png', dataUrl }),
          });
          resolve({ url: resp.url, name: resp.name || file.name });
        } catch (err) { reject(err); }
      };
      reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
      reader.readAsDataURL(file);
    });
  }

  function roleBadge(roleId) {
    if (!roleId) return '';
    const c = getCtx();
    const def = c.getRoleDefById ? c.getRoleDefById(roleId) : null;
    if (def && c.renderRoleBadgeHtml) return c.renderRoleBadgeHtml(def, false);
    const lbl = roleId === 'admin' ? '👑 Админ' : (roleId === 'moderator' ? '🛡 Модератор' : (roleId === 'trusted' ? '⭐ Проверенный' : roleId));
    return `<span class="badge badge-gray" style="font-size:10px;">${esc(lbl)}</span>`;
  }

  function avatarHtml(url, name, cls = 'forum-ava') {
    const clean = String(url || '').trim();
    const initial = String(name || 'U').replace(/^@+/, '').slice(0, 1).toUpperCase() || 'U';
    if (clean && /^https?:\/\//i.test(clean)) {
      return `<img class="${cls}" src="${esc(clean)}" alt="" loading="lazy" onerror="this.style.display='none';this.nextElementSibling?.classList.remove('hidden');" /><span class="${cls} forum-ava-fb hidden">${esc(initial)}</span>`;
    }
    return `<span class="${cls} forum-ava-fb">${esc(initial)}</span>`;
  }

  async function loadCategories() {
    try {
      const d = await forumApi('/api/forum/categories');
      fState.categories = Array.isArray(d.categories) ? d.categories : [];
      if (d.limits) fState.limits = d.limits;
      if (Array.isArray(d.reactions) && d.reactions.length) fState.reactions = d.reactions;
      const totalTopics = fState.categories.reduce((a, c) => a + Number(c.topicCount || 0), 0);
      const cntEl = document.getElementById('cntForumTopics');
      if (cntEl) cntEl.textContent = String(totalTopics);
    } catch {
      const cfg = getCtx().getConfig ? getCtx().getConfig() : {};
      fState.categories = cfg?.forumConfig?.categories || [];
    }
    renderCategoryStrip();
  }

  function renderCategoryStrip() {
    const el = document.getElementById('forumCategoriesStrip');
    if (!el) return;
    const allCard = `<button type="button" class="forum-cat-card ${fState.activeCategory === 'all' ? 'active' : ''}" data-fcat="all"><div class="forum-cat-ico">🗂</div><div class="forum-cat-info"><strong>Все разделы</strong><span class="muted">Общая лента тем</span></div></button>`;
    const cards = fState.categories.map((c) => `
      <button type="button" class="forum-cat-card ${fState.activeCategory === c.id ? 'active' : ''}" data-fcat="${esc(c.id)}" style="--cat-col:${esc(c.color || '#38bdf8')};">
        <div class="forum-cat-ico">${esc(c.icon || '💬')}</div>
        <div class="forum-cat-info">
          <strong>${c.encrypted && !/[🔒🔐]/.test(String(c.icon || '')) ? '🔒 ' : ''}${esc(c.name)}</strong>
          <span class="muted">${c.topicCount || 0} тем · ${esc((c.description || '').slice(0, 46))}</span>
        </div>
      </button>
    `).join('');
    el.innerHTML = allCard + cards;
    el.querySelectorAll('[data-fcat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        fState.activeCategory = btn.getAttribute('data-fcat') || 'all';
        fState.page = 1;
        renderCategoryStrip();
        loadTopics();
      });
    });
  }

  async function loadTopics() {
    const listEl = document.getElementById('forumTopicsList');
    if (!listEl) return;
    listEl.innerHTML = '<div class="panel-card muted" style="text-align:center;padding:24px;">Загрузка тем...</div>';
    try {
      const qs = new URLSearchParams({
        category: fState.activeCategory,
        sort: fState.activeSort,
        page: String(fState.page),
        limit: '20',
      });
      if (fState.activeTag) qs.set('tag', fState.activeTag);
      if (fState.searchQ) qs.set('q', fState.searchQ);
      if (fState.bookmarkedOnly) qs.set('bookmarked', '1');
      if (fState.solvedOnly) qs.set('solved', '1');
      const d = await forumApi(`/api/forum/topics?${qs.toString()}`);
      fState.topics = d.topics || [];
      fState.total = Number(d.total || 0);
      renderTopicsList();
    } catch (err) {
      listEl.innerHTML = `<div class="panel-card muted" style="padding:20px;">Не удалось загрузить темы: ${esc(err.message)}</div>`;
    }
  }

  function renderTopicsList() {
    const listEl = document.getElementById('forumTopicsList');
    const metaEl = document.getElementById('forumListMeta');
    const tagBar = document.getElementById('forumActiveTagBar');
    if (!listEl) return;
    if (metaEl) metaEl.textContent = `Найдено тем: ${fState.total}`;
    if (tagBar) {
      if (fState.activeTag) {
        tagBar.classList.remove('hidden');
        tagBar.innerHTML = `Фильтр по тегу: <span class="badge badge-blue">#${esc(fState.activeTag)}</span> <button type="button" id="clearForumTagBtn" class="btn btn-secondary btn-xs">Сбросить</button>`;
        tagBar.querySelector('#clearForumTagBtn')?.addEventListener('click', () => { fState.activeTag = ''; loadTopics(); });
      } else {
        tagBar.classList.add('hidden');
        tagBar.innerHTML = '';
      }
    }
    if (!fState.topics.length) {
      listEl.innerHTML = `<div class="panel-card empty-card" style="padding:36px;text-align:center;"><div style="font-size:28px;margin-bottom:8px;">💬</div><h3 class="card-h3">Пока нет тем</h3><p class="muted" style="margin:6px 0 14px;">Создайте первое обсуждение — оно сразу появится в ленте у всех участников в реальном времени.</p><button type="button" class="btn btn-primary btn-sm" id="forumEmptyCreateBtn">Создать первую тему</button></div>`;
      listEl.querySelector('#forumEmptyCreateBtn')?.addEventListener('click', () => getCtx().navigateTo('/forum/new'));
      return;
    }
    const catMap = new Map(fState.categories.map((c) => [c.id, c]));
    listEl.innerHTML = fState.topics.map((t) => {
      const cat = catMap.get(t.categoryId);
      const tagsHtml = (t.tags || []).map((tg) => `<button type="button" class="forum-tag" data-ftag="${esc(tg)}">#${esc(tg)}</button>`).join('');
      return `
        <article class="forum-topic-card ${t.pinned ? 'is-pinned' : ''} ${t.encrypted ? 'is-private' : ''}" data-topic-id="${t.id}">
          <div class="forum-topic-ava">${avatarHtml(t.authorAvatar, t.authorDisplay || t.author, 'forum-ava')}</div>
          <div class="forum-topic-main">
            <div class="forum-topic-badges">
              ${t.pinned ? '<span class="badge badge-orange">📌 Закреп</span>' : ''}
              ${t.locked ? '<span class="badge badge-gray">🔒 Закрыта</span>' : ''}
              ${t.solvedPostId ? '<span class="badge badge-green">✅ Решено</span>' : ''}
              ${t.hasPoll ? '<span class="badge badge-purple">📊 Опрос</span>' : ''}
              ${t.encrypted ? '<span class="badge badge-red">🔐 Приватный</span>' : ''}
              ${cat ? `<span class="badge badge-blue" style="--cat-col:${esc(cat.color || '#38bdf8')}">${esc(cat.icon || '')} ${esc(cat.name)}</span>` : ''}
            </div>
            <a class="forum-topic-title" href="#/forum/topic/${t.id}">${esc(t.title)}</a>
            <p class="forum-topic-excerpt">${esc(t.excerpt || '')}</p>
            <div class="forum-topic-meta">
              <a class="link" href="#/profile/${encodeURIComponent(t.author)}">@${esc(t.authorDisplay || t.author)}</a>
              ${roleBadge(t.authorRoleId)}
              <span class="muted">· ${fmtDate(t.lastPostAt || t.createdAt)}</span>
              ${tagsHtml}
            </div>
          </div>
          <div class="forum-topic-stats">
            <div class="ft-stat" title="Ответы"><strong>${t.replyCount || 0}</strong><span>отв.</span></div>
            <div class="ft-stat" title="Реакции"><strong>${t.reactionCount || 0}</strong><span>реакц.</span></div>
            <div class="ft-stat" title="Просмотры"><strong>${t.viewCount || 0}</strong><span>просм.</span></div>
          </div>
        </article>
      `;
    }).join('');
    listEl.querySelectorAll('[data-ftag]').forEach((b) => {
      b.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); fState.activeTag = b.getAttribute('data-ftag') || ''; fState.page = 1; loadTopics(); });
    });
    listEl.querySelectorAll('[data-topic-id]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('a,button')) return;
        getCtx().navigateTo(`/forum/topic/${card.getAttribute('data-topic-id')}`);
      });
    });
  }

  async function renderForumListView() {
    window.DM_LIVE?.setActiveScope({ topicId: 0, caseId: '' });
    await loadCategories();
    const searchEl = document.getElementById('forumSearchInput');
    if (searchEl && !searchEl.dataset.bound) {
      searchEl.dataset.bound = '1';
      let tmr = null;
      searchEl.addEventListener('input', () => {
        clearTimeout(tmr);
        tmr = setTimeout(() => { fState.searchQ = searchEl.value.trim(); fState.page = 1; loadTopics(); }, 250);
      });
    }
    document.querySelectorAll('[data-fsort]').forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => {
        const s = btn.getAttribute('data-fsort');
        document.querySelectorAll('[data-fsort]').forEach((x) => x.classList.toggle('active', x === btn));
        fState.bookmarkedOnly = s === 'bookmarks';
        fState.solvedOnly = s === 'solved';
        fState.activeSort = (s === 'bookmarks' || s === 'solved') ? 'active' : s;
        fState.page = 1;
        loadTopics();
      });
    });
    const newBtn = document.getElementById('forumNewTopicBtn');
    if (newBtn && !newBtn.dataset.bound) {
      newBtn.dataset.bound = '1';
      newBtn.addEventListener('click', () => {
        if (!getCtx().getToken?.()) { getCtx().openAuthModal?.(); return; }
        getCtx().navigateTo('/forum/new');
      });
    }
    await loadTopics();
  }

  function renderReactionsBarHtml(reactions, targetType, targetId, topicId) {
    return `<div class="forum-reactions-row" data-react-target="${targetType}:${targetId}">` +
      fState.reactions.map((emoji) => {
        const r = reactions?.[emoji] || { count: 0, mine: false };
        return `<button type="button" class="forum-react-btn ${r.mine ? 'mine' : ''}" data-freact="${esc(emoji)}" data-rtype="${targetType}" data-rid="${targetId}" data-rtid="${topicId}">${esc(emoji)}${r.count ? ` <span>${r.count}</span>` : ''}</button>`;
      }).join('') +
      `</div>`;
  }

  function renderPollHtml(poll, topicId) {
    if (!poll || !poll.question) return '';
    const opts = (poll.options || []).map((o) => {
      const checked = Array.isArray(poll.myVotes) && poll.myVotes.includes(o.id);
      return `
        <button type="button" class="forum-poll-opt ${checked ? 'voted' : ''}" data-poll-opt="${o.id}" data-poll-tid="${topicId}" ${poll.expired ? 'disabled' : ''}>
          <div class="forum-poll-fill" style="width:${o.pct || 0}%"></div>
          <span class="forum-poll-label">${checked ? '✓ ' : ''}${esc(o.label)}</span>
          <span class="forum-poll-pct">${o.count} (${o.pct}%)</span>
        </button>
      `;
    }).join('');
    const vc = Number(poll.totalVoters || 0);
    const mod10 = vc % 10;
    const mod100 = vc % 100;
    const vWord = (mod10 === 1 && mod100 !== 11) ? 'голос' : ((mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) ? 'голоса' : 'голосов');
    return `
      <div class="forum-poll-card" id="forumPollCard">
        <div class="forum-poll-head"><strong>📊 ${esc(poll.question)}</strong><span class="muted">${vc} ${vWord}${poll.multiple ? ' · можно несколько' : ''}${poll.expired ? ' · завершён' : ''}</span></div>
        <div class="forum-poll-opts">${opts}</div>
      </div>
    `;
  }

  function renderPostCardHtml(p, t, isMod, isTopicAuthor) {
    const canMarkSol = (isTopicAuthor || isMod) && !p.deleted;
    const canEdit = (String(getCtx().getUserLogin?.() || '').toLowerCase() === String(p.author || '').toLowerCase() || isMod) && !p.deleted;
    const mdHtml = window.DM_MD ? window.DM_MD.render(p.body) : esc(p.body);
    return `
      <article id="post-${p.id}" class="panel-card forum-post-card ${p.isSolution ? 'is-solution' : ''}" data-post-id="${p.id}">
        <div class="forum-post-head">
          <div class="forum-post-author">
            ${avatarHtml(p.authorAvatar, p.authorDisplay || p.author, 'forum-ava-sm')}
            <a class="link" href="#/profile/${encodeURIComponent(p.author)}"><strong>@${esc(p.authorDisplay || p.author)}</strong></a>
            ${roleBadge(p.authorRoleId)}
            <span class="muted" style="font-size:12px;">· ${fmtDate(p.createdAt)}${p.editedAt ? ' (изм.)' : ''}</span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            ${p.isSolution ? '<span class="badge badge-green">✅ Лучший ответ</span>' : ''}
            <a class="muted" style="font-size:12px;" href="#/forum/topic/${t.id}#post-${p.id}">#${p.number}</a>
          </div>
        </div>
        ${p.replyToPostId ? `<div class="forum-quote-ref" data-jump-post="${p.replyToPostId}"><strong>Ответ для @${esc(p.replyToAuthor)}:</strong> «${esc(p.replyToSnippet || '')}»</div>` : ''}
        <div class="forum-post-body">${mdHtml}</div>
        <div class="forum-post-foot">
          ${renderReactionsBarHtml(p.reactions, 'post', p.id, t.id)}
          <div class="forum-post-actions">
            ${!p.deleted && !t.locked ? `<button type="button" class="btn btn-secondary btn-xs" data-quote-pid="${p.id}">❝ Цитировать</button>` : ''}
            ${canMarkSol ? `<button type="button" class="btn btn-secondary btn-xs" data-solve-pid="${p.isSolution ? 0 : p.id}">${p.isSolution ? 'Снять решение' : '✅ Решение'}</button>` : ''}
            ${canEdit ? `<button type="button" class="btn btn-secondary btn-xs" data-del-pid="${p.id}">Удалить</button>` : ''}
            ${!p.deleted ? `<button type="button" class="btn btn-secondary btn-xs" data-rep-pid="${p.id}" title="Пожаловаться на сообщение">⚠</button>` : ''}
          </div>
        </div>
      </article>
    `;
  }

  async function renderForumTopicView(topicId) {
    const container = document.getElementById('forumTopicContainer');
    if (!container) return;
    fState.currentTopicId = Number(topicId);
    fState.quotePost = null;
    window.DM_LIVE?.setActiveScope({ topicId: Number(topicId), caseId: '' });
    container.innerHTML = '<div class="panel-card muted" style="padding:28px;text-align:center;">Загрузка обсуждения...</div>';
    try {
      const d = await forumApi(`/api/forum/topics/${topicId}`);
      fState.currentTopic = d.topic;
      renderTopicDom(d.topic, d.category);
    } catch (err) {
      container.innerHTML = `<div class="panel-card" style="padding:28px;"><h3 class="card-h3">Ошибка</h3><p class="muted">${esc(err.message)}</p><a class="btn btn-secondary btn-sm" href="#/forum">← Назад к форуму</a></div>`;
    }
  }

  function renderTopicDom(t, cat) {
    const container = document.getElementById('forumTopicContainer');
    if (!container) return;
    const c = getCtx();
    const myLogin = String(c.getUserLogin?.() || '').toLowerCase();
    const isAuthor = Boolean(myLogin && myLogin === String(t.author || '').toLowerCase());
    const isMod = Boolean(c.canModerateForum?.() || c.isAdmin?.());
    const canPin = Boolean(c.canPinTopics?.() || isMod);
    const mdHtml = window.DM_MD ? window.DM_MD.render(t.body) : esc(t.body);

    const solPost = t.solvedPostId ? (t.posts || []).find((p) => Number(p.id) === Number(t.solvedPostId)) : null;
    container.innerHTML = `
      <div class="forum-breadcrumb"><a class="link" href="#/forum">← Форум</a> ${cat ? ` / <span>${esc(cat.icon || '')} ${esc(cat.name)}</span>` : ''}</div>
      <div class="panel-card forum-topic-head-card">
        <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start;">
          <div style="flex:1;min-width:0;">
            <div class="forum-topic-badges" style="margin-bottom:8px;">
              ${t.pinned ? '<span class="badge badge-orange">📌 Закреп</span>' : ''}
              ${t.locked ? '<span class="badge badge-gray">🔒 Закрыта</span>' : ''}
              ${t.solvedPostId ? '<span class="badge badge-green">✅ Решено</span>' : ''}
              ${t.encrypted ? '<span class="badge badge-red">🔐 Зашифрованный раздел</span>' : ''}
            </div>
            <h1 class="view-title" style="margin-bottom:8px;">${esc(t.title)}</h1>
            <div class="forum-topic-meta">
              ${avatarHtml(t.authorAvatar, t.authorDisplay || t.author, 'forum-ava-sm')}
              <a class="link" href="#/profile/${encodeURIComponent(t.author)}"><strong>@${esc(t.authorDisplay || t.author)}</strong></a>
              ${roleBadge(t.authorRoleId)}
              <span class="muted">· ${fmtDate(t.createdAt)} · ${t.viewCount || 0} просм.</span>
              ${(t.tags || []).map((tg) => `<span class="forum-tag">#${esc(tg)}</span>`).join('')}
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-xs" id="topicWatchBtn">${t.watching ? '🔕 Не следить' : '🔔 Следить'}</button>
            <button type="button" class="btn btn-secondary btn-xs" id="topicBookmarkBtn">${t.bookmarked ? '★ В закладках' : '☆ Закладка'}</button>
            ${canPin ? `<button type="button" class="btn btn-secondary btn-xs" id="topicPinBtn">${t.pinned ? 'Открепить' : '📌 Закрепить'}</button>` : ''}
            ${isMod ? `<button type="button" class="btn btn-secondary btn-xs" id="topicLockBtn">${t.locked ? 'Открыть' : '🔒 Закрыть'}</button>` : ''}
            ${(isMod || isAuthor) ? `<button type="button" class="btn btn-danger btn-xs" id="topicDeleteBtn">Удалить</button>` : ''}
          </div>
        </div>
        <div class="forum-topic-body">${mdHtml}</div>
        ${renderPollHtml(t.poll, t.id)}
        ${solPost ? `<div class="forum-solution-banner">✅ <strong>Лучший ответ от @${esc(solPost.authorDisplay || solPost.author)}:</strong> ${esc((solPost.body || '').slice(0, 140))} <a class="link" href="#/forum/topic/${t.id}#post-${solPost.id}">Перейти ↓</a></div>` : ''}
        <div class="forum-post-foot" style="margin-top:14px;">
          ${renderReactionsBarHtml(t.reactions, 'topic', t.id, t.id)}
          <button type="button" class="btn btn-secondary btn-xs" id="topicReportBtn">⚠ Пожаловаться</button>
        </div>
      </div>

      <div id="forumPostsHeading" class="muted" style="font-size:12.5px;margin:14px 0 8px;">Ответов: ${(t.posts || []).length}</div>
      <div id="forumPostsList" class="stack-cards">${(t.posts || []).map((p) => renderPostCardHtml(p, t, isMod, isAuthor)).join('')}</div>

      <div id="forumTypingBar" class="forum-typing-bar hidden"></div>

      <div class="panel-card" style="margin-top:14px;">
        <h3 class="card-h3" style="margin-bottom:8px;">Ответить в тему</h3>
        ${t.locked && !isMod
          ? '<div class="muted">Тема закрыта модератором — новые ответы запрещены.</div>'
          : (c.getToken?.()
            ? `<div id="forumQuotePreview" class="forum-quote-ref hidden" style="margin-bottom:8px;"></div>
               <div id="forumReplyEditorBox"></div>
               <div style="display:flex;justify-content:flex-end;margin-top:10px;">
                 <button type="button" id="forumReplySubmitBtn" class="btn btn-primary btn-sm">Отправить ответ</button>
               </div>`
            : `<div class="muted">Войдите, чтобы участвовать в обсуждении. <button type="button" id="forumReplyLoginBtn" class="btn btn-primary btn-xs">Войти</button></div>`
          )}
      </div>
    `;

    window.DM_MD?.bindInteractive(container, c.openLightbox);
    bindTopicEvents(t);
  }

  function bindTopicEvents(t) {
    const container = document.getElementById('forumTopicContainer');
    if (!container) return;
    const c = getCtx();
    const once = (el, ev, fn) => { if (!el || el.dataset.dmBound === '1') return; el.dataset.dmBound = '1'; el.addEventListener(ev, fn); };

    once(container.querySelector('#forumReplyLoginBtn'), 'click', () => c.openAuthModal?.());
    once(container.querySelector('#topicWatchBtn'), 'click', async (e) => {
      if (!c.getToken?.()) return c.openAuthModal?.();
      try { const r = await forumApi('/api/forum/watch', { method: 'POST', body: JSON.stringify({ topicId: t.id }) }); e.currentTarget.textContent = r.active ? '🔕 Не следить' : '🔔 Следить'; toast(r.active ? 'Подписка оформлена' : 'Подписка отменена'); } catch (err) { toast(err.message); }
    });
    once(container.querySelector('#topicBookmarkBtn'), 'click', async (e) => {
      if (!c.getToken?.()) return c.openAuthModal?.();
      try { const r = await forumApi('/api/forum/bookmark', { method: 'POST', body: JSON.stringify({ topicId: t.id }) }); e.currentTarget.textContent = r.active ? '★ В закладках' : '☆ Закладка'; toast(r.active ? 'Добавлено в закладки' : 'Убрано из закладок'); } catch (err) { toast(err.message); }
    });
    once(container.querySelector('#topicPinBtn'), 'click', async () => {
      try { const r = await forumApi(`/api/forum/topics/${t.id}`, { method: 'PATCH', body: JSON.stringify({ pinned: !t.pinned }) }); fState.currentTopic = r.topic; renderTopicDom(r.topic, null); toast(r.topic.pinned ? 'Тема закреплена' : 'Тема откреплена'); } catch (err) { toast(err.message); }
    });
    once(container.querySelector('#topicLockBtn'), 'click', async () => {
      try { const r = await forumApi(`/api/forum/topics/${t.id}`, { method: 'PATCH', body: JSON.stringify({ locked: !t.locked }) }); fState.currentTopic = r.topic; renderTopicDom(r.topic, null); toast(r.topic.locked ? 'Тема закрыта' : 'Тема открыта'); } catch (err) { toast(err.message); }
    });
    once(container.querySelector('#topicDeleteBtn'), 'click', async () => {
      if (!confirm('Удалить тему форума?')) return;
      try { await forumApi(`/api/forum/topics/${t.id}`, { method: 'PATCH', body: JSON.stringify({ deleted: true }) }); toast('Тема удалена'); c.navigateTo('/forum'); } catch (err) { toast(err.message); }
    });
    once(container.querySelector('#topicReportBtn'), 'click', async () => {
      if (!c.getToken?.()) return c.openAuthModal?.();
      const reason = prompt('Опишите причину жалобы на тему:');
      if (!reason) return;
      try { await forumApi('/api/forum/report', { method: 'POST', body: JSON.stringify({ topicId: t.id, reason }) }); toast('Жалоба отправлена модераторам'); } catch (err) { toast(err.message); }
    });

    container.querySelectorAll('[data-freact]').forEach((btn) => {
      once(btn, 'click', async () => {
        if (!c.getToken?.()) return c.openAuthModal?.();
        try {
          const r = await forumApi('/api/forum/react', {
            method: 'POST',
            body: JSON.stringify({ emoji: btn.getAttribute('data-freact'), targetType: btn.getAttribute('data-rtype'), targetId: btn.getAttribute('data-rid'), topicId: Number(btn.getAttribute('data-rtid')) }),
          });
          const wrap = btn.closest('.forum-reactions-row');
          if (wrap) {
            wrap.outerHTML = renderReactionsBarHtml(r.reactions, btn.getAttribute('data-rtype'), btn.getAttribute('data-rid'), Number(btn.getAttribute('data-rtid')));
            bindTopicEvents(fState.currentTopic || t);
          }
        } catch (err) { toast(err.message); }
      });
    });

    container.querySelectorAll('[data-poll-opt]').forEach((btn) => {
      once(btn, 'click', async () => {
        if (!c.getToken?.()) return c.openAuthModal?.();
        const optId = Number(btn.getAttribute('data-poll-opt'));
        try {
          const r = await forumApi(`/api/forum/polls/${t.id}/vote`, { method: 'POST', body: JSON.stringify({ optionId: optId }) });
          t.poll = r.poll;
          const card = container.querySelector('#forumPollCard');
          if (card) card.outerHTML = renderPollHtml(r.poll, t.id);
          bindTopicEvents(t);
          toast('Голос учтён');
        } catch (err) { toast(err.message); }
      });
    });

    container.querySelectorAll('[data-quote-pid]').forEach((btn) => {
      once(btn, 'click', () => {
        const pid = Number(btn.getAttribute('data-quote-pid'));
        const p = (t.posts || []).find((x) => Number(x.id) === pid);
        if (!p) return;
        fState.quotePost = p;
        const qp = container.querySelector('#forumQuotePreview');
        if (qp) {
          qp.classList.remove('hidden');
          qp.innerHTML = `Ответ для <strong>@${esc(p.authorDisplay || p.author)}</strong>: «${esc((p.body || '').slice(0, 140))}» <button type="button" class="btn btn-secondary btn-xs" id="clearQuoteBtn">✕</button>`;
          qp.querySelector('#clearQuoteBtn')?.addEventListener('click', () => { fState.quotePost = null; qp.classList.add('hidden'); });
        }
        fState.replyEditor?.focus();
      });
    });

    container.querySelectorAll('[data-solve-pid]').forEach((btn) => {
      once(btn, 'click', async () => {
        const sid = Number(btn.getAttribute('data-solve-pid')) || null;
        try { const r = await forumApi(`/api/forum/topics/${t.id}`, { method: 'PATCH', body: JSON.stringify({ solvedPostId: sid }) }); fState.currentTopic = r.topic; renderTopicDom(r.topic, null); toast(sid ? 'Отмечено как решение' : 'Решение снято'); } catch (err) { toast(err.message); }
      });
    });

    container.querySelectorAll('[data-del-pid]').forEach((btn) => {
      once(btn, 'click', async () => {
        if (!confirm('Удалить сообщение?')) return;
        const pid = Number(btn.getAttribute('data-del-pid'));
        try { await forumApi(`/api/forum/posts/${pid}?topicId=${t.id}`, { method: 'DELETE' }); await renderForumTopicView(t.id); toast('Сообщение удалено'); } catch (err) { toast(err.message); }
      });
    });

    container.querySelectorAll('[data-rep-pid]').forEach((btn) => {
      once(btn, 'click', async () => {
        if (!c.getToken?.()) return c.openAuthModal?.();
        const reason = prompt('Причина жалобы на сообщение:');
        if (!reason) return;
        try { await forumApi('/api/forum/report', { method: 'POST', body: JSON.stringify({ topicId: t.id, postId: Number(btn.getAttribute('data-rep-pid')), reason }) }); toast('Жалоба отправлена'); } catch (err) { toast(err.message); }
      });
    });

    container.querySelectorAll('[data-jump-post]').forEach((el) => {
      once(el, 'click', () => {
        const tgt = document.getElementById(`post-${el.getAttribute('data-jump-post')}`);
        if (tgt) { tgt.scrollIntoView({ behavior: 'smooth', block: 'center' }); tgt.classList.add('flash-highlight'); setTimeout(() => tgt.classList.remove('flash-highlight'), 1800); }
      });
    });

    const edBox = container.querySelector('#forumReplyEditorBox');
    if (edBox && !edBox.dataset.mounted && window.DM_MD) {
      edBox.dataset.mounted = '1';
      fState.replyEditor = window.DM_MD.mountEditor(edBox, {
        id: 'forumReplyTextarea',
        maxLength: fState.limits.maxBodyLength,
        rows: 4,
        onInput: () => window.DM_LIVE?.sendTyping('topic', t.id),
        onUploadFile: uploadForumImage,
        onOpenLightbox: c.openLightbox,
        onError: toast,
      });
    }

    const subBtn = container.querySelector('#forumReplySubmitBtn');
    if (subBtn && !subBtn.dataset.bound) {
      subBtn.dataset.bound = '1';
      subBtn.addEventListener('click', async () => {
        const bodyTxt = fState.replyEditor?.getValue().trim() || '';
        if (!bodyTxt) { toast('Введите текст ответа'); return; }
        subBtn.disabled = true; subBtn.textContent = 'Отправка...';
        try {
          await forumApi(`/api/forum/topics/${t.id}/posts`, {
            method: 'POST',
            body: JSON.stringify({ body: bodyTxt, replyToPostId: fState.quotePost?.id || null }),
          });
          fState.replyEditor?.clear();
          fState.quotePost = null;
          await renderForumTopicView(t.id);
          toast('Ответ опубликован!');
        } catch (err) { toast(err.message); subBtn.disabled = false; subBtn.textContent = 'Отправить ответ'; }
      });
    }
  }

  async function renderForumCreateView() {
    window.DM_LIVE?.setActiveScope({ topicId: 0, caseId: '' });
    await loadCategories();
    const sel = document.getElementById('forumCreateCategory');
    if (sel) {
      const writable = fState.categories.filter((c) => c.canPost !== false);
      sel.innerHTML = writable.map((c) => `<option value="${esc(c.id)}">${c.encrypted ? '🔒 ' : ''}${esc(c.icon || '')} ${esc(c.name)}</option>`).join('');
    }
    const edBox = document.getElementById('forumCreateEditorBox');
    if (edBox && !edBox.dataset.mounted && window.DM_MD) {
      edBox.dataset.mounted = '1';
      fState.createEditor = window.DM_MD.mountEditor(edBox, {
        id: 'forumCreateTextarea',
        maxLength: fState.limits.maxBodyLength,
        rows: 7,
        placeholder: 'Подробно опишите вопрос, схему абуза или предложение...',
        onUploadFile: uploadForumImage,
        onOpenLightbox: getCtx().openLightbox,
        onError: toast,
      });
    }
    const togglePoll = document.getElementById('forumPollToggleCb');
    const pollFields = document.getElementById('forumPollFields');
    if (togglePoll && !togglePoll.dataset.bound) {
      togglePoll.dataset.bound = '1';
      togglePoll.addEventListener('change', () => pollFields?.classList.toggle('hidden', !togglePoll.checked));
    }
    const addOpt = document.getElementById('forumPollAddOptBtn');
    if (addOpt && !addOpt.dataset.bound) {
      addOpt.dataset.bound = '1';
      addOpt.addEventListener('click', () => {
        const list = document.getElementById('forumPollOptionsList');
        if (!list) return;
        const cnt = list.querySelectorAll('input').length;
        if (cnt >= (fState.limits.maxPollOptions || 8)) return;
        const inp = document.createElement('input');
        inp.type = 'text'; inp.className = 'input input-sm forum-poll-opt-inp'; inp.placeholder = `Вариант ${cnt + 1}`;
        list.appendChild(inp);
      });
    }
    const form = document.getElementById('forumCreateForm');
    if (form && !form.dataset.bound) {
      form.dataset.bound = '1';
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (!getCtx().getToken?.()) return getCtx().openAuthModal?.();
        const categoryId = document.getElementById('forumCreateCategory')?.value || '';
        const title = document.getElementById('forumCreateTitle')?.value.trim() || '';
        const tags = document.getElementById('forumCreateTags')?.value || '';
        const body = fState.createEditor?.getValue().trim() || '';
        const msg = document.getElementById('forumCreateMsg');
        const btn = document.getElementById('forumCreateSubmitBtn');
        let poll = null;
        if (document.getElementById('forumPollToggleCb')?.checked) {
          const q = document.getElementById('forumPollQuestion')?.value.trim() || '';
          const opts = Array.from(document.querySelectorAll('.forum-poll-opt-inp')).map((i) => i.value.trim()).filter(Boolean);
          if (q && opts.length >= 2) {
            poll = {
              question: q,
              options: opts,
              multiple: Boolean(document.getElementById('forumPollMultiCb')?.checked),
              durationHours: Number(document.getElementById('forumPollDuration')?.value || 0),
            };
          }
        }
        btn.disabled = true; btn.textContent = 'Публикация...';
        try {
          const r = await forumApi('/api/forum/topics', { method: 'POST', body: JSON.stringify({ categoryId, title, tags, body, poll }) });
          document.getElementById('forumCreateTitle').value = '';
          document.getElementById('forumCreateTags').value = '';
          fState.createEditor?.clear();
          toast('Тема опубликована!');
          getCtx().navigateTo(`/forum/topic/${r.topic.id}`);
        } catch (err) {
          if (msg) { msg.textContent = err.message; msg.className = 'alert alert-err'; msg.classList.remove('hidden'); }
          else toast(err.message);
        } finally { btn.disabled = false; btn.textContent = 'Опубликовать тему'; }
      });
    }
  }

  async function renderProfileView(loginRaw) {
    const container = document.getElementById('profileContainer');
    if (!container) return;
    const login = String(loginRaw || '').replace(/^@+/, '').trim();
    container.innerHTML = '<div class="panel-card muted" style="padding:28px;text-align:center;">Загрузка профиля...</div>';
    try {
      const d = await forumApi(`/api/forum/profile/${encodeURIComponent(login)}`);
      const p = d.profile;
      container.innerHTML = `
        <div class="panel-card profile-hero-card">
          <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
            ${avatarHtml(p.avatarUrl, p.displayName || p.login, 'profile-ava-lg')}
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <h1 class="view-title" style="margin:0;">@${esc(p.displayName || p.login)}</h1>
                ${p.online ? '<span class="badge badge-green">● В сети</span>' : '<span class="badge badge-gray">Офлайн</span>'}
                ${roleBadge(p.roleId)}
              </div>
              <div class="muted" style="margin-top:4px;">Репутация в сообществе: <strong>${p.reputation || 0}</strong></div>
            </div>
          </div>
          <div class="profile-stats-grid">
            <div class="pstat"><strong>${p.stats?.topicsCount || 0}</strong><span>Тем на форуме</span></div>
            <div class="pstat"><strong>${p.stats?.repliesCount || 0}</strong><span>Ответов</span></div>
            <div class="pstat"><strong>${p.stats?.solutionsCount || 0}</strong><span>Решений</span></div>
            <div class="pstat"><strong>${p.stats?.reactionsReceived || 0}</strong><span>Реакций</span></div>
            <div class="pstat"><strong>${p.stats?.acceptedBlacklistReports || 0}</strong><span>Принятых жалоб</span></div>
          </div>
        </div>
        <div class="panel-card" style="margin-top:14px;">
          <h3 class="card-h3" style="margin-bottom:10px;">Темы пользователя</h3>
          ${(p.topics || []).length
            ? (p.topics || []).map((t) => `<div class="profile-list-row"><a class="link" href="#/forum/topic/${t.id}">${esc(t.title)}</a><span class="muted">${fmtDate(t.createdAt)}</span></div>`).join('')
            : '<div class="muted">Тем пока нет.</div>'}
        </div>
        <div class="panel-card" style="margin-top:14px;">
          <h3 class="card-h3" style="margin-bottom:10px;">Кейсы в реестре ЧС</h3>
          ${(p.cases || []).length
            ? (p.cases || []).map((cs) => `<div class="profile-list-row"><a class="link" href="#/case/${cs.telegramId}">ID ${esc(cs.telegramId)} · ${esc(cs.status)}</a><span class="muted">${esc((cs.summary || '').slice(0, 70))}</span></div>`).join('')
            : '<div class="muted">Кейсов пока нет.</div>'}
        </div>
      `;
    } catch (err) {
      container.innerHTML = `<div class="panel-card" style="padding:24px;">Ошибка загрузки профиля: ${esc(err.message)}</div>`;
    }
  }

  // ---- ADMIN: Forum Categories, Limits, Reports & System Whitelist ----
  async function renderAdminForumTab() {
    const c = getCtx();
    const cfg = c.getConfig?.() || {};
    const fc = cfg.forumConfig || { categories: fState.categories, limits: fState.limits, reactions: fState.reactions, livePulseIntervalMs: 3000 };
    const catList = document.getElementById('adminForumCatsList');
    if (catList) {
      catList.innerHTML = (fc.categories || []).map((cat, idx) => `
        <div class="panel-card" style="padding:12px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <div><strong>${esc(cat.icon || '')} ${esc(cat.name)}</strong> ${cat.encrypted ? '<span class="badge badge-red">🔒 Приватный</span>' : ''} ${cat.locked ? '<span class="badge badge-gray">Закрыт</span>' : ''}
            <div class="muted" style="font-size:11.5px;">ID: <code>${esc(cat.id)}</code> · чтение: ${esc(cat.minReadRole || 'guest')} · создание: ${esc(cat.minPostRole || 'member')}</div>
          </div>
          <button type="button" class="btn btn-danger btn-xs" data-del-fcat="${idx}">Удалить</button>
        </div>
      `).join('');
      catList.querySelectorAll('[data-del-fcat]').forEach((b) => {
        b.addEventListener('click', async () => {
          const idx = Number(b.getAttribute('data-del-fcat'));
          const nextCats = (fc.categories || []).filter((_, i) => i !== idx);
          try { await c.saveConfigChange({ forumConfig: { ...fc, categories: nextCats }, commitMsg: 'chore(forum): delete category' }); toast('Раздел удалён'); renderAdminForumTab(); } catch (err) { toast(err.message); }
        });
      });
    }
    const lim = fc.limits || {};
    const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    setV('admForumMaxTitle', lim.maxTitleLength ?? 140);
    setV('admForumMaxBody', lim.maxBodyLength ?? 15000);
    setV('admForumCooldown', lim.postCooldownSeconds ?? 10);
    setV('admForumMaxPostsHour', lim.maxPostsPerHour ?? 20);
    setV('admForumUploadRole', lim.uploadMinRole || 'member');
    setV('admForumUploadCooldown', lim.uploadCooldownSeconds ?? 15);
    setV('admForumMaxUploadsHour', lim.maxUploadsPerHour ?? 15);
    setV('admForumPulseMs', fc.livePulseIntervalMs ?? 3000);
    setV('admForumReactions', (fc.reactions || ['👍', '🔥', '👀', '❤️', '🎯']).join(' '));

    const catForm = document.getElementById('adminAddForumCatForm');
    if (catForm && !catForm.dataset.bound) {
      catForm.dataset.bound = '1';
      catForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const curCfg = c.getConfig?.() || {};
        const curFc = curCfg.forumConfig || { categories: [], limits: fState.limits, reactions: fState.reactions };
        const name = document.getElementById('admFCatName')?.value.trim() || '';
        const slug = (document.getElementById('admFCatSlug')?.value.trim() || name).toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 32) || `cat_${Date.now().toString(36)}`;
        if (!name) return;
        const nextCat = {
          id: slug, slug, name,
          description: document.getElementById('admFCatDesc')?.value.trim() || '',
          icon: document.getElementById('admFCatIcon')?.value.trim() || '💬',
          color: document.getElementById('admFCatColor')?.value || '#38bdf8',
          order: (curFc.categories?.length || 0) + 1,
          minReadRole: document.getElementById('admFCatRead')?.value || 'guest',
          minPostRole: document.getElementById('admFCatPost')?.value || 'member',
          encrypted: Boolean(document.getElementById('admFCatEnc')?.checked),
          allowPolls: true, locked: false,
        };
        try {
          await c.saveConfigChange({ forumConfig: { ...curFc, categories: [...(curFc.categories || []), nextCat] }, commitMsg: `chore(forum): add category ${slug}` });
          catForm.reset(); toast('Раздел форума добавлен!'); renderAdminForumTab();
        } catch (err) { toast(err.message); }
      });
    }

    const limForm = document.getElementById('adminForumLimitsForm');
    if (limForm && !limForm.dataset.bound) {
      limForm.dataset.bound = '1';
      limForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const curCfg = c.getConfig?.() || {};
        const curFc = curCfg.forumConfig || { categories: [], limits: fState.limits, reactions: fState.reactions };
        const nextFc = {
          ...curFc,
          limits: {
            ...(curFc.limits || {}),
            maxTitleLength: Math.max(20, Number(document.getElementById('admForumMaxTitle')?.value || 140)),
            maxBodyLength: Math.max(200, Number(document.getElementById('admForumMaxBody')?.value || 15000)),
            postCooldownSeconds: Math.max(0, Number(document.getElementById('admForumCooldown')?.value ?? 10)),
            maxPostsPerHour: Math.max(0, Number(document.getElementById('admForumMaxPostsHour')?.value ?? 20)),
            uploadMinRole: ['member', 'trusted', 'moderator', 'admin'].includes(document.getElementById('admForumUploadRole')?.value) ? document.getElementById('admForumUploadRole').value : 'member',
            uploadCooldownSeconds: Math.max(0, Number(document.getElementById('admForumUploadCooldown')?.value ?? 15)),
            maxUploadsPerHour: Math.max(0, Number(document.getElementById('admForumMaxUploadsHour')?.value ?? 15)),
          },
          livePulseIntervalMs: Math.max(1500, Number(document.getElementById('admForumPulseMs')?.value || 3000)),
          reactions: (document.getElementById('admForumReactions')?.value || '👍 🔥 👀 ❤️ 🎯').trim().split(/\s+/).filter(Boolean).slice(0, 12),
        };
        try { await c.saveConfigChange({ forumConfig: nextFc, commitMsg: 'chore(forum): update limits' }); toast('Параметры форума сохранены!'); } catch (err) { toast(err.message); }
      });
    }

    const repEl = document.getElementById('adminForumReportsList');
    if (repEl) {
      try {
        const d = await forumApi('/api/forum/reports');
        const reps = d.reports || [];
        repEl.innerHTML = reps.length
          ? reps.map((r) => `
              <div class="panel-card" style="padding:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <div><strong>#${r.id}</strong> · <a class="link" href="#/forum/topic/${r.topicId}">Тема #${r.topicId}</a> · <span class="badge ${r.status === 'open' ? 'badge-orange' : 'badge-green'}">${esc(r.status)}</span>
                  <div class="muted" style="font-size:12px;">От @${esc(r.reporter)}: ${esc(r.reason)}</div>
                </div>
                ${r.status === 'open' ? `<div style="display:flex;gap:6px;"><button type="button" class="btn btn-primary btn-xs" data-res-rep="${r.id}" data-res-st="resolved">Решено</button><button type="button" class="btn btn-secondary btn-xs" data-res-rep="${r.id}" data-res-st="dismissed">Отклонить</button></div>` : ''}
              </div>
            `).join('')
          : '<div class="muted">Жалоб на сообщения форума нет.</div>';
        repEl.querySelectorAll('[data-res-rep]').forEach((b) => {
          b.addEventListener('click', async () => {
            try { await forumApi(`/api/forum/reports/${b.getAttribute('data-res-rep')}/resolve`, { method: 'POST', body: JSON.stringify({ status: b.getAttribute('data-res-st') }) }); toast('Статус обновлён'); renderAdminForumTab(); } catch (err) { toast(err.message); }
          });
        });
      } catch (err) { repEl.innerHTML = `<div class="muted">${esc(err.message)}</div>`; }
    }
  }

  function renderAdminWhitelistAndPolicy() {
    const c = getCtx();
    const cfg = c.getConfig?.() || {};
    const wl = Array.isArray(cfg.systemWhitelist) ? cfg.systemWhitelist : [];
    const pol = cfg.externalPolicy || {};
    const wlBox = document.getElementById('adminWhitelistList');
    if (wlBox) {
      wlBox.innerHTML = wl.map((item, idx) => {
        const id = typeof item === 'object' ? item.id : item;
        const lbl = typeof item === 'object' ? item.label : 'Системный ID';
        return `<div class="wl-chip"><code>${esc(id)}</code> <span>${esc(lbl || '')}</span> <button type="button" data-rm-wl="${idx}" title="Убрать">✕</button></div>`;
      }).join('') || '<span class="muted">Whitelist пуст.</span>';
      wlBox.querySelectorAll('[data-rm-wl]').forEach((b) => {
        b.addEventListener('click', async () => {
          const idx = Number(b.getAttribute('data-rm-wl'));
          const nextWl = wl.filter((_, i) => i !== idx);
          try { await c.saveConfigChange({ systemWhitelist: nextWl, commitMsg: 'chore(whitelist): remove ID' }); toast('ID удалён из Whitelist'); renderAdminWhitelistAndPolicy(); } catch (err) { toast(err.message); }
        });
      });
    }
    const wlForm = document.getElementById('adminAddWhitelistForm');
    if (wlForm && !wlForm.dataset.bound) {
      wlForm.dataset.bound = '1';
      wlForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const id = String(document.getElementById('admWlIdInput')?.value || '').replace(/\D/g, '');
        const label = String(document.getElementById('admWlLabelInput')?.value || '').trim() || 'Служебный аккаунт';
        if (!/^\d{4,15}$/.test(id)) { toast('Введите корректный Telegram ID (4–15 цифр)'); return; }
        const curWl = Array.isArray(c.getConfig?.()?.systemWhitelist) ? c.getConfig().systemWhitelist : [];
        if (curWl.some((x) => String(typeof x === 'object' ? x.id : x) === id)) { toast('Этот ID уже в Whitelist'); return; }
        try {
          await c.saveConfigChange({ systemWhitelist: [...curWl, { id, label }], commitMsg: `chore(whitelist): add ${id}` });
          wlForm.reset(); toast(`ID ${id} добавлен в Whitelist`); renderAdminWhitelistAndPolicy();
        } catch (err) { toast(err.message); }
      });
    }

    const setC = (id, v) => { const el = document.getElementById(id); if (el) el.checked = Boolean(v); };
    const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    setC('admPolAllowUnverified', pol.allowUnverifiedRequests !== false);
    setV('admPolConsensusMin', pol.consensusMinSources ?? 2);
    setV('admPolMinProofPct', pol.minProofPctForVerified ?? 80);
    setV('admPolMinReasonPct', pol.minReasonPctForVerified ?? 90);
    setC('admPolAntiPoison', pol.antiPoisonEnabled !== false);
    setV('admPolMaxDeltaAbs', pol.maxDeltaAbs ?? 500);
    setV('admPolMaxDeltaPct', pol.maxDeltaPct ?? 50);
    const polForm = document.getElementById('adminExtPolicyForm');
    if (polForm && !polForm.dataset.bound) {
      polForm.dataset.bound = '1';
      polForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const nextPol = {
          ...(c.getConfig?.()?.externalPolicy || {}),
          allowUnverifiedRequests: Boolean(document.getElementById('admPolAllowUnverified')?.checked),
          consensusMinSources: Math.max(2, Number(document.getElementById('admPolConsensusMin')?.value || 2)),
          minProofPctForVerified: Math.min(100, Math.max(0, Number(document.getElementById('admPolMinProofPct')?.value || 80))),
          minReasonPctForVerified: Math.min(100, Math.max(0, Number(document.getElementById('admPolMinReasonPct')?.value || 90))),
          antiPoisonEnabled: Boolean(document.getElementById('admPolAntiPoison')?.checked),
          maxDeltaAbs: Math.max(10, Number(document.getElementById('admPolMaxDeltaAbs')?.value || 500)),
          maxDeltaPct: Math.max(5, Number(document.getElementById('admPolMaxDeltaPct')?.value || 50)),
        };
        try { await c.saveConfigChange({ externalPolicy: nextPol, commitMsg: 'chore(policy): update externalPolicy' }); toast('Политика внешних баз сохранена!'); } catch (err) { toast(err.message); }
      });
    }
  }

  // ---- Live Event Subscriptions ----
  window.addEventListener('dm:live:forum', () => {
    const view = document.getElementById('view-forum');
    if (view && !view.classList.contains('hidden')) loadTopics();
  });
  window.addEventListener('dm:live:topic', (ev) => {
    const tid = Number(ev.detail?.topicId || 0);
    const view = document.getElementById('view-forum-topic');
    if (view && !view.classList.contains('hidden') && tid && tid === fState.currentTopicId) {
      const typingFocused = document.activeElement?.id === 'forumReplyTextarea';
      if (!typingFocused || !(fState.replyEditor?.getValue().trim())) {
        renderForumTopicView(tid);
      }
    }
  });
  window.addEventListener('dm:live:typing', (ev) => {
    const bar = document.getElementById('forumTypingBar');
    if (!bar || !ev.detail) return;
    if (ev.detail.scopeType === 'topic' && Number(ev.detail.scopeId) === fState.currentTopicId) {
      const users = Array.isArray(ev.detail.users) ? ev.detail.users : (ev.detail.user ? [ev.detail.user] : []);
      if (users.length) {
        bar.textContent = `${users.map((u) => `@${u.displayName || u.login}`).join(', ')} печатает...`;
        bar.classList.remove('hidden');
        setTimeout(() => { if (bar.textContent.includes('печатает')) bar.classList.add('hidden'); }, 4500);
      } else bar.classList.add('hidden');
    }
  });

  window.DM_FORUM = {
    renderForumListView,
    renderForumTopicView,
    renderForumCreateView,
    renderProfileView,
    renderAdminForumTab,
    renderAdminWhitelistAndPolicy,
    loadCategories,
    forumApi,
  };
})();
