"use client";

import { Fragment, useState, type ReactNode } from "react";
import { CarruselGraficos } from "./CarruselGraficos";
import {
  EChart,
  type EChartOption,
  type RangoZoom,
} from "@/components/cerro-verde/EChart";
import type { Serie } from "@/modules/monitoreo/analisis-datos.api";
import { fmtValor, fmtMinutos, gasLabel } from "./formato";
import { COLORES, type Tema } from "./grafico";
import type {
  ClaseLimite,
  DefTrazo,
  Limite,
  ModoEscala,
  PruebaEquipo,
} from "./grafico-exposicion";
import {
  ALTO_EXTRA_BANDA,
  alarmasSueltas,
  bandaDeTrazo,
  crucesEnTramos,
  definirTrazos,
  desajusteCombinado,
  desajusteTrazo,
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
  pideInterruptor,
  pruebasEquipo,
} from "./grafico-exposicion";
import { Aviso, Tarjeta, type EscalaEje } from "./ui";
import { esDelEquipo } from "./limites";
import { serieDeJornada } from "./jornada-grafico";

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
function queDice(clase: ClaseLimite, serie: Serie): keyof typeof QUE_PASA_AHI {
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

function LeyendaRafaga({ tema }: { tema: Tema }) {
  return (
    <li className="inline-flex items-center gap-1.5">
      <span
        aria-hidden
        className="inline-block h-3 w-3 shrink-0 rounded-[2px]"
        style={{ backgroundColor: COLORES[tema].rafaga }}
      />
      Franja celeste: ráfaga de lecturas; amplía para ver sus segundos
    </li>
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
  escala: ModoEscala;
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
    nombresPrueba.length === 0 &&
    serie.rafagas.length === 0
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
      {serie.rafagas.length > 0 && <LeyendaRafaga tema={tema} />}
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
      arriba, con su propia escala. Abajo la curva se ve a su tamaño; entre las
      dos cajas queda un tramo del eje sin dibujar.
    </p>
  );
}

function MargenTrazo({
  serie,
  def,
  escala,
  conInterruptor,
}: {
  serie: Serie;
  def: DefTrazo;
  escala: ModoEscala;
  /** Si la tarjeta lleva interruptor, a él se manda y no a la barra de arriba. */
  conInterruptor: boolean;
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
        ` — ${fuera.length === 1 ? "su raya queda" : "sus rayas quedan"} fuera de esta escala; ${
          conInterruptor ? "pulsa «Proporción real»" : "con Eje Y «Límites»"
        } para ver${fuera.length === 1 ? "la" : "las"}.`}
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
  if (rayas.length === 0 && serie.rafagas.length === 0) return null;
  return (
    <ul className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--lg-on-surface-variant)]">
      {rayas.map((r) => (
        <li key={r.clave} className="inline-flex items-center gap-1.5">
          <Muestra color={r.color} tipo={r.tipo} />
          {r.texto}
        </li>
      ))}
      {serie.rafagas.length > 0 && <LeyendaRafaga tema={tema} />}
    </ul>
  );
}

/**
 * Las tres formas de encuadrar la misma jornada. No es una preferencia de
 * dibujo: cada una contesta una pregunta distinta y, cuando el límite queda
 * muy por encima de lo medido, ninguna contesta la de las otras.
 *
 * La primera es la de andar por casa y por eso es la que sale al elegir
 * «Límites» arriba: parte el eje y así enseña las dos cosas a la vez. Las
 * otras dos renuncian cada una a algo —la proporción o las rayas— a cambio
 * de enseñar mejor lo que dejan.
 */
type VistaEje = "completa" | "detalle";

const OPCIONES_VISTA: Array<[VistaEje, string, string]> = [
  [
    "completa",
    "Proporción real",
    "Un solo eje, desde cero hasta el límite. La curva sale diminuta: eso es exactamente lo lejos que estuvo la jornada del techo, sin ningún truco de escala.",
  ],
  [
    "detalle",
    "Curva ampliada",
    "El recuadro entero para la curva, sin rayas ni banda. Los límites no caben en esta escala; la tarjeta los dice con palabras.",
  ],
];

/** "12×" o "3.4×": pasadas dos cifras el número ya no se lee, se cuenta. */
function vecesTexto(v: number): string {
  return v >= 10 ? String(Math.round(v)) : v.toFixed(1);
}

/**
 * Qué encuadre usa esta tarjeta y si hay que ofrecer los dos.
 *
 * Arranca en lo que pida la barra de filtros —quien elige «Límites» quiere
 * ver los límites— y el interruptor lo mueve solo aquí: los cuatro gráficos
 * se leen por separado, y arrastrarlos todos a la vez obligaría a subir a la
 * barra cada vez que se quieren comparar dos.
 *
 * Lo elegido se guarda junto a la escala global con la que se eligió: al
 * cambiarla arriba la tarjeta vuelve a obedecerla, en vez de quedarse en un
 * botón que se pulsó hace rato para otra cosa.
 */
function useVistaEje(escala: EscalaEje, desajuste: number) {
  const [elegido, setElegido] = useState<{
    escala: EscalaEje;
    vista: VistaEje;
  }>();
  const vista: VistaEje =
    elegido?.escala === escala
      ? elegido.vista
      : escala === "limites"
        ? "completa"
        : "detalle";
  const conInterruptor = pideInterruptor(desajuste);
  return {
    conInterruptor,
    desajuste,
    vista,
    elegir: (v: VistaEje) => setElegido({ escala, vista: v }),
    // Sin interruptor no hay nada que decidir: manda la barra de filtros.
    modo: (!conInterruptor
      ? escala
      : vista === "completa"
        ? "limitesPlanos"
        : escala === "limites"
          ? "datos"
          : escala) as ModoEscala,
  };
}

type Vista = ReturnType<typeof useVistaEje>;

/**
 * El interruptor, en las tarjetas donde un solo encuadre no llega. Va pegado
 * al gráfico y no en la cabecera: la pregunta "¿y por qué no veo el límite?"
 * se hace mirando el recuadro.
 */
function InterruptorVista({ vista }: { vista: Vista }) {
  if (!vista.conInterruptor) return null;
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--lg-on-surface-variant)]">
      <span>
        El límite queda hasta{" "}
        <b className="text-[var(--lg-on-surface)]">
          {vecesTexto(vista.desajuste)}× por encima
        </b>{" "}
        de lo medido. Cómo encuadrarlo:
      </span>
      <span
        role="radiogroup"
        aria-label="Encuadre del eje"
        className="inline-flex rounded-md bg-[var(--lg-overlay-soft)] p-0.5"
      >
        {OPCIONES_VISTA.map(([v, etiqueta, ayuda]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={vista.vista === v}
            title={ayuda}
            onClick={() => vista.elegir(v)}
            className={`rounded px-2 py-0.5 transition-colors ${
              vista.vista === v
                ? "bg-[var(--lg-surface-container-highest)] font-semibold text-[var(--lg-on-surface)] shadow-sm"
                : "hover:text-[var(--lg-on-surface)]"
            }`}
          >
            {etiqueta}
          </button>
        ))}
      </span>
    </div>
  );
}

/**
 * Alto de cada trazo solo: la lectura instantánea, la media móvil y el peor
 * valor / acumulado se ven del mismo tamaño y con el mismo zoom.
 */
const ALTO_TRAZO = 440;

/**
 * Lo que crece el recuadro en la vista ampliada. La curva ya se ve a su
 * tamaño por la escala; esto es para que la forma —una subida de 0.2 ppm en
 * diez minutos— tenga píxeles donde dibujarse.
 */
const ALTO_EXTRA_DETALLE = 60;

/** Alto del recuadro: la banda y la vista ampliada nunca coinciden. */
function altoGrafico(base: number, vista: Vista, banda: Limite[]): number {
  if (banda.length > 0) return base + ALTO_EXTRA_BANDA;
  return (
    base +
    (vista.conInterruptor && vista.vista === "detalle" ? ALTO_EXTRA_DETALLE : 0)
  );
}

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
  const [def] = definirTrazos(serie, tema).filter((d) => d.trazo === "lectura");
  const vista = useVistaEje(escala, desajusteTrazo(serie, def));
  if (serie.puntos.length < 2)
    return (
      <Aviso tono="info">
        Hacen falta al menos dos lecturas para dibujar la curva.
      </Aviso>
    );
  const banda = bandaDeTrazo(serie, def, vista.modo);
  return (
    <>
      <p className="mb-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
        {def.descripcion}
      </p>
      <LeyendaTrazo serie={serie} def={def} tema={tema} escala={vista.modo} />
      <MargenTrazo
        serie={serie}
        def={def}
        escala={vista.modo}
        conInterruptor={vista.conInterruptor}
      />
      <NotaBanda banda={banda} />
      <InterruptorVista vista={vista} />
      <GraficoConZoom
        serie={serie}
        alto={altoGrafico(ALTO_TRAZO, vista, banda)}
        opcion={(zoom) =>
          opcionTrazo({ serie, def, tema, escala: vista.modo, zoom })
        }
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
          de un turno, y el TWA se compara por jornada. El valor es el del día
          de mayor dosis, repartida sobre las{" "}
          <b>{fmtMinutos(serie.jornadaHoras * 60)}</b> de ese día, y el
          acumulado vuelve a cero cada día. Da lo mismo que consultando ese día
          solo.
        </>
      ) : serie.factorJornada < 1 && serie.twaNorma !== null ? (
        <>
          El límite de{" "}
          <b>
            {fmtValor(serie.twaNorma)} {serie.unidad}
          </b>{" "}
          está escrito para una jornada de 8 h. Este turno duró{" "}
          <b>{fmtMinutos(serie.jornadaHoras * 60)}</b>, así que baja a{" "}
          <b>
            {fmtValor(limite ?? 0)} {serie.unidad}
          </b>
          : más horas respirando lo mismo es más daño y menos tiempo para
          eliminarlo. (Factor de Brief &amp; Scala, ×
          {serie.factorJornada.toFixed(2)}.)
        </>
      ) : serie.horasReparto > serie.jornadaHoras ? (
        <>
          El Excel trae <b>{fmtMinutos(serie.jornadaHoras * 60)}</b>, menos de 8
          h, y la dosis se reparte igual sobre 8 h: el límite es un promedio de
          8 h, y el resto del turno sin lecturas cuenta como cero. Repartirla
          sobre menos horas daría una concentración más alta de la que mide la
          norma.
        </>
      ) : (
        <>
          La dosis se reparte sobre las{" "}
          <b>{fmtMinutos(serie.jornadaHoras * 60)}</b> que duró el turno, no
          sobre una jornada fija: sale del propio detector, que lo lleva puesto
          el trabajador de la entrada a la salida.
        </>
      )}
    </p>
  );
}

/**
 * Una tarjeta de trazo suelto: la media móvil o el acumulado, con su
 * interruptor de encuadre propio. Es un componente y no un trozo del bucle
 * porque cada tarjeta recuerda por su cuenta con qué escala se está mirando.
 */
function TarjetaTrazo({
  serie,
  def,
  tema,
  escala,
  porExposicion,
}: {
  serie: Serie;
  def: DefTrazo;
  tema: Tema;
  escala: EscalaEje;
  porExposicion: boolean;
}) {
  const vista = useVistaEje(escala, desajusteTrazo(serie, def));
  const banda = bandaDeTrazo(serie, def, vista.modo);
  // STEL y TWA no bajan de 0 (los negativos del sensor no restan exposición):
  // un trazo en 0 toda la jornada no tiene curva, solo una raya pegada al suelo.
  if (porExposicion && extremoTrazo(serie, def) === 0)
    return (
      <Tarjeta
        id={idGraficoTrazo(def.trazo)}
        titulo={`${def.titulo} · ${gasLabel(serie.gas)}`}
      >
        <p className="text-sm text-[var(--lg-on-surface)]">
          <b>0 {serie.unidad}</b> durante toda la jornada: sin exposición, no
          hay curva que dibujar.
          {def.limite !== null &&
            ` Límite: ${fmtValor(def.limite)} ${serie.unidad}.`}
        </p>
      </Tarjeta>
    );
  return (
    <Tarjeta
      id={idGraficoTrazo(def.trazo)}
      titulo={`${def.titulo} · ${gasLabel(serie.gas)}`}
    >
      <p className="mb-2 text-xs leading-relaxed text-[var(--lg-on-surface-variant)]">
        {def.descripcion}
      </p>
      <LeyendaTrazo serie={serie} def={def} tema={tema} escala={vista.modo} />
      <MargenTrazo
        serie={serie}
        def={def}
        escala={vista.modo}
        conInterruptor={vista.conInterruptor}
      />
      <NotaBanda banda={banda} />
      <InterruptorVista vista={vista} />
      <GraficoConZoom
        serie={serie}
        alto={altoGrafico(ALTO_TRAZO, vista, banda)}
        opcion={(zoom) =>
          opcionTrazo({ serie, def, tema, escala: vista.modo, zoom })
        }
      />
      {def.trazo === "acumulado" && porExposicion && (
        <NotaJornada serie={serie} limite={def.limite} />
      )}
    </Tarjeta>
  );
}

/** Alto de «Los tres juntos»: tres curvas en el mismo recuadro. */
const ALTO_COMBINADO = 420;

/**
 * Los tres trazos superpuestos, con su propio interruptor. El de aquí no
 * sigue a los de arriba a propósito: esta tarjeta es la que se lleva al
 * informe, y la escala con la que se exporta se elige mirándola a ella.
 */
function TarjetaCombinada({
  serie,
  defs,
  tema,
  escala,
}: {
  serie: Serie;
  defs: DefTrazo[];
  tema: Tema;
  escala: EscalaEje;
}) {
  const vista = useVistaEje(escala, desajusteCombinado(serie, defs));
  const porExposicion = serie.tipoAcumulado === "twa";
  const porAbajo = serie.tipoAcumulado === "minimo";
  const fueraDeEscala = limitesFueraDeEscala(serie, defs, vista.modo);
  const dibujados = limitesDibujadosCombinado(serie, defs, vista.modo);
  const enBanda = [...dibujados.bandaIzq, ...dibujados.bandaDer];
  return (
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
          .{" "}
          {vista.conInterruptor
            ? "Pulsa «Proporción real» para dibujarlas."
            : "Con Eje Y «Límites» se dibujan."}
        </p>
      )}
      <InterruptorVista vista={vista} />
      <GraficoConZoom
        serie={serie}
        alto={altoGrafico(ALTO_COMBINADO, vista, enBanda)}
        opcion={(zoom) =>
          opcionCombinada({ serie, tema, defs, escala: vista.modo, zoom })
        }
      />
      {porExposicion && (
        <p className="mt-2 text-xs text-[var(--lg-on-surface-variant)]">
          Los dos ejes tienen escalas distintas a propósito: en una jornada
          limpia el acumulado vale centésimas de lo que marca un pico, y con un
          solo eje quedaría pegado al suelo.
        </p>
      )}
      {/* Los tramos sin lecturas ya se detallan bajo el gráfico principal;
          aquí basta la franja gris. */}
    </Tarjeta>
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
  principal,
}: {
  serie: Serie;
  tema: Tema;
  escala: EscalaEje;
  principal?: ReactNode;
}) {
  const [fecha, setFecha] = useState("");
  const jornadas = serie.tipoAcumulado === "twa" ? (serie.jornadas ?? []) : [];
  const elegida =
    jornadas.find((j) => j.fecha === fecha) ??
    jornadas.find((j) => j.fecha === serie.exposicion.twa?.fecha) ??
    jornadas[0];
  const vista =
    jornadas.length > 1 && elegida ? serieDeJornada(serie, elegida) : serie;
  return (
    <div className="flex flex-col gap-3">
      {jornadas.length > 1 && elegida && (
        <label className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--lg-on-surface)]">
          Jornada del gráfico · día calendario del detector
          <select
            aria-label="Jornada del gráfico"
            value={elegida.fecha}
            onChange={(e) => setFecha(e.target.value)}
            className="rounded-md border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] px-3 py-2"
          >
            {jornadas.map((j) => (
              <option key={j.fecha} value={j.fecha}>
                {j.fecha} · {fmtMinutos(j.jornadaMin)}
              </option>
            ))}
          </select>
        </label>
      )}
      <GraficosDeJornada
        key={`${serie.equipo}:${serie.gas}:${elegida?.fecha ?? "rango"}`}
        serie={vista}
        tema={tema}
        escala={escala}
        principal={principal}
      />
    </div>
  );
}

function GraficosDeJornada({
  serie,
  tema,
  escala,
  principal,
}: {
  serie: Serie;
  tema: Tema;
  escala: EscalaEje;
  principal?: ReactNode;
}) {
  const defs = definirTrazos(serie, tema);
  const porExposicion = serie.tipoAcumulado === "twa";

  if (serie.puntos.length < 2)
    return (
      <div className="space-y-3">
        {principal}
        <Tarjeta titulo={`Media móvil y acumulado · ${gasLabel(serie.gas)}`}>
          <Aviso tono="info">
            Hacen falta al menos dos lecturas para dibujar la jornada.
          </Aviso>
        </Tarjeta>
      </div>
    );

  // Sin tarjeta de titular: lo medido va en el aviso de arriba y el peor
  // valor ya lo dicen los indicadores; aquí repetía los dos.
  return (
    <CarruselGraficos
      items={[
        ...(principal
          ? [
              {
                id: idGraficoTrazo("lectura"),
                titulo: "Lecturas",
                contenido: principal,
              },
            ]
          : []),
        ...defs
          .filter((def) => def.trazo !== "lectura")
          .map((def) => ({
            id: idGraficoTrazo(def.trazo),
            titulo: def.titulo,
            contenido: (
              <TarjetaTrazo
                serie={serie}
                def={def}
                tema={tema}
                escala={escala}
                porExposicion={porExposicion}
              />
            ),
          })),
        {
          id: ID_GRAFICO_COMBINADO,
          titulo: "Comparar trazos",
          contenido: (
            <TarjetaCombinada
              serie={serie}
              defs={defs}
              tema={tema}
              escala={escala}
            />
          ),
        },
      ]}
    />
  );
}
