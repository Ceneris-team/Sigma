export interface AgentesQuimicosCampoConfig {
  agenteNombre: string;
  titulo: string;
  defaultLmp: string;
  prefillEndpoint: string;
  saveEndpoint: string;
  informesAgenteLabel: string;
}

export const CONFIG_SILICE: AgentesQuimicosCampoConfig = {
  agenteNombre: 'Sílice',
  titulo: 'Agentes Químicos — Sílice',
  defaultLmp: '0.025',
  prefillEndpoint: '/monitoreo/silice/prefill',
  saveEndpoint: '/monitoreo/fichas/silice',
  informesAgenteLabel: 'Sílice',
};

export const CONFIG_PARTICULAS_RESPIRABLES: AgentesQuimicosCampoConfig = {
  agenteNombre: 'Partículas Respirables',
  titulo: 'Agentes Químicos — Partículas Respirables',
  defaultLmp: '1.5',
  prefillEndpoint: '/monitoreo/particulas-respirables/prefill',
  saveEndpoint: '/monitoreo/fichas/particulas-respirables',
  informesAgenteLabel: 'Partículas Respirables',
};
