'use client';

import { useMemo } from 'react';
import {
  configEppPorAgente,
  type EppFichaValor,
} from '../epp-dinamico.config';

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-900 dark:text-gray-100';

const OTROS_VALOR = 'otros';

/** Valor inicial vacío para un agente/vinculación dados (o null si no aplica EPP). */
export function eppInicial(
  agenteNombre: string | undefined,
  vinculacionEfectiva: string | undefined,
): EppFichaValor | null {
  const cfg = configEppPorAgente(agenteNombre, vinculacionEfectiva);
  if (!cfg) return null;
  return { categoria: cfg.categoria, cuenta: null, tipos: [], otrosDetalle: '' };
}

/**
 * Sección EPP dinámica y reutilizable para las fichas de campo.
 * - El título, la pregunta y los checkboxes dependen del agente seleccionado.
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
  const cfg = useMemo(
    () => configEppPorAgente(agenteNombre, vinculacionEfectiva),
    [agenteNombre, vinculacionEfectiva],
  );

  if (!cfg) return null;

  const estado: EppFichaValor = valor ?? {
    categoria: cfg.categoria,
    cuenta: null,
    tipos: [],
    otrosDetalle: '',
  };

  const setCuenta = (v: boolean) => {
    onChange(
      v
        ? { ...estado, categoria: cfg.categoria, cuenta: true }
        : { categoria: cfg.categoria, cuenta: false, tipos: [], otrosDetalle: '' },
    );
  };

  const toggleTipo = (tipoValor: string) => {
    const yaEsta = estado.tipos.includes(tipoValor);
    const tipos = yaEsta
      ? estado.tipos.filter((t) => t !== tipoValor)
      : [...estado.tipos, tipoValor];
    onChange({
      ...estado,
      categoria: cfg.categoria,
      tipos,
      otrosDetalle: tipos.includes(OTROS_VALOR) ? estado.otrosDetalle : '',
    });
  };

  const mostrarOtros = estado.cuenta === true && estado.tipos.includes(OTROS_VALOR);

  return (
    <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-4">
      <h2 className="text-[13px] font-semibold uppercase text-gray-500">
        Descripción del equipo de protección:{' '}
        <span className="text-[#185FA5] dark:text-[#8ab4cc]">{cfg.titulo}</span>
      </h2>

      <div className="space-y-3">
        <p className="text-[11px] text-gray-600 dark:text-gray-300">{cfg.pregunta}</p>
        <div className="flex items-center gap-4 text-[12px]">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name={`epp-${cfg.categoria}`}
              checked={estado.cuenta === true}
              onChange={() => setCuenta(true)}
              disabled={disabled}
            />
            Sí
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name={`epp-${cfg.categoria}`}
              checked={estado.cuenta === false}
              onChange={() => setCuenta(false)}
              disabled={disabled}
            />
            No
          </label>
        </div>

        {estado.cuenta === true && (
          <div className="pl-1 border-l-2 border-[#185FA5]/30 space-y-2 pt-1">
            <p className="text-[10.5px] text-gray-500">Seleccione una o más opciones:</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {cfg.opciones.map((op) => (
                <label
                  key={op.valor}
                  className="flex items-center gap-2 text-[12px] cursor-pointer text-gray-700 dark:text-gray-300"
                >
                  <input
                    type="checkbox"
                    checked={estado.tipos.includes(op.valor)}
                    onChange={() => toggleTipo(op.valor)}
                    disabled={disabled}
                    className="h-4 w-4 cursor-pointer"
                  />
                  {op.label}
                </label>
              ))}
            </div>

            {mostrarOtros && (
              <div className="pt-1">
                <label className="text-[10.5px] text-gray-500 block mb-1">
                  Otros (especifique)
                </label>
                <input
                  value={estado.otrosDetalle ?? ''}
                  onChange={(e) =>
                    onChange({ ...estado, categoria: cfg.categoria, otrosDetalle: e.target.value })
                  }
                  disabled={disabled}
                  className={inputCls}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
