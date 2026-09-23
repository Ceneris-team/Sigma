"use client";

import type { SerieDisponible } from "@/modules/monitoreo/analisis-datos.api";
import { ORIGEN, fmtEntero, fmtHora, gasLabel } from "./formato";
import { inputCls, labelCls, type EscalaEje } from "./ui";

/** Valor, etiqueta, para qué sirve (visible) y detalle (tooltip). */
const ESCALAS: Array<[EscalaEje, string, string, string]> = [
  [
    "limites",
    "Límites",
    "para reportar: el umbral se ve junto a la lectura",
    "El eje abarca el dato y los límites del gas. Un límite tan lejano que aplastaría la serie no se dibuja: se anuncia en el borde con ↑/↓",
  ],
  [
    "datos",
    "Datos",
    "para comparar: manda la forma de la curva",
    "El eje se ajusta solo al dato medido, sin límites que estiren la vista",
  ],
  [
    "variacion",
    "Variación",
    "para investigar: deriva, escalones y ruido del sensor",
    "Amplía el grueso del dato para ver subidas y caídas pequeñas; las lecturas fuera de límite siempre entran en el eje y el resto se anuncia en el borde",
  ],
];

/** Equipo · gas · desde · hasta en una fila; origen y resumen como texto secundario. */
export function BarraFiltros({
  equipos,
  gases,
  equipo,
  gas,
  desde,
  hasta,
  serieActual,
  escala,
  onEquipo,
  onGas,
  onDesde,
  onHasta,
  onEscala,
}: {
  equipos: SerieDisponible[];
  gases: SerieDisponible[];
  equipo: string;
  gas: string;
  desde: string;
  hasta: string;
  serieActual: SerieDisponible | null;
  escala: EscalaEje;
  onEquipo: (v: string) => void;
  onGas: (v: string) => void;
  onDesde: (v: string) => void;
  onHasta: (v: string) => void;
  onEscala: (v: EscalaEje) => void;
}) {
  const origen = ORIGEN[serieActual?.origen ?? "blackline"];
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <label className={`${labelCls} md:col-span-2`}>
          Equipo
          <select
            className={inputCls}
            value={equipo}
            onChange={(e) => onEquipo(e.target.value)}
          >
            {equipos.map((s) => (
              <option key={s.equipo} value={s.equipo}>
                {s.equipo}
                {s.usuario && s.usuario !== s.equipo ? ` · ${s.usuario}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className={`${labelCls} md:col-span-2`}>
          Gas
          <select
            className={inputCls}
            value={gas}
            onChange={(e) => onGas(e.target.value)}
          >
            {gases.map((s) => (
              <option key={s.gas} value={s.gas}>
                {gasLabel(s.gas)} · {fmtEntero(s.lecturas)} lecturas
              </option>
            ))}
          </select>
        </label>
        {/* Sin filtro, los campos muestran el rango completo de la serie;
            vaciar uno vuelve a ese extremo. */}
        <label className={labelCls}>
          Desde
          <input
            type="date"
            className={inputCls}
            value={desde || (serieActual?.desde.slice(0, 10) ?? "")}
            min={serieActual?.desde.slice(0, 10)}
            max={hasta || serieActual?.hasta.slice(0, 10)}
            onChange={(e) => onDesde(e.target.value)}
          />
        </label>
        <label className={labelCls}>
          Hasta
          <input
            type="date"
            className={inputCls}
            value={hasta || (serieActual?.hasta.slice(0, 10) ?? "")}
            min={desde || serieActual?.desde.slice(0, 10)}
            max={serieActual?.hasta.slice(0, 10)}
            onChange={(e) => onHasta(e.target.value)}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px] text-[var(--lg-on-surface-variant)]">
        {serieActual && (
          <span title={origen.detalle}>
            {origen.nombre} · lectura cada {origen.cadenciaMin} min · malla 5
            min · {fmtEntero(serieActual.lecturas)} lecturas,{" "}
            {fmtHora(serieActual.desde)} – {fmtHora(serieActual.hasta)}
          </span>
        )}
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            Eje Y:
            <span
              role="radiogroup"
              className="inline-flex rounded-md bg-[var(--lg-overlay-soft)] p-0.5"
            >
              {ESCALAS.map(([v, etiqueta, , ayuda]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={escala === v}
                  title={ayuda}
                  onClick={() => onEscala(v)}
                  className={`rounded px-2 py-0.5 transition-colors ${
                    escala === v
                      ? "bg-[var(--lg-surface-container-highest)] font-semibold text-[var(--lg-on-surface)] shadow-sm"
                      : "hover:text-[var(--lg-on-surface)]"
                  }`}
                >
                  {etiqueta}
                </button>
              ))}
            </span>
            <span className="text-[var(--lg-on-surface-variant)]">
              {ESCALAS.find(([v]) => v === escala)?.[2]}
            </span>
          </span>
          {(desde || hasta) && (
            <button
              type="button"
              className="underline underline-offset-2 hover:text-[var(--lg-on-surface)]"
              onClick={() => {
                onDesde("");
                onHasta("");
              }}
            >
              Quitar fechas
            </button>
          )}
        </span>
      </div>
    </div>
  );
}
