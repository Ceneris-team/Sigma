'use client';

import { useMemo } from 'react';
import {
  gruposEppPorAgente,
  itemsDeGrupo,
  type EppFichaValor,
  type GrupoEppCatalogo,
} from '../epp-dinamico.config';

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-900 dark:text-gray-100';

/** Valor inicial vacío para un agente/vinculación dados (o null si no aplica EPP). */
export function eppInicial(
  agenteNombre: string | undefined,
  vinculacionEfectiva: string | undefined,
): EppFichaValor | null {
  const grupos = gruposEppPorAgente(agenteNombre, vinculacionEfectiva);
  if (!grupos.length) return null;
  return { seleccion: {}, otros: {} };
}

/**
 * Sección EPP dinámica y reutilizable para las fichas de campo.
 * - Los grupos (y sus ítems) dependen del agente seleccionado.
 * - Cada grupo permite marcar varios ítems (multi-selección) más una opción
 *   "Otros" con texto libre.
 * - Se auto-oculta (render null) cuando el agente no lleva EPP o la ficha no está
 *   atada a un colaborador.
 */
export function EppDinamico({
  agenteNombre,
  vinculacionEfectiva,
  valor,
  onChange,
  disabled,
}: {
  agenteNombre: string | undefined;
  vinculacionEfectiva: string | undefined;
  valor: EppFichaValor | null;
  onChange: (v: EppFichaValor) => void;
  disabled?: boolean;
}) {
  const grupos = useMemo(
    () => gruposEppPorAgente(agenteNombre, vinculacionEfectiva),
    [agenteNombre, vinculacionEfectiva],
  );

  if (!grupos.length) return null;

  const estado: EppFichaValor = valor ?? { seleccion: {}, otros: {} };

  const toggleItem = (grupo: GrupoEppCatalogo, itemValor: string, marcado: boolean) => {
    const actuales = itemsDeGrupo(estado.seleccion[grupo]);
    const siguientes = marcado
      ? [...actuales, itemValor]
      : actuales.filter((v) => v !== itemValor);
    onChange({
      seleccion: { ...estado.seleccion, [grupo]: siguientes },
      otros: estado.otros ?? {},
    });
  };

  const setOtros = (grupo: GrupoEppCatalogo, texto: string) => {
    onChange({
      seleccion: estado.seleccion,
      otros: { ...(estado.otros ?? {}), [grupo]: texto },
    });
  };

  return (
    <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-4">
      <h2 className="text-[13px] font-semibold uppercase text-gray-500">
        Descripción del equipo de protección
      </h2>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        {grupos.map((g) => {
          const marcados = itemsDeGrupo(estado.seleccion[g.grupo]);
          const otrosTexto = estado.otros?.[g.grupo] ?? '';
          return (
            <div key={g.grupo}>
              <p className="text-[10.5px] font-semibold text-gray-500 mb-1.5">{g.titulo}</p>
              <div className="space-y-1.5">
                {g.items.map((item) => (
                  <label key={item.valor} className="flex items-start gap-2 text-[12px] text-gray-700 dark:text-gray-200">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={marcados.includes(item.valor)}
                      disabled={disabled}
                      onChange={(e) => toggleItem(g.grupo, item.valor, e.target.checked)}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
                <div className="pt-1">
                  <input
                    type="text"
                    value={otrosTexto}
                    disabled={disabled}
                    onChange={(e) => setOtros(g.grupo, e.target.value)}
                    placeholder="Otros (especifique)…"
                    className={inputCls}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
