#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Serverless Telegram Alert Dispatcher v7.0.0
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
const EXTERNAL_SOURCES_PATH = path.join(ROOT, 'feeds', 'external-sources.json');
const CASES_DIR = path.join(ROOT, 'data', 'cases');
const SENT_STATE_PATH = path.join(CASES_DIR, '.tg-notified-state.json');
const LEGACY_STATE_PATH = path.join(ROOT, 'data', '.tg-notified-state.json');

const BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const GITHUB_TOKEN = (process.env.GITHUB_TOKEN || '').trim();
const REPOSITORY = process.env.GITHUB_REPOSITORY || 'DonMatteoVPN/DonMatteo-VPN-Blacklist';
const PORTAL_URL = (() => {
  const envUrl = String(process.env.PORTAL_URL || '').trim().replace(/\/+$/, '');
  if (envUrl) return envUrl;
  const [owner, repo] = REPOSITORY.split('/');
  if (owner && repo) return `https://${owner.toLowerCase()}.github.io/${repo}`;
  return 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';
})();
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
      'User-Agent': 'DonMatteo-VPN-Blacklist-Notifier/7.0.0',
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


function extractNumericTelegramId(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/^(?:@?tg:)?(-?\d{5,20})$/i);
  return m ? m[1] : '';
}

function resolveChatIdForIdentity(loginOrId, notifStore, linksJson) {
  const raw = String(loginOrId || '').replace(/^@+/, '').trim();
  if (!raw) return '';
  const directTg = extractNumericTelegramId(raw);
  if (directTg) return directTg;
  const low = raw.toLowerCase();
  const subs = notifStore?.subscribers || {};
  const subKey = Object.keys(subs).find((k) => k.toLowerCase() === low);
  if (subKey && /^-?\d{5,20}$/.test(String(subs[subKey]?.chatId || '').trim())) {
    return String(subs[subKey].chatId).trim();
  }
  const byGh = linksJson?.byGithub || {};
  const linkKey = Object.keys(byGh).find((k) => k.toLowerCase() === low);
  if (linkKey && /^-?\d{5,20}$/.test(String(byGh[linkKey]?.telegramId || '').trim())) {
    return String(byGh[linkKey].telegramId).trim();
  }
  return '';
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

  const sendPayload = (useHtml) => fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: cidStr,
      text: useHtml ? payload.text : String(payload.text || '').replace(/<\/?blockquote[^>]*>/gi, '\n').replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n').trim(),
      ...(useHtml ? { parse_mode: 'HTML' } : {}),
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [inlineRow] },
    }),
  });
  let res = await sendPayload(true);
  let json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) {
    console.warn(`Telegram HTML send failed for ${chatId}: ${json.description || res.status}, retrying plain text`);
    res = await sendPayload(false);
    json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      console.warn(`Telegram send failed for ${chatId}: ${json.description || res.status}`);
      return { ok: false, error: json.description || `HTTP ${res.status}` };
    }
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
            forumReply: parsed?.events?.forumReply !== false,
            forumMention: parsed?.events?.forumMention !== false,
            forumSolution: parsed?.events?.forumSolution !== false,
            forumCategoryTopic: Boolean(parsed?.events?.forumCategoryTopic),
            forumModerationReport: parsed?.events?.forumModerationReport !== false,
            caseComment: parsed?.events?.caseComment !== false,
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
            text: `✅ <b>Тестовое уведомление — DonMatteo VPN Blacklist</b>\n<blockquote>👤 <b>GitHub:</b> <code>@${escapeHtml(login)}</code>\n🔔 Подписка активна (работает без сервера через GitHub Actions)!</blockquote>`,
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


function parseAuthorLogins(raw) {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/);
  return Array.from(new Set(arr.map((x) => String(x || '').replace(/^@+/, '').trim().toLowerCase()).filter(Boolean)));
}

function getAppealStakeholderContext(login, ev, config) {
  if (!ev || ev.kind !== 'newAppeal') return null;
  const low = String(login || '').replace(/^@+/, '').trim().toLowerCase();
  if (!low) return null;

  const complaintAuthors = new Set(parseAuthorLogins([ev.author, ...(Array.isArray(ev.reporters) ? ev.reporters : [])]));
  const isComplaintAuthor = complaintAuthors.has(low);

  const matchedSourceNames = [];
  const evSrcIds = new Set((Array.isArray(ev.externalSources) ? ev.externalSources : []).map((s) => String(typeof s === 'object' ? (s.id || s.name) : s).toLowerCase()));
  const evSrcNames = new Set((Array.isArray(ev.externalSources) ? ev.externalSources : []).map((s) => String(typeof s === 'object' ? (s.name || s.id) : s).toLowerCase()));

  for (const cfgSrc of (Array.isArray(config?.externalSources) ? config.externalSources : [])) {
    if (!cfgSrc) continue;
    const cfgId = String(cfgSrc.id || '').toLowerCase();
    const cfgName = String(cfgSrc.name || '').toLowerCase();
    const matchesCase = (cfgId && evSrcIds.has(cfgId)) || (cfgName && evSrcNames.has(cfgName)) || (cfgId === 'bedolaga' && ev.inBedolagaUpstream);
    if (!matchesCase) continue;
    const srcAuthors = parseAuthorLogins([cfgSrc.author, ...(Array.isArray(cfgSrc.authors) ? cfgSrc.authors : [])]);
    if (srcAuthors.includes(low)) {
      matchedSourceNames.push(String(cfgSrc.name || cfgSrc.id));
    }
  }

  const isSourceAuthor = matchedSourceNames.length > 0;
  if (!isComplaintAuthor && !isSourceAuthor) return null;
  return {
    type: isComplaintAuthor && isSourceAuthor ? 'both' : (isComplaintAuthor ? 'complaint_author' : 'source_author'),
    isComplaintAuthor,
    isSourceAuthor,
    sourceNames: Array.from(new Set(matchedSourceNames)),
  };
}

function formatRichMessage(ev, config, pagesUrl, isMandatoryForUser, stakeholderCtx = null) {
  const cleanBase = String(pagesUrl || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist').replace(/\/+$/, '');
  const eventUrl = ev.url || `${cleanBase}/#/case/${ev.telegramId}`;
  let mandatoryBadge = isMandatoryForUser ? '\n🔒 <i>Обязательное уведомление для вашей роли</i>' : '';
  if (stakeholderCtx) {
    if (stakeholderCtx.type === 'both') mandatoryBadge = '\n🚨 <b>Обязательное персональное уведомление автору жалобы и внешней базы</b>';
    else if (stakeholderCtx.type === 'complaint_author') mandatoryBadge = '\n🚨 <b>Обязательное персональное уведомление автору жалобы</b>';
    else mandatoryBadge = '\n🚨 <b>Обязательное персональное уведомление автору внешнего списка</b>';
  }

  if (ev.kind === 'externalSync') {
    const text = [
      `🌐 <b>Обновлены внешние базы чёрных списков</b>`,
      `<blockquote>📦 <b>Всего записей:</b> <code>${ev.totalExternal}</code>\n🔗 <b>Источников:</b> ${escapeHtml(ev.sourcesSummary)}</blockquote>`,
      mandatoryBadge ? mandatoryBadge.trim() : '',
    ].filter(Boolean).join('\n');
    return { text, eventUrl: `${cleanBase}/#/bedolaga`, buttonText: 'Открыть внешние базы ↗' };
  }

  const catText = resolveCategoryLabel(config, ev.category);
  const allIds = Array.from(new Set([
    String(ev.telegramId || ''),
    ...(Array.isArray(ev.telegramIds) ? ev.telegramIds.map(String) : []),
  ].filter((x) => /^\d{5,15}$/.test(x))));
  const idDisplay = allIds.length > 5
    ? `${escapeHtml(allIds[0])} +${allIds.length - 1} ID`
    : (allIds.length > 1 ? `${allIds.map(escapeHtml).join(', ')} (Аккаунтов: ${allIds.length})` : escapeHtml(allIds[0] || ev.telegramId));
  const allUsers = Array.from(new Set([
    ...(Array.isArray(ev.usernames) ? ev.usernames : []),
    ...(ev.username ? [ev.username] : []),
  ].map((u) => String(u || '').replace(/^@+/, '').trim()).filter(Boolean)));
  const userPart = allUsers.length
    ? ` (${allUsers.slice(0, 5).map((u) => `@${escapeHtml(u)}`).join(', ')}${allUsers.length > 5 ? ` +${allUsers.length - 5}` : ''})`
    : '';
  const votesFor = ev.votes?.scoreFor ?? 0;
  const votesAgainst = ev.votes?.scoreAgainst ?? 0;
  const reporters = Array.isArray(ev.reporters) && ev.reporters.length ? ev.reporters : (ev.author ? [ev.author] : []);

  let headerLine = `${ev.badgeIcon || '🔔'} <b>${escapeHtml(ev.title)}</b>`;
  let specialLeadLine = '';
  let btnLabel = ev.buttonText || 'Открыть событие на форуме ↗';

  if (stakeholderCtx) {
    btnLabel = '🚨 Проверить апелляцию ↗';
    const srcListStr = (stakeholderCtx.sourceNames || []).map((s) => escapeHtml(s)).join(', ');
    if (stakeholderCtx.type === 'both') {
      headerLine = `🚨⚖️ <b>Апелляция: ваша жалоба и внешняя база</b>`;
      specialLeadLine = `⚡ <b>Подана апелляция по вашей жалобе и записи из вашего списка (${srcListStr})!</b> Проверьте контрдоказательства и проголосуйте.`;
    } else if (stakeholderCtx.type === 'complaint_author') {
      headerLine = `🚨⚖️ <b>Апелляция по вашей жалобе</b>`;
      specialLeadLine = `⚡ <b>На поданную вами жалобу открыта апелляция!</b> Проверьте контрдоказательства и примите участие в голосовании.`;
    } else {
      headerLine = `🚨🌐 <b>Апелляция по вашей внешней базе</b>`;
      specialLeadLine = `⚡ <b>По записи из вашего стороннего списка (${srcListStr}) открыта апелляция!</b> Проверьте обоснование и статус записи.`;
    }
  }

  const metaLines = [
    `👤 <b>Telegram ID:</b> <code>${idDisplay}</code>${userPart}`,
    `📂 <b>Категория:</b> ${escapeHtml(catText)}`,
    `📌 <b>Статус:</b> <code>${escapeHtml(ev.status || '—')}</code>`,
    `🗳 <b>Голоса:</b> 👍 <b>${votesFor}</b> · 👎 <b>${votesAgainst}</b> · 📎 Пруфов: <b>${ev.evidenceCount ?? 0}</b>`,
  ];
  if (stakeholderCtx?.sourceNames?.length) {
    metaLines.push(`🌐 <b>Ваша внешняя база:</b> ${stakeholderCtx.sourceNames.map((s) => `<code>${escapeHtml(s)}</code>`).join(', ')}`);
  } else if (Array.isArray(ev.externalSources) && ev.externalSources.length) {
    metaLines.push(`🌐 <b>Внешние базы:</b> ${ev.externalSources.map((s) => escapeHtml(typeof s === 'object' ? (s.name || s.id) : s)).join(', ')}`);
  }
  if (Array.isArray(ev.emails) && ev.emails.length) metaLines.push(`📧 <b>Email:</b> <code>${escapeHtml(ev.emails.join(', '))}</code>`);
  if (reporters.length) {
    const fmtRep = (raw) => {
      const s = String(raw || '').trim();
      const mId = s.match(/^tg:(\d{5,15})$/i);
      if (mId) return `TG <code>${mId[1]}</code>`;
      const mU = s.match(/^tg:@?([A-Za-z0-9_]{2,64})$/i);
      if (mU) return `@${escapeHtml(mU[1])} (TG)`;
      return `@${escapeHtml(s.replace(/^@+/, ''))}`;
    };
    metaLines.push(`👥 <b>Пожаловались (${reporters.length}):</b> ${reporters.slice(0, 5).map(fmtRep).join(', ')}${reporters.length > 5 ? ` +${reporters.length - 5}` : ''}`);
  }
  const cleanSummary = ev.summary ? String(ev.summary).replace(/\s+/g, ' ').trim().slice(0, 320) : '';
  const summaryTag = cleanSummary.length > 180 ? 'blockquote expandable' : 'blockquote';
  const lines = [
    headerLine,
    ...(specialLeadLine ? [`<blockquote>${specialLeadLine}</blockquote>`] : []),
    `<blockquote>${metaLines.join('\n')}</blockquote>`,
    ...(cleanSummary ? [`<${summaryTag}>💬 <i>«${escapeHtml(cleanSummary)}»</i></blockquote>`] : []),
    ...(mandatoryBadge ? [mandatoryBadge.trim()] : []),
  ];

  return { text: lines.join('\n'), eventUrl, buttonText: btnLabel };
}

function checkDeliveryForSubscriber(login, sub, ev, rolesJson, config) {
  if (!sub || !sub.chatId || !/^-?\d{5,20}$/.test(String(sub.chatId).trim())) return { send: false, mandatory: false, stakeholderCtx: null };
  const stakeholderCtx = getAppealStakeholderContext(login, ev, config);
  if (stakeholderCtx) return { send: true, mandatory: true, stakeholderCtx };

  const roleId = resolveUserRoleId(rolesJson, login);
  const mandatoryForRole = roleId && Array.isArray(config?.mandatoryNotifications?.[roleId]) ? config.mandatoryNotifications[roleId] : [];
  if (mandatoryForRole.includes(ev.kind)) return { send: true, mandatory: true, stakeholderCtx: null };
  if (sub.enabled === false) return { send: false, mandatory: false };

  const events = sub.events || {};
  if (ev.kind === 'newReport' && events.newReport === false) return { send: false, mandatory: false };
  if (ev.kind === 'newProof' && events.newProof === false) return { send: false, mandatory: false };
  if (ev.kind === 'newAppeal' && events.newAppeal === false) return { send: false, mandatory: false };
  if (ev.kind === 'banDecided' && events.banDecided === false) return { send: false, mandatory: false };
  if (ev.kind === 'unbanDecided' && events.unbanDecided === false) return { send: false, mandatory: false };
  if (ev.kind === 'externalSync' && !events.externalSync && !events.bedolagaSync) return { send: false, mandatory: false };
  if (ev.kind === 'sourceQuarantined' && events.sourceQuarantined === false) return { send: false, mandatory: false };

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


async function dispatchApplicationIssueAlerts(notifStore, rolesJson, sentSet, pagesUrl, config, linksJson = { byGithub: {}, byTelegram: {} }) {
  if (/^(1|true|yes)$/i.test(String(process.env.SKIP_APP_CHAT_ALERTS || '').trim())) return false;
  if (!GITHUB_TOKEN || !BOT_TOKEN) return false;
  let dirty = false;
  const subs = Object.entries(notifStore.subscribers || {});
  if (!subs.length) return false;

  const mandatoryMap = config?.mandatoryNotifications || {};
  const cacheVer = String(config?.version || '7.0.0');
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

    const allApproverSubs = subs.filter(([login, sub]) => {
      if (!sub?.chatId || !/^-?\d{5,20}$/.test(String(sub.chatId).trim())) return false;
      const roleDef = resolveUserRoleDef(rolesJson, login);
      if (!roleDef) return false;
      return isRoleReq
        ? Boolean(roleDef.canManageRoles || roleDef.canApproveRoleRequests)
        : Boolean(roleDef.canManageRoles || roleDef.canApproveSourceRequests);
    });
    if (!recipients.length && !allApproverSubs.length && !subs.length) continue;

    try {
      const issues = await ghApi(`/repos/${REPOSITORY}/issues?state=all&labels=${label}&per_page=25`);
      for (const iss of (Array.isArray(issues) ? issues : [])) {
        if (!iss || iss.pull_request) continue;
        const issLabels = (iss.labels || []).map((l) => String(l?.name || '').toLowerCase());
        if (issLabels.includes('status:deleted')) continue;
        const key = `${label}:${iss.number}`;
        const markerRxTop = isRoleReq ? /<!--\s*DM_ROLE_REQUEST\s*([\s\S]*?)\s*-->/ : /<!--\s*DM_SOURCE_REQUEST\s*([\s\S]*?)\s*-->/;
        let realApplicant = iss.user?.login || 'user';
        const pmTop = String(iss.body || '').match(markerRxTop);
        if (pmTop) { try { const pTop = JSON.parse(pmTop[1]); if (pTop?.applicant) realApplicant = String(pTop.applicant).replace(/^@+/, '').trim(); } catch {} }

        if (iss.state === 'open' && !sentSet.has(key)) {
          const title = isRoleReq ? 'Новая входящая заявка на роль' : 'Новая заявка на добавление внешнего списка';
          const sentNewReqChats = new Set();
          for (const [login, sub] of recipients) {
            const cid = String(sub.chatId || '').trim();
            if (!cid || sentNewReqChats.has(cid)) continue;
            sentNewReqChats.add(cid);
            const roleDef = resolveUserRoleDef(rolesJson, login);
            const isMand = roleDef && Array.isArray(mandatoryMap[roleDef.id]) && mandatoryMap[roleDef.id].includes('incomingRequest');
            const text = [
              `<b>${isRoleReq ? '🙋' : '🌐'} ${title}</b>`,
              `<blockquote><b>От:</b> @${escapeHtml(realApplicant)}\n<b>Тема:</b> ${escapeHtml(iss.title || '')}</blockquote>`,
              isMand ? `🔒 <i>Обязательное уведомление для вашей роли</i>` : `<i>Рассмотрите заявку в панели управления</i>`,
            ].join('\n');
            await sendTelegramRich(cid, {
              text,
              eventUrl: `${pagesUrl}/#/roles`,
              buttonText: 'Открыть панель управления ↗',
            }, useMiniApp, cacheVer);
          }
          sentSet.add(key);
          dirty = true;
        }

        // Always deliver internal chat & status messages (`DM_APP_CHAT`) to applicant and approvers with strict deduplication!
        try {
          const comments = await ghApi(`/repos/${REPOSITORY}/issues/${iss.number}/comments?per_page=100`);
          const markerRx = isRoleReq ? /<!--\s*DM_ROLE_REQUEST\s*([\s\S]*?)\s*-->/ : /<!--\s*DM_SOURCE_REQUEST\s*([\s\S]*?)\s*-->/;
          const pm = String(iss.body || '').match(markerRx);
          let applicantLogin = iss.user?.login || '';
          if (pm) { try { const parsed = JSON.parse(pm[1]); if (parsed?.applicant) applicantLogin = String(parsed.applicant).trim(); } catch {} }

          for (const cm of (Array.isArray(comments) ? comments : [])) {
            const cmMatch = String(cm?.body || '').match(/<!--\s*DM_APP_CHAT\s*([\s\S]*?)\s*-->/);
            if (!cmMatch) continue;
            let chatObj = null;
            try { chatObj = JSON.parse(cmMatch[1]); } catch {}
            if (!chatObj) continue;

            const cKey = `app-chat:${iss.number}:${cm.id}`;
            if (sentSet.has(cKey)) continue;

            const senderLogin = String(chatObj.actor || cm.user?.login || '').trim();
            const actionName = String(chatObj.action || 'message').toLowerCase();
            const normMsg = String(chatObj.message || '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 140);
            const tsMs = Date.parse(chatObj.at || cm.created_at || '') || Date.now();
            const bucket5m = Math.floor(tsMs / (5 * 60 * 1000));
            const contentDedupKey = `app-chat-dedup:${iss.number}:${actionName}:${senderLogin.toLowerCase()}:${bucket5m}:${normMsg}`;

            if (sentSet.has(contentDedupKey)) {
              sentSet.add(cKey);
              dirty = true;
              continue;
            }

            const isFromApplicant = senderLogin.toLowerCase() === applicantLogin.toLowerCase() && chatObj.role !== 'reviewer';
            const actionLabels = {
              approve: 'Заявка одобрена',
              reject: 'Заявка отклонена',
              resubmit: 'Повторная подача заявки на рассмотрение',
              needs_revision: 'Заявка отправлена на доработку',
              clarification: 'Запрос пояснений по заявке',
              message: 'Новое сообщение в чате заявки',
            };
            const headLabel = actionLabels[actionName] || 'Новое сообщение по заявке';
            const targetRoute = isRoleReq ? '#/rules' : '#/bedolaga';
            const msgText = [
              `<b>💬 ${headLabel} (#${iss.number})</b>`,
              `<blockquote><b>Заявка:</b> ${escapeHtml(iss.title || '')}\n<b>От:</b> @${escapeHtml(senderLogin)}</blockquote>`,
              chatObj.message ? `<blockquote><i>«${escapeHtml(String(chatObj.message).slice(0, 320))}»</i></blockquote>` : '',
              `🔒 <i>Личное сообщение по заявке (доставляется всегда)</i>`,
            ].filter(Boolean).join('\n');

            const sentChatIds = new Set();
            if (isFromApplicant) {
              for (const [, sub] of allApproverSubs) {
                const cid = String(sub.chatId || '').trim();
                if (!cid || sentChatIds.has(cid)) continue;
                sentChatIds.add(cid);
                await sendTelegramRich(cid, {
                  text: msgText,
                  eventUrl: `${pagesUrl}/#/roles`,
                  buttonText: 'Ответить в чате заявки ↗',
                }, useMiniApp, cacheVer);
              }
            } else if (applicantLogin) {
              let parsedApplicantTg = '';
              if (pm) { try { const po = JSON.parse(pm[1]); parsedApplicantTg = String(po?.applicantTelegramId || po?.telegram || '').trim(); } catch {} }
              const cid = resolveChatIdForIdentity(applicantLogin, notifStore, linksJson)
                || extractNumericTelegramId(parsedApplicantTg);
              if (cid && /^-?\d{5,20}$/.test(cid) && !sentChatIds.has(cid)) {
                sentChatIds.add(cid);
                await sendTelegramRich(cid, {
                  text: msgText,
                  eventUrl: `${pagesUrl}/${targetRoute}`,
                  buttonText: 'Открыть чат по заявке ↗',
                }, useMiniApp, cacheVer);
              }
            }

            sentSet.add(cKey);
            sentSet.add(contentDedupKey);
            dirty = true;
          }
        } catch {}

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
  const externalRegistry = readJson(EXTERNAL_SOURCES_PATH, { entries: {} });
  // Auto-ensure ALL linked GitHub accounts (staff, complaint authors & external list owners) have a deliverable chatId for mandatory alerts!
  for (const [ghLogin, rec] of Object.entries(linksJson?.byGithub || {})) {
    const tid = String(rec?.telegramId || '').trim();
    if (!/^-?\d{5,20}$/.test(tid)) continue;
    notifStore.subscribers = notifStore.subscribers || {};
    const existingKey = Object.keys(notifStore.subscribers).find((k) => k.toLowerCase() === ghLogin.toLowerCase());
    if (!existingKey) {
      const rId = resolveUserRoleId(rolesJson, ghLogin);
      const hasRoleMand = Boolean(rId && Array.isArray(config?.mandatoryNotifications?.[rId]) && config.mandatoryNotifications[rId].length);
      notifStore.subscribers[ghLogin] = { login: ghLogin, enabled: hasRoleMand, chatId: tid, events: {} };
    } else if (!notifStore.subscribers[existingKey].chatId) {
      notifStore.subscribers[existingKey].chatId = tid;
    }
  }
  const pagesUrl = String(config.pagesUrl || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist').replace(/\/+$/, '');

  if (TEST_CHAT_ID && /^-?\d{5,20}$/.test(TEST_CHAT_ID) && BOT_TOKEN) {
    await sendTelegramRich(TEST_CHAT_ID, {
      text: `✅ <b>Тестовое уведомление — DonMatteo VPN Blacklist</b>\n<blockquote>${TEST_LOGIN ? `👤 <b>Аккаунт:</b> <code>@${escapeHtml(TEST_LOGIN)}</code>\n` : ''}🔔 Telegram-бот работает корректно!</blockquote>`,
      eventUrl: `${pagesUrl}/#/feed`,
      buttonText: 'Открыть форум ↗',
    }, Boolean(config?.telegramMiniAppEnabled), String(config?.version || '7.0.0'));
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
  const appDirty = await dispatchApplicationIssueAlerts(notifStore, rolesJson, sentSet, pagesUrl, config, linksJson);
  const nowMs = Date.now();
  const COLD_START_WINDOW_MS = 20 * 60 * 1000;
  let stateDirty = false;
  const events = [];

  for (const c of (index.cases || [])) {
    const baseIds = Array.from(new Set([
      String(c.telegramId || ''),
      ...(Array.isArray(c.telegramIds) ? c.telegramIds.map(String) : []),
    ].filter((x) => /^\d{5,15}$/.test(x))));
    const baseUsers = Array.from(new Set((Array.isArray(c.usernames) ? c.usernames : []).map((u) => String(u || '').replace(/^@+/, '').trim()).filter(Boolean)));
    const base = {
      telegramId: String(c.telegramId),
      telegramIds: baseIds,
      username: baseUsers[0] || '',
      usernames: baseUsers,
      emails: Array.isArray(c.emails) ? c.emails : [],
      category: c.category || 'other',
      status: c.status,
      summary: c.summary || '',
      author: c.author || '',
      reporters: c.reporters || (c.author ? [c.author] : []),
      votes: c.votes || { scoreFor: 0, scoreAgainst: 0 },
      evidenceCount: c.evidenceCount || 0,
      inBedolagaUpstream: Boolean(c.inBedolagaUpstream),
      externalSources: Array.isArray(c.externalSources) && c.externalSources.length
        ? c.externalSources
        : (externalRegistry?.entries?.[String(c.telegramId)]?.sources || []),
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
      const verdictStamp = c.lastVerdict?.at || c.updatedAt || '';
      considerEvent(`banned:${c.telegramId}:${verdictStamp}`, { kind: 'banDecided', badgeIcon: '🔴', title: 'Вынесен бан (в чёрном списке)', buttonText: 'Открыть карточку бана ↗' }, verdictStamp);
    } else if (c.status === 'UNBANNED') {
      const verdictStamp = c.lastVerdict?.at || c.updatedAt || '';
      considerEvent(`unbanned:${c.telegramId}:${verdictStamp}`, { kind: 'unbanDecided', badgeIcon: '🟢', title: 'Бан снят (Разбанен)', buttonText: 'Открыть историю кейса ↗' }, verdictStamp);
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

  if (events.length && BOT_TOKEN) {
    let sentCount = 0;
    for (const ev of events) {
      const sentChatIds = new Set();
      for (const [login, sub] of subs) {
        const decision = checkDeliveryForSubscriber(login, sub, ev, rolesJson, config);
        if (decision.send) {
          const cid = String(sub.chatId).trim();
          if (sentChatIds.has(cid)) continue;
          const rich = formatRichMessage(ev, config, pagesUrl, decision.mandatory, decision.stakeholderCtx || null);
          await sendTelegramRich(cid, rich, Boolean(config?.telegramMiniAppEnabled), String(config?.version || '7.0.0'));
          sentChatIds.add(cid);
          sentCount += 1;
        }
      }

      if (ev.kind === 'newAppeal' && Array.isArray(config?.externalSources)) {
        const evSrcIds = new Set((ev.externalSources || []).map((s) => String(typeof s === 'object' ? (s.id || s.name) : s).toLowerCase()));
        const evSrcNames = new Set((ev.externalSources || []).map((s) => String(typeof s === 'object' ? (s.name || s.id) : s).toLowerCase()));
        for (const cfgSrc of config.externalSources) {
          const cfgId = String(cfgSrc?.id || '').toLowerCase();
          const cfgName = String(cfgSrc?.name || '').toLowerCase();
          const matchesCase = (cfgId && evSrcIds.has(cfgId)) || (cfgName && evSrcNames.has(cfgName)) || (cfgId === 'bedolaga' && ev.inBedolagaUpstream);
          if (!matchesCase) continue;
          const directCid = String(cfgSrc.authorChatId || cfgSrc.contact || '').trim();
          if (/^-?\d{5,20}$/.test(directCid) && !sentChatIds.has(directCid)) {
            const rich = formatRichMessage(ev, config, pagesUrl, true, {
              type: 'source_author', isComplaintAuthor: false, isSourceAuthor: true, sourceNames: [String(cfgSrc.name || cfgSrc.id)],
            });
            await sendTelegramRich(directCid, rich, Boolean(config?.telegramMiniAppEnabled), String(config?.version || '7.0.0'));
            sentChatIds.add(directCid);
            sentCount += 1;
          }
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
