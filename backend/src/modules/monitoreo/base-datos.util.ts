/**
 * "Base de Datos" de Cerro Verde: réplica exacta del formato auditado del
 * cliente ("Base de datos de monitoreos realizados CENERIS"). Una fila por
 * cadena aprobada; las columnas y su orden son el contrato — el cliente audita
 * contra este layout, así que **no se reordenan ni se renombran**.
 *
 * No todas las columnas se pueden derivar de lo que captura hoy el
 * monitorista en campo (p. ej. resultados de laboratorio que llegan días
 * después de la medición). Esas quedan en blanco a propósito — el flujo lo
 * resuelve el propio módulo con "Editar" + confirmación, guardando la
 * corrección en `fichas_monitoreo.base_datos_overrides`, nunca inventando un
 * valor.
 */

export interface ColumnaBaseDatos {
  /** Clave estable usada en `baseDatosOverrides` y en la respuesta de la API. */
  codigo: string;
  /** Encabezado exacto tal como aparece en el Excel del cliente. */
  encabezado: string;
  /** Título del bloque agrupado (fila 1 del Excel), solo en la primera columna del grupo. */
  grupo?: string;
}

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
  { codigo: 'casettes', encabezado: 'CASETTES' },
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

  { codigo: 'iluminacionMax', encabezado: 'MAX (LUX)', grupo: 'DATOS DE ILUMINACIÓN' },
  { codigo: 'iluminacionMin', encabezado: 'MIN (LUX)' },
  { codigo: 'iluminacionAvg', encabezado: 'A.V.G. (LUX)' },
  {
    codigo: 'iluminacionNivelLux',
    encabezado: 'Nivel expresado en LUX',
    grupo: 'Nivel de iluminación requerido según ANEXO Nº 37 Niveles de iluminación D.S.Nº 024-2016-EM',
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

/** Nombres de agente (tal como quedan en `agentes_monitoreo.nombre`) para los
 *  que hoy existe mapeo confiable a un bloque específico. */
const AGENTES_RUIDO = new Set(['Dosimetría']);
const AGENTES_VIBRACION = new Set(['Vibración Cuerpo Completo', 'Vibración Mano Brazo']);
/**
 * Polvo Respirable y Sílice no tiene un bloque "DATOS DE..." propio en el
 * Excel auditado del cliente (`v3. Base de datos de monitoreos realizados
 * CENERIS - Julio 29.07.2026 (1).xlsx`) — usa solo las columnas comunes.
 * Verificado contra 2 sesiones reales de ese archivo (filas 4-5 y 7-8): cada
 * sesión sale como **dos filas**, una con `AGENTE="Polvo"` y otra idéntica
 * con `AGENTE="Sílice"` (la duplicación 1 ficha → 2 filas vive en
 * `BaseDatosService`, no aquí). Los resultados de laboratorio (columnas
 * "Resultado Ag. Quimico"/"Resultado Corregido Ag. Quimico") salen en blanco
 * en ambas filas reales — llegan días después por otro canal, igual que en
 * Dosimetría/Vibración.
 */
export const AGENTES_POLVO_RESPIRABLE = new Set(['Polvo Respirable y Sílice']);

/**
 * Agentes químicos muestreados con bomba + cassette, que comparten las mismas
 * columnas comunes de laboratorio (volumen, pre/post y promedio de calibración,
 * EPP con protector respiratorio). **Ninguno tiene bloque "DATOS DE..." propio**
 * en el Excel auditado del cliente: usan solo las columnas comunes, igual que
 * Polvo (verificado contra 2 sesiones reales de ese archivo).
 *
 * ⚠ Arsénico, Humos Metálicos, Plomo, Ácido Sulfúrico (Neblinas Ácidas) y
 * Metales Pesados se agregaron aquí sin haber podido contrastar una fila real
 * suya en el Excel de Base de Datos (el cliente no lo tenía a mano). Se limitan
 * a rellenar las mismas columnas comunes que ya usa Polvo — no se inventó
 * ninguna columna nueva ni se tocó el orden, que es el contrato auditado. Si al
 * ver el archivo real usaran alguna columna distinta, se ajusta aquí.
 *
 * A diferencia de Polvo, los otros cinco salen como **una sola fila** (Polvo
 * se duplica en "Polvo" y "Sílice" — esa lógica vive en `BaseDatosService` y
 * depende de `AGENTES_POLVO_RESPIRABLE`, no de este set).
 *
 * ⚠ Metales Pesados admite cadenas **de área**, sin colaborador: en esas filas
 * "Nombre del trabajador" y "Registro" salen vacíos porque la ficha no los
 * tiene, y "Puesto de trabajo" trae el área evaluada. No es un hueco a rellenar
 * con fallbacks — es lo que dice la cadena.
 */
const AGENTES_QUIMICOS_CASSETTE = new Set([
  'Polvo Respirable y Sílice',
  'Arsénico',
  'Humos Metálicos',
  'Plomo',
  'Ácido Sulfúrico (Neblinas Ácidas)',
  'Metales Pesados',
]);

function s(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

/** Busca la primera ruta no vacía dentro de un objeto (`datosAgente` tiene
 *  formas distintas entre agentes — algunos anidan en `resultados`,
 *  `protectorRespiratorio`, etc.). */
function primero(obj: Record<string, unknown> | null | undefined, ...rutas: string[]): string {
  if (!obj) return '';
  for (const ruta of rutas) {
    const partes = ruta.split('.');
    let actual: unknown = obj;
    for (const parte of partes) {
      if (actual && typeof actual === 'object') actual = (actual as Record<string, unknown>)[parte];
      else {
        actual = undefined;
        break;
      }
    }
    const valor = s(actual);
    if (valor) return valor;
  }
  return '';
}

export interface FichaParaBaseDatos {
  fechaCampo: string;
  horaInicio: string;
  horaFin: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  puestoEvaluado: string | null;
  agenteNombre: string;
  valorMin: string | null;
  valorMax: string | null;
  valorPico: string | null;
  valorTwa: string | null;
  datosAgente: Record<string, unknown>;
  baseDatosOverrides: Record<string, string> | null;
  gerenciaGeneralSap: string | null;
  gerenciaSap: string | null;
}

/** Deriva las columnas del formato auditado a partir de una ficha. Las
 *  columnas sin fuente confiable en el `datosAgente` de cada agente quedan en
 *  '' — se completan a mano desde el propio módulo. */
export function mapearFichaABaseDatos(f: FichaParaBaseDatos): Record<string, string> {
  const da = f.datosAgente ?? {};
  const overrides = f.baseDatosOverrides ?? {};

  const derivado: Record<string, string> = {
    fecha: s(f.fechaCampo),
    horaInicio: s(f.horaInicio),
    horaFin: s(f.horaFin),
    gerenciaGeneral: s(f.gerenciaGeneralSap),
    gerencia: s(f.gerenciaSap),
    superintendencia: primero(da, 'superintendencia'),
    supervisor: primero(da, 'supervisor'),
    puestoTrabajo: s(f.puestoEvaluado),
    equipoNumero: primero(da, 'numeroEquipo'),
    jornadaHoras: primero(da, 'jornadaLaboral'),
    nombreTrabajador: s(f.nombreEvaluado),
    registro: s(f.dniEvaluado),
    agente: s(f.agenteNombre),
    // Las rutas `informacionTecnica.*` / `resultadosEvaluacion.*` cubren a los
    // agentes que anidan su `datosAgente` (Arsénico, Plomo, Humos Metálicos,
    // Neblina Ácida, Metales Pesados); las planas, a Dosimetría/Vibración/Polvo.
    // Son fallbacks: `primero` devuelve la primera ruta con valor, así que
    // agregarlas solo puede llenar columnas que antes salían en blanco.
    equipo: primero(
      da,
      'numeroSerieDosimetro',
      'numeroSerie',
      'informacionTecnica.numeroSerie',
      'numeroSerieBomba',
      'informacionTecnica.numeroSerieBomba',
    ),
    casettes: primero(da, 'muestreo.0.codigoFiltro', 'resultadosEvaluacion.muestreo.0.codigoFiltro'),
    tiempoJornadaMin: primero(da, 'tiempoTotal', 'tiempoTotalMin', 'resultadosEvaluacion.tiempoTotalMin'),
    preCalibracion: primero(da, 'precalibracionDb', 'precalibracion', 'informacionTecnica.precalibracion'),
    postCalibracion: primero(da, 'postcalibracionDb', 'postcalibracion', 'informacionTecnica.postcalibracion'),
    calibrador: primero(
      da,
      'modeloCalibrador',
      'numeroSerieCalibrador',
      'calibrador',
      'informacionTecnica.calibrador',
    ),
    epp: primero(
      da,
      'protectorRespiratorio.marcaModelo',
      'protOrejerasMarca',
      'protOrejerasDescripcion',
      'obsEpp',
    ),
    descripcionTarea: primero(
      da,
      'muestreo.0.descripcionActividades',
      'resultadosEvaluacion.muestreo.0.descripcionActividades',
      'actividadMayorInfluencia',
      'resultados.actividadMayorInfluencia',
      'resultadosEvaluacion.actividadMayorInfluencia',
    ),
    monitoristaResponsable: primero(da, 'responsableEvaluacion'),
    tipoEvaluacion: primero(
      da,
      'estrategiaMuestreo',
      'periodoEvaluacion',
      'informacionTecnica.estrategiaMuestreo',
      'informacionTecnica.periodoEvaluacion',
    ),
  };

  if (AGENTES_RUIDO.has(f.agenteNombre)) {
    derivado.lmax = s(f.valorMax);
    derivado.lmin = s(f.valorMin);
    derivado.lpico = s(f.valorPico);
    derivado.leq = primero(da, 'lpAeqT');
    derivado.dosisPorcentaje = primero(da, 'dosisPorcentaje');
    derivado.twa = s(f.valorTwa);
  }

  if (AGENTES_VIBRACION.has(f.agenteNombre)) {
    derivado.ejeX = primero(da, 'aeqEjeX');
    derivado.ejeY = primero(da, 'aeqEjeY');
    derivado.ejeZ = primero(da, 'aeqEjeZ');
  }

  if (AGENTES_QUIMICOS_CASSETTE.has(f.agenteNombre)) {
    derivado.volumen = primero(da, 'volumenAire', 'resultadosEvaluacion.volumenAire');
    const pre = Number(derivado.preCalibracion);
    const post = Number(derivado.postCalibracion);
    if (!Number.isNaN(pre) && !Number.isNaN(post) && pre && post) {
      derivado.promedioCalibracion = String(Math.round(((pre + post) / 2) * 10000) / 10000);
    }
    // "Silicona media cara 3M/7502 con filtros 3M/6003 con paños retenedores de polvo"
    // — formato verificado contra las filas reales del Excel de Base de Datos.
    const protector = (da.protectorRespiratorio ?? {}) as Record<string, unknown>;
    const epp = [s(protector.tipo), s(protector.marcaModelo)].filter(Boolean).join(' ');
    const filtros = s(protector.filtrosUsados);
    derivado.epp = filtros ? `${epp} con filtros ${filtros}`.trim() : epp;
  }

  const fila: Record<string, string> = {};
  for (const col of COLUMNAS_BASE_DATOS) {
    const override = overrides[col.codigo];
    fila[col.codigo] = override !== undefined && override !== null && override !== ''
      ? String(override)
      : (derivado[col.codigo] ?? '');
  }
  return fila;
}
