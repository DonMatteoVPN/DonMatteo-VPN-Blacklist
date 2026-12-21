#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — All-in-One VPS Forum Engine v7.0.0
 *  Zero external npm dependencies! Pure Node.js 24 (`node:sqlite`, `node:http`, `node:crypto`).
 *
 *  Provides:
 *   1. High-speed SQLite WAL database (`/app/storage/blacklist.sqlite`)
 *   2. Zero-loss auto-import from repository seed (`data/`, `evidence/`, `feeds/`) + live GitHub Issues
 *   3. Real-Time Server-Sent Events (`/api/vps/events`) for 1,000+ concurrent users (<50ms latency)
 *   4. Static portal + evidence + live generated feeds (`/blacklist.txt`, `/feeds/*`, `/data/*`)
 *   5. All Auth methods built-in:
 *      - GitHub OAuth 1-click (`/auth/github/start`, `/auth/github/callback`)
 *      - GitHub PAT / Extension Device Flow (`Authorization: Bearer ghp_...`)
 *      - Telegram OIDC (`/auth/telegram/start`, `/auth/telegram/callback`, PKCE S256 + JWKS)
 *      - Telegram Mini App (`POST /auth/webapp`, WebAppData HMAC-SHA256)
 *      - Bidirectional GitHub <-> Telegram Account Linking
 *   6. Instant Automated Judge, External Blacklist Aggregator, Instant Telegram Notifier
 *   7. Optional 2-way GitHub Mirror (`SYNC_TO_GITHUB=true`) so GitHub bot URLs stay 100% synced!
 * ============================================================================
 */
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { initForumVpsTables, createForumVpsHandler, computeEffectiveQuorums, importVercelDataFromSeed } from './lib/forum-vps.mjs';
import { isForwardedMessage, evaluateBotLookupMessage } from './lib/bot-lookup.mjs';

// Load local .env when running outside Docker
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

const APP_VERSION = '7.0.0';
const APP_ROOT = process.cwd();
const SITE_DIR = path.join(APP_ROOT, 'site');
const ASSETS_DIR = path.join(APP_ROOT, 'assets');
const EXT_VERSION_PATH = path.join(APP_ROOT, 'extension', 'version.json');
const SEED_DIR = process.env.SEED_DIR
  ? path.resolve(process.env.SEED_DIR)
  : (fs.existsSync(path.join(APP_ROOT, 'repo-seed')) ? path.join(APP_ROOT, 'repo-seed') : APP_ROOT);
const STORAGE_DIR = path.resolve(process.env.STORAGE_DIR || path.join(APP_ROOT, 'storage'));
const EVIDENCE_DIR = path.join(STORAGE_DIR, 'evidence');
const FEEDS_DIR = path.join(STORAGE_DIR, 'feeds');
const DB_PATH = path.join(STORAGE_DIR, 'blacklist.sqlite');

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
fs.mkdirSync(FEEDS_DIR, { recursive: true });

const PORT = Number(process.env.PORT || 3080);
const PUBLIC_BASE_URL = String(process.env.PUBLIC_BASE_URL || (process.env.DOMAIN ? `https://${process.env.DOMAIN}` : `http://127.0.0.1:${PORT}`)).replace(/\/+$/, '');
const GITHUB_REPO = String(process.env.GITHUB_REPO || 'DonMatteoVPN/DonMatteo-VPN-Blacklist').trim();
const GITHUB_REPO_TOKEN = String(process.env.GITHUB_REPO_TOKEN || '').trim();
const GITHUB_CLIENT_ID = String(process.env.GITHUB_CLIENT_ID || '').trim();
const GITHUB_CLIENT_SECRET = String(process.env.GITHUB_CLIENT_SECRET || '').trim();

const BOT_TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
const TELEGRAM_API_BASE = String(process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').trim().replace(/\/+$/, '');
const TELEGRAM_WEBHOOK_SECRET = String(process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
function verifyWebhookSecretHeader(req, expected) {
  if (!expected) return true;
  const got = String(req?.headers?.['x-telegram-bot-api-secret-token'] || '');
  const a = Buffer.from(got, 'utf8');
  const b = Buffer.from(String(expected), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const OIDC_CLIENT_ID = String(process.env.TELEGRAM_OIDC_CLIENT_ID || '').trim();
const OIDC_CLIENT_SECRET = String(process.env.TELEGRAM_OIDC_CLIENT_SECRET || '').trim();
const OIDC_ISSUER = 'https://oauth.telegram.org';
const OIDC_AUTH_URL = 'https://oauth.telegram.org/auth';
const OIDC_TOKEN_URL = 'https://oauth.telegram.org/token';
const OIDC_JWKS_URL = 'https://oauth.telegram.org/.well-known/jwks.json';

const JWT_SECRET = String(process.env.JWT_SECRET || '').trim() || crypto.createHash('sha256').update(BOT_TOKEN || GITHUB_CLIENT_SECRET || 'dm-vps-default-secret').digest('hex');
const STATE_AES_KEY = crypto.createHash('sha256').update(`dm-vps-state:${JWT_SECRET}`).digest();
const SESSION_TTL_SEC = Math.max(3600, Number(process.env.SESSION_TTL_HOURS || 168) * 3600);
const IMPORT_GITHUB_ON_BOOT = String(process.env.IMPORT_GITHUB_ISSUES_ON_BOOT || 'true').toLowerCase() === 'true';
const SYNC_TO_GITHUB = String(process.env.SYNC_TO_GITHUB || 'false').toLowerCase() === 'true' && Boolean(GITHUB_REPO_TOKEN);
const ENABLE_BOT_POLLING = String(process.env.ENABLE_BOT_POLLING || 'false').toLowerCase() === 'true' && Boolean(BOT_TOKEN);
const AUTO_SET_MENU_BUTTON = String(process.env.AUTO_SET_MENU_BUTTON || 'false').toLowerCase() === 'true' && Boolean(BOT_TOKEN);

// ============================================================================
// 1. SQLite WAL Database Initialization
// ============================================================================
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS kv (
    k TEXT PRIMARY KEY,
    v TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS cases (
    telegram_id TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'PENDING',
    category TEXT NOT NULL DEFAULT 'other',
    author TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    evidence_folder TEXT NOT NULL DEFAULT '',
    telegram_ids_json TEXT NOT NULL DEFAULT '[]',
    usernames_json TEXT NOT NULL DEFAULT '[]',
    emails_json TEXT NOT NULL DEFAULT '[]',
    reporters_json TEXT NOT NULL DEFAULT '[]',
    evidence_json TEXT NOT NULL DEFAULT '[]',
    timeline_json TEXT NOT NULL DEFAULT '[]',
    votes_json TEXT NOT NULL DEFAULT '{"scoreFor":0,"scoreAgainst":0,"voters":[]}',
    active_issue_json TEXT,
    latest_issue_number INTEGER,
    had_past_ban INTEGER NOT NULL DEFAULT 0,
    last_verdict_json TEXT,
    last_proof_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    issue_number INTEGER NOT NULL,
    telegram_id TEXT NOT NULL,
    author TEXT NOT NULL,
    author_avatar TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_comments_issue ON comments(issue_number);
  CREATE INDEX IF NOT EXISTS idx_comments_tg ON comments(telegram_id);

  CREATE TABLE IF NOT EXISTS reactions (
    issue_number INTEGER NOT NULL,
    user_login TEXT NOT NULL,
    user_avatar TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (issue_number, user_login)
  );

  CREATE TABLE IF NOT EXISTS requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    issue_number INTEGER NOT NULL,
    kind TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    applicant TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    payload_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    closed_at TEXT,
    closed_by TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_requests_kind_status ON requests(kind, status);
`);

try { db.exec("ALTER TABLE cases ADD COLUMN telegram_ids_json TEXT NOT NULL DEFAULT '[]'"); } catch {}
initForumVpsTables(db);

function kvGet(key, fallback = null) {
  const row = db.prepare('SELECT v FROM kv WHERE k = ?').get(key);
  if (!row) return fallback;
  try { return JSON.parse(row.v); } catch { return fallback; }
}

function kvSet(key, value) {
  db.prepare(`
    INSERT INTO kv (k, v, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at
  `).run(key, JSON.stringify(value), new Date().toISOString());
}

function nextIssueNumber() {
  const cur = Number(kvGet('issue_seq', 0)) || 0;
  const next = cur + 1;
  kvSet('issue_seq', next);
  return next;
}

function bumpIssueSeqTo(num) {
  const n = Number(num) || 0;
  const cur = Number(kvGet('issue_seq', 0)) || 0;
  if (n > cur) kvSet('issue_seq', n);
}

// ============================================================================
// 2. Real-Time SSE Hub (Instant Push to 1,000+ Connected Browsers)
// ============================================================================
const sseClients = new Set();

function broadcastSse(eventObj) {
  if (!sseClients.size) return;
  const payload = `data: ${JSON.stringify({ ...eventObj, ts: Date.now() })}\n\n`;
  for (const res of sseClients) {
    try { res.write(payload); } catch { sseClients.delete(res); }
  }
}

setInterval(() => {
  for (const res of sseClients) {
    try { res.write(': ping\n\n'); } catch { sseClients.delete(res); }
  }
}, 25000).unref();

// ============================================================================
// 3. Crypto, Session JWT, GitHub & Telegram OIDC/WebApp Verification
// ============================================================================
function b64urlEncode(bufOrStr) {
  const buf = Buffer.isBuffer(bufOrStr) ? bufOrStr : Buffer.from(String(bufOrStr), 'utf8');
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecodeBuf(str) {
  const s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(s + '==='.slice((s.length + 3) % 4), 'base64');
}
function b64urlDecodeStr(str) { return b64urlDecodeBuf(str).toString('utf8'); }

function sealState(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', STATE_AES_KEY, iv);
  const enc = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(obj), 'utf8')), cipher.final()]);
  return b64urlEncode(Buffer.concat([iv, cipher.getAuthTag(), enc]));
}
function unsealState(tokenStr) {
  try {
    const raw = b64urlDecodeBuf(tokenStr);
    if (raw.length < 29) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', STATE_AES_KEY, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'));
  } catch { return null; }
}

function signJwt(payloadObj) {
  const header = b64urlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = b64urlEncode(JSON.stringify({ ...payloadObj, iat: now, exp: now + SESSION_TTL_SEC }));
  const sig = b64urlEncode(crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest());
  return `${header}.${payload}.${sig}`;
}
function verifyJwt(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const expected = b64urlEncode(crypto.createHmac('sha256', JWT_SECRET).update(`${parts[0]}.${parts[1]}`).digest());
    const a = Buffer.from(expected);
    const b = Buffer.from(parts[2]);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(b64urlDecodeStr(parts[1]));
    if (!payload || (payload.exp && payload.exp < Math.floor(Date.now() / 1000))) return null;
    return payload;
  } catch { return null; }
}

// Fast in-memory cache for GitHub tokens & account age (10 min TTL -> zero GitHub bottleneck!)
const ghTokenCache = new Map();
const ghUserAgeCache = new Map();

async function verifyGithubTokenCached(rawToken) {
  const token = String(rawToken || '').trim();
  if (!token) return null;
  const cached = ghTokenCache.get(token);
  if (cached && Date.now() < cached.expiresAt) return cached.user;
  try {
    const res = await fetch('https://api.github.com/user', {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'DonMatteo-VPS/7.0.0' },
    });
    if (!res.ok) return null;
    const u = await res.json();
    if (!u || !u.login) return null;
    const createdMs = Date.parse(u.created_at || '');
    const ageDays = Number.isFinite(createdMs) ? Math.floor((Date.now() - createdMs) / 86400000) : 365;
    const userObj = {
      authMode: 'github',
      login: u.login,
      displayName: u.name || u.login,
      avatar_url: u.avatar_url || `https://github.com/${encodeURIComponent(u.login)}.png?size=64`,
      ageDays,
    };
    ghTokenCache.set(token, { user: userObj, expiresAt: Date.now() + 10 * 60_000 });
    ghUserAgeCache.set(u.login.toLowerCase(), ageDays);
    return userObj;
  } catch { return null; }
}

async function resolveCallerAuth(req) {
  const auth = String(req.headers.authorization || '').trim();
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;

  // 1. Check VPS / Telegram JWT first (3 dot-separated parts)
  if (token.split('.').length === 3) {
    const p = verifyJwt(token);
    if (p && p.id) {
      const links = kvGet('links', { version: 1, byGithub: {}, byTelegram: {} });
      const linkedGh = links?.byTelegram?.[String(p.id).replace(/\D/g, '')] || null;
      return {
        authMode: 'telegram',
        id: String(p.id),
        login: linkedGh || `tg:${p.id}`,
        rawTelegramLogin: `tg:${p.id}`,
        linkedGithub: linkedGh,
        username: p.username || '',
        displayName: p.displayName || p.username || `TG ${p.id}`,
        avatar_url: p.avatar_url || (linkedGh ? `https://github.com/${encodeURIComponent(linkedGh)}.png?size=64` : 'assets/dm-blacklist-128.png'),
        ageDays: 365,
      };
    }
  }

  // 2. Otherwise verify as GitHub OAuth / PAT token
  return verifyGithubTokenCached(token);
}

let jwksCache = { keys: [], fetchedAt: 0 };
async function fetchTelegramJwks(force = false) {
  if (!force && jwksCache.keys.length && Date.now() - jwksCache.fetchedAt < 3600_000) return jwksCache.keys;
  for (const u of [OIDC_JWKS_URL, 'https://oauth.telegram.org/jwks']) {
    try {
      const r = await fetch(u, { headers: { Accept: 'application/json' } });
      if (!r.ok) continue;
      const d = await r.json();
      if (Array.isArray(d?.keys) && d.keys.length) {
        jwksCache = { keys: d.keys, fetchedAt: Date.now() };
        return jwksCache.keys;
      }
    } catch {}
  }
  throw new Error('Could not fetch Telegram JWKS');
}

async function verifyTelegramOidcIdToken(idToken, expectedNonce) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) throw new Error('Malformed id_token');
  const [hB64, pB64, sB64] = parts;
  const header = JSON.parse(b64urlDecodeStr(hB64));
  const payload = JSON.parse(b64urlDecodeStr(pB64));

  let keys = await fetchTelegramJwks(false);
  let jwk = keys.find((k) => !header.kid || k.kid === header.kid);
  if (!jwk) { keys = await fetchTelegramJwks(true); jwk = keys.find((k) => !header.kid || k.kid === header.kid) || keys[0]; }
  if (!jwk) throw new Error('JWKS key not found');

  const pubKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const input = Buffer.from(`${hB64}.${pB64}`, 'utf8');
  const sig = b64urlDecodeBuf(sB64);
  const alg = String(header.alg || 'RS256').toUpperCase();
  let ok = false;
  if (alg === 'RS256') ok = crypto.verify('sha256', input, pubKey, sig);
  else if (alg === 'RS384') ok = crypto.verify('sha384', input, pubKey, sig);
  else if (alg === 'RS512') ok = crypto.verify('sha512', input, pubKey, sig);
  else if (alg === 'ES256' || alg === 'ES256K') ok = crypto.verify('sha256', input, { key: pubKey, dsaEncoding: 'ieee-p1363' }, sig);
  if (!ok) throw new Error('Invalid id_token signature');

  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== OIDC_ISSUER) throw new Error('Invalid OIDC issuer');
  const audOk = Array.isArray(payload.aud) ? payload.aud.map(String).includes(String(OIDC_CLIENT_ID)) : String(payload.aud) === String(OIDC_CLIENT_ID);
  if (!audOk) throw new Error('Invalid OIDC audience');
  if (!payload.exp || Number(payload.exp) < now - 60) throw new Error('id_token expired');
  if (expectedNonce && payload.nonce !== expectedNonce) throw new Error('Invalid OIDC nonce');

  const tgId = String(payload.id || payload.sub || '').replace(/\D/g, '');
  if (!tgId) throw new Error('Missing Telegram ID');
  return {
    id: tgId,
    login: `tg:${tgId}`,
    username: String(payload.preferred_username || payload.username || '').replace(/^@+/, ''),
    displayName: String(payload.name || [payload.first_name, payload.last_name].filter(Boolean).join(' ') || `TG ${tgId}`),
    avatar_url: String(payload.picture || payload.photo_url || ''),
  };
}

function verifyTelegramWebAppInitData(initDataRaw) {
  if (!BOT_TOKEN || !initDataRaw) return { ok: false, error: 'Missing initData or BOT_TOKEN' };
  const params = new URLSearchParams(String(initDataRaw));
  const receivedHash = params.get('hash');
  if (!receivedHash) return { ok: false, error: 'Missing hash' };
  const pairs = [];
  for (const [k, v] of params.entries()) { if (k !== 'hash') pairs.push(`${k}=${v}`); }
  pairs.sort();
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const computed = crypto.createHmac('sha256', secretKey).update(pairs.join('\n')).digest('hex');
  const a = Buffer.from(computed, 'hex'); const b = Buffer.from(receivedHash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, error: 'Invalid WebApp signature' };
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Math.abs(Math.floor(Date.now() / 1000) - authDate) > 86400) return { ok: false, error: 'initData expired' };
  let u = null; try { u = JSON.parse(params.get('user') || 'null'); } catch {}
  if (!u || !u.id) return { ok: false, error: 'Missing user' };
  return {
    ok: true,
    user: {
      id: String(u.id),
      login: `tg:${u.id}`,
      username: String(u.username || '').replace(/^@+/, ''),
      displayName: [u.first_name, u.last_name].filter(Boolean).join(' ') || (u.username ? `@${u.username}` : `TG ${u.id}`),
      avatar_url: u.photo_url || '',
    },
  };
}

// ============================================================================
// 4. Domain Helpers: Roles, Permissions, Cases, Feeds, Judge, External Sync, Telegram Alerts
// ============================================================================
function cleanLine(s, maxLen = 160) {
  const t = String(s || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > maxLen ? `${t.slice(0, maxLen - 1)}…` : t;
}
function escapeHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function sanitizeSlug(raw, fallback = 'other') {
  return String(raw || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32) || fallback;
}
function normalizeTelegramIds(raw) {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/);
  const out = []; const seen = new Set();
  for (const x of arr) {
    const c = String(x || '').replace(/\D/g, '');
    if (/^\d{5,15}$/.test(c) && !seen.has(c)) { seen.add(c); out.push(c); }
  }
  return out;
}
function normalizeUsernames(raw) {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/);
  const out = []; const seen = new Set();
  for (const x of arr) {
    const c = sanitizeUsername(x);
    if (c.length >= 3 && !seen.has(c.toLowerCase())) { seen.add(c.toLowerCase()); out.push(c); }
  }
  return out;
}
function sanitizeUsername(raw) {
  return String(raw || '').replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 64);
}
function normalizeEmails(raw) {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/);
  const out = new Set();
  for (const x of arr) {
    const e = String(x || '').trim().toLowerCase();
    if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(e) && e.length <= 120) out.add(e);
  }
  return Array.from(out);
}
function sanitizeFileName(rawName) {
  return String(rawName || 'proof.png').replace(/^.*[\\/]/, '').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80) || 'proof.png';
}
function isImagePath(p) {
  return /\.(png|jpe?g|webp|gif|bmp)(\?.*)?$/i.test(String(p || ''));
}
function getFolderRel(cat, tgId, username) {
  const c = sanitizeSlug(cat, 'other');
  const u = sanitizeUsername(username);
  return `evidence/${c}/${u ? `${tgId}_${u}` : tgId}`;
}

function getConfig() {
  const cfg = kvGet('config', {});
  return {
    serviceName: 'DonMatteo Eco System — VPN Blacklist',
    shortName: 'VPN Blacklist',
    version: APP_VERSION,
    repoOwner: GITHUB_REPO.split('/')[0] || 'DonMatteoVPN',
    repoName: GITHUB_REPO.split('/')[1] || 'DonMatteo-VPN-Blacklist',
    pagesUrl: PUBLIC_BASE_URL,
    oauthWorkerUrl: '',
    telegramAuthUrl: PUBLIC_BASE_URL,
    telegramMiniAppEnabled: true,
    ...cfg,
    version: APP_VERSION,
    pagesUrl: PUBLIC_BASE_URL,
    telegramAuthUrl: PUBLIC_BASE_URL,
  };
}

function getRoles() {
  return kvGet('roles', {
    owner: 'DonMatteoVPN',
    roleDefinitions: [
      { id: 'admin', name: 'Главный управляющий', icon: '👑', color: '#ef4444', voteWeight: 3, canDecideBans: true, canManageRoles: true, canManageCategories: true, canManageSources: true, canManageSettings: true, canApproveRoleRequests: true, canApproveSourceRequests: true, canDirectUnban: true, canBulkUnban: true, canEditVerdictComment: true, assignableRoles: [], system: true },
      { id: 'moderator', name: 'Модератор / Судья', icon: '🛡', color: '#f97316', voteWeight: 2, canDecideBans: true, canManageRoles: false, canManageCategories: false, canManageSources: false, canManageSettings: false, canApproveRoleRequests: false, canApproveSourceRequests: false, assignableRoles: ['trusted'], system: true },
      { id: 'trusted', name: 'Верифицированный админ VPN', icon: '⭐', color: '#a855f7', voteWeight: 3, canDecideBans: false, canManageRoles: false, canManageCategories: false, canManageSources: false, canManageSettings: false, canApproveRoleRequests: false, canApproveSourceRequests: false, assignableRoles: [], system: true },
    ],
    assignments: { DonMatteoVPN: 'admin' },
  });
}

function resolveUserPermissions(caller) {
  const empty = { roleObj: null, roleId: null, voteWeight: 1, canDecideBans: false, canManageRoles: false, canManageCategories: false, canManageSources: false, canManageSettings: false, canApproveRoleRequests: false, canApproveSourceRequests: false, canDirectUnban: false, canBulkUnban: false, canEditVerdictComment: false, canManageUsers: false, canBanUsers: false, canModerateForum: false, canPinTopics: false, canManageForumCategories: false, canAccessPrivateForum: false, assignableRoles: [] };
  if (!caller) return empty;
  // Strictly resolve roles ONLY via GitHub login (or linked GitHub login for Telegram users!)
  const ghLogin = caller.authMode === 'telegram' ? caller.linkedGithub : caller.login;
  if (!ghLogin) return { ...empty, voteWeight: 1 };

  const roles = getRoles();
  const lower = String(ghLogin).toLowerCase();
  const owner = String(roles.owner || 'DonMatteoVPN').toLowerCase();
  const defs = Array.isArray(roles.roleDefinitions) ? roles.roleDefinitions : [];
  const defMap = new Map(defs.map((d) => [String(d.id).toLowerCase(), d]));

  if (lower === owner) {
    const adm = defMap.get('admin') || defs[0];
    return {
      roleObj: adm, roleId: 'admin', voteWeight: Number(adm?.voteWeight ?? 3),
      canDecideBans: true, canManageRoles: true, canManageCategories: true, canManageSources: true,
      canManageSettings: true, canApproveRoleRequests: true, canApproveSourceRequests: true,
      canDirectUnban: true, canBulkUnban: true, canEditVerdictComment: true, canManageUsers: true, canBanUsers: true,
      canModerateForum: true, canPinTopics: true, canManageForumCategories: true, canAccessPrivateForum: true,
      assignableRoles: defs.map((d) => d.id),
    };
  }

  let rId = null;
  for (const [u, id] of Object.entries(roles.assignments || {})) {
    if (u.toLowerCase() === lower) { rId = String(id).toLowerCase(); break; }
  }
  const def = rId ? defMap.get(rId) : null;
  if (!def) {
    const minAge = Number(getConfig().governance?.minAccountAgeDays ?? 30);
    const memberW = Number(getConfig().governance?.memberVoteWeight ?? 1);
    return { ...empty, voteWeight: (caller.ageDays ?? 365) >= minAge ? memberW : 0 };
  }
  const full = Boolean(def.canManageRoles);
  return {
    roleObj: def, roleId: def.id, voteWeight: Number(def.voteWeight ?? 1),
    canDecideBans: Boolean(full || def.canDecideBans),
    canManageRoles: full,
    canManageCategories: Boolean(full || def.canManageCategories),
    canManageSources: Boolean(full || def.canManageSources),
    canManageSettings: Boolean(full || def.canManageSettings),
    canApproveRoleRequests: Boolean(full || def.canApproveRoleRequests),
    canApproveSourceRequests: Boolean(full || def.canApproveSourceRequests),
    canDirectUnban: Boolean(full || def.canDirectUnban),
    canBulkUnban: Boolean(full || def.canBulkUnban),
    canEditVerdictComment: Boolean(full || def.canEditVerdictComment),
    canManageUsers: Boolean(full || def.canManageUsers || def.canBanUsers),
    canBanUsers: Boolean(full || def.canBanUsers),
    canModerateForum: Boolean(full || def.canModerateForum),
    canPinTopics: Boolean(full || def.canPinTopics || def.canModerateForum),
    canManageForumCategories: Boolean(full || def.canManageForumCategories),
    canAccessPrivateForum: Boolean(full || def.canAccessPrivateForum || def.canModerateForum),
    assignableRoles: full ? defs.map((d) => d.id) : (Array.isArray(def.assignableRoles) ? def.assignableRoles.map((x) => String(x).toLowerCase()) : []),
  };
}

function rowToCase(r) {
  if (!r) return null;
  const external = kvGet('external_sources', { entries: {}, sources: [] });
  const extInfo = external?.entries?.[String(r.telegram_id)] || null;
  const commentCount = Number(db.prepare('SELECT COUNT(*) AS c FROM comments WHERE telegram_id = ?').get(String(r.telegram_id))?.c || 0);
  return {
    telegramId: String(r.telegram_id),
    telegramIds: normalizeTelegramIds([r.telegram_id, ...(JSON.parse(r.telegram_ids_json || '[]'))]),
    status: r.status,
    category: r.category,
    author: r.author,
    summary: r.summary,
    evidenceFolder: r.evidence_folder,
    usernames: JSON.parse(r.usernames_json || '[]'),
    emails: JSON.parse(r.emails_json || '[]'),
    reporters: JSON.parse(r.reporters_json || '[]'),
    reportersRemoved: (() => { try { return JSON.parse(r.reporters_removed_json || '[]'); } catch { return []; } })(),
    evidence: JSON.parse(r.evidence_json || '[]'),
    timeline: JSON.parse(r.timeline_json || '[]'),
    votes: JSON.parse(r.votes_json || '{"scoreFor":0,"scoreAgainst":0,"voters":[]}'),
    activeIssue: r.active_issue_json ? JSON.parse(r.active_issue_json) : null,
    latestIssueNumber: r.latest_issue_number || null,
    hadPastBan: Boolean(r.had_past_ban),
    unbanReasonType: r.unban_reason_type || null,
    expiresAt: r.expires_at || null,
    banCount: Number(r.ban_count || 0),
    isRecidivist: Boolean(r.is_recidivist),
    revoteRound: Number(r.revote_round || 0),
    nextRevoteAt: r.next_revote_at || null,
    tier3ExpiresAt: r.tier3_expires_at || null,
    tier3Reason: r.tier3_reason || null,
    appealFromStatus: r.appeal_from_status || null,
    lastVerdict: r.last_verdict_json ? JSON.parse(r.last_verdict_json) : null,
    lastProofAt: r.last_proof_at || null,
    commentCount,
    inBedolagaUpstream: Boolean(extInfo && (extInfo.sources || []).some((s) => s.id === 'bedolaga')),
    externalSources: extInfo ? (extInfo.sources || []) : [],
    bedolagaReason: extInfo ? (extInfo.reason || '') : '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function canonicalProofKeyVps(rawItem) {
  let val = String(rawItem || '').trim();
  if (!val) return '';
  val = val.replace(/^\/+(?=evidence\/)/i, '');
  const m = val.match(/^https?:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/(?:refs\/heads\/)?main\/(evidence\/[^?#\s]+)/i);
  if (m) return m[1];
  return val.replace(/\/+$/, '');
}

function dedupeProofRefsVps(list) {
  const byKey = new Map();
  for (const raw of (Array.isArray(list) ? list : [])) {
    const val = String(raw || '').trim();
    if (!val) continue;
    const key = canonicalProofKeyVps(val);
    if (!key) continue;
    if (!byKey.has(key)) byKey.set(key, key.startsWith('evidence/') ? key : val);
    else if (!byKey.get(key).startsWith('evidence/') && key.startsWith('evidence/')) byKey.set(key, key);
  }
  return Array.from(byKey.values());
}

function upsertCase(c) {
  const reps = Array.from(new Set((Array.isArray(c.reporters) ? c.reporters : [c.author || 'DonMatteoVPN']).filter(Boolean)));
  const timeline = Array.isArray(c.timeline) ? c.timeline : [];
  const lastVerdict = timeline.slice().reverse().find((ev) => ev && /^((ADMIN|MOD|AUTO)_(BANNED|REJECTED|UNBANNED|APPEAL_DENIED|TIER3))$/.test(ev.type || '')) || c.lastVerdict || null;
  const hadPastBan = Boolean(c.hadPastBan || c.status === 'BANNED' || timeline.some((ev) => /_BANNED$/.test(ev?.type || '')));

  const banCount = Number(c.banCount || 0) || (timeline.filter((ev) => /_BANNED$/.test(ev?.type || '')).length || (c.status === 'BANNED' ? 1 : 0));
  const isRecidivist = Boolean(c.isRecidivist || banCount >= 2);
  const unbanReasonType = c.status === 'UNBANNED' ? (c.unbanReasonType || (timeline.some((ev) => ev?.type === 'AUTO_UNBANNED' || ev?.type === 'APPEAL_OPENED') ? 'acquitted' : 'pardoned')) : null;
  const expiresAt = c.status === 'BANNED' ? (c.expiresAt || null) : null;
  const revoteRound = Number(c.revoteRound || 0);
  const nextRevoteAt = c.status === 'TIER3' ? (c.nextRevoteAt || null) : null;
  const tier3ExpiresAt = c.status === 'TIER3' ? (c.tier3ExpiresAt || null) : null;
  const tier3Reason = c.status === 'TIER3' ? (c.tier3Reason || null) : null;
  const appealFromStatus = c.status === 'APPEALED' ? (c.appealFromStatus || null) : null;

  db.prepare(`
    INSERT INTO cases (
      telegram_id, status, category, author, summary, evidence_folder,
      telegram_ids_json, usernames_json, emails_json, reporters_json, evidence_json, timeline_json,
      votes_json, active_issue_json, latest_issue_number, had_past_ban,
      unban_reason_type, expires_at, ban_count, is_recidivist, reporters_removed_json,
      revote_round, next_revote_at, tier3_expires_at, tier3_reason, appeal_from_status,
      last_verdict_json, last_proof_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(telegram_id) DO UPDATE SET
      status = excluded.status,
      category = excluded.category,
      author = excluded.author,
      summary = excluded.summary,
      evidence_folder = excluded.evidence_folder,
      telegram_ids_json = excluded.telegram_ids_json,
      usernames_json = excluded.usernames_json,
      emails_json = excluded.emails_json,
      reporters_json = excluded.reporters_json,
      evidence_json = excluded.evidence_json,
      timeline_json = excluded.timeline_json,
      votes_json = excluded.votes_json,
      active_issue_json = excluded.active_issue_json,
      latest_issue_number = excluded.latest_issue_number,
      had_past_ban = excluded.had_past_ban,
      unban_reason_type = excluded.unban_reason_type,
      expires_at = excluded.expires_at,
      ban_count = excluded.ban_count,
      is_recidivist = excluded.is_recidivist,
      reporters_removed_json = excluded.reporters_removed_json,
      revote_round = excluded.revote_round,
      next_revote_at = excluded.next_revote_at,
      tier3_expires_at = excluded.tier3_expires_at,
      tier3_reason = excluded.tier3_reason,
      appeal_from_status = excluded.appeal_from_status,
      last_verdict_json = excluded.last_verdict_json,
      last_proof_at = excluded.last_proof_at,
      updated_at = excluded.updated_at
  `).run(
    String(c.telegramId),
    String(c.status || 'PENDING'),
    String(c.category || 'other'),
    String(c.author || reps[0] || 'DonMatteoVPN'),
    String(c.summary || ''),
    String(c.evidenceFolder || getFolderRel(c.category, c.telegramId, (c.usernames || [])[0] || '')),
    JSON.stringify(normalizeTelegramIds([c.telegramId, ...(c.telegramIds || [])])),
    JSON.stringify(normalizeUsernames(c.usernames || [])),
    JSON.stringify(normalizeEmails(c.emails || [])),
    JSON.stringify(reps),
    JSON.stringify(dedupeProofRefsVps(c.evidence || [])),
    JSON.stringify(timeline),
    JSON.stringify(c.votes || { scoreFor: 0, scoreAgainst: 0, voters: [] }),
    c.activeIssue ? JSON.stringify(c.activeIssue) : null,
    c.latestIssueNumber || c.activeIssue?.number || null,
    hadPastBan ? 1 : 0,
    unbanReasonType,
    expiresAt,
    banCount,
    isRecidivist ? 1 : 0,
    JSON.stringify(Array.from(new Set((Array.isArray(c.reportersRemoved) ? c.reportersRemoved : []).map((x) => String(x || '').replace(/^@+/, '').trim().toLowerCase()).filter(Boolean)))),
    revoteRound,
    nextRevoteAt,
    tier3ExpiresAt,
    tier3Reason,
    appealFromStatus,
    lastVerdict ? JSON.stringify(lastVerdict) : null,
    c.lastProofAt || null,
    c.createdAt || new Date().toISOString(),
    c.updatedAt || new Date().toISOString()
  );
}

function getAllCases() {
  return db.prepare('SELECT * FROM cases ORDER BY updated_at DESC').all().map(rowToCase);
}

function getCaseById(tgId) {
  const clean = String(tgId || '').replace(/\D/g, '');
  if (!clean) return null;
  const direct = db.prepare('SELECT * FROM cases WHERE telegram_id = ?').get(clean);
  if (direct) return rowToCase(direct);
  const alt = db.prepare('SELECT * FROM cases WHERE telegram_ids_json LIKE ?').all(`%"${clean}"%`).map(rowToCase);
  return alt.find((c) => (c?.telegramIds || []).includes(clean)) || null;
}

function computeVotesForIssue(issueNumber) {
  const rows = db.prepare('SELECT * FROM reactions WHERE issue_number = ?').all(Number(issueNumber));
  let scoreFor = 0; let scoreAgainst = 0; const voters = [];
  for (const r of rows) {
    const perms = resolveUserPermissions({ authMode: 'github', login: r.user_login, ageDays: ghUserAgeCache.get(r.user_login.toLowerCase()) ?? 365 });
    const w = perms.voteWeight;
    if (r.content === '+1') scoreFor += w;
    else if (r.content === '-1') scoreAgainst += w;
    voters.push({ login: r.user_login, avatar: r.user_avatar, vote: r.content === '+1' ? 'for' : 'against', role: perms.roleId || 'member', weight: w, eligible: w > 0 });
  }
  return { scoreFor, scoreAgainst, voters };
}

function buildIndexJson() {
  const all = getAllCases();
  const ext = kvGet('external_sources', { generatedAt: null, totalUnique: 0, sources: [], entries: {} });
  const sourcesList = Array.isArray(ext.sources) ? ext.sources : [];
  const bedSrc = sourcesList.find((s) => s.id === 'bedolaga');
  const cfg = getConfig();
  const aud = (typeof forumVpsHandler !== 'undefined' && forumVpsHandler?.getAudienceMetrics) ? forumVpsHandler.getAudienceMetrics(cfg) : { activeUsersWindow: 0, activeWeightWindow: 0, onlineAuthed: 0 };
  const effQ = computeEffectiveQuorums(cfg, aud);

  const whitelistSet = new Set();
  for (const it of (Array.isArray(cfg.systemWhitelist) ? cfg.systemWhitelist : [])) {
    const clean = String(typeof it === 'object' ? it?.id : it || '').replace(/\D/g, '');
    if (/^\d{4,15}$/.test(clean)) whitelistSet.add(clean);
  }
  const consensusMin = Math.max(2, Number(cfg.externalPolicy?.consensusMinSources) || 2);
  const cfgTierMap = new Map((Array.isArray(cfg.externalSources) ? cfg.externalSources : []).map((s) => [String(s?.id || '').toLowerCase(), String(s?.trustTier || '').toLowerCase() === 'verified' ? 'verified' : 'unverified']));

  const activeIds = new Set();
  const activeEmailSet = new Set();
  for (const c of all.filter((x) => x.status === 'BANNED' || (x.status === 'APPEALED' && x.appealFromStatus !== 'TIER3'))) {
    const ids = normalizeTelegramIds([c.telegramId, ...(c.telegramIds || [])]).filter((id) => !whitelistSet.has(id));
    ids.forEach((id) => activeIds.add(id));
    if (ids.length > 0) normalizeEmails(c.emails).forEach((em) => activeEmailSet.add(em));
  }
  const allUnbannedSet = new Set();
  const verifiedOnlyUnbannedSet = new Set();
  for (const c of all.filter((x) => x.status === 'UNBANNED')) {
    normalizeTelegramIds([c.telegramId, ...(c.telegramIds || [])]).forEach((id) => allUnbannedSet.add(id));
  }
  const unbansKv = kvGet('unbans', { entries: {} });
  for (const [rawId, rec] of Object.entries(unbansKv?.entries || {})) {
    const clean = String(rawId || '').replace(/\D/g, '');
    if (!/^\d{5,15}$/.test(clean) || whitelistSet.has(clean) || activeIds.has(clean)) continue;
    const sc = rec?.scope === 'verified_only'
      ? 'verified_only'
      : (rec?.scope === 'all' ? 'all' : (/без доказательств|доказательств нет|ссылка не выдает доказательств|необоснован/i.test(String(rec?.reason || '')) ? 'verified_only' : 'all'));
    if (sc === 'all') allUnbannedSet.add(clean);
    else verifiedOnlyUnbannedSet.add(clean);
  }
  const verifiedMergedSet = new Set(activeIds);
  const consensusSet = new Set(activeIds);
  const maxSet = new Set(activeIds);
  let tier2Count = 0;
  let tier3ActiveCount = 0;
  for (const [uid, ent] of Object.entries(ext.entries || {})) {
    const clean = String(uid || '').replace(/\D/g, '');
    if (!clean || whitelistSet.has(clean) || allUnbannedSet.has(clean)) continue;
    const srcs = Array.isArray(ent?.sources) ? ent.sources : [];
    const isTier2 = srcs.some((s) => (cfgTierMap.get(String(s.id || '').toLowerCase()) || s.trustTier) === 'verified');
    const srcCount = new Set(srcs.map((s) => String(s.id || s.name).toLowerCase())).size || 1;
    if (isTier2) {
      if (!verifiedOnlyUnbannedSet.has(clean)) {
        tier2Count += 1;
        verifiedMergedSet.add(clean);
        consensusSet.add(clean);
        maxSet.add(clean);
      }
    } else {
      tier3ActiveCount += 1;
      maxSet.add(clean);
      if (srcCount >= consensusMin) consensusSet.add(clean);
    }
  }
  const tier3ForumIds = new Set();
  for (const c of all.filter((x) => x.status === 'TIER3' || (x.status === 'APPEALED' && x.appealFromStatus === 'TIER3'))) {
    for (const id of normalizeTelegramIds([c.telegramId, ...(c.telegramIds || [])])) {
      if (whitelistSet.has(id) || activeIds.has(id) || allUnbannedSet.has(id)) continue;
      tier3ForumIds.add(id);
      maxSet.add(id);
      const extHit = ext.entries?.[id];
      if (extHit && (1 + (extHit.sourceCount || (extHit.sources || []).length || 1)) >= consensusMin) consensusSet.add(id);
    }
  }
  const nowMs = Date.now();
  return {
    generatedAt: new Date().toISOString(),
    stats: {
      totalCases: all.length,
      banned: all.filter((c) => c.status === 'BANNED').length,
      pending: all.filter((c) => c.status === 'PENDING').length,
      appealed: all.filter((c) => c.status === 'APPEALED').length,
      unbanned: all.filter((c) => c.status === 'UNBANNED').length,
      rejected: all.filter((c) => c.status === 'REJECTED').length,
      bedolagaCount: bedSrc ? bedSrc.count : (ext.totalUnique || 0),
      externalTotal: ext.totalUnique || Object.keys(ext.entries || {}).length,
      tier1Count: activeIds.size,
      tier2Count,
      tier3ActiveCount,
      tier3ForumCount: tier3ForumIds.size,
      tier3ForumCases: all.filter((c) => c.status === 'TIER3').length,
      verifiedMergedCount: verifiedMergedSet.size,
      consensusCount: consensusSet.size,
      maxCount: maxSet.size,
      systemWhitelistCount: whitelistSet.size,
      unbannedAllCount: allUnbannedSet.size,
      unbannedVerifiedOnlyCount: verifiedOnlyUnbannedSet.size,
      acquittedCount: all.filter((c) => c.status === 'UNBANNED' && c.unbanReasonType === 'acquitted').length,
      pardonedCount: all.filter((c) => c.status === 'UNBANNED' && c.unbanReasonType !== 'acquitted').length,
      tempBanCount: all.filter((c) => c.status === 'BANNED' && c.expiresAt && Date.parse(c.expiresAt) > nowMs).length,
      recidivistCount: all.filter((c) => Boolean(c.isRecidivist) || Number(c.banCount || 0) > 1).length,
      quarantinedSourcesCount: sourcesList.filter((s) => s.status === 'quarantined').length,
      emailsCount: activeEmailSet.size,
      quorumMode: effQ.mode,
      effectiveBanQuorum: effQ.banQuorum,
      effectiveAppealQuorum: effQ.appealQuorum,
      activeUsersWindow: aud.activeUsersWindow || 0,
      quorumWindowDays: effQ.windowDays || 7,
      externalSources: sourcesList,
      bedolagaSyncedAt: ext.generatedAt || null,
    },
    cases: all.map((c) => ({
      telegramId: c.telegramId,
      telegramIds: c.telegramIds || [c.telegramId],
      usernames: c.usernames,
      emails: c.emails,
      status: c.status,
      hadPastBan: c.hadPastBan,
      unbanReasonType: c.unbanReasonType || null,
      expiresAt: c.expiresAt || null,
      revoteRound: Number(c.revoteRound || 0),
      nextRevoteAt: c.status === 'TIER3' ? (c.nextRevoteAt || null) : null,
      tier3ExpiresAt: c.status === 'TIER3' ? (c.tier3ExpiresAt || null) : null,
      tier3Reason: c.status === 'TIER3' ? (c.tier3Reason || null) : null,
      appealFromStatus: c.status === 'APPEALED' ? (c.appealFromStatus || null) : null,
      banCount: Number(c.banCount || 0),
      isRecidivist: Boolean(c.isRecidivist),
      inBedolagaUpstream: c.inBedolagaUpstream,
      externalSources: c.externalSources,
      bedolagaReason: c.bedolagaReason,
      category: c.category,
      author: c.author,
      reporters: c.reporters,
      reporterCount: c.reporters.length,
      evidenceFolder: c.evidenceFolder,
      summary: c.summary.slice(0, 280),
      lastVerdict: c.lastVerdict,
      evidenceCount: c.evidence.length,
      lastProofAt: c.lastProofAt,
      previewImages: c.evidence.filter(isImagePath).slice(0, 3),
      commentCount: c.commentCount,
      latestIssueNumber: c.latestIssueNumber,
      timelineCount: c.timeline.length,
      activeIssue: c.activeIssue,
      votes: { scoreFor: c.votes?.scoreFor || 0, scoreAgainst: c.votes?.scoreAgainst || 0, voterCount: (c.votes?.voters || []).length },
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    })),
  };
}

function getCategoryLabel(catId) {
  const cats = getConfig().categories || [];
  const f = cats.find((c) => c.id === catId);
  return f ? f.label : catId || 'Другое';
}

function rebuildAllFeedsFiles() {
  const cfg = getConfig();
  const all = getAllCases();
  const ext = kvGet('external_sources', { generatedAt: null, sources: [], entries: {} });
  const extEntries = ext.entries || {};
  const extIds = Object.keys(extEntries).sort((a, b) => Number(a) - Number(b));
  const nowIso = new Date().toISOString();

  const whitelistSet = new Set();
  for (const it of (Array.isArray(cfg.systemWhitelist) ? cfg.systemWhitelist : [])) {
    const clean = String(typeof it === 'object' ? it?.id : it || '').replace(/\D/g, '');
    if (/^\d{4,15}$/.test(clean)) whitelistSet.add(clean);
  }
  const consensusMin = Math.max(2, Number(cfg.externalPolicy?.consensusMinSources) || 2);
  const cfgTierMap = new Map((Array.isArray(cfg.externalSources) ? cfg.externalSources : []).map((s) => [String(s?.id || '').toLowerCase(), String(s?.trustTier || '').toLowerCase() === 'verified' ? 'verified' : 'unverified']));

  const activeBanned = all.filter((c) => c.status === 'BANNED' || (c.status === 'APPEALED' && c.appealFromStatus !== 'TIER3'));
  const activeMap = new Map();
  for (const c of activeBanned) {
    for (const oneId of normalizeTelegramIds([c.telegramId, ...(c.telegramIds || [])])) {
      if (whitelistSet.has(oneId)) continue;
      if (!activeMap.has(oneId)) activeMap.set(oneId, c);
    }
  }
  const activeTier3Forum = all.filter((c) => c.status === 'TIER3' || (c.status === 'APPEALED' && c.appealFromStatus === 'TIER3'));
  const tier3ForumMap = new Map();
  for (const c of activeTier3Forum) {
    for (const oneId of normalizeTelegramIds([c.telegramId, ...(c.telegramIds || [])])) {
      if (whitelistSet.has(oneId) || activeMap.has(oneId)) continue;
      if (!tier3ForumMap.has(oneId)) tier3ForumMap.set(oneId, c);
    }
  }
  const allUnbannedSet = new Set();
  const verifiedOnlyUnbannedSet = new Set();
  for (const c of all.filter((x) => x.status === 'UNBANNED')) {
    for (const oneId of normalizeTelegramIds([c.telegramId, ...(c.telegramIds || [])])) allUnbannedSet.add(oneId);
  }
  const unbansKv = kvGet('unbans', { entries: {} });
  for (const [rawId, rec] of Object.entries(unbansKv?.entries || {})) {
    const clean = String(rawId || '').replace(/\D/g, '');
    if (!/^\d{5,15}$/.test(clean) || activeMap.has(clean)) continue;
    const sc = whitelistSet.has(clean) ? 'all' : (rec?.scope === 'verified_only' ? 'verified_only' : (/без доказательств|доказательств нет|ссылка не выдает доказательств|необоснован/i.test(String(rec?.reason || '')) ? 'verified_only' : 'all'));
    if (sc === 'all') allUnbannedSet.add(clean);
    else verifiedOnlyUnbannedSet.add(clean);
  }
  const verifiedSorted = Array.from(activeMap.keys()).sort((a, b) => Number(a) - Number(b));

  const reasonFor = (c) => {
    const lbl = getCategoryLabel(c.category);
    const sum = cleanLine(c.summary, 110);
    return sum ? `${lbl} — ${sum}` : lbl;
  };

  const blacklistTxt = [
    '# DonMatteo Eco System — VPN Blacklist — Tier 1: Проверенный чёрный список (с доказательствами)',
    `# Портал и доказательства: ${PUBLIC_BASE_URL}`,
    `# Активных банов: ${verifiedSorted.length} | Whitelist исключено: ${whitelistSet.size} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # <причина бана>',
    ...verifiedSorted.map((id) => `${id} # [DonMatteo] ${reasonFor(activeMap.get(id))}`),
    '',
  ].join('\n');

  const emailLines = [];
  const seenEmails = new Set();
  for (const id of verifiedSorted) {
    const c = activeMap.get(id);
    for (const em of normalizeEmails(c.emails)) {
      if (seenEmails.has(em)) continue;
      seenEmails.add(em);
      emailLines.push(`${em} # ID ${id} — ${reasonFor(c)}`);
    }
  }
  emailLines.sort();
  const emailsTxt = [
    '# DonMatteo Eco System — VPN Blacklist — Заблокированные Email-адреса',
    `# Портал и доказательства: ${PUBLIC_BASE_URL}`,
    `# Активных email в ЧС: ${emailLines.length} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <email> # ID <telegram_id> — <причина бана>',
    ...emailLines,
    '',
  ].join('\n');

  const verifiedMergedMap = new Map();
  const consensusMap = new Map();
  const maxMap = new Map();
  for (const id of verifiedSorted) {
    const lr = `[DonMatteo] ${reasonFor(activeMap.get(id))}`;
    verifiedMergedMap.set(id, lr);
    consensusMap.set(id, lr);
    maxMap.set(id, lr);
  }
  const activeExtVerified = [];
  const activeExtUnverified = [];
  for (const id of extIds) {
    if (whitelistSet.has(id) || allUnbannedSet.has(id)) continue;
    const e = extEntries[id];
    const srcs = Array.isArray(e?.sources) ? e.sources : [];
    const verSrcs = srcs.filter((s) => (cfgTierMap.get(String(s.id || '').toLowerCase()) || s.trustTier) === 'verified');
    const isTier2 = verSrcs.length > 0;
    const srcCount = new Set(srcs.map((s) => String(s.id || s.name).toLowerCase())).size || 1;
    const tag = srcs.map((s) => s.name).join(' + ') || 'External';
    if (isTier2) {
      if (verifiedOnlyUnbannedSet.has(id)) continue;
      activeExtVerified.push(id);
      if (!verifiedMergedMap.has(id)) verifiedMergedMap.set(id, `[${tag}] ${e.reason || 'Внешний список'}`);
      if (!consensusMap.has(id)) consensusMap.set(id, `[${tag}] ${e.reason || 'Внешний список'}`);
      if (!maxMap.has(id)) maxMap.set(id, `[${tag}] ${e.reason || 'Внешний список'}`);
    } else {
      activeExtUnverified.push(id);
      const cTag = srcCount >= consensusMin ? ` x${srcCount}` : '';
      const lineR = `[Unverified${cTag}: ${tag}] ${e.reason || 'Внешний список'}`;
      if (srcCount >= consensusMin && !consensusMap.has(id)) consensusMap.set(id, lineR);
      if (!maxMap.has(id)) maxMap.set(id, lineR);
    }
  }

  for (const id of Array.from(tier3ForumMap.keys()).sort((a, b) => Number(a) - Number(b))) {
    if (allUnbannedSet.has(id)) continue;
    const c = tier3ForumMap.get(id);
    const e = extEntries[id] || null;
    const caseUrl = `${PUBLIC_BASE_URL}/#/case/${c.telegramId}`;
    if (!maxMap.has(id)) maxMap.set(id, `[Tier3/Forum: мало пруфов] ${getCategoryLabel(c.category)} — ${caseUrl}`);
    if (e && (1 + (e.sourceCount || (e.sources || []).length || 1)) >= consensusMin && !consensusMap.has(id)) {
      const extTag = (e.sources || []).map((s) => s.name).join(' + ') || 'External';
      consensusMap.set(id, `[Consensus/Tier3: DonMatteo + ${extTag}] ${getCategoryLabel(c.category)} — ${caseUrl}`);
    }
  }

  const externalMergedTxt = [
    '# DonMatteo Eco System — VPN Blacklist — Tier 2: Проверенные внешние источники',
    `# Активных ID: ${activeExtVerified.length} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # [Источник] <причина бана>',
    ...activeExtVerified.map((id) => `${id} # ${verifiedMergedMap.get(id)}`),
    '',
  ].join('\n');
  const externalUnverifiedTxt = [
    '# DonMatteo Eco System — VPN Blacklist — Tier 3: Внешние источники без строгих пруфов',
    `# Активных ID: ${activeExtUnverified.length} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # [Unverified: Источник] <причина бана>',
    ...activeExtUnverified.map((id) => `${id} # ${maxMap.get(id)}`),
    '',
  ].join('\n');
  const verifiedMergedSorted = Array.from(verifiedMergedMap.keys()).sort((a, b) => Number(a) - Number(b));
  const mergedTxt = [
    '# DonMatteo Eco System — VPN Blacklist — Tier 1+2: Проверенный объединённый список',
    `# Портал и доказательства: ${PUBLIC_BASE_URL}`,
    `# Всего записей: ${verifiedMergedSorted.length} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # <причина бана>',
    ...verifiedMergedSorted.map((id) => `${id} # ${verifiedMergedMap.get(id)}`),
    '',
  ].join('\n');
  const consensusSorted = Array.from(consensusMap.keys()).sort((a, b) => Number(a) - Number(b));
  const consensusTxt = [
    `# DonMatteo Eco System — VPN Blacklist — Консенсусный фид (>= ${consensusMin} независимых баз)`,
    `# Портал и доказательства: ${PUBLIC_BASE_URL}`,
    `# Всего записей: ${consensusSorted.length} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # <причина бана>',
    ...consensusSorted.map((id) => `${id} # ${consensusMap.get(id)}`),
    '',
  ].join('\n');
  const maxSorted = Array.from(maxMap.keys()).sort((a, b) => Number(a) - Number(b));
  const maxTxt = [
    '# DonMatteo Eco System — VPN Blacklist — Tier 3 Max (все базы без Whitelist и подтверждённых апелляций)',
    `# Портал и доказательства: ${PUBLIC_BASE_URL}`,
    `# Всего записей: ${maxSorted.length} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # <причина бана>',
    ...maxSorted.map((id) => `${id} # ${maxMap.get(id)}`),
    '',
  ].join('\n');

  const richEntries = maxSorted.map((id) => {
    const dm = activeMap.get(id);
    const dmT3 = !dm ? tier3ForumMap.get(id) : null;
    const e = extEntries[id] || null;
    const extNames = e ? (e.sources || []).map((s) => s.name) : [];
    if (dm) {
      return {
        telegramId: id, usernames: dm.usernames, emails: dm.emails, status: dm.status,
        trustTier: 'verified', sourceCount: 1 + (e?.sources?.length || 0), consensus: Boolean(e?.sources?.length),
        reporters: dm.reporters, reporterCount: dm.reporters.length,
        sources: ['DonMatteo Eco System', ...extNames], inDonMatteo: true,
        category: dm.category, categoryLabel: getCategoryLabel(dm.category),
        reason: reasonFor(dm), evidenceCount: dm.evidence.length, evidenceFolder: dm.evidenceFolder,
        caseUrl: `${PUBLIC_BASE_URL}/#/case/${id}`, updatedAt: dm.updatedAt,
      };
    }
    if (dmT3) {
      return {
        telegramId: id, usernames: dmT3.usernames, emails: dmT3.emails, status: 'TIER3',
        trustTier: 'unverified', forumTier3: true,
        sourceCount: 1 + (e?.sourceCount || e?.sources?.length || 0),
        consensus: Boolean(e && (1 + (e.sourceCount || e.sources?.length || 0)) >= consensusMin),
        reporters: dmT3.reporters, reporterCount: dmT3.reporters.length,
        sources: ['DonMatteo Tier 3 (мало пруфов)', ...extNames], inDonMatteo: true,
        category: dmT3.category, categoryLabel: getCategoryLabel(dmT3.category),
        reason: reasonFor(dmT3), evidenceCount: dmT3.evidence.length, evidenceFolder: dmT3.evidenceFolder,
        revoteRound: Number(dmT3.revoteRound || 0), nextRevoteAt: dmT3.nextRevoteAt || null, tier3ExpiresAt: dmT3.tier3ExpiresAt || null,
        caseUrl: `${PUBLIC_BASE_URL}/#/case/${dmT3.telegramId}`, updatedAt: dmT3.updatedAt,
      };
    }
    const isT2 = activeExtVerified.includes(id);
    return {
      telegramId: id, usernames: [], emails: [], status: 'EXTERNAL_UPSTREAM',
      trustTier: isT2 ? 'verified' : 'unverified', sourceCount: e?.sourceCount || extNames.length || 1,
      consensus: Boolean(e?.consensus), sources: extNames, inDonMatteo: false, category: 'upstream',
      categoryLabel: extNames.join(' + ') || 'Внешний список',
      reason: e?.reason || 'Внешний список', evidenceCount: 0,
      caseUrl: `${PUBLIC_BASE_URL}/#/bedolaga/${id}`, updatedAt: ext.generatedAt || nowIso,
    };
  });

  const richJson = JSON.stringify({
    schemaVersion: '7.0',
    service: cfg.serviceName,
    portalUrl: PUBLIC_BASE_URL,
    generatedAt: nowIso,
    feeds: {
      tier1Strict: `${PUBLIC_BASE_URL}/blacklist.txt`,
      tier2VerifiedMerged: `${PUBLIC_BASE_URL}/feeds/blacklist-verified.txt`,
      mergedCompat: `${PUBLIC_BASE_URL}/feeds/blacklist-merged.txt`,
      consensus: `${PUBLIC_BASE_URL}/feeds/blacklist-consensus.txt`,
      tier3Max: `${PUBLIC_BASE_URL}/feeds/blacklist-max.txt`,
      externalVerified: `${PUBLIC_BASE_URL}/feeds/external-merged.txt`,
      externalUnverified: `${PUBLIC_BASE_URL}/feeds/external-unverified.txt`,
      emails: `${PUBLIC_BASE_URL}/feeds/emails-blacklist.txt`,
    },
    stats: {
      totalActive: richEntries.length, donmatteoVerified: verifiedSorted.length,
      verifiedMerged: verifiedMergedSorted.length, tier2ExternalVerified: activeExtVerified.length,
      tier3ExternalUnverified: activeExtUnverified.length, tier3ForumCount: tier3ForumMap.size, consensusCount: consensusSorted.length,
      maxCount: maxSorted.length, systemWhitelistCount: whitelistSet.size,
      externalUpstreamOnly: maxSorted.length - verifiedSorted.length,
    },
    sources: { donmatteo: { name: 'DonMatteo Eco System', portalUrl: PUBLIC_BASE_URL }, external: ext.sources || [] },
    entries: richEntries,
  }, null, 2) + '\n';

  fs.writeFileSync(path.join(STORAGE_DIR, 'blacklist.txt'), blacklistTxt, 'utf8');
  fs.writeFileSync(path.join(FEEDS_DIR, 'blacklist-merged.txt'), mergedTxt, 'utf8');
  fs.writeFileSync(path.join(FEEDS_DIR, 'blacklist-verified.txt'), mergedTxt, 'utf8');
  fs.writeFileSync(path.join(FEEDS_DIR, 'blacklist-consensus.txt'), consensusTxt, 'utf8');
  fs.writeFileSync(path.join(FEEDS_DIR, 'blacklist-max.txt'), maxTxt, 'utf8');
  fs.writeFileSync(path.join(FEEDS_DIR, 'external-merged.txt'), externalMergedTxt, 'utf8');
  fs.writeFileSync(path.join(FEEDS_DIR, 'external-unverified.txt'), externalUnverifiedTxt, 'utf8');
  fs.writeFileSync(path.join(FEEDS_DIR, 'emails-blacklist.txt'), emailsTxt, 'utf8');
  fs.writeFileSync(path.join(FEEDS_DIR, 'blacklist.json'), richJson, 'utf8');
  fs.writeFileSync(path.join(FEEDS_DIR, 'external-sources.json'), JSON.stringify(ext, null, 2) + '\n', 'utf8');

  scheduleGitHubMirrorSync();
}

// Instant Telegram Notification Dispatcher & Outbound Webhooks
async function dispatchWebhooks(cfg, eventName, data) {
  const list = Array.isArray(cfg?.webhooks) ? cfg.webhooks : [];
  for (const wh of list) {
    if (!wh || wh.enabled === false || !/^https?:\/\//i.test(String(wh.url || ''))) continue;
    if (Array.isArray(wh.events) && wh.events.length && !wh.events.includes(eventName) && !wh.events.includes('*')) continue;
    try {
      const bodyStr = JSON.stringify({ event: eventName, at: new Date().toISOString(), data });
      const headers = { 'Content-Type': 'application/json', 'X-DM-Event': eventName };
      if (wh.secret) headers['X-DM-Signature-256'] = `sha256=${crypto.createHmac('sha256', String(wh.secret)).update(bodyStr).digest('hex')}`;
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5000);
      await fetch(String(wh.url), { method: 'POST', headers, body: bodyStr, signal: ctrl.signal });
      clearTimeout(t);
    } catch {}
  }
}

async function tgBotApi(method, body) {
  if (!BOT_TOKEN) return null;
  const res = await fetch(`${TELEGRAM_API_BASE}/bot${BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) throw new Error(json.description || `Telegram HTTP ${res.status}`);
  return json.result;
}

async function handleTelegramBotMessage(msg) {
  if (!msg?.chat) return;
  const cid = String(msg.chat.id);
  const fromIdStr = String(msg?.from?.id || cid).replace(/\D/g, '');
  if (fromIdStr) {
    const banRow = db.prepare('SELECT reason FROM platform_bans WHERE active = 1 AND (lower(ban_key) = ? OR lower(ban_key) = ? OR telegram_id = ?)').get(fromIdStr, `tg:${fromIdStr}`, fromIdStr);
    if (banRow) {
      await tgBotApi('sendMessage', { chat_id: cid, text: `Доступ к боту ограничен: ${banRow.reason || 'аккаунт заблокирован на платформе'}.` }).catch((err) => console.error('[BOT] ban notice error:', err?.message || err));
      return;
    }
  }
  const txt = String(msg.text || msg.caption || '').trim();
  if (!isForwardedMessage(msg) && /^\/(start|id|app)\b/i.test(txt)) {
    await tgBotApi('sendMessage', {
      chat_id: cid, parse_mode: 'HTML',
      text: `🛡 <b>DonMatteo Eco System — VPN Blacklist</b>\n<blockquote>• <b>Перешлите сообщение</b> — бот проверит автора и всех упомянутых\n• Отправьте <code>ID</code>, <code>@username</code>, <code>t.me/...</code>, <code>email</code> или <code>/check</code>\n• <b>Mini App</b> — портал, жалобы и форум прямо в Telegram\n• <b>Расширение</b> — подсветка Tier 1–5 в Telegram Web</blockquote>\n🆔 <b>Ваш Telegram Chat ID:</b> <code>${cid}</code>`,
      reply_markup: {
        inline_keyboard: [
          [{ text: '🚀 Открыть VPN Blacklist (Mini App)', web_app: { url: `${PUBLIC_BASE_URL}/?v=${APP_VERSION}` } }],
          [{ text: '🌐 Веб-портал', url: `${PUBLIC_BASE_URL}/#/feed` }, { text: '🧩 Расширение', url: `${PUBLIC_BASE_URL}/#/extension` }],
        ],
      },
    }).catch((err) => console.error('[BOT] welcome error:', err?.message || err));
    return;
  }
  const cfg = getConfig();
  const result = evaluateBotLookupMessage(msg, {
    cfg,
    cases: getAllCases(),
    ext: kvGet('external_sources', { entries: {} }),
    unbans: kvGet('unbans', { entries: {} }),
    portalUrl: PUBLIC_BASE_URL,
    categoryLabelFn: getCategoryLabel,
  });
  if (!result) return;
  try {
    await tgBotApi('sendMessage', {
      chat_id: cid,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      text: result.text,
      reply_markup: result.replyMarkup,
    });
  } catch (err) {
    console.error('[BOT] HTML sendMessage failed, retrying plain text:', err?.message || err);
    try {
      await tgBotApi('sendMessage', {
        chat_id: cid,
        disable_web_page_preview: true,
        text: result.plainText || result.text.replace(/<[^>]+>/g, ''),
        reply_markup: result.replyMarkup,
      });
    } catch (err2) {
      console.error('[BOT] Plain sendMessage failed:', err2?.message || err2);
    }
  }
}

function parseVpsAuthorLogins(raw) {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/);
  return Array.from(new Set(arr.map((x) => String(x || '').replace(/^@+/, '').trim().toLowerCase()).filter(Boolean)));
}

async function notifyTelegramEvent(kind, payload) {
  if (!BOT_TOKEN) return;
  const notifStore = kvGet('notifications', { subscribers: {} });
  const links = kvGet('links', { byGithub: {}, byTelegram: {} });
  const cfg = getConfig();
  const mandMap = cfg.mandatoryNotifications || {};
  const subs = { ...(notifStore.subscribers || {}) };

  for (const [gh, rec] of Object.entries(links.byGithub || {})) {
    if (!subs[gh] && rec?.telegramId) subs[gh] = { login: gh, enabled: false, chatId: String(rec.telegramId), events: {} };
  }

  const complaintAuthors = kind === 'newAppeal'
    ? new Set(parseVpsAuthorLogins([payload.caseAuthor, ...(Array.isArray(payload.reporters) ? payload.reporters : [])]))
    : new Set();
  const evSrcIds = new Set((Array.isArray(payload.externalSources) ? payload.externalSources : []).map((s) => String(typeof s === 'object' ? (s.id || s.name) : s).toLowerCase()));
  const evSrcNames = new Set((Array.isArray(payload.externalSources) ? payload.externalSources : []).map((s) => String(typeof s === 'object' ? (s.name || s.id) : s).toLowerCase()));

  const resolveStakeholder = (login) => {
    if (kind !== 'newAppeal') return null;
    const low = String(login || '').replace(/^@+/, '').trim().toLowerCase();
    if (!low) return null;
    const isComp = complaintAuthors.has(low);
    const matchedSrcs = [];
    for (const cfgSrc of (Array.isArray(cfg.externalSources) ? cfg.externalSources : [])) {
      const cfgId = String(cfgSrc?.id || '').toLowerCase();
      const cfgName = String(cfgSrc?.name || '').toLowerCase();
      if (!((cfgId && evSrcIds.has(cfgId)) || (cfgName && evSrcNames.has(cfgName)))) continue;
      if (parseVpsAuthorLogins([cfgSrc.author, ...(Array.isArray(cfgSrc.authors) ? cfgSrc.authors : [])]).includes(low)) {
        matchedSrcs.push(String(cfgSrc.name || cfgSrc.id));
      }
    }
    if (!isComp && !matchedSrcs.length) return null;
    return {
      type: isComp && matchedSrcs.length ? 'both' : (isComp ? 'complaint_author' : 'source_author'),
      sourceNames: Array.from(new Set(matchedSrcs)),
    };
  };

  const buildStakeholderText = (st) => {
    const srcStr = (st.sourceNames || []).map(escapeHtml).join(', ');
    let head = '🚨⚖️ <b>[АПЕЛЛЯЦИЯ ПО ВАШЕЙ ЖАЛОБЕ]</b>';
    let lead = '⚡ <b>На поданную вами жалобу открыта апелляция!</b> Проверьте контрдоказательства и примите участие в голосовании.';
    let foot = '🚨 <b>Обязательное персональное уведомление автору жалобы</b>';
    if (st.type === 'both') {
      head = '🚨⚖️ <b>[АПЕЛЛЯЦИЯ: ВАША ЖАЛОБА И ВНЕШНЯЯ БАЗА]</b>';
      lead = `⚡ <b>Подана апелляция по вашей жалобе и записи из вашей базы (${srcStr})!</b>`;
      foot = '🚨 <b>Обязательное персональное уведомление автору жалобы и внешней базы</b>';
    } else if (st.type === 'source_author') {
      head = '🚨🌐 <b>[АПЕЛЛЯЦИЯ ПО ВАШЕЙ ВНЕШНЕЙ БАЗЕ]</b>';
      lead = `⚡ <b>По записи из вашего стороннего списка (${srcStr}) открыта апелляция!</b> Проверьте обоснование.`;
      foot = '🚨 <b>Обязательное персональное уведомление автору внешнего списка</b>';
    }
    return `${head}\n<blockquote>${lead}</blockquote>\n${payload.text}\n${foot}`;
  };

  const sentChatIds = new Set();

  for (const [login, sub] of Object.entries(subs)) {
    const chatId = String(sub?.chatId || '').trim();
    if (!/^-?\d{5,20}$/.test(chatId)) continue;

    const st = resolveStakeholder(login);
    const perms = resolveUserPermissions({ authMode: 'github', login, ageDays: 365 });
    const roleMand = perms.roleId && Array.isArray(mandMap[perms.roleId]) ? mandMap[perms.roleId] : [];
    const isMand = Boolean(st || roleMand.includes(kind));

    if (kind === 'incomingRequest') {
      const hasPerm = payload.requestKind === 'role-request' ? perms.canApproveRoleRequests : perms.canApproveSourceRequests;
      if (!hasPerm) continue;
    }

    if (!isMand) {
      if (sub.enabled === false) continue;
      if (sub.events?.[kind] === false) continue;
      if (Array.isArray(sub.categories) && sub.categories.length && payload.category && !sub.categories.includes(payload.category)) continue;
      if (Array.isArray(sub.watchedIds) && sub.watchedIds.length && payload.telegramId && !sub.watchedIds.map(String).includes(String(payload.telegramId))) continue;
    }

    const eventUrl = payload.url || `${PUBLIC_BASE_URL}/?v=${APP_VERSION}#/feed`;
    const isPrivate = /^\d+$/.test(chatId);
    const btnText = st ? '🚨 Проверить апелляцию ↗' : (payload.buttonText || 'Открыть на портале ↗');
    const row = (cfg.telegramMiniAppEnabled !== false && isPrivate && /^https:\/\//i.test(eventUrl))
      ? [{ text: st ? '🚨 Открыть апелляцию (Mini App)' : 'Открыть в Mini App', web_app: { url: eventUrl } }, { text: 'Браузер ↗', url: eventUrl }]
      : [{ text: btnText, url: eventUrl }];

    const finalText = st
      ? buildStakeholderText(st)
      : `${payload.text}${isMand ? '\n<i>Обязательное уведомление для вашей роли</i>' : ''}`;

    sentChatIds.add(chatId);
    tgBotApi('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      text: finalText,
      reply_markup: { inline_keyboard: [row] },
    }).catch(() => {});
  }

  if (kind === 'newAppeal' && Array.isArray(cfg.externalSources)) {
    for (const cfgSrc of cfg.externalSources) {
      const cfgId = String(cfgSrc?.id || '').toLowerCase();
      const cfgName = String(cfgSrc?.name || '').toLowerCase();
      if (!((cfgId && evSrcIds.has(cfgId)) || (cfgName && evSrcNames.has(cfgName)))) continue;
      const directCid = String(cfgSrc.authorChatId || cfgSrc.contact || '').trim();
      if (/^-?\d{5,20}$/.test(directCid) && !sentChatIds.has(directCid)) {
        sentChatIds.add(directCid);
        const eventUrl = payload.url || `${PUBLIC_BASE_URL}/?v=${APP_VERSION}#/feed`;
        const isPrivate = /^\d+$/.test(directCid);
        const row = (cfg.telegramMiniAppEnabled !== false && isPrivate && /^https:\/\//i.test(eventUrl))
          ? [{ text: '🚨 Открыть апелляцию (Mini App)', web_app: { url: eventUrl } }, { text: 'Браузер ↗', url: eventUrl }]
          : [{ text: '🚨 Проверить апелляцию ↗', url: eventUrl }];
        tgBotApi('sendMessage', {
          chat_id: directCid,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          text: buildStakeholderText({ type: 'source_author', sourceNames: [String(cfgSrc.name || cfgSrc.id)] }),
          reply_markup: { inline_keyboard: [row] },
        }).catch(() => {});
      }
    }
  }
}

// Automated Quorum / Expiration Judge
function evaluateCaseQuorum(caseObj) {
  if (!caseObj || !caseObj.activeIssue) return false;
  const cfg = getConfig();
  const gov = cfg.governance || {};
  const isAppeal = caseObj.activeIssue.type === 'appeal';
  const aud = (typeof forumVpsHandler !== 'undefined' && forumVpsHandler?.getAudienceMetrics) ? forumVpsHandler.getAudienceMetrics(cfg) : { activeUsersWindow: 0, activeWeightWindow: 0, onlineAuthed: 0 };
  const effQ = computeEffectiveQuorums(cfg, aud);
  const quorum = isAppeal ? effQ.appealQuorum : effQ.banQuorum;
  const minRatio = Number(isAppeal ? (gov.appealMinApprovalRatio ?? 0.75) : (gov.banMinApprovalRatio ?? 0.75));
  const winMs = Number(isAppeal ? (gov.appealVotingWindowHours ?? 48) : (gov.banVotingWindowHours ?? 24)) * 3600_000;
  const autoTier3Partial = gov.autoTier3OnPartialQuorum !== false;
  const partialMinScore = Math.max(1, Number(gov.partialQuorumMinScore ?? 2));
  const partialMinRatio = Math.min(1, Math.max(0.5, Number(gov.partialQuorumMinRatio ?? 0.7)));
  const revoteEnabled = gov.revoteEnabled !== false;
  const revoteDelayMs = Math.max(1, Number(gov.revoteDelayHours ?? 72)) * 3600_000;
  const maxRevoteRounds = Math.max(0, Number(gov.maxRevoteRounds ?? 2));
  const tier3TtlDays = Math.max(0, Number(gov.tier3TtlDays ?? 90));

  const tally = computeVotesForIssue(caseObj.activeIssue.number);
  caseObj.votes = tally;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // If paused in Tier 3 waiting for next revote round, trigger revote once nextRevoteAt arrives (preserving votes!)
  if (!isAppeal && caseObj.status === 'TIER3' && caseObj.activeIssue.pausedForRevote) {
    if (caseObj.nextRevoteAt && nowMs >= (Date.parse(caseObj.nextRevoteAt) || Infinity)) {
      const nextRound = Number(caseObj.revoteRound || 1) + 1;
      caseObj.status = 'PENDING';
      caseObj.nextRevoteAt = null;
      caseObj.tier3ExpiresAt = null;
      caseObj.revoteRound = nextRound;
      caseObj.activeIssue = {
        ...caseObj.activeIssue,
        pausedForRevote: false,
        revoteRound: nextRound,
        nextRevoteAt: null,
        expiresAt: new Date(nowMs + winMs).toISOString(),
      };
      caseObj.timeline = Array.isArray(caseObj.timeline) ? caseObj.timeline : [];
      caseObj.timeline.push({
        eventKey: `revote-${caseObj.activeIssue.number}-r${nextRound}`,
        type: 'AUTO_REVOTE_STARTED',
        at: nowIso,
        actor: 'DonMatteo Blacklist Judge',
        issueNumber: caseObj.activeIssue.number,
        scoreFor: tally.scoreFor,
        scoreAgainst: tally.scoreAgainst,
        note: `Повторное голосование (раунд ${nextRound}/${1 + maxRevoteRounds}): прежние голоса сохранены`,
      });
      caseObj.updatedAt = nowIso;
      upsertCase(caseObj);
      rebuildAllFeedsFiles();
      broadcastSse({ type: 'case_updated', telegramId: caseObj.telegramId, status: 'PENDING', revoteRound: nextRound });
      return true;
    }
    upsertCase(caseObj);
    return false;
  }

  const total = tally.scoreFor + tally.scoreAgainst;
  const rFor = total > 0 ? tally.scoreFor / total : 0;
  const rAgainst = total > 0 ? tally.scoreAgainst / total : 0;
  const createdMs = Date.parse(caseObj.activeIssue.roundStartedAt || caseObj.activeIssue.createdAt || caseObj.createdAt || '') || nowMs;
  const expired = nowMs >= (Date.parse(caseObj.activeIssue.expiresAt || '') || (createdMs + winMs));

  let nextStatus = null; let evType = null;
  let pausedForRevote = false;
  if (!isAppeal) {
    if (total >= quorum && rFor >= minRatio) { nextStatus = 'BANNED'; evType = 'AUTO_BANNED'; }
    else if (total >= quorum && rAgainst >= minRatio) { nextStatus = 'REJECTED'; evType = 'AUTO_REJECTED'; }
    else if (expired) {
      if (autoTier3Partial && tally.scoreFor >= partialMinScore && rFor >= partialMinRatio) {
        const completedRound = Number(caseObj.revoteRound || 0) + 1;
        caseObj.revoteRound = completedRound;
        caseObj.tier3Reason = 'partial_quorum';
        nextStatus = 'TIER3';
        evType = 'AUTO_TIER3';
        if (revoteEnabled && completedRound <= maxRevoteRounds) {
          pausedForRevote = true;
          caseObj.nextRevoteAt = new Date(nowMs + revoteDelayMs).toISOString();
          caseObj.tier3ExpiresAt = null;
        } else {
          caseObj.nextRevoteAt = null;
          caseObj.tier3ExpiresAt = tier3TtlDays > 0 ? new Date(nowMs + tier3TtlDays * 86400_000).toISOString() : null;
        }
      } else {
        nextStatus = 'REJECTED';
        evType = 'AUTO_REJECTED';
      }
    }
  } else {
    if (total >= quorum && rFor >= minRatio) { nextStatus = 'UNBANNED'; evType = 'AUTO_UNBANNED'; }
    else if ((total >= quorum && rAgainst >= minRatio) || expired) {
      nextStatus = caseObj.appealFromStatus === 'TIER3' ? 'TIER3' : 'BANNED';
      evType = 'AUTO_APPEAL_DENIED';
    }
  }

  if (nextStatus) {
    const issNum = caseObj.activeIssue.number;
    caseObj.status = nextStatus;
    if (nextStatus === 'BANNED' && evType === 'AUTO_BANNED') {
      caseObj.banCount = (Number(caseObj.banCount) || 0) + 1;
      caseObj.hadPastBan = true;
      caseObj.isRecidivist = caseObj.banCount >= 2;
      caseObj.unbanReasonType = null;
      caseObj.nextRevoteAt = null;
      caseObj.tier3ExpiresAt = null;
      caseObj.tier3Reason = null;
      caseObj.appealFromStatus = null;
      if (caseObj.isRecidivist && gov.autoPermanentOnRecidivism !== false) caseObj.expiresAt = null;
    } else if (nextStatus === 'UNBANNED') {
      caseObj.unbanReasonType = 'acquitted';
      caseObj.expiresAt = null;
      caseObj.nextRevoteAt = null;
      caseObj.tier3ExpiresAt = null;
      caseObj.appealFromStatus = null;
    } else if (nextStatus === 'TIER3' && evType === 'AUTO_APPEAL_DENIED') {
      caseObj.appealFromStatus = null;
    }
    if (pausedForRevote) {
      caseObj.activeIssue = {
        ...caseObj.activeIssue,
        pausedForRevote: true,
        revoteRound: caseObj.revoteRound,
        nextRevoteAt: caseObj.nextRevoteAt,
      };
    } else {
      caseObj.activeIssue = null;
    }
    caseObj.timeline = Array.isArray(caseObj.timeline) ? caseObj.timeline : [];
    caseObj.timeline.push({
      eventKey: `auto-${issNum}-${evType}-r${caseObj.revoteRound || 0}`, type: evType, at: nowIso,
      actor: 'DonMatteo Blacklist Judge', issueNumber: issNum, scoreFor: tally.scoreFor, scoreAgainst: tally.scoreAgainst,
      ...(pausedForRevote ? { note: `Недобор кворума (${total}/${quorum}) — перенесён в Tier 3 (Max), повторное голосование через ${Math.round(revoteDelayMs / 3600_000)} ч (прежние голоса сохранены)` } : {}),
    });
    caseObj.updatedAt = nowIso;
    upsertCase(caseObj);
    rebuildAllFeedsFiles();
    broadcastSse({ type: 'case_updated', telegramId: caseObj.telegramId, status: nextStatus, revoteRound: caseObj.revoteRound || 0, nextRevoteAt: caseObj.nextRevoteAt || null, tier3ExpiresAt: caseObj.tier3ExpiresAt || null });
    dispatchWebhooks(cfg, nextStatus === 'BANNED' ? 'banDecided' : 'unbanDecided', { telegramId: caseObj.telegramId, status: nextStatus, unbanReasonType: caseObj.unbanReasonType || null }).catch(() => {});

    if (nextStatus === 'BANNED' || nextStatus === 'UNBANNED' || nextStatus === 'TIER3') {
      notifyTelegramEvent(nextStatus === 'BANNED' ? 'banDecided' : (nextStatus === 'UNBANNED' ? 'unbanDecided' : 'newReport'), {
        telegramId: caseObj.telegramId, category: caseObj.category,
        url: `${PUBLIC_BASE_URL}/?v=${APP_VERSION}#/case/${caseObj.telegramId}`,
        text: `<b>${nextStatus === 'BANNED' ? '🔴 Вынесен бан (в ЧС)' : (nextStatus === 'TIER3' ? '🟠 Перенесён в Tier 3 (мало пруфов · Max)' : '✅ Бан снят (Разбанен)')}</b>\n<blockquote><b>Telegram ID:</b> <code>${escapeHtml(caseObj.telegramId)}</code>\n<b>Голоса:</b> 👍 <b>${tally.scoreFor}</b> · 👎 <b>${tally.scoreAgainst}</b>${pausedForRevote ? `\n<i>Повторный раунд через ${Math.round(revoteDelayMs / 3600_000)} ч (голоса сохранены)</i>` : ''}</blockquote>`,
      });
    }
    return true;
  }

  upsertCase(caseObj);
  return false;
}

// External Blacklist Aggregator
async function syncExternalSourcesNow(targetSourceId = '', { bypassQuarantine = false } = {}) {
  const targetId = String(targetSourceId || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const cfg = getConfig();
  const pol = cfg.externalPolicy || {};
  const antiPoisonOn = pol.antiPoisonEnabled !== false && pol.quarantineOnSpike !== false;
  const maxDeltaAbs = Math.max(10, Number(pol.maxDeltaAbs ?? 250));
  const maxDeltaPct = Math.max(5, Number(pol.maxDeltaPct ?? 50));
  const wlSet = new Set();
  for (const it of (Array.isArray(cfg.systemWhitelist) ? cfg.systemWhitelist : [])) {
    const clean = String(typeof it === 'object' ? it?.id : it || '').replace(/\D/g, '');
    if (/^\d{4,15}$/.test(clean)) wlSet.add(clean);
  }
  const sources = Array.isArray(cfg.externalSources) ? cfg.externalSources : [];
  const prev = kvGet('external_sources', { entries: {}, sources: [] });
  const prevById = new Map((Array.isArray(prev.sources) ? prev.sources : []).map((s) => [String(s.id || '').toLowerCase(), s]));
  const combined = new Map();
  const reports = [];
  const nowIso = new Date().toISOString();

  const parsePayload = (rawText, srcName) => {
    const defReason = `Бан из ${srcName}`;
    const map = new Map();
    const trimmed = String(rawText || '').trim();
    if (!trimmed) return map;
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const p = JSON.parse(trimmed.replace(/^\uFEFF/, ''));
        const add = (idRaw, rRaw) => {
          const id = String(idRaw || '').replace(/\D/g, '');
          if (!/^\d{5,15}$/.test(id)) return;
          const r = cleanLine(rRaw || '', 180) || defReason;
          if (!map.has(id)) map.set(id, r);
        };
        if (Array.isArray(p)) p.forEach((it) => typeof it === 'object' ? add(it?.telegramId || it?.telegram_id || it?.id, it?.reason) : add(it, ''));
        else if (Array.isArray(p.entries)) p.entries.forEach((e) => add(e?.telegramId || e?.id, e?.reason));
        else if (Array.isArray(p.ids)) p.ids.forEach((id) => add(id, ''));
        else Object.entries(p).forEach(([k, v]) => /^\d{5,15}$/.test(k) && add(k, typeof v === 'string' ? v : v?.reason));
        return map;
      } catch {}
    }
    for (const line of trimmed.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#') || t.startsWith('//')) continue;
      const m = t.match(/^["']?(\d{5,15})["']?(?:\s*(?:#|[-—|:;,]|\s)\s*(.*))?$/);
      if (m && !map.has(m[1])) map.set(m[1], cleanLine((m[2] || '').replace(/^#+\s*/, ''), 180) || defReason);
    }
    return map;
  };

  for (const src of sources) {
    const id = sanitizeSlug(src.id, 'ext');
    const name = String(src.name || id);
    const prevRep = prevById.get(id);
    if (src.enabled === false) { reports.push({ ...src, id, name, status: 'disabled', count: 0, syncedAt: prevRep?.syncedAt || null }); continue; }
    if (targetId && id !== targetId && prevRep) {
      let restored = 0;
      for (const [uid, entry] of Object.entries(prev.entries || {})) {
        const hit = (entry.sources || []).find((s) => String(s.id || '').toLowerCase() === id);
        if (hit) {
          restored += 1;
          if (!combined.has(uid)) combined.set(uid, { reason: hit.reason, sources: [hit] });
          else {
            const cur = combined.get(uid);
            if (!cur.sources.some((s) => s.id === id)) cur.sources.push(hit);
          }
        }
      }
      reports.push({ ...src, id, name, status: prevRep.status || 'ok', count: restored, syncedAt: prevRep.syncedAt || null });
      continue;
    }
    let fetchUrl = String(src.url || '').trim();
    const ghBlob = fetchUrl.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
    if (ghBlob) fetchUrl = `https://raw.githubusercontent.com/${ghBlob[1]}/${ghBlob[2]}/${ghBlob[3]}`;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 25000);
      const res = await fetch(fetchUrl, { signal: ctrl.signal, headers: { 'User-Agent': 'DonMatteo-VPS-Sync/7.0.0' } });
      clearTimeout(t);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rawMap = parsePayload(await res.text(), name);
      const map = new Map();
      for (const [uid, reason] of rawMap.entries()) {
        if (!wlSet.has(uid)) map.set(uid, reason);
      }
      const prevCount = Number(prevRep?.count || 0);
      const delta = map.size - prevCount;
      const deltaPct = prevCount > 0 ? Math.round((delta / prevCount) * 100) : 0;
      const tierVal = String(src.trustTier || '').toLowerCase() === 'verified' ? 'verified' : 'unverified';
      if (antiPoisonOn && prevCount >= 20 && !bypassQuarantine && delta > maxDeltaAbs && deltaPct > maxDeltaPct) {
        const quarantine = { reason: `Резкий скачок записей (+${delta} / +${deltaPct}%)`, prevCount, incomingCount: map.size, delta, deltaPct, detectedAt: nowIso };
        let restored = 0;
        for (const [uid, entry] of Object.entries(prev.entries || {})) {
          const hit = (entry.sources || []).find((s) => String(s.id || '').toLowerCase() === id);
          if (hit) {
            restored += 1;
            if (!combined.has(uid)) combined.set(uid, { reason: hit.reason, sources: [hit] });
            else {
              const cur = combined.get(uid);
              if (!cur.sources.some((s) => s.id === id)) cur.sources.push(hit);
            }
          }
        }
        reports.push({ ...src, id, name, trustTier: tierVal, status: 'quarantined', quarantine, count: restored, syncedAt: prevRep?.syncedAt || nowIso });
        notifyTelegramEvent('sourceQuarantined', { url: `${PUBLIC_BASE_URL}/#/roles`, text: `🚧 <b>Карантин внешней базы «${escapeHtml(name)}»</b>\nПричина: ${escapeHtml(quarantine.reason)}\nОставлен безопасный кэш: ${restored} ID.` });
        dispatchWebhooks(cfg, 'sourceQuarantined', { sourceId: id, sourceName: name, quarantine }).catch(() => {});
        continue;
      }
      for (const [uid, reason] of map.entries()) {
        const item = { id, name, reason, trustTier: tierVal };
        if (!combined.has(uid)) combined.set(uid, { reason, sources: [item] });
        else {
          const cur = combined.get(uid);
          if (!cur.sources.some((s) => s.id === id)) cur.sources.push(item);
        }
      }
      reports.push({ ...src, id, name, trustTier: tierVal, status: 'ok', count: map.size, syncedAt: nowIso });
    } catch (err) {
      let restored = 0;
      for (const [uid, entry] of Object.entries(prev.entries || {})) {
        const hit = (entry.sources || []).find((s) => s.id === id);
        if (hit) {
          restored += 1;
          if (!combined.has(uid)) combined.set(uid, { reason: hit.reason, sources: [hit] });
        }
      }
      reports.push({ ...src, id, name, status: 'error', error: err.message, count: restored, syncedAt: null });
    }
  }

  // Attach trustTier, consensus & health score per source
  const consensusMin = Math.max(2, Number(pol.consensusMinSources || 2));
  const entriesObj = {};
  for (const uid of Array.from(combined.keys()).sort((a, b) => Number(a) - Number(b))) {
    const cur = combined.get(uid);
    const verifiedSources = (cur.sources || []).filter((s) => s.trustTier === 'verified').map((s) => s.name);
    const unverifiedSources = (cur.sources || []).filter((s) => s.trustTier !== 'verified').map((s) => s.name);
    const sourceCount = new Set((cur.sources || []).map((s) => String(s.id || s.name).toLowerCase())).size || 1;
    entriesObj[uid] = { ...cur, verifiedSources, unverifiedSources, sourceCount, trustTier: verifiedSources.length > 0 ? 'verified' : 'unverified', consensus: sourceCount >= consensusMin };
  }
  const allCasesH = getAllCases();
  const unbansH = kvGet('unbans', { entries: {} });
  const dmBanSet = new Set();
  const dmAcqSet = new Set();
  const dmPardSet = new Set();
  for (const c of allCasesH) {
    const cIds = normalizeTelegramIds([c.telegramId, ...(c.telegramIds || [])]);
    if (c.status === 'BANNED' || c.status === 'APPEALED') cIds.forEach((x) => dmBanSet.add(x));
    else if (c.status === 'UNBANNED') { if (c.unbanReasonType === 'acquitted') cIds.forEach((x) => dmAcqSet.add(x)); else cIds.forEach((x) => dmPardSet.add(x)); }
  }
  for (const [uid, rec] of Object.entries(unbansH?.entries || {})) {
    if (rec?.unbanType === 'acquitted') dmAcqSet.add(uid); else if (rec?.unbanType === 'pardoned') dmPardSet.add(uid);
  }
  for (const rep of reports) {
    const sid = String(rep.id || '').toLowerCase();
    let total = 0, just = 0, proofs = 0, confirmedByDonMatteo = 0, acquittedCount = 0, pardonedCount = 0, overlapCount = 0;
    for (const [uid, ent] of Object.entries(entriesObj)) {
      const hit = (ent.sources || []).find((s) => String(s.id || '').toLowerCase() === sid);
      if (!hit) continue;
      total += 1;
      const rs = String(hit.reason || '');
      if (rs.length >= 4 && !/^бан из /i.test(rs)) just += 1;
      if (/https?:\/\//i.test(rs)) proofs += 1;
      if (dmBanSet.has(uid)) confirmedByDonMatteo += 1;
      if (dmAcqSet.has(uid)) acquittedCount += 1;
      if (dmPardSet.has(uid)) pardonedCount += 1;
      if (ent.sourceCount >= 2) overlapCount += 1;
    }
    const justifiedPct = total ? Math.round((just / total) * 100) : 0;
    const proofUrlPct = total ? Math.round((proofs / total) * 100) : 0;
    const overlapPct = total ? Math.round((overlapCount / total) * 100) : 0;
    const acquittedPct = total ? Math.round((acquittedCount / total) * 100) : 0;
    const score = Math.max(0, Math.min(100, Math.round(justifiedPct * 0.4 + proofUrlPct * 0.4 + Math.min(20, confirmedByDonMatteo * 5 + overlapPct * 0.2)) - Math.min(40, Math.round(acquittedPct * 2))));
    rep.quality = { total, justifiedCount: just, justifiedPct, withProofUrlCount: proofs, proofUrlPct };
    rep.health = { score, grade: score >= 85 ? 'A' : (score >= 65 ? 'B' : (score >= 45 ? 'C' : 'D')), confirmedByDonMatteo, acquittedCount, pardonedCount, overlapCount, overlapPct, acquittedPct };
  }
  const result = { generatedAt: nowIso, totalUnique: combined.size, sources: reports, entries: entriesObj };
  kvSet('external_sources', result);
  rebuildAllFeedsFiles();
  broadcastSse({ type: 'feed_updated' });
  return result;
}

// Optional Debounced 2-Way GitHub Mirror (keeps GitHub bot feeds 100% synced!)
let ghMirrorTimer = null;
function scheduleGitHubMirrorSync() {
  if (!SYNC_TO_GITHUB) return;
  clearTimeout(ghMirrorTimer);
  ghMirrorTimer = setTimeout(async () => {
    try {
      const files = [
        ['blacklist.txt', fs.readFileSync(path.join(STORAGE_DIR, 'blacklist.txt'), 'utf8')],
        ['feeds/blacklist-merged.txt', fs.readFileSync(path.join(FEEDS_DIR, 'blacklist-merged.txt'), 'utf8')],
        ['feeds/blacklist-verified.txt', fs.readFileSync(path.join(FEEDS_DIR, 'blacklist-verified.txt'), 'utf8')],
        ['feeds/blacklist-consensus.txt', fs.readFileSync(path.join(FEEDS_DIR, 'blacklist-consensus.txt'), 'utf8')],
        ['feeds/blacklist-max.txt', fs.readFileSync(path.join(FEEDS_DIR, 'blacklist-max.txt'), 'utf8')],
        ['feeds/external-merged.txt', fs.readFileSync(path.join(FEEDS_DIR, 'external-merged.txt'), 'utf8')],
        ['feeds/external-unverified.txt', fs.readFileSync(path.join(FEEDS_DIR, 'external-unverified.txt'), 'utf8')],
        ['feeds/emails-blacklist.txt', fs.readFileSync(path.join(FEEDS_DIR, 'emails-blacklist.txt'), 'utf8')],
        ['feeds/blacklist.json', fs.readFileSync(path.join(FEEDS_DIR, 'blacklist.json'), 'utf8')],
        ['data/index.json', JSON.stringify(buildIndexJson(), null, 2) + '\n'],
        ['data/roles.json', JSON.stringify(getRoles(), null, 2) + '\n'],
        ['data/links.json', JSON.stringify(kvGet('links', { version: 1, byGithub: {}, byTelegram: {} }), null, 2) + '\n'],
        ['data/unbans.json', JSON.stringify(kvGet('unbans', { version: 1, updatedAt: null, entries: {} }), null, 2) + '\n'],
      ];
      for (const [repoPath, content] of files) {
        let sha = null;
        const getRes = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/contents/${repoPath}`, {
          headers: { Authorization: `Bearer ${GITHUB_REPO_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'DonMatteo-VPS-Mirror/7.0.0' },
        });
        if (getRes.ok) {
          const prev = await getRes.json();
          sha = prev.sha;
          const prevText = Buffer.from(prev.content || '', 'base64').toString('utf8');
          if (prevText.replace(/Обновлено \(UTC\): [^\n]+/g, '') === content.replace(/Обновлено \(UTC\): [^\n]+/g, '')) continue;
        }
        await fetch(`https://api.github.com/repos/${GITHUB_REPO}/contents/${repoPath}`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${GITHUB_REPO_TOKEN}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'User-Agent': 'DonMatteo-VPS-Mirror/7.0.0' },
          body: JSON.stringify({
            message: `chore(vps-mirror): sync ${repoPath}`,
            content: Buffer.from(content, 'utf8').toString('base64'),
            ...(sha ? { sha } : {}),
            branch: 'main',
          }),
        });
      }
      console.log('[MIRROR] Synced updated feeds & metadata to GitHub.');
    } catch (err) {
      console.warn('[MIRROR] GitHub sync warning:', err.message);
    }
  }, 45_000);
}

// ============================================================================
// 5. Zero-Loss Auto-Migration from Repo Seed & Live GitHub Issues
// ============================================================================
function copyDirRecursive(src, dst) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDirRecursive(s, d);
    else if (!fs.existsSync(d)) fs.copyFileSync(s, d);
  }
}

async function importFromSeedAndGitHub(forceGitHub = false) {
  const alreadyBootstrapped = Boolean(kvGet('bootstrapped_v1', false));

  if (!alreadyBootstrapped) {
    console.log('[IMPORT] First boot detected — importing all existing repo data & evidence with zero loss...');
    const readSeedJson = (rel, fb) => {
      try { return JSON.parse(fs.readFileSync(path.join(SEED_DIR, rel), 'utf8').replace(/^\uFEFF/, '')); } catch { return fb; }
    };

    if (!kvGet('config', null)) kvSet('config', readSeedJson('data/config.json', {}));
    if (!kvGet('roles', null)) kvSet('roles', readSeedJson('data/roles.json', getRoles()));
    if (!kvGet('links', null)) kvSet('links', readSeedJson('data/links.json', { version: 1, byGithub: {}, byTelegram: {} }));
    if (!kvGet('unbans', null)) kvSet('unbans', readSeedJson('data/unbans.json', { version: 1, updatedAt: null, entries: {} }));
    if (!kvGet('notifications', null)) kvSet('notifications', readSeedJson('data/notifications.json', { subscribers: {} }));
    if (!kvGet('external_sources', null)) kvSet('external_sources', readSeedJson('feeds/external-sources.json', { generatedAt: null, totalUnique: 0, sources: [], entries: {} }));

    // Copy all existing evidence files into persistent volume
    copyDirRecursive(path.join(SEED_DIR, 'evidence'), EVIDENCE_DIR);

    // Import every data/cases/*.json into SQLite
    const casesSeedDir = path.join(SEED_DIR, 'data', 'cases');
    let importedCases = 0;
    if (fs.existsSync(casesSeedDir)) {
      for (const f of fs.readdirSync(casesSeedDir)) {
        if (!f.endsWith('.json') || f.startsWith('.')) continue;
        const c = readSeedJson(path.join('data', 'cases', f), null);
        if (c && c.telegramId) {
          upsertCase(c);
          bumpIssueSeqTo(c.latestIssueNumber || c.activeIssue?.number || 0);
          importedCases += 1;
        }
      }
    }
    const mig = importVercelDataFromSeed(db, SEED_DIR, process.env.PRIVATE_DATA_KEY || JWT_SECRET);
    kvSet('bootstrapped_v1', true);
    console.log(`[IMPORT] Imported ${importedCases} case(s), roles, links, notifications & evidence files from repository seed.`);
    console.log(`[IMPORT] Lossless v7.0.0 migration: pubTopics=${mig.publicTopics}, privTopics=${mig.privateTopics}, posts=${mig.posts}, reports=${mig.reports}, inboxEvents=${mig.inboxEvents}, privateReqs=${mig.privateRequests}, users=${mig.users}, bans=${mig.bans}, auditLogs=${mig.auditLogs}`);
  }

  // Optionally pull live open issues, comments, reactions & pending role/source requests from GitHub API!
  if ((forceGitHub || IMPORT_GITHUB_ON_BOOT) && (!alreadyBootstrapped || forceGitHub)) {
    try {
      const ghHeaders = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'DonMatteo-VPS-Importer/7.0.0',
        ...(GITHUB_REPO_TOKEN ? { Authorization: `Bearer ${GITHUB_REPO_TOKEN}` } : {}),
      };
      const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/issues?state=open&per_page=100`, { headers: ghHeaders });
      if (res.ok) {
        const issues = await res.json();
        let syncedIssues = 0;
        for (const iss of (Array.isArray(issues) ? issues : [])) {
          if (!iss || iss.pull_request) continue;
          bumpIssueSeqTo(iss.number);
          const labels = (iss.labels || []).map((l) => String(l.name || '').toLowerCase());

          // Import pending role-request & source-request applications
          if (labels.includes('role-request') || labels.includes('source-request')) {
            const kind = labels.includes('role-request') ? 'role-request' : 'source-request';
            const exists = db.prepare('SELECT id FROM requests WHERE issue_number = ?').get(iss.number);
            if (!exists) {
              const marker = kind === 'role-request' ? /<!--\s*DM_ROLE_REQUEST\s*([\s\S]*?)\s*-->/ : /<!--\s*DM_SOURCE_REQUEST\s*([\s\S]*?)\s*-->/;
              const m = String(iss.body || '').match(marker);
              let payload = { applicant: iss.user?.login || 'user' };
              if (m) { try { payload = { ...payload, ...JSON.parse(m[1]) }; } catch {} }
              db.prepare(`INSERT INTO requests (issue_number, kind, status, applicant, title, body, payload_json, created_at) VALUES (?, ?, 'open', ?, ?, ?, ?, ?)`)
                .run(iss.number, kind, iss.user?.login || 'user', iss.title || '', iss.body || '', JSON.stringify(payload), iss.created_at || new Date().toISOString());
              syncedIssues += 1;
            }
            continue;
          }

          if (!labels.includes('report') && !labels.includes('appeal')) continue;
          const m = String(iss.body || '').match(/<!--\s*DM_BLACKLIST_DATA\s*([\s\S]*?)\s*-->/);
          let tgId = ''; let p = {};
          if (m) { try { p = JSON.parse(m[1]); tgId = String(p.telegramId || '').replace(/\D/g, ''); } catch {} }
          if (!tgId) { const mid = (iss.title || '').match(/\b(\d{5,15})\b/); tgId = mid ? mid[1] : ''; }
          if (!tgId) continue;

          if (!getCaseById(tgId)) {
            const isAppeal = labels.includes('appeal');
            const cat = isAppeal ? 'appeals' : sanitizeSlug(p.category, 'other');
            upsertCase({
              telegramId: tgId, status: isAppeal ? 'APPEALED' : 'PENDING', category: cat,
              author: iss.user?.login || 'DonMatteoVPN', reporters: [iss.user?.login || 'DonMatteoVPN'],
              usernames: p.username ? [sanitizeUsername(p.username)] : [],
              emails: normalizeEmails(p.emails || []),
              evidenceFolder: getFolderRel(cat, tgId, p.username || ''),
              summary: String(p.reason || iss.title || ''),
              evidence: Array.from(new Set([...(p.repoFiles || []), ...(p.evidence || [])])),
              activeIssue: { number: iss.number, type: isAppeal ? 'appeal' : 'report', url: iss.html_url, author: iss.user?.login || '', createdAt: iss.created_at },
              latestIssueNumber: iss.number,
              createdAt: iss.created_at, updatedAt: iss.updated_at || iss.created_at,
              timeline: [{ eventKey: `gh-import-${iss.number}`, type: isAppeal ? 'APPEAL_OPENED' : 'REPORT_OPENED', at: iss.created_at, actor: iss.user?.login || 'user', issueNumber: iss.number, note: p.reason || '' }],
            });
            syncedIssues += 1;
          }

          // Import comments for this open issue
          const cRes = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/issues/${iss.number}/comments?per_page=100`, { headers: ghHeaders });
          if (cRes.ok) {
            const comments = await cRes.json();
            const existingCount = Number(db.prepare('SELECT COUNT(*) AS c FROM comments WHERE issue_number = ?').get(iss.number)?.c || 0);
            if (existingCount === 0 && Array.isArray(comments)) {
              for (const cm of comments) {
                db.prepare('INSERT INTO comments (issue_number, telegram_id, author, author_avatar, body, created_at) VALUES (?, ?, ?, ?, ?, ?)')
                  .run(iss.number, tgId, cm.user?.login || 'user', cm.user?.avatar_url || '', cm.body || '', cm.created_at || new Date().toISOString());
              }
            }
          }

          // Import reactions for this open issue
          const rRes = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/issues/${iss.number}/reactions?per_page=100`, { headers: ghHeaders });
          if (rRes.ok) {
            const reacts = await rRes.json();
            for (const rx of (Array.isArray(reacts) ? reacts : [])) {
              if ((rx.content === '+1' || rx.content === '-1') && rx.user?.login) {
                db.prepare('INSERT OR REPLACE INTO reactions (issue_number, user_login, user_avatar, content, created_at) VALUES (?, ?, ?, ?, ?)')
                  .run(iss.number, rx.user.login, rx.user.avatar_url || '', rx.content, rx.created_at || new Date().toISOString());
              }
            }
            const cur = getCaseById(tgId);
            if (cur) { cur.votes = computeVotesForIssue(iss.number); upsertCase(cur); }
          }
        }
        console.log(`[IMPORT] Synced ${syncedIssues} live open GitHub issue(s) & comments into SQLite.`);
      }
    } catch (err) {
      console.warn('[IMPORT] Live GitHub import skipped:', err.message);
    }
  }

  rebuildAllFeedsFiles();
}

// ============================================================================
// 6. Static File Serving & JSON Body Helper
// ============================================================================
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
};

function serveFile(res, absPath, cacheControl = 'no-cache') {
  if (!fs.existsSync(absPath) || fs.statSync(absPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  const ext = path.extname(absPath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': cacheControl,
  });
  fs.createReadStream(absPath).pipe(res);
}

function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let total = 0;
    req.on('data', (c) => { total += c.length; if (total > maxBytes) { reject(new Error('Payload too large')); req.destroy(); return; } chunks.push(c); });
    req.on('end', () => {
      try { const raw = Buffer.concat(chunks).toString('utf8'); resolve(raw ? JSON.parse(raw) : {}); }
      catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

const forumVpsHandler = createForumVpsHandler({
  db, getConfig, getRoles, getAllCases, resolveCallerAuth, resolveUserPermissions,
  readJsonBody, broadcastSse, evidenceDir: EVIDENCE_DIR, publicBaseUrl: PUBLIC_BASE_URL, notifyTelegramEvent,
});

// ============================================================================
// 7. HTTP Server Router (Static Portal + Real-Time VPS API + Auth)
// ============================================================================
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', PUBLIC_BASE_URL);
  const p = url.pathname;
  const reqOrigin = String(req.headers.origin || '').trim();
  const corsHeaders = {
    'Access-Control-Allow-Origin': reqOrigin || '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, If-None-Match',
    'Access-Control-Expose-Headers': 'ETag',
    'Vary': 'Origin',
  };

  const json = (status, obj) => {
    res.writeHead(status, {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(obj));
  };
  if (req.method === 'OPTIONS') { res.writeHead(204, corsHeaders); res.end(); return; }
  const redirect = (loc) => { res.writeHead(302, { Location: loc }); res.end(); };

  try {
    // 0) Forum, Smart Live Pulse, Unified Inbox, Private Requests, Presence, Audience, Audit & Admin Users
    if (p === '/bot/webhook' && req.method === 'POST') {
      if (TELEGRAM_WEBHOOK_SECRET && !verifyWebhookSecretHeader(req, TELEGRAM_WEBHOOK_SECRET)) {
        return json(401, { ok: false, error: 'Invalid webhook secret token' });
      }
      const upd = await readJsonBody(req, 128 * 1024).catch(() => ({}));
      if (upd?.message) await handleTelegramBotMessage(upd.message);
      return json(200, { ok: true });
    }
    if (await forumVpsHandler.handle(req, res, url, json)) return;
    // ------------------------------------------------------------------------
    // A) Health & VPS Mode Auto-Detection
    // ------------------------------------------------------------------------
    if (p === '/health' || p === '/api/vps/info') {
      return json(200, {
        ok: true,
        mode: 'vps',
        service: 'DonMatteo VPN Blacklist All-in-One VPS',
        version: APP_VERSION,
        realtime: 'sse',
        githubOAuthConfigured: Boolean(GITHUB_CLIENT_ID && GITHUB_CLIENT_SECRET),
        oidcConfigured: Boolean(OIDC_CLIENT_ID && OIDC_CLIENT_SECRET),
        miniAppConfigured: Boolean(BOT_TOKEN),
        githubMirrorEnabled: SYNC_TO_GITHUB,
        quorums: computeEffectiveQuorums(getConfig(), forumVpsHandler.getAudienceMetrics(getConfig())),
        redirectUri: `${PUBLIC_BASE_URL}/auth/telegram/callback`,
        githubRedirectUri: `${PUBLIC_BASE_URL}/auth/github/callback`,
      });
    }

    // ------------------------------------------------------------------------
    // B) Real-Time SSE Stream (/api/vps/events)
    // ------------------------------------------------------------------------
    if (p === '/api/vps/events' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(`data: ${JSON.stringify({ type: 'connected', version: APP_VERSION, ts: Date.now() })}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    // ------------------------------------------------------------------------
    // C) Live Data JSON & Feeds Endpoints (Always fresh from SQLite!)
    // ------------------------------------------------------------------------
    if (p === '/data/config.json') return json(200, getConfig());
    if (p === '/data/roles.json') return json(200, getRoles());
    if (p === '/data/links.json') return json(200, kvGet('links', { version: 1, byGithub: {}, byTelegram: {} }));
    if (p === '/data/unbans.json') return json(200, kvGet('unbans', { version: 1, updatedAt: null, entries: {} }));
    if (p === '/data/index.json') return json(200, buildIndexJson());
    if (p.startsWith('/data/cases/') && p.endsWith('.json')) {
      const tgId = path.basename(p, '.json').replace(/\D/g, '');
      const c = getCaseById(tgId);
      if (!c) return json(404, { error: 'Case not found' });
      return json(200, c);
    }
    if (p === '/blacklist.txt') return serveFile(res, path.join(STORAGE_DIR, 'blacklist.txt'), 'no-cache');
    if (p.startsWith('/feeds/')) {
      const safeRel = path.normalize(p.slice(7)).replace(/^(\.\.[/\\])+/, '');
      return serveFile(res, path.join(FEEDS_DIR, safeRel), 'no-cache');
    }
    if (p.startsWith('/evidence/')) {
      const safeRel = path.normalize(p.slice(10)).replace(/^(\.\.[/\\])+/, '');
      return serveFile(res, path.join(EVIDENCE_DIR, safeRel), 'public, max-age=86400');
    }
    if (p === '/extension/version.json') return serveFile(res, EXT_VERSION_PATH, 'no-cache');

    // ------------------------------------------------------------------------
    // D) Built-In Authentication: GitHub OAuth + Telegram OIDC + Mini App + Linking
    // ------------------------------------------------------------------------
    if (p === '/auth/github/start' && req.method === 'GET') {
      if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) return json(501, { error: 'GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET не настроены в .env' });
      const st = sealState({ t: 'gh', e: Date.now() + 10 * 60_000 });
      const u = new URL('https://github.com/login/oauth/authorize');
      u.searchParams.set('client_id', GITHUB_CLIENT_ID);
      u.searchParams.set('redirect_uri', `${PUBLIC_BASE_URL}/auth/github/callback`);
      u.searchParams.set('scope', 'read:user');
      u.searchParams.set('state', st);
      return redirect(u.toString());
    }

    if (p === '/auth/github/callback' && req.method === 'GET') {
      const code = url.searchParams.get('code') || '';
      const st = unsealState(url.searchParams.get('state') || '');
      if (!code || !st || st.t !== 'gh' || Date.now() > st.e) return redirect(`${PUBLIC_BASE_URL}/#tg_error=${encodeURIComponent('GitHub OAuth state expired')}`);
      const tokRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: GITHUB_CLIENT_ID, client_secret: GITHUB_CLIENT_SECRET, code, redirect_uri: `${PUBLIC_BASE_URL}/auth/github/callback` }),
      });
      const tokData = await tokRes.json().catch(() => ({}));
      if (!tokData.access_token) return redirect(`${PUBLIC_BASE_URL}/#tg_error=${encodeURIComponent(tokData.error_description || 'GitHub OAuth error')}`);
      return redirect(`${PUBLIC_BASE_URL}/#oauth_token=${encodeURIComponent(tokData.access_token)}`);
    }

    if (p === '/auth/telegram/start' && req.method === 'GET') {
      if (!OIDC_CLIENT_ID || !OIDC_CLIENT_SECRET) return redirect(`${PUBLIC_BASE_URL}/#tg_error=${encodeURIComponent('Telegram OIDC не настроен в .env')}`);
      const nonce = b64urlEncode(crypto.randomBytes(16));
      const verifier = b64urlEncode(crypto.randomBytes(32));
      const challenge = b64urlEncode(crypto.createHash('sha256').update(verifier).digest());
      const redirectUri = `${PUBLIC_BASE_URL}/auth/telegram/callback`;
      const st = sealState({ m: 'login', n: nonce, v: verifier, r: redirectUri, e: Date.now() + 10 * 60_000 });
      const u = new URL(OIDC_AUTH_URL);
      u.searchParams.set('client_id', OIDC_CLIENT_ID);
      u.searchParams.set('redirect_uri', redirectUri);
      u.searchParams.set('response_type', 'code');
      u.searchParams.set('scope', 'openid profile telegram:bot_access');
      u.searchParams.set('state', st);
      u.searchParams.set('nonce', nonce);
      u.searchParams.set('code_challenge', challenge);
      u.searchParams.set('code_challenge_method', 'S256');
      return redirect(u.toString());
    }

    if (p === '/auth/link/start-from-github' && req.method === 'POST') {
      const body = await readJsonBody(req, 32 * 1024);
      const ghUser = await verifyGithubTokenCached(body?.githubToken);
      if (!ghUser) return json(401, { ok: false, error: 'Неверный GitHub токен' });
      if (!OIDC_CLIENT_ID || !OIDC_CLIENT_SECRET) return json(501, { ok: false, error: 'Telegram OIDC не настроен в .env' });
      const nonce = b64urlEncode(crypto.randomBytes(16));
      const verifier = b64urlEncode(crypto.randomBytes(32));
      const challenge = b64urlEncode(crypto.createHash('sha256').update(verifier).digest());
      const redirectUri = `${PUBLIC_BASE_URL}/auth/telegram/callback`;
      const st = sealState({ m: 'link', g: ghUser.login, n: nonce, v: verifier, r: redirectUri, e: Date.now() + 10 * 60_000 });
      const u = new URL(OIDC_AUTH_URL);
      u.searchParams.set('client_id', OIDC_CLIENT_ID);
      u.searchParams.set('redirect_uri', redirectUri);
      u.searchParams.set('response_type', 'code');
      u.searchParams.set('scope', 'openid profile telegram:bot_access');
      u.searchParams.set('state', st);
      u.searchParams.set('nonce', nonce);
      u.searchParams.set('code_challenge', challenge);
      u.searchParams.set('code_challenge_method', 'S256');
      return json(200, { ok: true, authorizeUrl: u.toString() });
    }

    if (p === '/auth/telegram/callback' && req.method === 'GET') {
      const code = url.searchParams.get('code') || '';
      const saved = unsealState(url.searchParams.get('state') || '');
      if (!code || !saved || Date.now() > Number(saved.e || 0)) return redirect(`${PUBLIC_BASE_URL}/#tg_error=${encodeURIComponent('Сессия истекла')}`);
      const basicAuth = Buffer.from(`${OIDC_CLIENT_ID}:${OIDC_CLIENT_SECRET}`).toString('base64');
      const tokenRes = await fetch(OIDC_TOKEN_URL, {
        method: 'POST',
        headers: { Authorization: `Basic ${basicAuth}`, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: saved.r, client_id: OIDC_CLIENT_ID, code_verifier: saved.v }),
      });
      const tokenData = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !tokenData.id_token) return redirect(`${PUBLIC_BASE_URL}/#tg_error=${encodeURIComponent(tokenData.error_description || 'Ошибка OIDC')}`);
      const tgUser = await verifyTelegramOidcIdToken(tokenData.id_token, saved.n);

      if (saved.m === 'link' && saved.g) {
        const links = kvGet('links', { version: 1, byGithub: {}, byTelegram: {} });
        links.byGithub[saved.g] = { telegramId: tgUser.id, username: tgUser.username, displayName: tgUser.displayName, linkedAt: new Date().toISOString() };
        links.byTelegram[tgUser.id] = saved.g;
        kvSet('links', links);
        scheduleGitHubMirrorSync();
        return redirect(`${PUBLIC_BASE_URL}/#tg_linked=${encodeURIComponent(tgUser.id)}`);
      }

      const links = kvGet('links', { version: 1, byGithub: {}, byTelegram: {} });
      const linkedGithub = links.byTelegram[tgUser.id] || null;
      return redirect(`${PUBLIC_BASE_URL}/#tg_token=${encodeURIComponent(signJwt({ ...tgUser, linkedGithub }))}`);
    }

    if (p === '/auth/webapp' && req.method === 'POST') {
      const body = await readJsonBody(req, 64 * 1024);
      const v = verifyTelegramWebAppInitData(body?.initData);
      if (!v.ok) return json(401, { ok: false, error: v.error });
      const links = kvGet('links', { version: 1, byGithub: {}, byTelegram: {} });
      const fullUser = { ...v.user, linkedGithub: links.byTelegram[v.user.id] || null };
      return json(200, { ok: true, sessionToken: signJwt(fullUser), user: fullUser });
    }

    if (p === '/auth/me' && req.method === 'GET') {
      const caller = await resolveCallerAuth(req);
      if (!caller) return json(401, { ok: false, error: 'Unauthorized' });
      return json(200, { ok: true, user: caller });
    }

    if (p === '/auth/link/github' && req.method === 'POST') {
      const caller = await resolveCallerAuth(req);
      if (!caller || caller.authMode !== 'telegram') return json(401, { ok: false, error: 'Требуется Telegram-сессия' });
      const body = await readJsonBody(req, 32 * 1024);
      const gh = await verifyGithubTokenCached(body?.githubToken);
      if (!gh) return json(401, { ok: false, error: 'Неверный GitHub токен' });
      const links = kvGet('links', { version: 1, byGithub: {}, byTelegram: {} });
      links.byGithub[gh.login] = { telegramId: caller.id, username: caller.username, displayName: caller.displayName, linkedAt: new Date().toISOString() };
      links.byTelegram[caller.id] = gh.login;
      kvSet('links', links);
      scheduleGitHubMirrorSync();
      const updated = { id: caller.id, login: `tg:${caller.id}`, username: caller.username, displayName: caller.displayName, avatar_url: caller.avatar_url, linkedGithub: gh.login };
      return json(200, { ok: true, sessionToken: signJwt(updated), user: updated, links });
    }

    if (p === '/auth/link/webapp' && req.method === 'POST') {
      const body = await readJsonBody(req, 64 * 1024);
      const gh = await verifyGithubTokenCached(body?.githubToken);
      if (!gh) return json(401, { ok: false, error: 'Неверный GitHub токен' });
      const v = verifyTelegramWebAppInitData(body?.initData);
      if (!v.ok) return json(401, { ok: false, error: v.error });
      const links = kvGet('links', { version: 1, byGithub: {}, byTelegram: {} });
      links.byGithub[gh.login] = { telegramId: v.user.id, username: v.user.username, displayName: v.user.displayName, linkedAt: new Date().toISOString() };
      links.byTelegram[v.user.id] = gh.login;
      kvSet('links', links);
      scheduleGitHubMirrorSync();
      return json(200, { ok: true, linkedGithub: gh.login, telegram: v.user, links });
    }

    if ((p === '/auth/link/unlink' || p === '/auth/link/unlink-github') && req.method === 'POST') {
      const body = await readJsonBody(req, 32 * 1024);
      const caller = (p === '/auth/link/unlink-github' && body?.githubToken)
        ? await verifyGithubTokenCached(body.githubToken)
        : await resolveCallerAuth(req);
      if (!caller) return json(401, { ok: false, error: 'Unauthorized' });
      const links = kvGet('links', { version: 1, byGithub: {}, byTelegram: {} });
      if (caller.authMode === 'telegram') {
        const gh = links.byTelegram[caller.id];
        if (gh) delete links.byGithub[gh];
        delete links.byTelegram[caller.id];
      } else {
        const rec = links.byGithub[caller.login];
        if (rec?.telegramId) delete links.byTelegram[String(rec.telegramId)];
        delete links.byGithub[caller.login];
      }
      kvSet('links', links);
      scheduleGitHubMirrorSync();
      return json(200, { ok: true, links, ...(caller.authMode === 'telegram' ? { sessionToken: signJwt({ ...caller, linkedGithub: null }) } : {}) });
    }

    // ------------------------------------------------------------------------
    // E) Public Read Endpoints for Comments & Votes (Zero Rate Limit for Guests!)
    // ------------------------------------------------------------------------
    const mCommentsGet = p.match(/^\/api\/vps\/issues\/(\d+)\/comments$/);
    if (mCommentsGet && req.method === 'GET') {
      const issNum = Number(mCommentsGet[1]);
      const rows = db.prepare('SELECT * FROM comments WHERE issue_number = ? ORDER BY id ASC').all(issNum);
      return json(200, rows.map((r) => ({
        id: r.id,
        body: r.body,
        created_at: r.created_at,
        user: { login: r.author, avatar_url: r.author_avatar || `https://github.com/${encodeURIComponent(r.author)}.png?size=48` },
      })));
    }

    const mReactsGet = p.match(/^\/api\/vps\/issues\/(\d+)\/reactions$/);
    if (mReactsGet && req.method === 'GET') {
      const issNum = Number(mReactsGet[1]);
      const rows = db.prepare('SELECT * FROM reactions WHERE issue_number = ?').all(issNum);
      return json(200, rows.map((r) => ({
        content: r.content,
        created_at: r.created_at,
        user: { login: r.user_login, avatar_url: r.user_avatar || `https://github.com/${encodeURIComponent(r.user_login)}.png?size=48` },
      })));
    }

    // ------------------------------------------------------------------------
    // F) Authenticated VPS Forum Write Endpoints (Instant SQLite + SSE!)
    // ------------------------------------------------------------------------
    if (p.startsWith('/api/vps/') || p.startsWith('/api/')) {
      const caller = await resolveCallerAuth(req);
      if (!caller) return json(401, { ok: false, error: 'Требуется авторизация' });
      const perms = resolveUserPermissions(caller);
      const actorName = caller.authMode === 'telegram' ? (caller.linkedGithub || caller.login) : caller.login;

      // 1. Instant Local Evidence Upload
      if ((p === '/api/vps/upload-evidence' || p === '/api/upload-evidence') && req.method === 'POST') {
        const body = await readJsonBody(req, 15 * 1024 * 1024);
        const tgId = String(body?.telegramId || '').replace(/\D/g, '');
        if (!/^\d{5,15}$/.test(tgId)) return json(400, { ok: false, error: 'Некорректный Telegram ID' });
        const b64 = String(body?.contentBase64 || '').replace(/^data:[^;]+;base64,/, '');
        if (!b64 || b64.length > 14 * 1024 * 1024) return json(400, { ok: false, error: 'Файл пустой или > 10 МБ' });

        let folderRel = '';
        if (body?.targetFolder && /^evidence\/[a-z0-9_-]{2,32}\/[0-9]{5,15}(?:_[A-Za-z0-9_]{1,64})?$/.test(String(body.targetFolder))) {
          folderRel = String(body.targetFolder);
        } else {
          folderRel = getFolderRel(body?.category || 'other', tgId, body?.username || '');
        }
        const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
        const safeName = sanitizeFileName(body?.fileName);
        const relPath = `${folderRel}/${stamp}_${safeName}`;
        const absPath = path.join(STORAGE_DIR, relPath);
        fs.mkdirSync(path.dirname(absPath), { recursive: true });
        fs.writeFileSync(absPath, Buffer.from(b64, 'base64'));
        return json(200, { ok: true, path: relPath, rawUrl: `${PUBLIC_BASE_URL}/${relPath}` });
      }

      // 2. Submit Report / Appeal / Role-Request / Source-Request
      if ((p === '/api/vps/issues' || p === '/api/issues') && req.method === 'POST') {
        const body = await readJsonBody(req, 256 * 1024);
        const title = String(body?.title || '').trim().slice(0, 180);
        const rawBody = String(body?.body || '').trim();
        const labels = Array.isArray(body?.labels) ? body.labels.map((x) => String(x).toLowerCase()) : [];
        const issueNumber = nextIssueNumber();
        const nowIso = new Date().toISOString();

        // Role or Source application
        if (labels.includes('role-request') || labels.includes('source-request')) {
          const kind = labels.includes('role-request') ? 'role-request' : 'source-request';
          const rx = kind === 'role-request' ? /<!--\s*DM_ROLE_REQUEST\s*([\s\S]*?)\s*-->/ : /<!--\s*DM_SOURCE_REQUEST\s*([\s\S]*?)\s*-->/;
          const m = rawBody.match(rx);
          let payload = { applicant: actorName, applicantTelegramId: caller?.id ? String(caller.id) : '' };
          if (m) { try { payload = { ...payload, ...JSON.parse(m[1]) }; } catch {} }
          if (kind === 'role-request') {
            const existingMine = db.prepare('SELECT * FROM requests WHERE kind = ? AND LOWER(applicant) = LOWER(?) ORDER BY id DESC').all('role-request', actorName);
            const activeOne = existingMine.find((r) => {
              let rp = {};
              try { rp = JSON.parse(r.payload_json || '{}'); } catch {}
              if (rp.deleted) return false;
              const isRejected = rp.reviewStage === 'reject' || (r.status === 'closed' && Array.isArray(rp.chat) && rp.chat.slice().reverse().find((x) => x.action === 'reject'));
              return !isRejected;
            });
            if (activeOne) {
              return json(409, { ok: false, error: `У вас уже есть активная заявка на роль (#${activeOne.issue_number}). Повторная подача возможна только после отказа.` });
            }
          }
          db.prepare('INSERT INTO requests (issue_number, kind, status, applicant, title, body, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            .run(issueNumber, kind, 'open', actorName, title, rawBody, JSON.stringify(payload), nowIso);

          broadcastSse({ type: 'requests_updated', kind });
          notifyTelegramEvent('incomingRequest', {
            requestKind: kind,
            url: `${PUBLIC_BASE_URL}/?v=${APP_VERSION}#/roles`,
            buttonText: 'Открыть панель управления ↗',
            text: `<b>${kind === 'role-request' ? '🙋 Новая входящая заявка на роль' : '🌐 Новая заявка на добавление внешнего списка'}</b>\n<blockquote><b>От:</b> @${escapeHtml(actorName)}\n<b>Тема:</b> ${escapeHtml(title)}</blockquote>`,
          });
          return json(200, { ok: true, number: issueNumber, html_url: `${PUBLIC_BASE_URL}/#/roles` });
        }

        // Report or Appeal
        const mData = rawBody.match(/<!--\s*DM_BLACKLIST_DATA\s*([\s\S]*?)\s*-->/);
        let parsed = {};
        if (mData) { try { parsed = JSON.parse(mData[1]); } catch {} }
        const allIds = normalizeTelegramIds([parsed.telegramId, ...(Array.isArray(parsed.telegramIds) ? parsed.telegramIds : []), (title.match(/\b(\d{5,15})\b/) || [])[1]]);
        const tgId = allIds[0] || '';
        if (!/^\d{5,15}$/.test(tgId)) return json(400, { ok: false, error: 'Некорректный Telegram ID' });

        const isAppeal = labels.includes('appeal') || parsed.type === 'appeal';
        const cat = isAppeal ? 'appeals' : sanitizeSlug(parsed.category, 'other');
        const allUsernames = normalizeUsernames([parsed.username, ...(Array.isArray(parsed.usernames) ? parsed.usernames : [])]);
        const uname = allUsernames[0] || '';
        const emails = normalizeEmails(parsed.emails || []);
        const proofs = dedupeProofRefsVps([...(parsed.repoFiles || []), ...(parsed.evidence || [])].filter(Boolean));
        const reason = String(parsed.reason || rawBody).trim();

        let existing = allIds.map((id) => getCaseById(id)).find(Boolean) || null;
        if (existing && !isAppeal && existing.activeIssue?.type === 'report') {
          // Merge seamlessly into existing case & branch!
          existing.telegramIds = normalizeTelegramIds([...(existing.telegramIds || [existing.telegramId]), ...allIds]);
          existing.usernames = normalizeUsernames([...(existing.usernames || []), ...allUsernames]);
          existing.emails = normalizeEmails([...existing.emails, ...emails]);
          const remSetM = new Set((Array.isArray(existing.reportersRemoved) ? existing.reportersRemoved : []).map((x) => String(x).toLowerCase()));
          if (!remSetM.has(actorName.toLowerCase()) && !existing.reporters.some((r) => r.toLowerCase() === actorName.toLowerCase())) existing.reporters.push(actorName);
          existing.evidence = dedupeProofRefsVps([...existing.evidence, ...proofs]);
          existing.timeline.push({ eventKey: `merged-${issueNumber}`, type: 'REPORT_MERGED', at: nowIso, actor: actorName, issueNumber: existing.activeIssue.number, note: reason, evidence: proofs });
          existing.lastProofAt = nowIso;
          existing.updatedAt = nowIso;
          upsertCase(existing);
          db.prepare('INSERT INTO comments (issue_number, telegram_id, author, author_avatar, body, created_at) VALUES (?, ?, ?, ?, ?, ?)')
            .run(existing.activeIssue.number, tgId, actorName, caller.avatar_url || '', reason, nowIso);
          rebuildAllFeedsFiles();
          broadcastSse({ type: 'case_updated', telegramId: tgId, issueNumber: existing.activeIssue.number });
          return json(200, { ok: true, number: existing.activeIssue.number, html_url: `${PUBLIC_BASE_URL}/#/case/${tgId}` });
        }

        const gov = getConfig().governance || {};
        const winMs = Number(isAppeal ? (gov.appealVotingWindowHours ?? 48) : (gov.banVotingWindowHours ?? 24)) * 3600_000;
        const caseObj = existing || {
          telegramId: tgId, usernames: [], emails: [], status: isAppeal ? 'APPEALED' : 'PENDING',
          category: cat, author: actorName, reporters: [actorName], evidenceFolder: getFolderRel(cat, tgId, uname),
          summary: reason, evidence: [], votes: { scoreFor: 0, scoreAgainst: 0, voters: [] },
          createdAt: nowIso, updatedAt: nowIso, timeline: [],
        };
        caseObj.telegramIds = normalizeTelegramIds([caseObj.telegramId, ...(caseObj.telegramIds || []), ...allIds]);
        caseObj.usernames = normalizeUsernames([...(caseObj.usernames || []), ...allUsernames]);
        caseObj.emails = normalizeEmails([...caseObj.emails, ...emails]);
        if (!isAppeal && !caseObj.reporters.some((r) => r.toLowerCase() === actorName.toLowerCase())) caseObj.reporters.push(actorName);
        caseObj.evidence = dedupeProofRefsVps([...caseObj.evidence, ...proofs]);
        if (isAppeal && (caseObj.status === 'BANNED' || caseObj.status === 'TIER3')) {
          caseObj.appealFromStatus = caseObj.status;
        }
        caseObj.status = isAppeal ? 'APPEALED' : 'PENDING';
        caseObj.latestIssueNumber = issueNumber;
        caseObj.activeIssue = {
          number: issueNumber, type: isAppeal ? 'appeal' : 'report',
          url: `${PUBLIC_BASE_URL}/#/case/${tgId}`, author: actorName,
          createdAt: nowIso, expiresAt: new Date(Date.now() + winMs).toISOString(),
        };
        caseObj.timeline.push({
          eventKey: `${isAppeal ? 'appeal' : 'report'}-${issueNumber}`,
          type: isAppeal ? 'APPEAL_OPENED' : 'REPORT_OPENED',
          at: nowIso, actor: actorName, issueNumber, note: reason, evidence: proofs,
        });
        caseObj.updatedAt = nowIso;
        upsertCase(caseObj);
        rebuildAllFeedsFiles();
        broadcastSse({ type: 'feed_updated', telegramId: tgId, issueNumber });

        const extSnap = kvGet('external_sources', { entries: {} });
        const matchedExtSources = Array.isArray(caseObj.externalSources) && caseObj.externalSources.length
          ? caseObj.externalSources
          : (extSnap?.entries?.[tgId]?.sources || []);
        notifyTelegramEvent(isAppeal ? 'newAppeal' : 'newReport', {
          telegramId: tgId, category: caseObj.category,
          caseAuthor: caseObj.author || '',
          reporters: Array.isArray(caseObj.reporters) ? caseObj.reporters : [],
          externalSources: matchedExtSources,
          url: `${PUBLIC_BASE_URL}/?v=${APP_VERSION}#/case/${tgId}`,
          text: `<b>${isAppeal ? '🟣 Подана апелляция на разбан' : '🚨 Новая жалоба на блокировку'}</b>\n<blockquote><b>Telegram ID:</b> <code>${escapeHtml(tgId)}</code>${uname ? ` (@${escapeHtml(uname)})` : ''}\n<b>Категория:</b> ${escapeHtml(getCategoryLabel(caseObj.category))}\n<b>От:</b> @${escapeHtml(actorName)}</blockquote>\n<blockquote><i>«${escapeHtml(cleanLine(reason, 220))}»</i></blockquote>`,
        });
        return json(200, { ok: true, number: issueNumber, html_url: `${PUBLIC_BASE_URL}/#/case/${tgId}` });
      }

      // 3. Post Comment / Inline Proof Addition (Instant SSE broadcast to all users!)
      if ((p === '/api/vps/comments' || p === '/api/comments') && req.method === 'POST') {
        const body = await readJsonBody(req, 256 * 1024);
        const issueNumber = Number(body?.issueNumber || 0);
        const text = String(body?.body || '').trim();
        if (!issueNumber || !text) return json(400, { ok: false, error: 'Некорректный комментарий' });

        // Find matching case
        const row = db.prepare('SELECT * FROM cases WHERE latest_issue_number = ? OR active_issue_json LIKE ? LIMIT 1')
          .get(issueNumber, `%"number":${issueNumber}%`);
        const caseObj = rowToCase(row);
        const tgId = caseObj ? caseObj.telegramId : '';
        const nowIso = new Date().toISOString();

        const info = db.prepare('INSERT INTO comments (issue_number, telegram_id, author, author_avatar, body, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(issueNumber, tgId, actorName, caller.avatar_url || '', text, nowIso);
        const createdComment = {
          id: Number(info.lastInsertRowid),
          body: text,
          created_at: nowIso,
          user: { login: actorName, avatar_url: caller.avatar_url || `https://github.com/${encodeURIComponent(actorName)}.png?size=48` },
        };

        // Check if comment contains inline proof addition
        const pm = text.match(/<!--\s*DM_PROOF_ADDITION\s*([\s\S]*?)\s*-->/);
        if (pm && caseObj) {
          try {
            const parsed = JSON.parse(pm[1]);
            const addedProofs = dedupeProofRefsVps([...(parsed.repoFiles || []), ...(parsed.evidence || [])].filter(Boolean));
            const addedEmails = normalizeEmails(parsed.emails || []);
            if (addedProofs.length) caseObj.evidence = dedupeProofRefsVps([...caseObj.evidence, ...addedProofs]);
            if (addedEmails.length) caseObj.emails = normalizeEmails([...caseObj.emails, ...addedEmails]);
            const addedIds = normalizeTelegramIds(parsed.telegramIds || []);
            const addedUsers = normalizeUsernames(parsed.usernames || []);
            if (addedIds.length) caseObj.telegramIds = normalizeTelegramIds([...(caseObj.telegramIds || [caseObj.telegramId]), ...addedIds]);
            if (addedUsers.length) caseObj.usernames = normalizeUsernames([...(caseObj.usernames || []), ...addedUsers]);
            const remSetC = new Set((Array.isArray(caseObj.reportersRemoved) ? caseObj.reportersRemoved : []).map((x) => String(x).toLowerCase()));
            if (parsed.isComplaint !== false && !remSetC.has(actorName.toLowerCase()) && !caseObj.reporters.some((r) => r.toLowerCase() === actorName.toLowerCase())) {
              caseObj.reporters.push(actorName);
            }
            caseObj.timeline.push({
              eventKey: `proof-c-${createdComment.id}`, type: parsed.isComplaint !== false ? 'REPORT_MERGED' : 'PROOF_ADDED',
              at: nowIso, actor: actorName, issueNumber, note: parsed.note || 'Добавлены новые доказательства', evidence: addedProofs,
            });
            caseObj.lastProofAt = nowIso;
            const govCfgP = getConfig().governance || {};
            if (caseObj.status === 'TIER3' && addedProofs.length > 0 && govCfgP.revoteOnNewEvidence !== false) {
              const winMsP = Number(govCfgP.banVotingWindowHours ?? 24) * 3600_000;
              const nextRound = (Number(caseObj.revoteRound) || 0) + 1;
              caseObj.status = 'PENDING';
              caseObj.nextRevoteAt = null;
              caseObj.tier3ExpiresAt = null;
              caseObj.revoteRound = nextRound;
              caseObj.activeIssue = {
                number: Number(caseObj.latestIssueNumber || issueNumber),
                type: 'report',
                url: `${PUBLIC_BASE_URL}/#/case/${caseObj.telegramId}`,
                author: caseObj.author || actorName,
                createdAt: nowIso,
                roundStartedAt: nowIso,
                expiresAt: new Date(Date.now() + winMsP).toISOString(),
                pausedForRevote: false,
                revoteRound: nextRound,
              };
              caseObj.timeline.push({
                eventKey: `revote-proof-${createdComment.id}`,
                type: 'AUTO_REVOTE_STARTED',
                at: nowIso,
                actor: 'DonMatteo Blacklist Judge',
                issueNumber,
                note: `Новые доказательства добавлены — повторное голосование (раунд ${nextRound}), прежние голоса сохранены`,
              });
            }
            caseObj.updatedAt = nowIso;
            upsertCase(caseObj);
            rebuildAllFeedsFiles();
            notifyTelegramEvent('newProof', {
              telegramId: caseObj.telegramId, category: caseObj.category,
              url: `${PUBLIC_BASE_URL}/?v=${APP_VERSION}#/case/${caseObj.telegramId}`,
              text: `<b>📎 Добавлены новые доказательства (заявителей: ${caseObj.reporters.length})</b>\n<blockquote><b>Telegram ID:</b> <code>${escapeHtml(caseObj.telegramId)}</code>\n<b>От:</b> @${escapeHtml(actorName)}</blockquote>`,
            });
          } catch {}
        }

        broadcastSse({ type: 'comment_created', issueNumber, telegramId: tgId, comment: createdComment });
        return json(200, createdComment);
      }

      // 4. Cast Vote (+1 / -1) with Instant Quorum Evaluation + SSE
      if (p === '/api/vps/vote' && req.method === 'POST') {
        const body = await readJsonBody(req, 16 * 1024);
        const issueNumber = Number(body?.issueNumber || 0);
        const content = body?.content === '-1' ? '-1' : '+1';
        if (!issueNumber) return json(400, { ok: false, error: 'Некорректный issueNumber' });

        db.prepare('INSERT OR REPLACE INTO reactions (issue_number, user_login, user_avatar, content, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(issueNumber, actorName, caller.avatar_url || '', content, new Date().toISOString());

        const row = db.prepare('SELECT * FROM cases WHERE latest_issue_number = ? OR active_issue_json LIKE ? LIMIT 1')
          .get(issueNumber, `%"number":${issueNumber}%`);
        const caseObj = rowToCase(row);
        if (caseObj) {
          evaluateCaseQuorum(caseObj);
          broadcastSse({ type: 'votes_updated', issueNumber, telegramId: caseObj.telegramId, votes: caseObj.votes, status: caseObj.status });
        }
        return json(200, { ok: true, votes: computeVotesForIssue(issueNumber) });
      }

      // 5. Staff Decision (/ban, /unban, /reject, /deny, /approve)
      if ((p === '/api/vps/staff/decision' || p === '/api/staff/decision') && req.method === 'POST') {
        if (!perms.canDecideBans) return json(403, { ok: false, error: 'Нет прав на выдачу/снятие банов' });
        const body = await readJsonBody(req, 64 * 1024);
        const tgId = String(body?.telegramId || '').replace(/\D/g, '');
        const cmd = String(body?.command || '').trim().toLowerCase();
        const note = String(body?.note || '').trim();
        if (!/^\d{5,15}$/.test(tgId)) return json(400, { ok: false, error: 'Некорректный Telegram ID' });
        let caseObj = getCaseById(tgId);

        // Direct Admin Unban for external-only ID -> record in `unbans` (stays in External Blacklists, NOT community feed/archive!)
        if (!caseObj && cmd === '/unban') {
          if (!perms.canDirectUnban) return json(403, { ok: false, error: 'Недостаточно прав для снятия бана из сторонних баз.' });
          const ext = kvGet('external_sources', { entries: {} });
          const extInfo = ext?.entries?.[tgId] || body?.externalInfo || null;
          const nowExt = new Date().toISOString();
          const finalExtNote = note || 'Бан из сторонних баз снят напрямую администратором (без апелляции)';
          const scope = body?.scope === 'verified_only' ? 'verified_only' : 'all';
          const unbanType = ['acquitted', 'pardoned', 'verified_only'].includes(body?.unbanType)
            ? body.unbanType
            : (scope === 'verified_only' ? 'verified_only' : 'pardoned');
          const unbansStore = kvGet('unbans', { version: 1, updatedAt: null, entries: {} });
          unbansStore.entries = unbansStore.entries && typeof unbansStore.entries === 'object' ? unbansStore.entries : {};
          unbansStore.entries[tgId] = {
            telegramId: tgId,
            at: nowExt,
            actor: actorName,
            reason: finalExtNote,
            scope,
            unbanReasonType: unbanType,
            originalReason: String(extInfo?.reason || '').slice(0, 260),
            sources: Array.isArray(extInfo?.sources) ? extInfo.sources.map((s) => s.name || s.id) : [],
          };
          unbansStore.updatedAt = nowExt;
          kvSet('unbans', unbansStore);
          rebuildAllFeedsFiles();
          forumVpsHandler.recordAuditLog({ actor: actorName, action: 'staff.unban_external', target: tgId, summary: `Прямой разбан из внешних баз (${unbanType}/${scope}) · ID ${tgId}${note ? ` — ${note}` : ''}`, meta: { scope, unbanType, reason: finalExtNote } });
          dispatchWebhooks(getConfig(), 'unbanDecided', { telegramId: tgId, actor: actorName, scope, unbanReasonType: unbanType, external: true, reason: finalExtNote }).catch(() => {});
          broadcastSse({ type: 'feed_updated', telegramId: tgId, status: 'UNBANNED', unbanReasonType: unbanType, scope });
          notifyTelegramEvent('unbanDecided', {
            telegramId: tgId,
            category: 'appeals',
            url: `${PUBLIC_BASE_URL}/?v=${APP_VERSION}#/bedolaga/${tgId}`,
            text: `<b>✅ Бан из сторонних баз снят напрямую</b>\n<blockquote><b>Telegram ID:</b> <code>${escapeHtml(tgId)}</code>\n<b>Тип:</b> ${unbanType === 'acquitted' ? 'Оправдан (невиновность доказана)' : (scope === 'verified_only' ? 'Только базы с пруфами' : 'Помилован')}\n<b>Решение:</b> @${escapeHtml(actorName)}</blockquote>${note ? `\n<blockquote><i>«${escapeHtml(note)}»</i></blockquote>` : ''}`,
          });
          return json(200, { ok: true, status: 'UNBANNED', createdFromExternal: true, scope, unbanReasonType: unbanType, unbans: unbansStore });
        }

        if (!caseObj) return json(404, { ok: false, error: 'Кейс не найден' });
        if (cmd === '/unban' && (caseObj.status === 'BANNED' || caseObj.status === 'TIER3') && !caseObj.activeIssue && !perms.canDirectUnban) {
          return json(403, { ok: false, error: 'Снятие бана напрямую без апелляции доступно только администратору.' });
        }

        const nowIso = new Date().toISOString();
        const prefix = perms.canManageRoles ? 'ADMIN' : 'MOD';
        if (cmd === '/reopen') {
          const wasBanned = caseObj.status === 'BANNED';
          const wasTier3 = caseObj.status === 'TIER3';
          const reopenStatus = wasBanned ? 'APPEALED' : 'PENDING';
          const gov = getConfig().governance || {};
          const winMs = Number(wasBanned ? (gov.appealVotingWindowHours ?? 48) : (gov.banVotingWindowHours ?? 24)) * 3600_000;
          const issNum = Number(caseObj.latestIssueNumber || nextIssueNumber());
          if (wasTier3) {
            caseObj.nextRevoteAt = null;
            caseObj.tier3ExpiresAt = null;
            caseObj.revoteRound = (Number(caseObj.revoteRound) || 0) + 1;
          }
          caseObj.status = reopenStatus;
          caseObj.latestIssueNumber = issNum;
          caseObj.activeIssue = {
            number: issNum,
            type: wasBanned ? 'appeal' : 'report',
            url: `${PUBLIC_BASE_URL}/#/case/${tgId}`,
            author: caseObj.author || actorName,
            createdAt: nowIso,
            roundStartedAt: nowIso,
            expiresAt: new Date(Date.now() + winMs).toISOString(),
            pausedForRevote: false,
            revoteRound: caseObj.revoteRound || 0,
          };
          caseObj.updatedAt = nowIso;
          caseObj.timeline.push({ eventKey: `reopen-${Date.now()}`, type: `${prefix}_REOPENED`, at: nowIso, actor: actorName, issueNumber: issNum, note: note || 'Обращение переоткрыто для повторного рассмотрения' });
          upsertCase(caseObj);
          rebuildAllFeedsFiles();
          broadcastSse({ type: 'case_updated', telegramId: tgId, status: reopenStatus });
          return json(200, { ok: true, status: reopenStatus, activeIssue: caseObj.activeIssue, updatedAt: nowIso });
        }

        const isTier3Cmd = cmd === '/tier3' || cmd === '/ban3';
        const wasAppeal = caseObj.status === 'APPEALED' || caseObj.activeIssue?.type === 'appeal';
        const appealBackStatus = caseObj.appealFromStatus === 'TIER3' ? 'TIER3' : 'BANNED';
        const nextStatus = isTier3Cmd
          ? 'TIER3'
          : ((cmd === '/unban' || (cmd === '/approve' && wasAppeal))
            ? 'UNBANNED'
            : ((cmd === '/ban' || (cmd === '/approve' && !wasAppeal))
              ? 'BANNED'
              : ((cmd === '/deny' && wasAppeal) ? appealBackStatus : 'REJECTED')));
        const evType = isTier3Cmd
          ? `${prefix}_TIER3`
          : (nextStatus === 'UNBANNED'
            ? `${prefix}_UNBANNED`
            : (cmd === '/deny' && wasAppeal ? `${prefix}_APPEAL_DENIED` : (nextStatus === 'BANNED' ? `${prefix}_BANNED` : `${prefix}_REJECTED`)));

        const caseObj_unbanType = body?.unbanType === 'acquitted' ? 'acquitted' : (body?.unbanType === 'pardoned' ? 'pardoned' : (wasAppeal ? 'acquitted' : 'pardoned'));
        const govCfg = getConfig().governance || {};
        const durDays = Math.max(0, Math.min(3650, Number(body?.durationDays ?? 0)));
        const t3DefaultDays = Math.max(0, Math.min(3650, Number(govCfg.tier3TtlDays ?? 90)));
        const t3Days = body?.durationDays !== undefined ? durDays : t3DefaultDays;
        caseObj.status = nextStatus;
        caseObj.activeIssue = null;
        if (nextStatus === 'BANNED' && cmd !== '/deny') {
          caseObj.banCount = (Number(caseObj.banCount) || 0) + 1;
          caseObj.hadPastBan = true;
          caseObj.isRecidivist = caseObj.banCount >= 2;
          caseObj.unbanReasonType = null;
          caseObj.nextRevoteAt = null;
          caseObj.tier3ExpiresAt = null;
          caseObj.tier3Reason = null;
          caseObj.appealFromStatus = null;
          caseObj.expiresAt = (caseObj.isRecidivist && govCfg.autoPermanentOnRecidivism !== false)
            ? null
            : (durDays > 0 ? new Date(Date.now() + durDays * 86400_000).toISOString() : null);
        } else if (nextStatus === 'TIER3') {
          caseObj.tier3Reason = cmd === '/deny' ? (caseObj.tier3Reason || 'manual') : 'manual';
          caseObj.nextRevoteAt = null;
          caseObj.expiresAt = null;
          caseObj.appealFromStatus = null;
          caseObj.tier3ExpiresAt = t3Days > 0 ? new Date(Date.now() + t3Days * 86400_000).toISOString() : null;
        } else if (nextStatus === 'UNBANNED') {
          caseObj.unbanReasonType = caseObj_unbanType;
          caseObj.expiresAt = null;
          caseObj.nextRevoteAt = null;
          caseObj.tier3ExpiresAt = null;
          caseObj.appealFromStatus = null;
        } else {
          caseObj.nextRevoteAt = null;
          caseObj.tier3ExpiresAt = null;
          caseObj.appealFromStatus = null;
        }
        caseObj.updatedAt = nowIso;
        const verdictEv = { eventKey: `staff-${Date.now()}`, type: evType, at: nowIso, actor: actorName, note: note || (nextStatus === 'TIER3' ? 'Перенесён в Tier 3 (мало пруфов · только Max)' : 'Решение вынесено через панель управления'), unbanReasonType: caseObj.unbanReasonType || null, expiresAt: caseObj.expiresAt || null, tier3ExpiresAt: caseObj.tier3ExpiresAt || null };
        caseObj.lastVerdict = { ...verdictEv };
        caseObj.timeline.push(verdictEv);
        upsertCase(caseObj);
        rebuildAllFeedsFiles();
        forumVpsHandler.recordAuditLog({ actor: actorName, action: nextStatus === 'UNBANNED' ? (caseObj_unbanType === 'acquitted' ? 'case_acquit' : 'case_pardon') : (nextStatus === 'TIER3' ? 'case_tier3' : 'case_decision'), target: tgId, summary: `${evType} · ID ${tgId}${(caseObj.expiresAt || caseObj.tier3ExpiresAt) ? ` до ${String(caseObj.expiresAt || caseObj.tier3ExpiresAt).slice(0, 10)}` : ''}${note ? ` — ${note}` : ''}` });
        dispatchWebhooks(getConfig(), nextStatus === 'BANNED' ? 'banDecided' : 'unbanDecided', { telegramId: tgId, status: nextStatus, unbanReasonType: caseObj.unbanReasonType || null, expiresAt: caseObj.expiresAt || null, tier3ExpiresAt: caseObj.tier3ExpiresAt || null, isRecidivist: Boolean(caseObj.isRecidivist), actor: actorName }).catch(() => {});
        broadcastSse({ type: 'case_updated', telegramId: tgId, status: nextStatus, lastVerdict: verdictEv, unbanReasonType: caseObj.unbanReasonType, expiresAt: caseObj.expiresAt, tier3ExpiresAt: caseObj.tier3ExpiresAt, banCount: caseObj.banCount, isRecidivist: caseObj.isRecidivist });

        if (nextStatus === 'BANNED' || nextStatus === 'UNBANNED') {
          const allCaseIds = normalizeTelegramIds([tgId, ...(Array.isArray(caseObj.telegramIds) ? caseObj.telegramIds : [])]);
          const idDisplay = allCaseIds.length > 5
            ? `${escapeHtml(allCaseIds[0])} +${allCaseIds.length - 1} ID`
            : (allCaseIds.length > 1 ? `${allCaseIds.map(escapeHtml).join(', ')} (Аккаунтов: ${allCaseIds.length})` : escapeHtml(allCaseIds[0] || tgId));
          const allUsers = normalizeUsernames(caseObj.usernames || []);
          const userPart = allUsers.length
            ? ` (${allUsers.slice(0, 5).map((u) => `@${escapeHtml(u)}`).join(', ')}${allUsers.length > 5 ? ` +${allUsers.length - 5}` : ''})`
            : '';
          notifyTelegramEvent(nextStatus === 'BANNED' ? 'banDecided' : 'unbanDecided', {
            telegramId: tgId, telegramIds: allCaseIds, usernames: allUsers, category: caseObj.category,
            url: `${PUBLIC_BASE_URL}/?v=${APP_VERSION}#/case/${tgId}`,
            text: `<b>${nextStatus === 'BANNED' ? '🔴 Вынесен бан (в ЧС)' : '✅ Бан снят (Разбанен)'}</b>\n<blockquote><b>Telegram ID:</b> <code>${idDisplay}</code>${userPart}\n<b>Решение:</b> @${escapeHtml(actorName)}</blockquote>${note ? `\n<blockquote><i>«${escapeHtml(note)}»</i></blockquote>` : ''}`,
          });
        }
        return json(200, {
          ok: true,
          status: nextStatus,
          lastVerdict: verdictEv,
          unbanReasonType: caseObj.unbanReasonType || null,
          expiresAt: caseObj.expiresAt || null,
          banCount: Number(caseObj.banCount || 0),
          isRecidivist: Boolean(caseObj.isRecidivist),
          updatedAt: nowIso,
        });
      }


      // 5b. Main Admin Complete Case Erasure (deletes DB rows + comments + reactions + evidence folder!)
      if ((p === '/api/vps/admin/delete-case' || p === '/api/admin/delete-case') && req.method === 'POST') {
        if (!perms.canManageRoles) return json(403, { ok: false, error: 'Полное удаление обращений доступно только главному администратору.' });
        const body = await readJsonBody(req, 32 * 1024);
        const tgId = String(body?.telegramId || '').replace(/\D/g, '');
        const caseObj = getCaseById(tgId);
        if (!caseObj) return json(404, { ok: false, error: 'Обращение не найдено' });

        const primaryId = String(caseObj.telegramId);
        const issNum = Number(caseObj.activeIssue?.number || caseObj.latestIssueNumber || 0);
        db.prepare('DELETE FROM cases WHERE telegram_id = ?').run(primaryId);
        db.prepare('DELETE FROM comments WHERE telegram_id = ?').run(primaryId);
        if (issNum > 0) {
          db.prepare('DELETE FROM comments WHERE issue_number = ?').run(issNum);
          db.prepare('DELETE FROM reactions WHERE issue_number = ?').run(issNum);
        }
        if (caseObj.evidenceFolder && caseObj.evidenceFolder.startsWith('evidence/') && !caseObj.evidenceFolder.includes('..')) {
          const absDir = path.join(STORAGE_DIR, caseObj.evidenceFolder);
          if (fs.existsSync(absDir)) fs.rmSync(absDir, { recursive: true, force: true });
        }
        rebuildAllFeedsFiles();
        broadcastSse({ type: 'case_deleted', telegramId: primaryId });
        return json(200, { ok: true, deletedId: primaryId });
      }


      // 5c. Main Admin Atomic Mass Unban (external & local cases in one fast call!)
      if ((p === '/api/vps/admin/bulk-unban' || p === '/api/admin/bulk-unban') && req.method === 'POST') {
        if (!perms.canBulkUnban) return json(403, { ok: false, error: 'Недостаточно прав для массового разбана.' });
        const body = await readJsonBody(req, 2 * 1024 * 1024);
        const items = Array.isArray(body?.items) ? body.items : (Array.isArray(body?.telegramIds) ? body.telegramIds.map((id) => ({ telegramId: id })) : []);
        const reason = String(body?.reason || '').trim() || 'Массовый разбан администратором';
        const defaultScope = (body?.scope === 'verified_only' || body?.unbanType === 'verified_only') ? 'verified_only' : 'all';
        const defaultUnbanType = body?.unbanType === 'acquitted' ? 'acquitted' : (defaultScope === 'verified_only' ? 'verified_only' : 'pardoned');
        const nowBulk = new Date().toISOString();
        const unbansStore = kvGet('unbans', { version: 2, updatedAt: null, entries: {} });
        unbansStore.version = 2;
        unbansStore.entries = unbansStore.entries && typeof unbansStore.entries === 'object' ? unbansStore.entries : {};

        let count = 0;
        for (const it of items) {
          const cid = String(typeof it === 'object' ? it?.telegramId : it).replace(/\D/g, '');
          if (!/^\d{5,15}$/.test(cid)) continue;
          const itemScope = (typeof it === 'object' && (it?.scope === 'all' || it?.scope === 'verified_only')) ? it.scope : defaultScope;
          unbansStore.entries[cid] = {
            telegramId: cid,
            at: nowBulk,
            actor: actorName,
            reason,
            scope: itemScope,
            unbanType: itemScope === 'verified_only' ? 'verified_only' : defaultUnbanType,
            originalReason: String(it?.originalReason || '').slice(0, 260),
            sources: Array.isArray(it?.sources) ? it.sources.slice(0, 8) : [],
          };
          if (itemScope === 'all') {
            const localCase = getCaseById(cid);
            if (localCase && (localCase.status === 'BANNED' || localCase.status === 'APPEALED')) {
              localCase.status = 'UNBANNED';
              localCase.hadPastBan = true;
              localCase.unbanReasonType = defaultUnbanType === 'acquitted' ? 'acquitted' : 'pardoned';
              localCase.expiresAt = null;
              localCase.activeIssue = null;
              localCase.updatedAt = nowBulk;
              localCase.timeline.push({ eventKey: `bulk-unban-${Date.now()}-${cid}`, type: 'ADMIN_UNBANNED', at: nowBulk, actor: actorName, note: reason });
              upsertCase(localCase);
            }
          }
          count += 1;
        }
        unbansStore.updatedAt = nowBulk;
        kvSet('unbans', unbansStore);
        rebuildAllFeedsFiles();
        forumVpsHandler.recordAuditLog({ actor: actorName, action: 'bulk_unban', target: `${count} ID`, summary: `Массовый разбан (${defaultUnbanType}): ${count} ID — ${reason}` });
        dispatchWebhooks(getConfig(), 'unbanDecided', { bulk: true, count, scope: defaultScope, unbanType: defaultUnbanType }).catch(() => {});
        broadcastSse({ type: 'feed_updated', bulkUnbannedCount: count });
        return json(200, { ok: true, count, unbans: unbansStore });
      }


      // 5d. Edit Verdict Comment (`canEditVerdictComment`)
      if ((p === '/api/vps/staff/edit-verdict-comment' || p === '/api/staff/edit-verdict-comment') && req.method === 'POST') {
        if (!perms.canEditVerdictComment) return json(403, { ok: false, error: 'Нет прав на редактирование комментария к решению.' });
        const body = await readJsonBody(req, 32 * 1024);
        const tgId = String(body?.telegramId || '').replace(/\D/g, '');
        const newNote = String(body?.note || '').trim();
        const nowEdit = new Date().toISOString();
        const caseObj = getCaseById(tgId);
        if (caseObj) {
          const tl = Array.isArray(caseObj.timeline) ? caseObj.timeline : [];
          let updatedEv = null;
          for (let i = tl.length - 1; i >= 0; i -= 1) {
            if (tl[i] && /^((ADMIN|MOD|AUTO)_(BANNED|REJECTED|UNBANNED|APPEAL_DENIED))$/.test(tl[i].type || '')) {
              tl[i].note = newNote;
              tl[i].editedBy = actorName;
              tl[i].editedAt = nowEdit;
              updatedEv = tl[i];
              break;
            }
          }
          if (!updatedEv) {
            updatedEv = {
              eventKey: `verdict-note-${Date.now()}`,
              type: caseObj.status === 'BANNED' ? 'ADMIN_BANNED' : (caseObj.status === 'UNBANNED' ? 'ADMIN_UNBANNED' : 'ADMIN_REJECTED'),
              at: nowEdit, actor: actorName, note: newNote, editedBy: actorName, editedAt: nowEdit,
            };
            tl.push(updatedEv);
          }
          caseObj.timeline = tl;
          caseObj.lastVerdict = { ...updatedEv };
          caseObj.updatedAt = nowEdit;
          upsertCase(caseObj);
        }
        const unbansStore = kvGet('unbans', { version: 1, updatedAt: null, entries: {} });
        if (unbansStore?.entries?.[tgId]) {
          unbansStore.entries[tgId].reason = newNote;
          unbansStore.updatedAt = nowEdit;
          kvSet('unbans', unbansStore);
        }
        rebuildAllFeedsFiles();
        broadcastSse({ type: 'case_updated', telegramId: tgId, lastVerdict: caseObj?.lastVerdict || null });
        return json(200, { ok: true, updatedAt: nowEdit, lastVerdict: caseObj?.lastVerdict || null, caseObj });
      }

      // 5e. Manage Case Reporters (including external TG @username / numeric ID not on forum!)
      if ((p === '/api/vps/staff/reporters' || p === '/api/staff/reporters') && req.method === 'POST') {
        if (!perms.canDecideBans && !perms.canManageRoles) {
          return json(403, { ok: false, error: 'Недостаточно прав для редактирования заявителей.' });
        }
        const body = await readJsonBody(req, 32 * 1024);
        const tgId = String(body?.telegramId || '').replace(/\D/g, '');
        const action = body?.action === 'remove' ? 'remove' : 'add';
        const rawList = Array.isArray(body?.reporters) ? body.reporters : [];
        const cleanTokens = Array.from(new Set(rawList.map((r) => {
          const s = String(r || '').trim();
          const mId = s.match(/^tg:(\d{5,15})$/i);
          if (mId) return `tg:${mId[1]}`;
          const mU = s.match(/^tg:@?([A-Za-z0-9_]{2,64})$/i);
          if (mU) return `tg:@${mU[1]}`;
          const mGh = s.replace(/^@+/, '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
          return mGh || '';
        }).filter(Boolean)));
        if (!/^\d{5,15}$/.test(tgId) || !cleanTokens.length) {
          return json(400, { ok: false, error: 'Некорректные данные заявителя' });
        }
        const caseObj = getCaseById(tgId);
        if (!caseObj) return json(404, { ok: false, error: 'Кейс не найден' });
        const nowRep = new Date().toISOString();
        const curReps = Array.isArray(caseObj.reporters) ? caseObj.reporters.slice() : [];
        const tl = Array.isArray(caseObj.timeline) ? caseObj.timeline : [];
        let nextReps = curReps.slice();
        if (action === 'add') {
          for (const t of cleanTokens) {
            if (!nextReps.some((r) => String(r).toLowerCase() === t.toLowerCase())) {
              nextReps.push(t);
              tl.push({ eventKey: `rep-add-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, type: 'REPORTER_ADDED', at: nowRep, actor: actorName, targetReporter: t, note: `Указан заявитель: ${t}` });
            }
          }
        } else {
          const rmLow = new Set(cleanTokens.map((x) => x.toLowerCase()));
          nextReps = nextReps.filter((r) => !rmLow.has(String(r).toLowerCase()));
          for (const t of cleanTokens) {
            tl.push({ eventKey: `rep-rm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, type: 'REPORTER_REMOVED', at: nowRep, actor: actorName, targetReporter: t, note: `Убран заявитель: ${t}` });
          }
        }
        caseObj.reporters = nextReps;
        caseObj.timeline = tl;
        caseObj.updatedAt = nowRep;
        upsertCase(caseObj);
        rebuildAllFeedsFiles();
        broadcastSse({ type: 'case_updated', telegramId: tgId, reporters: nextReps });
        return json(200, { ok: true, reporters: nextReps, updatedAt: nowRep });
      }

      // 6. Pending Role & Source Applications (Strictly Permission-Gated!)
      if (p === '/api/vps/requests' && req.method === 'GET') {
        const kind = url.searchParams.get('kind') || '';
        const mineOnly = url.searchParams.get('mine') === '1';
        const allAccessible = url.searchParams.get('all_accessible') === '1';
        if (allAccessible) {
          const allRows = db.prepare('SELECT * FROM requests ORDER BY id DESC LIMIT 60').all();
          const filtered = allRows.filter((r) => {
            const isMine = String(r.applicant || '').toLowerCase() === actorName.toLowerCase();
            const canApp = r.kind === 'role-request' ? perms.canApproveRoleRequests : perms.canApproveSourceRequests;
            return isMine || canApp;
          });
          return json(200, filtered.map((r) => ({
            number: r.issue_number,
            kind: r.kind,
            state: r.status,
            title: r.title,
            body: r.body,
            payload: JSON.parse(r.payload_json || '{}'),
            html_url: `${PUBLIC_BASE_URL}/${r.kind === 'role-request' ? '#/rules' : '#/bedolaga'}`,
            created_at: r.created_at,
            user: { login: r.applicant },
          })));
        }
        const isApprover = kind === 'role-request' ? perms.canApproveRoleRequests : perms.canApproveSourceRequests;
        if (!mineOnly && !isApprover) return json(403, { ok: false, error: 'Нет прав на просмотр чужих заявок' });
        const reqState = String(url.searchParams.get('state') || 'open').toLowerCase();
        const rows = mineOnly
          ? db.prepare('SELECT * FROM requests WHERE kind = ? AND LOWER(applicant) = LOWER(?) ORDER BY id DESC LIMIT 40').all(kind, actorName)
          : (reqState === 'all'
            ? db.prepare('SELECT * FROM requests WHERE kind = ? ORDER BY id DESC LIMIT 100').all(kind)
            : db.prepare('SELECT * FROM requests WHERE kind = ? AND status = ? ORDER BY id DESC').all(kind, reqState === 'closed' ? 'closed' : 'open'));
        const out = [];
        for (const r of rows) {
          const payload = JSON.parse(r.payload_json || '{}');
          if (payload.deleted) continue;
          const labels = [{ name: kind }];
          if (payload.reviewStage === 'needs_revision') labels.push({ name: 'status:needs-revision' });
          if (payload.reviewStage === 'clarification') labels.push({ name: 'status:clarification' });
          if (payload.reviewStage === 'approve') labels.push({ name: 'status:approved' });
          if (payload.reviewStage === 'reject') labels.push({ name: 'status:rejected' });
          if (payload.reviewStage === 'resubmitted') labels.push({ name: 'status:resubmitted' });
          if (payload.archived) labels.push({ name: 'status:archived' });
          out.push({
            number: r.issue_number,
            state: r.status,
            title: r.title,
            body: r.body,
            labels,
            payload,
            html_url: `${PUBLIC_BASE_URL}/${kind === 'role-request' ? '#/rules' : '#/bedolaga'}`,
            created_at: r.created_at,
            closed_at: r.closed_at || null,
            user: { login: r.applicant },
          });
        }
        return json(200, out);
      }

      if (p === '/api/vps/requests/chat' && req.method === 'POST') {
        const body = await readJsonBody(req, 64 * 1024);
        const issNum = Number(body?.issueNumber || 0);
        const action = String(body?.action || 'message');
        const message = String(body?.message || '').trim();
        const reqRow = db.prepare('SELECT * FROM requests WHERE issue_number = ?').get(issNum);
        if (!reqRow) return json(404, { ok: false, error: 'Заявка не найдена' });
        const isApprover = reqRow.kind === 'role-request' ? perms.canApproveRoleRequests : perms.canApproveSourceRequests;
        const isApplicant = String(reqRow.applicant || '').toLowerCase() === actorName.toLowerCase();
        if (!isApprover && !isApplicant) return json(403, { ok: false, error: 'Доступ к чату этой заявки запрещён' });

        const nowChat = new Date().toISOString();
        const payload = JSON.parse(reqRow.payload_json || '{}');
        payload.chat = Array.isArray(payload.chat) ? payload.chat : [];
        // Deduplicate rapid double-clicks within 15 seconds
        const lastMsg = payload.chat[payload.chat.length - 1];
        if (lastMsg && lastMsg.action === action && String(lastMsg.message || '').trim() === message && String(lastMsg.actor || '').toLowerCase() === actorName.toLowerCase() && (Date.now() - (Date.parse(lastMsg.at || '') || 0)) < 15000) {
          return json(200, { ok: true, payload, deduplicated: true });
        }
        if (action === 'needs_revision' || action === 'clarification') payload.reviewStage = action;
        else if (action === 'approve' || action === 'reject') payload.reviewStage = action;
        else if (action === 'resubmit') {
          payload.reviewStage = 'resubmitted';
          payload.archived = false;
          if (body?.previousRejectReason) payload.previousRejectReason = String(body.previousRejectReason).trim();
          db.prepare('UPDATE requests SET status = ?, closed_at = NULL, closed_by = NULL WHERE issue_number = ?').run('open', issNum);
        }
        if (isApplicant) {
          if (body?.updatedUrl) payload.url = String(body.updatedUrl).trim();
          if (body?.updatedName) payload.name = String(body.updatedName).trim().slice(0, 140);
          if (body?.updatedRepoUrl) payload.repoUrl = String(body.updatedRepoUrl).trim();
          if (body?.updatedContact) payload.contact = String(body.updatedContact).trim().slice(0, 120);
          if (body?.updatedDesc) payload.desc = String(body.updatedDesc).trim().slice(0, 1200);
        }
        payload.chat.push({ id: `c_${Date.now()}`, actor: actorName, role: isApprover && !isApplicant ? 'reviewer' : (isApprover && action !== 'message' && action !== 'resubmit' ? 'reviewer' : 'applicant'), action, message, at: nowChat });
        db.prepare('UPDATE requests SET payload_json = ? WHERE issue_number = ?').run(JSON.stringify(payload), issNum);

        const notifStore = kvGet('notifications', { subscribers: {} });
        const links = kvGet('links', { byGithub: {} });
        const targetRoute = reqRow.kind === 'role-request' ? '#/rules' : '#/bedolaga';
        const txt = `<b>💬 Сообщение по заявке #${issNum}</b>\n<blockquote><b>Заявка:</b> ${escapeHtml(reqRow.title)}\n<b>От:</b> @${escapeHtml(actorName)}</blockquote>${message ? `\n<blockquote><i>«${escapeHtml(message.slice(0, 300))}»</i></blockquote>` : ''}`;
        if (isApplicant && (!isApprover || action === 'message')) {
          notifyTelegramEvent('incomingRequest', { requestKind: reqRow.kind, url: `${PUBLIC_BASE_URL}/?v=${APP_VERSION}#/roles`, buttonText: 'Ответить в чате ↗', text: txt });
        } else {
          const appKey = Object.keys(notifStore.subscribers || {}).find((k) => k.toLowerCase() === String(reqRow.applicant).toLowerCase());
          const directTgMatch = String(reqRow.applicant || '').match(/^(?:@?tg:)?(-?\d{5,20})$/i);
          const payloadTgMatch = String(payload?.applicantTelegramId || payload?.telegram || '').match(/^(?:@?tg:)?(-?\d{5,20})$/i);
          const appChatId = (appKey && notifStore.subscribers[appKey]?.chatId)
            || links.byGithub?.[reqRow.applicant]?.telegramId
            || (payloadTgMatch ? payloadTgMatch[1] : '')
            || (directTgMatch ? directTgMatch[1] : '')
            || '';
          if (/^-?\d{5,20}$/.test(String(appChatId))) {
            tgBotApi('sendMessage', {
              chat_id: String(appChatId), parse_mode: 'HTML', text: txt,
              reply_markup: { inline_keyboard: [[{ text: 'Открыть чат по заявке ↗', url: `${PUBLIC_BASE_URL}/?v=${APP_VERSION}${targetRoute}` }]] },
            }).catch(() => {});
          }
        }
        broadcastSse({ type: 'requests_updated', kind: reqRow.kind, issueNumber: issNum });
        return json(200, { ok: true, payload });
      }

      if ((p === '/api/vps/requests/close' || p === '/api/vps/requests/manage') && req.method === 'POST') {
        const body = await readJsonBody(req, 32 * 1024);
        const issNum = Number(body?.issueNumber || 0);
        const reqRow = db.prepare('SELECT * FROM requests WHERE issue_number = ?').get(issNum);
        if (!reqRow) return json(404, { ok: false, error: 'Заявка не найдена' });
        const isApplicantResubmit = String(reqRow.applicant || '').toLowerCase() === actorName.toLowerCase()
          && body?.state === 'open'
          && Array.isArray(body?.addLabels)
          && body.addLabels.includes('status:resubmitted');
        if (!isApplicantResubmit) {
          if (reqRow.kind === 'role-request' && !perms.canApproveRoleRequests) return json(403, { ok: false, error: 'Нет прав' });
          if (reqRow.kind === 'source-request' && !perms.canApproveSourceRequests) return json(403, { ok: false, error: 'Нет прав' });
        }

        const payload = JSON.parse(reqRow.payload_json || '{}');
        const addLabels = Array.isArray(body?.addLabels) ? body.addLabels.map((l) => String(l).toLowerCase()) : [];
        const removeLabels = Array.isArray(body?.removeLabels) ? body.removeLabels.map((l) => String(l).toLowerCase()) : [];

        if (addLabels.includes('status:needs-revision')) payload.reviewStage = 'needs_revision';
        if (addLabels.includes('status:clarification')) payload.reviewStage = 'clarification';
        if (addLabels.includes('status:approved')) payload.reviewStage = 'approve';
        if (addLabels.includes('status:rejected')) payload.reviewStage = 'reject';
        if (addLabels.includes('status:resubmitted')) payload.reviewStage = 'resubmitted';
        if (body?.previousRejectReason) payload.previousRejectReason = String(body.previousRejectReason).trim();
        if (addLabels.includes('status:archived')) payload.archived = true;
        if (addLabels.includes('status:deleted')) payload.deleted = true;
        if (removeLabels.includes('status:archived')) payload.archived = false;
        if (removeLabels.includes('status:needs-revision') && payload.reviewStage === 'needs_revision') delete payload.reviewStage;
        if (removeLabels.includes('status:clarification') && payload.reviewStage === 'clarification') delete payload.reviewStage;

        const nextStatus = p === '/api/vps/requests/close'
          ? 'closed'
          : (body?.state === 'open' || body?.state === 'closed' ? body.state : reqRow.status);
        const closedAt = nextStatus === 'closed' ? (reqRow.closed_at || new Date().toISOString()) : null;
        const closedBy = nextStatus === 'closed' ? (reqRow.closed_by || actorName) : null;

        db.prepare('UPDATE requests SET status = ?, payload_json = ?, closed_at = ?, closed_by = ? WHERE issue_number = ?')
          .run(nextStatus, JSON.stringify(payload), closedAt, closedBy, issNum);
        broadcastSse({ type: 'requests_updated', kind: reqRow.kind });
        return json(200, { ok: true, state: nextStatus });
      }

      // 7. Admin Roles & Config Saves
      if ((p === '/api/vps/admin/update-roles' || p === '/api/admin/update-roles') && req.method === 'POST') {
        const body = await readJsonBody(req, 128 * 1024);
        const curRoles = getRoles();
        const op = String(body?.op || '');
        let next = { ...curRoles };
        if (op === 'replace_full') {
          if (!perms.canManageRoles) return json(403, { ok: false, error: 'Нет прав на конструктор ролей' });
          next = { ...body.rolesPayload, owner: curRoles.owner || 'DonMatteoVPN' };
        } else if (op === 'assign' || op === 'unassign') {
          const target = String(body?.targetLogin || '').replace(/^@+/, '').trim();
          const roleId = String(body?.roleId || '').toLowerCase();
          if (!target || target.toLowerCase() === String(curRoles.owner || 'DonMatteoVPN').toLowerCase()) return json(400, { ok: false, error: 'Недопустимый логин' });
          const byReq = Boolean(body?.fromRoleRequest && perms.canApproveRoleRequests && roleId !== 'admin');
          if (op === 'assign' && !perms.canManageRoles && !perms.assignableRoles.includes(roleId) && !byReq) return json(403, { ok: false, error: 'Нет прав выдавать эту роль' });
          next.assignments = { ...(curRoles.assignments || {}) };
          for (const k of Object.keys(next.assignments)) { if (k.toLowerCase() === target.toLowerCase()) delete next.assignments[k]; }
          if (op === 'assign') next.assignments[target] = roleId;
        }
        kvSet('roles', next);
        forumVpsHandler.recordAuditLog({ actor: actorName, action: 'update_roles', target: body?.targetLogin || 'roles', summary: `Обновление ролей (${op || 'full'})` });
        scheduleGitHubMirrorSync();
        broadcastSse({ type: 'config_updated' });
        return json(200, { ok: true, roles: next });
      }

      if ((p === '/api/vps/admin/update-config' || p === '/api/admin/update-config') && req.method === 'POST') {
        const body = await readJsonBody(req, 128 * 1024);
        const cur = getConfig();
        const next = { ...cur };
        if (body.categories !== undefined) {
          if (!perms.canManageCategories) return json(403, { ok: false, error: 'Нет прав на категории' });
          next.categories = body.categories;
        }
        if (body.externalSources !== undefined) {
          if (!perms.canManageSources && !(body?.fromSourceRequest && perms.canApproveSourceRequests)) return json(403, { ok: false, error: 'Нет прав на внешние списки' });
          next.externalSources = body.externalSources;
        }
        const SETTINGS_KEYS = ['governance', 'notificationBotUrl', 'mandatoryNotifications', 'githubClientId', 'oauthWorkerUrl', 'telegramAuthUrl', 'telegramBotUsername', 'telegramMiniAppEnabled', 'serviceName', 'shortName', 'pagesUrl', 'systemWhitelist', 'externalPolicy', 'webhooks', 'botLookupEnabled'];
        if (SETTINGS_KEYS.some((k) => body[k] !== undefined)) {
          if (!perms.canManageSettings) return json(403, { ok: false, error: 'Нет прав на настройки' });
          for (const k of SETTINGS_KEYS) {
            if (body[k] !== undefined) {
              if (k === 'governance') next[k] = { ...(cur.governance || {}), ...body.governance };
              else if (k === 'externalPolicy') next[k] = { ...(cur.externalPolicy || {}), ...body.externalPolicy };
              else next[k] = body[k];
            }
          }
        }
        if (body.forumConfig !== undefined) {
          if (!perms.canManageForumCategories && !perms.canManageSettings && !perms.canManageRoles) {
            return json(403, { ok: false, error: 'Нет прав на настройки форума' });
          }
          next.forumConfig = { ...(cur.forumConfig || {}), ...body.forumConfig };
        }
        kvSet('config', next);
        forumVpsHandler.recordAuditLog({ actor: actorName, action: 'update_config', target: Object.keys(body || {}).join(','), summary: `Обновлены настройки: ${Object.keys(body || {}).join(', ')}` });
        if (body.externalSources !== undefined) syncExternalSourcesNow().catch(() => {});
        else rebuildAllFeedsFiles();
        broadcastSse({ type: 'config_updated' });
        return json(200, { ok: true, config: getConfig() });
      }

      if ((p === '/api/admin/webhooks/test' || p === '/api/vps/admin/webhooks/test') && req.method === 'POST') {
        if (!perms.canManageSettings && !perms.canManageRoles) return json(403, { ok: false, error: 'Нет прав на проверку webhook' });
        const body = await readJsonBody(req, 16 * 1024);
        const targetUrl = String(body?.url || '').trim();
        if (!/^https?:\/\//i.test(targetUrl)) return json(400, { ok: false, error: 'Некорректный URL webhook' });
        const payload = JSON.stringify({ event: 'webhook.test', at: new Date().toISOString(), data: { message: 'DonMatteo VPN Blacklist test event' } });
        const headers = { 'Content-Type': 'application/json', 'X-DM-Event': 'webhook.test' };
        if (body?.secret) headers['X-DM-Signature-256'] = `sha256=${crypto.createHmac('sha256', String(body.secret)).update(payload).digest('hex')}`;
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 5000);
          const wr = await fetch(targetUrl, { method: 'POST', headers, body: payload, signal: ctrl.signal });
          clearTimeout(t);
          return json(200, { ok: wr.ok, status: wr.status });
        } catch (err) {
          return json(200, { ok: false, status: 0, error: err.message });
        }
      }

      if ((p === '/api/vps/sync-sources' || p === '/api/admin/sync-sources') && req.method === 'POST') {
        if (!perms.canManageSources && !perms.canApproveSourceRequests && !perms.canManageRoles) return json(403, { ok: false, error: 'Синхронизация доступна только управляющим базами, проверяющим заявки и главному администратору' });
        const body = await readJsonBody(req, 16 * 1024).catch(() => ({}));
        const bypassQuarantine = Boolean(body?.bypassQuarantine);
        const result = await syncExternalSourcesNow(body?.sourceId || '', { bypassQuarantine });
        if (bypassQuarantine) forumVpsHandler.recordAuditLog({ actor: actorName, action: 'source_quarantine_approve', target: body?.sourceId || 'all', summary: `Одобрено обновление базы из карантина: ${body?.sourceId || 'all'}` });
        return json(200, { ok: true, totalUnique: result.totalUnique, sourceId: body?.sourceId || 'all', sources: result.sources });
      }

      // 8. Notifications Save / Get / Instant Test
      if ((p === '/api/vps/notifications/me' || p === '/notifications/me') && req.method === 'GET') {
        const store = kvGet('notifications', { subscribers: {} });
        return json(200, { ok: true, prefs: store.subscribers?.[actorName] || null });
      }

      if ((p === '/api/vps/notifications/save' || p === '/api/notifications/save') && req.method === 'POST') {
        const body = await readJsonBody(req, 64 * 1024);
        const chatId = String(body?.chatId || caller.id || '').trim();
        if (body?.enabled !== false && !/^-?\d{5,20}$/.test(chatId)) return json(400, { ok: false, error: 'Некорректный Chat ID' });
        const store = kvGet('notifications', { subscribers: {} });
        store.subscribers = store.subscribers || {};
        const entry = {
          login: actorName,
          enabled: body?.enabled !== false,
          chatId,
          events: {
            newReport: body?.events?.newReport !== false,
            newProof: body?.events?.newProof !== false,
            banDecided: body?.events?.banDecided !== false,
            newAppeal: body?.events?.newAppeal !== false,
            unbanDecided: body?.events?.unbanDecided !== false,
            externalSync: Boolean(body?.events?.externalSync),
            incomingRequest: body?.events?.incomingRequest !== false,
            forumReply: body?.events?.forumReply !== false,
            forumMention: body?.events?.forumMention !== false,
            forumSolution: body?.events?.forumSolution !== false,
            forumCategoryTopic: Boolean(body?.events?.forumCategoryTopic),
            forumModerationReport: body?.events?.forumModerationReport !== false,
            caseComment: body?.events?.caseComment !== false,
          },
          categories: Array.isArray(body?.categories) ? body.categories.map((c) => sanitizeSlug(c)) : [],
          watchedIds: Array.isArray(body?.watchedIds) ? body.watchedIds.map((x) => String(x).replace(/\D/g, '')).filter((x) => /^\d{5,15}$/.test(x)) : [],
          updatedAt: new Date().toISOString(),
        };
        store.subscribers[actorName] = entry;
        kvSet('notifications', store);
        return json(200, { ok: true, prefs: entry });
      }

      if ((p === '/api/vps/notifications/test' || p === '/api/notifications/test') && req.method === 'POST') {
        const body = await readJsonBody(req, 16 * 1024);
        const chatId = String(body?.chatId || caller.id || '').trim();
        if (!/^-?\d{5,20}$/.test(chatId)) return json(400, { ok: false, error: 'Некорректный Chat ID' });
        if (!BOT_TOKEN) return json(501, { ok: false, error: 'TELEGRAM_BOT_TOKEN не задан в .env на VPS' });
        const isPrivate = /^\d+$/.test(chatId);
        await tgBotApi('sendMessage', {
          chat_id: chatId,
          parse_mode: 'HTML',
          text: `✅ <b>Тестовое уведомление — DonMatteo VPN Blacklist (VPS)</b>\n<blockquote>👤 <b>Пользователь:</b> <code>@${escapeHtml(actorName)}</code>\n⚡ Сервер работает в режиме реального времени!</blockquote>`,
          reply_markup: { inline_keyboard: [isPrivate ? [{ text: 'Открыть в Mini App', web_app: { url: `${PUBLIC_BASE_URL}/?v=${APP_VERSION}#/feed` } }] : [{ text: 'Открыть портал ↗', url: `${PUBLIC_BASE_URL}/#/feed` }]] },
        });
        return json(200, { ok: true });
      }

      return json(404, { ok: false, error: 'Unknown API endpoint' });
    }

    // ------------------------------------------------------------------------
    // G) Static Portal Files (`site/` & `assets/`)
    // ------------------------------------------------------------------------
    if (p.startsWith('/assets/')) {
      const safe = path.normalize(p.slice(8)).replace(/^(\.\.[/\\])+/, '');
      return serveFile(res, path.join(ASSETS_DIR, safe), 'public, max-age=604800');
    }
    if (p === '/' || p === '/index.html') {
      return serveFile(res, path.join(SITE_DIR, 'index.html'), 'no-cache');
    }
    const safeStatic = path.normalize(p.slice(1)).replace(/^(\.\.[/\\])+/, '');
    const staticCandidate = path.join(SITE_DIR, safeStatic);
    if (fs.existsSync(staticCandidate) && !fs.statSync(staticCandidate).isDirectory()) {
      return serveFile(res, staticCandidate, 'public, max-age=3600');
    }
    return serveFile(res, path.join(SITE_DIR, 'index.html'), 'no-cache');
  } catch (err) {
    console.error('[VPS-ERR]', req.method, p, err.message);
    return json(500, { ok: false, error: err.message || 'Internal server error' });
  }
});

// ============================================================================
// 8. Boot Sequence, Periodic Judge & External Sync Timers
// ============================================================================
async function bootVps() {
  await importFromSeedAndGitHub(process.argv.includes('--import-only'));
  if (process.argv.includes('--import-only')) {
    console.log('[IMPORT] --import-only finished cleanly.');
    process.exit(0);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[DonMatteo VPN Blacklist VPS v${APP_VERSION}] Running on :${PORT} | Public: ${PUBLIC_BASE_URL} | Mirror->GH: ${SYNC_TO_GITHUB}`);
  });

  // Periodic Judge & Temp-Ban Expiry every 5 minutes
  setInterval(() => {
    const nowMs = Date.now();
    let changedExp = false;
    for (const c of getAllCases()) {
      if (c.status === 'BANNED' && c.expiresAt && (Date.parse(c.expiresAt) || Infinity) <= nowMs) {
        c.status = 'UNBANNED';
        c.hadPastBan = true;
        c.unbanReasonType = 'pardoned';
        const oldExp = c.expiresAt;
        c.expiresAt = null;
        c.timeline = Array.isArray(c.timeline) ? c.timeline : [];
        c.timeline.push({ eventKey: `temp-ban-exp-${oldExp}`, type: 'TEMP_BAN_EXPIRED', at: new Date(nowMs).toISOString(), actor: 'DonMatteo Blacklist Judge', note: 'Срок временного бана истёк — автоматическое снятие (помилован)' });
        c.updatedAt = new Date(nowMs).toISOString();
        upsertCase(c);
        changedExp = true;
        broadcastSse({ type: 'case_updated', telegramId: c.telegramId, status: 'UNBANNED', unbanReasonType: 'pardoned' });
        dispatchWebhooks(getConfig(), 'unbanDecided', { telegramId: c.telegramId, status: 'UNBANNED', unbanReasonType: 'pardoned', reason: 'TEMP_BAN_EXPIRED' }).catch(() => {});
      }
      if (c.status === 'TIER3' && c.tier3ExpiresAt && (Date.parse(c.tier3ExpiresAt) || Infinity) <= nowMs) {
        const oldT3Exp = c.tier3ExpiresAt;
        c.status = 'REJECTED';
        c.tier3ExpiresAt = null;
        c.nextRevoteAt = null;
        c.timeline = Array.isArray(c.timeline) ? c.timeline : [];
        c.timeline.push({ eventKey: `tier3-exp-${oldT3Exp}`, type: 'AUTO_TIER3_EXPIRED', at: new Date(nowMs).toISOString(), actor: 'DonMatteo Blacklist Judge', note: 'Истёк срок наблюдения в Tier 3 без новых доказательств — снят из Max и перенесён в архив' });
        c.updatedAt = new Date(nowMs).toISOString();
        upsertCase(c);
        changedExp = true;
        broadcastSse({ type: 'case_updated', telegramId: c.telegramId, status: 'REJECTED' });
      }
      if (c.activeIssue) evaluateCaseQuorum(c);
    }
    if (changedExp) rebuildAllFeedsFiles();
  }, 5 * 60_000).unref();

  // Periodic External Blacklist Sync every 4 hours
  setInterval(() => syncExternalSourcesNow().catch(() => {}), 4 * 3600_000).unref();

  if (BOT_TOKEN) {
    tgBotApi('setChatMenuButton', {
      menu_button: (AUTO_SET_MENU_BUTTON && /^https:\/\//i.test(PUBLIC_BASE_URL))
        ? { type: 'web_app', text: 'Blacklist', web_app: { url: `${PUBLIC_BASE_URL}/?v=${APP_VERSION}` } }
        : { type: 'default' },
    }).catch(() => {});
  }

  if (ENABLE_BOT_POLLING) {
    (async function pollBot() {
      let offset = 0;
      while (true) {
        try {
          const updates = await tgBotApi('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] });
          for (const upd of (Array.isArray(updates) ? updates : [])) {
            offset = upd.update_id + 1;
            const msg = upd.message;
            if (!msg?.chat) continue;
            await handleTelegramBotMessage(msg);
          }
        } catch { await new Promise((r) => setTimeout(r, 4000)); }
      }
    })();
  }
}

bootVps().catch((err) => {
  console.error('[BOOT-FATAL]', err);
  process.exit(1);
});
