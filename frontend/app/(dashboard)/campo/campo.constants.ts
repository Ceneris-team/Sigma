export const TOTAL_AGENTES_MONITOREO = 17;
export const DNI_DEMO_CAMPO = '72521423';

export type ConfigMedicionAgente = {
  step: number;
  unidad: string;
  placeholder: string;
};

const CONFIG_MEDICION: Record<string, ConfigMedicionAgente> = {
  Dosimetría: { step: 0.1, unidad: 'dB(A)', placeholder: '68.5' },
  Sonometría: { step: 0.1, unidad: 'dB(A)', placeholder: '72.0' },
  Sílice: { step: 0.01, unidad: 'mg/m³', placeholder: '0.05' },
};

const DEFAULT_MEDICION: ConfigMedicionAgente = {
  step: 0.1,
  unidad: 'dB(A)',
  placeholder: '—',
};

export function configMedicionPorAgente(nombre: string | undefined): ConfigMedicionAgente {
  if (!nombre) return DEFAULT_MEDICION;
  return CONFIG_MEDICION[nombre] ?? DEFAULT_MEDICION;
}
