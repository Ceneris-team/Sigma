/** Fichas de un agente, agrupadas por la etapa del flujo en la que están. */
export interface FichasPorEtapa {
  aprobadas: number;
  porRevisar: number;
  observadas: number;
  borradores: number;
}

/** Las evaluaciones programadas de un agente, cada una en una sola etapa. */
export interface DistribucionEvaluaciones {
  aprobadas: number;
  porRevisar: number;
  observadas: number;
  enBorrador: number;
  porIniciar: number;
  /** Fichas registradas que ya no caben en lo programado; no cuentan como evaluaciones. */
  fueraDePrograma: number;
}

export const DISTRIBUCION_VACIA: DistribucionEvaluaciones = {
  aprobadas: 0,
  porRevisar: 0,
  observadas: 0,
  enBorrador: 0,
  porIniciar: 0,
  fueraDePrograma: 0,
};

/**
 * Reparte lo programado entre las fichas, de la etapa más avanzada a la menos
 * avanzada: cada evaluación se cubre con una ficha. Así las etapas siempre suman
 * lo programado, aunque el agente tenga más fichas que evaluaciones.
 */
export function distribuirEvaluaciones(programado: number, fichas: FichasPorEtapa): DistribucionEvaluaciones {
  let libres = programado;
  const cubrir = (cantidad: number) => {
    const cubiertas = Math.min(libres, cantidad);
    libres -= cubiertas;
    return cubiertas;
  };

  const aprobadas = cubrir(fichas.aprobadas);
  const porRevisar = cubrir(fichas.porRevisar);
  const observadas = cubrir(fichas.observadas);
  const enBorrador = cubrir(fichas.borradores);
  const registradas = fichas.aprobadas + fichas.porRevisar + fichas.observadas + fichas.borradores;
  const cubiertas = aprobadas + porRevisar + observadas + enBorrador;

  return { aprobadas, porRevisar, observadas, enBorrador, porIniciar: libres, fueraDePrograma: registradas - cubiertas };
}

export function sumarDistribuciones(lista: DistribucionEvaluaciones[]): DistribucionEvaluaciones {
  return lista.reduce(
    (total, d) => ({
      aprobadas: total.aprobadas + d.aprobadas,
      porRevisar: total.porRevisar + d.porRevisar,
      observadas: total.observadas + d.observadas,
      enBorrador: total.enBorrador + d.enBorrador,
      porIniciar: total.porIniciar + d.porIniciar,
      fueraDePrograma: total.fueraDePrograma + d.fueraDePrograma,
    }),
    DISTRIBUCION_VACIA,
  );
}

/** Evaluaciones completadas sobre lo programado: un borrador abierto no es avance. */
export function porcentajeCompletado(programado: number, d: DistribucionEvaluaciones): number {
  return programado > 0 ? Math.round(((d.aprobadas + d.porRevisar) / programado) * 100) : 0;
}
