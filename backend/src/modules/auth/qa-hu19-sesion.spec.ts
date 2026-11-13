/**
 * SIG-229 · QA de HU-19 «Gestionar la seguridad de contraseña y sesión»
 * (SIG-226, SIG-227, SIG-228). Pruebas de API por HTTP real contra el backend
 * levantado y `sigma_db` local.
 *
 * Solo corre con QA_SIG229_API (p. ej. http://localhost:3001) y, para CA-04,
 * con el buzón SMTP local de `qa/sigma/playwright_sig229/buzon-smtp.mjs`
 * (QA_SIG229_BUZON). El backend debe arrancar con la configuración de QA de
 * `.claude/launch.json` → backend-qa-sig229 (JWT_ACCESS_MINUTOS=1, SMTP al
 * buzón, APP_URL). Sin QA_SIG229_API la suite se omite: el CI no levanta el API.
 *
 * Los títulos usan CP-SIG229-nn porque en qa/sigma ya existe otra «HU-19»
 * (la jornada SSOst0026, SIG-824).
 */
import { createHash, randomBytes } from 'crypto';
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';
import * as dotenv from 'dotenv';
import { hash } from 'bcrypt';
import { sign } from 'jsonwebtoken';
import postgres from 'postgres';

dotenv.config({ path: join(__dirname, '..', '..', '..', '.env'), quiet: true });

const API = process.env.QA_SIG229_API;
const BUZON = process.env.QA_SIG229_BUZON ?? '';
const suite = API ? describe : describe.skip;

// Clave de las cuentas de prueba, distinta en cada ejecución: no queda escrita en el repositorio.
const PASS = `Qa${randomBytes(6).toString('hex')}9x`;
const DOMINIO = '@sig229.test';
let sql: postgres.Sql;
let ipSeq = 1;

type Jar = Record<string, string>;

/** Cada prueba sale de una IP distinta: el límite por IP (HU-15) es de 30/min y no es lo que se prueba aquí. */
function nuevaIp() {
  ipSeq += 1;
  return `10.229.${Math.floor(ipSeq / 250)}.${ipSeq % 250}`;
}

function cookies(res: Response): Jar {
  const jar: Jar = {};
  for (const c of res.headers.getSetCookie()) {
    const kv = c.split(';')[0];
    const i = kv.indexOf('=');
    jar[kv.slice(0, i)] = kv.slice(i + 1);
  }
  return jar;
}
function setCookieCrudo(res: Response, nombre: string): string | undefined {
  return res.headers.getSetCookie().find((c) => c.startsWith(`${nombre}=`));
}
function cabeceras(jar: Jar = {}, ip = nuevaIp()) {
  const c = Object.entries(jar)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
  return {
    'Content-Type': 'application/json',
    'X-Forwarded-For': ip,
    ...(c ? { Cookie: c } : {}),
  };
}
const post = (path: string, jar: Jar = {}, body?: unknown, ip?: string) =>
  fetch(API + path, {
    method: 'POST',
    headers: cabeceras(jar, ip),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const get = (path: string, jar: Jar) =>
  fetch(API + path, { headers: cabeceras(jar) });

async function login(email: string, password = PASS) {
  const r = await post('/auth/login', {}, { email, password });
  const body = (await r.json()) as Record<string, any>;
  return { r, jar: cookies(r), body };
}
function payload(token: string) {
  return JSON.parse(
    Buffer.from(token.split('.')[1], 'base64url').toString(),
  ) as { sid: string; exp: number; iat: number };
}
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function crearUsuario(nombre: string, rol = 'monitorista') {
  const email = `${nombre}${DOMINIO}`;
  await sql`delete from usuarios where email = ${email}`;
  const [u] = await sql`
    insert into usuarios (rol_id, nombres, apellidos, email, password_hash, programa_id)
    select r.id, 'QA', ${nombre}, ${email}, ${await hash(PASS, 10)}, p.id
    from roles r, programas p where r.nombre = ${rol} and p.codigo = 'CV' returning id`;
  return { id: u.id as string, email };
}

// El buzón puede conservar mensajes de ejecuciones anteriores.
let inicioEjecucion = 0;

/** Correos de esta ejecución para un destinatario, del más viejo al más nuevo. */
function correosPara(email: string) {
  if (!existsSync(BUZON)) return [];
  return readdirSync(BUZON)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map(
      (f) =>
        JSON.parse(readFileSync(join(BUZON, f), 'utf8')) as Record<string, any>,
    )
    .filter(
      (m) =>
        Date.parse(m.recibido) >= inicioEjecucion &&
        String(m.para).includes(email),
    );
}
async function esperarCorreo(
  email: string,
  asunto: RegExp,
  previos = 0,
  ms = 10_000,
) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    const lista = correosPara(email).filter((m) => asunto.test(m.asunto));
    if (lista.length > previos) return lista[lista.length - 1];
    await esperar(250);
  }
  return null;
}

suite('SIG-229 · HU-19 por HTTP real', () => {
  jest.setTimeout(120_000);

  beforeAll(async () => {
    inicioEjecucion = Date.now();
    sql = postgres(process.env.DATABASE_URL!, { onnotice: () => {} });
    await sql`delete from usuarios where email like ${'%' + DOMINIO}`;
  });
  afterAll(async () => {
    await sql`delete from usuarios where email like ${'%' + DOMINIO}`;
    await sql.end();
  });

  // ── CA-01 · SIG-226: bloqueo temporal tras cinco intentos ─────────────────
  describe('CA-01 · bloqueo temporal (SIG-226)', () => {
    it('CP-SIG229-01 · cuatro fallos dan 401, el quinto bloquea (403) y la contraseña buena sigue bloqueada', async () => {
      const u = await crearUsuario('bloqueo');
      const codigos: number[] = [];
      for (let i = 0; i < 5; i++)
        codigos.push((await login(u.email, 'Incorrecta9')).r.status);
      expect(codigos).toEqual([401, 401, 401, 401, 403]);
      const buena = await login(u.email);
      expect(buena.r.status).toBe(403);
      expect(buena.body.message).toMatch(/bloqueada.*15 minuto/);
      const [f] =
        await sql`select intentos_fallidos, bloqueado_hasta from usuarios where id = ${u.id}`;
      expect(f.intentos_fallidos).toBe(5);
      const min = (new Date(f.bloqueado_hasta).getTime() - Date.now()) / 60_000;
      expect(min).toBeGreaterThan(14);
      expect(min).toBeLessThanOrEqual(15);
    });

    it('CP-SIG229-02 · vencido el bloqueo, el siguiente fallo cuenta desde 1 y un login correcto deja el contador en 0', async () => {
      const u = await crearUsuario('bloqueo2');
      for (let i = 0; i < 5; i++) await login(u.email, 'Incorrecta9');
      await sql`update usuarios set bloqueado_hasta = now() - interval '1 second' where id = ${u.id}`;
      expect((await login(u.email, 'Incorrecta9')).r.status).toBe(401);
      const [a] =
        await sql`select intentos_fallidos from usuarios where id = ${u.id}`;
      expect(a.intentos_fallidos).toBe(1);
      expect((await login(u.email)).r.status).toBe(200);
      const [b] =
        await sql`select intentos_fallidos, bloqueado_hasta from usuarios where id = ${u.id}`;
      expect(b.intentos_fallidos).toBe(0);
      expect(b.bloqueado_hasta).toBeNull();
    });

    it('CP-SIG229-03 · el bloqueo frena nuevos inicios de sesión, no la sesión ya abierta', async () => {
      const u = await crearUsuario('bloqueo3');
      const abierta = await login(u.email);
      for (let i = 0; i < 5; i++) await login(u.email, 'Incorrecta9');
      expect((await get('/auth/me', abierta.jar)).status).toBe(200);
      expect(
        (
          await post('/auth/refresh', {
            sigma_refresh: abierta.jar.sigma_refresh,
          })
        ).status,
      ).toBe(200);
    });
  });

  // ── CA-02 · SIG-227: acceso corto y refresh rotativo ───────────────────────
  describe('CA-02 · acceso corto y refresh rotativo (SIG-227)', () => {
    it('CP-SIG229-04 · el login emite acceso corto con sid y refresh opaco, ambos HttpOnly, y en la base solo queda el hash', async () => {
      const u = await crearUsuario('acceso');
      const a = await login(u.email);
      expect(a.r.status).toBe(200);
      expect(a.body).not.toHaveProperty('accessToken');
      expect(a.body).not.toHaveProperty('refreshToken');
      const p = payload(a.jar.sigma_token);
      expect(p.exp - p.iat).toBe(a.body.expiresIn);
      expect(a.body.expiresIn).toBeLessThanOrEqual(15 * 60);
      expect(p.sid).toMatch(/^[0-9a-f-]{36}$/);
      expect(setCookieCrudo(a.r, 'sigma_token')).toMatch(/HttpOnly/i);
      expect(setCookieCrudo(a.r, 'sigma_refresh')).toMatch(/HttpOnly/i);
      expect(setCookieCrudo(a.r, 'sigma_refresh')).toMatch(/Max-Age=60479\d/);
      const [s] =
        await sql`select token_hash, activa, usuario_id from sesiones where id = ${p.sid}`;
      expect(s.token_hash).toBe(sha(a.jar.sigma_refresh));
      expect(s.token_hash).not.toContain(a.jar.sigma_refresh);
      expect(s.activa).toBe(true);
      expect(s.usuario_id).toBe(u.id);
    });

    it('CP-SIG229-05 · el acceso caduca a su hora (401) y el refresh lo renueva sin volver a pedir la contraseña', async () => {
      const u = await crearUsuario('caduca');
      const a = await login(u.email);
      const p = payload(a.jar.sigma_token);
      await esperar(Math.max(0, p.exp * 1000 - Date.now()) + 1500);
      expect((await get('/auth/me', a.jar)).status).toBe(401);
      const r = await post('/auth/refresh', {
        sigma_refresh: a.jar.sigma_refresh,
      });
      expect(r.status).toBe(200);
      const nuevo = cookies(r);
      expect((await get('/auth/me', nuevo)).status).toBe(200);
      expect(payload(nuevo.sigma_token).sid).toBe(p.sid);
    });

    it('CP-SIG229-06 · cada refresh rota el token; el anterior dentro de la gracia solo emite acceso', async () => {
      const u = await crearUsuario('rota');
      const a = await login(u.email);
      const r1 = await post('/auth/refresh', {
        sigma_refresh: a.jar.sigma_refresh,
      });
      const j1 = cookies(r1);
      expect(r1.status).toBe(200);
      expect(j1.sigma_refresh).toBeTruthy();
      expect(j1.sigma_refresh).not.toBe(a.jar.sigma_refresh);
      const r2 = await post('/auth/refresh', {
        sigma_refresh: a.jar.sigma_refresh,
      });
      expect(r2.status).toBe(200);
      expect(cookies(r2).sigma_refresh).toBeUndefined();
      expect(cookies(r2).sigma_token).toBeTruthy();
    });

    it('CP-SIG229-07 · reutilizar un refresh ya rotado fuera de la gracia cierra la sesión entera', async () => {
      const u = await crearUsuario('reuso');
      const a = await login(u.email);
      const sid = payload(a.jar.sigma_token).sid;
      const j1 = cookies(
        await post('/auth/refresh', { sigma_refresh: a.jar.sigma_refresh }),
      );
      await sql`update sesiones set rotada_en = now() - interval '31 seconds' where id = ${sid}`;
      const robo = await post('/auth/refresh', {
        sigma_refresh: a.jar.sigma_refresh,
      });
      expect(robo.status).toBe(401);
      expect(setCookieCrudo(robo, 'sigma_refresh')).toMatch(
        /Expires=Thu, 01 Jan 1970/,
      );
      const [s] =
        await sql`select activa, motivo_cierre from sesiones where id = ${sid}`;
      expect(s).toEqual({ activa: false, motivo_cierre: 'reuso_refresh' });
      expect((await get('/auth/me', j1)).status).toBe(401);
      expect(
        (await post('/auth/refresh', { sigma_refresh: j1.sigma_refresh }))
          .status,
      ).toBe(401);
    });

    it('CP-SIG229-08 · refresh sin cookie o inventado responde 401', async () => {
      expect((await post('/auth/refresh')).status).toBe(401);
      expect(
        (await post('/auth/refresh', { sigma_refresh: 'inventado' })).status,
      ).toBe(401);
    });

    it('CP-SIG229-09 · un JWT firmado con sid que no es UUID da 401, no 500', async () => {
      const u = await crearUsuario('sidmalo');
      const t = sign(
        {
          sub: u.id,
          email: u.email,
          rolNombre: 'monitorista',
          rolId: 'x',
          permisos: [],
          programaId: null,
          programaCodigo: null,
          sid: 'no-es-uuid',
        },
        process.env.JWT_SECRET!,
        { expiresIn: 60 },
      );
      expect((await get('/auth/me', { sigma_token: t })).status).toBe(401);
    });

    it('CP-SIG229-10 · la sesión vence a los 7 días sin uso: un refresh vencido da 401', async () => {
      const u = await crearUsuario('vencida');
      const a = await login(u.email);
      await sql`update sesiones set expira_en = now() - interval '1 second' where id = ${payload(a.jar.sigma_token).sid}`;
      expect(
        (await post('/auth/refresh', { sigma_refresh: a.jar.sigma_refresh }))
          .status,
      ).toBe(401);
    });
  });

  // ── CA-03 · SIG-228: cerrar la sesión en todos los dispositivos ────────────
  describe('CA-03 · cerrar sesión en todos los dispositivos (SIG-228)', () => {
    it('CP-SIG229-11 · GET /auth/sesiones lista las abiertas y marca la actual; cerrar-todas deja fuera a los demás', async () => {
      const u = await crearUsuario('todas');
      const d1 = await login(u.email);
      const d2 = await login(u.email);
      const lista = (await (await get('/auth/sesiones', d1.jar)).json()) as {
        actual: boolean;
      }[];
      expect(lista).toHaveLength(2);
      expect(lista.filter((s) => s.actual)).toHaveLength(1);
      const ct = await post('/auth/sesiones/cerrar-todas', d1.jar);
      expect(ct.status).toBe(200);
      expect(((await ct.json()) as { cerradas: number }).cerradas).toBe(2);
      expect(setCookieCrudo(ct, 'sigma_token')).toMatch(
        /Expires=Thu, 01 Jan 1970/,
      );
      expect((await get('/auth/me', d2.jar)).status).toBe(401);
      expect(
        (await post('/auth/refresh', { sigma_refresh: d2.jar.sigma_refresh }))
          .status,
      ).toBe(401);
      expect((await get('/auth/me', d1.jar)).status).toBe(401);
      const [x] =
        await sql`select count(*)::int n from sesiones where usuario_id = ${u.id} and motivo_cierre = 'cerrar_todas'`;
      expect(x.n).toBe(2);
    });

    it('CP-SIG229-12 · cerrar-todas sin sesión responde 401', async () => {
      expect((await post('/auth/sesiones/cerrar-todas')).status).toBe(401);
    });

    it('CP-SIG229-13 · un JWT sin sid emitido antes de cerrar-todas deja de valer', async () => {
      const u = await crearUsuario('legado');
      const iat = Math.floor(Date.now() / 1000) - 120;
      // Como un token real de antes de HU-19: rolId real y sin `sid`.
      const [rol] = await sql<
        { rol_id: string }[]
      >`select rol_id from usuarios where id = ${u.id}`;
      const viejo = sign(
        {
          sub: u.id,
          email: u.email,
          rolNombre: 'monitorista',
          rolId: rol.rol_id,
          permisos: [],
          programaId: null,
          programaCodigo: null,
          iat,
        },
        process.env.JWT_SECRET!,
        { expiresIn: 3600 },
      );
      expect((await get('/auth/me', { sigma_token: viejo })).status).toBe(200);
      const d = await login(u.email);
      expect((await post('/auth/sesiones/cerrar-todas', d.jar)).status).toBe(
        200,
      );
      expect((await get('/auth/me', { sigma_token: viejo })).status).toBe(401);
    });

    it('CP-SIG229-14 · logout cierra solo este dispositivo, también con el acceso caducado', async () => {
      const u = await crearUsuario('logout');
      const a = await login(u.email);
      const b = await login(u.email);
      const r = await post('/auth/logout', {
        sigma_refresh: a.jar.sigma_refresh,
      });
      expect(r.status).toBe(200);
      expect(
        (await post('/auth/refresh', { sigma_refresh: a.jar.sigma_refresh }))
          .status,
      ).toBe(401);
      expect((await get('/auth/me', a.jar)).status).toBe(401);
      expect((await get('/auth/me', b.jar)).status).toBe(200);
      expect((await post('/auth/logout')).status).toBe(200);
    });

    it('CP-SIG229-15 · el reseteo de contraseña por un administrador cierra las sesiones del usuario', async () => {
      const admin = await crearUsuario('admin', 'administrador');
      const u = await crearUsuario('reseteado');
      const sesionU = await login(u.email);
      const a = await login(admin.email);
      const r = await fetch(`${API}/usuarios/${u.id}/contrasena`, {
        method: 'PATCH',
        headers: { ...cabeceras(a.jar), 'X-Programa': 'CV' },
        body: JSON.stringify({ contrasena: 'NuevaAdmin2026' }),
      });
      expect(r.status).toBe(200);
      expect((await get('/auth/me', sesionU.jar)).status).toBe(401);
      expect(
        (
          await post('/auth/refresh', {
            sigma_refresh: sesionU.jar.sigma_refresh,
          })
        ).status,
      ).toBe(401);
      expect((await login(u.email, 'NuevaAdmin2026')).r.status).toBe(200);
    });
  });

  // ── CA-04 · SIG-228: recuperar la contraseña por correo ────────────────────
  describe('CA-04 · recuperación por correo (SIG-228)', () => {
    const GENERICO = /Si el correo está registrado/;

    it('CP-SIG229-16 · el correo llega por STARTTLS con un enlace de un solo uso hacia APP_URL, y en la base solo queda el hash', async () => {
      const u = await crearUsuario('recupera');
      const r = await post(
        '/auth/recuperar-contrasena',
        {},
        { email: u.email.toUpperCase() },
      );
      expect(r.status).toBe(200);
      expect(((await r.json()) as { message: string }).message).toMatch(
        GENERICO,
      );
      const m = await esperarCorreo(u.email, /Restablecer/);
      expect(m).not.toBeNull();
      expect(m!.tls).toBe(true);
      expect(m!.texto).toMatch(/vence en 30 minutos/);
      const enlace =
        /http:\/\/localhost:3000\/login\/restablecer\?token=([A-Za-z0-9_-]{43})/.exec(
          m!.texto,
        );
      expect(enlace).not.toBeNull();
      const [f] =
        await sql`select token_reset, token_reset_expira from usuarios where id = ${u.id}`;
      expect(f.token_reset).toBe(sha(decodeURIComponent(enlace![1])));
      const min =
        (new Date(f.token_reset_expira).getTime() - Date.now()) / 60_000;
      expect(min).toBeGreaterThan(29);
      expect(min).toBeLessThanOrEqual(30);
    });

    it('CP-SIG229-17 · un correo sin cuenta recibe la misma respuesta y no se envía nada', async () => {
      const email = `nadie${DOMINIO}`;
      const r = await post('/auth/recuperar-contrasena', {}, { email });
      expect(r.status).toBe(200);
      expect(((await r.json()) as { message: string }).message).toMatch(
        GENERICO,
      );
      expect(await esperarCorreo(email, /./, 0, 2500)).toBeNull();
    });

    it('CP-SIG229-18 · un segundo pedido antes de 60 s no envía otro correo; una cuenta inactiva no recibe enlace', async () => {
      const u = await crearUsuario('reenvio');
      await post('/auth/recuperar-contrasena', {}, { email: u.email });
      expect(await esperarCorreo(u.email, /Restablecer/)).not.toBeNull();
      await post('/auth/recuperar-contrasena', {}, { email: u.email });
      expect(await esperarCorreo(u.email, /Restablecer/, 1, 2500)).toBeNull();
      const i = await crearUsuario('inactiva');
      await sql`update usuarios set activo = false where id = ${i.id}`;
      expect(
        (await post('/auth/recuperar-contrasena', {}, { email: i.email }))
          .status,
      ).toBe(200);
      expect(await esperarCorreo(i.email, /./, 0, 2500)).toBeNull();
    });

    it('CP-SIG229-19 · el enlace restablece la contraseña, desbloquea, cierra todas las sesiones, avisa por correo y no sirve dos veces', async () => {
      const u = await crearUsuario('restablece');
      const abierta = await login(u.email);
      for (let i = 0; i < 5; i++) await login(u.email, 'Incorrecta9');
      await post('/auth/recuperar-contrasena', {}, { email: u.email });
      const m = await esperarCorreo(u.email, /Restablecer/);
      const token = decodeURIComponent(
        /token=([A-Za-z0-9_-]+)/.exec(m!.texto)![1],
      );
      const ok = await post(
        '/auth/restablecer-contrasena',
        {},
        { token, password: 'Recuperada2026' },
      );
      expect(ok.status).toBe(200);
      expect(((await ok.json()) as { message: string }).message).toMatch(
        /se cerraron todas tus sesiones/,
      );
      expect((await get('/auth/me', abierta.jar)).status).toBe(401);
      expect(
        (
          await post('/auth/refresh', {
            sigma_refresh: abierta.jar.sigma_refresh,
          })
        ).status,
      ).toBe(401);
      expect((await login(u.email)).r.status).toBe(401);
      const nueva = await login(u.email, 'Recuperada2026');
      expect(nueva.r.status).toBe(200);
      expect((await get('/auth/me', nueva.jar)).status).toBe(200);
      expect(
        await esperarCorreo(u.email, /contraseña se cambió/),
      ).not.toBeNull();
      const otra = await post(
        '/auth/restablecer-contrasena',
        {},
        { token, password: 'OtraVez2026' },
      );
      expect(otra.status).toBe(400);
    });

    it('CP-SIG229-20 · la política de contraseña rechaza corta, sin números, igual al correo y de más de 72 bytes (400)', async () => {
      const u = await crearUsuario('politica');
      const token = 'tokenPolitica' + Date.now();
      await sql`update usuarios set token_reset = ${sha(token)}, token_reset_expira = now() + interval '30 minutes' where id = ${u.id}`;
      const casos: [string, RegExp][] = [
        ['Ab1', /al menos 8/],
        ['solamenteletras', /letras y números/],
        ['12345678901', /letras y números/],
        [u.email, /igual al correo/],
        ['a1'.repeat(37), /72 bytes/],
      ];
      for (const [password, motivo] of casos) {
        const r = await post(
          '/auth/restablecer-contrasena',
          {},
          { token, password },
        );
        expect(r.status).toBe(400);
        expect(((await r.json()) as { message: string }).message).toMatch(
          motivo,
        );
      }
      const [f] =
        await sql`select token_reset from usuarios where id = ${u.id}`;
      expect(f.token_reset).toBe(sha(token));
    });

    it('CP-SIG229-21 · token vencido o inventado responde 400', async () => {
      const u = await crearUsuario('vencido');
      const token = 'tokenVencido' + Date.now();
      await sql`update usuarios set token_reset = ${sha(token)}, token_reset_expira = now() - interval '1 second' where id = ${u.id}`;
      expect(
        (
          await post(
            '/auth/restablecer-contrasena',
            {},
            { token, password: 'Valida2026x' },
          )
        ).status,
      ).toBe(400);
      expect(
        (
          await post(
            '/auth/restablecer-contrasena',
            {},
            { token: 'inventado', password: 'Valida2026x' },
          )
        ).status,
      ).toBe(400);
    });

    it('CP-SIG229-22 · recuperar y restablecer tienen límite por IP (429 al pasar de 30 por minuto)', async () => {
      const ip = nuevaIp();
      const codigos: number[] = [];
      for (let i = 0; i < 31; i++) {
        codigos.push(
          (
            await post(
              '/auth/recuperar-contrasena',
              {},
              { email: `flood${i}${DOMINIO}` },
              ip,
            )
          ).status,
        );
      }
      expect(codigos.slice(0, 30).every((c) => c === 200)).toBe(true);
      expect(codigos[30]).toBe(429);
      const r: number[] = [];
      for (let i = 0; i < 31; i++)
        r.push(
          (
            await post(
              '/auth/restablecer-contrasena',
              {},
              { token: 'x', password: 'y' },
              ip,
            )
          ).status,
        );
      expect(r[30]).toBe(429);
    });
  });
});
