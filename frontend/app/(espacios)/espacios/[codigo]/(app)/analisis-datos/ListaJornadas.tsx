"use client";

import { useEffect, useState } from "react";
import { IconSparkles } from "@tabler/icons-react";
import { getErrorMessage } from "@/lib/api";
import {
  obtenerJornadas,
  type EstadoJornada,
  type JornadasVeredicto,
  type VeredictoJornada,
} from "@/modules/monitoreo/analisis-datos.api";
import { PlantillaError, PlantillaEsqueleto, PlantillaVacio } from "@/components/fichas-plantilla/PlantillaPanelUi";
import { fmtDia, fmtValor, gasLabel } from "./formato";
import { nombreSigla } from "./siglas";
import { Chip, Tarjeta, btnSecundario, inputCls, labelCls } from "./ui";
import { fraseVeredicto, textoValorLimite } from "./veredicto-jornada";

const FILTROS_VACIOS = { desde: "", hasta: "", equipo: "", trabajador: "" };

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
    explicacion:
      `Algún gas llegó al nivel de evacuación o superó su ${nombreSigla("TWA", { enFrase: true })} ajustado a la jornada.`,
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

/** El veredicto de la jornada elegida: estado, gas crítico, valor frente al límite y la frase. */
export function TarjetaVeredicto({ jornada: j }: { jornada: VeredictoJornada }) {
  const e = ESTADO_JORNADA[j.estado];
  const g = j.gasCritico;
  const borde = {
    rojo: "border-red-400 bg-red-50 dark:border-red-700 dark:bg-red-950/60",
    ambar:
      "border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/60",
    gris: "border-[var(--lg-overlay-border)] bg-[var(--lg-overlay-soft)]",
    verde:
      "border-emerald-300 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-950/60",
  }[e.tono];
  return (
    <section
      aria-label="Veredicto de la jornada"
      aria-live="polite"
      className={`mb-4 rounded-xl border p-4 ${borde}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-lg font-semibold">{e.etiqueta}</span>
        <span className="text-[13px] text-[var(--lg-on-surface-variant)]">
          {j.equipo} · {fmtDia(j.fecha)} ·{" "}
          {j.trabajador ?? "Trabajador sin registrar"}
          {j.trabajadorOrigen === "export" && " (según el export)"}
        </span>
      </div>
      {g && (
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <dt className={labelCls}>Gas crítico</dt>
            <dd className="mt-0.5 text-[15px] font-semibold">
              {gasLabel(g.gas)}
            </dd>
          </div>
          <div>
            <dt className={labelCls}>Valor frente al límite</dt>
            <dd className="mt-0.5 text-[15px] font-semibold tabular-nums">
              {textoValorLimite(g)}
              {g.porcentaje !== null && (
                <span className="ml-2 text-[12px] font-normal text-[var(--lg-on-surface-variant)]">
                  {fmtValor(g.porcentaje, 0)} % del límite ·{" "}
                  {g.tipoLimite === "twa"
                    ? nombreSigla("TWA", { enFrase: true })
                    : `a las ${g.hora.slice(11, 16)}`}
                </span>
              )}
            </dd>
          </div>
        </dl>
      )}
      <p className="mt-3 flex items-start gap-2 text-[13px] leading-relaxed">
        <IconSparkles size={16} className="mt-0.5 shrink-0 opacity-70" />
        <span>
          <b className="font-semibold">Asistente:</b> {fraseVeredicto(j)}
        </span>
      </p>
    </section>
  );
}

/** Jornada elegida: la que el detalle de abajo está mostrando. */
export interface JornadaElegida {
  equipo: string;
  fecha: string;
}

/**
 * Lista de jornadas (equipo + día) con su estado de conformidad, para que
 * quien entra vea primero cómo salió cada una sin leer gráficos. Elegir una
 * muestra su veredicto y abre su detalle (`onAbrir`).
 * `revision` cambia cuando se importa o se borra algo: entonces se relee.
 */
export function ListaJornadas({
  revision,
  elegida,
  onAbrir,
}: {
  revision: string;
  elegida: JornadaElegida | null;
  onAbrir: (jornada: VeredictoJornada) => void;
}) {
  const [datos, setDatos] = useState<JornadasVeredicto | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Vacíos = lo que decida el backend: el último mes con lecturas y todo.
  const [filtros, setFiltros] = useState(FILTROS_VACIOS);
  const hayFiltros = Object.values(filtros).some((v) => v !== "");
  const cambiar = (clave: keyof typeof FILTROS_VACIOS, valor: string) =>
    setFiltros((f) => ({ ...f, [clave]: valor }));

  useEffect(() => {
    let vigente = true;
    obtenerJornadas(filtros)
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
  }, [revision, filtros]);

  const cuenta = (estado: EstadoJornada) =>
    datos?.jornadas.filter((j) => j.estado === estado).length ?? 0;
  const esElegida = (j: VeredictoJornada) =>
    !!elegida && j.equipo === elegida.equipo && j.fecha === elegida.fecha;
  const actual = datos?.jornadas.find(esElegida) ?? null;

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
      {datos && (
        <form
          aria-label="Filtrar jornadas"
          onSubmit={(e) => e.preventDefault()}
          className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] lg:items-end"
        >
          <label className={labelCls}>
            Desde
            <input
              type="date"
              value={filtros.desde || datos.desde || ""}
              max={filtros.hasta || datos.hasta || undefined}
              onChange={(e) => cambiar("desde", e.target.value)}
              className={inputCls}
            />
          </label>
          <label className={labelCls}>
            Hasta
            <input
              type="date"
              value={filtros.hasta || datos.hasta || ""}
              min={filtros.desde || datos.desde || undefined}
              onChange={(e) => cambiar("hasta", e.target.value)}
              className={inputCls}
            />
          </label>
          <label className={labelCls}>
            Equipo
            <select
              value={filtros.equipo}
              onChange={(e) => cambiar("equipo", e.target.value)}
              className={inputCls}
            >
              <option value="">Todos</option>
              {datos.equipos.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </select>
          </label>
          <label className={labelCls}>
            Trabajador
            <select
              value={filtros.trabajador}
              onChange={(e) => cambiar("trabajador", e.target.value)}
              className={inputCls}
            >
              <option value="">Todos</option>
              {datos.trabajadores.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => setFiltros(FILTROS_VACIOS)}
            disabled={!hayFiltros}
            className={btnSecundario}
          >
            Quitar filtros
          </button>
          <p className="text-[11px] text-[var(--lg-on-surface-variant)] sm:col-span-2 lg:col-span-5">
            Hasta 31 días. Sin fechas se muestra el último mes con lecturas. El
            trabajador es el monitorista del registro de la jornada o, si no
            se registró, el usuario del detector en el export.
          </p>
        </form>
      )}
      {error && <PlantillaError>{error}</PlantillaError>}
      {!datos && !error && <PlantillaEsqueleto filas={3} alto="h-10" />}
      {datos && datos.jornadas.length === 0 && (
        <PlantillaVacio>
          {filtros.equipo || filtros.trabajador
            ? "Ninguna jornada coincide con los filtros elegidos."
            : "No hay jornadas con lecturas en este periodo."}
        </PlantillaVacio>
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
          {actual ? (
            <TarjetaVeredicto jornada={actual} />
          ) : (
            <p className="mb-3 text-[12px] text-[var(--lg-on-surface-variant)]">
              Elige una jornada para ver su veredicto y abrir su detalle.
            </p>
          )}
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
                    onClick={() => onAbrir(j)}
                    className={`cursor-pointer border-t border-[var(--lg-overlay-border)] transition-colors ${
                      esElegida(j)
                        ? "bg-[var(--lg-overlay-medium)]"
                        : "hover:bg-[var(--lg-overlay-soft)]"
                    }`}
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
                      {/* El botón da el foco y el Enter; el clic en la fila es atajo. */}
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onAbrir(j);
                        }}
                        aria-label={`Abrir la jornada de ${j.equipo} del ${fmtDia(j.fecha)}`}
                        aria-current={esElegida(j) ? "true" : undefined}
                        className="underline underline-offset-4 focus-visible:outline focus-visible:outline-2"
                      >
                        {j.equipo}
                      </button>
                    </th>
                    <td className="px-3 py-2">
                      {j.trabajador ?? (
                        <span className="text-[var(--lg-on-surface-variant)]">
                          Sin registrar
                        </span>
                      )}
                      {/* Del export es a quien estaba asignado el equipo, no
                          necesariamente quien lo llevó ese día. */}
                      {j.trabajadorOrigen === "export" && (
                        <span
                          className="block text-[11px] text-[var(--lg-on-surface-variant)]"
                          title="Sin registro de la jornada: es el usuario asignado al detector en el export, no necesariamente quien lo llevó."
                        >
                          según el export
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
