#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Rich Telegram Alert Dispatcher with Inline Action Button
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const NOTIF_PATH = path.join(ROOT, 'data', 'notifications.json');
const INDEX_PATH = path.join(ROOT, 'data', 'index.json');
const CONFIG_PATH = path.join(ROOT, 'data', 'config.json');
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
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveCategoryLabel(config, catId) {
  const cats = Array.isArray(config?.categories) ? config.categories : [];
  const found = cats.find((c) => c.id === catId);
  if (found) return `${found.icon ? found.icon + ' ' : ''}${found.label}`;
  if (catId === 'appeals') return '🟣 Апелляция на разбан';
  return catId || '📎 Другое нарушение';
}

function buildEventUrl(ev, pagesUrl) {
  const cleanBase = String(pagesUrl || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist').replace(/\/+$/, '');
  if (ev.issueUrl && /^https?:\/\//i.test(ev.issueUrl)) {
    return `${cleanBase}/#/case/${ev.telegramId}`;
  }
  return `${cleanBase}/#/case/${ev.telegramId}`;
}

function formatRichMessage(ev, config, pagesUrl) {
  const eventUrl = buildEventUrl(ev, pagesUrl);
  const catText = resolveCategoryLabel(config, ev.category);
  const userPart = ev.username ? ` (@${escapeHtml(ev.username)})` : '';
  const votesFor = ev.votes?.scoreFor ?? 0;
  const votesAgainst = ev.votes?.scoreAgainst ?? 0;

  const lines = [
    `${ev.badgeIcon || '🔔'} <b>${escapeHtml(ev.title)}</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `👤 <b>Нарушитель:</b> <code>${escapeHtml(ev.telegramId)}</code>${userPart}`,
    `📂 <b>Категория:</b> ${escapeHtml(catText)}`,
    `📌 <b>Статус:</b> <code>${escapeHtml(ev.status || '—')}</code>`,
    `🗳 <b>Голоса:</b> 👍 <b>${votesFor}</b> · 👎 <b>${votesAgainst}</b> · 📎 Пруфов: <b>${ev.evidenceCount ?? 0}</b>`,
  ];

  if (ev.author) {
    lines.push(`✍️ <b>Автор:</b> @${escapeHtml(ev.author)}`);
  }
  if (ev.summary) {
    const cleanSum = String(ev.summary).replace(/\s+/g, ' ').trim().slice(0, 260);
    lines.push('', `💬 <i>«${escapeHtml(cleanSum)}»</i>`);
  }
  lines.push('', `🔗 <a href="${escapeHtml(eventUrl)}">${escapeHtml(eventUrl)}</a>`);

  return {
    text: lines.join('\n'),
    eventUrl,
    buttonText: ev.buttonText || 'Открыть событие на форуме ↗',
  };
}

function userWantsEvent(sub, ev) {
  if (!sub || sub.enabled === false) return false;
  if (!sub.chatId || !/^-?\d{5,20}$/.test(String(sub.chatId).trim())) return false;

  const events = sub.events || {};
  if (ev.kind === 'new_report' && events.newReport === false) return false;
  if (ev.kind === 'new_appeal' && events.newAppeal === false) return false;
  if (ev.kind === 'ban_decided' && events.banDecided === false) return false;
  if (ev.kind === 'unban_decided' && events.unbanDecided === false) return false;
  if (ev.kind === 'bedolaga_sync' && events.bedolagaSync === false) return false;

  const cats = Array.isArray(sub.categories) ? sub.categories : [];
  if (cats.length > 0 && ev.category && !cats.includes(ev.category) && ev.kind !== 'bedolaga_sync') {
    return false;
  }

  const watched = Array.isArray(sub.watchedIds) ? sub.watchedIds.map(String).filter(Boolean) : [];
  if (watched.length > 0 && ev.telegramId && !watched.includes(String(ev.telegramId))) {
    return false;
  }

  return true;
}

async function sendTelegramRich(chatId, payload) {
  const body = {
    chat_id: String(chatId).trim(),
    text: payload.text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: {
      inline_keyboard: [
        [{ text: payload.buttonText, url: payload.eventUrl }],
      ],
    },
  };

  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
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
  const pagesUrl = config.pagesUrl || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';
  const prevSent = readJson(SENT_STATE_PATH, { sentKeys: [] });
  const sentSet = new Set(prevSent.sentKeys || []);

  const subs = Object.entries(notifStore.subscribers || {});
  if (!subs.length) {
    console.log('No Telegram notification subscribers configured yet.');
    return;
  }

  const events = [];
  for (const c of (index.cases || [])) {
    const base = {
      telegramId: String(c.telegramId),
      username: (c.usernames || [])[0] || '',
      category: c.category || 'other',
      status: c.status,
      summary: c.summary || '',
      author: c.author || '',
      votes: c.votes || { scoreFor: 0, scoreAgainst: 0 },
      evidenceCount: c.evidenceCount || 0,
      issueUrl: c.activeIssue?.url || '',
    };

    if (c.status === 'PENDING') {
      const k = `report:${c.telegramId}:${c.updatedAt}`;
      if (!sentSet.has(k)) {
        events.push({ ...base, key: k, kind: 'new_report', badgeIcon: '🟡', title: 'Новая заявка на блокировку', buttonText: 'Открыть голосование ↗' });
      }
    } else if (c.status === 'APPEALED') {
      const k = `appeal:${c.telegramId}:${c.updatedAt}`;
      if (!sentSet.has(k)) {
        events.push({ ...base, key: k, kind: 'new_appeal', badgeIcon: '🟣', title: 'Открыта апелляция на разбан', buttonText: 'Открыть апелляцию ↗' });
      }
    } else if (c.status === 'BANNED') {
      const k = `banned:${c.telegramId}:${c.updatedAt}`;
      if (!sentSet.has(k)) {
        events.push({ ...base, key: k, kind: 'ban_decided', badgeIcon: '🔴', title: 'Вынесен бан (чёрный список)', buttonText: 'Открыть карточку бана ↗' });
      }
    } else if (c.status === 'UNBANNED') {
      const k = `unbanned:${c.telegramId}:${c.updatedAt}`;
      if (!sentSet.has(k)) {
        events.push({ ...base, key: k, kind: 'unban_decided', badgeIcon: '🟢', title: 'Пользователь разбанен', buttonText: 'Открыть историю кейса ↗' });
      }
    }
  }

  if (!events.length) {
    console.log('No new notification events to dispatch.');
    return;
  }

  if (!BOT_TOKEN) {
    console.log(`TELEGRAM_BOT_TOKEN not set; ${events.length} event(s) queued without sending.`);
    return;
  }

  for (const ev of events) {
    const rich = formatRichMessage(ev, config, pagesUrl);
    for (const [, sub] of subs) {
      if (userWantsEvent(sub, ev)) {
        await sendTelegramRich(sub.chatId, rich);
      }
    }
    sentSet.add(ev.key);
  }

  const trimmedKeys = Array.from(sentSet).slice(-500);
  writeJson(SENT_STATE_PATH, { updatedAt: new Date().toISOString(), sentKeys: trimmedKeys });
  console.log(`Dispatched ${events.length} rich Telegram notification(s) across ${subs.length} subscriber(s).`);
}

run().catch((err) => {
  console.error('Telegram notifier error:', err.message);
  process.exit(1);
});
