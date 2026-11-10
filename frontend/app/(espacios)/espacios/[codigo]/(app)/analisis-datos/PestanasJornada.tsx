"use client";

import { PESTANAS_JORNADA, type PestanaJornada } from "./useDetalleJornada";

export function PestanasJornada({
  activa,
  onCambiar,
}: {
  activa: PestanaJornada;
  onCambiar: (pestana: PestanaJornada) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Detalle de la jornada"
      className="flex flex-wrap gap-1 border-b border-[var(--lg-overlay-border)] pb-2"
    >
      {PESTANAS_JORNADA.map(([id, etiqueta], indice) => (
        <button
          key={id}
          id={`jornada-tab-${id}`}
          type="button"
          role="tab"
          aria-selected={activa === id}
          aria-controls={`jornada-panel-${id}`}
          tabIndex={activa === id ? 0 : -1}
          className={`rounded-lg px-4 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
            activa === id
              ? "bg-[var(--lg-surface-container-highest)] font-semibold text-[var(--lg-on-surface)] shadow-sm"
              : "text-[var(--lg-on-surface-variant)] hover:bg-[var(--lg-overlay-soft)] hover:text-[var(--lg-on-surface)]"
          }`}
          onClick={() => onCambiar(id)}
          onKeyDown={(evento) => {
            const ultimo = PESTANAS_JORNADA.length - 1;
            const siguiente =
              evento.key === "ArrowRight"
                ? (indice + 1) % (ultimo + 1)
                : evento.key === "ArrowLeft"
                  ? (indice + ultimo) % (ultimo + 1)
                  : evento.key === "Home"
                    ? 0
                    : evento.key === "End"
                      ? ultimo
                      : null;
            if (siguiente === null) return;
            evento.preventDefault();
            const destino = PESTANAS_JORNADA[siguiente][0];
            onCambiar(destino);
            document.getElementById(`jornada-tab-${destino}`)?.focus();
          }}
        >
          {etiqueta}
        </button>
      ))}
    </div>
  );
}
