#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Serverless Telegram Alert Dispatcher v6.4.3
 *  - 3-Layer Deduplication: NEVER re-sends old alerts after updates!
 *    1) State inside `data/cases/.tg-notified-state.json` (preserved across updates)
 *    2) Per-case `notifiedKeys[]` stored directly inside `data/cases/<id>.json`
 *    3) Cold-start baseline guard: if state is missing, cases older than 20 min are baselined silently
 *  - 100% Zero-Cloudflare Subscriptions: processes `notify-prefs` GitHub Issues from ANY user!
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const NOTIF_PATH = path.join(ROOT, 'data', 'notifications.json');
const INDEX_PATH = path.join(ROOT, 'data', 'index.json');
const CONFIG_PATH = path.join(ROOT, 'data', 'config.json');
const ROLES_PATH = path.join(ROOT, 'data', 'roles.json');
const LINKS_PATH = path.join(ROOT, 'data', 'links.json');
const CASES_DIR = path.join(ROOT, 'data', 'cases');
const SENT_STATE_PATH = path.join(CASES_DIR, '.tg-notified-state.json');
const LEGACY_STATE_PATH = path.join(ROOT, 'data', '.tg-notified-state.json');

const BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const GITHUB_TOKEN = (process.env.GITHUB_TOKEN || '').trim();
const REPOSITORY = process.env.GITHUB_REPOSITORY || 'DonMatteoVPN/DonMatteo-VPN-Blacklist';
const TEST_CHAT_ID = (process.env.TEST_CHAT_ID || '').trim();
const TEST_LOGIN = (process.env.TEST_LOGIN || '').trim();

fs.mkdirSync(CASES_DIR, { recursive: true });

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return fallback; }
}

function writeJson(p, d) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(d, null, 2) + '\n', 'utf8');
}

function escapeHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function ghApi(endpoint, options = {}) {
  const url = endpoint.startsWith('https://') ? endpoint : `https://api.github.com${endpoint}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'DonMatteo-VPN-Blacklist-Notifier/6.4.3',
      ...(GITHUB_TOKEN ? { Authorization: `Bearer ${GITHUB_TOKEN}` } : {}),
      ...(options.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  return res.status === 204 ? null : res.json();
}

function resolveUserRoleId(rolesJson, login) {
  const lower = String(login || '').toLowerCase();
  if (!lower) return null;
  if (lower === String(rolesJson?.owner || 'DonMatteoVPN').toLowerCase()) return 'admin';
  for (const [u, rId] of Object.entries(rolesJson?.assignments || {})) {
    if (u.toLowerCase() === lower) return String(rId).toLowerCase();
  }
  if ((rolesJson?.admins || []).some((u) => u.toLowerCase() === lower)) return 'admin';
  if ((rolesJson?.moderators || []).some((u) => u.toLowerCase() === lower)) return 'moderator';
  if ((rolesJson?.trusted || []).some((u) => u.toLowerCase() === lower)) return 'trusted';
  return null;
}


function resolveUserRoleDef(rolesJson, login) {
  const rId = resolveUserRoleId(rolesJson, login);
  if (!rId) return null;
  const defs = Array.isArray(rolesJson?.roleDefinitions) ? rolesJson.roleDefinitions : [];
  const found = defs.find((d) => String(d?.id || '').toLowerCase() === rId);
  if (rId === 'admin') {
    return {
      id: 'admin',
      canManageRoles: true,
      canApproveRoleRequests: true,
      canApproveSourceRequests: true,
      ...(found || {}),
    };
  }
  return found ? {
    ...found,
    canApproveRoleRequests: Boolean(found.canApproveRoleRequests || found.canManageRoles),
    canApproveSourceRequests: Boolean(found.canApproveSourceRequests || found.canManageRoles),
  } : { id: rId, canManageRoles: false, canApproveRoleRequests: false, canApproveSourceRequests: false };
}

function resolveCategoryLabel(config, catId) {
  const cats = Array.isArray(config?.categories) ? config.categories : [];
  const found = cats.find((c) => c.id === catId);
  if (found) return `${found.icon ? found.icon + ' ' : ''}${found.label}`;
  if (catId === 'appeals') return '🟣 Апелляция на разбан';
  return catId || '📎 Другое нарушение';
}

async function sendTelegramRich(chatId, payload, useMiniApp = false, cacheVer = '') {
  if (!BOT_TOKEN) return { ok: false, error: 'TELEGRAM_BOT_TOKEN not configured' };
  const cidStr = String(chatId).trim();
  const isPrivateChat = /^\d+$/.test(cidStr);
  const inlineRow = (useMiniApp && isPrivateChat && /^https:\/\//i.test(payload.eventUrl || ''))
    ? [
        { text: '📱 Открыть в Mini App', web_app: { url: (cacheVer && payload.eventUrl.includes('#') ? payload.eventUrl.replace('/#', `/?v=${encodeURIComponent(cacheVer)}#`) : (cacheVer ? `${payload.eventUrl}?v=${encodeURIComponent(cacheVer)}` : payload.eventUrl)) } },
        { text: '🌐 Браузер ↗', url: payload.eventUrl },
      ]
    : [{ text: payload.buttonText, url: payload.eventUrl }];

  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: cidStr,
      text: payload.text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [inlineRow] },
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    console.warn(`Telegram send failed for ${chatId}: ${json.description || res.status}`);
    return { ok: false, error: json.description || `HTTP ${res.status}` };
  }
  return { ok: true };
}

async function processServerlessSubscriptionIssues(notifStore, rolesJson, config, pagesUrl) {
  if (!GITHUB_TOKEN) return false;
  let storeChanged = false;
  try {
    const issues = await ghApi(`/repos/${REPOSITORY}/issues?state=open&labels=notify-prefs&per_page=50`);
    if (!Array.isArray(issues) || !issues.length) return false;

    for (const iss of issues) {
      if (!iss || iss.pull_request) continue;
      const login = String(iss.user?.login || '').trim();
      if (!login) continue;

      const m = String(iss.body || '').match(/<!--\s*DM_NOTIFY_PREFS\s*([\s\S]*?)\s*-->/);
      if (!m) {
        await ghApi(`/repos/${REPOSITORY}/issues/${iss.number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) }).catch(() => {});
        continue;
      }

      try {
        const parsed = JSON.parse(m[1]);
        const chatId = String(parsed.chatId || '').trim();
        const roleId = resolveUserRoleId(rolesJson, login);
        const mandatory = roleId && Array.isArray(config?.mandatoryNotifications?.[roleId]) ? config.mandatoryNotifications[roleId] : [];

        if (!/^-?\d{5,20}$/.test(chatId) && (parsed.enabled !== false || mandatory.length > 0)) {
          await ghApi(`/repos/${REPOSITORY}/issues/${iss.number}/comments`, { method: 'POST', body: JSON.stringify({ body: '⚠️ Некорректный числовой Telegram Chat ID.' }) }).catch(() => {});
          await ghApi(`/repos/${REPOSITORY}/issues/${iss.number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) }).catch(() => {});
          continue;
        }

        if (parsed.action !== 'test_only') {
          const events = {
            newReport: parsed?.events?.newReport !== false,
            newProof: parsed?.events?.newProof !== false,
            banDecided: parsed?.events?.banDecided !== false,
            newAppeal: parsed?.events?.newAppeal !== false,
            unbanDecided: parsed?.events?.unbanDecided !== false,
            externalSync: Boolean(parsed?.events?.externalSync || parsed?.events?.bedolagaSync),
            incomingRequest: parsed?.events?.incomingRequest !== false,
          };
          for (const mk of mandatory) events[mk] = true;

          notifStore.subscribers = notifStore.subscribers || {};
          notifStore.subscribers[login] = {
            login,
            enabled: mandatory.length > 0 ? true : parsed.enabled !== false,
            chatId,
            events,
            categories: Array.isArray(parsed.categories) ? parsed.categories.map((c) => String(c).toLowerCase().replace(/[^a-z0-9_-]/g, '')).filter(Boolean) : [],
            watchedIds: Array.isArray(parsed.watchedIds) ? parsed.watchedIds.map((x) => String(x).replace(/\D/g, '')).filter((x) => /^\d{5,15}$/.test(x)) : [],
            updatedAt: new Date().toISOString(),
          };
          storeChanged = true;
        }

        let tgNote = '✅ Настройки подписки сохранены.';
        if (chatId && BOT_TOKEN && (parsed.sendTest || parsed.action === 'test_only')) {
          const sendRes = await sendTelegramRich(chatId, {
            text: `✅ <b>Тестовое уведомление — DonMatteo VPN Blacklist</b>\n━━━━━━━━━━━━━━━━━━━━\n👤 GitHub: <code>@${escapeHtml(login)}</code>\n🔔 Подписка активна (работает без сервера через GitHub Actions)!`,
            eventUrl: `${pagesUrl}/#/feed`,
            buttonText: 'Открыть форум ↗',
          });
          tgNote = sendRes.ok
            ? '✅ Настройки сохранены и тестовое сообщение доставлено в Telegram!'
            : `⚠️ Настройки сохранены, но Telegram вернул ошибку: ${sendRes.error}. Убедитесь, что вы нажали /start в боте.`;
        }

        await ghApi(`/repos/${REPOSITORY}/issues/${iss.number}/comments`, { method: 'POST', body: JSON.stringify({ body: tgNote }) }).catch(() => {});
        await ghApi(`/repos/${REPOSITORY}/issues/${iss.number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) }).catch(() => {});
      } catch (err) {
        console.warn(`Invalid notify-prefs issue #${iss.number}:`, err.message);
      }
    }
  } catch (err) {
    console.warn('Could not inspect notify-prefs issues:', err.message);
  }
  if (storeChanged) writeJson(NOTIF_PATH, notifStore);
  return storeChanged;
}

function formatRichMessage(ev, config, pagesUrl, isMandatoryForUser) {
  const cleanBase = String(pagesUrl || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist').replace(/\/+$/, '');
  const eventUrl = ev.url || `${cleanBase}/#/case/${ev.telegramId}`;
  const mandatoryBadge = isMandatoryForUser ? '\n🔒 <i>Обязательное уведомление для вашей роли</i>' : '';

  if (ev.kind === 'externalSync') {
    const text = [
      `🌐 <b>Обновлены внешние базы чёрных списков</b>`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `📦 <b>Всего записей:</b> <code>${ev.totalExternal}</code>`,
      `🔗 <b>Источников:</b> ${escapeHtml(ev.sourcesSummary)}`,
      mandatoryBadge,
    ].filter(Boolean).join('\n');
    return { text, eventUrl: `${cleanBase}/#/bedolaga`, buttonText: 'Открыть внешние базы ↗' };
  }

  const catText = resolveCategoryLabel(config, ev.category);
  const userPart = ev.username ? ` (@${escapeHtml(ev.username)})` : '';
  const votesFor = ev.votes?.scoreFor ?? 0;
  const votesAgainst = ev.votes?.scoreAgainst ?? 0;
  const reporters = Array.isArray(ev.reporters) && ev.reporters.length ? ev.reporters : (ev.author ? [ev.author] : []);

  const lines = [
    `${ev.badgeIcon || '🔔'} <b>${escapeHtml(ev.title)}</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `👤 <b>Telegram ID:</b> <code>${escapeHtml(ev.telegramId)}</code>${userPart}`,
    `📂 <b>Категория:</b> ${escapeHtml(catText)}`,
    `📌 <b>Статус:</b> <code>${escapeHtml(ev.status || '—')}</code>`,
    `🗳 <b>Голоса:</b> 👍 <b>${votesFor}</b> · 👎 <b>${votesAgainst}</b> · 📎 Пруфов: <b>${ev.evidenceCount ?? 0}</b>`,
  ];
  if (Array.isArray(ev.emails) && ev.emails.length) lines.push(`📧 <b>Email:</b> <code>${escapeHtml(ev.emails.join(', '))}</code>`);
  if (reporters.length) lines.push(`👥 <b>Пожаловались (${reporters.length}):</b> ${reporters.slice(0, 5).map((u) => `@${escapeHtml(u)}`).join(', ')}${reporters.length > 5 ? ` +${reporters.length - 5}` : ''}`);
  if (ev.summary) lines.push('', `💬 <i>«${escapeHtml(String(ev.summary).replace(/\s+/g, ' ').trim().slice(0, 240))}»</i>`);
  if (mandatoryBadge) lines.push(mandatoryBadge.trim());

  return { text: lines.join('\n'), eventUrl, buttonText: ev.buttonText || 'Открыть событие на форуме ↗' };
}

function checkDeliveryForSubscriber(login, sub, ev, rolesJson, config) {
  if (!sub || !sub.chatId || !/^-?\d{5,20}$/.test(String(sub.chatId).trim())) return { send: false, mandatory: false };
  const roleId = resolveUserRoleId(rolesJson, login);
  const mandatoryForRole = roleId && Array.isArray(config?.mandatoryNotifications?.[roleId]) ? config.mandatoryNotifications[roleId] : [];
  if (mandatoryForRole.includes(ev.kind)) return { send: true, mandatory: true };
  if (sub.enabled === false) return { send: false, mandatory: false };

  const events = sub.events || {};
  if (ev.kind === 'newReport' && events.newReport === false) return { send: false, mandatory: false };
  if (ev.kind === 'newProof' && events.newProof === false) return { send: false, mandatory: false };
  if (ev.kind === 'newAppeal' && events.newAppeal === false) return { send: false, mandatory: false };
  if (ev.kind === 'banDecided' && events.banDecided === false) return { send: false, mandatory: false };
  if (ev.kind === 'unbanDecided' && events.unbanDecided === false) return { send: false, mandatory: false };
  if (ev.kind === 'externalSync' && !events.externalSync && !events.bedolagaSync) return { send: false, mandatory: false };

  const cats = Array.isArray(sub.categories) ? sub.categories : [];
  if (cats.length > 0 && ev.category && !cats.includes(ev.category) && ev.kind !== 'externalSync') return { send: false, mandatory: false };

  const watched = Array.isArray(sub.watchedIds) ? sub.watchedIds.map(String).filter(Boolean) : [];
  if (watched.length > 0 && ev.telegramId && !watched.includes(String(ev.telegramId))) return { send: false, mandatory: false };
  return { send: true, mandatory: false };
}

function loadCaseNotifiedKeys(tgId) {
  const c = readJson(path.join(CASES_DIR, `${tgId}.json`), null);
  return Array.isArray(c?.notifiedKeys) ? c.notifiedKeys : [];
}

function markCaseNotifiedKey(tgId, key) {
  const p = path.join(CASES_DIR, `${tgId}.json`);
  const c = readJson(p, null);
  if (!c) return;
  c.notifiedKeys = Array.isArray(c.notifiedKeys) ? c.notifiedKeys : [];
  if (!c.notifiedKeys.includes(key)) {
    c.notifiedKeys.push(key);
    writeJson(p, c);
  }
}


async function dispatchApplicationIssueAlerts(notifStore, rolesJson, sentSet, pagesUrl, config) {
  if (!GITHUB_TOKEN || !BOT_TOKEN) return false;
  let dirty = false;
  const subs = Object.entries(notifStore.subscribers || {});
  if (!subs.length) return false;

  const mandatoryMap = config?.mandatoryNotifications || {};
  const cacheVer = String(config?.version || '6.4.3');
  const useMiniApp = Boolean(config?.telegramMiniAppEnabled);

  for (const label of ['role-request', 'source-request']) {
    const isRoleReq = label === 'role-request';
    // Strictly filter recipients: ONLY roles with the exact matching approval permission!
    const recipients = subs.filter(([login, sub]) => {
      if (!sub?.chatId || !/^-?\d{5,20}$/.test(String(sub.chatId).trim())) return false;
      const roleDef = resolveUserRoleDef(rolesJson, login);
      if (!roleDef) return false;
      const hasPerm = isRoleReq
        ? Boolean(roleDef.canManageRoles || roleDef.canApproveRoleRequests)
        : Boolean(roleDef.canManageRoles || roleDef.canApproveSourceRequests);
      if (!hasPerm) return false;

      const roleMandatory = Array.isArray(mandatoryMap[roleDef.id]) ? mandatoryMap[roleDef.id] : [];
      if (roleMandatory.includes('incomingRequest')) return true;
      if (sub.enabled === false) return false;
      return sub.events?.incomingRequest !== false;
    });

    if (!recipients.length) continue;

    try {
      const issues = await ghApi(`/repos/${REPOSITORY}/issues?state=open&labels=${label}&per_page=20`);
      for (const iss of (Array.isArray(issues) ? issues : [])) {
        if (!iss || iss.pull_request) continue;
        const key = `${label}:${iss.number}`;
        if (sentSet.has(key)) continue;

        const title = isRoleReq ? 'Новая входящая заявка на роль' : 'Новая заявка на добавление внешнего списка';
        for (const [login, sub] of recipients) {
          const roleDef = resolveUserRoleDef(rolesJson, login);
          const isMand = roleDef && Array.isArray(mandatoryMap[roleDef.id]) && mandatoryMap[roleDef.id].includes('incomingRequest');
          const text = [
            `<b>${title}</b>`,
            `━━━━━━━━━━━━━━━━━━━━`,
            `<b>От:</b> @${escapeHtml(iss.user?.login || 'user')}`,
            `<b>Тема:</b> ${escapeHtml(iss.title || '')}`,
            isMand ? `<i>Обязательное уведомление для вашей роли</i>` : `<i>Рассмотрите заявку в панели управления</i>`,
          ].join('\n');
          await sendTelegramRich(sub.chatId, {
            text,
            eventUrl: `${pagesUrl}/#/roles`,
            buttonText: 'Открыть панель управления ↗',
          }, useMiniApp, cacheVer);
        }
        sentSet.add(key);
        dirty = true;
      }
    } catch {}
  }
  return dirty;
}

async function run() {
  const notifStore = readJson(NOTIF_PATH, { subscribers: {} });
  const index = readJson(INDEX_PATH, { cases: [], stats: {} });
  const config = readJson(CONFIG_PATH, {});
  const rolesJson = readJson(ROLES_PATH, {});
  const linksJson = readJson(LINKS_PATH, { byGithub: {}, byTelegram: {} });
  // Auto-ensure linked GitHub staff receive mandatory role alerts on their linked Telegram ID
  for (const [ghLogin, rec] of Object.entries(linksJson?.byGithub || {})) {
    const tid = String(rec?.telegramId || '').trim();
    if (!/^-?\d{5,20}$/.test(tid)) continue;
    notifStore.subscribers = notifStore.subscribers || {};
    if (!notifStore.subscribers[ghLogin]) {
      const rId = resolveUserRoleId(rolesJson, ghLogin);
      if (rId && Array.isArray(config?.mandatoryNotifications?.[rId]) && config.mandatoryNotifications[rId].length) {
        notifStore.subscribers[ghLogin] = { login: ghLogin, enabled: true, chatId: tid, events: {} };
      }
    }
  }
  const pagesUrl = String(config.pagesUrl || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist').replace(/\/+$/, '');

  if (TEST_CHAT_ID && /^-?\d{5,20}$/.test(TEST_CHAT_ID) && BOT_TOKEN) {
    await sendTelegramRich(TEST_CHAT_ID, {
      text: `✅ <b>Тестовое уведомление — DonMatteo VPN Blacklist</b>\n━━━━━━━━━━━━━━━━━━━━\n${TEST_LOGIN ? `👤 Аккаунт: <code>@${escapeHtml(TEST_LOGIN)}</code>\n` : ''}🔔 Telegram-бот работает корректно!`,
      eventUrl: `${pagesUrl}/#/feed`,
      buttonText: 'Открыть форум ↗',
    }, Boolean(config?.telegramMiniAppEnabled), String(config?.version || '6.4.3'));
    console.log(`Sent direct workflow_dispatch test alert to ${TEST_CHAT_ID}`);
  }

  await processServerlessSubscriptionIssues(notifStore, rolesJson, config, pagesUrl);

  const stateExists = fs.existsSync(SENT_STATE_PATH) || fs.existsSync(LEGACY_STATE_PATH);
  const prevState = readJson(SENT_STATE_PATH, readJson(LEGACY_STATE_PATH, { sentKeys: [] }));
  const sentSet = new Set(Array.isArray(prevState.sentKeys) ? prevState.sentKeys : []);

  for (const c of (index.cases || [])) {
    for (const k of loadCaseNotifiedKeys(c.telegramId)) sentSet.add(k);
  }

  const subs = Object.entries(notifStore.subscribers || {});
  const appDirty = await dispatchApplicationIssueAlerts(notifStore, rolesJson, sentSet, pagesUrl, config);
  const nowMs = Date.now();
  const COLD_START_WINDOW_MS = 20 * 60 * 1000;
  let stateDirty = false;
  const events = [];

  for (const c of (index.cases || [])) {
    const base = {
      telegramId: String(c.telegramId),
      username: (c.usernames || [])[0] || '',
      emails: Array.isArray(c.emails) ? c.emails : [],
      category: c.category || 'other',
      status: c.status,
      summary: c.summary || '',
      author: c.author || '',
      reporters: c.reporters || (c.author ? [c.author] : []),
      votes: c.votes || { scoreFor: 0, scoreAgainst: 0 },
      evidenceCount: c.evidenceCount || 0,
    };

    const considerEvent = (key, evObj, eventTimestampIso) => {
      if (sentSet.has(key)) return;
      const evMs = Date.parse(eventTimestampIso || '');
      if (!stateExists && Number.isFinite(evMs) && (nowMs - evMs > COLD_START_WINDOW_MS)) {
        sentSet.add(key);
        markCaseNotifiedKey(base.telegramId, key);
        stateDirty = true;
        console.log(`Baselined existing old event without re-sending: ${key}`);
        return;
      }
      events.push({ ...base, ...evObj, key });
    };

    if (c.status === 'PENDING') {
      considerEvent(`report:${c.telegramId}:${c.createdAt}`, { kind: 'newReport', badgeIcon: '🟡', title: 'Новая жалоба на блокировку', buttonText: 'Открыть жалобу и голосовать ↗' }, c.createdAt);
    } else if (c.status === 'APPEALED') {
      considerEvent(`appeal:${c.telegramId}:${c.latestIssueNumber || c.updatedAt}`, { kind: 'newAppeal', badgeIcon: '🟣', title: 'Подана апелляция на разбан', buttonText: 'Открыть апелляцию ↗' }, c.updatedAt);
    } else if (c.status === 'BANNED') {
      considerEvent(`banned:${c.telegramId}:${c.lastVerdict?.at || c.updatedAt}`, { kind: 'banDecided', badgeIcon: '🔴', title: 'Вынесен бан (в чёрном списке)', buttonText: 'Открыть карточку бана ↗' }, c.lastVerdict?.at || c.updatedAt);
    } else if (c.status === 'UNBANNED') {
      considerEvent(`unbanned:${c.telegramId}:${c.lastVerdict?.at || c.updatedAt}`, { kind: 'unbanDecided', badgeIcon: '🟢', title: 'Бан снят (Разбанен)', buttonText: 'Открыть историю кейса ↗' }, c.lastVerdict?.at || c.updatedAt);
    }

    if (c.lastProofAt) {
      considerEvent(`proof:${c.telegramId}:${c.lastProofAt}`, { kind: 'newProof', badgeIcon: '📎', title: `Добавлены жалобы/пруфы (всего заявителей: ${base.reporters.length})`, buttonText: 'Посмотреть доказательства ↗' }, c.lastProofAt);
    }
  }

  if (index.stats?.bedolagaSyncedAt && index.stats?.externalTotal > 0) {
    const extKey = `ext:${index.stats.externalTotal}:${index.stats.bedolagaSyncedAt.slice(0, 10)}`;
    if (!sentSet.has(extKey)) {
      const activeNames = (index.stats.externalSources || []).filter((s) => s.enabled !== false).map((s) => `${s.name} (${s.count})`).join(', ');
      events.push({ key: extKey, kind: 'externalSync', totalExternal: index.stats.externalTotal, sourcesSummary: activeNames || 'Внешние базы' });
    }
  }

  if (events.length && subs.length && BOT_TOKEN) {
    let sentCount = 0;
    for (const ev of events) {
      for (const [login, sub] of subs) {
        const decision = checkDeliveryForSubscriber(login, sub, ev, rolesJson, config);
        if (decision.send) {
          const rich = formatRichMessage(ev, config, pagesUrl, decision.mandatory);
          await sendTelegramRich(sub.chatId, rich, Boolean(config?.telegramMiniAppEnabled), String(config?.version || '6.4.3'));
          sentCount += 1;
        }
      }
      sentSet.add(ev.key);
      if (ev.telegramId) markCaseNotifiedKey(ev.telegramId, ev.key);
      stateDirty = true;
    }
    console.log(`Dispatched ${sentCount} Telegram message(s) for ${events.length} new event(s).`);
  } else {
    console.log(`No new Telegram events to send (queued=${events.length}, subscribers=${subs.length}).`);
  }

  if (stateDirty || appDirty || !fs.existsSync(SENT_STATE_PATH)) {
    writeJson(SENT_STATE_PATH, { updatedAt: new Date().toISOString(), sentKeys: Array.from(sentSet).slice(-1000) });
  }
}

run().catch((err) => {
  console.error('Telegram notifier error:', err.message);
  process.exit(1);
});
