"use client";

import { useId, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { btnSecundario } from "./ui";

export interface DiapositivaGrafico {
  id: string;
  titulo: string;
  contenido: ReactNode;
}

/** Navegación manual: las cifras y las alarmas no cambian por un temporizador. */
export function CarruselGraficos({ items }: { items: DiapositivaGrafico[] }) {
  const params = useSearchParams();
  const id = useId();
  const seleccionada = params.get("grafico");
  const indice = Math.max(
    0,
    items.findIndex((item) => item.id === seleccionada),
  );
  const actual = items[indice];
  if (!actual) return null;
  function elegir(posicion: number, enfocar = false) {
    const destino = (posicion + items.length) % items.length;
    const url = new URL(window.location.href);
    url.searchParams.set("grafico", items[destino].id);
    window.history.replaceState(
      null,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
    if (enfocar) document.getElementById(`${id}-selector-${destino}`)?.focus();
  }
  return (
    <section
      role="region"
      aria-roledescription="carrusel"
      aria-label="Gráficos de la jornada"
      className="min-w-0 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--lg-on-surface)]">
            Explorar gráficos
          </h2>
          <p className="mt-1 text-xs text-[var(--lg-on-surface-variant)]">
            Un gráfico a la vez. Elige una vista o usa las flechas.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Gráfico anterior"
            className={btnSecundario}
            onClick={() => elegir(indice - 1)}
            disabled={items.length < 2}
          >
            <IconChevronLeft size={17} />
          </button>
          <span
            aria-live="polite"
            aria-atomic="true"
            className="text-xs text-[var(--lg-on-surface-variant)]"
          >
            {indice + 1} de {items.length}
          </span>
          <button
            type="button"
            aria-label="Gráfico siguiente"
            className={btnSecundario}
            onClick={() => elegir(indice + 1)}
            disabled={items.length < 2}
          >
            <IconChevronRight size={17} />
          </button>
        </div>
      </div>
      <div
        role="tablist"
        aria-label="Seleccionar gráfico"
        className="flex flex-wrap gap-2"
        onKeyDown={(event) => {
          const destino =
            event.key === "ArrowRight"
              ? indice + 1
              : event.key === "ArrowLeft"
                ? indice - 1
                : event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? items.length - 1
                    : null;
          if (destino !== null) {
            event.preventDefault();
            elegir(destino, true);
          }
        }}
      >
        {items.map((item, i) => (
          <button
            key={item.id}
            id={`${id}-selector-${i}`}
            type="button"
            role="tab"
            aria-selected={i === indice}
            aria-controls={`${id}-panel-${i}`}
            tabIndex={i === indice ? 0 : -1}
            onClick={() => elegir(i)}
            className={`rounded-lg border px-3 py-2 text-xs transition-colors focus-visible:outline-2 ${i === indice ? "border-[var(--lg-on-surface)] bg-[var(--lg-on-surface)] font-semibold text-[var(--lg-surface)]" : "border-[var(--lg-overlay-border)] text-[var(--lg-on-surface-variant)] hover:bg-[var(--lg-overlay-soft)]"}`}
          >
            {item.titulo}
          </button>
        ))}
      </div>
      {items.map((item, i) => (
        <div
          key={item.id}
          id={`${id}-panel-${i}`}
          role="tabpanel"
          aria-labelledby={`${id}-selector-${i}`}
          hidden={i !== indice}
          tabIndex={0}
          className="min-w-0"
        >
          {i === indice && item.contenido}
        </div>
      ))}
    </section>
  );
}
