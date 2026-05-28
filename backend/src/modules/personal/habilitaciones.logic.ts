/** Estados calculados por BD (trigger) o por regla de negocio en lectura */
export type EstadoHabilitacion = 'vigente' | 'por_vencer' | 'vencida' | 'sin_documento';

export interface TipoRequerido {
  id: string;
  nombre: string;
  obligatorio: boolean;
}

export interface HabilitacionRegistro {
  id: string;
  tipoHabilitacionId: string;
  estado: EstadoHabilitacion;
  vigente: boolean;
  fechaVencimiento: string | null;
}

export interface EvaluacionApto {
  apto: boolean;
  motivo: string | null;
  documentoFaltanteOVencido: string | null;
}

/** Misma regla que fn_calcular_estado_habilitacion en PostgreSQL */
export function calcularEstadoDesdeFecha(
  fechaVencimiento: string | null,
  hoyIso = new Date().toISOString().slice(0, 10),
): EstadoHabilitacion {
  if (!fechaVencimiento) return 'vigente';

  if (fechaVencimiento < hoyIso) return 'vencida';

  const limitePorVencer = addDaysIso(hoyIso, 15);
  if (fechaVencimiento <= limitePorVencer) return 'por_vencer';

  return 'vigente';
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Por vencer y vigente permiten ingreso; vencida o ausencia bloquean */
export function estadoPermiteIngreso(estado: EstadoHabilitacion): boolean {
  return estado === 'vigente' || estado === 'por_vencer';
}

export function evaluarAptoSede(
  tiposRequeridos: TipoRequerido[],
  habilitaciones: HabilitacionRegistro[],
): EvaluacionApto {
  const obligatorios = tiposRequeridos.filter((t) => t.obligatorio);
  if (obligatorios.length === 0) {
    return { apto: true, motivo: null, documentoFaltanteOVencido: null };
  }

  for (const tipo of obligatorios) {
    const vigente = habilitaciones.find(
      (h) => h.tipoHabilitacionId === tipo.id && h.vigente,
    );

    if (!vigente) {
      return {
        apto: false,
        motivo: `Falta documento obligatorio: ${tipo.nombre}`,
        documentoFaltanteOVencido: tipo.nombre,
      };
    }

    if (vigente.estado === 'sin_documento') {
      return {
        apto: false,
        motivo: `Falta documento obligatorio: ${tipo.nombre}`,
        documentoFaltanteOVencido: tipo.nombre,
      };
    }

    if (!estadoPermiteIngreso(vigente.estado)) {
      return {
        apto: false,
        motivo: `Documento vencido: ${tipo.nombre}`,
        documentoFaltanteOVencido: tipo.nombre,
      };
    }
  }

  return { apto: true, motivo: null, documentoFaltanteOVencido: null };
}

export function contarResumenHabilitaciones(
  activas: HabilitacionRegistro[],
): { vigentes: number; porVencer: number; vencidas: number } {
  let vigentes = 0;
  let porVencer = 0;
  let vencidas = 0;

  for (const h of activas.filter((x) => x.vigente)) {
    if (h.estado === 'por_vencer') porVencer++;
    else if (h.estado === 'vencida') vencidas++;
    else if (h.estado === 'vigente') vigentes++;
  }

  return { vigentes, porVencer, vencidas };
}
