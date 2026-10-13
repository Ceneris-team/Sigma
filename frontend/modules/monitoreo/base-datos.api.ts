import { apiFetch } from '@/lib/api';
import { programaParam } from '@/lib/programa-activo';
import { descargar } from './export.api';

export interface ColumnaBaseDatos {
  codigo: string;
  encabezado: string;
  grupo?: string;
}

/** Mismo orden y encabezados exactos que el Excel auditado del cliente — ver
 *  `backend/src/modules/monitoreo/base-datos.util.ts` (fuente de verdad). */
export const COLUMNAS_BASE_DATOS: ColumnaBaseDatos[] = [
  { codigo: 'fecha', encabezado: 'FECHA' },
  { codigo: 'horaInicio', encabezado: 'HORA INICIO' },
  { codigo: 'horaFin', encabezado: 'HORA FIN' },
  { codigo: 'gerenciaGeneral', encabezado: 'GERENCIA GENERAL' },
  { codigo: 'gerencia', encabezado: 'GERENCIA' },
  { codigo: 'superintendencia', encabezado: 'SUPERINTENDENCIA' },
  { codigo: 'supervisor', encabezado: 'SUPERVISOR' },
  { codigo: 'puestoTrabajo', encabezado: 'PUESTO DE TRABAJO' },
  { codigo: 'equipoNumero', encabezado: 'EQUIPO (NUMERO)' },
  { codigo: 'jornadaHoras', encabezado: 'JORNADA (HORAS)' },
  { codigo: 'nombreTrabajador', encabezado: 'NOMBRE DEL TRABAJADOR' },
  { codigo: 'registro', encabezado: 'REGISTRO' },
  { codigo: 'agente', encabezado: 'AGENTE' },
  { codigo: 'equipo', encabezado: 'EQUIPO' },
  // El Excel real repite "CASETTES" tres veces (una por cassette/muestra).
  { codigo: 'casette1', encabezado: 'CASETTES' },
  { codigo: 'casette2', encabezado: 'CASETTES' },
  { codigo: 'casette3', encabezado: 'CASETTES' },
  { codigo: 'resultadoAgQuimico', encabezado: 'Resultado Ag. Quimico' },
  { codigo: 'resultadoCorregidoAgQuimico', encabezado: 'Resultado Corregido Ag. Quimico' },
  { codigo: 'tiempoJornadaMin', encabezado: 'Tiempo Jornada (min)' },
  { codigo: 'tiempoTotal', encabezado: 'Tiempo Total' },
  { codigo: 'porcentajeMedicion', encabezado: '% Medicion' },
  { codigo: 'preCalibracion', encabezado: 'Pre Calibración' },
  { codigo: 'postCalibracion', encabezado: 'Post Calibración' },
  { codigo: 'promedioCalibracion', encabezado: 'Promedio de calibracion' },
  { codigo: 'volumen', encabezado: 'Volumen' },
  { codigo: 'vibracion1', encabezado: 'Vibracion1' },
  { codigo: 'calibrador', encabezado: 'CALIBRADOR' },
  { codigo: 'resultados', encabezado: 'RESULTADOS' },
  { codigo: 'tipo', encabezado: 'TIPO' },
  { codigo: 'epp', encabezado: 'EPP' },
  { codigo: 'descripcionTarea', encabezado: 'Descripcion de tarea' },
  { codigo: 'monitoristaResponsable', encabezado: 'Monitorista Responsable' },
  { codigo: 'tipoEvaluacion', encabezado: 'Tipo de Evaluación' },
  { codigo: 'lmax', encabezado: 'Lmax', grupo: 'DATOS DE RUIDO' },
  { codigo: 'lmin', encabezado: 'Lmin' },
  { codigo: 'lpico', encabezado: 'Lpico' },
  { codigo: 'leq', encabezado: 'Leq' },
  { codigo: 'dosisPorcentaje', encabezado: 'Dosis %' },
  { codigo: 'twa', encabezado: 'TWA' },
  { codigo: 'ejeX', encabezado: 'EJE X', grupo: 'DATOS DE VIBRACION' },
  { codigo: 'ejeY', encabezado: 'EJE Y' },
  { codigo: 'ejeZ', encabezado: 'EJE Z' },
  { codigo: 'polvoAreaAvg', encabezado: 'AVG (mg/m3)', grupo: 'DATOS DE POLVO DE ÁREA' },
  { codigo: 'polvoAreaMax', encabezado: 'MAX \n(mg/m3)' },
  { codigo: 'polvoAreaMin', encabezado: 'MIN  \n(mg/m3)' },
  { codigo: 'polvoAreaTwa8', encabezado: 'TWA (8 hr)' },
  { codigo: 'iluminacionMax', encabezado: 'MAX (LUX)', grupo: 'DATOS DE ILUMINACIÓN ' },
  { codigo: 'iluminacionMin', encabezado: 'MIN (LUX)' },
  { codigo: 'iluminacionAvg', encabezado: 'A.V.G. (LUX)' },
  {
    codigo: 'iluminacionNivelLux',
    encabezado: 'Nivel expresado en LUX',
    grupo: 'Nivel de iluminación requerido según ANEXO Nº 37 Niveles de iluminación D.S.Nº 024-2016-EM   ',
  },
  { codigo: 'iluminacionTipo', encabezado: 'Tipo' },
  { codigo: 'iluminacionDesviacion', encabezado: 'Desviación en Lux' },
  { codigo: 'iluminacionEstado', encabezado: 'Estado' },
  { codigo: 'gasesNivelBaseSinGente', encabezado: 'Resultado Nivel Base (sin gente) ppm', grupo: 'DATOS DE GASES CO Y CO2' },
  { codigo: 'gasesNivelBaseConGente', encabezado: 'Resultado Base ( Con gente) ppm' },
  { codigo: 'gasesDesviacion', encabezado: 'Desviación de resultado ppm' },
  { codigo: 'cassette1HoraInicio', encabezado: 'HORA INICIO CASSETTE 1' },
  { codigo: 'cassette1HoraFin', encabezado: 'HORA FIN CASSETTE 1' },
  { codigo: 'cassette1Tiempo', encabezado: 'TIEMPO CASSETTE 1' },
  { codigo: 'cassette1Volumen', encabezado: 'VOLUMEN CASSETTE 1' },
  { codigo: 'cassette2HoraInicio', encabezado: 'HORA INICIO CASSETTE 2' },
  { codigo: 'cassette2HoraFin', encabezado: 'HORA FIN CASSETTE 2' },
  { codigo: 'cassette2Tiempo', encabezado: 'TIEMPO CASSETTE 2' },
  { codigo: 'cassette2Volumen', encabezado: 'VOLUMEN CASSETTE 2' },
  { codigo: 'cassette3HoraInicio', encabezado: 'HORA INICIO CASSETTE 3' },
  { codigo: 'cassette3HoraFin', encabezado: 'HORA FIN CASSETTE 3' },
  { codigo: 'cassette3Tiempo', encabezado: 'TIEMPO CASSETTE 3' },
  { codigo: 'cassette3Volumen', encabezado: 'VOLUMEN CASSETTE 3' },
  { codigo: 'numeroOrden', encabezado: 'N° ORDEN' },
];

export interface FilaBaseDatos {
  /** Único por fila (para keys de lista) — igual a `fichaId` salvo Polvo
   *  Respirable y Sílice, que sale como dos filas por ficha ("Polvo" /
   *  "Sílice"), ver `base-datos.util.ts` en el backend. */
  filaId: string;
  fichaId: string;
  agenteNombre: string;
  columnas: Record<string, string>;
}

export function listarBaseDatos(): Promise<FilaBaseDatos[]> {
  return apiFetch<FilaBaseDatos[]>('/monitoreo/base-datos');
}

/** Devuelve todas las filas ligadas a esa ficha (1, o 2 para Polvo
 *  Respirable y Sílice) ya con el override aplicado. */
export function actualizarBaseDatos(fichaId: string, codigo: string, valor: string): Promise<FilaBaseDatos[]> {
  return apiFetch<FilaBaseDatos[]>(`/monitoreo/base-datos/${fichaId}`, {
    method: 'PATCH',
    body: { codigo, valor },
  });
}

export function descargarBaseDatosExcel(): Promise<void> {
  return descargar('/monitoreo/base-datos/export', `base-datos-${programaParam().toLowerCase() || 'espacio'}.xlsx`);
}
