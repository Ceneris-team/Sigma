"use client";

import { EChart } from "@/components/cerro-verde/EChart";
import type { Serie } from "@/modules/monitoreo/analisis-datos.api";
import { fmtValor, fmtMinutos, gasLabel } from "./formato";
import type { Tema } from "./grafico";
import type { ClaseLimite, DefTrazo, Limite } from "./grafico-exposicion";
import {
  alarmasSueltas,
  definirTrazos,
  hayCruces,
  dentroDeEscalaTrazo,
  estiloLimite,
  extremoTrazo,
  fueraDeEscalaTrazo,
  eventosMarcados,
  limitesDibujadosCombinado,
  limitesFueraDeEscala,
  opcionCombinada,
  opcionTrazo,
} from "./grafico-exposicion";
import { Aviso, Tarjeta } from "./ui";
import { AclaracionCobertura, AvisoHuecos } from "./AvisoHuecos";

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
 * La misma idea en corto, para la leyenda: qué pasa cuando la curva toca esa
 * raya. Va pegado al color porque el número solo ("5 ppm") no dice si eso es
 * el aviso o la evacuación.
 */
const QUE_PASA_AHI: Record<ClaseLimite, string> = {
  aviso: "aviso temprano, todavía no suena nada",
  accion: "aquí suena el detector y hay que actuar",
  evacuacion: "alarma alta: se sale de inmediato",
  stel: "techo de 15 minutos seguidos",
  twa: "promedio máximo de la jornada",
};

/** Un trazo de muestra del color y el estilo con que está dibujado. */
function Muestra({
  color,
  tipo,
}: {
  color: string;
  tipo: "solid" | "dashed" | "dotted";
}) {
  return (
    <span
      aria-hidden
      className="inline-block h-0 w-5 shrink-0 border-t-2"
      style={{ borderColor: color, borderTopStyle: tipo }}
    />
  );
}

/**
 * Qué es cada color del dibujo. La tarjeta suelta no lleva leyenda de ECharts
 * y las rayas solo llevan su número pegado al borde derecho: viendo el pico de
 * una alarma no hay forma de saber si la disparó la amarilla o la roja, que es
 * justo lo que hay que saber para responder.
 */
function LeyendaTrazo({
  serie,
  def,
  tema,
}: {
  serie: Serie;
  def: DefTrazo;
  tema: Tema;
}) {
  const eventos = eventosMarcados(serie);
  const conCruces = hayCruces(serie, def.trazo);
  // Solo las alarmas que no caen sobre un punto rojo llevan rombo propio.
  const conAlarma =
    def.trazo === "lectura" && alarmasSueltas(serie).length > 0;
  const conCalibracion = eventos.some((e) => e.esPrueba);
  const lineas = [
    { color: def.color, tipo: "solid" as const, texto: def.titulo },
    ...dentroDeEscalaTrazo(serie, def).map((l) => {
      const e = estiloLimite(l.tono, tema);
      return {
        color: e.color,
        tipo: e.type,
        texto: `${l.etiqueta} — ${QUE_PASA_AHI[l.clase]}`,
      };
    }),
  ];
  return (
    <ul className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--lg-on-surface-variant)]">
      {lineas.map((l) => (
        <li key={l.texto} className="inline-flex items-center gap-1.5">
          <Muestra color={l.color} tipo={l.tipo} />
          {l.texto}
        </li>
      ))}
      {conCruces && (
        <li className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-red-500 ring-2 ring-red-500/30"
          />
          Punto rojo: una lectura que tocó o cruzó el límite (uno por lectura).
        </li>
      )}
      {conAlarma && (
        <li className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="inline-block h-2 w-2 shrink-0 rotate-45 bg-red-500"
          />
          Marca de alarma: el instante en que el detector la disparó.
        </li>
      )}
      {conCalibracion && (
        <li className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="inline-block h-3 w-0 shrink-0 border-l border-dotted border-[var(--lg-on-surface-variant)]"
          />
          Raya vertical: prueba con gas patrón, no es exposición.
        </li>
      )}
      {serie.rafagas.length > 0 && (
        <li className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="inline-block h-3 w-2.5 shrink-0 rounded-[2px] bg-[var(--lg-on-surface-variant)]/30"
          />
          Franja sombreada: ahí el detector midió cada 10 s.
        </li>
      )}
    </ul>
  );
}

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
 * Dónde están las rayas de límite del gráfico combinado —o por qué no hay
 * ninguna—, dicho encima del dibujo. Debajo no sirve: la pregunta "¿y el
 * límite?" se hace mirando el recuadro, y para entonces ya se buscó en vano.
 */
function LeyendaCombinada({
  serie,
  dibujados,
  tema,
}: {
  serie: Serie;
  dibujados: { izquierdo: Limite[]; derecho: Limite[] };
  tema: Tema;
}) {
  const dosEjes = serie.tipoAcumulado === "twa";
  const items = [
    ...dibujados.izquierdo.map((l) => ({
      l,
      eje: dosEjes ? "eje izq." : null,
    })),
    ...dibujados.derecho.map((l) => ({ l, eje: dosEjes ? "eje der." : null })),
  ];
  // Sin ninguna raya, quien habla es el bloque de "no caben": repetirlo aquí
  // sería decir dos veces lo mismo justo encima del dibujo.
  if (items.length === 0) return null;
  return (
    <ul className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--lg-on-surface-variant)]">
      {items.map(({ l, eje }) => {
        const e = estiloLimite(l.tono, tema);
        return (
          <li
            key={`${l.clase}-${l.valor}`}
            className="inline-flex items-center gap-1.5"
          >
            <Muestra color={e.color} tipo={e.type} />
            {l.etiqueta} — {QUE_PASA_AHI[l.clase]}
            {eje ? ` (${eje})` : ""}
          </li>
        );
      })}
    </ul>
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
}: {
  serie: Serie;
  tema: Tema;
}) {
  const defs = definirTrazos(serie, tema);
  const eventos = eventosMarcados(serie);
  const alarmas = eventos.filter((e) => e.esAlarma);
  const calibraciones = eventos.filter((e) => e.esPrueba);
  // Lo medido lo cuenta el backend sobre las lecturas, no el frontend sobre
  // los puntos dibujados: si no, la jornada del rótulo y la que reparte la
  // dosis pueden separarse un minuto y parecen dos cosas distintas.
  const duracion = serie.jornadaMin;
  const porExposicion = serie.tipoAcumulado === "twa";
  const final = serie.acumulado.at(-1)?.[1] ?? null;
  const limiteFinal = defs[2].limite;
  const fueraDeEscala = limitesFueraDeEscala(serie, defs);
  const dibujados = limitesDibujadosCombinado(serie, defs);
  const sinNingunaRaya =
    dibujados.izquierdo.length + dibujados.derecho.length === 0;
  const porAbajo = serie.tipoAcumulado === "minimo";

  if (serie.puntos.length < 2)
    return (
      <Tarjeta titulo={`Exposición de la jornada · ${gasLabel(serie.gas)}`}>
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
            <span className="text-xs text-[var(--lg-on-surface-variant)]">
              Jornada de <b>{fmtMinutos(duracion)}</b>
            </span>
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

        {/* De dónde sale la jornada con la que se reparte la dosis. Sin esto
            el porcentaje cambia de un día a otro sin motivo visible: el
            divisor es el turno, y el turno lo pone el detector. */}
        {porExposicion && serie.jornadaMin > 0 && (
          <p className="mt-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
            {serie.jornadaMin > 16 * 60 ? (
              <>
                El rango elegido cubre <b>{fmtMinutos(serie.jornadaMin)}</b>: es
                más de un turno, y el TWA se compara por jornada. La dosis se
                reparte sobre 16 h, el tope de lo que puede llamarse jornada,
                así que este porcentaje sirve de orientación. Para el informe,
                mira un día a la vez.
              </>
            ) : serie.factorJornada < 1 && serie.twaNorma !== null ? (
              <>
                El límite de{" "}
                <b>
                  {fmtValor(serie.twaNorma)} {serie.unidad}
                </b>{" "}
                está escrito para una jornada de 8 h. Este turno duró{" "}
                <b>{fmtMinutos(serie.jornadaMin)}</b>, así que baja a{" "}
                <b>
                  {fmtValor(limiteFinal ?? 0)} {serie.unidad}
                </b>
                : más horas respirando lo mismo es más daño y menos tiempo para
                eliminarlo. (Factor de Brief &amp; Scala, ×
                {serie.factorJornada.toFixed(2)}.)
              </>
            ) : serie.jornadaMin < 8 * 60 ? (
              <>
                El detector midió <b>{fmtMinutos(serie.jornadaMin)}</b>, menos
                de 8 h, pero la dosis se reparte igual sobre la jornada de 8 h:
                así está escrito el límite, y repartirla sobre menos horas haría
                salir la jornada peor de lo que la norma castiga.
              </>
            ) : (
              <>
                La dosis se reparte sobre las{" "}
                <b>{fmtMinutos(serie.jornadaMin)}</b> que duró el turno, no
                sobre una jornada fija: sale del propio detector, que lo lleva
                puesto el trabajador de la entrada a la salida.
              </>
            )}
          </p>
        )}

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

        {/* Responde la primera duda del cliente (reunión con Sigma,
            24-09-2026): "si la fuga empieza en el minuto 1, ¿la veo o espero
            al 5?". Antes decía que lo de entre puntos "no quedó registrado",
            que se leía como que el sistema se pierde las alarmas. */}
        <p className="mt-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
          {serie.rafagas.length > 0 && (
            <>
              Las franjas sombreadas son los {serie.rafagas.length}{" "}
              {serie.rafagas.length === 1 ? "tramo" : "tramos"} en que el
              detector bajó a una lectura cada 10 s.{" "}
            </>
          )}
          En modo normal el detector graba un punto cada{" "}
          {serie.cadenciaMin} min, pero <b>una alarma no espera al siguiente
          punto</b>: el equipo la graba como evento con su hora exacta, al
          segundo, y aquí sale como punto rojo. Lo que no queda grabado son
          las variaciones entre dos puntos que no llegaron a alarmar.
        </p>
      </Tarjeta>

      {/* Uno por uno. */}
      {defs.map((def) => (
        <Tarjeta key={def.trazo} titulo={`${def.titulo} · ${gasLabel(serie.gas)}`}>
          <p className="mb-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
            {def.descripcion}
          </p>
          <LeyendaTrazo serie={serie} def={def} tema={tema} />
          <NotaSinLinea serie={serie} def={def} />
          <EChart
            option={opcionTrazo({ serie, def, tema, compacto: true })}
            alto={190}
          />
          <AclaracionCobertura serie={serie} compacto />
        </Tarjeta>
      ))}

      {/* Y los tres juntos. */}
      <Tarjeta
        titulo={`Los tres juntos · ${gasLabel(serie.gas)}`}
        extra={
          <span className="text-[12px] text-[var(--lg-on-surface-variant)]">
            Eje izquierdo: concentración · eje derecho:{" "}
            {defs[2].titulo.split(" · ")[0].toLowerCase()}
          </span>
        }
      >
        <LeyendaCombinada serie={serie} dibujados={dibujados} tema={tema} />
        {fueraDeEscala.length > 0 && (
          <div className="mb-2 text-xs text-[var(--lg-on-surface-variant)]">
            <p>
              <b>
                {sinNingunaRaya
                  ? "En este recuadro no hay ninguna raya de límite: no es que el gas no los tenga, es que ninguno cabe en estas escalas."
                  : fueraDeEscala.length === 1
                    ? "Falta una raya: uno de los límites de este gas no cabe en el recuadro."
                    : "Faltan rayas: algunos límites de este gas no caben en el recuadro."}
              </b>{" "}
              Siguen vigentes; lo que pasa es que estirar el eje hasta{" "}
              {fueraDeEscala.length === 1 ? "él" : "ellos"} dejaría la curva
              pegada al suelo.{" "}
              {fueraDeEscala.length === 1 ? "Es este" : "Son estos"}, con la
              curva contra la que se compara cada uno:
            </p>
            <ul className="mt-1 grid gap-0.5">
              {fueraDeEscala.map(({ limite: l, alcanzado, esAcumulado }) => (
                <li key={`${l.clase}-${l.valor}`}>
                  <b className="text-[var(--lg-on-surface)]">{l.etiqueta}</b> —{" "}
                  {QUE_SIGNIFICA[l.clase]} Queda muy{" "}
                  {porAbajo ? "por debajo" : "por encima"} de lo que llegó a
                  marcar{" "}
                  {esAcumulado
                    ? "la curva del acumulado"
                    : "la concentración medida"}{" "}
                  ({porAbajo ? "mínimo" : "máximo"} {fmtValor(alcanzado ?? 0)}{" "}
                  {serie.unidad}).
                </li>
              ))}
            </ul>
          </div>
        )}
        <EChart option={opcionCombinada({ serie, tema, defs })} alto={420} />
        <p className="mt-2 text-xs text-[var(--lg-on-surface-variant)]">
          Los dos ejes tienen escalas distintas a propósito: en una jornada
          limpia el acumulado vale centésimas de lo que marca un pico, y con un
          solo eje quedaría pegado al suelo.
        </p>
        <AvisoHuecos serie={serie} />
        <AclaracionCobertura serie={serie} />
      </Tarjeta>
    </div>
  );
}
