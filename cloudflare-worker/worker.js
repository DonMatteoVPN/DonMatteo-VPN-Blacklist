/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — OAuth, Repo Evidence Upload & Delegated Role Governance Worker
 *  Version: 4.3.0
 *
 *  Environment Variables / Secrets:
 *    GITHUB_CLIENT_ID      — Client ID из GitHub OAuth App
 *    GITHUB_CLIENT_SECRET  — Client Secret из GitHub OAuth App (Secret)
 *    ALLOWED_ORIGIN        — https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist
 *    GITHUB_REPO_TOKEN     — PAT с правом Contents: Read & Write на DonMatteoVPN/DonMatteo-VPN-Blacklist
 *                            (нужен для загрузки пруфов и делегированных прав модераторов/ролей)
 * ============================================================================
 */
const REPO_FULL = 'DonMatteoVPN/DonMatteo-VPN-Blacklist';
const DEFAULT_ROLE_DEFS = [
  { id: 'admin', name: 'Главный управляющий', icon: '👑', color: '#ef4444', voteWeight: 3, canDecideBans: true, canManageRoles: true, canManageCategories: true, canManageSettings: true, assignableRoles: [], system: true },
  { id: 'moderator', name: 'Модератор / Судья', icon: '🛡', color: '#f97316', voteWeight: 2, canDecideBans: true, canManageRoles: false, canManageCategories: false, canManageSettings: false, assignableRoles: ['trusted'], system: true },
  { id: 'trusted', name: 'Верифицированный админ VPN', icon: '⭐', color: '#a855f7', voteWeight: 3, canDecideBans: false, canManageRoles: false, canManageCategories: false, canManageSettings: false, assignableRoles: [], system: true },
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
      'User-Agent': 'DonMatteo-VPN-Blacklist-Worker/4.3.0',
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
      isOwner: true,
      roleId: 'admin',
      canManageRoles: true,
      canManageCategories: true,
      canManageSettings: true,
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
    return { isOwner: false, roleId: null, canManageRoles: false, canManageCategories: false, canManageSettings: false, assignableRoles: [] };
  }

  return {
    isOwner: false,
    roleId: def.id,
    canManageRoles: Boolean(def.canManageRoles),
    canManageCategories: Boolean(def.canManageCategories || def.canManageRoles),
    canManageSettings: Boolean(def.canManageSettings || def.canManageRoles),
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
    const allowedOrigin = (env.ALLOWED_ORIGIN || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist').replace(/\/$/, '');

    const corsHeaders = {
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };

    const jsonResp = (obj, status = 200) =>
      new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });

    // 1. GitHub OAuth Login
    if (url.pathname === '/login') {
      const authUrl = new URL('https://github.com/login/oauth/authorize');
      authUrl.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
      authUrl.searchParams.set('redirect_uri', `${url.origin}/callback`);
      authUrl.searchParams.set('scope', 'public_repo read:user');
      authUrl.searchParams.set('state', crypto.randomUUID());
      return Response.redirect(authUrl.toString(), 302);
    }

    // 2. GitHub OAuth Callback
    if (url.pathname === '/callback') {
      const code = url.searchParams.get('code');
      if (!code) return new Response('Missing OAuth code', { status: 400 });
      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: env.GITHUB_CLIENT_ID,
          client_secret: env.GITHUB_CLIENT_SECRET,
          code,
        }),
      });
      const tokenData = await tokenRes.json();
      if (!tokenData.access_token) {
        return new Response('OAuth error: ' + (tokenData.error_description || 'unknown'), { status: 400 });
      }
      return Response.redirect(`${allowedOrigin}/#oauth_token=${encodeURIComponent(tokenData.access_token)}`, 302);
    }

    // Helper for authenticated endpoints
    async function verifyCaller() {
      const authHeader = request.headers.get('Authorization') || '';
      if (!authHeader.startsWith('Bearer ')) return { error: 'Unauthorized', status: 401 };
      const uRes = await fetch('https://api.github.com/user', {
        headers: { Authorization: authHeader, 'User-Agent': 'DonMatteo-VPN-Blacklist-Worker/4.3.0' },
      });
      if (!uRes.ok) return { error: 'Invalid GitHub token', status: 401 };
      const user = await uRes.json();
      if (!env.GITHUB_REPO_TOKEN) return { error: 'GITHUB_REPO_TOKEN не задан в Cloudflare Worker', status: 501 };
      return { user, repoToken: env.GITHUB_REPO_TOKEN };
    }

    // 3. Upload Evidence Directly to Repository
    if (url.pathname === '/upload-evidence' && request.method === 'POST') {
      const auth = await verifyCaller();
      if (auth.error) return jsonResp({ error: auth.error }, auth.status);

      const body = await request.json();
      const tgId = String(body?.telegramId || '').replace(/\D/g, '');
      if (!/^\d{5,15}$/.test(tgId)) return jsonResp({ error: 'Invalid telegramId' }, 400);

      const category = sanitizeCategorySlug(body?.category || 'other');
      const cleanUser = sanitizeSegment(String(body?.username || '').replace(/^@+/, ''), '');
      const userFolder = cleanUser ? `${tgId}_${cleanUser}` : tgId;
      const rawB64 = String(body?.contentBase64 || '').replace(/^data:[^;]+;base64,/, '');
      if (!rawB64 || rawB64.length > 14 * 1024 * 1024) return jsonResp({ error: 'File empty or >10MB' }, 400);

      const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
      const safeName = sanitizeFileName(body?.fileName || 'proof.png');
      const repoPath = `evidence/${category}/${userFolder}/${stamp}_${safeName}`;

      const put = await ghRepoFetch(`/repos/${REPO_FULL}/contents/${repoPath}`, auth.repoToken, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `evidence(${category}): add ${safeName} for ${userFolder} by @${auth.user.login}`,
          content: rawB64,
          branch: 'main',
        }),
      });
      if (!put.ok) return jsonResp({ error: put.json?.message || `GitHub HTTP ${put.status}` }, 502);

      return jsonResp({
        ok: true,
        path: repoPath,
        rawUrl: `https://raw.githubusercontent.com/${REPO_FULL}/main/${repoPath}`,
        folderUrl: `https://github.com/${REPO_FULL}/tree/main/evidence/${category}/${userFolder}`,
      });
    }

    // 4. Delegated Role Assignment & Role Constructor Endpoint
    if (url.pathname === '/admin/update-roles' && request.method === 'POST') {
      const auth = await verifyCaller();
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
          if (!callerPerm.canManageRoles && !callerPerm.assignableRoles.includes(roleId)) {
            return jsonResp({ error: 'У вашей роли нет права выдавать эту конкретную роль' }, 403);
          }
          if (!callerPerm.canManageRoles && existingRoleId && !callerPerm.assignableRoles.includes(existingRoleId)) {
            return jsonResp({ error: 'Нельзя изменять пользователя с ролью выше ваших полномочий' }, 403);
          }
          if (existingKey) delete nextAssignments[existingKey];
          nextAssignments[targetLogin] = roleId;
          commitMsg = `chore(roles): assign ${roleId} to @${targetLogin} by @${auth.user.login}`;
        } else {
          if (!callerPerm.canManageRoles && (!existingRoleId || !callerPerm.assignableRoles.includes(existingRoleId))) {
            return jsonResp({ error: 'У вашей роли нет права снимать эту роль' }, 403);
          }
          if (existingKey) delete nextAssignments[existingKey];
          commitMsg = `chore(roles): unassign @${targetLogin} by @${auth.user.login}`;
        }
        nextRoles.assignments = nextAssignments;
      } else if (op === 'replace_full') {
        if (!callerPerm.canManageRoles) {
          return jsonResp({ error: 'Только главный управляющий может изменять конструктор ролей' }, 403);
        }
        if (!body?.rolesPayload || !Array.isArray(body.rolesPayload.roleDefinitions)) {
          return jsonResp({ error: 'Некорректная структура ролей' }, 400);
        }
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

    // 5. Delegated Categories & Forum Settings Endpoint
    if (url.pathname === '/admin/update-config' && request.method === 'POST') {
      const auth = await verifyCaller();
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
        if (!callerPerm.canManageCategories) return jsonResp({ error: 'У вашей роли нет прав на управление категориями' }, 403);
        if (!Array.isArray(body.categories) || !body.categories.length) return jsonResp({ error: 'Список категорий не может быть пустым' }, 400);
        const sanitized = [];
        const seen = new Set();
        for (const c of body.categories) {
          const id = sanitizeCategorySlug(c.id);
          if (seen.has(id)) continue;
          seen.add(id);
          sanitized.push({
            id,
            icon: String(c.icon || '📎').trim().slice(0, 4) || '📎',
            label: String(c.label || id).trim().slice(0, 80),
          });
        }
        nextCfg.categories = sanitized;
        if (body.ensureFolderSlug) {
          createdFolders.push(sanitizeCategorySlug(body.ensureFolderSlug));
        }
      }

      if (body.governance !== undefined) {
        if (!callerPerm.canManageSettings) return jsonResp({ error: 'У вашей роли нет прав на изменение настроек форума' }, 403);
        nextCfg.governance = { ...(currentCfg.governance || {}), ...(body.governance || {}) };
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

      // Create evidence/<slug>/.gitkeep in repo so folder immediately appears on GitHub!
      for (const slug of createdFolders) {
        const keepPath = `evidence/${slug}/.gitkeep`;
        const check = await ghRepoFetch(`/repos/${REPO_FULL}/contents/${keepPath}`, auth.repoToken);
        if (!check.ok) {
          await ghRepoFetch(`/repos/${REPO_FULL}/contents/${keepPath}`, auth.repoToken, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: `chore(evidence): create category folder evidence/${slug}/ by @${auth.user.login}`,
              content: '',
              branch: 'main',
            }),
          });
        }
      }

      return jsonResp({ ok: true, config: nextCfg });
    }

    return jsonResp({
      service: 'DonMatteo Eco System — VPN Blacklist OAuth, Evidence & Delegated Governance Worker',
      version: '4.3.0',
      status: 'ok',
    });
  },
};
