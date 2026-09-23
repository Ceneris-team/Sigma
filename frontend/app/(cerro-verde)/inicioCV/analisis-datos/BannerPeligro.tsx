"use client";

import { useState } from "react";
import { IconAlertTriangle, IconChevronDown } from "@tabler/icons-react";
import type {
  Exposicion,
  HoraAgregada,
  Umbral,
} from "@/modules/monitoreo/analisis-datos.api";
import { fmtHora, fmtValor, gasLabel } from "./formato";

/** Alerta de fuera de límite: contenida, con el detalle de horas plegado. */
export function BannerPeligro({
  gas,
  unidad,
  umbral,
  expo,
  horasFuera,
}: {
  gas: string;
  unidad: string;
  umbral: Umbral;
  expo: Exposicion;
  horasFuera: HoraAgregada[];
}) {
  const [abierto, setAbierto] = useState(false);
  const sinJustificar = horasFuera.filter((h) => !h.justificacion);
  const bajoMinimo =
    expo.minimo &&
    umbral.limiteInferior !== null &&
    expo.minimo.valor <= umbral.limiteInferior
      ? expo.minimo
      : null;
  const sobreMaximo =
    expo.pico &&
    umbral.limiteSuperior !== null &&
    expo.pico.valor >= umbral.limiteSuperior
      ? expo.pico
      : null;

  return (
    <div
      role="alert"
      className="rounded-r-xl border-l-4 border-red-500 bg-red-500/[0.06] px-4 py-3 text-[13px] text-[var(--lg-on-surface)]"
    >
      <div className="flex items-start gap-3">
        <IconAlertTriangle
          size={18}
          className="mt-0.5 shrink-0 text-red-600 dark:text-red-300"
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-red-700 dark:text-red-300">
            {gasLabel(gas)} fuera de límite en{" "}
            {horasFuera.length === 1 ? "1 hora" : `${horasFuera.length} horas`}
            {sinJustificar.length > 0 && (
              <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                {sinJustificar.length === 1
                  ? "1 sin justificar"
                  : `${sinJustificar.length} sin justificar`}
              </span>
            )}
          </p>
          <p className="mt-0.5 text-[var(--lg-on-surface-variant)]">
            {bajoMinimo && (
              <>
                Mínimo{" "}
                <b className="text-[var(--lg-on-surface)]">
                  {fmtValor(bajoMinimo.valor)} {unidad}
                </b>{" "}
                el {fmtHora(bajoMinimo.hora)} (límite{" "}
                {fmtValor(umbral.limiteInferior)}).
              </>
            )}
            {bajoMinimo && sobreMaximo && " "}
            {sobreMaximo && (
              <>
                Pico{" "}
                <b className="text-[var(--lg-on-surface)]">
                  {fmtValor(sobreMaximo.valor)} {unidad}
                </b>{" "}
                el {fmtHora(sobreMaximo.hora)} (límite{" "}
                {fmtValor(umbral.limiteSuperior)}).
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAbierto((a) => !a)}
          aria-expanded={abierto}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)]"
        >
          Detalle
          <IconChevronDown
            size={14}
            className={`transition-transform ${abierto ? "rotate-180" : ""}`}
          />
        </button>
      </div>
      {abierto && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-red-500/20 pl-8 pt-2 text-[12px] text-[var(--lg-on-surface-variant)]">
          {horasFuera.map((h) => (
            <li key={h.hora} className="tabular-nums">
              {fmtHora(h.hora)}
              {h.minimo !== null &&
                umbral.limiteInferior !== null &&
                h.minimo <= umbral.limiteInferior &&
                ` · mín ${fmtValor(h.minimo)}`}
              {h.maximo !== null &&
                umbral.limiteSuperior !== null &&
                h.maximo >= umbral.limiteSuperior &&
                ` · máx ${fmtValor(h.maximo)}`}
              {!h.justificacion && (
                <span className="ml-1 text-amber-800 dark:text-amber-300">
                  · sin justificar
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
