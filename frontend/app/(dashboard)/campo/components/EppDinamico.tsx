'use client';

import { useMemo } from 'react';
import { gruposEppPorAgente, type EppFichaValor } from '../epp-dinamico.config';

const selectCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-900 dark:text-gray-100';

/** Valor inicial vacío para un agente/vinculación dados (o null si no aplica EPP). */
export function eppInicial(
  agenteNombre: string | undefined,
  vinculacionEfectiva: string | undefined,
): EppFichaValor | null {
  const grupos = gruposEppPorAgente(agenteNombre, vinculacionEfectiva);
  if (!grupos.length) return null;
  return { seleccion: {} };
}

/**
 * Sección EPP dinámica y reutilizable para las fichas de campo.
 * - Los grupos (y sus ítems) dependen del agente seleccionado.
 * - Cada grupo se selecciona con un dropdown de selección única.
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

  const estado: EppFichaValor = valor ?? { seleccion: {} };

  const setSeleccion = (grupo: string, itemValor: string) => {
    onChange({ seleccion: { ...estado.seleccion, [grupo]: itemValor } });
  };

  return (
    <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-4">
      <h2 className="text-[13px] font-semibold uppercase text-gray-500">
        Descripción del equipo de protección
      </h2>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {grupos.map((g) => (
          <div key={g.grupo}>
            <label className="text-[10.5px] text-gray-500 block mb-1">{g.titulo}</label>
            <select
              value={estado.seleccion[g.grupo] ?? ''}
              onChange={(e) => setSeleccion(g.grupo, e.target.value)}
              disabled={disabled}
              className={selectCls}
            >
              <option value="">Seleccione...</option>
              {g.items.map((item) => (
                <option key={item.valor} value={item.valor}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </section>
  );
}
