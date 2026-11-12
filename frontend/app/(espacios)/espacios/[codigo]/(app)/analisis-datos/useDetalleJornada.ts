"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";

export const PESTANAS_JORNADA = [
  ["resumen", "Resumen"],
  ["graficos", "Gráficos"],
  ["alarmas", "Alarmas por rango"],
  ["registro", "Registro de la jornada"],
] as const;

export type PestanaJornada = (typeof PESTANAS_JORNADA)[number][0];
type Filtro = "equipo" | "gas" | "desde" | "hasta";

// Leer la URL vigente permite encadenar cambios (p. ej. quitar ambas fechas)
// antes del siguiente render sin que un cambio sobrescriba al anterior.
function actualizarUrl(valores: Record<string, string>, agregar = false) {
  const url = new URL(window.location.href);
  for (const [clave, valor] of Object.entries(valores)) {
    if (valor) url.searchParams.set(clave, valor);
    else url.searchParams.delete(clave);
  }
  const destino = `${url.pathname}${url.search}${url.hash}`;
  if (
    destino ===
    `${window.location.pathname}${window.location.search}${window.location.hash}`
  )
    return;
  if (agregar) window.history.pushState(null, "", destino);
  else window.history.replaceState(null, "", destino);
}

/** La URL es la fuente de los filtros, también al recargar o volver atrás. */
export function useDetalleJornada() {
  const params = useSearchParams();
  const filtrosUrl = {
    equipo: params.get("equipo") ?? "",
    gas: params.get("gas") ?? "",
    desde: params.get("desde") ?? "",
    hasta: params.get("hasta") ?? "",
  };
  const claveUrl = JSON.stringify(filtrosUrl);
  const [filtros, setFiltros] = useState({ ...filtrosUrl, claveUrl });
  // La navegación restaura los filtros. La copia local confirma de inmediato
  // la edición de inputs controlados mientras Next actualiza useSearchParams.
  if (filtros.claveUrl !== claveUrl) setFiltros({ ...filtrosUrl, claveUrl });
  const candidata = params.get("tab");
  const pestana: PestanaJornada =
    PESTANAS_JORNADA.find(([id]) => id === candidata)?.[0] ?? "resumen";
  const cambiarFiltro = (clave: Filtro, valor: string) => {
    setFiltros((prev) => ({ ...prev, [clave]: valor }));
    actualizarUrl({ [clave]: valor });
  };

  return {
    pestana,
    equipo: filtros.equipo,
    gas: filtros.gas,
    desde: filtros.desde,
    hasta: filtros.hasta,
    setEquipo: (valor: string) => cambiarFiltro("equipo", valor),
    setGas: (valor: string) => cambiarFiltro("gas", valor),
    setDesde: (valor: string) => cambiarFiltro("desde", valor),
    setHasta: (valor: string) => cambiarFiltro("hasta", valor),
    // Incluir la selección efectiva, incluso si se eligió por defecto.
    cambiarPestana: (tab: PestanaJornada, equipo: string, gas: string) =>
      actualizarUrl({ tab, equipo, gas }, true),
  };
}
