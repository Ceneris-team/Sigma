"use client";

import { useState } from "react";
import {
  IconFlask,
  IconPlayerPlay,
  IconRestore,
  IconX,
} from "@tabler/icons-react";
import type {
  EscenarioSimulado,
  Serie,
} from "@/modules/monitoreo/analisis-datos.api";
import { gasLabel } from "./formato";
import {
  camposSimulacion,
  escenarioDelFormulario,
  filasComparacion,
  textoCambio,
  valoresVigentes,
  type ValoresSimulacion,
} from "./simulacion";
import { btnPrimario, btnSecundario, inputCls, labelCls } from "./ui";

/** Botón para entrar al modo, junto a los filtros de la serie. */
export function BotonSimular({
  onActivar,
  deshabilitado,
}: {
  onActivar: () => void;
  deshabilitado: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onActivar}
      disabled={deshabilitado}
      className={btnSecundario}
      title="Probar otros límites u otra jornada sobre esta serie sin guardarlos"
    >
      <IconFlask size={16} />
      Simular escenario
    </button>
  );
}

/**
 * HU-18 (SIG-813): el panel del modo simulación. Se edita el escenario, se
 * aplica (el backend recalcula sin guardar, SIG-812) y se comparan vigente y
 * simulado. Mientras está abierto, toda la jornada de abajo —KPI, gráficos y
 * tabla— muestra la serie simulada. «Salir» la devuelve a lo vigente.
 */
export function ModoSimulacion({
  vigente,
  simulada,
  aplicando,
  error,
  onAplicar,
  onSalir,
}: {
  /** La serie con los límites vigentes: de ella salen los valores iniciales. */
  vigente: Serie;
  /** La última serie simulada; `null` hasta aplicar el primer escenario. */
  simulada: Serie | null;
  aplicando: boolean;
  error: string | null;
  onAplicar: (escenario: EscenarioSimulado) => void;
  onSalir: () => void;
}) {
  const campos = camposSimulacion(vigente);
  const iniciales = valoresVigentes(vigente);
  const [valores, setValores] = useState<ValoresSimulacion>(iniciales);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);

  const aplicar = (e: React.FormEvent) => {
    e.preventDefault();
    const r = escenarioDelFormulario(valores, iniciales, campos);
    if ("error" in r) {
      setErrorLocal(r.error);
      return;
    }
    setErrorLocal(null);
    onAplicar(r.escenario);
  };

  const cambios = simulada?.simulacion?.cambios ?? [];
  const comparacion = simulada ? filasComparacion(vigente, simulada) : [];

  return (
    <section
      aria-label="Modo simulación"
      className="rounded-2xl border-2 border-dashed border-violet-500 bg-violet-50 p-4 text-[var(--lg-on-surface)] dark:bg-violet-950/40"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="inline-flex items-center gap-2 text-sm font-bold tracking-wide text-violet-800 dark:text-violet-200">
            <IconFlask size={18} />
            MODO SIMULACIÓN · {gasLabel(vigente.gas)} · {vigente.equipo}
          </p>
          <p className="text-[12px] text-violet-900/80 dark:text-violet-100/80">
            Prueba otros límites u otra jornada. Los indicadores y estados se
            recalculan solo en pantalla: no se guarda nada y la configuración
            vigente no cambia.
          </p>
        </div>
        <button type="button" onClick={onSalir} className={btnSecundario}>
          <IconX size={16} />
          Salir de la simulación
        </button>
      </div>

      <form
        onSubmit={aplicar}
        className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        {campos.map((c) => (
          <label key={c.variable} className="flex flex-col">
            <span className={labelCls}>
              {c.etiqueta} ({c.unidad})
            </span>
            <input
              className={inputCls}
              inputMode="decimal"
              name={c.variable}
              aria-label={`${c.etiqueta} simulado (${c.unidad})`}
              value={valores[c.variable] ?? ""}
              placeholder="Sin límite"
              onChange={(e) =>
                setValores((v) => ({ ...v, [c.variable]: e.target.value }))
              }
            />
            <span className="mt-1 text-[11px] text-[var(--lg-on-surface-variant)]">
              Vigente:{" "}
              {iniciales[c.variable] ? (
                <b>
                  {iniciales[c.variable]} {c.unidad}
                </b>
              ) : (
                "sin límite"
              )}
              {" · "}
              {c.ayuda}
            </span>
          </label>
        ))}
        <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-3">
          <button type="submit" disabled={aplicando} className={btnPrimario}>
            <IconPlayerPlay size={16} />
            {aplicando ? "Calculando…" : "Aplicar escenario"}
          </button>
          <button
            type="button"
            disabled={aplicando}
            className={btnSecundario}
            onClick={() => {
              setValores(iniciales);
              setErrorLocal(null);
              onAplicar({});
            }}
          >
            <IconRestore size={16} />
            Volver a los valores vigentes
          </button>
        </div>
      </form>

      {(errorLocal ?? error) && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-[13px] text-red-900 dark:border-red-700 dark:bg-red-950 dark:text-red-100"
        >
          {errorLocal ?? error}
        </p>
      )}

      {simulada && (
        <div className="mt-4 flex flex-col gap-2">
          <p className="text-[12px] font-semibold text-violet-900 dark:text-violet-100">
            {cambios.length === 0
              ? "El escenario es igual a lo vigente."
              : `Cambios del escenario: ${cambios.map((c) => textoCambio(c, vigente.unidad)).join(" · ")}`}
          </p>
          <div className="overflow-x-auto rounded-xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)]">
            <table className="w-full text-[13px]">
              <caption className="sr-only">
                Indicadores con los límites vigentes y con el escenario simulado
              </caption>
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
                  <th className="px-3 py-2 font-medium">Indicador</th>
                  <th className="px-3 py-2 font-medium">Vigente</th>
                  <th className="px-3 py-2 font-medium text-violet-700 dark:text-violet-300">
                    Simulado
                  </th>
                </tr>
              </thead>
              <tbody>
                {comparacion.map((f) => (
                  <tr
                    key={f.indicador}
                    className="border-t border-[var(--lg-overlay-border)]"
                  >
                    <td className="px-3 py-1.5">{f.indicador}</td>
                    <td className="px-3 py-1.5 tabular-nums">{f.vigente}</td>
                    <td
                      className={`px-3 py-1.5 tabular-nums ${
                        !f.cambia
                          ? ""
                          : f.sentido === "peor"
                            ? "font-semibold text-red-700 dark:text-red-300"
                            : f.sentido === "mejor"
                              ? "font-semibold text-emerald-700 dark:text-emerald-300"
                              : "font-semibold text-violet-700 dark:text-violet-300"
                      }`}
                    >
                      {f.simulado}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
