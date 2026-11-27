/**
 * QA · SS-40 (HU-27 del tablero SS, equivale a SIG-36 / HU-15): bloqueo
 * temporal por intentos fallidos, límite por IP y rotación de la credencial.
 *
 * Prueba de caja negra por HTTP contra una API levantada (la que se valida),
 * con la base de esa API para leer el contador y sembrar usuarios desechables
 * `qa-ss40-*@sigma.test`, que se borran en afterAll (y se comprueba que no
 * quede ninguno). La concurrencia se prueba de verdad: peticiones simultáneas
 * contra el proceso real, con bcrypt real (12 rondas, como el servicio).
 *
 * Variables (sin QA_SS40_API la suite queda omitida):
 *   QA_SS40_API        URL de la API a validar (p. ej. http://localhost:3402)
 *   QA_SS40_DB         DATABASE_URL de esa misma API
 *   QA_SS40_API_CORTO  otra instancia sobre la misma base con LOGIN_BLOQUEO_MINUTOS=1
 *   QA_SS40_RAFAGAS    rondas de CP-224 desde IP distintas (por defecto 10)
 *   QA_SS40_SALIDA     JSON donde se guardan las mediciones (evidencia)
 *
 * Las IP se simulan con X-Forwarded-For desde loopback, que es lo que hace el
 * proxy delante de la API (trust proxy = loopback, ver limite-login.ts).
 */
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { hash } from 'bcrypt';
import { Pool } from 'pg';

const API = process.env.QA_SS40_API ?? '';
const API_CORTO = process.env.QA_SS40_API_CORTO ?? '';
const DB = process.env.QA_SS40_DB ?? '';
const RAFAGAS = Number(process.env.QA_SS40_RAFAGAS ?? 10);
const describeApi = API && DB ? describe : describe.skip;
const itCorto = API_CORTO ? it : it.skip;

const CLAVE = 'Qa-Ss40-Correcta!2026';
const INCORRECTA = 'Qa-Ss40-Incorrecta!0';
const MENSAJE_IP =
  'Demasiados intentos de inicio de sesión desde esta conexión. Espera un minuto e intenta de nuevo.';

const mediciones: Record<string, unknown> = {};
let pool: Pool;
let hashClave: string;
const creados: string[] = [];

function ipUnica(): string {
  const b = randomBytes(3);
  return `10.${b[0]}.${b[1]}.${(b[2] % 250) + 2}`;
}

interface Respuesta {
  status: number;
  body: { message?: string };
  cookies: string[];
  ms: number;
  fin: number;
}

async function login(
  email: string,
  password: unknown,
  ip: string,
  base = API,
  xff?: string,
): Promise<Respuesta> {
  const t0 = performance.now();
  const r = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': xff ?? ip,
    },
    body: JSON.stringify({ email, password }),
  });
  const texto = await r.text();
  let body: { message?: string } = { message: texto };
  try {
    body = JSON.parse(texto) as { message?: string };
  } catch {
    /* cuerpo no JSON */
  }
  const fin = performance.now();
  return {
    status: r.status,
    body,
    cookies: r.headers.getSetCookie(),
    ms: fin - t0,
    fin,
  };
}

async function crudo(cuerpo: string, ip: string): Promise<number> {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: cuerpo,
  });
  await r.text();
  return r.status;
}

function cookieHeader(cookies: string[]): string {
  return cookies.map((c) => c.split(';')[0]).join('; ');
}

async function conSesion(
  ruta: string,
  cookies: string[],
  metodo = 'GET',
  body?: unknown,
) {
  const r = await fetch(`${API}${ruta}`, {
    method: metodo,
    headers: {
      cookie: cookieHeader(cookies),
      'x-forwarded-for': ipUnica(),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const texto = await r.text();
  return { status: r.status, texto, cookies: r.headers.getSetCookie() };
}

async function crearUsuario(rol = 'supervisor', passwordHash = hashClave) {
  const email = `qa-ss40-${randomBytes(5).toString('hex')}@sigma.test`;
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash)
     SELECT id, 'QA', 'SS40', $1, $2 FROM roles WHERE nombre = $3 RETURNING id`,
    [email, passwordHash, rol],
  );
  creados.push(rows[0].id);
  return { id: rows[0].id, email };
}

async function estado(id: string) {
  const { rows } = await pool.query(
    `SELECT intentos_fallidos AS intentos, bloqueado_hasta AS hasta,
            EXTRACT(EPOCH FROM (bloqueado_hasta - now()))::float AS restante_s
       FROM usuarios WHERE id = $1`,
    [id],
  );
  return rows[0] as {
    intentos: number;
    hasta: Date | null;
    restante_s: number | null;
  };
}

async function fallar(email: string, veces: number) {
  const r: number[] = [];
  for (let i = 0; i < veces; i++)
    r.push((await login(email, INCORRECTA, ipUnica())).status);
  return r;
}

const esperar = (ms: number) => new Promise((res) => setTimeout(res, ms));
const mediana = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

describeApi('QA SS-40 · bloqueo temporal, límite por IP y rotación', () => {
  jest.setTimeout(180_000);

  beforeAll(async () => {
    pool = new Pool({ connectionString: DB, max: 5 });
    hashClave = await hash(CLAVE, 12);
    await pool.query(
      `INSERT INTO roles (nombre, etiqueta) SELECT 'owner', 'Owner'
        WHERE NOT EXISTS (SELECT 1 FROM roles WHERE nombre = 'owner')`,
    );
    mediciones.api = API;
  });

  afterAll(async () => {
    if (creados.length) {
      await pool.query('DELETE FROM sesiones WHERE usuario_id = ANY($1)', [
        creados,
      ]);
      await pool.query('DELETE FROM usuarios WHERE id = ANY($1)', [creados]);
    }
    const { rows } = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM usuarios WHERE email LIKE 'qa-ss40-%@sigma.test'`,
    );
    mediciones.usuariosRestantes = rows[0].n;
    if (process.env.QA_SS40_SALIDA) {
      writeFileSync(
        process.env.QA_SS40_SALIDA,
        JSON.stringify(mediciones, null, 2),
      );
    }
    await pool.end();
    expect(rows[0].n).toBe(0);
  });

  describe('CP-218 · credenciales válidas', () => {
    it('entra con 200, cookies HttpOnly y sin token en el cuerpo; /auth/me responde', async () => {
      const u = await crearUsuario();
      const r = await login(u.email, CLAVE, ipUnica());
      expect(r.status).toBe(200);
      const nombres = r.cookies.map((c) => c.split('=')[0]);
      expect(nombres).toEqual(
        expect.arrayContaining(['sigma_token', 'sigma_refresh']),
      );
      for (const c of r.cookies) expect(c).toMatch(/HttpOnly/i);
      expect(JSON.stringify(r.body)).not.toMatch(/eyJ[\w-]+\.[\w-]+\./);
      expect((await conSesion('/auth/me', r.cookies)).status).toBe(200);
      expect((await estado(u.id)).intentos).toBe(0);
    });
  });

  describe('CP-219 · contraseña incorrecta y cuerpos inválidos', () => {
    it('incorrecta: 401 «Credenciales incorrectas» y el contador pasa de 0 a 1', async () => {
      const u = await crearUsuario();
      const r = await login(u.email, INCORRECTA, ipUnica());
      expect(r.status).toBe(401);
      expect(r.body.message).toBe('Credenciales incorrectas');
      expect((await estado(u.id)).intentos).toBe(1);
    });

    it('cuerpos inválidos dan 400 (nunca 500) y no cuentan como intento', async () => {
      const u = await crearUsuario();
      const cuerpos = [
        '{}',
        JSON.stringify({ email: u.email }),
        JSON.stringify({ email: u.email, password: '' }),
        JSON.stringify({ email: u.email, password: 12345678 }),
        JSON.stringify({ email: 'no-es-correo', password: CLAVE }),
        JSON.stringify({ email: [u.email], password: CLAVE }),
        '{"email":',
      ];
      const estados: number[] = [];
      for (const c of cuerpos) estados.push(await crudo(c, ipUnica()));
      mediciones.cp219_invalidos = estados;
      expect(estados.every((s) => s === 400)).toBe(true);
      expect((await estado(u.id)).intentos).toBe(0);
    });
  });

  describe('CP-220 · valor límite: el 5.º fallo bloquea 15 minutos', () => {
    it('fallos 1 a 4 dan 401 y suman; el 5.º da 403 con 15 minuto(s)', async () => {
      const u = await crearUsuario();
      const estados: number[] = [];
      const contadores: number[] = [];
      let ultimo!: Respuesta;
      for (let i = 0; i < 5; i++) {
        ultimo = await login(u.email, INCORRECTA, ipUnica());
        estados.push(ultimo.status);
        contadores.push((await estado(u.id)).intentos);
      }
      const e = await estado(u.id);
      mediciones.cp220 = {
        estados,
        contadores,
        restante_s: e.restante_s,
        mensaje: ultimo.body.message,
      };
      expect(estados).toEqual([401, 401, 401, 401, 403]);
      expect(contadores).toEqual([1, 2, 3, 4, 5]);
      expect(e.restante_s).toBeGreaterThan(14 * 60 + 50);
      expect(e.restante_s).toBeLessThanOrEqual(15 * 60 + 1);
      expect(ultimo.body.message).toBe(
        'Cuenta bloqueada por varios intentos fallidos. Intenta nuevamente en 15 minuto(s).',
      );
    });
  });

  describe('CP-221 · acceso durante el bloqueo', () => {
    it('ni la correcta entra, no alarga el bloqueo y la sesión ya abierta sigue', async () => {
      const u = await crearUsuario();
      const abierta = await login(u.email, CLAVE, ipUnica());
      expect(abierta.status).toBe(200);
      await fallar(u.email, 5);
      const antes = await estado(u.id);
      const correcta = await login(u.email, CLAVE, ipUnica());
      const incorrecta = await login(u.email, INCORRECTA, ipUnica());
      const despues = await estado(u.id);
      const me = await conSesion('/auth/me', abierta.cookies);
      mediciones.cp221 = {
        correcta: correcta.status,
        incorrecta: incorrecta.status,
        cookiesCorrecta: correcta.cookies.length,
        contador: despues.intentos,
        hastaIgual: String(antes.hasta) === String(despues.hasta),
        sesionAbierta: me.status,
      };
      expect(correcta.status).toBe(403);
      expect(correcta.cookies).toHaveLength(0);
      expect(incorrecta.status).toBe(403);
      expect(despues.intentos).toBe(5);
      expect(String(despues.hasta)).toBe(String(antes.hasta));
      expect(me.status).toBe(200);
    });
  });

  describe('CP-222 · fin del bloqueo (instancia con 1 minuto)', () => {
    itCorto(
      'vencido entra y el contador vuelve a 0; otro fallo tras vencer cuenta 1',
      async () => {
        const a = await crearUsuario();
        const b = await crearUsuario();
        for (const u of [a, b]) {
          for (let i = 0; i < 5; i++)
            await login(u.email, INCORRECTA, ipUnica(), API_CORTO);
        }
        const dentro = await login(a.email, CLAVE, ipUnica(), API_CORTO);
        const ea = await estado(a.id);
        await esperar(Math.max(0, (ea.restante_s ?? 60) * 1000) + 1500);
        const vencido = await login(a.email, CLAVE, ipUnica(), API_CORTO);
        const tras = await estado(a.id);
        const falloB = await login(b.email, INCORRECTA, ipUnica(), API_CORTO);
        const eb = await estado(b.id);
        mediciones.cp222 = {
          bloqueo_s: ea.restante_s,
          dentro: dentro.status,
          vencido: vencido.status,
          contadorTras: tras.intentos,
          falloTrasVencer: falloB.status,
          contadorB: eb.intentos,
          bloqueadaB: eb.hasta,
        };
        expect(ea.restante_s).toBeLessThanOrEqual(61);
        expect(dentro.status).toBe(403);
        expect(vencido.status).toBe(200);
        expect(tras.intentos).toBe(0);
        expect(tras.hasta).toBeNull();
        expect(falloB.status).toBe(401);
        expect(eb.intentos).toBe(1);
        expect(eb.hasta).toBeNull();
      },
    );
  });

  describe('CP-223 · contador atómico con fallos simultáneos', () => {
    it('20 fallos a la vez desde 20 IP: no más de 4 respuestas 401 y la cuenta queda bloqueada', async () => {
      const u = await crearUsuario();
      const rs = await Promise.all(
        Array.from({ length: 20 }, () => login(u.email, INCORRECTA, ipUnica())),
      );
      const e = await estado(u.id);
      const n401 = rs.filter((r) => r.status === 401).length;
      const n403 = rs.filter((r) => r.status === 403).length;
      mediciones.cp223 = {
        n401,
        n403,
        contador: e.intentos,
        restante_s: e.restante_s,
      };
      expect(n401 + n403).toBe(20);
      expect(n401).toBeLessThanOrEqual(4);
      expect(e.intentos).toBeGreaterThanOrEqual(5);
      expect(e.restante_s).toBeGreaterThan(14 * 60);
    });
  });

  describe('CP-224 · ráfaga simultánea: 29 incorrectas y la correcta (DEF-26)', () => {
    async function rafaga(unaIp: boolean) {
      const u = await crearUsuario();
      const ipFija = ipUnica();
      const ip = () => (unaIp ? ipFija : ipUnica());
      const malas = Array.from({ length: 29 }, () =>
        login(u.email, INCORRECTA, ip()),
      );
      await esperar(20);
      const buena = await login(u.email, CLAVE, ip());
      const rs = await Promise.all(malas);
      const e = await estado(u.id);
      // Fallos cuya respuesta ya había llegado cuando terminó la correcta.
      const fallosAntes = rs.filter((r) => r.fin < buena.fin).length;
      return {
        c: buena.status,
        fallosAntes,
        f401: rs.filter((r) => r.status === 401).length,
        contador: e.intentos,
        bloqueada: !!e.hasta,
      };
    }

    it(`desde IP distintas (${RAFAGAS} rondas): la correcta no entra tras 5 fallos`, async () => {
      const rondas: Awaited<ReturnType<typeof rafaga>>[] = [];
      for (let i = 0; i < RAFAGAS; i++) rondas.push(await rafaga(false));
      const entran = rondas.filter((r) => r.c === 200);
      mediciones.cp224_variasIp = { entran: entran.length, rondas };
      expect(entran).toHaveLength(0);
    });

    it('desde una sola IP (3 rondas de 30, dentro del límite por IP)', async () => {
      const rondas: Awaited<ReturnType<typeof rafaga>>[] = [];
      for (let i = 0; i < 3; i++) rondas.push(await rafaga(true));
      const entran = rondas.filter((r) => r.c === 200);
      mediciones.cp224_unaIp = { entran: entran.length, rondas };
      expect(entran).toHaveLength(0);
    });

    it('control en secuencia: tras 5 fallos la correcta da 403', async () => {
      const u = await crearUsuario();
      const estados = await fallar(u.email, 6);
      const buena = await login(u.email, CLAVE, ipUnica());
      mediciones.cp224_secuencia = [...estados, buena.status];
      expect(buena.status).toBe(403);
    });
  });

  describe('CP-225 · un acceso correcto reinicia el contador', () => {
    it('4 fallos, entra, contador 0 y el siguiente fallo vuelve a contar 1', async () => {
      const u = await crearUsuario();
      expect(await fallar(u.email, 4)).toEqual([401, 401, 401, 401]);
      expect((await estado(u.id)).intentos).toBe(4);
      expect((await login(u.email, CLAVE, ipUnica())).status).toBe(200);
      expect((await estado(u.id)).intentos).toBe(0);
      expect((await login(u.email, INCORRECTA, ipUnica())).status).toBe(401);
      expect((await estado(u.id)).intentos).toBe(1);
    });
  });

  describe('CP-226 · límite de solicitudes por IP', () => {
    it('30 por minuto; la 31.ª da 429, otra IP sigue entrando y la IP limitada no toca la cuenta', async () => {
      const ipA = ipUnica();
      const u = await crearUsuario();
      const estados: number[] = [];
      for (let i = 0; i < 30; i++) {
        estados.push(
          (await login(`qa-ss40-noexiste-${i}@sigma.test`, INCORRECTA, ipA))
            .status,
        );
      }
      const r31 = await login(
        'qa-ss40-noexiste-31@sigma.test',
        INCORRECTA,
        ipA,
      );
      const otraIp = await login(u.email, CLAVE, ipUnica());
      const correctaA = await login(u.email, CLAVE, ipA);
      const incorrectaA = await login(u.email, INCORRECTA, ipA);
      const e = await estado(u.id);
      mediciones.cp226 = {
        primeras30: [...new Set(estados)],
        r31: r31.status,
        mensaje: r31.body.message,
        otraIp: otraIp.status,
        correctaA: correctaA.status,
        incorrectaA: incorrectaA.status,
        contador: e.intentos,
      };
      expect(estados.every((s) => s === 401)).toBe(true);
      expect(r31.status).toBe(429);
      expect(r31.body.message).toBe(MENSAJE_IP);
      expect(otraIp.status).toBe(200);
      expect(correctaA.status).toBe(429);
      expect(incorrectaA.status).toBe(429);
      expect(e.intentos).toBe(0);
    });
  });

  describe('CP-227 · el límite por IP no se elude con X-Forwarded-For y se libera', () => {
    it('cambiar la IP falsa del cliente no reinicia el límite; pasada la ventana vuelve a entrar', async () => {
      const real = ipUnica();
      const u = await crearUsuario();
      const estados: number[] = [];
      for (let i = 0; i < 31; i++) {
        // El cliente manda una IP falsa distinta; el proxy agrega la real al final.
        const r = await login(
          `qa-ss40-xff-${i}@sigma.test`,
          INCORRECTA,
          real,
          API,
          `${ipUnica()}, ${real}`,
        );
        estados.push(r.status);
      }
      await esperar(61_500);
      const tras = await login(u.email, CLAVE, real);
      mediciones.cp227 = {
        r31: estados[30],
        primeras30: [...new Set(estados.slice(0, 30))],
        trasVentana: tras.status,
      };
      expect(estados.slice(0, 30).every((s) => s === 401)).toBe(true);
      expect(estados[30]).toBe(429);
      expect(tras.status).toBe(200);
    });
  });

  describe('CP-228 · rotación de la credencial por el mecanismo autorizado', () => {
    it('PATCH /usuarios/:id/contrasena: la vieja 401, la nueva entra, sesiones viejas cerradas y cuenta desbloqueada', async () => {
      const owner = await crearUsuario('owner');
      const u = await crearUsuario();
      const vieja = await login(u.email, CLAVE, ipUnica());
      expect(vieja.status).toBe(200);
      await fallar(u.email, 5);
      expect((await estado(u.id)).intentos).toBe(5);
      const auditAntes = (
        await pool.query<{ n: number }>(
          'SELECT count(*)::int AS n FROM auditoria_acciones WHERE registro_id = $1',
          [u.id],
        )
      ).rows[0].n;

      const so = await login(owner.email, CLAVE, ipUnica());
      expect(so.status).toBe(200);
      const NUEVA = 'Qa-Ss40-Rotada!2026';
      const patch = await conSesion(
        `/usuarios/${u.id}/contrasena`,
        so.cookies,
        'PATCH',
        { contrasena: NUEVA },
      );
      const e = await estado(u.id);
      const conVieja = await login(u.email, CLAVE, ipUnica());
      const conNueva = await login(u.email, NUEVA, ipUnica());
      const sesionVieja = await conSesion('/auth/me', vieja.cookies);
      const auditDespues = (
        await pool.query<{ n: number }>(
          'SELECT count(*)::int AS n FROM auditoria_acciones WHERE registro_id = $1',
          [u.id],
        )
      ).rows[0].n;
      mediciones.cp228 = {
        patch: patch.status,
        contadorTras: e.intentos,
        bloqueadaTras: e.hasta,
        conVieja: conVieja.status,
        conNueva: conNueva.status,
        sesionVieja: sesionVieja.status,
        fugaClave:
          patch.texto.includes(NUEVA) ||
          /password_?hash|\$2[aby]\$/i.test(patch.texto),
        auditoriaNuevos: auditDespues - auditAntes,
      };
      expect(patch.status).toBe(200);
      expect(e.intentos).toBe(0);
      expect(e.hasta).toBeNull();
      expect(conVieja.status).toBe(401);
      expect(conNueva.status).toBe(200);
      expect(sesionVieja.status).toBe(401);
      expect(mediciones.cp228).toMatchObject({ fugaClave: false });
    });
  });

  describe('CP-229 · solo quien tiene permiso rota la credencial', () => {
    it('un supervisor recibe 403 y sin sesión 401; la clave del afectado no cambia', async () => {
      const sup = await crearUsuario('supervisor');
      const victima = await crearUsuario('administrador');
      const ss = await login(sup.email, CLAVE, ipUnica());
      const conSup = await conSesion(
        `/usuarios/${victima.id}/contrasena`,
        ss.cookies,
        'PATCH',
        { contrasena: 'Qa-Ss40-Robada!2026' },
      );
      const sinSesion = await conSesion(
        `/usuarios/${victima.id}/contrasena`,
        [],
        'PATCH',
        { contrasena: 'Qa-Ss40-Robada!2026' },
      );
      const sigue = await login(victima.email, CLAVE, ipUnica());
      mediciones.cp229 = {
        supervisor: conSup.status,
        sinSesion: sinSesion.status,
        claveOriginal: sigue.status,
      };
      expect(conSup.status).toBe(403);
      expect(sinSesion.status).toBe(401);
      expect(sigue.status).toBe(200);
    });
  });

  describe('CP-230 · no se pueden enumerar cuentas', () => {
    it('mismo mensaje si el correo no existe; se mide el tiempo de respuesta (OBS-151)', async () => {
      const usuarios = [await crearUsuario(), await crearUsuario()];
      const real: number[] = [];
      const inexistente: number[] = [];
      let msgReal = '';
      let msgNo = '';
      for (let i = 0; i < 8; i++) {
        const r = await login(usuarios[i % 2].email, INCORRECTA, ipUnica());
        real.push(r.ms);
        msgReal = r.body.message ?? '';
        if (i % 2 === 1 && i < 6)
          await pool.query(
            'UPDATE usuarios SET intentos_fallidos = 0 WHERE id = ANY($1)',
            [usuarios.map((u) => u.id)],
          );
        const n = await login(
          `qa-ss40-nadie-${i}@sigma.test`,
          INCORRECTA,
          ipUnica(),
        );
        inexistente.push(n.ms);
        msgNo = n.body.message ?? '';
      }
      mediciones.cp230 = {
        mensajeReal: msgReal,
        mensajeInexistente: msgNo,
        medianaReal_ms: Math.round(mediana(real)),
        medianaInexistente_ms: Math.round(mediana(inexistente)),
      };
      expect(msgNo).toBe(msgReal);
    });
  });

  describe('CP-232 · regresión de la autenticación', () => {
    it('entrar, renovar, /me, salir y después 401', async () => {
      const u = await crearUsuario();
      const r = await login(u.email, CLAVE, ipUnica());
      expect(r.status).toBe(200);
      const ren = await conSesion('/auth/refresh', r.cookies, 'POST');
      const cookies = ren.cookies.length ? ren.cookies : r.cookies;
      const me = await conSesion('/auth/me', cookies);
      const salir = await conSesion('/auth/logout', cookies, 'POST');
      const despues = await conSesion('/auth/me', cookies);
      mediciones.cp232_flujo = {
        login: r.status,
        refresh: ren.status,
        me: me.status,
        logout: salir.status,
        despues: despues.status,
      };
      expect(ren.status).toBeLessThan(300);
      expect(me.status).toBe(200);
      expect(salir.status).toBeLessThan(300);
      expect(despues.status).toBe(401);
    });

    it('25 accesos correctos simultáneos de 25 usuarios: entran todos', async () => {
      const us: { id: string; email: string }[] = [];
      for (let i = 0; i < 25; i++) us.push(await crearUsuario());
      const rs = await Promise.all(
        us.map((u) => login(u.email, CLAVE, ipUnica())),
      );
      const ok = rs.filter((r) => r.status === 200).length;
      mediciones.cp232_simultaneos = ok;
      expect(ok).toBe(25);
    });
  });

  describe('OBS-152 · el límite por IP vive en cada proceso', () => {
    itCorto(
      'limitada en una instancia, la misma IP sigue en otra (informativo)',
      async () => {
        const ip = ipUnica();
        for (let i = 0; i < 31; i++)
          await login(`qa-ss40-proc-${i}@sigma.test`, INCORRECTA, ip);
        const a = await login('qa-ss40-proc-x@sigma.test', INCORRECTA, ip);
        const b = await login(
          'qa-ss40-proc-x@sigma.test',
          INCORRECTA,
          ip,
          API_CORTO,
        );
        mediciones.obs152 = { instancia1: a.status, instancia2: b.status };
        expect(a.status).toBe(429);
      },
    );
  });
});
