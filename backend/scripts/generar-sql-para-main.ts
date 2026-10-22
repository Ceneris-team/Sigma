import ExcelJS from 'exceljs';
import bcrypt from 'bcrypt';
import fs from 'fs';
import path from 'path';
import { claveRequerida } from './clave-requerida';

/**
 * Script: generar-sql-para-main.ts
 *
 * Genera un archivo SQL portable con:
 *   - Sedes mineras
 *   - Cliente de prueba
 *   - Usuarios: Liliana + monitoristas 1/2/3 (contraseñas seguras)
 *   - Tipos de equipo
 *   - Headcount real Tarma (Excel)
 *   - Equipos reales Tarma (Excel)
 *   - Asignaciones al proyecto Tarma
 *
 * Salida: scripts/main-data-tarma.sql
 *
 * Uso: npx ts-node scripts/generar-sql-para-main.ts
 */

const OUT_FILE = path.resolve(__dirname, 'main-data-tarma.sql');
const PERSONAL_EXCEL = 'C:\\Users\\User\\Downloads\\LISTA DE ACTIVOS SEDE TARMA.xlsx';
const EQUIPOS_EXCEL = 'C:\\Users\\User\\Downloads\\EQUIPOS TARMA 2026.xlsx';

const FECHA_ASIGNACION = '2026-06-19';

// IDs fijos (deben coincidir con los de la BD destino)
const PROYECTO_TARMA_ID = '7385354b-9ce5-4fbb-93a3-42052acb11d5';
const CLIENTE_PRUEBA_ID = 'c5c5c5c5-c5c5-45c5-a5c5-c5c5c5c5c5c5';
const ADMIN_USER_ID = '7a33df59-f017-4412-afd0-94a9c3db2401';
const ROL_LIDER_ID = '91ff14cf-18ca-4831-a31b-6a76c15e4d4f';
const ROL_MONITORISTA_ID = '35e68c9f-34d8-46a1-8ba5-1a31ab86bd11';
const SEDE_TARMA_ID = '8c607cd7-f5e1-4109-9ed3-1c506a585d29';

// IDs de sedes (fijos de la BD local)
const SEDES = [
  { id: 'd2d2d2d2-d2d2-42d2-a2d2-d2d2d2d2d2d2', nombre: 'Complejo Minero Cerro de Pasco', ubicacion: 'Cerro de Pasco, Pasco', diasTraslado: 3, diasInduccion: 1 },
  { id: 'd3d3d3d3-d3d3-43d3-a3d3-d3d3d3d3d3d3', nombre: 'Mina Integrada Yauli', ubicacion: 'Yauli, Junín', diasTraslado: 2, diasInduccion: 1 },
  { id: 'd4d4d4d4-d4d4-44d4-a4d4-d4d4d4d4d4d4', nombre: 'Unidad de Beneficio Casapalca', ubicacion: 'Casapalca, Lima', diasTraslado: 1, diasInduccion: 1 },
  { id: 'd5d5d5d5-d5d5-45d5-a5d5-d5d5d5d5d5d5', nombre: 'Planta Concentradora Morococha', ubicacion: 'Morococha, Junín', diasTraslado: 2, diasInduccion: 1 },
  { id: 'd1d1d1d1-d1d1-41d1-a1d1-d1d1d1d1d1d1', nombre: 'Unidad Minera La Oroya', ubicacion: 'La Oroya, Junín', diasTraslado: 2, diasInduccion: 1 },
  { id: '8c7bed1a-51f1-4eaf-a58c-562fa8bf5a1e', nombre: 'CRDC', ubicacion: '', diasTraslado: 1, diasInduccion: 0 },
  { id: '1b9c3d26-4268-45c3-aec1-703a9589ebaf', nombre: 'SHOUGANG', ubicacion: '', diasTraslado: 1, diasInduccion: 0 },
  { id: 'b3c83b1d-4b7c-4a50-a3ee-2ca698900c44', nombre: 'ATOCONGO', ubicacion: null, diasTraslado: 0, diasInduccion: 0 },
  { id: 'a242414d-01e8-4db7-8bc6-99c72b2f644d', nombre: 'PUCARA', ubicacion: null, diasTraslado: 0, diasInduccion: 0 },
  { id: '8c607cd7-f5e1-4109-9ed3-1c506a585d29', nombre: 'TARMA', ubicacion: null, diasTraslado: 0, diasInduccion: 0 },
  { id: '1cb4b96f-1c74-45eb-9512-a2266b54cb76', nombre: 'TEMBLADERA', ubicacion: null, diasTraslado: 0, diasInduccion: 0 },
  { id: 'ff4840df-9e33-4b88-84d3-f679babe06b7', nombre: 'SEDE CENTRAL', ubicacion: null, diasTraslado: 0, diasInduccion: 0 },
  { id: '0bb3e8a2-4b9c-4a8a-85a7-6a6c6e02616d', nombre: 'LA TAPADA', ubicacion: null, diasTraslado: 0, diasInduccion: 0 },
  { id: '32e24826-7bd1-406e-9dbc-41e3cfde0384', nombre: 'INMACULADA', ubicacion: null, diasTraslado: 0, diasInduccion: 0 },
];

// `emailAnterior` es el correo genérico original: el SQL generado lo renombra
// antes de los INSERT para que la cuenta existente se actualice en vez de chocar
// por clave primaria con un id ya usado.
const USUARIOS: Array<{
  id: string;
  email: string;
  emailAnterior?: string;
  // DNI del registro en `personal` con el que se enlaza la cuenta (usuarios.personal_id).
  dni?: string;
  nombres: string;
  apellidos: string;
  rolNombre: string;
  password: string;
  passwordHash?: string;
}> = [
  {
    id: '071bbf4f-63a0-4a7a-bdbb-3952e7eaa15f',
    email: 'icuripuri@sigma.pe',
    emailAnterior: 'monitorista1@sigma.pe',
    dni: '73893293',
    nombres: 'Israel',
    apellidos: 'Curipuri Curo',
    rolNombre: 'monitorista',
    password: claveRequerida('CLAVE_ICURIPURI'),
  },
  {
    id: 'dd9ebc6b-f1db-489b-9fff-8e96e72e9f0a',
    email: 'vpuma@sigma.pe',
    emailAnterior: 'monitorista2@sigma.pe',
    dni: '72500001',
    nombres: 'Vladimir',
    apellidos: 'Puma Sandoval',
    rolNombre: 'monitorista',
    password: claveRequerida('CLAVE_VPUMA'),
  },
  {
    id: 'f801ad35-ee31-407d-9103-3c7acd687045',
    email: 'jrodriguez@sigma.pe',
    emailAnterior: 'monitorista3@sigma.pe',
    dni: '76967181',
    nombres: 'Jim',
    apellidos: 'Rodriguez Tincopa',
    rolNombre: 'monitorista',
    password: claveRequerida('CLAVE_JRODRIGUEZ'),
  },
  {
    id: '55555555-5555-4555-a555-555555555555',
    email: 'liliana@sigma.pe',
    nombres: 'Liliana',
    apellidos: '',
    rolNombre: 'lider_proyecto',
    password: claveRequerida('CLAVE_LILIANA'),
  },
];

const TIPOS_EQUIPO = [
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

function sqlString(value: string | null | undefined): string {
  if (value === null || value === undefined) return 'NULL';
  return `'${value.replace(/'/g, "''")}'`;
}

async function hashPasswords() {
  for (const u of USUARIOS) {
    u.passwordHash = await bcrypt.hash(u.password, 10);
  }
}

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

function separarNombresApellidos(nombreCompleto: string): { nombres: string; apellidos: string } {
  const partes = nombreCompleto.split(' ').filter(Boolean);
  if (partes.length <= 2) {
    return { nombres: partes[0] ?? '', apellidos: partes.slice(1).join(' ') };
  }
  const apellidos = partes.slice(-2).join(' ');
  const nombres = partes.slice(0, -2).join(' ');
  return { nombres, apellidos };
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
  tipoNombre: string;
};

async function leerPersonal(): Promise<PersonalExcel[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(PERSONAL_EXCEL);
  const ws = wb.getWorksheet('ACTIVOS');
  if (!ws) throw new Error('Hoja ACTIVOS no encontrada');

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

    resultados.push({ codigo, nombresCompletos: nombreCompleto, dni, cargo, fechaIngreso, grupo });
  }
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
  const marcaMatch = detalle.match(/marca:\s*([^,]+)/i);
  const modeloMatch = detalle.match(/mod(?:el)?o?:\s*([^,]+)/i);
  return {
    marca: marcaMatch ? marcaMatch[1].trim() : '',
    modelo: modeloMatch ? modeloMatch[1].trim() : '',
  };
}

function nombreTipoEquipo(codigo: string, detalle: string): string {
  const d = detalle.toLowerCase();
  const c = codigo.toLowerCase();

  if (c.startsWith('do_') || c.includes('dosimetro') || d.includes('dosímetro') || d.includes('dosimetro')) return 'Dosímetro de Ruido';
  if (c.startsWith('so_') || d.includes('sonometro') || d.includes('sonómetro')) return 'Sonómetro Integrador';
  if (c.startsWith('lu_') || d.includes('luxometro') || d.includes('luxómetro')) return 'Luxómetro';
  if (c.startsWith('et_') || d.includes('estres termico') || d.includes('wbgt') || d.includes('quesTemp')) return 'Termómetro WBGT';
  if (c.startsWith('bo_') || d.includes('bomba')) return 'Bomba Gravimétrica';
  if (c.startsWith('vb_') || d.includes('vibrometro') || d.includes('vibrómetro')) return 'Vibrómetro';
  if (c.startsWith('act-') || d.includes('acelerometro') || d.includes('acelerómetro')) return 'Acelerómetro';
  if (c.startsWith('cr_') || d.includes('calibrador')) return 'Calibrador';
  if (c.startsWith('mpas') || c.startsWith('mcs') || c.startsWith('pas') || d.includes('preamplificador') || d.includes('microfono')) return 'Micrófono';
  if (c.startsWith('lap')) return 'Laptop';
  if (c.startsWith('cel')) return 'Celular';
  return 'Otro';
}

async function leerEquipos(): Promise<EquipoExcel[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(EQUIPOS_EXCEL);
  const ws = wb.getWorksheet('Hoja1');
  if (!ws) throw new Error('Hoja Hoja1 no encontrada');

  const resultados: EquipoExcel[] = [];
  for (let i = 2; i <= ws.rowCount; i++) {
    const row = ws.getRow(i);
    const num = row.getCell(1).value;
    if (num === null || num === undefined || num === '') continue;

    const codigo = limpiarTexto(row.getCell(2).value);
    const detalle = limpiarTexto(row.getCell(7).value);
    if (!codigo || !detalle) continue;

    const { marca, modelo } = extraerMarcaModelo(detalle);
    const numeroSerie = extraerSerie(detalle);

    resultados.push({
      codigo,
      numeroSerie,
      nombreModelo: modelo || detalle,
      marca,
      detalle,
      tipoNombre: nombreTipoEquipo(codigo, detalle),
    });
  }
  return resultados;
}

async function main() {
  console.log('Generando SQL para main...');

  await hashPasswords();

  const personalList = await leerPersonal();
  const equiposList = await leerEquipos();

  // Evitar duplicados de serie
  const seriesVistas = new Set<string>();
  const equiposUnicos = equiposList.filter((e) => {
    if (seriesVistas.has(e.numeroSerie)) return false;
    seriesVistas.add(e.numeroSerie);
    return true;
  });

  const lines: string[] = [];
  lines.push('-- SQL generado para cargar data real de Tarma en main');
  lines.push('-- NOTA: Compatible con schema de jos/main migrado (incluye nombres_completos, cod_sap, fecha_ingreso, grupo, sede_id, ubicacion OFICINA)');
  lines.push('-- Fecha generación: ' + new Date().toISOString());
  lines.push('BEGIN;');
  lines.push('');

  // Sedes
  lines.push('-- 1. Sedes mineras');
  for (const s of SEDES) {
    lines.push(
      `INSERT INTO sedes_mineras (id, nombre, ubicacion, headcount, dias_traslado, dias_induccion, activa) VALUES ` +
      `(${sqlString(s.id)}, ${sqlString(s.nombre)}, ${sqlString(s.ubicacion)}, 0, ${s.diasTraslado}, ${s.diasInduccion}, true) ` +
      `ON CONFLICT (id) DO UPDATE SET nombre = EXCLUDED.nombre, ubicacion = EXCLUDED.ubicacion, dias_traslado = EXCLUDED.dias_traslado, dias_induccion = EXCLUDED.dias_induccion, activa = EXCLUDED.activa;`
    );
  }
  lines.push('');

  // Cliente de prueba
  lines.push('-- 2. Cliente de prueba');
  lines.push(
    `INSERT INTO clientes (id, razon_social, ruc, contacto, email, telefono, activo) VALUES ` +
    `(${sqlString(CLIENTE_PRUEBA_ID)}, 'Cliente de Prueba', '00000000000', 'Contacto de prueba', 'cliente@prueba.pe', '000000000', true) ` +
    `ON CONFLICT (id) DO UPDATE SET razon_social = EXCLUDED.razon_social, activo = EXCLUDED.activo;`
  );
  lines.push('');

  // Proyecto Tarma
  lines.push('-- 2a. Proyecto Tarma');
  lines.push(
    `INSERT INTO proyectos (id, codigo, nombre, cliente_id, sede_minera_id, tipo_servicio, fecha_inicio, fecha_fin, dias_traslado, dias_induccion, headcount, estado, alerta_facturacion) VALUES ` +
    `(${sqlString(PROYECTO_TARMA_ID)}, 'SM-0008', 'tarma2026-2', ${sqlString(CLIENTE_PRUEBA_ID)}, ${sqlString(SEDE_TARMA_ID)}, 'Monitoreo ocupacional', '2026-01-01', '2026-12-31', 0, 0, ${personalList.length}, 'activo', false) ` +
    `ON CONFLICT (id) DO UPDATE SET codigo = EXCLUDED.codigo, nombre = EXCLUDED.nombre, cliente_id = EXCLUDED.cliente_id, sede_minera_id = EXCLUDED.sede_minera_id, tipo_servicio = EXCLUDED.tipo_servicio, fecha_inicio = EXCLUDED.fecha_inicio, fecha_fin = EXCLUDED.fecha_fin, dias_traslado = EXCLUDED.dias_traslado, dias_induccion = EXCLUDED.dias_induccion, headcount = EXCLUDED.headcount, estado = EXCLUDED.estado, alerta_facturacion = EXCLUDED.alerta_facturacion;`
  );
  lines.push('');

  // Roles
  lines.push('-- 2b. Roles (asegurar que existan, sin forzar IDs)');
  const ROLES = [
    { nombre: 'administrador', etiqueta: 'Administrador' },
    { nombre: 'lider_proyecto', etiqueta: 'Líder de Proyecto' },
    { nombre: 'monitorista', etiqueta: 'Monitorista de Campo' },
    { nombre: 'gabinete', etiqueta: 'Analista de Gabinete' },
    { nombre: 'soporte_tecnico', etiqueta: 'Soporte Técnico' },
    { nombre: 'solo_lectura', etiqueta: 'Solo Lectura' },
  ];
  for (const r of ROLES) {
    lines.push(
      `INSERT INTO roles (nombre, etiqueta, descripcion, activo) VALUES ` +
      `(${sqlString(r.nombre)}, ${sqlString(r.etiqueta)}, ${sqlString(`Rol: ${r.etiqueta}`)}, true) ` +
      `ON CONFLICT (nombre) DO UPDATE SET etiqueta = EXCLUDED.etiqueta, activo = EXCLUDED.activo;`
    );
  }
  lines.push('');
  lines.push('DROP TABLE IF EXISTS temp_roles;');
  lines.push('CREATE TEMP TABLE temp_roles AS SELECT nombre, id FROM roles WHERE nombre IN (' + ROLES.map(r => sqlString(r.nombre)).join(', ') + ');');
  lines.push('');

  // Usuarios
  lines.push('-- 3. Usuarios (Liliana + monitoristas)');
  lines.push('-- Contraseñas planas (solo para entrega, luego eliminar):');
  for (const u of USUARIOS) {
  }
  // Renombrado de los correos genéricos previos (idempotente: si ya se aplicó,
  // no afecta ninguna fila).
  for (const u of USUARIOS) {
    if (!u.emailAnterior) continue;
    lines.push(
      `UPDATE usuarios SET email = ${sqlString(u.email)} WHERE email = ${sqlString(u.emailAnterior)} ` +
      `AND NOT EXISTS (SELECT 1 FROM usuarios u2 WHERE u2.email = ${sqlString(u.email)});`
    );
  }
  for (const u of USUARIOS) {
    lines.push(
      `INSERT INTO usuarios (id, rol_id, nombres, apellidos, email, password_hash, activo, intentos_fallidos) ` +
      `SELECT ${sqlString(u.id)}, r.id, ${sqlString(u.nombres)}, ${sqlString(u.apellidos)}, ${sqlString(u.email)}, ${sqlString(u.passwordHash!)}, true, 0 ` +
      `FROM temp_roles r WHERE r.nombre = ${sqlString(u.rolNombre)} ` +
      `ON CONFLICT (email) DO UPDATE SET id = EXCLUDED.id, rol_id = EXCLUDED.rol_id, nombres = EXCLUDED.nombres, apellidos = EXCLUDED.apellidos, password_hash = EXCLUDED.password_hash, activo = EXCLUDED.activo, intentos_fallidos = 0;`
    );
  }
  lines.push('');

  // Tipos de equipo en tabla temporal
  lines.push('-- 4. Tipos de equipo');
  lines.push('INSERT INTO tipos_equipo (nombre, descripcion) VALUES');
  const tipoValues = TIPOS_EQUIPO.map((nombre) => `  (${sqlString(nombre)}, ${sqlString(`Tipo de equipo: ${nombre}`)})`);
  lines.push(tipoValues.join(',\n'));
  lines.push('ON CONFLICT (nombre) DO UPDATE SET descripcion = EXCLUDED.descripcion;');
  lines.push('');
  lines.push('DROP TABLE IF EXISTS temp_tipos_equipo;');
  lines.push('CREATE TEMP TABLE temp_tipos_equipo AS SELECT id, nombre FROM tipos_equipo;');
  lines.push('');

  // Personal
  lines.push('-- 5. Limpieza de asignaciones anteriores del proyecto Tarma');
  lines.push(`DELETE FROM proyecto_personal WHERE proyecto_id = ${sqlString(PROYECTO_TARMA_ID)};`);
  lines.push('');
  lines.push('-- 6. Personal de Tarma (UPSERT por DNI, con campos RRHH del schema jos)');
  for (const p of personalList) {
    const { nombres, apellidos } = separarNombresApellidos(p.nombresCompletos);
    lines.push(
      `INSERT INTO personal (dni, nombres, apellidos, nombres_completos, cargo, area_nombre, cod_sap, fecha_ingreso, sub_area_nombre, guardia_sap, frente, proyecto_rrhh, turno, grupo, grupo_2, sede_id, disponibilidad, activo) VALUES ` +
      `(${sqlString(p.dni)}, ${sqlString(nombres)}, ${sqlString(apellidos)}, ${sqlString(p.nombresCompletos)}, ${sqlString(p.cargo || 'Personal de Tarma')}, 'SEDE TARMA', ${sqlString(p.codigo)}, ${sqlString(p.fechaIngreso)}, NULL, NULL, NULL, NULL, NULL, ${sqlString(p.grupo || null)}, NULL, ${sqlString(SEDE_TARMA_ID)}, 'disponible', true) ` +
      `ON CONFLICT (dni) DO UPDATE SET nombres = EXCLUDED.nombres, apellidos = EXCLUDED.apellidos, nombres_completos = EXCLUDED.nombres_completos, cargo = EXCLUDED.cargo, area_nombre = EXCLUDED.area_nombre, cod_sap = EXCLUDED.cod_sap, fecha_ingreso = EXCLUDED.fecha_ingreso, grupo = EXCLUDED.grupo, sede_id = EXCLUDED.sede_id, disponibilidad = EXCLUDED.disponibilidad, activo = EXCLUDED.activo;`
    );
  }
  lines.push('');

  // Asignaciones personal
  lines.push('-- 7. Asignar personal al proyecto Tarma');
  lines.push(
    `INSERT INTO proyecto_personal (proyecto_id, personal_id, rol_en_proyecto, fecha_asignacion)`
  );
  lines.push(
    `SELECT ${sqlString(PROYECTO_TARMA_ID)}, id, 'Operativo', ${sqlString(FECHA_ASIGNACION)}`
  );
  lines.push(`FROM personal WHERE dni IN (${personalList.map(p => sqlString(p.dni)).join(', ')});`);
  lines.push('');

  // Equipos
  lines.push('-- 8. Limpieza de asignaciones de equipos del proyecto Tarma');
  lines.push(`DELETE FROM proyecto_equipos WHERE proyecto_id = ${sqlString(PROYECTO_TARMA_ID)};`);
  lines.push('');
  lines.push('-- 9. Equipos de Tarma (UPSERT por número de serie)');
  for (const e of equiposUnicos) {
    lines.push(
      `INSERT INTO equipos (tipo_equipo_id, numero_serie, nombre_modelo, marca, estado_calibracion, estado_operatividad, ubicacion, activo) ` +
      `SELECT t.id, ${sqlString(e.numeroSerie.slice(0, 100))}, ${sqlString(e.nombreModelo.slice(0, 150))}, ${sqlString(e.marca.slice(0, 100))}, 'vigente', 'operativo', 'OFICINA', true ` +
      `FROM temp_tipos_equipo t WHERE t.nombre = ${sqlString(e.tipoNombre)} ` +
      `ON CONFLICT (numero_serie) DO UPDATE SET tipo_equipo_id = EXCLUDED.tipo_equipo_id, nombre_modelo = EXCLUDED.nombre_modelo, marca = EXCLUDED.marca, estado_calibracion = EXCLUDED.estado_calibracion, estado_operatividad = EXCLUDED.estado_operatividad, ubicacion = EXCLUDED.ubicacion, activo = EXCLUDED.activo;`
    );
  }
  lines.push('');

  // Asignaciones equipos
  lines.push('-- 10. Asignar equipos al proyecto Tarma');
  lines.push(
    `INSERT INTO proyecto_equipos (proyecto_id, equipo_id, fecha_asignacion)`
  );
  lines.push(
    `SELECT ${sqlString(PROYECTO_TARMA_ID)}, e.id, ${sqlString(FECHA_ASIGNACION)}`
  );
  lines.push(`FROM equipos e WHERE e.numero_serie IN (${equiposUnicos.map(e => sqlString(e.numeroSerie.slice(0, 100))).join(', ')});`);
  lines.push('');

  // Vínculo usuarios ↔ personal. Va al final porque `personal` recién se puebla
  // más arriba; sin él los reportes de campo no atribuyen las fichas a su autor.
  lines.push('-- 11. Enlazar cada cuenta con su ficha de personal (usuarios.personal_id)');
  for (const u of USUARIOS) {
    if (!u.dni) continue;
    lines.push(
      `UPDATE usuarios u SET personal_id = p.id FROM personal p ` +
      `WHERE p.dni = ${sqlString(u.dni)} AND u.email = ${sqlString(u.email)} ` +
      `AND NOT EXISTS (SELECT 1 FROM usuarios u2 WHERE u2.personal_id = p.id AND u2.id <> u.id);`
    );
  }
  lines.push('');

  lines.push('DROP TABLE IF EXISTS temp_tipos_equipo;');
  lines.push('COMMIT;');

  fs.writeFileSync(OUT_FILE, lines.join('\n'), 'utf8');
  console.log(`✅ SQL generado: ${OUT_FILE}`);
  console.log(`   Personal: ${personalList.length}`);
  console.log(`   Equipos: ${equiposUnicos.length}`);
}

main().catch((e) => {
  console.error('Error:', e);
  process.exit(1);
});
