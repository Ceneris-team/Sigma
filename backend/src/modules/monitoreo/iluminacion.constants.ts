/** GLO-PY-PR-01-F-08 — Iluminación. */

export interface TipoLuminariaItem {
  key: string;
  label: string;
}

export const TIPOS_LUMINARIA: TipoLuminariaItem[] = [
  { key: 'fluorescente', label: 'FLUORESCENTE' },
  { key: 'incandescentes', label: 'INCANDESCENTES' },
  { key: 'bajo_consumo', label: 'BAJO CONSUMO' },
  { key: 'reflectores', label: 'REFLECTORES' },
  { key: 'leds', label: 'LEDS' },
  { key: 'otros', label: 'OTROS (ESPECIFICAR)' },
];

export interface FilaResultadoIluminacion {
  numero: string;
  max: string;
  min: string;
  avg: string;
  puntoReferencial: string;
  observaciones: string;
}

export interface FilaPuestoIluminacion {
  puesto: string;
  actividades: string;
}

export interface FilaTipoLuminaria {
  key: string;
  seleccionado: boolean;
  observaciones: string;
  cantidad: string;
  especificar?: string;
}

export function resultadosIluminacionVacios(): FilaResultadoIluminacion[] {
  return Array.from({ length: 6 }, (_, i) => ({
    numero: String(i + 1).padStart(2, '0'),
    max: '',
    min: '',
    avg: '',
    puntoReferencial: '',
    observaciones: '',
  }));
}

export function puestosIluminacionVacios(): FilaPuestoIluminacion[] {
  return Array.from({ length: 4 }, () => ({ puesto: '', actividades: '' }));
}

export function tiposLuminariaVacios(): FilaTipoLuminaria[] {
  return TIPOS_LUMINARIA.map((t) => ({
    key: t.key,
    seleccionado: false,
    observaciones: '',
    cantidad: '',
    especificar: '',
  }));
}

export function catalogoIluminacion() {
  return { tiposLuminaria: TIPOS_LUMINARIA };
}
