/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — OAuth, Same-Folder Evidence, Notifications & Governance Worker v6.2.0
 *
 *  Environment Variables / Secrets:
 *    GITHUB_CLIENT_ID      — Client ID из GitHub OAuth App
 *    GITHUB_CLIENT_SECRET  — Client Secret из GitHub OAuth App (Secret)
 *    ALLOWED_ORIGIN        — https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist
 *    GITHUB_REPO_TOKEN     — PAT с правом Contents: Read & Write на DonMatteoVPN/DonMatteo-VPN-Blacklist
 *    TELEGRAM_BOT_TOKEN    — (опционально) токен бота для кнопки «Тест в Telegram» прямо с сайта
 * ============================================================================
 */
const REPO_FULL = 'DonMatteoVPN/DonMatteo-VPN-Blacklist';
const DEFAULT_ROLE_DEFS = [
  { id: 'admin', name: 'Главный управляющий', icon: '👑', color: '#ef4444', voteWeight: 3, canDecideBans: true, canManageRoles: true, canManageCategories: true, canManageSources: true, canManageSettings: true, canApproveRoleRequests: true, canApproveSourceRequests: true, canDirectUnban: true, canBulkUnban: true, canEditVerdictComment: true, assignableRoles: [], system: true },
  { id: 'moderator', name: 'Модератор / Судья', icon: '🛡', color: '#f97316', voteWeight: 2, canDecideBans: true, canManageRoles: false, canManageCategories: false, canManageSources: false, canManageSettings: false, assignableRoles: ['trusted'], system: true },
  { id: 'trusted', name: 'Верифицированный админ VPN', icon: '⭐', color: '#a855f7', voteWeight: 3, canDecideBans: false, canManageRoles: false, canManageCategories: false, canManageSources: false, canManageSettings: false, assignableRoles: [], system: true },
];

function sanitizeSegment(raw, fallback) {
  const clean = String(raw || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  return clean || fallback;
}

function sanitizeCategorySlug(raw) {
  const clean = String(raw || 'other').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
  return /^[a-z0-9][a-z0-9_-]{1,31}$/.test(clean) ? clean : 'other';
}

function sanitizeFileName(rawName, fallbackExt = '.png') {
  const base = String(rawName || 'proof').replace(/^.*[\\/]/, '').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80);
  return base || `proof${fallbackExt}`;
}

function encodeBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function decodeBase64Utf8(b64) {
  const bin = atob(String(b64 || '').replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function ghRepoFetch(path, token, options = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'DonMatteo-VPN-Blacklist-Worker/6.2.0',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  return { ok: res.ok, status: res.status, json };
}

function resolveCallerRole(rolesJson, login) {
  const owner = String(rolesJson?.owner || 'DonMatteoVPN');
  const lower = String(login || '').toLowerCase();
  const defs = Array.isArray(rolesJson?.roleDefinitions) && rolesJson.roleDefinitions.length
    ? rolesJson.roleDefinitions
    : DEFAULT_ROLE_DEFS;
  const defMap = new Map(defs.map((d) => [String(d.id).toLowerCase(), d]));

  if (lower === owner.toLowerCase()) {
    return {
      isOwner: true, roleId: 'admin',
      canManageRoles: true, canManageCategories: true, canManageSources: true, canManageSettings: true, canApproveRoleRequests: true, canApproveSourceRequests: true, canDirectUnban: true, canBulkUnban: true, canEditVerdictComment: true,
      assignableRoles: defs.map((d) => d.id),
    };
  }

  let assignedId = null;
  for (const [u, rId] of Object.entries(rolesJson?.assignments || {})) {
    if (u.toLowerCase() === lower) { assignedId = String(rId).toLowerCase(); break; }
  }
  if (!assignedId) {
    if ((rolesJson?.admins || []).some((u) => u.toLowerCase() === lower)) assignedId = 'admin';
    else if ((rolesJson?.moderators || []).some((u) => u.toLowerCase() === lower)) assignedId = 'moderator';
    else if ((rolesJson?.trusted || []).some((u) => u.toLowerCase() === lower)) assignedId = 'trusted';
  }

  const def = assignedId ? defMap.get(assignedId) : null;
  if (!def) {
    return { isOwner: false, roleId: null, canManageRoles: false, canManageCategories: false, canManageSources: false, canManageSettings: false, assignableRoles: [] };
  }

  return {
    isOwner: false,
    roleId: def.id,
    canManageRoles: Boolean(def.canManageRoles),
    canManageCategories: Boolean(def.canManageCategories || def.canManageRoles),
    canManageSources: Boolean(def.canManageSources || def.canManageRoles),
    canManageSettings: Boolean(def.canManageSettings || def.canManageRoles),
    canApproveRoleRequests: Boolean(def.canApproveRoleRequests || def.canManageRoles),
    canApproveSourceRequests: Boolean(def.canApproveSourceRequests || def.canManageRoles),
    canDirectUnban: Boolean(def.canDirectUnban || def.canManageRoles),
    canBulkUnban: Boolean(def.canBulkUnban || def.canManageRoles),
    canEditVerdictComment: Boolean(def.canEditVerdictComment || def.canManageRoles),
    assignableRoles: Array.isArray(def.assignableRoles) ? def.assignableRoles.map((x) => String(x).toLowerCase()) : [],
  };
}

function syncLegacyRoleArrays(rolesObj) {
  const defs = Array.isArray(rolesObj.roleDefinitions) ? rolesObj.roleDefinitions : DEFAULT_ROLE_DEFS;
  const defMap = new Map(defs.map((d) => [String(d.id).toLowerCase(), d]));
  const admins = [];
  const moderators = [];
  const trusted = [];
  for (const [u, rId] of Object.entries(rolesObj.assignments || {})) {
    const def = defMap.get(String(rId).toLowerCase());
    if (!def) continue;
    if (def.canManageRoles) { admins.push(u); trusted.push(u); }
    else if (def.canDecideBans) { moderators.push(u); trusted.push(u); }
    else if (Number(def.voteWeight || 0) > 1) { trusted.push(u); }
  }
  return {
    ...rolesObj,
    admins: Array.from(new Set(admins)),
    moderators: Array.from(new Set(moderators)),
    trusted: Array.from(new Set(trusted)),
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const portalBase = (env.ALLOWED_ORIGIN || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist').replace(/\/$/, '');
    let corsOrigin = 'https://donmatteovpn.github.io';
    try {
      corsOrigin = new URL(portalBase).origin;
    } catch {
      corsOrigin = portalBase;
    }
    const reqOrigin = request.headers.get('Origin') || '';
    const resolvedCorsOrigin = (reqOrigin && reqOrigin === corsOrigin) ? reqOrigin : corsOrigin;

    const corsHeaders = {
      'Access-Control-Allow-Origin': resolvedCorsOrigin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Vary': 'Origin',
    };

    const jsonResp = (obj, status = 200) =>
      new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });

    if (url.pathname === '/login') {
      const authUrl = new URL('https://github.com/login/oauth/authorize');
      authUrl.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
      authUrl.searchParams.set('redirect_uri', `${url.origin}/callback`);
      authUrl.searchParams.set('scope', 'public_repo read:user');
      authUrl.searchParams.set('state', crypto.randomUUID());
      return Response.redirect(authUrl.toString(), 302);
    }

    if (url.pathname === '/callback') {
      const code = url.searchParams.get('code');
      if (!code) return new Response('Missing OAuth code', { status: 400 });
      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code }),
      });
      const tokenData = await tokenRes.json();
      if (!tokenData.access_token) return new Response('OAuth error: ' + (tokenData.error_description || 'unknown'), { status: 400 });
      return Response.redirect(`${portalBase}/#oauth_token=${encodeURIComponent(tokenData.access_token)}`, 302);
    }

    async function verifyCaller(requireRepoToken = true) {
      const authHeader = request.headers.get('Authorization') || '';
      if (!authHeader.startsWith('Bearer ')) return { error: 'Unauthorized', status: 401 };
      const uRes = await fetch('https://api.github.com/user', {
        headers: { Authorization: authHeader, 'User-Agent': 'DonMatteo-VPN-Blacklist-Worker/6.2.0' },
      });
      if (!uRes.ok) return { error: 'Invalid GitHub token', status: 401 };
      const user = await uRes.json();
      if (requireRepoToken && !env.GITHUB_REPO_TOKEN) return { error: 'GITHUB_REPO_TOKEN не задан в Cloudflare Worker', status: 501 };
      return { user, repoToken: env.GITHUB_REPO_TOKEN || '' };
    }

    // 3. Upload Evidence Directly to Canonical Repo Folder
    if (url.pathname === '/upload-evidence' && request.method === 'POST') {
      const auth = await verifyCaller(true);
      if (auth.error) return jsonResp({ error: auth.error }, auth.status);

      const body = await request.json();
      const rawKey = String(body?.telegramId || '').trim();
      const digitsId = rawKey.replace(/\D/g, '');
      const tgId = /^\d{5,15}$/.test(rawKey)
        ? rawKey
        : (/^(?:email|tg)-[a-z0-9._-]{2,64}$/i.test(rawKey) ? rawKey.toLowerCase() : (/^\d{5,15}$/.test(digitsId) ? digitsId : ''));
      if (!tgId) return jsonResp({ error: 'Invalid telegramId or caseKey' }, 400);

      const rawB64 = String(body?.contentBase64 || '').replace(/^data:[^;]+;base64,/, '');
      if (!rawB64 || rawB64.length > 14 * 1024 * 1024) return jsonResp({ error: 'File empty or >10MB' }, 400);

      let folderRel = '';
      if (body?.targetFolder && /^evidence\/[a-z0-9_-]{2,32}\/(?:[0-9]{5,15}|(?:email|tg)-[a-z0-9._-]{2,64})(?:_[A-Za-z0-9_]{1,64})?$/.test(String(body.targetFolder))) {
        folderRel = String(body.targetFolder);
      } else {
        const category = sanitizeCategorySlug(body?.category || 'other');
        const cleanUser = sanitizeSegment(String(body?.username || '').replace(/^@+/, ''), '');
        folderRel = `evidence/${category}/${cleanUser ? `${tgId}_${cleanUser}` : tgId}`;
      }

      const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
      const safeName = sanitizeFileName(body?.fileName || 'proof.png');
      const repoPath = `${folderRel}/${stamp}_${safeName}`;

      const put = await ghRepoFetch(`/repos/${REPO_FULL}/contents/${repoPath}`, auth.repoToken, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `evidence: add ${safeName} to ${folderRel} by @${auth.user.login}`,
          content: rawB64,
          branch: 'main',
        }),
      });
      if (!put.ok) return jsonResp({ error: put.json?.message || `GitHub HTTP ${put.status}` }, 502);

      return jsonResp({
        ok: true,
        path: repoPath,
        rawUrl: `https://raw.githubusercontent.com/${REPO_FULL}/main/${repoPath}`,
        folderUrl: `https://github.com/${REPO_FULL}/tree/main/${folderRel}`,
      });
    }

    // 4. Per-User Telegram Notifications Save / Get / Test
    if (url.pathname === '/notifications/me' && request.method === 'GET') {
      const auth = await verifyCaller(true);
      if (auth.error) return jsonResp({ error: auth.error }, auth.status);
      const nf = await ghRepoFetch(`/repos/${REPO_FULL}/contents/data/notifications.json`, auth.repoToken);
      if (!nf.ok) return jsonResp({ ok: true, prefs: null });
      const store = JSON.parse(decodeBase64Utf8(nf.json.content).replace(/^\uFEFF/, '') || '{"subscribers":{}}');
      return jsonResp({ ok: true, prefs: (store.subscribers || {})[auth.user.login] || null });
    }

    if (url.pathname === '/notifications/save' && request.method === 'POST') {
      const auth = await verifyCaller(true);
      if (auth.error) return jsonResp({ error: auth.error }, auth.status);

      const body = await request.json();
      const chatId = String(body?.chatId || '').trim();
      const enabled = body?.enabled !== false;
      if (enabled && !/^-?\d{5,20}$/.test(chatId)) return jsonResp({ error: 'Некорректный Telegram Chat ID' }, 400);

      const [nf, rolesFile, cfgFile] = await Promise.all([
        ghRepoFetch(`/repos/${REPO_FULL}/contents/data/notifications.json`, auth.repoToken),
        ghRepoFetch(`/repos/${REPO_FULL}/contents/data/roles.json`, auth.repoToken),
        ghRepoFetch(`/repos/${REPO_FULL}/contents/data/config.json`, auth.repoToken),
      ]);

      const store = nf.ok ? JSON.parse(decodeBase64Utf8(nf.json.content).replace(/^\uFEFF/, '') || '{"subscribers":{}}') : { subscribers: {} };
      const rolesJson = rolesFile.ok ? JSON.parse(decodeBase64Utf8(rolesFile.json.content).replace(/^\uFEFF/, '')) : {};
      const cfgJson = cfgFile.ok ? JSON.parse(decodeBase64Utf8(cfgFile.json.content).replace(/^\uFEFF/, '')) : {};
      const caller = resolveCallerRole(rolesJson, auth.user.login);
      const mandatory = caller.roleId && Array.isArray(cfgJson?.mandatoryNotifications?.[caller.roleId])
        ? cfgJson.mandatoryNotifications[caller.roleId]
        : [];

      const events = {
        newReport: body?.events?.newReport !== false,
        newProof: body?.events?.newProof !== false,
        banDecided: body?.events?.banDecided !== false,
        newAppeal: body?.events?.newAppeal !== false,
        unbanDecided: body?.events?.unbanDecided !== false,
        externalSync: Boolean(body?.events?.externalSync || body?.events?.bedolagaSync),
        incomingRequest: body?.events?.incomingRequest !== false,
      };
      for (const mKey of mandatory) events[mKey] = true;

      store.subscribers = store.subscribers || {};
      const entry = {
        login: auth.user.login,
        enabled: mandatory.length > 0 ? true : enabled,
        chatId,
        events,
        categories: Array.isArray(body?.categories) ? body.categories.map((c) => sanitizeCategorySlug(c)) : [],
        watchedIds: Array.isArray(body?.watchedIds) ? body.watchedIds.map((x) => String(x).replace(/\D/g, '')).filter((x) => /^\d{5,15}$/.test(x)) : [],
        updatedAt: new Date().toISOString(),
      };
      store.subscribers[auth.user.login] = entry;

      const put = await ghRepoFetch(`/repos/${REPO_FULL}/contents/data/notifications.json`, auth.repoToken, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `chore(notify): save Telegram settings for @${auth.user.login}`,
          content: encodeBase64Utf8(JSON.stringify(store, null, 2) + '\n'),
          ...(nf.ok ? { sha: nf.json.sha } : {}),
          branch: 'main',
        }),
      });
      if (!put.ok) return jsonResp({ error: put.json?.message || `GitHub HTTP ${put.status}` }, 502);
      return jsonResp({ ok: true, prefs: entry });
    }

    if (url.pathname === '/notifications/test' && request.method === 'POST') {
      const auth = await verifyCaller(false);
      if (auth.error) return jsonResp({ error: auth.error }, auth.status);
      if (!env.TELEGRAM_BOT_TOKEN) {
        return jsonResp({ error: 'Секрет TELEGRAM_BOT_TOKEN не добавлен в Cloudflare Worker (основная рассылка всё равно работает через GitHub Actions).' }, 501);
      }
      const body = await request.json();
      const chatId = String(body?.chatId || '').trim();
      if (!/^-?\d{5,20}$/.test(chatId)) return jsonResp({ error: 'Некорректный Chat ID' }, 400);

      const tgRes = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          parse_mode: 'HTML',
          text: `✅ <b>Тестовое уведомление — DonMatteo Eco System — VPN Blacklist</b>\n━━━━━━━━━━━━━━━━━━━━\n👤 Аккаунт: <code>@${auth.user.login}</code>\n🔔 Подписка на уведомления работает корректно!`,
          reply_markup: { inline_keyboard: [[{ text: 'Открыть форум ↗', url: 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist/#/feed' }]] },
        }),
      });
      const tgJson = await tgRes.json().catch(() => ({}));
      if (!tgRes.ok || !tgJson.ok) {
        return jsonResp({ error: tgJson.description || 'Бот не смог отправить сообщение — убедитесь, что вы нажали /start в боте!' }, 400);
      }
      return jsonResp({ ok: true });
    }

    // 5. Delegated Role Management Endpoint
    if (url.pathname === '/admin/update-roles' && request.method === 'POST') {
      const auth = await verifyCaller(true);
      if (auth.error) return jsonResp({ error: auth.error }, auth.status);

      const rolesFile = await ghRepoFetch(`/repos/${REPO_FULL}/contents/data/roles.json`, auth.repoToken);
      if (!rolesFile.ok) return jsonResp({ error: 'Не удалось прочитать data/roles.json' }, 502);

      const currentRoles = JSON.parse(decodeBase64Utf8(rolesFile.json.content).replace(/^\uFEFF/, ''));
      const callerPerm = resolveCallerRole(currentRoles, auth.user.login);
      const body = await request.json();
      const op = String(body?.op || '');
      const ownerLower = String(currentRoles.owner || 'DonMatteoVPN').toLowerCase();

      let nextRoles = { ...currentRoles };
      let commitMsg = '';

      if (op === 'assign' || op === 'unassign') {
        const targetLogin = String(body?.targetLogin || '').replace(/^@+/, '').trim();
        const roleId = String(body?.roleId || '').toLowerCase();
        if (!targetLogin) return jsonResp({ error: 'Не указан логин пользователя' }, 400);
        if (targetLogin.toLowerCase() === ownerLower) return jsonResp({ error: 'Нельзя изменять роль владельца' }, 403);

        const nextAssignments = { ...(currentRoles.assignments || {}) };
        let existingKey = null;
        let existingRoleId = null;
        for (const [k, v] of Object.entries(nextAssignments)) {
          if (k.toLowerCase() === targetLogin.toLowerCase()) { existingKey = k; existingRoleId = String(v).toLowerCase(); break; }
        }

        if (op === 'assign') {
          if (!callerPerm.canManageRoles && !callerPerm.assignableRoles.includes(roleId) && !(body?.fromRoleRequest && callerPerm.canApproveRoleRequests && roleId !== 'admin')) return jsonResp({ error: 'У вашей роли нет права выдавать эту конкретную роль' }, 403);
          if (!callerPerm.canManageRoles && existingRoleId && !callerPerm.assignableRoles.includes(existingRoleId)) return jsonResp({ error: 'Нельзя изменять пользователя с ролью выше ваших полномочий' }, 403);
          if (existingKey) delete nextAssignments[existingKey];
          nextAssignments[targetLogin] = roleId;
          commitMsg = `chore(roles): assign ${roleId} to @${targetLogin} by @${auth.user.login}`;
        } else {
          if (!callerPerm.canManageRoles && (!existingRoleId || !callerPerm.assignableRoles.includes(existingRoleId))) return jsonResp({ error: 'У вашей роли нет права снимать эту роль' }, 403);
          if (existingKey) delete nextAssignments[existingKey];
          commitMsg = `chore(roles): unassign @${targetLogin} by @${auth.user.login}`;
        }
        nextRoles.assignments = nextAssignments;
      } else if (op === 'replace_full') {
        if (!callerPerm.canManageRoles) return jsonResp({ error: 'Только главный управляющий может изменять конструктор ролей' }, 403);
        if (!body?.rolesPayload || !Array.isArray(body.rolesPayload.roleDefinitions)) return jsonResp({ error: 'Некорректная структура ролей' }, 400);
        nextRoles = body.rolesPayload;
        nextRoles.owner = currentRoles.owner || 'DonMatteoVPN';
        commitMsg = String(body?.commitMessage || `chore(roles): update roles by @${auth.user.login}`);
      } else {
        return jsonResp({ error: 'Неизвестная операция' }, 400);
      }

      const finalPayload = syncLegacyRoleArrays(nextRoles);
      const put = await ghRepoFetch(`/repos/${REPO_FULL}/contents/data/roles.json`, auth.repoToken, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: commitMsg,
          content: encodeBase64Utf8(JSON.stringify(finalPayload, null, 2) + '\n'),
          sha: rolesFile.json.sha,
          branch: 'main',
        }),
      });
      if (!put.ok) return jsonResp({ error: put.json?.message || `GitHub HTTP ${put.status}` }, 502);
      return jsonResp({ ok: true, roles: finalPayload });
    }

    // 6. Delegated Categories, External Sources & Forum Settings Endpoint
    if (url.pathname === '/admin/update-config' && request.method === 'POST') {
      const auth = await verifyCaller(true);
      if (auth.error) return jsonResp({ error: auth.error }, auth.status);

      const [rolesFile, cfgFile] = await Promise.all([
        ghRepoFetch(`/repos/${REPO_FULL}/contents/data/roles.json`, auth.repoToken),
        ghRepoFetch(`/repos/${REPO_FULL}/contents/data/config.json`, auth.repoToken),
      ]);
      if (!rolesFile.ok || !cfgFile.ok) return jsonResp({ error: 'Не удалось прочитать конфигурацию репозитория' }, 502);

      const currentRoles = JSON.parse(decodeBase64Utf8(rolesFile.json.content).replace(/^\uFEFF/, ''));
      const currentCfg = JSON.parse(decodeBase64Utf8(cfgFile.json.content).replace(/^\uFEFF/, ''));
      const callerPerm = resolveCallerRole(currentRoles, auth.user.login);
      const body = await request.json();

      const nextCfg = { ...currentCfg };
      const createdFolders = [];

      if (body.categories !== undefined) {
        if (!callerPerm.canManageCategories) return jsonResp({ error: 'Нет прав на управление категориями' }, 403);
        if (!Array.isArray(body.categories) || !body.categories.length) return jsonResp({ error: 'Список категорий не может быть пустым' }, 400);
        const sanitized = [];
        const seen = new Set();
        for (const c of body.categories) {
          const id = sanitizeCategorySlug(c.id);
          if (seen.has(id)) continue;
          seen.add(id);
          sanitized.push({ id, icon: String(c.icon || '📎').trim().slice(0, 4) || '📎', label: String(c.label || id).trim().slice(0, 80) });
        }
        nextCfg.categories = sanitized;
        if (body.ensureFolderSlug) createdFolders.push(sanitizeCategorySlug(body.ensureFolderSlug));
      }

      if (body.externalSources !== undefined) {
        if (!callerPerm.canManageSources && !(body?.fromSourceRequest && callerPerm.canApproveSourceRequests)) return jsonResp({ error: 'Нет прав на управление внешними списками' }, 403);
        if (!Array.isArray(body.externalSources)) return jsonResp({ error: 'Некорректный список источников' }, 400);
        nextCfg.externalSources = body.externalSources.map((s) => ({
          id: sanitizeCategorySlug(s.id || 'source'),
          name: String(s.name || s.id || 'External').trim().slice(0, 80),
          url: String(s.url || '').trim(),
          repoUrl: String(s.repoUrl || '').trim(),
          format: 'auto',
          enabled: s.enabled !== false,
          system: Boolean(s.system),
        })).filter((s) => /^https?:\/\//i.test(s.url));
      }

      if (body.governance !== undefined || body.notificationBotUrl !== undefined || body.mandatoryNotifications !== undefined) {
        if (!callerPerm.canManageSettings) return jsonResp({ error: 'Нет прав на изменение настроек форума' }, 403);
        if (body.governance !== undefined) nextCfg.governance = { ...(currentCfg.governance || {}), ...(body.governance || {}) };
        if (body.notificationBotUrl !== undefined) nextCfg.notificationBotUrl = String(body.notificationBotUrl || '').trim();
        if (body.mandatoryNotifications !== undefined && typeof body.mandatoryNotifications === 'object') {
          nextCfg.mandatoryNotifications = body.mandatoryNotifications;
        }
      }

      const commitMsg = String(body.commitMessage || `chore(config): update forum config by @${auth.user.login}`);
      const put = await ghRepoFetch(`/repos/${REPO_FULL}/contents/data/config.json`, auth.repoToken, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: commitMsg,
          content: encodeBase64Utf8(JSON.stringify(nextCfg, null, 2) + '\n'),
          sha: cfgFile.json.sha,
          branch: 'main',
        }),
      });
      if (!put.ok) return jsonResp({ error: put.json?.message || `GitHub HTTP ${put.status}` }, 502);

      for (const slug of createdFolders) {
        const keepPath = `evidence/${slug}/.gitkeep`;
        const check = await ghRepoFetch(`/repos/${REPO_FULL}/contents/${keepPath}`, auth.repoToken);
        if (!check.ok) {
          await ghRepoFetch(`/repos/${REPO_FULL}/contents/${keepPath}`, auth.repoToken, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: `chore(evidence): create folder evidence/${slug}/ by @${auth.user.login}`, content: '', branch: 'main' }),
          });
        }
      }

      return jsonResp({ ok: true, config: nextCfg });
    }

    return jsonResp({ service: 'DonMatteo Eco System — VPN Blacklist Worker', version: '6.2.0', status: 'ok' });
  },
};
