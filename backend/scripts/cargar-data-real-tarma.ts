import { eq, sql } from 'drizzle-orm';
import { db } from '../src/db';
import { personal } from '../src/db/schema/auth';
import { proyectos, proyectoPersonal } from '../src/db/schema/proyectos';
import { equipos, proyectoEquipos, tiposEquipo } from '../src/db/schema/equipos';
import ExcelJS from 'exceljs';

/**
 * Script: cargar-data-real-tarma.ts
 *
 * Limpia personal y equipos existentes, y carga el headcount + equipos reales
 * de la sede/proyecto Tarma desde los archivos Excel.
 *
 * Archivos esperados:
 *   - C:\Users\User\Downloads\LISTA DE ACTIVOS SEDE TARMA.xlsx
 *   - C:\Users\User\Downloads\EQUIPOS TARMA 2026.xlsx
 *
 * Uso: node -r ts-node/register scripts/cargar-data-real-tarma.ts
 */

const PERSONAL_EXCEL = 'C:\\Users\\User\\Downloads\\LISTA DE ACTIVOS SEDE TARMA.xlsx';
const EQUIPOS_EXCEL = 'C:\\Users\\User\\Downloads\\EQUIPOS TARMA 2026.xlsx';

// IDs fijos
const PROYECTO_TARMA_ID = '7385354b-9ce5-4fbb-93a3-42052acb11d5';
const USUARIO_ADMIN_ID = '7a33df59-f017-4412-afd0-94a9c3db2401';

const FECHA_ASIGNACION = '2026-06-19';

function toISODate(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'number') {
    const d = new Date(Math.round((value - 25569) * 86400 * 1000));
    return d.toISOString().slice(0, 10);
  }
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

function limpiarTexto(value: unknown): string {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}

async function verificarProyectoTarma() {
  const [proy] = await db
    .select({ id: proyectos.id, nombre: proyectos.nombre, codigo: proyectos.codigo })
    .from(proyectos)
    .where(eq(proyectos.id, PROYECTO_TARMA_ID))
    .limit(1);
  if (!proy) throw new Error(`Proyecto Tarma (${PROYECTO_TARMA_ID}) no encontrado`);
  console.log(`Proyecto objetivo: ${proy.codigo} - ${proy.nombre}`);
  return proy;
}

type PersonalExcel = {
  codigo: string | null;
  nombresCompletos: string;
  dni: string;
  cargo: string;
  fechaIngreso: string | null;
  grupo: string;
};

type EquipoExcel = {
  codigo: string;
  numeroSerie: string;
  nombreModelo: string;
  marca: string;
  detalle: string;
  tipoEquipoId: string;
};

async function leerPersonal(): Promise<PersonalExcel[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(PERSONAL_EXCEL);
  const ws = wb.getWorksheet('ACTIVOS');
  if (!ws) throw new Error('Hoja ACTIVOS no encontrada en LISTA DE ACTIVOS SEDE TARMA.xlsx');

  const resultados: PersonalExcel[] = [];
  for (let i = 5; i <= ws.rowCount; i++) {
    const row = ws.getRow(i);
    const num = row.getCell(1).value;
    if (num === null || num === undefined || num === '') continue;

    const grupo = limpiarTexto(row.getCell(2).value);
    const codigo = limpiarTexto(row.getCell(3).value) || null;
    const nombreCompleto = limpiarTexto(row.getCell(4).value);
    const dni = limpiarTexto(row.getCell(5).value);
    const cargo = limpiarTexto(row.getCell(6).value);
    const fechaIngreso = toISODate(row.getCell(7).value);

    if (!nombreCompleto || !dni) continue;

    resultados.push({
      codigo,
      nombresCompletos: nombreCompleto,
      dni,
      cargo,
      fechaIngreso,
      grupo,
    });
  }
  console.log(`Personal leído del Excel: ${resultados.length} registros`);
  return resultados;
}

function extraerSerie(detalle: string): string {
  const patterns = [
    /s\/n[:\s]*([A-Za-z0-9\-._]+)/i,
    /S\/N[:\s]*([A-Za-z0-9\-._]+)/,
    /S\/N\s+([A-Za-z0-9\-._]+)/,
    /IMEI[:\s]*([0-9]+)/i,
    /Serie[:\s]*([A-Za-z0-9\-._]+)/i,
  ];
  for (const p of patterns) {
    const m = detalle.match(p);
    if (m) return m[1].trim();
  }
  return detalle.slice(0, 100);
}

function extraerMarcaModelo(detalle: string): { marca: string; modelo: string } {
  const limpio = detalle
    .replace(/DosÃ-metro/gi, 'Dosímetro')
    .replace(/evaluaciÃ³n/gi, 'evaluación')
    .replace(/puerto infrarojo/gi, 'Puerto infrarrojo')
    .trim();

  const marcaMatch = limpio.match(/marca:\s*([^,]+)/i);
  const modeloMatch = limpio.match(/mod(?:el)?o?:\s*([^,]+)/i);

  return {
    marca: marcaMatch ? marcaMatch[1].trim() : '',
    modelo: modeloMatch ? modeloMatch[1].trim() : '',
  };
}

function getTipoId(tiposMap: Map<string, string>, nombre: string): string {
  const id = tiposMap.get(nombre);
  if (!id) throw new Error(`Tipo de equipo "${nombre}" no encontrado en la base de datos`);
  return id;
}

function determinarTipoEquipo(codigo: string, detalle: string, tiposMap: Map<string, string>): string {
  const d = detalle.toLowerCase();
  const c = codigo.toLowerCase();

  if (c.startsWith('do_') || c.includes('dosimetro') || d.includes('dosímetro') || d.includes('dosimetro')) {
    return getTipoId(tiposMap, 'Dosímetro de Ruido');
  }
  if (c.startsWith('so_') || d.includes('sonometro') || d.includes('sonómetro')) {
    return getTipoId(tiposMap, 'Sonómetro Integrador');
  }
  if (c.startsWith('lu_') || d.includes('luxometro') || d.includes('luxómetro')) {
    return getTipoId(tiposMap, 'Luxómetro');
  }
  if (c.startsWith('et_') || d.includes('estres termico') || d.includes('wbgt') || d.includes('quesTemp')) {
    return getTipoId(tiposMap, 'Termómetro WBGT');
  }
  if (c.startsWith('bo_') || d.includes('bomba')) {
    return getTipoId(tiposMap, 'Bomba Gravimétrica');
  }
  if (c.startsWith('vb_') || d.includes('vibrometro') || d.includes('vibrómetro')) {
    return getTipoId(tiposMap, 'Vibrómetro');
  }
  if (c.startsWith('act-') || d.includes('acelerometro') || d.includes('acelerómetro')) {
    return getTipoId(tiposMap, 'Acelerómetro');
  }
  if (c.startsWith('cr_') || d.includes('calibrador')) {
    return getTipoId(tiposMap, 'Calibrador');
  }
  if (c.startsWith('mpas') || c.startsWith('mcs') || c.startsWith('pas') || d.includes('preamplificador') || d.includes('microfono')) {
    return getTipoId(tiposMap, 'Micrófono');
  }
  if (c.startsWith('lap')) return getTipoId(tiposMap, 'Laptop');
  if (c.startsWith('cel')) return getTipoId(tiposMap, 'Celular');

  return getTipoId(tiposMap, 'Otro');
}

async function leerEquipos(tiposMap: Map<string, string>): Promise<EquipoExcel[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(EQUIPOS_EXCEL);
  const ws = wb.getWorksheet('Hoja1');
  if (!ws) throw new Error('Hoja Hoja1 no encontrada en EQUIPOS TARMA 2026.xlsx');

  const resultados: EquipoExcel[] = [];
  for (let i = 2; i <= ws.rowCount; i++) {
    const row = ws.getRow(i);
    const num = row.getCell(1).value;
    if (num === null || num === undefined || num === '') continue;

    const codigo = limpiarTexto(row.getCell(2).value);
    const detalleRaw = row.getCell(7).value;
    const detalle = limpiarTexto(detalleRaw);
    if (!codigo || !detalle) continue;

    const { marca, modelo } = extraerMarcaModelo(detalle);
    const numeroSerie = extraerSerie(detalle).slice(0, 100);

    resultados.push({
      codigo,
      numeroSerie,
      nombreModelo: (modelo || detalle).slice(0, 150),
      marca: marca.slice(0, 100),
      detalle,
      tipoEquipoId: determinarTipoEquipo(codigo, detalle, tiposMap),
    });
  }
  console.log(`Equipos leídos del Excel: ${resultados.length} registros`);
  return resultados;
}

async function prepararTiposEquipo(): Promise<Map<string, string>> {
  const tiposRequeridos = [
    'Dosímetro de Ruido',
    'Sonómetro Integrador',
    'Luxómetro',
    'Termómetro WBGT',
    'Bomba Gravimétrica',
    'Vibrómetro',
    'Acelerómetro',
    'Calibrador',
    'Micrófono',
    'Laptop',
    'Celular',
    'Otro',
  ];

  // 1. Leer tipos existentes
  const existentes = await db.select({ id: tiposEquipo.id, nombre: tiposEquipo.nombre }).from(tiposEquipo);
  const tiposMap = new Map<string, string>();
  for (const row of existentes) {
    tiposMap.set(row.nombre, row.id);
  }

  // 2. Insertar solo los faltantes usando SQL raw (evita bug de onConflictDoNothing en node-postgres)
  const faltantes = tiposRequeridos.filter((nombre) => !tiposMap.has(nombre));
  for (const nombre of faltantes) {
    await db.execute(
      sql`INSERT INTO tipos_equipo (nombre, descripcion) VALUES (${nombre}, ${`Tipo de equipo: ${nombre}`})`,
    );
  }

  // 3. Releer para obtener los IDs de los recién creados
  const todos = await db.select({ id: tiposEquipo.id, nombre: tiposEquipo.nombre }).from(tiposEquipo);
  for (const row of todos) {
    tiposMap.set(row.nombre, row.id);
  }

  console.log(`Tipos de equipo disponibles: ${tiposMap.size}`);
  return tiposMap;
}

function separarNombresApellidos(nombreCompleto: string): { nombres: string; apellidos: string } {
  const partes = nombreCompleto.split(' ').filter(Boolean);
  if (partes.length <= 2) {
    return { nombres: partes[0] ?? '', apellidos: partes.slice(1).join(' ') };
  }
  // Asumir 2 apellidos y el resto nombres, o viceversa.
  // Heurística simple: si hay 4+ palabras, últimas 2 son apellidos.
  const apellidos = partes.slice(-2).join(' ');
  const nombres = partes.slice(0, -2).join(' ');
  return { nombres, apellidos };
}

async function main() {
  console.log('=== CARGA DE DATA REAL TARMA ===\n');

  await verificarProyectoTarma();

  // 1. Limpiar personal y equipos existentes
  console.log('\n1. Eliminando personal y equipos anteriores...');
  const personalEliminado = await db.delete(personal).where(sql`1=1`);
  console.log(`   Personal eliminado: ${personalEliminado.rowCount}`);
  const equiposEliminados = await db.delete(equipos).where(sql`1=1`);
  console.log(`   Equipos eliminados: ${equiposEliminados.rowCount}`);

  // 2. Preparar tipos de equipo
  console.log('\n2. Preparando tipos de equipo...');
  const tiposMap = await prepararTiposEquipo();

  // 3. Leer y cargar personal
  console.log('\n3. Cargando headcount real de Tarma...');
  const personalList = await leerPersonal();
  const personalInserts = personalList.map((p) => {
    const { nombres, apellidos } = separarNombresApellidos(p.nombresCompletos);
    return {
      dni: p.dni,
      nombres,
      apellidos,
      nombresCompletos: p.nombresCompletos,
      cargo: p.cargo || 'Personal de Tarma',
      areaNombre: 'SEDE TARMA',
      codSap: p.codigo,
      fechaIngreso: p.fechaIngreso,
      grupo: p.grupo,
    disponibilidad: 'disponible' as const,
    activo: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
});

const personalCreado = await db.insert(personal).values(personalInserts).returning({ id: personal.id, dni: personal.dni });
  console.log(`   Personal insertado: ${personalCreado.length}`);

  // 4. Asignar personal al proyecto Tarma
  console.log('\n4. Asignando personal al proyecto Tarma...');
  const asignacionesPersonal = personalCreado.map((p) => ({
    proyectoId: PROYECTO_TARMA_ID,
    personalId: p.id,
    rolEnProyecto: 'Operativo',
    fechaAsignacion: FECHA_ASIGNACION,
    asignadoPor: USUARIO_ADMIN_ID,
  }));
  await db.insert(proyectoPersonal).values(asignacionesPersonal);
  console.log(`   Asignaciones de personal: ${asignacionesPersonal.length}`);

  // 5. Leer y cargar equipos
  console.log('\n5. Cargando equipos reales de Tarma...');
  const equiposList = await leerEquipos(tiposMap);

  // Evitar duplicados de serie
  const seriesVistas = new Set<string>();
  const equiposUnicos = equiposList.filter((e) => {
    if (seriesVistas.has(e.numeroSerie)) return false;
    seriesVistas.add(e.numeroSerie);
    return true;
  });
  if (equiposUnicos.length < equiposList.length) {
    console.log(`   Equipos omitidos por serie duplicada: ${equiposList.length - equiposUnicos.length}`);
  }

  const equiposCreados: Array<{ id: string; numeroSerie: string }> = [];
  const now = new Date().toISOString();
  for (const e of equiposUnicos) {
    const r = await db.execute<{
      id: string;
      numero_serie: string;
    }>(sql`
      INSERT INTO equipos
        (tipo_equipo_id, numero_serie, nombre_modelo, marca, estado_calibracion, estado_operatividad, ubicacion, activo, created_at, updated_at)
      VALUES
        (${e.tipoEquipoId}, ${e.numeroSerie}, ${e.nombreModelo}, ${e.marca}, 'sin_certificado', 'operativo', 'en_oficina', true, ${now}, ${now})
      RETURNING id, numero_serie
    `);
    const row = r.rows[0];
    if (!row) throw new Error(`No se pudo insertar el equipo con serie ${e.numeroSerie}`);
    equiposCreados.push({ id: row.id, numeroSerie: row.numero_serie });
  }
  console.log(`   Equipos insertados: ${equiposCreados.length}`);

  // 6. Asignar equipos al proyecto Tarma
  console.log('\n6. Asignando equipos al proyecto Tarma...');
  const asignacionesEquipos = equiposCreados.map((e) => ({
    proyectoId: PROYECTO_TARMA_ID,
    equipoId: e.id,
    fechaAsignacion: FECHA_ASIGNACION,
    asignadoPor: USUARIO_ADMIN_ID,
  }));
  await db.insert(proyectoEquipos).values(asignacionesEquipos);
  console.log(`   Asignaciones de equipos: ${asignacionesEquipos.length}`);

  // 7. Resumen
  console.log('\n=== RESUMEN ===');
  const totalPersonal = await db.select({ count: sql<number>`count(*)::int` }).from(proyectoPersonal).where(eq(proyectoPersonal.proyectoId, PROYECTO_TARMA_ID));
  const totalEquipos = await db.select({ count: sql<number>`count(*)::int` }).from(proyectoEquipos).where(eq(proyectoEquipos.proyectoId, PROYECTO_TARMA_ID));
  console.log(`Personal asignado a Tarma: ${totalPersonal[0].count}`);
  console.log(`Equipos asignados a Tarma: ${totalEquipos[0].count}`);
}

main()
  .then(() => {
    console.log('\n✅ Carga completada.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n❌ Error:', err.message);
    console.error(err.stack);
    process.exit(1);
  });
