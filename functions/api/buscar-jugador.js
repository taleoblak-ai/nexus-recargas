const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet(context) {
  const { request, env } = context;

  try {
    const apiKey = String(env.CENTRAL_ONE_API_KEY || '').trim();
    if (!apiKey) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Falta CENTRAL_ONE_API_KEY en Cloudflare' }),
        { status: 500, headers: CORS_HEADERS }
      );
    }

    const url = new URL(request.url);
    const playerId = String(
      url.searchParams.get('id') ||
      url.searchParams.get('playerId') ||
      url.searchParams.get('player_id') ||
      ''
    ).replace(/\D+/g, '').trim();

    // Si NO mandas un ID de jugador, te muestra el catálogo real de Central One
    if (!playerId) {
      const catRes = await fetch('https://portal.centraloneglobal.com/api/v1/catalog', {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
      });
      const catText = await catRes.text();
      return new Response(catText, {
        status: catRes.status,
        headers: CORS_HEADERS,
      });
    }

    // Si SÍ mandas ?id=..., valida el jugador en POST /api/v1/player/validate
    const productId = String(
      url.searchParams.get('productId') ||
      url.searchParams.get('product_id') ||
      env.CENTRAL_ONE_PRODUCT_ID ||
      ''
    ).trim();

    if (!productId) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Falta CENTRAL_ONE_PRODUCT_ID en Cloudflare' }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const validateUrl = String(
      env.CENTRAL_ONE_VALIDATE_URL || 'https://portal.centraloneglobal.com/api/v1/player/validate'
    ).trim();

    const res = await fetch(validateUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        product_id: productId,
        target_payload: {
          player_id: playerId,
        },
      }),
    });

    const text = await res.text();
    let data = {};
    try {
      data = JSON.parse(text);
    } catch (_) {
      data = { raw: text };
    }

    const nickname =
      data?.nickname ||
      data?.player_name ||
      data?.name ||
      data?.data?.nickname ||
      data?.data?.player_name ||
      data?.target?.nickname ||
      '';

    return new Response(
      JSON.stringify({
        ok: res.ok,
        playerId,
        nickname,
        data,
      }),
      { status: res.ok ? 200 : res.status, headers: CORS_HEADERS }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: (err && err.message) || 'Error interno al consultar jugador',
      }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
}