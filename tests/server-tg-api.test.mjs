import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const TG_SERVER_DIR = path.join(REPO_ROOT, 'telegram-miniapp-server');
const JWT_SECRET = 'test-tg-secret-700';

function b64url(input) {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function signJwt(payload) {
  const h = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const p = b64url(JSON.stringify({ ...payload, iat: now, exp: now + 3600 }));
  const s = b64url(crypto.createHmac('sha256', JWT_SECRET).update(`${h}.${p}`).digest());
  return `${h}.${p}.${s}`;
}

async function getFreePort() {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
  });
}

let mockGhServer;
let mockFiles = new Map();
let dispatchedWorkflows = [];
let mockTgServer;
let mockTgBaseUrl;
let mockTgSent = [];
let webhookServer;
let webhookReceived = [];
let webhookUrl;
let tgProc;
let baseUrl;
let adminTok;
let memberTok;
let srcMgrTok;

before(async () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/config.json'), 'utf8'));
  const roles = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/roles.json'), 'utf8'));
  roles.roleDefinitions.push({
    id: 'src_mgr',
    name: 'Source Manager',
    canManageSources: true,
  });
  roles.assignments = { ...(roles.assignments || {}), DonMatteoVPN: 'admin', src_mgr_user: 'src_mgr' };

  const putSeed = (p, obj) => {
    const text = JSON.stringify(obj, null, 2);
    mockFiles.set(p, { content: text, sha: crypto.createHash('sha1').update(text).digest('hex') });
  };
  putSeed('data/config.json', cfg);
  putSeed('data/roles.json', roles);
  putSeed('data/links.json', {
    version: 1,
    byGithub: {
      DonMatteoVPN: { telegramId: '200000001' },
      qa_member: { telegramId: '200000002' },
      src_mgr_user: { telegramId: '200000003' },
    },
    byTelegram: {
      '200000001': 'DonMatteoVPN',
      '200000002': 'qa_member',
      '200000003': 'src_mgr_user',
    },
  });
  putSeed('data/users.json', { bans: {} });
  putSeed('data/notifications.json', { subscribers: {} });
  putSeed('data/index.json', {
    stats: {},
    cases: [{ telegramId: '711222333', status: 'BANNED', usernames: ['tg_scam_test'], summary: 'TG lookup ban test', banCount: 1 }],
  });
  putSeed('feeds/external-sources.json', {
    entries: {
      '822333444': {
        reason: '@ext_scam_handle https://t.me/c/2941121338/98424/367252 скам',
        trustTier: 'unverified',
        sourceCount: 1,
        sources: [{ id: 'bedolaga', name: 'BEDOLAGA', trustTier: 'unverified' }],
      },
    },
  });
  putSeed('data/unbans.json', {
    entries: {
      '833444555': { scope: 'all', unbanReasonType: 'acquitted', reason: 'Ошибка доказана' },
    },
  });
  putSeed('data/forum/index.json', { version: 1, updatedAt: new Date().toISOString(), nextTopicId: 1, nextPostId: 1, topics: [] });

  mockGhServer = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const bodyStr = Buffer.concat(chunks).toString('utf8');
      const send = (st, obj) => {
        res.writeHead(st, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(obj));
      };
      if (u.pathname === '/user') {
        return send(200, { login: 'DonMatteoVPN', id: 1, avatar_url: '' });
      }
      const mCont = u.pathname.match(/^\/repos\/[^/]+\/[^/]+\/contents\/(.+)$/);
      if (mCont) {
        const rel = decodeURIComponent(mCont[1]);
        if (req.method === 'GET') {
          const hit = mockFiles.get(rel);
          if (!hit) return send(404, { message: 'Not Found' });
          return send(200, {
            type: 'file',
            path: rel,
            sha: hit.sha,
            encoding: 'base64',
            content: Buffer.from(hit.content, 'utf8').toString('base64'),
          });
        }
        if (req.method === 'PUT') {
          const p = JSON.parse(bodyStr || '{}');
          const content = Buffer.from(p.content || '', 'base64').toString('utf8');
          const sha = crypto.createHash('sha1').update(content + Date.now()).digest('hex');
          mockFiles.set(rel, { content, sha });
          return send(200, { content: { path: rel, sha } });
        }
      }
      if (u.pathname.includes('/actions/workflows/') && req.method === 'POST') {
        let parsed = {};
        try { parsed = JSON.parse(bodyStr || '{}'); } catch {}
        dispatchedWorkflows.push({ path: u.pathname, body: parsed });
        res.writeHead(204);
        return res.end();
      }
      if (u.pathname.endsWith('/issues')) return send(200, []);
      return send(404, { message: `Unhandled mock route: ${req.method} ${u.pathname}` });
    });
  });

  const mockPort = await getFreePort();
  await new Promise((r) => mockGhServer.listen(mockPort, '127.0.0.1', r));

  mockTgServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      let parsed = {};
      try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch {}
      mockTgSent.push({ url: req.url, body: parsed });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, result: { message_id: mockTgSent.length } }));
    });
  });
  const mockTgPort = await getFreePort();
  mockTgBaseUrl = `http://127.0.0.1:${mockTgPort}`;
  await new Promise((r) => mockTgServer.listen(mockTgPort, '127.0.0.1', r));

  webhookServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      webhookReceived.push({ headers: req.headers, bodyStr: Buffer.concat(chunks).toString('utf8') });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  const whPort = await getFreePort();
  await new Promise((r) => webhookServer.listen(whPort, '127.0.0.1', r));
  webhookUrl = `http://127.0.0.1:${whPort}/hook`;

  const tgPort = await getFreePort();
  baseUrl = `http://127.0.0.1:${tgPort}`;
  tgProc = spawn('node', ['server.mjs'], {
    cwd: TG_SERVER_DIR,
    env: {
      ...process.env,
      PORT: String(tgPort),
      PUBLIC_BASE_URL: baseUrl,
      GITHUB_API_BASE: `http://127.0.0.1:${mockPort}`,
      TELEGRAM_BOT_TOKEN: '654321:MOCK_TG_TOKEN',
      TELEGRAM_WEBHOOK_SECRET: 'tg_hook_secret_v7',
      TELEGRAM_API_BASE: `http://127.0.0.1:${mockTgPort}`,
      GITHUB_REPO_TOKEN: 'mock-repo-token',
      GITHUB_REPO: 'DonMatteoVPN/DonMatteo-VPN-Blacklist',
      JWT_SECRET,
      ENABLE_BOT_POLLING: 'false',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let ready = false;
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${baseUrl}/health`);
      if (r.ok) { ready = true; break; }
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  assert.ok(ready, 'telegram-miniapp-server failed to start');

  adminTok = signJwt({ id: '200000001', login: 'tg:200000001', username: 'DonMatteoVPN', displayName: 'DonMatteoVPN' });
  memberTok = signJwt({ id: '200000002', login: 'tg:200000002', username: 'qa_member', displayName: 'QA Member' });
  srcMgrTok = signJwt({ id: '200000003', login: 'tg:200000003', username: 'src_mgr_user', displayName: 'Src Mgr' });
});

after(() => {
  if (tgProc) tgProc.kill('SIGTERM');
  if (mockGhServer) mockGhServer.close();
  if (mockTgServer) mockTgServer.close();
  if (webhookServer) webhookServer.close();
});

async function api(p, { method = 'GET', token = '', body, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${p}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch {}
  return { status: res.status, data, headers: res.headers };
}

test('telegram-miniapp-server has zero imports outside its own directory', () => {
  const files = ['server.mjs', 'lib/forum-core.mjs', 'lib/forum-handler.mjs', 'lib/bot-lookup.mjs'];
  for (const f of files) {
    const src = fs.readFileSync(path.join(TG_SERVER_DIR, f), 'utf8');
    for (const m of src.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)) {
      const spec = m[1];
      assert.ok(!spec.includes('../vps-docker') && !spec.includes('../scripts') && !spec.includes('../site'), `Forbidden cross-dir import ${spec} in ${f}`);
      if (!spec.startsWith('node:')) {
        assert.ok(spec.startsWith('./'), `External package import ${spec} forbidden in ${f}`);
      }
    }
  }
});

test('VERCEL=1 serverless cold-start import & /health succeed without TDZ ReferenceError', async () => {
  const script = `
    import handler from './api/index.mjs';
    const req = { method: 'GET', url: '/health', headers: { host: 'serverless.test' } };
    let statusCode = 0;
    let body = '';
    const res = {
      writeHead(code) { statusCode = code; },
      end(chunk) { body += chunk || ''; },
    };
    await handler(req, res);
    process.stdout.write(JSON.stringify({ statusCode, body: JSON.parse(body) }));
  `;
  const result = await new Promise((resolve, reject) => {
    const child = spawn('node', ['--input-type=module', '-e', script], {
      cwd: TG_SERVER_DIR,
      env: {
        ...process.env,
        VERCEL: '1',
        PUBLIC_BASE_URL: 'https://serverless.test',
        TELEGRAM_BOT_TOKEN: '654321:MOCK_VERCEL',
        TELEGRAM_API_BASE: mockTgBaseUrl,
        JWT_SECRET,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, out, err }));
  });
  assert.equal(result.code, 0, `VERCEL=1 cold start failed (exit ${result.code}): ${result.err}`);
  const parsed = JSON.parse(result.out);
  assert.equal(parsed.statusCode, 200);
  assert.equal(parsed.body.ok, true);
  assert.equal(parsed.body.runtime, 'serverless');
  assert.equal(parsed.body.webhookSecretProtected, true);
});

test('VPS webhook mode registers setWebhook with secret_token on /bot/setup', async () => {
  mockTgSent = [];
  const whPort = await getFreePort();
  const whBase = `http://127.0.0.1:${whPort}`;
  const whProc = spawn('node', ['server.mjs'], {
    cwd: TG_SERVER_DIR,
    env: {
      ...process.env,
      PORT: String(whPort),
      PUBLIC_BASE_URL: 'https://vps-hook.test',
      TELEGRAM_BOT_TOKEN: '654321:MOCK_VPS_HOOK',
      TELEGRAM_API_BASE: mockTgBaseUrl,
      ENABLE_BOT_POLLING: 'false',
      JWT_SECRET,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`${whBase}/health`);
        if (r.ok) { ready = true; break; }
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.ok(ready, 'VPS webhook server failed to start');

    const health = await (await fetch(`${whBase}/health`)).json();
    assert.equal(health.ok, true);
    assert.equal(health.runtime, 'server');
    assert.equal(health.botWebhookConfigured, true);
    assert.equal(health.webhookSecretProtected, true);
    assert.equal(health.webhookUrl, 'https://vps-hook.test/bot/webhook');

    mockTgSent = [];
    const setupRes = await fetch(`${whBase}/bot/setup`, { method: 'POST' });
    assert.equal(setupRes.status, 200);
    const setupJson = await setupRes.json();
    assert.equal(setupJson.ok, true);
    assert.equal(setupJson.webhookUrl, 'https://vps-hook.test/bot/webhook');
    assert.equal(setupJson.secretProtected, true);

    const setWhCall = mockTgSent.find((c) => c.url.includes('/setWebhook'));
    assert.ok(setWhCall, 'Expected setWebhook call to Telegram API');
    assert.equal(setWhCall.body.url, 'https://vps-hook.test/bot/webhook');
    assert.ok(setWhCall.body.secret_token && setWhCall.body.secret_token.length >= 24, 'Expected non-empty secret_token on setWebhook');
  } finally {
    whProc.kill('SIGTERM');
  }
});

test('sequential multi-request regression + ETag 304 on /api/live/pulse', async () => {
  // Runs 10+ consecutive requests through forumHandler to prove send/headers closures never stick to req #1
  for (let i = 0; i < 6; i++) {
    const r = await api('/api/forum/categories');
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
  }
  const p1 = await api('/api/live/pulse');
  assert.equal(p1.status, 200);
  const etag = p1.headers.get('etag');
  assert.ok(etag, 'ETag header must be present on /api/live/pulse');

  const p2 = await api('/api/live/pulse', { headers: { 'If-None-Match': etag } });
  assert.equal(p2.status, 304, 'Second identical pulse must return 304 Not Modified');
});

test('AES-256-GCM encryption hides private forum topics, reports & inbox state in GitHub storage', async () => {
  const secretTitle = 'TOP_SECRET_ANTIFRAUD_TOKEN_9911';
  const secretBody = 'SENSITIVE_PAYLOAD_DO_NOT_LEAK_7744';

  const denied = await api('/api/forum/topics', {
    method: 'POST',
    token: memberTok,
    body: { categoryId: 'verified-club', title: 'denied', body: 'denied' },
  });
  assert.equal(denied.status, 403);

  const created = await api('/api/forum/topics', {
    method: 'POST',
    token: adminTok,
    body: { categoryId: 'verified-club', title: secretTitle, body: secretBody },
  });
  assert.equal(created.status, 200);
  const tid = created.data.topic.id;

  // Verify raw encrypted JSON stored in mock GitHub has NO plaintext!
  const rawEnc = mockFiles.get('data/forum/private.enc.json')?.content || '';
  assert.ok(rawEnc.includes('"aes-256-gcm"'), 'private.enc.json must use AES-256-GCM envelope');
  assert.ok(!rawEnc.includes(secretTitle), 'Secret title leaked in plaintext!');
  assert.ok(!rawEnc.includes(secretBody), 'Secret body leaked in plaintext!');

  // Member/guest forbidden; admin reads decrypted topic cleanly
  assert.equal((await api(`/api/forum/topics/${tid}`)).status, 403);
  assert.equal((await api(`/api/forum/topics/${tid}`, { token: memberTok })).status, 403);
  const admRead = await api(`/api/forum/topics/${tid}`, { token: adminTok });
  assert.equal(admRead.status, 200);
  assert.equal(admRead.data.topic.title, secretTitle);

  // Public topic + report + inbox check encrypted
  const pubTopic = await api('/api/forum/topics', {
    method: 'POST',
    token: memberTok,
    body: { categoryId: 'ideas', title: 'Public idea', body: 'Hey @DonMatteoVPN check this!' },
  });
  assert.equal(pubTopic.status, 200);

  const rep = await api('/api/forum/report', {
    method: 'POST',
    token: memberTok,
    body: { topicId: pubTopic.data.topic.id, reason: 'SECRET_REPORT_REASON_1234' },
  });
  assert.equal(rep.status, 200);
  const rawRep = mockFiles.get('data/forum/reports.enc.json')?.content || '';
  assert.ok(rawRep.includes('"aes-256-gcm"'));
  assert.ok(!rawRep.includes('SECRET_REPORT_REASON_1234'));

  const rawInbox = mockFiles.get('data/inbox-state.enc.json')?.content || '';
  assert.ok(rawInbox.includes('"aes-256-gcm"'));
});

test('admin update-config, sync-sources permission & private source-request with trustTier', async () => {
  const cfgUpd = await api('/api/admin/update-config', {
    method: 'POST',
    token: adminTok,
    body: {
      governance: { appealCooldownDays: 21 },
      oauthWorkerUrl: 'https://worker.test',
      telegramBotUsername: 'MyTestBot',
      telegramMiniAppEnabled: true,
      externalPolicy: { consensusMinSources: 2 },
    },
  });
  assert.equal(cfgUpd.status, 200);

  const savedCfg = JSON.parse(mockFiles.get('data/config.json').content);
  assert.equal(savedCfg.governance.appealCooldownDays, 21);
  assert.equal(savedCfg.oauthWorkerUrl, 'https://worker.test');
  assert.equal(savedCfg.telegramBotUsername, 'MyTestBot');

  // canManageSources user must be allowed to trigger sync-sources + forward bypass_quarantine
  dispatchedWorkflows = [];
  const syncRes = await api('/api/admin/sync-sources', { method: 'POST', token: srcMgrTok, body: { sourceId: 'bedolaga', bypassQuarantine: true } });
  assert.equal(syncRes.status, 200);
  const wfHit = dispatchedWorkflows.find((w) => w.path.includes('sync-upstream.yml'));
  assert.ok(wfHit, 'Expected sync-upstream.yml dispatch');
  assert.equal(wfHit.body?.inputs?.bypass_quarantine, 'bedolaga', 'bypass_quarantine input must be forwarded to GitHub Actions');

  // Private source-request with trustTier: unverified
  const reqRes = await api('/api/private-requests', {
    method: 'POST',
    token: memberTok,
    body: {
      kind: 'source-request',
      title: '[SOURCE] Test unverified feed',
      payload: {
        applicant: 'qa_member',
        id: 'test_unv_feed',
        name: 'Test Unv Feed',
        url: 'https://example.invalid/feed.txt',
        trustTier: 'unverified',
        desc: 'Community unverified feed test',
      },
    },
  });
  assert.equal(reqRes.status, 200);
  assert.equal(reqRes.data.ok, true);
});

test('Phase B: encrypted audit-log.enc.json, audience summary, enriched users, webhook test & bot lookup', async () => {
  // 1. Presence + Audience Summary + Enriched /api/admin/users
  await api('/api/presence', { method: 'POST', body: { sid: 'tg_guest_1' } });
  await api('/api/presence', { method: 'POST', token: adminTok, body: { sid: 'tg_adm_1' } });
  await new Promise((r) => setTimeout(r, 150));

  const aud = await api('/api/audience/summary');
  assert.equal(aud.status, 200);
  assert.ok(aud.data.onlineGuests >= 1);
  assert.ok(aud.data.onlineAuthed >= 1);
  assert.ok(aud.data.quorums && Number(aud.data.quorums.banQuorum) >= 1);

  const usersRes = await api('/api/admin/users', { token: adminTok });
  assert.equal(usersRes.status, 200);
  assert.ok(Array.isArray(usersRes.data.users));

  // 2. AES-256-GCM Encrypted Audit Log (previous update-config already recorded an entry!)
  const rawAudit = mockFiles.get('data/audit-log.enc.json')?.content || '';
  assert.ok(rawAudit.includes('"aes-256-gcm"'), 'data/audit-log.enc.json must be AES-256-GCM encrypted');
  assert.ok(!rawAudit.includes('Обновлены настройки'), 'Plaintext audit summary must NOT leak in GitHub storage');

  const auditRes = await api('/api/admin/audit-log', { token: adminTok });
  assert.equal(auditRes.status, 200);
  assert.ok(auditRes.data.items.some((x) => x.action === 'update_config'), 'Decrypted audit log must include update_config');
  assert.ok(auditRes.data.items.some((x) => x.action === 'source_quarantine_approve' && x.target === 'bedolaga'), 'Decrypted audit log must include source_quarantine_approve');

  // 3. Outbound Webhook Test with HMAC-SHA256
  webhookReceived = [];
  const whTest = await api('/api/admin/webhooks/test', {
    method: 'POST',
    token: adminTok,
    body: { url: webhookUrl, secret: 'tg_wh_secret' },
  });
  assert.equal(whTest.status, 200);
  assert.equal(webhookReceived.length, 1);
  const expSig = `sha256=${crypto.createHmac('sha256', 'tg_wh_secret').update(webhookReceived[0].bodyStr).digest('hex')}`;
  assert.equal(webhookReceived[0].headers['x-dm-signature-256'], expSig);

  // 4. Telegram Bot Lookup via /bot/webhook (requires X-Telegram-Bot-Api-Secret-Token!)
  mockTgSent = [];
  const whNoSec = await api('/bot/webhook', { method: 'POST', body: { message: { chat: { id: 8001 }, from: { id: 8001 }, text: '/check 711222333' } } });
  assert.equal(whNoSec.status, 401, 'Missing webhook secret header must return 401');
  const whBadSec = await api('/bot/webhook', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': 'wrong' }, body: { message: { chat: { id: 8001 }, from: { id: 8001 }, text: '/check 711222333' } } });
  assert.equal(whBadSec.status, 401, 'Wrong webhook secret header must return 401');

  const secHdr = { 'X-Telegram-Bot-Api-Secret-Token': 'tg_hook_secret_v7' };
  await api('/bot/webhook', { method: 'POST', headers: secHdr, body: { message: { chat: { id: 8001 }, from: { id: 8001 }, text: '/check 711222333' } } });
  await api('/bot/webhook', { method: 'POST', headers: secHdr, body: { message: { chat: { id: 8001 }, from: { id: 8001 }, text: '/check 777000' } } });
  await api('/bot/webhook', { method: 'POST', headers: secHdr, body: { message: { chat: { id: 8001 }, from: { id: 8001 }, forward_from: { id: 711222333 } } } });
  assert.equal(mockTgSent.length, 3, `Expected 3 bot replies, got ${mockTgSent.length}`);
  assert.match(mockTgSent[0].body.text, /711222333|ЧС|Tier 1/i);
  assert.match(mockTgSent[1].body.text, /бел|whitelist|системн/i);
  assert.match(mockTgSent[2].body.text, /711222333/);

  // 5. Multi-entity forwarded message tests (author + mentions + hidden_user + channel + /start forward + group guard)
  mockTgSent = [];
  const multiText = 'Пишите @ext_scam_handle или t.me/tg_scam_test, вот CleanGuy и пруф https://t.me/c/2941121338/98424/367252 а также 833444555';
  const cleanIdx = multiText.indexOf('CleanGuy');
  await api('/bot/webhook', {
    method: 'POST',
    headers: secHdr,
    body: {
      message: {
        chat: { id: 8001, type: 'private' },
        from: { id: 8001 },
        forward_origin: { type: 'user', sender_user: { id: 711222333, username: 'tg_scam_test', first_name: 'Scammer' } },
        text: multiText,
        entities: [{ type: 'text_mention', offset: cleanIdx, length: 8, user: { id: 999888777, first_name: 'CleanGuy' } }],
      },
    },
  });
  await api('/bot/webhook', {
    method: 'POST',
    headers: secHdr,
    body: {
      message: {
        chat: { id: 8001, type: 'private' },
        from: { id: 8001 },
        forward_origin: { type: 'hidden_user', sender_user_name: 'Скрытый' },
        caption: 'Посмотрите ID 711222333 в базе',
      },
    },
  });
  await api('/bot/webhook', {
    method: 'POST',
    headers: secHdr,
    body: {
      message: {
        chat: { id: 8001, type: 'private' },
        from: { id: 8001 },
        forward_origin: { type: 'hidden_user', sender_user_name: 'Скрытый' },
        text: 'Привет как дела',
      },
    },
  });
  await api('/bot/webhook', {
    method: 'POST',
    headers: secHdr,
    body: {
      message: {
        chat: { id: 8001, type: 'private' },
        from: { id: 8001 },
        forward_origin: { type: 'channel', chat: { id: -100555666, title: 'ScamCh', username: 'scam_ch' } },
        text: 'Покупайте у @ext_scam_handle',
      },
    },
  });
  await api('/bot/webhook', {
    method: 'POST',
    headers: secHdr,
    body: {
      message: {
        chat: { id: 8001, type: 'private' },
        from: { id: 8001 },
        forward_origin: { type: 'user', sender_user: { id: 711222333, first_name: 'FwdStart' } },
        text: '/start promo',
      },
    },
  });
  // Group chat: non-/check forward must stay quiet; explicit /check replies
  await api('/bot/webhook', {
    method: 'POST',
    headers: secHdr,
    body: {
      message: {
        chat: { id: -100999, type: 'supergroup' },
        from: { id: 8001 },
        forward_origin: { type: 'user', sender_user: { id: 711222333 } },
        text: 'random forward in group',
      },
    },
  });
  await api('/bot/webhook', {
    method: 'POST',
    headers: secHdr,
    body: {
      message: {
        chat: { id: -100999, type: 'supergroup' },
        from: { id: 8001 },
        text: '/check 711222333',
      },
    },
  });

  assert.equal(mockTgSent.length, 6, `Expected 6 multi-entity bot replies (group forward silent), got ${mockTgSent.length}`);
  const rMulti = mockTgSent[0].body.text;
  assert.match(rMulti, /711222333/);
  assert.match(rMulti, /Tier 1/i);
  assert.match(rMulti, /ext_scam_handle/);
  assert.match(rMulti, /Tier 3/i);
  assert.match(rMulti, /999888777/);
  assert.match(rMulti, /833444555/);
  assert.match(rMulti, /Оправдан/i);
  assert.match(rMulti, /<blockquote>/);
  assert.match(rMulti, /Упомянутые в сообщении \(3\)/);
  assert.ok(!rMulti.includes('<code>2941121338</code>'), 'URL channel ID from t.me/c/... must NOT be extracted');
  assert.ok(!rMulti.includes('<code>367252</code>'), 'URL message ID from t.me/c/... must NOT be extracted');

  const rHiddenHit = mockTgSent[1].body.text;
  assert.match(rHiddenHit, /приватности|скрыт/i);
  assert.match(rHiddenHit, /711222333/);
  assert.match(rHiddenHit, /Tier 1/i);

  const rHiddenEmpty = mockTgSent[2].body.text;
  assert.match(rHiddenEmpty, /приватности|скрыт/i);
  assert.match(rHiddenEmpty, /не найдено/i);

  const rChan = mockTgSent[3].body.text;
  assert.match(rChan, /ScamCh|scam_ch/i);
  assert.match(rChan, /ext_scam_handle/);
  assert.match(rChan, /Tier 3/i);

  const rFwdStart = mockTgSent[4].body.text;
  assert.match(rFwdStart, /Проверка пересланного сообщения/i);
  assert.match(rFwdStart, /711222333/);
  assert.ok(!rFwdStart.includes('Ваш Chat ID'), 'Forwarded /start must NOT trigger welcome message');

  assert.equal(String(mockTgSent[5].body.chat_id), '-100999');
  assert.match(mockTgSent[5].body.text, /711222333/);
});

test('Security hardening: upload magic-bytes, role gate, upload cooldown & persistent hourly post cap', async () => {
  // 1. HTML/JS disguised as PNG must be rejected with 415
  const badB64 = Buffer.from('<script>alert(1)</script>').toString('base64');
  const badUp = await api('/api/forum/upload', { method: 'POST', token: memberTok, body: { filename: 'evil.html', contentBase64: badB64 } });
  assert.equal(badUp.status, 415, 'Non-image payload must return 415');

  // 2. Valid 1x1 PNG magic bytes accepted with forced .png extension
  const pngB64 = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082', 'hex').toString('base64');
  const okUp = await api('/api/forum/upload', { method: 'POST', token: memberTok, body: { filename: 'sneaky.html', contentBase64: pngB64 } });
  assert.equal(okUp.status, 200, 'Valid PNG must be accepted');
  assert.ok(okUp.data.name.endsWith('.png'), `Expected forced .png extension, got ${okUp.data.name}`);

  // 3. Second immediate upload by member hits persistent uploadCooldownSeconds (default 15s) -> 429
  const cdUp = await api('/api/forum/upload', { method: 'POST', token: memberTok, body: { filename: 'second.png', contentBase64: pngB64 } });
  assert.equal(cdUp.status, 429, 'Immediate second upload must hit 429 cooldown');

  // 4. uploadMinRole=trusted blocks member with 403
  const cfgCur = JSON.parse(mockFiles.get('data/config.json').content);
  await api('/api/admin/update-config', {
    method: 'POST',
    token: adminTok,
    body: { forumConfig: { ...cfgCur.forumConfig, limits: { ...cfgCur.forumConfig.limits, uploadMinRole: 'trusted', postCooldownSeconds: 0, maxPostsPerHour: 1 } } },
  });
  const roleUp = await api('/api/forum/upload', { method: 'POST', token: memberTok, body: { filename: 'third.png', contentBase64: pngB64 } });
  assert.equal(roleUp.status, 403, 'uploadMinRole=trusted must block member with 403');

  // 5. Hourly post limit (maxPostsPerHour=1): member already created topic #1 earlier -> next topic must return 429
  const capTopic = await api('/api/forum/topics', { method: 'POST', token: memberTok, body: { categoryId: 'ideas', title: 'Spam topic', body: 'Blocked by hourly cap' } });
  assert.equal(capTopic.status, 429, 'Hourly post limit must return 429');

  // Restore defaults
  await api('/api/admin/update-config', { method: 'POST', token: adminTok, body: { forumConfig: cfgCur.forumConfig } });
});
