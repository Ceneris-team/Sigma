'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  IconFileAnalytics,
  IconEye,
  IconDownload,
  IconCheck,
  IconPlayerPlay,
  IconLoader2,
  IconAlertCircle,
  IconChevronDown,
  IconRefresh,
  IconX,
} from '@tabler/icons-react';
import { getApiUrl } from '@/lib/api-url';
import { informesService } from '@/modules/informes/informes.service';
import type { AgenteConFichas, ProyectoResumen } from '@/modules/informes/informes.types';

/* ═══════════════════════════════════════════════════════════════════════════
   Colores de estado para cada tarjeta de agente
   ═══════════════════════════════════════════════════════════════════════════ */

function getStatusConfig(item: AgenteConFichas) {
  if (item.fichasCount === 0) {
    return {
      label: 'Sin fichas',
      dotColor: 'bg-gray-300 dark:bg-gray-600',
      borderColor: 'border-gray-200 dark:border-gray-700',
      bgColor: 'bg-gray-50/50 dark:bg-gray-900/30',
      textColor: 'text-gray-400 dark:text-gray-500',
      canGenerate: false,
      canPreview: false,
      canDownload: false,
      canApprove: false,
    };
  }

  if (!item.informe) {
    return {
      label: 'Pendiente de generar',
      dotColor: 'bg-amber-400',
      borderColor: 'border-amber-200 dark:border-amber-500/30',
      bgColor: 'bg-amber-50/50 dark:bg-amber-950/20',
      textColor: 'text-amber-700 dark:text-amber-400',
      canGenerate: true,
      canPreview: true,
      canDownload: false,
      canApprove: false,
    };
  }

  if (item.informe.estado === 'aprobado') {
    return {
      label: 'Aprobado',
      dotColor: 'bg-emerald-500',
      borderColor: 'border-emerald-200 dark:border-emerald-500/30',
      bgColor: 'bg-emerald-50/50 dark:bg-emerald-950/20',
      textColor: 'text-emerald-700 dark:text-emerald-400',
      canGenerate: true,
      canPreview: true,
      canDownload: true,
      canApprove: false,
    };
  }

  return {
    label: 'En revisión',
    dotColor: 'bg-blue-500',
    borderColor: 'border-blue-200 dark:border-blue-500/30',
    bgColor: 'bg-blue-50/50 dark:bg-blue-950/20',
    textColor: 'text-blue-700 dark:text-blue-400',
    canGenerate: true,
    canPreview: true,
    canDownload: true,
    canApprove: true,
  };
}

function getErrorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Error inesperado';
}

/* ═══════════════════════════════════════════════════════════════════════════
   Página principal de Informes Técnicos
   ═══════════════════════════════════════════════════════════════════════════ */

export default function InformesPage() {
  const [proyectos, setProyectos] = useState<ProyectoResumen[]>([]);
  const [proyectoId, setProyectoId] = useState<string>('');
  const [agentes, setAgentes] = useState<AgenteConFichas[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingProyectos, setLoadingProyectos] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /* Acciones individuales por agente */
  const [generando, setGenerando] = useState<Record<string, boolean>>({});
  const [previsualizando, setPrevisualizando] = useState<Record<string, boolean>>({});
  const [descargando, setDescargando] = useState<Record<string, boolean>>({});
  const [aprobando, setAprobando] = useState<Record<string, boolean>>({});
  const previewEnCurso = useRef(false);
  const [pdfPreview, setPdfPreview] = useState<{ url: string; titulo: string } | null>(null);

  /* Cargar proyectos al montar */
  useEffect(() => {
    informesService
      .listarProyectos()
      .then((lista) => {
        setProyectos(lista);
        if (lista.length > 0) setProyectoId(lista[0].id);
      })
      .catch((e) => setError(getErrorMessage(e)))
      .finally(() => setLoadingProyectos(false));
  }, []);

  const cargarAgentes = useCallback(async (pid: string) => {
    if (!pid) return;
    setLoading(true);
    setError(null);
    try {
      const data = await informesService.listarAgentesConFichas(pid);
      setAgentes(data.agentes);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!proyectoId) return;
    let cancelled = false;

    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await informesService.listarAgentesConFichas(proyectoId);
        if (cancelled) return;
        setAgentes(data.agentes);
      } catch (e) {
        if (cancelled) return;
        setError(getErrorMessage(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [proyectoId]);

  const cerrarPreview = useCallback(() => {
    setPdfPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      setPdfPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return null;
      });
    };
  }, []);

  useEffect(() => {
    if (!pdfPreview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrarPreview();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pdfPreview, cerrarPreview]);

  /* ── Handlers ───────────────────────────────────────────────────────── */

  const handleGenerar = async (agenteId: string) => {
    setGenerando((p) => ({ ...p, [agenteId]: true }));
    try {
      await informesService.generar({ proyectoId, agenteId });
      await cargarAgentes(proyectoId);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setGenerando((p) => ({ ...p, [agenteId]: false }));
    }
  };

  const handlePrevisualizar = async (agenteId: string) => {
    if (previewEnCurso.current || previsualizando[agenteId]) return;
    previewEnCurso.current = true;
    setPrevisualizando((p) => ({ ...p, [agenteId]: true }));
    try {
      const blob = await informesService.previsualizar({ proyectoId, agenteId });
      const item = agentes.find((a) => a.agente.id === agenteId);
      const titulo = item?.agente.nombre ?? 'Informe técnico';
      const pdfBlob =
        blob.type === 'application/pdf'
          ? blob
          : new Blob([await blob.arrayBuffer()], { type: 'application/pdf' });
      const url = URL.createObjectURL(pdfBlob);
      setPdfPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { url, titulo };
      });
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      previewEnCurso.current = false;
      setPrevisualizando((p) => ({ ...p, [agenteId]: false }));
    }
  };

  const handleDescargar = async (agenteId: string) => {
    const item = agentes.find((a) => a.agente.id === agenteId);
    if (!item?.informe) return;

    // Buscar la última versión
    const informesData = await informesService.listarPorProyecto(proyectoId);
    const informe = informesData.find((i) => i.id === item.informe!.id);
    const ultimaVersion = informe?.versiones[0];
    if (!ultimaVersion) {
      setError('No se encontró versión para descargar');
      return;
    }

    setDescargando((p) => ({ ...p, [agenteId]: true }));
    try {
      await informesService.descargar(ultimaVersion.id, ultimaVersion.archivoNombre);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setDescargando((p) => ({ ...p, [agenteId]: false }));
    }
  };

  const handleAprobar = async (agenteId: string) => {
    const item = agentes.find((a) => a.agente.id === agenteId);
    if (!item?.informe) return;

    const informesData = await informesService.listarPorProyecto(proyectoId);
    const informe = informesData.find((i) => i.id === item.informe!.id);
    const ultimaVersion = informe?.versiones.find((v: { estado: string }) => v.estado === 'borrador');
    if (!ultimaVersion) {
      setError('No hay versión pendiente de aprobación');
      return;
    }

    setAprobando((p) => ({ ...p, [agenteId]: true }));
    try {
      await informesService.aprobar({ versionId: ultimaVersion.id });
      await cargarAgentes(proyectoId);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setAprobando((p) => ({ ...p, [agenteId]: false }));
    }
  };

  const exportarFichasExcel = () => {
    if (!proyectoId) return;
    const q = `?proyecto_id=${encodeURIComponent(proyectoId)}`;
    window.open(`${getApiUrl()}/monitoreo/fichas/export${q}`, '_blank');
  };

  /* ═══════════════════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════════════════ */

  return (
    <div className="flex flex-col gap-6">
      {pdfPreview && (
        <div
          className="fixed inset-0 z-[100] flex flex-col bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-label="Vista previa del informe"
        >
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#0e1c2f] border-b border-white/10 shrink-0">
            <span className="text-[13px] font-medium text-[#8ab4cc] truncate">
              Vista previa — {pdfPreview.titulo}
            </span>
            <button
              type="button"
              onClick={cerrarPreview}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[12px] text-gray-300 hover:bg-white/10 transition-colors"
            >
              <IconX size={14} />
              Cerrar
            </button>
          </div>
          <iframe
            src={pdfPreview.url}
            title={`Vista previa — ${pdfPreview.titulo}`}
            className="flex-1 w-full min-h-0 bg-white"
          />
        </div>
      )}

      {/* Header */}
      <div>
        <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
          Informes Técnicos
        </h1>
        <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
          Generación y gestión de informes por agente de higiene ocupacional
        </p>
      </div>

      {/* Error */}
      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400 text-[13px]">
          <IconAlertCircle size={16} />
          <span>{error}</span>
          <button
            onClick={() => setError(null)}
            className="ml-auto text-[11px] underline hover:no-underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Selector de proyecto */}
      <div className="flex items-center gap-3">
        <div className="relative">
          <select
            value={proyectoId}
            onChange={(e) => setProyectoId(e.target.value)}
            disabled={loadingProyectos}
            className="appearance-none pl-4 pr-10 py-2.5 rounded-lg border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:ring-2 focus:ring-[#185FA5]/30 min-w-[280px]"
          >
            {proyectos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
          <IconChevronDown
            size={14}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
          />
        </div>

        <button
          onClick={() => cargarAgentes(proyectoId)}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] text-[12px] text-gray-600 dark:text-[#7a9ab5] hover:bg-gray-50 dark:hover:bg-[#1a3a5c] transition-colors disabled:opacity-50"
        >
          <IconRefresh size={14} className={loading ? 'animate-spin' : ''} />
          Actualizar
        </button>

        <button
          type="button"
          onClick={exportarFichasExcel}
          disabled={!proyectoId || loadingProyectos}
          className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 text-[12px] text-emerald-800 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-950/50 transition-colors disabled:opacity-50"
          title="Descargar fichas de campo del proyecto en Excel"
        >
          <IconDownload size={14} />
          Exportar fichas Excel
        </button>
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center gap-2 py-16 text-gray-400 dark:text-[#3d5a72] text-[13px]">
          <IconLoader2 size={18} className="animate-spin" />
          Cargando agentes...
        </div>
      )}

      {/* Grid de agentes */}
      {!loading && agentes.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {agentes.map((item) => {
            const cfg = getStatusConfig(item);
            const isBusy =
              generando[item.agente.id] ||
              previsualizando[item.agente.id] ||
              descargando[item.agente.id] ||
              aprobando[item.agente.id];

            return (
              <div
                key={item.agente.id}
                className={`relative rounded-xl border p-4 transition-shadow hover:shadow-sm ${cfg.borderColor} ${cfg.bgColor}`}
              >
                {/* Header de tarjeta */}
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className={`w-2 h-2 rounded-full flex-shrink-0 ${cfg.dotColor}`} />
                    <h3 className="text-[13px] font-semibold text-gray-800 dark:text-[#8ab4cc] truncate">
                      {item.agente.nombre}
                    </h3>
                  </div>
                  <span
                    className={`text-[10px] font-medium px-2 py-0.5 rounded-full flex-shrink-0 ${cfg.textColor} bg-white/60 dark:bg-black/20`}
                  >
                    {cfg.label}
                  </span>
                </div>

                {/* Descripción */}
                {item.agente.descripcion && (
                  <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mb-3 line-clamp-2">
                    {item.agente.descripcion}
                  </p>
                )}

                {/* Stats */}
                <div className="flex items-center gap-4 mb-4">
                  <div className="text-[11px] text-gray-500 dark:text-[#5b7a8e]">
                    <span className="font-semibold text-gray-700 dark:text-[#7a9ab5]">{item.fichasCount}</span>{' '}
                    fichas
                  </div>
                  {item.informe && (
                    <div className="text-[11px] text-gray-500 dark:text-[#5b7a8e]">
                      v<span className="font-semibold text-gray-700 dark:text-[#7a9ab5]">{item.informe.versionActual}</span>
                    </div>
                  )}
                </div>

                {/* Acciones */}
                <div className="flex flex-wrap gap-2">
                  {cfg.canPreview && (
                    <button
                      type="button"
                      onClick={() => void handlePrevisualizar(item.agente.id)}
                      disabled={isBusy}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] text-[11px] text-gray-600 dark:text-[#7a9ab5] hover:bg-gray-50 dark:hover:bg-[#1a3a5c] transition-colors disabled:opacity-50"
                    >
                      {previsualizando[item.agente.id] ? (
                        <IconLoader2 size={12} className="animate-spin" />
                      ) : (
                        <IconEye size={12} />
                      )}
                      Previsualizar
                    </button>
                  )}
                  {item.informe && item.informe.estado !== 'aprobado' && (
                    <span className="text-[10px] text-gray-400 dark:text-[#5b7a8e] w-full">
                      Descargar y previsualizar usan datos actuales (gráficas tras carga de data).
                    </span>
                  )}

                  {cfg.canGenerate && (
                    <button
                      onClick={() => handleGenerar(item.agente.id)}
                      disabled={isBusy}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#185FA5] text-white text-[11px] hover:bg-[#134a82] transition-colors disabled:opacity-50"
                    >
                      {generando[item.agente.id] ? (
                        <IconLoader2 size={12} className="animate-spin" />
                      ) : (
                        <IconPlayerPlay size={12} />
                      )}
                      Generar
                    </button>
                  )}

                  {cfg.canDownload && (
                    <button
                      onClick={() => handleDescargar(item.agente.id)}
                      disabled={isBusy}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] text-[11px] text-gray-600 dark:text-[#7a9ab5] hover:bg-gray-50 dark:hover:bg-[#1a3a5c] transition-colors disabled:opacity-50"
                    >
                      {descargando[item.agente.id] ? (
                        <IconLoader2 size={12} className="animate-spin" />
                      ) : (
                        <IconDownload size={12} />
                      )}
                      Descargar
                    </button>
                  )}

                  {cfg.canApprove && (
                    <button
                      onClick={() => handleAprobar(item.agente.id)}
                      disabled={isBusy}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-600 text-white text-[11px] hover:bg-emerald-700 transition-colors disabled:opacity-50"
                    >
                      {aprobando[item.agente.id] ? (
                        <IconLoader2 size={12} className="animate-spin" />
                      ) : (
                        <IconCheck size={12} />
                      )}
                      Aprobar
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Vacío */}
      {!loading && agentes.length === 0 && !error && (
        <div className="flex flex-col items-center justify-center py-16 text-gray-400 dark:text-[#3d5a72]">
          <IconFileAnalytics size={40} className="mb-3 opacity-40" />
          <p className="text-[13px]">No hay agentes configurados</p>
        </div>
      )}
    </div>
  );
}
