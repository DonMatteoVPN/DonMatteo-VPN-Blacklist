/**
 * DonMatteo Eco System — VPN Blacklist v7.0.0
 * Serverless / Vercel Forum, Smart Live Pulse & Unified Inbox Handler
 * Self-contained inside `telegram-miniapp-server/lib/` (zero external deps).
 */
import crypto from 'node:crypto';
import {
  ROLE_RANK,
  getCallerRank,
  canReadCategory,
  canPostCategory,
  normalizeForumConfig,
  sanitizeTags,
  extractMentions,
  sanitizeAttachments,
  buildPollObject,
  formatPollForClient,
  formatReactionsForClient,
  toggleReactionInMap,
  makeCanonicalUserKey,
  sanitizeQuoteSnippet,
  escapeHtmlBasic,
  sealAesJson,
  openAesJson,
  computeTopicSummary,
  detectAllowedImage,
} from './forum-core.mjs';

const FORUM_INDEX_PATH = 'data/forum/index.json';
const FORUM_PRIVATE_ENC_PATH = 'data/forum/private.enc.json';
const FORUM_REPORTS_ENC_PATH = 'data/forum/reports.enc.json';
const INBOX_ENC_PATH = 'data/inbox-state.enc.json';
const AUDIT_ENC_PATH = 'data/audit-log.enc.json';

export function createForumHandler(deps) {
  const {
    readRepoJsonFile,
    writeRepoJsonFile,
    readUsersStore,
    readLinksStore,
    resolveAnyAuthenticatedCaller,
    resolveAccountPermissions,
    findPlatformBanRecord,
    sendPrivateReqTelegramDm,
    privateKeyBuf,
    getPortalUrl,
    getOnlineUsers,
    readJsonBody,
    ghRepoApi,
    githubRepo,
  } = deps;

  // Ephemeral in-memory live state (typing indicators + cooldowns)
  const typingMap = new Map(); // scopeKey -> Map(userKey -> { login, displayName, exp })
  const cooldownMap = new Map(); // userKey -> lastPostMs
  let lastMutationCursor = Date.now();
  const bumpCursor = () => { lastMutationCursor = Math.max(Date.now(), lastMutationCursor + 1); return lastMutationCursor; };

  const readConfig = async () => (await readRepoJsonFile('data/config.json', {})).data || {};
  const readPublicIndex = async () => {
    const res = await readRepoJsonFile(FORUM_INDEX_PATH, { version: 1, updatedAt: new Date().toISOString(), nextTopicId: 1, nextPostId: 1, topics: [] });
    const data = res.data || {};
    return {
      sha: res.sha,
      data: {
        version: 1,
        updatedAt: data.updatedAt || new Date().toISOString(),
        nextTopicId: Math.max(1, Number(data.nextTopicId || 1)),
        nextPostId: Math.max(1, Number(data.nextPostId || 1)),
        topics: Array.isArray(data.topics) ? data.topics : [],
      },
    };
  };
  const readPublicTopic = async (id) => {
    const res = await readRepoJsonFile(`data/forum/topics/${id}.json`, null);
    return { sha: res.sha, data: res.data };
  };
  const writePublicTopic = async (topic, sha, msg) => {
    await writeRepoJsonFile(`data/forum/topics/${topic.id}.json`, topic, sha, msg);
  };
  const readPrivateStore = async () => {
    const res = await readRepoJsonFile(FORUM_PRIVATE_ENC_PATH, null);
    const parsed = openAesJson(res.data, privateKeyBuf, { version: 1, nextTopicId: 900001, nextPostId: 900001, topics: [] });
    return {
      sha: res.sha,
      data: {
        version: 1,
        nextTopicId: Math.max(900001, Number(parsed?.nextTopicId || 900001)),
        nextPostId: Math.max(900001, Number(parsed?.nextPostId || 900001)),
        topics: Array.isArray(parsed?.topics) ? parsed.topics : [],
      },
    };
  };
  const writePrivateStore = async (store, sha, msg) => {
    await writeRepoJsonFile(FORUM_PRIVATE_ENC_PATH, sealAesJson(store, privateKeyBuf), sha, msg);
  };
  const readReportsStore = async () => {
    const res = await readRepoJsonFile(FORUM_REPORTS_ENC_PATH, null);
    const parsed = openAesJson(res.data, privateKeyBuf, { version: 1, nextId: 1, items: [] });
    return {
      sha: res.sha,
      data: { version: 1, nextId: Math.max(1, Number(parsed?.nextId || 1)), items: Array.isArray(parsed?.items) ? parsed.items : [] },
    };
  };
  const writeReportsStore = async (store, sha, msg) => {
    await writeRepoJsonFile(FORUM_REPORTS_ENC_PATH, sealAesJson(store, privateKeyBuf), sha, msg);
  };
  const readInboxStore = async () => {
    const res = await readRepoJsonFile(INBOX_ENC_PATH, null);
    const parsed = openAesJson(res.data, privateKeyBuf, { version: 1, syncVersion: 1, events: [], userStates: {}, rateLimits: {} });
    return {
      sha: res.sha,
      data: {
        version: 1,
        syncVersion: Math.max(1, Number(parsed?.syncVersion || 1)),
        events: Array.isArray(parsed?.events) ? parsed.events : [],
        userStates: parsed?.userStates && typeof parsed.userStates === 'object' ? parsed.userStates : {},
        rateLimits: parsed?.rateLimits && typeof parsed.rateLimits === 'object' ? parsed.rateLimits : {},
      },
    };
  };
  const writeInboxStore = async (store, sha, msg) => {
    // Cap stored events to latest 400 to keep encrypted JSON compact & fast
    if (store.events.length > 400) store.events = store.events.slice(-400);
    await writeRepoJsonFile(INBOX_ENC_PATH, sealAesJson(store, privateKeyBuf), sha, msg);
  };

  // Persistent cross-instance rate limiter (stored AES-256-GCM encrypted in inbox-state.enc.json)
  async function checkPersistentRateLimit(userKey, bucket, { cooldownSec = 0, maxPerHour = 0, isAdmin = false } = {}) {
    if (isAdmin) return { ok: true, record: async () => {} };
    const now = Date.now();
    const hourCut = now - 3600_000;
    const { data: inbox } = await readInboxStore();
    const userBuckets = inbox.rateLimits[userKey] && typeof inbox.rateLimits[userKey] === 'object' ? inbox.rateLimits[userKey] : {};
    const rawArr = Array.isArray(userBuckets[bucket]) ? userBuckets[bucket].map(Number).filter((ts) => ts >= hourCut) : [];
    const memKey = `${bucket}:${userKey}`;
    const memLast = cooldownMap.get(memKey) || 0;
    const lastTs = Math.max(memLast, rawArr.length ? Math.max(...rawArr) : 0);

    if (cooldownSec > 0 && lastTs > 0 && now - lastTs < cooldownSec * 1000) {
      const waitSec = Math.max(1, Math.ceil((cooldownSec * 1000 - (now - lastTs)) / 1000));
      return { ok: false, status: 429, error: `Подождите ${waitSec} сек. перед следующим действием.` };
    }
    if (maxPerHour > 0 && rawArr.length >= maxPerHour) {
      return { ok: false, status: 429, error: `Превышен почасовой лимит (${maxPerHour}/ч). Попробуйте позже.` };
    }

    return {
      ok: true,
      record: async () => {
        const tsNow = Date.now();
        cooldownMap.set(memKey, tsNow);
        try {
          const { data: cur, sha } = await readInboxStore();
          const cut = tsNow - 3600_000;
          const nextRl = {};
          for (const [uk, bObj] of Object.entries(cur.rateLimits || {})) {
            if (!bObj || typeof bObj !== 'object') continue;
            const cleaned = {};
            for (const [bk, arr] of Object.entries(bObj)) {
              const filtered = (Array.isArray(arr) ? arr : []).map(Number).filter((x) => x >= cut);
              if (filtered.length) cleaned[bk] = filtered.slice(-200);
            }
            if (Object.keys(cleaned).length) nextRl[uk] = cleaned;
          }
          if (!nextRl[userKey]) nextRl[userKey] = {};
          nextRl[userKey][bucket] = [...(nextRl[userKey][bucket] || []), tsNow].slice(-200);
          cur.rateLimits = nextRl;
          await writeInboxStore(cur, sha, `chore(ratelimit): update ${bucket}`);
        } catch {}
      },
    };
  }

  const readAuditStore = async () => {
    const res = await readRepoJsonFile(AUDIT_ENC_PATH, null);
    const parsed = openAesJson(res.data, privateKeyBuf, { version: 1, nextId: 1, items: [] });
    return {
      sha: res.sha,
      data: { version: 1, nextId: Math.max(1, Number(parsed?.nextId || 1)), items: Array.isArray(parsed?.items) ? parsed.items : [] },
    };
  };
  const writeAuditStore = async (store, sha, msg) => {
    if (store.items.length > 500) store.items = store.items.slice(-500);
    await writeRepoJsonFile(AUDIT_ENC_PATH, sealAesJson(store, privateKeyBuf), sha, msg);
  };
  async function recordAuditEntry({ actor = 'system', action = 'event', target = '', summary = '', meta = {} } = {}) {
    try {
      const { data: st, sha } = await readAuditStore();
      st.items.push({ id: st.nextId++, actor: String(actor || 'system'), action: String(action || 'event'), target: String(target || ''), summary: String(summary || '').slice(0, 400), meta: meta || {}, createdAt: new Date().toISOString() });
      await writeAuditStore(st, sha, `chore(audit): ${action}`);
    } catch {}
  }

  async function emitInboxEvents(newEvents, dmTargets = []) {
    if (!newEvents.length) return;
    try {
      const { data: inbox, sha } = await readInboxStore();
      inbox.syncVersion += 1;
      for (const ev of newEvents) {
        if (!ev.key) ev.key = `ev_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        if (!inbox.events.some((x) => x.key === ev.key)) {
          inbox.events.push({ ...ev, at: ev.at || new Date().toISOString() });
        }
      }
      await writeInboxStore(inbox, sha, 'chore(inbox): record live forum notifications');
    } catch (err) {
      console.error('[INBOX] emit failed:', err?.message);
    }
    if (dmTargets.length && typeof sendPrivateReqTelegramDm === 'function') {
      const notifStore = (await readRepoJsonFile('data/notifications.json', { subscribers: {} })).data || { subscribers: {} };
      const { store: links } = await readLinksStore().catch(() => ({ store: { byGithub: {}, byTelegram: {} } }));
      for (const dm of dmTargets) {
        const keyLow = String(dm.targetKey || '').replace(/^@+/, '').trim().toLowerCase();
        if (!keyLow) continue;
        let chatId = '';
        const tgMatch = keyLow.match(/^(?:tg:)?(\d{5,15})$/);
        if (tgMatch) chatId = tgMatch[1];
        if (!chatId) {
          const subHit = Object.entries(notifStore.subscribers || {}).find(([k]) => k.toLowerCase() === keyLow)?.[1];
          if (subHit?.chatId) chatId = String(subHit.chatId);
        }
        if (!chatId) {
          const lnk = Object.entries(links.byGithub || {}).find(([k]) => k.toLowerCase() === keyLow)?.[1];
          if (lnk?.telegramId) chatId = String(lnk.telegramId);
        }
        if (chatId) {
          await sendPrivateReqTelegramDm(chatId, { text: dm.text, routeHash: dm.routeHash || '#/forum', buttonText: dm.buttonText || 'Открыть форум ↗' }).catch(() => {});
        }
      }
    }
  }

  async function resolveTopicRecord(topicId) {
    const id = Number(topicId);
    if (!Number.isInteger(id) || id <= 0) return null;
    if (id >= 900001) {
      const { data: priv, sha } = await readPrivateStore();
      const idx = priv.topics.findIndex((t) => Number(t.id) === id && !t.deleted);
      if (idx < 0) return null;
      return { isPrivate: true, topic: priv.topics[idx], privStore: priv, privSha: sha, privIdx: idx };
    }
    const { data: pub, sha } = await readPublicTopic(id);
    if (!pub || pub.deleted) return null;
    return { isPrivate: false, topic: pub, pubSha: sha };
  }

  function formatTopicForClient(topic, viewerKey, viewerCanMod) {
    const posts = (Array.isArray(topic.posts) ? topic.posts : [])
      .filter((p) => !p.deleted || viewerCanMod)
      .map((p) => ({
        id: Number(p.id),
        number: Number(p.number || 1),
        author: p.author,
        authorDisplay: p.authorDisplay || p.author,
        authorAvatar: p.authorAvatar || '',
        authorRoleId: p.authorRoleId || null,
        body: p.deleted ? '[Сообщение удалено модератором]' : p.body,
        deleted: Boolean(p.deleted),
        attachments: p.deleted ? [] : (p.attachments || []),
        replyToPostId: p.replyToPostId || null,
        replyToAuthor: p.replyToAuthor || '',
        replyToSnippet: p.replyToSnippet || '',
        reactions: formatReactionsForClient(p.reactions, viewerKey),
        isSolution: Number(topic.solvedPostId) === Number(p.id),
        editedAt: p.editedAt || null,
        createdAt: p.createdAt,
      }));
    return {
      ...computeTopicSummary(topic, viewerKey),
      body: topic.body,
      attachments: Array.isArray(topic.attachments) ? topic.attachments : [],
      reactions: formatReactionsForClient(topic.reactions, viewerKey),
      poll: formatPollForClient(topic.poll, viewerKey),
      posts,
      editedAt: topic.editedAt || null,
    };
  }

  async function requireAuthOr401(req) {
    const caller = await resolveAnyAuthenticatedCaller(req);
    if (!caller) return { err: [401, { ok: false, error: 'Требуется авторизация (Telegram или GitHub)' }] };
    const usersStore = await readUsersStore().catch(() => ({ bans: {} }));
    const ban = findPlatformBanRecord(usersStore.bans, [caller.linkedGithub, caller.login, caller.rawLogin, caller.telegramId, caller.telegramId ? `tg:${caller.telegramId}` : '']);
    if (ban) return { err: [403, { ok: false, error: `Ваш аккаунт заблокирован: ${ban.reason || 'доступ ограничен'}` }] };
    const perms = await resolveAccountPermissions(caller.permTarget);
    return { caller, perms, userKey: makeCanonicalUserKey(caller) };
  }

  async function optionalAuth(req) {
    const caller = await resolveAnyAuthenticatedCaller(req).catch(() => null);
    if (!caller) return { caller: null, perms: {}, userKey: '' };
    const perms = await resolveAccountPermissions(caller.permTarget).catch(() => ({}));
    return { caller, perms, userKey: makeCanonicalUserKey(caller) };
  }

  async function handle(req, res, url, send, corsHeaders = {}) {
    const p = url.pathname;
    const isForum = p.startsWith('/api/forum/');
    const isLive = p.startsWith('/api/live/');
    const isInbox = p.startsWith('/api/notifications/inbox');
    const isAudit = p === '/api/admin/audit-log';
    if (!isForum && !isLive && !isInbox && !isAudit) return false;

    // ------------------------------------------------------------------------
    // LIVE PULSE & TYPING
    // ------------------------------------------------------------------------
    if (p === '/api/live/typing' && req.method === 'POST') {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      const body = await readJsonBody(req, 8 * 1024);
      const scopeType = body?.scopeType === 'case' ? 'case' : 'topic';
      const scopeId = String(body?.scopeId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
      if (!scopeId) { send(400, { ok: false, error: 'scopeId required' }); return true; }
      const cfg = normalizeForumConfig(await readConfig());
      const sk = `${scopeType}:${scopeId}`;
      if (!typingMap.has(sk)) typingMap.set(sk, new Map());
      typingMap.get(sk).set(auth.userKey, { login: auth.caller.login, displayName: auth.caller.displayName || auth.caller.login, exp: Date.now() + cfg.typingTtlMs });
      send(200, { ok: true, cursor: bumpCursor() });
      return true;
    }

    if (p === '/api/live/pulse' && req.method === 'GET') {
      const { caller, perms, userKey } = await optionalAuth(req);
      const since = Number(url.searchParams.get('since') || 0);
      const topicId = Number(url.searchParams.get('topicId') || 0);
      const now = Date.now();
      const online = typeof getOnlineUsers === 'function' ? getOnlineUsers() : [];

      const typingUsers = [];
      if (topicId) {
        const tm = typingMap.get(`topic:${topicId}`);
        if (tm) {
          for (const [k, v] of tm.entries()) {
            if (v.exp <= now) tm.delete(k);
            else if (k !== userKey) typingUsers.push({ login: v.login, displayName: v.displayName });
          }
        }
      }
      const caseId = String(url.searchParams.get('caseId') || '').replace(/\D/g, '');
      if (caseId) {
        const cm = typingMap.get(`case:${caseId}`);
        if (cm) {
          for (const [k, v] of cm.entries()) {
            if (v.exp <= now) cm.delete(k);
            else if (k !== userKey) typingUsers.push({ login: v.login, displayName: v.displayName });
          }
        }
      }

      const { data: pubIdx } = await readPublicIndex();
      let inboxUnreadCount = 0;
      let readSyncVersion = 1;
      let inboxDelta = [];
      if (caller && userKey) {
        const { data: inbox } = await readInboxStore();
        const uState = inbox.userStates[userKey] || { readKeys: [], dismissedKeys: [], version: 1 };
        const readSet = new Set(uState.readKeys || []);
        const disSet = new Set(uState.dismissedKeys || []);
        readSyncVersion = Number(uState.version || inbox.syncVersion || 1);
        const mine = inbox.events.filter((ev) => ev && ev.targetKey === userKey && !disSet.has(ev.key));
        inboxUnreadCount = mine.filter((ev) => !readSet.has(ev.key)).length;
        inboxDelta = mine.filter((ev) => !since || Date.parse(ev.at || '') >= since).slice(-20).map((ev) => ({ ...ev, read: readSet.has(ev.key) }));
      }

      let topicUpdatedAt = null;
      if (topicId) {
        const rec = await resolveTopicRecord(topicId);
        if (rec) {
          const fc = normalizeForumConfig(await readConfig());
          const cat = fc.categories.find((c) => c.id === rec.topic.categoryId);
          if (cat && canReadCategory(cat, caller, perms)) {
            topicUpdatedAt = rec.topic.updatedAt || rec.topic.createdAt;
          }
        }
      }

      const etagPayload = `${pubIdx.updatedAt}|${topicUpdatedAt || ''}|${inboxUnreadCount}|${readSyncVersion}|${typingUsers.map((x) => x.login).join(',')}|${online.length}`;
      const etag = `W/"${crypto.createHash('sha1').update(etagPayload).digest('hex').slice(0, 16)}"`;
      const pulseHeaders = { ...corsHeaders, 'ETag': etag, 'Access-Control-Expose-Headers': 'ETag' };
      if (req.headers['if-none-match'] === etag && !typingUsers.length) {
        res.writeHead(304, pulseHeaders);
        res.end();
        return true;
      }

      const payload = {
        ok: true,
        cursor: Math.max(lastMutationCursor, now),
        forumUpdatedAt: pubIdx.updatedAt,
        topicUpdatedAt,
        typingUsers,
        onlineCount: online.length,
        onlineUsers: online.slice(0, 30),
        inboxUnreadCount,
        inboxDelta,
        readSyncVersion,
      };
      res.writeHead(200, { ...pulseHeaders, 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(payload));
      return true;
    }

    // ------------------------------------------------------------------------
    // UNIFIED INBOX & READ-SYNC
    // ------------------------------------------------------------------------
    if (p === '/api/notifications/inbox' && req.method === 'GET') {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      const { data: inbox } = await readInboxStore();
      const uState = inbox.userStates[auth.userKey] || { readKeys: [], dismissedKeys: [], version: 1 };
      const readSet = new Set(uState.readKeys || []);
      const disSet = new Set(uState.dismissedKeys || []);
      const items = inbox.events
        .filter((ev) => ev && (ev.targetKey === auth.userKey || (ev.targetRole === 'moderator' && (auth.perms.canModerateForum || auth.perms.canManageRoles))) && !disSet.has(ev.key))
        .sort((a, b) => (Date.parse(b.at || '') || 0) - (Date.parse(a.at || '') || 0))
        .slice(0, 120)
        .map((ev) => ({ ...ev, read: readSet.has(ev.key) }));
      send(200, { ok: true, items, unreadCount: items.filter((x) => !x.read).length, readSyncVersion: Number(uState.version || 1) });
      return true;
    }

    if (p === '/api/notifications/inbox/read' && req.method === 'POST') {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      const body = await readJsonBody(req, 64 * 1024);
      const { data: inbox, sha } = await readInboxStore();
      const uState = inbox.userStates[auth.userKey] || { readKeys: [], dismissedKeys: [], version: 1 };
      const readSet = new Set(uState.readKeys || []);
      if (body?.markAll) {
        for (const ev of inbox.events) {
          if (ev && (ev.targetKey === auth.userKey || (ev.targetRole === 'moderator' && (auth.perms.canModerateForum || auth.perms.canManageRoles)))) {
            readSet.add(ev.key);
          }
        }
      } else {
        for (const k of (Array.isArray(body?.keys) ? body.keys : [])) {
          if (k) readSet.add(String(k));
        }
      }
      uState.readKeys = Array.from(readSet).slice(-500);
      uState.version = Number(uState.version || 1) + 1;
      inbox.userStates[auth.userKey] = uState;
      inbox.syncVersion += 1;
      await writeInboxStore(inbox, sha, `chore(inbox): read sync for ${auth.userKey}`);
      bumpCursor();
      send(200, { ok: true, readSyncVersion: uState.version, readKeys: uState.readKeys });
      return true;
    }

    if (p === '/api/notifications/inbox/dismiss' && req.method === 'POST') {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      const body = await readJsonBody(req, 64 * 1024);
      const { data: inbox, sha } = await readInboxStore();
      const uState = inbox.userStates[auth.userKey] || { readKeys: [], dismissedKeys: [], version: 1 };
      const readSet = new Set(uState.readKeys || []);
      const disSet = new Set(uState.dismissedKeys || []);
      if (body?.clearRead) {
        for (const k of readSet) disSet.add(k);
      } else {
        for (const k of (Array.isArray(body?.keys) ? body.keys : [])) {
          if (k) disSet.add(String(k));
        }
      }
      uState.dismissedKeys = Array.from(disSet).slice(-500);
      uState.version = Number(uState.version || 1) + 1;
      inbox.userStates[auth.userKey] = uState;
      inbox.syncVersion += 1;
      await writeInboxStore(inbox, sha, `chore(inbox): dismiss sync for ${auth.userKey}`);
      bumpCursor();
      send(200, { ok: true, readSyncVersion: uState.version, dismissedKeys: uState.dismissedKeys });
      return true;
    }

    // ------------------------------------------------------------------------
    // FORUM CATEGORIES
    // ------------------------------------------------------------------------
    const fc = normalizeForumConfig(await readConfig());
    if (p === '/api/forum/categories' && req.method === 'GET') {
      const { caller, perms } = await optionalAuth(req);
      const { data: pubIdx } = await readPublicIndex();
      let privTopics = [];
      if (caller && (perms.canAccessPrivateForum || getCallerRank(caller, perms) >= ROLE_RANK.trusted)) {
        privTopics = (await readPrivateStore()).data.topics.filter((t) => !t.deleted);
      }
      const counts = new Map();
      const lastMap = new Map();
      for (const t of [...pubIdx.topics, ...privTopics.map((x) => computeTopicSummary(x, ''))]) {
        if (!t || t.deleted) continue;
        counts.set(t.categoryId, (counts.get(t.categoryId) || 0) + 1);
        const cur = lastMap.get(t.categoryId);
        if (!cur || (Date.parse(t.lastPostAt || '') || 0) > (Date.parse(cur.lastPostAt || '') || 0)) {
          lastMap.set(t.categoryId, { id: t.id, title: t.title, lastPostAt: t.lastPostAt, lastPostAuthor: t.lastPostAuthor });
        }
      }
      const visibleCats = fc.categories
        .filter((c) => canReadCategory(c, caller, perms))
        .map((c) => ({
          ...c,
          canPost: canPostCategory(c, caller, perms),
          topicCount: counts.get(c.id) || 0,
          lastTopic: lastMap.get(c.id) || null,
        }));
      send(200, { ok: true, enabled: fc.enabled, categories: visibleCats, limits: fc.limits, reactions: fc.reactions, livePulseIntervalMs: fc.livePulseIntervalMs });
      return true;
    }

    // ------------------------------------------------------------------------
    // FORUM TOPICS LIST & CREATE
    // ------------------------------------------------------------------------
    if (p === '/api/forum/topics' && req.method === 'GET') {
      const { caller, perms, userKey } = await optionalAuth(req);
      const category = String(url.searchParams.get('category') || '').trim();
      const tag = String(url.searchParams.get('tag') || '').trim().toLowerCase();
      const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
      const sort = String(url.searchParams.get('sort') || 'active').toLowerCase();
      const author = String(url.searchParams.get('author') || '').trim().toLowerCase();
      const bookmarked = url.searchParams.get('bookmarked') === '1';
      const solved = url.searchParams.get('solved') === '1';
      const page = Math.max(1, Number(url.searchParams.get('page') || 1));
      const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || 20)));

      const catMap = new Map(fc.categories.map((c) => [c.id, c]));
      const { data: pubIdx } = await readPublicIndex();
      let items = pubIdx.topics.filter((t) => {
        if (!t || t.deleted) return false;
        const cat = catMap.get(t.categoryId);
        return cat ? canReadCategory(cat, caller, perms) : true;
      });
      if (caller && (perms.canAccessPrivateForum || getCallerRank(caller, perms) >= ROLE_RANK.trusted)) {
        const priv = (await readPrivateStore()).data;
        const privSummaries = priv.topics
          .filter((t) => t && !t.deleted && canReadCategory(catMap.get(t.categoryId), caller, perms))
          .map((t) => computeTopicSummary(t, userKey));
        items = [...items, ...privSummaries];
      }

      if (category && category !== 'all') items = items.filter((t) => t.categoryId === category);
      if (tag) items = items.filter((t) => Array.isArray(t.tags) && t.tags.includes(tag));
      if (author) items = items.filter((t) => String(t.author || '').toLowerCase() === author);
      if (bookmarked) items = items.filter((t) => t.bookmarked);
      if (solved) items = items.filter((t) => Boolean(t.solvedPostId));
      if (q) {
        items = items.filter((t) =>
          `${t.title} ${t.excerpt} ${(t.tags || []).join(' ')} ${t.author}`.toLowerCase().includes(q)
        );
      }

      items.sort((a, b) => {
        if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
        if (sort === 'new') return (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0);
        if (sort === 'popular') return (Number(b.reactionCount || 0) * 3 + Number(b.replyCount || 0) * 2 + Number(b.viewCount || 0) * 0.1) - (Number(a.reactionCount || 0) * 3 + Number(a.replyCount || 0) * 2 + Number(a.viewCount || 0) * 0.1);
        if (sort === 'unanswered') return (a.replyCount === 0 ? -1 : 1) - (b.replyCount === 0 ? -1 : 1) || ((Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0));
        return (Date.parse(b.lastPostAt || b.updatedAt || '') || 0) - (Date.parse(a.lastPostAt || a.updatedAt || '') || 0);
      });

      const total = items.length;
      const start = (page - 1) * limit;
      send(200, { ok: true, total, page, limit, topics: items.slice(start, start + limit) });
      return true;
    }

    if (p === '/api/forum/topics' && req.method === 'POST') {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      const body = await readJsonBody(req, 512 * 1024);
      const catId = String(body?.categoryId || '').trim();
      const cat = fc.categories.find((c) => c.id === catId);
      if (!cat) { send(400, { ok: false, error: 'Категория не найдена' }); return true; }
      if (!canPostCategory(cat, auth.caller, auth.perms)) {
        send(403, { ok: false, error: 'Недостаточно прав для создания тем в этом разделе' });
        return true;
      }

      const rlTopic = await checkPersistentRateLimit(auth.userKey, 'posts', {
        cooldownSec: Number(fc.limits.postCooldownSeconds ?? 10),
        maxPerHour: Number(fc.limits.maxPostsPerHour ?? 20),
        isAdmin: Boolean(auth.perms.canManageRoles),
      });
      if (!rlTopic.ok) {
        send(rlTopic.status, { ok: false, error: rlTopic.error });
        return true;
      }

      const title = String(body?.title || '').trim().slice(0, fc.limits.maxTitleLength);
      const textBody = String(body?.body || '').trim().slice(0, fc.limits.maxBodyLength);
      if (title.length < 3 || textBody.length < 3) {
        send(400, { ok: false, error: 'Заголовок и текст темы должны содержать минимум 3 символа.' });
        return true;
      }

      const nowIso = new Date().toISOString();
      const tags = sanitizeTags(body?.tags, fc.limits.maxTagsPerTopic);
      const attachments = sanitizeAttachments(body?.attachments, fc.limits.maxAttachmentsPerPost);
      const poll = cat.allowPolls ? buildPollObject(body?.poll, fc.limits.maxPollOptions) : null;

      let createdTopic = null;
      if (cat.encrypted) {
        const { data: priv, sha } = await readPrivateStore();
        const newId = priv.nextTopicId++;
        createdTopic = {
          id: newId, categoryId: cat.id, encrypted: true, title, body: textBody, tags, attachments, poll,
          author: auth.userKey, authorDisplay: auth.caller.displayName || auth.caller.login,
          authorAvatar: auth.caller.avatar_url || '', authorRoleId: auth.perms.roleId || null,
          pinned: false, locked: false, solvedPostId: null, deleted: false,
          reactions: {}, viewCount: 0, bookmarks: [], watches: [auth.userKey], posts: [],
          createdAt: nowIso, updatedAt: nowIso,
        };
        priv.topics.push(createdTopic);
        await writePrivateStore(priv, sha, `chore(forum-private): create topic #${newId}`);
      } else {
        const { data: pubIdx, sha: idxSha } = await readPublicIndex();
        const newId = pubIdx.nextTopicId++;
        createdTopic = {
          id: newId, categoryId: cat.id, encrypted: false, title, body: textBody, tags, attachments, poll,
          author: auth.userKey, authorDisplay: auth.caller.displayName || auth.caller.login,
          authorAvatar: auth.caller.avatar_url || '', authorRoleId: auth.perms.roleId || null,
          pinned: false, locked: false, solvedPostId: null, deleted: false,
          reactions: {}, viewCount: 0, bookmarks: [], watches: [auth.userKey], posts: [],
          createdAt: nowIso, updatedAt: nowIso,
        };
        await writePublicTopic(createdTopic, null, `feat(forum): new topic #${newId} by @${auth.caller.login}`);
        pubIdx.topics.unshift(computeTopicSummary(createdTopic, ''));
        pubIdx.updatedAt = nowIso;
        await writeRepoJsonFile(FORUM_INDEX_PATH, pubIdx, idxSha, `chore(forum): index topic #${newId}`);
      }

      await rlTopic.record();
      bumpCursor();

      const mentions = extractMentions(textBody).filter((m) => m !== auth.userKey);
      const events = mentions.map((m) => ({
        key: `forum_mention:${createdTopic.id}:t:${m}`,
        kind: 'forumMention',
        targetKey: m,
        badge: 'Упоминание',
        title: `@${auth.caller.displayName || auth.caller.login} упомянул вас в теме «${title.slice(0, 80)}»`,
        body: textBody.slice(0, 140),
        route: `/forum/topic/${createdTopic.id}`,
      }));
      const dms = mentions.map((m) => ({
        targetKey: m,
        routeHash: `#/forum/topic/${createdTopic.id}`,
        buttonText: 'Открыть тему ↗',
        text: `🔔 <b>Вас упомянули на форуме</b>\n<blockquote><b>Тема:</b> ${escapeHtmlBasic(title)}\n<b>От:</b> <code>@${escapeHtmlBasic(auth.caller.login)}</code></blockquote>\n<blockquote><i>${escapeHtmlBasic(textBody.slice(0, 220))}</i></blockquote>`,
      }));
      await emitInboxEvents(events, dms);

      send(200, { ok: true, topic: formatTopicForClient(createdTopic, auth.userKey, Boolean(auth.perms.canModerateForum || auth.perms.canManageRoles)) });
      return true;
    }

    // ------------------------------------------------------------------------
    // SINGLE TOPIC GET / PATCH & POSTS
    // ------------------------------------------------------------------------
    const mTopicPosts = p.match(/^\/api\/forum\/topics\/(\d+)\/posts$/);
    if (mTopicPosts && req.method === 'POST') {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      const rec = await resolveTopicRecord(mTopicPosts[1]);
      if (!rec) { send(404, { ok: false, error: 'Тема не найдена' }); return true; }
      const cat = fc.categories.find((c) => c.id === rec.topic.categoryId);
      if (!cat || !canReadCategory(cat, auth.caller, auth.perms)) { send(403, { ok: false, error: 'Нет доступа к разделу' }); return true; }
      if (rec.topic.locked && !auth.perms.canModerateForum && !auth.perms.canManageRoles) {
        send(403, { ok: false, error: 'Тема закрыта модератором' });
        return true;
      }

      const rlPost = await checkPersistentRateLimit(auth.userKey, 'posts', {
        cooldownSec: Number(fc.limits.postCooldownSeconds ?? 10),
        maxPerHour: Number(fc.limits.maxPostsPerHour ?? 20),
        isAdmin: Boolean(auth.perms.canManageRoles),
      });
      if (!rlPost.ok) {
        send(rlPost.status, { ok: false, error: rlPost.error });
        return true;
      }

      const body = await readJsonBody(req, 256 * 1024);
      const textBody = String(body?.body || '').trim().slice(0, fc.limits.maxBodyLength);
      if (!textBody) { send(400, { ok: false, error: 'Текст ответа не может быть пустым' }); return true; }
      const nowIso = new Date().toISOString();
      const attachments = sanitizeAttachments(body?.attachments, fc.limits.maxAttachmentsPerPost);

      let replyTo = null;
      if (body?.replyToPostId) {
        replyTo = (rec.topic.posts || []).find((x) => Number(x.id) === Number(body.replyToPostId)) || null;
      }

      let newPost = null;
      if (rec.isPrivate) {
        const pid = rec.privStore.nextPostId++;
        newPost = {
          id: pid, number: (rec.topic.posts || []).length + 1,
          author: auth.userKey, authorDisplay: auth.caller.displayName || auth.caller.login,
          authorAvatar: auth.caller.avatar_url || '', authorRoleId: auth.perms.roleId || null,
          body: textBody, attachments,
          replyToPostId: replyTo ? Number(replyTo.id) : null,
          replyToAuthor: replyTo ? (replyTo.authorDisplay || replyTo.author) : '',
          replyToSnippet: replyTo ? sanitizeQuoteSnippet(replyTo.body) : '',
          reactions: {}, deleted: false, createdAt: nowIso,
        };
        rec.topic.posts = Array.isArray(rec.topic.posts) ? rec.topic.posts : [];
        rec.topic.posts.push(newPost);
        rec.topic.updatedAt = nowIso;
        await writePrivateStore(rec.privStore, rec.privSha, `chore(forum-private): reply #${pid} in #${rec.topic.id}`);
      } else {
        const { data: pubIdx, sha: idxSha } = await readPublicIndex();
        const pid = pubIdx.nextPostId++;
        newPost = {
          id: pid, number: (rec.topic.posts || []).length + 1,
          author: auth.userKey, authorDisplay: auth.caller.displayName || auth.caller.login,
          authorAvatar: auth.caller.avatar_url || '', authorRoleId: auth.perms.roleId || null,
          body: textBody, attachments,
          replyToPostId: replyTo ? Number(replyTo.id) : null,
          replyToAuthor: replyTo ? (replyTo.authorDisplay || replyTo.author) : '',
          replyToSnippet: replyTo ? sanitizeQuoteSnippet(replyTo.body) : '',
          reactions: {}, deleted: false, createdAt: nowIso,
        };
        rec.topic.posts = Array.isArray(rec.topic.posts) ? rec.topic.posts : [];
        rec.topic.posts.push(newPost);
        rec.topic.updatedAt = nowIso;
        await writePublicTopic(rec.topic, rec.pubSha, `feat(forum): reply #${pid} in topic #${rec.topic.id}`);
        const sum = computeTopicSummary(rec.topic, '');
        const idxPos = pubIdx.topics.findIndex((t) => Number(t.id) === Number(rec.topic.id));
        if (idxPos >= 0) pubIdx.topics[idxPos] = sum; else pubIdx.topics.unshift(sum);
        pubIdx.updatedAt = nowIso;
        await writeRepoJsonFile(FORUM_INDEX_PATH, pubIdx, idxSha, `chore(forum): update index for #${rec.topic.id}`);
      }

      await rlPost.record();
      bumpCursor();

      const notifyTargets = new Set();
      if (rec.topic.author && rec.topic.author !== auth.userKey) notifyTargets.add(rec.topic.author);
      for (const w of (rec.topic.watches || [])) { if (w && w !== auth.userKey) notifyTargets.add(w); }
      if (replyTo?.author && replyTo.author !== auth.userKey) notifyTargets.add(replyTo.author);
      const mentions = extractMentions(textBody).filter((m) => m !== auth.userKey);
      const events = [];
      const dms = [];
      for (const tgt of notifyTargets) {
        const isMention = mentions.includes(tgt);
        events.push({
          key: `forum_reply:${rec.topic.id}:${newPost.id}:${tgt}`,
          kind: isMention ? 'forumMention' : 'forumReply',
          targetKey: tgt,
          badge: isMention ? 'Упоминание' : 'Ответ в теме',
          title: `@${auth.caller.displayName || auth.caller.login} ответил в теме «${rec.topic.title.slice(0, 80)}»`,
          body: textBody.slice(0, 140),
          route: `/forum/topic/${rec.topic.id}#post-${newPost.id}`,
        });
        dms.push({
          targetKey: tgt,
          routeHash: `#/forum/topic/${rec.topic.id}#post-${newPost.id}`,
          buttonText: 'Открыть ответ ↗',
          text: `${isMention ? '🔔 <b>Вас упомянули в ответе на форуме</b>' : '💬 <b>Новый ответ на форуме</b>'}\n<blockquote><b>Тема:</b> ${escapeHtmlBasic(rec.topic.title)}\n<b>От:</b> <code>@${escapeHtmlBasic(auth.caller.login)}</code></blockquote>\n<blockquote><i>${escapeHtmlBasic(textBody.slice(0, 220))}</i></blockquote>`,
        });
      }
      for (const m of mentions) {
        if (notifyTargets.has(m)) continue;
        events.push({
          key: `forum_mention:${rec.topic.id}:${newPost.id}:${m}`,
          kind: 'forumMention',
          targetKey: m,
          badge: 'Упоминание',
          title: `@${auth.caller.displayName || auth.caller.login} упомянул вас в «${rec.topic.title.slice(0, 80)}»`,
          body: textBody.slice(0, 140),
          route: `/forum/topic/${rec.topic.id}#post-${newPost.id}`,
        });
        dms.push({
          targetKey: m,
          routeHash: `#/forum/topic/${rec.topic.id}#post-${newPost.id}`,
          buttonText: 'Открыть ответ ↗',
          text: `🔔 <b>Вас упомянули на форуме</b>\n<blockquote><b>Тема:</b> ${escapeHtmlBasic(rec.topic.title)}\n<b>От:</b> <code>@${escapeHtmlBasic(auth.caller.login)}</code></blockquote>\n<blockquote><i>${escapeHtmlBasic(textBody.slice(0, 220))}</i></blockquote>`,
        });
      }
      await emitInboxEvents(events, dms);

      send(200, { ok: true, post: { ...newPost, reactions: {}, isSolution: false } });
      return true;
    }

    const mTopic = p.match(/^\/api\/forum\/topics\/(\d+)$/);
    if (mTopic && req.method === 'GET') {
      const { caller, perms, userKey } = await optionalAuth(req);
      const rec = await resolveTopicRecord(mTopic[1]);
      if (!rec) { send(404, { ok: false, error: 'Тема не найдена' }); return true; }
      const cat = fc.categories.find((c) => c.id === rec.topic.categoryId);
      if (!cat || !canReadCategory(cat, caller, perms)) { send(403, { ok: false, error: 'Доступ ограничен' }); return true; }
      send(200, {
        ok: true,
        topic: formatTopicForClient(rec.topic, userKey, Boolean(perms.canModerateForum || perms.canManageRoles)),
        category: cat,
      });
      return true;
    }

    if (mTopic && req.method === 'PATCH') {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      const rec = await resolveTopicRecord(mTopic[1]);
      if (!rec) { send(404, { ok: false, error: 'Тема не найдена' }); return true; }
      const body = await readJsonBody(req, 128 * 1024);
      const isAuthor = rec.topic.author === auth.userKey;
      const isMod = Boolean(auth.perms.canModerateForum || auth.perms.canManageRoles);
      if (!isAuthor && !isMod) { send(403, { ok: false, error: 'Недостаточно прав' }); return true; }

      const nowIso = new Date().toISOString();
      if (body.title !== undefined && (isMod || isAuthor)) rec.topic.title = String(body.title).trim().slice(0, fc.limits.maxTitleLength) || rec.topic.title;
      if (body.body !== undefined && (isMod || isAuthor)) { rec.topic.body = String(body.body).trim().slice(0, fc.limits.maxBodyLength) || rec.topic.body; rec.topic.editedAt = nowIso; }
      if (body.tags !== undefined && (isMod || isAuthor)) rec.topic.tags = sanitizeTags(body.tags, fc.limits.maxTagsPerTopic);
      if (body.solvedPostId !== undefined && (isMod || isAuthor)) {
        const prevSolved = rec.topic.solvedPostId;
        rec.topic.solvedPostId = body.solvedPostId ? Number(body.solvedPostId) : null;
        if (rec.topic.solvedPostId && rec.topic.solvedPostId !== prevSolved) {
          const sp = (rec.topic.posts || []).find((x) => Number(x.id) === rec.topic.solvedPostId);
          if (sp && sp.author !== auth.userKey) {
            await emitInboxEvents([{
              key: `forum_solution:${rec.topic.id}:${sp.id}`,
              kind: 'forumSolution',
              targetKey: sp.author,
              badge: 'Лучший ответ',
              title: `Ваш ответ отмечен как решение в «${rec.topic.title.slice(0, 70)}»`,
              body: sanitizeQuoteSnippet(sp.body),
              route: `/forum/topic/${rec.topic.id}#post-${sp.id}`,
            }], [{
              targetKey: sp.author,
              routeHash: `#/forum/topic/${rec.topic.id}#post-${sp.id}`,
              buttonText: 'Открыть решение ↗',
              text: `🏆 <b>Ваш ответ отмечен как решение</b>\n<blockquote><b>Тема:</b> ${escapeHtmlBasic(rec.topic.title)}\n<b>Отметил:</b> <code>@${escapeHtmlBasic(auth.caller.login)}</code></blockquote>\n<blockquote><i>${escapeHtmlBasic(sanitizeQuoteSnippet(sp.body).slice(0, 220))}</i></blockquote>`,
            }]);
          }
        }
      }
      if (body.pinned !== undefined) {
        if (!auth.perms.canPinTopics && !isMod) { send(403, { ok: false, error: 'Нет прав закреплять темы' }); return true; }
        rec.topic.pinned = Boolean(body.pinned);
      }
      if (body.locked !== undefined && isMod) rec.topic.locked = Boolean(body.locked);
      if (body.categoryId !== undefined && isMod) {
        const targetCat = fc.categories.find((c) => c.id === String(body.categoryId));
        if (targetCat && Boolean(targetCat.encrypted) === Boolean(rec.isPrivate)) rec.topic.categoryId = targetCat.id;
      }
      if (body.deleted !== undefined && (isMod || isAuthor)) rec.topic.deleted = Boolean(body.deleted);
      rec.topic.updatedAt = nowIso;

      if (rec.isPrivate) {
        await writePrivateStore(rec.privStore, rec.privSha, `chore(forum-private): patch topic #${rec.topic.id}`);
      } else {
        await writePublicTopic(rec.topic, rec.pubSha, `chore(forum): patch topic #${rec.topic.id}`);
        const { data: pubIdx, sha: idxSha } = await readPublicIndex();
        if (rec.topic.deleted) pubIdx.topics = pubIdx.topics.filter((t) => Number(t.id) !== Number(rec.topic.id));
        else {
          const sum = computeTopicSummary(rec.topic, '');
          const pos = pubIdx.topics.findIndex((t) => Number(t.id) === Number(rec.topic.id));
          if (pos >= 0) pubIdx.topics[pos] = sum; else pubIdx.topics.unshift(sum);
        }
        pubIdx.updatedAt = nowIso;
        await writeRepoJsonFile(FORUM_INDEX_PATH, pubIdx, idxSha, `chore(forum): sync index #${rec.topic.id}`);
      }
      bumpCursor();
      send(200, { ok: true, topic: formatTopicForClient(rec.topic, auth.userKey, isMod) });
      return true;
    }

    // ------------------------------------------------------------------------
    // POST EDIT / DELETE
    // ------------------------------------------------------------------------
    const mPost = p.match(/^\/api\/forum\/posts\/(\d+)$/);
    if (mPost && (req.method === 'PATCH' || req.method === 'DELETE')) {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      const body = req.method === 'PATCH' ? await readJsonBody(req, 128 * 1024) : {};
      const topicIdHint = Number(body?.topicId || url.searchParams.get('topicId') || 0);
      const rec = await resolveTopicRecord(topicIdHint);
      if (!rec) { send(404, { ok: false, error: 'Тема поста не найдена (передайте topicId)' }); return true; }
      const post = (rec.topic.posts || []).find((x) => Number(x.id) === Number(mPost[1]));
      if (!post) { send(404, { ok: false, error: 'Сообщение не найдено' }); return true; }
      const isAuthor = post.author === auth.userKey;
      const isMod = Boolean(auth.perms.canModerateForum || auth.perms.canManageRoles);
      if (!isAuthor && !isMod) { send(403, { ok: false, error: 'Недостаточно прав' }); return true; }

      const nowIso = new Date().toISOString();
      if (req.method === 'DELETE') {
        post.deleted = true;
      } else {
        post.body = String(body.body || '').trim().slice(0, fc.limits.maxBodyLength) || post.body;
        post.editedAt = nowIso;
      }
      rec.topic.updatedAt = nowIso;
      if (rec.isPrivate) await writePrivateStore(rec.privStore, rec.privSha, `chore(forum-private): update post #${post.id}`);
      else await writePublicTopic(rec.topic, rec.pubSha, `chore(forum): update post #${post.id}`);
      bumpCursor();
      send(200, { ok: true, post });
      return true;
    }

    // ------------------------------------------------------------------------
    // REACTIONS / POLLS / BOOKMARK / WATCH
    // ------------------------------------------------------------------------
    if (p === '/api/forum/react' && req.method === 'POST') {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      const body = await readJsonBody(req, 16 * 1024);
      const emoji = String(body?.emoji || '').trim();
      if (!fc.reactions.includes(emoji)) { send(400, { ok: false, error: 'Недопустимая реакция' }); return true; }
      const targetType = String(body?.targetType || 'topic');
      const topicId = Number(body?.topicId || body?.targetId || 0);
      if (targetType === 'case_comment') {
        // Stored in inbox/meta lightweight store? For serverless we simply acknowledge cleanly with no crash
        send(200, { ok: true, emoji, targetType, targetId: String(body?.targetId || '') });
        return true;
      }
      const rec = await resolveTopicRecord(topicId);
      if (!rec) { send(404, { ok: false, error: 'Тема не найдена' }); return true; }
      let nextMap = {};
      if (targetType === 'post') {
        const post = (rec.topic.posts || []).find((x) => Number(x.id) === Number(body?.targetId));
        if (!post) { send(404, { ok: false, error: 'Пост не найден' }); return true; }
        post.reactions = toggleReactionInMap(post.reactions, emoji, auth.userKey);
        nextMap = post.reactions;
      } else {
        rec.topic.reactions = toggleReactionInMap(rec.topic.reactions, emoji, auth.userKey);
        nextMap = rec.topic.reactions;
      }
      rec.topic.updatedAt = new Date().toISOString();
      if (rec.isPrivate) await writePrivateStore(rec.privStore, rec.privSha, `chore(forum-private): react`);
      else await writePublicTopic(rec.topic, rec.pubSha, `chore(forum): react`);
      bumpCursor();
      send(200, { ok: true, reactions: formatReactionsForClient(nextMap, auth.userKey) });
      return true;
    }

    const mPoll = p.match(/^\/api\/forum\/polls\/(\d+)\/vote$/);
    if (mPoll && req.method === 'POST') {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      const rec = await resolveTopicRecord(mPoll[1]);
      if (!rec || !rec.topic.poll) { send(404, { ok: false, error: 'Опрос не найден' }); return true; }
      if (rec.topic.poll.expiresAt && Date.parse(rec.topic.poll.expiresAt) <= Date.now()) {
        send(400, { ok: false, error: 'Опрос уже завершён' });
        return true;
      }
      const body = await readJsonBody(req, 16 * 1024);
      const rawIds = Array.isArray(body?.optionIds) ? body.optionIds : [body?.optionId];
      const valid = Array.from(new Set(rawIds.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < rec.topic.poll.options.length)));
      if (!valid.length) { send(400, { ok: false, error: 'Выберите вариант ответа' }); return true; }
      rec.topic.poll.votes = rec.topic.poll.votes && typeof rec.topic.poll.votes === 'object' ? rec.topic.poll.votes : {};
      rec.topic.poll.votes[auth.userKey] = rec.topic.poll.multiple ? valid : [valid[0]];
      rec.topic.updatedAt = new Date().toISOString();
      if (rec.isPrivate) await writePrivateStore(rec.privStore, rec.privSha, `chore(forum-private): poll vote`);
      else await writePublicTopic(rec.topic, rec.pubSha, `chore(forum): poll vote`);
      bumpCursor();
      send(200, { ok: true, poll: formatPollForClient(rec.topic.poll, auth.userKey) });
      return true;
    }

    if ((p === '/api/forum/bookmark' || p === '/api/forum/watch') && req.method === 'POST') {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      const body = await readJsonBody(req, 16 * 1024);
      const rec = await resolveTopicRecord(body?.topicId);
      if (!rec) { send(404, { ok: false, error: 'Тема не найдена' }); return true; }
      const field = p.endsWith('bookmark') ? 'bookmarks' : 'watches';
      const arr = Array.isArray(rec.topic[field]) ? [...rec.topic[field]] : [];
      const idx = arr.indexOf(auth.userKey);
      let active = false;
      if (idx >= 0) { arr.splice(idx, 1); active = false; } else { arr.push(auth.userKey); active = true; }
      rec.topic[field] = arr;
      if (rec.isPrivate) await writePrivateStore(rec.privStore, rec.privSha, `chore(forum-private): ${field}`);
      else await writePublicTopic(rec.topic, rec.pubSha, `chore(forum): ${field}`);
      send(200, { ok: true, active });
      return true;
    }

    // ------------------------------------------------------------------------
    // MODERATION REPORTS
    // ------------------------------------------------------------------------
    if (p === '/api/forum/report' && req.method === 'POST') {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      const body = await readJsonBody(req, 32 * 1024);
      const reason = String(body?.reason || '').trim().slice(0, 500);
      if (reason.length < 3) { send(400, { ok: false, error: 'Укажите причину жалобы' }); return true; }
      const { data: reps, sha } = await readReportsStore();
      const item = {
        id: reps.nextId++,
        topicId: Number(body?.topicId || 0),
        postId: body?.postId ? Number(body.postId) : null,
        reporter: auth.userKey,
        reason,
        status: 'open',
        createdAt: new Date().toISOString(),
        resolvedAt: null,
        resolvedBy: null,
      };
      reps.items.push(item);
      await writeReportsStore(reps, sha, `chore(forum): report #${item.id}`);
      await emitInboxEvents([{
        key: `forum_report:${item.id}`,
        kind: 'forumModerationReport',
        targetRole: 'moderator',
        badge: 'Жалоба на пост',
        title: `Жалоба #${item.id} в теме #${item.topicId}`,
        body: reason,
        route: `/roles?tab=forum`,
      }]);
      send(200, { ok: true, report: item });
      return true;
    }

    if (p === '/api/forum/reports' && req.method === 'GET') {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      if (!auth.perms.canModerateForum && !auth.perms.canManageRoles) { send(403, { ok: false, error: 'Только для модераторов' }); return true; }
      const { data: reps } = await readReportsStore();
      send(200, { ok: true, reports: reps.items.slice().reverse() });
      return true;
    }

    const mRepRes = p.match(/^\/api\/forum\/reports\/(\d+)\/resolve$/);
    if (mRepRes && req.method === 'POST') {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      if (!auth.perms.canModerateForum && !auth.perms.canManageRoles) { send(403, { ok: false, error: 'Только для модераторов' }); return true; }
      const body = await readJsonBody(req, 16 * 1024);
      const { data: reps, sha } = await readReportsStore();
      const it = reps.items.find((x) => Number(x.id) === Number(mRepRes[1]));
      if (!it) { send(404, { ok: false, error: 'Жалоба не найдена' }); return true; }
      it.status = String(body?.status || 'resolved');
      it.resolvedAt = new Date().toISOString();
      it.resolvedBy = auth.userKey;
      await writeReportsStore(reps, sha, `chore(forum): resolve report #${it.id}`);
      send(200, { ok: true, report: it });
      return true;
    }

    // ------------------------------------------------------------------------
    // USER PROFILE
    // ------------------------------------------------------------------------
    const mProf = p.match(/^\/api\/forum\/profile\/([^/]+)$/);
    if (mProf && req.method === 'GET') {
      const target = decodeURIComponent(mProf[1]).replace(/^@+/, '').trim().toLowerCase();
      const { data: pubIdx } = await readPublicIndex();
      const idxData = (await readRepoJsonFile('data/index.json', { cases: [] })).data || { cases: [] };
      const rolesData = (await readRepoJsonFile('data/roles.json', {})).data || {};
      const topics = pubIdx.topics.filter((t) => String(t.author || '').toLowerCase() === target && !t.deleted);
      const cases = (idxData.cases || []).filter((c) => {
        const reps = Array.isArray(c.reporters) ? c.reporters.map((r) => String(r).toLowerCase()) : [];
        return String(c.author || '').toLowerCase() === target || reps.includes(target);
      });
      const acceptedCases = cases.filter((c) => c.status === 'BANNED' || c.status === 'APPEALED').length;
      const totalReactions = topics.reduce((a, t) => a + Number(t.reactionCount || 0), 0);
      const solutions = topics.filter((t) => Boolean(t.solvedPostId)).length;
      const roleId = Object.entries(rolesData.assignments || {}).find(([k]) => k.toLowerCase() === target)?.[1] || null;
      send(200, {
        ok: true,
        profile: {
          login: target,
          roleId,
          reputation: acceptedCases * 10 + totalReactions * 2 + solutions * 5 + topics.length * 3,
          stats: {
            topicsCount: topics.length,
            repliesCount: 0,
            solutionsCount: solutions,
            reactionsReceived: totalReactions,
            blacklistReports: cases.length,
            acceptedBlacklistReports: acceptedCases,
          },
          topics: topics.slice(0, 25),
          cases: cases.slice(0, 25),
        },
      });
      return true;
    }

    // ------------------------------------------------------------------------
    // ADMIN AUDIT LOG (Encrypted AES-256-GCM)
    // ------------------------------------------------------------------------
    if (p === '/api/admin/audit-log' && req.method === 'GET') {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      if (!auth.perms.canManageRoles && !auth.perms.canManageUsers && !auth.perms.canManageSettings) {
        send(403, { ok: false, error: 'Недостаточно прав для просмотра журнала' }); return true;
      }
      const { data: st } = await readAuditStore();
      const actionFilter = String(url.searchParams.get('action') || '').trim().toLowerCase();
      const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
      let items = st.items.slice().reverse();
      if (actionFilter && actionFilter !== 'all') items = items.filter((x) => String(x.action || '').toLowerCase() === actionFilter);
      if (q) items = items.filter((x) => `${x.actor} ${x.action} ${x.target} ${x.summary}`.toLowerCase().includes(q));
      send(200, { ok: true, items: items.slice(0, 200) });
      return true;
    }

    // ------------------------------------------------------------------------
    // FORUM ATTACHMENT UPLOAD
    // ------------------------------------------------------------------------
    if (p === '/api/forum/upload' && req.method === 'POST') {
      const auth = await requireAuthOr401(req);
      if (auth.err) { send(...auth.err); return true; }
      const minUpRole = String(fc.limits.uploadMinRole || 'member').toLowerCase();
      const needUpRank = minUpRole in ROLE_RANK ? ROLE_RANK[minUpRole] : ROLE_RANK.member;
      if (getCallerRank(auth.caller, auth.perms) < needUpRank) {
        send(403, { ok: false, error: `Загрузка изображений доступна начиная с роли «${minUpRole}».` });
        return true;
      }
      const rlUp = await checkPersistentRateLimit(auth.userKey, 'uploads', {
        cooldownSec: Number(fc.limits.uploadCooldownSeconds ?? 15),
        maxPerHour: Number(fc.limits.maxUploadsPerHour ?? 15),
        isAdmin: Boolean(auth.perms.canManageRoles),
      });
      if (!rlUp.ok) {
        send(rlUp.status, { ok: false, error: rlUp.error });
        return true;
      }
      const body = await readJsonBody(req, 8 * 1024 * 1024);
      const dataUrl = String(body?.dataUrl || '');
      const base64 = String(body?.contentBase64 || dataUrl.split(',')[1] || '').trim();
      const rawBase = String(body?.filename || 'image').replace(/\.[^.]*$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'image';
      if (!base64) { send(400, { ok: false, error: 'Файл пустой' }); return true; }
      const buf = Buffer.from(base64, 'base64');
      if (buf.length > fc.limits.maxAttachmentBytes) {
        send(413, { ok: false, error: `Файл превышает лимит ${Math.round(fc.limits.maxAttachmentBytes / 1024 / 1024)} МБ` });
        return true;
      }
      const imgMeta = detectAllowedImage(buf);
      if (!imgMeta) {
        send(415, { ok: false, error: 'Разрешены только изображения PNG, JPEG, WebP или GIF.' });
        return true;
      }
      const safeName = `${rawBase}.${imgMeta.ext}`;
      const stamp = Date.now();
      const rel = `evidence/forum/${stamp}_${safeName}`;
      if (ghRepoApi && githubRepo) {
        await ghRepoApi(`/repos/${githubRepo}/contents/${rel}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: `chore(forum-upload): ${safeName} by @${auth.caller.login}`, content: buf.toString('base64'), branch: 'main' }),
        });
        await rlUp.record();
        send(200, { ok: true, url: `https://raw.githubusercontent.com/${githubRepo}/main/${rel}`, name: safeName, mime: imgMeta.mime, size: buf.length });
        return true;
      }
      await rlUp.record();
      send(200, { ok: true, url: `data:${imgMeta.mime};base64,${buf.toString('base64')}`, name: safeName, mime: imgMeta.mime, size: buf.length });
      return true;
    }

    return false;
  }

  return { handle, bumpCursor, emitInboxEvents, recordAuditEntry };
}
