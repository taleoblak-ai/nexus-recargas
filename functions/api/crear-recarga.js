const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Idempotency-Key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    let payload = {};
    try {
      payload = await request.json();
    } catch (_) {
      return new Response(
        JSON.stringify({ ok: false, error: 'JSON de pedido inválido' }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const playerId = String(payload.playerId || payload.player_id || '')
      .replace(/\D+/g, '')
      .trim();
    const productId = String(
      payload.productId || payload.product_id || env.CENTRAL_ONE_PRODUCT_ID || ''
    ).trim();
    const quantity = Math.max(1, Number.parseInt(payload.quantity, 10) || 1);
    const idempotencyKey = String(payload.idempotencyKey || crypto.randomUUID()).trim();

    const apiKey = String(env.CENTRAL_ONE_API_KEY || '').trim();
    if (!apiKey) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Falta CENTRAL_ONE_API_KEY en Cloudflare' }),
        { status: 500, headers: CORS_HEADERS }
      );
    }

    if (!playerId || !productId) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Faltan playerId o productId' }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const endpoint = String(
      env.CENTRAL_ONE_ORDERS_URL || 'https://portal.centraloneglobal.com/api/v1/orders'
    ).trim();

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({
        items: [
          {
            product_id: productId,
            quantity,
            target_payload: {
              player_id: playerId,
            },
          },
        ],
      }),
    });

    const text = await res.text();
    let data = {};
    try {
      data = JSON.parse(text);
    } catch (_) {
      data = { raw: text };
    }

    return new Response(
      JSON.stringify({
        ok: res.ok,
        idempotencyKey,
        data,
      }),
      { status: res.ok ? 200 : res.status, headers: CORS_HEADERS }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: (err && err.message) || 'Error interno al crear recarga',
      }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
}