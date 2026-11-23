"use client";

import type { JornadaExposicion } from "@/modules/monitoreo/analisis-datos.api";
import { fmtDia, fmtMinutos, fmtValor } from "./formato";
import { Sigla, nombreSigla } from "./Sigla";

export function TwaPorJornada({
  jornadas,
  unidad,
}: {
  jornadas: JornadaExposicion[];
  unidad: string;
}) {
  if (jornadas.length < 2 || !jornadas.some((j) => j.aplicaExposicion))
    return null;
  return (
    <section
      aria-label={`${nombreSigla("TWA")} por jornada`}
      className="flex flex-col gap-2"
    >
      <h3 className="text-[13px] font-semibold text-[var(--lg-on-surface)]">
        <Sigla s="TWA" /> por jornada
      </h3>
      <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
        Cada día calendario del detector se calcula por separado. El valor de
        referencia de arriba corresponde a la jornada con mayor proporción de su
        propio límite; la duración del rango no se usa como jornada.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[12px] tabular-nums">
          <thead className="border-b border-[var(--lg-overlay-border)] text-[var(--lg-on-surface-variant)]">
            <tr>
              {[
                "Día y horario medido",
                "Jornada",
                "Cobertura",
                "Horas de reparto",
                `Promedio (${unidad})`,
                "Ajuste Brief & Scala",
                `Límite ajustado (${unidad})`,
                "Calidad",
              ].map((titulo) => (
                <th key={titulo} className="px-2 py-2 font-medium">
                  {titulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {jornadas.map((j) => (
              <tr
                key={j.fecha}
                className="border-b border-[var(--lg-overlay-border)] align-top text-[var(--lg-on-surface)]"
              >
                <td className="whitespace-nowrap px-2 py-2">
                  {fmtDia(j.fecha)}
                  <br />
                  <span className="text-[var(--lg-on-surface-variant)]">
                    {j.inicio.slice(11, 19)}–{j.fin.slice(11, 19)}
                  </span>
                </td>
                <td className="whitespace-nowrap px-2 py-2">
                  {fmtMinutos(j.jornadaMin)}
                </td>
                <td className="whitespace-nowrap px-2 py-2">
                  {fmtMinutos(j.coberturaMin)}
                </td>
                <td className="whitespace-nowrap px-2 py-2">
                  {fmtMinutos(j.horasReparto * 60)}
                </td>
                <td
                  className={`px-2 py-2 font-semibold ${(j.porcentajeDelLimite ?? 0) >= 100 ? "text-red-600 dark:text-red-300" : ""}`}
                >
                  {fmtValor(j.twa)}
                </td>
                <td className="px-2 py-2">
                  {fmtValor(j.limiteTwaBase)} × {fmtValor(j.factorJornada, 3)}
                </td>
                <td className="px-2 py-2">{fmtValor(j.limiteTwa)}</td>
                <td className="min-w-48 px-2 py-2">
                  {j.confiable
                    ? "Confiable"
                    : j.twa === null
                      ? "No disponible"
                      : "No confiable"}
                  {j.motivo && (
                    <p className="text-[11px] text-[var(--lg-on-surface-variant)]">
                      {j.motivo}
                    </p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
