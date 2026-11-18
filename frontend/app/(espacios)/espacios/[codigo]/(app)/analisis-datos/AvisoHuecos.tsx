"use client";

import type { Serie } from "@/modules/monitoreo/analisis-datos.api";
import { fmtDia, fmtMinutos } from "./formato";
import { nombreSigla } from "./siglas";

/**
 * Los tramos sin ninguna lectura, en una línea bajo el gráfico. En el gráfico
 * son una franja gris; aquí va a qué hora fue cada uno, cuánto duró y si el
 * equipo estaba apagado o encendido sin grabar. Responde lo que preguntó Sigma
 * (24-09-2026) sobre lo que pasa entre lectura y lectura: en estos tramos la
 * respuesta honesta es que no se sabe, y la pantalla tiene que decirlo en vez
 * de unir los puntos. Es corto a propósito: el porqué largo está en las
 * preguntas frecuentes y el detalle por archivo en «Comparar orígenes».
 */

const MAX_FILAS = 8;

const hhmm = (iso: string) => iso.slice(11, 16);

export function AvisoHuecos({ serie }: { serie: Serie }) {
  const huecos = serie.huecos;
  if (huecos.length === 0) return null;
  const variosDias =
    new Set(huecos.flatMap((h) => [h.inicio.slice(0, 10), h.fin.slice(0, 10)]))
      .size > 1;
  const encendido = huecos.filter((h) => !h.apagado).length;
  const uno = huecos.length === 1;

  return (
    <p className="mt-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
      <b className="text-[var(--lg-on-surface)]">
        {uno
          ? "Franja gris, sin lecturas:"
          : `Franjas grises, ${huecos.length} tramos sin lecturas:`}
      </b>{" "}
      {huecos.slice(0, MAX_FILAS).map((h, i) => (
        <span key={h.inicio}>
          {i > 0 && "; "}
          <span className="tabular-nums">
            {variosDias && `${fmtDia(h.inicio)} · `}
            {hhmm(h.inicio)} → {hhmm(h.fin)} ·{" "}
            {fmtMinutos(Math.round(h.minutos))}
          </span>
          , {h.apagado ? "detector apagado" : "encendido sin grabar"}
        </span>
      ))}
      {huecos.length > MAX_FILAS && ` … y ${huecos.length - MAX_FILAS} más`}.
      Ningún archivo trae lecturas ahí: la línea gris punteada solo une los
      extremos, no es medición
      {serie.tipoAcumulado === "twa" &&
        `, y ${uno ? "ese tramo no entra" : "esos tramos no entran"} en el ${nombreSigla("STEL", { enFrase: true })} ni en el ${nombreSigla("TWA", { enFrase: true })}`}
      .
      {encendido > 0 &&
        " Con el detector encendido sin grabar, lo más probable es que se quedara sin señal: conviene preguntarle al trabajador qué hacía en ese horario y anotarlo en la justificación de la hora."}
    </p>
  );
}
