const { readFileSync, writeFileSync } = require('node:fs');
const env = readFileSync('C:/Proyectos/Sigma/backend/.env', 'utf8');
const sql = require('C:/Proyectos/Sigma/backend/node_modules/postgres')(env.match(/^DATABASE_URL=(.+)$/m)[1].trim(), { onnotice: () => {} });
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)[1];
(async () => {
  let [ajeno] = await sql`select a.id, a.nombre from agentes_monitoreo a join programas p on p.id = a.programa_id where p.codigo = 'SM' limit 1`;
  const r = await fetch('http://localhost:3001/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.211' }, body: JSON.stringify({ email: 'minsur.admin@local.test', password: CLAVE }) });
  const cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const h = { cookie, 'content-type': 'application/json' };
  const out = { agenteDeSM: ajeno ?? 'SM no tiene agentes en local' };
  if (ajeno) {
    const p = await fetch('http://localhost:3001/monitoreo/base-datos/exportaciones', { method: 'POST', headers: h, body: JSON.stringify({ agenteId: ajeno.id }) });
    out.solicitarConAgenteDeSM = { status: p.status, cuerpo: await p.json() };
    const c = await fetch(`http://localhost:3001/monitoreo/base-datos/columnas/${ajeno.id}`, { method: 'PUT', headers: h, body: JSON.stringify({ columnas: ['nombreTrabajador'] }) });
    out.configurarColumnasAgenteDeSM = { status: c.status, cuerpo: await c.json() };
    if (out.solicitarConAgenteDeSM.cuerpo?.id) { await new Promise((s) => setTimeout(s, 3000)); const [e] = await sql`select estado, filas, error, tenant_id from exportaciones_excel where id = ${out.solicitarConAgenteDeSM.cuerpo.id}`; out.solicitarConAgenteDeSM.enBase = e; }
  }
  console.log(JSON.stringify(out, null, 1)); writeFileSync(process.argv[2], JSON.stringify(out, null, 2)); await sql.end();
})();
