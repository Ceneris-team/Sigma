/**
 * HT-21 (SIG-259): habilita el login de sigma_app (creado por 0128) y
 * comprueba que la conexión de la aplicación queda sometida a RLS.
 *
 * Uso, con el rol dueño de las tablas en DATABASE_URL_ADMIN (o DATABASE_URL
 * mientras la app siga conectando como ese rol):
 *   SIGMA_APP_DB_PASSWORD=<secreto> npm run db:rol-app
 * Después, en el entorno: DATABASE_URL=postgresql://sigma_app:<secreto>@host/db
 * y DATABASE_URL_ADMIN con el rol anterior, para migraciones y scripts.
 *
 * La contraseña sale solo del entorno; nunca se guarda en el repositorio.
 * Postgres la guarda cifrada (SCRAM), pero el ALTER ROLE puede quedar en el
 * log del servidor si log_statement = 'ddl' o 'all': revisarlo en producción.
 */
import postgres from 'postgres';
import * as dotenv from 'dotenv';
import { join } from 'node:path';

const ROL = 'sigma_app';

async function main() {
  dotenv.config({ path: join(__dirname, '..', '.env'), quiet: true });
  const admin = process.env.DATABASE_URL_ADMIN || process.env.DATABASE_URL;
  const clave = process.env.SIGMA_APP_DB_PASSWORD;
  if (!admin) throw new Error('Falta DATABASE_URL_ADMIN (o DATABASE_URL).');
  if (!clave || clave.length < 16)
    throw new Error('SIGMA_APP_DB_PASSWORD debe tener al menos 16 caracteres.');

  const sql = postgres(admin, { max: 1, onnotice: () => {} });
  try {
    const [rol] = await sql`SELECT 1 FROM pg_roles WHERE rolname = ${ROL}`;
    if (!rol)
      throw new Error(
        'No existe sigma_app: aplicar 0128_rol_aplicacion_rls.sql.',
      );
    const literal = `'${clave.replace(/'/g, "''")}'`;
    await sql.unsafe(`ALTER ROLE ${ROL} LOGIN PASSWORD ${literal}`);
  } finally {
    await sql.end();
  }

  const url = new URL(admin);
  url.username = ROL;
  url.password = encodeURIComponent(clave);
  const app = postgres(url.toString(), { max: 1, onnotice: () => {} });
  try {
    const [r] = await app`
      SELECT current_user AS usuario, r.rolsuper, r.rolbypassrls,
             (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE n.nspname = 'public' AND c.relowner = r.oid) AS objetos_propios,
             (SELECT count(*)::int FROM proyectos) AS proyectos_sin_contexto
        FROM pg_roles r WHERE r.rolname = current_user`;
    console.table([r]);
    const fallos = [
      r.rolsuper && 'es superusuario',
      r.rolbypassrls && 'tiene BYPASSRLS',
      r.objetos_propios && 'es dueño de tablas',
      r.proyectos_sin_contexto && 've proyectos sin contexto',
    ].filter(Boolean);
    if (fallos.length)
      throw new Error(`sigma_app no queda aislado: ${fallos.join(', ')}`);
    console.log(
      'HT-21 OK: sigma_app puede conectar, sin BYPASSRLS y sin filas sin contexto.',
    );
  } finally {
    await app.end();
  }
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
