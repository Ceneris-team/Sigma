"use client";

import { useEffect, useState } from "react";
import { IconAlertTriangle, IconCircleCheck } from "@tabler/icons-react";
import {
  obtenerEstadoGases,
  type EstadoGas,
} from "@/modules/monitoreo/analisis-datos.api";
import { fmtHora, fmtValor, gasLabel } from "./formato";

/**
 * Estado de cada gas del equipo en el rango. Lo piden el informe y el
 * selector "Gas" (que marca con ⚠ los gases con horas fuera), así que se
 * carga una vez en la página y se reparte.
 */
export function useEstadoGases(
  equipo: string,
  desde: string,
  hasta: string,
  /** Súbelo para volver a pedir el estado (p. ej. tras guardar límites nuevos). */
  version = 0,
): EstadoGas[] {
  const [estados, setEstados] = useState<EstadoGas[]>([]);
  const [claveCargada, setClaveCargada] = useState("");
  const clave = [equipo, desde, hasta].join("|");

  useEffect(() => {
    if (!equipo) return;
    let cancelado = false;
    obtenerEstadoGases({
      equipo,
      desde: desde || undefined,
      hasta: hasta || undefined,
    })
      .then((r) => {
        if (!cancelado) setEstados(r);
      })
      .catch(() => {
        if (!cancelado) setEstados([]);
      })
      .finally(() => {
        if (!cancelado) setClaveCargada(clave);
      });
    return () => {
      cancelado = true;
    };
  }, [equipo, desde, hasta, clave, version]);

  // Mientras llega el rango nuevo se conserva el anterior para no parpadear.
  return equipo && (claveCargada === clave || estados.length > 0)
    ? estados
    : [];
}

/**
 * Informe de la jornada por gas: verde si todas sus horas quedaron dentro de
 * límite, rojo si alguna salió. Es solo lectura a propósito: el gas del
 * gráfico se cambia únicamente en el selector "Gas" de la barra de filtros.
 * Antes las pastillas también cambiaban de gas y parecían un segundo
 * selector.
 */
export function ResumenGases({ estados }: { estados: EstadoGas[] }) {
  if (estados.length <= 1) return null;

  const fuera = estados.filter((e) => e.horasFuera > 0).length;

  return (
    <section
      aria-label="Resultado por gas"
      className="rounded-xl border border-[var(--lg-overlay-border)] px-3 py-2.5"
    >
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-[11px] font-medium uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
          Resultado por gas
        </h3>
        <span className="text-[11px] text-[var(--lg-on-surface-variant)]">
          {fuera === 0
            ? "Todos dentro de límite"
            : `${fuera} de ${estados.length} con horas fuera de límite · el gas del gráfico se elige en «Gas»`}
        </span>
      </div>
      <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {estados.map((e) => (
          <FilaGas key={e.gas} estado={e} />
        ))}
      </ul>
    </section>
  );
}

function FilaGas({ estado: e }: { estado: EstadoGas }) {
  const mal = e.horasFuera > 0;
  const Icono = mal ? IconAlertTriangle : IconCircleCheck;
  return (
    <li
      className={`flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-[12px] ${
        mal
          ? "bg-red-500/[0.08] text-red-700 dark:text-red-300"
          : "bg-emerald-500/[0.07] text-emerald-700 dark:text-emerald-300"
      }`}
    >
      <Icono size={14} className="mt-0.5 shrink-0" />
      <span className="min-w-0">
        <b className="font-semibold">{gasLabel(e.gas)}</b>{" "}
        {mal
          ? e.horasFuera === 1
            ? "1 hora fuera de límite"
            : `${e.horasFuera} horas fuera de límite`
          : `OK · ${e.horasConDatos === 1 ? "1 hora medida" : `${e.horasConDatos} horas medidas`}`}
        {mal && (e.minimo || e.pico) && (
          <span className="block text-[11px] opacity-80">
            {e.minimo &&
              `mín ${fmtValor(e.minimo.valor)} ${e.unidad} a las ${fmtHora(e.minimo.hora)}`}
            {e.minimo && e.pico && e.pico.valor !== e.minimo.valor && " · "}
            {e.pico &&
              e.pico.valor !== e.minimo?.valor &&
              `máx ${fmtValor(e.pico.valor)} ${e.unidad} a las ${fmtHora(e.pico.hora)}`}
          </span>
        )}
      </span>
    </li>
  );
}
