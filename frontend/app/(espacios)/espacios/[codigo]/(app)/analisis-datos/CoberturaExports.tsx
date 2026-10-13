"use client";

import { IconAlertTriangle, IconCheck, IconMinus } from "@tabler/icons-react";
import type { Cobertura } from "@/modules/monitoreo/analisis-datos.api";
import { APORTE } from "./formato";

/**
 * Qué cubre todo lo importado y qué no. Se calcula sobre el histórico del
 * espacio, no sobre el último lote: subir hoy el Device Log y mañana el export
 * largo deja el conjunto igual de completo.
 *
 * La lista de aportes es informativa a propósito. Los cinco exports de
 * Blackline son la misma jornada vista de cinco maneras y ninguno basta solo,
 * pero exigirlos todos dejaría sin trabajar a quien solo consiguió dos. Se dice
 * qué falta y qué deja fuera; la decisión es de quien importa.
 *
 * El aviso de jornada incompleta, en cambio, no es informativo: significa que a
 * un equipo le falta uno de los TRES obligatorios y que hay lecturas perdidas
 * que ningún otro archivo respalda. No se puede deducir de la lista de aportes
 * —el Device Log y el Device Report aportan lo mismo, así que con uno solo la
 * lista sale entera—, y por eso antes una importación cortada a medias se
 * presentaba como jornada completa (DEF-05).
 */
export function CoberturaExports({ cobertura }: { cobertura: Cobertura }) {
  const { cubierto, falta, jornadasIncompletas = [] } = cobertura;
  if (cubierto.length === 0 && falta.length === 0) return null;
  const aMedias = jornadasIncompletas.length > 0;

  return (
    <div className="rounded-xl border border-[var(--lg-overlay-border)] p-3">
      <p className="text-[12px] font-medium text-[var(--lg-on-surface)]">
        {aMedias
          ? `${jornadasIncompletas.length === 1 ? "Una jornada está" : `${jornadasIncompletas.length} jornadas están`} a medias: falta un export obligatorio.`
          : falta.length === 0
            ? "Los exports importados cubren todo lo que la plataforma sabe leer."
            : `Falta ${falta.length === 1 ? "un aporte" : `${falta.length} aportes`} por importar.`}
      </p>

      {aMedias && (
        <ul className="mt-2 grid gap-1.5 text-[12px]">
          {jornadasIncompletas.map((j) => (
            <li
              key={j.equipo ?? "sin-equipo"}
              className="flex items-start gap-1.5"
            >
              <IconAlertTriangle
                size={14}
                className="mt-0.5 shrink-0 text-red-600 dark:text-red-400"
              />
              <span className="text-[var(--lg-on-surface-variant)]">
                {j.equipo ? (
                  <>
                    Al equipo{" "}
                    <b className="font-medium text-[var(--lg-on-surface)]">
                      {j.equipo}
                    </b>{" "}
                    le falta
                  </>
                ) : (
                  "Falta"
                )}{" "}
                {j.nombres.join(", ")}. Vuelve a subir la jornada completa: sin
                ese archivo se han perdido lecturas que ningún otro trae, y la
                tabla, los KPI y el informe salen con menos datos de los que
                hubo.
              </span>
            </li>
          ))}
        </ul>
      )}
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
