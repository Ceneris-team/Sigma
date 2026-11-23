/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return -- script de QA: las filas de `postgres` y las tablas de Drizzle llegan como `any` al lint con tipos. */
/**
 * Integración real con PostgreSQL. SOLO para una base desechable vacía creada
 * desde el schema actual (drizzle-kit push). Reconstruye las columnas legadas,
 * comprueba rollback por conflicto y ejecuta el backfill + escrituras adversas.
 * Exige HT20_TEST_DATABASE_URL; nunca usa DATABASE_URL ni carga .env.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq } from 'drizzle-orm';
import * as schema from '../src/db/schema';
import {
  TABLAS_NEGOCIO,
  TABLAS_TENANT_POSTERIORES_A_0117,
} from '../src/db/tenant-manifest';
import { verificarOrganizaciones } from './verificar-organizaciones';
import { programaContextoStorage } from '../src/common/programa-contexto';
import { PersonalSapService } from '../src/modules/personal/personal-sap.service';
import { obtenerEquipoIdNoAplicaMonitoreo } from '../src/modules/monitoreo/monitoreo-equipo-no-aplica.util';

async function main() {
  const url = process.env.HT20_TEST_DATABASE_URL;
  if (!url || !/ht20|test|_ci/i.test(new URL(url).pathname))
    throw new Error(
      'Exige HT20_TEST_DATABASE_URL a una base desechable de pruebas.',
    );
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  const ids = Object.fromEntries(
    [
      'sm',
      'cv',
      'demo',
      'minsur',
      'csm',
      'ccv',
      'ssm',
      'scv',
      'psm',
      'pcv',
      'asm',
      'acv',
      'persona',
      'personaCV',
      'ficha',
      'regimen',
      'importacion',
    ].map((k) => [k, randomUUID()]),
  );
  let comprobaciones = 0;
  const ok = (detalle: string) => {
    comprobaciones++;
    console.log(`OK ${comprobaciones}: ${detalle}`);
  };
  const rechaza = async (query: () => Promise<unknown>, codigo: string) => {
    await assert.rejects(query, (e: any) => e.code === codigo);
  };
  try {
    // Evita reconstruir una base que contenga datos, incluso si su nombre encaja.
    for (const tabla of [
      ...TABLAS_NEGOCIO,
      ...TABLAS_TENANT_POSTERIORES_A_0117,
    ]) {
      if (
        !(await sql`SELECT to_regclass(${`public.${tabla}`}) AS tabla`)[0].tabla
      )
        continue;
      const [r] = await sql.unsafe(`SELECT count(*)::int AS n FROM "${tabla}"`);
      assert.equal(r.n, 0, `La base debe estar vacía: ${tabla}`);
    }
    await sql`BEGIN`;
    // La base anterior a HT-20 no tenía las tablas nacidas después de 0117.
    for (const tabla of TABLAS_TENANT_POSTERIORES_A_0117) {
      await sql.unsafe(`DROP TABLE IF EXISTS "${tabla}" CASCADE`);
    }
    for (const tabla of TABLAS_NEGOCIO) {
      await sql.unsafe(
        `DROP TRIGGER IF EXISTS ht20_tenant ON "${tabla}"; DROP TRIGGER IF EXISTS ht20_organizacion ON "${tabla}"; ALTER TABLE "${tabla}" DROP COLUMN tenant_id CASCADE`,
      );
      if (
        [
          'clientes',
          'sedes_mineras',
          'agentes_monitoreo',
          'catalogo_opciones',
          'tipos_equipo',
          'equipos',
          'proyectos',
        ].includes(tabla)
      ) {
        await sql.unsafe(
          `ALTER TABLE "${tabla}" ALTER COLUMN programa_id DROP NOT NULL`,
        );
      }
    }
    // HU-26 (0122) es posterior a 0117: las fichas legadas no traían versión
    // de agente. Su tabla ya se quitó arriba; sus columnas quedan opcionales.
    await sql.unsafe(
      `ALTER TABLE fichas_monitoreo ALTER COLUMN agente_version_id DROP NOT NULL, ALTER COLUMN agente_definicion DROP NOT NULL`,
    );
    await sql.unsafe(`DROP TABLE organizaciones; ALTER TABLE personal ALTER COLUMN programa_origen_id DROP NOT NULL;
      ALTER TABLE personal ADD CONSTRAINT personal_dni_key UNIQUE(dni);
      ALTER TABLE personal_sap ADD CONSTRAINT personal_sap_cod_sap_key UNIQUE(cod_sap);
      ALTER TABLE regimenes_laborales ADD CONSTRAINT regimenes_laborales_codigo_key UNIQUE(codigo);`);
    await sql`INSERT INTO programas (id,nombre,codigo,personal_sin_programa) VALUES (${ids.sm},'San Martín','SM',true),(${ids.cv},'Cerro Verde','CV',false),(${ids.minsur},'Minsur','MINSUR',false)`;
    await sql`INSERT INTO programas (id,nombre,codigo,es_demo,plantilla_codigo) VALUES (${ids.demo},'Demo','DEMO-CV',true,'CV')`;
    await sql`INSERT INTO clientes (id,razon_social) VALUES (${ids.csm},'Cliente SM'),(${ids.ccv},'Cliente CV')`;
    await sql`INSERT INTO sedes_mineras (id,nombre) VALUES (${ids.ssm},'TARMA'),(${ids.scv},'CERRO VERDE')`;
    await sql`INSERT INTO proyectos (id,nombre,programa_id,cliente_id,sede_minera_id,fecha_inicio,fecha_fin) VALUES
      (${ids.psm},'Proyecto SM',${ids.sm},${ids.csm},${ids.ssm},'2026-10-01','2026-10-31'),
      (${ids.pcv},'Proyecto CV',${ids.cv},${ids.csm},${ids.scv},'2026-10-01','2026-10-31')`;
    await sql`INSERT INTO agentes_monitoreo (id,nombre,clave,catalogo_san_martin) VALUES (${ids.asm},'Dosimetría SM','dosimetria',true),(${ids.acv},'Dosimetría CV','dosimetria',false)`;
    await sql`INSERT INTO personal (id,dni,nombres,apellidos) VALUES (${ids.persona},'12345678','Ana','Prueba')`;
    await sql`INSERT INTO personal (id,dni,nombres,apellidos) VALUES (${ids.personaCV},'87654321','Persona','CV')`;
    await sql`INSERT INTO proyecto_personal (proyecto_id,personal_id,fecha_asignacion) VALUES (${ids.pcv},${ids.personaCV},'2026-10-28')`;
    await sql`INSERT INTO fichas_monitoreo (id,proyecto_id,personal_id,agente_id,fecha_campo,hora_inicio,hora_fin,unidad) VALUES (${ids.ficha},${ids.psm},${ids.persona},${ids.asm},'2026-10-28','08:00','09:00','dBA')`;
    await sql`INSERT INTO regimenes_laborales (id,codigo,nombre,dias_trabajo,dias_descanso) VALUES (${ids.regimen},'14x7','14x7',14,7)`;
    await sql`INSERT INTO cronograma_dias (proyecto_id,fecha,tipo_dia,regimen_id) VALUES (${ids.psm},'2026-10-28','campo',${ids.regimen}),(${ids.pcv},'2026-10-28','campo',${ids.regimen})`;
    await sql`INSERT INTO catalogo_opciones (campo,valor) VALUES ('cv_estado','Bueno')`;
    await sql`INSERT INTO personal_sap (cod_sap,nombre_completo_sap) VALUES ('100','Trabajador CV')`;
    await sql`INSERT INTO equipos_fuente_vibracion (sede,equipo) VALUES ('TARMA','Camión SM')`;
    await sql`COMMIT`;
    const migracion = readFileSync(
      join(__dirname, '..', 'drizzle', '0117_organizaciones_tenant.sql'),
      'utf8',
    );

    await assert.rejects(() => sql.unsafe(migracion), /cruza organizaciones/);
    await sql`ROLLBACK`;
    const [rollback] = await sql`SELECT to_regclass('organizaciones') AS tabla`;
    assert.equal(rollback.tabla, null);
    const [columnas] =
      await sql`SELECT count(*)::int n FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`;
    assert.equal(columnas.n, 0);
    ok('un cliente compartido entre SM/CV aborta sin cambios parciales');

    await sql`UPDATE proyectos SET cliente_id=${ids.ccv} WHERE id=${ids.pcv}`;
    await sql.unsafe(migracion);
    assert.deepEqual(await verificarOrganizaciones(sql, '0117'), []);
    const [fila] =
      await sql`SELECT tenant_id, programa_origen_id FROM personal WHERE id=${ids.persona}`;
    assert.equal(fila.tenant_id, ids.sm);
    assert.equal(fila.programa_origen_id, ids.sm);
    assert.equal(
      (await sql`SELECT tenant_id FROM personal WHERE id=${ids.personaCV}`)[0]
        .tenant_id,
      ids.cv,
    );
    assert.equal(
      (await sql`SELECT tenant_id FROM personal_sap`)[0].tenant_id,
      ids.cv,
    );
    assert.equal(
      (await sql`SELECT tenant_id FROM fichas_monitoreo`)[0].tenant_id,
      ids.sm,
    );
    assert.equal(
      (await sql`SELECT tenant_id FROM catalogo_opciones`)[0].tenant_id,
      ids.cv,
    );
    ok('backfill de catálogos, personal, fichas, SAP y fuentes SM/CV');

    assert.equal(
      (await sql`SELECT count(*)::int n FROM regimenes_laborales`)[0].n,
      4,
    );
    assert.equal(
      (
        await sql`SELECT count(*)::int n FROM cronograma_dias d JOIN regimenes_laborales r ON r.id=d.regimen_id WHERE d.tenant_id=r.tenant_id`
      )[0].n,
      2,
    );
    ok(
      'los regímenes compartidos se copian y cada cronograma conserva su definición',
    );

    await sql.unsafe(migracion);
    assert.equal(
      (await sql`SELECT count(*)::int n FROM regimenes_laborales`)[0].n,
      4,
    );
    ok('migración repetible sin duplicación');
    for (const codigo of ['SM', 'CV', 'DEMO-CV', 'MINSUR']) {
      const [org] =
        await sql`SELECT o.* FROM organizaciones o JOIN programas p ON p.tenant_id=o.id WHERE p.codigo=${codigo}`;
      assert.equal(org.plan, 'estandar');
      assert.deepEqual(org.configuracion, {});
    }
    ok(
      'organizaciones de clientes, Minsur y demo con plan, estado y configuración',
    );

    const orm = drizzle(sql, { schema });
    const [nueva] = await orm
      .insert(schema.programas)
      .values({ nombre: 'Nuevo cliente', codigo: 'NUEVO' })
      .returning();
    assert.equal(nueva.tenantId, nueva.id);
    assert.equal(
      (
        await sql`SELECT count(*)::int n FROM regimenes_laborales WHERE tenant_id=${nueva.id}`
      )[0].n,
      12,
    );
    const [cliente] = await orm
      .insert(schema.clientes)
      .values({ razonSocial: 'Cliente nuevo', programaId: nueva.id })
      .returning();
    assert.equal(cliente.tenantId, nueva.id);
    const [historial] = await orm
      .insert(schema.historialFicha)
      .values({ fichaId: ids.ficha, accion: 'editada' })
      .returning();
    assert.equal(historial.tenantId, ids.sm);
    ok(
      'altas reales con Drizzle, raíces y descendientes, sin estado de sesión',
    );

    await rechaza(
      () => sql`INSERT INTO clientes (razon_social) VALUES ('Sin dueño')`,
      '23502',
    );
    await rechaza(
      () =>
        sql`INSERT INTO clientes (razon_social,tenant_id) VALUES ('Inexistente',${randomUUID()})`,
      '23503',
    );
    ok('escrituras sin dueño o con organización inexistente rechazadas');
    await rechaza(
      () => sql`UPDATE proyectos SET cliente_id=${ids.ccv} WHERE id=${ids.psm}`,
      '23514',
    );
    await rechaza(
      () =>
        sql`UPDATE fichas_monitoreo SET agente_id=${ids.acv} WHERE id=${ids.ficha}`,
      '23514',
    );
    await rechaza(
      () =>
        sql`UPDATE personal SET tenant_id=${ids.cv} WHERE id=${ids.persona}`,
      '23514',
    );
    await rechaza(
      () =>
        sql`INSERT INTO historial_ficha (ficha_id,accion,tenant_id) VALUES (${ids.ficha},'editada',${ids.cv})`,
      '23514',
    );
    ok(
      'relaciones cruzadas y traslado de organización rechazados en INSERT/UPDATE',
    );
    // Las claves compuestas también protegen al desactivar el trigger de derivación.
    await sql`ALTER TABLE proyectos DISABLE TRIGGER ht20_tenant`;
    try {
      await rechaza(
        () =>
          sql`UPDATE proyectos SET cliente_id=${ids.ccv} WHERE id=${ids.psm}`,
        '23503',
      );
    } finally {
      await sql`ALTER TABLE proyectos ENABLE TRIGGER ht20_tenant`;
    }
    ok('la integridad no depende solo de los triggers de aplicación');

    await sql`INSERT INTO personal (dni,nombres,apellidos,programa_origen_id) VALUES ('12345678','Otra','Persona',${ids.cv})`;
    await rechaza(
      () =>
        sql`INSERT INTO personal (dni,nombres,apellidos,programa_origen_id) VALUES ('12345678','Duplicada','Persona',${ids.sm})`,
      '23505',
    );
    ok('DNI independiente por organización y único dentro de cada cliente');
    await rechaza(
      () =>
        sql`UPDATE organizaciones SET configuracion='[]'::jsonb WHERE id=${ids.sm}`,
      '23514',
    );
    await rechaza(
      () => sql`UPDATE organizaciones SET plan='' WHERE id=${ids.sm}`,
      '23514',
    );
    await rechaza(
      () =>
        sql`UPDATE organizaciones SET estado='inventado' WHERE id=${ids.sm}`,
      '23514',
    );
    await sql`UPDATE organizaciones SET plan='empresa',configuracion='{"zonaHoraria":"America/Lima"}' WHERE id=${ids.sm}`;
    await sql`UPDATE programas SET nombre='San Martín actualizado' WHERE id=${ids.sm}`;
    const [org] = await sql`SELECT * FROM organizaciones WHERE id=${ids.sm}`;
    assert.equal(org.plan, 'empresa');
    assert.equal(org.nombre, 'San Martín actualizado');
    assert.deepEqual(org.configuracion, { zonaHoraria: 'America/Lima' });
    ok('metadatos válidos, renombrado compatible y configuración preservada');

    const enEspacio = <T>(id: string, codigo: string, fn: () => Promise<T>) =>
      programaContextoStorage.run(
        { id, codigo, esDemo: false, plantillaCodigo: null },
        fn,
      );
    const sap = new PersonalSapService(orm);
    assert.equal(
      await enEspacio(ids.sm, 'SM', () => sap.buscarPorCodSap('100')),
      null,
    );
    assert.equal(
      (await enEspacio(ids.cv, 'CV', () => sap.buscarPorCodSap('100')))
        ?.nombreCompletoSap,
      'Trabajador CV',
    );
    await sql`INSERT INTO personal_sap (cod_sap,nombre_completo_sap,tenant_id) VALUES ('100','Trabajador SM',${ids.sm})`;
    await enEspacio(ids.sm, 'SM', () =>
      sap.actualizar('100', { puesto: 'Puesto SM' }),
    );
    assert.equal(
      (await enEspacio(ids.cv, 'CV', () => sap.buscarPorCodSap('100')))?.puesto,
      null,
    );
    assert.equal(
      (await enEspacio(ids.sm, 'SM', () => sap.listar({}))).items[0]
        .nombreCompletoSap,
      'Trabajador SM',
    );
    await enEspacio(ids.sm, 'SM', () => sap.eliminar('100'));
    assert.equal(
      (await enEspacio(ids.cv, 'CV', () => sap.buscarPorCodSap('100')))
        ?.nombreCompletoSap,
      'Trabajador CV',
    );
    ok(
      'el servicio SAP lista, lee, edita y elimina solo su organización con códigos repetidos',
    );

    const equipoSM = await enEspacio(ids.sm, 'SM', () =>
      obtenerEquipoIdNoAplicaMonitoreo(orm),
    );
    const equipoCV = await enEspacio(ids.cv, 'CV', () =>
      obtenerEquipoIdNoAplicaMonitoreo(orm),
    );
    assert.notEqual(equipoSM, equipoCV);
    assert.equal(
      await enEspacio(ids.sm, 'SM', () =>
        obtenerEquipoIdNoAplicaMonitoreo(orm),
      ),
      equipoSM,
    );
    ok('el equipo lógico No aplica es propio de cada organización');

    const [demo] = await orm
      .insert(schema.programas)
      .values({ nombre: 'Demo retirado', codigo: 'DEMO-RET', esDemo: true })
      .returning();
    await orm
      .insert(schema.catalogoOpciones)
      .values({ programaId: demo.id, campo: 'estado', valor: 'Nuevo' });
    await orm.delete(schema.programas).where(eq(schema.programas.id, demo.id));
    assert.equal(
      (
        await sql`SELECT count(*)::int n FROM catalogo_opciones WHERE tenant_id=${demo.id}`
      )[0].n,
      0,
    );
    assert.equal(
      (await sql`SELECT estado FROM organizaciones WHERE id=${demo.id}`)[0]
        .estado,
      'inactivo',
    );
    ok(
      'retirar un demo elimina su catálogo y desactiva su raíz de organización',
    );
    assert.deepEqual(await verificarOrganizaciones(sql, '0117'), []);
    await sql.begin(async (tx) => {
      await tx`CREATE TABLE public.qa_tabla_sin_inventario (programa_id uuid)`;
      const errores = await verificarOrganizaciones(
        tx as unknown as postgres.Sql,
        '0117',
      );
      assert.deepEqual(errores, [
        'qa_tabla_sin_inventario: tabla fuera del inventario tenant',
      ]);
      await tx`DROP TABLE public.qa_tabla_sin_inventario`;
    });
    ok(
      'el verificador detecta tablas nuevas con programa_id fuera del inventario',
    );

    for (const archivo of [
      '0116b_gas_archivos_originales.sql',
      '0117b_retencion_legal.sql',
      '0126_tenant_archivos_retencion.sql',
      '0137_originales_fk_tenant.sql',
    ]) {
      await sql.unsafe(
        readFileSync(join(__dirname, '..', 'drizzle', archivo), 'utf8'),
      );
    }
    const insertarOriginal = (importacion: string) => sql`
      INSERT INTO gas_archivos_originales (id, programa_id, tenant_id, importacion_id,
        nombre_archivo, tipo_mime, contenido, sha256, tamano_bytes)
      VALUES (${randomUUID()}, ${ids.sm}, ${ids.sm}, ${importacion}, 'qa.xlsx',
        'application/octet-stream', decode('41','hex'), repeat('a',64), 1)
      RETURNING id`;
    await sql`INSERT INTO gas_importaciones (id, programa_id, nombre_archivo)
      VALUES (${ids.importacion}, ${ids.minsur}, 'minsur.xlsx')`;
    await rechaza(() => insertarOriginal(ids.importacion), '23514');
    await sql`ALTER TABLE gas_archivos_originales DISABLE TRIGGER ht20_tenant`;
    try {
      await rechaza(() => insertarOriginal(ids.importacion), '23503');
    } finally {
      await sql`ALTER TABLE gas_archivos_originales ENABLE TRIGGER ht20_tenant`;
    }
    const propia = randomUUID();
    await sql`INSERT INTO gas_importaciones (id, programa_id, nombre_archivo)
      VALUES (${propia}, ${ids.sm}, 'sm.xlsx')`;
    const [original] = await insertarOriginal(propia);
    await sql`DELETE FROM gas_importaciones WHERE id=${propia}`;
    const [conservado] =
      await sql`SELECT programa_id, tenant_id, importacion_id, encode(contenido, 'hex') AS contenido
      FROM gas_archivos_originales WHERE id=${original.id}`;
    assert.deepEqual(
      { ...conservado },
      {
        programa_id: ids.sm,
        tenant_id: ids.sm,
        importacion_id: null,
        contenido: '41',
      },
    );

    const [recurso] =
      await sql`INSERT INTO retencion_recursos (programa_id, tipo, fuente, recurso_id, nombre, fecha_base)
      VALUES (${ids.minsur}, 'documentos', 'qa', ${randomUUID()}, 'Recurso Minsur', now()) RETURNING id`;
    await sql`ALTER TABLE retencion_archivos_pendientes DISABLE TRIGGER ht20_tenant`;
    try {
      await rechaza(
        () => sql`INSERT INTO retencion_archivos_pendientes (programa_id, tenant_id, recurso_registro_id, url)
        VALUES (${ids.sm}, ${ids.sm}, ${recurso.id}, '/uploads/qa.xlsx')`,
        '23503',
      );
    } finally {
      await sql`ALTER TABLE retencion_archivos_pendientes ENABLE TRIGGER ht20_tenant`;
    }
    ok(
      'SIG-245: las claves compuestas rechazan cruces y el borrado conserva el original en su tenant',
    );
    console.log(
      `HT-20: ${comprobaciones} grupos de integración aprobados; ${TABLAS_NEGOCIO.length} tablas verificadas.`,
    );
  } finally {
    await sql.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
