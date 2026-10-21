"use client";

import { useEffect, useMemo, useState } from "react";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import {
  obtenerAlarmasRango,
  type AlarmasRango,
  type EpisodioAlarma,
} from "@/modules/monitoreo/analisis-datos.api";
import {
  DURACIONES_BLOQUE_MIN,
  bloquesDeAlarmas,
  contarPorGas,
  errorRango,
  minutosEntre,
  normalizarHora,
  sumarMinutosHora,
} from "./bloques-alarmas";
import { fmtMinutos, gasLabel } from "./formato";
import { Aviso, Chip, btnSecundario, inputCls, labelCls } from "./ui";

type Duracion = (typeof DURACIONES_BLOQUE_MIN)[number] | "personalizada";

/** Hora de pared sin segundos cuando son :00, que es como la escribe la persona. */
const hhmm = (t: string) =>
  t.endsWith(":00") ? t.slice(11, 16) : t.slice(11, 19);

/**
 * De qué gases son las alarmas: "O₂" si son de uno solo, "O₂ 2 · H₂S 1" si
 * se mezclan.
 */
function resumenGases(alarmas: EpisodioAlarma[]): string {
  const porGas = contarPorGas(alarmas);
  if (porGas.length === 1) return gasLabel(porGas[0][0]);
  return porGas.map(([g, n]) => `${gasLabel(g)} ${n}`).join(" · ");
}

/**
 * Filtro de rango de HU-02 y el contador de alarmas de cada bloque. El rango
 * por defecto es una hora; la persona elige el inicio, el fin (al segundo) y
 * de cuánto es cada bloque, y cada bloque dice cuántas alarmas empezaron en
 * él, y de qué gas, o "Sin alarmas".
 *
 * Cuenta siempre todos los gases del detector: elegir uno aquí repetiría el
 * selector de gas de la página, y la pregunta del higienista es cuándo saltó
 * el detector, sea por el gas que sea.
 *
 * Las alarmas son las del backend (`GET alarmas`), las mismas del registro de
 * la jornada y del PDF: aquí solo se reparten por bloque, no se recalculan.
 */
export function AlarmasPorRango({
  equipo,
  inicioSugerido,
}: {
  equipo: string;
  /** Inicio del rango por defecto, `YYYY-MM-DDTHH:mm:ss`; el fin es una hora después. */
  inicioSugerido: string;
}) {
  const [desdeTxt, setDesdeTxt] = useState(inicioSugerido);
  const [hastaTxt, setHastaTxt] = useState(() =>
    sumarMinutosHora(inicioSugerido, 60),
  );
  const [duracion, setDuracion] = useState<Duracion>(60);
  const [minutosPropios, setMinutosPropios] = useState("20");

  const desde = normalizarHora(desdeTxt);
  const hasta = normalizarHora(hastaTxt);
  const bloqueMin =
    duracion === "personalizada" ? Number(minutosPropios) : duracion;
  const invalido = errorRango(desde, hasta, bloqueMin);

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
  const bloques = useMemo(
    () =>
      actual && desde && hasta
        ? bloquesDeAlarmas(desde, hasta, bloqueMin, actual.alarmas)
        : [],
    [actual, desde, hasta, bloqueMin],
  );
  const total = bloques.reduce((n, b) => n + b.alarmas.length, 0);
  const conAlarmas = bloques.filter((b) => b.alarmas.length > 0).length;

  /** Corre el rango entero hacia atrás o adelante, conservando su largo. */
  const mover = (sentido: -1 | 1) => {
    if (!desde || !hasta) return;
    const span = minutosEntre(desde, hasta);
    setDesdeTxt(sumarMinutosHora(desde, sentido * span));
    setHastaTxt(sumarMinutosHora(hasta, sentido * span));
  };

  return (
    <div className="mb-5 rounded-xl border border-[var(--lg-overlay-border)] p-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[190px] flex-1">
          <span className={labelCls}>Inicio</span>
          <input
            type="datetime-local"
            step={1}
            className={inputCls}
            value={desdeTxt}
            onChange={(e) => setDesdeTxt(e.target.value)}
          />
        </label>
        <label className="min-w-[190px] flex-1">
          <span className={labelCls}>Fin</span>
          <input
            type="datetime-local"
            step={1}
            className={inputCls}
            value={hastaTxt}
            onChange={(e) => setHastaTxt(e.target.value)}
          />
        </label>
        <label className="min-w-[140px]">
          <span className={labelCls}>Bloque</span>
          <select
            className={inputCls}
            value={String(duracion)}
            onChange={(e) =>
              setDuracion(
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
        {duracion === "personalizada" && (
          <label className="w-[110px]">
            <span className={labelCls}>Minutos</span>
            <input
              type="number"
              min={1}
              step={1}
              className={inputCls}
              value={minutosPropios}
              onChange={(e) => setMinutosPropios(e.target.value)}
            />
          </label>
        )}
        <span className="flex gap-1.5">
          <button
            type="button"
            className={btnSecundario}
            disabled={!desde || !hasta || !!invalido}
            onClick={() => mover(-1)}
            title="Rango anterior, del mismo largo"
            aria-label="Rango anterior"
          >
            <IconChevronLeft size={15} />
          </button>
          <button
            type="button"
            className={btnSecundario}
            disabled={!desde || !hasta || !!invalido}
            onClick={() => mover(1)}
            title="Rango siguiente, del mismo largo"
            aria-label="Rango siguiente"
          >
            <IconChevronRight size={15} />
          </button>
        </span>
      </div>

      <div className="mt-4">
        {invalido ? (
          <Aviso tono="amber">{invalido}</Aviso>
        ) : errorActual ? (
          <Aviso tono="red">{errorActual}</Aviso>
        ) : !actual ? (
          <p className="text-[12px] text-[var(--lg-on-surface-variant)]">
            Consultando alarmas…
          </p>
        ) : (
          <>
            <p className="mb-2 text-[12px] text-[var(--lg-on-surface-variant)]">
              {total === 0
                ? "Ninguna alarma empezó en el rango elegido."
                : `${total} ${total === 1 ? "alarma" : "alarmas"} en ${conAlarmas} de ${bloques.length} ${bloques.length === 1 ? "bloque" : "bloques"}.`}{" "}
              Cada alarma cuenta en el bloque en que empezó.
            </p>
            {actual.truncado && (
              <Aviso tono="amber">
                El rango trae más alarmas de las que se pueden mostrar:
                acórtalo para verlas todas.
              </Aviso>
            )}
            <ul className="divide-y divide-[var(--lg-overlay-border)] text-[13px]">
              {bloques.map((b) => (
                <li
                  key={b.inicio}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <span className="tabular-nums text-[var(--lg-on-surface)]">
                    {hhmm(b.inicio)} – {hhmm(b.fin)}
                    {b.inicio.slice(0, 10) !== desde?.slice(0, 10) && (
                      <span className="ml-2 text-[11px] text-[var(--lg-on-surface-variant)]">
                        {b.inicio.slice(0, 10)}
                      </span>
                    )}
                  </span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {b.enCurso.length > 0 && (
                      <Chip
                        tono="gris"
                        title="Empezaron antes de este bloque y siguen sonando al abrirlo; cuentan en el bloque en que empezaron"
                      >
                        {b.enCurso.length} en curso · {resumenGases(b.enCurso)}
                      </Chip>
                    )}
                    {b.alarmas.length > 0 ? (
                      <Chip tono="rojo">
                        {b.alarmas.length}{" "}
                        {b.alarmas.length === 1 ? "alarma" : "alarmas"} ·{" "}
                        {resumenGases(b.alarmas)}
                      </Chip>
                    ) : (
                      <Chip tono="verde">Sin alarmas</Chip>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
