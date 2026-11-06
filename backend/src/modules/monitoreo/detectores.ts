import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../../db/schema';
import type { Row } from 'exceljs';

type Conexion = Pick<PostgresJsDatabase<typeof schema>, 'execute'>;
export interface EntradaDetector {
  serie: string; marca: string; modelo: string; fechaCalibracion: string; fechaVencimiento: string; ultimoBump?: string | null;
}
export interface Detector {
  id: string; serie: string; marca: string | null; modelo: string | null;
  fechaCalibracion: string | null; fechaVencimiento: string | null; ultimoBump: string | null;
  ultimaCalibracionEvento: string | null; estado: 'vigente' | 'por_vencer' | 'vencida' | 'sin_certificado'; pendienteCompletar: boolean;
}
type FilaDetector = Omit<Detector, 'estado' | 'pendienteCompletar'>;
export interface EventoDetector { equipo: string; fechaLocal: string; eventos: string[] }
const normalizarEvento = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const EVENTOS_BUMP = ['gas bump','bump test','bump','calibration','calibracion','gas calibration','cal check'];

/** También conserva filas de servicio sin concentración: no son lecturas de exposición. */
export function eventosDetectoresExcel(filas: Row[], fecha: (v: unknown) => string | null): EventoDetector[] {
  for (let i = 0; i < Math.min(filas.length,20); i++) {
    const columnas = new Map<string,number>();
    filas[i].eachCell((c,n) => columnas.set(String(c.value ?? '').trim().toLowerCase().replace(/_/g,' '),n));
    const equipo = columnas.get('device id') ?? columnas.get('unit id') ?? columnas.get('device') ?? columnas.get('user');
    const instante = columnas.get('date/time') ?? columnas.get('datetime') ?? columnas.get('user datetime') ?? columnas.get('date time') ?? columnas.get('fecha/hora');
    const evento = columnas.get('event type');
    if (!equipo || !instante || !evento) continue;
    const eventos: EventoDetector[] = [];
    for (const fila of filas.slice(i+1)) {
      const e = String(fila.getCell(evento).value ?? '').trim();
      const serie = String(fila.getCell(equipo).value ?? '').trim().slice(0,60);
      const fechaLocal = fecha(fila.getCell(instante).value);
      if (serie && fechaLocal && EVENTOS_BUMP.includes(normalizarEvento(e))) eventos.push({equipo:serie,fechaLocal,eventos:[e]});
    }
    return eventos;
  }
  return [];
}

export const hoyLima = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Lima' });
export function estadoDetector(vencimiento: string | null, hoy = hoyLima()): Detector['estado'] {
  if (!vencimiento) return 'sin_certificado';
  const dias = (Date.parse(vencimiento + 'T00:00:00Z') - Date.parse(hoy + 'T00:00:00Z')) / 86_400_000;
  return dias < 0 ? 'vencida' : dias <= 30 ? 'por_vencer' : 'vigente';
}
const fechaValida = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v ?? '') && !Number.isNaN(Date.parse(v + 'T00:00:00Z'))
  && new Date(v + 'T00:00:00Z').toISOString().slice(0,10) === v;

export function validarDetector(d: EntradaDetector): EntradaDetector {
  for (const [campo, max] of [['serie',60],['marca',100],['modelo',150]] as const) {
    if (typeof d[campo] !== 'string' || !d[campo].trim() || d[campo].trim().length > max) throw new BadRequestException(`Completa ${campo} (máximo ${max} caracteres).`);
  }
  if (!fechaValida(d.fechaCalibracion) || !fechaValida(d.fechaVencimiento) || d.fechaVencimiento < d.fechaCalibracion)
    throw new BadRequestException('La calibración y el vencimiento deben ser fechas válidas y el vencimiento no puede ser anterior a la calibración.');
  if (d.fechaCalibracion > hoyLima()) throw new BadRequestException('La calibración no puede estar en el futuro.');
  if (d.ultimoBump && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(d.ultimoBump) || !fechaValida(d.ultimoBump.slice(0,10))
    || !Number.isFinite(Date.parse(d.ultimoBump + 'Z')) || d.ultimoBump.slice(0,10) > hoyLima())) throw new BadRequestException('El último bump debe tener fecha y hora válidas, sin fecha futura.');
  return { ...d, serie: d.serie.trim(), marca: d.marca.trim(), modelo: d.modelo.trim(), ultimoBump: d.ultimoBump?.trim() || null };
}

const columnas = sql`id, serie, marca, modelo, to_char(fecha_calibracion,'YYYY-MM-DD') AS "fechaCalibracion",
  to_char(fecha_vencimiento,'YYYY-MM-DD') AS "fechaVencimiento", to_char(ultimo_bump,'YYYY-MM-DD"T"HH24:MI:SS') AS "ultimoBump",
  to_char(ultima_calibracion_evento,'YYYY-MM-DD"T"HH24:MI:SS') AS "ultimaCalibracionEvento"`;
const presentar = (d: FilaDetector): Detector => ({ ...d, estado: estadoDetector(d.fechaVencimiento),
  pendienteCompletar: !d.marca || !d.modelo || !d.fechaCalibracion || !d.fechaVencimiento });

export async function consultarDetectores(db: Conexion, programaId: string, serie?: string): Promise<Detector[]> {
  const filas = await db.execute<FilaDetector>(sql`SELECT ${columnas} FROM gas_detectores
    WHERE programa_id = ${programaId} ${serie === undefined ? sql`` : sql`AND lower(btrim(serie)) = lower(btrim(${serie}))`} ORDER BY lower(serie)`);
  return filas.map(presentar);
}

export async function guardarDetector(db: Conexion, programaId: string, entrada: EntradaDetector, id?: string): Promise<Detector> {
  const d = validarDetector(entrada);
  if (id) {
    const existente = await db.execute<{ serie: string }>(sql`SELECT serie FROM gas_detectores WHERE id=${id}::uuid AND programa_id=${programaId}`);
    if (!existente[0]) throw new NotFoundException('Detector no encontrado en este programa.');
    if (existente[0].serie.trim().toLowerCase() !== d.serie.toLowerCase()) throw new BadRequestException('La serie identifica las mediciones y no puede cambiarse. Registra otro detector.');
  }
  try {
    const filas = await db.execute<FilaDetector>(id ? sql`
      UPDATE gas_detectores SET serie=${d.serie}, marca=${d.marca}, modelo=${d.modelo}, fecha_calibracion=${d.fechaCalibracion}::date,
        fecha_vencimiento=${d.fechaVencimiento}::date, ultimo_bump=GREATEST(ultimo_bump, ${d.ultimoBump ?? null}::timestamp), updated_at=now()
      WHERE id=${id}::uuid AND programa_id=${programaId} RETURNING ${columnas}` : sql`
      INSERT INTO gas_detectores(programa_id,serie,marca,modelo,fecha_calibracion,fecha_vencimiento,ultimo_bump)
      VALUES (${programaId},${d.serie},${d.marca},${d.modelo},${d.fechaCalibracion},${d.fechaVencimiento},${d.ultimoBump ?? null}) RETURNING ${columnas}`);
    if (!filas[0]) throw new NotFoundException('Detector no encontrado en este programa.');
    return presentar(filas[0]);
  } catch (e) {
    const causa = (e as { cause?: { code?: string }; code?: string });
    if (causa.code === '23505' || causa.cause?.code === '23505') throw new ConflictException('Ya existe un detector con esa serie en este programa.');
    throw e;
  }
}

/** Se ejecuta con la misma transacción de importación. Nunca retrocede fechas ni certifica vigencia. */
export async function actualizarDetectoresImportados(db: Conexion, programaId: string, filas: EventoDetector[]) {
  const equipos = new Map<string, { serie: string; bump: string | null; calibracion: string | null }>();
  for (const f of filas) {
    const serie = f.equipo.trim();
    if (!serie) continue;
    const d = equipos.get(serie.toLowerCase()) ?? { serie, bump: null, calibracion: null };
    const eventos = f.eventos.map(normalizarEvento);
    const calibracion = eventos.some((e) => ['calibration','calibracion','gas calibration'].includes(e));
    if (calibracion || eventos.some((e) => ['gas bump','bump test','bump','cal check'].includes(e))) {
      if (!d.bump || f.fechaLocal > d.bump) d.bump = f.fechaLocal;
    }
    if (calibracion && (!d.calibracion || f.fechaLocal > d.calibracion)) d.calibracion = f.fechaLocal;
    equipos.set(serie.toLowerCase(), d);
  }
  const datos = [...equipos.values()];
  for (let i = 0; i < datos.length; i += 500) {
    const valores: SQL[] = datos.slice(i,i+500).map((d) => sql`(${programaId}::uuid,${d.serie},${d.bump}::timestamp,${d.calibracion}::timestamp)`);
    await db.execute(sql`INSERT INTO gas_detectores(programa_id,serie,ultimo_bump,ultima_calibracion_evento) VALUES ${sql.join(valores,sql`, `)}
      ON CONFLICT (programa_id, (lower(btrim(serie)))) DO UPDATE SET
        ultimo_bump=GREATEST(gas_detectores.ultimo_bump,EXCLUDED.ultimo_bump),
        ultima_calibracion_evento=GREATEST(gas_detectores.ultima_calibracion_evento,EXCLUDED.ultima_calibracion_evento), updated_at=now()`);
  }
}
