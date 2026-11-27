/** Reparación acotada de cuatro tablas ausentes previas a 0117. No borra historial. */
import 'dotenv/config';
import postgres from 'postgres';
import { readFileSync } from 'node:fs';

const modo = process.argv[2] || '--check';
if (!['--check', '--apply'].includes(modo) || process.argv.length > 3) {
  throw new Error('Uso: node scripts/reparar-pre117.mjs [--check|--apply]');
}
const url = process.env.DATABASE_URL_ADMIN || process.env.DATABASE_URL;
if (!url) throw new Error('Falta conexión de base de datos.');
const sql = postgres(url, { max: 1, connect_timeout: 10 });
const archivo = (nombre) => readFileSync(new URL('../drizzle/' + nombre, import.meta.url), 'utf8');
const requeridas = JSON.parse(archivo('0117_organizaciones_tenant.sql').match(/tablas jsonb := '([^']+)'/)[1]);
try {
  await sql.begin(modo === '--check' ? 'read only' : '', async (tx) => {
    const [contexto] = await tx`SELECT current_database() AS base, current_user AS usuario, current_schema() AS esquema`;
    const faltantes = [];
    for (const tabla of requeridas) {
      const [fila] = await tx`SELECT to_regclass(${'public.' + tabla})::text AS relacion`;
      if (!fila.relacion) faltantes.push(tabla);
    }
    console.log(JSON.stringify({ ...contexto, modo, faltantes }, null, 2));
    if (modo === '--check') return;
    if (contexto.esquema !== 'public') throw new Error('El esquema activo debe ser public. Revisar search_path.');
    if (faltantes.length === 0) { console.log('No hay tablas ausentes; no se modifica nada.'); return; }
    const permitidas = ['oportunidades_comerciales', 'proyecto_headcount_importaciones',
      'proyecto_headcounts', 'regimenes_laborales'];
    if (faltantes.some((tabla) => !permitidas.includes(tabla))) {
      throw new Error('Faltan otras tablas; esta reparación no aplica. No se ha modificado nada.');
    }
    await tx`SELECT pg_advisory_xact_lock(hashtext('reparar_pre117'))`;
    const [tenant] = await tx`SELECT to_regclass('public.organizaciones')::text AS relacion`;
    if (tenant.relacion) throw new Error('Ya existe organizaciones; revisar el estado de 0117 antes de reparar.');
    const plan = [];
    if (faltantes.includes('regimenes_laborales')) plan.push('0029b_dias_descanso_regimenes.sql');
    if (faltantes.includes('oportunidades_comerciales')) {
      plan.push('0031_oportunidades_comerciales.sql', '0032_cotizacion_conversion.sql');
    }
    if (faltantes.includes('proyecto_headcounts')) plan.push('0033b_proyecto_headcounts.sql');
    if (faltantes.includes('proyecto_headcounts') || faltantes.includes('proyecto_headcount_importaciones')) {
      plan.push('0034_proyecto_headcounts_import_info.sql');
    }
    console.log('Migraciones de reparación:', plan.join(', '));
    for (const nombre of plan) {
      await tx.unsafe(archivo(nombre));
    }
    for (const tabla of requeridas) {
      const [fila] = await tx`SELECT to_regclass(${'public.' + tabla})::text AS relacion`;
      if (!fila.relacion) throw new Error(`Sigue faltando ${tabla}; se revierte toda la reparación.`);
    }
    console.log('Tablas y columnas posteriores restauradas. Historial conservado. Continúa con npm.cmd run db:migrate.');
  });
} finally {
  await sql.end();
}
