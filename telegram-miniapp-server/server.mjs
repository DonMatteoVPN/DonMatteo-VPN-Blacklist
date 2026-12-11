#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Telegram Mini App & Auth Server v5.5.0
 *  Zero external npm dependencies! Pure Node.js 20/24 built-ins.
 *
 *  Features:
 *   1. Cryptographic verification of Telegram Mini App `initData` (WebAppData HMAC-SHA256)
 *   2. Cryptographic verification of Telegram Login Widget (for desktop/mobile browsers)
 *   3. Stateless HMAC-SHA256 JWT sessions (`Authorization: Bearer <jwt>`)
 *   4. Built-in Menu Button setup + lightweight `/start` handler showing Chat ID & Mini App button
 *   5. Secure GitHub API proxy for Telegram users (reports, proofs, comments, notifications, requests)
 * ============================================================================
 */
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Minimal .env loader (when running directly via `node server.mjs` without Docker)
const envPath = path.join(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (!(k in process.env)) process.env[k] = v;
    }
  }
}

const PORT = Number(process.env.PORT || 3080);
const BOT_TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
const GITHUB_REPO_TOKEN = String(process.env.GITHUB_REPO_TOKEN || '').trim();
const GITHUB_REPO = String(process.env.GITHUB_REPO || 'DonMatteoVPN/DonMatteo-VPN-Blacklist').trim();
const PORTAL_URL = String(process.env.PORTAL_URL || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist').replace(/\/+$/, '');
const JWT_SECRET = String(process.env.JWT_SECRET || '').trim() || crypto.createHash('sha256').update(BOT_TOKEN || 'dev-secret').digest('hex');
const SESSION_TTL_SEC = Math.max(3600, Number(process.env.SESSION_TTL_HOURS || 168) * 3600);
const ENABLE_BOT_POLLING = String(process.env.ENABLE_BOT_POLLING || 'true').toLowerCase() === 'true';
const AUTO_SET_MENU_BUTTON = String(process.env.AUTO_SET_MENU_BUTTON || 'true').toLowerCase() === 'true';

let ALLOWED_CORS_ORIGIN = 'https://donmatteovpn.github.io';
try { ALLOWED_CORS_ORIGIN = new URL(PORTAL_URL).origin; } catch {}

if (!BOT_TOKEN) console.warn('[WARN] TELEGRAM_BOT_TOKEN is not set! Telegram verification & bot features will fail.');
if (!GITHUB_REPO_TOKEN) console.warn('[WARN] GITHUB_REPO_TOKEN is not set! GitHub proxy writes will fail.');

// ----------------------------------------------------------------------------
// Crypto Helpers: Telegram WebApp initData, Telegram Login Widget & JWT
// ----------------------------------------------------------------------------
function verifyTelegramWebAppInitData(initDataRaw) {
  if (!BOT_TOKEN || !initDataRaw) return { ok: false, error: 'Missing initData or BOT_TOKEN' };
  const params = new URLSearchParams(String(initDataRaw));
  const receivedHash = params.get('hash');
  if (!receivedHash) return { ok: false, error: 'Missing hash in initData' };

  const pairs = [];
  for (const [k, v] of params.entries()) {
    if (k !== 'hash') pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const a = Buffer.from(computedHash, 'hex');
  const b = Buffer.from(receivedHash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: 'Invalid Telegram WebApp signature' };
  }

  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Math.abs(Math.floor(Date.now() / 1000) - authDate) > 86400) {
    return { ok: false, error: 'Telegram initData expired (>24h)' };
  }

  let tgUser = null;
  try { tgUser = JSON.parse(params.get('user') || 'null'); } catch {}
  if (!tgUser || !tgUser.id) return { ok: false, error: 'Missing user in initData' };

  return {
    ok: true,
    user: {
      id: String(tgUser.id),
      login: `tg:${tgUser.id}`,
      username: String(tgUser.username || '').replace(/^@+/, ''),
      displayName: [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') || (tgUser.username ? `@${tgUser.username}` : `TG ${tgUser.id}`),
      avatar_url: tgUser.photo_url || '',
    },
  };
}

function verifyTelegramLoginWidget(payload) {
  if (!BOT_TOKEN || !payload || typeof payload !== 'object') return { ok: false, error: 'Invalid widget payload' };
  const receivedHash = String(payload.hash || '');
  if (!receivedHash) return { ok: false, error: 'Missing hash' };

  const keys = Object.keys(payload).filter((k) => k !== 'hash' && payload[k] !== undefined && payload[k] !== null && payload[k] !== '').sort();
  const dataCheckString = keys.map((k) => `${k}=${payload[k]}`).join('\n');

  const secretKey = crypto.createHash('sha256').update(BOT_TOKEN).digest();
  const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const a = Buffer.from(computedHash, 'hex');
  const b = Buffer.from(receivedHash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: 'Invalid Telegram Login Widget signature' };
  }

  const authDate = Number(payload.auth_date || 0);
  if (!authDate || Math.abs(Math.floor(Date.now() / 1000) - authDate) > 86400) {
    return { ok: false, error: 'Telegram Login expired (>24h)' };
  }

  const id = String(payload.id || '').replace(/\D/g, '');
  if (!id) return { ok: false, error: 'Missing Telegram user id' };

  return {
    ok: true,
    user: {
      id,
      login: `tg:${id}`,
      username: String(payload.username || '').replace(/^@+/, ''),
      displayName: [payload.first_name, payload.last_name].filter(Boolean).join(' ') || (payload.username ? `@${payload.username}` : `TG ${id}`),
      avatar_url: String(payload.photo_url || ''),
    },
  };
}

function b64urlEncode(str) {
  return Buffer.from(str, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function signSessionJwt(user) {
  const header = b64urlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = b64urlEncode(JSON.stringify({ ...user, iat: now, exp: now + SESSION_TTL_SEC }));
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${header}.${payload}.${sig}`;
}

function verifySessionJwt(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const expected = crypto.createHmac('sha256', JWT_SECRET).update(`${parts[0]}.${parts[1]}`).digest('base64')
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const a = Buffer.from(expected);
    const b = Buffer.from(parts[2]);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(b64urlDecode(parts[1]));
    if (!payload || !payload.id || (payload.exp && payload.exp < Math.floor(Date.now() / 1000))) return null;
    return payload;
  } catch {
    return null;
  }
}

// ----------------------------------------------------------------------------
// GitHub & Telegram API Helpers
// ----------------------------------------------------------------------------
async function ghRepoApi(endpoint, options = {}) {
  if (!GITHUB_REPO_TOKEN) throw new Error('GITHUB_REPO_TOKEN not configured on server');
  const res = await fetch(`https://api.github.com${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${GITHUB_REPO_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'DonMatteo-TG-MiniApp-Server/5.5.0',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) throw new Error(json?.message || `GitHub API HTTP ${res.status}`);
  return json;
}

async function tgBotApi(method, body) {
  if (!BOT_TOKEN) throw new Error('TELEGRAM_BOT_TOKEN not configured');
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) throw new Error(json.description || `Telegram HTTP ${res.status}`);
  return json.result;
}

function sanitizeSlug(raw, fallback = 'other') {
  const c = String(raw || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
  return c || fallback;
}

function sanitizeFileName(rawName) {
  return String(rawName || 'proof.png').replace(/^.*[\\/]/, '').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80) || 'proof.png';
}

function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) { reject(new Error('Payload too large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

// ----------------------------------------------------------------------------
// Optional Built-In Bot Menu Button & /start Responder (Mini App Launcher!)
// ----------------------------------------------------------------------------
async function configureBotMenuButton() {
  if (!BOT_TOKEN || !AUTO_SET_MENU_BUTTON) return;
  try {
    await tgBotApi('setChatMenuButton', {
      menu_button: {
        type: 'web_app',
        text: '🛡️ Blacklist',
        web_app: { url: PORTAL_URL },
      },
    });
    console.log(`[BOT] Menu button configured -> ${PORTAL_URL}`);
  } catch (err) {
    console.warn('[BOT] setChatMenuButton warning:', err.message);
  }
}

async function startBotPollingLoop() {
  if (!BOT_TOKEN || !ENABLE_BOT_POLLING) return;
  let offset = 0;
  console.log('[BOT] Polling /start commands enabled (shows Chat ID & Mini App launcher button).');
  while (true) {
    try {
      const updates = await tgBotApi('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] });
      for (const upd of (Array.isArray(updates) ? updates : [])) {
        offset = upd.update_id + 1;
        const msg = upd.message;
        if (!msg || !msg.chat || !msg.text) continue;
        const text = String(msg.text).trim();
        if (/^\/(start|id|app)\b/i.test(text)) {
          const cid = String(msg.chat.id);
          const uname = msg.from?.username ? ` (@${msg.from.username})` : '';
          await tgBotApi('sendMessage', {
            chat_id: cid,
            parse_mode: 'HTML',
            text: [
              `🛡️ <b>DonMatteo Eco System — VPN Blacklist</b>`,
              `━━━━━━━━━━━━━━━━━━━━`,
              `Привет${uname}! Этот бот присылает уведомления о жалобах, банах и апелляциях.`,
              ``,
              `🆔 <b>Ваш Telegram Chat ID:</b> <code>${cid}</code>`,
              `Нажмите кнопку ниже, чтобы открыть портал прямо внутри Telegram как Mini App:`,
            ].join('\n'),
            reply_markup: {
              inline_keyboard: [
                [{ text: '📱 Открыть VPN Blacklist (Mini App)', web_app: { url: PORTAL_URL } }],
                [{ text: '🔔 Открыть настройки уведомлений', web_app: { url: `${PORTAL_URL}/#/feed` } }],
              ],
            },
          });
        }
      }
    } catch (err) {
      console.warn('[BOT] Polling pause:', err.message);
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
}

// ----------------------------------------------------------------------------
// HTTP API Server
// ----------------------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  const reqOrigin = req.headers.origin || '';
  const corsOrigin = (reqOrigin && reqOrigin === ALLOWED_CORS_ORIGIN) ? reqOrigin : ALLOWED_CORS_ORIGIN;
  const headers = {
    'Access-Control-Allow-Origin': corsOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',
    'Content-Type': 'application/json; charset=utf-8',
  };

  const send = (status, obj) => {
    res.writeHead(status, headers);
    res.end(JSON.stringify(obj));
  };

  if (req.method === 'OPTIONS') { res.writeHead(204, headers); res.end(); return; }

  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);

  try {
    if (url.pathname === '/health' || url.pathname === '/') {
      return send(200, { ok: true, service: 'DonMatteo VPN Blacklist Telegram Mini App Auth', version: '5.5.0', portalUrl: PORTAL_URL });
    }

    // 1. Authenticate via Telegram Mini App initData
    if (url.pathname === '/auth/webapp' && req.method === 'POST') {
      const body = await readJsonBody(req, 64 * 1024);
      const v = verifyTelegramWebAppInitData(body?.initData);
      if (!v.ok) return send(401, { ok: false, error: v.error });
      const sessionToken = signSessionJwt(v.user);
      return send(200, { ok: true, sessionToken, user: v.user });
    }

    // 2. Authenticate via Telegram Login Widget (regular browser)
    if (url.pathname === '/auth/widget' && req.method === 'POST') {
      const body = await readJsonBody(req, 64 * 1024);
      const v = verifyTelegramLoginWidget(body?.user || body);
      if (!v.ok) return send(401, { ok: false, error: v.error });
      const sessionToken = signSessionJwt(v.user);
      return send(200, { ok: true, sessionToken, user: v.user });
    }

    // All routes below require verified Telegram session JWT
    const authHeader = String(req.headers.authorization || '');
    const tgUser = authHeader.startsWith('Bearer ') ? verifySessionJwt(authHeader.slice(7).trim()) : null;
    if (!tgUser) return send(401, { ok: false, error: 'Требуется авторизация через Telegram' });

    if (url.pathname === '/auth/me' && req.method === 'GET') {
      return send(200, { ok: true, user: tgUser });
    }

    // 3. Upload evidence directly into canonical evidence/ folder
    if (url.pathname === '/api/upload-evidence' && req.method === 'POST') {
      const body = await readJsonBody(req, 15 * 1024 * 1024);
      const tgId = String(body?.telegramId || '').replace(/\D/g, '');
      if (!/^\d{5,15}$/.test(tgId)) return send(400, { ok: false, error: 'Некорректный Telegram ID' });
      const b64 = String(body?.contentBase64 || '').replace(/^data:[^;]+;base64,/, '');
      if (!b64 || b64.length > 14 * 1024 * 1024) return send(400, { ok: false, error: 'Файл пустой или > 10 МБ' });

      let folderRel = '';
      if (body?.targetFolder && /^evidence\/[a-z0-9_-]{2,32}\/[0-9]{5,15}(?:_[A-Za-z0-9_]{1,64})?$/.test(String(body.targetFolder))) {
        folderRel = String(body.targetFolder);
      } else {
        const cat = sanitizeSlug(body?.category, 'other');
        const uname = String(body?.username || '').replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 64);
        folderRel = `evidence/${cat}/${uname ? `${tgId}_${uname}` : tgId}`;
      }

      const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
      const safeName = sanitizeFileName(body?.fileName);
      const repoPath = `${folderRel}/${stamp}_${safeName}`;

      await ghRepoApi(`/repos/${GITHUB_REPO}/contents/${repoPath}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `evidence: upload ${safeName} by ${tgUser.login}`,
          content: b64,
          branch: 'main',
        }),
      });
      return send(200, {
        ok: true,
        path: repoPath,
        rawUrl: `https://raw.githubusercontent.com/${GITHUB_REPO}/main/${repoPath}`,
      });
    }

    // 4. Create Issue (report, appeal, role-request, source-request) signed with Telegram author
    if (url.pathname === '/api/issues' && req.method === 'POST') {
      const body = await readJsonBody(req, 256 * 1024);
      const title = String(body?.title || '').trim().slice(0, 180);
      const rawBody = String(body?.body || '').trim();
      const allowedLabels = new Set(['report', 'appeal', 'role-request', 'source-request']);
      const labels = (Array.isArray(body?.labels) ? body.labels : []).filter((l) => allowedLabels.has(String(l)));
      if (!title || !rawBody || !labels.length) return send(400, { ok: false, error: 'Некорректные данные заявки' });

      const authorTag = `✈️ **Отправлено через Telegram:** ${tgUser.displayName} (\`${tgUser.login}\`${tgUser.username ? `, @${tgUser.username}` : ''})`;
      const created = await ghRepoApi(`/repos/${GITHUB_REPO}/issues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, body: `${authorTag}\n\n${rawBody}`, labels }),
      });
      return send(200, { ok: true, number: created.number, html_url: created.html_url });
    }

    // 5. Post comment / inline proof addition to existing Issue
    if (url.pathname === '/api/comments' && req.method === 'POST') {
      const body = await readJsonBody(req, 256 * 1024);
      const issueNumber = Number(body?.issueNumber || 0);
      const rawBody = String(body?.body || '').trim();
      if (!Number.isInteger(issueNumber) || issueNumber <= 0 || !rawBody) {
        return send(400, { ok: false, error: 'Некорректный комментарий' });
      }
      const authorTag = `✈️ **Telegram:** ${tgUser.displayName} (\`${tgUser.login}\`${tgUser.username ? `, @${tgUser.username}` : ''})`;
      const created = await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: `${authorTag}\n\n${rawBody}` }),
      });
      return send(200, { ok: true, id: created.id });
    }

    // 6. Save Telegram User's Notification Preferences directly into data/notifications.json
    if (url.pathname === '/api/notifications/save' && req.method === 'POST') {
      const body = await readJsonBody(req, 64 * 1024);
      const chatId = String(body?.chatId || tgUser.id).trim();
      if (!/^-?\d{5,20}$/.test(chatId)) return send(400, { ok: false, error: 'Некорректный Chat ID' });

      let sha = null;
      let store = { subscribers: {} };
      try {
        const nf = await ghRepoApi(`/repos/${GITHUB_REPO}/contents/data/notifications.json`);
        sha = nf.sha;
        store = JSON.parse(Buffer.from(nf.content, 'base64').toString('utf8').replace(/^\uFEFF/, '') || '{"subscribers":{}}');
      } catch {}

      store.subscribers = store.subscribers || {};
      const entry = {
        login: tgUser.login,
        enabled: body?.enabled !== false,
        chatId,
        events: {
          newReport: body?.events?.newReport !== false,
          newProof: body?.events?.newProof !== false,
          banDecided: body?.events?.banDecided !== false,
          newAppeal: body?.events?.newAppeal !== false,
          unbanDecided: body?.events?.unbanDecided !== false,
          externalSync: Boolean(body?.events?.externalSync),
        },
        categories: Array.isArray(body?.categories) ? body.categories.map((c) => sanitizeSlug(c)) : [],
        watchedIds: Array.isArray(body?.watchedIds) ? body.watchedIds.map((x) => String(x).replace(/\D/g, '')).filter((x) => /^\d{5,15}$/.test(x)) : [],
        updatedAt: new Date().toISOString(),
      };
      store.subscribers[tgUser.login] = entry;

      await ghRepoApi(`/repos/${GITHUB_REPO}/contents/data/notifications.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `chore(notify): save Telegram prefs for ${tgUser.login}`,
          content: Buffer.from(JSON.stringify(store, null, 2) + '\n', 'utf8').toString('base64'),
          ...(sha ? { sha } : {}),
          branch: 'main',
        }),
      });
      return send(200, { ok: true, prefs: entry });
    }

    // 7. Instant Telegram Test Message (opens directly inside Mini App!)
    if (url.pathname === '/api/notifications/test' && req.method === 'POST') {
      const body = await readJsonBody(req, 16 * 1024);
      const chatId = String(body?.chatId || tgUser.id).trim();
      if (!/^-?\d{5,20}$/.test(chatId)) return send(400, { ok: false, error: 'Некорректный Chat ID' });

      const isPrivate = /^\d+$/.test(chatId);
      await tgBotApi('sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: `✅ <b>Тест уведомлений — DonMatteo VPN Blacklist</b>\n━━━━━━━━━━━━━━━━━━━━\n✈️ Пользователь: <b>${tgUser.displayName}</b> (<code>${tgUser.login}</code>)\n🔔 Mini App и уведомления работают!`,
        reply_markup: {
          inline_keyboard: [
            isPrivate
              ? [{ text: '📱 Открыть в Mini App', web_app: { url: `${PORTAL_URL}/#/feed` } }]
              : [{ text: 'Открыть форум ↗', url: `${PORTAL_URL}/#/feed` }],
          ],
        },
      });
      return send(200, { ok: true });
    }

    return send(404, { ok: false, error: 'Not found' });
  } catch (err) {
    console.error('[ERR]', req.method, url.pathname, err.message);
    return send(500, { ok: false, error: err.message || 'Server error' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[DonMatteo TG Mini App Auth v5.5.0] Listening on :${PORT} | CORS: ${ALLOWED_CORS_ORIGIN}`);
  configureBotMenuButton();
  startBotPollingLoop();
});
