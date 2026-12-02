import type { Umbral } from '../analisis-datos.contrato';

/** Plantillas opcionales para la primera importación; nunca sustituyen el catálogo del espacio. */
export type UmbralSembrado = Omit<
  Umbral,
  'gas' | 'unidad' | 'equipo' | 'norma' | 'toleranciaDeriva'
>;
export const REFERENCIA_SSO = 'SSOst0026 6.1.5.A';
export const FUENTE_O2 =
  'SSOst0026 §6.1.5.A: mínimo de oxígeno; fuente del límite máximo de oxígeno pendiente de validación';

export interface NormaGases {
  clave: string;
  etiqueta: string;
  valores: Readonly<Record<string, UmbralSembrado>>;
}
export const NORMAS_GASES: Readonly<Record<string, NormaGases>> = {
  [REFERENCIA_SSO]: {
    clave: REFERENCIA_SSO,
    etiqueta: 'SSOst0026 «Gases Peligrosos» v.02 §6.1.5.A',
    valores: {
      O2: {
        limiteInferior: 19.5,
        limiteSuperior: 23.5,
        evacuacion: null,
        holgura: null,
        stel: null,
        twa: null,
        umbralCambio: 0.5,
        fuenteNorma: FUENTE_O2,
      },
      H2S: {
        limiteInferior: null,
        limiteSuperior: 10,
        evacuacion: 15,
        holgura: null,
        stel: 15,
        twa: 10,
        umbralCambio: 1,
        fuenteNorma: REFERENCIA_SSO,
      },
      SO2: {
        limiteInferior: null,
        limiteSuperior: 2,
        evacuacion: 5,
        holgura: null,
        stel: 5,
        twa: 2,
        umbralCambio: 0.5,
        fuenteNorma: REFERENCIA_SSO,
      },
      CO: {
        limiteInferior: null,
        limiteSuperior: 25,
        evacuacion: 50,
        holgura: null,
        stel: null,
        twa: 25,
        umbralCambio: 5,
        fuenteNorma: REFERENCIA_SSO,
      },
      CO2: {
        limiteInferior: null,
        limiteSuperior: 5000,
        evacuacion: 30000,
        holgura: null,
        stel: null,
        twa: null,
        umbralCambio: 250,
        fuenteNorma: REFERENCIA_SSO,
      },
      CL2: {
        limiteInferior: null,
        limiteSuperior: 0.5,
        evacuacion: 1,
        holgura: null,
        stel: null,
        twa: null,
        umbralCambio: 0.1,
        fuenteNorma: REFERENCIA_SSO,
      },
      NH3: {
        limiteInferior: null,
        limiteSuperior: 25,
        evacuacion: 35,
        holgura: null,
        stel: null,
        twa: null,
        umbralCambio: 5,
        fuenteNorma: REFERENCIA_SSO,
      },
      NOX: {
        limiteInferior: null,
        limiteSuperior: 3,
        evacuacion: 5,
        holgura: null,
        stel: null,
        twa: null,
        umbralCambio: 0.5,
        fuenteNorma: REFERENCIA_SSO,
      },
      CS2: {
        limiteInferior: null,
        limiteSuperior: 10,
        evacuacion: 30,
        holgura: null,
        stel: null,
        twa: null,
        umbralCambio: 2,
        fuenteNorma: REFERENCIA_SSO,
      },
    },
  },
};
export const SIN_REFERENCIA: UmbralSembrado = {
  limiteInferior: null,
  limiteSuperior: null,
  evacuacion: null,
  holgura: null,
  stel: null,
  twa: null,
  umbralCambio: 1,
  fuenteNorma: null,
};
export function referenciaDeNorma(
  norma: string | null | undefined,
  gas: string,
): UmbralSembrado {
  return (
    (norma ? NORMAS_GASES[norma]?.valores[gas] : undefined) ?? SIN_REFERENCIA
  );
}
