#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Per-User Configurable Telegram Notification Dispatcher
 *  Respects each user's personal event filters, categories, ID watch & status!
 *
 *  GitHub Secrets required to send Telegram messages:
 *    TELEGRAM_BOT_TOKEN — token from @BotFather (optional; gracefully skips if unset)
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

function formatMessage(ev, pagesUrl) {
  const lines = [
    `🔔 <b>${ev.title}</b>`,
    `🆔 Telegram ID: <code>${ev.telegramId}</code>${ev.username ? ` (@${ev.username})` : ''}`,
    `📂 Категория: <b>${ev.categoryLabel || ev.category || '—'}</b>`,
    `📌 Статус: <b>${ev.status || '—'}</b>`,
  ];
  if (ev.summary) {
    lines.push(`📝 ${String(ev.summary).slice(0, 220)}`);
  }
  lines.push(`<a href="${pagesUrl}/#/case/${ev.telegramId}">Открыть тему на форуме ↗</a>`);
  return lines.join('\n');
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

async function sendTelegram(chatId, htmlText) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: String(chatId).trim(),
      text: htmlText,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
  });
  if (!res.ok) {
    const err = await res.text().catch(() => '');
    console.warn(`Telegram send failed for ${chatId}: ${err.slice(0, 160)}`);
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
      categoryLabel: c.category || 'other',
      status: c.status,
      summary: c.summary || '',
    };

    if (c.status === 'PENDING') {
      const k = `report:${c.telegramId}:${c.updatedAt}`;
      if (!sentSet.has(k)) {
        events.push({ ...base, key: k, kind: 'new_report', title: 'Новая заявка на блокировку' });
      }
    } else if (c.status === 'APPEALED') {
      const k = `appeal:${c.telegramId}:${c.updatedAt}`;
      if (!sentSet.has(k)) {
        events.push({ ...base, key: k, kind: 'new_appeal', title: 'Открыта апелляция на разбан' });
      }
    } else if (c.status === 'BANNED') {
      const k = `banned:${c.telegramId}:${c.updatedAt}`;
      if (!sentSet.has(k)) {
        events.push({ ...base, key: k, kind: 'ban_decided', title: 'Вынесен бан (в чёрном списке)' });
      }
    } else if (c.status === 'UNBANNED') {
      const k = `unbanned:${c.telegramId}:${c.updatedAt}`;
      if (!sentSet.has(k)) {
        events.push({ ...base, key: k, kind: 'unban_decided', title: 'Пользователь разбанен по апелляции' });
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
    const htmlMsg = formatMessage(ev, pagesUrl);
    for (const [, sub] of subs) {
      if (userWantsEvent(sub, ev)) {
        await sendTelegram(sub.chatId, htmlMsg);
      }
    }
    sentSet.add(ev.key);
  }

  const trimmedKeys = Array.from(sentSet).slice(-500);
  writeJson(SENT_STATE_PATH, { updatedAt: new Date().toISOString(), sentKeys: trimmedKeys });
  console.log(`Dispatched ${events.length} Telegram event(s) across ${subs.length} subscriber(s).`);
}

run().catch((err) => {
  console.error('Telegram notifier error:', err.message);
  process.exit(1);
});
