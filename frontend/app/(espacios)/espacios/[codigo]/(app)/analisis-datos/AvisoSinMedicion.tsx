"use client";

import type { Serie } from "@/modules/monitoreo/analisis-datos.api";
import { horaBloque } from "./AlarmasPorRango";
import { fmtDia, fmtMinutos, gasLabel } from "./formato";
import { Aviso } from "./ui";

const MAX_TRAMOS = 8;

/**
 * Bajo la tabla "Detalle hora a hora": los tramos del rango elegido en que el
 * detector no grabó nada. La tabla los pinta como "Sin medición · no se sabe
 * si hubo alarmas"; aquí va el porqué, con sus horas exactas y si el equipo
 * estaba apagado o encendido sin grabar, para que nadie lea un tramo sin
 * lecturas como aire seguro.
 *
 * Los tramos son los de `serie.huecos`, los mismos que la franja gris del
 * gráfico (`AvisoHuecos`). Antes de la primera lectura y después de la última
 * no hay hueco: el detector aún no había empezado o ya había terminado.
 */
export function AvisoSinMedicion({
  serie,
  desde,
  hasta,
}: {
  serie: Serie;
  desde: string;
  hasta: string;
}) {
  const huecos = serie.huecos.filter((h) => h.inicio < hasta && h.fin > desde);
  // Primera y última lectura reales del gas (`HH:MM` de la hora que las
  // contiene), no el corte de la malla.
  const medidas = serie.horas.filter((h) => h.lecturas > 0);
  const primeraH = medidas[0];
  const ultimaH = medidas[medidas.length - 1];
  const primera =
    primeraH?.primeraLectura &&
    `${primeraH.hora.slice(0, 10)}T${primeraH.primeraLectura}:00`;
  const ultima =
    ultimaH?.ultimaLectura &&
    `${ultimaH.hora.slice(0, 10)}T${ultimaH.ultimaLectura}:00`;
  const antes = !!primera && desde < primera;
  const despues = !!ultima && hasta > ultima;
  if (huecos.length === 0 && !antes && !despues) return null;

  const variosDias =
    new Set(huecos.flatMap((h) => [h.inicio.slice(0, 10), h.fin.slice(0, 10)]))
      .size > 1;
  const encendido = huecos.some((h) => !h.apagado);
  const gas = gasLabel(serie.gas);

  return (
    <div className="mt-3">
      <Aviso tono="amber">
        <b>
          {huecos.length === 0
            ? "Hay bloques sin medición en el rango."
            : huecos.length === 1
              ? "El detector dejó de medir en un tramo del rango:"
              : `El detector dejó de medir en ${huecos.length} tramos del rango:`}
        </b>{" "}
        {huecos.slice(0, MAX_TRAMOS).map((h, i) => (
          <span key={h.inicio}>
            {i > 0 && "; "}
            <span className="tabular-nums">
              {variosDias && `${fmtDia(h.inicio)} · `}
              {horaBloque(h.inicio)} → {horaBloque(h.fin)} ·{" "}
              {fmtMinutos(Math.round(h.minutos))}
            </span>
            , {h.apagado ? "detector apagado" : "encendido sin grabar"}
          </span>
        ))}
        {huecos.length > MAX_TRAMOS &&
          ` … y ${huecos.length - MAX_TRAMOS} más`}
        {huecos.length > 0 && ". "}
        En esos tramos no hay lecturas de {gas}, así que no se puede saber si
        hubo alarmas: «Sin medición» no quiere decir que el aire estuviera
        dentro de los límites.
        {(antes || despues) && (
          <>
            {" "}
            {antes &&
              primera &&
              `El detector empezó a medir a las ${horaBloque(primera)}`}
            {antes && despues && " y "}
            {!antes && despues && "El detector "}
            {despues && ultima && `dejó de medir a las ${horaBloque(ultima)}`};
            lo que el rango tenga fuera de eso tampoco se midió.
          </>
        )}
        {encendido &&
          " Con el detector encendido sin grabar, conviene preguntarle al trabajador qué hacía en ese horario y anotarlo en la justificación de la hora."}
      </Aviso>
    </div>
  );
}
