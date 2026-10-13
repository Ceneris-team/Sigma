"use client";

import { IconCheck } from "@tabler/icons-react";
import type { OrigenLecturas } from "@/modules/monitoreo/analisis-datos.api";
import { EXPORTS_CONSOLA, ORIGEN } from "./formato";

/**
 * Marca del detector, lo primero que se elige antes de importar: de ella
 * depende qué archivos se piden y cuáles son obligatorios. Hanwei se muestra
 * para que quien lo use sepa que está previsto, pero aún no hay lector de sus
 * exports.
 */

type Marca = OrigenLecturas | "hanwei";

const MARCAS: Array<{
  clave: Marca;
  nombre: string;
  extension: string;
  disponible: boolean;
}> = [
  { clave: "blackline", ...ORIGEN.blackline, disponible: true },
  { clave: "crowcon", ...ORIGEN.crowcon, disponible: true },
  { clave: "hanwei", nombre: "Hanwei", extension: "", disponible: false },
];

function resumen(clave: Marca): string {
  if (clave === "hanwei") return "Próximamente: aún no se leen sus exports.";
  const n = EXPORTS_CONSOLA[clave];
  if (n.length === 1) return "Un archivo por equipo.";
  const obl = n.filter((c) => c.obligatorio).length;
  return `${n.length} archivos por jornada: ${obl} obligatorios y ${n.length - obl} opcionales.`;
}

export function SelectorMarca({
  valor,
  onElegir,
  deshabilitado = false,
  enFila = false,
}: {
  valor: OrigenLecturas | null;
  onElegir: (marca: OrigenLecturas) => void;
  deshabilitado?: boolean;
  /** Tres columnas en pantallas anchas; si no, una debajo de otra. */
  enFila?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Marca del detector"
      className={`grid w-full gap-2 ${enFila ? "sm:grid-cols-3" : ""}`}
    >
      {MARCAS.map((m) => {
        const activa = valor === m.clave;
        return (
          <button
            key={m.clave}
            type="button"
            role="radio"
            aria-checked={activa}
            disabled={!m.disponible || deshabilitado}
            onClick={() =>
              m.clave !== "hanwei" && m.disponible && onElegir(m.clave)
            }
            className={`relative flex items-start gap-3 rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
              activa
                ? "border-[var(--lg-on-surface)] bg-[var(--lg-overlay-soft)]"
                : "border-[var(--lg-overlay-border)] enabled:hover:border-[var(--lg-overlay-border-strong)] enabled:hover:bg-[var(--lg-overlay-soft)]"
            }`}
          >
            <span
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                activa
                  ? "border-[var(--lg-on-surface)] bg-[var(--lg-on-surface)] text-[var(--lg-surface)]"
                  : "border-[var(--lg-overlay-border-strong)] text-transparent"
              }`}
            >
              <IconCheck size={12} />
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-2 text-[14px] font-medium text-[var(--lg-on-surface)]">
                {m.nombre}
                {m.extension && (
                  <span className="font-mono text-[11px] font-normal text-[var(--lg-on-surface-variant)]">
                    {m.extension}
                  </span>
                )}
              </span>
              <span className="mt-0.5 block text-[12px] leading-snug text-[var(--lg-on-surface-variant)]">
                {resumen(m.clave)}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
