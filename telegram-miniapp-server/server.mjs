#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Telegram OIDC & Mini App Auth Server v6.7.65
 *  Zero external npm dependencies! Pure Node.js 20/24 built-ins.
 *
 *  Implements official Telegram OpenID Connect (core.telegram.org/bots/telegram-login):
 *   - Authorization Code Flow + PKCE (S256) + state + nonce
 *   - Client ID & Client Secret (HTTP Basic Auth on https://oauth.telegram.org/token)
 *   - Live JWKS (https://oauth.telegram.org/.well-known/jwks.json) RS256/ES256 id_token verification
 *   - Telegram Mini App WebAppData HMAC-SHA256 verification
 *   - Cryptographically verified Bidirectional GitHub <-> Telegram Account Linking (data/links.json)
 *   - Unified Bidirectional Roles: Roles can be assigned to GitHub OR Telegram (tg:ID) and are shared across linked accounts!
 * ============================================================================
 */
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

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
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
// Dynamic base URL for any deployment or fork (no hardcoded project domain)
const STATIC_PUBLIC_BASE = String(
  process.env.PUBLIC_BASE_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '') ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '')
).trim().replace(/\/+$/, '');
const OIDC_CLIENT_ID = String(process.env.TELEGRAM_OIDC_CLIENT_ID || '').trim();
const OIDC_CLIENT_SECRET = String(process.env.TELEGRAM_OIDC_CLIENT_SECRET || '').trim();
const EXPLICIT_REDIRECT_URI = String(process.env.TELEGRAM_OIDC_REDIRECT_URI || '').trim();
const OIDC_ISSUER = 'https://oauth.telegram.org';
const OIDC_AUTH_URL = 'https://oauth.telegram.org/auth';
const OIDC_TOKEN_URL = 'https://oauth.telegram.org/token';
const OIDC_JWKS_URL = 'https://oauth.telegram.org/.well-known/jwks.json';

const BOT_TOKEN = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
const GITHUB_REPO_TOKEN = String(process.env.GITHUB_REPO_TOKEN || '').trim();
const GITHUB_REPO = String(process.env.GITHUB_REPO || 'DonMatteoVPN/DonMatteo-VPN-Blacklist').trim();
const PORTAL_URL = String(process.env.PORTAL_URL || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist').replace(/\/+$/, '');
const JWT_SECRET = String(process.env.JWT_SECRET || '').trim() || crypto.createHash('sha256').update(OIDC_CLIENT_SECRET || BOT_TOKEN || 'dev-secret').digest('hex');
const STATE_AES_KEY = crypto.createHash('sha256').update(`dm-oidc-state:${JWT_SECRET}`).digest();
const PRIVATE_REQ_KEY = crypto.createHash('sha256').update(`dm-private-requests-v1:${String(process.env.PRIVATE_DATA_KEY || JWT_SECRET).trim()}`).digest();
const PRIVATE_REQS_FILE = 'data/private-requests.enc.json';
const SESSION_TTL_SEC = Math.max(3600, Number(process.env.SESSION_TTL_HOURS || 168) * 3600);
const ENABLE_BOT_POLLING = !IS_SERVERLESS && String(process.env.ENABLE_BOT_POLLING || 'true').toLowerCase() === 'true';
const AUTO_SET_MENU_BUTTON = String(process.env.AUTO_SET_MENU_BUTTON || 'false').toLowerCase() === 'true';

let ALLOWED_CORS_ORIGIN = 'https://donmatteovpn.github.io';
try { ALLOWED_CORS_ORIGIN = new URL(PORTAL_URL).origin; } catch {}

function resolvePublicBaseUrl(req) {
  if (STATIC_PUBLIC_BASE) return STATIC_PUBLIC_BASE;
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || `127.0.0.1:${PORT}`).split(',')[0].trim();
  const proto = String(req?.headers?.['x-forwarded-proto'] || (host.startsWith('127.0.0.1') || host.startsWith('localhost') ? 'http' : 'https')).split(',')[0].trim();
  return `${proto}://${host}`.replace(/\/+$/, '');
}

function resolveRedirectUri(req) {
  return EXPLICIT_REDIRECT_URI || `${resolvePublicBaseUrl(req)}/auth/telegram/callback`;
}

// Stateless AES-256-GCM sealed OIDC state (100% compatible with Vercel Serverless & multi-instance hosting!)
function deriveCompactCodeVerifier(nonceStr, verifierSeedBuf) {
  return b64urlEncode(
    crypto.createHmac('sha256', STATE_AES_KEY).update('pkce:').update(String(nonceStr)).update(verifierSeedBuf).digest()
  );
}

// Single source of truth: creates ONE nonce, ONE PKCE code_verifier/code_challenge,
// and packs them into a compact HMAC-signed `state` (50 chars login, <=102 chars link)
// so Telegram OIDC `nonce` and PKCE `code_verifier` match 100% on callback!
function createCompactOidcBundle({ mode = 'login', linkGithubLogin = '', expiresMs = Date.now() + 10 * 60_000 } = {}) {
  const modeByte = mode === 'link' ? 1 : 0;
  const expSec = Math.floor(Number(expiresMs) / 1000);
  const nonceBuf = crypto.randomBytes(8);
  const nonce = b64urlEncode(nonceBuf);
  const seedBuf = crypto.randomBytes(12);
  const codeVerifier = deriveCompactCodeVerifier(nonce, seedBuf);
  const codeChallenge = b64urlEncode(crypto.createHash('sha256').update(codeVerifier).digest());

  const ghLogin = String(linkGithubLogin || '').slice(0, 39);
  const ghBuf = Buffer.from(ghLogin, 'utf8').subarray(0, 39);
  const ghLenByte = Buffer.from([ghBuf.length]);

  const bodyBuf = Buffer.concat([
    Buffer.from([0x02, modeByte]),
    Buffer.from([(expSec >>> 24) & 0xff, (expSec >>> 16) & 0xff, (expSec >>> 8) & 0xff, expSec & 0xff]),
    nonceBuf,
    seedBuf,
    ghLenByte,
    ghBuf,
  ]);
  const hmacTag = crypto.createHmac('sha256', STATE_AES_KEY).update(bodyBuf).digest().subarray(0, 10);
  const state = b64urlEncode(Buffer.concat([bodyBuf, hmacTag]));
  return { state, nonce, codeVerifier, codeChallenge };
}

function unsealOidcState(tokenStr, fallbackRedirectUri = '') {
  try {
    const raw = b64urlDecodeBuf(tokenStr);
    // Layout v2: 1 (ver=0x02) + 1 (mode) + 4 (exp) + 8 (nonce) + 12 (seed) + 1 (ghLen) + ghLen + 10 (tag) = 37 + ghLen
    if (raw.length < 37 || raw[0] !== 0x02) return null;
    const modeByte = raw[1];
    const expSec = ((raw[2] << 24) | (raw[3] << 16) | (raw[4] << 8) | raw[5]) >>> 0;
    const nonceBuf = raw.subarray(6, 14);
    const seedBuf = raw.subarray(14, 26);
    const ghLen = raw[26];
    if (raw.length !== 37 + ghLen) return null;
    const ghLogin = raw.subarray(27, 27 + ghLen).toString('utf8');
    const tag = raw.subarray(27 + ghLen);

    const bodyBuf = raw.subarray(0, 27 + ghLen);
    const expectedTag = crypto.createHmac('sha256', STATE_AES_KEY).update(bodyBuf).digest().subarray(0, 10);
    if (tag.length !== expectedTag.length || !crypto.timingSafeEqual(tag, expectedTag)) return null;

    const nonceStr = b64urlEncode(nonceBuf);
    const codeVerifier = deriveCompactCodeVerifier(nonceStr, seedBuf);
    return {
      m: modeByte === 1 ? 'link' : 'login',
      g: ghLogin,
      n: nonceStr,
      v: codeVerifier,
      r: fallbackRedirectUri,
      e: expSec * 1000,
    };
  } catch {
    return null;
  }
}

// JWKS cache with forced refresh on unknown `kid`
let jwksCache = { keys: [], fetchedAt: 0 };

function b64urlEncode(bufOrStr) {
  const buf = Buffer.isBuffer(bufOrStr) ? bufOrStr : Buffer.from(String(bufOrStr), 'utf8');
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecodeBuf(str) {
  const s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(s + '==='.slice((s.length + 3) % 4), 'base64');
}

function b64urlDecodeStr(str) {
  return b64urlDecodeBuf(str).toString('utf8');
}

async function fetchTelegramJwks(force = false) {
  if (!force && jwksCache.keys.length && Date.now() - jwksCache.fetchedAt < 3600_000) {
    return jwksCache.keys;
  }
  for (const url of [OIDC_JWKS_URL, 'https://oauth.telegram.org/jwks']) {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data?.keys) && data.keys.length) {
        jwksCache = { keys: data.keys, fetchedAt: Date.now() };
        return jwksCache.keys;
      }
    } catch {}
  }
  throw new Error('Could not fetch Telegram OIDC JWKS');
}

async function verifyTelegramOidcIdToken(idToken, expectedNonce) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) throw new Error('Malformed id_token JWT');
  const [headB64, payB64, sigB64] = parts;
  const header = JSON.parse(b64urlDecodeStr(headB64));
  const payload = JSON.parse(b64urlDecodeStr(payB64));

  let keys = await fetchTelegramJwks(false);
  let jwk = keys.find((k) => (!header.kid || k.kid === header.kid));
  if (!jwk) {
    keys = await fetchTelegramJwks(true);
    jwk = keys.find((k) => (!header.kid || k.kid === header.kid)) || keys[0];
  }
  if (!jwk) throw new Error('Matching Telegram JWKS key not found');

  const pubKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const signingInput = Buffer.from(`${headB64}.${payB64}`, 'utf8');
  const signature = b64urlDecodeBuf(sigB64);

  const alg = String(header.alg || 'RS256').toUpperCase();
  let verified = false;
  if (alg === 'RS256') {
    verified = crypto.verify('sha256', signingInput, pubKey, signature);
  } else if (alg === 'RS384') {
    verified = crypto.verify('sha384', signingInput, pubKey, signature);
  } else if (alg === 'RS512') {
    verified = crypto.verify('sha512', signingInput, pubKey, signature);
  } else if (alg === 'ES256' || alg === 'ES256K') {
    verified = crypto.verify('sha256', signingInput, { key: pubKey, dsaEncoding: 'ieee-p1363' }, signature);
  } else {
    throw new Error(`Unsupported JWT alg: ${alg}`);
  }
  if (!verified) throw new Error('Telegram id_token signature verification failed');

  const now = Math.floor(Date.now() / 1000);
  if (String(payload.iss || '').replace(/\/+$/, '') !== OIDC_ISSUER) throw new Error(`Unexpected issuer: ${payload.iss}`);
  const audMatch = Array.isArray(payload.aud)
    ? payload.aud.map(String).includes(String(OIDC_CLIENT_ID))
    : String(payload.aud) === String(OIDC_CLIENT_ID);
  if (!audMatch) throw new Error('Invalid id_token audience');
  if (!payload.exp || Number(payload.exp) < now - 60) throw new Error('id_token expired');
  if (expectedNonce && payload.nonce !== expectedNonce) throw new Error('Invalid OIDC nonce');

  const tgId = String(payload.id || payload.sub || '').replace(/\D/g, '');
  if (!tgId) throw new Error('Missing Telegram user ID in id_token');

  return {
    id: tgId,
    login: `tg:${tgId}`,
    username: String(payload.preferred_username || payload.username || '').replace(/^@+/, ''),
    displayName: String(payload.name || [payload.first_name, payload.last_name].filter(Boolean).join(' ') || (payload.preferred_username ? `@${payload.preferred_username}` : `TG ${tgId}`)),
    avatar_url: String(payload.picture || payload.photo_url || ''),
  };
}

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

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const computedHash = crypto.createHmac('sha256', secretKey).update(pairs.join('\n')).digest('hex');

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

function signSessionJwt(user) {
  const header = b64urlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = b64urlEncode(JSON.stringify({ ...user, iat: now, exp: now + SESSION_TTL_SEC }));
  const sig = b64urlEncode(crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest());
  return `${header}.${payload}.${sig}`;
}

function verifySessionJwt(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const expected = b64urlEncode(crypto.createHmac('sha256', JWT_SECRET).update(`${parts[0]}.${parts[1]}`).digest());
    const a = Buffer.from(expected);
    const b = Buffer.from(parts[2]);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(b64urlDecodeStr(parts[1]));
    if (!payload || !payload.id || (payload.exp && payload.exp < Math.floor(Date.now() / 1000))) return null;
    return payload;
  } catch {
    return null;
  }
}

// ----------------------------------------------------------------------------
// GitHub API, Verified Identity, Account Links (`data/links.json`) & Roles
// ----------------------------------------------------------------------------
async function ghApiWithToken(endpoint, token, options = {}) {
  const res = await fetch(`https://api.github.com${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'DonMatteo-TG-OIDC-Server/6.7.65',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) {
    const err = new Error(json?.message || `GitHub API HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

async function ghRepoApi(endpoint, options = {}) {
  if (!GITHUB_REPO_TOKEN) throw new Error('GITHUB_REPO_TOKEN not configured on server');
  return ghApiWithToken(endpoint, GITHUB_REPO_TOKEN, options);
}

async function verifyCallerGithubToken(ghToken) {
  const clean = String(ghToken || '').trim();
  if (!clean) throw new Error('Не указан GitHub токен');
  const u = await ghApiWithToken('/user', clean);
  if (!u || !u.login) throw new Error('Неверный токен GitHub');
  return { login: u.login, avatar_url: u.avatar_url || '' };
}

async function readRepoJsonFile(filePath, fallback) {
  try {
    const f = await ghRepoApi(`/repos/${GITHUB_REPO}/contents/${filePath}`);
    const data = JSON.parse(Buffer.from(f.content, 'base64').toString('utf8').replace(/^\uFEFF/, ''));
    return { data, sha: f.sha };
  } catch {
    return { data: fallback, sha: null };
  }
}

async function writeRepoJsonFile(filePath, data, sha, message) {
  return ghRepoApi(`/repos/${GITHUB_REPO}/contents/${filePath}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      content: Buffer.from(JSON.stringify(data, null, 2) + '\n', 'utf8').toString('base64'),
      ...(sha ? { sha } : {}),
      branch: 'main',
    }),
  });
}

async function readRepoJsonFileStrict(filePath, fallback) {
  try {
    const f = await ghRepoApi(`/repos/${GITHUB_REPO}/contents/${filePath}?ref=main&_cb=${Date.now()}`);
    const data = JSON.parse(Buffer.from(f.content, 'base64').toString('utf8').replace(/^\uFEFF/, ''));
    return { data, sha: f.sha };
  } catch (err) {
    const msg = String(err?.message || '').trim();
    if (err && (Number(err.status) === 404 || /^not found$/i.test(msg))) {
      return { data: JSON.parse(JSON.stringify(fallback)), sha: null };
    }
    throw err;
  }
}

async function mutateRepoJsonFileSafe(filePath, fallback, mutateFn, commitMsg) {
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { data, sha } = await readRepoJsonFileStrict(filePath, fallback);
    const nextData = await mutateFn(data);
    if (nextData === null) return data;
    try {
      await writeRepoJsonFile(filePath, nextData, sha, commitMsg);
      return nextData;
    } catch (err) {
      lastErr = err;
      const isConflict = Number(err?.status) === 409 || Number(err?.status) === 422 || /does not match/i.test(String(err?.message || ''));
      if (!isConflict || attempt >= 3) throw err;
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }
  throw lastErr;
}

async function readLinksStore() {
  const { data, sha } = await readRepoJsonFile('data/links.json', { version: 1, byGithub: {}, byTelegram: {} });
  return {
    sha,
    store: {
      version: 1,
      byGithub: data?.byGithub && typeof data.byGithub === 'object' ? data.byGithub : {},
      byTelegram: data?.byTelegram && typeof data.byTelegram === 'object' ? data.byTelegram : {},
    },
  };
}

async function saveAccountLink(githubLogin, tgUser) {
  const cleanGh = String(githubLogin).trim();
  const cleanTgId = String(tgUser.id).replace(/\D/g, '');
  if (!cleanGh || !cleanTgId) throw new Error('Invalid link data');

  return mutateRepoJsonFileSafe(
    'data/links.json',
    { version: 1, byGithub: {}, byTelegram: {} },
    (raw) => {
      const store = {
        version: 1,
        byGithub: raw?.byGithub && typeof raw.byGithub === 'object' ? { ...raw.byGithub } : {},
        byTelegram: raw?.byTelegram && typeof raw.byTelegram === 'object' ? { ...raw.byTelegram } : {},
      };
      for (const [gh, rec] of Object.entries(store.byGithub)) {
        if (gh.toLowerCase() === cleanGh.toLowerCase() || String(rec?.telegramId) === cleanTgId) {
          if (rec?.telegramId) delete store.byTelegram[String(rec.telegramId)];
          delete store.byGithub[gh];
        }
      }
      delete store.byTelegram[cleanTgId];

      store.byGithub[cleanGh] = {
        telegramId: cleanTgId,
        username: String(tgUser.username || '').replace(/^@+/, ''),
        displayName: String(tgUser.displayName || ''),
        linkedAt: new Date().toISOString(),
      };
      store.byTelegram[cleanTgId] = cleanGh;
      return store;
    },
    `chore(links): link @${cleanGh} <-> tg:${cleanTgId}`
  );
}

async function unlinkAccount({ githubLogin, telegramId }) {
  return mutateRepoJsonFileSafe(
    'data/links.json',
    { version: 1, byGithub: {}, byTelegram: {} },
    (raw) => {
      const store = {
        version: 1,
        byGithub: raw?.byGithub && typeof raw.byGithub === 'object' ? { ...raw.byGithub } : {},
        byTelegram: raw?.byTelegram && typeof raw.byTelegram === 'object' ? { ...raw.byTelegram } : {},
      };
      let changed = false;
      if (githubLogin) {
        for (const [gh, rec] of Object.entries(store.byGithub)) {
          if (gh.toLowerCase() === String(githubLogin).toLowerCase()) {
            if (rec?.telegramId) delete store.byTelegram[String(rec.telegramId)];
            delete store.byGithub[gh];
            changed = true;
          }
        }
      }
      if (telegramId) {
        const tid = String(telegramId).replace(/\D/g, '');
        const gh = store.byTelegram[tid];
        if (gh) { delete store.byGithub[gh]; changed = true; }
        if (store.byTelegram[tid]) { delete store.byTelegram[tid]; changed = true; }
      }
      return changed ? store : null;
    },
    `chore(links): unlink ${githubLogin || telegramId}`
  );
}

// Live Presence (Online Guests & Users) + Persistent User Registry & Platform Bans
const livePresenceMap = new Map();
const PRESENCE_TTL_MS = 130_000;
const recentUserRecordWrites = new Map();

function pruneLivePresence() {
  const cutoff = Date.now() - PRESENCE_TTL_MS;
  for (const [k, v] of livePresenceMap.entries()) {
    if (!v || v.lastSeen < cutoff) livePresenceMap.delete(k);
  }
}

function getLivePresenceSnapshot() {
  pruneLivePresence();
  let onlineGuests = 0;
  const onlineUserKeys = new Set();
  for (const v of livePresenceMap.values()) {
    if (v.kind === 'guest') onlineGuests += 1;
    else if (v.kind === 'user' && v.userKey) onlineUserKeys.add(String(v.userKey).toLowerCase());
  }
  return { onlineGuests, onlineAuthed: onlineUserKeys.size, onlineUserKeys };
}

async function readUsersStore() {
  const { data } = await readRepoJsonFile('data/users.json', { version: 1, users: {}, bans: {} });
  return {
    version: 1,
    users: data?.users && typeof data.users === 'object' ? data.users : {},
    bans: data?.bans && typeof data.bans === 'object' ? data.bans : {},
  };
}

function findPlatformBanRecord(bansObj, candidates = []) {
  if (!bansObj || typeof bansObj !== 'object') return null;
  const set = new Set();
  for (const c of candidates) {
    const clean = String(c || '').replace(/^@+/, '').trim().toLowerCase();
    if (!clean) continue;
    set.add(clean);
    const m = clean.match(/^(?:tg:)?(\d{5,15})$/);
    if (m) { set.add(m[1]); set.add(`tg:${m[1]}`); }
  }
  for (const [k, rec] of Object.entries(bansObj)) {
    if (!rec || rec.active === false) continue;
    const kl = String(k || '').replace(/^@+/, '').trim().toLowerCase();
    if (set.has(kl)) return rec;
    if (rec.githubLogin && set.has(String(rec.githubLogin).toLowerCase())) return rec;
    if (rec.telegramId) {
      const tid = String(rec.telegramId).replace(/\D/g, '');
      if (tid && (set.has(tid) || set.has(`tg:${tid}`))) return rec;
    }
  }
  return null;
}

async function recordKnownPlatformUser({ githubLogin = '', telegramId = '', username = '', displayName = '', avatarUrl = '', authMethod = 'telegram' }) {
  if (!GITHUB_REPO_TOKEN) return;
  const cleanGh = String(githubLogin || '').trim();
  const cleanTg = String(telegramId || '').replace(/\D/g, '');
  const key = cleanGh ? cleanGh.toLowerCase() : (cleanTg ? `tg:${cleanTg}` : '');
  if (!key) return;
  const lastW = recentUserRecordWrites.get(key) || 0;
  if (Date.now() - lastW < 10 * 60_000) return;
  recentUserRecordWrites.set(key, Date.now());

  try {
    await mutateRepoJsonFileSafe(
      'data/users.json',
      { version: 1, users: {}, bans: {} },
      (raw) => {
        const store = {
          version: 1,
          users: raw?.users && typeof raw.users === 'object' ? { ...raw.users } : {},
          bans: raw?.bans && typeof raw.bans === 'object' ? { ...raw.bans } : {},
        };
        const nowIso = new Date().toISOString();
        const prev = store.users[key] || {};
        const methodSet = new Set(Array.isArray(prev.methods) ? prev.methods : []);
        if (cleanGh || authMethod === 'github') methodSet.add('github');
        if (cleanTg || authMethod === 'telegram') methodSet.add('telegram');
        store.users[key] = {
          key,
          githubLogin: cleanGh || prev.githubLogin || '',
          telegramId: cleanTg || prev.telegramId || '',
          username: String(username || prev.username || '').replace(/^@+/, ''),
          displayName: String(displayName || prev.displayName || cleanGh || (cleanTg ? `TG ${cleanTg}` : key)),
          avatarUrl: String(avatarUrl || prev.avatarUrl || ''),
          methods: Array.from(methodSet),
          firstSeenAt: prev.firstSeenAt || nowIso,
          lastSeenAt: nowIso,
        };
        return store;
      },
      `chore(users): sync user ${key}`
    );
  } catch (_) {}
}

async function resolveLinkedGithubForTelegram(tgId) {
  const { store } = await readLinksStore();
  return store.byTelegram[String(tgId).replace(/\D/g, '')] || null;
}

async function resolveAccountPermissions(tgUserOrLogin) {
  const empty = { roleId: null, canDecideBans: false, canManageRoles: false, canManageCategories: false, canManageSources: false, canManageSettings: false, canApproveRoleRequests: false, canApproveSourceRequests: false, canDirectUnban: false, canBulkUnban: false, canEditVerdictComment: false, canManageUsers: false, canBanUsers: false, assignableRoles: [] };
  if (!tgUserOrLogin) return empty;
  const candidates = new Set();
  const addC = (v) => {
    const clean = String(v || '').replace(/^@+/, '').trim().toLowerCase();
    if (!clean) return;
    candidates.add(clean);
    const m = clean.match(/^(?:tg:)?(\d{5,15})$/);
    if (m) { candidates.add(m[1]); candidates.add(`tg:${m[1]}`); }
  };
  if (typeof tgUserOrLogin === 'string') {
    addC(tgUserOrLogin);
  } else {
    addC(tgUserOrLogin.linkedGithub);
    addC(tgUserOrLogin.login);
    addC(tgUserOrLogin.id);
    if (tgUserOrLogin.id) addC(`tg:${tgUserOrLogin.id}`);
  }
  if (!candidates.size) return empty;

  const { data: rolesJson } = await readRepoJsonFile('data/roles.json', {});
  const owner = String(rolesJson?.owner || 'DonMatteoVPN').toLowerCase();
  const defs = Array.isArray(rolesJson?.roleDefinitions) ? rolesJson.roleDefinitions : [];
  const defMap = new Map(defs.map((d) => [String(d.id).toLowerCase(), d]));

  if (candidates.has(owner)) {
    return { roleId: 'admin', canDecideBans: true, canManageRoles: true, canManageCategories: true, canManageSources: true, canManageSettings: true, canApproveRoleRequests: true, canApproveSourceRequests: true, canDirectUnban: true, canBulkUnban: true, canEditVerdictComment: true, canManageUsers: true, canBanUsers: true, assignableRoles: defs.map((d) => d.id) };
  }

  let bestDef = null;
  for (const [u, rId] of Object.entries(rolesJson?.assignments || {})) {
    const uLow = String(u || '').replace(/^@+/, '').trim().toLowerCase();
    const uNorm = /^\d{5,15}$/.test(uLow) ? `tg:${uLow}` : uLow;
    if (candidates.has(uLow) || candidates.has(uNorm)) {
      const def = defMap.get(String(rId).toLowerCase());
      if (!def) continue;
      if (
        !bestDef ||
        (def.canManageRoles && !bestDef.canManageRoles) ||
        (Boolean(def.canManageRoles) === Boolean(bestDef.canManageRoles) && Number(def.voteWeight || 0) > Number(bestDef.voteWeight || 0))
      ) {
        bestDef = def;
      }
    }
  }
  if (!bestDef) return empty;
  return {
    roleId: bestDef.id,
    canDecideBans: Boolean(bestDef.canDecideBans),
    canManageRoles: Boolean(bestDef.canManageRoles),
    canManageCategories: Boolean(bestDef.canManageCategories || bestDef.canManageRoles),
    canManageSources: Boolean(bestDef.canManageSources || bestDef.canManageRoles),
    canManageSettings: Boolean(bestDef.canManageSettings || bestDef.canManageRoles),
    canApproveRoleRequests: Boolean(bestDef.canApproveRoleRequests || bestDef.canManageRoles),
    canApproveSourceRequests: Boolean(bestDef.canApproveSourceRequests || bestDef.canManageRoles),
    canDirectUnban: Boolean(bestDef.canDirectUnban || bestDef.canManageRoles),
    canBulkUnban: Boolean(bestDef.canBulkUnban || bestDef.canManageRoles),
    canEditVerdictComment: Boolean(bestDef.canEditVerdictComment || bestDef.canManageRoles),
    canManageUsers: Boolean(bestDef.canManageUsers || bestDef.canBanUsers || bestDef.canManageRoles),
    canBanUsers: Boolean(bestDef.canBanUsers || bestDef.canManageRoles),
    assignableRoles: Array.isArray(bestDef.assignableRoles) ? bestDef.assignableRoles.map((x) => String(x).toLowerCase()) : [],
  };
}

async function resolveGithubPermissions(githubLogin) {
  return resolveAccountPermissions(githubLogin);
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
  return String(raw || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32) || fallback;
}
function sanitizeFileName(rawName) {
  return String(rawName || 'proof.png').replace(/^.*[\\/]/, '').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80) || 'proof.png';
}

function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) { reject(new Error('Payload too large')); req.destroy(); return; }
      chunks.push(c);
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

function buildOidcAuthorizeUrl(req, { mode = 'login', linkGithubLogin = '' } = {}) {
  if (!OIDC_CLIENT_ID || !OIDC_CLIENT_SECRET) {
    throw new Error('TELEGRAM_OIDC_CLIENT_ID и TELEGRAM_OIDC_CLIENT_SECRET не настроены на сервере');
  }
  const redirectUri = resolveRedirectUri(req);
  const bundle = createCompactOidcBundle({
    mode,
    linkGithubLogin: linkGithubLogin || '',
    expiresMs: Date.now() + 10 * 60_000,
  });

  const authUrl = new URL(OIDC_AUTH_URL);
  authUrl.searchParams.set('client_id', OIDC_CLIENT_ID);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid profile telegram:bot_access');
  authUrl.searchParams.set('state', bundle.state);
  authUrl.searchParams.set('nonce', bundle.nonce);
  authUrl.searchParams.set('code_challenge', bundle.codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  return authUrl.toString();
}

let configuredWebhookUrl = '';

async function sendBotStartWelcome(chatId) {
  const cid = String(chatId || '').trim();
  if (!BOT_TOKEN || !cid) return;
  const isPrivate = /^\d+$/.test(cid);
  const text = [
    `<b>DonMatteo Eco System — VPN Blacklist</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `Единая база нарушителей VPN-сообщества: пробивка по Telegram ID, @username и Email, жалобы с доказательствами, апелляции и уведомления.`,
    ``,
    `<b>Ваш Chat ID:</b> <code>${cid}</code>`,
    isPrivate ? `Откройте Mini App по кнопке ниже:` : `Откройте портал по кнопке ниже:`,
  ].join('\n');

  await tgBotApi('sendMessage', {
    chat_id: cid,
    parse_mode: 'HTML',
    text,
    reply_markup: {
      inline_keyboard: [
        isPrivate
          ? [{ text: '🚀 Открыть VPN Blacklist (Mini App)', web_app: { url: `${PORTAL_URL}/?v=6.7.65` } }]
          : [{ text: '🌐 Открыть VPN Blacklist ↗', url: `${PORTAL_URL}/#/feed` }],
      ],
    },
  });
}

async function configureBotMenuButton() {
  if (!BOT_TOKEN) return;
  try {
    await tgBotApi('setChatMenuButton', {
      menu_button: AUTO_SET_MENU_BUTTON
        ? { type: 'web_app', text: 'Blacklist', web_app: { url: `${PORTAL_URL}/?v=6.7.65` } }
        : { type: 'default' },
    });
    await tgBotApi('setMyCommands', {
      commands: [
        { command: 'start', description: 'Открыть VPN Blacklist (Mini App) и узнать Chat ID' },
      ],
    }).catch(() => {});
  } catch (err) { console.warn('[BOT] setChatMenuButton warning:', err.message); }
}

async function ensureServerlessBotWebhook(req, force = false) {
  if (!BOT_TOKEN || !IS_SERVERLESS) return { ok: false, skipped: true };
  const baseUrl = resolvePublicBaseUrl(req);
  if (!baseUrl || !/^https:\/\//i.test(baseUrl)) return { ok: false, error: 'Non-HTTPS base URL' };
  const targetWebhook = `${baseUrl}/bot/webhook`;
  if (!force && configuredWebhookUrl === targetWebhook) {
    return { ok: true, webhookUrl: targetWebhook, cached: true };
  }
  try {
    await tgBotApi('setWebhook', {
      url: targetWebhook,
      allowed_updates: ['message'],
      drop_pending_updates: false,
    });
    await configureBotMenuButton();
    configuredWebhookUrl = targetWebhook;
    return { ok: true, webhookUrl: targetWebhook };
  } catch (err) {
    return { ok: false, webhookUrl: targetWebhook, error: err?.message || 'setWebhook failed' };
  }
}

async function startBotPollingLoop() {
  if (!BOT_TOKEN || !ENABLE_BOT_POLLING) return;
  let offset = 0;
  console.log('[BOT] Polling /start commands enabled.');
  while (true) {
    try {
      const updates = await tgBotApi('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] });
      for (const upd of (Array.isArray(updates) ? updates : [])) {
        offset = upd.update_id + 1;
        const msg = upd.message;
        if (!msg || !msg.chat || !msg.text) continue;
        if (/^\/(start|id|app)\b/i.test(String(msg.text).trim())) {
          await sendBotStartWelcome(msg.chat.id).catch(() => {});
        }
      }
    } catch (err) {
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
}

// ----------------------------------------------------------------------------
// Encrypted Private Requests & Private Chat (AES-256-GCM in data/private-requests.enc.json)
// Plaintext NEVER lands in public GitHub Issues or comments!
// ----------------------------------------------------------------------------
function escapeHtmlServer(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function normalizeSourceUrlServer(rawUrl) {
  let u = String(rawUrl || '').trim();
  if (!u) return '';
  u = u.replace(/#.*$/, '').replace(/\?.*$/, '');
  const ghBlob = u.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
  if (ghBlob) u = `https://raw.githubusercontent.com/${ghBlob[1]}/${ghBlob[2]}/${ghBlob[3]}`;
  u = u.replace(/^https?:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/refs\/heads\/(.+)$/i, 'https://raw.githubusercontent.com/$1/$2/$3');
  return u.replace(/\/+$/, '').toLowerCase();
}

function extractNumericTgId(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/^(?:@?tg:)?(-?\d{5,20})$/i);
  return m ? m[1] : '';
}

function encryptPrivatePayload(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', PRIVATE_REQ_KEY, iv);
  const plain = Buffer.from(JSON.stringify(obj), 'utf8');
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    version: 1,
    alg: 'aes-256-gcm',
    updatedAt: new Date().toISOString(),
    encrypted: `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${ct.toString('base64url')}`,
  };
}

function decryptPrivatePayload(raw) {
  const empty = { version: 1, nextNumber: 100, items: [] };
  if (!raw || typeof raw !== 'object') return empty;
  if (!raw.encrypted && Array.isArray(raw.items)) return { version: 1, nextNumber: Number(raw.nextNumber || 100), items: raw.items };
  const encStr = String(raw.encrypted || '');
  const parts = encStr.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return empty;
  try {
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const ct = Buffer.from(parts[3], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', PRIVATE_REQ_KEY, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(plain);
    return {
      version: 1,
      nextNumber: Number(parsed?.nextNumber || 100),
      items: Array.isArray(parsed?.items) ? parsed.items : [],
    };
  } catch (err) {
    console.error('[PRIVATE_REQ] Decrypt failed:', err?.message);
    return empty;
  }
}

async function readPrivateRequestsStore() {
  const { data, sha } = await readRepoJsonFileStrict(PRIVATE_REQS_FILE, { version: 1, nextNumber: 100, items: [] });
  return { store: decryptPrivatePayload(data), sha };
}

async function mutatePrivateRequestsStoreSafe(mutateFn, commitMsg) {
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { store, sha } = await readPrivateRequestsStore();
    const result = await mutateFn(store);
    if (result === null) return { store, changed: false };
    const encryptedDoc = encryptPrivatePayload(store);
    try {
      await writeRepoJsonFile(PRIVATE_REQS_FILE, encryptedDoc, sha, commitMsg);
      return { store, result, changed: true };
    } catch (err) {
      lastErr = err;
      const isConflict = Number(err?.status) === 409 || Number(err?.status) === 422 || /does not match/i.test(String(err?.message || ''));
      if (!isConflict || attempt >= 3) throw err;
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }
  throw lastErr;
}

function getRequestStageServer(item) {
  const s = String(item?.reviewStage || '').trim().toLowerCase();
  if (s) return s;
  if (item?.archived) return 'archived';
  if (item?.state === 'closed') return 'closed';
  return '';
}

function buildLabelsForPrivateRequest(item) {
  const labels = [{ name: item.kind }];
  const st = String(item.reviewStage || '').toLowerCase();
  if (st === 'needs_revision') labels.push({ name: 'status:needs-revision' });
  if (st === 'clarification') labels.push({ name: 'status:clarification' });
  if (st === 'approve') labels.push({ name: 'status:approved' });
  if (st === 'reject') labels.push({ name: 'status:rejected' });
  if (st === 'resubmitted') labels.push({ name: 'status:resubmitted' });
  if (item.archived) labels.push({ name: 'status:archived' });
  if (item.deleted) labels.push({ name: 'status:deleted' });
  return labels;
}

function formatPrivateRequestForClient(item) {
  const p = item.payload && typeof item.payload === 'object' ? item.payload : {};
  const chat = Array.isArray(item.chat) ? item.chat : [];
  const mergedPayload = {
    ...p,
    applicant: item.applicant,
    applicantTelegramId: item.applicantTelegramId || p.applicantTelegramId || '',
    reviewStage: item.reviewStage || '',
    archived: Boolean(item.archived),
    deleted: Boolean(item.deleted),
    previousRejectReason: item.previousRejectReason || p.previousRejectReason || '',
    chat,
  };
  return {
    number: Number(item.number),
    kind: item.kind,
    state: item.state || 'open',
    title: item.title || '',
    body: '',
    labels: buildLabelsForPrivateRequest(item),
    payload: mergedPayload,
    private: true,
    legacyIssueNumber: item.legacyIssueNumber || null,
    comments: chat.length,
    html_url: `${PORTAL_URL}/${item.kind === 'role-request' ? '#/rules' : '#/bedolaga'}`,
    created_at: item.createdAt,
    updated_at: item.updatedAt || item.createdAt,
    closed_at: item.closedAt || null,
    user: { login: item.applicant },
  };
}

function collectCallerIdentities(caller) {
  const set = new Set();
  const add = (v) => {
    const clean = String(v || '').replace(/^@+/, '').trim().toLowerCase();
    if (!clean) return;
    set.add(clean);
    const m = clean.match(/^(?:tg:)?(\d{5,20})$/);
    if (m) { set.add(m[1]); set.add(`tg:${m[1]}`); }
  };
  if (caller) {
    add(caller.login);
    add(caller.linkedGithub);
    add(caller.rawLogin);
    add(caller.telegramId);
    if (caller.telegramId) add(`tg:${caller.telegramId}`);
  }
  return set;
}

function isRequestOwnedByCaller(item, callerIds) {
  const appLow = String(item?.applicant || '').replace(/^@+/, '').trim().toLowerCase();
  if (appLow && callerIds.has(appLow)) return true;
  const appTg = extractNumericTgId(item?.applicantTelegramId || item?.payload?.applicantTelegramId || item?.applicant);
  if (appTg && (callerIds.has(appTg) || callerIds.has(`tg:${appTg}`))) return true;
  return false;
}

function resolveChatIdForIdentity(loginOrId, notifStore, linksStore, extraTelegramId = '') {
  const extra = extractNumericTgId(extraTelegramId);
  if (extra) return extra;
  const raw = String(loginOrId || '').replace(/^@+/, '').trim();
  if (raw) {
    const direct = extractNumericTgId(raw);
    if (direct) return direct;
    const low = raw.toLowerCase();
    const subs = notifStore?.subscribers || {};
    const subKey = Object.keys(subs).find((k) => k.toLowerCase() === low);
    if (subKey && /^-?\d{5,20}$/.test(String(subs[subKey]?.chatId || '').trim())) {
      return String(subs[subKey].chatId).trim();
    }
    const byGh = linksStore?.byGithub || {};
    const linkKey = Object.keys(byGh).find((k) => k.toLowerCase() === low);
    if (linkKey && /^-?\d{5,20}$/.test(String(byGh[linkKey]?.telegramId || '').trim())) {
      return String(byGh[linkKey].telegramId).trim();
    }
  }
  return '';
}

function resolveApproverChatIds(kind, rolesJson, notifStore, linksStore) {
  const defs = Array.isArray(rolesJson?.roleDefinitions) ? rolesJson.roleDefinitions : [];
  const defMap = new Map(defs.map((d) => [String(d.id || '').toLowerCase(), d]));
  const logins = new Set();
  const owner = String(rolesJson?.owner || 'DonMatteoVPN').trim();
  if (owner) logins.add(owner);
  for (const [u, rId] of Object.entries(rolesJson?.assignments || {})) {
    const def = defMap.get(String(rId || '').toLowerCase());
    if (!def) continue;
    const ok = kind === 'role-request'
      ? Boolean(def.canManageRoles || def.canApproveRoleRequests)
      : Boolean(def.canManageRoles || def.canApproveSourceRequests);
    if (ok) logins.add(u);
  }
  const chatIds = new Set();
  for (const login of logins) {
    const cid = resolveChatIdForIdentity(login, notifStore, linksStore, '');
    if (cid && /^-?\d{5,20}$/.test(cid)) chatIds.add(cid);
  }
  return Array.from(chatIds);
}

async function sendPrivateReqTelegramDm(chatId, { text, routeHash = '#/feed', buttonText = 'Открыть чат ↗' }) {
  if (!BOT_TOKEN) return { ok: false, error: 'TELEGRAM_BOT_TOKEN не задан на сервере' };
  const cid = String(chatId || '').trim();
  if (!/^-?\d{5,20}$/.test(cid)) return { ok: false, error: 'Telegram Chat ID не найден' };
  const isPrivate = /^\d+$/.test(cid);
  const fullUrl = `${PORTAL_URL}/${routeHash.replace(/^\/+/, '')}`;
  const miniUrl = `${PORTAL_URL}/?v=6.7.65${routeHash.startsWith('#') ? routeHash : `#${routeHash}`}`;
  try {
    const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: cid,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        text,
        reply_markup: {
          inline_keyboard: [
            isPrivate
              ? [
                  { text: '📱 Открыть в Mini App', web_app: { url: miniUrl } },
                  { text: '🌐 Браузер ↗', url: fullUrl },
                ]
              : [{ text: buttonText, url: fullUrl }],
          ],
        },
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.description || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Ошибка отправки Telegram' };
  }
}

async function resolveAnyAuthenticatedCaller(req) {
  const raw = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!raw) return null;
  const tgS = verifySessionJwt(raw);
  if (tgS) {
    const linkedGh = await resolveLinkedGithubForTelegram(tgS.id).catch(() => null);
    return {
      mode: 'telegram',
      login: linkedGh || tgS.login || `tg:${tgS.id}`,
      rawLogin: tgS.login || `tg:${tgS.id}`,
      linkedGithub: linkedGh || null,
      telegramId: String(tgS.id || ''),
      username: tgS.username || '',
      displayName: tgS.displayName || tgS.login || 'Telegram',
      permTarget: { ...tgS, linkedGithub: linkedGh || null },
    };
  }
  try {
    const ghU = await verifyCallerGithubToken(raw);
    const { store: links } = await readLinksStore().catch(() => ({ store: { byGithub: {} } }));
    const linkEntry = Object.entries(links.byGithub || {}).find(([g]) => g.toLowerCase() === ghU.login.toLowerCase())?.[1] || null;
    return {
      mode: 'github',
      login: ghU.login,
      rawLogin: ghU.login,
      linkedGithub: ghU.login,
      telegramId: linkEntry?.telegramId ? String(linkEntry.telegramId) : '',
      username: linkEntry?.username || '',
      displayName: ghU.login,
      permTarget: ghU.login,
    };
  } catch {
    return null;
  }
}

// ----------------------------------------------------------------------------
// HTTP API Server
// ----------------------------------------------------------------------------
export async function handleRequest(req, res) {
  const reqOrigin = String(req.headers.origin || '').trim();
  const isAllowedOrigin = Boolean(
    reqOrigin && (
      reqOrigin === ALLOWED_CORS_ORIGIN ||
      reqOrigin.startsWith('chrome-extension://') ||
      reqOrigin.startsWith('moz-extension://')
    )
  );
  const corsOrigin = isAllowedOrigin ? reqOrigin : ALLOWED_CORS_ORIGIN;
  const headers = {
    'Access-Control-Allow-Origin': corsOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Content-Type': 'application/json; charset=utf-8',
  };

  const send = (status, obj) => { res.writeHead(status, headers); res.end(JSON.stringify(obj)); };
  const redirect = (location) => { res.writeHead(302, { ...headers, Location: location, 'Content-Type': 'text/html; charset=utf-8' }); res.end(`<a href="${location}">Continue to Telegram Login</a>`); };

  if (req.method === 'OPTIONS') { res.writeHead(204, headers); res.end(); return; }

  const rawReqUrl = req.url || '/';
  const url = new URL(rawReqUrl, `http://127.0.0.1:${PORT}`);

  // Strip optional `/api/index.mjs` or `/api/index` prefix if Vercel includes it in pathname
  if (url.pathname.startsWith('/api/index.mjs/')) {
    url.pathname = url.pathname.slice('/api/index.mjs'.length) || '/';
  } else if (url.pathname.startsWith('/api/index/')) {
    url.pathname = url.pathname.slice('/api/index'.length) || '/';
  }

  const rawParamPath = url.searchParams.get('__path') || url.searchParams.get('path') || url.searchParams.get('route') || '';
  if (rawParamPath) {
    const normalizedPath = rawParamPath.startsWith('/') ? rawParamPath : `/${rawParamPath}`;
    const recovered = new URL(normalizedPath, `http://127.0.0.1:${PORT}`);
    for (const [k, v] of url.searchParams.entries()) {
      if (k !== '__path' && k !== 'path' && k !== 'route' && !recovered.searchParams.has(k)) {
        recovered.searchParams.set(k, v);
      }
    }
    url.pathname = recovered.pathname;
    url.search = recovered.search;
  }

  const forwardedOriginalPath =
    req.headers?.['x-invoke-path'] ||
    req.headers?.['x-matched-path'] ||
    req.headers?.['x-now-route-matches'] ||
    '';
  if (url.pathname === '/api/index.mjs' || url.pathname === '/api/index') {
    if (typeof forwardedOriginalPath === 'string' && forwardedOriginalPath.startsWith('/')) {
      const cleanedFwd = forwardedOriginalPath.split('?')[0] || '/';
      url.pathname = cleanedFwd.startsWith('/api/index.mjs/')
        ? cleanedFwd.slice('/api/index.mjs'.length)
        : (cleanedFwd.startsWith('/api/index/') ? cleanedFwd.slice('/api/index'.length) : cleanedFwd);
    } else if (url.searchParams.has('code') || url.searchParams.has('state') || url.searchParams.has('error')) {
      url.pathname = '/auth/telegram/callback';
    } else if (url.searchParams.get('oidc') === '1' || url.searchParams.get('action') === 'login') {
      url.pathname = '/auth/telegram/start';
    } else {
      url.pathname = '/health';
    }
  }

  try {
    if (url.pathname === '/health' || url.pathname === '/') {
      const forceSetup = url.searchParams.get('setup_bot') === '1';
      let webhookRes = null;
      if (IS_SERVERLESS && BOT_TOKEN && (forceSetup || !configuredWebhookUrl)) {
        webhookRes = await ensureServerlessBotWebhook(req, forceSetup).catch(() => null);
      }
      return send(200, {
        ok: true,
        service: 'DonMatteo VPN Blacklist Telegram OIDC & Mini App Auth',
        version: '6.7.65',
        runtime: IS_SERVERLESS ? 'serverless' : 'server',
        oidcConfigured: Boolean(OIDC_CLIENT_ID && OIDC_CLIENT_SECRET),
        miniAppConfigured: Boolean(BOT_TOKEN),
        githubConfigured: Boolean(GITHUB_REPO_TOKEN),
        botWebhookConfigured: IS_SERVERLESS ? Boolean(configuredWebhookUrl || webhookRes?.ok) : Boolean(BOT_TOKEN),
        webhookUrl: IS_SERVERLESS ? (configuredWebhookUrl || `${resolvePublicBaseUrl(req)}/bot/webhook`) : null,
        redirectUri: resolveRedirectUri(req),
        allowedOrigin: ALLOWED_CORS_ORIGIN,
      });
    }

    if (url.pathname === '/bot/setup' && (req.method === 'GET' || req.method === 'POST')) {
      const resSetup = IS_SERVERLESS
        ? await ensureServerlessBotWebhook(req, true)
        : (await configureBotMenuButton(), { ok: Boolean(BOT_TOKEN), mode: 'polling' });
      return send(resSetup.ok ? 200 : 500, resSetup);
    }

    if (url.pathname === '/api/issues' && req.method === 'GET') {
      try {
        const stRaw = String(url.searchParams.get('state') || 'open').toLowerCase();
        const st = ['open', 'closed', 'all'].includes(stRaw) ? stRaw : 'open';
        const labelsRaw = String(url.searchParams.get('labels') || '').replace(/[^a-zA-Z0-9_:,.-]/g, '').slice(0, 120);
        const reqLabels = labelsRaw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
        // Strictly block private application labels from unauthenticated public proxy!
        if (reqLabels.some((l) => l === 'role-request' || l === 'source-request')) {
          return send(200, { ok: true, issues: [] });
        }
        const perPage = Math.max(1, Math.min(100, parseInt(url.searchParams.get('per_page') || '100', 10) || 100));
        const qs = new URLSearchParams({ state: st, per_page: String(perPage) });
        if (labelsRaw) qs.set('labels', labelsRaw);
        const ghHeaders = {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'DonMatteo-VPN-Blacklist-Auth',
          ...(GITHUB_REPO_TOKEN ? { Authorization: `Bearer ${GITHUB_REPO_TOKEN}` } : {}),
        };
        const r = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/issues?${qs.toString()}`, { headers: ghHeaders });
        if (!r.ok) return send(502, { ok: false, error: 'GitHub upstream unavailable' });
        const list = await r.json().catch(() => []);
        const filtered = (Array.isArray(list) ? list : []).filter((iss) => {
          const lbls = (iss?.labels || []).map((l) => String(l?.name || '').toLowerCase());
          return !lbls.includes('role-request') && !lbls.includes('source-request');
        });
        return send(200, { ok: true, issues: filtered });
      } catch {
        return send(200, { ok: true, issues: [] });
      }
    }

    if (url.pathname === '/api/issue-comments' && req.method === 'GET') {
      try {
        const num = parseInt(url.searchParams.get('issue') || '0', 10);
        if (!Number.isFinite(num) || num <= 0) return send(200, { ok: true, items: [] });
        const perPage = Math.max(1, Math.min(100, parseInt(url.searchParams.get('per_page') || '50', 10) || 50));
        const ghHeaders = {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'DonMatteo-VPN-Blacklist-Auth',
          ...(GITHUB_REPO_TOKEN ? { Authorization: `Bearer ${GITHUB_REPO_TOKEN}` } : {}),
        };
        const issCheck = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/issues/${num}`, { headers: ghHeaders }).catch(() => null);
        if (issCheck && issCheck.ok) {
          const issMeta = await issCheck.json().catch(() => null);
          const lbls = (issMeta?.labels || []).map((l) => String(l?.name || '').toLowerCase());
          if (lbls.includes('role-request') || lbls.includes('source-request')) {
            return send(200, { ok: true, items: [] });
          }
        }
        const r = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/issues/${num}/comments?per_page=${perPage}`, { headers: ghHeaders });
        if (!r.ok) return send(502, { ok: false, error: 'GitHub upstream unavailable' });
        const list = await r.json().catch(() => []);
        return send(200, { ok: true, items: Array.isArray(list) ? list : [] });
      } catch {
        return send(200, { ok: true, items: [] });
      }
    }

    if (url.pathname === '/api/issue-reactions' && req.method === 'GET') {
      try {
        const num = parseInt(url.searchParams.get('issue') || '0', 10);
        if (!Number.isFinite(num) || num <= 0) return send(200, { ok: true, items: [] });
        const perPage = Math.max(1, Math.min(100, parseInt(url.searchParams.get('per_page') || '100', 10) || 100));
        const ghHeaders = {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'DonMatteo-VPN-Blacklist-Auth',
          ...(GITHUB_REPO_TOKEN ? { Authorization: `Bearer ${GITHUB_REPO_TOKEN}` } : {}),
        };
        const r = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/issues/${num}/reactions?per_page=${perPage}`, { headers: ghHeaders });
        if (!r.ok) return send(200, { ok: true, items: [] });
        const list = await r.json().catch(() => []);
        return send(200, { ok: true, items: Array.isArray(list) ? list : [] });
      } catch {
        return send(200, { ok: true, items: [] });
      }
    }

    // ------------------------------------------------------------------------
    // Serverless Telegram Webhook (/start -> concise info + Chat ID + Mini App button)
    if (url.pathname === '/bot/webhook' && req.method === 'POST') {
      const upd = await readJsonBody(req, 128 * 1024);
      const msg = upd?.message;
      const fromId = String(msg?.from?.id || msg?.chat?.id || '').trim();
      if (fromId) {
        const usersStoreW = await readUsersStore().catch(() => ({ bans: {} }));
        const banW = findPlatformBanRecord(usersStoreW.bans, [fromId, `tg:${fromId}`, msg?.from?.username || '']);
        if (banW) {
          if (msg?.chat?.id && BOT_TOKEN) {
            await tgBotApi('sendMessage', {
              chat_id: msg.chat.id,
              text: `Доступ к боту и сервису ограничен: ${banW.reason || 'аккаунт заблокирован на платформе'}.`,
            }).catch(() => {});
          }
          return send(200, { ok: true, blocked: true });
        }
      }
      if (msg && msg.chat && msg.text && /^\/(start|id|app)\b/i.test(String(msg.text).trim()) && BOT_TOKEN) {
        await sendBotStartWelcome(msg.chat.id).catch(() => {});
      }
      return send(200, { ok: true });
    }

    // 1. NEW Official Telegram OIDC Login Start (Browser Redirect + PKCE S256)
    // ------------------------------------------------------------------------
    if (url.pathname === '/auth/telegram/start' && req.method === 'GET') {
      const authUrl = buildOidcAuthorizeUrl(req, { mode: 'login' });
      return redirect(authUrl);
    }

    // 2. Start OIDC Linking Flow from an Authenticated GitHub User
    if (url.pathname === '/auth/link/start-from-github' && req.method === 'POST') {
      const body = await readJsonBody(req, 32 * 1024);
      const ghUser = await verifyCallerGithubToken(body?.githubToken);
      const authorizeUrl = buildOidcAuthorizeUrl(req, { mode: 'link', linkGithubLogin: ghUser.login });
      return send(200, { ok: true, authorizeUrl });
    }

    // 3. Official Telegram OIDC Callback (Exchange Code -> Verify JWKS id_token -> Login or Link!)
    if (url.pathname === '/auth/telegram/callback' && req.method === 'GET') {
      try {
      const errParam = url.searchParams.get('error');
      if (errParam) {
        return redirect(`${PORTAL_URL}/#tg_error=${encodeURIComponent(url.searchParams.get('error_description') || errParam)}`);
      }
      const code = url.searchParams.get('code') || '';
      const directIdToken = url.searchParams.get('id_token') || '';
      const stateParam = url.searchParams.get('state') || '';
      const saved = stateParam ? unsealOidcState(stateParam, resolveRedirectUri(req)) : null;

      if (saved && Date.now() > Number(saved.e || 0)) {
        return redirect(`${PORTAL_URL}/#tg_error=${encodeURIComponent('Сессия входа истекла, попробуйте снова')}`);
      }

      let idTokenToVerify = directIdToken;
      if (code) {
        const basicAuth = Buffer.from(`${OIDC_CLIENT_ID}:${OIDC_CLIENT_SECRET}`).toString('base64');
        const tokenParams = new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: (saved && saved.r) || resolveRedirectUri(req),
          client_id: OIDC_CLIENT_ID,
        });
        if (saved && saved.v) tokenParams.set('code_verifier', saved.v);

        const tokenRes = await fetch(OIDC_TOKEN_URL, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: tokenParams,
        });
        const tokenData = await tokenRes.json().catch(() => ({}));
        if (tokenRes.ok && tokenData.id_token) {
          idTokenToVerify = tokenData.id_token;
        } else if (!idTokenToVerify) {
          return redirect(`${PORTAL_URL}/#tg_error=${encodeURIComponent(tokenData.error_description || tokenData.error || 'Не удалось обменять код Telegram OIDC')}`);
        }
      }

      if (!idTokenToVerify) {
        return redirect(`${PORTAL_URL}/#tg_error=${encodeURIComponent('Telegram не вернул код или id_token авторизации')}`);
      }

      const tgUser = await verifyTelegramOidcIdToken(idTokenToVerify, saved ? saved.n : '');

      if (saved && saved.m === 'link' && saved.g) {
        await saveAccountLink(saved.g, tgUser);
        return redirect(`${PORTAL_URL}/#tg_linked=${encodeURIComponent(tgUser.id)}`);
      }

      const linkedGithub = await resolveLinkedGithubForTelegram(tgUser.id);
      const sessionToken = signSessionJwt({ ...tgUser, linkedGithub: linkedGithub || null });
      return redirect(`${PORTAL_URL}/#tg_token=${encodeURIComponent(sessionToken)}`);
      } catch (cbErr) {
        console.error('[OIDC CALLBACK ERR]', cbErr);
        return redirect(`${PORTAL_URL}/#tg_error=${encodeURIComponent(cbErr?.message || 'Ошибка проверки входа Telegram')}`);
      }
    }

    // 4. Telegram Mini App initData Auth
    if (url.pathname === '/auth/webapp' && req.method === 'POST') {
      const body = await readJsonBody(req, 64 * 1024);
      const v = verifyTelegramWebAppInitData(body?.initData);
      if (!v.ok) return send(401, { ok: false, error: v.error });
      const linkedGithub = await resolveLinkedGithubForTelegram(v.user.id);
      const fullUser = { ...v.user, linkedGithub: linkedGithub || null };
      const sessionToken = signSessionJwt(fullUser);
      return send(200, { ok: true, sessionToken, user: fullUser });
    }

    // 5. Link Current Telegram Mini App to Verified GitHub Account (1-click inside Mini App!)
    if (url.pathname === '/auth/link/webapp' && req.method === 'POST') {
      const body = await readJsonBody(req, 64 * 1024);
      const ghUser = await verifyCallerGithubToken(body?.githubToken);
      const v = verifyTelegramWebAppInitData(body?.initData);
      if (!v.ok) return send(401, { ok: false, error: v.error });
      const links = await saveAccountLink(ghUser.login, v.user);
      return send(200, { ok: true, linkedGithub: ghUser.login, telegram: v.user, links });
    }

    // 6. Unlink from GitHub Session (verified via GitHub token)
    if (url.pathname === '/auth/link/unlink-github' && req.method === 'POST') {
      const body = await readJsonBody(req, 32 * 1024);
      const ghUser = await verifyCallerGithubToken(body?.githubToken);
      const links = await unlinkAccount({ githubLogin: ghUser.login });
      return send(200, { ok: true, links });
    }

    // Live Presence Heartbeat (Guests & Authed Users) + Admin Users & Platform Bans
    if (url.pathname === '/api/presence' && req.method === 'POST') {
      const body = await readJsonBody(req, 16 * 1024).catch(() => ({}));
      const sid = String(body?.sid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
      const authHdr = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
      const now = Date.now();
      let callerBanned = false;
      let callerBanReason = '';

      if (authHdr) {
        const tgS = verifySessionJwt(authHdr);
        if (tgS) {
          const linkedGh = await resolveLinkedGithubForTelegram(tgS.id).catch(() => null);
          const actorKey = (linkedGh || tgS.login || `tg:${tgS.id}`).toLowerCase();
          livePresenceMap.set(`u:${actorKey}`, { kind: 'user', userKey: actorKey, lastSeen: now });
          const usP = await readUsersStore().catch(() => ({ bans: {} }));
          const bRec = findPlatformBanRecord(usP.bans, [linkedGh, tgS.login, tgS.id, `tg:${tgS.id}`, tgS.username]);
          if (bRec) { callerBanned = true; callerBanReason = bRec.reason || 'Доступ к платформе ограничен'; }
          recordKnownPlatformUser({
            githubLogin: linkedGh || '',
            telegramId: tgS.id,
            username: tgS.username || '',
            displayName: tgS.displayName || '',
            avatarUrl: tgS.avatar_url || '',
            authMethod: 'telegram',
          }).catch(() => {});
        } else {
          try {
            const ghU = await verifyCallerGithubToken(authHdr);
            const actorKey = ghU.login.toLowerCase();
            livePresenceMap.set(`u:${actorKey}`, { kind: 'user', userKey: actorKey, lastSeen: now });
            const { store: links } = await readLinksStore().catch(() => ({ store: { byGithub: {} } }));
            const linkedTgRec = Object.entries(links.byGithub || {}).find(([g]) => g.toLowerCase() === actorKey)?.[1] || null;
            const usP = await readUsersStore().catch(() => ({ bans: {} }));
            const bRec = findPlatformBanRecord(usP.bans, [ghU.login, linkedTgRec?.telegramId, linkedTgRec?.telegramId ? `tg:${linkedTgRec.telegramId}` : '', linkedTgRec?.username]);
            if (bRec) { callerBanned = true; callerBanReason = bRec.reason || 'Доступ к платформе ограничен'; }
            recordKnownPlatformUser({
              githubLogin: ghU.login,
              telegramId: linkedTgRec?.telegramId || '',
              username: linkedTgRec?.username || '',
              displayName: ghU.login,
              avatarUrl: ghU.avatar_url || '',
              authMethod: 'github',
            }).catch(() => {});
          } catch {
            if (sid) livePresenceMap.set(`g:${sid}`, { kind: 'guest', userKey: '', lastSeen: now });
          }
        }
      } else if (sid) {
        livePresenceMap.set(`g:${sid}`, { kind: 'guest', userKey: '', lastSeen: now });
      }

      const snap = getLivePresenceSnapshot();
      return send(200, { ok: true, onlineGuests: snap.onlineGuests, onlineAuthed: snap.onlineAuthed, banned: callerBanned, banReason: callerBanReason });
    }

    if ((url.pathname === '/api/admin/users' && req.method === 'GET') || (url.pathname === '/api/admin/users/ban' && req.method === 'POST')) {
      const authHdr = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
      if (!authHdr) return send(401, { ok: false, error: 'Требуется авторизация' });

      let callerObj = null;
      let callerLabel = '';
      const tgS = verifySessionJwt(authHdr);
      if (tgS) {
        const linkedGh = await resolveLinkedGithubForTelegram(tgS.id).catch(() => null);
        callerObj = { ...tgS, linkedGithub: linkedGh || null };
        callerLabel = linkedGh || tgS.login || `tg:${tgS.id}`;
      } else {
        try {
          const ghU = await verifyCallerGithubToken(authHdr);
          callerObj = ghU.login;
          callerLabel = ghU.login;
        } catch {
          return send(401, { ok: false, error: 'Недействительный токен авторизации' });
        }
      }

      const perms = await resolveAccountPermissions(callerObj);

      if (url.pathname === '/api/admin/users' && req.method === 'GET') {
        if (!perms.canManageUsers && !perms.canBanUsers && !perms.canManageRoles) {
          return send(403, { ok: false, error: 'Нет прав на просмотр списка пользователей' });
        }
        const [usersStore, { store: linksStore }, { data: rolesJson }] = await Promise.all([
          readUsersStore(),
          readLinksStore(),
          readRepoJsonFile('data/roles.json', {}),
        ]);
        const snap = getLivePresenceSnapshot();
        const ownerLower = String(rolesJson?.owner || 'DonMatteoVPN').toLowerCase();
        const mergedMap = new Map();

        const upsertEntry = (key, patch) => {
          const k = String(key || '').toLowerCase();
          if (!k) return;
          const prev = mergedMap.get(k) || { key: k, githubLogin: '', telegramId: '', username: '', displayName: '', avatarUrl: '', methods: [], firstSeenAt: '', lastSeenAt: '' };
          const mSet = new Set([...(prev.methods || []), ...(patch.methods || [])]);
          const gh = patch.githubLogin || prev.githubLogin || '';
          const tg = patch.telegramId || prev.telegramId || '';
          if (gh) mSet.add('github');
          if (tg) mSet.add('telegram');
          mergedMap.set(k, {
            ...prev, ...patch, key: k, githubLogin: gh, telegramId: tg,
            username: patch.username || prev.username || '',
            displayName: patch.displayName || prev.displayName || gh || (tg ? `TG ${tg}` : k),
            avatarUrl: patch.avatarUrl || prev.avatarUrl || (gh ? `https://github.com/${encodeURIComponent(gh)}.png?size=64` : ''),
            methods: Array.from(mSet),
            firstSeenAt: prev.firstSeenAt || patch.firstSeenAt || '',
            lastSeenAt: patch.lastSeenAt || prev.lastSeenAt || '',
          });
        };

        for (const [k, u] of Object.entries(usersStore.users || {})) upsertEntry(k, u);
        for (const [gh, rec] of Object.entries(linksStore.byGithub || {})) {
          upsertEntry(gh.toLowerCase(), {
            githubLogin: gh, telegramId: String(rec?.telegramId || ''), username: rec?.username || '',
            displayName: rec?.displayName || gh, methods: ['github', 'telegram'],
            firstSeenAt: rec?.linkedAt || '', lastSeenAt: rec?.linkedAt || '',
          });
        }
        upsertEntry(ownerLower, { githubLogin: rolesJson?.owner || 'DonMatteoVPN', methods: ['github'] });
        for (const u of Object.keys(rolesJson?.assignments || {})) {
          const m = String(u).match(/^(?:tg:)?(\d{5,15})$/i);
          if (m) upsertEntry(`tg:${m[1]}`, { telegramId: m[1], methods: ['telegram'] });
          else upsertEntry(u.toLowerCase(), { githubLogin: u, methods: ['github'] });
        }

        const defs = Array.isArray(rolesJson?.roleDefinitions) ? rolesJson.roleDefinitions : [];
        const defMap = new Map(defs.map((d) => [String(d.id).toLowerCase(), d]));
        const list = Array.from(mergedMap.values()).map((u) => {
          const cands = [u.key, u.githubLogin, u.telegramId, u.telegramId ? `tg:${u.telegramId}` : ''].filter(Boolean);
          const banRec = findPlatformBanRecord(usersStore.bans, cands);
          let roleId = null;
          if (u.githubLogin && u.githubLogin.toLowerCase() === ownerLower) roleId = 'admin';
          else {
            for (const [rk, rv] of Object.entries(rolesJson?.assignments || {})) {
              if (cands.some((c) => c.toLowerCase() === rk.toLowerCase())) { roleId = String(rv).toLowerCase(); break; }
            }
          }
          const roleDef = roleId ? defMap.get(roleId) : null;
          const hasGh = u.methods.includes('github') || Boolean(u.githubLogin);
          const hasTg = u.methods.includes('telegram') || Boolean(u.telegramId);
          const regType = (hasGh && hasTg) ? 'both' : (hasTg ? 'telegram' : 'github');
          const isOnline = cands.some((c) => snap.onlineUserKeys.has(c.toLowerCase()));
          return {
            ...u, regType, isOnline,
            isOwner: Boolean(u.githubLogin && u.githubLogin.toLowerCase() === ownerLower),
            roleId: roleDef?.id || roleId || null,
            roleName: roleDef?.name || (roleId === 'admin' ? 'Главный управляющий' : null),
            roleIcon: roleDef?.icon || (roleId === 'admin' ? '👑' : ''),
            banned: Boolean(banRec),
            banReason: banRec?.reason || '',
            bannedBy: banRec?.bannedBy || '',
            bannedAt: banRec?.bannedAt || '',
          };
        });

        return send(200, { ok: true, onlineGuests: snap.onlineGuests, onlineAuthed: snap.onlineAuthed, users: list });
      }

      if (url.pathname === '/api/admin/users/ban' && req.method === 'POST') {
        if (!perms.canBanUsers && !perms.canManageRoles) {
          return send(403, { ok: false, error: 'Нет прав на блокировку пользователей платформы' });
        }
        const body = await readJsonBody(req, 32 * 1024);
        const targetKey = String(body?.key || '').trim().toLowerCase();
        const targetGh = String(body?.githubLogin || '').trim();
        const targetTg = String(body?.telegramId || '').replace(/\D/g, '');
        const action = String(body?.action || 'ban').toLowerCase();
        const reason = String(body?.reason || '').trim().slice(0, 300);
        if (!targetKey && !targetGh && !targetTg) return send(400, { ok: false, error: 'Не указан пользователь' });

        const { data: rolesJson } = await readRepoJsonFile('data/roles.json', {});
        const ownerLower = String(rolesJson?.owner || 'DonMatteoVPN').toLowerCase();
        if (targetKey === ownerLower || targetGh.toLowerCase() === ownerLower) {
          return send(403, { ok: false, error: 'Нельзя заблокировать главного управляющего' });
        }

        const banKey = targetKey || (targetGh ? targetGh.toLowerCase() : `tg:${targetTg}`);
        const nextStore = await mutateRepoJsonFileSafe(
          'data/users.json',
          { version: 1, users: {}, bans: {} },
          (raw) => {
            const store = {
              version: 1,
              users: raw?.users && typeof raw.users === 'object' ? { ...raw.users } : {},
              bans: raw?.bans && typeof raw.bans === 'object' ? { ...raw.bans } : {},
            };
            if (action === 'unban') {
              for (const k of Object.keys(store.bans)) {
                const rec = store.bans[k];
                const kl = k.toLowerCase();
                if (
                  kl === banKey ||
                  (targetGh && (kl === targetGh.toLowerCase() || String(rec?.githubLogin || '').toLowerCase() === targetGh.toLowerCase())) ||
                  (targetTg && (kl === targetTg || kl === `tg:${targetTg}` || String(rec?.telegramId || '') === targetTg))
                ) delete store.bans[k];
              }
            } else {
              store.bans[banKey] = {
                active: true, key: banKey, githubLogin: targetGh, telegramId: targetTg,
                reason: reason || 'Доступ к форуму и инфраструктуре ограничен администрацией',
                bannedBy: callerLabel, bannedAt: new Date().toISOString(),
              };
            }
            return store;
          },
          `chore(users): ${action === 'unban' ? 'unban' : 'ban'} ${banKey} by @${callerLabel}`
        );
        return send(200, { ok: true, action, key: banKey, bans: nextStore.bans });
      }
    }

    // ---- Private Encrypted Requests & Private Chat (TG JWT OR GitHub Token!) ----
    if (url.pathname.startsWith('/api/private-requests') || url.pathname === '/api/admin/legacy-requests-count' || url.pathname === '/api/admin/migrate-legacy-requests') {
      const caller = await resolveAnyAuthenticatedCaller(req);
      if (!caller) return send(401, { ok: false, error: 'Требуется авторизация (Telegram или GitHub)' });

      const usersStoreP = await readUsersStore().catch(() => ({ bans: {} }));
      const banP = findPlatformBanRecord(usersStoreP.bans, [caller.linkedGithub, caller.login, caller.rawLogin, caller.telegramId, caller.telegramId ? `tg:${caller.telegramId}` : '']);
      if (banP) return send(403, { ok: false, error: `Ваш аккаунт заблокирован на платформе: ${banP.reason || 'доступ ограничен'}` });

      const perms = await resolveAccountPermissions(caller.permTarget);
      const callerIds = collectCallerIdentities(caller);

      if ((url.pathname === '/api/private-requests' || url.pathname === '/api/private-requests/') && req.method === 'GET') {
        const kindRaw = String(url.searchParams.get('kind') || 'all').toLowerCase();
        const kind = ['role-request', 'source-request', 'all'].includes(kindRaw) ? kindRaw : 'all';
        const mineOnly = url.searchParams.get('mine') === '1';
        const stateFilter = String(url.searchParams.get('state') || 'all').toLowerCase();

        const { store } = await readPrivateRequestsStore();
        const visible = [];
        for (const item of store.items) {
          if (!item || item.deleted) continue;
          if (kind !== 'all' && item.kind !== kind) continue;
          if (stateFilter === 'open' && item.state !== 'open') continue;
          if (stateFilter === 'closed' && item.state !== 'closed') continue;
          const isMine = isRequestOwnedByCaller(item, callerIds);
          const canApprove = item.kind === 'role-request'
            ? Boolean(perms.canApproveRoleRequests || perms.canManageRoles)
            : Boolean(perms.canApproveSourceRequests || perms.canManageRoles);
          if (mineOnly ? isMine : (isMine || canApprove)) {
            visible.push(formatPrivateRequestForClient(item));
          }
        }
        visible.sort((a, b) => (Date.parse(b.updated_at || b.created_at || '') || 0) - (Date.parse(a.updated_at || a.created_at || '') || 0));
        return send(200, { ok: true, requests: visible });
      }

      if ((url.pathname === '/api/private-requests' || url.pathname === '/api/private-requests/') && req.method === 'POST') {
        const body = await readJsonBody(req, 128 * 1024);
        const kind = String(body?.kind || '').trim().toLowerCase();
        if (kind !== 'role-request' && kind !== 'source-request') {
          return send(400, { ok: false, error: 'Некорректный тип заявки' });
        }
        const rawPayload = body?.payload && typeof body.payload === 'object' ? body.payload : {};
        const title = String(body?.title || '').trim().slice(0, 180) || (kind === 'role-request' ? `[ROLE] Заявка от @${caller.login}` : `[SOURCE] Заявка от @${caller.login}`);
        const nowIso = new Date().toISOString();

        const notifStore = (await readRepoJsonFile('data/notifications.json', { subscribers: {} })).data || { subscribers: {} };
        const rolesJson = (await readRepoJsonFile('data/roles.json', {})).data || {};
        const { store: linksStore } = await readLinksStore().catch(() => ({ store: { byGithub: {}, byTelegram: {} } }));

        if (kind === 'source-request') {
          const cfg = (await readRepoJsonFile('data/config.json', {})).data || {};
          const normUrl = normalizeSourceUrlServer(rawPayload.url);
          const normRepo = normalizeSourceUrlServer(rawPayload.repoUrl);
          const existingSrc = (Array.isArray(cfg.externalSources) ? cfg.externalSources : []).find((s) =>
            (normUrl && normalizeSourceUrlServer(s?.url) === normUrl) ||
            (normRepo && s?.repoUrl && normalizeSourceUrlServer(s.repoUrl) === normRepo)
          );
          if (existingSrc) {
            return send(409, {
              ok: false,
              code: 'SOURCE_EXISTS',
              error: `База «${existingSrc.name}» (${existingSrc.id}) уже есть в системе (${existingSrc.enabled === false ? 'на паузе' : 'активна'}). Повторная заявка не создана.`,
              existingSource: existingSrc,
            });
          }
        }

        let outcome = null;
        await mutatePrivateRequestsStoreSafe((store) => {
          if (kind === 'role-request') {
            const myRoles = store.items.filter((it) => it && !it.deleted && it.kind === 'role-request' && isRequestOwnedByCaller(it, callerIds));
            const nonRejected = myRoles.find((it) => getRequestStageServer(it) !== 'reject');
            if (nonRejected) {
              outcome = { type: 'conflict', item: nonRejected };
              return null;
            }
            const prevRejected = myRoles.sort((a, b) => (Date.parse(b.updatedAt || b.createdAt || '') || 0) - (Date.parse(a.updatedAt || a.createdAt || '') || 0))[0];
            if (prevRejected) {
              const lastRejMsg = (Array.isArray(prevRejected.chat) ? prevRejected.chat.slice().reverse().find((m) => m.action === 'reject') : null);
              const reasonTxt = String(lastRejMsg?.message || prevRejected.previousRejectReason || 'Причина отказа не указана.').trim();
              prevRejected.state = 'open';
              prevRejected.reviewStage = 'resubmitted';
              prevRejected.archived = false;
              prevRejected.closedAt = null;
              prevRejected.closedBy = null;
              prevRejected.previousRejectReason = reasonTxt;
              prevRejected.title = title;
              prevRejected.payload = { ...(prevRejected.payload || {}), ...rawPayload, applicant: caller.login, applicantTelegramId: caller.telegramId || prevRejected.applicantTelegramId || '' };
              prevRejected.applicant = caller.login;
              if (caller.telegramId) prevRejected.applicantTelegramId = caller.telegramId;
              prevRejected.chat = Array.isArray(prevRejected.chat) ? prevRejected.chat : [];
              prevRejected.chat.push({
                id: `pm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
                actor: caller.login,
                role: 'applicant',
                action: 'resubmit',
                message: `Повторная подача заявки на роль «${rawPayload.roleName || rawPayload.roleId || ''}»\nПричина предыдущего отказа: «${reasonTxt}»\n\nКомментарий заявителя:\n${String(rawPayload.reason || '').trim()}`,
                previousRejectReason: reasonTxt,
                at: nowIso,
              });
              prevRejected.updatedAt = nowIso;
              outcome = { type: 'resubmitted', item: prevRejected, previousRejectReason: reasonTxt };
              return store;
            }
          }

          if (kind === 'source-request') {
            const normUrl = normalizeSourceUrlServer(rawPayload.url);
            const normRepo = normalizeSourceUrlServer(rawPayload.repoUrl);
            const slug = String(rawPayload.id || '').toLowerCase();
            const match = store.items.find((it) => {
              if (!it || it.deleted || it.kind !== 'source-request') return false;
              const pu = normalizeSourceUrlServer(it.payload?.url);
              const pr = normalizeSourceUrlServer(it.payload?.repoUrl);
              if (normUrl && pu && pu === normUrl) return true;
              if (normRepo && pr && pr === normRepo) return true;
              if (slug && it.payload?.id && String(it.payload.id).toLowerCase() === slug && (!pu || pu === normUrl)) return true;
              return false;
            });
            if (match) {
              const stage = getRequestStageServer(match);
              const isOwner = isRequestOwnedByCaller(match, callerIds);
              const lastRejMsg = (Array.isArray(match.chat) ? match.chat.slice().reverse().find((m) => m.action === 'reject') : null);
              if (stage === 'reject') {
                const reasonTxt = String(lastRejMsg?.message || match.previousRejectReason || 'Причина отказа не указана.').trim();
                if (isOwner || perms.canApproveSourceRequests || perms.canManageRoles) {
                  match.state = 'open';
                  match.reviewStage = 'resubmitted';
                  match.archived = false;
                  match.closedAt = null;
                  match.closedBy = null;
                  match.previousRejectReason = reasonTxt;
                  match.payload = { ...(match.payload || {}), ...rawPayload };
                  match.chat = Array.isArray(match.chat) ? match.chat : [];
                  match.chat.push({
                    id: `pm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
                    actor: caller.login,
                    role: 'applicant',
                    action: 'resubmit',
                    message: `Повторная подача на рассмотрение (продолжение заявки #${match.number})\nПричина предыдущего отказа: «${reasonTxt}»\n\nКомментарий заявителя:\n${String(rawPayload.desc || '').trim()}`,
                    updatedUrl: rawPayload.url || undefined,
                    previousRejectReason: reasonTxt,
                    at: nowIso,
                  });
                  match.updatedAt = nowIso;
                  outcome = { type: 'resubmitted', item: match, previousRejectReason: reasonTxt };
                  return store;
                }
                outcome = { type: 'exists_rejected', item: match, previousRejectReason: reasonTxt };
                return null;
              }
              if (isOwner && match.state !== 'closed') {
                match.chat = Array.isArray(match.chat) ? match.chat : [];
                match.chat.push({
                  id: `pm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
                  actor: caller.login,
                  role: 'applicant',
                  action: 'message',
                  message: `Повторное обращение / дополнение: ${String(rawPayload.desc || '').trim()}`,
                  updatedUrl: rawPayload.url || undefined,
                  at: nowIso,
                });
                match.updatedAt = nowIso;
                outcome = { type: 'appended', item: match };
                return store;
              }
              outcome = { type: 'exists_open', item: match };
              return null;
            }
          }

          const num = Math.max(100, Number(store.nextNumber || 100));
          store.nextNumber = num + 1;
          const newItem = {
            number: num,
            kind,
            state: 'open',
            reviewStage: '',
            archived: false,
            deleted: false,
            applicant: caller.login,
            applicantTelegramId: caller.telegramId || extractNumericTgId(rawPayload.applicantTelegramId || rawPayload.telegram || ''),
            title,
            payload: {
              ...rawPayload,
              applicant: caller.login,
              applicantTelegramId: caller.telegramId || extractNumericTgId(rawPayload.applicantTelegramId || rawPayload.telegram || ''),
            },
            chat: [],
            previousRejectReason: '',
            createdAt: nowIso,
            updatedAt: nowIso,
            closedAt: null,
            closedBy: null,
          };
          store.items.push(newItem);
          outcome = { type: 'created', item: newItem };
          return store;
        }, `chore(private): ${kind} by @${caller.login}`);

        if (outcome?.type === 'conflict') {
          return send(409, {
            ok: false,
            code: 'ROLE_REQUEST_EXISTS',
            error: `У вас уже есть активная заявка на роль (#${outcome.item.number}). Повторная подача возможна только после отказа.`,
            request: formatPrivateRequestForClient(outcome.item),
          });
        }
        if (outcome?.type === 'exists_open') {
          return send(200, { ok: true, mode: 'exists_open', request: formatPrivateRequestForClient(outcome.item) });
        }
        if (outcome?.type === 'exists_rejected') {
          return send(200, {
            ok: true,
            mode: 'exists_rejected',
            previousRejectReason: outcome.previousRejectReason,
            request: formatPrivateRequestForClient(outcome.item),
          });
        }

        const approverChatIds = resolveApproverChatIds(kind, rolesJson, notifStore, linksStore);
        const headText = outcome.type === 'resubmitted'
          ? (kind === 'role-request' ? '🔄 Повторная заявка на роль' : '🔄 Повторная заявка на базу')
          : (outcome.type === 'appended'
            ? '💬 Дополнение к заявке'
            : (kind === 'role-request' ? '🙋 Новая приватная заявка на роль' : '🌐 Новая приватная заявка на базу'));
        const tgText = [
          `<b>${headText} (#${outcome.item.number})</b>`,
          `━━━━━━━━━━━━━━━━━━━━`,
          `<b>От:</b> @${escapeHtmlServer(caller.login)}${caller.username ? ` (@${escapeHtmlServer(caller.username)})` : ''}`,
          `<b>Тема:</b> ${escapeHtmlServer(outcome.item.title)}`,
          outcome.previousRejectReason ? `<b>Прошлый отказ:</b> <i>«${escapeHtmlServer(outcome.previousRejectReason.slice(0, 180))}»</i>` : '',
          `\n<i>Переписка полностью приватна (не публикуется на GitHub)</i>`,
        ].filter(Boolean).join('\n');

        let sentApprovers = 0;
        for (const cid of approverChatIds) {
          const r = await sendPrivateReqTelegramDm(cid, { text: tgText, routeHash: '#/roles', buttonText: 'Открыть панель управления ↗' });
          if (r.ok) sentApprovers += 1;
        }

        return send(200, {
          ok: true,
          mode: outcome.type,
          number: outcome.item.number,
          previousRejectReason: outcome.previousRejectReason || '',
          request: formatPrivateRequestForClient(outcome.item),
          notifiedApprovers: sentApprovers,
        });
      }

      if (url.pathname === '/api/private-requests/chat' && req.method === 'POST') {
        const body = await readJsonBody(req, 64 * 1024);
        const reqNum = Number(body?.issueNumber || body?.number || 0);
        const action = String(body?.action || 'message').toLowerCase();
        const message = String(body?.message || '').trim().slice(0, 2000);
        const updatedUrl = String(body?.updatedUrl || '').trim();
        const updatedName = String(body?.updatedName || '').trim().slice(0, 140);
        const updatedRepoUrl = String(body?.updatedRepoUrl || '').trim();
        const updatedContact = String(body?.updatedContact || '').trim().slice(0, 120);
        const updatedDesc = String(body?.updatedDesc || '').trim().slice(0, 1200);
        const prevRej = String(body?.previousRejectReason || '').trim();
        if (!Number.isInteger(reqNum) || reqNum <= 0 || !message) {
          return send(400, { ok: false, error: 'Некорректное сообщение' });
        }

        let targetItem = null;
        let denied = false;
        let notFound = false;
        let deduped = false;
        let isReviewerSender = false;

        await mutatePrivateRequestsStoreSafe((store) => {
          const item = store.items.find((it) => it && !it.deleted && Number(it.number) === reqNum);
          if (!item) { notFound = true; return null; }
          const isApprover = item.kind === 'role-request'
            ? Boolean(perms.canApproveRoleRequests || perms.canManageRoles)
            : Boolean(perms.canApproveSourceRequests || perms.canManageRoles);
          const isOwner = isRequestOwnedByCaller(item, callerIds);
          if (!isApprover && !isOwner) { denied = true; return null; }

          item.chat = Array.isArray(item.chat) ? item.chat : [];
          const last = item.chat[item.chat.length - 1];
          if (last && last.action === action && String(last.message || '').trim() === message && String(last.actor || '').toLowerCase() === caller.login.toLowerCase() && (Date.now() - (Date.parse(last.at || '') || 0)) < 15000) {
            deduped = true;
            targetItem = item;
            return null;
          }

          isReviewerSender = isApprover && (body?.role === 'reviewer' || !isOwner || ['approve', 'reject', 'needs_revision', 'clarification'].includes(action));
          const nowIso = new Date().toISOString();
          if (action === 'needs_revision' || action === 'clarification' || action === 'approve' || action === 'reject') {
            item.reviewStage = action;
            if (action === 'reject') item.previousRejectReason = message;
          } else if (action === 'resubmit') {
            item.reviewStage = 'resubmitted';
            item.archived = false;
            item.state = 'open';
            item.closedAt = null;
            if (prevRej) item.previousRejectReason = prevRej;
          }
          if (isOwner && item.payload) {
            if (updatedUrl) item.payload.url = updatedUrl;
            if (updatedName) { item.payload.name = updatedName; item.title = `[SOURCE] Добавить внешний список «${updatedName}» от @${item.applicant}`; }
            if (updatedRepoUrl) item.payload.repoUrl = updatedRepoUrl;
            if (updatedContact) item.payload.contact = updatedContact;
            if (updatedDesc) item.payload.desc = updatedDesc;
          }

          item.chat.push({
            id: `pm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            actor: caller.login,
            role: isReviewerSender ? 'reviewer' : 'applicant',
            action,
            message,
            ...(updatedUrl ? { updatedUrl } : {}),
            ...(prevRej ? { previousRejectReason: prevRej } : {}),
            at: nowIso,
          });
          item.updatedAt = nowIso;
          targetItem = item;
          return store;
        }, `chore(private): chat #${reqNum} (${action})`);

        if (notFound) return send(404, { ok: false, error: 'Заявка не найдена' });
        if (denied) return send(403, { ok: false, error: 'Нет доступа к этому приватному чату' });

        let notified = false;
        let notifyError = '';
        let sentCount = 0;

        if (!deduped && targetItem) {
          const notifStore = (await readRepoJsonFile('data/notifications.json', { subscribers: {} })).data || { subscribers: {} };
          const rolesJson = (await readRepoJsonFile('data/roles.json', {})).data || {};
          const { store: linksStore } = await readLinksStore().catch(() => ({ store: { byGithub: {}, byTelegram: {} } }));
          const actionLabels = {
            approve: '✅ Заявка одобрена',
            reject: '❌ Заявка отклонена',
            resubmit: '🔄 Повторная подача заявки',
            needs_revision: '🛠 Заявка отправлена на доработку',
            clarification: '❓ Запрос пояснений по заявке',
            message: '💬 Новое сообщение в приватном чате',
          };
          const headLabel = actionLabels[action] || '💬 Сообщение по заявке';
          const msgText = [
            `<b>${headLabel} (#${targetItem.number})</b>`,
            `━━━━━━━━━━━━━━━━━━━━`,
            `<b>Заявка:</b> ${escapeHtmlServer(targetItem.title || '')}`,
            `<b>От:</b> @${escapeHtmlServer(caller.login)}`,
            `\n<i>«${escapeHtmlServer(message.slice(0, 420))}»</i>`,
            `\n<i>Приватный чат (скрыто от посторонних и GitHub)</i>`,
          ].join('\n');

          if (isReviewerSender) {
            const targetChatId = resolveChatIdForIdentity(
              targetItem.applicant,
              notifStore,
              linksStore,
              targetItem.applicantTelegramId || targetItem.payload?.applicantTelegramId || targetItem.payload?.telegram || ''
            );
            const routeHash = targetItem.kind === 'role-request' ? '#/rules' : '#/bedolaga';
            if (targetChatId) {
              const dr = await sendPrivateReqTelegramDm(targetChatId, { text: msgText, routeHash, buttonText: 'Открыть чат ↗' });
              notified = dr.ok;
              if (dr.ok) sentCount = 1;
              else notifyError = dr.error || 'Не удалось доставить в Telegram';
            } else {
              notifyError = 'Не удалось определить Telegram Chat ID заявителя';
            }
          } else {
            const approvers = resolveApproverChatIds(targetItem.kind, rolesJson, notifStore, linksStore);
            for (const cid of approvers) {
              const dr = await sendPrivateReqTelegramDm(cid, { text: msgText, routeHash: '#/roles', buttonText: 'Ответить ↗' });
              if (dr.ok) { sentCount += 1; notified = true; }
              else if (!notifyError) notifyError = dr.error || '';
            }
          }
        }

        return send(200, {
          ok: true,
          deduplicated: deduped,
          request: formatPrivateRequestForClient(targetItem),
          notified,
          sentCount,
          notifyError,
        });
      }

      if (url.pathname === '/api/private-requests/manage' && req.method === 'POST') {
        const body = await readJsonBody(req, 32 * 1024);
        const reqNum = Number(body?.issueNumber || body?.number || 0);
        if (!Number.isInteger(reqNum) || reqNum <= 0) {
          return send(400, { ok: false, error: 'Некорректный номер заявки' });
        }
        const addLabels = (Array.isArray(body?.addLabels) ? body.addLabels : []).map((l) => String(l).toLowerCase());
        const removeLabels = (Array.isArray(body?.removeLabels) ? body.removeLabels : []).map((l) => String(l).toLowerCase());

        let updatedItem = null;
        let notFound = false;
        let denied = false;
        await mutatePrivateRequestsStoreSafe((store) => {
          const item = store.items.find((it) => it && Number(it.number) === reqNum);
          if (!item) { notFound = true; return null; }
          const isApprover = item.kind === 'role-request'
            ? Boolean(perms.canApproveRoleRequests || perms.canManageRoles)
            : Boolean(perms.canApproveSourceRequests || perms.canManageRoles);
          const isOwnerResubmit = isRequestOwnedByCaller(item, callerIds)
            && body?.state === 'open'
            && addLabels.includes('status:resubmitted');
          if (!isApprover && !isOwnerResubmit) { denied = true; return null; }

          if (addLabels.includes('status:needs-revision')) item.reviewStage = 'needs_revision';
          if (addLabels.includes('status:clarification')) item.reviewStage = 'clarification';
          if (addLabels.includes('status:approved')) item.reviewStage = 'approve';
          if (addLabels.includes('status:rejected')) item.reviewStage = 'reject';
          if (addLabels.includes('status:resubmitted')) { item.reviewStage = 'resubmitted'; item.archived = false; }
          if (addLabels.includes('status:archived')) item.archived = true;
          if (addLabels.includes('status:deleted')) item.deleted = true;
          if (removeLabels.includes('status:archived')) item.archived = false;
          if (removeLabels.includes('status:needs-revision') && item.reviewStage === 'needs_revision') item.reviewStage = '';
          if (removeLabels.includes('status:clarification') && item.reviewStage === 'clarification') item.reviewStage = '';
          if (removeLabels.includes('status:resubmitted') && item.reviewStage === 'resubmitted') item.reviewStage = '';
          if (removeLabels.includes('status:rejected') && item.reviewStage === 'reject') item.reviewStage = '';
          if (removeLabels.includes('status:approved') && item.reviewStage === 'approve') item.reviewStage = '';

          if (body?.previousRejectReason) item.previousRejectReason = String(body.previousRejectReason).trim();
          if (body?.state === 'open' || body?.state === 'closed') {
            item.state = body.state;
            item.closedAt = body.state === 'closed' ? (item.closedAt || new Date().toISOString()) : null;
            item.closedBy = body.state === 'closed' ? caller.login : null;
          }
          item.updatedAt = new Date().toISOString();
          updatedItem = item;
          return store;
        }, `chore(private): manage #${reqNum}`);

        if (notFound) return send(404, { ok: false, error: 'Заявка не найдена' });
        if (denied) return send(403, { ok: false, error: 'Нет прав на управление этой заявкой' });
        return send(200, { ok: true, request: formatPrivateRequestForClient(updatedItem) });
      }

      if (url.pathname === '/api/admin/legacy-requests-count' && req.method === 'GET') {
        if (!perms.canManageRoles) return send(403, { ok: false, error: 'Только для главного администратора' });
        try {
          const [rList, sList] = await Promise.all([
            ghRepoApi(`/repos/${GITHUB_REPO}/issues?state=all&labels=role-request&per_page=50`).catch(() => []),
            ghRepoApi(`/repos/${GITHUB_REPO}/issues?state=all&labels=source-request&per_page=50`).catch(() => []),
          ]);
          const uniq = new Map();
          for (const iss of [...(Array.isArray(rList) ? rList : []), ...(Array.isArray(sList) ? sList : [])]) {
            if (!iss || iss.pull_request) continue;
            if (/^\[Приватная заявка перенесена\]/.test(String(iss.title || ''))) continue;
            uniq.set(iss.number, iss);
          }
          return send(200, { ok: true, count: uniq.size, numbers: Array.from(uniq.keys()) });
        } catch {
          return send(200, { ok: true, count: 0, numbers: [] });
        }
      }

      if (url.pathname === '/api/admin/migrate-legacy-requests' && req.method === 'POST') {
        if (!perms.canManageRoles) return send(403, { ok: false, error: 'Только для главного администратора' });
        const [rList, sList] = await Promise.all([
          ghRepoApi(`/repos/${GITHUB_REPO}/issues?state=all&labels=role-request&per_page=50`).catch(() => []),
          ghRepoApi(`/repos/${GITHUB_REPO}/issues?state=all&labels=source-request&per_page=50`).catch(() => []),
        ]);
        const candidates = new Map();
        for (const iss of [...(Array.isArray(rList) ? rList : []), ...(Array.isArray(sList) ? sList : [])]) {
          if (!iss || iss.pull_request) continue;
          if (/^\[Приватная заявка перенесена\]/.test(String(iss.title || ''))) continue;
          candidates.set(iss.number, iss);
        }
        let migrated = 0;
        let wipedComments = 0;
        const importedEntries = [];

        for (const iss of candidates.values()) {
          const lbls = (iss.labels || []).map((l) => String(l?.name || '').toLowerCase());
          const kind = lbls.includes('role-request') ? 'role-request' : 'source-request';
          const rx = kind === 'role-request' ? /<!--\s*DM_ROLE_REQUEST\s*([\s\S]*?)\s*-->/ : /<!--\s*DM_SOURCE_REQUEST\s*([\s\S]*?)\s*-->/;
          const pm = String(iss.body || '').match(rx);
          let payload = { applicant: iss.user?.login || 'user' };
          if (pm) { try { payload = { ...payload, ...JSON.parse(pm[1]) }; } catch {} }
          const comments = await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${iss.number}/comments?per_page=100`).catch(() => []);
          const chat = [];
          for (const cm of (Array.isArray(comments) ? comments : [])) {
            const cmM = String(cm?.body || '').match(/<!--\s*DM_APP_CHAT\s*([\s\S]*?)\s*-->/);
            if (cmM) {
              try {
                const cp = JSON.parse(cmM[1]);
                chat.push({ id: `pm_leg_${cm.id}`, actor: cp.actor || cm.user?.login || 'user', role: cp.role || 'reviewer', action: cp.action || 'message', message: cp.message || '', at: cp.at || cm.created_at });
              } catch {}
            }
          }
          importedEntries.push({ iss, lbls, kind, payload, chat });
          for (const cm of (Array.isArray(comments) ? comments : [])) {
            await ghRepoApi(`/repos/${GITHUB_REPO}/issues/comments/${cm.id}`, { method: 'DELETE' }).catch(() => {});
            wipedComments += 1;
          }
          await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${iss.number}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: `[Приватная заявка перенесена] #${iss.number}`,
              body: 'Эта заявка и переписка перенесены в зашифрованное приватное хранилище портала.',
              state: 'closed',
              state_reason: 'completed',
            }),
          }).catch(() => {});
          migrated += 1;
        }

        if (importedEntries.length) {
          await mutatePrivateRequestsStoreSafe((store) => {
            for (const ent of importedEntries) {
              if (store.items.some((x) => Number(x?.legacyIssueNumber) === Number(ent.iss.number))) continue;
              const isDeleted = ent.lbls.includes('status:deleted');
              if (isDeleted) continue;
              const num = Math.max(100, Number(store.nextNumber || 100));
              store.nextNumber = num + 1;
              let stage = '';
              if (ent.lbls.includes('status:approved')) stage = 'approve';
              else if (ent.lbls.includes('status:rejected')) stage = 'reject';
              else if (ent.lbls.includes('status:needs-revision')) stage = 'needs_revision';
              else if (ent.lbls.includes('status:clarification')) stage = 'clarification';
              else if (ent.lbls.includes('status:resubmitted')) stage = 'resubmitted';
              const lastRej = ent.chat.slice().reverse().find((m) => m.action === 'reject');
              store.items.push({
                number: num,
                legacyIssueNumber: ent.iss.number,
                kind: ent.kind,
                state: ent.iss.state || 'open',
                reviewStage: stage,
                archived: ent.lbls.includes('status:archived'),
                deleted: false,
                applicant: ent.payload.applicant || ent.iss.user?.login || 'user',
                applicantTelegramId: extractNumericTgId(ent.payload.applicantTelegramId || ent.payload.applicant || ''),
                title: ent.iss.title || `Заявка #${ent.iss.number}`,
                payload: ent.payload,
                chat: ent.chat,
                previousRejectReason: lastRej?.message || '',
                createdAt: ent.iss.created_at || new Date().toISOString(),
                updatedAt: ent.iss.updated_at || ent.iss.created_at || new Date().toISOString(),
                closedAt: ent.iss.closed_at || null,
                closedBy: null,
              });
            }
            return store;
          }, `chore(private): migrate ${migrated} legacy public requests`);
        }

        return send(200, { ok: true, migrated, wipedComments });
      }
    }

    // ---- Routes below require verified Telegram JWT Session ----
    const authHeader = String(req.headers.authorization || '');
    const tgSession = authHeader.startsWith('Bearer ') ? verifySessionJwt(authHeader.slice(7).trim()) : null;
    if (!tgSession) return send(401, { ok: false, error: 'Требуется авторизация через Telegram' });

    // Always resolve fresh linkedGithub from data/links.json!
    const linkedGithub = await resolveLinkedGithubForTelegram(tgSession.id);
    const tgUser = { ...tgSession, linkedGithub: linkedGithub || null };

    const usersStoreForAuth = await readUsersStore().catch(() => ({ bans: {} }));
    const activeBan = findPlatformBanRecord(usersStoreForAuth.bans, [tgUser.linkedGithub, tgUser.login, tgUser.id, `tg:${tgUser.id}`]);

    if (url.pathname === '/auth/me' && req.method === 'GET') {
      return send(200, { ok: true, user: { ...tgUser, platformBanned: Boolean(activeBan), banReason: activeBan?.reason || '' } });
    }
    if (activeBan) {
      return send(403, { ok: false, error: `Ваш аккаунт заблокирован на платформе: ${activeBan.reason || 'доступ ограничен администрацией'}` });
    }

    // 7. Link GitHub Account from Active Telegram Session (verifies BOTH Telegram JWT & GitHub token!)
    if (url.pathname === '/auth/link/github' && req.method === 'POST') {
      const body = await readJsonBody(req, 32 * 1024);
      const ghUser = await verifyCallerGithubToken(body?.githubToken);
      const links = await saveAccountLink(ghUser.login, tgUser);
      const updatedUser = { ...tgUser, linkedGithub: ghUser.login };
      const sessionToken = signSessionJwt(updatedUser);
      return send(200, { ok: true, sessionToken, user: updatedUser, links });
    }

    if (url.pathname === '/auth/link/unlink' && req.method === 'POST') {
      const links = await unlinkAccount({ telegramId: tgUser.id });
      const updatedUser = { ...tgUser, linkedGithub: null };
      const sessionToken = signSessionJwt(updatedUser);
      return send(200, { ok: true, sessionToken, user: updatedUser, links });
    }

    // Canonical display/actor label (uses linked GitHub login if linked!)
    const actorLabel = tgUser.linkedGithub ? `@${tgUser.linkedGithub}` : `${tgUser.displayName} (\`${tgUser.login}\`)`;
    const authorTag = tgUser.linkedGithub
      ? `Telegram (${tgUser.displayName}, \`${tgUser.login}\`) · привязан к GitHub **@${tgUser.linkedGithub}**`
      : `Telegram: ${tgUser.displayName} (\`${tgUser.login}\`${tgUser.username ? `, @${tgUser.username}` : ''})`;

    // 8. Upload evidence directly into canonical evidence/ folder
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
        body: JSON.stringify({ message: `evidence: upload ${safeName} by ${tgUser.linkedGithub || tgUser.login}`, content: b64, branch: 'main' }),
      });
      return send(200, { ok: true, path: repoPath, rawUrl: `https://raw.githubusercontent.com/${GITHUB_REPO}/main/${repoPath}` });
    }

    // 9. Create Issue / Comment
    if (url.pathname === '/api/issues' && req.method === 'POST') {
      const body = await readJsonBody(req, 256 * 1024);
      const title = String(body?.title || '').trim().slice(0, 180);
      const rawBody = String(body?.body || '').trim();
      const rawLabels = Array.isArray(body?.labels) ? body.labels.map((l) => String(l).toLowerCase()) : [];
      if (rawLabels.includes('role-request') || rawLabels.includes('source-request')) {
        return send(400, { ok: false, error: 'Приватные заявки отправляются через защищённый /api/private-requests' });
      }
      const allowedLabels = new Set(['report', 'appeal']);
      const labels = rawLabels.filter((l) => allowedLabels.has(l));
      if (!title || !rawBody || !labels.length) return send(400, { ok: false, error: 'Некорректные данные заявки' });

      const created = await ghRepoApi(`/repos/${GITHUB_REPO}/issues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, body: `${authorTag}\n\n${rawBody}`, labels }),
      });
      return send(200, { ok: true, number: created.number, html_url: created.html_url });
    }

    if (url.pathname === '/api/comments' && req.method === 'POST') {
      const body = await readJsonBody(req, 256 * 1024);
      const issueNumber = Number(body?.issueNumber || 0);
      const rawBody = String(body?.body || '').trim();
      if (!Number.isInteger(issueNumber) || issueNumber <= 0 || !rawBody) return send(400, { ok: false, error: 'Некорректный комментарий' });

      const created = await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: `${authorTag}\n\n${rawBody}` }),
      });
      return send(200, { ok: true, id: created.id });
    }

    // 10. Linked Staff Decision Endpoint (Ban / Unban / Reject — verified against linked GitHub role!)
    if (url.pathname === '/api/staff/decision' && req.method === 'POST') {
      const actorId = tgUser.linkedGithub || tgUser.login;
      const perms = await resolveAccountPermissions(tgUser);
      if (!perms.canDecideBans) return send(403, { ok: false, error: 'У вашего аккаунта нет прав на выдачу/снятие банов.' });

      const body = await readJsonBody(req, 64 * 1024);
      const tgId = String(body?.telegramId || '').replace(/\D/g, '');
      const cmd = String(body?.command || '').trim().toLowerCase();
      const note = String(body?.note || '').trim();
      const issueNumber = Number(body?.issueNumber || 0);
      if (!/^\d{5,15}$/.test(tgId) || !['/ban', '/unban', '/reject', '/deny', '/approve', '/reopen'].includes(cmd)) {
        return send(400, { ok: false, error: 'Некорректная команда решения' });
      }

      const casePath = `data/cases/${tgId}.json`;
      let { data: latestCase, sha } = await readRepoJsonFile(casePath, null);

      if (!latestCase && cmd === '/unban') {
        if (!perms.canDirectUnban) return send(403, { ok: false, error: 'Недостаточно прав для снятия бана из сторонних баз.' });
        const extInfo = body?.externalInfo || null;
        const nowExt = new Date().toISOString();
        const finalExtNote = note || 'Бан из сторонних баз снят напрямую администратором (без апелляции)';
        const { data: unbansStore, sha: uSha } = await readRepoJsonFile('data/unbans.json', { version: 1, updatedAt: null, entries: {} });
        unbansStore.entries = unbansStore.entries && typeof unbansStore.entries === 'object' ? unbansStore.entries : {};
        unbansStore.entries[tgId] = {
          telegramId: tgId,
          at: nowExt,
          actor: actorId,
          reason: finalExtNote,
          originalReason: String(extInfo?.reason || '').slice(0, 260),
          sources: Array.isArray(extInfo?.sources) ? extInfo.sources.map((s) => s.name || s.id) : [],
        };
        unbansStore.updatedAt = nowExt;
        await writeRepoJsonFile('data/unbans.json', unbansStore, uSha, `chore(judge): direct external /unban ${tgId} by @${actorId} (via Telegram)`);
        await ghRepoApi(`/repos/${GITHUB_REPO}/actions/workflows/judge.yml/dispatches`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main' }),
        }).catch(() => {});
        return send(200, { ok: true, status: 'UNBANNED', createdFromExternal: true, unbans: unbansStore });
      }

      if (!latestCase || !sha) return send(404, { ok: false, error: 'Кейс не найден' });
      if (cmd === '/unban' && latestCase.status === 'BANNED' && !latestCase.activeIssue && !perms.canDirectUnban) {
        return send(403, { ok: false, error: 'Снятие бана напрямую без апелляции доступно только администратору.' });
      }

      const prefix = perms.canManageRoles ? 'ADMIN' : 'MOD';
      const nowIso = new Date().toISOString();
      if (cmd === '/reopen') {
        const wasBanned = latestCase.status === 'BANNED';
        const reopenStatus = wasBanned ? 'APPEALED' : 'PENDING';
        latestCase.status = reopenStatus;
        latestCase.activeIssue = issueNumber > 0 ? {
          number: issueNumber,
          type: wasBanned ? 'appeal' : 'report',
          url: `https://github.com/${GITHUB_REPO}/issues/${issueNumber}`,
          author: latestCase.author || actorId,
          createdAt: nowIso,
          expiresAt: new Date(Date.now() + (wasBanned ? 48 : 24) * 3600_000).toISOString(),
        } : latestCase.activeIssue;
        latestCase.updatedAt = nowIso;
        latestCase.timeline = Array.isArray(latestCase.timeline) ? latestCase.timeline : [];
        latestCase.timeline.push({ eventKey: `tg-reopen-${Date.now()}`, type: `${prefix}_REOPENED`, at: nowIso, actor: actorId, issueNumber: issueNumber || undefined, note: note || 'Обращение переоткрыто через Telegram' });
        await writeRepoJsonFile(casePath, latestCase, sha, `chore(judge): /reopen ${tgId} by @${actorId} (via Telegram)`);
        if (issueNumber > 0) {
          await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: 'open' }) }).catch(() => {});
          await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}/comments`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: `/reopen ${note || 'Переоткрыто через Telegram'}` }) }).catch(() => {});
        }
        return send(200, { ok: true, status: reopenStatus, activeIssue: latestCase.activeIssue, updatedAt: latestCase.updatedAt });
      }
      const wasAppeal = latestCase.status === 'APPEALED' || latestCase.activeIssue?.type === 'appeal';
      const nextStatus = (cmd === '/unban' || (cmd === '/approve' && wasAppeal))
        ? 'UNBANNED'
        : ((cmd === '/ban' || (cmd === '/approve' && !wasAppeal) || (cmd === '/deny' && wasAppeal)) ? 'BANNED' : 'REJECTED');
      const evType = nextStatus === 'UNBANNED'
        ? `${prefix}_UNBANNED`
        : ((cmd === '/deny' && wasAppeal) ? `${prefix}_APPEAL_DENIED` : (nextStatus === 'BANNED' ? `${prefix}_BANNED` : `${prefix}_REJECTED`));

      latestCase.status = nextStatus;
      latestCase.activeIssue = null;
      latestCase.hadPastBan = Boolean(latestCase.hadPastBan || nextStatus === 'BANNED');
      latestCase.updatedAt = new Date().toISOString();
      const verdictEv = {
        eventKey: `tg-staff-${Date.now()}`,
        type: evType,
        at: latestCase.updatedAt,
        actor: actorId,
        note: note || (nextStatus === 'UNBANNED' ? 'Бан снят через Telegram-сессию' : 'Решение вынесено через Telegram-сессию'),
      };
      latestCase.lastVerdict = { ...verdictEv };
      latestCase.timeline = Array.isArray(latestCase.timeline) ? latestCase.timeline : [];
      latestCase.timeline.push(verdictEv);

      await writeRepoJsonFile(casePath, latestCase, sha, `chore(judge): ${cmd} ${tgId} by @${actorId} (via Telegram)`);
      if (issueNumber > 0) {
        const labelMap = { BANNED: 'status:banned', REJECTED: 'status:rejected', UNBANNED: 'status:unbanned' };
        await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}/comments`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body: `${cmd} ${note ? `${note} ` : ''}(вынесено ${actorLabel} через Telegram)` }),
        }).catch(() => {});
        if (labelMap[nextStatus]) {
          await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}/labels`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ labels: [labelMap[nextStatus]] }),
          }).catch(() => {});
        }
        await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: 'closed' }),
        }).catch(() => {});
      }
      await ghRepoApi(`/repos/${GITHUB_REPO}/actions/workflows/judge.yml/dispatches`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main' }),
      }).catch(() => {});

      return send(200, { ok: true, status: nextStatus, lastVerdict: verdictEv, updatedAt: latestCase.updatedAt });
    }


    // 10b. Main Admin Complete Case Erasure (strictly perms.canManageRoles!)
    if (url.pathname === '/api/admin/delete-case' && req.method === 'POST') {
      const actorId = tgUser.linkedGithub || tgUser.login;
      const perms = await resolveAccountPermissions(tgUser);
      if (!perms.canManageRoles) return send(403, { ok: false, error: 'Полное удаление обращений доступно только главному администратору.' });
      const body = await readJsonBody(req, 32 * 1024);
      const tgId = String(body?.telegramId || '').replace(/\D/g, '');
      const folderRel = String(body?.evidenceFolder || '').trim();
      const issueNumber = Number(body?.issueNumber || 0);
      if (!/^\d{5,15}$/.test(tgId)) return send(400, { ok: false, error: 'Некорректный Telegram ID' });

      // 1. Delete data/cases/<tgId>.json
      try {
        const cf = await ghRepoApi(`/repos/${GITHUB_REPO}/contents/data/cases/${tgId}.json`);
        if (cf?.sha) {
          await ghRepoApi(`/repos/${GITHUB_REPO}/contents/data/cases/${tgId}.json`, {
            method: 'DELETE', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: `chore(admin): delete case ${tgId} by @${actorId}`, sha: cf.sha, branch: 'main' }),
          });
        }
      } catch {}

      // 2. Delete evidence folder contents
      if (folderRel && /^evidence\/[a-z0-9_-]{2,32}\/[0-9]{5,15}(?:_[A-Za-z0-9_]{1,64})?$/.test(folderRel)) {
        try {
          const items = await ghRepoApi(`/repos/${GITHUB_REPO}/contents/${folderRel}`);
          for (const it of (Array.isArray(items) ? items : [])) {
            if (it?.type === 'file' && it.path && it.sha) {
              await ghRepoApi(`/repos/${GITHUB_REPO}/contents/${it.path}`, {
                method: 'DELETE', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: `chore(admin): purge evidence ${it.name} for ${tgId}`, sha: it.sha, branch: 'main' }),
              }).catch(() => {});
            }
          }
        } catch {}
      }

      // 3. Close & label Issue as status:deleted
      if (issueNumber > 0) {
        await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}/comments`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body: `/delete Удалено главным администратором @${actorId} через Telegram` }),
        }).catch(() => {});
        await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state: 'closed', labels: ['status:deleted'] }),
        }).catch(() => {});
      }

      await ghRepoApi(`/repos/${GITHUB_REPO}/actions/workflows/judge.yml/dispatches`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main' }),
      }).catch(() => {});

      return send(200, { ok: true, deletedId: tgId });
    }


    // 10c. Main Admin Atomic Mass Unban (`data/unbans.json` in 1 commit!)
    if (url.pathname === '/api/admin/bulk-unban' && req.method === 'POST') {
      const actorId = tgUser.linkedGithub || tgUser.login;
      const perms = await resolveAccountPermissions(tgUser);
      if (!perms.canBulkUnban) return send(403, { ok: false, error: 'Недостаточно прав для массового разбана.' });
      const body = await readJsonBody(req, 2 * 1024 * 1024);
      const items = Array.isArray(body?.items) ? body.items : (Array.isArray(body?.telegramIds) ? body.telegramIds.map((id) => ({ telegramId: id })) : []);
      const reason = String(body?.reason || '').trim() || 'Массовый разбан администратором';
      const nowBulk = new Date().toISOString();

      const { data: unbansStore, sha } = await readRepoJsonFile('data/unbans.json', { version: 1, updatedAt: null, entries: {} });
      unbansStore.entries = unbansStore.entries && typeof unbansStore.entries === 'object' ? unbansStore.entries : {};
      let count = 0;
      for (const it of items) {
        const cid = String(typeof it === 'object' ? it?.telegramId : it).replace(/\D/g, '');
        if (!/^\d{5,15}$/.test(cid)) continue;
        unbansStore.entries[cid] = {
          telegramId: cid,
          at: nowBulk,
          actor: actorId,
          reason,
          originalReason: String(it?.originalReason || '').slice(0, 260),
          sources: Array.isArray(it?.sources) ? it.sources.slice(0, 8) : [],
        };
        count += 1;
      }
      unbansStore.updatedAt = nowBulk;
      await writeRepoJsonFile('data/unbans.json', unbansStore, sha, `chore(judge): bulk /unban ${count} IDs by @${actorId}`);
      await ghRepoApi(`/repos/${GITHUB_REPO}/actions/workflows/judge.yml/dispatches`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main' }),
      }).catch(() => {});
      return send(200, { ok: true, count, unbans: unbansStore });
    }


    if (url.pathname === '/api/staff/edit-verdict-comment' && req.method === 'POST') {
      const actorId = tgUser.linkedGithub || tgUser.login;
      const perms = await resolveAccountPermissions(tgUser);
      if (!perms.canEditVerdictComment) return send(403, { ok: false, error: 'Нет прав на редактирование комментария к решению.' });
      const body = await readJsonBody(req, 32 * 1024);
      const tgId = String(body?.telegramId || '').replace(/\D/g, '');
      const newNote = String(body?.note || '').trim();
      const nowEdit = new Date().toISOString();
      const casePath = `data/cases/${tgId}.json`;
      const { data: latestCase, sha } = await readRepoJsonFile(casePath, null);
      let savedLastVerdict = null;
      if (latestCase && sha) {
        const tl = Array.isArray(latestCase.timeline) ? latestCase.timeline : [];
        let patchedEv = null;
        for (let i = tl.length - 1; i >= 0; i -= 1) {
          if (tl[i] && /^((ADMIN|MOD|AUTO)_(BANNED|REJECTED|UNBANNED|APPEAL_DENIED))$/.test(tl[i].type || '')) {
            tl[i].note = newNote;
            tl[i].editedBy = actorId;
            tl[i].editedAt = nowEdit;
            patchedEv = tl[i];
            break;
          }
        }
        if (!patchedEv) {
          patchedEv = {
            eventKey: `verdict-note-${Date.now()}`,
            type: latestCase.status === 'BANNED' ? 'ADMIN_BANNED' : (latestCase.status === 'UNBANNED' ? 'ADMIN_UNBANNED' : 'ADMIN_REJECTED'),
            at: nowEdit,
            actor: actorId,
            note: newNote,
            editedBy: actorId,
            editedAt: nowEdit,
          };
          tl.push(patchedEv);
        }
        latestCase.timeline = tl;
        latestCase.lastVerdict = { ...patchedEv };
        savedLastVerdict = latestCase.lastVerdict;
        latestCase.updatedAt = nowEdit;
        await writeRepoJsonFile(casePath, latestCase, sha, `chore(judge): edit verdict note for ${tgId} by @${actorId}`);
      }
      const { data: unbansStore, sha: uSha } = await readRepoJsonFile('data/unbans.json', null);
      if (unbansStore?.entries?.[tgId] && uSha) {
        unbansStore.entries[tgId].reason = newNote;
        unbansStore.updatedAt = nowEdit;
        await writeRepoJsonFile('data/unbans.json', unbansStore, uSha, `chore(judge): edit unban note for ${tgId} by @${actorId}`);
      }
      await ghRepoApi(`/repos/${GITHUB_REPO}/actions/workflows/judge.yml/dispatches`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main' }),
      }).catch(() => {});
      return send(200, { ok: true, updatedAt: nowEdit, lastVerdict: savedLastVerdict });
    }

    if (url.pathname === '/api/staff/reporters' && req.method === 'POST') {
      const actorId = tgUser.linkedGithub || tgUser.login;
      const perms = await resolveAccountPermissions(tgUser);
      if (!perms.canDecideBans && !perms.canManageRoles) {
        return send(403, { ok: false, error: 'Недостаточно прав для редактирования заявителей.' });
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
        return send(400, { ok: false, error: 'Некорректные данные заявителя' });
      }
      const casePath = `data/cases/${tgId}.json`;
      const { data: latestCase, sha } = await readRepoJsonFile(casePath, null);
      if (!latestCase || !sha) return send(404, { ok: false, error: 'Кейс не найден' });
      const nowRep = new Date().toISOString();
      const curReps = Array.isArray(latestCase.reporters) && latestCase.reporters.length
        ? latestCase.reporters.slice()
        : (latestCase.author ? [latestCase.author] : []);
      const removedSet = new Set((Array.isArray(latestCase.reportersRemoved) ? latestCase.reportersRemoved : []).map((x) => String(x).toLowerCase()));
      let nextReps = curReps.slice();
      const tl = Array.isArray(latestCase.timeline) ? latestCase.timeline : [];
      if (action === 'add') {
        for (const t of cleanTokens) {
          removedSet.delete(t.toLowerCase());
          if (!nextReps.some((r) => String(r).toLowerCase() === t.toLowerCase())) {
            nextReps.push(t);
            tl.push({ eventKey: `tg-rep-add-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, type: 'REPORTER_ADDED', at: nowRep, actor: actorId, targetReporter: t, note: `Указан заявитель: ${t}` });
          }
        }
      } else {
        const rmLow = new Set(cleanTokens.map((x) => x.toLowerCase()));
        nextReps = nextReps.filter((r) => !rmLow.has(String(r).toLowerCase()));
        for (const t of cleanTokens) {
          removedSet.add(t.toLowerCase());
          tl.push({ eventKey: `tg-rep-rm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, type: 'REPORTER_REMOVED', at: nowRep, actor: actorId, targetReporter: t, note: `Убран заявитель: ${t}` });
        }
      }
      latestCase.reporters = nextReps;
      latestCase.reportersRemoved = Array.from(removedSet);
      latestCase.timeline = tl;
      latestCase.updatedAt = nowRep;
      await writeRepoJsonFile(casePath, latestCase, sha, `chore(judge): ${action} reporters for ${tgId} by @${actorId} (via Telegram)`);
      await ghRepoApi(`/repos/${GITHUB_REPO}/actions/workflows/judge.yml/dispatches`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main' }),
      }).catch(() => {});
      return send(200, { ok: true, reporters: nextReps, updatedAt: nowRep });
    }

    // 11. Linked Admin Roles & Config Endpoints (verified against linked GitHub role!)
    if (url.pathname === '/api/admin/update-roles' && req.method === 'POST') {
      const actorId = tgUser.linkedGithub || tgUser.login;
      const perms = await resolveAccountPermissions(tgUser);
      const body = await readJsonBody(req, 128 * 1024);
      const { data: currentRoles, sha } = await readRepoJsonFile('data/roles.json', {});
      const op = String(body?.op || '');
      let nextRoles = { ...currentRoles };

      if (op === 'replace_full') {
        if (!perms.canManageRoles) return send(403, { ok: false, error: 'Нет прав на конструктор ролей' });
        nextRoles = { ...body.rolesPayload, owner: currentRoles.owner || 'DonMatteoVPN' };
      } else if (op === 'assign' || op === 'unassign') {
        const target = String(body?.targetLogin || '').replace(/^@+/, '').trim();
        const roleId = String(body?.roleId || '').toLowerCase();
        if (!target || target.toLowerCase() === String(currentRoles.owner || 'DonMatteoVPN').toLowerCase()) {
          return send(400, { ok: false, error: 'Недопустимый логин' });
        }
        const allowedByReq = Boolean(body?.fromRoleRequest && perms.canApproveRoleRequests && roleId !== 'admin');
        if (op === 'assign' && !perms.canManageRoles && !perms.assignableRoles.includes(roleId) && !allowedByReq) {
          return send(403, { ok: false, error: 'Нет прав выдавать эту роль' });
        }
        nextRoles.assignments = { ...(currentRoles.assignments || {}) };
        for (const k of Object.keys(nextRoles.assignments)) { if (k.toLowerCase() === target.toLowerCase()) delete nextRoles.assignments[k]; }
        if (op === 'assign') nextRoles.assignments[target] = roleId;
      } else {
        return send(400, { ok: false, error: 'Неизвестная операция' });
      }

      await writeRepoJsonFile('data/roles.json', nextRoles, sha, String(body?.commitMessage || `chore(roles): update by @${actorId} via Telegram`));
      return send(200, { ok: true, roles: nextRoles });
    }

    if (url.pathname === '/api/admin/update-config' && req.method === 'POST') {
      const actorId = tgUser.linkedGithub || tgUser.login;
      const perms = await resolveAccountPermissions(tgUser);
      const body = await readJsonBody(req, 128 * 1024);
      const { data: currentCfg, sha } = await readRepoJsonFile('data/config.json', {});
      const nextCfg = { ...currentCfg };

      if (body.categories !== undefined) {
        if (!perms.canManageCategories) return send(403, { ok: false, error: 'Нет прав на категории' });
        nextCfg.categories = body.categories;
      }
      if (body.externalSources !== undefined) {
        if (!perms.canManageSources && !(body?.fromSourceRequest && perms.canApproveSourceRequests)) return send(403, { ok: false, error: 'Нет прав на внешние списки' });
        nextCfg.externalSources = body.externalSources;
      }
      if (body.governance !== undefined || body.notificationBotUrl !== undefined || body.mandatoryNotifications !== undefined || body.telegramAuthUrl !== undefined || body.githubClientId !== undefined) {
        if (!perms.canManageSettings) return send(403, { ok: false, error: 'Нет прав на настройки' });
        for (const k of ['governance', 'notificationBotUrl', 'mandatoryNotifications', 'githubClientId', 'oauthWorkerUrl', 'telegramAuthUrl', 'telegramBotUsername', 'telegramMiniAppEnabled']) {
          if (body[k] !== undefined) nextCfg[k] = k === 'governance' ? { ...(currentCfg.governance || {}), ...body.governance } : body[k];
        }
      }

      await writeRepoJsonFile('data/config.json', nextCfg, sha, String(body?.commitMessage || `chore(config): update by @${actorId} via Telegram`));
      return send(200, { ok: true, config: nextCfg });
    }

    // 11b. Trigger Manual External Blacklist Sync (all sources or single sourceId)
    if (url.pathname === '/api/admin/sync-sources' && req.method === 'POST') {
      const actorId = tgUser.linkedGithub || tgUser.login;
      const perms = await resolveAccountPermissions(tgUser);
      if (!perms.canApproveSourceRequests && !perms.canManageRoles) {
        return send(403, { ok: false, error: 'Синхронизация доступна только проверяющим заявки на базы и главному администратору' });
      }
      const body = await readJsonBody(req, 32 * 1024);
      const sourceId = String(body?.sourceId || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      const forceFlag = body?.force === false ? 'false' : 'true';

      // Primary path: dispatch GitHub Actions sync-upstream.yml workflow (rebuilds all feeds & index)
      try {
        await ghRepoApi(`/repos/${GITHUB_REPO}/actions/workflows/sync-upstream.yml/dispatches`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ref: 'main',
            inputs: { source_id: sourceId, force: forceFlag },
          }),
        });
        return send(200, {
          ok: true,
          mode: 'workflow',
          sourceId: sourceId || 'all',
          triggeredBy: actorId,
        });
      } catch (dispatchErr) {
        // Fallback if token lacks Actions dispatch scope: fetch source(s) directly & update feeds/external-sources.json!
        try {
          const { data: cfg } = await readRepoJsonFile('data/config.json', {});
          const sources = Array.isArray(cfg?.externalSources) ? cfg.externalSources : [];
          const { data: prevExt, sha: extSha } = await readRepoJsonFile('feeds/external-sources.json', { sources: [], entries: {} });
          const prevById = new Map((Array.isArray(prevExt?.sources) ? prevExt.sources : []).map((s) => [String(s.id || '').toLowerCase(), s]));
          const nowIso = new Date().toISOString();
          const combined = new Map();
          const reports = [];

          const restorePrev = (sid, sname) => {
            let cnt = 0;
            for (const [id, entry] of Object.entries(prevExt?.entries || {})) {
              const hit = (entry.sources || []).find((s) => String(s.id || '').toLowerCase() === sid);
              if (!hit) continue;
              cnt += 1;
              const item = { id: sid, name: sname, reason: hit.reason || entry.reason || `Бан из ${sname}` };
              if (!combined.has(id)) combined.set(id, { reason: item.reason, sources: [item] });
              else {
                const cur = combined.get(id);
                if (!cur.sources.some((s) => s.id === sid)) cur.sources.push(item);
              }
            }
            return cnt;
          };

          const parseRaw = (rawText, sname) => {
            const defReason = `Бан из ${sname}`;
            const map = new Map();
            const t = String(rawText || '').trim();
            if (!t) return map;
            if (t.startsWith('{') || t.startsWith('[')) {
              try {
                const parsed = JSON.parse(t.replace(/^\uFEFF/, ''));
                const add = (idRaw, rRaw) => {
                  const id = String(idRaw || '').replace(/\D/g, '');
                  if (!/^\d{5,15}$/.test(id)) return;
                  const r = String(rRaw || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180) || defReason;
                  if (!map.has(id)) map.set(id, r);
                };
                if (Array.isArray(parsed)) parsed.forEach((it) => (typeof it === 'object' && it) ? add(it.telegramId || it.telegram_id || it.id, it.reason || it.note) : add(it, ''));
                else if (Array.isArray(parsed?.entries)) parsed.entries.forEach((e) => e && add(e.telegramId || e.telegram_id || e.id, e.reason || e.summary));
                else if (Array.isArray(parsed?.ids)) parsed.ids.forEach((id) => add(id, ''));
                else if (parsed && typeof parsed === 'object') Object.entries(parsed).forEach(([k, v]) => /^\d{5,15}$/.test(k) && add(k, typeof v === 'string' ? v : v?.reason));
                return map;
              } catch {}
            }
            for (const line of t.split(/\r?\n/)) {
              const s = line.trim();
              if (!s || s.startsWith('#') || s.startsWith('//')) continue;
              const m = s.match(/^["']?(\d{5,15})["']?(?:\s*(?:#|[-—|:;,]|\s)\s*(.*))?$/);
              if (m && !map.has(m[1])) {
                const r = String(m[2] || '').replace(/^#+\s*/, '').replace(/^["']|["']$/g, '').replace(/\s+/g, ' ').trim().slice(0, 180) || defReason;
                map.set(m[1], r);
              }
            }
            return map;
          };

          for (const src of sources) {
            const sid = String(src.id || 'ext').toLowerCase().replace(/[^a-z0-9_-]/g, '');
            const sname = String(src.name || sid);
            const prevRep = prevById.get(sid);
            if (src.enabled === false) {
              reports.push({ id: sid, name: sname, url: src.url, repoUrl: src.repoUrl || '', author: String(src.author || ''), contact: String(src.contact || ''), enabled: false, status: 'disabled', count: 0, syncedAt: prevRep?.syncedAt || null });
              continue;
            }
            if (sourceId && sid !== sourceId && prevRep) {
              const c = restorePrev(sid, sname);
              reports.push({ id: sid, name: sname, url: src.url, repoUrl: src.repoUrl || '', author: String(src.author || ''), contact: String(src.contact || ''), enabled: true, status: prevRep.status || 'ok', count: c, syncedAt: prevRep.syncedAt || null });
              continue;
            }
            let fetchUrl = String(src.url || '').trim();
            const ghBlob = fetchUrl.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
            if (ghBlob) fetchUrl = `https://raw.githubusercontent.com/${ghBlob[1]}/${ghBlob[2]}/${ghBlob[3]}`;
            try {
              const ctrl = new AbortController();
              const tmr = setTimeout(() => ctrl.abort(), 7000);
              const r = await fetch(fetchUrl, { signal: ctrl.signal, headers: { 'User-Agent': 'DonMatteo-TG-Sync/6.7.65', 'Cache-Control': 'no-cache' } });
              clearTimeout(tmr);
              if (!r.ok) throw new Error(`HTTP ${r.status}`);
              const map = parseRaw(await r.text(), sname);
              for (const [id, reason] of map.entries()) {
                if (!combined.has(id)) combined.set(id, { reason, sources: [{ id: sid, name: sname, reason }] });
                else {
                  const cur = combined.get(id);
                  if (!cur.sources.some((s) => s.id === sid)) cur.sources.push({ id: sid, name: sname, reason });
                }
              }
              reports.push({ id: sid, name: sname, url: src.url, repoUrl: src.repoUrl || '', author: String(src.author || ''), contact: String(src.contact || ''), enabled: true, status: 'ok', count: map.size, syncedAt: nowIso });
            } catch (fe) {
              const c = restorePrev(sid, sname);
              reports.push({ id: sid, name: sname, url: src.url, repoUrl: src.repoUrl || '', author: String(src.author || ''), contact: String(src.contact || ''), enabled: true, status: 'error', error: fe.message, count: c, syncedAt: prevRep?.syncedAt || null });
            }
          }

          const entriesObj = {};
          for (const id of Array.from(combined.keys()).sort((a, b) => Number(a) - Number(b))) entriesObj[id] = combined.get(id);
          const nextExt = { generatedAt: nowIso, totalUnique: combined.size, sources: reports, entries: entriesObj };
          await writeRepoJsonFile('feeds/external-sources.json', nextExt, extSha, `chore(sync): manual sync ${sourceId || 'all'} by @${actorId} via Telegram`);
          return send(200, { ok: true, mode: 'direct', sourceId: sourceId || 'all', totalUnique: combined.size, syncedAt: nowIso });
        } catch (fallbackErr) {
          return send(500, { ok: false, error: `Ошибка запуска синхронизации: ${dispatchErr.message} (fallback: ${fallbackErr.message})` });
        }
      }
    }

    // 11c. Manage Incoming Requests (close, reopen, archive, delete, status labels) via server token
    if (url.pathname === '/api/admin/manage-request' && req.method === 'POST') {
      const perms = await resolveAccountPermissions(tgUser);
      const body = await readJsonBody(req, 32 * 1024);
      const issueNumber = Number(body?.issueNumber || 0);
      const kind = String(body?.kind || '').trim().toLowerCase();
      if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
        return send(400, { ok: false, error: 'Некорректный номер заявки' });
      }
      const allowed = kind === 'role-request'
        ? Boolean(perms.canApproveRoleRequests || perms.canManageRoles)
        : (kind === 'source-request'
          ? Boolean(perms.canApproveSourceRequests || perms.canManageSources || perms.canManageRoles)
          : Boolean(perms.canApproveRoleRequests || perms.canApproveSourceRequests || perms.canManageRoles));
      if (!allowed) {
        return send(403, { ok: false, error: 'Нет прав на управление этой заявкой' });
      }

      const ALLOWED_STATUS_LABELS = new Set([
        'status:needs-revision',
        'status:clarification',
        'status:resubmitted',
        'status:archived',
        'status:deleted',
        'status:rejected',
        'status:approved',
      ]);
      const addLabels = (Array.isArray(body?.addLabels) ? body.addLabels : [])
        .map((l) => String(l || '').trim().toLowerCase())
        .filter((l) => ALLOWED_STATUS_LABELS.has(l));
      const removeLabels = (Array.isArray(body?.removeLabels) ? body.removeLabels : [])
        .map((l) => String(l || '').trim().toLowerCase())
        .filter((l) => ALLOWED_STATUS_LABELS.has(l));

      if (addLabels.length) {
        await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}/labels`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ labels: addLabels }),
        });
      }
      for (const lbl of removeLabels) {
        await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}/labels/${encodeURIComponent(lbl)}`, {
          method: 'DELETE',
        }).catch(() => {});
      }

      const nextState = body?.state === 'open' || body?.state === 'closed' ? body.state : null;
      const stateReason = body?.stateReason === 'completed' || body?.stateReason === 'not_planned' ? body.stateReason : undefined;
      if (nextState) {
        await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state: nextState, ...(stateReason ? { state_reason: stateReason } : {}) }),
        });
      }

      return send(200, { ok: true, issueNumber, state: nextState, addLabels, removeLabels });
    }

    // 11d. Allow applicant to resubmit their OWN previously rejected source/role request in the SAME issue
    if (url.pathname === '/api/requests/resubmit' && req.method === 'POST') {
      const actorId = String(tgUser.linkedGithub || tgUser.login || '').trim().toLowerCase();
      const perms = await resolveAccountPermissions(tgUser);
      const body = await readJsonBody(req, 16 * 1024);
      const issueNumber = Number(body?.issueNumber || 0);
      if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
        return send(400, { ok: false, error: 'Некорректный номер заявки' });
      }
      const iss = await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}`);
      if (!iss || iss.pull_request) return send(404, { ok: false, error: 'Заявка не найдена' });
      const labels = (iss.labels || []).map((l) => String(l?.name || '').toLowerCase());
      const isSource = labels.includes('source-request');
      const isRole = labels.includes('role-request');
      if (!isSource && !isRole) return send(400, { ok: false, error: 'Это не заявка' });
      const markerRx = isRole ? /<!--\s*DM_ROLE_REQUEST\s*([\s\S]*?)\s*-->/ : /<!--\s*DM_SOURCE_REQUEST\s*([\s\S]*?)\s*-->/;
      let applicantLow = String(iss.user?.login || '').toLowerCase();
      const m = String(iss.body || '').match(markerRx);
      if (m) { try { const p = JSON.parse(m[1]); if (p?.applicant) applicantLow = String(p.applicant).toLowerCase(); } catch {} }
      const isOwner = Boolean(actorId && applicantLow === actorId);
      const isStaff = isSource ? Boolean(perms.canApproveSourceRequests || perms.canManageSources) : Boolean(perms.canApproveRoleRequests || perms.canManageRoles);
      if (!isOwner && !isStaff) {
        return send(403, { ok: false, error: 'Повторно подать эту заявку может только её автор или проверяющий' });
      }
      await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}/labels`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ labels: ['status:resubmitted'] }),
      });
      for (const lbl of ['status:rejected', 'status:archived', 'status:needs-revision', 'status:clarification']) {
        await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}/labels/${encodeURIComponent(lbl)}`, { method: 'DELETE' }).catch(() => {});
      }
      await ghRepoApi(`/repos/${GITHUB_REPO}/issues/${issueNumber}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: 'open' }),
      });
      return send(200, { ok: true, issueNumber, state: 'open', resubmitted: true });
    }

    // 12. Save & Test Telegram Notifications
    if (url.pathname === '/api/notifications/save' && req.method === 'POST') {
      const body = await readJsonBody(req, 64 * 1024);
      const chatId = String(body?.chatId || tgUser.id).trim();
      if (!/^-?\d{5,20}$/.test(chatId)) return send(400, { ok: false, error: 'Некорректный Chat ID' });

      const { data: store, sha } = await readRepoJsonFile('data/notifications.json', { subscribers: {} });
      store.subscribers = store.subscribers || {};
      const key = tgUser.linkedGithub || tgUser.login;
      const entry = {
        login: key,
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
        },
        categories: Array.isArray(body?.categories) ? body.categories.map((c) => sanitizeSlug(c)) : [],
        watchedIds: Array.isArray(body?.watchedIds) ? body.watchedIds.map((x) => String(x).replace(/\D/g, '')).filter((x) => /^\d{5,15}$/.test(x)) : [],
        updatedAt: new Date().toISOString(),
      };
      store.subscribers[key] = entry;
      await writeRepoJsonFile('data/notifications.json', store, sha, `chore(notify): save Telegram prefs for ${key}`);
      return send(200, { ok: true, prefs: entry });
    }

    if (url.pathname === '/api/notifications/test' && req.method === 'POST') {
      const body = await readJsonBody(req, 16 * 1024);
      const chatId = String(body?.chatId || tgUser.id).trim();
      if (!/^-?\d{5,20}$/.test(chatId)) return send(400, { ok: false, error: 'Некорректный Chat ID' });
      const isPrivate = /^\d+$/.test(chatId);
      await tgBotApi('sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: `<b>Тест уведомлений — DonMatteo VPN Blacklist</b>\n━━━━━━━━━━━━━━━━━━━━\nПользователь: <b>${tgUser.displayName}</b>${tgUser.linkedGithub ? ` (GitHub: <code>@${tgUser.linkedGithub}</code>)` : ''}\nTelegram OIDC и Mini App работают корректно.`,
        reply_markup: {
          inline_keyboard: [
            isPrivate
              ? [{ text: 'Открыть в Mini App', web_app: { url: `${PORTAL_URL}/?v=6.7.65#/feed` } }]
              : [{ text: 'Открыть портал ↗', url: `${PORTAL_URL}/#/feed` }],
          ],
        },
      });
      return send(200, { ok: true });
    }

    return send(404, { ok: false, error: `Not found: ${req.method} ${url.pathname}` });
  } catch (err) {
    console.error('[ERR]', req.method, url.pathname, err.message);
    return send(500, { ok: false, error: err.message || 'Server error' });
  }
}

export default handleRequest;

if (!IS_SERVERLESS) {
  const server = http.createServer(handleRequest);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[DonMatteo TG OIDC + Mini App v6.7.65] Listening on :${PORT} | Base: ${STATIC_PUBLIC_BASE || 'auto'} | CORS: ${ALLOWED_CORS_ORIGIN}`);
    configureBotMenuButton();
    startBotPollingLoop();
  });
}
