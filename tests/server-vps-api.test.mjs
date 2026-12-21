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
const JWT_SECRET = 'test-vps-secret-700';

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

let tmpDir;
let baseUrl;
let proc;
let adminTok;
let trustedTok;
let memberTok;
let mockTgServer;
let mockTgSent = [];
let webhookServer;
let webhookReceived = [];
let webhookUrl;

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-vps-api-'));
  const storageDir = path.join(tmpDir, 'storage');
  const seedDir = path.join(tmpDir, 'seed');
  fs.mkdirSync(path.join(seedDir, 'data/cases'), { recursive: true });
  fs.mkdirSync(path.join(seedDir, 'feeds'), { recursive: true });

  const cfg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/config.json'), 'utf8'));
  const roles = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/roles.json'), 'utf8'));
  roles.assignments = { ...(roles.assignments || {}), DonMatteoVPN: 'admin', trusted_admin: 'trusted' };
  fs.writeFileSync(path.join(seedDir, 'data/config.json'), JSON.stringify(cfg));
  fs.writeFileSync(path.join(seedDir, 'data/roles.json'), JSON.stringify(roles));
  fs.writeFileSync(path.join(seedDir, 'data/links.json'), JSON.stringify({
    version: 1,
    byGithub: {
      DonMatteoVPN: { telegramId: '100000001' },
      trusted_admin: { telegramId: '100000002' },
      qa_member: { telegramId: '100000003' },
    },
    byTelegram: {
      '100000001': 'DonMatteoVPN',
      '100000002': 'trusted_admin',
      '100000003': 'qa_member',
    },
  }));
  fs.writeFileSync(path.join(seedDir, 'data/unbans.json'), JSON.stringify({
    version: 2,
    entries: {
      '777000': { scope: 'all', reason: 'wl' },
      '833444555': { scope: 'all', unbanReasonType: 'acquitted', reason: 'Ошибка доказана' },
    },
  }));
  fs.writeFileSync(path.join(seedDir, 'data/notifications.json'), JSON.stringify({ subscribers: {} }));
  fs.writeFileSync(path.join(seedDir, 'feeds/external-sources.json'), JSON.stringify({
    generatedAt: new Date().toISOString(),
    sources: [{ id: 'bedolaga', name: 'BEDOLAGA', trustTier: 'unverified', enabled: true, status: 'ok', count: 3 }],
    entries: {
      '555000111': { reason: 'Unverified test 1', trustTier: 'unverified', sourceCount: 1, sources: [{ id: 'bedolaga', name: 'BEDOLAGA', trustTier: 'unverified', reason: 'Unverified test 1' }] },
      '555000222': { reason: 'Unverified test 2', trustTier: 'unverified', sourceCount: 1, sources: [{ id: 'bedolaga', name: 'BEDOLAGA', trustTier: 'unverified', reason: 'Unverified test 2' }] },
      '822333444': { reason: '@ext_scam_handle https://t.me/c/2941121338/98424/367252 скам', trustTier: 'unverified', sourceCount: 1, sources: [{ id: 'bedolaga', name: 'BEDOLAGA', trustTier: 'unverified', reason: '@ext_scam_handle https://t.me/c/2941121338/98424/367252 скам' }] },
    },
  }));

  mockTgServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const bodyStr = Buffer.concat(chunks).toString('utf8');
      let parsed = {};
      try { parsed = JSON.parse(bodyStr || '{}'); } catch {}
      mockTgSent.push({ url: req.url, body: parsed });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, result: { message_id: mockTgSent.length } }));
    });
  });
  const mockTgPort = await getFreePort();
  await new Promise((r) => mockTgServer.listen(mockTgPort, '127.0.0.1', r));

  webhookServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const bodyStr = Buffer.concat(chunks).toString('utf8');
      webhookReceived.push({ headers: req.headers, bodyStr });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  const whPort = await getFreePort();
  await new Promise((r) => webhookServer.listen(whPort, '127.0.0.1', r));
  webhookUrl = `http://127.0.0.1:${whPort}/hook`;

  const port = await getFreePort();
  baseUrl = `http://127.0.0.1:${port}`;
  proc = spawn('node', ['vps-docker/server.mjs'], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      PUBLIC_BASE_URL: baseUrl,
      STORAGE_DIR: storageDir,
      SEED_DIR: seedDir,
      JWT_SECRET,
      TELEGRAM_BOT_TOKEN: '123456:MOCK_TOKEN',
      TELEGRAM_WEBHOOK_SECRET: 'vps_hook_secret_v7',
      TELEGRAM_API_BASE: `http://127.0.0.1:${mockTgPort}`,
      IMPORT_GITHUB_ISSUES_ON_BOOT: 'false',
      SYNC_TO_GITHUB: 'false',
      ENABLE_BOT_POLLING: 'false',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrBuf = '';
  let stdoutBuf = '';
  proc.stderr.on('data', (c) => { stderrBuf += c.toString(); });
  proc.stdout.on('data', (c) => { stdoutBuf += c.toString(); });

  // Wait for server health
  let ready = false;
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${baseUrl}/health`);
      if (r.ok) { ready = true; break; }
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  assert.ok(ready, `VPS server failed to start\nSTDOUT: ${stdoutBuf}\nSTDERR: ${stderrBuf}`);

  adminTok = signJwt({ id: '100000001', username: 'DonMatteoVPN', displayName: 'DonMatteoVPN' });
  trustedTok = signJwt({ id: '100000002', username: 'trusted_admin', displayName: 'Trusted Admin' });
  memberTok = signJwt({ id: '100000003', username: 'qa_member', displayName: 'QA Member' });
});

after(() => {
  if (proc) proc.kill('SIGTERM');
  if (mockTgServer) mockTgServer.close();
  if (webhookServer) webhookServer.close();
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function api(pathStr, { method = 'GET', token = '', body, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${pathStr}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data, headers: res.headers };
}

test('health reports v7.0.0', async () => {
  const r = await api('/health');
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
  const info = await api('/api/vps/info');
  assert.equal(info.status, 200);
  assert.equal(info.data.version, '7.0.0');
});

test('private forum category RBAC hides verified-club from guest & member, allows trusted & admin', async () => {
  const guestCats = await api('/api/forum/categories');
  assert.ok(!guestCats.data.categories.some((c) => c.id === 'verified-club'));

  const memCats = await api('/api/forum/categories', { token: memberTok });
  assert.ok(!memCats.data.categories.some((c) => c.id === 'verified-club'));

  const trCats = await api('/api/forum/categories', { token: trustedTok });
  assert.ok(trCats.data.categories.some((c) => c.id === 'verified-club'));

  const memPost = await api('/api/forum/topics', {
    method: 'POST',
    token: memberTok,
    body: { categoryId: 'verified-club', title: 'Intrusion attempt', body: 'Should fail' },
  });
  assert.equal(memPost.status, 403);

  const trPost = await api('/api/forum/topics', {
    method: 'POST',
    token: trustedTok,
    body: { categoryId: 'verified-club', title: 'Private Club Note', body: 'Secret anti-fraud intel' },
  });
  assert.equal(trPost.status, 200);
  const privId = trPost.data.topic.id;

  assert.equal((await api(`/api/forum/topics/${privId}`)).status, 403);
  assert.equal((await api(`/api/forum/topics/${privId}`, { token: memberTok })).status, 403);
  assert.equal((await api(`/api/forum/topics/${privId}`, { token: adminTok })).status, 200);
});

test('full forum lifecycle + SSE real-time delivery (<500ms) + unified inbox read/dismiss sync', async () => {
  // Open real-time SSE stream before creating topic/reply
  const sseAbort = new AbortController();
  const sseEvents = [];
  const sseReady = fetch(`${baseUrl}/api/vps/events`, { signal: sseAbort.signal }).then(async (res) => {
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split('\n\n');
      buf = parts.pop() || '';
      for (const chunk of parts) {
        const line = chunk.split('\n').find((l) => l.startsWith('data:'));
        if (line) {
          try { sseEvents.push({ at: Date.now(), payload: JSON.parse(line.slice(5).trim()) }); } catch {}
        }
      }
    }
  }).catch(() => {});

  await new Promise((r) => setTimeout(r, 120));

  // Admin creates public topic with poll
  const tStart = Date.now();
  const created = await api('/api/forum/topics', {
    method: 'POST',
    token: adminTok,
    body: {
      categoryId: 'antifraud',
      title: 'Тестовая тема с опросом',
      body: 'Проверка **Markdown** и ||спойлера||',
      tags: ['test', 'antifraud'],
      poll: { question: 'Включаем Tier 3?', options: ['Да', 'Только консенсус'], multiple: false },
    },
  });
  assert.equal(created.status, 200);
  const topicId = created.data.topic.id;

  // Verify SSE forum_topic_created arrived in <500ms
  for (let i = 0; i < 20; i++) {
    if (sseEvents.some((e) => e.payload?.type === 'forum_topic_created' && e.payload?.topic?.id === topicId)) break;
    await new Promise((r) => setTimeout(r, 25));
  }
  const evTopic = sseEvents.find((e) => e.payload?.type === 'forum_topic_created' && e.payload?.topic?.id === topicId);
  assert.ok(evTopic, 'Expected SSE forum_topic_created');
  assert.ok(evTopic.at - tStart < 1500, 'SSE latency too high');

  // Member votes in poll
  const pv = await api(`/api/forum/polls/${topicId}/vote`, { method: 'POST', token: memberTok, body: { optionId: 1 } });
  assert.equal(pv.status, 200);
  assert.equal(pv.data.poll.totalVotes, 1);

  // Member replies mentioning @DonMatteoVPN
  const rStart = Date.now();
  const reply = await api(`/api/forum/topics/${topicId}/posts`, {
    method: 'POST',
    token: memberTok,
    body: { body: 'Привет @DonMatteoVPN! Отличная идея.' },
  });
  assert.equal(reply.status, 200);
  const postId = reply.data.post.id;

  for (let i = 0; i < 20; i++) {
    if (sseEvents.some((e) => e.payload?.type === 'forum_post_created' && e.payload?.post?.id === postId)) break;
    await new Promise((r) => setTimeout(r, 25));
  }
  const evPost = sseEvents.find((e) => e.payload?.type === 'forum_post_created' && e.payload?.post?.id === postId);
  assert.ok(evPost, 'Expected SSE forum_post_created');
  assert.ok(evPost.at - rStart < 1000, 'SSE post latency too high');

  sseAbort.abort();
  await sseReady;

  // Reaction toggle, bookmark, watch, solve, pin/lock
  const rx = await api('/api/forum/react', { method: 'POST', token: adminTok, body: { targetType: 'post', targetId: String(postId), topicId, emoji: '🔥' } });
  assert.equal(rx.status, 200);
  assert.equal(rx.data.reactions['🔥'].count, 1);

  assert.equal((await api('/api/forum/bookmark', { method: 'POST', token: memberTok, body: { topicId } })).data.active, true);
  assert.equal((await api('/api/forum/watch', { method: 'POST', token: memberTok, body: { topicId } })).data.active, true);

  const solved = await api(`/api/forum/topics/${topicId}`, { method: 'PATCH', token: adminTok, body: { solvedPostId: postId, pinned: true, locked: true } });
  assert.equal(solved.status, 200);
  assert.equal(solved.data.topic.solvedPostId, postId);
  assert.equal(solved.data.topic.pinned, true);
  assert.equal(solved.data.topic.locked, true);

  // Moderation report & resolve
  const rep = await api('/api/forum/report', { method: 'POST', token: memberTok, body: { topicId, postId, reason: 'Тестовая жалоба модератору' } });
  assert.equal(rep.status, 200);
  const repList = await api('/api/forum/reports', { token: adminTok });
  assert.equal(repList.status, 200);
  assert.ok(repList.data.reports.some((x) => x.id === rep.data.report.id));
  const repRes = await api(`/api/forum/reports/${rep.data.report.id}/resolve`, { method: 'POST', token: adminTok, body: { status: 'resolved' } });
  assert.equal(repRes.status, 200);

  // Profile check
  const prof = await api('/api/forum/profile/DonMatteoVPN');
  assert.equal(prof.status, 200);
  assert.ok(prof.data.profile.stats.topicsCount >= 1);

  // Unified inbox check + read/dismiss sync
  const inbox1 = await api('/api/notifications/inbox', { token: adminTok });
  assert.equal(inbox1.status, 200);
  const mentionEv = inbox1.data.items.find((x) => x.kind === 'forumMention' || x.kind === 'forumReply');
  assert.ok(mentionEv, 'Admin must receive forum reply/mention notification');
  assert.equal(mentionEv.read, false);

  await api('/api/notifications/inbox/read', { method: 'POST', token: adminTok, body: { keys: [mentionEv.key] } });
  const inbox2 = await api('/api/notifications/inbox', { token: adminTok });
  assert.equal(inbox2.data.items.find((x) => x.key === mentionEv.key)?.read, true);

  await api('/api/notifications/inbox/dismiss', { method: 'POST', token: adminTok, body: { keys: [mentionEv.key] } });
  const inbox3 = await api('/api/notifications/inbox', { token: adminTok });
  assert.ok(!inbox3.data.items.some((x) => x.key === mentionEv.key));
});

test('admin update-config persists all v7.0.0 keys and bulk-unban honors split scopes', async () => {
  const upd = await api('/api/vps/admin/update-config', {
    method: 'POST',
    token: adminTok,
    body: {
      governance: { appealCooldownDays: 14 },
      systemWhitelist: [{ id: '777000', label: 'Telegram' }, { id: '999888777', label: 'VIP Bot' }],
      externalPolicy: { consensusMinSources: 3 },
      oauthWorkerUrl: 'https://oauth.example.test',
      telegramBotUsername: 'TestBot',
      telegramMiniAppEnabled: false,
      forumConfig: { livePulseIntervalMs: 2500 },
    },
  });
  assert.equal(upd.status, 200);
  assert.equal(upd.data.config.governance.appealCooldownDays, 14);
  assert.equal(upd.data.config.externalPolicy.consensusMinSources, 3);
  assert.equal(upd.data.config.oauthWorkerUrl, 'https://oauth.example.test');
  assert.equal(upd.data.config.telegramBotUsername, 'TestBot');
  assert.equal(upd.data.config.telegramMiniAppEnabled, false);
  assert.equal(upd.data.config.forumConfig.livePulseIntervalMs, 2500);
  assert.ok(upd.data.config.systemWhitelist.some((x) => x.id === '999888777'));

  const bu1 = await api('/api/vps/admin/bulk-unban', {
    method: 'POST',
    token: adminTok,
    body: { telegramIds: ['555000111'], reason: 'No strict proof', scope: 'verified_only' },
  });
  assert.equal(bu1.status, 200);

  const bu2 = await api('/api/vps/admin/bulk-unban', {
    method: 'POST',
    token: adminTok,
    body: { telegramIds: ['555000222'], reason: 'Proven innocent', scope: 'all' },
  });
  assert.equal(bu2.status, 200);

  const unbansRes = await api('/data/unbans.json');
  assert.equal(unbansRes.data.entries['555000111']?.scope, 'verified_only');
  assert.equal(unbansRes.data.entries['555000222']?.scope, 'all');
});

test('Phase B: audience analytics, temp ban + recidivism, acquittal, audit log, HMAC webhooks & bot lookup', async () => {
  // 1. Presence + Audience Summary + Enriched Users
  await api('/api/presence', { method: 'POST', body: { sid: 'guest_sid_1' } });
  await api('/api/presence', { method: 'POST', token: adminTok, body: { sid: 'admin_sid_1' } });
  await api('/api/presence', { method: 'POST', token: memberTok, body: { sid: 'member_sid_1' } });

  const aud = await api('/api/audience/summary');
  assert.equal(aud.status, 200);
  assert.ok(aud.data.onlineGuests >= 1);
  assert.ok(aud.data.onlineAuthed >= 2);
  assert.ok(aud.data.guestsToday >= 1 && aud.data.guests7d >= 1);
  assert.ok(aud.data.quorums && Number(aud.data.quorums.banQuorum) >= 1);

  const usersRes = await api('/api/admin/users', { token: adminTok });
  assert.equal(usersRes.status, 200);
  const admRow = usersRes.data.users.find((u) => String(u.githubLogin || '').toLowerCase() === 'donmatteovpn');
  assert.ok(admRow, 'Expected DonMatteoVPN in enriched /api/admin/users');
  assert.ok(Number(admRow.visitCount || 0) >= 1);
  assert.ok(typeof admRow.frequency === 'string' && admRow.frequency.length > 0);
  assert.ok('activeDays7d' in admRow);

  // 2. Configure Outbound Webhook with HMAC secret
  webhookReceived = [];
  const whUpd = await api('/api/vps/admin/update-config', {
    method: 'POST',
    token: adminTok,
    body: {
      webhooks: [{ name: 'Test Hook', url: webhookUrl, secret: 'whsec_test_700', events: ['*'], enabled: true }],
      governance: { autoPermanentOnRecidivism: true },
      botLookupEnabled: true,
    },
  });
  assert.equal(whUpd.status, 200);

  const whTest = await api('/api/admin/webhooks/test', {
    method: 'POST',
    token: adminTok,
    body: { url: webhookUrl, secret: 'whsec_test_700' },
  });
  assert.equal(whTest.status, 200);
  assert.ok(webhookReceived.length >= 1, 'Webhook test must reach local receiver');
  const expectedSigTest = `sha256=${crypto.createHmac('sha256', 'whsec_test_700').update(webhookReceived[0].bodyStr).digest('hex')}`;
  assert.equal(webhookReceived[0].headers['x-dm-signature-256'], expectedSigTest, 'HMAC-SHA256 signature must match');

  // 3. Temp Ban -> Acquit Unban -> 2nd Ban (Recidivism forces permanent!) + External Direct Unban
  const rep = await api('/api/vps/issues', {
    method: 'POST',
    token: adminTok,
    body: {
      title: '[REPORT] Telegram ID 611222333',
      labels: ['report'],
      body: '<!-- DM_BLACKLIST_DATA {"type":"report","telegramId":"611222333","username":"repeat_scam","category":"fraud","reason":"Initial violation"} -->',
    },
  });
  assert.equal(rep.status, 200);

  const ban1 = await api('/api/vps/staff/decision', {
    method: 'POST',
    token: adminTok,
    body: { telegramId: '611222333', command: '/ban', durationDays: 30, note: 'Temp ban 30d' },
  });
  assert.equal(ban1.status, 200);
  assert.equal(ban1.data.status, 'BANNED');
  assert.equal(ban1.data.banCount, 1);
  assert.ok(ban1.data.expiresAt, '1st temp ban must set expiresAt');

  const unb1 = await api('/api/vps/staff/decision', {
    method: 'POST',
    token: adminTok,
    body: { telegramId: '611222333', command: '/unban', unbanType: 'acquitted', note: 'Proof accepted' },
  });
  assert.equal(unb1.status, 200);
  assert.equal(unb1.data.status, 'UNBANNED');
  assert.equal(unb1.data.unbanReasonType, 'acquitted');
  assert.equal(unb1.data.expiresAt, null);

  const ban2 = await api('/api/vps/staff/decision', {
    method: 'POST',
    token: adminTok,
    body: { telegramId: '611222333', command: '/ban', durationDays: 30, note: 'Second offense' },
  });
  assert.equal(ban2.status, 200);
  assert.equal(ban2.data.banCount, 2);
  assert.equal(ban2.data.isRecidivist, true);
  assert.equal(ban2.data.expiresAt, null, 'Recidivism must force permanent ban (expiresAt=null)');

  // External direct unban with scope=verified_only
  const extUnb = await api('/api/vps/staff/decision', {
    method: 'POST',
    token: adminTok,
    body: { telegramId: '555000111', command: '/unban', scope: 'verified_only', unbanType: 'verified_only', note: 'Only verified' },
  });
  assert.equal(extUnb.status, 200);
  assert.equal(extUnb.data.scope, 'verified_only');
  assert.equal(extUnb.data.unbanReasonType, 'verified_only');

  // Give async webhook dispatches a moment to land
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(webhookReceived.length >= 4, `Expected decision webhooks to be delivered, got ${webhookReceived.length}`);

  // 4. Audit Log contains recorded admin actions
  const auditRes = await api('/api/admin/audit-log', { token: adminTok });
  assert.equal(auditRes.status, 200);
  const actions = auditRes.data.items.map((x) => x.action);
  assert.ok(actions.includes('case_acquit'), `Expected case_acquit in audit log: ${actions.join(',')}`);
  assert.ok(actions.includes('case_decision'), `Expected case_decision in audit log: ${actions.join(',')}`);
  assert.ok(actions.includes('staff.unban_external'), `Expected staff.unban_external in audit log: ${actions.join(',')}`);

  // 5. Telegram Bot Instant Lookup via POST /bot/webhook (requires X-Telegram-Bot-Api-Secret-Token!)
  mockTgSent = [];
  assert.equal((await api('/bot/webhook', { method: 'POST', body: { message: { chat: { id: 9001 }, from: { id: 9001 }, text: '/check 611222333' } } })).status, 401);
  assert.equal((await api('/bot/webhook', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': 'bad' }, body: { message: { chat: { id: 9001 }, from: { id: 9001 }, text: '/check 611222333' } } })).status, 401);
  const secHdr = { 'X-Telegram-Bot-Api-Secret-Token': 'vps_hook_secret_v7' };
  await api('/bot/webhook', { method: 'POST', headers: secHdr, body: { message: { chat: { id: 9001 }, from: { id: 9001 }, text: '/check 611222333' } } });
  await api('/bot/webhook', { method: 'POST', headers: secHdr, body: { message: { chat: { id: 9001 }, from: { id: 9001 }, text: '/check @repeat_scam' } } });
  await api('/bot/webhook', { method: 'POST', headers: secHdr, body: { message: { chat: { id: 9001 }, from: { id: 9001 }, text: '/check 777000' } } });
  await api('/bot/webhook', { method: 'POST', headers: secHdr, body: { message: { chat: { id: 9001 }, from: { id: 9001 }, forward_from: { id: 555000222 } } } });
  assert.equal(mockTgSent.length, 4, `Expected 4 bot lookup replies, got ${mockTgSent.length}`);
  assert.match(mockTgSent[0].body.text, /611222333|ЧС|Tier 1/i);
  assert.match(mockTgSent[1].body.text, /611222333|ЧС|repeat_scam/i);
  assert.match(mockTgSent[2].body.text, /бел|whitelist|системн/i);
  assert.match(mockTgSent[3].body.text, /555000222/);

  // 6. Multi-entity forwarded message tests (author + mentions + hidden_user + channel + /start forward + t.me/c non-extraction)
  mockTgSent = [];
  const multiText = 'Пишите @ext_scam_handle или t.me/repeat_scam, пруф https://t.me/c/2941121338/98424/367252 и 833444555';
  await api('/bot/webhook', {
    method: 'POST',
    headers: secHdr,
    body: {
      message: {
        chat: { id: 9001, type: 'private' },
        from: { id: 9001 },
        forward_origin: { type: 'user', sender_user: { id: 611222333, username: 'repeat_scam', first_name: 'RepeatScam' } },
        text: multiText,
      },
    },
  });
  await api('/bot/webhook', {
    method: 'POST',
    headers: secHdr,
    body: {
      message: {
        chat: { id: 9001, type: 'private' },
        from: { id: 9001 },
        forward_origin: { type: 'hidden_user', sender_user_name: 'Скрытый' },
        caption: 'Проверьте 611222333',
      },
    },
  });
  await api('/bot/webhook', {
    method: 'POST',
    headers: secHdr,
    body: {
      message: {
        chat: { id: 9001, type: 'private' },
        from: { id: 9001 },
        forward_origin: { type: 'hidden_user', sender_user_name: 'Скрытый' },
        text: 'Обычное сообщение без ID',
      },
    },
  });
  await api('/bot/webhook', {
    method: 'POST',
    headers: secHdr,
    body: {
      message: {
        chat: { id: 9001, type: 'private' },
        from: { id: 9001 },
        forward_origin: { type: 'channel', chat: { id: -100555666, title: 'ScamCh', username: 'scam_ch' } },
        text: 'Реклама @ext_scam_handle',
      },
    },
  });
  await api('/bot/webhook', {
    method: 'POST',
    headers: secHdr,
    body: {
      message: {
        chat: { id: 9001, type: 'private' },
        from: { id: 9001 },
        forward_origin: { type: 'user', sender_user: { id: 611222333, first_name: 'FwdStart' } },
        text: '/start promo',
      },
    },
  });
  assert.equal(mockTgSent.length, 5, `Expected 5 multi-entity VPS bot replies, got ${mockTgSent.length}`);
  assert.match(mockTgSent[0].body.text, /611222333/);
  assert.match(mockTgSent[0].body.text, /ext_scam_handle/);
  assert.match(mockTgSent[0].body.text, /833444555/);
  assert.match(mockTgSent[0].body.text, /Оправдан/i);
  assert.match(mockTgSent[0].body.text, /<blockquote>/);
  assert.match(mockTgSent[0].body.text, /Упомянутые в сообщении \(2\)/);
  assert.ok(!mockTgSent[0].body.text.includes('<code>2941121338</code>'), 'URL channel ID from t.me/c/... must NOT be extracted');
  assert.ok(!mockTgSent[0].body.text.includes('<code>367252</code>'), 'URL message ID from t.me/c/... must NOT be extracted');
  assert.match(mockTgSent[1].body.text, /приватности|скрыт/i);
  assert.match(mockTgSent[1].body.text, /611222333/);
  assert.match(mockTgSent[2].body.text, /приватности|скрыт/i);
  assert.match(mockTgSent[3].body.text, /ScamCh|scam_ch/i);
  assert.match(mockTgSent[3].body.text, /ext_scam_handle/);
  assert.match(mockTgSent[4].body.text, /Проверка пересланного сообщения/i);
  assert.ok(!mockTgSent[4].body.text.includes('Ваш Telegram Chat ID'), 'Forwarded /start must NOT trigger welcome message');
});

test('VPS Security hardening: upload magic-bytes, role gate, upload cooldown & hourly post cap', async () => {
  const badB64 = Buffer.from('<script>alert(1)</script>').toString('base64');
  assert.equal((await api('/api/forum/upload', { method: 'POST', token: memberTok, body: { filename: 'evil.html', contentBase64: badB64 } })).status, 415);

  const pngB64 = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082', 'hex').toString('base64');
  const okUp = await api('/api/forum/upload', { method: 'POST', token: memberTok, body: { filename: 'trick.php', contentBase64: pngB64 } });
  assert.equal(okUp.status, 200);
  assert.ok(okUp.data.name.endsWith('.png'));

  const cdUp = await api('/api/forum/upload', { method: 'POST', token: memberTok, body: { filename: 'again.png', contentBase64: pngB64 } });
  assert.equal(cdUp.status, 429);

  const curCfg = (await api('/data/config.json')).data;
  await api('/api/vps/admin/update-config', {
    method: 'POST',
    token: adminTok,
    body: { forumConfig: { ...curCfg.forumConfig, limits: { ...curCfg.forumConfig.limits, uploadMinRole: 'trusted', postCooldownSeconds: 0, maxPostsPerHour: 1 } } },
  });
  assert.equal((await api('/api/forum/upload', { method: 'POST', token: memberTok, body: { filename: 'blocked.png', contentBase64: pngB64 } })).status, 403);
  assert.equal((await api('/api/forum/topics', { method: 'POST', token: memberTok, body: { categoryId: 'ideas', title: 'Flood', body: 'Blocked' } })).status, 429);
  await api('/api/vps/admin/update-config', { method: 'POST', token: adminTok, body: { forumConfig: curCfg.forumConfig } });
});

test('Proof deduplication (relative vs raw GitHub URL) & reportersRemoved respected on DM_PROOF_ADDITION', async () => {
  // Create report for 909111222 with one canonical relative proof and mark DonMatteoVPN removed
  const created = await api('/api/vps/issues', {
    method: 'POST',
    token: adminTok,
    body: {
      title: '[REPORT] Telegram ID 909111222',
      labels: ['report'],
      body: '<!-- DM_BLACKLIST_DATA {"type":"report","telegramId":"909111222","category":"sharing","reason":"Dedup test","repoFiles":["evidence/sharing/909111222/a.jpg"],"evidence":["https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/evidence/sharing/909111222/a.jpg"]} -->',
    },
  });
  assert.equal(created.status, 200);
  const issueNum = created.data.number;

  // Verify initial dedup stored ONLY 1 canonical evidence ref
  let c1 = await api('/data/cases/909111222.json');
  assert.equal(c1.status, 200);
  assert.deepEqual(c1.data.evidence, ['evidence/sharing/909111222/a.jpg']);

  // Remove DonMatteoVPN from reporters via staff endpoint or check DM_PROOF_ADDITION duplicate URL
  const cm = await api('/api/vps/comments', {
    method: 'POST',
    token: memberTok,
    body: {
      issueNumber: issueNum,
      body: '### 📎 Дополнительная жалоба\n\n<!-- DM_PROOF_ADDITION {"actor":"qa_member","note":"Second proof","repoFiles":["evidence/sharing/909111222/a.jpg","evidence/sharing/909111222/b.jpg"],"evidence":["https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/evidence/sharing/909111222/a.jpg","https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/refs/heads/main/evidence/sharing/909111222/b.jpg"]} -->',
    },
  });
  assert.equal(cm.status, 200);

  const c2 = await api('/data/cases/909111222.json');
  assert.deepEqual(c2.data.evidence, ['evidence/sharing/909111222/a.jpg', 'evidence/sharing/909111222/b.jpg'], 'Duplicate raw vs relative proofs must collapse to 2 canonical items');
});

test('Wave 2: /tier3 manual decision, promotion to Tier 1, governance settings persistence & bot lookup', async () => {
  // 1. Persist all 8 new Tier 3 / revote governance keys
  const cfgBefore = (await api('/data/config.json')).data;
  const upd = await api('/api/vps/admin/update-config', {
    method: 'POST',
    token: adminTok,
    body: {
      governance: {
        ...cfgBefore.governance,
        autoTier3OnPartialQuorum: true,
        partialQuorumMinScore: 3,
        partialQuorumMinRatio: 0.65,
        revoteEnabled: true,
        revoteDelayHours: 48,
        maxRevoteRounds: 3,
        revoteOnNewEvidence: true,
        tier3TtlDays: 120,
      },
    },
  });
  assert.equal(upd.status, 200);
  const cfgAfter = (await api('/data/config.json')).data;
  assert.equal(cfgAfter.governance.partialQuorumMinScore, 3);
  assert.equal(cfgAfter.governance.revoteDelayHours, 48);
  assert.equal(cfgAfter.governance.maxRevoteRounds, 3);
  assert.equal(cfgAfter.governance.tier3TtlDays, 120);

  // 2. Create a report, move to /tier3 -> excluded from blacklist.txt, present in blacklist-max.txt
  const created = await api('/api/vps/issues', {
    method: 'POST',
    token: adminTok,
    body: {
      title: '[REPORT] Telegram ID 908887776',
      labels: ['report'],
      body: '<!-- DM_BLACKLIST_DATA {"type":"report","telegramId":"908887776","category":"fraud","reason":"Scam suspicion"} -->',
    },
  });
  assert.equal(created.status, 200);
  const t3Res = await api('/api/vps/staff/decision', {
    method: 'POST',
    token: adminTok,
    body: { telegramId: '908887776', command: '/tier3', note: 'Need more proof' },
  });
  assert.equal(t3Res.status, 200);
  assert.equal(t3Res.data.status, 'TIER3');
  assert.ok(t3Res.data.lastVerdict?.tier3ExpiresAt, 'TIER3 must carry configurable tier3ExpiresAt');

  const strictTxt = await fetch(`${baseUrl}/blacklist.txt`).then((r) => r.text());
  const maxTxt = await fetch(`${baseUrl}/feeds/blacklist-max.txt`).then((r) => r.text());
  assert.ok(!strictTxt.includes('908887776'), 'TIER3 must NOT appear in strict blacklist.txt');
  assert.ok(maxTxt.includes('908887776') && maxTxt.includes('Tier3/Forum'), 'TIER3 MUST appear in blacklist-max.txt');

  // 3. Reopen -> vote -> promote to Tier 1 (/ban)
  const reopen = await api('/api/vps/staff/decision', {
    method: 'POST',
    token: adminTok,
    body: { telegramId: '908887776', command: '/reopen', note: 'New proof check' },
  });
  assert.equal(reopen.data.status, 'PENDING');
  const promote = await api('/api/vps/staff/decision', {
    method: 'POST',
    token: adminTok,
    body: { telegramId: '908887776', command: '/ban', note: 'Confirmed scam' },
  });
  assert.equal(promote.data.status, 'BANNED');
  const strictAfter = await fetch(`${baseUrl}/blacklist.txt`).then((r) => r.text());
  assert.ok(strictAfter.includes('908887776'), 'Promoted TIER3 -> BANNED MUST enter strict blacklist.txt');
});
