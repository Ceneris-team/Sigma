"use client";

import { useEffect, useState } from "react";
import {
  IconAlertTriangle,
  IconCircleCheck,
  IconPointFilled,
} from "@tabler/icons-react";
import {
  obtenerEstadoGases,
  type EstadoGas,
} from "@/modules/monitoreo/analisis-datos.api";
import { fmtHora, fmtValor, gasLabel } from "./formato";

/**
 * Resumen visual del estado de cada gas del equipo: una pastilla por gas que
 * dice "todo limpio" o "N horas fuera de límite". El gas activo se destaca;
 * los demás son clickables para cambiar de gas.
 */
export function ResumenGases({
  equipo,
  gasActivo,
  desde,
  hasta,
  onCambiarGas,
}: {
  equipo: string;
  gasActivo: string;
  desde: string;
  hasta: string;
  onCambiarGas: (gas: string) => void;
}) {
  const [estados, setEstados] = useState<EstadoGas[]>([]);
  const [claveCargada, setClaveCargada] = useState("");

  const clave = [equipo, desde, hasta].join("|");
  const cargando = clave !== claveCargada;

  useEffect(() => {
    if (!equipo) return;
    let cancelado = false;
    obtenerEstadoGases({ equipo, desde: desde || undefined, hasta: hasta || undefined })
      .then((r) => { if (!cancelado) setEstados(r); })
      .catch(() => { if (!cancelado) setEstados([]); })
      .finally(() => { if (!cancelado) setClaveCargada(clave); });
    return () => { cancelado = true; };
  }, [equipo, desde, hasta, clave]);

  if (cargando && estados.length === 0) return null;
  if (estados.length <= 1) return null;

  const conProblemas = estados.filter((e) => e.horasFuera > 0 && e.gas !== gasActivo);
  const activo = estados.find((e) => e.gas === gasActivo);

  return (
    <div className="flex flex-col gap-2">
      {/* Pastillas de gas */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
          Estado por gas
        </span>
        {estados.map((e) => {
          const esActivo = e.gas === gasActivo;
          const tieneProblema = e.horasFuera > 0;
          return (
            <button
              key={e.gas}
              type="button"
              onClick={() => onCambiarGas(e.gas)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-all ${
                esActivo
                  ? tieneProblema
                    ? "bg-red-500/15 text-red-700 ring-1 ring-red-500/30 dark:text-red-300"
                    : "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30 dark:text-emerald-300"
                  : tieneProblema
                    ? "bg-red-500/[0.06] text-red-600/80 hover:bg-red-500/15 dark:text-red-400/80"
                    : "bg-[var(--lg-overlay-soft)] text-[var(--lg-on-surface-variant)] hover:bg-[var(--lg-overlay-medium)] hover:text-[var(--lg-on-surface)]"
              }`}
              title={
                esActivo
                  ? `Viendo ${gasLabel(e.gas)}`
                  : `Ver ${gasLabel(e.gas)}`
              }
            >
              {tieneProblema ? (
                <IconAlertTriangle size={12} />
              ) : (
                <IconCircleCheck size={12} />
              )}
              <span>{gasLabel(e.gas)}</span>
              {tieneProblema ? (
                <span className="opacity-80">
                  {e.horasFuera === 1
                    ? "1 hora fuera"
                    : `${e.horasFuera} h fuera`}
                </span>
              ) : (
                <span className="opacity-70">OK</span>
              )}
              {esActivo && (
                <IconPointFilled size={8} className="opacity-60" />
              )}
            </button>
          );
        })}
      </div>

      {/* Aviso amigable si otro gas tiene problemas */}
      {conProblemas.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg bg-amber-500/[0.06] px-3 py-2 text-[12px] text-[var(--lg-on-surface-variant)]">
          <IconAlertTriangle
            size={14}
            className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400"
          />
          <p>
            {conProblemas.length === 1 ? (
              <>
                <button
                  type="button"
                  onClick={() => onCambiarGas(conProblemas[0].gas)}
                  className="font-medium text-[var(--lg-on-surface)] underline decoration-dotted underline-offset-2 hover:decoration-solid"
                >
                  {gasLabel(conProblemas[0].gas)}
                </button>{" "}
                también tuvo{" "}
                {conProblemas[0].horasFuera === 1
                  ? "1 hora fuera de límite"
                  : `${conProblemas[0].horasFuera} horas fuera de límite`}
                {conProblemas[0].minimo && (
                  <>
                    {" "}(mín{" "}
                    <b className="text-[var(--lg-on-surface)]">
                      {fmtValor(conProblemas[0].minimo.valor)}{" "}
                      {conProblemas[0].unidad}
                    </b>{" "}
                    el {fmtHora(conProblemas[0].minimo.hora)})
                  </>
                )}
                {conProblemas[0].pico &&
                  conProblemas[0].pico.valor !== conProblemas[0].minimo?.valor && (
                    <>
                      {" "}(pico{" "}
                      <b className="text-[var(--lg-on-surface)]">
                        {fmtValor(conProblemas[0].pico.valor)}{" "}
                        {conProblemas[0].unidad}
                      </b>{" "}
                      el {fmtHora(conProblemas[0].pico.hora)})
                    </>
                  )}
                . Haz clic para revisarlo.
              </>
            ) : (
              <>
                Otros gases de este equipo tuvieron excedencias:{" "}
                {conProblemas.map((e, i) => (
                  <span key={e.gas}>
                    {i > 0 && ", "}
                    <button
                      type="button"
                      onClick={() => onCambiarGas(e.gas)}
                      className="font-medium text-[var(--lg-on-surface)] underline decoration-dotted underline-offset-2 hover:decoration-solid"
                    >
                      {gasLabel(e.gas)}
                    </button>{" "}
                    ({e.horasFuera === 1
                      ? "1 hora"
                      : `${e.horasFuera} horas`})
                  </span>
                ))}
                . Haz clic en el nombre del gas para revisarlo.
              </>
            )}
          </p>
        </div>
      )}

      {/* Resumen del gas activo cuando está limpio */}
      {activo && activo.horasFuera === 0 && (
        <div className="flex items-center gap-2 rounded-lg bg-emerald-500/[0.06] px-3 py-2 text-[12px] text-emerald-700 dark:text-emerald-300">
          <IconCircleCheck size={14} className="shrink-0" />
          <span>
            {gasLabel(gasActivo)} sin excedencias:{" "}
            {activo.horasConDatos === 1
              ? "1 hora medida"
              : `${activo.horasConDatos} horas medidas`}
            , todas dentro de límite.
          </span>
        </div>
      )}
    </div>
  );
}
