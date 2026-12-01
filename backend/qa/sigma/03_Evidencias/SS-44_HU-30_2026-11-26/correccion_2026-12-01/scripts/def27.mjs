// SS-44 · retest DEF-27 (SS-276 / CP-240) y DEF-28 (SS-277 / CP-237) sobre la corrección.
import { createHash, randomBytes } from 'node:crypto';
import { login, http, bd, registrador } from './lib.mjs';
const { chk, guardar } = registrador(process.env.FASE || 'fix_def27');
const sql = bd();
const o = await login('owner@sigma.pe');
const idB = (await sql`SELECT id FROM programas WHERE codigo='QAHU46B'`)[0].id;
const rolSup = (await sql`SELECT id FROM roles WHERE nombre='supervisor'`)[0].id;
const rutaB = `/organizaciones/${idB}`;
await sql`UPDATE organizaciones SET suspendida_en=NULL, motivo_suspension=NULL, suspendida_por=NULL, plan='profesional' WHERE id=${idB}`;
await sql`DELETE FROM invitaciones_organizacion WHERE email LIKE '%.def27@qa-hu46.example.com'`;
await sql`DELETE FROM usuarios WHERE email LIKE '%.def27@qa-hu46.example.com'`.catch((e) => console.log('limpieza usuarios', e.message));
const nueva = async (email) => {
  const token = randomBytes(32).toString('base64url');
  await sql`INSERT INTO invitaciones_organizacion (tenant_id, email, rol_id, token_hash, expira_en)
            VALUES (${idB}, ${email}, ${rolSup}, ${createHash('sha256').update(token).digest('hex')}, now() + interval '2 days')`;
  return token;
};
const cuentas = async () => (await sql`SELECT count(*)::int n FROM usuarios WHERE email LIKE '%.def27@qa-hu46.example.com'`)[0].n;
const R = Date.now().toString(36);
const clave = 'Qa-' + randomBytes(9).toString('base64url') + '9!';
const alta = (token) => ({ token, nombres: 'QA', apellidos: 'Def Veintisiete', contrasena: clave });

const t1 = await nueva(`inv1${R}.def27@qa-hu46.example.com`);
const c0 = await http(null, 'POST', '/auth/invitaciones/consultar', { token: t1 });
chk('F27-1', 'con B activa la invitación vigente se consulta (200)', c0.status === 200, c0.status);
const su = await http(o, 'POST', rutaB + '/suspender', { motivo: 'QA DEF-27: suspensión de prueba' });
chk('F27-2', 'el owner suspende B (200)', su.status === 200 && su.datos.estado === 'suspendido', su.status);
const c1 = await http(null, 'POST', '/auth/invitaciones/consultar', { token: t1 });
chk('F27-3', 'con B suspendida, consultar la invitación responde 400 «invitación no válida»', c1.status === 400, c1.status + ' ' + JSON.stringify(c1.datos?.message));
const n0 = await cuentas();
const a1 = await http(null, 'POST', '/auth/invitaciones/aceptar', alta(t1));
const n1 = await cuentas();
const usada = (await sql`SELECT consumida_en FROM invitaciones_organizacion WHERE email=${"inv1" + R + ".def27@qa-hu46.example.com"}`)[0].consumida_en;
chk('F27-4', 'CP-240: con B suspendida, aceptar responde 400 y no crea la cuenta ni gasta la invitación', a1.status === 400 && n1 === n0 && !usada, `${a1.status} ${JSON.stringify(a1.datos?.message)}; cuentas ${n0}→${n1}; consumida ${usada}`);
const e1 = await http(o, 'POST', '/usuarios/invitaciones', { email: `inv2${R}.def27@qa-hu46.example.com`, rol: 'supervisor', programa: 'QAHU46B' }, { 'x-programa': 'QAHU46B' });
chk('F27-5', 'con B suspendida, el owner tampoco puede emitir una invitación nueva (400 «suspendida»)', e1.status === 400 && /suspendida/.test(JSON.stringify(e1.datos)), e1.status + ' ' + JSON.stringify(e1.datos?.message));
const re = await http(o, 'POST', rutaB + '/reactivar', { motivo: 'QA DEF-27: fin de la prueba' });
chk('F27-6', 'el owner reactiva B (200)', re.status === 200, re.status);
const a2 = await http(null, 'POST', '/auth/invitaciones/aceptar', alta(t1));
const n2 = await cuentas();
chk('F27-7', 'reactivada B, la misma invitación (que no se gastó) se acepta (204) y crea la cuenta', a2.status === 204 && n2 === n0 + 1, `${a2.status} ${JSON.stringify(a2.datos?.message ?? '')}; cuentas ${n0}→${n2}`);
const l = await http(null, 'POST', '/auth/login', { email: `inv1${R}.def27@qa-hu46.example.com`, password: clave });
chk('F27-8', 'la cuenta nueva entra con normalidad (200)', l.status === 200, l.status);


guardar(); await sql.end();
