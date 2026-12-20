/**
 * DonMatteo Eco System — VPN Blacklist v7.0.0
 * SQLite WAL + Real-Time SSE Forum, Live Pulse, Unified Inbox, Private Requests & Presence Module
 * Zero external dependencies! Uses Node.js 24 `node:sqlite` via passed `db`.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ROLE_RANK = { guest: 0, member: 1, trusted: 2, moderator: 3, admin: 4 };

export function getCallerRank(caller, perms) {
  if (!caller) return ROLE_RANK.guest;
  if (perms?.canManageRoles || perms?.roleId === 'admin') return ROLE_RANK.admin;
  if (perms?.canModerateForum || perms?.canDecideBans || perms?.roleId === 'moderator') return ROLE_RANK.moderator;
  if (perms?.canAccessPrivateForum || perms?.roleId === 'trusted') return ROLE_RANK.trusted;
  return ROLE_RANK.member;
}

function needRank(r) {
  const k = String(r || 'guest').toLowerCase();
  return k in ROLE_RANK ? ROLE_RANK[k] : ROLE_RANK.member;
}

export function canReadCategory(cat, caller, perms) {
  if (!cat) return false;
  const rank = getCallerRank(caller, perms);
  if (cat.encrypted && !perms?.canAccessPrivateForum && rank < ROLE_RANK.trusted) return false;
  return rank >= needRank(cat.minReadRole || (cat.encrypted ? 'trusted' : 'guest'));
}

export function canPostCategory(cat, caller, perms) {
  if (!cat || !caller) return false;
  if (cat.locked && !perms?.canModerateForum && !perms?.canManageRoles) return false;
  const rank = getCallerRank(caller, perms);
  if (cat.encrypted && !perms?.canAccessPrivateForum && rank < ROLE_RANK.trusted) return false;
  return rank >= needRank(cat.minPostRole || (cat.encrypted ? 'trusted' : 'member'));
}

export function normalizeForumConfig(rawCfg) {
  const fc = rawCfg?.forumConfig && typeof rawCfg.forumConfig === 'object' ? rawCfg.forumConfig : {};
  const defaults = {
    enabled: true,
    categories: [
      { id: 'announcements', slug: 'announcements', name: 'Новости и релизы', description: 'Официальные обновления платформы', icon: '📢', color: '#ef4444', order: 1, minReadRole: 'guest', minPostRole: 'moderator', encrypted: false, allowPolls: true, locked: false },
      { id: 'antifraud', slug: 'antifraud', name: 'Антифрод и схемы абуза', description: 'Разбор схем шаринга и фрода', icon: '🛡', color: '#f97316', order: 2, minReadRole: 'guest', minPostRole: 'member', encrypted: false, allowPolls: true, locked: false },
      { id: 'setup', slug: 'setup', name: 'Помощь и настройка', description: 'Подключение фидов к ботам и панелям', icon: '⚙️', color: '#38bdf8', order: 3, minReadRole: 'guest', minPostRole: 'member', encrypted: false, allowPolls: false, locked: false },
      { id: 'blacklists', slug: 'blacklists', name: 'Блоклисты и источники', description: 'Обсуждение внешних баз и качества', icon: '🌐', color: '#10b981', order: 4, minReadRole: 'guest', minPostRole: 'member', encrypted: false, allowPolls: true, locked: false },
      { id: 'ideas', slug: 'ideas', name: 'Идеи и баг-репорты', description: 'Предложения по развитию платформы', icon: '💡', color: '#eab308', order: 5, minReadRole: 'guest', minPostRole: 'member', encrypted: false, allowPolls: true, locked: false },
      { id: 'lounge', slug: 'lounge', name: 'Курилка админов VPN', description: 'Свободное общение владельцев VPN', icon: '💬', color: '#a855f7', order: 6, minReadRole: 'guest', minPostRole: 'member', encrypted: false, allowPolls: true, locked: false },
      { id: 'verified-club', slug: 'verified-club', name: 'Закрытый клуб админов VPN', description: 'Приватный раздел для доверенных', icon: '🔒', color: '#ec4899', order: 7, minReadRole: 'trusted', minPostRole: 'trusted', encrypted: true, allowPolls: true, locked: false },
    ],
    limits: {
      maxTitleLength: 140,
      maxBodyLength: 15000,
      maxTagsPerTopic: 5,
      maxAttachmentsPerPost: 6,
      maxAttachmentBytes: 5242880,
      editWindowMinutes: 60,
      postCooldownSeconds: 10,
      maxPostsPerHour: 20,
      uploadMinRole: 'member',
      uploadCooldownSeconds: 15,
      maxUploadsPerHour: 15,
      maxPollOptions: 8,
    },
    reactions: ['👍', '🔥', '👀', '❤️', '🎯'],
    livePulseIntervalMs: 3000,
    typingTtlMs: 6000,
  };
  return {
    enabled: fc.enabled !== false,
    categories: (Array.isArray(fc.categories) && fc.categories.length ? fc.categories : defaults.categories)
      .slice().sort((a, b) => (Number(a.order) || 99) - (Number(b.order) || 99)),
    limits: { ...defaults.limits, ...(fc.limits || {}) },
    reactions: Array.isArray(fc.reactions) && fc.reactions.length ? fc.reactions.slice(0, 12) : defaults.reactions,
    livePulseIntervalMs: Math.max(1000, Number(fc.livePulseIntervalMs) || 3000),
    typingTtlMs: Math.max(2000, Number(fc.typingTtlMs) || 6000),
  };
}

function sanitizeTags(rawTags, maxTags = 5) {
  const arr = Array.isArray(rawTags) ? rawTags : String(rawTags || '').split(/[,;]/);
  const out = [];
  const seen = new Set();
  for (const t of arr) {
    const clean = String(t || '').trim().toLowerCase().replace(/^#+/, '').replace(/[^\p{L}\p{N}_\- ]/gu, '').replace(/\s+/g, '-').slice(0, 28);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= maxTags) break;
  }
  return out;
}

function extractMentions(text) {
  const out = new Set();
  const s = String(text || '').replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ');
  for (const m of s.matchAll(/(?<![A-Za-z0-9_.])@([A-Za-z0-9][A-Za-z0-9_:-]{1,38})/g)) {
    const tok = m[1].trim();
    if (tok && !/^\d{1,3}$/.test(tok)) out.add(tok.toLowerCase());
  }
  return Array.from(out);
}

function sanitizeQuote(raw) {
  const s = String(raw || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length > 220 ? `${s.slice(0, 219)}…` : s;
}

function detectAllowedImage(buf) {
  if (!buf || !Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  const ascii6 = buf.subarray(0, 6).toString('ascii');
  if (ascii6 === 'GIF87a' || ascii6 === 'GIF89a') {
    return { ext: 'gif', mime: 'image/gif' };
  }
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function sanitizeAttachments(rawList, maxCount = 6) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (const it of rawList) {
    if (!it || typeof it !== 'object') continue;
    const url = String(it.url || '').trim();
    if (!url || !(/^(https?:\/\/|\/evidence\/|evidence\/|data:image\/(png|jpeg|webp|gif);base64,)/i.test(url))) continue;
    out.push({
      id: String(it.id || `att_${crypto.randomBytes(4).toString('hex')}`),
      name: String(it.name || 'image.png').replace(/[\r\n"<>]/g, '').slice(0, 80),
      url: url.slice(0, 2 * 1024 * 1024),
      size: Number(it.size || 0) || 0,
      mime: String(it.mime || 'image/png').slice(0, 64),
    });
    if (out.length >= maxCount) break;
  }
  return out;
}

function userKeyOf(caller) {
  if (!caller) return '';
  return String(caller.linkedGithub || caller.login || (caller.id ? `tg:${caller.id}` : '')).replace(/^@+/, '').trim().toLowerCase();
}

export function initForumVpsTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS forum_topics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id TEXT NOT NULL,
      encrypted INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      tags_json TEXT NOT NULL DEFAULT '[]',
      attachments_json TEXT NOT NULL DEFAULT '[]',
      author TEXT NOT NULL,
      author_display TEXT NOT NULL DEFAULT '',
      author_avatar TEXT NOT NULL DEFAULT '',
      author_role_id TEXT,
      pinned INTEGER NOT NULL DEFAULT 0,
      locked INTEGER NOT NULL DEFAULT 0,
      solved_post_id INTEGER,
      deleted INTEGER NOT NULL DEFAULT 0,
      view_count INTEGER NOT NULL DEFAULT 0,
      edited_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ft_cat ON forum_topics(category_id, deleted);
    CREATE INDEX IF NOT EXISTS idx_ft_upd ON forum_topics(updated_at);

    CREATE TABLE IF NOT EXISTS forum_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      topic_id INTEGER NOT NULL,
      post_number INTEGER NOT NULL DEFAULT 1,
      author TEXT NOT NULL,
      author_display TEXT NOT NULL DEFAULT '',
      author_avatar TEXT NOT NULL DEFAULT '',
      author_role_id TEXT,
      body TEXT NOT NULL,
      attachments_json TEXT NOT NULL DEFAULT '[]',
      reply_to_post_id INTEGER,
      reply_to_author TEXT NOT NULL DEFAULT '',
      reply_to_snippet TEXT NOT NULL DEFAULT '',
      deleted INTEGER NOT NULL DEFAULT 0,
      edited_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_fp_topic ON forum_posts(topic_id, deleted);

    CREATE TABLE IF NOT EXISTS forum_reactions (
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      emoji TEXT NOT NULL,
      user_key TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (target_type, target_id, emoji, user_key)
    );

    CREATE TABLE IF NOT EXISTS forum_polls (
      topic_id INTEGER PRIMARY KEY,
      question TEXT NOT NULL,
      options_json TEXT NOT NULL,
      multiple INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT
    );

    CREATE TABLE IF NOT EXISTS forum_poll_votes (
      topic_id INTEGER NOT NULL,
      user_key TEXT NOT NULL,
      option_ids_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (topic_id, user_key)
    );

    CREATE TABLE IF NOT EXISTS forum_bookmarks (
      topic_id INTEGER NOT NULL,
      user_key TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (topic_id, user_key)
    );

    CREATE TABLE IF NOT EXISTS forum_watches (
      topic_id INTEGER NOT NULL,
      user_key TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (topic_id, user_key)
    );

    CREATE TABLE IF NOT EXISTS forum_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      topic_id INTEGER NOT NULL,
      post_id INTEGER,
      reporter TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL,
      resolved_at TEXT,
      resolved_by TEXT
    );

    CREATE TABLE IF NOT EXISTS inbox_events (
      ev_key TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      target_key TEXT,
      target_role TEXT,
      badge TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      route TEXT NOT NULL DEFAULT '',
      at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ie_target ON inbox_events(target_key, at);

    CREATE TABLE IF NOT EXISTS inbox_state (
      user_key TEXT PRIMARY KEY,
      read_keys_json TEXT NOT NULL DEFAULT '[]',
      dismissed_keys_json TEXT NOT NULL DEFAULT '[]',
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS private_requests (
      number INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'open',
      review_stage TEXT NOT NULL DEFAULT '',
      archived INTEGER NOT NULL DEFAULT 0,
      deleted INTEGER NOT NULL DEFAULT 0,
      applicant TEXT NOT NULL,
      applicant_tg_id TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      chat_json TEXT NOT NULL DEFAULT '[]',
      previous_reject_reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      closed_at TEXT,
      closed_by TEXT
    );

    CREATE TABLE IF NOT EXISTS platform_users (
      user_key TEXT PRIMARY KEY,
      login TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      auth_mode TEXT NOT NULL DEFAULT 'github',
      telegram_id TEXT NOT NULL DEFAULT '',
      username TEXT NOT NULL DEFAULT '',
      last_seen_at TEXT NOT NULL,
      first_seen_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_bans (
      ban_key TEXT PRIMARY KEY,
      reason TEXT NOT NULL DEFAULT '',
      actor TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      telegram_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guest_visits (
      sid TEXT PRIMARY KEY,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      meta_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(id DESC);

    CREATE TABLE IF NOT EXISTS forum_uploads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_key TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_fu_user ON forum_uploads(user_key, created_at);
  `);

  // Safe migrations for existing SQLite databases
  const tryAlter = (sql) => { try { db.exec(sql); } catch {} };
  tryAlter("ALTER TABLE platform_users ADD COLUMN visit_count INTEGER NOT NULL DEFAULT 1");
  tryAlter("ALTER TABLE platform_users ADD COLUMN active_days_json TEXT NOT NULL DEFAULT '[]'");
  tryAlter("ALTER TABLE platform_users ADD COLUMN last_visit_bump_at TEXT");
  tryAlter("ALTER TABLE cases ADD COLUMN unban_reason_type TEXT");
  tryAlter("ALTER TABLE cases ADD COLUMN expires_at TEXT");
  tryAlter("ALTER TABLE cases ADD COLUMN ban_count INTEGER NOT NULL DEFAULT 0");
  tryAlter("ALTER TABLE cases ADD COLUMN is_recidivist INTEGER NOT NULL DEFAULT 0");
  tryAlter("ALTER TABLE cases ADD COLUMN reporters_removed_json TEXT NOT NULL DEFAULT '[]'");
  tryAlter("ALTER TABLE cases ADD COLUMN revote_round INTEGER NOT NULL DEFAULT 0");
  tryAlter("ALTER TABLE cases ADD COLUMN next_revote_at TEXT");
  tryAlter("ALTER TABLE cases ADD COLUMN tier3_expires_at TEXT");
  tryAlter("ALTER TABLE cases ADD COLUMN tier3_reason TEXT");
  tryAlter("ALTER TABLE cases ADD COLUMN appeal_from_status TEXT");
}

export function computeEffectiveQuorums(cfg, audienceMetrics = {}) {
  const g = cfg?.governance || {};
  if (g.quorumMode !== 'dynamic') {
    return {
      mode: 'fixed',
      banQuorum: Number(g.banQuorumScore ?? 12),
      appealQuorum: Number(g.appealQuorumScore ?? 12),
      basis: 'fixed',
      basisValue: Number(audienceMetrics.activeUsersWindow || 0),
      windowDays: Number(g.dynamicQuorum?.windowDays ?? 7),
    };
  }
  const dq = g.dynamicQuorum || {};
  const windowDays = Math.max(1, Math.min(90, Number(dq.windowDays ?? 7)));
  const basis = String(dq.basis || 'active_users');
  const banPct = Math.max(1, Math.min(200, Number(dq.banPercent ?? 35)));
  const appPct = Math.max(1, Math.min(200, Number(dq.appealPercent ?? 45)));
  const minBan = Math.max(1, Number(dq.minBanQuorum ?? 3));
  const maxBan = Math.max(minBan, Number(dq.maxBanQuorum ?? 60));
  const minApp = Math.max(1, Number(dq.minAppealQuorum ?? 4));
  const maxApp = Math.max(minApp, Number(dq.maxAppealQuorum ?? 80));
  const metric = basis === 'active_weight'
    ? Number(audienceMetrics.activeWeightWindow || 0)
    : (basis === 'online_plus_active'
      ? Math.max(Number(audienceMetrics.onlineAuthed || 0), Number(audienceMetrics.activeUsersWindow || 0))
      : Number(audienceMetrics.activeUsersWindow || 0));
  return {
    mode: 'dynamic',
    banQuorum: Math.max(minBan, Math.min(maxBan, Math.ceil((metric * banPct) / 100) || minBan)),
    appealQuorum: Math.max(minApp, Math.min(maxApp, Math.ceil((metric * appPct) / 100) || minApp)),
    basis,
    basisValue: metric,
    windowDays,
    banPercent: banPct,
    appealPercent: appPct,
    minBanQuorum: minBan,
    maxBanQuorum: maxBan,
    minAppealQuorum: minApp,
    maxAppealQuorum: maxApp,
  };
}

function classifyFrequency(activeDays7d, activeDays30d) {
  if (activeDays7d >= 5 || activeDays30d >= 15) return 'daily';
  if (activeDays7d >= 2 || activeDays30d >= 5) return 'active';
  if (activeDays30d >= 1) return 'rare';
  return 'inactive';
}

export function createForumVpsHandler(deps) {
  const {
    db, getConfig, getRoles, getAllCases, resolveCallerAuth, resolveUserPermissions,
    readJsonBody, broadcastSse, evidenceDir, publicBaseUrl, notifyTelegramEvent,
  } = deps;

  const typingMap = new Map();
  const presenceMap = new Map();
  const cooldownMap = new Map();
  let cursor = Date.now();
  const bump = () => { cursor = Math.max(Date.now(), cursor + 1); return cursor; };

  function prunePresence() {
    const cutoff = Date.now() - 130_000;
    for (const [k, v] of presenceMap.entries()) if (!v || v.lastSeen < cutoff) presenceMap.delete(k);
  }
  function getPresenceSnap() {
    prunePresence();
    let onlineGuests = 0;
    const onlineUsers = new Set();
    for (const v of presenceMap.values()) {
      if (v.kind === 'guest') onlineGuests += 1;
      else if (v.userKey) onlineUsers.add(v.userKey);
    }
    return { onlineGuests, onlineAuthed: onlineUsers.size, onlineUsers: Array.from(onlineUsers) };
  }

  function recordAuditLog({ actor = 'system', action = 'event', target = '', summary = '', meta = {} } = {}) {
    try {
      db.prepare('INSERT INTO audit_log (actor, action, target, summary, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(String(actor || 'system'), String(action || 'event'), String(target || ''), String(summary || '').slice(0, 400), JSON.stringify(meta || {}), new Date().toISOString());
    } catch {}
  }

  function recordPlatformUser(caller) {
    if (!caller) return;
    const uk = userKeyOf(caller);
    if (!uk) return;
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const today = now.slice(0, 10);
    const existing = db.prepare('SELECT visit_count, active_days_json, last_visit_bump_at FROM platform_users WHERE user_key = ?').get(uk);
    if (!existing) {
      db.prepare(`
        INSERT INTO platform_users (user_key, login, display_name, avatar_url, auth_mode, telegram_id, username, last_seen_at, first_seen_at, visit_count, active_days_json, last_visit_bump_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(uk, caller.login || uk, caller.displayName || caller.login || uk, caller.avatar_url || '', caller.authMode || 'github', caller.id ? String(caller.id) : '', caller.username || '', now, now, JSON.stringify([today]), now);
      return;
    }
    let days = [];
    try { days = JSON.parse(existing.active_days_json || '[]'); } catch {}
    if (!Array.isArray(days)) days = [];
    if (!days.includes(today)) days.push(today);
    const cutoffDay = new Date(nowMs - 30 * 86400_000).toISOString().slice(0, 10);
    days = Array.from(new Set(days.filter((d) => String(d) >= cutoffDay))).sort().slice(-30);
    const lastBump = Date.parse(existing.last_visit_bump_at || '') || 0;
    const bumpVisit = nowMs - lastBump >= 30 * 60_000;
    const nextVisits = Number(existing.visit_count || 1) + (bumpVisit ? 1 : 0);
    db.prepare(`
      UPDATE platform_users
      SET display_name = ?, avatar_url = ?,
          telegram_id = CASE WHEN ? != '' THEN ? ELSE telegram_id END,
          username = CASE WHEN ? != '' THEN ? ELSE username END,
          last_seen_at = ?,
          visit_count = ?,
          active_days_json = ?,
          last_visit_bump_at = ?
      WHERE user_key = ?
    `).run(caller.displayName || caller.login || uk, caller.avatar_url || '', caller.id ? String(caller.id) : '', caller.id ? String(caller.id) : '', caller.username || '', caller.username || '', now, nextVisits, JSON.stringify(days), bumpVisit ? now : (existing.last_visit_bump_at || now), uk);
  }

  function getAudienceMetrics(cfgArg = null) {
    const cfg = cfgArg || getConfig();
    const snap = getPresenceSnap();
    const roles = getRoles();
    const defs = Array.isArray(roles?.roleDefinitions) ? roles.roleDefinitions : [];
    const defMap = new Map(defs.map((d) => [String(d.id).toLowerCase(), d]));
    const ownerLow = String(roles?.owner || 'DonMatteoVPN').toLowerCase();
    const memberW = Number(cfg?.governance?.memberVoteWeight ?? 1);
    const winDays = Math.max(1, Math.min(90, Number(cfg?.governance?.dynamicQuorum?.windowDays ?? 7)));

    const nowMs = Date.now();
    const day24Cut = nowMs - 86400_000;
    const day7Cut = nowMs - 7 * 86400_000;
    const day30Cut = nowMs - 30 * 86400_000;
    const winCut = nowMs - winDays * 86400_000;
    const cut7Day = new Date(day7Cut).toISOString().slice(0, 10);
    const cut30Day = new Date(day30Cut).toISOString().slice(0, 10);
    const cutWinDay = new Date(winCut).toISOString().slice(0, 10);

    try { db.prepare('DELETE FROM guest_visits WHERE last_seen_at < ?').run(new Date(day7Cut).toISOString()); } catch {}
    const guestsToday = Number(db.prepare('SELECT COUNT(*) AS c FROM guest_visits WHERE last_seen_at >= ?').get(new Date(day24Cut).toISOString())?.c || 0);
    const guests7d = Number(db.prepare('SELECT COUNT(*) AS c FROM guest_visits WHERE last_seen_at >= ?').get(new Date(day7Cut).toISOString())?.c || 0);

    const bansRows = db.prepare('SELECT ban_key FROM platform_bans WHERE active = 1').all();
    const bansSet = new Set(bansRows.map((b) => String(b.ban_key || '').toLowerCase()));
    const userRows = db.prepare('SELECT * FROM platform_users').all();
    let activeUsers24h = 0;
    let activeUsers7d = 0;
    let activeUsers30d = 0;
    let activeUsersWindow = 0;
    let activeWeightWindow = 0;
    let bannedUsers = 0;

    for (const u of userRows) {
      const uk = String(u.user_key || '').toLowerCase();
      const lg = String(u.login || '').toLowerCase();
      const isBan = bansSet.has(uk) || bansSet.has(lg) || (u.telegram_id && bansSet.has(String(u.telegram_id)));
      if (isBan) { bannedUsers += 1; continue; }
      const seenMs = Date.parse(u.last_seen_at || '') || 0;
      let days = [];
      try { days = JSON.parse(u.active_days_json || '[]'); } catch {}
      if (!Array.isArray(days)) days = [];
      if (seenMs >= day24Cut) activeUsers24h += 1;
      if (seenMs >= day7Cut || days.some((d) => String(d) >= cut7Day)) activeUsers7d += 1;
      if (seenMs >= day30Cut || days.some((d) => String(d) >= cut30Day)) activeUsers30d += 1;
      if (seenMs >= winCut || days.some((d) => String(d) >= cutWinDay)) {
        activeUsersWindow += 1;
        let rId = (uk === ownerLow || lg === ownerLow) ? 'admin' : null;
        if (!rId) {
          for (const [rk, rv] of Object.entries(roles?.assignments || {})) {
            if (rk.toLowerCase() === uk || rk.toLowerCase() === lg) { rId = String(rv).toLowerCase(); break; }
          }
        }
        const def = rId ? defMap.get(rId) : null;
        activeWeightWindow += Number(def?.voteWeight ?? memberW);
      }
    }

    const baseMetrics = {
      onlineGuests: snap.onlineGuests,
      onlineAuthed: snap.onlineAuthed,
      guestsToday: Math.max(snap.onlineGuests, guestsToday),
      guests7d: Math.max(snap.onlineGuests, guests7d),
      activeUsers24h: Math.max(snap.onlineAuthed, activeUsers24h),
      activeUsers7d: Math.max(snap.onlineAuthed, activeUsers7d),
      activeUsers30d: Math.max(snap.onlineAuthed, activeUsers30d),
      activeUsersWindow: Math.max(snap.onlineAuthed, activeUsersWindow),
      activeWeightWindow,
      totalUsers: userRows.length,
      bannedUsers,
    };
    return { ...baseMetrics, quorums: computeEffectiveQuorums(cfg, baseMetrics) };
  }

  function getActiveBan(caller) {
    if (!caller) return null;
    const cands = [userKeyOf(caller), String(caller.login || '').toLowerCase(), caller.id ? String(caller.id) : '', caller.id ? `tg:${caller.id}` : ''].filter(Boolean);
    for (const c of cands) {
      const row = db.prepare('SELECT * FROM platform_bans WHERE lower(ban_key) = ? AND active = 1').get(c);
      if (row) return row;
    }
    return null;
  }

  function getReactionsMap(targetType, targetId, viewerKey) {
    const rows = db.prepare('SELECT emoji, user_key FROM forum_reactions WHERE target_type = ? AND target_id = ?').all(targetType, String(targetId));
    const grouped = {};
    for (const r of rows) {
      if (!grouped[r.emoji]) grouped[r.emoji] = { count: 0, mine: false };
      grouped[r.emoji].count += 1;
      if (viewerKey && r.user_key === viewerKey) grouped[r.emoji].mine = true;
    }
    return grouped;
  }

  function getPollForTopic(topicId, viewerKey) {
    const row = db.prepare('SELECT * FROM forum_polls WHERE topic_id = ?').get(Number(topicId));
    if (!row) return null;
    const options = JSON.parse(row.options_json || '[]');
    const votesRows = db.prepare('SELECT user_key, option_ids_json FROM forum_poll_votes WHERE topic_id = ?').all(Number(topicId));
    const counts = new Array(options.length).fill(0);
    let totalVoters = 0; let totalVotes = 0; let myVotes = [];
    for (const vr of votesRows) {
      const arr = JSON.parse(vr.option_ids_json || '[]');
      if (!arr.length) continue;
      totalVoters += 1;
      if (viewerKey && vr.user_key === viewerKey) myVotes = arr;
      for (const idx of arr) {
        if (idx >= 0 && idx < counts.length) { counts[idx] += 1; totalVotes += 1; }
      }
    }
    return {
      question: row.question,
      multiple: Boolean(row.multiple),
      expiresAt: row.expires_at || null,
      expired: Boolean(row.expires_at && Date.parse(row.expires_at) <= Date.now()),
      totalVoters,
      totalVotes,
      myVotes,
      options: options.map((o, idx) => ({ id: idx, label: o.label, count: counts[idx] || 0, pct: totalVoters ? Math.round(((counts[idx] || 0) / totalVoters) * 100) : 0 })),
    };
  }

  function formatTopicSummary(r, viewerKey) {
    const replyCount = db.prepare('SELECT COUNT(*) AS c FROM forum_posts WHERE topic_id = ? AND deleted = 0').get(r.id)?.c || 0;
    const lastPost = db.prepare('SELECT author_display, author, created_at FROM forum_posts WHERE topic_id = ? AND deleted = 0 ORDER BY id DESC LIMIT 1').get(r.id);
    const reactCount = db.prepare('SELECT COUNT(*) AS c FROM forum_reactions WHERE target_type = ? AND target_id = ?').get('topic', String(r.id))?.c || 0;
    const hasPoll = Boolean(db.prepare('SELECT 1 FROM forum_polls WHERE topic_id = ?').get(r.id));
    const bookmarked = viewerKey ? Boolean(db.prepare('SELECT 1 FROM forum_bookmarks WHERE topic_id = ? AND user_key = ?').get(r.id, viewerKey)) : false;
    const watching = viewerKey ? Boolean(db.prepare('SELECT 1 FROM forum_watches WHERE topic_id = ? AND user_key = ?').get(r.id, viewerKey)) : false;
    return {
      id: r.id,
      categoryId: r.category_id,
      encrypted: Boolean(r.encrypted),
      title: r.title,
      excerpt: String(r.body || '').replace(/```[\s\S]*?```/g, '[код]').replace(/[#*_`>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 180),
      tags: JSON.parse(r.tags_json || '[]'),
      author: r.author,
      authorDisplay: r.author_display || r.author,
      authorAvatar: r.author_avatar || '',
      authorRoleId: r.author_role_id || null,
      pinned: Boolean(r.pinned),
      locked: Boolean(r.locked),
      solvedPostId: r.solved_post_id || null,
      hasPoll,
      replyCount,
      viewCount: r.view_count || 0,
      reactionCount: reactCount,
      bookmarked,
      watching,
      lastPostAt: lastPost?.created_at || r.updated_at || r.created_at,
      lastPostAuthor: lastPost?.author_display || lastPost?.author || r.author_display || r.author,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  function formatTopicFull(r, viewerKey, canMod) {
    const postsRows = db.prepare(
      canMod ? 'SELECT * FROM forum_posts WHERE topic_id = ? ORDER BY id ASC' : 'SELECT * FROM forum_posts WHERE topic_id = ? AND deleted = 0 ORDER BY id ASC'
    ).all(r.id);
    const posts = postsRows.map((p) => ({
      id: p.id,
      number: p.post_number,
      author: p.author,
      authorDisplay: p.author_display || p.author,
      authorAvatar: p.author_avatar || '',
      authorRoleId: p.author_role_id || null,
      body: p.deleted ? '[Сообщение удалено модератором]' : p.body,
      deleted: Boolean(p.deleted),
      attachments: p.deleted ? [] : JSON.parse(p.attachments_json || '[]'),
      replyToPostId: p.reply_to_post_id || null,
      replyToAuthor: p.reply_to_author || '',
      replyToSnippet: p.reply_to_snippet || '',
      reactions: getReactionsMap('post', p.id, viewerKey),
      isSolution: Number(r.solved_post_id) === Number(p.id),
      editedAt: p.edited_at || null,
      createdAt: p.created_at,
    }));
    return {
      ...formatTopicSummary(r, viewerKey),
      body: r.body,
      attachments: JSON.parse(r.attachments_json || '[]'),
      reactions: getReactionsMap('topic', r.id, viewerKey),
      poll: getPollForTopic(r.id, viewerKey),
      posts,
      editedAt: r.edited_at || null,
    };
  }

  function emitInboxEvent(ev) {
    const key = ev.key || `ev_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const at = ev.at || new Date().toISOString();
    db.prepare(`
      INSERT OR IGNORE INTO inbox_events (ev_key, kind, target_key, target_role, badge, title, body, route, at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(key, ev.kind || 'info', ev.targetKey || null, ev.targetRole || null, ev.badge || '', ev.title || '', ev.body || '', ev.route || '', at);
    bump();
    broadcastSse({ type: 'inbox_event', event: { key, ...ev, at } });
  }

  function getInboxState(userKey) {
    const row = db.prepare('SELECT * FROM inbox_state WHERE user_key = ?').get(userKey);
    if (!row) return { readKeys: [], dismissedKeys: [], version: 1 };
    return { readKeys: JSON.parse(row.read_keys_json || '[]'), dismissedKeys: JSON.parse(row.dismissed_keys_json || '[]'), version: row.version || 1 };
  }

  function saveInboxState(userKey, st) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO inbox_state (user_key, read_keys_json, dismissed_keys_json, version, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_key) DO UPDATE SET
        read_keys_json = excluded.read_keys_json,
        dismissed_keys_json = excluded.dismissed_keys_json,
        version = excluded.version,
        updated_at = excluded.updated_at
    `).run(userKey, JSON.stringify(st.readKeys.slice(-500)), JSON.stringify(st.dismissedKeys.slice(-500)), st.version, now);
    bump();
    broadcastSse({ type: 'inbox_read_sync', userKey, version: st.version, readKeys: st.readKeys.slice(-500) });
  }

  async function handle(req, res, url, json) {
    const p = url.pathname;
    const isMine =
      p.startsWith('/api/forum/') ||
      p.startsWith('/api/live/') ||
      p.startsWith('/api/notifications/inbox') ||
      p.startsWith('/api/private-requests') ||
      p === '/api/presence' ||
      p === '/api/audience/summary' ||
      p === '/api/admin/users' ||
      p === '/api/admin/users/ban' ||
      p === '/api/admin/audit-log';
    if (!isMine) return false;

    const caller = await resolveCallerAuth(req).catch(() => null);
    if (caller) recordPlatformUser(caller);
    const perms = caller ? resolveUserPermissions(caller) : {};
    const userKey = userKeyOf(caller);
    const fc = normalizeForumConfig(getConfig());

    const requireAuth = () => {
      if (!caller) { json(401, { ok: false, error: 'Требуется авторизация' }); return false; }
      const ban = getActiveBan(caller);
      if (ban) { json(403, { ok: false, error: `Ваш аккаунт заблокирован: ${ban.reason || 'доступ ограничен'}` }); return false; }
      return true;
    };

    // ---- PRESENCE & AUDIENCE SUMMARY ----
    if (p === '/api/presence' && req.method === 'POST') {
      const body = await readJsonBody(req, 8 * 1024).catch(() => ({}));
      const sid = String(body?.sid || body?.sessionId || `anon_${req.socket?.remoteAddress || '0'}`).slice(0, 80);
      if (caller && userKey) {
        presenceMap.set(`u:${userKey}`, { kind: 'user', userKey, lastSeen: Date.now() });
      } else {
        presenceMap.set(`g:${sid}`, { kind: 'guest', lastSeen: Date.now() });
        const nowIsoG = new Date().toISOString();
        try {
          db.prepare(`
            INSERT INTO guest_visits (sid, first_seen_at, last_seen_at) VALUES (?, ?, ?)
            ON CONFLICT(sid) DO UPDATE SET last_seen_at = excluded.last_seen_at
          `).run(sid, nowIsoG, nowIsoG);
        } catch {}
      }
      const aud = getAudienceMetrics();
      const ban = getActiveBan(caller);
      json(200, { ok: true, onlineGuests: aud.onlineGuests, onlineAuthed: aud.onlineAuthed, audience: aud, banned: Boolean(ban), banReason: ban?.reason || '' });
      return true;
    }

    if (p === '/api/audience/summary' && req.method === 'GET') {
      const aud = getAudienceMetrics();
      json(200, { ok: true, ...aud });
      return true;
    }

    // ---- ADMIN USERS, ANALYTICS & BANS ----
    if (p === '/api/admin/users' && req.method === 'GET') {
      if (!requireAuth()) return true;
      if (!perms.canManageUsers && !perms.canBanUsers && !perms.canManageRoles) { json(403, { ok: false, error: 'Недостаточно прав' }); return true; }
      const snap = getPresenceSnap();
      const onlineSet = new Set(snap.onlineUsers);
      const aud = getAudienceMetrics();
      const roles = getRoles();
      const defs = Array.isArray(roles?.roleDefinitions) ? roles.roleDefinitions : [];
      const defMap = new Map(defs.map((d) => [String(d.id).toLowerCase(), d]));
      const ownerLow = String(roles?.owner || 'DonMatteoVPN').toLowerCase();
      const memberW = Number(getConfig()?.governance?.memberVoteWeight ?? 1);
      const cut7Day = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10);
      const cut30Day = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);

      const bansMap = new Map(db.prepare('SELECT * FROM platform_bans WHERE active = 1').all().map((b) => [b.ban_key.toLowerCase(), b]));
      const rows = db.prepare('SELECT * FROM platform_users ORDER BY last_seen_at DESC').all();
      const users = rows.map((u) => {
        const uk = u.user_key.toLowerCase();
        const lg = u.login.toLowerCase();
        const ban = bansMap.get(uk) || bansMap.get(lg) || (u.telegram_id ? bansMap.get(String(u.telegram_id)) : null) || null;
        let days = [];
        try { days = JSON.parse(u.active_days_json || '[]'); } catch {}
        if (!Array.isArray(days)) days = [];
        const activeDays7d = days.filter((d) => String(d) >= cut7Day).length;
        const activeDays30d = days.filter((d) => String(d) >= cut30Day).length;
        let roleId = (uk === ownerLow || lg === ownerLow) ? 'admin' : null;
        if (!roleId) {
          for (const [rk, rv] of Object.entries(roles?.assignments || {})) {
            if (rk.toLowerCase() === uk || rk.toLowerCase() === lg) { roleId = String(rv).toLowerCase(); break; }
          }
        }
        const roleDef = roleId ? defMap.get(roleId) : null;
        const regType = u.auth_mode === 'telegram' ? (u.login && !u.login.startsWith('tg:') ? 'both' : 'telegram') : (u.telegram_id ? 'both' : 'github');
        return {
          key: u.user_key, login: u.login, githubLogin: !u.login.startsWith('tg:') ? u.login : '',
          displayName: u.display_name || u.login, avatarUrl: u.avatar_url,
          authMode: u.auth_mode, regType, telegramId: u.telegram_id, username: u.username,
          isOwner: uk === ownerLow || lg === ownerLow,
          roleId: roleDef?.id || roleId || null,
          roleName: roleDef?.name || (roleId === 'admin' ? 'Главный управляющий' : null),
          roleIcon: roleDef?.icon || (roleId === 'admin' ? '👑' : ''),
          voteWeight: Number(roleDef?.voteWeight ?? memberW),
          isOnline: onlineSet.has(uk), online: onlineSet.has(uk),
          visitCount: Number(u.visit_count || 1),
          activeDays7d, activeDays30d,
          frequency: classifyFrequency(activeDays7d, activeDays30d),
          lastSeenAt: u.last_seen_at, firstSeenAt: u.first_seen_at,
          banned: Boolean(ban), banReason: ban?.reason || '',
        };
      });
      json(200, { ok: true, onlineGuests: aud.onlineGuests, onlineAuthed: aud.onlineAuthed, audience: aud, users });
      return true;
    }

    if (p === '/api/admin/audit-log' && req.method === 'GET') {
      if (!requireAuth()) return true;
      if (!perms.canManageRoles && !perms.canManageUsers && !perms.canManageSettings) {
        json(403, { ok: false, error: 'Недостаточно прав для просмотра журнала' }); return true;
      }
      const actionFilter = String(url.searchParams.get('action') || '').trim().toLowerCase();
      const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
      let items = db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 200').all().map((r) => ({
        id: r.id, actor: r.actor, action: r.action, target: r.target, summary: r.summary,
        meta: (() => { try { return JSON.parse(r.meta_json || '{}'); } catch { return {}; } })(),
        createdAt: r.created_at,
      }));
      if (actionFilter && actionFilter !== 'all') items = items.filter((x) => x.action.toLowerCase() === actionFilter);
      if (q) items = items.filter((x) => `${x.actor} ${x.action} ${x.target} ${x.summary}`.toLowerCase().includes(q));
      json(200, { ok: true, items });
      return true;
    }

    if (p === '/api/admin/users/ban' && req.method === 'POST') {
      if (!requireAuth()) return true;
      if (!perms.canBanUsers && !perms.canManageRoles) { json(403, { ok: false, error: 'Нет прав на блокировку пользователей' }); return true; }
      const body = await readJsonBody(req, 16 * 1024);
      const key = String(body?.key || body?.login || body?.telegramId || '').replace(/^@+/, '').trim().toLowerCase();
      if (!key) { json(400, { ok: false, error: 'Не указан пользователь' }); return true; }
      const action = body?.action === 'unban' ? 'unban' : 'ban';
      const now = new Date().toISOString();
      if (action === 'unban') {
        db.prepare('UPDATE platform_bans SET active = 0, updated_at = ? WHERE lower(ban_key) = ?').run(now, key);
      } else {
        db.prepare(`
          INSERT INTO platform_bans (ban_key, reason, actor, active, telegram_id, created_at, updated_at)
          VALUES (?, ?, ?, 1, ?, ?, ?)
          ON CONFLICT(ban_key) DO UPDATE SET reason = excluded.reason, actor = excluded.actor, active = 1, updated_at = excluded.updated_at
        `).run(key, String(body?.reason || 'Ограничение доступа администратором').slice(0, 300), userKey, String(body?.telegramId || '').replace(/\D/g, ''), now, now);
      }
      recordAuditLog({ actor: userKey, action: action === 'unban' ? 'user_unban' : 'user_ban', target: key, summary: action === 'unban' ? `Разблокирован пользователь ${key}` : `Заблокирован пользователь ${key}${body?.reason ? `: ${body.reason}` : ''}` });
      broadcastSse({ type: 'users_updated', key, action });
      json(200, { ok: true, action, key });
      return true;
    }

    // ---- PRIVATE REQUESTS (parity with Vercel) ----
    if (p === '/api/private-requests' || p === '/api/private-requests/') {
      if (!requireAuth()) return true;
      if (req.method === 'GET') {
        const kind = String(url.searchParams.get('kind') || 'all').toLowerCase();
        const mine = url.searchParams.get('mine') === '1';
        const stateF = String(url.searchParams.get('state') || 'all').toLowerCase();
        const rows = db.prepare('SELECT * FROM private_requests WHERE deleted = 0 ORDER BY updated_at DESC').all();
        const out = [];
        for (const r of rows) {
          if (kind !== 'all' && r.kind !== kind) continue;
          if (stateF === 'open' && r.state !== 'open') continue;
          if (stateF === 'closed' && r.state !== 'closed') continue;
          const isMine = r.applicant.toLowerCase() === userKey || (caller.id && r.applicant_tg_id === String(caller.id));
          const canApp = r.kind === 'role-request' ? Boolean(perms.canApproveRoleRequests || perms.canManageRoles) : Boolean(perms.canApproveSourceRequests || perms.canManageRoles);
          if (mine ? isMine : (isMine || canApp)) {
            out.push({
              number: r.number, kind: r.kind, state: r.state, title: r.title,
              payload: JSON.parse(r.payload_json || '{}'),
              chat: JSON.parse(r.chat_json || '[]'),
              created_at: r.created_at, updated_at: r.updated_at, closed_at: r.closed_at, closed_by: r.closed_by,
              labels: [{ name: r.kind }, ...(r.review_stage ? [{ name: `status:${r.review_stage}` }] : []), ...(r.archived ? [{ name: 'status:archived' }] : [])],
              user: { login: r.applicant },
            });
          }
        }
        json(200, { ok: true, requests: out });
        return true;
      }
      if (req.method === 'POST') {
        const body = await readJsonBody(req, 128 * 1024);
        const kind = String(body?.kind || '').toLowerCase();
        if (kind !== 'role-request' && kind !== 'source-request') { json(400, { ok: false, error: 'Некорректный тип заявки' }); return true; }
        const payload = body?.payload && typeof body.payload === 'object' ? body.payload : {};
        const title = String(body?.title || `[${kind}] от @${userKey}`).slice(0, 180);
        const now = new Date().toISOString();
        const info = db.prepare(`
          INSERT INTO private_requests (kind, state, applicant, applicant_tg_id, title, payload_json, chat_json, created_at, updated_at)
          VALUES (?, 'open', ?, ?, ?, ?, '[]', ?, ?)
        `).run(kind, userKey, caller.id ? String(caller.id) : '', title, JSON.stringify({ ...payload, applicant: userKey }), now, now);
        const num = Number(info.lastInsertRowid);
        emitInboxEvent({
          key: `priv_req:${num}`, kind: 'incomingRequest', targetRole: 'moderator',
          badge: kind === 'role-request' ? 'Заявка на роль' : 'Заявка на базу',
          title, body: String(payload.desc || payload.reason || '').slice(0, 140), route: '/roles',
        });
        broadcastSse({ type: 'requests_updated', kind, number: num });
        json(200, { ok: true, mode: 'created', number: num, request: { number: num, kind, state: 'open', title, payload } });
        return true;
      }
    }

    if (p === '/api/private-requests/chat' && req.method === 'POST') {
      if (!requireAuth()) return true;
      const body = await readJsonBody(req, 64 * 1024);
      const num = Number(body?.number || body?.issueNumber || 0);
      const row = db.prepare('SELECT * FROM private_requests WHERE number = ? AND deleted = 0').get(num);
      if (!row) { json(404, { ok: false, error: 'Заявка не найдена' }); return true; }
      const chat = JSON.parse(row.chat_json || '[]');
      const msg = { id: `pm_${Date.now()}`, actor: userKey, role: body?.role || 'applicant', action: body?.action || 'message', message: String(body?.message || '').slice(0, 4000), at: new Date().toISOString() };
      chat.push(msg);
      db.prepare('UPDATE private_requests SET chat_json = ?, updated_at = ? WHERE number = ?').run(JSON.stringify(chat), msg.at, num);
      broadcastSse({ type: 'requests_updated', number: num });
      json(200, { ok: true, message: msg, chat });
      return true;
    }

    if (p === '/api/private-requests/manage' && req.method === 'POST') {
      if (!requireAuth()) return true;
      const body = await readJsonBody(req, 64 * 1024);
      const num = Number(body?.number || body?.issueNumber || 0);
      const row = db.prepare('SELECT * FROM private_requests WHERE number = ? AND deleted = 0').get(num);
      if (!row) { json(404, { ok: false, error: 'Заявка не найдена' }); return true; }
      const nextState = body?.state === 'closed' ? 'closed' : 'open';
      const now = new Date().toISOString();
      db.prepare('UPDATE private_requests SET state = ?, review_stage = ?, closed_at = ?, closed_by = ?, updated_at = ? WHERE number = ?')
        .run(nextState, String(body?.stage || row.review_stage || ''), nextState === 'closed' ? now : null, nextState === 'closed' ? userKey : null, now, num);
      broadcastSse({ type: 'requests_updated', number: num });
      json(200, { ok: true, state: nextState });
      return true;
    }

    // ---- LIVE TYPING & PULSE ----
    if (p === '/api/live/typing' && req.method === 'POST') {
      if (!requireAuth()) return true;
      const body = await readJsonBody(req, 8 * 1024);
      const scopeType = body?.scopeType === 'case' ? 'case' : 'topic';
      const scopeId = String(body?.scopeId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
      const sk = `${scopeType}:${scopeId}`;
      if (!typingMap.has(sk)) typingMap.set(sk, new Map());
      typingMap.get(sk).set(userKey, { login: caller.login, displayName: caller.displayName || caller.login, exp: Date.now() + fc.typingTtlMs });
      broadcastSse({ type: 'typing', scopeType, scopeId, user: { login: caller.login, displayName: caller.displayName || caller.login } });
      json(200, { ok: true, cursor: bump() });
      return true;
    }

    if (p === '/api/live/pulse' && req.method === 'GET') {
      const topicId = Number(url.searchParams.get('topicId') || 0);
      const caseId = String(url.searchParams.get('caseId') || '').replace(/\D/g, '');
      const now = Date.now();
      const typingUsers = [];
      const readTyping = (sk) => {
        const tm = typingMap.get(sk);
        if (!tm) return;
        for (const [k, v] of tm.entries()) {
          if (v.exp <= now) tm.delete(k);
          else if (k !== userKey) typingUsers.push({ login: v.login, displayName: v.displayName });
        }
      };
      if (topicId) readTyping(`topic:${topicId}`);
      if (caseId) readTyping(`case:${caseId}`);
      const snap = getPresenceSnap();
      let inboxUnreadCount = 0;
      let readSyncVersion = 1;
      if (caller && userKey) {
        const st = getInboxState(userKey);
        const readSet = new Set(st.readKeys);
        const disSet = new Set(st.dismissedKeys);
        readSyncVersion = st.version;
        const rows = (perms.canModerateForum || perms.canManageRoles)
          ? db.prepare('SELECT ev_key FROM inbox_events WHERE target_key = ? OR target_role = ?').all(userKey, 'moderator')
          : db.prepare('SELECT ev_key FROM inbox_events WHERE target_key = ?').all(userKey);
        inboxUnreadCount = rows.filter((r) => !disSet.has(r.ev_key) && !readSet.has(r.ev_key)).length;
      }
      const maxUpd = db.prepare('SELECT MAX(updated_at) AS u FROM forum_topics WHERE deleted = 0').get()?.u || null;
      json(200, { ok: true, cursor: Math.max(cursor, now), forumUpdatedAt: maxUpd, typingUsers, onlineCount: snap.onlineAuthed + snap.onlineGuests, onlineUsers: snap.onlineUsers.slice(0, 30), inboxUnreadCount, readSyncVersion });
      return true;
    }

    // ---- UNIFIED INBOX ----
    if (p === '/api/notifications/inbox' && req.method === 'GET') {
      if (!requireAuth()) return true;
      const st = getInboxState(userKey);
      const readSet = new Set(st.readKeys);
      const disSet = new Set(st.dismissedKeys);
      const rows = (perms.canModerateForum || perms.canManageRoles)
        ? db.prepare('SELECT * FROM inbox_events WHERE target_key = ? OR target_role = ? ORDER BY at DESC LIMIT 120').all(userKey, 'moderator')
        : db.prepare('SELECT * FROM inbox_events WHERE target_key = ? ORDER BY at DESC LIMIT 120').all(userKey);
      const items = rows.filter((r) => !disSet.has(r.ev_key)).map((r) => ({
        key: r.ev_key, kind: r.kind, badge: r.badge, title: r.title, body: r.body, route: r.route, at: r.at, read: readSet.has(r.ev_key),
      }));
      json(200, { ok: true, items, unreadCount: items.filter((x) => !x.read).length, readSyncVersion: st.version });
      return true;
    }

    if (p === '/api/notifications/inbox/read' && req.method === 'POST') {
      if (!requireAuth()) return true;
      const body = await readJsonBody(req, 64 * 1024);
      const st = getInboxState(userKey);
      const readSet = new Set(st.readKeys);
      if (body?.markAll) {
        const rows = (perms.canModerateForum || perms.canManageRoles)
          ? db.prepare('SELECT ev_key FROM inbox_events WHERE target_key = ? OR target_role = ?').all(userKey, 'moderator')
          : db.prepare('SELECT ev_key FROM inbox_events WHERE target_key = ?').all(userKey);
        for (const r of rows) readSet.add(r.ev_key);
      } else {
        for (const k of (Array.isArray(body?.keys) ? body.keys : [])) if (k) readSet.add(String(k));
      }
      st.readKeys = Array.from(readSet);
      st.version += 1;
      saveInboxState(userKey, st);
      json(200, { ok: true, readSyncVersion: st.version, readKeys: st.readKeys });
      return true;
    }

    if (p === '/api/notifications/inbox/dismiss' && req.method === 'POST') {
      if (!requireAuth()) return true;
      const body = await readJsonBody(req, 64 * 1024);
      const st = getInboxState(userKey);
      const readSet = new Set(st.readKeys);
      const disSet = new Set(st.dismissedKeys);
      if (body?.clearRead) { for (const k of readSet) disSet.add(k); }
      else { for (const k of (Array.isArray(body?.keys) ? body.keys : [])) if (k) disSet.add(String(k)); }
      st.dismissedKeys = Array.from(disSet);
      st.version += 1;
      saveInboxState(userKey, st);
      json(200, { ok: true, readSyncVersion: st.version, dismissedKeys: st.dismissedKeys });
      return true;
    }

    // ---- FORUM CATEGORIES ----
    if (p === '/api/forum/categories' && req.method === 'GET') {
      const countsRows = db.prepare('SELECT category_id, COUNT(*) AS c FROM forum_topics WHERE deleted = 0 GROUP BY category_id').all();
      const counts = new Map(countsRows.map((x) => [x.category_id, x.c]));
      const visible = fc.categories.filter((c) => canReadCategory(c, caller, perms)).map((c) => {
        const last = db.prepare('SELECT id, title, updated_at, author_display, author FROM forum_topics WHERE category_id = ? AND deleted = 0 ORDER BY updated_at DESC LIMIT 1').get(c.id);
        return {
          ...c,
          canPost: canPostCategory(c, caller, perms),
          topicCount: counts.get(c.id) || 0,
          lastTopic: last ? { id: last.id, title: last.title, lastPostAt: last.updated_at, lastPostAuthor: last.author_display || last.author } : null,
        };
      });
      json(200, { ok: true, enabled: fc.enabled, categories: visible, limits: fc.limits, reactions: fc.reactions, livePulseIntervalMs: fc.livePulseIntervalMs });
      return true;
    }

    // ---- FORUM TOPICS ----
    if (p === '/api/forum/topics' && req.method === 'GET') {
      const catMap = new Map(fc.categories.map((c) => [c.id, c]));
      const rows = db.prepare('SELECT * FROM forum_topics WHERE deleted = 0 ORDER BY pinned DESC, updated_at DESC').all();
      const category = String(url.searchParams.get('category') || '').trim();
      const tag = String(url.searchParams.get('tag') || '').trim().toLowerCase();
      const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
      const sort = String(url.searchParams.get('sort') || 'active').toLowerCase();
      const author = String(url.searchParams.get('author') || '').trim().toLowerCase();
      const bookmarked = url.searchParams.get('bookmarked') === '1';
      const solved = url.searchParams.get('solved') === '1';
      const page = Math.max(1, Number(url.searchParams.get('page') || 1));
      const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || 20)));

      let items = rows.filter((r) => {
        const cat = catMap.get(r.category_id);
        return cat ? canReadCategory(cat, caller, perms) : true;
      }).map((r) => formatTopicSummary(r, userKey));

      if (category && category !== 'all') items = items.filter((t) => t.categoryId === category);
      if (tag) items = items.filter((t) => t.tags.includes(tag));
      if (author) items = items.filter((t) => t.author.toLowerCase() === author);
      if (bookmarked) items = items.filter((t) => t.bookmarked);
      if (solved) items = items.filter((t) => Boolean(t.solvedPostId));
      if (q) items = items.filter((t) => `${t.title} ${t.excerpt} ${t.tags.join(' ')} ${t.author}`.toLowerCase().includes(q));

      items.sort((a, b) => {
        if (b.pinned !== a.pinned) return b.pinned ? 1 : -1;
        if (sort === 'new') return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
        if (sort === 'popular') return (b.reactionCount * 3 + b.replyCount * 2 + b.viewCount * 0.1) - (a.reactionCount * 3 + a.replyCount * 2 + a.viewCount * 0.1);
        if (sort === 'unanswered') return (a.replyCount === 0 ? -1 : 1) - (b.replyCount === 0 ? -1 : 1);
        return (Date.parse(b.lastPostAt) || 0) - (Date.parse(a.lastPostAt) || 0);
      });

      const total = items.length;
      const start = (page - 1) * limit;
      json(200, { ok: true, total, page, limit, topics: items.slice(start, start + limit) });
      return true;
    }

    if (p === '/api/forum/topics' && req.method === 'POST') {
      if (!requireAuth()) return true;
      const body = await readJsonBody(req, 512 * 1024);
      const cat = fc.categories.find((c) => c.id === String(body?.categoryId || ''));
      if (!cat) { json(400, { ok: false, error: 'Категория не найдена' }); return true; }
      if (!canPostCategory(cat, caller, perms)) { json(403, { ok: false, error: 'Недостаточно прав для создания тем в этом разделе' }); return true; }

      const cdMs = (Number(fc.limits.postCooldownSeconds) || 0) * 1000;
      const lastCd = cooldownMap.get(userKey) || 0;
      if (cdMs > 0 && Date.now() - lastCd < cdMs && !perms.canManageRoles) {
        json(429, { ok: false, error: `Подождите ${Math.ceil((cdMs - (Date.now() - lastCd)) / 1000)} сек.` }); return true;
      }
      const maxPerHr = Math.max(0, Number(fc.limits.maxPostsPerHour ?? 20));
      if (maxPerHr > 0 && !perms.canManageRoles) {
        const hourAgo = new Date(Date.now() - 3600_000).toISOString();
        const cntT = db.prepare('SELECT COUNT(*) AS c FROM forum_topics WHERE author = ? AND created_at >= ?').get(userKey, hourAgo)?.c || 0;
        const cntP = db.prepare('SELECT COUNT(*) AS c FROM forum_posts WHERE author = ? AND created_at >= ?').get(userKey, hourAgo)?.c || 0;
        if (cntT + cntP >= maxPerHr) {
          json(429, { ok: false, error: `Превышен почасовой лимит (${maxPerHr}/ч). Попробуйте позже.` }); return true;
        }
      }

      const title = String(body?.title || '').trim().slice(0, fc.limits.maxTitleLength);
      const textBody = String(body?.body || '').trim().slice(0, fc.limits.maxBodyLength);
      if (title.length < 3 || textBody.length < 3) { json(400, { ok: false, error: 'Заголовок и текст обязательны (мин. 3 символа).' }); return true; }
      const tags = sanitizeTags(body?.tags, fc.limits.maxTagsPerTopic);
      const attachments = sanitizeAttachments(body?.attachments, fc.limits.maxAttachmentsPerPost);
      const now = new Date().toISOString();

      const info = db.prepare(`
        INSERT INTO forum_topics (category_id, encrypted, title, body, tags_json, attachments_json, author, author_display, author_avatar, author_role_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(cat.id, cat.encrypted ? 1 : 0, title, textBody, JSON.stringify(tags), JSON.stringify(attachments), userKey, caller.displayName || caller.login, caller.avatar_url || '', perms.roleId || null, now, now);
      const topicId = Number(info.lastInsertRowid);
      db.prepare('INSERT OR IGNORE INTO forum_watches (topic_id, user_key, created_at) VALUES (?, ?, ?)').run(topicId, userKey, now);

      if (cat.allowPolls && body?.poll?.question && Array.isArray(body.poll.options)) {
        const opts = body.poll.options.map((o) => String(typeof o === 'string' ? o : o?.label || '').trim().slice(0, 120)).filter(Boolean).slice(0, fc.limits.maxPollOptions);
        if (opts.length >= 2) {
          const durH = Math.max(0, Math.min(720, Number(body.poll.durationHours || 0)));
          db.prepare('INSERT INTO forum_polls (topic_id, question, options_json, multiple, expires_at) VALUES (?, ?, ?, ?, ?)')
            .run(topicId, String(body.poll.question).trim().slice(0, 220), JSON.stringify(opts.map((label, id) => ({ id, label }))), body.poll.multiple ? 1 : 0, durH > 0 ? new Date(Date.now() + durH * 3600_000).toISOString() : null);
        }
      }

      cooldownMap.set(userKey, Date.now());
      for (const m of extractMentions(textBody).filter((x) => x !== userKey)) {
        emitInboxEvent({ key: `forum_mention:${topicId}:t:${m}`, kind: 'forumMention', targetKey: m, badge: 'Упоминание', title: `@${caller.displayName || caller.login} упомянул вас в «${title.slice(0, 70)}»`, body: textBody.slice(0, 140), route: `/forum/topic/${topicId}` });
      }
      const row = db.prepare('SELECT * FROM forum_topics WHERE id = ?').get(topicId);
      const full = formatTopicFull(row, userKey, Boolean(perms.canModerateForum || perms.canManageRoles));
      broadcastSse({ type: 'forum_topic_created', topic: formatTopicSummary(row, '') });
      json(200, { ok: true, topic: full });
      return true;
    }

    const mTopicPosts = p.match(/^\/api\/forum\/topics\/(\d+)\/posts$/);
    if (mTopicPosts && req.method === 'POST') {
      if (!requireAuth()) return true;
      const topicId = Number(mTopicPosts[1]);
      const tRow = db.prepare('SELECT * FROM forum_topics WHERE id = ? AND deleted = 0').get(topicId);
      if (!tRow) { json(404, { ok: false, error: 'Тема не найдена' }); return true; }
      const cat = fc.categories.find((c) => c.id === tRow.category_id);
      if (!cat || !canReadCategory(cat, caller, perms)) { json(403, { ok: false, error: 'Нет доступа' }); return true; }
      if (tRow.locked && !perms.canModerateForum && !perms.canManageRoles) { json(403, { ok: false, error: 'Тема закрыта' }); return true; }
      const cdMsP = (Number(fc.limits.postCooldownSeconds) || 0) * 1000;
      const lastCdP = cooldownMap.get(userKey) || 0;
      if (cdMsP > 0 && Date.now() - lastCdP < cdMsP && !perms.canManageRoles) {
        json(429, { ok: false, error: `Подождите ${Math.ceil((cdMsP - (Date.now() - lastCdP)) / 1000)} сек.` }); return true;
      }
      const maxPerHrP = Math.max(0, Number(fc.limits.maxPostsPerHour ?? 20));
      if (maxPerHrP > 0 && !perms.canManageRoles) {
        const hourAgo = new Date(Date.now() - 3600_000).toISOString();
        const cntT = db.prepare('SELECT COUNT(*) AS c FROM forum_topics WHERE author = ? AND created_at >= ?').get(userKey, hourAgo)?.c || 0;
        const cntP = db.prepare('SELECT COUNT(*) AS c FROM forum_posts WHERE author = ? AND created_at >= ?').get(userKey, hourAgo)?.c || 0;
        if (cntT + cntP >= maxPerHrP) {
          json(429, { ok: false, error: `Превышен почасовой лимит (${maxPerHrP}/ч). Попробуйте позже.` }); return true;
        }
      }
      const body = await readJsonBody(req, 256 * 1024);
      const textBody = String(body?.body || '').trim().slice(0, fc.limits.maxBodyLength);
      if (!textBody) { json(400, { ok: false, error: 'Пустой ответ' }); return true; }
      const replyTo = body?.replyToPostId ? db.prepare('SELECT * FROM forum_posts WHERE id = ? AND topic_id = ?').get(Number(body.replyToPostId), topicId) : null;
      const nextNum = (db.prepare('SELECT COUNT(*) AS c FROM forum_posts WHERE topic_id = ?').get(topicId)?.c || 0) + 1;
      const now = new Date().toISOString();
      const attachments = sanitizeAttachments(body?.attachments, fc.limits.maxAttachmentsPerPost);
      const info = db.prepare(`
        INSERT INTO forum_posts (topic_id, post_number, author, author_display, author_avatar, author_role_id, body, attachments_json, reply_to_post_id, reply_to_author, reply_to_snippet, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(topicId, nextNum, userKey, caller.displayName || caller.login, caller.avatar_url || '', perms.roleId || null, textBody, JSON.stringify(attachments), replyTo?.id || null, replyTo ? (replyTo.author_display || replyTo.author) : '', replyTo ? sanitizeQuote(replyTo.body) : '', now);
      const pid = Number(info.lastInsertRowid);
      db.prepare('UPDATE forum_topics SET updated_at = ? WHERE id = ?').run(now, topicId);

      const postObj = {
        id: pid, number: nextNum, author: userKey, authorDisplay: caller.displayName || caller.login,
        authorAvatar: caller.avatar_url || '', authorRoleId: perms.roleId || null, body: textBody, deleted: false,
        attachments, replyToPostId: replyTo?.id || null, replyToAuthor: replyTo ? (replyTo.author_display || replyTo.author) : '',
        replyToSnippet: replyTo ? sanitizeQuote(replyTo.body) : '', reactions: {}, isSolution: false, editedAt: null, createdAt: now,
      };
      const notifySet = new Set();
      if (tRow.author !== userKey) notifySet.add(tRow.author);
      for (const w of db.prepare('SELECT user_key FROM forum_watches WHERE topic_id = ?').all(topicId)) {
        if (w.user_key !== userKey) notifySet.add(w.user_key);
      }
      if (replyTo?.author && replyTo.author !== userKey) notifySet.add(replyTo.author);
      const mentions = extractMentions(textBody).filter((m) => m !== userKey);
      for (const tgt of notifySet) {
        const isM = mentions.includes(tgt);
        emitInboxEvent({ key: `forum_reply:${topicId}:${pid}:${tgt}`, kind: isM ? 'forumMention' : 'forumReply', targetKey: tgt, badge: isM ? 'Упоминание' : 'Ответ в теме', title: `@${caller.displayName || caller.login} ответил в «${tRow.title.slice(0, 70)}»`, body: textBody.slice(0, 140), route: `/forum/topic/${topicId}#post-${pid}` });
      }
      for (const m of mentions) {
        if (notifySet.has(m)) continue;
        emitInboxEvent({ key: `forum_mention:${topicId}:${pid}:${m}`, kind: 'forumMention', targetKey: m, badge: 'Упоминание', title: `@${caller.displayName || caller.login} упомянул вас в «${tRow.title.slice(0, 70)}»`, body: textBody.slice(0, 140), route: `/forum/topic/${topicId}#post-${pid}` });
      }
      broadcastSse({ type: 'forum_post_created', topicId, post: postObj });
      json(200, { ok: true, post: postObj });
      return true;
    }

    const mTopic = p.match(/^\/api\/forum\/topics\/(\d+)$/);
    if (mTopic && req.method === 'GET') {
      const topicId = Number(mTopic[1]);
      const row = db.prepare('SELECT * FROM forum_topics WHERE id = ? AND deleted = 0').get(topicId);
      if (!row) { json(404, { ok: false, error: 'Тема не найдена' }); return true; }
      const cat = fc.categories.find((c) => c.id === row.category_id);
      if (!cat || !canReadCategory(cat, caller, perms)) { json(403, { ok: false, error: 'Доступ ограничен' }); return true; }
      db.prepare('UPDATE forum_topics SET view_count = view_count + 1 WHERE id = ?').run(topicId);
      row.view_count = (row.view_count || 0) + 1;
      json(200, { ok: true, topic: formatTopicFull(row, userKey, Boolean(perms.canModerateForum || perms.canManageRoles)), category: cat });
      return true;
    }

    if (mTopic && req.method === 'PATCH') {
      if (!requireAuth()) return true;
      const topicId = Number(mTopic[1]);
      const row = db.prepare('SELECT * FROM forum_topics WHERE id = ? AND deleted = 0').get(topicId);
      if (!row) { json(404, { ok: false, error: 'Тема не найдена' }); return true; }
      const isAuthor = row.author === userKey;
      const isMod = Boolean(perms.canModerateForum || perms.canManageRoles);
      if (!isAuthor && !isMod) { json(403, { ok: false, error: 'Недостаточно прав' }); return true; }
      const body = await readJsonBody(req, 128 * 1024);
      const now = new Date().toISOString();
      const nextTitle = body.title !== undefined ? String(body.title).trim().slice(0, fc.limits.maxTitleLength) : row.title;
      const nextBody = body.body !== undefined ? String(body.body).trim().slice(0, fc.limits.maxBodyLength) : row.body;
      const nextTags = body.tags !== undefined ? JSON.stringify(sanitizeTags(body.tags, fc.limits.maxTagsPerTopic)) : row.tags_json;
      const nextPinned = body.pinned !== undefined && (perms.canPinTopics || isMod) ? (body.pinned ? 1 : 0) : row.pinned;
      const nextLocked = body.locked !== undefined && isMod ? (body.locked ? 1 : 0) : row.locked;
      const nextSolved = body.solvedPostId !== undefined ? (body.solvedPostId ? Number(body.solvedPostId) : null) : row.solved_post_id;
      const nextCat = body.categoryId !== undefined && isMod ? String(body.categoryId) : row.category_id;
      const nextDel = body.deleted !== undefined ? (body.deleted ? 1 : 0) : row.deleted;
      db.prepare(`
        UPDATE forum_topics SET title=?, body=?, tags_json=?, pinned=?, locked=?, solved_post_id=?, category_id=?, deleted=?, edited_at=?, updated_at=? WHERE id=?
      `).run(nextTitle, nextBody, nextTags, nextPinned, nextLocked, nextSolved, nextCat, nextDel, body.body !== undefined ? now : row.edited_at, now, topicId);
      if (nextSolved && nextSolved !== row.solved_post_id) {
        const sp = db.prepare('SELECT * FROM forum_posts WHERE id = ?').get(nextSolved);
        if (sp && sp.author !== userKey) {
          emitInboxEvent({ key: `forum_solution:${topicId}:${sp.id}`, kind: 'forumSolution', targetKey: sp.author, badge: 'Лучший ответ', title: `Ваш ответ отмечен решением в «${nextTitle.slice(0, 70)}»`, body: sanitizeQuote(sp.body), route: `/forum/topic/${topicId}#post-${sp.id}` });
        }
      }
      const updated = db.prepare('SELECT * FROM forum_topics WHERE id = ?').get(topicId);
      const full = formatTopicFull(updated, userKey, isMod);
      broadcastSse({ type: 'forum_topic_updated', topic: formatTopicSummary(updated, '') });
      json(200, { ok: true, topic: full });
      return true;
    }

    const mPost = p.match(/^\/api\/forum\/posts\/(\d+)$/);
    if (mPost && (req.method === 'PATCH' || req.method === 'DELETE')) {
      if (!requireAuth()) return true;
      const pid = Number(mPost[1]);
      const pRow = db.prepare('SELECT * FROM forum_posts WHERE id = ?').get(pid);
      if (!pRow) { json(404, { ok: false, error: 'Пост не найден' }); return true; }
      const isMod = Boolean(perms.canModerateForum || perms.canManageRoles);
      if (pRow.author !== userKey && !isMod) { json(403, { ok: false, error: 'Недостаточно прав' }); return true; }
      const now = new Date().toISOString();
      if (req.method === 'DELETE') {
        db.prepare('UPDATE forum_posts SET deleted = 1 WHERE id = ?').run(pid);
      } else {
        const body = await readJsonBody(req, 128 * 1024);
        db.prepare('UPDATE forum_posts SET body = ?, edited_at = ? WHERE id = ?').run(String(body.body || pRow.body).trim().slice(0, fc.limits.maxBodyLength), now, pid);
      }
      broadcastSse({ type: 'forum_post_updated', topicId: pRow.topic_id, postId: pid, deleted: req.method === 'DELETE' });
      json(200, { ok: true });
      return true;
    }

    if (p === '/api/forum/react' && req.method === 'POST') {
      if (!requireAuth()) return true;
      const body = await readJsonBody(req, 16 * 1024);
      const emoji = String(body?.emoji || '').trim();
      if (!fc.reactions.includes(emoji)) { json(400, { ok: false, error: 'Недопустимая реакция' }); return true; }
      const targetType = String(body?.targetType || 'topic');
      const targetId = String(body?.targetId || body?.topicId || '');
      const exists = db.prepare('SELECT 1 FROM forum_reactions WHERE target_type=? AND target_id=? AND emoji=? AND user_key=?').get(targetType, targetId, emoji, userKey);
      if (exists) db.prepare('DELETE FROM forum_reactions WHERE target_type=? AND target_id=? AND emoji=? AND user_key=?').run(targetType, targetId, emoji, userKey);
      else db.prepare('INSERT INTO forum_reactions (target_type, target_id, emoji, user_key, created_at) VALUES (?,?,?,?,?)').run(targetType, targetId, emoji, userKey, new Date().toISOString());
      const reactions = getReactionsMap(targetType, targetId, userKey);
      broadcastSse({ type: 'forum_reaction_updated', targetType, targetId, topicId: Number(body?.topicId || targetId || 0), reactions: getReactionsMap(targetType, targetId, '') });
      json(200, { ok: true, reactions });
      return true;
    }

    const mPoll = p.match(/^\/api\/forum\/polls\/(\d+)\/vote$/);
    if (mPoll && req.method === 'POST') {
      if (!requireAuth()) return true;
      const topicId = Number(mPoll[1]);
      const pRow = db.prepare('SELECT * FROM forum_polls WHERE topic_id = ?').get(topicId);
      if (!pRow) { json(404, { ok: false, error: 'Опрос не найден' }); return true; }
      const opts = JSON.parse(pRow.options_json || '[]');
      const body = await readJsonBody(req, 16 * 1024);
      const rawIds = Array.isArray(body?.optionIds) ? body.optionIds : [body?.optionId];
      const valid = Array.from(new Set(rawIds.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < opts.length)));
      if (!valid.length) { json(400, { ok: false, error: 'Выберите вариант' }); return true; }
      const finalIds = pRow.multiple ? valid : [valid[0]];
      db.prepare(`
        INSERT INTO forum_poll_votes (topic_id, user_key, option_ids_json, created_at) VALUES (?,?,?,?)
        ON CONFLICT(topic_id, user_key) DO UPDATE SET option_ids_json = excluded.option_ids_json, created_at = excluded.created_at
      `).run(topicId, userKey, JSON.stringify(finalIds), new Date().toISOString());
      const poll = getPollForTopic(topicId, userKey);
      broadcastSse({ type: 'forum_poll_updated', topicId, poll: getPollForTopic(topicId, '') });
      json(200, { ok: true, poll });
      return true;
    }

    if ((p === '/api/forum/bookmark' || p === '/api/forum/watch') && req.method === 'POST') {
      if (!requireAuth()) return true;
      const body = await readJsonBody(req, 16 * 1024);
      const topicId = Number(body?.topicId || 0);
      const tbl = p.endsWith('bookmark') ? 'forum_bookmarks' : 'forum_watches';
      const exists = db.prepare(`SELECT 1 FROM ${tbl} WHERE topic_id=? AND user_key=?`).get(topicId, userKey);
      if (exists) { db.prepare(`DELETE FROM ${tbl} WHERE topic_id=? AND user_key=?`).run(topicId, userKey); json(200, { ok: true, active: false }); }
      else { db.prepare(`INSERT INTO ${tbl} (topic_id, user_key, created_at) VALUES (?,?,?)`).run(topicId, userKey, new Date().toISOString()); json(200, { ok: true, active: true }); }
      return true;
    }

    if (p === '/api/forum/report' && req.method === 'POST') {
      if (!requireAuth()) return true;
      const body = await readJsonBody(req, 32 * 1024);
      const reason = String(body?.reason || '').trim().slice(0, 500);
      if (reason.length < 3) { json(400, { ok: false, error: 'Укажите причину' }); return true; }
      const now = new Date().toISOString();
      const info = db.prepare('INSERT INTO forum_reports (topic_id, post_id, reporter, reason, created_at) VALUES (?,?,?,?,?)').run(Number(body?.topicId || 0), body?.postId ? Number(body.postId) : null, userKey, reason, now);
      const reportId = Number(info.lastInsertRowid);
      emitInboxEvent({ key: `forum_report:${reportId}`, kind: 'forumModerationReport', targetRole: 'moderator', badge: 'Жалоба на пост', title: `Жалоба #${reportId} в теме #${body?.topicId}`, body: reason, route: '/roles' });
      json(200, { ok: true, report: { id: reportId, topicId: Number(body?.topicId || 0), postId: body?.postId ? Number(body.postId) : null, reporter: userKey, reason, status: 'open', createdAt: now } });
      return true;
    }

    if (p === '/api/forum/reports' && req.method === 'GET') {
      if (!requireAuth()) return true;
      if (!perms.canModerateForum && !perms.canManageRoles) { json(403, { ok: false, error: 'Только для модераторов' }); return true; }
      const reports = db.prepare('SELECT * FROM forum_reports ORDER BY id DESC LIMIT 100').all().map((r) => ({
        id: r.id, topicId: r.topic_id, postId: r.post_id, reporter: r.reporter, reason: r.reason, status: r.status, createdAt: r.created_at, resolvedAt: r.resolved_at, resolvedBy: r.resolved_by,
      }));
      json(200, { ok: true, reports });
      return true;
    }

    const mRepRes = p.match(/^\/api\/forum\/reports\/(\d+)\/resolve$/);
    if (mRepRes && req.method === 'POST') {
      if (!requireAuth()) return true;
      if (!perms.canModerateForum && !perms.canManageRoles) { json(403, { ok: false, error: 'Только для модераторов' }); return true; }
      const body = await readJsonBody(req, 16 * 1024);
      const status = String(body?.status || 'resolved');
      const now = new Date().toISOString();
      db.prepare('UPDATE forum_reports SET status=?, resolved_at=?, resolved_by=? WHERE id=?').run(status, now, userKey, Number(mRepRes[1]));
      json(200, { ok: true, status, resolvedAt: now });
      return true;
    }

    const mProf = p.match(/^\/api\/forum\/profile\/([^/]+)$/);
    if (mProf && req.method === 'GET') {
      const target = decodeURIComponent(mProf[1]).replace(/^@+/, '').trim().toLowerCase();
      const topics = db.prepare('SELECT * FROM forum_topics WHERE lower(author) = ? AND deleted = 0 ORDER BY created_at DESC LIMIT 25').all(target).map((r) => formatTopicSummary(r, userKey));
      const repliesCount = db.prepare('SELECT COUNT(*) AS c FROM forum_posts WHERE lower(author) = ? AND deleted = 0').get(target)?.c || 0;
      const solutionsCount = db.prepare('SELECT COUNT(*) AS c FROM forum_posts p JOIN forum_topics t ON t.solved_post_id = p.id WHERE lower(p.author) = ? AND p.deleted = 0').get(target)?.c || 0;
      const reactionsReceived = db.prepare(`SELECT COUNT(*) AS c FROM forum_reactions WHERE (target_type='topic' AND target_id IN (SELECT CAST(id AS TEXT) FROM forum_topics WHERE lower(author)=?)) OR (target_type='post' AND target_id IN (SELECT CAST(id AS TEXT) FROM forum_posts WHERE lower(author)=?))`).get(target, target)?.c || 0;
      const cases = getAllCases().filter((c) => String(c.author || '').toLowerCase() === target || (c.reporters || []).some((r) => String(r).toLowerCase() === target));
      const acceptedCases = cases.filter((c) => c.status === 'BANNED' || c.status === 'APPEALED').length;
      const roles = getRoles();
      const roleId = Object.entries(roles.assignments || {}).find(([k]) => k.toLowerCase() === target)?.[1] || null;
      const uRow = db.prepare('SELECT * FROM platform_users WHERE lower(user_key) = ?').get(target);
      json(200, {
        ok: true,
        profile: {
          login: target,
          displayName: uRow?.display_name || target,
          avatarUrl: uRow?.avatar_url || '',
          online: getPresenceSnap().onlineUsers.includes(target),
          roleId,
          reputation: acceptedCases * 10 + reactionsReceived * 2 + solutionsCount * 5 + topics.length * 3 + repliesCount,
          stats: { topicsCount: topics.length, repliesCount, solutionsCount, reactionsReceived, blacklistReports: cases.length, acceptedBlacklistReports: acceptedCases },
          topics,
          cases: cases.slice(0, 25).map((c) => ({ telegramId: c.telegramId, status: c.status, category: c.category, summary: (c.summary || '').slice(0, 140), updatedAt: c.updatedAt })),
        },
      });
      return true;
    }

    if (p === '/api/forum/upload' && req.method === 'POST') {
      if (!requireAuth()) return true;
      const minUpRole = String(fc.limits.uploadMinRole || 'member').toLowerCase();
      const needUpRank = minUpRole in ROLE_RANK ? ROLE_RANK[minUpRole] : ROLE_RANK.member;
      if (getCallerRank(caller, perms) < needUpRank) {
        json(403, { ok: false, error: `Загрузка изображений доступна начиная с роли «${minUpRole}».` }); return true;
      }
      if (!perms.canManageRoles) {
        const upCdSec = Math.max(0, Number(fc.limits.uploadCooldownSeconds ?? 15));
        const upMaxHr = Math.max(0, Number(fc.limits.maxUploadsPerHour ?? 15));
        const lastRow = db.prepare('SELECT created_at FROM forum_uploads WHERE user_key = ? ORDER BY id DESC LIMIT 1').get(userKey);
        if (upCdSec > 0 && lastRow?.created_at && Date.now() - (Date.parse(lastRow.created_at) || 0) < upCdSec * 1000) {
          const wait = Math.max(1, Math.ceil((upCdSec * 1000 - (Date.now() - Date.parse(lastRow.created_at))) / 1000));
          json(429, { ok: false, error: `Подождите ${wait} сек. перед следующей загрузкой.` }); return true;
        }
        if (upMaxHr > 0) {
          const hourAgo = new Date(Date.now() - 3600_000).toISOString();
          const upCnt = db.prepare('SELECT COUNT(*) AS c FROM forum_uploads WHERE user_key = ? AND created_at >= ?').get(userKey, hourAgo)?.c || 0;
          if (upCnt >= upMaxHr) {
            json(429, { ok: false, error: `Превышен почасовой лимит загрузок (${upMaxHr}/ч).` }); return true;
          }
        }
      }
      const body = await readJsonBody(req, 8 * 1024 * 1024);
      const b64 = String(body?.contentBase64 || String(body?.dataUrl || '').split(',')[1] || '').trim();
      const rawBase = String(body?.filename || 'image').replace(/\.[^.]*$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'image';
      if (!b64) { json(400, { ok: false, error: 'Пустой файл' }); return true; }
      const buf = Buffer.from(b64, 'base64');
      if (buf.length > fc.limits.maxAttachmentBytes) { json(413, { ok: false, error: 'Файл превышает лимит' }); return true; }
      const imgMeta = detectAllowedImage(buf);
      if (!imgMeta) { json(415, { ok: false, error: 'Разрешены только изображения PNG, JPEG, WebP или GIF.' }); return true; }
      const safeName = `${rawBase}.${imgMeta.ext}`;
      const dir = path.join(evidenceDir, 'forum');
      fs.mkdirSync(dir, { recursive: true });
      const fname = `${Date.now()}_${safeName}`;
      fs.writeFileSync(path.join(dir, fname), buf);
      db.prepare('INSERT INTO forum_uploads (user_key, created_at) VALUES (?, ?)').run(userKey, new Date().toISOString());
      json(200, { ok: true, url: `/evidence/forum/${fname}`, name: safeName, mime: imgMeta.mime, size: buf.length });
      return true;
    }

    return false;
  }

  return { handle, getPresenceSnap, getAudienceMetrics, recordAuditLog, getOnlineUsers: () => getPresenceSnap().onlineUsers, emitInboxEvent };
}

/**
 * 100% Lossless GitHub+Vercel -> VPS Seed Importer
 * Decrypts AES-256-GCM envelopes using the exact Vercel key derivation
 * (`dm-private-requests-v1:${PRIVATE_DATA_KEY || JWT_SECRET}`) and imports
 * public/private forum topics, posts, reactions, polls, votes, bookmarks,
 * watches, reports, unified inbox events/states, private requests,
 * platform users/visits/bans, and admin audit logs idempotently into SQLite.
 */
export function importVercelDataFromSeed(db, seedDir, secretKeyStr) {
  const counts = {
    publicTopics: 0,
    privateTopics: 0,
    posts: 0,
    reports: 0,
    inboxEvents: 0,
    inboxStates: 0,
    privateRequests: 0,
    users: 0,
    bans: 0,
    auditLogs: 0,
  };
  if (!seedDir || !fs.existsSync(seedDir)) return counts;

  const keyBuf = crypto
    .createHash('sha256')
    .update(`dm-private-requests-v1:${String(secretKeyStr || '').trim()}`)
    .digest();

  const readJsonSafe = (absPath, fallback) => {
    try {
      if (!fs.existsSync(absPath)) return fallback;
      return JSON.parse(fs.readFileSync(absPath, 'utf8').replace(/^\uFEFF/, ''));
    } catch {
      return fallback;
    }
  };

  const openSeedAesJson = (absPath, fallback) => {
    const raw = readJsonSafe(absPath, null);
    if (!raw || typeof raw !== 'object') return fallback;
    if (!raw.encrypted) return raw;
    const parts = String(raw.encrypted).split('.');
    if (parts.length !== 4 || parts[0] !== 'v1') return fallback;
    try {
      const iv = Buffer.from(parts[1], 'base64url');
      const tag = Buffer.from(parts[2], 'base64url');
      const ct = Buffer.from(parts[3], 'base64url');
      const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, iv);
      decipher.setAuthTag(tag);
      const plain = Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
      return JSON.parse(plain);
    } catch {
      return fallback;
    }
  };

  const insertTopic = db.prepare(`
    INSERT OR IGNORE INTO forum_topics (
      id, category_id, encrypted, title, body, tags_json, attachments_json,
      author, author_display, author_avatar, author_role_id,
      pinned, locked, solved_post_id, deleted, view_count, edited_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertPost = db.prepare(`
    INSERT OR IGNORE INTO forum_posts (
      id, topic_id, post_number, author, author_display, author_avatar, author_role_id,
      body, attachments_json, reply_to_post_id, reply_to_author, reply_to_snippet,
      deleted, edited_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertReaction = db.prepare(`
    INSERT OR IGNORE INTO forum_reactions (target_type, target_id, emoji, user_key, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const insertPoll = db.prepare(`
    INSERT OR IGNORE INTO forum_polls (topic_id, question, options_json, multiple, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const insertPollVote = db.prepare(`
    INSERT OR IGNORE INTO forum_poll_votes (topic_id, user_key, option_ids_json, created_at)
    VALUES (?, ?, ?, ?)
  `);
  const insertBookmark = db.prepare(`
    INSERT OR IGNORE INTO forum_bookmarks (topic_id, user_key, created_at)
    VALUES (?, ?, ?)
  `);
  const insertWatch = db.prepare(`
    INSERT OR IGNORE INTO forum_watches (topic_id, user_key, created_at)
    VALUES (?, ?, ?)
  `);

  const nowIso = new Date().toISOString();

  const importReactions = (targetType, targetId, rxMap, fallbackAt) => {
    if (!rxMap || typeof rxMap !== 'object') return;
    for (const [emoji, users] of Object.entries(rxMap)) {
      if (!Array.isArray(users)) continue;
      for (const uk of users) {
        const cleanUk = String(uk || '').trim().toLowerCase();
        if (cleanUk) insertReaction.run(targetType, String(targetId), String(emoji), cleanUk, fallbackAt);
      }
    }
  };

  const importForumTopic = (t, isPrivate) => {
    if (!t || !Number(t.id)) return false;
    const tid = Number(t.id);
    const createdAt = t.createdAt || nowIso;
    const updatedAt = t.updatedAt || createdAt;
    const res = insertTopic.run(
      tid,
      String(t.categoryId || (isPrivate ? 'verified-club' : 'general')),
      isPrivate || t.encrypted ? 1 : 0,
      String(t.title || ''),
      String(t.body || ''),
      JSON.stringify(Array.isArray(t.tags) ? t.tags : []),
      JSON.stringify(Array.isArray(t.attachments) ? t.attachments : []),
      String(t.author || 'unknown').toLowerCase(),
      String(t.authorDisplay || t.author || ''),
      String(t.authorAvatar || ''),
      t.authorRoleId || null,
      t.pinned ? 1 : 0,
      t.locked ? 1 : 0,
      t.solvedPostId ? Number(t.solvedPostId) : null,
      t.deleted ? 1 : 0,
      Number(t.viewCount || 0) || 0,
      t.editedAt || null,
      createdAt,
      updatedAt
    );
    importReactions('topic', tid, t.reactions, updatedAt);

    if (t.poll && t.poll.question && Array.isArray(t.poll.options) && t.poll.options.length >= 2) {
      const normOpts = t.poll.options.map((o, idx) =>
        typeof o === 'string'
          ? { id: idx, label: o }
          : { id: Number.isInteger(o?.id) ? o.id : idx, label: String(o?.label || '') }
      );
      insertPoll.run(tid, String(t.poll.question), JSON.stringify(normOpts), t.poll.multiple ? 1 : 0, t.poll.expiresAt || null);
      if (t.poll.votes && typeof t.poll.votes === 'object') {
        for (const [uk, optIds] of Object.entries(t.poll.votes)) {
          if (Array.isArray(optIds)) {
            insertPollVote.run(tid, String(uk).toLowerCase(), JSON.stringify(optIds.map(Number)), updatedAt);
          }
        }
      }
    }

    if (Array.isArray(t.bookmarks)) {
      for (const uk of t.bookmarks) {
        const cleanUk = String(uk || '').trim().toLowerCase();
        if (cleanUk) insertBookmark.run(tid, cleanUk, updatedAt);
      }
    }
    if (Array.isArray(t.watches)) {
      for (const uk of t.watches) {
        const cleanUk = String(uk || '').trim().toLowerCase();
        if (cleanUk) insertWatch.run(tid, cleanUk, updatedAt);
      }
    }

    if (Array.isArray(t.posts)) {
      t.posts.forEach((p, idx) => {
        if (!p || !Number(p.id)) return;
        const pAt = p.createdAt || createdAt;
        const pr = insertPost.run(
          Number(p.id),
          tid,
          Number(p.number || idx + 1),
          String(p.author || 'unknown').toLowerCase(),
          String(p.authorDisplay || p.author || ''),
          String(p.authorAvatar || ''),
          p.authorRoleId || null,
          String(p.body || ''),
          JSON.stringify(Array.isArray(p.attachments) ? p.attachments : []),
          p.replyToPostId ? Number(p.replyToPostId) : null,
          String(p.replyToAuthor || ''),
          String(p.replyToSnippet || ''),
          p.deleted ? 1 : 0,
          p.editedAt || null,
          pAt
        );
        if (pr.changes) counts.posts += 1;
        importReactions('post', Number(p.id), p.reactions, p.editedAt || pAt);
      });
    }
    return Boolean(res.changes);
  };

  // 1. Public forum topics (data/forum/topics/*.json)
  const pubTopicsDir = path.join(seedDir, 'data', 'forum', 'topics');
  if (fs.existsSync(pubTopicsDir)) {
    for (const f of fs.readdirSync(pubTopicsDir)) {
      if (!f.endsWith('.json') || f.startsWith('.')) continue;
      const t = readJsonSafe(path.join(pubTopicsDir, f), null);
      if (importForumTopic(t, false)) counts.publicTopics += 1;
    }
  }

  // 2. Private encrypted forum topics (data/forum/private.enc.json)
  const privStore = openSeedAesJson(path.join(seedDir, 'data', 'forum', 'private.enc.json'), null);
  if (privStore && Array.isArray(privStore.topics)) {
    for (const t of privStore.topics) {
      if (importForumTopic(t, true)) counts.privateTopics += 1;
    }
  }

  // 3. Forum moderation reports (data/forum/reports.enc.json)
  const repsStore = openSeedAesJson(path.join(seedDir, 'data', 'forum', 'reports.enc.json'), null);
  if (repsStore && Array.isArray(repsStore.items)) {
    const insRep = db.prepare(`
      INSERT OR IGNORE INTO forum_reports (id, topic_id, post_id, reporter, reason, status, created_at, resolved_at, resolved_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of repsStore.items) {
      if (!r || !Number(r.id)) continue;
      const res = insRep.run(
        Number(r.id),
        Number(r.topicId || 0),
        r.postId ? Number(r.postId) : null,
        String(r.reporter || 'unknown').toLowerCase(),
        String(r.reason || ''),
        String(r.status || 'open'),
        r.createdAt || nowIso,
        r.resolvedAt || null,
        r.resolvedBy || null
      );
      if (res.changes) counts.reports += 1;
    }
  }

  // 4. Unified inbox events & user read/dismiss state (data/inbox-state.enc.json)
  const inboxStore = openSeedAesJson(path.join(seedDir, 'data', 'inbox-state.enc.json'), null);
  if (inboxStore && typeof inboxStore === 'object') {
    const insEv = db.prepare(`
      INSERT OR IGNORE INTO inbox_events (ev_key, kind, target_key, target_role, badge, title, body, route, at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const ev of (Array.isArray(inboxStore.events) ? inboxStore.events : [])) {
      if (!ev || !ev.key) continue;
      const res = insEv.run(
        String(ev.key),
        String(ev.kind || 'event'),
        ev.targetKey ? String(ev.targetKey).toLowerCase() : null,
        ev.targetRole ? String(ev.targetRole).toLowerCase() : null,
        String(ev.badge || ''),
        String(ev.title || ''),
        String(ev.body || ''),
        String(ev.route || ''),
        ev.at || nowIso
      );
      if (res.changes) counts.inboxEvents += 1;
    }
    const insSt = db.prepare(`
      INSERT OR REPLACE INTO inbox_state (user_key, read_keys_json, dismissed_keys_json, version, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const [uk, st] of Object.entries(inboxStore.userStates || {})) {
      if (!uk || !st || typeof st !== 'object') continue;
      insSt.run(
        String(uk).toLowerCase(),
        JSON.stringify(Array.isArray(st.readKeys) ? st.readKeys : []),
        JSON.stringify(Array.isArray(st.dismissedKeys) ? st.dismissedKeys : []),
        Number(st.version || inboxStore.syncVersion || 1),
        st.updatedAt || nowIso
      );
      counts.inboxStates += 1;
    }
  }

  // 5. Private role/source requests (data/private-requests.enc.json)
  const prStore = openSeedAesJson(path.join(seedDir, 'data', 'private-requests.enc.json'), null);
  if (prStore && Array.isArray(prStore.items)) {
    const insPr = db.prepare(`
      INSERT OR IGNORE INTO private_requests (
        number, kind, state, review_stage, archived, deleted, applicant, applicant_tg_id,
        title, payload_json, chat_json, previous_reject_reason, created_at, updated_at, closed_at, closed_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const it of prStore.items) {
      if (!it || !Number(it.number)) continue;
      const res = insPr.run(
        Number(it.number),
        String(it.kind || 'source-request'),
        String(it.state || 'open'),
        String(it.reviewStage || ''),
        it.archived ? 1 : 0,
        it.deleted ? 1 : 0,
        String(it.applicant || 'user'),
        String(it.applicantTelegramId || ''),
        String(it.title || ''),
        JSON.stringify(it.payload && typeof it.payload === 'object' ? it.payload : {}),
        JSON.stringify(Array.isArray(it.chat) ? it.chat : []),
        String(it.previousRejectReason || ''),
        it.createdAt || nowIso,
        it.updatedAt || it.createdAt || nowIso,
        it.closedAt || null,
        it.closedBy || null
      );
      if (res.changes) counts.privateRequests += 1;
    }
  }

  // 6. Platform users, visit analytics & platform bans (data/users.json)
  const usersStore = readJsonSafe(path.join(seedDir, 'data', 'users.json'), null);
  if (usersStore && typeof usersStore === 'object') {
    const insUser = db.prepare(`
      INSERT OR REPLACE INTO platform_users (
        user_key, login, display_name, avatar_url, auth_mode, telegram_id, username,
        last_seen_at, first_seen_at, visit_count, active_days_json, last_visit_bump_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const [rawKey, u] of Object.entries(usersStore.users || {})) {
      if (!rawKey || !u || typeof u !== 'object') continue;
      const uk = String(u.key || rawKey).toLowerCase();
      const login = String(u.githubLogin || rawKey);
      const methods = Array.isArray(u.methods) ? u.methods : [];
      const authMode = methods.includes('github') && methods.includes('telegram')
        ? 'both'
        : (methods.includes('telegram') ? 'telegram' : (u.authMode || 'github'));
      insUser.run(
        uk,
        login,
        String(u.displayName || login),
        String(u.avatarUrl || ''),
        String(authMode),
        String(u.telegramId || ''),
        String(u.username || ''),
        u.lastSeenAt || nowIso,
        u.firstSeenAt || u.lastSeenAt || nowIso,
        Math.max(1, Number(u.visitCount || 1)),
        JSON.stringify(Array.isArray(u.activeDays30) ? u.activeDays30 : []),
        u.lastVisitBumpAt || u.lastSeenAt || nowIso
      );
      counts.users += 1;
    }
    const insBan = db.prepare(`
      INSERT OR REPLACE INTO platform_bans (ban_key, reason, actor, active, telegram_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const [rawKey, b] of Object.entries(usersStore.bans || {})) {
      if (!rawKey || !b || typeof b !== 'object' || b.active === false) continue;
      insBan.run(
        String(b.key || rawKey).toLowerCase(),
        String(b.reason || ''),
        String(b.bannedBy || b.actor || 'admin'),
        1,
        String(b.telegramId || ''),
        b.bannedAt || b.createdAt || nowIso,
        b.updatedAt || b.bannedAt || nowIso
      );
      counts.bans += 1;
    }
  }

  // 7. Admin Audit Log (data/audit-log.enc.json)
  const auditStore = openSeedAesJson(path.join(seedDir, 'data', 'audit-log.enc.json'), null);
  if (auditStore && Array.isArray(auditStore.items)) {
    const insAudit = db.prepare(`
      INSERT OR IGNORE INTO audit_log (id, actor, action, target, summary, meta_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const a of auditStore.items) {
      if (!a || !Number(a.id)) continue;
      const res = insAudit.run(
        Number(a.id),
        String(a.actor || 'system'),
        String(a.action || 'event'),
        String(a.target || ''),
        String(a.summary || ''),
        JSON.stringify(a.meta && typeof a.meta === 'object' ? a.meta : {}),
        a.createdAt || nowIso
      );
      if (res.changes) counts.auditLogs += 1;
    }
  }

  return counts;
}
