"use client";

import { useState } from "react";
import {
  IconAlertTriangle,
  IconChevronDown,
  IconCircleCheck,
} from "@tabler/icons-react";
import type {
  Exposicion,
  HoraAgregada,
  Umbral,
} from "@/modules/monitoreo/analisis-datos.api";
import { fmtHora, fmtMinutos, fmtValor, gasLabel } from "./formato";
import type { EventoMarcado } from "./grafico-exposicion";

/** La alarma que grabó el propio detector, con su hora al segundo. */
export function FraseAlarma({
  alarmas,
  unidad,
}: {
  alarmas: EventoMarcado[];
  unidad: string;
}) {
  const [primera] = alarmas;
  return (
    <>
      {alarmas.length === 1
        ? "El detector registró una alarma: "
        : `El detector registró ${alarmas.length} eventos de alarma. El primero: `}
      <b>{primera.texto}</b> a las{" "}
      <b>{new Date(primera.t).toLocaleTimeString("es-PE")}</b> con{" "}
      <b>
        {fmtValor(primera.valor)} {unidad}
      </b>
      .
    </>
  );
}

/** Cuánto se midió: el total contra el que se leen las horas fuera. */
export interface Medicion {
  minutos: number;
  lecturas: number;
}

function Medido({ medido }: { medido: Medicion }) {
  return (
    <span className="text-[12px] text-[var(--lg-on-surface-variant)]">
      Se midieron{" "}
      <b className="text-[var(--lg-on-surface)]">
        {fmtMinutos(medido.minutos)}
      </b>{" "}
      con{" "}
      <b className="text-[var(--lg-on-surface)]">
        {medido.lecturas.toLocaleString("es-PE")}
      </b>{" "}
      lecturas
    </span>
  );
}

/**
 * La contraparte tranquila del banner, en el mismo sitio: sin horas fuera
 * no hay alerta, pero lo medido sigue diciéndose arriba.
 */
export function BannerSinPeligro({
  gas,
  medido,
}: {
  gas: string;
  medido: Medicion;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-[13px]">
      <p className="inline-flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-300">
        <IconCircleCheck size={16} className="shrink-0" />
        {gasLabel(gas)} sin horas fuera de límite
      </p>
      <Medido medido={medido} />
    </div>
  );
}

/**
 * Alerta de fuera de límite: contenida, con el detalle plegado —las horas y
 * la alarma que grabó el detector—. A la derecha, cuánto se midió.
 */
export function BannerPeligro({
  gas,
  unidad,
  umbral,
  expo,
  horasFuera,
  alarmas,
  medido,
}: {
  gas: string;
  unidad: string;
  umbral: Umbral;
  expo: Exposicion;
  horasFuera: HoraAgregada[];
  alarmas: EventoMarcado[];
  medido: Medicion;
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
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
            <p className="font-semibold text-red-700 dark:text-red-300">
              {gasLabel(gas)} fuera de límite en{" "}
              {horasFuera.length === 1
                ? "1 hora"
                : `${horasFuera.length} horas`}
              {sinJustificar.length > 0 && (
                <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                  {sinJustificar.length === 1
                    ? "1 sin justificar"
                    : `${sinJustificar.length} sin justificar`}
                </span>
              )}
            </p>
            <Medido medido={medido} />
          </div>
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
      {abierto && alarmas.length > 0 && (
        <p className="mt-2 border-t border-red-500/20 pl-8 pt-2 text-[12px] text-[var(--lg-on-surface-variant)]">
          <FraseAlarma alarmas={alarmas} unidad={unidad} />
        </p>
      )}
      {abierto && (
        <ul
          className={`mt-2 flex flex-wrap gap-x-4 gap-y-1 pl-8 text-[12px] text-[var(--lg-on-surface-variant)] ${alarmas.length > 0 ? "" : "border-t border-red-500/20 pt-2"}`}
        >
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
