"use client";

import type {
  EstadoGas,
  SerieDisponible,
} from "@/modules/monitoreo/analisis-datos.api";
import { ORIGEN, fmtEntero, fmtHora, gasLabel } from "./formato";
import { inputCls, labelCls, type EleccionEje, type EscalaEje } from "./ui";

/** Valor, etiqueta, para qué sirve (visible) y detalle (tooltip). */
const ESCALAS: Array<[EleccionEje, string, string, string]> = [
  [
    "auto",
    "Auto",
    "elige por gas",
    "Dibuja los límites si el gas llegó al 30 % del más bajo; si estuvo más lejos, ajusta el eje al dato para que la curva no quede pegada al suelo",
  ],
  [
    "limites",
    "Límites",
    "para reportar: el límite se ve junto a la lectura",
    "El eje llega hasta todos los límites del gas, en los cuatro gráficos. Si la jornada estuvo lejos del límite, la curva queda pegada al suelo: eso es lo que muestra",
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
    "para investigar: subidas y bajadas pequeñas",
    "El eje se acerca a la franja donde está casi todo el dato; las lecturas fuera de límite siempre entran en el eje y lo que quede fuera se avisa en el borde",
  ],
];

/** " · ⚠ 1 h fuera" si el gas tuvo horas fuera de límite en el rango. */
function avisoGas(estados: EstadoGas[], gas: string): string {
  const h = estados.find((e) => e.gas === gas)?.horasFuera ?? 0;
  return h > 0 ? ` · ⚠ ${h} h fuera` : "";
}

/** Equipo · gas · desde · hasta (fecha y hora al segundo) en una fila; origen y resumen como texto secundario. */
export function BarraFiltros({
  equipos,
  gases,
  estadosGas = [],
  equipo,
  gas,
  desde,
  hasta,
  serieActual,
  escala,
  escalaResuelta,
  autoPorEquipo = false,
  onEquipo,
  onGas,
  onDesde,
  onHasta,
  onEscala,
}: {
  equipos: SerieDisponible[];
  gases: SerieDisponible[];
  /** Para marcar con ⚠ en el selector los gases con horas fuera de límite. */
  estadosGas?: EstadoGas[];
  equipo: string;
  gas: string;
  desde: string;
  hasta: string;
  serieActual: SerieDisponible | null;
  escala: EleccionEje;
  /** Lo que resolvió "auto" para el gas actual. */
  escalaResuelta: EscalaEje;
  /** "Auto" dibuja los límites porque se miran los que trae el equipo. */
  autoPorEquipo?: boolean;
  onEquipo: (v: string) => void;
  onGas: (v: string) => void;
  onDesde: (v: string) => void;
  onHasta: (v: string) => void;
  onEscala: (v: EleccionEje) => void;
}) {
  const origen = ORIGEN[serieActual?.origen ?? "blackline"];
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className={labelCls}>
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
        <label className={labelCls}>
          Gas
          <select
            className={inputCls}
            value={gas}
            onChange={(e) => onGas(e.target.value)}
          >
            {gases.map((s) => (
              <option key={s.gas} value={s.gas}>
                {gasLabel(s.gas)} · {fmtEntero(s.lecturas)} lecturas
                {avisoGas(estadosGas, s.gas)}
              </option>
            ))}
          </select>
        </label>
        {/* Sin filtro, los campos muestran la primera y la última lectura
            de la serie, al segundo: en una jornada de Blackline coinciden con
            el encendido y el apagado del Device Log. Vaciar uno vuelve a ese
            extremo. */}
        <label className={labelCls} title="Primera lectura del detector">
          Desde
          <input
            type="datetime-local"
            step={1}
            className={inputCls}
            value={desde || (serieActual?.desde.slice(0, 19) ?? "")}
            min={serieActual?.desde.slice(0, 19)}
            max={hasta || serieActual?.hasta.slice(0, 19)}
            onChange={(e) => onDesde(e.target.value)}
          />
        </label>
        <label className={labelCls} title="Última lectura del detector">
          Hasta
          <input
            type="datetime-local"
            step={1}
            className={inputCls}
            value={hasta || (serieActual?.hasta.slice(0, 19) ?? "")}
            min={desde || serieActual?.desde.slice(0, 19)}
            max={serieActual?.hasta.slice(0, 19)}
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
              {escala === "auto"
                ? autoPorEquipo
                  ? "con los límites del equipo, el eje llega hasta ellos para compararlos"
                  : escalaResuelta === "limites"
                    ? "elige por gas: este llegó cerca del límite, se dibujan los límites"
                    : "elige por gas: este estuvo lejos del límite, el eje se ajusta al dato"
                : ESCALAS.find(([v]) => v === escala)?.[2]}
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
