"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";

type Filtro = "equipo" | "gas" | "desde" | "hasta";

// Leer la URL vigente permite encadenar cambios (p. ej. quitar ambas fechas)
// antes del siguiente render sin que un cambio sobrescriba al anterior.
function actualizarUrl(valores: Record<string, string>) {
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
  window.history.replaceState(null, "", destino);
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
  const cambiarFiltro = (clave: Filtro, valor: string) => {
    setFiltros((prev) => ({ ...prev, [clave]: valor }));
    actualizarUrl({ [clave]: valor });
  };

  return {
    equipo: filtros.equipo,
    gas: filtros.gas,
    desde: filtros.desde,
    hasta: filtros.hasta,
    setEquipo: (valor: string) => cambiarFiltro("equipo", valor),
    setGas: (valor: string) => cambiarFiltro("gas", valor),
    setDesde: (valor: string) => cambiarFiltro("desde", valor),
    setHasta: (valor: string) => cambiarFiltro("hasta", valor),
  };
}
