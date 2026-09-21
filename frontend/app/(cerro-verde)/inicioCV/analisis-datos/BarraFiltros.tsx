"use client";

import type { SerieDisponible } from "@/modules/monitoreo/analisis-datos.api";
import { ORIGEN, fmtEntero, fmtHora, gasLabel } from "./formato";
import { inputCls, labelCls, type EscalaEje } from "./ui";

const ESCALAS: Array<[EscalaEje, string, string]> = [
  ["limites", "Límites", "El eje abarca el dato y los límites del gas"],
  ["datos", "Datos", "El eje se ajusta solo al dato medido"],
  [
    "variacion",
    "Variación",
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
  verLecturas,
  mostrarVerLecturas,
  onEquipo,
  onGas,
  onDesde,
  onHasta,
  onEscala,
  onVerLecturas,
}: {
  equipos: SerieDisponible[];
  gases: SerieDisponible[];
  equipo: string;
  gas: string;
  desde: string;
  hasta: string;
  serieActual: SerieDisponible | null;
  escala: EscalaEje;
  verLecturas: boolean;
  mostrarVerLecturas: boolean;
  onEquipo: (v: string) => void;
  onGas: (v: string) => void;
  onDesde: (v: string) => void;
  onHasta: (v: string) => void;
  onEscala: (v: EscalaEje) => void;
  onVerLecturas: (v: boolean) => void;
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
        <label className={labelCls}>
          Desde
          <input
            type="date"
            className={inputCls}
            value={desde}
            min={serieActual?.desde.slice(0, 10)}
            max={serieActual?.hasta.slice(0, 10)}
            onChange={(e) => onDesde(e.target.value)}
          />
        </label>
        <label className={labelCls}>
          Hasta
          <input
            type="date"
            className={inputCls}
            value={hasta}
            min={serieActual?.desde.slice(0, 10)}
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
            Eje
            <span
              role="radiogroup"
              className="inline-flex rounded-md bg-[var(--lg-overlay-soft)] p-0.5"
            >
              {ESCALAS.map(([v, etiqueta, ayuda]) => (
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
          </span>
          {mostrarVerLecturas && (
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={verLecturas}
                onChange={(e) => onVerLecturas(e.target.checked)}
              />
              Lecturas crudas
            </label>
          )}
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
