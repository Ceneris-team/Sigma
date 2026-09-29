"use client";

import { Fragment, useState } from "react";
import {
  EChart,
  type EChartOption,
  type RangoZoom,
} from "@/components/cerro-verde/EChart";
import type { Serie } from "@/modules/monitoreo/analisis-datos.api";
import { fmtValor, fmtMinutos, gasLabel } from "./formato";
import type { Tema } from "./grafico";
import type {
  ClaseLimite,
  DefTrazo,
  Limite,
  PruebaEquipo,
} from "./grafico-exposicion";
import {
  ALTO_EXTRA_BANDA,
  alarmasSueltas,
  bandaDeTrazo,
  crucesEnTramos,
  definirTrazos,
  hayCruces,
  ID_GRAFICO_COMBINADO,
  idGraficoTrazo,
  dentroDeEscalaTrazo,
  estiloLimite,
  extremoTrazo,
  fueraDeEscalaTrazo,
  hhmmss,
  limitesDibujadosCombinado,
  limitesFueraDeEscala,
  opcionCombinada,
  opcionTrazo,
  pruebasEquipo,
} from "./grafico-exposicion";
import { Aviso, Tarjeta, type EscalaEje } from "./ui";
import { esDelEquipo } from "./limites";

/**
 * La misma idea en corto, para la leyenda: qué pasa cuando la curva toca esa
 * raya. Va pegado al color porque el número solo ("5 ppm") no dice si eso es
 * el aviso o la evacuación.
 */
const QUE_PASA_AHI: Record<
  ClaseLimite | "accionEquipo" | "evacuacionEquipo",
  string
> = {
  aviso: "aviso previo, aún no suena",
  accion: "suena el detector",
  // Con los límites del export: el archivo no dice que el equipo suene ahí.
  accionEquipo: "techo del export del equipo",
  evacuacionEquipo: "segundo techo del export",
  evacuacion: "salir de inmediato",
  stel: "techo de 15 min seguidos",
  twa: "promedio máximo de la jornada",
};

/** Qué frase de `QUE_PASA_AHI` lleva la raya, según de quién son los límites. */
function queDice(
  clase: ClaseLimite,
  serie: Serie,
): keyof typeof QUE_PASA_AHI {
  if (!esDelEquipo(serie.umbral)) return clase;
  if (clase === "accion") return "accionEquipo";
  if (clase === "evacuacion") return "evacuacionEquipo";
  return clase;
}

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
 * Varias etiquetas en una, diciendo una sola vez lo que comparten al principio
 * y al final: «Mínimo 19.5 %vol» y «Máximo 23.5 %vol» quedan en «Mínimo 19.5
 * · Máximo 23.5 %vol».
 */
function juntarEtiquetas(etiquetas: string[]): string {
  const unicas = [...new Set(etiquetas)];
  if (unicas.length === 1) return unicas[0];
  const palabras = unicas.map((e) => e.split(" "));
  const [primera] = palabras;
  const corta = Math.min(...palabras.map((p) => p.length));
  let ini = 0;
  while (ini < corta - 1 && palabras.every((p) => p[ini] === primera[ini]))
    ini++;
  let fin = 0;
  while (
    fin < corta - 1 - ini &&
    palabras.every(
      (p) => p[p.length - 1 - fin] === primera[primera.length - 1 - fin],
    )
  )
    fin++;
  return [
    ...primera.slice(0, ini),
    palabras.map((p) => p.slice(ini, p.length - fin).join(" ")).join(" · "),
    ...primera.slice(primera.length - fin),
  ].join(" ");
}

/**
 * Una entrada de leyenda por raya distinta. Las que se dibujan igual y
 * significan lo mismo —en O₂, la acción mínima y la máxima— van juntas: si
 * no, la misma frase sale dos veces seguidas.
 */
function rayasLeyenda(
  rayas: Array<{ l: Limite; que: string; eje?: string | null }>,
  tema: Tema,
) {
  const grupos = new Map<
    string,
    {
      estilo: ReturnType<typeof estiloLimite>;
      que: string;
      eje?: string | null;
      etiquetas: string[];
    }
  >();
  for (const { l, que, eje } of rayas) {
    const estilo = estiloLimite(l.tono, tema);
    const clave = `${estilo.color}|${estilo.type}|${que}|${eje ?? ""}`;
    const g = grupos.get(clave);
    if (g) g.etiquetas.push(l.etiqueta);
    else grupos.set(clave, { estilo, que, eje, etiquetas: [l.etiqueta] });
  }
  return [...grupos].map(([clave, g]) => ({
    clave,
    color: g.estilo.color,
    tipo: g.estilo.type,
    texto: `${juntarEtiquetas(g.etiquetas)} — ${g.que}${g.eje ? ` (${g.eje})` : ""}`,
  }));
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
  escala,
}: {
  serie: Serie;
  def: DefTrazo;
  tema: Tema;
  escala: EscalaEje;
}) {
  const conCruces = hayCruces(serie, def.trazo);
  const enTramos = conCruces && crucesEnTramos(serie, def.trazo);
  // Solo las alarmas que no caen sobre un punto rojo llevan rombo propio.
  const conAlarma = def.trazo === "lectura" && alarmasSueltas(serie).length > 0;
  const nombresPrueba = [...new Set(pruebasEquipo(serie).map((p) => p.nombre))];
  // La curva no va: es la única de la tarjeta y el título ya la nombra.
  const enBanda = new Set(bandaDeTrazo(serie, def, escala));
  const rayas = rayasLeyenda(
    dentroDeEscalaTrazo(serie, def, escala).map((l) => ({
      l,
      que: QUE_PASA_AHI[queDice(l.clase, serie)],
      eje: enBanda.has(l) ? "banda de arriba" : null,
    })),
    tema,
  );
  if (
    rayas.length === 0 &&
    !conCruces &&
    !conAlarma &&
    nombresPrueba.length === 0
  )
    return null;
  return (
    <ul className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--lg-on-surface-variant)]">
      {rayas.map((r) => (
        <li key={r.clave} className="inline-flex items-center gap-1.5">
          <Muestra color={r.color} tipo={r.tipo} />
          {r.texto}
        </li>
      ))}
      {conCruces && (
        <li className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-red-500 ring-2 ring-red-500/30"
          />
          {enTramos
            ? "Punto rojo parpadeante: la lectura más grave del tramo"
            : "Punto rojo: lectura que tocó o pasó el límite"}
        </li>
      )}
      {enTramos && (
        <li className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="inline-block h-3 w-2.5 shrink-0 rounded-[2px] bg-red-500/25"
          />
          Franja roja: tramo fuera de límite
        </li>
      )}
      {conAlarma && (
        <li className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="inline-block h-2 w-2 shrink-0 rotate-45 bg-red-500"
          />
          Rombo: alarma del detector
        </li>
      )}
      {nombresPrueba.length > 0 && (
        <li className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="inline-block h-3 w-0 shrink-0 border-l border-dotted border-[var(--lg-on-surface-variant)]"
          />
          Raya «{nombresPrueba.join("» / «")}»: prueba con gas patrón, no es
          exposición
        </li>
      )}
    </ul>
  );
}

/**
 * Cuánto de su límite llegó a marcar la curva: "Máx 1 ppm · 10 % de Acción
 * 10 ppm". Dice en una línea lo que antes era un párrafo repetido en cada
 * tarjeta ("el límite sigue vigente, pero no cabe…"), y además cuánto margen
 * hubo, que es lo que se pregunta al mirar una curva pegada al suelo.
 */
function margenLimite(
  alcanzado: number,
  limite: Limite,
  porAbajo: boolean,
  unidad: string,
): string {
  if (porAbajo)
    return alcanzado <= limite.valor
      ? `llegó a ${limite.etiqueta}`
      : `${fmtValor(alcanzado - limite.valor)} ${unidad} por encima de ${limite.etiqueta}`;
  if (limite.valor <= 0) return limite.etiqueta;
  const pct = (alcanzado / limite.valor) * 100;
  return `${pct < 1 && pct > 0 ? "<1" : Math.round(pct)} % de ${limite.etiqueta}`;
}

/**
 * Que el gráfico va partido, dicho antes de mirarlo. Una raya que no está a
 * la altura que le toca se lee como si la curva pasara cerca de ella, y la
 * banda existe justamente porque no pasa ni de lejos.
 */
function NotaBanda({ banda }: { banda: Limite[] }) {
  if (banda.length === 0) return null;
  const una = banda.length === 1;
  const n = (s: string) => (una ? "" : s);
  return (
    <p className="mb-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
      <b className="text-[var(--lg-on-surface)]">Eje partido:</b>{" "}
      {una ? "la raya de" : "las rayas de"}{" "}
      {juntarEtiquetas(banda.map((l) => l.etiqueta))} queda{n("n")} muy por
      encima de lo que midió la jornada, así que va{n("n")} en la banda de
      arriba, con su propia escala. Abajo la curva se ve a su tamaño; entre
      las dos cajas queda un tramo del eje sin dibujar.
    </p>
  );
}

function MargenTrazo({
  serie,
  def,
  escala,
}: {
  serie: Serie;
  def: DefTrazo;
  escala: EscalaEje;
}) {
  const alcanzado = extremoTrazo(serie, def);
  const porAbajo = serie.tipoAcumulado === "minimo";
  // En O₂ el mínimo solo se mide contra las rayas de abajo: contra el techo
  // de 23.5 salía «llegó a Máximo» con 19.5.
  const inf = serie.umbral.limiteInferior;
  const limites = def.limites.filter(
    (l) => !porAbajo || inf === null || l.valor <= inf || l.clase === "aviso",
  );
  if (alcanzado === null || limites.length === 0) return null;
  const fuera = fueraDeEscalaTrazo(serie, def, escala);
  // Si la curva cruzó, el punto rojo y su etiqueta ya dicen cuánto: la línea
  // solo haría falta para avisar de una raya que no cabe.
  if (hayCruces(serie, def.trazo) && fuera.length === 0) return null;
  return (
    <p className="mb-2 text-xs text-[var(--lg-on-surface-variant)]">
      <b className="text-[var(--lg-on-surface)]">
        {porAbajo ? "Mín" : "Máx"} {fmtValor(alcanzado)} {serie.unidad}
      </b>{" "}
      ·{" "}
      {limites
        .map((l) => margenLimite(alcanzado, l, porAbajo, serie.unidad))
        .join(" · ")}
      {fuera.length > 0 &&
        ` — ${fuera.length === 1 ? "su raya queda" : "sus rayas quedan"} fuera de esta escala; con Eje Y «Límites» se ve${fuera.length === 1 ? "" : "n"}.`}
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
  dibujados: ReturnType<typeof limitesDibujadosCombinado>;
  tema: Tema;
}) {
  const dosEjes = serie.tipoAcumulado === "twa";
  // Dónde está cada raya: en qué eje y, si se fue arriba, en qué caja.
  const donde = (izquierdo: boolean, enBanda: boolean) =>
    [
      enBanda ? "banda de arriba" : null,
      dosEjes ? `eje ${izquierdo ? "izq." : "der."}` : null,
    ]
      .filter(Boolean)
      .join(", ") || null;
  const rayas = rayasLeyenda(
    [
      ...dibujados.izquierdo.map((l) => ({ l, eje: donde(true, false) })),
      ...dibujados.bandaIzq.map((l) => ({ l, eje: donde(true, true) })),
      ...dibujados.derecho.map((l) => ({ l, eje: donde(false, false) })),
      ...dibujados.bandaDer.map((l) => ({ l, eje: donde(false, true) })),
    ].map((r) => ({ ...r, que: QUE_PASA_AHI[queDice(r.l.clase, serie)] })),
    tema,
  );
  // Sin ninguna raya, quien habla es el bloque de "no caben": repetirlo aquí
  // sería decir dos veces lo mismo justo encima del dibujo.
  if (rayas.length === 0) return null;
  return (
    <ul className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--lg-on-surface-variant)]">
      {rayas.map((r) => (
        <li key={r.clave} className="inline-flex items-center gap-1.5">
          <Muestra color={r.color} tipo={r.tipo} />
          {r.texto}
        </li>
      ))}
    </ul>
  );
}

/**
 * Alto de cada trazo solo: la lectura instantánea, la media móvil y el peor
 * valor / acumulado se ven del mismo tamaño y con el mismo zoom.
 */
const ALTO_TRAZO = 440;

/**
 * La lectura instantánea en grande, para la vista principal de la página:
 * cada lectura tal como llegó, sin promediar. Sustituye a la malla de bloques
 * de 5 min, que en reposo repetía esta misma curva (un bloque = una lectura) y
 * en las ráfagas de alarma la aplanaba: el 19.5 de O₂ salía como 19.76.
 */
export function LecturaInstantanea({
  serie,
  tema,
  escala,
}: {
  serie: Serie;
  tema: Tema;
  escala: EscalaEje;
}) {
  if (serie.puntos.length < 2)
    return (
      <Aviso tono="info">
        Hacen falta al menos dos lecturas para dibujar la curva.
      </Aviso>
    );
  const [def] = definirTrazos(serie, tema).filter((d) => d.trazo === "lectura");
  const banda = bandaDeTrazo(serie, def, escala);
  return (
    <>
      <p className="mb-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
        {def.descripcion}
      </p>
      <LeyendaTrazo serie={serie} def={def} tema={tema} escala={escala} />
      <MargenTrazo serie={serie} def={def} escala={escala} />
      <NotaBanda banda={banda} />
      <GraficoConZoom
        serie={serie}
        alto={ALTO_TRAZO + (banda.length ? ALTO_EXTRA_BANDA : 0)}
        opcion={(zoom) => opcionTrazo({ serie, def, tema, escala, zoom })}
      />
      <NotaPrueba serie={serie} />
    </>
  );
}

/**
 * Gráfico con zoom que se redibuja al soltarlo, para que la pill de PELIGRO y
 * los pines se abran hacia dentro de lo que queda a la vista: calculados sobre
 * la jornada entera, un zoom que dejaba el punto en el borde los sacaba del
 * recuadro. El zoom va atado a las lecturas: otra jornada se ve entera, y
 * cambiar de juego de límites no lo pierde.
 */
function GraficoConZoom({
  serie,
  alto,
  opcion,
}: {
  serie: Serie;
  alto: number;
  opcion: (zoom?: RangoZoom) => EChartOption;
}) {
  const [zoom, setZoom] = useState<{
    puntos: Serie["puntos"];
    rango: RangoZoom;
  }>();
  return (
    <EChart
      option={opcion(zoom?.puntos === serie.puntos ? zoom.rango : undefined)}
      alto={alto}
      onZoom={(rango) => setZoom({ puntos: serie.puntos, rango })}
    />
  );
}

const QUE_ES_PRUEBA: Record<PruebaEquipo["nombre"], string> = {
  "bump test":
    "se aplicó gas patrón al detector para comprobar que sus sensores responden",
  calibración: "se ajustaron los sensores del detector con gas patrón",
};

/**
 * Qué es la raya de la prueba, dicho una vez bajo el gráfico principal: sin
 * esto, la lectura del bump test parece la peor exposición del día.
 */
function NotaPrueba({ serie }: { serie: Serie }) {
  const pruebas = pruebasEquipo(serie);
  if (pruebas.length === 0) return null;
  const tipos = [...new Set(pruebas.map((p) => p.nombre))];
  const [unica] = pruebas;
  return (
    <p className="mt-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
      {tipos.map((nombre) => (
        <Fragment key={nombre}>
          <b className="text-[var(--lg-on-surface)]">
            {nombre === "bump test" ? "Bump test" : "Calibración"},{" "}
            {pruebas
              .filter((p) => p.nombre === nombre)
              .map((p) => hhmmss(p.t))
              .join(" y ")}
            :
          </b>{" "}
          {QUE_ES_PRUEBA[nombre]}
          {pruebas.length === 1 &&
            `; por eso marcó ${fmtValor(unica.valor)} ${serie.unidad}`}
          .{" "}
        </Fragment>
      ))}
      No es exposición: {pruebas.length === 1 ? "esa lectura" : "esas lecturas"}{" "}
      y el gas que quedó en el sensor hasta limpiarse no entran en ningún
      cálculo ni alarma.
    </p>
  );
}

/**
 * De dónde sale la jornada con la que se reparte la dosis. Sin esto el
 * porcentaje cambia de un día a otro sin motivo visible: el divisor es el
 * turno, y el turno lo pone el detector.
 */
function NotaJornada({
  serie,
  limite,
}: {
  serie: Serie;
  limite: number | null;
}) {
  if (serie.jornadaMin <= 0) return null;
  return (
    <p className="mt-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
      {serie.jornadaMin > 16 * 60 ? (
        <>
          El rango elegido cubre <b>{fmtMinutos(serie.jornadaMin)}</b>: es más
          de un turno, y el TWA se compara por jornada. La dosis se reparte
          sobre 16 h, el tope de lo que puede llamarse jornada, así que este
          porcentaje sirve de orientación. Para el informe, mira un día a la
          vez.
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
            {fmtValor(limite ?? 0)} {serie.unidad}
          </b>
          : más horas respirando lo mismo es más daño y menos tiempo para
          eliminarlo. (Factor de Brief &amp; Scala, ×
          {serie.factorJornada.toFixed(2)}.)
        </>
      ) : serie.jornadaMin < 8 * 60 ? (
        <>
          El detector midió <b>{fmtMinutos(serie.jornadaMin)}</b>, menos de 8 h,
          pero la dosis se reparte igual sobre la jornada de 8 h: así está
          escrito el límite, y repartirla sobre menos horas haría salir la
          jornada peor de lo que la norma castiga.
        </>
      ) : (
        <>
          La dosis se reparte sobre las <b>{fmtMinutos(serie.jornadaMin)}</b>{" "}
          que duró el turno, no sobre una jornada fija: sale del propio
          detector, que lo lleva puesto el trabajador de la entrada a la salida.
        </>
      )}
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
  escala,
}: {
  serie: Serie;
  tema: Tema;
  escala: EscalaEje;
}) {
  const defs = definirTrazos(serie, tema);
  const porExposicion = serie.tipoAcumulado === "twa";
  const fueraDeEscala = limitesFueraDeEscala(serie, defs, escala);
  const dibujados = limitesDibujadosCombinado(serie, defs, escala);
  const enBanda = [...dibujados.bandaIzq, ...dibujados.bandaDer];
  const porAbajo = serie.tipoAcumulado === "minimo";

  if (serie.puntos.length < 2)
    return (
      <Tarjeta titulo={`Media móvil y acumulado · ${gasLabel(serie.gas)}`}>
        <Aviso tono="info">
          Hacen falta al menos dos lecturas para dibujar la jornada.
        </Aviso>
      </Tarjeta>
    );

  // Sin tarjeta de titular: lo medido va en el aviso de arriba y el peor
  // valor ya lo dicen los indicadores; aquí repetía los dos.
  return (
    <div className="flex flex-col gap-4">
      {/* Uno por uno. La lectura instantánea no: es la vista principal del
          gráfico de arriba (`LecturaInstantanea`). */}
      {defs
        .filter((def) => def.trazo !== "lectura")
        .map((def) => (
          <Tarjeta
            key={def.trazo}
            id={idGraficoTrazo(def.trazo)}
            titulo={`${def.titulo} · ${gasLabel(serie.gas)}`}
          >
            <p className="mb-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
              {def.descripcion}
            </p>
            <LeyendaTrazo serie={serie} def={def} tema={tema} escala={escala} />
            <MargenTrazo serie={serie} def={def} escala={escala} />
            <NotaBanda banda={bandaDeTrazo(serie, def, escala)} />
            <GraficoConZoom
              serie={serie}
              alto={
                ALTO_TRAZO +
                (bandaDeTrazo(serie, def, escala).length
                  ? ALTO_EXTRA_BANDA
                  : 0)
              }
              opcion={(zoom) => opcionTrazo({ serie, def, tema, escala, zoom })}
            />
            {def.trazo === "acumulado" && porExposicion && (
              <NotaJornada serie={serie} limite={def.limite} />
            )}
          </Tarjeta>
        ))}

      {/* Y los tres juntos. */}
      <Tarjeta
        id={ID_GRAFICO_COMBINADO}
        titulo={`Los tres juntos · ${gasLabel(serie.gas)}`}
        extra={
          // Solo el TWA lleva eje propio; los demás comparten el de la izquierda.
          porExposicion ? (
            <span className="text-[12px] text-[var(--lg-on-surface-variant)]">
              Eje izquierdo: concentración · eje derecho:{" "}
              {defs[2].titulo.split(" · ")[0].toLowerCase()}
            </span>
          ) : null
        }
      >
        {/* La lectura instantánea ya no tiene tarjeta propia aquí abajo: es el
            gráfico principal. Sin decirlo, su curva azul parecía otra cosa. */}
        <p className="mb-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
          La curva azul es la misma <b>lectura instantánea</b> del gráfico de
          arriba; encima van «{defs[1].titulo}» y «{defs[2].titulo}» para
          compararlos.
        </p>
        <LeyendaCombinada serie={serie} dibujados={dibujados} tema={tema} />
        <NotaBanda banda={enBanda} />
        {fueraDeEscala.length > 0 && (
          <p className="mb-2 text-xs text-[var(--lg-on-surface-variant)]">
            <b className="text-[var(--lg-on-surface)]">Fuera de esta escala:</b>{" "}
            {fueraDeEscala
              .map(({ limite: l, alcanzado, esAcumulado }) =>
                alcanzado === null
                  ? l.etiqueta
                  : `${margenLimite(alcanzado, l, porAbajo, serie.unidad)} (${esAcumulado ? "acumulado" : l.clase === "stel" ? "STEL máx" : porAbajo ? "mín" : "máx"} ${fmtValor(alcanzado)} ${serie.unidad})`,
              )
              .join(" · ")}
            . Con Eje Y «Límites» se dibujan.
          </p>
        )}
        <GraficoConZoom
          serie={serie}
          alto={420 + (enBanda.length ? ALTO_EXTRA_BANDA : 0)}
          opcion={(zoom) =>
            opcionCombinada({ serie, tema, defs, escala, zoom })
          }
        />
        {porExposicion && (
          <p className="mt-2 text-xs text-[var(--lg-on-surface-variant)]">
            Los dos ejes tienen escalas distintas a propósito: en una jornada
            limpia el acumulado vale centésimas de lo que marca un pico, y con
            un solo eje quedaría pegado al suelo.
          </p>
        )}
        {/* Los tramos sin lecturas ya se detallan bajo el gráfico principal;
            aquí basta la franja gris. */}
      </Tarjeta>
    </div>
  );
}
