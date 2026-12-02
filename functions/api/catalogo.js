export async function onRequestGet(context) {
  const apiKey = String(context.env.CENTRAL_ONE_API_KEY || '').trim();
  if (!apiKey) {
    return new Response(JSON.stringify({ ok: false, error: 'Falta CENTRAL_ONE_API_KEY' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const res = await fetch('https://portal.centraloneglobal.com/api/v1/catalog', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
  });

  const text = await res.text();
  return new Response(text, {
    status: res.status,
    headers: { 'Content-Type': 'application/json' },
  });
}