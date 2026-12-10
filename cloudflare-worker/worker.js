/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — GitHub OAuth & Direct Repository Evidence Upload Worker
 * ============================================================================
 */
const ALLOWED_CATEGORIES = new Set(['sharing', 'reselling', 'fraud', 'scanning', 'spam', 'other', 'appeals']);

function sanitizeSegment(raw, fallback) {
  const clean = String(raw || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  return clean || fallback;
}

function sanitizeFileName(rawName, fallbackExt = '.png') {
  const base = String(rawName || 'proof').replace(/^.*[\\/]/, '').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80);
  return base || `proof${fallbackExt}`;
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

    if (url.pathname === '/upload-evidence' && request.method === 'POST') {
      const authHeader = request.headers.get('Authorization') || '';
      if (!authHeader.startsWith('Bearer ')) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const userCheck = await fetch('https://api.github.com/user', {
        headers: { Authorization: authHeader, 'User-Agent': 'DonMatteo-VPN-Blacklist-Worker' },
      });
      if (!userCheck.ok) {
        return new Response(JSON.stringify({ error: 'Invalid GitHub token' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const ghUser = await userCheck.json();

      const repoToken = env.GITHUB_REPO_TOKEN || '';
      if (!repoToken) {
        return new Response(JSON.stringify({ error: 'Repo upload token not configured' }), {
          status: 501,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const body = await request.json();
      const tgId = String(body?.telegramId || '').replace(/\D/g, '');
      if (!/^\d{5,15}$/.test(tgId)) {
        return new Response(JSON.stringify({ error: 'Invalid telegramId' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const rawCat = String(body?.category || 'other').toLowerCase();
      const category = ALLOWED_CATEGORIES.has(rawCat) ? rawCat : 'other';
      const cleanUser = sanitizeSegment(String(body?.username || '').replace(/^@+/, ''), '');
      const userFolder = cleanUser ? `${tgId}_${cleanUser}` : tgId;
      const rawB64 = String(body?.contentBase64 || '').replace(/^data:[^;]+;base64,/, '');

      if (!rawB64 || rawB64.length > 14 * 1024 * 1024) {
        return new Response(JSON.stringify({ error: 'File empty or exceeds 10 MB' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
      const safeName = sanitizeFileName(body?.fileName || 'proof.png');
      const repoPath = `evidence/${category}/${userFolder}/${stamp}_${safeName}`;
      const repoFull = 'DonMatteoVPN/DonMatteo-VPN-Blacklist';

      const putRes = await fetch(`https://api.github.com/repos/${repoFull}/contents/${repoPath}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${repoToken}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'User-Agent': 'DonMatteo-VPN-Blacklist-Worker',
        },
        body: JSON.stringify({
          message: `evidence(${category}): add ${safeName} for ${userFolder} by @${ghUser.login}`,
          content: rawB64,
          branch: 'main',
        }),
      });

      const putData = await putRes.json();
      if (!putRes.ok) {
        return new Response(JSON.stringify({ error: putData?.message || `GitHub HTTP ${putRes.status}` }), {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({
        ok: true,
        path: repoPath,
        rawUrl: `https://raw.githubusercontent.com/${repoFull}/main/${repoPath}`,
        folderUrl: `https://github.com/${repoFull}/tree/main/evidence/${category}/${userFolder}`,
      }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({
      service: 'DonMatteo Eco System — VPN Blacklist OAuth & Repo Evidence Worker',
      version: '3.0.0',
      status: 'ok',
    }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  },
};
