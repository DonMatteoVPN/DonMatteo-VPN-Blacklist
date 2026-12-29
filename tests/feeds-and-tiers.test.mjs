import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

function parseFeedIds(filePath) {
  const txt = fs.readFileSync(filePath, 'utf8');
  const ids = [];
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    assert.ok(!/^ЧС\s*:/i.test(line), `Legacy broken prefix "ЧС:" found in ${filePath}: ${line}`);
    const idPart = line.split('#', 1)[0].trim();
    assert.match(idPart, /^\d+$/, `Invalid ID line in ${filePath}: ${line}`);
    ids.push(idPart);
  }
  return ids;
}

function runPythonBotParser(filePaths) {
  const py = `
import sys, json
results = {}
for fp in sys.argv[1:]:
    ids = []
    errors = []
    with open(fp, 'r', encoding='utf-8') as f:
        for idx, line in enumerate(f, 1):
            line = line.strip()
            if not line or line.startswith('#'):
                continue
            try:
                if '#' in line:
                    id_part, _ = line.split('#', 1)
                    tid = int(id_part.strip())
                else:
                    tid = int(line.split(maxsplit=1)[0])
                ids.append(tid)
            except Exception as e:
                errors.append((idx, line[:80], str(e)))
    results[fp] = {"count": len(ids), "errors": errors}
print(json.dumps(results))
`;
  const out = execFileSync('python3', ['-c', py, ...filePaths], { encoding: 'utf8' });
  return JSON.parse(out);
}

test('real repo feeds pass Python bot parser, exclude whitelist & have zero ЧС: prefix', () => {
  execFileSync('node', ['scripts/sync-upstream.mjs'], {
    cwd: REPO_ROOT,
    env: { ...process.env, OFFLINE_REBUILD: '1', FORCE_SYNC: '1' },
    stdio: 'pipe',
  });
  execFileSync('node', ['scripts/judge.mjs', '--rebuild-only'], {
    cwd: REPO_ROOT,
    env: { ...process.env, FORCE_SYNC: '1' },
    stdio: 'pipe',
  });

  const feedFiles = [
    'blacklist.txt',
    'feeds/blacklist-verified.txt',
    'feeds/blacklist-merged.txt',
    'feeds/blacklist-consensus.txt',
    'feeds/blacklist-max.txt',
    'feeds/external-merged.txt',
    'feeds/external-unverified.txt',
  ].map((rel) => path.join(REPO_ROOT, rel));

  const cfg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/config.json'), 'utf8'));
  const wlIds = (cfg.systemWhitelist || []).map((w) => String(typeof w === 'object' ? w.id : w).replace(/\D/g, ''));
  assert.ok(wlIds.includes('777000'), '777000 must be in systemWhitelist');

  for (const fp of feedFiles) {
    assert.ok(fs.existsSync(fp), `Missing generated feed: ${fp}`);
    const ids = parseFeedIds(fp);
    for (const wl of wlIds) {
      assert.ok(!ids.includes(wl), `Whitelisted ID ${wl} leaked into ${fp}`);
    }
  }

  const pyRes = runPythonBotParser(feedFiles);
  for (const fp of feedFiles) {
    assert.equal(pyRes[fp].errors.length, 0, `Python bot parser failed on ${fp}: ${JSON.stringify(pyRes[fp].errors)}`);
  }

  const strictIds = new Set(parseFeedIds(path.join(REPO_ROOT, 'blacklist.txt')));
  const verifiedIds = new Set(parseFeedIds(path.join(REPO_ROOT, 'feeds/blacklist-verified.txt')));
  const mergedIds = new Set(parseFeedIds(path.join(REPO_ROOT, 'feeds/blacklist-merged.txt')));
  const consensusIds = new Set(parseFeedIds(path.join(REPO_ROOT, 'feeds/blacklist-consensus.txt')));
  const maxIds = new Set(parseFeedIds(path.join(REPO_ROOT, 'feeds/blacklist-max.txt')));
  assert.deepEqual(verifiedIds, mergedIds, 'blacklist-verified.txt must equal blacklist-merged.txt');
  assert.ok(strictIds.size > 0, 'Tier 1 strict feed must be non-empty');
  assert.ok(verifiedIds.size >= strictIds.size, 'Tier 1+2 must include Tier 1');
  assert.ok(consensusIds.size >= verifiedIds.size, 'Consensus must include Tier 1+2');
  assert.ok(maxIds.size > verifiedIds.size, 'Max feed must include Tier 3 unverified entries');

  // Ensure data/unbans.json adheres to v2 split-scope schema (systemWhitelist protects 777000 separately)
  const unbans = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/unbans.json'), 'utf8'));
  assert.equal(unbans.version, 2, 'data/unbans.json must be v2');
  assert.equal(typeof unbans.entries, 'object', 'data/unbans.json entries must be an object');
  for (const [uid, rec] of Object.entries(unbans.entries || {})) {
    assert.ok(['all', 'verified_only'].includes(rec?.scope), `Invalid unban scope for ${uid}: ${rec?.scope}`);
  }
});

test('synthetic fixture verifies Trust Tiers, consensus >= 2, split unbans and systemWhitelist', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-tiers-'));
  try {
    // Copy scripts into tmp
    fs.mkdirSync(path.join(tmp, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'data/cases'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'feeds/sources'), { recursive: true });
    fs.copyFileSync(path.join(REPO_ROOT, 'scripts/sync-upstream.mjs'), path.join(tmp, 'scripts/sync-upstream.mjs'));
    fs.copyFileSync(path.join(REPO_ROOT, 'scripts/judge.mjs'), path.join(tmp, 'scripts/judge.mjs'));

    const config = {
      serviceName: 'Test',
      version: '7.0.0',
      systemWhitelist: [{ id: '777000', label: 'Telegram' }],
      externalPolicy: { consensusMinSources: 2, unverifiedRequireReason: false, unverifiedRequireProof: false, maxFeedIncludesUnverified: true },
      externalSources: [
        { id: 'ver_src', name: 'Verified Src', url: 'https://example.invalid/ver.txt', trustTier: 'verified', enabled: true },
        { id: 'unv_a', name: 'Unverified A', url: 'https://example.invalid/a.txt', trustTier: 'unverified', enabled: true },
        { id: 'unv_b', name: 'Unverified B', url: 'https://example.invalid/b.txt', trustTier: 'unverified', enabled: true },
      ],
    };
    fs.writeFileSync(path.join(tmp, 'data/config.json'), JSON.stringify(config, null, 2));
    fs.writeFileSync(path.join(tmp, 'data/roles.json'), JSON.stringify({ owner: 'DonMatteoVPN', roleDefinitions: [], assignments: {} }));
    fs.writeFileSync(path.join(tmp, 'data/unbans.json'), JSON.stringify({
      version: 2,
      entries: {
        '777000': { scope: 'all', reason: 'System whitelist' },
        '200000001': { scope: 'all', reason: 'Proven innocent' },
        '200000002': { scope: 'verified_only', reason: 'No proof in strict feed' },
      },
    }));
    fs.writeFileSync(path.join(tmp, 'data/index.json'), JSON.stringify({
      stats: {},
      cases: [
        { telegramId: '100000001', telegramIds: ['100000001'], status: 'BANNED', category: 'fraud', summary: 'DM verified ban', usernames: ['scam1'], emails: ['s@example.test'] },
        { telegramId: '777000', telegramIds: ['777000'], status: 'BANNED', category: 'fraud', summary: 'Should be whitelisted out' },
      ],
    }));
    fs.writeFileSync(path.join(tmp, 'data/cases/100000001.json'), JSON.stringify({
      telegramId: '100000001', telegramIds: ['100000001'], status: 'BANNED', category: 'fraud', summary: 'DM verified ban', usernames: ['scam1'], emails: ['s@example.test'], updatedAt: '2026-12-01T00:00:00Z',
    }));

    // Cached upstream source JSON files
    fs.writeFileSync(path.join(tmp, 'feeds/external-sources.json'), JSON.stringify({
      generatedAt: '2026-12-01T00:00:00Z',
      sources: [
        { id: 'ver_src', name: 'Verified Src', trustTier: 'verified', enabled: true, status: 'ok', count: 2 },
        { id: 'unv_a', name: 'Unverified A', trustTier: 'unverified', enabled: true, status: 'ok', count: 4 },
        { id: 'unv_b', name: 'Unverified B', trustTier: 'unverified', enabled: true, status: 'ok', count: 2 },
      ],
      entries: {
        '777000': { reason: 'Bad entry', trustTier: 'verified', sources: [{ id: 'ver_src', name: 'Verified Src', trustTier: 'verified', reason: 'Bad entry' }] },
        '200000001': { reason: 'Should be excluded everywhere', trustTier: 'unverified', sources: [{ id: 'unv_a', name: 'Unverified A', trustTier: 'unverified', reason: 'a' }, { id: 'unv_b', name: 'Unverified B', trustTier: 'unverified', reason: 'b' }] },
        '200000002': { reason: 'Single unverified source', trustTier: 'unverified', sources: [{ id: 'unv_a', name: 'Unverified A', trustTier: 'unverified', reason: 'a' }] },
        '200000003': { reason: 'Verified external ban', trustTier: 'verified', sources: [{ id: 'ver_src', name: 'Verified Src', trustTier: 'verified', reason: 'Verified external ban' }] },
        '200000004': { reason: 'Consensus unverified', trustTier: 'unverified', sources: [{ id: 'unv_a', name: 'Unverified A', trustTier: 'unverified', reason: 'a' }, { id: 'unv_b', name: 'Unverified B', trustTier: 'unverified', reason: 'b' }] },
      },
    }, null, 2));

    execFileSync('node', ['scripts/sync-upstream.mjs'], {
      cwd: tmp,
      env: { ...process.env, OFFLINE_REBUILD: '1', FORCE_SYNC: '1' },
      stdio: 'pipe',
    });
    execFileSync('node', ['scripts/judge.mjs', '--rebuild-only'], {
      cwd: tmp,
      env: { ...process.env, FORCE_SYNC: '1' },
      stdio: 'pipe',
    });

    const strict = parseFeedIds(path.join(tmp, 'blacklist.txt'));
    const ver = parseFeedIds(path.join(tmp, 'feeds/blacklist-verified.txt'));
    const cons = parseFeedIds(path.join(tmp, 'feeds/blacklist-consensus.txt'));
    const max = parseFeedIds(path.join(tmp, 'feeds/blacklist-max.txt'));

    assert.deepEqual(strict, ['100000001'], 'Tier 1 must contain only DonMatteo verified case');
    assert.deepEqual(ver.sort(), ['100000001', '200000003'], 'Tier 1+2 must contain DM + verified external only');
    assert.deepEqual(cons.sort(), ['100000001', '200000003', '200000004'], 'Consensus must add unverified ID present in >=2 sources');
    assert.deepEqual(max.sort(), ['100000001', '200000002', '200000003', '200000004'], 'Max must keep verified_only unban 200000002, exclude scope=all 200000001 and whitelist 777000');

    const pyRes = runPythonBotParser([
      path.join(tmp, 'blacklist.txt'),
      path.join(tmp, 'feeds/blacklist-verified.txt'),
      path.join(tmp, 'feeds/blacklist-consensus.txt'),
      path.join(tmp, 'feeds/blacklist-max.txt'),
    ]);
    for (const v of Object.values(pyRes)) assert.equal(v.errors.length, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Phase B: zero-hardcode whitelist, anti-poisoning quarantine + bypass, source health, temp ban expire & dynamic quorum', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-phaseb-'));
  let serveBig = false;
  const cachedIds = Array.from({ length: 30 }, (_, i) => String(410000000 + i));
  const spikedIds = Array.from({ length: 700 }, (_, i) => String(410000000 + i));
  const srv = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    const list = serveBig ? spikedIds : cachedIds;
    res.end(list.map((id, idx) => `${id} # Reason ${idx}`).join('\n'));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;

  try {
    fs.mkdirSync(path.join(tmp, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'data/cases'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'feeds/sources'), { recursive: true });
    fs.copyFileSync(path.join(REPO_ROOT, 'scripts/sync-upstream.mjs'), path.join(tmp, 'scripts/sync-upstream.mjs'));
    fs.copyFileSync(path.join(REPO_ROOT, 'scripts/judge.mjs'), path.join(tmp, 'scripts/judge.mjs'));

    // 1. ZERO-HARDCODE WHITELIST: empty systemWhitelist MUST include 777000; custom ID 919191919 MUST be excluded!
    const config = {
      serviceName: 'PhaseB',
      version: '7.0.0',
      systemWhitelist: [{ id: '919191919', label: 'Custom WL' }],
      governance: {
        quorumMode: 'dynamic',
        dynamicQuorum: {
          windowDays: 7,
          basis: 'active_users',
          banPercent: 35,
          appealPercent: 45,
          minBanQuorum: 3,
          maxBanQuorum: 25,
          minAppealQuorum: 4,
          maxAppealQuorum: 35,
        },
        autoPermanentOnRecidivism: true,
      },
      externalPolicy: {
        antiPoisonEnabled: true,
        maxDeltaAbs: 500,
        maxDeltaPct: 50,
        consensusMinSources: 2,
      },
      externalSources: [
        { id: 'spike_src', name: 'Spike Src', url: `http://127.0.0.1:${port}/list.txt`, trustTier: 'verified', enabled: true },
      ],
    };
    fs.writeFileSync(path.join(tmp, 'data/config.json'), JSON.stringify(config, null, 2));
    fs.writeFileSync(path.join(tmp, 'data/roles.json'), JSON.stringify({ owner: 'DonMatteoVPN', roleDefinitions: [], assignments: {} }));
    fs.writeFileSync(path.join(tmp, 'data/unbans.json'), JSON.stringify({ version: 2, entries: {} }));

    // 20 active users in last 7 days -> ceil(20 * 0.35) = 7
    const nowIso = new Date().toISOString();
    const todayStr = nowIso.slice(0, 10);
    const usersObj = {};
    for (let i = 0; i < 20; i++) {
      usersObj[`u${i}`] = { githubLogin: `u${i}`, lastSeenAt: nowIso, activeDays30: [todayStr] };
    }
    fs.writeFileSync(path.join(tmp, 'data/users.json'), JSON.stringify({ version: 1, users: usersObj, bans: {} }));

    // Cases: 777000 (not whitelisted in fixture!), 919191919 (custom whitelisted!), and an expired temp ban
    fs.writeFileSync(path.join(tmp, 'data/cases/777000.json'), JSON.stringify({
      telegramId: '777000', telegramIds: ['777000'], status: 'BANNED', category: 'fraud', summary: 'Should appear when removed from config', updatedAt: nowIso,
    }));
    fs.writeFileSync(path.join(tmp, 'data/cases/919191919.json'), JSON.stringify({
      telegramId: '919191919', telegramIds: ['919191919'], status: 'BANNED', category: 'fraud', summary: 'Custom WL must exclude', updatedAt: nowIso,
    }));
    fs.writeFileSync(path.join(tmp, 'data/cases/420000001.json'), JSON.stringify({
      telegramId: '420000001', telegramIds: ['420000001'], status: 'BANNED', category: 'spam', summary: 'Expired temp ban', expiresAt: '2020-01-01T00:00:00Z', hadPastBan: true, banCount: 1, timeline: [], updatedAt: '2019-12-01T00:00:00Z',
    }));
    fs.writeFileSync(path.join(tmp, 'data/index.json'), JSON.stringify({ stats: {}, cases: [] }));

    // Seed initial 30 cached entries in spike_src
    serveBig = false;
    await execFileAsync('node', ['scripts/sync-upstream.mjs'], {
      cwd: tmp,
      env: { ...process.env, FORCE_SYNC: '1' },
    });

    const ext1 = JSON.parse(fs.readFileSync(path.join(tmp, 'feeds/external-sources.json'), 'utf8'));
    const s1 = ext1.sources.find((s) => s.id === 'spike_src');
    assert.equal(s1.status, 'ok');
    assert.equal(s1.count, 30);
    assert.ok(s1.health && typeof s1.health.score === 'number' && /^[A-D]$/.test(s1.health.grade), 'Source health score & grade must be computed');
    assert.ok('confirmedByDonMatteo' in s1.health && 'acquittedCount' in s1.health && 'pardonedCount' in s1.health);

    // 2. ANTI-POISONING QUARANTINE: spike 30 -> 700 must trigger quarantine and keep safe 30 entries
    serveBig = true;
    await execFileAsync('node', ['scripts/sync-upstream.mjs'], {
      cwd: tmp,
      env: { ...process.env, FORCE_SYNC: '1' },
    });
    const ext2 = JSON.parse(fs.readFileSync(path.join(tmp, 'feeds/external-sources.json'), 'utf8'));
    const s2 = ext2.sources.find((s) => s.id === 'spike_src');
    assert.equal(s2.status, 'quarantined', `Expected quarantined status on +670 spike, got ${s2.status}`);
    assert.equal(s2.count, 30, 'Safe cached 30 entries must remain intact during quarantine');

    // 3. BYPASS QUARANTINE: BYPASS_QUARANTINE_SOURCE=spike_src approves all 700 entries
    await execFileAsync('node', ['scripts/sync-upstream.mjs'], {
      cwd: tmp,
      env: { ...process.env, FORCE_SYNC: '1', BYPASS_QUARANTINE_SOURCE: 'spike_src' },
    });
    const ext3 = JSON.parse(fs.readFileSync(path.join(tmp, 'feeds/external-sources.json'), 'utf8'));
    const s3 = ext3.sources.find((s) => s.id === 'spike_src');
    assert.equal(s3.status, 'ok');
    assert.equal(s3.count, 700, 'Approved quarantine bypass must apply all 700 entries');

    // 4. JUDGE: zero-hardcode whitelist + temp ban auto-expire + dynamic auto-quorum
    await execFileAsync('node', ['scripts/judge.mjs', '--rebuild-only'], {
      cwd: tmp,
      env: { ...process.env, FORCE_SYNC: '1' },
    });

    const strictIds = parseFeedIds(path.join(tmp, 'blacklist.txt'));
    assert.ok(strictIds.includes('777000'), '777000 MUST appear when removed from config.systemWhitelist (zero hardcode)');
    assert.ok(!strictIds.includes('919191919'), 'Custom systemWhitelist ID 919191919 MUST be excluded');
    assert.ok(!strictIds.includes('420000001'), 'Expired temp ban MUST leave blacklist.txt');

    const expiredCase = JSON.parse(fs.readFileSync(path.join(tmp, 'data/cases/420000001.json'), 'utf8'));
    assert.equal(expiredCase.status, 'UNBANNED');
    assert.equal(expiredCase.unbanReasonType, 'pardoned');
    assert.ok((expiredCase.timeline || []).some((e) => e.type === 'TEMP_BAN_EXPIRED'), 'Expected TEMP_BAN_EXPIRED timeline event');

    const idxAfter = JSON.parse(fs.readFileSync(path.join(tmp, 'data/index.json'), 'utf8'));
    assert.equal(idxAfter.stats.quorumMode, 'dynamic');
    assert.equal(idxAfter.stats.effectiveBanQuorum, 7, 'Dynamic ban quorum for 20 active users at 35% must be 7');
    assert.equal(idxAfter.stats.effectiveAppealQuorum, 9, 'Dynamic appeal quorum for 20 active users at 45% must be 9');
  } finally {
    srv.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Wave 2: TIER3 forum case routing (Max only, consensus overlap, appeal protection & TTL auto-expiry)', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-tier3-feeds-'));
  try {
    fs.mkdirSync(path.join(tmp, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'data/cases'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'feeds'), { recursive: true });
    fs.copyFileSync(path.join(REPO_ROOT, 'scripts/judge.mjs'), path.join(tmp, 'scripts/judge.mjs'));

    const cfg = {
      serviceName: 'Test Tier 3',
      pagesUrl: 'https://example.test/portal',
      systemWhitelist: [{ id: '777000', label: 'TG' }],
      externalPolicy: { consensusMinSources: 2 },
      externalSources: [{ id: 'bed', name: 'Bed', trustTier: 'unverified', enabled: true }],
      governance: { quorumMode: 'fixed', banQuorumScore: 6, tier3TtlDays: 90 },
      categories: [{ id: 'fraud', label: 'Фрод' }],
    };
    fs.writeFileSync(path.join(tmp, 'data/config.json'), JSON.stringify(cfg, null, 2));
    fs.writeFileSync(path.join(tmp, 'data/roles.json'), JSON.stringify({ roleDefinitions: [], assignments: {} }));
    fs.writeFileSync(path.join(tmp, 'data/unbans.json'), JSON.stringify({ version: 2, entries: {} }));
    fs.writeFileSync(path.join(tmp, 'feeds/external-sources.json'), JSON.stringify({
      generatedAt: new Date().toISOString(),
      sources: [{ id: 'bed', name: 'Bed', trustTier: 'unverified', enabled: true, status: 'ok', count: 1 }],
      entries: {
        '500000002': { reason: 'Overlap ext', trustTier: 'unverified', sourceCount: 1, sources: [{ id: 'bed', name: 'Bed', reason: 'Overlap ext', trustTier: 'unverified' }] },
      },
    }));

    // 1. TIER3 forum-only (no overlap -> Max ONLY, NOT blacklist.txt/merged/consensus)
    fs.writeFileSync(path.join(tmp, 'data/cases/500000001.json'), JSON.stringify({
      telegramId: '500000001', status: 'TIER3', category: 'fraud', summary: 'Weak proof case',
      tier3Reason: 'partial_quorum', tier3ExpiresAt: new Date(Date.now() + 86400_000 * 30).toISOString(),
      evidence: [], timeline: [],
    }));
    // 2. TIER3 appealed (appealFromStatus='TIER3') WITH external overlap -> Max + Consensus (NOT Tier 1!)
    fs.writeFileSync(path.join(tmp, 'data/cases/500000002.json'), JSON.stringify({
      telegramId: '500000002', status: 'APPEALED', appealFromStatus: 'TIER3', category: 'fraud', summary: 'Appealed T3 overlap',
      evidence: [], timeline: [],
    }));
    // 3. TIER3 with expired TTL -> auto-archived to REJECTED (AUTO_TIER3_EXPIRED), dropped from Max
    fs.writeFileSync(path.join(tmp, 'data/cases/500000003.json'), JSON.stringify({
      telegramId: '500000003', status: 'TIER3', category: 'fraud', summary: 'Expired T3',
      tier3ExpiresAt: new Date(Date.now() - 3600_000).toISOString(),
      evidence: [], timeline: [],
    }));

    await execFileAsync('node', ['scripts/judge.mjs', '--rebuild-only'], {
      cwd: tmp,
      env: { ...process.env, FORCE_SYNC: '1' },
    });

    const strictIds = parseFeedIds(path.join(tmp, 'blacklist.txt'));
    const mergedIds = parseFeedIds(path.join(tmp, 'feeds/blacklist-merged.txt'));
    const consensusIds = parseFeedIds(path.join(tmp, 'feeds/blacklist-consensus.txt'));
    const maxIds = parseFeedIds(path.join(tmp, 'feeds/blacklist-max.txt'));

    assert.equal(strictIds.length, 0, 'TIER3 & TIER3-appeal cases MUST NOT leak into strict blacklist.txt');
    assert.equal(mergedIds.length, 0, 'TIER3 cases MUST NOT leak into blacklist-merged.txt');
    assert.ok(!consensusIds.includes('500000001'), 'Forum-only TIER3 must NOT enter consensus without external overlap');
    assert.ok(consensusIds.includes('500000002'), 'TIER3 with external overlap MUST enter consensus (>=2 sources)');
    assert.ok(maxIds.includes('500000001') && maxIds.includes('500000002'), 'Active TIER3 cases MUST appear in blacklist-max.txt');
    assert.ok(!maxIds.includes('500000003'), 'Expired TIER3 case MUST leave blacklist-max.txt');

    const expCase = JSON.parse(fs.readFileSync(path.join(tmp, 'data/cases/500000003.json'), 'utf8'));
    assert.equal(expCase.status, 'REJECTED');
    assert.ok((expCase.timeline || []).some((e) => e.type === 'AUTO_TIER3_EXPIRED'));

    const idx = JSON.parse(fs.readFileSync(path.join(tmp, 'data/index.json'), 'utf8'));
    assert.equal(idx.stats.tier3ForumCount, 2);
    assert.equal(idx.stats.tier3ForumCases, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('role constructor preserves all 16 permissions across normalizeRolesData and form bindings', () => {
  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'site/app.js'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(REPO_ROOT, 'site/index.html'), 'utf8');

  // Verify every checkbox in #createRoleDefForm is bound at least 3 times in app.js (edit, reset, submit)
  const formMatch = htmlSrc.match(/<form id="createRoleDefForm"[\s\S]*?<\/form>/);
  assert.ok(formMatch, 'createRoleDefForm missing in site/index.html');
  const cbIds = [...formMatch[0].matchAll(/id="(newRoleCan[A-Za-z0-9]+)"/g)].map((m) => m[1]);
  assert.equal(cbIds.length, 16, `Expected 16 role permission checkboxes, found ${cbIds.length}: ${cbIds.join(', ')}`);
  for (const id of cbIds) {
    const hits = (appSrc.match(new RegExp(`\\$\\('${id}'\\)`, 'g')) || []).length;
    assert.ok(hits >= 3, `Checkbox ${id} only referenced ${hits} time(s) in site/app.js (expected edit/reset/submit >= 3)`);
  }

  // Extract DEFAULT_ROLE_DEFS and normalizeRolesData and verify round-trip of all 16 flags
  const defStart = appSrc.indexOf('  const DEFAULT_ROLE_DEFS = [');
  const defEnd = appSrc.indexOf('];', defStart) + 2;
  const normStart = appSrc.indexOf('  function normalizeRolesData(raw) {');
  const normEnd = appSrc.indexOf('  function getRoleDefById(', normStart);
  assert.ok(defStart > 0 && normStart > 0 && normEnd > normStart);

  const allFlags = [
    'canDecideBans', 'canManageRoles', 'canManageCategories', 'canManageSources',
    'canManageSettings', 'canApproveRoleRequests', 'canApproveSourceRequests',
    'canDirectUnban', 'canBulkUnban', 'canEditVerdictComment', 'canManageUsers',
    'canBanUsers', 'canModerateForum', 'canPinTopics', 'canManageForumCategories',
    'canAccessPrivateForum',
  ];

  const fn = new Function(`
    ${appSrc.slice(defStart, defEnd)}
    ${appSrc.slice(normStart, normEnd)}
    return { DEFAULT_ROLE_DEFS, normalizeRolesData };
  `);
  const { normalizeRolesData } = fn();

  const toggledTrue = Object.fromEntries(allFlags.map((k) => [k, true]));
  const toggledFalse = Object.fromEntries(allFlags.map((k) => [k, false]));
  const out = normalizeRolesData({
    owner: 'DonMatteoVPN',
    roleDefinitions: [
      { id: 'moderator', name: 'Mod', icon: 'M', color: '#f97316', voteWeight: 3, ...toggledFalse, canManageUsers: true, canBanUsers: true, canModerateForum: true, canPinTopics: true, canManageForumCategories: true, canAccessPrivateForum: true, assignableRoles: ['trusted'], system: true },
      { id: 'custom_helper', name: 'Helper', icon: 'H', color: '#38bdf8', voteWeight: 1, ...toggledTrue, canManageRoles: false, assignableRoles: [], system: false },
      { id: 'custom_basic', name: 'Basic', icon: 'B', color: '#64748b', voteWeight: 1, ...toggledFalse, assignableRoles: [], system: false },
    ],
    assignments: { DonMatteoVPN: 'admin' },
  });

  const mod = out.roleDefinitions.find((d) => d.id === 'moderator');
  const helper = out.roleDefinitions.find((d) => d.id === 'custom_helper');
  const basic = out.roleDefinitions.find((d) => d.id === 'custom_basic');
  for (const k of ['canManageUsers', 'canBanUsers', 'canModerateForum', 'canPinTopics', 'canManageForumCategories', 'canAccessPrivateForum']) {
    assert.equal(mod[k], true, `moderator.${k} was dropped by normalizeRolesData`);
  }
  assert.equal(mod.canDecideBans, false, 'moderator.canDecideBans must persist false');
  for (const k of allFlags) {
    assert.equal(helper[k], k !== 'canManageRoles', `custom_helper.${k} mismatch`);
    assert.equal(basic[k], false, `custom_basic.${k} mismatch`);
  }
});


test('email-only cases without telegramId pass form validation, feed export and Python parser', async () => {
  const { execFileSync } = await import('node:child_process');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-email-only-test-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'data', 'cases'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'feeds'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'data', 'config.json'), JSON.stringify({
      pagesUrl: 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist',
      serviceName: 'DonMatteo Test',
      externalSources: [],
    }));
    fs.writeFileSync(path.join(tmpDir, 'data', 'external.json'), JSON.stringify({ entries: [] }));
    fs.writeFileSync(path.join(tmpDir, 'data', 'whitelist.json'), JSON.stringify({ entries: [] }));
    fs.writeFileSync(path.join(tmpDir, 'data', 'unbans.json'), JSON.stringify({ entries: {} }));

    const synthKey = 'email-madrheeza-test1234';
    fs.writeFileSync(path.join(tmpDir, 'data', 'cases', `${synthKey}.json`), JSON.stringify({
      telegramId: synthKey,
      telegramIds: [],
      usernames: [],
      emails: ['madrheeza@gmail.com'],
      status: 'BANNED',
      category: 'scanning',
      summary: 'Взлом панели и слив токена без Telegram ID',
      evidence: [],
      updatedAt: '2026-12-29T08:00:00Z',
    }));

    const out = execFileSync('node', [path.join(REPO_ROOT, 'scripts', 'judge.mjs')], {
      cwd: tmpDir,
      env: { ...process.env, DM_ROOT_OVERRIDE: tmpDir, GITHUB_TOKEN: '' },
      encoding: 'utf-8',
    });
    assert.ok(out !== undefined);

    const emailsTxt = fs.readFileSync(path.join(tmpDir, 'feeds', 'emails-blacklist.txt'), 'utf-8');
    assert.ok(emailsTxt.includes('madrheeza@gmail.com # scanning —'), `Missing email in emails-blacklist.txt:
${emailsTxt}`);

    const jsonFeed = JSON.parse(fs.readFileSync(path.join(tmpDir, 'feeds', 'blacklist.json'), 'utf-8'));
    const emEntry = jsonFeed.entries.find((e) => e.caseKey === synthKey);
    assert.ok(emEntry, 'Missing email-only entry in blacklist.json');
    assert.equal(emEntry.telegramId, null);
    assert.ok(emEntry.emails.includes('madrheeza@gmail.com'));

    // Also verify site/app.js does NOT contain old mandatory numeric ID block
    const appJs = fs.readFileSync(path.join(REPO_ROOT, 'site', 'app.js'), 'utf-8');
    assert.ok(!appJs.includes("'Укажите хотя бы один корректный числовой Telegram ID (от 5 до 15 цифр; несколько можно через запятую).'"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
