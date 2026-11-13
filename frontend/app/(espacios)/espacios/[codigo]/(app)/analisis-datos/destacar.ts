"use client";

import { useSyncExternalStore } from "react";

/**
 * La tarjeta a la que se saltó desde una pregunta frecuente. Hay tres gráficos
 * de exposición seguidos y muy parecidos: sin marcar a cuál se llegó, el de
 * abajo se confunde con el pedido. La tarjeta destacada se pinta de verde
 * fuerte un momento, se queda con un verde suave y dice qué mirar en ella,
 * hasta que se cierra o se salta a otra.
 */
export interface Destacado {
  /** `id` de la tarjeta destino. */
  id: string;
  /** Qué hay que mirar en el gráfico, en una frase. */
  queVer: string;
  /** `id` de la pregunta de origen, para volver a ella. */
  origen: string;
  /** `fuerte` los primeros segundos, luego `suave`. */
  fase: "fuerte" | "suave";
}

const FUERTE_MS = 2000;

let actual: Destacado | null = null;
let temporizador: number | undefined;
const oyentes = new Set<() => void>();

function emitir(d: Destacado | null) {
  actual = d;
  oyentes.forEach((o) => o());
}

function suscribir(o: () => void) {
  oyentes.add(o);
  return () => oyentes.delete(o);
}

/** Salta a la tarjeta `id`, la centra en pantalla y la destaca. */
export function irAGrafico(id: string, queVer: string, origen: string) {
  // El destino puede pertenecer a otra pestaña o diapositiva aún no montada.
  const url = new URL(window.location.href);
  url.searchParams.set("tab", "graficos");
  url.searchParams.set("grafico", id);
  window.history.pushState(null, "", `${url.pathname}${url.search}${url.hash}`);
  const mostrar = (intento = 0) => {
    const el = document.getElementById(id);
    if ((!el || el.getClientRects().length === 0) && intento < 15) {
      window.setTimeout(() => mostrar(intento + 1), 50);
      return;
    }
    if (!el) return;
    el.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
      block: "center",
    });
    window.clearTimeout(temporizador);
    emitir({ id, queVer, origen, fase: "fuerte" });
    temporizador = window.setTimeout(() => {
      if (actual?.id === id) emitir({ ...actual, fase: "suave" });
    }, FUERTE_MS);
  };
  mostrar();
}

/** Quita el destacado; con `volver`, regresa a la pregunta de origen. */
export function quitarDestacado(volver = false) {
  const origen = actual?.origen;
  window.clearTimeout(temporizador);
  emitir(null);
  if (volver && origen)
    document
      .getElementById(origen)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
}

/** El destacado de la tarjeta `id`, o `null` si no es ella. */
export function useDestacado(id: string | undefined): Destacado | null {
  const d = useSyncExternalStore(
    suscribir,
    () => actual,
    () => null,
  );
  return id && d?.id === id ? d : null;
}
