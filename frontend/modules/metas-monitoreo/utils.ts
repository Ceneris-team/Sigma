import type { AgenteMonitoreo } from './types';
import { TIPOS_HIGIENE_MATRIZ } from './constants';

export function resolverAgenteId(
  agentes: AgenteMonitoreo[],
  nombresPosibles: readonly string[],
): string | null {
  for (const nombre of nombresPosibles) {
    const exacto = agentes.find((a) => a.nombre === nombre);
    if (exacto) return exacto.id;
  }
  for (const nombre of nombresPosibles) {
    const parcial = agentes.find((a) =>
      a.nombre.toLowerCase().includes(nombre.toLowerCase()),
    );
    if (parcial) return parcial.id;
  }
  return null;
}

export function construirFilasMatriz(agentes: AgenteMonitoreo[]) {
  return TIPOS_HIGIENE_MATRIZ.map((tipo) => ({
    key: tipo.key,
    label: tipo.label,
    agenteId: resolverAgenteId(agentes, tipo.nombresAgente),
    puntos: '',
    metaPuntosPorDia: '',
    diasCampoEstimados: '',
  }));
}

/** Solo dígitos enteros (sin decimales) para días estimados */
export function aDiasEnteros(valor: string): string {
  if (valor.trim() === '') return '';
  const soloDigitos = valor.replace(/\D/g, '');
  if (soloDigitos === '') return '';
  return String(parseInt(soloDigitos, 10));
}

export function formatearDiasDesdeDb(valor: string | null | undefined): string {
  if (!valor || valor.trim() === '') return '';
  const n = Math.round(Number(valor));
  return Number.isNaN(n) || n < 0 ? '' : String(n);
}

export function sumarPuntosMatriz(
  filas: { puntos: string }[],
): number {
  return filas.reduce((acc, f) => {
    const n = parseInt(f.puntos, 10);
    return acc + (Number.isNaN(n) || n < 0 ? 0 : n);
  }, 0);
}
