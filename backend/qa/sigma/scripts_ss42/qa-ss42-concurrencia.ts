// @ts-nocheck -- QA SS-268: se ejecuta copiado en backend/scripts/ (./ht22/…); aquí solo se archiva y no debe romper `npm run typecheck`.
/**
 * SS-42 · HT-25 · CP-264:peticiones concurrentes e intercaladas de dos tenants (A y B)
 * y del owner contra la API real conectada como sigma_app. Oráculo independiente:
 * ninguna respuesta de A contiene un id de fila de B ni el id del tenant B, y al revés.
 *
 * Se copia a backend/scripts/ de un worktree de develop (usa ./ht22/arrancar-app) y
 * corre sobre la base desechable que dejó test:ht22 (siembra A y B).
 *   SIGMA_APP_DB_PASSWORD=… DATABASE_URL_ADMIN=… npx ts-node scripts/qa-ss42-concurrencia.ts [rondas]
 */
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import postgres from 'postgres';

const TA = 'a22a0000-0000-4000-a000-00000000000a';
const TB = 'b22b0000-0000-4000-b000-00000000000b';
const CLAVE = 'Ht22-Aislamiento!';
const USUARIOS = {
  A: 'ht22a-admin@ht22.test',
  B: 'ht22b-admin@ht22.test',
  OWNER: 'ht22-owner@ht22.test',
} as const;
const RONDAS = Number(process.argv[2] ?? 3);

async function main() {
  const admin = process.env.DATABASE_URL_ADMIN!;
  const u = new URL(admin);
  u.username = 'sigma_app';
  u.password = encodeURIComponent(process.env.SIGMA_APP_DB_PASSWORD!);
  Object.assign(process.env, {
    DATABASE_URL: u.toString(), NODE_ENV: 'test', TZ: 'America/Lima', LOGIN_LIMITE_IP: '0',
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', REDIS_URL: '', CENERIS_DB_URL: '',
    GEMINI_API_KEY: '', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '', AWS_SECRET_ID: '',
  });
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)
    process.env.JWT_SECRET = 'ss42-solo-pruebas-de-concurrencia-entre-tenants';

  const sql = postgres(admin, { max: 2, onnotice: () => {} });
  // Ids de fila de cada tenant (como dueño, sin RLS), en todas las tablas con tenant_id e id.
  const tablas = await sql<{ t: string }[]>`
    SELECT c.relname AS t FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace AND n.nspname='public'
    JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname='tenant_id'
    JOIN pg_attribute i ON i.attrelid=c.oid AND i.attname='id' AND i.atttypid='uuid'::regtype
    WHERE c.relkind='r' ORDER BY 1`;
  const ids: Record<'A' | 'B', Set<string>> = { A: new Set([TA]), B: new Set([TB]) };
  for (const { t } of tablas) {
    const filas = await sql.unsafe<{ id: string; tenant_id: string }[]>(
      `SELECT id::text, tenant_id::text FROM public."${t}" WHERE tenant_id IN ($1,$2)`, [TA, TB]);
    for (const f of filas) ids[f.tenant_id === TA ? 'A' : 'B'].add(f.id);
  }
  // Ids compartidos (catálogos sembrados con el mismo id) no sirven de oráculo.
  for (const x of [...ids.A]) if (ids.B.has(x)) { ids.A.delete(x); ids.B.delete(x); }

  /* eslint-disable @typescript-eslint/no-require-imports */
  const { arrancarApp } = require('./ht22/arrancar-app') as typeof import('./ht22/arrancar-app');
  const inv = require('./ht22/inventario-endpoints') as typeof import('./ht22/inventario-endpoints');
  /* eslint-enable @typescript-eslint/no-require-imports */
  const supertest = (await import('supertest')).default;
  const app = await arrancarApp();
  const servidor = app.getHttpServer();
  try {
    const login = async (email: string) => {
      const r = await supertest(servidor).post('/auth/login').send({ email, password: CLAVE });
      const cookies = ([] as string[]).concat(r.headers['set-cookie'] ?? []);
      if (r.status >= 300 || !cookies.some((c) => c.startsWith('sigma_token=')))
        throw new Error(`login ${email}: ${r.status}`);
      return cookies.map((c) => c.split(';')[0]).join('; ');
    };
    const cookie = { A: await login(USUARIOS.A), B: await login(USUARIOS.B), OWNER: await login(USUARIOS.OWNER) };

    // GET sin parámetros de ruta, no públicos y sin descargas binarias.
    const gets = inv.inventariarEndpoints(app)
      .filter((e) => e.metodo === 'GET' && !e.ruta.includes(':') && !e.publico)
      .map((e) => e.ruta)
      .filter((r) => !/export|descarg|pdf|xlsx|archivo|stream|sse|eventos$/i.test(r));

    type Res = { quien: 'A' | 'B' | 'OWNER'; ruta: string; estado: number; fuga: string | null; conDatos: boolean };
    const tareas: (() => Promise<Res>)[] = [];
    for (let ronda = 0; ronda < RONDAS; ronda++)
      for (const ruta of gets)
        for (const quien of ['A', 'B', 'OWNER'] as const)
          tareas.push(async () => {
            const r = await supertest(servidor).get(ruta).set('Cookie', cookie[quien]);
            const cuerpo = typeof r.text === 'string' ? r.text : '';
            let fuga: string | null = null;
            if (quien !== 'OWNER') {
              const ajenos = ids[quien === 'A' ? 'B' : 'A'];
              for (const m of cuerpo.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) ?? [])
                if (ajenos.has(m.toLowerCase())) { fuga = m; break; }
            }
            const propios = ids[quien === 'B' ? 'B' : 'A'];
            const conDatos = quien !== 'OWNER' && (cuerpo.match(/[0-9a-f-]{36}/gi) ?? []).some((m) => propios.has(m.toLowerCase()));
            return { quien, ruta, estado: r.status, fuga, conDatos };
          });
    // Barajar para intercalar A, B y owner, y lanzar todo a la vez en lotes de 60.
    for (let i = tareas.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [tareas[i], tareas[j]] = [tareas[j], tareas[i]];
    }
    const res: Res[] = [];
    for (let i = 0; i < tareas.length; i += 60)
      res.push(...(await Promise.all(tareas.slice(i, i + 60).map((t) => t()))));

    const resumen = {
      endpoints_get: gets.length,
      rondas: RONDAS,
      peticiones: res.length,
      por_usuario: Object.fromEntries((['A', 'B', 'OWNER'] as const).map((q) => [q, res.filter((r) => r.quien === q).length])),
      respuestas_2xx: res.filter((r) => r.estado < 300).length,
      respuestas_5xx: res.filter((r) => r.estado >= 500).length,
      rutas_5xx: [...new Set(res.filter((r) => r.estado >= 500).map((r) => r.ruta))],
      respuestas_A_con_datos_propios: res.filter((r) => r.quien === 'A' && r.conDatos).length,
      respuestas_B_con_datos_propios: res.filter((r) => r.quien === 'B' && r.conDatos).length,
      ids_oraculo: { A: ids.A.size, B: ids.B.size },
      fugas: res.filter((r) => r.fuga).map((r) => `${r.quien} ${r.ruta} -> ${r.fuga}`),
    };
    writeFileSync(join(resolve(__dirname, '..'), 'reportes', 'ss42-concurrencia.json'), JSON.stringify(resumen, null, 2));
    console.log(JSON.stringify(resumen, null, 2));
    process.exitCode = resumen.fugas.length ? 1 : 0;
  } finally {
    await app.close();
    await sql.end();
  }
}

main().catch((e) => { console.error(e); process.exit(2); });
