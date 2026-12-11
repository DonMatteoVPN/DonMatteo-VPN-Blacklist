#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Rich Telegram Alert Dispatcher with Mandatory Role Rules v5.0.0
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const NOTIF_PATH = path.join(ROOT, 'data', 'notifications.json');
const INDEX_PATH = path.join(ROOT, 'data', 'index.json');
const CONFIG_PATH = path.join(ROOT, 'data', 'config.json');
const ROLES_PATH = path.join(ROOT, 'data', 'roles.json');
const BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const SENT_STATE_PATH = path.join(ROOT, 'data', '.tg-notified-state.json');

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return fallback;
  }
}

function writeJson(p, d) {
  fs.writeFileSync(p, JSON.stringify(d, null, 2) + '\n', 'utf8');
}

function escapeHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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

function resolveCategoryLabel(config, catId) {
  const cats = Array.isArray(config?.categories) ? config.categories : [];
  const found = cats.find((c) => c.id === catId);
  if (found) return `${found.icon ? found.icon + ' ' : ''}${found.label}`;
  if (catId === 'appeals') return '🟣 Апелляция на разбан';
  return catId || '📎 Другое нарушение';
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

  if (reporters.length) {
    lines.push(`👥 <b>Пожаловались (${reporters.length}):</b> ${reporters.slice(0, 5).map((u) => `@${escapeHtml(u)}`).join(', ')}${reporters.length > 5 ? ` +${reporters.length - 5}` : ''}`);
  }
  if (ev.summary) {
    const cleanSum = String(ev.summary).replace(/\s+/g, ' ').trim().slice(0, 240);
    lines.push('', `💬 <i>«${escapeHtml(cleanSum)}»</i>`);
  }
  if (mandatoryBadge) lines.push(mandatoryBadge.trim());

  return {
    text: lines.join('\n'),
    eventUrl,
    buttonText: ev.buttonText || 'Открыть событие на форуме ↗',
  };
}

function checkDeliveryForSubscriber(login, sub, ev, rolesJson, config) {
  if (!sub || !sub.chatId || !/^-?\d{5,20}$/.test(String(sub.chatId).trim())) {
    return { send: false, mandatory: false };
  }

  const roleId = resolveUserRoleId(rolesJson, login);
  const mandatoryMap = config?.mandatoryNotifications || {};
  const mandatoryForRole = roleId && Array.isArray(mandatoryMap[roleId]) ? mandatoryMap[roleId] : [];
  const isMandatory = mandatoryForRole.includes(ev.kind);
  if (isMandatory) return { send: true, mandatory: true };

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

async function sendTelegramRich(chatId, payload) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: String(chatId).trim(),
      text: payload.text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [[{ text: payload.buttonText, url: payload.eventUrl }]] },
    }),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    console.warn(`Telegram send failed for ${chatId}: ${err.slice(0, 180)}`);
  }
}

async function run() {
  const notifStore = readJson(NOTIF_PATH, { subscribers: {} });
  const index = readJson(INDEX_PATH, { cases: [], stats: {} });
  const config = readJson(CONFIG_PATH, {});
  const rolesJson = readJson(ROLES_PATH, {});
  const pagesUrl = config.pagesUrl || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';
  const prevSent = readJson(SENT_STATE_PATH, { sentKeys: [] });
  const sentSet = new Set(prevSent.sentKeys || []);

  const subs = Object.entries(notifStore.subscribers || {});
  if (!subs.length) { console.log('No Telegram notification subscribers configured yet.'); return; }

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

    if (c.status === 'PENDING') {
      const k = `report:${c.telegramId}:${c.createdAt}`;
      if (!sentSet.has(k)) events.push({ ...base, key: k, kind: 'newReport', badgeIcon: '🟡', title: 'Новая жалоба на блокировку', buttonText: 'Открыть жалобу и голосовать ↗' });
    } else if (c.status === 'APPEALED') {
      const k = `appeal:${c.telegramId}:${c.latestIssueNumber || c.updatedAt}`;
      if (!sentSet.has(k)) events.push({ ...base, key: k, kind: 'newAppeal', badgeIcon: '🟣', title: 'Подана апелляция на разбан', buttonText: 'Открыть апелляцию ↗' });
    } else if (c.status === 'BANNED') {
      const k = `banned:${c.telegramId}:${c.lastVerdict?.at || c.updatedAt}`;
      if (!sentSet.has(k)) events.push({ ...base, key: k, kind: 'banDecided', badgeIcon: '🔴', title: 'Вынесен бан (в чёрном списке)', buttonText: 'Открыть карточку бана ↗' });
    } else if (c.status === 'UNBANNED') {
      const k = `unbanned:${c.telegramId}:${c.lastVerdict?.at || c.updatedAt}`;
      if (!sentSet.has(k)) events.push({ ...base, key: k, kind: 'unbanDecided', badgeIcon: '🟢', title: 'Бан снят (Разбанен)', buttonText: 'Открыть историю кейса ↗' });
    }

    if (c.lastProofAt) {
      const pk = `proof:${c.telegramId}:${c.lastProofAt}`;
      if (!sentSet.has(pk)) events.push({ ...base, key: pk, kind: 'newProof', badgeIcon: '📎', title: `Добавлены жалобы/пруфы (всего заявителей: ${base.reporters.length})`, buttonText: 'Посмотреть доказательства ↗' });
    }
  }

  if (index.stats?.bedolagaSyncedAt && index.stats?.externalTotal > 0) {
    const extKey = `ext:${index.stats.externalTotal}:${index.stats.bedolagaSyncedAt.slice(0, 13)}`;
    if (!sentSet.has(extKey)) {
      const activeNames = (index.stats.externalSources || []).filter((s) => s.enabled !== false).map((s) => `${s.name} (${s.count})`).join(', ');
      events.push({ key: extKey, kind: 'externalSync', totalExternal: index.stats.externalTotal, sourcesSummary: activeNames || 'BEDOLAGA-DEV/VPN-BLACKLIST' });
    }
  }

  if (!events.length) { console.log('No new notification events to dispatch.'); return; }
  if (!BOT_TOKEN) { console.log(`TELEGRAM_BOT_TOKEN not set; ${events.length} event(s) skipped.`); return; }

  let sentCount = 0;
  for (const ev of events) {
    for (const [login, sub] of subs) {
      const decision = checkDeliveryForSubscriber(login, sub, ev, rolesJson, config);
      if (decision.send) {
        const rich = formatRichMessage(ev, config, pagesUrl, decision.mandatory);
        await sendTelegramRich(sub.chatId, rich);
        sentCount += 1;
      }
    }
    sentSet.add(ev.key);
  }

  writeJson(SENT_STATE_PATH, { updatedAt: new Date().toISOString(), sentKeys: Array.from(sentSet).slice(-600) });
  console.log(`Dispatched ${sentCount} Telegram message(s) for ${events.length} event(s).`);
}

run().catch((err) => {
  console.error('Telegram notifier error:', err.message);
  process.exit(1);
});
