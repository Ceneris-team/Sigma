"use client";

import { useEffect, useState } from "react";
import { IconChartDots3 } from "@tabler/icons-react";
import { EChart, type EChartOption } from "@/components/cerro-verde/EChart";
import { getErrorMessage } from "@/lib/api";
import {
  obtenerEstadistica,
  type Anomalias,
  type CalidadSensor,
  type CeldaCalor,
  type Comparacion,
  type EstadisticaEquipo,
  type EstadisticaGas,
  type NoDisponible,
  type Tendencia,
} from "@/modules/monitoreo/analisis-datos.api";
import { COLORES, type Tema } from "./grafico";
import { fmtHora, fmtValor, gasLabel } from "./formato";
import { Aviso, Chip, Colapsable, Tarjeta, TituloSeccion, btnEnlace } from "./ui";

/**
 * Lo que calcula el motor estadístico del backend para el equipo y el rango:
 * perfil por hora del día, anomalías contra la propia serie, calidad del
 * sensor, correlación entre gases y puntos calientes del recorrido GPS. Los
 * comparativos (tendencia, equipos, turnos, zonas) dicen por qué no están
 * disponibles mientras falten datos. Es estadística descriptiva: no predice.
 */

/** Rampa secuencial azul de la paleta validada, de casi cero a lo peor. */
const RAMPA = [
  "#cde2fb",
  "#9ec5f4",
  "#6da7ec",
  "#3987e5",
  "#256abf",
  "#184f95",
  "#0d366b",
];
const SUPERFICIE: Record<Tema, string> = { light: "#ffffff", dark: "#192121" };

interface Estado {
  clave: string;
  datos: EstadisticaEquipo | null;
  error: string | null;
}

export function PanelEstadistico({
  equipo,
  gas,
  desde,
  hasta,
  tema,
}: {
  equipo: string;
  /** Gas abierto en la pantalla: el panel muestra el suyo. */
  gas: string;
  desde?: string;
  hasta?: string;
  tema: Tema;
}) {
  const clave = `${equipo}|${desde ?? ""}|${hasta ?? ""}`;
  const [estado, setEstado] = useState<Estado | null>(null);
  const [metodo, setMetodo] = useState<"zRobusto" | "iqr">("zRobusto");

  // Una consulta por equipo y rango; cambiar de gas solo cambia lo que se ve.
  useEffect(() => {
    let vigente = true;
    obtenerEstadistica({ equipo, desde, hasta })
      .then((datos) => vigente && setEstado({ clave, datos, error: null }))
      .catch(
        (e) =>
          vigente &&
          setEstado({
            clave,
            datos: null,
            error: getErrorMessage(e, "No se pudo calcular la estadística."),
          }),
      );
    return () => {
      vigente = false;
    };
  }, [clave, equipo, desde, hasta]);

  const listo = estado?.clave === clave ? estado : null;
  const est = listo?.datos ?? null;
  const g = est?.gases.find((x) => x.gas === gas) ?? null;

  return (
    <Tarjeta
      id="analisis-estadistico"
      titulo={
        <span className="inline-flex items-center gap-1.5">
          <IconChartDots3 size={14} />
          Análisis estadístico
        </span>
      }
      extra={
        <Chip
          tono="gris"
          title="Calculado por la plataforma sobre las medias por minuto, sin calibraciones."
        >
          Estadística descriptiva · no predictiva
        </Chip>
      }
    >
      {!listo && (
        <p className="text-[13px] text-[var(--lg-on-surface-variant)]">
          Calculando…
        </p>
      )}
      {listo?.error && <Aviso tono="red">{listo.error}</Aviso>}
      {est && !g && (
        <p className="text-[13px] text-[var(--lg-on-surface-variant)]">
          Sin lecturas de {gasLabel(gas)} en el rango elegido.
        </p>
      )}
      {est && g && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            {est.advertencias.map((a) => (
              <Aviso key={a} tono="info">
                {a}
              </Aviso>
            ))}
          </div>

          <ResumenGas g={g} minutos={est.minutos} />

          <Colapsable titulo="Perfil por hora del día" abiertoInicial>
            <TablaPerfil g={g} />
          </Colapsable>

          <div className="grid gap-5 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TituloSeccion>Anomalías de la propia serie</TituloSeccion>
                <div className="flex gap-1">
                  {(["zRobusto", "iqr"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`${btnEnlace} ${metodo === m ? "bg-[var(--lg-overlay-medium)] text-[var(--lg-on-surface)]" : ""}`}
                      aria-pressed={metodo === m}
                      onClick={() => setMetodo(m)}
                    >
                      {m === "zRobusto" ? "z robusto" : "IQR"}
                    </button>
                  ))}
                </div>
              </div>
              <ListaAnomalias a={g.anomalias[metodo]} unidad={g.unidad} />
            </div>
            <div className="flex flex-col gap-2">
              <TituloSeccion>Calidad del sensor</TituloSeccion>
              <ListaCalidad c={g.calidad} unidad={g.unidad} />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <TituloSeccion>Puntos calientes del recorrido</TituloSeccion>
            <MapaPuntos g={g} tema={tema} />
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              <TituloSeccion>Correlación entre gases</TituloSeccion>
              <TablaCorrelacion est={est} />
            </div>
            <div className="flex flex-col gap-2">
              <TituloSeccion>Comparativos</TituloSeccion>
              <ListaComparativos g={g} />
            </div>
          </div>
        </div>
      )}
    </Tarjeta>
  );
}

function ResumenGas({ g, minutos }: { g: EstadisticaGas; minutos: number }) {
  const r = g.resumen;
  if (!r) return null;
  const u = g.unidad;
  const celdas: Array<[string, string]> = [
    ["Minutos con lectura", `${r.n} de ${minutos}`],
    ["Media", `${fmtValor(r.media)} ${u}`],
    ["Mediana", `${fmtValor(r.mediana)} ${u}`],
    ["Desviación", `${fmtValor(r.desviacion)} ${u}`],
    ["Percentil 95", `${fmtValor(r.p95)} ${u}`],
    ["Rango", `${fmtValor(r.minimo)} a ${fmtValor(r.maximo)} ${u}`],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-6">
      {celdas.map(([k, v]) => (
        <div key={k} className="flex flex-col">
          <dt className="text-[11px] text-[var(--lg-on-surface-variant)]">
            {k}
          </dt>
          <dd className="text-[14px] font-semibold tabular-nums text-[var(--lg-on-surface)]">
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const th =
  "px-2 py-1.5 text-right text-[11px] font-medium text-[var(--lg-on-surface-variant)]";
const td = "px-2 py-1.5 text-right tabular-nums";

function TablaPerfil({ g }: { g: EstadisticaGas }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-[13px] text-[var(--lg-on-surface)]">
        <thead>
          <tr className="border-b border-[var(--lg-overlay-border)]">
            <th className={`${th} text-left`}>Hora</th>
            <th className={th}>Minutos</th>
            <th className={th}>Media</th>
            <th className={th}>Mediana</th>
            <th className={th}>Desv.</th>
            <th className={th}>P95</th>
            <th className={th} title="Máximo de las lecturas crudas de la hora">
              Máx. crudo
            </th>
          </tr>
        </thead>
        <tbody>
          {g.perfilHorario.map((h) => (
            <tr
              key={h.hora}
              className="border-b border-[var(--lg-overlay-border)] last:border-0"
            >
              <td className={`${td} text-left`}>
                {String(h.hora).padStart(2, "0")}:00
              </td>
              <td className={td}>{h.n}</td>
              <td className={td}>{fmtValor(h.media)}</td>
              <td className={td}>{fmtValor(h.mediana)}</td>
              <td className={td}>{fmtValor(h.desviacion)}</td>
              <td className={td}>{fmtValor(h.p95)}</td>
              <td className={td}>{fmtValor(h.maximoAbsoluto)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-[var(--lg-on-surface-variant)]">
        En {g.unidad}, sobre la media de cada minuto: las ráfagas del detector
        no pesan más que el resto del turno.
      </p>
    </div>
  );
}

function ListaAnomalias({ a, unidad }: { a: Anomalias; unidad: string }) {
  if (a.total === 0)
    return (
      <p className="text-[13px] text-[var(--lg-on-surface-variant)]">
        {a.descripcion
          ? `Ningún minuto se sale de lo habitual (${a.descripcion}).`
          : "Sin anomalías."}
      </p>
    );
  return (
    <div className="flex flex-col gap-2 text-[13px] text-[var(--lg-on-surface)]">
      <p>
        {a.total} minuto{a.total === 1 ? "" : "s"} en {a.episodios.length}{" "}
        episodio{a.episodios.length === 1 ? "" : "s"}, frente a una mediana de{" "}
        {fmtValor(a.centro)} {unidad}.
      </p>
      <ul className="flex flex-col gap-1">
        {a.episodios.slice(0, 8).map((e) => (
          <li key={e.inicio} className="flex flex-wrap gap-x-2">
            <span className="tabular-nums">
              {fmtHora(e.inicio)}
              {e.minutos > 1 ? ` – ${e.fin.slice(11)}` : ""}
            </span>
            <span className="text-[var(--lg-on-surface-variant)]">
              {e.minutos} min · {e.sentido === "alto" ? "extremo" : "mínimo"}{" "}
              {fmtValor(e.extremo)} {unidad}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-[var(--lg-on-surface-variant)]">
        {a.descripcion}. Una anomalía estadística no es una excedencia: es lo
        inusual dentro de esta serie.
      </p>
    </div>
  );
}

function ListaCalidad({ c, unidad }: { c: CalidadSensor; unidad: string }) {
  const lineas: string[] = [];
  if (c.alertas.includes("lecturas_negativas") && c.minimoNegativo)
    lineas.push(
      `${c.minutosNegativos} min (${fmtValor(c.porcentajeNegativos, 1)} %) con lectura negativa; la peor ${fmtValor(c.minimoNegativo.valor)} ${unidad} el ${fmtHora(c.minimoNegativo.t)}. Es el cero del sensor corrido, no gas.`,
    );
  if (c.alertas.includes("linea_base_corrida"))
    lineas.push(
      `Línea base en ${fmtValor(c.lineaBase)} ${unidad} frente a ${fmtValor(c.nominal)} ${unidad} de aire limpio.`,
    );
  if (c.alertas.includes("deriva"))
    lineas.push(
      `La línea base se mueve ${fmtValor(c.derivaPorHora, 3)} ${unidad} por hora.`,
    );
  if (c.alertas.includes("valor_congelado") && c.rachaConstante)
    lineas.push(
      `Valor fijo en ${fmtValor(c.rachaConstante.valor)} ${unidad} durante ${c.rachaConstante.minutos} min desde ${fmtHora(c.rachaConstante.desde)}.`,
    );
  return (
    <div className="flex flex-col gap-1.5 text-[13px]">
      {lineas.length === 0 ? (
        <p className="text-[var(--lg-on-surface-variant)]">
          Sin señales de problema en el sensor con los datos del rango.
        </p>
      ) : (
        lineas.map((l) => (
          <Aviso key={l} tono="amber">
            {l}
          </Aviso>
        ))
      )}
      <p className="text-[11px] text-[var(--lg-on-surface-variant)]">
        Resolución {fmtValor(c.resolucion)} {unidad} · mayor corte sin lectura{" "}
        {c.mayorHuecoMin} min.
      </p>
    </div>
  );
}

function TablaCorrelacion({ est }: { est: EstadisticaEquipo }) {
  if (est.correlacion.pares.length === 0)
    return (
      <p className="text-[13px] text-[var(--lg-on-surface-variant)]">
        Hace falta más de un gas para correlacionar.
      </p>
    );
  return (
    <ul className="flex flex-col gap-1.5 text-[13px] text-[var(--lg-on-surface)]">
      {est.correlacion.pares.map((p) => (
        <li key={`${p.a}-${p.b}`} className="flex flex-wrap items-center gap-2">
          <span className="min-w-[110px]">
            {gasLabel(p.a)} – {gasLabel(p.b)}
          </span>
          <span className="tabular-nums">
            {p.r === null ? "sin variación" : `r = ${fmtValor(p.r)}`}
          </span>
          <span className="text-[var(--lg-on-surface-variant)]">
            n = {p.n} min
          </span>
          {!p.suficiente && (
            <Chip
              tono="gris"
              title="Con menos de 30 minutos comunes la cifra no sostiene conclusiones."
            >
              pocos datos
            </Chip>
          )}
        </li>
      ))}
      <li className="text-[11px] text-[var(--lg-on-surface-variant)]">
        Pearson sobre los minutos en que ambos gases tienen lectura. Una
        correlación no prueba causa.
      </li>
    </ul>
  );
}

function textoComparativo(c: Tendencia | Comparacion | NoDisponible): string {
  if (!c.disponible) return c.motivo;
  if (c.prueba === "Mann-Kendall")
    return `${c.sentido === "sin tendencia" ? "Sin tendencia" : c.sentido === "sube" ? "Sube" : "Baja"} (Mann-Kendall, p = ${fmtValor(c.p, 3)}, ${c.jornadas} jornadas; ${fmtValor(c.pendientePorDia, 3)} por día).`;
  return `${c.significativo ? "Difieren" : "Sin diferencia significativa"} (Kruskal-Wallis, H = ${fmtValor(c.h)}, p = ${fmtValor(c.p, 3)}). Medianas: ${c.grupos.map((x) => `${x.grupo} ${fmtValor(x.mediana)}`).join(", ")}.`;
}

function ListaComparativos({ g }: { g: EstadisticaGas }) {
  const lb = g.lineaBaseZona;
  const filas: Array<[string, string, boolean]> = [
    ["Tendencia entre jornadas", textoComparativo(g.tendencia), g.tendencia.disponible],
    ["Entre equipos", textoComparativo(g.entreEquipos), g.entreEquipos.disponible],
    ["Entre turnos", textoComparativo(g.entreTurnos), g.entreTurnos.disponible],
    ["Entre zonas", textoComparativo(g.entreZonas), g.entreZonas.disponible],
    [
      "Línea base por zona",
      Array.isArray(lb)
        ? lb
            .map((z) => `${z.zona}: mediana ${fmtValor(z.mediana)}, p95 ${fmtValor(z.p95)} ${g.unidad}`)
            .join(" · ")
        : lb.motivo,
      Array.isArray(lb),
    ],
  ];
  return (
    <dl className="flex flex-col gap-2 text-[13px]">
      {filas.map(([k, v, ok]) => (
        <div key={k}>
          <dt className="font-medium text-[var(--lg-on-surface)]">{k}</dt>
          <dd
            className={
              ok
                ? "text-[var(--lg-on-surface)]"
                : "text-[var(--lg-on-surface-variant)]"
            }
          >
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Color de la rampa para el peor valor de una celda; en O₂ lo peor es lo más bajo. */
function colorDe(v: number, min: number, max: number, invertir: boolean, tema: Tema) {
  const f = max > min ? (v - min) / (max - min) : 1;
  const intensidad = invertir ? 1 - f : f;
  const i = Math.round(intensidad * (RAMPA.length - 1));
  // En oscuro lo cercano a cero se funde con el fondo: la rampa va al revés.
  return tema === "dark" ? RAMPA[RAMPA.length - 1 - i] : RAMPA[i];
}

function MapaPuntos({ g, tema }: { g: EstadisticaGas; tema: Tema }) {
  const m = g.puntosCalientes;
  if (m.celdas.length === 0)
    return (
      <p className="text-[13px] text-[var(--lg-on-surface-variant)]">
        Ninguna lectura del rango trae GPS.
      </p>
    );
  const c = COLORES[tema];
  const invertir = g.gas.toUpperCase() === "O2";
  const valores = m.celdas.map((x) => x.maximo);
  const min = Math.min(...valores);
  const max = Math.max(...valores);
  const extension = Math.max(
    m.celdaM,
    ...m.celdas.map((x) => Math.max(Math.abs(x.esteM), Math.abs(x.norteM))),
  );
  const lim = Math.ceil((extension + m.celdaM) / 50) * 50;
  const eje = (nombre: string) => ({
    type: "value" as const,
    name: nombre,
    nameLocation: "middle" as const,
    nameGap: 28,
    min: -lim,
    max: lim,
    nameTextStyle: { color: c.eje, fontSize: 11 },
    axisLabel: { color: c.eje, fontSize: 11 },
    axisLine: { lineStyle: { color: c.grid } },
    splitLine: { lineStyle: { color: c.grid } },
  });
  const opcion: EChartOption = {
    animation: false,
    grid: { left: 56, right: 16, top: 12, bottom: 44 },
    xAxis: eje("Este (m)"),
    yAxis: eje("Norte (m)"),
    tooltip: {
      trigger: "item",
      backgroundColor: c.fondoTooltip,
      borderColor: c.grid,
      textStyle: { color: c.ink, fontSize: 12 },
      formatter: (p: unknown) => {
        const x = (p as { data: { celda: CeldaCalor } }).data.celda;
        return [
          `<b>${invertir ? "Mínimo" : "Máximo"} ${fmtValor(x.maximo)} ${g.unidad}</b>`,
          `Media ${fmtValor(x.media)} ${g.unidad} · ${x.minutos} min`,
          `${fmtHora(x.desde)} – ${x.hasta.slice(11)}`,
          `${x.esteM} m este · ${x.norteM} m norte`,
        ].join("<br/>");
      },
    },
    series: [
      {
        type: "scatter",
        symbolSize: (_v: unknown, p: { data?: unknown }) =>
          Math.min(22, 10 + 2 * Math.sqrt((p.data as { celda: CeldaCalor }).celda.minutos)),
        data: m.celdas.map((x) => ({
          value: [x.esteM, x.norteM],
          celda: x,
          itemStyle: {
            color: colorDe(x.maximo, min, max, invertir, tema),
            borderColor: SUPERFICIE[tema],
            borderWidth: 2,
          },
        })),
      },
    ],
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div>
        <EChart option={opcion} alto={320} />
        <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--lg-on-surface-variant)]">
          <span>{fmtValor(invertir ? max : min)}</span>
          <span
            aria-hidden
            className="h-2 w-28 rounded-full"
            style={{
              background: `linear-gradient(to right, ${(tema === "dark" ? [...RAMPA].reverse() : RAMPA).join(",")})`,
            }}
          />
          <span>
            {fmtValor(invertir ? min : max)} {g.unidad}
          </span>
          <span>· celdas de {m.celdaM} m; el tamaño crece con los minutos</span>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px] text-[var(--lg-on-surface)]">
          <caption className="mb-1 text-left text-[11px] text-[var(--lg-on-surface-variant)]">
            Las {Math.min(5, m.celdas.length)} celdas con el peor valor (
            {m.conGps} min con GPS, {m.sinGps} sin GPS)
          </caption>
          <thead>
            <tr className="border-b border-[var(--lg-overlay-border)]">
              <th className={`${th} text-left`}>Posición</th>
              <th className={th}>{invertir ? "Mín." : "Máx."}</th>
              <th className={th}>Media</th>
              <th className={th}>Min.</th>
            </tr>
          </thead>
          <tbody>
            {m.celdas.slice(0, 5).map((x) => (
              <tr
                key={`${x.esteM}:${x.norteM}`}
                className="border-b border-[var(--lg-overlay-border)] last:border-0"
                title={`${x.lat}, ${x.lon} · ${fmtHora(x.desde)} – ${x.hasta.slice(11)}`}
              >
                <td className={`${td} text-left`}>
                  {x.esteM} E · {x.norteM} N
                </td>
                <td className={td}>{fmtValor(x.maximo)}</td>
                <td className={td}>{fmtValor(x.media)}</td>
                <td className={td}>{x.minutos}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[11px] text-[var(--lg-on-surface-variant)]">
          Metros desde el centro del recorrido. Las coordenadas exactas, al
          pasar el puntero por la fila.
        </p>
      </div>
    </div>
  );
}
