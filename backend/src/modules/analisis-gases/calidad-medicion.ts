import type {
  AvisoCadencia,
  CalidadMedicion,
  RevisionCadencia,
} from './analisis-datos.contrato';

export const STEL_COBERTURA_MIN = 10;
export const TWA_COBERTURA_MIN = 360;
/** Umbral de advertencia que ya utiliza el panel: no es un límite normativo. */
export const COBERTURA_AVISO_PORCENTAJE = 50;
export const stelConfiable = (min: number | null) =>
  (min ?? 0) >= STEL_COBERTURA_MIN;
export const twaConfiable = (min: number | null) =>
  (min ?? 0) >= TWA_COBERTURA_MIN;

export function politicaCalidad(env: NodeJS.ProcessEnv = process.env) {
  const positivo = (valor: string | undefined, defecto: number) => {
    const n = Number(valor);
    return Number.isFinite(n) && n > 0 && n <= 1440 ? n : defecto;
  };
  return {
    intervaloMin: positivo(env.GAS_INTERVALO_INDICADOR_MIN, 60),
    cadenciaMaxMin: positivo(env.GAS_CADENCIA_MAX_MIN, 5),
  };
}

export type {
  AvisoCadencia,
  CalidadMedicion,
  RevisionCadencia,
} from './analisis-datos.contrato';

export function evaluarCalidad(
  periodoMin: number,
  coberturaMedidaMin: number,
  cadenciaMin: number | null,
  politica = politicaCalidad(),
  aplicaExposicion = false,
): CalidadMedicion {
  const motivos: string[] = [];
  const indicadoresDisponibles =
    periodoMin >= politica.intervaloMin &&
    coberturaMedidaMin >= politica.intervaloMin;
  if (!indicadoresDisponibles)
    motivos.push(
      `Indicadores no disponibles: hay ${Math.round(coberturaMedidaMin * 10) / 10} min medidos en un periodo de ${Math.round(periodoMin * 10) / 10} min; se requieren al menos ${politica.intervaloMin} min medidos.`,
    );
  // Superar el mínimo absoluto no implica haber medido todo el periodo.
  const faltaCoberturaTwa =
    aplicaExposicion && !twaConfiable(coberturaMedidaMin);
  const motivoTwa = `Cobertura insuficiente para el TWA: se midieron ${Math.round(coberturaMedidaMin * 10) / 10} min; se requieren al menos ${TWA_COBERTURA_MIN} min medidos.`;
  if (
    indicadoresDisponibles &&
    coberturaMedidaMin / periodoMin < COBERTURA_AVISO_PORCENTAJE / 100
  ) {
    motivos.push(
      `Cobertura insuficiente: se midieron ${Math.round(coberturaMedidaMin * 10) / 10} de ${Math.round(periodoMin * 10) / 10} min del periodo, menos del ${COBERTURA_AVISO_PORCENTAJE} %. Faltan lecturas; los resultados no representan todo el periodo.${faltaCoberturaTwa ? ` Para confiar en el TWA se requieren al menos ${TWA_COBERTURA_MIN} min medidos.` : ''}`,
    );
  } else if (indicadoresDisponibles && faltaCoberturaTwa) {
    motivos.push(motivoTwa);
  }
  const cadenciaValida =
    cadenciaMin !== null && Number.isFinite(cadenciaMin) && cadenciaMin > 0;
  const cadenciaAdecuada =
    cadenciaValida && cadenciaMin <= politica.cadenciaMaxMin;
  if (!cadenciaValida)
    motivos.push('No hay suficientes lecturas para determinar la cadencia.');
  else if (!cadenciaAdecuada)
    motivos.push(
      `Cadencia insuficiente: una lectura cada ${Math.round(cadenciaMin * 100) / 100} min; el máximo aceptable configurado es ${politica.cadenciaMaxMin} min. Pueden perderse eventos cortos entre lecturas.`,
    );
  return {
    indicadoresDisponibles,
    ...politica,
    periodoMin,
    coberturaMedidaMin,
    cadenciaMin,
    cadenciaAdecuada,
    motivos,
  };
}

/** Las ráfagas de segundos no deben ocultar la cadencia habitual del detector. */
export function cadenciaHabitual(minutos: number[]): number | null {
  const validos = minutos.filter((n) => Number.isFinite(n) && n > 0);
  const habituales = validos.filter((n) => n >= 1);
  const ordenados = (habituales.length ? habituales : validos).sort(
    (a, b) => a - b,
  );
  const mitad = Math.floor(ordenados.length / 2);
  return ordenados.length === 0
    ? null
    : ordenados.length % 2
      ? ordenados[mitad]
      : (ordenados[mitad - 1] + ordenados[mitad]) / 2;
}

export function revisarCadencia(
  archivos: Array<{
    nombreArchivo: string;
    filas: Array<{
      equipo: string;
      gas: string;
      fechaLocal: string;
      esPrueba: boolean;
    }>;
  }>,
  politica = politicaCalidad(),
): RevisionCadencia {
  const advertencias: AvisoCadencia[] = [];
  for (const archivo of archivos) {
    const grupos = new Map<
      string,
      { equipo: string; gas: string; fecha: string; tiempos: Set<number> }
    >();
    for (const f of archivo.filas) {
      if (f.esPrueba) continue;
      const fecha = f.fechaLocal.slice(0, 10);
      const clave = JSON.stringify([f.equipo, f.gas, fecha]);
      const grupo = grupos.get(clave) ?? {
        equipo: f.equipo,
        gas: f.gas,
        fecha,
        tiempos: new Set<number>(),
      };
      const ms = Date.parse(f.fechaLocal.replace(' ', 'T') + 'Z');
      if (Number.isFinite(ms)) grupo.tiempos.add(ms);
      grupos.set(clave, grupo);
    }
    for (const { tiempos, ...grupo } of grupos.values()) {
      const ordenados = [...tiempos].sort((a, b) => a - b);
      const cadenciaMin = cadenciaHabitual(
        ordenados.slice(1).map((t, i) => (t - ordenados[i]) / 60000),
      );
      if (cadenciaMin !== null && cadenciaMin > politica.cadenciaMaxMin)
        advertencias.push({
          archivo: archivo.nombreArchivo,
          ...grupo,
          cadenciaMin,
          cadenciaMaxMin: politica.cadenciaMaxMin,
        });
    }
  }
  return { requiereConfirmacion: advertencias.length > 0, advertencias };
}
