export { TOTAL_AGENTES_MONITOREO } from './ficha-campo.config';
export const DNI_DEMO_CAMPO = '72521423';

export type ConfigMedicionAgente = {
  step: number;
  unidad: string;
  placeholder: string;
};

import { configFichaPorAgente } from './ficha-campo.config';

export function configMedicionPorAgente(nombre: string | undefined): ConfigMedicionAgente {
  const cfg = configFichaPorAgente(nombre);
  return {
    step: cfg.step,
    unidad: cfg.unidad,
    placeholder: cfg.placeholder,
  };
}

function horaAMinutos(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

/** hora_fin > hora_inicio (mismo día), alineado con fichas_monitoreo_check en BD. */
export function horaFinEsPosteriorAInicio(horaInicio: string, horaFin: string): boolean {
  const ini = horaAMinutos(horaInicio);
  const fin = horaAMinutos(horaFin);
  if (ini == null || fin == null) return false;
  return fin > ini;
}

export const MSJ_HORAS_CAMPO_INVALIDAS =
  'La hora de fin debe ser posterior a la hora de inicio (mismo día). Revise que no estén invertidas.';
