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
}

export const CONFIG_SILICE: AgentesQuimicosCampoConfig = {
  agenteNombre: 'Sílice',
  titulo: 'Agentes Químicos — Sílice',
  defaultLmp: '0.025',
  prefillEndpoint: '/monitoreo/silice/prefill',
  saveEndpoint: '/monitoreo/fichas/silice',
  informesAgenteLabel: 'Sílice',
  variant: 'standard',
  requiereLmp: true,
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
};
