// QA HU-48: bloquea la salida a Internet del API (la IA responde 500) para medir sin gastar ni enviar datos a ningún proveedor.
const orig = global.fetch;
global.fetch = async (u, o) => {
  const url = String(u?.url ?? u);
  if (/localhost|127\.0\.0\.1|\[::1\]/.test(url)) return orig(u, o);
  return new Response('{"error":"mock QA: sin salida a Internet"}', { status: 500, headers: { 'content-type': 'application/json' } });
};
