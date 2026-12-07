/**
 * SS-273 · QA del endurecimiento del login (OBS-151, OBS-153).
 *   CP-230  el tiempo de respuesta no delata si el correo existe.
 *   CP-228  cada cambio de contraseña deja una fila en auditoria_acciones.
 * Arranca la aplicación real contra una base de PRUEBA ya sembrada con
 * `npm run test:ht22` (usa su administrador del tenant A) y mide por HTTP.
 *
 *   SIGMA_APP_DB_PASSWORD=… DATABASE_URL_ADMIN=postgres://…/sigma_xxx_test \
 *     npx ts-node scripts/qa-ss273-login.ts [--muestras=12]
 * Salida 0 = todo correcto, 1 = algún criterio falla.
 */
import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { hash } from 'bcrypt';
import postgres from 'postgres';
import request from 'supertest';

const MUESTRAS = Number(
  process.argv.find((a) => a.startsWith('--muestras='))?.split('=')[1] ?? 12,
);
const UMBRAL_MS = 50;
const admin = process.env.DATABASE_URL_ADMIN!;
if (!admin || !/test/i.test(admin)) throw new Error('Usa una base de prueba (con «test» en el nombre).');
const clave = process.env.SIGMA_APP_DB_PASSWORD!;
const u = new URL(admin);
u.username = 'sigma_app';
u.password = encodeURIComponent(clave);
Object.assign(process.env, {
  DATABASE_URL: u.toString(),
  NODE_ENV: 'test',
  TZ: 'America/Lima',
  JWT_SECRET: process.env.JWT_SECRET ?? 'qa-solo-pruebas',
  REDIS_URL: '',
});
process.chdir(mkdtempSync(join(tmpdir(), 'sigma-ss273-')));

let ip = 10;
const nuevaIp = () => `10.27.3.${++ip % 250}`;
const mediana = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
let fallos = 0;
const verifica = (ok: boolean, texto: string) => {
  console.log(`${ok ? 'OK ' : '!! '} ${texto}`);
  if (!ok) fallos++;
};

async function main() {
  const sql = postgres(admin, { max: 2, onnotice: () => {} });
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { arrancarApp } = require('./ht22/arrancar-app') as typeof import('./ht22/arrancar-app');
  const app = await arrancarApp();
  const http = request(app.getHttpServer());
  try {
    const [adminA] = await sql`SELECT id, email, programa_id FROM usuarios WHERE email = 'ht22a-admin@ht22.test'`;
    if (!adminA) throw new Error('Falta la siembra de HT-22: corre antes npm run test:ht22.');

    // ── CP-230 · tiempo uniforme ──
    // Cada muestra usa su propia cuenta: tras 5 fallos la cuenta se bloquea (HU-15)
    // y deja de comparar la contraseña, lo que falsearía la medición.
    const [rol] = await sql`SELECT id FROM roles WHERE nombre = 'monitorista'`;
    const hashReal = await hash('Clave-Real-273!', 12);
    const cuentas: string[] = [];
    for (let i = 0; i <= MUESTRAS; i++) {
      const email = `ss273-${randomUUID().slice(0, 8)}@ss273.test`;
      cuentas.push(email);
      await sql`INSERT INTO usuarios (rol_id, programa_id, nombres, apellidos, email, password_hash)
                VALUES (${rol.id}, ${adminA.programa_id}, 'QA', 'SS-273', ${email}, ${hashReal})`;
    }
    const existe = cuentas[0];
    const medir = async (email: string) => {
      const t = process.hrtime.bigint();
      const r = await http.post('/auth/login').set('X-Forwarded-For', nuevaIp()).send({ email, password: 'Incorrecta-1!' });
      return { ms: Number(process.hrtime.bigint() - t) / 1e6, estado: r.status };
    };
    await medir(`no-existe-calentar@ss273.test`); // calienta
    const real: number[] = [];
    const falso: number[] = [];
    for (let i = 1; i <= MUESTRAS; i++) {
      const r = await medir(cuentas[i]);
      if (r.estado !== 401) throw new Error(`La cuenta real debía dar 401 y dio ${r.estado}`);
      real.push(r.ms);
      falso.push((await medir(`no-existe-${i}-${randomUUID().slice(0, 6)}@ss273.test`)).ms);
    }
    const mr = mediana(real);
    const mf = mediana(falso);
    console.log(`Mediana con correo existente: ${mr.toFixed(1)} ms · inexistente: ${mf.toFixed(1)} ms · diferencia: ${Math.abs(mr - mf).toFixed(1)} ms (${MUESTRAS} muestras c/u)`);
    verifica(Math.abs(mr - mf) < UMBRAL_MS, `CP-230 · diferencia de medianas < ${UMBRAL_MS} ms`);
    const m = await medir(`no-existe-x@ss273.test`);
    verifica(m.estado === 401, 'CP-230 · el correo inexistente sigue respondiendo 401 «Credenciales incorrectas»');

    // ── CP-228 · auditoría del cambio de contraseña ──
    const login = await http.post('/auth/login').set('X-Forwarded-For', nuevaIp()).send({ email: adminA.email, password: 'Ht22-Aislamiento!' });
    verifica(login.status === 200 || login.status === 201, `CP-228 · el administrador entra (HTTP ${login.status})`);
    const cookies = (login.headers['set-cookie'] as unknown as string[]) ?? [];
    const [objetivo] = await sql`SELECT id FROM usuarios WHERE email = ${existe}`;
    const nueva = `Nueva-${randomUUID().slice(0, 8)}-9x!`;
    const antes = await sql`SELECT count(*)::int AS n FROM auditoria_acciones WHERE accion = 'usuario.contrasena_cambiada' AND registro_id = ${objetivo.id}`;
    const cambio = await http.patch(`/usuarios/${objetivo.id}/contrasena`).set('Cookie', cookies).set('X-Forwarded-For', nuevaIp()).send({ contrasena: nueva });
    verifica(cambio.status === 200, `CP-228 · PATCH /usuarios/:id/contrasena responde 200 (HTTP ${cambio.status})`);
    const filas = await sql`SELECT usuario_id, accion, tabla_afectada, registro_id, created_at, datos_antes::text AS antes, datos_despues::text AS despues
                            FROM auditoria_acciones WHERE accion = 'usuario.contrasena_cambiada' AND registro_id = ${objetivo.id}`;
    verifica(filas.length === antes[0].n + 1, 'CP-228 · se creó exactamente 1 fila de auditoría');
    const f = filas[filas.length - 1];
    verifica(f?.usuario_id === adminA.id, 'CP-228 · registra QUIÉN lo cambió (el administrador)');
    verifica(f?.registro_id === objetivo.id, 'CP-228 · registra A QUIÉN se le cambió');
    verifica(!!f?.created_at && Date.now() - new Date(f.created_at).getTime() < 60_000, 'CP-228 · registra CUÁNDO (fecha de la base)');
    const hashNuevo = (await sql`SELECT password_hash AS h FROM usuarios WHERE id = ${objetivo.id}`)[0].h as string;
    verifica(!!f && !JSON.stringify(f).includes(nueva) && !JSON.stringify(f).includes(hashNuevo), 'CP-228 · la fila NO contiene la contraseña ni su hash');
    const entra = await http.post('/auth/login').set('X-Forwarded-For', nuevaIp()).send({ email: existe, password: nueva });
    verifica(entra.status === 200 || entra.status === 201, 'CP-228 · el cambio sigue funcionando: entra con la contraseña nueva');
    const cambio2 = await http.patch(`/usuarios/${objetivo.id}/contrasena`).set('Cookie', cookies).set('X-Forwarded-For', nuevaIp()).send({ contrasena: nueva + 'b' });
    const n2 = await sql`SELECT count(*)::int AS n FROM auditoria_acciones WHERE accion = 'usuario.contrasena_cambiada' AND registro_id = ${objetivo.id}`;
    verifica(cambio2.status === 200 && n2[0].n === antes[0].n + 2, 'CP-228 · un segundo cambio deja una segunda fila (todo cambio se registra)');
    // un cambio rechazado no deja fila
    const total2 = await sql`SELECT count(*)::int AS n FROM auditoria_acciones WHERE accion = 'usuario.contrasena_cambiada'`;
    const sinPermiso = await http.patch(`/usuarios/${randomUUID()}/contrasena`).set('Cookie', cookies).set('X-Forwarded-For', nuevaIp()).send({ contrasena: nueva });
    const n3 = await sql`SELECT count(*)::int AS n FROM auditoria_acciones WHERE accion = 'usuario.contrasena_cambiada'`;
    verifica(sinPermiso.status >= 400 && n3[0].n === total2[0].n, `CP-228 · un cambio rechazado (HTTP ${sinPermiso.status}) no deja fila`);

    await sql`DELETE FROM sesiones WHERE usuario_id IN (SELECT id FROM usuarios WHERE email LIKE 'ss273-%')`;
    // auditoria_acciones es inmutable (trigger): la fila queda como prueba.
    await sql`DELETE FROM usuarios WHERE email LIKE 'ss273-%'`;
  } finally {
    await app.close();
    await sql.end();
  }
  console.log(fallos ? `\n${fallos} criterio(s) FALLAN` : '\nTodos los criterios se cumplen');
  process.exit(fallos ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
