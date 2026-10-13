/**
 * "Base de Datos" de Cerro Verde: réplica exacta del formato auditado del
 * cliente ("Base de datos de monitoreos realizados CENERIS"). Una fila por
 * cadena aprobada; las columnas y su orden son el contrato — el cliente audita
 * contra este layout, así que **no se reordenan ni se renombran**.
 *
 * Verificado columna por columna contra los dos archivos reales del cliente
 * (`v3. Base de datos de monitoreos realizados CENERIS - Julio 29.07.2026.xlsx`,
 * hoja "Julio", 71 columnas incluida la A en blanco; y la hoja "Octubre" del
 * archivo de octubre 2025, versión más vieja sin el desglose por cassette ni
 * "N° ORDEN" — se sigue la versión de julio, que es la vigente). La columna A
 * del archivo del cliente está siempre en blanco (fila de encabezado y de
 * datos): no se modela aquí como columna con `codigo` — el export a Excel
 * simplemente empieza a escribir en la columna B, dejando la A vacía, para no
 * mezclar una columna sin dato real con el sistema de overrides.
 *
 * No todas las columnas se pueden derivar de lo que captura hoy el
 * monitorista en campo (p. ej. resultados de laboratorio que llegan días
 * después de la medición, o "VOLUMEN CASSETTE N", que la ficha no captura por
 * cassette — solo un volumen de aire total). Esas quedan en blanco a
 * propósito — el flujo lo resuelve el propio módulo con "Editar" +
 * confirmación, guardando la corrección en `fichas_monitoreo.base_datos_overrides`,
 * nunca inventando un valor.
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
  // El Excel real repite "CASETTES" tres veces (una por cassette/muestra) — no
  // es un error de transcripción, se verificó contra las dos hojas reales.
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

  // Los espacios finales de "DATOS DE ILUMINACIÓN " (uno) y del grupo del
  // ANEXO Nº 37 (tres) son tal cual están en el Excel real — no son errores
  // de tipeo, se verificaron carácter por carácter.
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

/** Nombres de agente (tal como quedan en `agentes_monitoreo.nombre`) para los
 *  que hoy existe mapeo confiable a un bloque específico. */
const AGENTES_RUIDO = new Set(['Dosimetría']);
const AGENTES_VIBRACION = new Set(['Vibración Cuerpo Completo', 'Vibración Mano Brazo']);
/**
 * Polvo Respirable y Sílice no tiene un bloque "DATOS DE..." propio en el
 * Excel auditado del cliente — usa solo las columnas comunes. Verificado
 * contra sesiones reales del archivo: cada sesión sale como **dos filas**,
 * una con `AGENTE="Polvo"` y otra idéntica con `AGENTE="Sílice"` (la
 * duplicación 1 ficha → 2 filas vive en `BaseDatosService`, no aquí). Los
 * resultados de laboratorio (columnas "Resultado Ag. Quimico"/"Resultado
 * Corregido Ag. Quimico") salen en blanco en ambas filas reales — llegan días
 * después por otro canal, igual que en Dosimetría/Vibración.
 */
export const AGENTES_POLVO_RESPIRABLE = new Set(['Polvo Respirable y Sílice']);

/**
 * Sonometría: **una fila por PUNTO de medición**, no una por cadena.
 *
 * Verificado contra el Excel auditado real del cliente (sesión del 29/07/2026,
 * filas 79152-79162): once filas comparten fecha, horas, gerencias, supervisor,
 * equipo y calibrador, y se diferencian solo en el punto evaluado y en sus
 * `Lmax/Lmin/Lpico/Leq`. Es el mismo patrón "1 ficha → N filas" que ya usa
 * Polvo Respirable y Sílice, pero con N variable según cuántos puntos traiga la
 * cadena (hasta 40).
 *
 * Antes esta cadena salía como UNA sola fila con todo el bloque de ruido vacío:
 * los valores por punto viven en `datosAgente.resultadosEvaluacion[]` y nadie
 * los leía.
 */
export const AGENTES_POR_PUNTO = new Set(['Sonometría']);

/** Un punto de medición de Sonometría, tal como lo guarda su formulario. */
export interface PuntoSonometria {
  zonaEvaluacion: string;
  lmax: string;
  lmin: string;
  lpico: string;
  leq: string;
  observaciones: string;
}

/** Lee los puntos de una ficha de Sonometría (vacío si no los trae). */
export function puntosDeSonometria(datosAgente: Record<string, unknown>): PuntoSonometria[] {
  const arr = datosAgente?.resultadosEvaluacion;
  if (!Array.isArray(arr)) return [];
  return arr.map((p) => {
    const o = (p ?? {}) as Record<string, unknown>;
    return {
      zonaEvaluacion: s(o.zonaEvaluacion),
      lmax: s(o.lmax),
      lmin: s(o.lmin),
      lpico: s(o.lpico),
      leq: s(o.leq),
      observaciones: s(o.observaciones),
    };
  });
}

/**
 * Agentes químicos muestreados con bomba + cassette, que comparten las mismas
 * columnas comunes de laboratorio (volumen, pre/post y promedio de calibración,
 * EPP con protector respiratorio). **Ninguno tiene bloque "DATOS DE..." propio**
 * en el Excel auditado del cliente: usan solo las columnas comunes, igual que
 * Polvo.
 *
 * ⚠ Metales Pesados admite cadenas **de área**, sin colaborador: en esas filas
 * "Nombre del trabajador" y "Registro" salen vacíos porque la ficha no los
 * tiene, y "Puesto de trabajo" trae el área evaluada. No es un hueco a rellenar
 * con fallbacks — es lo que dice la cadena.
 */
/**
 * Iluminación es un monitoreo **por punto** (hasta 40 por cadena,
 * `datosAgente.resultadosEvaluacion[]`, cada uno con su propio `max`/`min`/
 * `avg` en LUX) — la Base de Datos, en cambio, tiene una sola fila por
 * cadena. Sin una fila real de Iluminación en el Excel auditado contra la
 * cual verificar (el cliente no la tenía a mano cuando se armó este
 * mapeo — mismo límite documentado para varios agentes en esta lista), se
 * resume la cadena entera al máximo/mínimo/promedio de todos sus puntos, que
 * es la lectura más natural de "MAX/MIN/A.V.G. (LUX)" para toda la cadena.
 * Si el cliente aclara que debería ser otra cosa (p. ej. una fila por punto,
 * como Polvo/Sílice), ajustar acá — no se inventó el criterio, se declaró.
 */
const AGENTES_ILUMINACION = new Set(['Iluminación']);

const AGENTES_QUIMICOS_CASSETTE = new Set([
  'Polvo Respirable y Sílice',
  'Arsénico',
  'Humos Metálicos',
  'Plomo',
  'Ácido Sulfúrico (Neblinas Ácidas)',
  'Metales Pesados',
]);

/**
 * Nombre que va en la columna "AGENTE" de la Base de Datos — **distinto** del
 * nombre real del agente en `agentes_monitoreo` (que es el que se sigue
 * usando en el resto del sistema: fichas, catálogos, exports de cadena, etc.).
 * Se pidió explícitamente que este cambio de nombre viva **solo acá**, no en
 * ningún otro lado.
 *
 * La lista de nombres válidos es la que trae el propio filtro de "AGENTE" del
 * Excel auditado del cliente (columna con `AutoFilter`, valores distintos
 * acumulados de años de uso real): Arsénico, Arsina Área, H2S, Humos
 * Metálicos, Neblina Ácida, Neblina Ácida en Área, Plomo, Polvo, Polvo
 * (Muestra Controlada), Polvo Área, Ruido, Ruido (Muestra Controlada),
 * Sílice, Sílice (Muestra Controlada), Sílice Área, Vibración Cuerpo
 * Completo, Vibración Mano Brazo, VOC.
 *
 * Solo se mapean los nombres con correspondencia inequívoca con un agente que
 * SIGMA ya sabe producir:
 * - Dosimetría → Ruido (pedido explícito).
 * - Ácido Sulfúrico (Neblinas Ácidas) → Neblina Ácida (mismo agente, nombre
 *   más corto en la Base de Datos).
 * - COV / Gases VOC Blackline → VOC (pedido explícito: "vibración"... "voc en
 *   agente de base de datos" — los dos miden lo mismo, con y sin bomba).
 * - Gases SO2 y H2S → H2S (único nombre de la lista que le corresponde; no
 *   hay una entrada separada de "SO2").
 *
 * Polvo Respirable y Sílice **no** se mapea acá: ya se parte en dos filas
 * ("Polvo" / "Sílice") en `BaseDatosService`, que pisa este valor.
 *
 * Las variantes "... Área" y "(Muestra Controlada)" **no se implementan
 * todavía** — pedido explícito de dejarlas de lado por ahora ("por ahora
 * ignora los que dicen muestra controlada"); tampoco hay hoy una forma de que
 * Arsénico/Plomo/Neblina Ácida generen una cadena "de área" sin colaborador,
 * así que esas variantes no tendrían de dónde salir. Metales Pesados,
 * Iluminación, Sonometría y Ácido Inorgánico Volátil no aparecen en la lista
 * del cliente — se dejan con su nombre real, sin traducir.
 */
const NOMBRE_AGENTE_BASE_DATOS: Record<string, string> = {
  Dosimetría: 'Ruido',
  'Ácido Sulfúrico (Neblinas Ácidas)': 'Neblina Ácida',
  COV: 'VOC',
  COVs: 'VOC',
  'Gases VOC Blackline': 'VOC',
  'Gases SO2 y H2S': 'H2S',
};

function nombreAgenteBaseDatos(agenteNombre: string): string {
  return NOMBRE_AGENTE_BASE_DATOS[agenteNombre] ?? agenteNombre;
}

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

/** Minutos entre dos horas "HH:MM" (o "HH:MM:SS"). `null` si cualquiera
 *  falta o el formato no se puede leer — nunca inventa un valor. */
function minutosEntre(horaInicio: string, horaFin: string): number | null {
  const partes = (h: string) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(h.trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const ini = partes(horaInicio);
  const fin = partes(horaFin);
  if (ini === null || fin === null) return null;
  return fin - ini;
}

/**
 * Valor de un campo de una fila del arreglo `muestreo` (una por cassette),
 * probando las dos formas en que los distintos agentes anidan `datosAgente`
 * (plana en la raíz, o bajo `resultadosEvaluacion`). Cubre los 8 agentes que
 * lo tienen: Polvo, Arsénico, Humos Metálicos, Plomo, Neblina Ácida, Metales
 * Pesados, Gases VOC (con bomba) y Ácido Inorgánico Volátil — Gases SO2/H2S y
 * Gases VOC Blackline son de lectura directa, sin cassette, así que para
 * ellos esto siempre devuelve vacío (no hay nada que inventar).
 */
function muestreoValor(da: Record<string, unknown>, indice: number, campo: string): string {
  return primero(da, `muestreo.${indice}.${campo}`, `resultadosEvaluacion.muestreo.${indice}.${campo}`);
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
    // Nombre "de reporte", no el real del agente — ver `NOMBRE_AGENTE_BASE_DATOS`.
    agente: nombreAgenteBaseDatos(f.agenteNombre),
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
      // Sonometría: el sonómetro vive en el array `informacionTecnica` (ver
      // nota de `preCalibracion`). En el Excel real del cliente esta columna
      // trae "SoundTrak LxT1/ 0005888", que es justo este campo.
      'informacionTecnica.0.sonometro',
    ),
    // Un cassette por muestra (`muestreo[i].codigoFiltro`, ver `muestreoValor`).
    // El Excel real solo trae 3 columnas "CASETTES" — si una ficha trajera más
    // de 3 muestras, las siguientes no tienen dónde ir (mismo límite que ya
    // tienen las 3 columnas "HORA INICIO/FIN/TIEMPO CASSETTE N" de más abajo).
    casette1: muestreoValor(da, 0, 'codigoFiltro'),
    casette2: muestreoValor(da, 1, 'codigoFiltro'),
    casette3: muestreoValor(da, 2, 'codigoFiltro'),
    // Las rutas `informacionTecnica.0.*` son para Sonometría, donde
    // `informacionTecnica` es un ARRAY (una fila por sonómetro) y no un objeto
    // como en el resto de agentes — sin ellas estas columnas salían siempre
    // vacías. Van al final: `primero` toma la primera ruta con valor, así que
    // solo pueden llenar lo que antes quedaba en blanco.
    preCalibracion: primero(
      da,
      'precalibracionDb',
      'precalibracion',
      'informacionTecnica.precalibracion',
      'informacionTecnica.0.preCalibracion',
    ),
    postCalibracion: primero(
      da,
      'postcalibracionDb',
      'postcalibracion',
      'informacionTecnica.postcalibracion',
      'informacionTecnica.0.postCalibracion',
    ),
    calibrador: primero(
      da,
      'modeloCalibrador',
      'numeroSerieCalibrador',
      'calibrador',
      'informacionTecnica.calibrador',
      'informacionTecnica.0.calibrador',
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
    // Desglose por cassette (1 a 3). Vacío para agentes de lectura directa
    // (Gases SO2/H2S, Gases VOC Blackline), que no tienen `muestreo`. No hay
    // fuente de "volumen por cassette" en ningún formulario — solo un volumen
    // de aire total (columna "Volumen", más abajo) — así que
    // `cassetteNVolumen` queda siempre en blanco a propósito.
    cassette1HoraInicio: muestreoValor(da, 0, 'horaInicio'),
    cassette1HoraFin: muestreoValor(da, 0, 'horaFin'),
    cassette1Tiempo: muestreoValor(da, 0, 'tiempoTotalMin'),
    cassette2HoraInicio: muestreoValor(da, 1, 'horaInicio'),
    cassette2HoraFin: muestreoValor(da, 1, 'horaFin'),
    cassette2Tiempo: muestreoValor(da, 1, 'tiempoTotalMin'),
    cassette3HoraInicio: muestreoValor(da, 2, 'horaInicio'),
    cassette3HoraFin: muestreoValor(da, 2, 'horaFin'),
    cassette3Tiempo: muestreoValor(da, 2, 'tiempoTotalMin'),
  };

  // "Tiempo Jornada (min)" / "Tiempo Total" / "% Medicion": en el Excel real
  // son fórmulas vivas (`=JornadaHoras*60`, `=(HoraFin-HoraInicio)*24*60`,
  // `=TiempoTotal/TiempoJornada`), no valores tecleados — se replican acá tal
  // cual, en vez de dejarlas en blanco para completar a mano.
  //
  // Vibración es la única excepción verificada: sus filas reales traen
  // "N.A." literal en las dos últimas (el Excel del cliente muestra "N.A."
  // en verde porque Excel compara texto > número como verdadero siempre —
  // ver `colorearPorcentajeMedicion` en `BaseDatosService` — pero eso es
  // igual de cierto en cualquier fila con "N.A.", así que se resuelve con
  // el mismo valor centinela en vez de replicar esa rareza de tipos.
  const jornadaNum = Number.parseInt(derivado.jornadaHoras, 10);
  if (!Number.isNaN(jornadaNum)) derivado.tiempoJornadaMin = String(jornadaNum * 60);
  if (AGENTES_VIBRACION.has(f.agenteNombre)) {
    derivado.tiempoTotal = 'N.A.';
    derivado.porcentajeMedicion = 'N.A.';
  } else {
    const minutos = minutosEntre(f.horaInicio, f.horaFin);
    if (minutos !== null) {
      derivado.tiempoTotal = String(minutos);
      if (!Number.isNaN(jornadaNum) && jornadaNum > 0) {
        derivado.porcentajeMedicion = `${((minutos / (jornadaNum * 60)) * 100).toFixed(2)}%`;
      }
    }
  }

  if (AGENTES_RUIDO.has(f.agenteNombre)) {
    derivado.lmax = s(f.valorMax);
    derivado.lmin = s(f.valorMin);
    derivado.lpico = s(f.valorPico);
    derivado.leq = primero(da, 'lpAeqT');
    derivado.dosisPorcentaje = primero(da, 'dosisPorcentaje');
    derivado.twa = s(f.valorTwa);
  }

  if (AGENTES_VIBRACION.has(f.agenteNombre)) {
    // `datosAgente.aeq` es un objeto anidado (`{ ejeX, ejeY, ejeZ }`), no tres
    // claves planas — verificado contra una ficha real de Vibración. La ruta
    // plana `aeqEjeX` que había antes nunca existió, así que esta columna
    // siempre salía vacía. `aeq8.*` (el valor normalizado a 8h) queda como
    // respaldo si alguna vez faltara el AEQ directo.
    derivado.ejeX = primero(da, 'aeq.ejeX', 'aeq8.ejeX');
    derivado.ejeY = primero(da, 'aeq.ejeY', 'aeq8.ejeY');
    derivado.ejeZ = primero(da, 'aeq.ejeZ', 'aeq8.ejeZ');
  }

  if (AGENTES_ILUMINACION.has(f.agenteNombre)) {
    const puntos = Array.isArray(da.resultadosEvaluacion) ? (da.resultadosEvaluacion as Record<string, unknown>[]) : [];
    const numeros = (campo: string) =>
      puntos.map((p) => Number(p[campo])).filter((n) => !Number.isNaN(n));
    const maximos = numeros('max');
    const minimos = numeros('min');
    const promedios = numeros('avg');
    if (maximos.length) derivado.iluminacionMax = String(Math.max(...maximos));
    if (minimos.length) derivado.iluminacionMin = String(Math.min(...minimos));
    if (promedios.length) {
      derivado.iluminacionAvg = String(Math.round((promedios.reduce((a, b) => a + b, 0) / promedios.length) * 100) / 100);
    }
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
