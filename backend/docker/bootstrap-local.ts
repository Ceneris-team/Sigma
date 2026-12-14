/** HT-30: inicialización exclusiva de la base vacía de Compose, sin datos reales. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import postgres from 'postgres';
import { hash } from 'bcrypt';
import { CATALOGO_AGENTES_HIGIENE } from '../src/modules/agentes/agentes-catalogo.constants';

const SCHEMA_FILE = join(process.cwd(), 'docker/schema.sql');

async function main() {
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (
    process.env.SIGMA_LOCAL_DEMO !== 'true' ||
    url.hostname !== 'postgres' ||
    url.pathname !== '/sigma_local'
  ) {
    throw new Error(
      'El bootstrap solo admite la base sigma_local del servicio postgres de Compose.',
    );
  }
  const sql = postgres(url.toString(), { max: 1, onnotice: () => {} });
  const ddl = readFileSync(SCHEMA_FILE, 'utf8');
  const fingerprint = createHash('sha256').update(ddl).digest('hex');
  try {
    await sql`SELECT pg_advisory_lock(303001)`;
    const [{ marker }] = await sql<{ marker: string | null }[]>`
      SELECT to_regclass('public._sigma_local_bootstrap')::text AS marker`;
    if (marker) {
      const [previous] = await sql<{ fingerprint: string; phase: string }[]>`
        SELECT fingerprint, phase FROM _sigma_local_bootstrap WHERE id = 1`;
      if (previous?.fingerprint !== fingerprint) {
        throw new Error(
          'El modelo cambió. Conserva este volumen y usa otro proyecto Compose para una nueva base; no se migran ni borran datos automáticamente.',
        );
      }
      if (previous.phase === 'ready') {
        console.log(
          'Base local ya inicializada; datos y credenciales conservados.',
        );
        return;
      }
      console.log(
        'Reanudando inicialización local tras un intento interrumpido.',
      );
    } else {
      const [{ count }] = await sql<{ count: number }[]>`
        SELECT count(*)::integer AS count FROM information_schema.tables
        WHERE table_schema = 'public'`;
      if (count !== 0)
        throw new Error(
          'La base tiene tablas sin marcador local. Se rechaza modificarla.',
        );
      await sql.begin(async (tx) => {
        await tx.unsafe(ddl);
        await tx`CREATE TABLE _sigma_local_bootstrap (id integer PRIMARY KEY CHECK (id = 1), fingerprint text NOT NULL, phase text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`;
        await tx`INSERT INTO _sigma_local_bootstrap (id, fingerprint, phase) VALUES (1, ${fingerprint}, 'schema-created')`;
      });
    }
    // Camino de base vacía utilizado también por HT-18: esquema actual +
    // triggers SQL. No ejecutar la cadena histórica de db:migrate sobre push.
    execFileSync(process.execPath, ['dist/scripts/ci-preparar-base.js'], {
      stdio: 'inherit',
      env: process.env,
    });
    await sql.unsafe(
      readFileSync(
        join(process.cwd(), 'dist/drizzle/0092_modulos_catalogo.sql'),
        'utf8',
      ),
    );
    // SS-31: las tablas vienen del schema; las políticas RLS se instalan aparte.
    await sql.unsafe(readFileSync(join(process.cwd(), 'dist/drizzle/0149_ss31_cuotas_seguridad_archivos.sql'), 'utf8'));
    const password = readFileSync(
      '/run/sigma-secrets/demo-password',
      'utf8',
    ).trim();
    if (password.length < 16)
      throw new Error('Credencial demo ausente o inválida.');
    const passwordHash = await hash(password, 12);
    await sql.begin(async (tx) => {
      const [ownerRole] = await tx<{ id: string }[]>`
        INSERT INTO roles (nombre, etiqueta, descripcion)
        VALUES ('owner', 'Owner', 'Administración de la demostración local')
        ON CONFLICT (nombre) DO UPDATE SET etiqueta = EXCLUDED.etiqueta RETURNING id`;
      const [adminRole] = await tx<
        { id: string }[]
      >`SELECT id FROM roles WHERE nombre = 'administrador'`;
      await tx`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash)
        VALUES (${ownerRole.id}, 'Owner', 'Demo local', 'owner@local.sigma.test', ${passwordHash})`;
      const [pdfPreset] = await tx<{ id: string }[]>`
        INSERT INTO presets_ficha (clave, etiqueta, motor_export, firma_final)
        VALUES ('local-pdf', 'PDF de demostración', 'pdf_descriptor', false) RETURNING id`;
      const [excelPreset] = await tx<{ id: string }[]>`
        INSERT INTO presets_ficha (clave, etiqueta, motor_export, firma_final)
        VALUES ('local-excel', 'Excel de demostración', 'excel_plantilla', true) RETURNING id`;

      for (const [index, code] of ['SM', 'CV', 'MINSUR'].entries()) {
        const tenant = `30300000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
        await tx`INSERT INTO organizaciones (id, nombre) VALUES (${tenant}, ${`${code} demostración local`})`;
        await tx`INSERT INTO programas (id, tenant_id, codigo, nombre, preset_ficha_id, ia_habilitada)
          VALUES (${tenant}, ${tenant}, ${code}, ${`${code} demostración local`},
            ${code === 'CV' ? excelPreset.id : pdfPreset.id}, false)`;
        const [user] = await tx<{ id: string }[]>`
          INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, programa_id)
          VALUES (${adminRole.id}, ${code}, 'Demo local', ${`${code.toLowerCase()}@local.sigma.test`}, ${passwordHash}, ${tenant}) RETURNING id`;
        await tx`INSERT INTO usuario_programa_rol (tenant_id, usuario_id, programa_id, rol_id)
          VALUES (${tenant}, ${user.id}, ${tenant}, ${adminRole.id})`;
        await tx`INSERT INTO programa_modulos (tenant_id, programa_id, modulo_clave, activo)
          SELECT ${tenant}, ${tenant}, clave, CASE WHEN clave = 'analisis_datos' THEN ${code === 'MINSUR'} ELSE true END FROM modulos`;
        await tx`INSERT INTO programa_rol_modulos (tenant_id, programa_id, rol_id, modulo_clave, visible)
          SELECT ${tenant}, ${tenant}, r.id, m.clave, true FROM roles r CROSS JOIN modulos m`;
        for (const agent of CATALOGO_AGENTES_HIGIENE) {
          const [created] = await tx<{ id: string }[]>`
            INSERT INTO agentes_monitoreo (tenant_id, programa_id, clave, nombre, tipo_referencia, meta_puntos_por_dia, catalogo_san_martin)
            VALUES (${tenant}, ${tenant}, ${agent.clave}, ${agent.nombre}, ${agent.tipoReferencia}, ${agent.metaPuntosPorDia}, ${code === 'SM'}) RETURNING id`;
          await tx`INSERT INTO programa_agentes (tenant_id, programa_id, agente_id, activo)
            VALUES (${tenant}, ${tenant}, ${created.id}, true)`;
        }
        const [client] = await tx<{ id: string }[]>`
          INSERT INTO clientes (tenant_id, programa_id, razon_social)
          VALUES (${tenant}, ${tenant}, ${`${code} cliente ficticio`}) RETURNING id`;
        const [site] = await tx<{ id: string }[]>`
          INSERT INTO sedes_mineras (tenant_id, programa_id, nombre)
          VALUES (${tenant}, ${tenant}, 'Sede local de prueba') RETURNING id`;
        await tx`INSERT INTO proyectos (tenant_id, programa_id, cliente_id, sede_minera_id, codigo, nombre, fecha_inicio, fecha_fin)
          VALUES (${tenant}, ${tenant}, ${client.id}, ${site.id}, ${`${code}-LOCAL-0001`}, 'Proyecto ficticio para desarrollo', current_date, current_date + 30)`;
      }
      await tx`UPDATE _sigma_local_bootstrap SET phase = 'ready' WHERE id = 1`;
    });
    console.log(
      'Semilla local completada: tres espacios, 51 agentes, tres proyectos y cuatro cuentas ficticias.',
    );
  } finally {
    await sql`SELECT pg_advisory_unlock(303001)`;
    await sql.end();
  }
}
main().catch((error: unknown) => {
  console.error(
    error instanceof Error
      ? error.message
      : 'Error al inicializar la base local.',
  );
  process.exit(1);
});
