export interface AgentesQuimicosCampoConfig {
  agenteNombre: string;
  titulo: string;
  defaultLmp: string;
  prefillEndpoint: string;
  saveEndpoint: string;
  informesAgenteLabel: string;
  variant?: 'standard' | 'humos_metalicos';
  requiereLmp?: boolean;
  /** Etiqueta corta en PDF (ej. P.I, P.R.) */
  agenteEvaluadoCorto?: string;
  /** Flujo de evaluación por defecto (L/min) */
  defaultFlujo?: string;
  /** Tiempo de exposición por defecto (por defecto "12h") */
  defaultTiempoExposicion?: string;
  /** Etiqueta de la columna de descripción en la tabla de tareas (por defecto "Descripción") */
  columnaTareaLabel?: string;
  /** Muestra una columna adicional de texto libre "Fuentes" en la tabla de tareas */
  incluirColumnaFuente?: boolean;
}

export const CONFIG_SILICE: AgentesQuimicosCampoConfig = {
  agenteNombre: 'Sílice',
  titulo: 'Agentes Químicos — Sílice',
  defaultLmp: '',
  prefillEndpoint: '/monitoreo/silice/prefill',
  saveEndpoint: '/monitoreo/fichas/silice',
  informesAgenteLabel: 'Sílice',
  variant: 'standard',
  requiereLmp: true,
  defaultFlujo: '',
  defaultTiempoExposicion: '',
  columnaTareaLabel: 'Tareas',
};

export const CONFIG_PARTICULAS_INHALABLES: AgentesQuimicosCampoConfig = {
  agenteNombre: 'Partículas Inhalables',
  titulo: 'Agentes Químicos — Partículas Inhalables',
  defaultLmp: '5',
  prefillEndpoint: '/monitoreo/particulas-inhalables/prefill',
  saveEndpoint: '/monitoreo/fichas/particulas-inhalables',
  informesAgenteLabel: 'Partículas Inhalables',
  variant: 'standard',
  requiereLmp: true,
  agenteEvaluadoCorto: 'P.I',
  defaultFlujo: '1',
};

export const CONFIG_PARTICULAS_RESPIRABLES: AgentesQuimicosCampoConfig = {
  agenteNombre: 'Partículas Respirables',
  titulo: 'Agentes Químicos — Partículas Respirables',
  defaultLmp: '1.5',
  prefillEndpoint: '/monitoreo/particulas-respirables/prefill',
  saveEndpoint: '/monitoreo/fichas/particulas-respirables',
  informesAgenteLabel: 'Partículas Respirables',
  variant: 'standard',
  requiereLmp: true,
  agenteEvaluadoCorto: 'P.R.',
  columnaTareaLabel: 'Tareas',
  incluirColumnaFuente: true,
};

export const CONFIG_HUMOS_METALICOS: AgentesQuimicosCampoConfig = {
  agenteNombre: 'Humos Metálicos',
  titulo: 'Agentes Químicos — Humos Metálicos',
  defaultLmp: '',
  prefillEndpoint: '/monitoreo/humos-metalicos/prefill',
  saveEndpoint: '/monitoreo/fichas/humos-metalicos',
  informesAgenteLabel: 'Humos Metálicos',
  variant: 'humos_metalicos',
  requiereLmp: false,
  columnaTareaLabel: 'Tarea',
};
