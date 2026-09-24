"use client";

import { IconCheck, IconMinus } from "@tabler/icons-react";
import type { Cobertura } from "@/modules/monitoreo/analisis-datos.api";
import { APORTE } from "./formato";

/**
 * Qué cubre todo lo importado y qué no. Se calcula sobre el histórico del
 * espacio, no sobre el último lote: subir hoy el Device Log y mañana el export
 * largo deja el conjunto igual de completo.
 *
 * Es informativo a propósito. Los cinco exports de Blackline son la misma
 * jornada vista de cinco maneras y ninguno basta solo, pero exigirlos todos
 * dejaría sin trabajar a quien solo consiguió dos. Se dice qué falta y qué
 * deja fuera; la decisión es de quien importa.
 */
export function CoberturaExports({ cobertura }: { cobertura: Cobertura }) {
  const { cubierto, falta } = cobertura;
  if (cubierto.length === 0 && falta.length === 0) return null;

  return (
    <div className="rounded-xl border border-[var(--lg-overlay-border)] p-3">
      <p className="text-[12px] font-medium text-[var(--lg-on-surface)]">
        {falta.length === 0
          ? "Los exports importados cubren todo lo que la plataforma sabe leer."
          : `Falta ${falta.length === 1 ? "un aporte" : `${falta.length} aportes`} por importar.`}
      </p>
      <ul className="mt-2 grid gap-1 text-[12px]">
        {cubierto.map((a) => (
          <li key={a} className="flex items-start gap-1.5">
            <IconCheck
              size={14}
              className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400"
            />
            <span className="text-[var(--lg-on-surface-variant)]">
              {APORTE[a].nombre}
            </span>
          </li>
        ))}
        {falta.map((a) => (
          <li key={a} className="flex items-start gap-1.5">
            <IconMinus
              size={14}
              className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400"
            />
            <span className="text-[var(--lg-on-surface-variant)]">
              <b className="font-medium text-[var(--lg-on-surface)]">
                {APORTE[a].nombre}
              </b>{" "}
              — {APORTE[a].falta}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
