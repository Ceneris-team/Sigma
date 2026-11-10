"use client";

import { useEffect, useMemo, useState } from "react";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import {
  obtenerAlarmasRango,
  type AlarmasRango,
  type BloqueMalla,
  type EpisodioAlarma,
} from "@/modules/monitoreo/analisis-datos.api";
import {
  DURACIONES_BLOQUE_MIN,
  bloquesDeAlarmas,
  contarPorGas,
  errorRango,
  filasDeBloques,
  minutosEntre,
  normalizarHora,
  sumarMinutosHora,
  type FilaBloque,
} from "./bloques-alarmas";
import { fmtMinutos, gasLabel } from "./formato";
import { Aviso, Chip, btnSecundario, inputCls, labelCls } from "./ui";

type Duracion = (typeof DURACIONES_BLOQUE_MIN)[number] | "personalizada";

/**
 * Hora de un bloque en el mismo formato que los campos de inicio y fin: el
 * navegador los dibuja con su configuración regional (5:00 p. m. o 17:00) y
 * la página no puede cambiarlo, así que los bloques lo siguen a él para que
 * no se lean dos horas distintas. Se formatea como UTC porque la hora ya es
 * de pared.
 */
export const horaBloque = (t: string) =>
  new Date(`${t}Z`).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });

/** Una lectura en el mismo formato que los bloques, pero con segundos (6:08:26 a. m.). */
export const horaConSegundos = (t: string) =>
  new Date(`${t}Z`).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "UTC",
  });

/**
 * De qué gases son las alarmas: "O₂" si son de uno solo, "O₂ 2 · H₂S 1" si
 * se mezclan.
 */
function resumenGases(alarmas: EpisodioAlarma[]): string {
  const porGas = contarPorGas(alarmas);
  if (porGas.length === 1) return gasLabel(porGas[0][0]);
  return porGas.map(([g, n]) => `${gasLabel(g)} ${n}`).join(" · ");
}

/** El contador de un bloque (CA5): cuántas alarmas empezaron en él, de qué gas, o "Sin alarmas". */
export function ContadorAlarmas({ fila }: { fila: FilaBloque }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {fila.alarmas.length > 0 ? (
        <Chip tono="rojo">
          {fila.alarmas.length}{" "}
          {fila.alarmas.length === 1 ? "alarma" : "alarmas"} ·{" "}
          {resumenGases(fila.alarmas)}
        </Chip>
      ) : (
        <Chip tono="verde">Sin alarmas</Chip>
      )}
      {fila.enCurso.length > 0 && (
        <Chip
          tono="gris"
          title="Empezaron antes de este bloque y siguen sonando al abrirlo; cuentan en el bloque en que empezaron"
        >
          {fila.enCurso.length} en curso · {resumenGases(fila.enCurso)}
        </Chip>
      )}
    </span>
  );
}

/**
 * El rango de la tabla (HU-02): inicio, fin, duración del bloque y las
 * alarmas del detector que caen en él. Cuenta siempre todos los gases del
 * detector: la pregunta del higienista es cuándo saltó, sea por el gas que
 * sea. Los valores de cada fila (mín, prom, máx) son los del gas elegido en
 * la página, sacados de su malla.
 *
 * Las alarmas son las del backend (`GET alarmas`), las mismas del registro de
 * la jornada y del PDF: aquí solo se reparten por bloque, no se recalculan.
 */
export function useRangoAlarmas({
  equipo,
  inicial,
  malla,
  cadenciaMin,
}: {
  equipo: string;
  inicial: { desde: string; hasta: string };
  malla: BloqueMalla[];
  cadenciaMin: number;
}) {
  const [desdeTxt, setDesdeTxt] = useState(inicial.desde);
  const [hastaTxt, setHastaTxt] = useState(inicial.hasta);
  const [duracion, setDuracion] = useState<Duracion>(60);
  const [minutosPropios, setMinutosPropios] = useState("20");

  const desde = normalizarHora(desdeTxt);
  const hasta = normalizarHora(hastaTxt);
  const bloqueMin =
    duracion === "personalizada" ? Number(minutosPropios) : duracion;
  const invalido = errorRango(desde, hasta, bloqueMin, cadenciaMin);

  const [datos, setDatos] = useState<{
    clave: string;
    r: AlarmasRango;
  } | null>(null);
  const [error, setError] = useState<{ clave: string; texto: string } | null>(
    null,
  );
  const clave =
    !invalido && desde && hasta ? [equipo, desde, hasta].join("|") : "";

  // Se espera a que la persona deje de escribir: cada tecla en el campo de
  // hora es un rango distinto.
  useEffect(() => {
    if (!clave || !desde || !hasta) return;
    let vigente = true;
    const t = setTimeout(() => {
      obtenerAlarmasRango({ equipo, desde, hasta })
        .then((r) => vigente && setDatos({ clave, r }))
        .catch(
          (e: unknown) =>
            vigente &&
            setError({
              clave,
              texto:
                e instanceof Error
                  ? e.message
                  : "No se pudieron consultar las alarmas.",
            }),
        );
    }, 350);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [clave, equipo, desde, hasta]);

  const actual = datos?.clave === clave ? datos.r : null;
  const errorActual = error?.clave === clave ? error.texto : null;
  const filas = useMemo(
    () =>
      actual && desde && hasta && !invalido
        ? filasDeBloques(
            bloquesDeAlarmas(desde, hasta, bloqueMin, actual.alarmas),
            malla,
          )
        : [],
    [actual, desde, hasta, bloqueMin, invalido, malla],
  );

  /** Corre el rango entero hacia atrás o adelante, conservando su largo. */
  const mover = (sentido: -1 | 1) => {
    if (!desde || !hasta) return;
    const span = minutosEntre(desde, hasta);
    setDesdeTxt(sumarMinutosHora(desde, sentido * span));
    setHastaTxt(sumarMinutosHora(hasta, sentido * span));
  };

  return {
    controles: {
      desdeTxt,
      setDesdeTxt,
      hastaTxt,
      setHastaTxt,
      duracion,
      setDuracion,
      minutosPropios,
      setMinutosPropios,
      mover,
      puedeMover: !!desde && !!hasta && !invalido,
      cadenciaMin,
    },
    bloqueMin,
    /** El rango vigente, `null` mientras no sea válido. */
    rango: !invalido && desde && hasta ? { desde, hasta } : null,
    filas,
    aviso: invalido ?? errorActual,
    cargando: !invalido && !errorActual && !actual,
    truncado: actual?.truncado ?? false,
  };
}

export type ControlesRango = ReturnType<typeof useRangoAlarmas>["controles"];

/** Inicio, fin, duración del bloque y flechas para recorrer el rango (CA4). */
export function ControlesRangoAlarmas({ c }: { c: ControlesRango }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="min-w-[190px] flex-1">
        <span className={labelCls}>Inicio</span>
        <input
          type="datetime-local"
          step={c.cadenciaMin * 60}
          className={inputCls}
          value={c.desdeTxt}
          onChange={(e) => c.setDesdeTxt(e.target.value)}
        />
      </label>
      <label className="min-w-[190px] flex-1">
        <span className={labelCls}>Fin</span>
        <input
          type="datetime-local"
          step={c.cadenciaMin * 60}
          className={inputCls}
          value={c.hastaTxt}
          onChange={(e) => c.setHastaTxt(e.target.value)}
        />
      </label>
      <label className="min-w-[140px]">
        <span className={labelCls}>Bloque</span>
        <select
          className={inputCls}
          value={String(c.duracion)}
          onChange={(e) =>
            c.setDuracion(
              e.target.value === "personalizada"
                ? "personalizada"
                : (Number(e.target.value) as Duracion),
            )
          }
        >
          {DURACIONES_BLOQUE_MIN.map((m) => (
            <option key={m} value={m}>
              {fmtMinutos(m)}
            </option>
          ))}
          <option value="personalizada">Personalizado</option>
        </select>
      </label>
      {c.duracion === "personalizada" && (
        <label className="w-[110px]">
          <span className={labelCls}>Minutos</span>
          <input
            type="number"
            min={c.cadenciaMin}
            step={c.cadenciaMin}
            className={inputCls}
            value={c.minutosPropios}
            onChange={(e) => c.setMinutosPropios(e.target.value)}
          />
        </label>
      )}
      <span className="flex gap-1.5">
        <button
          type="button"
          className={btnSecundario}
          disabled={!c.puedeMover}
          onClick={() => c.mover(-1)}
          title="Rango anterior, del mismo largo"
          aria-label="Rango anterior"
        >
          <IconChevronLeft size={15} />
        </button>
        <button
          type="button"
          className={btnSecundario}
          disabled={!c.puedeMover}
          onClick={() => c.mover(1)}
          title="Rango siguiente, del mismo largo"
          aria-label="Rango siguiente"
        >
          <IconChevronRight size={15} />
        </button>
      </span>
    </div>
  );
}

/** Resumen del rango sobre la tabla, o por qué no se puede mostrar. */
export function ResumenRango({
  filas,
  aviso,
  cargando,
  truncado,
}: {
  filas: FilaBloque[];
  aviso: string | null;
  cargando: boolean;
  truncado: boolean;
}) {
  if (aviso) return <Aviso tono="amber">{aviso}</Aviso>;
  if (cargando)
    return (
      <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
        Consultando alarmas…
      </p>
    );
  const total = filas.reduce((n, f) => n + f.alarmas.length, 0);
  const conAlarmas = filas.filter((f) => f.alarmas.length > 0).length;
  return (
    <>
      <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
        {total === 0
          ? "Ninguna alarma empezó en el rango elegido."
          : `${total} ${total === 1 ? "alarma" : "alarmas"} en ${conAlarmas} de ${filas.length} ${filas.length === 1 ? "bloque" : "bloques"}.`}{" "}
        Cada alarma cuenta en el bloque en que empezó, sea del gas que sea.
      </p>
      {truncado && (
        <Aviso tono="amber">
          El rango trae más alarmas de las que se pueden mostrar: acórtalo para
          verlas todas.
        </Aviso>
      )}
    </>
  );
}
