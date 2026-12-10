#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Automated Judge, Evidence Organizer & Ledger Builder
 *  Organizes uploaded proofs into evidence/<category>/<tgId>_<username>/
 *  Zero external dependencies (Node.js 20+)
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const CONFIG_PATH = path.join(ROOT, 'data', 'config.json');
const ROLES_PATH = path.join(ROOT, 'data', 'roles.json');
const CASES_DIR = path.join(ROOT, 'data', 'cases');
const EVIDENCE_ROOT = path.join(ROOT, 'evidence');
const INDEX_PATH = path.join(ROOT, 'data', 'index.json');
const BLACKLIST_TXT_PATH = path.join(ROOT, 'blacklist.txt');
const FEEDS_DIR = path.join(ROOT, 'feeds');
const FEEDS_JSON_PATH = path.join(FEEDS_DIR, 'blacklist.json');
const FEEDS_MERGED_PATH = path.join(FEEDS_DIR, 'blacklist-merged.txt');
const BEDOLAGA_PATH = path.join(FEEDS_DIR, 'bedolaga-upstream.json');

const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';
const REPOSITORY = process.env.GITHUB_REPOSITORY || 'DonMatteoVPN/DonMatteo-VPN-Blacklist';
const [REPO_OWNER, REPO_NAME] = REPOSITORY.split('/');

fs.mkdirSync(CASES_DIR, { recursive: true });
fs.mkdirSync(FEEDS_DIR, { recursive: true });
fs.mkdirSync(EVIDENCE_ROOT, { recursive: true });

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

const config = readJson(CONFIG_PATH, {});
const roles = readJson(ROLES_PATH, { owner: REPO_OWNER, admins: [REPO_OWNER], trusted: [REPO_OWNER] });
const gov = config.governance || {};

const ADMINS = new Set((roles.admins || []).map((u) => String(u).toLowerCase()));
const TRUSTED = new Set((roles.trusted || []).map((u) => String(u).toLowerCase()));
if (roles.owner) {
  ADMINS.add(String(roles.owner).toLowerCase());
}

const MIN_AGE_DAYS = Number(gov.minAccountAgeDays ?? 30);
const MEMBER_WEIGHT = Number(gov.memberVoteWeight ?? 1);
const TRUSTED_WEIGHT = Number(gov.trustedVoteWeight ?? 3);
const BAN_QUORUM = Number(gov.banQuorumScore ?? 6);
const BAN_RATIO = Number(gov.banMinApprovalRatio ?? 0.75);
const BAN_WINDOW_MS = Number(gov.banVotingWindowHours ?? 24) * 3600 * 1000;
const APPEAL_QUORUM = Number(gov.appealQuorumScore ?? 8);
const APPEAL_RATIO = Number(gov.appealMinApprovalRatio ?? 0.75);
const APPEAL_WINDOW_MS = Number(gov.appealVotingWindowHours ?? 48) * 3600 * 1000;

const ALLOWED_CATEGORIES = new Set([
  'sharing',
  'reselling',
  'fraud',
  'scanning',
  'spam',
  'other',
  'appeals',
]);

function sanitizeCategory(rawCat) {
  const clean = String(rawCat || 'other').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  return ALLOWED_CATEGORIES.has(clean) ? clean : 'other';
}

function sanitizeUsername(rawUser) {
  return String(rawUser || '')
    .replace(/^@+/, '')
    .replace(/[^A-Za-z0-9_]/g, '')
    .slice(0, 64);
}

function getUserFolderRel(category, tgId, username) {
  const cat = sanitizeCategory(category);
  const cleanUser = sanitizeUsername(username);
  const folderName = cleanUser ? `${tgId}_${cleanUser}` : `${tgId}`;
  return `evidence/${cat}/${folderName}`;
}

function getCategoryLabel(catId) {
  const cats = config.categories || [];
  const found = cats.find((c) => c.id === catId);
  return found ? found.label : catId || 'Другое';
}

async function ghApi(endpoint, options = {}) {
  const url = endpoint.startsWith('https://')
    ? endpoint
    : `https://api.github.com${endpoint}`;

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'DonMatteo-VPN-Blacklist-Judge/2.0',
    ...(GITHUB_TOKEN ? { Authorization: `Bearer ${GITHUB_TOKEN}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`GitHub API ${res.status} on ${endpoint}: ${body.slice(0, 200)}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

async function ghPaginate(endpoint) {
  const results = [];
  let page = 1;
  while (page <= 10) {
    const sep = endpoint.includes('?') ? '&' : '?';
    const chunk = await ghApi(`${endpoint}${sep}per_page=100&page=${page}`);
    if (!Array.isArray(chunk) || chunk.length === 0) break;
    results.push(...chunk);
    if (chunk.length < 100) break;
    page += 1;
  }
  return results;
}

const userCache = new Map();
async function getUserAccountAgeDays(login) {
  const key = String(login || '').toLowerCase();
  if (!key) return 0;
  if (ADMINS.has(key) || TRUSTED.has(key)) return 9999;
  if (userCache.has(key)) return userCache.get(key);
  try {
    const user = await ghApi(`/users/${encodeURIComponent(login)}`);
    const createdAt = Date.parse(user.created_at || '');
    const days = Number.isFinite(createdAt)
      ? Math.floor((Date.now() - createdAt) / (86400 * 1000))
      : 0;
    userCache.set(key, days);
    return days;
  } catch {
    userCache.set(key, 0);
    return 0;
  }
}

function parseIssuePayload(issue) {
  const body = String(issue.body || '');

  const markerMatch = body.match(/<!--\s*DM_BLACKLIST_DATA\s*([\s\S]*?)\s*-->/);
  if (markerMatch) {
    try {
      const parsed = JSON.parse(markerMatch[1]);
      if (parsed && parsed.telegramId) {
        return {
          type: parsed.type === 'appeal' ? 'appeal' : 'report',
          telegramId: String(parsed.telegramId).replace(/\D/g, ''),
          username: sanitizeUsername(parsed.username || ''),
          category: sanitizeCategory(parsed.category || 'other'),
          reason: String(parsed.reason || '').trim(),
          evidence: Array.isArray(parsed.evidence)
            ? parsed.evidence.map((e) => String(e).trim()).filter(Boolean)
            : [],
          repoFiles: Array.isArray(parsed.repoFiles)
            ? parsed.repoFiles.map((f) => String(f).trim()).filter(Boolean)
            : [],
        };
      }
    } catch {}
  }

  const labels = (issue.labels || []).map((l) => String(l.name || '').toLowerCase());
  const isAppeal = labels.includes('appeal') || /апелляц|appeal/i.test(issue.title || '');
  const idMatch = body.match(/(?:Telegram\s*ID|TG\s*ID)\s*\n+([0-9]{5,15})/i)
    || (issue.title || '').match(/\b([0-9]{6,15})\b/);
  const userMatch = body.match(/(?:Username|Юзернейм)\s*\n+@?([A-Za-z0-9_]{3,64})/i);
  const catMatch = body.match(/(?:Категория|Category)\s*\n+([^\n]+)/i);
  const reasonMatch = body.match(/(?:Описание|Причина|Reason|Контрдоказательства)\s*\n+([\s\S]*?)(?:\n### |\n<!--|$)/i);
  const urls = Array.from(new Set((body.match(/https?:\/\/[^\s)>"']+/g) || [])));

  return {
    type: isAppeal ? 'appeal' : 'report',
    telegramId: idMatch ? idMatch[1] : '',
    username: sanitizeUsername(userMatch ? userMatch[1] : ''),
    category: sanitizeCategory(catMatch ? catMatch[1].trim() : 'other'),
    reason: reasonMatch ? reasonMatch[1].trim() : body.slice(0, 600).trim(),
    evidence: urls,
    repoFiles: [],
  };
}

/**
 * Mirrors any GitHub-hosted or fork-staged proof files directly into
 * evidence/<category>/<tgId>_<username>/ inside the main repository.
 */
async function mirrorProofsIntoRepoFolder(caseObj, urls) {
  const primaryUser = (caseObj.usernames || [])[0] || '';
  const folderRel = caseObj.evidenceFolder || getUserFolderRel(caseObj.category, caseObj.telegramId, primaryUser);
  caseObj.evidenceFolder = folderRel;

  const folderAbs = path.join(ROOT, folderRel);
  fs.mkdirSync(folderAbs, { recursive: true });

  const normalizedUrls = [];
  let idx = fs.readdirSync(folderAbs).filter((f) => f !== 'README.md' && f !== 'case.json').length + 1;

  for (const rawUrl of urls) {
    // Already inside main repository evidence folder
    const mainRawPrefix = `https://raw.githubusercontent.com/${REPOSITORY}/main/`;
    if (rawUrl.startsWith(mainRawPrefix)) {
      const relPath = rawUrl.slice(mainRawPrefix.length);
      if (fs.existsSync(path.join(ROOT, relPath))) {
        normalizedUrls.push(relPath);
        continue;
      }
    }
    if (rawUrl.startsWith('evidence/')) {
      normalizedUrls.push(rawUrl);
      continue;
    }

    // Download attachments from GitHub user-attachments / forks and store locally in repo!
    const isGitHubHosted =
      /^https:\/\/(raw\.githubusercontent\.com|github\.com\/user-attachments\/assets|user-images\.githubusercontent\.com)\//i.test(rawUrl);

    if (isGitHubHosted) {
      try {
        const res = await fetch(rawUrl, {
          headers: {
            'User-Agent': 'DonMatteo-VPN-Blacklist-Judge/2.0',
            ...(GITHUB_TOKEN ? { Authorization: `Bearer ${GITHUB_TOKEN}` } : {}),
          },
        });
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 0 && buf.length <= 15 * 1024 * 1024) {
            const ct = (res.headers.get('content-type') || '').toLowerCase();
            let ext = '.png';
            if (ct.includes('jpeg') || ct.includes('jpg') || /\.jpe?g(\?|$)/i.test(rawUrl)) ext = '.jpg';
            else if (ct.includes('webp') || /\.webp(\?|$)/i.test(rawUrl)) ext = '.webp';
            else if (ct.includes('gif') || /\.gif(\?|$)/i.test(rawUrl)) ext = '.gif';
            else if (ct.includes('pdf') || /\.pdf(\?|$)/i.test(rawUrl)) ext = '.pdf';
            else if (ct.includes('text') || /\.(txt|log|json)(\?|$)/i.test(rawUrl)) ext = '.txt';

            const fileName = `proof-${String(idx).padStart(2, '0')}${ext}`;
            idx += 1;
            const destAbs = path.join(folderAbs, fileName);
            fs.writeFileSync(destAbs, buf);
            normalizedUrls.push(`${folderRel}/${fileName}`);
            continue;
          }
        }
      } catch (err) {
        console.warn(`Could not mirror proof ${rawUrl}:`, err.message);
      }
    }

    normalizedUrls.push(rawUrl);
  }

  return normalizedUrls;
}

function writeFolderDossier(caseObj) {
  const primaryUser = (caseObj.usernames || [])[0] || '';
  const folderRel = caseObj.evidenceFolder || getUserFolderRel(caseObj.category, caseObj.telegramId, primaryUser);
  caseObj.evidenceFolder = folderRel;

  const folderAbs = path.join(ROOT, folderRel);
  fs.mkdirSync(folderAbs, { recursive: true });

  const localFiles = fs.readdirSync(folderAbs)
    .filter((f) => f !== 'README.md' && f !== 'case.json')
    .sort();

  const mdLines = [
    `# Досье нарушителя — Telegram ID \`${caseObj.telegramId}\``,
    '',
    `- **Статус:** \`${caseObj.status}\``,
    `- **Категория:** ${getCategoryLabel(caseObj.category)} (\`${caseObj.category}\`)`,
    `- **Username:** ${(caseObj.usernames || []).length ? caseObj.usernames.map((u) => `@${u}`).join(', ') : 'не указан'}`,
    `- **Карточка на портале:** https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist/#/case/${caseObj.telegramId}`,
    `- **Обновлено:** ${caseObj.updatedAt}`,
    '',
    '## Описание',
    caseObj.summary || '—',
    '',
    '## Файлы доказательств в этой папке',
    ...(localFiles.length
      ? localFiles.map((f) =>
          /\.(png|jpe?g|webp|gif)$/i.test(f)
            ? `### ${f}\n![${f}](./${f})`
            : `- [${f}](./${f})`
        )
      : ['_Локальные файлы ещё не загружены._']),
    '',
    '## Хронология',
    ...(caseObj.timeline || []).map(
      (ev) => `- **${ev.at}** — \`${ev.type}\` (@${ev.actor || 'system'})${ev.note ? `: ${ev.note}` : ''}`
    ),
    '',
  ];

  fs.writeFileSync(path.join(folderAbs, 'README.md'), mdLines.join('\n'), 'utf8');
  writeJson(path.join(folderAbs, 'case.json'), caseObj);
}

function loadCase(tgId) {
  return readJson(path.join(CASES_DIR, `${tgId}.json`), null);
}

function saveCase(caseObj) {
  writeJson(path.join(CASES_DIR, `${caseObj.telegramId}.json`), caseObj);
  writeFolderDossier(caseObj);
}

function appendTimeline(caseObj, event) {
  caseObj.timeline = Array.isArray(caseObj.timeline) ? caseObj.timeline : [];
  const exists = caseObj.timeline.some(
    (item) => item.eventKey && event.eventKey && item.eventKey === event.eventKey
  );
  if (!exists) {
    caseObj.timeline.push(event);
  }
}

async function tallyReactions(issueNumber) {
  const reactions = await ghPaginate(`/repos/${REPOSITORY}/issues/${issueNumber}/reactions`);
  const byUser = new Map();

  for (const r of reactions) {
    if (r.content !== '+1' && r.content !== '-1') continue;
    const login = r.user?.login;
    if (!login) continue;
    const lower = login.toLowerCase();
    if (byUser.has(lower) && byUser.get(lower).content !== r.content) {
      byUser.set(lower, { conflict: true, login });
      continue;
    }
    byUser.set(lower, { content: r.content, login, avatar: r.user?.avatar_url || '' });
  }

  let scoreFor = 0;
  let scoreAgainst = 0;
  const voters = [];

  for (const [lower, vote] of byUser.entries()) {
    if (vote.conflict) continue;
    const ageDays = await getUserAccountAgeDays(vote.login);
    let weight = 0;
    let role = 'newbie';

    if (ADMINS.has(lower)) {
      weight = TRUSTED_WEIGHT;
      role = 'admin';
    } else if (TRUSTED.has(lower)) {
      weight = TRUSTED_WEIGHT;
      role = 'trusted';
    } else if (ageDays >= MIN_AGE_DAYS) {
      weight = MEMBER_WEIGHT;
      role = 'member';
    }

    if (vote.content === '+1') scoreFor += weight;
    if (vote.content === '-1') scoreAgainst += weight;

    voters.push({
      login: vote.login,
      avatar: vote.avatar,
      vote: vote.content === '+1' ? 'for' : 'against',
      role,
      weight,
      eligible: weight > 0,
    });
  }

  return { scoreFor, scoreAgainst, voters };
}

async function detectAdminOverride(issueNumber) {
  const comments = await ghPaginate(`/repos/${REPOSITORY}/issues/${issueNumber}/comments`);
  let override = null;

  for (const c of comments) {
    const login = String(c.user?.login || '');
    if (!ADMINS.has(login.toLowerCase())) continue;
    const text = String(c.body || '').trim();
    const m = text.match(/^\/(ban|approve|reject|unban|deny)\b(?:\s+([\s\S]+))?/i);
    if (m) {
      override = {
        command: m[1].toLowerCase(),
        note: (m[2] || '').trim(),
        actor: login,
        at: c.created_at,
        commentId: c.id,
      };
    }
  }
  return override;
}

async function finalizeIssue(issueNumber, verdictLabel, commentText) {
  if (!GITHUB_TOKEN) return;
  try {
    await ghApi(`/repos/${REPOSITORY}/issues/${issueNumber}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body: commentText }),
    });
    await ghApi(`/repos/${REPOSITORY}/issues/${issueNumber}/labels`, {
      method: 'POST',
      body: JSON.stringify({ labels: [verdictLabel] }),
    });
    await ghApi(`/repos/${REPOSITORY}/issues/${issueNumber}`, {
      method: 'PATCH',
      body: JSON.stringify({ state: 'closed' }),
    });
  } catch (err) {
    console.warn(`Could not finalize issue #${issueNumber}:`, err.message);
  }
}

async function processOpenIssues() {
  if (!GITHUB_TOKEN) {
    console.log('GITHUB_TOKEN not set; skipping remote issue fetch.');
    return;
  }

  const bedolaga = readJson(BEDOLAGA_PATH, { ids: [] });
  const bedolagaSet = new Set((bedolaga.ids || []).map(String));
  const openIssues = await ghPaginate(`/repos/${REPOSITORY}/issues?state=open`);
  const now = Date.now();

  for (const issue of openIssues) {
    if (issue.pull_request) continue;
    const labels = (issue.labels || []).map((l) => String(l.name || '').toLowerCase());
    if (!labels.includes('report') && !labels.includes('appeal')) continue;

    const parsed = parseIssuePayload(issue);
    if (!/^\d{5,15}$/.test(parsed.telegramId)) {
      await finalizeIssue(
        issue.number,
        'status:invalid',
        '⚠️ **Автоматический отказ:** не указан корректный числовой Telegram ID (5–15 цифр). Заявка закрыта.'
      );
      continue;
    }

    const tgId = parsed.telegramId;
    const createdMs = Date.parse(issue.created_at || '') || now;
    const reporter = issue.user?.login || 'unknown';
    const reporterAge = await getUserAccountAgeDays(reporter);
    const inBedolaga = bedolagaSet.has(tgId);

    let caseObj = loadCase(tgId);
    if (!caseObj) {
      const initCat = parsed.type === 'appeal' ? 'appeals' : parsed.category;
      caseObj = {
        telegramId: tgId,
        usernames: parsed.username ? [parsed.username] : [],
        status: parsed.type === 'appeal' && inBedolaga ? 'APPEALED' : 'PENDING',
        category: initCat,
        evidenceFolder: getUserFolderRel(initCat, tgId, parsed.username),
        summary: parsed.reason,
        evidence: [],
        inBedolagaUpstream: inBedolaga,
        activeIssue: null,
        votes: { scoreFor: 0, scoreAgainst: 0, voters: [] },
        createdAt: issue.created_at,
        updatedAt: new Date().toISOString(),
        timeline: [],
      };
    }

    caseObj.inBedolagaUpstream = inBedolaga;

    if (parsed.username && !caseObj.usernames.includes(parsed.username)) {
      caseObj.usernames.push(parsed.username);
    }

    if (!caseObj.evidenceFolder) {
      caseObj.evidenceFolder = getUserFolderRel(
        caseObj.category,
        tgId,
        (caseObj.usernames || [])[0] || parsed.username
      );
    }

    const incomingProofs = [...parsed.repoFiles, ...parsed.evidence];
    const mirroredProofs = await mirrorProofsIntoRepoFolder(caseObj, incomingProofs);

    for (const ev of mirroredProofs) {
      if (!caseObj.evidence.includes(ev)) {
        caseObj.evidence.push(ev);
      }
    }

    if (parsed.type === 'report') {
      if (!caseObj.category || caseObj.category === 'other') {
        caseObj.category = parsed.category;
      }
      if (!caseObj.summary) {
        caseObj.summary = parsed.reason;
      }
      appendTimeline(caseObj, {
        eventKey: `report-open-${issue.number}`,
        type: 'REPORT_OPENED',
        at: issue.created_at,
        actor: reporter,
        issueNumber: issue.number,
        issueUrl: issue.html_url,
        category: parsed.category,
        note: parsed.reason,
        evidence: mirroredProofs,
      });

      if (caseObj.status !== 'BANNED' && caseObj.status !== 'APPEALED') {
        caseObj.status = 'PENDING';
      }
    } else {
      appendTimeline(caseObj, {
        eventKey: `appeal-open-${issue.number}`,
        type: 'APPEAL_OPENED',
        at: issue.created_at,
        actor: reporter,
        issueNumber: issue.number,
        issueUrl: issue.html_url,
        note: parsed.reason,
        evidence: mirroredProofs,
      });
      if (caseObj.status === 'BANNED' || inBedolaga) {
        caseObj.status = 'APPEALED';
      }
    }

    const tally = await tallyReactions(issue.number);
    const override = await detectAdminOverride(issue.number);

    const windowMs = parsed.type === 'appeal' ? APPEAL_WINDOW_MS : BAN_WINDOW_MS;
    const expiresAt = new Date(createdMs + windowMs).toISOString();

    caseObj.activeIssue = {
      number: issue.number,
      type: parsed.type,
      url: issue.html_url,
      author: reporter,
      authorEligible:
        reporterAge >= MIN_AGE_DAYS ||
        ADMINS.has(reporter.toLowerCase()) ||
        TRUSTED.has(reporter.toLowerCase()),
      createdAt: issue.created_at,
      expiresAt,
    };
    caseObj.votes = tally;

    const totalScore = tally.scoreFor + tally.scoreAgainst;
    const ratioFor = totalScore > 0 ? tally.scoreFor / totalScore : 0;
    const ratioAgainst = totalScore > 0 ? tally.scoreAgainst / totalScore : 0;
    const expired = now >= createdMs + windowMs;

    let decision = null;

    if (override) {
      if (parsed.type === 'report') {
        if (override.command === 'ban' || override.command === 'approve') {
          decision = {
            nextStatus: 'BANNED',
            label: 'status:banned',
            eventType: 'ADMIN_BANNED',
            actor: override.actor,
            message: `🔨 **Решение главного управляющего (@${override.actor}):** пользователь \`${tgId}\` **ЗАБЛОКИРОВАН** и добавлен в \`blacklist.txt\`.${override.note ? `\n\nКомментарий: ${override.note}` : ''}`,
          };
        } else if (override.command === 'reject' || override.command === 'deny') {
          decision = {
            nextStatus: 'REJECTED',
            label: 'status:rejected',
            eventType: 'ADMIN_REJECTED',
            actor: override.actor,
            message: `⚪ **Решение главного управляющего (@${override.actor}):** заявка на блокировку \`${tgId}\` **ОТКЛОНЕНА** и сохранена в архиве.${override.note ? `\n\nКомментарий: ${override.note}` : ''}`,
          };
        }
      } else {
        if (override.command === 'unban' || override.command === 'approve') {
          decision = {
            nextStatus: 'UNBANNED',
            label: 'status:unbanned',
            eventType: 'ADMIN_UNBANNED',
            actor: override.actor,
            message: `✅ **Решение главного управляющего (@${override.actor}):** апелляция одобрена, \`${tgId}\` **РАЗБАНЕН** и исключён из активных списков. История сохранена.${override.note ? `\n\nКомментарий: ${override.note}` : ''}`,
          };
        } else if (override.command === 'reject' || override.command === 'deny' || override.command === 'ban') {
          decision = {
            nextStatus: 'BANNED',
            label: 'status:appeal-denied',
            eventType: 'ADMIN_APPEAL_DENIED',
            actor: override.actor,
            message: `🔴 **Решение главного управляющего (@${override.actor}):** апелляция по \`${tgId}\` **ОТКЛОНЕНА**, блокировка остаётся в силе.${override.note ? `\n\nКомментарий: ${override.note}` : ''}`,
          };
        }
      }
    } else if (parsed.type === 'report') {
      if (tally.scoreFor >= BAN_QUORUM && ratioFor >= BAN_RATIO) {
        decision = {
          nextStatus: 'BANNED',
          label: 'status:banned',
          eventType: 'AUTO_BANNED',
          actor: 'DonMatteo Blacklist Judge',
          message: `🔨 **Автоматическое решение сообщества:** кворум достигнут (**ЗА: ${tally.scoreFor}**, ПРОТИВ: ${tally.scoreAgainst}, одобрение ${Math.round(ratioFor * 100)}%). Пользователь \`${tgId}\` добавлен в \`blacklist.txt\`.`,
        };
      } else if (
        (tally.scoreAgainst >= BAN_QUORUM && ratioAgainst >= BAN_RATIO) ||
        expired
      ) {
        decision = {
          nextStatus: 'REJECTED',
          label: 'status:rejected',
          eventType: 'AUTO_REJECTED',
          actor: 'DonMatteo Blacklist Judge',
          message: `⚪ **Автоматическое решение:** заявка по \`${tgId}\` **отклонена** (${expired ? 'истекло время голосования без кворума' : 'большинство проголосовало против'}; ЗА: ${tally.scoreFor}, ПРОТИВ: ${tally.scoreAgainst}). Запись сохранена в истории.`,
        };
      }
    } else {
      if (tally.scoreFor >= APPEAL_QUORUM && ratioFor >= APPEAL_RATIO) {
        decision = {
          nextStatus: 'UNBANNED',
          label: 'status:unbanned',
          eventType: 'AUTO_UNBANNED',
          actor: 'DonMatteo Blacklist Judge',
          message: `✅ **Автоматическое решение по апелляции:** кворум достигнут (**ЗА разбан: ${tally.scoreFor}**, ПРОТИВ: ${tally.scoreAgainst}). Пользователь \`${tgId}\` исключён из активных списков, вся история сохранена.`,
        };
      } else if (
        (tally.scoreAgainst >= APPEAL_QUORUM && ratioAgainst >= APPEAL_RATIO) ||
        expired
      ) {
        decision = {
          nextStatus: 'BANNED',
          label: 'status:appeal-denied',
          eventType: 'AUTO_APPEAL_DENIED',
          actor: 'DonMatteo Blacklist Judge',
          message: `🔴 **Автоматическое решение по апелляции:** апелляция по \`${tgId}\` **отклонена** (ЗА: ${tally.scoreFor}, ПРОТИВ: ${tally.scoreAgainst}). Блокировка сохраняется.`,
        };
      }
    }

    if (decision) {
      caseObj.status = decision.nextStatus;
      caseObj.activeIssue = null;
      appendTimeline(caseObj, {
        eventKey: `verdict-${issue.number}-${decision.eventType}`,
        type: decision.eventType,
        at: new Date().toISOString(),
        actor: decision.actor,
        issueNumber: issue.number,
        issueUrl: issue.html_url,
        scoreFor: tally.scoreFor,
        scoreAgainst: tally.scoreAgainst,
        note: override?.note || '',
      });
      await finalizeIssue(issue.number, decision.label, decision.message);
    }

    caseObj.updatedAt = new Date().toISOString();
    saveCase(caseObj);
  }
}

function rebuildFeedsAndIndex() {
  const bedolaga = readJson(BEDOLAGA_PATH, { ids: [], count: 0, syncedAt: null });
  const bedolagaIds = (bedolaga.ids || []).map((x) => String(x).replace(/\D/g, '')).filter(Boolean);
  const bedolagaSet = new Set(bedolagaIds);

  const caseFiles = fs.readdirSync(CASES_DIR).filter((f) => f.endsWith('.json'));
  const allCases = [];

  for (const file of caseFiles) {
    const c = readJson(path.join(CASES_DIR, file), null);
    if (c && c.telegramId) {
      c.inBedolagaUpstream = bedolagaSet.has(String(c.telegramId));
      if (!c.evidenceFolder) {
        c.evidenceFolder = getUserFolderRel(c.category, c.telegramId, (c.usernames || [])[0] || '');
      }
      // Also scan local evidence folder for any manually uploaded files
      const folderAbs = path.join(ROOT, c.evidenceFolder);
      if (fs.existsSync(folderAbs)) {
        const localFiles = fs.readdirSync(folderAbs)
          .filter((f) => f !== 'README.md' && f !== 'case.json')
          .sort();
        for (const lf of localFiles) {
          const rel = `${c.evidenceFolder}/${lf}`;
          if (!c.evidence.includes(rel)) {
            c.evidence.push(rel);
          }
        }
      }
      writeFolderDossier(c);
      allCases.push(c);
    }
  }

  allCases.sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));

  const activeBanned = allCases.filter(
    (c) => c.status === 'BANNED' || c.status === 'APPEALED'
  );
  const unbannedIds = new Set(
    allCases.filter((c) => c.status === 'UNBANNED').map((c) => String(c.telegramId))
  );

  const nowIso = new Date().toISOString();
  const pagesUrl = config.pagesUrl || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';

  const verifiedIds = activeBanned
    .map((c) => String(c.telegramId))
    .sort((a, b) => Number(a) - Number(b));

  const blacklistTxt = [
    '# ============================================================================',
    '# DonMatteo Eco System — VPN Blacklist — Verified VPN Blacklist (with proofs)',
    `# Portal & Evidence: ${pagesUrl}`,
    `# Repository:        https://github.com/${REPOSITORY}`,
    `# Active Bans:       ${verifiedIds.length}`,
    `# Updated (UTC):     ${nowIso}`,
    '# ============================================================================',
    ...verifiedIds,
    '',
  ].join('\n');
  fs.writeFileSync(BLACKLIST_TXT_PATH, blacklistTxt, 'utf8');

  const mergedSet = new Set(verifiedIds);
  const bedolagaActiveIds = [];
  for (const id of bedolagaIds) {
    if (!unbannedIds.has(id)) {
      mergedSet.add(id);
      if (!verifiedIds.includes(id)) {
        bedolagaActiveIds.push(id);
      }
    }
  }
  const mergedIds = Array.from(mergedSet).sort((a, b) => Number(a) - Number(b));
  const mergedTxt = [
    '# ============================================================================',
    '# DonMatteo Eco System — VPN Blacklist — Merged Blacklist (DonMatteo + BEDOLAGA-DEV/VPN-BLACKLIST)',
    `# Portal & Evidence: ${pagesUrl}`,
    `# Total IDs:         ${mergedIds.length} (DonMatteo Verified: ${verifiedIds.length}, BEDOLAGA-DEV/VPN-BLACKLIST: ${bedolagaIds.length})`,
    `# BEDOLAGA Sync:     ${bedolaga.syncedAt || 'pending'}`,
    `# Updated (UTC):     ${nowIso}`,
    '# ============================================================================',
    ...mergedIds,
    '',
  ].join('\n');
  fs.writeFileSync(FEEDS_MERGED_PATH, mergedTxt, 'utf8');

  const jsonEntries = [
    ...activeBanned.map((c) => ({
      telegramId: c.telegramId,
      usernames: c.usernames || [],
      source: c.inBedolagaUpstream ? 'donmatteo+bedolaga-dev/vpn-blacklist' : 'donmatteo',
      sourceLabel: c.inBedolagaUpstream
        ? 'DonMatteo (пруфы) + BEDOLAGA-DEV/VPN-BLACKLIST'
        : 'DonMatteo Eco System (с доказательствами)',
      status: c.status,
      category: c.category || 'other',
      evidenceFolder: c.evidenceFolder,
      summary: c.summary || '',
      evidenceCount: (c.evidence || []).length,
      caseUrl: `${pagesUrl}/#/case/${c.telegramId}`,
      updatedAt: c.updatedAt,
    })),
    ...bedolagaActiveIds.map((id) => ({
      telegramId: id,
      usernames: [],
      source: 'bedolaga-dev/vpn-blacklist',
      sourceLabel: 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST',
      status: 'BEDOLAGA_UPSTREAM',
      category: 'upstream',
      summary: 'Импортировано из внешнего репозитория BEDOLAGA-DEV/VPN-BLACKLIST',
      evidenceCount: 0,
      caseUrl: `${pagesUrl}/#/bedolaga/${id}`,
      updatedAt: bedolaga.syncedAt || nowIso,
    })),
  ];

  writeJson(FEEDS_JSON_PATH, {
    generatedAt: nowIso,
    source: pagesUrl,
    verifiedCount: activeBanned.length,
    bedolagaCount: bedolagaActiveIds.length,
    totalCount: jsonEntries.length,
    entries: jsonEntries,
  });

  const stats = {
    totalCases: allCases.length,
    banned: allCases.filter((c) => c.status === 'BANNED').length,
    pending: allCases.filter((c) => c.status === 'PENDING').length,
    appealed: allCases.filter((c) => c.status === 'APPEALED').length,
    unbanned: allCases.filter((c) => c.status === 'UNBANNED').length,
    rejected: allCases.filter((c) => c.status === 'REJECTED').length,
    bedolagaCount: bedolagaIds.length,
    bedolagaSyncedAt: bedolaga.syncedAt || null,
  };

  writeJson(INDEX_PATH, {
    generatedAt: nowIso,
    stats,
    cases: allCases.map((c) => ({
      telegramId: c.telegramId,
      usernames: c.usernames || [],
      status: c.status,
      inBedolagaUpstream: Boolean(c.inBedolagaUpstream),
      category: c.category || 'other',
      evidenceFolder: c.evidenceFolder,
      summary: (c.summary || '').slice(0, 240),
      evidenceCount: (c.evidence || []).length,
      timelineCount: (c.timeline || []).length,
      activeIssue: c.activeIssue || null,
      votes: {
        scoreFor: c.votes?.scoreFor || 0,
        scoreAgainst: c.votes?.scoreAgainst || 0,
        voterCount: (c.votes?.voters || []).length,
      },
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    })),
  });

  console.log(`Rebuilt feeds: ${verifiedIds.length} DonMatteo verified, ${bedolagaIds.length} BEDOLAGA-DEV, ${mergedIds.length} merged total.`);
}

(async () => {
  await processOpenIssues();
  rebuildFeedsAndIndex();
})().catch((err) => {
  console.error('Judge execution failed:', err);
  process.exit(1);
});
