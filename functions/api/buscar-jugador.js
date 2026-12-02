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

    // MODO CATÁLOGO: Si pones ?catalogo=1 en la URL, te muestra los productos reales de Central One
    if (url.searchParams.get('catalogo') === '1') {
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

    // MODO BUSCAR JUGADOR NORMAL
    const playerId = String(
      url.searchParams.get('id') ||
      url.searchParams.get('playerId') ||
      url.searchParams.get('player_id') ||
      ''
    ).replace(/\D+/g, '').trim();

    if (!playerId) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Falta el ID del jugador' }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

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
      env.CENTRAL_ONE_VALIDATE_URL || 'https://portal.centraloneglobal.com/api/v1/targets/validate'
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
          playerId,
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