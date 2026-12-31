'use client';

import { useMemo, useState } from 'react';
import {
  gruposEppPorAgente,
  itemsDeGrupo,
  PROTECCION_RESP_CONFIG,
  PROTECCION_RESP_OTROS_CAMPOS,
  type DetalleProteccionResp,
  type EppFichaValor,
  type GrupoEppCatalogo,
} from '../epp-dinamico.config';

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100';

const selectCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100 appearance-none cursor-pointer';

/** Valor inicial vacío para un agente/vinculación dados (o null si no aplica EPP). */
export function eppInicial(
  agenteNombre: string | undefined,
  vinculacionEfectiva: string | undefined,
): EppFichaValor | null {
  const grupos = gruposEppPorAgente(agenteNombre, vinculacionEfectiva);
  if (!grupos.length) return null;
  return { seleccion: {}, otros: {}, detalles: {}, otrosDetalles: {} };
}

function ModeloSelect({
  itemValor,
  sugerencias,
  value,
  disabled,
  onChange,
}: {
  itemValor: string;
  sugerencias: string[];
  value: string;
  disabled?: boolean;
  onChange: (v: string) => void;
}) {
  const esCustom = value !== '' && !sugerencias.includes(value);
  const [modoLibre, setModoLibre] = useState(esCustom);

  if (modoLibre) {
    return (
      <div className="flex gap-1.5">
        <input
          type="text"
          className={inputCls}
          value={value}
          disabled={disabled}
          placeholder="Escriba modelo/tipo…"
          onChange={(e) => onChange(e.target.value)}
        />
        {!disabled && (
          <button
            type="button"
            className="shrink-0 px-2 py-1 text-[10px] rounded-lg border border-black/[0.1] dark:border-white/[0.08] bg-gray-50 dark:bg-project-input text-gray-500 hover:bg-gray-100 dark:hover:bg-[#162a44]"
            onClick={() => { setModoLibre(false); onChange(''); }}
            title="Volver a seleccionar de la lista"
          >
            Lista
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative">
      <select
        className={selectCls}
        value={sugerencias.includes(value) ? value : ''}
        disabled={disabled}
        onChange={(e) => {
          if (e.target.value === '__custom__') {
            setModoLibre(true);
            onChange('');
          } else {
            onChange(e.target.value);
          }
        }}
      >
        <option value="">Seleccione…</option>
        {sugerencias.map((s) => (
          <option key={s} value={s}>{s}</option>
        ))}
        <option value="__custom__">Otro (escribir)…</option>
      </select>
      <div className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center">
        <svg className="w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </div>
    </div>
  );
}

/**
 * Sección EPP dinámica y reutilizable para las fichas de campo.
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

  const estado: EppFichaValor = valor ?? { seleccion: {}, otros: {}, detalles: {}, otrosDetalles: {} };

  const toggleItem = (grupo: GrupoEppCatalogo, itemValor: string, marcado: boolean) => {
    const actuales = itemsDeGrupo(estado.seleccion[grupo]);
    const siguientes = marcado
      ? [...actuales, itemValor]
      : actuales.filter((v) => v !== itemValor);
    const detalles = { ...(estado.detalles ?? {}) };
    if (!marcado) delete detalles[itemValor];
    onChange({
      seleccion: { ...estado.seleccion, [grupo]: siguientes },
      otros: estado.otros ?? {},
      detalles,
      otrosDetalles: estado.otrosDetalles,
    });
  };

  const setDetalle = (itemValor: string, key: string, texto: string) => {
    const prev = estado.detalles?.[itemValor] ?? {};
    onChange({
      seleccion: estado.seleccion,
      otros: estado.otros ?? {},
      detalles: { ...(estado.detalles ?? {}), [itemValor]: { ...prev, [key]: texto } },
      otrosDetalles: estado.otrosDetalles,
    });
  };

  const setOtros = (grupo: GrupoEppCatalogo, texto: string) => {
    onChange({
      seleccion: estado.seleccion,
      otros: { ...(estado.otros ?? {}), [grupo]: texto },
      detalles: estado.detalles,
      otrosDetalles: estado.otrosDetalles,
    });
  };

  const setOtrosDetalle = (grupo: GrupoEppCatalogo, key: string, texto: string) => {
    const prev = estado.otrosDetalles?.[grupo] ?? {};
    onChange({
      seleccion: estado.seleccion,
      otros: estado.otros ?? {},
      detalles: estado.detalles,
      otrosDetalles: { ...(estado.otrosDetalles ?? {}), [grupo]: { ...prev, [key]: texto } },
    });
  };

  return (
    <section className="bg-white dark:bg-project-panel border border-black/[0.07] rounded-xl p-5 space-y-4">
      <h2 className="text-[13px] font-semibold uppercase text-gray-500">
        Descripción del equipo de protección
      </h2>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        {grupos.map((g) => {
          const marcados = itemsDeGrupo(estado.seleccion[g.grupo]);
          const otrosTexto = estado.otros?.[g.grupo] ?? '';
          const esRespiratoria = g.grupo === 'respiratoria';
          const otrosDet = estado.otrosDetalles?.[g.grupo] ?? {};

          return (
            <div key={g.grupo} className={esRespiratoria ? 'sm:col-span-2' : ''}>
              <p className="text-[10.5px] font-semibold text-gray-500 mb-1.5">{g.titulo}</p>
              <div className="space-y-1">
                {g.items.map((item) => {
                  const checked = marcados.includes(item.valor);
                  const respCfg = esRespiratoria ? PROTECCION_RESP_CONFIG[item.valor] : undefined;
                  const det: DetalleProteccionResp = estado.detalles?.[item.valor] ?? {};

                  return (
                    <div key={item.valor}>
                      <label className="flex items-center gap-2 text-[12px] text-gray-700 dark:text-gray-200 py-0.5">
                        <input
                          type="checkbox"
                          className="accent-project w-3.5 h-3.5"
                          checked={checked}
                          disabled={disabled}
                          onChange={(e) => toggleItem(g.grupo, item.valor, e.target.checked)}
                        />
                        <span className={checked ? 'font-medium text-project' : ''}>
                          {item.label}
                        </span>
                      </label>

                      {checked && respCfg && (
                        <div className="ml-6 mt-1 mb-2.5 p-3 bg-gray-50/80 dark:bg-project-input/60 border border-black/[0.05] dark:border-white/[0.05] rounded-lg">
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                            {respCfg.sugerenciasModelo && (
                              <div>
                                <label className="block text-[10px] font-medium text-gray-500 dark:text-gray-400 mb-1">
                                  Modelo/Tipo
                                </label>
                                <ModeloSelect
                                  itemValor={item.valor}
                                  sugerencias={respCfg.sugerenciasModelo}
                                  value={det.modelo ?? ''}
                                  disabled={disabled}
                                  onChange={(v) => setDetalle(item.valor, 'modelo', v)}
                                />
                              </div>
                            )}
                            {respCfg.campos.map((campo) => (
                              <div key={campo.key}>
                                <label className="block text-[10px] font-medium text-gray-500 dark:text-gray-400 mb-1">
                                  {campo.label}
                                </label>
                                <input
                                  type="text"
                                  className={inputCls}
                                  value={det[campo.key] ?? ''}
                                  disabled={disabled}
                                  onChange={(e) => setDetalle(item.valor, campo.key, e.target.value)}
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Campo "Otros" con sub-campos para protección respiratoria */}
                {esRespiratoria ? (
                  <div className="pt-1.5">
                    <label className="block text-[10px] font-medium text-gray-500 dark:text-gray-400 mb-1">
                      Otros (especifique)
                    </label>
                    <input
                      type="text"
                      value={otrosTexto}
                      disabled={disabled}
                      onChange={(e) => setOtros(g.grupo, e.target.value)}
                      placeholder="Especifique otro equipo de protección respiratoria…"
                      className={inputCls}
                    />
                    {otrosTexto.trim() && (
                      <div className="mt-1.5 p-3 bg-gray-50/80 dark:bg-project-input/60 border border-black/[0.05] dark:border-white/[0.05] rounded-lg">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {PROTECCION_RESP_OTROS_CAMPOS.map((campo) => (
                            <div key={campo.key}>
                              <label className="block text-[10px] font-medium text-gray-500 dark:text-gray-400 mb-1">
                                {campo.label}
                              </label>
                              <input
                                type="text"
                                className={inputCls}
                                value={otrosDet[campo.key] ?? ''}
                                disabled={disabled}
                                onChange={(e) => setOtrosDetalle(g.grupo, campo.key, e.target.value)}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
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
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
