export interface FichaCampoResumen {
  id: string;
  nombreEvaluado: string | null;
  dniEvaluado: string | null;
  puntoMonitoreo?: string | null;
  fechaCampo: string;
  codigoCadena: string | null;
  createdAt: string;
  estadoFicha: string;
  /** Aprobación de la ficha dentro de Informes (independiente por ficha, no es el aprobado global del informe). */
  aprobadaInforme: boolean;
  creadoPor: string | null;
  nombreMonitorista: string | null;
}

/** Desglose de fichas por estado de revisión (contadores de Informes). */
export interface ConteoEstadosFicha {
  /** Enviadas y a la espera del líder (completa / sincronizada / con_incidencia). */
  pendiente: number;
  aprobada: number;
  observada: number;
  anulada: number;
}

export interface AgenteConFichas {
  agente: {
    id: string;
    nombre: string;
    descripcion: string | null;
  };
  fichasCount: number;
  /** Desglose por estado para el contador de la tarjeta del agente. */
  conteoEstados: ConteoEstadosFicha;
  informe: {
    id: string;
    estado: 'borrador' | 'en_revision' | 'aprobado';
    versionActual: number;
  } | null;
  /** Agente con plantilla FICHA DE CAMPO (p. ej. dosimetría, sílice). */
  soportaFichaCampo?: boolean;
  plantillaFichaCampo?: 'dosimetria' | 'agentes_quimicos' | 'humos_metalicos' | 'gases' | 'biologicos' | 'estres_termico_calor' | 'sonometria' | 'iluminacion' | 'radiacion_uv' | 'factores_disergonomicos' | 'factores_psicosociales' | 'vibracion_mano_brazo' | 'vibracion_cuerpo_completo' | null;
  fichasCampo?: FichaCampoResumen[];
}

export interface ProyectoResumen {
  id: string;
  nombre: string;
}

export interface AgentesResponse {
  proyecto: ProyectoResumen;
  agentes: AgenteConFichas[];
  /** Totales del proyecto por estado, para la barra de resumen. */
  totalesEstados: ConteoEstadosFicha;
}

export interface GenerarInformeResponse {
  mensaje: string;
  informeId: string;
  versionId: string;
  version: number;
  archivoNombre: string;
  totalFichas: number;
}

export interface AprobarInformeResponse {
  mensaje: string;
  informeId: string;
  versionId: string;
}

export interface InformeItem {
  id: string;
  titulo: string;
  tipoInforme: string;
  estado: 'borrador' | 'en_revision' | 'aprobado';
  versionActual: number;
  aprobadoPor: string | null;
  aprobadoEn: string | null;
  generadoPor: string | null;
  createdAt: string;
  updatedAt: string;
  versiones: InformeVersion[];
}

export interface InformeVersion {
  id: string;
  informeId: string;
  numeroVersion: number;
  archivoUrl: string;
  archivoNombre: string;
  formato: string;
  estado: 'borrador' | 'aprobado';
  notasRevision: string | null;
  generadoPor: string | null;
  aprobadoPor: string | null;
  aprobadoEn: string | null;
  createdAt: string;
}

export interface FilaResultado {
  numero: number;
  id: string;
  fechaCampo: string;
  areaEvaluado: string | null;
  puestoEvaluado: string | null;
  fuenteExposicion: string;
  nombreEvaluado: string | null;
  dniEvaluado: string | null;
  valorMin: string | null;
  valorMax: string | null;
  valorPico: string | null;
  valorTwa: string | null;
  unidad: string;
  limitePermisible: string | null;
  superaLimite: boolean;
}

export interface ResultadosResponse {
  proyecto: { id: string; nombre: string; codigo: string | null };
  agente: { id: string; nombre: string; descripcion: string | null };
  totalFichas: number;
  fichasSuperaLimite: number;
  resumenValores: {
    valorMin: string | null;
    valorMax: string | null;
    valorPico: string | null;
    valorTwa: string | null;
  };
  filas: FilaResultado[];
}

/* ── Dashboard de avance de evaluaciones ocupacionales ────────────────── */

/** Las evaluaciones programadas, cada una en una sola etapa: estas etapas suman lo programado. */
export interface DistribucionEvaluaciones {
  aprobadas: number;
  porRevisar: number;
  observadas: number;
  enBorrador: number;
  porIniciar: number;
  /** Fichas registradas que ya no caben en lo programado. */
  fueraDePrograma: number;
}

export interface AvanceAgente {
  agenteId: string;
  agenteNombre: string;
  programado: number;
  evaluado: number;
  enBorrador: number;
  observadas: number;
  completadas: number;
  restante: number;
  superaProgramado: boolean;
  porcentajeCumplimiento: number;
  evaluaciones: DistribucionEvaluaciones;
}

export interface AvanceTendenciaPunto {
  fecha: string;
  cantidad: number;
  acumulado: number;
}

export interface AvanceAlerta {
  tipo: 'bajo_avance' | 'sin_evaluaciones' | 'completo' | 'superado';
  agenteNombre: string;
  mensaje: string;
}

/* ── Programación de evaluaciones (Programado) ─────────────────────────── */

export interface ProgramadoAgente {
  agenteId: string;
  agenteNombre: string;
  cantidadProgramada: number;
}

export interface ProgramadosResponse {
  proyecto: { id: string; nombre: string };
  agentes: ProgramadoAgente[];
}

export interface AvancePendientes {
  observadas: { fichaId: string; agenteNombre: string; desde: string }[];
  porRevisar: { cantidad: number; desde: string | null };
}

export interface AvanceResponse {
  proyecto: { id: string; nombre: string; codigo: string | null; fechaInicio: string; fechaFin: string };
  agentes: AvanceAgente[];
  totales: {
    programado: number;
    evaluado: number;
    enBorrador: number;
    observadas: number;
    completadas: number;
    restante: number;
    porcentajeAvanceGeneral: number;
    evaluaciones: DistribucionEvaluaciones;
    porcentajeCompletado: number;
  };
  tendencia: AvanceTendenciaPunto[];
  tendenciaCompletadas: AvanceTendenciaPunto[];
  pendientes: AvancePendientes;
  alertas: AvanceAlerta[];
}

/* ── Uso del sistema por proyecto (adopción) ───────────────────────────── */

export interface UsoProyecto {
  proyectoId: string;
  proyectoNombre: string;
  proyectoCodigo: string | null;
  totalAgentes: number;
  agentesUsados: number;
  fichasTotales: number;
  porcentajeUso: number;
}
