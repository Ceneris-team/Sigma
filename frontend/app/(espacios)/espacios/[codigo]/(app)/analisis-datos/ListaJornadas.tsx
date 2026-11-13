"use client";

import { useEffect, useState } from "react";
import { getErrorMessage } from "@/lib/api";
import {
  obtenerJornadas,
  type EstadoJornada,
  type JornadasVeredicto,
} from "@/modules/monitoreo/analisis-datos.api";
import { CvError, CvEsqueleto, CvVacio } from "@/components/cerro-verde/CvPanelUi";
import { fmtDia, gasLabel } from "./formato";
import { Chip, Tarjeta } from "./ui";

/**
 * HU-08: cómo salió cada jornada, de peor a mejor gravedad. El orden de las
 * claves es el de la leyenda: primero lo que obliga a actuar.
 */
export const ESTADO_JORNADA: Record<
  EstadoJornada,
  {
    etiqueta: string;
    tono: "rojo" | "ambar" | "gris" | "verde";
    explicacion: string;
  }
> = {
  no_conforme: {
    etiqueta: "No conforme",
    tono: "rojo",
    explicacion: "Algún gas llegó al nivel de evacuación.",
  },
  con_alarmas: {
    etiqueta: "Con alarmas",
    tono: "ambar",
    explicacion:
      "Hubo alarmas en el punto de ajuste, ninguna de evacuación.",
  },
  incompleta: {
    etiqueta: "Incompleta",
    tono: "gris",
    explicacion:
      "Sin alarmas, pero algún gas no tiene medición suficiente para decidir.",
  },
  conforme: {
    etiqueta: "Conforme",
    tono: "verde",
    explicacion: "Sin alarmas y con todos los gases medidos.",
  },
};

export function ChipEstadoJornada({ estado }: { estado: EstadoJornada }) {
  const e = ESTADO_JORNADA[estado];
  return (
    <Chip tono={e.tono} title={e.explicacion}>
      {e.etiqueta}
    </Chip>
  );
}

/**
 * Lista de jornadas (equipo + día) con su estado de conformidad, para que
 * quien entra vea primero cómo salió cada una sin leer gráficos.
 * `revision` cambia cuando se importa o se borra algo: entonces se relee.
 */
export function ListaJornadas({ revision }: { revision: string }) {
  const [datos, setDatos] = useState<JornadasVeredicto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    obtenerJornadas()
      .then((r) => {
        if (!vigente) return;
        setDatos(r);
        setError(null);
      })
      .catch((e) => {
        if (vigente)
          setError(
            getErrorMessage(e, "No se pudo cargar el veredicto de las jornadas."),
          );
      });
    return () => {
      vigente = false;
    };
  }, [revision]);

  const cuenta = (estado: EstadoJornada) =>
    datos?.jornadas.filter((j) => j.estado === estado).length ?? 0;

  return (
    <Tarjeta
      id="veredicto-jornadas"
      titulo="Veredicto por jornada"
      extra={
        datos?.desde && datos.hasta ? (
          <span className="text-[12px] text-[var(--lg-on-surface-variant)]">
            {fmtDia(datos.desde)} – {fmtDia(datos.hasta)}
          </span>
        ) : undefined
      }
    >
      {error && <CvError>{error}</CvError>}
      {!datos && !error && <CvEsqueleto filas={3} alto="h-10" />}
      {datos && datos.jornadas.length === 0 && (
        <CvVacio>No hay jornadas con lecturas en este periodo.</CvVacio>
      )}
      {datos && datos.jornadas.length > 0 && (
        <>
          <ul
            aria-label="Jornadas por estado"
            className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-[var(--lg-on-surface-variant)]"
          >
            {(Object.keys(ESTADO_JORNADA) as EstadoJornada[]).map((estado) => (
              <li key={estado} className="flex items-center gap-1.5">
                <ChipEstadoJornada estado={estado} />
                <span className="tabular-nums">{cuenta(estado)}</span>
              </li>
            ))}
          </ul>
          <div className="max-h-[420px] overflow-auto rounded-xl border border-[var(--lg-overlay-border)]">
            <table className="w-full text-left text-[13px]">
              <caption className="sr-only">
                Jornadas con su estado de conformidad
              </caption>
              <thead className="sticky top-0 bg-[var(--lg-surface-container-high)]">
                <tr>
                  {["Fecha", "Equipo", "Trabajador", "Gases", "Estado"].map(
                    (c) => (
                      <th
                        key={c}
                        scope="col"
                        className="whitespace-nowrap px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-[var(--lg-on-surface-variant)]"
                      >
                        {c}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {datos.jornadas.map((j) => (
                  <tr
                    key={`${j.equipo}|${j.fecha}`}
                    className="border-t border-[var(--lg-overlay-border)]"
                  >
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                      {fmtDia(j.fecha)}
                      <span className="block text-[11px] text-[var(--lg-on-surface-variant)]">
                        {j.primeraLectura} – {j.ultimaLectura}
                      </span>
                    </td>
                    <th
                      scope="row"
                      className="whitespace-nowrap px-3 py-2 font-medium"
                    >
                      {j.equipo}
                    </th>
                    <td className="px-3 py-2">
                      {j.trabajador ?? (
                        <span className="text-[var(--lg-on-surface-variant)]">
                          Sin registrar
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-[12px] text-[var(--lg-on-surface-variant)]">
                      {j.gases.map(gasLabel).join(", ")}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <ChipEstadoJornada estado={j.estado} />
                      {j.alarmas > 0 && (
                        <span className="ml-2 text-[11px] text-[var(--lg-on-surface-variant)]">
                          {j.alarmas === 1 ? "1 alarma" : `${j.alarmas} alarmas`}
                        </span>
                      )}
                      {j.estado === "incompleta" && (
                        <span className="ml-2 text-[11px] text-[var(--lg-on-surface-variant)]">
                          {j.gasesIncompletos.map(gasLabel).join(", ")}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Tarjeta>
  );
}
