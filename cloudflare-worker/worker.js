/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — GitHub OAuth & Evidence Upload Worker (Cloudflare)
 *  Free Tier: 100,000 requests/day
 *
 *  Environment Variables / Secrets in Cloudflare Dashboard:
 *    GITHUB_CLIENT_ID      — Client ID из GitHub OAuth App
 *    GITHUB_CLIENT_SECRET  — Client Secret из GitHub OAuth App (Secret)
 *    ALLOWED_ORIGIN        — https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist
 *    IMGBB_API_KEY         — (опционально) бесплатный ключ с api.imgbb.com
 * ============================================================================
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const allowedOrigin = (env.ALLOWED_ORIGIN || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist').replace(/\/$/, '');

    const corsHeaders = {
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (url.pathname === '/login') {
      const state = crypto.randomUUID();
      const authUrl = new URL('https://github.com/login/oauth/authorize');
      authUrl.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
      authUrl.searchParams.set('redirect_uri', `${url.origin}/callback`);
      authUrl.searchParams.set('scope', 'public_repo read:user');
      authUrl.searchParams.set('state', state);
      return Response.redirect(authUrl.toString(), 302);
    }

    if (url.pathname === '/callback') {
      const code = url.searchParams.get('code');
      if (!code) {
        return new Response('Missing OAuth code', { status: 400 });
      }

      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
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

      return Response.redirect(
        `${allowedOrigin}/#oauth_token=${encodeURIComponent(tokenData.access_token)}`,
        302
      );
    }

    if (url.pathname === '/upload' && request.method === 'POST') {
      if (!env.IMGBB_API_KEY) {
        return new Response(JSON.stringify({ error: 'Image upload not configured' }), {
          status: 501,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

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

      const body = await request.json();
      if (!body || typeof body.imageBase64 !== 'string') {
        return new Response(JSON.stringify({ error: 'Missing imageBase64' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const form = new FormData();
      form.append('image', body.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, ''));

      const uploadRes = await fetch(`https://api.imgbb.com/1/upload?key=${env.IMGBB_API_KEY}`, {
        method: 'POST',
        body: form,
      });
      const uploadData = await uploadRes.json();

      if (!uploadData.success || !uploadData.data?.url) {
        return new Response(JSON.stringify({ error: 'Upload failed' }), {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ url: uploadData.data.url }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(
      JSON.stringify({ service: 'DonMatteo Eco System — VPN Blacklist OAuth Worker', status: 'ok' }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  },
};
