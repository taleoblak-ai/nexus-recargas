const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

function normalizePaymentKey(methodRaw, referenceRaw) {
  const method = String(methodRaw || '').trim().toLowerCase().includes('bin')
    ? 'bn'
    : 'pm';
  const cleanRef = String(referenceRaw || '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
  return `${method}:${cleanRef}`;
}

async function getStoredPayment(env, key) {
  if (env.USED_PAYMENTS && typeof env.USED_PAYMENTS.get === 'function') {
    const raw = await env.USED_PAYMENTS.get(key);
    return raw ? JSON.parse(raw) : null;
  }
  return null;
}

async function setStoredPayment(env, key, payload) {
  if (env.USED_PAYMENTS && typeof env.USED_PAYMENTS.put === 'function') {
    await env.USED_PAYMENTS.put(key, JSON.stringify(payload));
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const apiKey = String(env.CENTRAL_ONE_API_KEY || '').trim();
    if (!apiKey) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Falta CENTRAL_ONE_API_KEY en Cloudflare' }),
        { status: 500, headers: CORS_HEADERS }
      );
    }

    const body = await request.json().catch(() => ({}));
    const playerId = String(body.playerId || body.player_id || '').replace(/\D+/g, '').trim();
    const productId = String(body.productId || body.product_id || env.CENTRAL_ONE_PRODUCT_ID || '').trim();
    const reference = String(body.reference || '').trim();
    const paymentMethod = String(body.paymentMethod || body.payment_method || '').trim();
    const quantity = Math.max(1, Number(body.quantity || 1));

    if (!playerId) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Falta el Player ID de Free Fire' }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    if (!productId) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Falta el product_id del paquete' }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    if (reference.length < 5) {
      return new Response(
        JSON.stringify({ ok: false, error: 'La referencia o ID de Binance no es válida' }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const paymentKey = normalizePaymentKey(paymentMethod, reference);
    const existing = await getStoredPayment(env, paymentKey);

    if (existing) {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'duplicate_reference',
          error: 'Esta referencia o ID de Binance ya fue utilizada anteriormente',
          previousOrder: existing,
        }),
        { status: 409, headers: CORS_HEADERS }
      );
    }

    // Retiene / marca la referencia en proceso antes de solicitar la orden a Central One
    const heldRecord = {
      key: paymentKey,
      reference,
      paymentMethod: paymentMethod || 'no_especificado',
      playerId,
      productId,
      status: 'processing',
      createdAt: new Date().toISOString(),
    };
    await setStoredPayment(env, paymentKey, heldRecord);

    // Aquí iría la verificación automática contra API de Binance / conciliación de Pago Móvil
    // antes de liberar la llamada a Central One.

    const orderUrl = String(
      env.CENTRAL_ONE_ORDER_URL || 'https://portal.centraloneglobal.com/api/v1/orders'
    ).trim();

    const externalReferenceCode = `NX-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const orderRes = await fetch(orderUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        reference_code: externalReferenceCode,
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

    const text = await orderRes.text();
    let data = {};
    try {
      data = JSON.parse(text);
    } catch (_) {
      data = { raw: text };
    }

    if (!orderRes.ok) {
      // Libera la retención si Central One rechazó la orden antes de completarla
      if (env.USED_PAYMENTS && typeof env.USED_PAYMENTS.delete === 'function') {
        await env.USED_PAYMENTS.delete(paymentKey);
      }
      return new Response(
        JSON.stringify({
          ok: false,
          error: data?.error?.message || data?.message || 'Central One rechazó la orden',
          data,
        }),
        { status: orderRes.status, headers: CORS_HEADERS }
      );
    }

    await setStoredPayment(env, paymentKey, {
      ...heldRecord,
      status: 'completed',
      orderId: data?.order?.id || data?.id || externalReferenceCode,
      completedAt: new Date().toISOString(),
    });

    return new Response(
      JSON.stringify({
        ok: true,
        referenceCode: externalReferenceCode,
        data,
      }),
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: (err && err.message) || 'Error interno al procesar la recarga',
      }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
}