'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  IconTarget,
  IconLoader2,
  IconDeviceFloppy,
  IconAlertTriangle,
  IconCircleCheck,
  IconChevronDown,
  IconArrowLeft,
  IconChartBar,
} from '@tabler/icons-react';
import { metasMonitoreoService } from '@/modules/metas-monitoreo/metas.service';
import { METAS_RENDIMIENTO_OPCIONES } from '@/modules/metas-monitoreo/constants';
import {
  aDiasEnteros,
  construirFilasMatriz,
  formatearDiasDesdeDb,
  sumarPuntosMatriz,
} from '@/modules/metas-monitoreo/utils';
import type {
  AgenteMonitoreo,
  MetaMonitoreo,
  ProyectoListItem,
  ResumenMetasMonitoreo,
} from '@/modules/metas-monitoreo/types';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const ESTADO_LABEL: Record<string, string> = {
  en_planificacion: 'En planificación',
  activo: 'Activo',
  reprogramado: 'Reprogramado',
  completado: 'Completado',
  cerrado: 'Cerrado',
};

type FilaMatriz = {
  key: string;
  label: string;
  agenteId: string | null;
  puntos: string;
  metaPuntosPorDia: string;
  diasCampoEstimados: string;
};

function inputCls(hasError = false) {
  return `w-full px-3 py-2 rounded-lg text-[13px] border outline-none transition-colors
    text-gray-700 dark:text-[#7a9ab5]
    placeholder:text-gray-300 dark:placeholder:text-[#2a4a62]
    ${hasError
      ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 focus:border-red-400'
      : 'border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] focus:border-[#185FA5] dark:focus:border-[#5ba3d9]'
    }`;
}

function aplicarMetasAMatriz(
  filas: FilaMatriz[],
  metas: MetaMonitoreo[],
  agentes: AgenteMonitoreo[],
): FilaMatriz[] {
  const mapaMetas = new Map(metas.map((m) => [m.agenteId, m]));
  return filas.map((f) => {
    if (!f.agenteId) return f;
    const meta = mapaMetas.get(f.agenteId);
    if (!meta) return f;
    const agente = agentes.find((a) => a.id === f.agenteId);
    return {
      ...f,
      puntos: String(meta.puntosAsignados ?? meta.puntosRequeridos),
      metaPuntosPorDia: meta.metaPuntosPorDia ?? agente?.metaPuntosPorDia ?? '',
      diasCampoEstimados: formatearDiasDesdeDb(meta.diasCampoEstimados),
    };
  });
}

export default function MetasMonitoreoPage() {
  const [proyectos, setProyectos] = useState<ProyectoListItem[]>([]);
  const [agentes, setAgentes] = useState<AgenteMonitoreo[]>([]);
  const [proyectoId, setProyectoId] = useState('');
  const [matriz, setMatriz] = useState<FilaMatriz[]>([]);
  const [puntosTotales, setPuntosTotales] = useState('');
  const [metaRendimiento, setMetaRendimiento] = useState<number>(5);
  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingMetas, setLoadingMetas] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const proyectoSeleccionado = useMemo(
    () => proyectos.find((p) => p.id === proyectoId) ?? null,
    [proyectos, proyectoId],
  );

  const puntosTotalesNum = useMemo(() => {
    const n = parseInt(puntosTotales, 10);
    return Number.isNaN(n) || n < 1 ? null : n;
  }, [puntosTotales]);

  const puntosAsignadosVivo = useMemo(() => sumarPuntosMatriz(matriz), [matriz]);

  const resumenVivo: ResumenMetasMonitoreo = useMemo(() => {
    const agentesConMeta = matriz.filter((f) => {
      const n = parseInt(f.puntos, 10);
      return !Number.isNaN(n) && n > 0;
    }).length;
    const puntosPendientes =
      puntosTotalesNum != null ? Math.max(0, puntosTotalesNum - puntosAsignadosVivo) : null;

    return {
      puntosTotalesProyecto: puntosTotalesNum,
      puntosAsignados: puntosAsignadosVivo,
      puntosPendientes,
      agentesConMeta,
      excedeTotal: puntosTotalesNum != null && puntosAsignadosVivo > puntosTotalesNum,
    };
  }, [matriz, puntosTotalesNum, puntosAsignadosVivo]);

  const diasEstimados = useMemo(() => {
    if (puntosAsignadosVivo <= 0 || metaRendimiento <= 0) return 0;
    return Math.ceil(puntosAsignadosVivo / metaRendimiento);
  }, [puntosAsignadosVivo, metaRendimiento]);

  const pctAsignado =
    resumenVivo.puntosTotalesProyecto && resumenVivo.puntosTotalesProyecto > 0
      ? Math.min(100, (resumenVivo.puntosAsignados / resumenVivo.puntosTotalesProyecto) * 100)
      : 0;

  const initMatriz = useCallback(
    (listaAgentes: AgenteMonitoreo[], metas: MetaMonitoreo[] = []) => {
      const base = construirFilasMatriz(listaAgentes);
      setMatriz(aplicarMetasAMatriz(base, metas, listaAgentes));
    },
    [],
  );

  useEffect(() => {
    void (async () => {
      try {
        const [proysResult, agsResult] = await Promise.allSettled([
          metasMonitoreoService.listarProyectos(),
          metasMonitoreoService.listarAgentes(),
        ]);

        if (proysResult.status === 'fulfilled') {
          const proys = proysResult.value;
          const activos = proys.filter(
            (p) =>
              p.estado === 'activo' ||
              p.estado === 'en_planificacion' ||
              p.estado === 'reprogramado',
          );
          const lista = activos.length > 0 ? activos : proys;
          setProyectos(lista);
          if (lista.length > 0) setProyectoId(lista[0].id);
        } else {
          setError(
            proysResult.reason instanceof Error
              ? proysResult.reason.message
              : 'Error al cargar proyectos',
          );
        }

        if (agsResult.status === 'fulfilled') {
          setAgentes(agsResult.value);
          initMatriz(agsResult.value);
        } else if (proysResult.status === 'fulfilled') {
          setError((prev) =>
            prev
              ? `${prev} · No se pudieron cargar los agentes de monitoreo.`
              : agsResult.reason instanceof Error
                ? agsResult.reason.message
                : 'Error al cargar agentes',
          );
          initMatriz([]);
        }
      } finally {
        setLoadingInit(false);
      }
    })();
  }, [initMatriz]);

  useEffect(() => {
    if (!proyectoId || agentes.length === 0) return;

    let cancelled = false;

    void (async () => {
      setLoadingMetas(true);
      setError(null);
      setSuccess(null);
      try {
        const { data, resumen } = await metasMonitoreoService.listarMetas(proyectoId);
        if (cancelled) return;
        initMatriz(agentes, data);
        setPuntosTotales(
          resumen.puntosTotalesProyecto != null
            ? String(resumen.puntosTotalesProyecto)
            : '',
        );
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Error al cargar metas');
      } finally {
        if (!cancelled) setLoadingMetas(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [proyectoId, agentes, initMatriz]);

  const setCelda = (key: string, campo: keyof FilaMatriz, valor: string) => {
    setMatriz((prev) => prev.map((f) => (f.key === key ? { ...f, [campo]: valor } : f)));
    setSuccess(null);
  };

  const handleGuardar = async () => {
    if (!proyectoId) {
      setError('Selecciona un proyecto.');
      return;
    }

    if (!puntosTotalesNum) {
      setError('Define el total de puntos del proyecto antes de guardar.');
      return;
    }

    if (resumenVivo.excedeTotal) {
      setError(
        `Los puntos asignados (${resumenVivo.puntosAsignados}) superan el total del proyecto (${puntosTotalesNum}).`,
      );
      return;
    }

    const metasPayload: {
      agenteId: string;
      puntosRequeridos: number;
      metaPuntosPorDia?: number;
      diasCampoEstimados?: number;
    }[] = [];

    try {
      for (const f of matriz) {
        if (!f.agenteId || f.puntos.trim() === '') continue;
        const puntos = parseInt(f.puntos, 10);
        if (Number.isNaN(puntos) || puntos < 0) {
          throw new Error(`Puntos inválidos en "${f.label}".`);
        }
        if (puntos === 0) continue;

        const item: {
          agenteId: string;
          puntosRequeridos: number;
          metaPuntosPorDia?: number;
          diasCampoEstimados?: number;
        } = { agenteId: f.agenteId, puntosRequeridos: puntos };

        const mpd = parseFloat(f.metaPuntosPorDia);
        if (f.metaPuntosPorDia.trim() && !Number.isNaN(mpd) && mpd >= 0) {
          item.metaPuntosPorDia = mpd;
        } else {
          item.metaPuntosPorDia = metaRendimiento;
        }

        if (f.diasCampoEstimados.trim()) {
          const dias = parseInt(f.diasCampoEstimados, 10);
          if (Number.isNaN(dias) || dias < 0) {
            throw new Error(`Los días estimados deben ser un número entero en "${f.label}".`);
          }
          item.diasCampoEstimados = dias;
        } else if (metaRendimiento > 0) {
          item.diasCampoEstimados = Math.ceil(puntos / metaRendimiento);
        }

        metasPayload.push(item);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Datos inválidos');
      return;
    }

    if (metasPayload.length === 0) {
      setError('Asigna puntos a al menos un tipo de agente en la matriz.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await metasMonitoreoService.registrarMetas(proyectoId, {
        puntosTotalesProyecto: puntosTotalesNum,
        metas: metasPayload,
      });
      initMatriz(agentes, res.data);
      setPuntosTotales(
        res.resumen.puntosTotalesProyecto != null
          ? String(res.resumen.puntosTotalesProyecto)
          : puntosTotales,
      );
      setSuccess(res.message ?? 'Metas guardadas correctamente.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al guardar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Link
            href={enEspacio("/inicio")}
            className="inline-flex items-center gap-1 text-[11px] text-gray-400 dark:text-[#3d5a72] hover:text-[#185FA5] dark:hover:text-[#5ba3d9] mb-2"
          >
            <IconArrowLeft size={12} /> Volver a inicio
          </Link>
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            Metas de monitoreo
          </h1>
          <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
            Matriz de agentes por tipo de higiene y proyección operativa del proyecto
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleGuardar()}
          disabled={saving || loadingInit || loadingMetas}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[13px] font-medium hover:bg-[#145089] transition-colors disabled:opacity-60"
        >
          {saving ? <IconLoader2 size={14} className="animate-spin" /> : <IconDeviceFloppy size={14} />}
          {saving ? 'Guardando...' : 'Guardar metas'}
        </button>
      </div>

      {/* Selector de proyecto */}
      <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-4 flex flex-col gap-4">
        <div>
          <label className="text-[11.5px] font-medium text-gray-600 dark:text-[#5a7a95] mb-1.5 block">
            Proyecto activo
          </label>
          {loadingInit ? (
            <div className="flex items-center gap-2 text-[13px] text-gray-400 py-2">
              <IconLoader2 size={14} className="animate-spin" /> Cargando proyectos...
            </div>
          ) : proyectos.length === 0 ? (
            <p className="text-[13px] text-gray-400">No hay proyectos. Crea uno desde Cronograma.</p>
          ) : (
            <div className="relative max-w-xl">
              <select
                value={proyectoId}
                onChange={(e) => setProyectoId(e.target.value)}
                className={`${inputCls()} appearance-none pr-8`}
              >
                {proyectos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.codigo ? `${p.codigo} — ` : ''}{p.nombre}
                  </option>
                ))}
              </select>
              <IconChevronDown size={12} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            </div>
          )}
          {proyectoSeleccionado && (
            <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-gray-400 dark:text-[#3d5a72]">
              <span>{proyectoSeleccionado.clienteRazonSocial}</span>
              <span>·</span>
              <span>{proyectoSeleccionado.sedeNombre}</span>
              <span>·</span>
              <span>{ESTADO_LABEL[proyectoSeleccionado.estado] ?? proyectoSeleccionado.estado}</span>
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06]">
          <label className="text-[11.5px] font-medium text-gray-600 dark:text-[#5a7a95] mb-1.5 block">
            Puntos totales del proyecto <span className="text-red-400">*</span>
          </label>
          <input
            type="number"
            min={1}
            placeholder="Ej: 500"
            value={puntosTotales}
            onChange={(e) => {
              setPuntosTotales(e.target.value);
              setSuccess(null);
            }}
            className={`${inputCls(resumenVivo.excedeTotal)} max-w-xs`}
          />
        </div>
      </div>

      {/* Resumen en tiempo real */}
      <div
        className={`rounded-xl border p-4 ${
          resumenVivo.excedeTotal
            ? 'border-red-200 dark:border-red-800 bg-red-50/50 dark:bg-red-950/20'
            : 'border-[#185FA5]/20 dark:border-[#5ba3d9]/25 bg-blue-50/40 dark:bg-blue-950/20'
        }`}
      >
        <div className="flex items-center justify-between mb-3">
          <span className="text-[13px] font-medium text-gray-700 dark:text-[#7a9ab5]">
            Distribución de puntos (tiempo real)
          </span>
          {resumenVivo.excedeTotal && (
            <span className="text-[11px] font-medium text-red-600 dark:text-red-400 flex items-center gap-1">
              <IconAlertTriangle size={12} /> Excede el total
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
          <div>
            <p className="text-[20px] font-bold text-gray-800 dark:text-[#8ab4cc]">
              {resumenVivo.puntosTotalesProyecto ?? '—'}
            </p>
            <p className="text-[10px] text-gray-400 uppercase tracking-wide">Total proyecto</p>
          </div>
          <div>
            <p className="text-[20px] font-bold text-[#185FA5] dark:text-[#5ba3d9]">
              {resumenVivo.puntosAsignados}
            </p>
            <p className="text-[10px] text-gray-400 uppercase tracking-wide">Asignados</p>
          </div>
          <div>
            <p
              className={`text-[20px] font-bold ${
                resumenVivo.puntosPendientes === 0
                  ? 'text-green-600 dark:text-green-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {resumenVivo.puntosPendientes ?? '—'}
            </p>
            <p className="text-[10px] text-gray-400 uppercase tracking-wide">Pendientes por distribuir</p>
          </div>
          <div>
            <p className="text-[20px] font-bold text-gray-800 dark:text-[#8ab4cc]">
              {resumenVivo.agentesConMeta}
            </p>
            <p className="text-[10px] text-gray-400 uppercase tracking-wide">Agentes con puntos</p>
          </div>
        </div>
        {puntosTotalesNum != null && (
          <div className="h-2 rounded-full bg-gray-100 dark:bg-white/[0.06] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                resumenVivo.excedeTotal ? 'bg-red-500' : 'bg-[#185FA5] dark:bg-[#5ba3d9]'
              }`}
              style={{ width: `${pctAsignado}%` }}
            />
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[12px] text-red-600 dark:text-red-400 flex items-start gap-2">
          <IconAlertTriangle size={14} className="flex-shrink-0 mt-0.5" />
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 rounded-lg bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800 text-[12px] text-green-700 dark:text-green-400 flex items-start gap-2">
          <IconCircleCheck size={14} className="flex-shrink-0 mt-0.5" />
          {success}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Matriz de agentes por tipo de higiene */}
        <div className="xl:col-span-2 bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.06] flex items-center gap-2">
            <IconTarget size={16} className="text-[#185FA5] dark:text-[#5ba3d9]" />
            <span className="text-[13px] font-medium text-gray-700 dark:text-[#7a9ab5]">
              Matriz de agentes por tipo de higiene
            </span>
          </div>

          {loadingMetas ? (
            <div className="flex items-center justify-center py-16 text-gray-400">
              <IconLoader2 size={20} className="animate-spin mr-2" /> Cargando metas...
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-gray-50/80 dark:bg-[#0a1828] text-[10px] uppercase tracking-wide text-gray-400">
                    <th className="px-4 py-2.5 font-medium">Tipo de agente</th>
                    <th className="px-4 py-2.5 font-medium w-28">Puntos</th>
                    <th className="px-4 py-2.5 font-medium w-24">Pts/día</th>
                    <th className="px-4 py-2.5 font-medium w-24">Días est.</th>
                  </tr>
                </thead>
                <tbody>
                  {matriz.map((f) => {
                    const pts = parseInt(f.puntos, 10);
                    const filaExcede =
                      puntosTotalesNum != null && !Number.isNaN(pts) && pts > puntosTotalesNum;
                    const sinAgente = !f.agenteId;
                    return (
                      <tr
                        key={f.key}
                        className="border-t border-black/[0.04] dark:border-white/[0.04]"
                      >
                        <td className="px-4 py-3">
                          <p className="text-[13px] font-medium text-gray-800 dark:text-[#8ab4cc]">
                            {f.label}
                          </p>
                          {sinAgente && (
                            <p className="text-[10px] text-amber-600 mt-0.5">Sin agente en catálogo</p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            min={0}
                            disabled={sinAgente}
                            placeholder="0"
                            value={f.puntos}
                            onChange={(e) => setCelda(f.key, 'puntos', e.target.value)}
                            className={inputCls(filaExcede || resumenVivo.excedeTotal)}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            min={0}
                            step="0.1"
                            disabled={sinAgente}
                            placeholder={String(metaRendimiento)}
                            value={f.metaPuntosPorDia}
                            onChange={(e) => setCelda(f.key, 'metaPuntosPorDia', e.target.value)}
                            className={inputCls()}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            min={0}
                            step={1}
                            inputMode="numeric"
                            disabled={sinAgente}
                            placeholder="—"
                            value={f.diasCampoEstimados}
                            onChange={(e) =>
                              setCelda(f.key, 'diasCampoEstimados', aDiasEnteros(e.target.value))
                            }
                            className={inputCls()}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Proyección operativa */}
        <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-4 flex flex-col gap-4 h-fit">
          <div className="flex items-center gap-2">
            <IconChartBar size={16} className="text-[#185FA5] dark:text-[#5ba3d9]" />
            <span className="text-[13px] font-medium text-gray-700 dark:text-[#7a9ab5]">
              Proyección operativa
            </span>
          </div>

          <div>
            <p className="text-[10px] text-gray-400 uppercase tracking-wide mb-1">Total puntos (matriz)</p>
            <p className="text-[28px] font-bold text-[#185FA5] dark:text-[#5ba3d9]">{puntosAsignadosVivo}</p>
          </div>

          <div>
            <label className="text-[11px] font-medium text-gray-600 dark:text-[#5a7a95] mb-1.5 block">
              Meta rendimiento (puntos/día)
            </label>
            <select
              value={metaRendimiento}
              onChange={(e) => setMetaRendimiento(Number(e.target.value))}
              className={inputCls()}
            >
              {METAS_RENDIMIENTO_OPCIONES.map((v) => (
                <option key={v} value={v}>
                  {v} pts/día
                </option>
              ))}
            </select>
          </div>

          <div>
            <p className="text-[10px] text-gray-400 uppercase tracking-wide mb-1">Días estimados</p>
            <p className="text-[28px] font-bold text-gray-800 dark:text-[#8ab4cc]">{diasEstimados}</p>
            <p className="text-[11px] text-gray-400 mt-1">
              {puntosAsignadosVivo} ÷ {metaRendimiento} pts/día
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
