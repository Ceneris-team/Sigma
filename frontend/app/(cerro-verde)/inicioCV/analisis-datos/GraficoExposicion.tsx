"use client";

import { EChart } from "@/components/cerro-verde/EChart";
import type { Serie } from "@/modules/monitoreo/analisis-datos.api";
import { fmtValor, fmtMinutos, gasLabel } from "./formato";
import type { Tema } from "./grafico";
import type { ClaseLimite, DefTrazo } from "./grafico-exposicion";
import {
  definirTrazos,
  duracionJornadaMin,
  extremoTrazo,
  fueraDeEscalaTrazo,
  eventosMarcados,
  limitesFueraDeEscala,
  opcionCombinada,
  opcionTrazo,
} from "./grafico-exposicion";
import { Aviso, Tarjeta } from "./ui";

/**
 * Qué es cada límite, dicho como se lo explicaría a quien lleva el detector y
 * no a quien escribió la norma. Sale solo cuando el límite no cupo en el eje:
 * ahí el número flota sin línea que lo sostenga y la sigla no dice nada.
 */
const QUE_SIGNIFICA: Record<ClaseLimite, string> = {
  aviso:
    "aviso temprano. Todavía no suena nada, pero conviene mirar el detector.",
  accion:
    "el detector suena y hay que actuar: ventilar, ponerse el equipo o salir de la zona.",
  evacuacion: "alarma alta. Se sale de inmediato quien no lleve el EPP.",
  stel: "lo máximo que se puede respirar durante 15 minutos seguidos.",
  twa: "el promedio máximo de toda la jornada. Es el número con el que se compara la línea morada del acumulado, no los picos sueltos.",
};

/**
 * Aviso de que este gráfico no lleva línea de límite, y por qué. Va en texto y
 * fuera del dibujo a propósito: cualquier raya dentro del recuadro se lee como
 * un umbral que la curva podría estar cruzando, y aquí lo que hay que decir es
 * justo lo contrario —el límite está tan arriba que no cabe—.
 */
function NotaSinLinea({ serie, def }: { serie: Serie; def: DefTrazo }) {
  const fuera = fueraDeEscalaTrazo(serie, def);
  if (fuera.length === 0) return null;
  // La comparación es contra esta curva, no contra la lectura instantánea: el
  // STEL y el acumulado son promedios, y decir "1.4 ppm" en un gráfico que no
  // pasa de 0.5 hace dudar de los dos números.
  const alcanzado = extremoTrazo(serie, def) ?? 0;
  const porAbajo = serie.tipoAcumulado === "minimo";
  return (
    <p className="mb-2 text-xs text-[var(--lg-on-surface-variant)]">
      <span className="font-medium text-[var(--lg-on-surface)]">
        El límite sigue vigente, pero no cabe en el gráfico.
      </span>{" "}
      {fuera.map((l) => l.etiqueta).join(" y ")}{" "}
      {fuera.length === 1 ? "queda" : "quedan"} muy{" "}
      {porAbajo ? "por debajo" : "por encima"} de lo que llegó a marcar esta
      curva ({porAbajo ? "mínimo" : "máximo"} {fmtValor(alcanzado)}{" "}
      {serie.unidad}), así que la raya caería fuera del recuadro. Por eso no la
      ves: no porque falte, sino porque la jornada no se le acercó.
    </p>
  );
}

/**
 * Los tres trazos de la jornada, primero uno por uno y luego superpuestos.
 *
 * Separarlos no es decoración: cada uno responde una pregunta distinta y con
 * una escala distinta. La lectura dice qué marcó el sensor, la media de 15 min
 * si hubo una exposición corta que la norma castigue, y el acumulado cómo va
 * la jornada contra el límite legal. Juntos se comparan; por separado se leen.
 */
export function GraficoExposicion({
  serie,
  tema,
  jornadaHoras,
  onJornadaChange,
}: {
  serie: Serie;
  tema: Tema;
  jornadaHoras: number;
  onJornadaChange: (h: number) => void;
}) {
  const defs = definirTrazos(serie, tema);
  const eventos = eventosMarcados(serie);
  const alarmas = eventos.filter((e) => e.esAlarma);
  const calibraciones = eventos.filter((e) => e.esPrueba);
  const duracion = duracionJornadaMin(serie);
  const porExposicion = serie.tipoAcumulado === "twa";
  const final = serie.acumulado.at(-1)?.[1] ?? null;
  const limiteFinal = defs[2].limite;
  const fueraDeEscala = limitesFueraDeEscala(serie, defs);
  // Para explicar el límite que no cabe hace falta contra qué compararlo: el
  // peor valor del día, que en O₂ es el mínimo y en los demás el máximo.
  const valores = serie.puntos.map(([, v]) => v);
  const extremoMedido =
    valores.length === 0
      ? 0
      : serie.tipoAcumulado === "minimo"
        ? Math.min(...valores)
        : Math.max(...valores);

  if (serie.puntos.length < 2)
    return (
      <Tarjeta titulo="Exposición de la jornada">
        <Aviso tono="info">
          Hacen falta al menos dos lecturas para dibujar la jornada.
        </Aviso>
      </Tarjeta>
    );

  return (
    <div className="flex flex-col gap-4">
      {/* Titular: una frase con el resultado de la jornada. */}
      <Tarjeta
        titulo={`Exposición de la jornada · ${gasLabel(serie.gas)}`}
        extra={
          porExposicion ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[var(--lg-on-surface-variant)]">
                Jornada legal
              </span>
              <div
                role="tablist"
                className="inline-flex rounded-lg bg-[var(--lg-overlay-soft)] p-0.5"
              >
                {[8, 12].map((h) => (
                  <button
                    key={h}
                    type="button"
                    role="tab"
                    aria-selected={jornadaHoras === h}
                    onClick={() => onJornadaChange(h)}
                    className={
                      jornadaHoras === h
                        ? "rounded-md bg-[var(--lg-surface)] px-2.5 py-1 font-medium shadow-sm"
                        : "rounded-md px-2.5 py-1 text-[var(--lg-on-surface-variant)]"
                    }
                  >
                    {h} h
                  </button>
                ))}
              </div>
            </div>
          ) : null
        }
      >
        <p className="text-sm text-[var(--lg-on-surface)]">
          Se midieron <b>{fmtMinutos(duracion)}</b> con{" "}
          <b>{serie.puntosTotales.toLocaleString("es-PE")}</b> lecturas.{" "}
          {porExposicion && final !== null ? (
            <>
              El {defs[2].titulo.split(" · ")[0]} de la jornada cerró en{" "}
              <b>
                {fmtValor(final, 3)} {serie.unidad}
              </b>
              {limiteFinal !== null && limiteFinal > 0 ? (
                <>
                  , un <b>{((final / limiteFinal) * 100).toFixed(1)}%</b> del
                  límite de {fmtValor(limiteFinal)} {serie.unidad}.
                </>
              ) : (
                "."
              )}
            </>
          ) : final !== null ? (
            <>
              El peor valor de toda la jornada fue{" "}
              <b>
                {fmtValor(final)} {serie.unidad}
              </b>
              {limiteFinal !== null ? (
                <>
                  {" "}
                  (límite {fmtValor(limiteFinal)} {serie.unidad}).
                </>
              ) : (
                "."
              )}
            </>
          ) : null}
        </p>

        {alarmas.length > 0 && (
          <Aviso tono="alarma">
            {alarmas.length === 1
              ? "El detector registró una alarma: "
              : `El detector registró ${alarmas.length} eventos de alarma. El primero: `}
            <b>{alarmas[0].texto}</b> a las{" "}
            <b>{new Date(alarmas[0].t).toLocaleTimeString("es-PE")}</b> con{" "}
            <b>
              {fmtValor(alarmas[0].valor)} {serie.unidad}
            </b>
            .
          </Aviso>
        )}

        {calibraciones.length > 0 && (
          <Aviso tono="info">
            Hay {calibraciones.length}{" "}
            {calibraciones.length === 1 ? "lectura" : "lecturas"} de{" "}
            <b>calibración</b> (gas patrón soplado al sensor). No son exposición
            del trabajador: quedan marcadas en el gráfico pero fuera del pico,
            del STEL y del acumulado.
          </Aviso>
        )}

        {serie.rafagas.length > 0 && (
          <p className="mt-2 text-xs text-[var(--lg-on-surface-variant)]">
            Las franjas sombreadas son los {serie.rafagas.length} tramos en que
            el detector bajó a una lectura cada 10 s. Fuera de ellos solo hay un
            punto cada {serie.cadenciaMin} min, así que lo que pase entre dos
            puntos no quedó registrado.
          </p>
        )}
      </Tarjeta>

      {/* Uno por uno. */}
      {defs.map((def) => (
        <Tarjeta key={def.trazo} titulo={def.titulo}>
          <p className="mb-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
            {def.descripcion}
          </p>
          <NotaSinLinea serie={serie} def={def} />
          <EChart
            option={opcionTrazo({ serie, def, tema, compacto: true })}
            alto={190}
          />
        </Tarjeta>
      ))}

      {/* Y los tres juntos. */}
      <Tarjeta
        titulo="Los tres juntos"
        extra={
          <span className="text-[12px] text-[var(--lg-on-surface-variant)]">
            Eje izquierdo: concentración · eje derecho:{" "}
            {defs[2].titulo.split(" · ")[0].toLowerCase()}
          </span>
        }
      >
        <EChart option={opcionCombinada({ serie, tema, defs })} alto={420} />
        <p className="mt-2 text-xs text-[var(--lg-on-surface-variant)]">
          Los dos ejes tienen escalas distintas a propósito: en una jornada
          limpia el acumulado vale centésimas de lo que marca un pico, y con un
          solo eje quedaría pegado al suelo.
        </p>
        {fueraDeEscala.length > 0 && (
          <div className="mt-2 text-xs text-[var(--lg-on-surface-variant)]">
            <p>
              <b>
                Este gas sí tiene límites; lo que pasa es que no caben aquí.
              </b>{" "}
              Quedan muy por encima de lo que se midió (
              {serie.tipoAcumulado === "minimo" ? "mínimo" : "máximo"} del día{" "}
              {fmtValor(extremoMedido)} {serie.unidad}): estirar el eje hasta
              ellos dejaría la curva pegada al suelo. Son estos, y significan
              esto:
            </p>
            <ul className="mt-1 grid gap-0.5">
              {fueraDeEscala.map((l) => (
                <li key={`${l.clase}-${l.valor}`}>
                  <b className="text-[var(--lg-on-surface)]">{l.etiqueta}</b> —{" "}
                  {QUE_SIGNIFICA[l.clase]}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Tarjeta>
    </div>
  );
}
