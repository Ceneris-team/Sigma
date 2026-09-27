"use client";

import {
  COLOR_MINIMO,
  COLOR_PELIGRO,
  COLOR_PICO,
  TINTE_TRAMO_PELIGRO,
} from "./marcadores";
import {
  COLORES,
  type ElementosGrafico,
  type Nivel,
  type Tema,
} from "./grafico";
import type { EscalaEje } from "./ui";

/**
 * Qué mira el eje Y y por qué el gráfico sale así. El mismo dato cambia de
 * forma con la escala, y quien lo lee necesita saber si la curva es chata
 * porque no pasó nada o porque el eje llega hasta el umbral.
 */
function textoEje(escala: EscalaEje, e: ElementosGrafico): string {
  if (escala === "variacion")
    return "Eje Y · Variación — el eje se acerca a la franja donde está casi todo el dato, para ver subidas y bajadas pequeñas. Si el máximo o el mínimo quedan fuera del eje, se avisan en el borde con ↑/↓.";
  const algunLimiteDentro =
    e.accionMin || e.accionMax || e.evacuacion || e.aviso || e.stelTwa;
  if (escala === "limites" && algunLimiteDentro)
    return "Eje Y · Límites — el eje llega hasta los límites del gas, así que la curva se ve plana y abajo: ese espacio vacío es lo que faltó para llegar al límite.";
  // El eje se pidió "hasta los límites" pero ninguno cupo: estirarlo tanto
  // habría dejado la curva pegada al suelo. Decirlo, en vez de prometer una
  // raya que no está.
  if (escala === "limites" && e.limitesEnElBorde)
    return "Eje Y · Límites — los límites de este gas quedan tan por encima de lo medido que estirar el eje hasta ellos dejaría la curva pegada al suelo. Siguen vigentes: van anunciados con ↑/↓ en el borde, no como raya dentro del recuadro.";
  return "Eje Y · Datos — el eje se ajusta solo a lo medido: la curva llena la pantalla y los límites que quedan lejos no salen.";
}

/**
 * Qué es este gráfico, en una frase que se lee sin desplegar nada: qué
 * representa cada punto y qué consecuencia tiene al compararlo con los
 * indicadores. Va arriba del gráfico, como en los trazos de la jornada.
 */
export function textoVista(conBanda: boolean): string {
  return conBanda
    ? "Cómo se movió el gas en el rango elegido, resumido hora a hora: cada punto es el promedio de esa hora y la banda gris va de su lectura más baja a la más alta. Un pico de segundos aparece solo como un ensanche de la banda de su hora; su hora exacta está en la lectura instantánea."
    : "Cómo se movió el gas en el rango elegido, resumido en bloques de 5 minutos: cada punto es el promedio de ese bloque. El detector no mide cada 5 minutos —ese es su ritmo en reposo, y durante una alarma baja a una lectura cada 10 segundos—, así que un bloque puede contener muchas lecturas. Ninguna se pierde: el bloque se marca en rojo si alguna de ellas cruzó el límite, aunque el promedio no lo cruce, y al pasar el cursor salen la más baja y la más alta con su hora exacta.";
}

/** Muestra de color/trazo para la clave. */
function Muestra({
  tipo,
  color,
  borde,
}: {
  tipo: "linea" | "pin" | "punto" | "raya" | "punteada" | "area";
  color: string;
  borde?: string;
}) {
  switch (tipo) {
    case "linea":
      return (
        <span
          className="inline-block h-0.5 w-5 rounded"
          style={{ background: color }}
        />
      );
    case "punteada":
      return (
        <span
          className="inline-block w-5 border-t-2 border-dashed"
          style={{ borderColor: color }}
        />
      );
    case "raya":
      return (
        <span
          className="inline-block h-4 w-0.5"
          style={{ background: color, opacity: 0.5 }}
        />
      );
    case "pin":
      return (
        <span
          className="inline-block h-3 w-3 rounded-full rounded-bl-none"
          style={{ background: color, transform: "rotate(-45deg)" }}
        />
      );
    case "punto":
      return (
        <span
          className="inline-block h-2.5 w-2.5 rounded-full"
          style={{ background: color }}
        />
      );
    case "area":
      return (
        <span
          className="inline-block h-3 w-5 rounded-sm border"
          style={{ background: color, borderColor: borde ?? color }}
        />
      );
  }
}

/**
 * Qué significa cada color y trazo del gráfico, con los mismos colores del
 * tema. Cada entrada se muestra solo si su elemento está realmente dibujado:
 * una clave que nombra rayas ausentes se lee como que el gráfico las perdió.
 */
export function ClaveGrafico({
  nivel,
  theme,
  escala,
  elementos,
}: {
  nivel: Nivel;
  theme: Tema;
  escala: EscalaEje;
  elementos: ElementosGrafico;
}) {
  const c = COLORES[theme];
  const conBanda = nivel !== "intervalo";
  const e = elementos;
  const items: Array<{ muestra: React.ReactNode; texto: string }> = [
    {
      muestra: <Muestra tipo="linea" color={c.promedio} />,
      texto: conBanda
        ? "Promedio de cada hora"
        : "Promedio de cada bloque de 5 min",
    },
  ];
  if (conBanda)
    items.push({
      muestra: <Muestra tipo="area" color={c.rango} borde={c.rangoLeyenda} />,
      texto: "Rango mín–máx de cada hora",
    });
  if (e.pines)
    items.push(
      {
        muestra: <Muestra tipo="pin" color={COLOR_PICO} />,
        texto: "▲ Máx: máximo del rango visible",
      },
      {
        muestra: <Muestra tipo="pin" color={COLOR_MINIMO} />,
        texto: "▼ Mín: mínimo del rango visible",
      },
    );
  if (e.flechasExtremos)
    items.push({
      muestra: <Muestra tipo="pin" color={COLOR_PICO} />,
      texto:
        "◀ ▶ Máx/Mín del periodo fuera del zoom: la flecha indica hacia dónde mover la vista",
    });
  if (e.extremosEnElBorde)
    items.push({
      muestra: <Muestra tipo="punteada" color={COLOR_PICO} />,
      texto:
        "Máx/Mín ↑↓ en el borde izquierdo: el extremo del periodo no cabe en el eje",
    });
  if (e.peligro)
    items.push(
      e.peligroEnTramos
        ? {
            muestra: <Muestra tipo="punto" color={COLOR_PELIGRO} />,
            texto:
              "⚠ PELIGRO parpadeante: el punto más crítico; la etiqueta dice cuántos hay y entre qué horas",
          }
        : {
            muestra: <Muestra tipo="punto" color={COLOR_PELIGRO} />,
            texto: `${conBanda ? "Hora" : "Intervalo"} fuera de límite en rojo; el más crítico con etiqueta ⚠ PELIGRO`,
          },
    );
  if (e.peligro && e.peligroEnTramos)
    items.push({
      muestra: (
        <Muestra
          tipo="area"
          color={TINTE_TRAMO_PELIGRO}
          borde={COLOR_PELIGRO}
        />
      ),
      texto: "Franja roja vertical: tramo con lecturas fuera de límite",
    });
  if (e.aviso)
    items.push({
      muestra: <Muestra tipo="punteada" color={c.eje} />,
      texto: "Aviso: margen previo al punto de ajuste",
    });
  if (e.accionMin)
    items.push({
      muestra: <Muestra tipo="punteada" color={c.exposicion} />,
      texto: e.minimoDelEstandar
        ? "Estándar mín.: el export no trae un mínimo, así que se dibuja el de la mina"
        : e.limitesDelEquipo
          ? "Equipo · Low Limit (mín.): mínimo que declara el export"
          : "Acción mín.: punto de ajuste de la alarma baja",
    });
  if (e.accionMax)
    items.push({
      muestra: <Muestra tipo="punteada" color={c.exposicion} />,
      texto: e.limitesDelEquipo
        ? "Equipo: la raya más baja del export (su columna, y si dice ser mín. o máx., va en la raya)"
        : "Acción máx.: punto de ajuste de la alarma alta",
    });
  if (e.evacuacion)
    items.push({
      muestra: <Muestra tipo="punteada" color={c.limite} />,
      texto: e.limitesDelEquipo
        ? "Equipo, en rojo: la raya más alta del export"
        : "Evacuación: alarma alta, se retira a quien no lleve EPP",
    });
  if (e.stelTwa)
    items.push({
      muestra: <Muestra tipo="punteada" color={c.exposicion} />,
      texto: e.limitesDelEquipo
        ? "STEL / TWA Limit del export"
        : "STEL / TWA de referencia (límite)",
    });
  // Los límites que no cupieron sí dejan rastro: la raya del borde con ↑/↓.
  // Es lo único que se puede cruzar sin que signifique nada, así que se dice.
  if (e.limitesEnElBorde)
    items.push({
      muestra: <Muestra tipo="punteada" color={c.limite} />,
      texto:
        "Límites ↑↓ pegados al borde: siguen vigentes, pero quedan fuera del eje y esa raya no es el límite",
    });
  if (e.ventanasExposicion)
    items.push({
      muestra: (
        <Muestra tipo="area" color={c.exposicion} borde={c.exposicion} />
      ),
      texto:
        "Ventana medida: cuarto de hora del STEL y día del TWA, con su valor",
    });
  if (e.limitesInvertidos)
    items.push({
      muestra: (
        <Muestra tipo="area" color={c.invertido} borde={c.invertidoBorde} />
      ),
      texto:
        "Franja violeta: el export trae el mínimo (Low Limit) por encima del máximo (High Limit); ninguna lectura cumple los dos",
    });
  if (e.zonaFueraLimite)
    items.push({
      muestra: <Muestra tipo="area" color={c.fueraLimite} borde={c.limite} />,
      texto: "Zona fuera de límite (tinte rojo)",
    });
  if (e.huecos)
    items.push({
      muestra: <Muestra tipo="area" color={c.hueco} borde={c.grid} />,
      texto:
        "Periodo sin medición (⋯ en el eje); la duración sale al pasar el cursor",
    });
  if (e.cambioDeDia)
    items.push({
      muestra: <Muestra tipo="raya" color={c.eje} />,
      texto: "Cambio de día (la fecha va en el eje)",
    });
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-col gap-1 text-[11px] text-[var(--lg-on-surface-variant)]">
        <p>{textoEje(escala, e)}</p>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[11px] text-[var(--lg-on-surface-variant)]">
        {items.map((i) => (
          <li key={i.texto} className="inline-flex items-center gap-2">
            <span className="inline-flex w-5 items-center justify-center">
              {i.muestra}
            </span>
            {i.texto}
          </li>
        ))}
      </ul>
    </div>
  );
}
