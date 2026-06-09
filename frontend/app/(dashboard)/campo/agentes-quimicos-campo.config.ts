export interface AgentesQuimicosCampoConfig {
  agenteNombre: string;
  titulo: string;
  defaultLmp: string;
  prefillEndpoint: string;
  saveEndpoint: string;
  informesAgenteLabel: string;
  variant?: 'standard' | 'humos_metalicos';
  requiereLmp?: boolean;
  muestraTwa?: boolean;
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
  muestraTwa: true,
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
  muestraTwa: true,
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
  muestraTwa: false,
};
