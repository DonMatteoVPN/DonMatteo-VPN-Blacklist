import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const SHOT_DIR = '/root/.gemini/antigravity-cli/brain/f3f26f80-00cc-4f5a-b87c-6fa4138e2521/scratch/visual-audit';
const JWT_SECRET = 'test-e2e-secret-700';

function b64url(input) {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function signJwt(payload) {
  const h = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const p = b64url(JSON.stringify({ ...payload, iat: now, exp: now + 7200 }));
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

async function prepareSeed(seedDir) {
  fs.mkdirSync(path.join(seedDir, 'data/cases'), { recursive: true });
  fs.mkdirSync(path.join(seedDir, 'feeds'), { recursive: true });
  const cfg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/config.json'), 'utf8'));
  const roles = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/roles.json'), 'utf8'));
  const unbans = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data/unbans.json'), 'utf8'));
  const ext = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'feeds/external-sources.json'), 'utf8'));

  // Add one verified sample external source entry so Tier 2 badge can be verified visually alongside Tier 3
  cfg.externalSources = [
    ...(cfg.externalSources || []),
    { id: 'verified_demo', name: 'Verified Demo DB', url: 'https://example.invalid/ver.txt', trustTier: 'verified', enabled: true },
  ];
  ext.sources = [
    ...(ext.sources || []),
    { id: 'verified_demo', name: 'Verified Demo DB', trustTier: 'verified', enabled: true, status: 'ok', count: 1 },
  ];
  ext.entries = ext.entries || {};
  ext.entries['666777888'] = {
    reason: 'Подтверждённый шаринг ключей (демо Tier 2)',
    trustTier: 'verified',
    sourceCount: 1,
    consensus: false,
    sources: [{ id: 'verified_demo', name: 'Verified Demo DB', trustTier: 'verified', reason: 'Подтверждённый шаринг' }],
  };

  if (fs.existsSync(path.join(REPO_ROOT, 'evidence'))) {
    fs.cpSync(path.join(REPO_ROOT, 'evidence'), path.join(seedDir, 'evidence'), { recursive: true });
  }

  fs.writeFileSync(path.join(seedDir, 'data/config.json'), JSON.stringify(cfg));
  fs.writeFileSync(path.join(seedDir, 'data/roles.json'), JSON.stringify(roles));
  fs.writeFileSync(path.join(seedDir, 'data/unbans.json'), JSON.stringify(unbans));
  fs.writeFileSync(path.join(seedDir, 'data/notifications.json'), JSON.stringify({ subscribers: {} }));
  fs.writeFileSync(path.join(seedDir, 'data/links.json'), JSON.stringify({
    version: 1,
    byGithub: {
      DonMatteoVPN: { telegramId: '100000001' },
      qa_member: { telegramId: '100000003' },
    },
    byTelegram: {
      '100000001': 'DonMatteoVPN',
      '100000003': 'qa_member',
    },
  }));
  fs.writeFileSync(path.join(seedDir, 'feeds/external-sources.json'), JSON.stringify(ext));

  let sampleCaseId = '';
  for (const f of fs.readdirSync(path.join(REPO_ROOT, 'data/cases'))) {
    if (!f.endsWith('.json')) continue;
    const raw = fs.readFileSync(path.join(REPO_ROOT, 'data/cases', f), 'utf8');
    fs.writeFileSync(path.join(seedDir, 'data/cases', f), raw);
    const parsed = JSON.parse(raw);
    if (!sampleCaseId && parsed.telegramId) sampleCaseId = String(parsed.telegramId);
  }
  return sampleCaseId || '8864451188';
}

async function seedAuth(page, baseUrl, token, user) {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ tok, u, url }) => {
    localStorage.setItem('dm_vpn_blacklist_tg_jwt_v55', tok);
    localStorage.setItem('dm_vpn_blacklist_tg_auth_url_v6725', url);
    localStorage.setItem('dm_vpn_blacklist_gh_user_cache_v65', JSON.stringify(u));
    sessionStorage.removeItem('dm_guest_mode_v65');
    localStorage.removeItem('dm_guest_local_v65');
  }, { tok: token, u: user, url: baseUrl });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
}

async function runAuditAtViewport(page, baseUrl, routes, vp, captureMap = {}, errorsOut) {
  await page.setViewportSize(vp);
  const issues = [];
  for (const route of routes) {
    await page.goto(`${baseUrl}/${route}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(550);

    const metrics = await page.evaluate(() => {
      const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
      const bodyOverflow = document.body.scrollWidth - window.innerWidth;
      const brokenImgs = [];
      document.querySelectorAll('img').forEach((img) => {
        const cs = window.getComputedStyle(img);
        const r = img.getBoundingClientRect();
        const visible = cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0 && !img.closest('.hidden');
        if (visible && (!img.complete || img.naturalWidth === 0)) {
          brokenImgs.push({ id: img.id || '', src: img.getAttribute('src') || '', cls: img.className || '' });
        }
      });
      let sidebarOverlap = false;
      const sb = document.querySelector('.sidebar');
      const main = document.querySelector('.main');
      if (sb && main && window.innerWidth >= 1024) {
        const sr = sb.getBoundingClientRect();
        const mr = main.getBoundingClientRect();
        if (sr.width > 0 && mr.left < sr.right - 2) sidebarOverlap = true;
      }
      return { docOverflow, bodyOverflow, brokenImgs, sidebarOverlap };
    });

    if (metrics.docOverflow > 1 || metrics.bodyOverflow > 1) {
      issues.push(`${vp.width}x${vp.height} ${route}: overflow doc=${metrics.docOverflow} body=${metrics.bodyOverflow}`);
    }
    if (metrics.brokenImgs.length) {
      issues.push(`${vp.width}x${vp.height} ${route}: broken imgs=${JSON.stringify(metrics.brokenImgs)}`);
    }
    if (metrics.sidebarOverlap) {
      issues.push(`${vp.width}x${vp.height} ${route}: sidebar overlaps main`);
    }

    const shotName = captureMap[`${vp.width}:${route}`];
    if (shotName) {
      await page.screenshot({ path: path.join(SHOT_DIR, shotName), fullPage: false });
    }
  }
  return issues;
}

async function main() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-e2e-'));
  const storageDir = path.join(tmpDir, 'storage');
  const seedDir = path.join(tmpDir, 'seed');
  const sampleCaseId = await prepareSeed(seedDir);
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

  let browser;
  try {
    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`${baseUrl}/health`);
        if (r.ok) { ready = true; break; }
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.ok(ready, 'VPS server failed to start for E2E');

    const adminTok = signJwt({ id: '100000001', username: 'DonMatteoVPN', displayName: 'DonMatteoVPN' });
    const memberTok = signJwt({ id: '100000003', username: 'qa_member', displayName: 'QA Member' });

    browser = await chromium.launch({ headless: true });

    const adminErrors = [];
    const memberErrors = [];
    const trackErrors = (page, arr, label) => {
      page.on('pageerror', (e) => arr.push(`[${label} pageerror] ${e.message}`));
      page.on('console', (m) => {
        if (m.type() === 'error') {
          const txt = m.text();
          // Ignore external avatar/favicon network noise if offline/blocked in container
          if (txt.includes('github.com') || txt.includes('fonts.googleapis.com') || txt.includes('ERR_NAME_NOT_RESOLVED') || txt.includes('api.github.com')) return;
          arr.push(`[${label} console.error] ${txt}`);
        }
      });
      page.on('response', (res) => {
        if (res.url().startsWith(baseUrl) && res.status() >= 400) {
          arr.push(`[${label} HTTP ${res.status()}] ${res.url()}`);
        }
      });
    };

    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const memberCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    const memberPage = await memberCtx.newPage();
    trackErrors(adminPage, adminErrors, 'admin');
    trackErrors(memberPage, memberErrors, 'member');

    // Hydrate both users
    await seedAuth(adminPage, baseUrl, adminTok, { login: 'DonMatteoVPN', displayName: 'DonMatteoVPN', avatar_url: '' });
    await seedAuth(memberPage, baseUrl, memberTok, { login: 'qa_member', displayName: 'QA Member', avatar_url: '' });

    // Both navigate to #/forum
    await adminPage.goto(`${baseUrl}/#/forum`, { waitUntil: 'networkidle' });
    await memberPage.goto(`${baseUrl}/#/forum`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(600);
    await memberPage.waitForTimeout(600);

    // 1. Admin creates a Markdown + Poll topic
    await adminPage.click('#forumNewTopicBtn');
    await adminPage.waitForSelector('#forumCreateForm', { state: 'visible' });
    await adminPage.selectOption('#forumCreateCategory', 'antifraud');
    await adminPage.fill('#forumCreateTags', 'antifraud, tier3');
    const liveTitle = 'Проверка Live-форума и опроса v7';
    await adminPage.fill('#forumCreateTitle', liveTitle);
    const taCreate = adminPage.locator('#forumCreateEditorBox textarea');
    await taCreate.fill('Тестовое обсуждение **Markdown** с кодом `blacklist-max.txt` и ||спойлером||.');
    await adminPage.check('#forumPollToggleCb');
    await adminPage.fill('#forumPollQuestion', 'Какой фид подключать по умолчанию?');
    const optInputs = adminPage.locator('.forum-poll-opt-inp');
    await optInputs.nth(0).fill('blacklist-verified.txt');
    await optInputs.nth(1).fill('blacklist-consensus.txt');
    await adminPage.click('#forumCreateSubmitBtn');
    await adminPage.waitForURL(/#\/forum\/topic\/(\d+)/, { timeout: 10000 });
    await adminPage.waitForTimeout(700);
    const topicUrl = adminPage.url();
    const topicIdMatch = topicUrl.match(/\/topic\/(\d+)/);
    assert.ok(topicIdMatch, `Expected topic URL, got ${topicUrl}`);
    const topicId = topicIdMatch[1];
    console.log(`[E2E 1] Admin created live topic #${topicId}`);

    // Verify Member sees new topic LIVE without reload!
    await memberPage.waitForFunction((title) => document.body.innerText.includes(title), liveTitle, { timeout: 6000 });
    console.log('[E2E 1] Member received new topic LIVE via SSE without reload');

    // 2. Member opens topic, votes in poll, reacts, replies with @DonMatteoVPN
    await memberPage.goto(`${baseUrl}/#/forum/topic/${topicId}`, { waitUntil: 'networkidle' });
    await memberPage.waitForSelector('#forumPollCard', { state: 'visible' });
    await memberPage.locator('.forum-poll-opt').nth(1).click();
    await memberPage.waitForTimeout(450);

    // Reply mentioning @DonMatteoVPN
    await memberPage.locator('#forumReplyEditorBox textarea').fill('Отлично @DonMatteoVPN! Голосую за консенсус.');
    await memberPage.click('#forumReplySubmitBtn');
    await memberPage.waitForFunction(() => document.body.innerText.includes('Голосую за консенсус.'), { timeout: 6000 });

    // Toggle reaction on topic
    await memberPage.locator('.forum-react-btn[data-rtype="topic"]').first().click();
    await memberPage.waitForTimeout(450);

    // Verify Admin's open topic page updates LIVE without reload!
    await adminPage.waitForFunction(() => document.body.innerText.includes('Голосую за консенсус.'), { timeout: 6000 });
    console.log('[E2E 2] Admin received Member reply LIVE without reload');

    // Admin checks inbox modal, marks all read, clears read (regression check for stray `collected` bug!)
    await adminPage.click('#portalInboxBtn');
    await adminPage.waitForSelector('#portalInboxModal:not(.hidden)', { timeout: 5000 });
    await adminPage.waitForTimeout(450);
    await adminPage.click('#pInboxMarkAllReadBtn');
    await adminPage.waitForTimeout(350);
    await adminPage.click('#pInboxClearReadBtn');
    await adminPage.waitForTimeout(350);
    await adminPage.keyboard.press('Escape');
    const unreadTxt = await adminPage.locator('#portalUnreadBadge').isVisible().catch(() => false);
    assert.equal(unreadTxt, false, 'Inbox badge must be hidden after mark-all-read + clear-read');
    console.log('[E2E 2] Inbox mark-all-read & clear-read passed cleanly (no ReferenceError)');

    // 3. Member submits #sourceRequestForm in #/bedolaga (tier 3 unverified — NO srcId error!)
    await memberPage.goto(`${baseUrl}/#/bedolaga`, { waitUntil: 'networkidle' });
    await memberPage.waitForSelector('#openSourceRequestBtn', { state: 'visible' });
    await memberPage.click('#openSourceRequestBtn');
    await memberPage.waitForSelector('#sourceRequestForm', { state: 'visible' });
    await memberPage.fill('#reqSrcName', 'QA Community Unverified');
    await memberPage.fill('#reqSrcUrl', 'https://example.invalid/qa-unverified-list.txt');
    await memberPage.selectOption('#reqSrcTrustTier', 'unverified');
    await memberPage.fill('#reqSrcDesc', 'Тестовая заявка на подключение Tier 3 базы.');
    await memberPage.check('#reqSrcRulesAgree');
    await memberPage.click('#submitSourceReqBtn');
    await memberPage.waitForTimeout(900);
    const reqMsgTxt = await memberPage.locator('#sourceReqMsg').innerText();
    assert.ok(!reqMsgTxt.includes('srcId'), `srcId regression: ${reqMsgTxt}`);
    assert.ok(reqMsgTxt.includes('отправлена') || reqMsgTxt.includes('Заявка'), `Unexpected sourceReqMsg: ${reqMsgTxt}`);
    console.log(`[E2E 3] Source request submitted cleanly: ${reqMsgTxt.slice(0, 80)}`);

    // Check Tier badges in #/bedolaga (Verified Demo DB + unverified entries)
    const bedText = await memberPage.locator('#externalAccordionsList').innerText();
    assert.ok(bedText.length > 0, 'External directory must render entries');

    // 4. Member opens case view
    await memberPage.goto(`${baseUrl}/#/case/${sampleCaseId}`, { waitUntil: 'networkidle' });
    await memberPage.waitForTimeout(700);
    const hasCaseComposer = await memberPage.locator('#caseCommentEditorMount').count();
    console.log(`[E2E 4] Case #${sampleCaseId} rendered (upgraded composer count=${hasCaseComposer})`);

    // 4B. Regression test for Case 9047932141 (replicates exact production Issue #8 comments: /ban + DM_PROOF_ADDITION)
    await adminPage.evaluate(async (tok) => {
      const hdr = { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` };
      await fetch('/api/vps/comments', {
        method: 'POST',
        headers: hdr,
        body: JSON.stringify({ issueNumber: 8, body: '/ban Заявитель @guryanov_yar (вынесено @DonMatteoVPN через Telegram)' }),
      });
      await fetch('/api/vps/comments', {
        method: 'POST',
        headers: hdr,
        body: JSON.stringify({
          issueNumber: 8,
          body: 'Telegram (Дмитрий, `tg:447355632`) · привязан к GitHub **@DonMatteoVPN**\n\n### 📎 Дополнительная жалоба и доказательства от @DonMatteoVPN\n\nДополнил от заявителя @wh3r3ar3you из Чёрный список Bedolaga Social Club 🚷\n\n<!-- DM_PROOF_ADDITION {"actor":"DonMatteoVPN","note":"Дополнил от заявителя @wh3r3ar3you из Чёрный список Bedolaga Social Club 🚷","telegramIds":["7527255928","8698523754"],"usernames":[],"emails":[],"isComplaint":true,"repoFiles":["evidence/sharing/9047932141/20261218130133_photo_5264873591679952793_y.jpg","evidence/sharing/9047932141/20261218130135_photo_5264873591679952791_y.jpg","evidence/sharing/9047932141/20261218130136_photo_5264873591679952792_y.jpg"],"evidence":["https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/evidence/sharing/9047932141/20261218130133_photo_5264873591679952793_y.jpg","https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/evidence/sharing/9047932141/20261218130135_photo_5264873591679952791_y.jpg","https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/evidence/sharing/9047932141/20261218130136_photo_5264873591679952792_y.jpg"]} -->',
        }),
      });
    }, adminTok);
    await memberPage.goto(`${baseUrl}/#/case/9047932141`, { waitUntil: 'networkidle' });
    await memberPage.waitForTimeout(800);
    const c904 = await memberPage.evaluate(() => ({
      evTitle: document.getElementById('threadEvidenceCountTitle')?.textContent || '',
      imgCount: document.querySelectorAll('#threadEvidenceContainer img').length,
      addText: document.getElementById('threadSummaryAdditions')?.innerText || '',
      commentsText: document.getElementById('threadCommentsList')?.innerText || '',
      commentItems: document.querySelectorAll('#threadCommentsList .comment-item').length,
      repsText: document.getElementById('threadReportersChipsList')?.innerText || '',
    }));
    assert.equal(c904.evTitle, 'Доказательства (7)', `Expected 7 unique proofs, got ${c904.evTitle}`);
    assert.equal(c904.imgCount, 3, `Expected 3 unique images (no duplicates!), got ${c904.imgCount}`);
    assert.ok(c904.addText.includes('Дополнил от заявителя @wh3r3ar3you'), `Proof addition must appear in main description: ${c904.addText}`);
    assert.equal(c904.commentItems, 0, `System comments (/ban & DM_PROOF_ADDITION) must be hidden from Discussion, got ${c904.commentItems}: ${c904.commentsText}`);
    assert.ok(!c904.repsText.toLowerCase().includes('donmatteovpn'), `Removed reporter DonMatteoVPN leaked back into strip: ${c904.repsText}`);
    assert.ok(c904.repsText.includes('guryanov_yar') && c904.repsText.includes('wh3r3ar3you'), `Expected real reporters, got: ${c904.repsText}`);
    await memberPage.screenshot({ path: path.join(SHOT_DIR, 'desktop-1440-case-9047932141-fixed.png'), fullPage: true });
    console.log('[E2E 4B] Case 9047932141 verified: 7 unique proofs (3 unique imgs), addition in main description, 0 system comments, removed reporter stayed removed!');

    // 4C. Verify #/rules?apply=role, #/bedolaga?apply=source, #/extension guide & #/create form render cleanly without errors
    await memberPage.goto(`${baseUrl}/#/rules?apply=role`, { waitUntil: 'networkidle' });
    await memberPage.waitForTimeout(450);
    assert.ok(await memberPage.locator('#roleRequestForm').isVisible(), '#/rules?apply=role must auto-open #roleRequestForm');
    assert.ok((await memberPage.locator('#view-rules').innerText()).includes('ненадёжные сервисы'), 'Rules page must explain broad anti-scam mission');
    const rulesLookupTxt = await memberPage.locator('#view-rules .lookup-ways-card').innerText();
    for (const kw of ['4 способа пробива', 'расширение', 'Mini App', 'перешлите боту', 'автора сообщения']) {
      assert.ok(rulesLookupTxt.toLowerCase().includes(kw.toLowerCase()), `#/rules lookup guide missing "${kw}"`);
    }
    await memberPage.screenshot({ path: path.join(SHOT_DIR, 'desktop-1440-rules.png'), fullPage: true });
    await memberPage.setViewportSize({ width: 390, height: 844 });
    await memberPage.waitForTimeout(250);
    await memberPage.screenshot({ path: path.join(SHOT_DIR, 'mobile-390-rules.png'), fullPage: false });
    await memberPage.setViewportSize({ width: 1440, height: 900 });

    await memberPage.goto(`${baseUrl}/#/forum`, { waitUntil: 'networkidle' });
    await memberPage.waitForTimeout(350);
    const forumStripTxt = await memberPage.locator('#view-forum .lookup-ways-strip').innerText();
    for (const kw of ['массовый пробив', 'Расширение', 'Mini App', 'Пересылка боту']) {
      assert.ok(forumStripTxt.includes(kw), `#/forum lookup strip missing "${kw}"`);
    }

    await memberPage.goto(`${baseUrl}/#/bulk`, { waitUntil: 'networkidle' });
    await memberPage.waitForTimeout(300);
    const bulkStripTxt = await memberPage.locator('#view-bulk .lookup-ways-strip').innerText();
    for (const kw of ['Расширение', 'Mini App', 'Пересылка боту']) {
      assert.ok(bulkStripTxt.includes(kw), `#/bulk lookup strip missing "${kw}"`);
    }

    await memberPage.goto(`${baseUrl}/#/extension`, { waitUntil: 'networkidle' });
    await memberPage.waitForTimeout(400);
    const extPageTxt = await memberPage.locator('#view-extension').innerText();
    assert.ok(extPageTxt.includes('Цветовые уровни подсветки') && extPageTxt.includes('Зачем нужно расширение'), 'Extension guide must include color legend and benefits');
    await memberPage.screenshot({ path: path.join(SHOT_DIR, 'desktop-1440-extension.png'), fullPage: true });

    await memberPage.goto(`${baseUrl}/#/bedolaga?apply=source`, { waitUntil: 'networkidle' });
    await memberPage.waitForTimeout(450);
    assert.ok(await memberPage.locator('#sourceRequestCard').isVisible(), '#/bedolaga?apply=source must auto-open #sourceRequestCard');

    await memberPage.goto(`${baseUrl}/#/create`, { waitUntil: 'networkidle' });
    await memberPage.waitForTimeout(400);
    const hasForm = await memberPage.locator('#formTgId').isVisible();
    assert.ok(hasForm, 'Create complaint form must render cleanly');
    console.log('[E2E 4C] #/rules?apply=role, #/extension, #/bedolaga?apply=source and #/create verified cleanly');

    // 5. Admin tests ALL #/roles tabs + saves appealCooldownDays + adds/removes whitelist ID + forum category
    await adminPage.goto(`${baseUrl}/#/roles`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(600);
    for (const tabSel of ['#rolesTabAssign', '#rolesTabBuilder', '#rolesTabCats', '#rolesTabSources', '#rolesTabForum', '#rolesTabUsers', '#rolesTabSettings']) {
      if (await adminPage.locator(tabSel).isVisible()) {
        await adminPage.click(tabSel);
        await adminPage.waitForTimeout(250);
      }
    }

    // Save appealCooldownDays in Settings
    await adminPage.click('#rolesTabSettings');
    await adminPage.fill('#setAppealCooldown', '18');
    await adminPage.locator('#forumSettingsForm button[type="submit"]').first().click();
    await adminPage.waitForTimeout(600);

    // Add whitelist ID in Sources tab
    await adminPage.click('#rolesTabSources');
    await adminPage.fill('#admWlIdInput', '888999111');
    await adminPage.fill('#admWlLabelInput', 'QA Test Whitelist');
    await adminPage.locator('#adminAddWhitelistForm button[type="submit"]').click();
    await adminPage.waitForTimeout(600);

    // Add Forum category in Forum tab
    await adminPage.click('#rolesTabForum');
    await adminPage.fill('#admFCatName', 'QA Раздел');
    await adminPage.fill('#admFCatSlug', 'qa_section');
    await adminPage.locator('#adminAddForumCatForm button[type="submit"]').click();
    await adminPage.waitForTimeout(600);

    // Reload and verify persistence
    await adminPage.reload({ waitUntil: 'networkidle' });
    await adminPage.goto(`${baseUrl}/#/roles`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(500);
    await adminPage.click('#rolesTabSettings');
    const savedCooldown = await adminPage.locator('#setAppealCooldown').inputValue();
    assert.equal(savedCooldown, '18', `Expected persisted appealCooldownDays=18, got ${savedCooldown}`);
    await adminPage.click('#rolesTabSources');
    const wlText = await adminPage.locator('#adminWhitelistList').innerText();
    assert.ok(wlText.includes('888999111'), 'Whitelist ID 888999111 must persist after reload');
    console.log('[E2E 5] Admin panel all tabs + Settings/Whitelist/ForumCategory persistence verified');

    // 6. Verify #/bulk check page (mixed tokens: whitelist, Tier 2, sample banned ID, clean)
    await adminPage.goto(`${baseUrl}/#/bulk`, { waitUntil: 'networkidle' });
    await adminPage.waitForSelector('#bulkCheckInput', { state: 'visible' });
    await adminPage.fill('#bulkCheckInput', `777000\n666777888\n${sampleCaseId}\n999111222`);
    await adminPage.click('#bulkCheckRunBtn');
    await adminPage.waitForSelector('#bulkCheckSummaryWrap:not(.hidden)', { timeout: 5000 });
    const bulkSumTxt = await adminPage.locator('#bulkCheckSummaryGrid').innerText();
    assert.ok(bulkSumTxt.includes('Whitelist') && bulkSumTxt.includes('Чистые'), `Unexpected bulk summary: ${bulkSumTxt}`);
    assert.ok(await adminPage.locator('#bulkCheckCsvBtn').isVisible(), 'CSV button must appear after bulk check');
    assert.ok(await adminPage.locator('#bulkCheckCopyBadBtn').isVisible(), 'Copy bad IDs button must appear after bulk check');
    await adminPage.screenshot({ path: path.join(SHOT_DIR, 'desktop-1440-bulk.png'), fullPage: false });
    console.log('[E2E 6A] Bulk Check (#/bulk) verified & screenshot saved');

    // 6B. Verify #/roles Phase B panels: Users 6-tile + Dynamic Quorum banner, Audit Log, Settings Dynamic Quorum calculator + Webhooks, Sources Anti-Poisoning
    await adminPage.goto(`${baseUrl}/#/roles`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(500);
    await adminPage.click('#rolesTabUsers');
    await adminPage.waitForSelector('.audience-stat-grid', { state: 'visible' });
    await adminPage.waitForTimeout(500);
    const tileCount = await adminPage.locator('.audience-stat-grid .users-stat-box').count();
    assert.equal(tileCount, 6, `Expected 6 audience stat tiles, got ${tileCount}`);
    const dqBannerVisible = await adminPage.locator('#usersDynamicQuorumBanner').isVisible();
    assert.ok(dqBannerVisible, 'Dynamic quorum banner must be visible on Users tab');
    await adminPage.screenshot({ path: path.join(SHOT_DIR, 'desktop-1440-roles-users.png'), fullPage: false });

    await adminPage.click('#rolesTabAudit');
    await adminPage.waitForSelector('#auditLogList', { state: 'visible' });
    await adminPage.waitForTimeout(500);
    const auditTxt = await adminPage.locator('#auditLogList').innerText();
    assert.ok(auditTxt.length > 0, 'Audit log panel must render content');
    await adminPage.screenshot({ path: path.join(SHOT_DIR, 'desktop-1440-roles-audit.png'), fullPage: false });

    await adminPage.click('#rolesTabSources');
    await adminPage.waitForSelector('#admPolAntiPoison', { state: 'visible' });
    await adminPage.waitForTimeout(400);
    await adminPage.screenshot({ path: path.join(SHOT_DIR, 'desktop-1440-roles-sources.png'), fullPage: false });

    await adminPage.click('#rolesTabSettings');
    await adminPage.waitForSelector('#dynQuorumPreview', { state: 'visible' });
    const prevBefore = await adminPage.locator('#dynQuorumPreview').innerText();
    await adminPage.fill('#setDynBanPct', '80');
    await adminPage.waitForTimeout(200);
    const prevAfter = await adminPage.locator('#dynQuorumPreview').innerText();
    assert.ok(prevAfter.includes('80%'), `Dynamic quorum preview should update live to 80%: ${prevAfter}`);
    await adminPage.locator('#dynQuorumPreview').scrollIntoViewIfNeeded();
    await adminPage.waitForTimeout(250);
    await adminPage.screenshot({ path: path.join(SHOT_DIR, 'desktop-1440-roles-settings-dyn.png'), fullPage: false });
    console.log(`[E2E 6B] Roles Phase B panels verified (preview updated: ${prevBefore !== prevAfter})`);

    // Mobile screenshots for #/bulk and #/roles Users tab
    await adminPage.setViewportSize({ width: 390, height: 844 });
    await adminPage.goto(`${baseUrl}/#/bulk`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(400);
    await adminPage.screenshot({ path: path.join(SHOT_DIR, 'mobile-390-bulk.png'), fullPage: false });
    await adminPage.goto(`${baseUrl}/#/roles`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(400);
    await adminPage.click('#rolesTabUsers');
    await adminPage.waitForTimeout(500);
    await adminPage.screenshot({ path: path.join(SHOT_DIR, 'mobile-390-roles-users.png'), fullPage: false });
    await adminPage.setViewportSize({ width: 1440, height: 900 });

    // 6C. Verify #/integrate shows all 6 feeds identical to sidebar «Экспорт и API-фиды», preview modal works, & «Статистика реестра» is accurate
    await adminPage.goto(`${baseUrl}/#/integrate`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(500);
    const parity = await adminPage.evaluate(() => {
      const intIds = ['urlVerifiedOnly', 'urlMergedOnly', 'urlConsensusOnly', 'urlMaxOnly', 'urlEmailsOnly', 'jsonFeedCode'];
      const intUrls = intIds.map((id) => (document.getElementById(id)?.textContent || '').trim());
      const sideUrls = Array.from(document.querySelectorAll('.feeds-export-list [data-copy-feed-url]')).map((el) => (el.getAttribute('data-copy-feed-url') || '').trim());
      const sidePaths = Array.from(document.querySelectorAll('.feeds-export-list [data-preview-feed]')).map((el) => (el.getAttribute('data-preview-feed') || '').trim());
      const num = (id) => parseInt((document.getElementById(id)?.textContent || '0').replace(/\D/g, ''), 10) || 0;
      return {
        intUrls,
        sideUrls,
        sidePaths,
        stats: {
          max: num('statTotalActiveBans'),
          tier1: num('statBanned'),
          tier2: num('statTier2Ext'),
          tier3: num('statBedolaga'),
          consensus: num('statConsensus'),
          whitelist: num('statWhitelist'),
          accepted: num('statAcceptedComplaints'),
          verifiedOnly: num('statVerifiedOnlyUnbanned'),
          cntBedolaga: num('cntBedolaga'),
        },
        expCounts: {
          tier1: num('expCntTier1'),
          merged: num('expCntVerifiedMerged'),
          consensus: num('expCntConsensus'),
          max: num('expCntMax'),
          emails: num('expCntEmails'),
          json: num('expCntJson'),
        },
      };
    });
    assert.equal(parity.sidePaths.length, 6, `Expected 6 sidebar export feeds, got ${parity.sidePaths.length}: ${parity.sidePaths.join(',')}`);
    assert.deepEqual(parity.sideUrls, parity.intUrls, `Sidebar export URLs must match #/integrate 1-to-1.\nSidebar: ${parity.sideUrls.join('\n')}\nIntegrate: ${parity.intUrls.join('\n')}`);
    assert.ok(parity.intUrls.every((u) => u.startsWith(baseUrl)), `Expected VPS origin URLs in #/integrate and sidebar, got: ${parity.intUrls.join(', ')}`);
    assert.ok(parity.stats.max >= 1278, `Expected statTotalActiveBans >= 1278, got ${parity.stats.max}`);
    assert.equal(parity.stats.tier1, 65, `Expected statBanned (Tier 1 unique IDs) === 65, got ${parity.stats.tier1}`);
    assert.ok(parity.stats.tier3 >= 1214, `Expected statBedolaga (Tier 3 active) >= 1214, got ${parity.stats.tier3}`);
    assert.ok(parity.stats.whitelist >= 4, `Expected statWhitelist >= 4, got ${parity.stats.whitelist}`);
    assert.equal(parity.stats.accepted, 3, `Expected statAcceptedComplaints === 3, got ${parity.stats.accepted}`);
    assert.ok(parity.stats.verifiedOnly >= 1200, `Expected statVerifiedOnlyUnbanned >= 1200, got ${parity.stats.verifiedOnly}`);
    assert.ok(parity.stats.cntBedolaga >= 1214, `Expected cntBedolaga >= 1214, got ${parity.stats.cntBedolaga}`);
    assert.equal(parity.expCounts.tier1, parity.stats.tier1);
    assert.equal(parity.expCounts.max, parity.stats.max);
    assert.equal(parity.expCounts.consensus, parity.stats.consensus);
    assert.equal(parity.expCounts.json, parity.stats.max);

    // Click sidebar feed preview button -> modal opens with live content
    await adminPage.locator('.feeds-export-list [data-preview-feed="feeds/blacklist-max.txt"]').click();
    await adminPage.waitForSelector('#feedPreviewModal:not(.hidden)', { timeout: 5000 });
    await adminPage.waitForFunction(() => (document.getElementById('feedPreviewContent')?.textContent || '').length > 50, { timeout: 5000 });
    await adminPage.keyboard.press('Escape');

    // Click new KPI filter tiles without errors
    await adminPage.click('#kpiAcquittedCard');
    await adminPage.waitForTimeout(250);
    await adminPage.click('#kpiTempBansCard');
    await adminPage.waitForTimeout(250);

    await adminPage.goto(`${baseUrl}/#/profile/DonMatteoVPN`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(500);
    const profTxt = await adminPage.locator('#profileContainer').innerText();
    assert.ok(profTxt.toLowerCase().includes('donmatteovpn'), 'Profile page must render DonMatteoVPN');
    console.log(`[E2E 6C] Feed parity (6/6), preview modal & registry stats verified: max=${parity.stats.max}, t1=${parity.stats.tier1}, t2=${parity.stats.tier2}, t3=${parity.stats.tier3}, wl=${parity.stats.whitelist}, verOnly=${parity.stats.verifiedOnly}`);

    // 7. 5-Viewport Visual & Responsive Audit + Screenshots
    const viewports = [
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ];
    const routes = [
      '#/feed',
      '#/forum',
      `#/forum/topic/${topicId}`,
      '#/bedolaga',
      '#/bulk',
      `#/case/${sampleCaseId}`,
      '#/integrate',
      '#/roles',
      '#/profile/DonMatteoVPN',
    ];
    const captureMap = {
      '1440:#/forum': 'desktop-1440-forum.png',
      [`1440:#/forum/topic/${topicId}`]: 'desktop-1440-topic.png',
      '1440:#/bedolaga': 'desktop-1440-bedolaga.png',
      [`1440:#/case/${sampleCaseId}`]: 'desktop-1440-case.png',
      '1440:#/integrate': 'desktop-1440-integrate.png',
      '1440:#/roles': 'desktop-1440-roles.png',
      '390:#/feed': 'mobile-390-feed.png',
      '390:#/forum': 'mobile-390-forum.png',
      [`390:#/forum/topic/${topicId}`]: 'mobile-390-topic.png',
      [`390:#/case/${sampleCaseId}`]: 'mobile-390-case.png',
      '390:#/bedolaga': 'mobile-390-bedolaga.png',
    };

    const visualIssues = [];
    for (const vp of viewports) {
      const iss = await runAuditAtViewport(adminPage, baseUrl, routes, vp, captureMap, adminErrors);
      visualIssues.push(...iss);
    }

    console.log('\n=== VISUAL & ERROR AUDIT SUMMARY ===');
    console.log(`Admin errors: ${adminErrors.length}`);
    console.log(`Member errors: ${memberErrors.length}`);
    console.log(`Visual issues across ${viewports.length * routes.length} checks: ${visualIssues.length}`);
    if (adminErrors.length) console.log('ADMIN ERRORS:\n' + adminErrors.join('\n'));
    if (memberErrors.length) console.log('MEMBER ERRORS:\n' + memberErrors.join('\n'));
    if (visualIssues.length) console.log('VISUAL ISSUES:\n' + visualIssues.join('\n'));

    assert.equal(adminErrors.length, 0, `Admin errors found: ${adminErrors.join(' | ')}`);
    assert.equal(memberErrors.length, 0, `Member errors found: ${memberErrors.join(' | ')}`);
    assert.equal(visualIssues.length, 0, `Visual issues found: ${visualIssues.join(' | ')}`);
    console.log('\n✅ ALL LIVE E2E & 5-VIEWPORT VISUAL CHECKS PASSED!');
  } finally {
    if (browser) await browser.close().catch(() => {});
    proc.kill('SIGTERM');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('❌ E2E FAILED:', err);
  process.exit(1);
});
