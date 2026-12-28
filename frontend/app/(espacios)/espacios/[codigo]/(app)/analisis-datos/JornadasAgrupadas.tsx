"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { getErrorMessage } from "@/lib/api";
import { paginaDeJornadas } from "@/modules/monitoreo/rango-agrupacion";
import {
  obtenerJornadasAgrupadas,
  type GrupoJornada,
} from "@/modules/monitoreo/analisis-datos.api";
import { inputCls, labelCls } from "./ui";

/** HT-06: resumen por ventanas completas; el rango elige la fecha de inicio. */
export function JornadasAgrupadas({
  desde: inicioRango,
  hasta: finRango,
  equipo,
  gas,
}: {
  desde: string;
  hasta: string;
  equipo: string;
  gas: string;
}) {
  const { codigo } = useParams<{ codigo: string }>();
  const [agrupacion, setAgrupacion] = useState<"dia" | "turno">("dia");
  const [inicioTurno, setInicio] = useState("06:00");
  const [horasTurno, setHoras] = useState(12);
  const [respuesta, setRespuesta] = useState<{
    clave: string;
    filas: GrupoJornada[];
    error?: string;
  } | null>(null);
  const filtro = JSON.stringify([codigo, inicioRango, finRango, equipo, gas]);
  const [seleccion, setSeleccion] = useState({ filtro, indice: 0 });
  const indice = seleccion.filtro === filtro ? seleccion.indice : 0;
  const { desde, hasta, paginas } = paginaDeJornadas(inicioRango, finRango, indice);
  const clave = JSON.stringify([
    codigo,
    desde,
    hasta,
    equipo,
    gas,
    agrupacion,
    inicioTurno,
    horasTurno,
  ]);
  useEffect(() => {
    if (!desde || !hasta) return;
    let vigente = true;
    obtenerJornadasAgrupadas({
      desde,
      hasta,
      equipo,
      gas,
      agrupacion,
      inicioTurno,
      horasTurno,
    })
      .then((filas) => {
        if (vigente) setRespuesta({ clave, filas });
      })
      .catch((e) => {
        if (vigente)
          setRespuesta({
            clave,
            filas: [],
            error: getErrorMessage(e, "No se pudo agrupar las jornadas."),
          });
      });
    return () => {
      vigente = false;
    };
  }, [clave, codigo, desde, hasta, equipo, gas, agrupacion, inicioTurno, horasTurno]);
  const actual = respuesta?.clave === clave ? respuesta : null;
  const fechaHora = (valor: string) => valor.replace("T", " ");
  return (
    <section
      aria-label="Registros por jornada"
      className="rounded-xl border border-[var(--lg-overlay-border)] p-4"
    >
      <h2 className="text-base font-semibold">Registros por jornada</h2>
      <p className="mt-1 text-sm text-[var(--lg-on-surface-variant)]">
        El rango selecciona las fechas de inicio de jornada. Cada lectura
        pertenece a una sola jornada del detector. La hora del filtro no recorta
        la jornada ni su turno nocturno.
      </p>
      <div className="my-3 flex flex-wrap gap-3">
        <label className={labelCls}>
          Agrupar por
          <select
            className={inputCls}
            value={agrupacion}
            onChange={(e) => setAgrupacion(e.target.value as "dia" | "turno")}
          >
            <option value="dia">Día calendario</option>
            <option value="turno">Turno</option>
          </select>
        </label>
        {agrupacion === "turno" && (
          <>
            <label className={labelCls}>
              Hora de inicio de un turno
              <input
                aria-label="Hora de inicio de un turno"
                className={inputCls}
                type="time"
                value={inicioTurno}
                onChange={(e) => setInicio(e.target.value)}
              />
            </label>
            <label className={labelCls}>
              Duración del turno
              <select
                className={inputCls}
                value={horasTurno}
                onChange={(e) => setHoras(Number(e.target.value))}
              >
                <option value={8}>8 horas</option>
                <option value={12}>12 horas</option>
              </select>
            </label>
          </>
        )}
      </div>
      <p className="mb-3 text-xs text-[var(--lg-on-surface-variant)]">
        {agrupacion === "dia"
          ? "Días de 00:00 a 00:00 del día siguiente."
          : `Turnos consecutivos de ${horasTurno} horas desde las ${inicioTurno}. Un turno nocturno conserva la fecha en que comenzó.`}{" "}
        Se usa la hora local del archivo; el instante de fin pertenece a la
        siguiente jornada. Las lecturas de prueba de respuesta se excluyen.
      </p>
      <p className="mb-3 text-xs text-[var(--lg-on-surface-variant)]">
        Este resumen agrupa las lecturas reales. Los indicadores de exposición y
        el registro de seguridad que aparecen debajo mantienen su cálculo
        diario.
      </p>
      {paginas > 1 && (
        <nav aria-label="Periodos de jornadas" className="mb-3 flex flex-wrap items-center gap-3 text-sm">
          <button type="button" className="rounded-lg border px-3 py-2 disabled:opacity-50"
            disabled={indice >= paginas - 1}
            onClick={() => setSeleccion({ filtro, indice: indice + 1 })}>
            Fechas anteriores
          </button>
          <span aria-live="polite">
            {desde} al {hasta} · Periodo {paginas - indice} de {paginas} · Hasta 93 días por periodo
          </span>
          <button type="button" className="rounded-lg border px-3 py-2 disabled:opacity-50"
            disabled={indice === 0}
            onClick={() => setSeleccion({ filtro, indice: indice - 1 })}>
            Fechas posteriores
          </button>
        </nav>
      )}
      {!desde || !hasta ? (
        <p>Selecciona el rango de fechas.</p>
      ) : !actual ? (
        <p role="status">Agrupando registros…</p>
      ) : actual.error ? (
        <p role="alert">{actual.error}</p>
      ) : !actual.filas.length ? (
        <p>No hay registros para estas jornadas.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">
              Lecturas agrupadas por {agrupacion === "dia" ? "día" : "turno"},
              detector y gases
            </caption>
            <thead>
              <tr>
                {[
                  "Detector",
                  "Inicio de jornada",
                  "Fin (exclusivo)",
                  "Primera lectura",
                  "Última lectura",
                  "Lecturas",
                  "Gases",
                ].map((t) => (
                  <th scope="col" className="p-2" key={t}>
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {actual.filas.map((f) => (
                <tr key={`${f.equipo}|${f.inicio}`}>
                  <td className="p-2">{f.equipo}</td>
                  <td className="p-2 whitespace-nowrap">
                    {fechaHora(f.inicio)}
                  </td>
                  <td className="p-2 whitespace-nowrap">{fechaHora(f.fin)}</td>
                  <td className="p-2 whitespace-nowrap">
                    {fechaHora(f.primeraLectura)}
                  </td>
                  <td className="p-2 whitespace-nowrap">
                    {fechaHora(f.ultimaLectura)}
                  </td>
                  <td className="p-2">{f.lecturas}</td>
                  <td className="p-2">{f.gases.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
