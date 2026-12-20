import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const JWT_SECRET = 'shared-migration-secret-v7';
const AES_KEY = crypto.createHash('sha256').update(`dm-private-requests-v1:${JWT_SECRET}`).digest();

function sealVercelAes(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', AES_KEY, iv);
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

test('lossless migration from GitHub+Vercel snapshot into fresh VPS SQLite preserves all v7.0.0 entities', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-mig-'));
  const seedDir = path.join(tmpDir, 'seed');
  const storageDir = path.join(tmpDir, 'storage');
  fs.mkdirSync(path.join(seedDir, 'data/cases'), { recursive: true });
  fs.mkdirSync(path.join(seedDir, 'data/forum/topics'), { recursive: true });
  fs.mkdirSync(path.join(seedDir, 'feeds'), { recursive: true });

  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);
  const cfg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/config.json'), 'utf8'));
  const roles = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/roles.json'), 'utf8'));
  roles.assignments = { ...(roles.assignments || {}), DonMatteoVPN: 'admin' };

  fs.writeFileSync(path.join(seedDir, 'data/config.json'), JSON.stringify(cfg));
  fs.writeFileSync(path.join(seedDir, 'data/roles.json'), JSON.stringify(roles));
  fs.writeFileSync(path.join(seedDir, 'data/unbans.json'), JSON.stringify({ version: 2, entries: {} }));
  fs.writeFileSync(path.join(seedDir, 'data/notifications.json'), JSON.stringify({ subscribers: {} }));
  fs.writeFileSync(path.join(seedDir, 'data/links.json'), JSON.stringify({
    version: 1,
    byGithub: { DonMatteoVPN: { telegramId: '300000001' }, qa_member: { telegramId: '300000002' } },
    byTelegram: { '300000001': 'DonMatteoVPN', '300000002': 'qa_member' },
  }));
  fs.writeFileSync(path.join(seedDir, 'feeds/external-sources.json'), JSON.stringify({ generatedAt: nowIso, totalUnique: 0, sources: [], entries: {} }));

  // Case with recidivism + acquittal metadata
  fs.writeFileSync(path.join(seedDir, 'data/cases/777111222.json'), JSON.stringify({
    telegramId: '777111222',
    telegramIds: ['777111222'],
    status: 'UNBANNED',
    category: 'fraud',
    summary: 'Acquitted after appeal',
    hadPastBan: true,
    banCount: 2,
    isRecidivist: true,
    unbanReasonType: 'acquitted',
    timeline: [{ eventKey: 'ev1', type: 'ADMIN_UNBANNED', at: nowIso, actor: 'DonMatteoVPN', note: 'Proven innocent' }],
    updatedAt: nowIso,
  }));

  // Public forum topic #1 with post, reactions, poll + vote, bookmark, watch
  fs.writeFileSync(path.join(seedDir, 'data/forum/index.json'), JSON.stringify({
    version: 1, updatedAt: nowIso, nextTopicId: 2, nextPostId: 2, topics: [],
  }));
  fs.writeFileSync(path.join(seedDir, 'data/forum/topics/1.json'), JSON.stringify({
    id: 1,
    categoryId: 'antifraud',
    encrypted: false,
    title: 'Migrated Public Topic',
    body: 'Body migrated from Vercel',
    tags: ['migration', 'v7'],
    attachments: [],
    poll: {
      question: 'Preserve poll votes?',
      options: [{ id: 0, label: 'Yes' }, { id: 1, label: 'No' }],
      multiple: false,
      expiresAt: null,
      votes: { qa_member: [0] },
    },
    author: 'donmatteovpn',
    authorDisplay: 'DonMatteoVPN',
    authorAvatar: '',
    authorRoleId: 'admin',
    pinned: true,
    locked: false,
    solvedPostId: 1,
    deleted: false,
    reactions: { '🔥': ['donmatteovpn'] },
    viewCount: 15,
    bookmarks: ['donmatteovpn'],
    watches: ['donmatteovpn'],
    posts: [{
      id: 1, number: 1, author: 'qa_member', authorDisplay: 'QA Member', authorAvatar: '', authorRoleId: null,
      body: 'Reply migrated losslessly', attachments: [], replyToPostId: null, replyToAuthor: '', replyToSnippet: '',
      reactions: { '👍': ['donmatteovpn'] }, deleted: false, createdAt: nowIso,
    }],
    createdAt: nowIso,
    updatedAt: nowIso,
  }));

  // Encrypted private club topic
  fs.writeFileSync(path.join(seedDir, 'data/forum/private.enc.json'), JSON.stringify(sealVercelAes({
    version: 1,
    nextTopicId: 900002,
    nextPostId: 900002,
    topics: [{
      id: 900001,
      categoryId: 'verified-club',
      encrypted: true,
      title: 'Top Secret Club Intel',
      body: 'Encrypted club body preserved on VPS',
      tags: ['private'],
      attachments: [],
      poll: null,
      author: 'donmatteovpn',
      authorDisplay: 'DonMatteoVPN',
      authorAvatar: '',
      authorRoleId: 'admin',
      pinned: false,
      locked: false,
      solvedPostId: null,
      deleted: false,
      reactions: {},
      viewCount: 3,
      bookmarks: [],
      watches: ['donmatteovpn'],
      posts: [{
        id: 900001, number: 1, author: 'donmatteovpn', authorDisplay: 'DonMatteoVPN',
        body: 'Private club follow-up', attachments: [], reactions: {}, deleted: false, createdAt: nowIso,
      }],
      createdAt: nowIso,
      updatedAt: nowIso,
    }],
  })));

  // Encrypted forum moderation reports
  fs.writeFileSync(path.join(seedDir, 'data/forum/reports.enc.json'), JSON.stringify(sealVercelAes({
    version: 1,
    nextId: 2,
    items: [{
      id: 1, topicId: 1, postId: 1, reporter: 'qa_member', reason: 'Migrated mod report',
      status: 'open', createdAt: nowIso, resolvedAt: null, resolvedBy: null,
    }],
  })));

  // Encrypted unified inbox events & read state
  fs.writeFileSync(path.join(seedDir, 'data/inbox-state.enc.json'), JSON.stringify(sealVercelAes({
    version: 1,
    syncVersion: 5,
    events: [{
      key: 'mig_ev_1', kind: 'forumMention', targetKey: 'donmatteovpn',
      badge: 'Упоминание', title: 'Migrated mention alert', body: 'Hello from Vercel',
      route: '/forum/topic/1', at: nowIso,
    }],
    userStates: {
      donmatteovpn: { readKeys: ['mig_ev_1'], dismissedKeys: [], version: 5 },
    },
  })));

  // Encrypted private source request
  fs.writeFileSync(path.join(seedDir, 'data/private-requests.enc.json'), JSON.stringify(sealVercelAes({
    version: 1,
    nextNumber: 102,
    items: [{
      number: 101,
      kind: 'source-request',
      state: 'open',
      reviewStage: '',
      archived: false,
      deleted: false,
      applicant: 'qa_member',
      applicantTelegramId: '300000002',
      title: '[SOURCE] Migrated Request',
      payload: { name: 'Migrated Feed', url: 'https://example.invalid/mig.txt', trustTier: 'unverified' },
      chat: [{ author: 'qa_member', body: 'Please review', at: nowIso }],
      previousRejectReason: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    }],
  })));

  // Users store with visitCount=7 and 1 active ban
  fs.writeFileSync(path.join(seedDir, 'data/users.json'), JSON.stringify({
    version: 1,
    users: {
      donmatteovpn: {
        key: 'donmatteovpn', githubLogin: 'DonMatteoVPN', telegramId: '300000001',
        username: 'DonMatteoVPN', displayName: 'DonMatteoVPN', methods: ['github', 'telegram'],
        visitCount: 7, activeDays30: [todayStr], firstSeenAt: nowIso, lastSeenAt: nowIso,
      },
      banned_user: {
        key: 'banned_user', githubLogin: 'banned_user', telegramId: '300000099',
        displayName: 'Banned User', methods: ['github'], visitCount: 2, activeDays30: [todayStr],
        firstSeenAt: nowIso, lastSeenAt: nowIso,
      },
    },
    bans: {
      banned_user: {
        active: true, key: 'banned_user', githubLogin: 'banned_user', telegramId: '300000099',
        reason: 'Migrated platform ban', bannedBy: 'DonMatteoVPN', bannedAt: nowIso,
      },
    },
  }));

  // Encrypted audit log
  fs.writeFileSync(path.join(seedDir, 'data/audit-log.enc.json'), JSON.stringify(sealVercelAes({
    version: 1,
    nextId: 2,
    items: [{
      id: 1, actor: 'DonMatteoVPN', action: 'source_quarantine_approve', target: 'bedolaga',
      summary: 'Migrated quarantine approval', meta: { migrated: true }, createdAt: nowIso,
    }],
  })));

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const proc = spawn('node', ['vps-docker/server.mjs'], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      PUBLIC_BASE_URL: baseUrl,
      STORAGE_DIR: storageDir,
      SEED_DIR: seedDir,
      JWT_SECRET,
      IMPORT_GITHUB_ISSUES_ON_BOOT: 'false',
      SYNC_TO_GITHUB: 'false',
      ENABLE_BOT_POLLING: 'false',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`${baseUrl}/health`);
        if (r.ok) { ready = true; break; }
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.ok(ready, 'VPS server failed to boot during migration test');

    const adminTok = signJwt({ id: '300000001', username: 'DonMatteoVPN', displayName: 'DonMatteoVPN' });
    const memberTok = signJwt({ id: '300000002', username: 'qa_member', displayName: 'QA Member' });
    const get = async (p, tok = '') => {
      const r = await fetch(`${baseUrl}${p}`, { headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
      return { status: r.status, data: await r.json().catch(() => null) };
    };

    // 1. Public forum topic #1 + post + poll vote + reaction + bookmark
    const pubT = await get('/api/forum/topics/1', adminTok);
    assert.equal(pubT.status, 200);
    assert.equal(pubT.data.topic.title, 'Migrated Public Topic');
    assert.equal(pubT.data.topic.pinned, true);
    assert.equal(pubT.data.topic.solvedPostId, 1);
    assert.equal(pubT.data.topic.bookmarked, true);
    assert.equal(pubT.data.topic.reactions['🔥']?.count, 1);
    assert.equal(pubT.data.topic.poll?.totalVotes, 1);
    assert.equal(pubT.data.topic.posts.length, 1);
    assert.equal(pubT.data.topic.posts[0].body, 'Reply migrated losslessly');
    assert.equal(pubT.data.topic.posts[0].reactions['👍']?.count, 1);

    // 2. Decrypted private club topic visible ONLY to admin
    assert.equal((await get('/api/forum/topics/900001', memberTok)).status, 403);
    const privT = await get('/api/forum/topics/900001', adminTok);
    assert.equal(privT.status, 200);
    assert.equal(privT.data.topic.title, 'Top Secret Club Intel');
    assert.equal(privT.data.topic.posts.length, 1);

    // 3. Forum reports
    const reps = await get('/api/forum/reports', adminTok);
    assert.equal(reps.status, 200);
    assert.ok(reps.data.reports.some((r) => r.reason === 'Migrated mod report'));

    // 4. Inbox event & read state
    const inbox = await get('/api/notifications/inbox', adminTok);
    assert.equal(inbox.status, 200);
    const migEv = inbox.data.items.find((x) => x.key === 'mig_ev_1');
    assert.ok(migEv, 'Expected migrated inbox event mig_ev_1');
    assert.equal(migEv.read, true, 'Read state must be preserved');

    // 5. Private requests
    const preqs = await get('/api/private-requests?kind=source-request&state=all', adminTok);
    assert.equal(preqs.status, 200);
    assert.ok(preqs.data.requests.some((x) => x.title === '[SOURCE] Migrated Request' && (x.chat || []).length === 1));

    // 6. Users (visitCount=7) & active ban
    const users = await get('/api/admin/users', adminTok);
    assert.equal(users.status, 200);
    const dmUser = users.data.users.find((u) => String(u.githubLogin || '').toLowerCase() === 'donmatteovpn');
    assert.equal(dmUser?.visitCount, 7, 'visitCount must migrate losslessly');
    const bUser = users.data.users.find((u) => String(u.githubLogin || '').toLowerCase() === 'banned_user');
    assert.equal(bUser?.banned, true, 'Active platform ban must migrate losslessly');

    // 7. Audit log
    const audit = await get('/api/admin/audit-log', adminTok);
    assert.equal(audit.status, 200);
    assert.ok(audit.data.items.some((x) => x.action === 'source_quarantine_approve' && x.summary === 'Migrated quarantine approval'));

    // 8. Case metadata (recidivism + acquittal)
    const cRes = await get('/data/cases/777111222.json');
    assert.equal(cRes.status, 200);
    assert.equal(cRes.data.banCount, 2);
    assert.equal(cRes.data.isRecidivist, true);
    assert.equal(cRes.data.unbanReasonType, 'acquitted');
  } finally {
    proc.kill('SIGTERM');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
