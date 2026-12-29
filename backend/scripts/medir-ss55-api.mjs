// Solo sobre el PostgreSQL y Redis efímeros del job PDF.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import bcrypt from 'bcrypt';
import postgres from 'postgres';

const url = new URL(process.env.DATABASE_URL);
assert.equal(url.hostname, '127.0.0.1');
assert.equal(url.pathname, '/sigma_pdf_ci');
assert.equal(process.env.GITHUB_ACTIONS, 'true');
const db = postgres(url.href, { max: 1 });
const api = 'http://127.0.0.1:3315';
const email = 'cadenas@sigma.test';
const password = randomUUID();
try {
  const [{ id }] = await db`INSERT INTO programas(nombre,codigo) VALUES ('Ensayo de cadenas','PDFQA') RETURNING id`;
  await db`SELECT set_config('app.tenant_id',${id},false)`;
  await db`INSERT INTO programa_modulos(programa_id, modulo_clave, tenant_id, activo)
    SELECT ${id}, clave, ${id}, true FROM modulos WHERE clave IN ('inicio', 'campo', 'cadenas')
    ON CONFLICT (programa_id, modulo_clave) DO UPDATE SET activo=true`;
  const [usuario] = await db`INSERT INTO usuarios(rol_id,nombres,apellidos,email,password_hash,programa_id)
    SELECT id,'Usuario','Pruebas',${email},${await bcrypt.hash(password,10)},${id}
    FROM roles WHERE nombre='administrador' RETURNING id,rol_id`;
  await db`INSERT INTO usuario_programa_rol(usuario_id,programa_id,rol_id,activo)
    VALUES (${usuario.id},${id},${usuario.rol_id},true) ON CONFLICT DO NOTHING`;
  const [cliente] = await db`INSERT INTO clientes(razon_social,programa_id) VALUES ('Cliente de prueba',${id}) RETURNING id`;
  const [sede] = await db`INSERT INTO sedes_mineras(nombre,programa_id) VALUES ('Sede de prueba',${id}) RETURNING id`;
  const [proyecto] = await db`INSERT INTO proyectos(nombre,cliente_id,sede_minera_id,programa_id,fecha_inicio,fecha_fin)
    VALUES ('Proyecto QA',${cliente.id},${sede.id},${id},'2026-01-01','2026-12-31') RETURNING id`;
  const [agente] = await db`INSERT INTO agentes_monitoreo(nombre,clave,programa_id)
    VALUES ('Dosimetría','dosimetria-qa',${id}) RETURNING id`;
  await db`INSERT INTO fichas_monitoreo(proyecto_id,agente_id,fecha_campo,hora_inicio,hora_fin,unidad,estado,nombre_evaluado,puesto_evaluado,datos_agente)
    SELECT ${proyecto.id},${agente.id},'2026-03-10','07:00','15:00','dB','aprobada','Prueba ' || n,'Operador','{}'::jsonb
    FROM generate_series(1,30) n`;
  const post = (ruta, body, cookie = '') => fetch(api + ruta, {
    method:'POST', headers:{ 'Content-Type':'application/json', Cookie:cookie }, body:JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  const login = await post('/auth/login', {email,password});
  assert.equal(login.status,200);
  const cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  assert.ok(cookie);
  const ids = new Set();
  for (let i = 0; i < 20; i++) {
    const r = await post('/cadenas-custodia/generar', {
      proyectoId:proyecto.id, agenteId:agente.id, periodoInicio:'2026-03-01', periodoFin:'2026-03-31',
    }, cookie);
    const cadena = await r.json();
    assert.equal(r.status,201, JSON.stringify(cadena.message));
    assert.ok(cadena.id);
    ids.add(cadena.id);
  }
  assert.equal(ids.size,20);
  const [total] = await db`SELECT count(*)::int AS n FROM cadenas_custodia
    WHERE proyecto_id=${proyecto.id} AND hash_documento IS NOT NULL`;
  assert.equal(total.n,20);
  await writeFile('docs/evidencias/SS-55_cadenas.json',JSON.stringify({cadenas:total.n, fichasPorCadena:30}));
} finally {
  await db.end();
}
