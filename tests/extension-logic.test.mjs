import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const EXT_DIR = path.join(REPO_ROOT, 'extension');

test('extension manifest, version.json and JS syntax are valid v7.0.x', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'manifest.json'), 'utf8'));
  const versionJson = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'version.json'), 'utf8'));
  assert.equal(manifest.version, versionJson.version);
  assert.match(manifest.version, /^7\.0\.\d+$/);

  // Verify all JS files parse cleanly & have no cross-directory imports
  const jsFiles = [
    'background/sync.js',
    'content/tg-guard.js',
    'content/portal-auth.js',
    'popup/popup.js',
    'popup/alerts.js',
  ];
  for (const rel of jsFiles) {
    const abs = path.join(EXT_DIR, rel);
    execFileSync('node', ['--check', abs]);
    const src = fs.readFileSync(abs, 'utf8');
    assert.ok(!src.includes('../site') && !src.includes('../vps-docker') && !src.includes('../telegram-miniapp-server'), `Cross-dir import in ${rel}`);
  }
});

test('5-tier classifier, systemWhitelist, split unbans and minUnverifiedSources threshold', () => {
  // Load exact index/classifier slice from extension/content/tg-guard.js inside a clean VM
  const src = fs.readFileSync(path.join(EXT_DIR, 'content/tg-guard.js'), 'utf8');
  const startIdx = src.indexOf('let systemWhitelistSet = new Set');
  const endIdx = src.indexOf('function injectInlineMarkStyles()');
  assert.ok(startIdx > 0 && endIdx > startIdx, 'Could not locate classifier functions in tg-guard.js');

  const snippet = `
    let cachedDb = {};
    let currentPrefs = {};
    let emailMap = new Map();
    let userMap = new Map();
    let idCaseMap = new Map();
    let unbannedIdSet = new Set();
    let unbannedVerifiedOnlySet = new Set();
    let extIdMap = new Map();
    let extUserMap = new Map();
    let extEmailMap = new Map();
    ${src.slice(startIdx, endIdx)}
    globalThis.__api = {
      setState(db, prefs) { cachedDb = db; currentPrefs = prefs; rebuildIndexes(db); },
      classifyCase(c) { return buildPayloadFromCase(c, 'ID ' + c.telegramId); },
      classifyExt(id) { return extIdMap.has(id) ? buildPayloadFromExternal(id, extIdMap.get(id)) : null; },
      hasExt(id) { return extIdMap.has(id); },
      hasCase(id) { return idCaseMap.has(id); },
    };
  `;

  const ctx = vm.createContext({
    PORTAL_URL: 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist',
    URL, Intl, Set, Map, RegExp, Object, Array, String, Number, Boolean, Math, Date,
  });
  vm.runInContext(snippet, ctx);
  const api = ctx.__api;

  const sampleDb = {
    systemWhitelist: [{ id: '777000', label: 'Telegram' }, { id: '42777', label: 'Support' }],
    unbannedIds: ['777000', '300000001'],
    unbannedVerifiedOnlyIds: ['300000002', '300000003'],
    cases: [
      { telegramId: '100000001', status: 'BANNED', summary: 'Tier 1' },
      { telegramId: '100000002', status: 'PENDING', summary: 'Tier 4 pending' },
      { telegramId: '100000003', status: 'APPEALED', summary: 'Tier 4 appealed' },
      { telegramId: '100000004', status: 'UNBANNED', hadPastBan: true, summary: 'Tier 5' },
      { telegramId: '777000', status: 'BANNED', summary: 'Must be ignored' },
    ],
    externalMap: {
      '777000': { reason: 'Whitelist', trustTier: 'verified', sourceCount: 3, sources: [{ name: 'A' }] },
      '200000001': { reason: 'Ext verified', trustTier: 'verified', sourceCount: 1, sources: [{ name: 'VerSrc' }] },
      '200000002': { reason: 'Ext unverified 1', trustTier: 'unverified', sourceCount: 1, sources: [{ name: 'Bed' }] },
      '200000003': { reason: 'Ext unverified 2', trustTier: 'unverified', sourceCount: 2, sources: [{ name: 'Bed' }, { name: 'Other' }] },
      '200000004': { reason: 'Ext unverified 3', trustTier: 'unverified', sourceCount: 3, sources: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] },
      '300000001': { reason: 'Unbanned all', trustTier: 'unverified', sourceCount: 3, sources: [{ name: 'A' }] },
      '300000002': { reason: 'Unbanned ver only (Tier 2)', trustTier: 'verified', sourceCount: 1, sources: [{ name: 'VerSrc' }] },
      '300000003': { reason: 'Unbanned ver only (Tier 3)', trustTier: 'unverified', sourceCount: 1, sources: [{ name: 'Bed' }] },
    },
  };

  api.setState(sampleDb, { highlightLevels: { tier1: true, tier2: true, tier3: true, tier4: true, tier5: true }, minUnverifiedSources: 1 });

  // System whitelist NEVER indexed
  assert.equal(api.hasCase('777000'), false);
  assert.equal(api.hasExt('777000'), false);

  // Wave 2: Forum TIER3 case classified as orange tier3 (and suppressed when hl.tier3=false)
  const t3Case = { telegramId: '888111222', status: 'TIER3', summary: 'Weak proof scammer' };
  api.setState({ systemWhitelist: [], unbannedIds: [], unbannedVerifiedOnlyIds: [], cases: [t3Case], externalMap: {} }, { highlightLevels: { tier1: true, tier2: true, tier3: true, tier4: true, tier5: true } });
  assert.equal(api.hasCase('888111222'), true);
  assert.equal(api.classifyCase(t3Case).tier, 'tier3');
  assert.equal(api.classifyCase(t3Case).theme, 'orange');
  assert.match(api.classifyCase(t3Case).markClass, /dm-bl-t3/);
  api.setState({ systemWhitelist: [], unbannedIds: [], unbannedVerifiedOnlyIds: [], cases: [t3Case], externalMap: {} }, { highlightLevels: { tier1: true, tier2: true, tier3: false, tier4: true, tier5: true } });
  assert.equal(api.classifyCase(t3Case), null);
  api.setState(sampleDb, { highlightLevels: { tier1: true, tier2: true, tier3: true, tier4: true, tier5: true }, minUnverifiedSources: 1 });

  // Split unbans behavior
  assert.equal(api.hasExt('300000001'), false, 'scope=all suppresses ALL external tiers');
  assert.equal(api.hasExt('300000002'), false, 'scope=verified_only suppresses Tier 2 verified');
  assert.equal(api.hasExt('300000003'), true, 'scope=verified_only MUST keep Tier 3 unverified highlighted');
  assert.equal(api.classifyExt('300000003').tier, 'tier3');

  // All 5 tiers
  assert.equal(api.classifyCase(sampleDb.cases[0]).tier, 'tier1');
  assert.match(api.classifyCase(sampleDb.cases[0]).markClass, /dm-bl-t1/);
  assert.equal(api.classifyExt('200000001').tier, 'tier2');
  assert.match(api.classifyExt('200000001').markClass, /dm-bl-t2/);
  assert.equal(api.classifyExt('200000002').tier, 'tier3');
  assert.match(api.classifyExt('200000002').markClass, /dm-bl-t3/);
  assert.equal(api.classifyExt('200000003').shortTag, '×2 БАЗ');
  assert.equal(api.classifyCase(sampleDb.cases[1]).tier, 'tier4');
  assert.equal(api.classifyCase(sampleDb.cases[2]).tier, 'tier4');
  assert.equal(api.classifyCase(sampleDb.cases[3]).tier, 'tier5');
  assert.match(api.classifyCase(sampleDb.cases[3]).markClass, /dm-bl-t5/);

  // Threshold filtering for Tier 3
  api.setState(sampleDb, { highlightLevels: { tier1: true, tier2: true, tier3: true, tier4: true, tier5: true }, minUnverifiedSources: 2 });
  assert.equal(api.classifyExt('200000002'), null, '1-source unverified hidden at threshold 2');
  assert.equal(api.classifyExt('200000003').tier, 'tier3', '2-source unverified shown at threshold 2');
  assert.equal(api.classifyExt('200000004').tier, 'tier3', '3-source unverified shown at threshold 2');

  api.setState(sampleDb, { highlightLevels: { tier1: false, tier2: false, tier3: true, tier4: false, tier5: false }, minUnverifiedSources: 3 });
  assert.equal(api.classifyCase(sampleDb.cases[0]), null);
  assert.equal(api.classifyExt('200000001'), null);
  assert.equal(api.classifyExt('200000003'), null);
  assert.equal(api.classifyExt('200000004').tier, 'tier3');
  assert.equal(api.classifyCase(sampleDb.cases[1]), null);
  assert.equal(api.classifyCase(sampleDb.cases[3]), null);
});

test('Phase B: zero-hardcode whitelist, Tier 5 acquitted vs pardoned split, recidivism & temp ban expiry', () => {
  const src = fs.readFileSync(path.join(EXT_DIR, 'content/tg-guard.js'), 'utf8');
  const startIdx = src.indexOf('let systemWhitelistSet = new Set');
  const endIdx = src.indexOf('function injectInlineMarkStyles()');
  const snippet = `
    let cachedDb = {};
    let currentPrefs = {};
    let emailMap = new Map();
    let userMap = new Map();
    let idCaseMap = new Map();
    let unbannedIdSet = new Set();
    let unbannedVerifiedOnlySet = new Set();
    let extIdMap = new Map();
    let extUserMap = new Map();
    let extEmailMap = new Map();
    ${src.slice(startIdx, endIdx)}
    globalThis.__api = {
      setState(db, prefs) { cachedDb = db; currentPrefs = prefs; rebuildIndexes(db); },
      classifyCase(c) { return buildPayloadFromCase(c, 'ID ' + c.telegramId); },
      hasCase(id) { return idCaseMap.has(id); },
      hasExt(id) { return extIdMap.has(id); },
    };
  `;
  const ctx = vm.createContext({
    PORTAL_URL: 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist',
    URL, Intl, Set, Map, RegExp, Object, Array, String, Number, Boolean, Math, Date,
  });
  vm.runInContext(snippet, ctx);
  const api = ctx.__api;

  // Empty systemWhitelist -> 777000 MUST be indexed (zero hardcoded IDs!); custom ID 444555666 ignored when added
  api.setState({
    systemWhitelist: [],
    unbannedIds: [],
    unbannedVerifiedOnlyIds: [],
    cases: [
      { telegramId: '777000', status: 'BANNED', summary: 'Not whitelisted here' },
      { telegramId: '444555666', status: 'BANNED', summary: 'Should be highlighted without WL' },
    ],
    externalMap: {},
  }, { highlightLevels: { tier1: true, tier2: true, tier3: true, tier4: true, tier5: true } });
  assert.equal(api.hasCase('777000'), true, '777000 must NOT be hardcoded in extension');
  assert.equal(api.hasCase('444555666'), true);

  api.setState({
    systemWhitelist: [{ id: '444555666', label: 'Custom' }],
    unbannedIds: [],
    unbannedVerifiedOnlyIds: [],
    cases: [
      { telegramId: '777000', status: 'BANNED', summary: 'Still not whitelisted' },
      { telegramId: '444555666', status: 'BANNED', summary: 'Now whitelisted' },
      { telegramId: '500000001', status: 'UNBANNED', hadPastBan: true, unbanReasonType: 'acquitted', summary: 'Proven innocent' },
      { telegramId: '500000002', status: 'UNBANNED', hadPastBan: true, unbanReasonType: 'pardoned', summary: 'Pardoned by admin' },
      { telegramId: '500000003', status: 'BANNED', banCount: 2, isRecidivist: true, expiresAt: '2027-01-15T00:00:00Z', summary: 'Repeat offender' },
    ],
    externalMap: {},
  }, { highlightLevels: { tier1: true, tier2: true, tier3: true, tier4: true, tier5: true } });
  assert.equal(api.hasCase('444555666'), false, 'Custom whitelist ID must be suppressed');
  assert.equal(api.hasCase('777000'), true);

  const acq = api.classifyCase({ telegramId: '500000001', status: 'UNBANNED', hadPastBan: true, unbanReasonType: 'acquitted' });
  assert.match(acq.markClass, /dm-bl-t5-ok/);
  assert.equal(acq.shortTag, 'ОПРАВДАН');

  const par = api.classifyCase({ telegramId: '500000002', status: 'UNBANNED', hadPastBan: true, unbanReasonType: 'pardoned' });
  assert.match(par.markClass, /dm-bl-past/);
  assert.equal(par.shortTag, 'ПОМИЛОВАН');

  const rec = api.classifyCase({ telegramId: '500000003', status: 'BANNED', banCount: 2, isRecidivist: true, expiresAt: '2027-01-15T00:00:00Z' });
  assert.equal(rec.isRecidivist, true);
  assert.equal(rec.banCount, 2);
  assert.equal(rec.expiresAt, '2027-01-15T00:00:00Z');
  assert.ok(rec.headerTag.includes('Рецидив ×2'), `Expected Рецидив ×2 in headerTag: ${rec.headerTag}`);
});

test('Live issue merge ignores reporter Telegram ID header when parsing email-only report', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'site', 'app.js'), 'utf8');
  const helperStart = src.indexOf('function isSyntheticCaseKey(raw)');
  const helperEnd = src.indexOf('function formatCasePrimaryTitle');
  const mergeStart = src.indexOf('function mergeLiveIssuesIntoIndex(liveIssues)');
  const mergeEnd = src.indexOf('async function loadAllData()');
  assert.ok(helperStart > 0 && helperEnd > helperStart);
  assert.ok(mergeStart > 0 && mergeEnd > mergeStart);

  const snippet = `
    function sanitizeUsername(raw) { return String(raw || '').replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 64); }
    function buildFolderPath(c, k) { return "evidence/" + c + "/" + k; }
    function isImageProof() { return false; }
    function resolveProofUrl(u) { return u; }
    function dedupeProofRefs(arr) { return Array.from(new Set(arr.filter(Boolean))); }
    function getCaseReporters(c) { return Array.isArray(c.reporters) ? c.reporters.slice() : []; }
    function loadOptimisticDeletedIds() { return new Set(); }
    function loadOptimisticCases() { return {}; }
    function loadOptimisticVerdicts() { return {}; }
    function recomputeIndexStatsFromCases(arr) { return arr; }
    const state = {
      index: {
        cases: [{
          telegramId: 'email-madrheeza-9eef9b4dc2ef',
          telegramIds: [],
          usernames: [],
          emails: ['madrheeza@gmail.com'],
          status: 'PENDING',
          category: 'scanning',
          reporters: ['DonMatteoVPN'],
          evidence: ['evidence/scanning/email-madrheeza-9eef9b4dc2ef/dossier.txt'],
          updatedAt: '2026-12-29T09:28:20Z',
        }],
        stats: {},
      },
      liveOverlays: new Map(),
    };
    function parseTelegramIdsInput(raw) {
      const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/);
      return arr.map((x) => String(x || '').replace(/\D/g, '')).filter((x) => /^\d{5,15}$/.test(x));
    }
    function parseUsernamesInput(raw) {
      const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/);
      return arr.map((x) => sanitizeUsername(x)).filter(Boolean);
    }
    function parseEmailsInput(raw) {
      return String(raw || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter((x) => x.includes('@'));
    }
    ${src.slice(helperStart, helperEnd)}
    ${src.slice(mergeStart, mergeEnd)}
    globalThis.__run = (issues) => {
      mergeLiveIssuesIntoIndex(issues);
      return state.index.cases;
    };
  `;
  const ctx = vm.createContext({ URL, Set, Map, RegExp, Object, Array, String, Number, Boolean, Math, Date, JSON });
  vm.runInContext(snippet, ctx);
  const cases = ctx.__run([{
    number: 11,
    title: '[REPORT] Блокировка Email madrheeza@gmail.com',
    labels: [{ name: 'report' }],
    user: { login: 'DonMatteoVPN' },
    created_at: '2026-12-29T09:28:05Z',
    updated_at: '2026-12-29T09:28:05Z',
    html_url: 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/issues/11',
    comments: 0,
    body: "Telegram (Дмитрий, `tg:447355632`) · привязан к GitHub **@DonMatteoVPN**\n\n### 🔴 Жалоба\n<!-- DM_BLACKLIST_DATA {\"type\":\"report\",\"telegramId\":\"email-madrheeza-9eef9b4dc2ef\",\"caseKey\":\"email-madrheeza-9eef9b4dc2ef\",\"telegramIds\":[],\"emails\":[\"madrheeza@gmail.com\"],\"category\":\"scanning\",\"repoFiles\":[\"evidence/scanning/email-madrheeza-9eef9b4dc2ef/dossier.txt\"],\"evidence\":[\"https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/evidence/scanning/email-madrheeza-9eef9b4dc2ef/dossier.txt\"]} -->",
  }]);
  assert.equal(cases.length, 1);
  assert.equal(cases[0].telegramId, 'email-madrheeza-9eef9b4dc2ef');
  assert.ok(!cases.some((c) => c.telegramId === '447355632'), 'Author Telegram ID must never create a duplicate case');
});

test('Hash router and renderThreadPage support synthetic email-* and tg-* case keys', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'site', 'app.js'), 'utf8');
  const routeMatch = src.match(/const caseMatch = pathPart\.match\((\/[^;]+\/[a-z]*)\);/);
  assert.ok(routeMatch, 'caseMatch regex must exist in site/app.js');
  const re = eval(routeMatch[1]);
  assert.equal('/case/email-madrheeza-9eef9b4dc2ef'.match(re)?.[1], 'email-madrheeza-9eef9b4dc2ef');
  assert.equal('/case/tg-evil_user'.match(re)?.[1], 'tg-evil_user');
  assert.equal('/case/123456789'.match(re)?.[1], '123456789');
  assert.ok(src.includes('String(c.telegramId).toLowerCase() === String(tgId).toLowerCase()'));
});
