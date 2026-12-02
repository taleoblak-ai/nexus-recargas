const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  try {
    const url = new URL(request.url);
    let rawId = url.searchParams.get('id') || url.searchParams.get('playerId') || '';

    if (!rawId && request.method === 'POST') {
      try {
        const parsedBody = await request.json();
        rawId = parsedBody.id || parsedBody.playerId || parsedBody.player_id || '';
      } catch (_) {}
    }

    const playerId = String(rawId || '').replace(/\D+/g, '').trim();
    if (!playerId || playerId.length < 5) {
      return new Response(
        JSON.stringify({ ok: false, nickname: '', error: 'Player ID inválido' }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const apiKey = String(env.CENTRAL_ONE_API_KEY || '').trim();
    if (!apiKey) {
      return new Response(
        JSON.stringify({ ok: false, nickname: '', error: 'Falta CENTRAL_ONE_API_KEY en Cloudflare' }),
        { status: 500, headers: CORS_HEADERS }
      );
    }

    const endpoint = String(
      env.CENTRAL_ONE_VALIDATE_URL || 'https://portal.centraloneglobal.com/api/v1/player/validate'
    ).trim();

    const productId = String(env.CENTRAL_ONE_PRODUCT_ID || 'freefire').trim();

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        product_id: productId,
        target_payload: {
          player_id: playerId,
          playerId: playerId,
        },
      }),
    });

    const text = await response.text();
    let data = {};
    try {
      data = JSON.parse(text);
    } catch (_) {
      data = { raw: text };
    }

    const nested = data && typeof data.data === 'object' && data.data ? data.data : {};
    const playerObj = data && typeof data.player === 'object' && data.player ? data.player : {};

    const rawNick =
      data.nickname ||
      data.nick ||
      data.player_name ||
      data.username ||
      nested.nickname ||
      nested.nick ||
      nested.player_name ||
      nested.username ||
      playerObj.nickname ||
      playerObj.nick ||
      playerObj.player_name ||
      playerObj.username ||
      '';

    const nickname = String(rawNick || '').trim().toLowerCase();

    return new Response(
      JSON.stringify({
        ok: Boolean(response.ok && nickname),
        nickname,
        playerId,
        data,
      }),
      { status: response.ok ? 200 : response.status, headers: CORS_HEADERS }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        nickname: '',
        error: (err && err.message) || 'Error interno al consultar jugador',
      }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
}