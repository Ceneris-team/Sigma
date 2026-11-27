/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument -- caja negra: se leen respuestas JSON de la API sin tipar */
/**
 * QA · SS-44 (HU-30 del tablero SS, equivale a SIG HU-46 / SIG-594 a SIG-597):
 * panel de Ceneris para administrar organizaciones.
 *
 * Prueba de caja negra por HTTP contra la API compilada de develop, conectada
 * como `sigma_app` (con RLS), y lectura de su base con el rol administrador
 * para sembrar y verificar. La base es una copia desechable de la local
 * (`sigma_qa_ss44`): se borra entera al terminar la ronda, así que las
 * organizaciones y usuarios `qa-ss44-*@sigma.test` no quedan en ninguna parte.
 *
 * Variables (sin QA_SS44_API la suite queda omitida):
 *   QA_SS44_API             API con precios {"basico":100,"estandar":300}
 *   QA_SS44_API_SIN_PRECIOS misma base, sin PRECIOS_PLANES_MENSUALES
 *   QA_SS44_API_INVALIDA    misma base, con precios mal escritos
 *   QA_SS44_DB              URL de administrador de esa base (siembra y verificación)
 *   QA_SS44_DB_APP          URL de sigma_app (para comprobar la auditoría inmutable)
 *   QA_SS44_MIGRACIONES     "1" para ejecutar CP-247 (down/up de 0133 y 0134) al final
 *   QA_SS44_DRIZZLE         carpeta drizzle/ del código probado (por defecto ../../../drizzle)
 *   QA_SS44_SALIDA          JSON donde se guardan las mediciones (evidencia)
 *
 * Las IP se simulan con X-Forwarded-For desde loopback (trust proxy).
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { hash } from 'bcrypt';
import { Pool } from 'pg';

const API = process.env.QA_SS44_API ?? '';
const API_SIN = process.env.QA_SS44_API_SIN_PRECIOS ?? '';
const API_INV = process.env.QA_SS44_API_INVALIDA ?? '';
const DB = process.env.QA_SS44_DB ?? '';
const DB_APP = process.env.QA_SS44_DB_APP ?? '';
const DRIZZLE =
  process.env.QA_SS44_DRIZZLE ?? resolve(__dirname, '../../../drizzle');
const describeApi = API && DB ? describe : describe.skip;
const itSin = API_SIN ? it : it.skip;
const itInv = API_INV ? it : it.skip;
const itApp = DB_APP ? it : it.skip;
const describeMig =
  API && DB && process.env.QA_SS44_MIGRACIONES === '1'
    ? describe
    : describe.skip;

jest.setTimeout(60_000);

const CLAVE = 'Qa-Ss44-Correcta!2026';
const mediciones: Record<string, unknown> = {};
let admin: Pool;

type Sesion = string[];
interface Resp {
  status: number;
  body: any;
  texto: string;
  cookies: string[];
}

function ip(): string {
  const b = randomBytes(3);
  return `10.${b[0]}.${b[1]}.${(b[2] % 250) + 2}`;
}

function cookieHeader(c: Sesion): string {
  return c.map((x) => x.split(';')[0]).join('; ');
}

async function http(
  metodo: string,
  ruta: string,
  sesion?: Sesion | null,
  body?: unknown,
  extra: Record<string, string> = {},
  base = API,
): Promise<Resp> {
  const r = await fetch(`${base}${ruta}`, {
    method: metodo,
    headers: {
      'x-forwarded-for': ip(),
      ...(sesion ? { cookie: cookieHeader(sesion) } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...extra,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const texto = await r.text();
  let json: any = texto;
  try {
    json = JSON.parse(texto);
  } catch {
    /* no JSON */
  }
  return {
    status: r.status,
    body: json,
    texto,
    cookies: r.headers.getSetCookie(),
  };
}

async function login(email: string, password = CLAVE, base = API) {
  return http('POST', '/auth/login', null, { email, password }, {}, base);
}

async function sesion(email: string, base = API): Promise<Sesion> {
  const r = await login(email, CLAVE, base);
  if (r.status !== 200 && r.status !== 201)
    throw new Error(`login ${email}: ${r.status} ${r.texto}`);
  return r.cookies;
}

/** Combina cookies: las nuevas pisan a las del mismo nombre. */
function unir(previas: Sesion, nuevas: string[]): Sesion {
  const m = new Map<string, string>();
  for (const c of [...previas, ...nuevas]) m.set(c.split('=')[0], c);
  return [...m.values()];
}

async function q<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await admin.query(sql, params)).rows as T[];
}

async function auditoriaDe(id: string): Promise<number> {
  const [r] = await q<{ n: string }>(
    `SELECT count(*) n FROM auditoria_acciones
      WHERE tabla_afectada = 'organizaciones' AND registro_id = $1`,
    [id],
  );
  return Number(r.n);
}

/** Instante UTC de una hora de Lima (UTC-5). */
function lima(iso: string): string {
  return new Date(Date.parse(iso + 'Z') + 5 * 3600_000).toISOString();
}

const ORG = {} as Record<
  'A' | 'B' | 'C' | 'D' | 'CV' | 'SM' | 'MINSUR',
  string
>;
const U = {} as Record<
  'owner' | 'adminA' | 'supA' | 'adminB' | 'supB' | 'miembro',
  { id: string; email: string }
>;
const RUTAS = (id: string) =>
  [
    ['GET', '/organizaciones', undefined],
    ['GET', '/organizaciones/indicadores', undefined],
    ['GET', `/organizaciones/${id}/auditoria`, undefined],
    [
      'PATCH',
      `/organizaciones/${id}/plan`,
      { plan: 'profesional', motivo: 'QA SS44 intento' },
    ],
    ['POST', `/organizaciones/${id}/suspender`, { motivo: 'QA SS44 intento' }],
    ['POST', `/organizaciones/${id}/reactivar`, { motivo: 'QA SS44 intento' }],
  ] as const;

let owner: Sesion;

describeApi('QA SS-44 (HU-30) · panel de organizaciones de Ceneris', () => {
  beforeAll(async () => {
    admin = new Pool({ connectionString: DB, max: 3 });
    const h = await hash(CLAVE, 10);
    const sufijo = randomBytes(3).toString('hex');
    const nuevo = async (
      clave: keyof typeof U,
      rol: string,
      programa: string | null,
    ) => {
      const email = `qa-ss44-${clave.toLowerCase()}-${sufijo}@sigma.test`;
      const [r] = await q<{ id: string }>(
        `INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, programa_id)
         SELECT id, 'QA', $4, $1, $2, $3 FROM roles WHERE nombre = $5 RETURNING id`,
        [email, h, programa, 'SS44 ' + clave, rol],
      );
      U[clave] = { id: r.id, email };
    };
    await nuevo('owner', 'owner', null);
    owner = await sesion(U.owner.email);

    const crear = async (nombre: string, codigo: string) => {
      const r = await http('POST', '/programas', owner, { nombre, codigo });
      if (r.status !== 201)
        throw new Error(`crear ${codigo}: ${r.status} ${r.texto}`);
      const [p] = await q<{ id: string }>(
        'SELECT id FROM programas WHERE codigo = $1',
        [codigo],
      );
      return p.id;
    };
    ORG.A = await crear('QA SS44 Alfa', 'QASS44A');
    ORG.B = await crear('QA SS44 Beta', 'QASS44B');
    ORG.C = await crear('QA SS44 Cóndor', 'QASS44C');
    const demo = await http('POST', '/programas/demo', owner, {
      nombre: 'QA SS44 Demo',
      codigo: 'QASS44D',
      plantilla: 'SM',
    });
    if (demo.status !== 201)
      throw new Error(`demo: ${demo.status} ${demo.texto}`);
    [{ id: ORG.D }] = await q('SELECT id FROM programas WHERE codigo = $1', [
      'QASS44D',
    ]);
    for (const c of ['CV', 'SM', 'MINSUR'] as const)
      [{ id: ORG[c] }] = await q('SELECT id FROM programas WHERE codigo = $1', [
        c,
      ]);

    await nuevo('adminA', 'administrador', ORG.A);
    await nuevo('supA', 'supervisor', ORG.A);
    await nuevo('adminB', 'administrador', ORG.B);
    await nuevo('supB', 'supervisor', ORG.B);
    await nuevo('miembro', 'supervisor', ORG.A);
    await q(
      `INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo, tenant_id)
       SELECT $1, $2, id, true, $2 FROM roles WHERE nombre = 'supervisor'`,
      [U.miembro.id, ORG.B],
    );
    mediciones.organizaciones = { ...ORG };
  });

  afterAll(async () => {
    if (process.env.QA_SS44_SALIDA)
      writeFileSync(
        process.env.QA_SS44_SALIDA,
        JSON.stringify(mediciones, null, 2),
      );
    await admin?.end();
  });

  // ───────────────────────────── CA-1 ─────────────────────────────
  describe('CP-233 solo el owner usa el panel (listado, indicadores, auditoría y operaciones)', () => {
    it('administrador y supervisor 403, sin sesión 401, owner 200; los intentos no dejan rastro', async () => {
      const adminA = await sesion(U.adminA.email);
      const supA = await sesion(U.supA.email);
      const antes = await auditoriaDe(ORG.A);
      const tabla: Record<string, number[]> = {};
      for (const [m, ruta, body] of RUTAS(ORG.A)) {
        const r = [
          (await http(m, ruta, adminA, body)).status,
          (await http(m, ruta, supA, body)).status,
          (await http(m, ruta, null, body)).status,
        ];
        tabla[`${m} ${ruta.replace(ORG.A, ':id')}`] = r;
      }
      mediciones['CP-233'] = tabla;
      for (const r of Object.values(tabla)) expect(r).toEqual([403, 403, 401]);
      expect(await auditoriaDe(ORG.A)).toBe(antes);
      const [o] = await q(
        'SELECT plan, suspendida_en FROM organizaciones WHERE id=$1',
        [ORG.A],
      );
      expect(o).toEqual({ plan: 'estandar', suspendida_en: null });
      expect((await http('GET', '/organizaciones', owner)).status).toBe(200);
      expect(
        (await http('GET', '/organizaciones/indicadores', owner)).status,
      ).toBe(200);
      expect(
        (await http('GET', `/organizaciones/${ORG.A}/auditoria`, owner)).status,
      ).toBe(200);
    });
  });

  describe('CP-234 aislamiento: un administrador no alcanza otras organizaciones ni se eleva a owner', () => {
    it('con X-Programa o el :id de otra organización sigue en 403 y sin cambios', async () => {
      const adminA = await sesion(U.adminA.email);
      const r: Record<string, number> = {};
      for (const cab of [ORG.B, 'QASS44B', 'CV']) {
        for (const [m, ruta, body] of RUTAS(ORG.B)) {
          const s = (await http(m, ruta, adminA, body, { 'x-programa': cab }))
            .status;
          r[
            `${cab.length > 10 ? 'B(id)' : cab} ${m} ${ruta.replace(ORG.B, ':id')}`
          ] = s;
        }
      }
      mediciones['CP-234-cabecera'] = r;
      for (const s of Object.values(r)) expect(s).toBe(403);
      expect(await auditoriaDe(ORG.B)).toBe(0);
    });

    it('no puede crear ni promover a nadie con el rol owner (400) y no aparece ningún owner nuevo', async () => {
      const adminA = await sesion(U.adminA.email);
      const contar = async () =>
        (
          await q(
            `SELECT count(*)::int n FROM usuarios u JOIN roles r ON r.id=u.rol_id WHERE r.nombre='owner'`,
          )
        )[0].n;
      const antes = await contar();
      const crear = await http('POST', '/usuarios', adminA, {
        nombres: 'QA',
        apellidos: 'SS44 escalada',
        email: `qa-ss44-escala-${randomBytes(3).toString('hex')}@sigma.test`,
        contrasena: CLAVE,
        rol: 'owner',
      });
      const promover = await http(
        'PATCH',
        `/usuarios/${U.supA.id}/rol`,
        adminA,
        { rol: 'owner' },
      );
      mediciones['CP-234-escalada'] = {
        crear: crear.status,
        promover: promover.status,
      };
      expect(crear.status).toBe(400);
      expect(promover.status).toBe(400);
      expect(await contar()).toBe(antes);
      expect((await http('GET', '/organizaciones', adminA)).status).toBe(403);
    });
  });

  describe('CP-235 el listado cuadra con la base y no expone datos sensibles', () => {
    it('total = organizaciones con espacio; campos, uso y cupo correctos', async () => {
      const r = await http('GET', '/organizaciones', owner);
      expect(r.status).toBe(200);
      const [{ n }] = await q(
        'SELECT count(*)::int n FROM organizaciones o JOIN programas p ON p.id=o.id',
      );
      const uso = Object.fromEntries(
        r.body.items
          .filter((x: any) => [ORG.A, ORG.B, ORG.C].includes(x.id))
          .map((x: any) => [x.codigo, x.uso.usuarios]),
      );
      mediciones['CP-235'] = {
        total: r.body.total,
        base: n,
        uso,
        opciones: r.body.opciones,
        orden: r.body.items.map((x: any) => `${x.codigo}:${x.tipo[0]}`),
      };
      expect(r.body.total).toBe(n);
      expect(r.body.items).toHaveLength(n);
      const a = r.body.items.find((x: any) => x.id === ORG.A);
      expect(Object.keys(a).sort()).toEqual(
        [
          'codigo',
          'creadaEn',
          'estado',
          'id',
          'nombre',
          'plan',
          'suspension',
          'tipo',
          'uso',
          'visibleEnSelector',
        ].sort(),
      );
      // A: adminA, supA y miembro (propio) · B: adminB, supB y miembro (membresía)
      expect(uso).toEqual({ QASS44A: 3, QASS44B: 3, QASS44C: 0 });
      expect(a.uso.cupoUsuarios).toBe(25);
      expect(r.body.items.find((x: any) => x.id === ORG.D).tipo).toBe('demo');
      const tipos = r.body.items.map((x: any) => x.tipo);
      expect(tipos.lastIndexOf('real')).toBeLessThan(tipos.indexOf('demo'));
      expect(r.texto).not.toMatch(/password|hash|token|@sigma\.test|secret/i);
    });

    it('«tenants activos» de los indicadores = organizaciones reales en estado activo del listado', async () => {
      const l = await http('GET', '/organizaciones', owner);
      const i = await http('GET', '/organizaciones/indicadores', owner);
      const activos = l.body.items.filter(
        (x: any) => x.tipo === 'real' && x.estado === 'activo',
      ).length;
      mediciones['CP-235-coherencia'] = {
        listado: activos,
        indicadores: i.body.actual.tenantsActivos,
      };
      expect(i.body.actual.tenantsActivos).toBe(activos);
    });
  });

  describe('CP-236 búsqueda y filtros combinables; datos inválidos con 400', () => {
    const codigos = async (qs: string) => {
      const r = await http('GET', `/organizaciones${qs}`, owner);
      expect(r.status).toBe(200);
      return {
        cods: r.body.items
          .map((x: any) => x.codigo)
          .filter((c: string) => c.startsWith('QASS44'))
          .sort(),
        todos: r.body.items.map((x: any) => x.codigo),
        total: r.body.total,
        n: r.body.items.length,
      };
    };

    it('texto sin tildes ni mayúsculas, por nombre y por código', async () => {
      const r = {
        qa: (await codigos('?q=qa%20ss44')).cods,
        condor: (await codigos('?q=condor')).cods,
        CONDOR: (await codigos('?q=C%C3%93NDOR')).cods,
        codigo: (await codigos('?q=qass44b')).cods,
        martin: (await codigos('?q=martin')).todos,
      };
      mediciones['CP-236-texto'] = r;
      expect(r.qa).toEqual(['QASS44A', 'QASS44B', 'QASS44C', 'QASS44D']);
      expect(r.condor).toEqual(['QASS44C']);
      expect(r.CONDOR).toEqual(['QASS44C']);
      expect(r.codigo).toEqual(['QASS44B']);
      expect(r.martin).toContain('SM');
    });

    it('tipo, plan y estado, combinados con Y; total sin filtrar', async () => {
      const total = (await codigos('')).total;
      expect((await codigos('?tipo=demo')).cods).toEqual(['QASS44D']);
      expect((await codigos('?q=qa%20ss44&tipo=real')).cods).toEqual([
        'QASS44A',
        'QASS44B',
        'QASS44C',
      ]);
      const combo = await codigos(
        '?q=qa%20ss44&tipo=real&plan=estandar&estado=activo',
      );
      expect(combo.cods).toEqual(['QASS44A', 'QASS44B', 'QASS44C']);
      expect(combo.total).toBe(total);
      expect(
        (await codigos('?q=qa%20ss44&tipo=demo&estado=suspendido')).n,
      ).toBe(0);
      expect((await codigos('?estado=no_existe')).n).toBe(0);
      expect((await codigos('?plan=platino')).n).toBe(0);
    });

    it('límites y datos inválidos', async () => {
      const s = async (qs: string) =>
        (await http('GET', `/organizaciones${qs}`, owner)).status;
      const r = {
        tipoDesconocido: await s('?tipo=otro'),
        q200: await s('?q=' + 'a'.repeat(200)),
        q201: await s('?q=' + 'a'.repeat(201)),
        estado20: await s('?estado=' + 'e'.repeat(20)),
        estado21: await s('?estado=' + 'e'.repeat(21)),
        planVacio: await s('?plan='),
        plan41: await s('?plan=' + 'p'.repeat(41)),
      };
      mediciones['CP-236-limites'] = r;
      expect(r).toEqual({
        tipoDesconocido: 400,
        q200: 200,
        q201: 400,
        estado20: 200,
        estado21: 400,
        planVacio: 400,
        plan41: 400,
      });
    });

    it('caracteres especiales no rompen el listado; % y _ son texto', async () => {
      const total = (await codigos('')).total;
      const r: Record<string, string> = {};
      for (const t of [
        "'",
        "' OR 1=1 --",
        '<script>alert(1)</script>',
        '%',
        '_',
        '   ',
        '😀',
        '\\',
      ]) {
        const x = await http(
          'GET',
          `/organizaciones?q=${encodeURIComponent(t)}`,
          owner,
        );
        r[t] = `${x.status} total=${x.body.total} n=${x.body.items?.length}`;
        expect(x.status).toBe(200);
        expect(x.body.total).toBe(total);
      }
      mediciones['CP-236-especiales'] = r;
      expect((await codigos('?q=%25')).n).toBe(0);
      expect((await codigos('?q=_')).n).toBe(0);
    });
  });

  // ───────────────────────────── CA-2 ─────────────────────────────
  describe('CP-238 cambio de plan con su cupo y un único registro de auditoría', () => {
    it('owner cambia C a basico: estado nuevo, cupo 3, auditoría con antes/después, motivo, autor e IP', async () => {
      const antes = await auditoriaDe(ORG.C);
      const r = await http('PATCH', `/organizaciones/${ORG.C}/plan`, owner, {
        plan: 'basico',
        motivo: 'QA SS44: cambio de plan',
      });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({
        id: ORG.C,
        plan: 'basico',
        estado: 'activo',
        suspension: null,
      });
      const l = await http('GET', '/organizaciones?q=qass44c', owner);
      expect(l.body.items[0].plan).toBe('basico');
      expect(l.body.items[0].uso.cupoUsuarios).toBe(3);
      expect(await auditoriaDe(ORG.C)).toBe(antes + 1);
      const [a] = await q(
        `SELECT accion, datos_antes, datos_despues, usuario_id, ip_origen FROM auditoria_acciones
          WHERE registro_id=$1 ORDER BY created_at DESC LIMIT 1`,
        [ORG.C],
      );
      expect(a).toMatchObject({
        accion: 'organizacion.cambiar_plan',
        datos_antes: { plan: 'estandar' },
        datos_despues: { plan: 'basico', motivo: 'QA SS44: cambio de plan' },
        usuario_id: U.owner.id,
      });
      expect(a.ip_origen).toBeTruthy();
      const h = await http('GET', `/organizaciones/${ORG.C}/auditoria`, owner);
      expect(h.body[0].usuario.email).toBe(U.owner.email);
      const [act] = await q(
        'SELECT activa, plan FROM organizaciones_actividad WHERE organizacion_id=$1 ORDER BY id DESC LIMIT 1',
        [ORG.C],
      );
      expect(act).toEqual({ activa: true, plan: 'basico' });
      mediciones['CP-238-ok'] = {
        respuesta: r.body,
        cupo: l.body.items[0].uso.cupoUsuarios,
        auditoria: { ...a, usuario_id: 'owner' },
      };
    });

    it('mismo plan 409, plan inexistente 422 con la lista; 9 datos inválidos 400; nada se audita', async () => {
      const antes = await auditoriaDe(ORG.C);
      const p = (b: unknown) =>
        http('PATCH', `/organizaciones/${ORG.C}/plan`, owner, b);
      const mismo = await p({ plan: 'basico', motivo: 'QA SS44 repetido' });
      const platino = await p({
        plan: 'platino',
        motivo: 'QA SS44 inexistente',
      });
      const invalidos = [
        { plan: 'profesional' },
        { plan: 'profesional', motivo: '' },
        { plan: 'profesional', motivo: 'abcd' },
        { plan: 'profesional', motivo: 'x'.repeat(501) },
        { plan: 'profesional', motivo: '        ' },
        { plan: 'profesional', motivo: 12345 },
        { motivo: 'QA SS44 sin plan' },
        { plan: '', motivo: 'QA SS44 plan vacío' },
        { plan: 'p'.repeat(41), motivo: 'QA SS44 plan largo' },
      ];
      const st: number[] = [];
      for (const b of invalidos) st.push((await p(b)).status);
      const noExiste = await http(
        'PATCH',
        `/organizaciones/${randomUUID()}/plan`,
        owner,
        { plan: 'basico', motivo: 'QA SS44 no existe' },
      );
      const noUuid = await http(
        'PATCH',
        '/organizaciones/no-uuid/plan',
        owner,
        {
          plan: 'basico',
          motivo: 'QA SS44 no uuid',
        },
      );
      mediciones['CP-238-rechazos'] = {
        mismo: mismo.status,
        platino: platino.status,
        platinoMensaje: platino.body.message,
        invalidos: st,
        noExiste: noExiste.status,
        noUuid: noUuid.status,
      };
      expect(mismo.status).toBe(409);
      expect(platino.status).toBe(422);
      expect(platino.body.message).toMatch(/basico.*estandar.*profesional/);
      expect(st).toEqual(Array(9).fill(400));
      expect(noExiste.status).toBe(404);
      expect(noUuid.status).toBe(400);
      expect(await auditoriaDe(ORG.C)).toBe(antes);
      const [o] = await q('SELECT plan FROM organizaciones WHERE id=$1', [
        ORG.C,
      ]);
      expect(o.plan).toBe('basico');
    });

    it('motivo de 500 caracteres y plan con espacios se aceptan (recortados)', async () => {
      const r = await http('PATCH', `/organizaciones/${ORG.C}/plan`, owner, {
        plan: '  profesional  ',
        motivo: 'm'.repeat(500),
      });
      expect(r.status).toBe(200);
      expect(r.body.plan).toBe('profesional');
    });
  });

  describe('CP-239 la suspensión corta sesiones, login, refresh y cambio de espacio solo en esa organización', () => {
    const s: Record<string, Sesion> = {};
    const m: Record<string, unknown> = {};

    it('antes de suspender todos operan', async () => {
      s.adminB = await sesion(U.adminB.email);
      s.supB = await sesion(U.supB.email);
      s.adminA = await sesion(U.adminA.email);
      s.miembroA = await sesion(U.miembro.email);
      const mb = await sesion(U.miembro.email);
      const cambio = await http('POST', '/auth/cambiar-programa', mb, {
        codigo: 'QASS44B',
      });
      expect([200, 201]).toContain(cambio.status);
      s.miembroB = unir(mb, cambio.cookies);
      const st: Record<string, number> = {};
      for (const k of Object.keys(s))
        st[k] = (await http('GET', '/auth/me', s[k])).status;
      m.antes = st;
      expect(Object.values(st)).toEqual([200, 200, 200, 200, 200]);
    });

    it('motivo obligatorio (400) y suspensión con motivo: estado suspendido, desde y motivo', async () => {
      const antes = await auditoriaDe(ORG.B);
      expect(
        (await http('POST', `/organizaciones/${ORG.B}/suspender`, owner, {}))
          .status,
      ).toBe(400);
      expect(
        (
          await http('POST', `/organizaciones/${ORG.B}/suspender`, owner, {
            motivo: 'abcd',
          })
        ).status,
      ).toBe(400);
      expect(await auditoriaDe(ORG.B)).toBe(antes);
      const r = await http(
        'POST',
        `/organizaciones/${ORG.B}/suspender`,
        owner,
        {
          motivo: 'QA SS44: impago de noviembre',
        },
      );
      expect(r.status).toBe(200);
      expect(r.body.estado).toBe('suspendido');
      expect(r.body.suspension.motivo).toBe('QA SS44: impago de noviembre');
      const [o] = await q(
        'SELECT estado, suspendida_en IS NOT NULL s, motivo_suspension, suspendida_por FROM organizaciones WHERE id=$1',
        [ORG.B],
      );
      expect(o).toEqual({
        estado: 'activo',
        s: true,
        motivo_suspension: 'QA SS44: impago de noviembre',
        suspendida_por: U.owner.id,
      });
      expect(await auditoriaDe(ORG.B)).toBe(antes + 1);
      m.suspension = r.body;
    });

    it('sesiones abiertas de B cortadas (401) y las de A intactas', async () => {
      const me = async (k: string) => http('GET', '/auth/me', s[k]);
      const r = {
        adminB: await me('adminB'),
        supB: await me('supB'),
        miembroB: await me('miembroB'),
        adminA: await me('adminA'),
        miembroA: await me('miembroA'),
        usuariosB: await http('GET', '/usuarios', s.adminB),
        usuariosA: await http('GET', '/usuarios', s.adminA),
      };
      m.despues = Object.fromEntries(
        Object.entries(r).map(([k, v]) => [k, v.status]),
      );
      m.mensaje = r.adminB.body.message;
      expect(m.despues).toEqual({
        adminB: 401,
        supB: 401,
        miembroB: 401,
        adminA: 200,
        miembroA: 200,
        usuariosB: 401,
        usuariosA: 200,
      });
      expect(r.adminB.body.message).toMatch(/QA SS44 Beta está suspendida/);
    });

    it('login 403 con motivo; contraseña errónea 401 sin revelar la suspensión; refresh 401', async () => {
      const ok = await login(U.adminB.email);
      const mal = await login(U.adminB.email, 'Incorrecta!2026x');
      const ref = await http('POST', '/auth/refresh', s.supB);
      m.login = {
        ok: ok.status,
        okMensaje: ok.body.message,
        mal: mal.status,
        malMensaje: mal.body.message,
        refresh: ref.status,
      };
      expect(ok.status).toBe(403);
      expect(ok.body.message).toMatch(/suspendida/);
      expect(mal.status).toBe(401);
      expect(mal.texto).not.toMatch(/suspendid/i);
      expect(ref.status).toBe(401);
    });

    it('el miembro entra a su espacio A pero no puede cambiarse a B (403); el owner sigue administrando B', async () => {
      const mb = await sesion(U.miembro.email);
      expect((await http('GET', '/auth/me', mb)).status).toBe(200);
      const c = await http('POST', '/auth/cambiar-programa', mb, {
        codigo: 'QASS44B',
      });
      m.cambio = c.status;
      expect(c.status).toBe(403);
      expect(
        (await http('GET', `/organizaciones/${ORG.B}/auditoria`, owner)).status,
      ).toBe(200);
      const l = await http(
        'GET',
        '/organizaciones?estado=suspendido&q=qa%20ss44',
        owner,
      );
      expect(l.body.items.map((x: any) => x.codigo)).toEqual(['QASS44B']);
      expect(l.body.items[0].suspension.motivo).toBe(
        'QA SS44: impago de noviembre',
      );
    });

    it('doble suspensión 409; la actividad y los indicadores lo reflejan al momento', async () => {
      expect(
        (
          await http('POST', `/organizaciones/${ORG.B}/suspender`, owner, {
            motivo: 'QA SS44 otra vez',
          })
        ).status,
      ).toBe(409);
      const [act] = await q(
        'SELECT activa FROM organizaciones_actividad WHERE organizacion_id=$1 ORDER BY id DESC LIMIT 1',
        [ORG.B],
      );
      expect(act.activa).toBe(false);
      const l = await http('GET', '/organizaciones', owner);
      const i = await http('GET', '/organizaciones/indicadores', owner);
      expect(i.body.actual.tenantsActivos).toBe(
        l.body.items.filter(
          (x: any) => x.tipo === 'real' && x.estado === 'activo',
        ).length,
      );
      m.indicadores = i.body.actual;
      mediciones['CP-239'] = m;
    });
  });

  describe('CP-240 accesos sin sesión de una organización suspendida', () => {
    it('una invitación vigente de B no se consulta ni se acepta mientras B está suspendida', async () => {
      const token = randomBytes(32).toString('base64url');
      const email = `qa-ss44-invitada-${randomBytes(3).toString('hex')}@sigma.test`;
      await q(
        `INSERT INTO invitaciones_organizacion (tenant_id, email, rol_id, token_hash)
         SELECT $1, $2, id, $3 FROM roles WHERE nombre='supervisor'`,
        [ORG.B, email, createHash('sha256').update(token).digest('hex')],
      );
      const consultar = await http(
        'POST',
        '/auth/invitaciones/consultar',
        null,
        {
          token,
        },
      );
      const aceptar = await http('POST', '/auth/invitaciones/aceptar', null, {
        token,
        nombres: 'QA',
        apellidos: 'SS44 invitada',
        contrasena: CLAVE,
      });
      const [{ n }] = await q(
        'SELECT count(*)::int n FROM usuarios WHERE email=$1',
        [email],
      );
      const loginInvitada = n ? await login(email) : null;
      mediciones['CP-240'] = {
        consultar: { status: consultar.status, body: consultar.body },
        aceptar: { status: aceptar.status, body: aceptar.body },
        usuarioCreado: n,
        loginInvitada: loginInvitada && {
          status: loginInvitada.status,
          body: loginInvitada.body,
        },
      };
      // Esperado: la organización suspendida no admite altas nuevas.
      expect(consultar.status).toBeGreaterThanOrEqual(400);
      expect(aceptar.status).toBeGreaterThanOrEqual(400);
      expect(n).toBe(0);
    });
  });

  describe('CP-241 la reactivación limpia la suspensión y los usuarios vuelven', () => {
    it('motivo obligatorio; reactiva, base limpia, login y cambio de espacio de nuevo; segunda vez 409', async () => {
      expect(
        (await http('POST', `/organizaciones/${ORG.B}/reactivar`, owner, {}))
          .status,
      ).toBe(400);
      const r = await http(
        'POST',
        `/organizaciones/${ORG.B}/reactivar`,
        owner,
        {
          motivo: 'QA SS44: pago recibido',
        },
      );
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ estado: 'activo', suspension: null });
      const [o] = await q(
        'SELECT suspendida_en, motivo_suspension, suspendida_por FROM organizaciones WHERE id=$1',
        [ORG.B],
      );
      expect(o).toEqual({
        suspendida_en: null,
        motivo_suspension: null,
        suspendida_por: null,
      });
      const adminB = await sesion(U.adminB.email);
      expect((await http('GET', '/usuarios', adminB)).status).toBe(200);
      const mb = await sesion(U.miembro.email);
      expect([200, 201]).toContain(
        (
          await http('POST', '/auth/cambiar-programa', mb, {
            codigo: 'QASS44B',
          })
        ).status,
      );
      expect(
        (
          await http('POST', `/organizaciones/${ORG.B}/reactivar`, owner, {
            motivo: 'QA SS44 otra vez',
          })
        ).status,
      ).toBe(409);
      const h = await http('GET', `/organizaciones/${ORG.B}/auditoria`, owner);
      mediciones['CP-241'] = {
        respuesta: r.body,
        historial: h.body.map((x: any) => ({
          ...x,
          usuario: x.usuario && { ...x.usuario, email: 'owner (enmascarado)' },
        })),
      };
      expect(h.body.map((x: any) => x.accion)).toEqual([
        'organizacion.reactivar',
        'organizacion.suspender',
      ]);
      expect(h.body[0]).toMatchObject({
        antes: {
          suspendida: true,
          motivoSuspension: 'QA SS44: impago de noviembre',
        },
        despues: { suspendida: false, motivo: 'QA SS44: pago recibido' },
        usuario: { email: U.owner.email },
      });
      expect(h.body[0].ip).toBeTruthy();
    });
  });

  describe('CP-242 auditoría inmutable, una fila por operación y sin duplicados en concurrencia', () => {
    itApp(
      'UPDATE y DELETE de auditoria_acciones rechazados como sigma_app y como administrador',
      async () => {
        const app = new Pool({ connectionString: DB_APP, max: 1 });
        const errores: Record<string, string | null> = {};
        try {
          for (const [nombre, pool] of [
            ['sigma_app', app],
            ['admin', admin],
          ] as const) {
            for (const sql of [
              `UPDATE auditoria_acciones SET accion='x' WHERE registro_id='${ORG.B}'`,
              `DELETE FROM auditoria_acciones WHERE registro_id='${ORG.B}'`,
            ]) {
              errores[`${nombre} ${sql.split(' ')[0]}`] = await pool
                .query(sql)
                .then(
                  (x) => `SIN ERROR (${x.rowCount} filas)`,
                  (x: Error) => x.message,
                );
            }
          }
        } finally {
          await app.end();
        }
        mediciones['CP-242-inmutable'] = errores;
        for (const e of Object.values(errores))
          expect(e).not.toMatch(/^SIN ERROR/);
        expect(await auditoriaDe(ORG.B)).toBe(2);
      },
    );

    it('5 suspensiones, 5 reactivaciones y 5 cambios de plan simultáneos: una 200 y cuatro 409 cada vez', async () => {
      const antes = await auditoriaDe(ORG.C);
      const cinco = async (f: (i: number) => Promise<Resp>) =>
        (await Promise.all(Array.from({ length: 5 }, (_, i) => f(i))))
          .map((r) => r.status)
          .sort();
      const st = await cinco((i) =>
        http('POST', `/organizaciones/${ORG.C}/suspender`, owner, {
          motivo: `QA SS44 concurrente ${i}`,
        }),
      );
      const trasSuspender = await auditoriaDe(ORG.C);
      const re = await cinco((i) =>
        http('POST', `/organizaciones/${ORG.C}/reactivar`, owner, {
          motivo: `QA SS44 concurrente ${i}`,
        }),
      );
      const pl = await cinco(() =>
        http('PATCH', `/organizaciones/${ORG.C}/plan`, owner, {
          plan: 'estandar',
          motivo: 'QA SS44 plan concurrente',
        }),
      );
      const fin = await auditoriaDe(ORG.C);
      mediciones['CP-242-concurrencia'] = {
        suspender: st,
        reactivar: re,
        plan: pl,
        auditoria: { antes, trasSuspender, fin },
      };
      expect(st).toEqual([200, 409, 409, 409, 409]);
      expect(re).toEqual([200, 409, 409, 409, 409]);
      expect(pl).toEqual([200, 409, 409, 409, 409]);
      expect(trasSuspender).toBe(antes + 1);
      expect(fin).toBe(antes + 3);
    });
  });

  // ───────────────────────────── CA-3 ─────────────────────────────
  describe('CP-244 MRR, churn y tenants activos cuadran con el cálculo a mano', () => {
    /*
      Escenario (hora de Lima), precios basico 100 y estandar 300:
        CV      estandar activa desde 10/01
        SM      basico   activa desde 10/01, baja 15/08
        MINSUR  estandar activa desde 05/07
        A       basico   activa desde 01/03, baja 31/10 23:59:59 (cuenta en octubre)
        B       estandar activa desde 10/01, baja 05/10, vuelve 20/10 (no es baja)
        C       estandar activa desde 02/11 10:00
        Demo    estandar activa desde 10/01 (no cuenta)
      A mano, meses de junio a noviembre:
        jun  activos 4 · MRR  800 · altas 0 · bajas 0/4
        jul  activos 5 · MRR 1100 · altas 1 · bajas 0/4
        ago  activos 4 · MRR 1000 · altas 0 · bajas 1/5 (20 %)
        sep  activos 4 · MRR 1000 · altas 0 · bajas 0/4
        oct  activos 3 · MRR  900 · altas 0 · bajas 1/4 (25 %)
        nov  activos 4 · MRR 1200 · altas 1 · bajas 0/3 (en curso)
    */
    const ESPERADO = [
      ['2026-06', 4, 800, 0, 0, 4],
      ['2026-07', 5, 1100, 1, 0, 4],
      ['2026-08', 4, 1000, 0, 1, 5],
      ['2026-09', 4, 1000, 0, 0, 4],
      ['2026-10', 3, 900, 0, 1, 4],
      ['2026-11', 4, 1200, 1, 0, 3],
    ] as const;

    beforeAll(async () => {
      await q('DELETE FROM organizaciones_actividad');
      const ev: [string, boolean, string, string][] = [
        [ORG.CV, true, 'estandar', '2026-01-10T09:00:00'],
        [ORG.SM, true, 'basico', '2026-01-10T09:00:00'],
        [ORG.SM, false, 'basico', '2026-08-15T12:00:00'],
        [ORG.MINSUR, true, 'estandar', '2026-07-05T08:00:00'],
        [ORG.A, true, 'basico', '2026-03-01T08:00:00'],
        [ORG.A, false, 'basico', '2026-10-31T23:59:59'],
        [ORG.B, true, 'estandar', '2026-01-10T09:00:00'],
        [ORG.B, false, 'estandar', '2026-10-05T10:00:00'],
        [ORG.B, true, 'estandar', '2026-10-20T10:00:00'],
        [ORG.C, true, 'estandar', '2026-11-02T10:00:00'],
        [ORG.D, true, 'estandar', '2026-01-10T09:00:00'],
      ];
      for (const [org, activa, plan, desde] of ev)
        await q(
          'INSERT INTO organizaciones_actividad (organizacion_id, activa, plan, desde) VALUES ($1,$2,$3,$4)',
          [org, activa, plan, lima(desde)],
        );
    });

    it('serie de 6 meses, estado de hoy y churn del último mes cerrado', async () => {
      const r = await http('GET', '/organizaciones/indicadores?meses=6', owner);
      expect(r.status).toBe(200);
      const obtenido = r.body.serie.map((p: any) => [
        p.mes,
        p.tenantsActivos,
        p.mrr,
        p.altas,
        p.churn.bajas,
        p.churn.base,
      ]);
      mediciones['CP-244'] = {
        esperado: ESPERADO,
        obtenido,
        tasas: r.body.serie.map((p: any) => p.churn.tasa),
        actual: r.body.actual,
        historiaDesde: r.body.historiaDesde,
      };
      expect(obtenido).toEqual(ESPERADO.map((x) => [...x]));
      expect(r.body.serie.map((p: any) => p.enCurso)).toEqual([
        false,
        false,
        false,
        false,
        false,
        true,
      ]);
      expect(r.body.serie[2].churn.tasa).toBeCloseTo(0.2);
      expect(r.body.serie[4].churn.tasa).toBeCloseTo(0.25);
      expect(r.body.actual).toEqual({
        tenantsActivos: 4,
        mrr: 1200,
        churnMesActual: { tasa: 0, bajas: 0, base: 3 },
        churnUltimoMesCerrado: { tasa: 0.25, bajas: 1, base: 4 },
      });
      expect(r.body).toMatchObject({
        moneda: 'PEN',
        preciosConfigurados: true,
        configuracionInvalida: false,
        planesSinPrecio: [],
      });
      expect(r.body.historiaDesde).toBeTruthy();
    });

    it('parámetro meses: 1 y 24 válidos; 0, 25, -1, texto, 6.5 y vacío 400', async () => {
      const uno = await http(
        'GET',
        '/organizaciones/indicadores?meses=1',
        owner,
      );
      const v24 = await http(
        'GET',
        '/organizaciones/indicadores?meses=24',
        owner,
      );
      const st: Record<string, number> = {};
      for (const v of ['0', '25', '-1', 'abc', '6.5', ''])
        st[v || 'vacio'] = (
          await http('GET', `/organizaciones/indicadores?meses=${v}`, owner)
        ).status;
      mediciones['CP-244-meses'] = {
        uno: uno.body.serie?.length,
        unoCerrado: uno.body.actual?.churnUltimoMesCerrado,
        v24: v24.body.serie?.length,
        primero24: v24.body.serie?.[0]?.mes,
        invalidos: st,
      };
      expect(uno.body.serie).toHaveLength(1);
      expect(uno.body.actual.churnUltimoMesCerrado).toEqual({
        tasa: null,
        bajas: 0,
        base: 0,
      });
      expect(v24.body.serie).toHaveLength(24);
      expect(v24.body.serie[0].mes).toBe('2024-12');
      expect(st).toEqual({
        0: 400,
        25: 400,
        '-1': 400,
        abc: 400,
        '6.5': 400,
        vacio: 400,
      });
    });
  });

  describe('CP-245 bordes de los indicadores sin error 500', () => {
    it('plan sin precio: no suma y se avisa', async () => {
      await q(
        'INSERT INTO organizaciones_actividad (organizacion_id, activa, plan, desde) VALUES ($1,true,$2,$3)',
        [ORG.C, 'profesional', new Date(Date.now() - 60_000).toISOString()],
      );
      const r = await http('GET', '/organizaciones/indicadores', owner);
      mediciones['CP-245-parcial'] = {
        status: r.status,
        actual: r.body.actual,
        planesSinPrecio: r.body.planesSinPrecio,
      };
      expect(r.status).toBe(200);
      expect(r.body.actual.mrr).toBe(900);
      expect(r.body.actual.tenantsActivos).toBe(4);
      expect(r.body.planesSinPrecio).toEqual(['profesional']);
    });

    itSin('sin precios: MRR vacío (null) y aviso, sin 500', async () => {
      const o = await sesion(U.owner.email, API_SIN);
      const r = await http(
        'GET',
        '/organizaciones/indicadores',
        o,
        undefined,
        {},
        API_SIN,
      );
      mediciones['CP-245-sin'] = { status: r.status, body: r.body };
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({
        preciosConfigurados: false,
        configuracionInvalida: false,
      });
      expect(r.body.actual.mrr).toBeNull();
      expect(r.body.actual.tenantsActivos).toBe(4);
    });

    itInv(
      'precios mal escritos: configuración inválida avisada, MRR vacío, sin 500',
      async () => {
        const o = await sesion(U.owner.email, API_INV);
        const r = await http(
          'GET',
          '/organizaciones/indicadores',
          o,
          undefined,
          {},
          API_INV,
        );
        mediciones['CP-245-invalida'] = {
          status: r.status,
          actual: r.body.actual,
          configuracionInvalida: r.body.configuracionInvalida,
        };
        expect(r.status).toBe(200);
        expect(r.body).toMatchObject({
          preciosConfigurados: false,
          configuracionInvalida: true,
        });
        expect(r.body.actual.mrr).toBeNull();
      },
    );

    it('sin ningún tenant: 0 activos, MRR 0 y churn null (sin división por cero); el demo no cuenta', async () => {
      await q(
        'DELETE FROM organizaciones_actividad WHERE organizacion_id <> $1',
        [ORG.D],
      );
      const r = await http('GET', '/organizaciones/indicadores', owner);
      mediciones['CP-245-vacio'] = { status: r.status, actual: r.body.actual };
      expect(r.status).toBe(200);
      expect(r.body.actual).toEqual({
        tenantsActivos: 0,
        mrr: 0,
        churnMesActual: { tasa: null, bajas: 0, base: 0 },
        churnUltimoMesCerrado: { tasa: null, bajas: 0, base: 0 },
      });
    });
  });

  // ───────────────────────── Migraciones ─────────────────────────
  describeMig('CP-247 migraciones 0133 y 0134: down y up idempotentes', () => {
    const leer = (f: string) => readFileSync(resolve(DRIZZLE, f), 'utf8');
    const estado = async () => {
      const [r] = await q(`SELECT
        (SELECT count(*)::int FROM information_schema.columns WHERE table_name='organizaciones'
           AND column_name IN ('suspendida_en','motivo_suspension','suspendida_por')) cols,
        (SELECT count(*)::int FROM pg_constraint WHERE conname='organizaciones_suspension_check') chk,
        to_regclass('public.organizaciones_actividad') IS NOT NULL tabla,
        (SELECT count(*)::int FROM pg_trigger WHERE tgname='ht46_actividad') trg`);
      return r;
    };

    it('down 0134 → down 0133 → up 0133 ×2 → up 0134 ×2, con backfill de una fila por organización', async () => {
      const pasos: Record<string, unknown> = { inicial: await estado() };
      await admin.query(leer('0134_organizaciones_actividad.down.sql'));
      await admin.query(leer('0133_organizaciones_suspension.down.sql'));
      pasos.down = await estado();
      for (let i = 0; i < 2; i++)
        await admin.query(leer('0133_organizaciones_suspension.sql'));
      for (let i = 0; i < 2; i++)
        await admin.query(leer('0134_organizaciones_actividad.sql'));
      pasos.up = await estado();
      const [{ orgs, filas, total }] = await q(
        `SELECT (SELECT count(*)::int FROM organizaciones) orgs,
                (SELECT count(DISTINCT organizacion_id)::int FROM organizaciones_actividad) filas,
                (SELECT count(*)::int FROM organizaciones_actividad) total`,
      );
      pasos.backfill = { orgs, organizacionesConFila: filas, filas: total };
      pasos.panel = {
        listado: (await http('GET', '/organizaciones', owner)).status,
        indicadores: (await http('GET', '/organizaciones/indicadores', owner))
          .status,
      };
      mediciones['CP-247'] = pasos;
      expect(pasos.down).toEqual({ cols: 0, chk: 0, tabla: false, trg: 0 });
      expect(pasos.up).toEqual({ cols: 3, chk: 1, tabla: true, trg: 1 });
      expect(filas).toBe(orgs);
      expect(total).toBe(orgs);
      expect(pasos.panel).toEqual({ listado: 200, indicadores: 200 });
    });
  });
});
