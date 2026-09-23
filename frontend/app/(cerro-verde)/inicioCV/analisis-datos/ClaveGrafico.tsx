"use client";

import type { Umbral } from "@/modules/monitoreo/analisis-datos.api";
import { COLOR_MINIMO, COLOR_PELIGRO, COLOR_PICO } from "./marcadores";
import { COLORES, type Nivel, type Tema } from "./grafico";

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

/** Qué significa cada color y trazo del gráfico, con los mismos colores del tema. */
export function ClaveGrafico({
  nivel,
  theme,
  umbral,
  aplicaExposicion,
}: {
  nivel: Nivel;
  theme: Tema;
  umbral: Umbral;
  aplicaExposicion: boolean;
}) {
  const c = COLORES[theme];
  const conBanda = nivel !== "intervalo";
  const hayLimites =
    umbral.limiteInferior !== null || umbral.limiteSuperior !== null;
  const items: Array<{ muestra: React.ReactNode; texto: string }> = [
    {
      muestra: <Muestra tipo="linea" color={c.promedio} />,
      texto: conBanda
        ? "Promedio de cada hora"
        : "Concentración por intervalo de 5 min (12 por hora)",
    },
  ];
  if (conBanda)
    items.push({
      muestra: <Muestra tipo="area" color={c.rango} borde={c.rangoLeyenda} />,
      texto: "Rango mín–máx de cada hora",
    });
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
  if (hayLimites)
    items.push({
      muestra: <Muestra tipo="punto" color={COLOR_PELIGRO} />,
      texto: `${conBanda ? "Hora" : "Intervalo"} fuera de límite en rojo; el más crítico con etiqueta ⚠ PELIGRO`,
    });
  if (hayLimites)
    items.push({
      muestra: <Muestra tipo="punteada" color={c.exposicion} />,
      texto:
        "Acción: punto de ajuste de la alarma baja; si queda fuera del eje se indica en el borde con ↑/↓",
    });
  if (umbral.evacuacion !== null)
    items.push({
      muestra: <Muestra tipo="punteada" color={c.limite} />,
      texto: "Evacuación: alarma alta, se retira a quien no lleve EPP",
    });
  if (umbral.holgura !== null)
    items.push({
      muestra: <Muestra tipo="punteada" color={c.eje} />,
      texto: "Aviso: margen previo al punto de ajuste",
    });
  if (umbral.stel !== null || umbral.twa !== null)
    items.push({
      muestra: <Muestra tipo="punteada" color={c.exposicion} />,
      texto: "STEL / TWA de referencia (límite)",
    });
  if (aplicaExposicion)
    items.push({
      muestra: (
        <Muestra tipo="area" color={c.exposicion} borde={c.exposicion} />
      ),
      texto:
        "Ventana medida: cuarto de hora del STEL y día del TWA, con su valor",
    });
  if (hayLimites)
    items.push({
      muestra: <Muestra tipo="area" color={c.fueraLimite} borde={c.limite} />,
      texto: "Zona fuera de límite (tinte rojo)",
    });
  items.push({
    muestra: <Muestra tipo="area" color={c.hueco} borde={c.grid} />,
    texto:
      "Periodo sin medición (⋯ en el eje); la duración sale al pasar el cursor",
  });
  items.push({
    muestra: <Muestra tipo="raya" color={c.eje} />,
    texto: "Cambio de día (la fecha va en el eje)",
  });
  return (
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
  );
}
