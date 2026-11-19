import type {
  CampoFormulario,
  FormularioEsquema,
} from '../agentes/formulario-esquema';

/**
 * HT-43-T04 (SIG-345): contenido de la exportación de una ficha con
 * formulario diseñado. Funciones puras: la misma estructura alimenta el PDF
 * (espacios con motor PDF, como San Martín) y el Excel (espacios con plantilla
 * Excel, como Cerro Verde). Los agentes con formulario en código siguen con
 * sus plantillas propias; esto solo existe para los que no tienen ninguna.
 */
export interface FilaExport {
  etiqueta: string;
  valor: string;
}

export interface SeccionExport {
  titulo: string;
  filas: FilaExport[];
}

export type TipoReferenciaExport = 'puesto' | 'area' | 'fuente';

export interface CabeceraFichaExport {
  agente: string;
  version: number | null;
  codigoCadena: string | null;
  proyecto: string;
  fechaCampo: string | null;
  horaInicio: string | null;
  horaFin: string | null;
  equipo: string | null;
  tipoReferencia: TipoReferenciaExport;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  puestoEvaluado: string | null;
  areaEvaluado: string | null;
  puntoMonitoreo: string | null;
  monitorista: string | null;
  estado: string;
}

const VACIO = '—';

/** `AAAA-MM-DD` → `DD/MM/AAAA`; cualquier otra cosa se deja como está. */
export function fechaLegible(v: string | null | undefined): string {
  const t = (v ?? '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : t || VACIO;
}

/** `07:00:00` → `07:00`. */
export function horaLegible(v: string | null | undefined): string {
  const t = (v ?? '').trim();
  return /^\d{2}:\d{2}/.test(t) ? t.slice(0, 5) : t || VACIO;
}

/** Valor de `datosAgente` tal como se lee en la ficha impresa. */
export function valorLegible(campo: CampoFormulario, v: unknown): string {
  if (v === null || v === undefined || v === '') return VACIO;
  switch (campo.tipo) {
    case 'si_no':
      if (v === 'si' || v === true) return 'Sí';
      if (v === 'no' || v === false) return 'No';
      return String(v);
    case 'numero':
      return campo.unidad ? `${String(v)} ${campo.unidad}` : String(v);
    case 'fecha':
      return fechaLegible(String(v));
    case 'hora':
      return horaLegible(String(v));
    default:
      return String(v);
  }
}

/** Una sección por cada sección del formulario, con todos sus campos. */
export function seccionesExport(
  formulario: FormularioEsquema,
  datos: Record<string, unknown> | null | undefined,
): SeccionExport[] {
  return formulario.secciones.map((s) => ({
    titulo: s.titulo || 'Sección sin título',
    filas: s.campos.map((c) => ({
      etiqueta: c.etiqueta || c.clave,
      valor: valorLegible(c, datos?.[c.clave]),
    })),
  }));
}

/** Datos comunes a todas las fichas, con lo evaluado según el tipo de referencia. */
export function filasCabecera(c: CabeceraFichaExport): FilaExport[] {
  const v = (x: string | null | undefined) => (x ?? '').trim() || VACIO;
  const evaluado: FilaExport[] =
    c.tipoReferencia === 'puesto'
      ? [
          { etiqueta: 'DNI del trabajador', valor: v(c.dniEvaluado) },
          { etiqueta: 'Trabajador evaluado', valor: v(c.nombreEvaluado) },
          { etiqueta: 'Puesto', valor: v(c.puestoEvaluado) },
          { etiqueta: 'Área', valor: v(c.areaEvaluado) },
        ]
      : c.tipoReferencia === 'area'
        ? [{ etiqueta: 'Área evaluada', valor: v(c.areaEvaluado) }]
        : [{ etiqueta: 'Punto / fuente evaluada', valor: v(c.puntoMonitoreo) }];
  return [
    { etiqueta: 'Agente', valor: v(c.agente) },
    {
      etiqueta: 'Definición',
      valor: c.version !== null ? `v${c.version}` : VACIO,
    },
    { etiqueta: 'Código de cadena', valor: v(c.codigoCadena) },
    { etiqueta: 'Proyecto', valor: v(c.proyecto) },
    { etiqueta: 'Fecha de campo', valor: fechaLegible(c.fechaCampo) },
    {
      etiqueta: 'Horario',
      valor: `${horaLegible(c.horaInicio)} – ${horaLegible(c.horaFin)}`,
    },
    { etiqueta: 'Equipo', valor: v(c.equipo) },
    ...evaluado,
    { etiqueta: 'Monitorista', valor: v(c.monitorista) },
  ];
}

/** Nombre de archivo ASCII y sin espacios: `Ficha_Campo_{codigo}_{agente}`. */
export function nombreArchivoFicha(
  c: Pick<CabeceraFichaExport, 'codigoCadena' | 'agente'>,
  extension: 'pdf' | 'xlsx',
): string {
  const limpio = (t: string) =>
    t
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9.-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60);
  const partes = [limpio(c.codigoCadena ?? ''), limpio(c.agente)].filter(Boolean);
  return `Ficha_Campo_${partes.join('_') || 'ficha'}.${extension}`;
}

/** Nombre legible del rol de una firma. */
export const ROL_FIRMA: Record<string, string> = {
  monitorista: 'Monitorista',
  trabajador_evaluado: 'Trabajador evaluado',
  soma: 'Jefe SSOMAC / Representante',
  cliente: 'Cliente',
};
