export type EstadoHabilitacion = 'vigente' | 'por_vencer' | 'vencida' | 'sin_documento';

export interface HabilitacionDocumento {
  id: string;
  tipoHabilitacionId: string;
  nombreDocumento: string;
  numeroRegistro: string;
  fechaEmision: string | null;
  fechaVencimiento: string | null;
  estado: EstadoHabilitacion;
  vigente: boolean;
  archivoPdfUrl: string | null;
  archivoPdfNombre: string | null;
  createdAt: string;
}

export interface SedeHabilitaciones {
  sedeMineraId: string;
  sedeNombre: string;
  ubicacion: string | null;
  habilitacionesActivas: number;
  aptoParaIngreso: boolean;
  motivoNoApto: string | null;
  documentoFaltanteOVencido: string | null;
  activas: HabilitacionDocumento[];
  historial: HabilitacionDocumento[];
}

export interface HabilitacionesPorPersonal {
  trabajador: {
    id: string;
    nombres: string;
    apellidos: string;
    dni: string;
    cargo: string | null;
  };
  resumen: {
    vigentes: number;
    porVencer: number;
    vencidas: number;
    sedesAptas: number;
  };
  sedes: SedeHabilitaciones[];
}
