export const COLA_PDF = 'pdf-oficial-v1';
export const METODOS_CADENA = [
  'generar',
  'generarDosimetria',
  'generarAgentesQuimicos',
  'generarHumosMetalicos',
  'generarGases',
  'generarBiologicos',
  'generarBiologicosAire',
  'generarEstresTermicoCalor',
  'generarEstresTermicoFrio',
  'generarDisergonomicos',
  'generarUsoPantallas',
  'generarPsicosocial',
  'generarIluminacion',
  'generarRadiacionUv',
  'generarSonometria',
  'generarVibracionManoBrazo',
  'generarVibracionCuerpoCompleto',
] as const;
export type TipoPdf =
  | 'html'
  | 'plantilla'
  | 'cadena'
  | 'informe'
  | 'hoja'
  | 'ficha-dinamica'
  | 'reporte-gases';
export interface SolicitudPdf {
  version: 1;
  id: string;
  tenantId: string;
  tipo: TipoPdf;
  metodo: string;
  argumentos: unknown[];
  venceEn: number;
}
export interface ResultadoPdf {
  id: string;
  tenantId: string;
  pdf: string;
  sha256: string;
  workerId: string;
  renderMs: number;
}
export const MAX_ENTRADA = 12 * 1024 * 1024;
export const MAX_SALIDA = 20 * 1024 * 1024;
export function validarSolicitud(s: SolicitudPdf): void {
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const permitidos: Record<TipoPdf, readonly string[]> = {
    html: ['renderizar'],
    plantilla: ['generar'],
    cadena: METODOS_CADENA,
    informe: ['generarPdf'],
    hoja: ['renderizar'],
    'ficha-dinamica': ['renderizarDatos'],
    'reporte-gases': ['renderizarDatos'],
  };
  if (
    !s ||
    s.version !== 1 ||
    !uuid.test(s.id) ||
    !uuid.test(s.tenantId) ||
    !permitidos[s.tipo]?.includes(s.metodo) ||
    !Array.isArray(s.argumentos) ||
    !Number.isFinite(s.venceEn) ||
    s.venceEn <= Date.now()
  )
    throw new Error('Solicitud PDF inválida o vencida.');
  if (Buffer.byteLength(JSON.stringify(s)) > MAX_ENTRADA)
    throw new Error('Solicitud PDF demasiado grande.');
}

/** El stream de BullMQ contiene solo metadatos; los bytes tienen TTL separado. */
export type ReferenciaPdf = Omit<ResultadoPdf, 'pdf'>;
