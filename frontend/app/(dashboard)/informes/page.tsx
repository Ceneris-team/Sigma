'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  IconFileAnalytics,
  IconEye,
  IconDownload,
  IconCheck,
  IconLoader2,
  IconAlertCircle,
  IconChevronDown,
  IconRefresh,
  IconClipboardText,
  IconChevronRight,
} from '@tabler/icons-react';
import { CampoInformesTabs } from '@/components/campo/CampoInformesTabs';
import { informesService } from '@/modules/informes/informes.service';
import type { AgenteConFichas, ProyectoResumen } from '@/modules/informes/informes.types';
import DashboardAvance from './components/DashboardAvance';
import ProgramacionEvaluaciones from './components/ProgramacionEvaluaciones';
import UsoSistemaPorProyecto from './components/UsoSistemaPorProyecto';
import { FichasCampoListado } from './components/FichasCampoListado';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_MONITORISTA } from '@/modules/auth/monitorista-access';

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

  const fichasCampo = item.fichasCampo ?? [];
  const todasFichasAprobadas = fichasCampo.length === 0 || fichasCampo.every((f) => f.aprobadaInforme);

  if (item.informe.estado === 'aprobado' && todasFichasAprobadas) {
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

function nombrePdfPrevisualizacion(nombreAgente: string): string {
  const slug = nombreAgente
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 80);
  return `previsualizacion-${slug || 'informe'}.pdf`;
}

/* ═══════════════════════════════════════════════════════════════════════════
   Página principal de Informes Técnicos
   ═══════════════════════════════════════════════════════════════════════════ */

export default function InformesPage() {
  const { usuario } = useAuth();
  const esMonitorista = usuario?.rol?.nombre === ROL_MONITORISTA;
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
  const [fichasCampoAbierto, setFichasCampoAbierto] = useState<Record<string, boolean>>({});
  const [avanceRefreshKey, setAvanceRefreshKey] = useState(0);
  const [programacionAbierto, setProgramacionAbierto] = useState(true);
  const [avanceAbierto, setAvanceAbierto] = useState(true);
  const [usoSistemaAbierto, setUsoSistemaAbierto] = useState(false);
  const previewEnCurso = useRef(false);

  /* Cargar proyectos al montar */
  useEffect(() => {
    informesService
      .listarProyectos()
      .then((lista) => {
        setProyectos(lista);
        const pidUrl = new URLSearchParams(window.location.search).get('proyecto_id');
        if (pidUrl && lista.some((p) => p.id === pidUrl)) {
          setProyectoId(pidUrl);
        } else if (lista.length > 0) {
          setProyectoId(lista[0].id);
        }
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
      const item = agentes.find((a) => a.agente.id === agenteId);
      const nombre = item?.agente.nombre ?? 'informe';
      await informesService.previsualizarDescarga(
        { proyectoId, agenteId },
        nombrePdfPrevisualizacion(nombre),
      );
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

  /* ═══════════════════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════════════════ */

  return (
    <>
      <CampoInformesTabs proyectoId={proyectoId} />
      <div className="flex flex-col gap-6">
      {/* Header */}
      <div>
        <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
          Informes Técnicos
        </h1>
        <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
          Generación y gestión de informes por agente de higiene ocupacional
        </p>
      </div>

      {agentes.some((a) => a.soportaFichaCampo) && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-950/20 px-4 py-3 text-[12px] text-amber-900 dark:text-amber-200/90">
          <p className="font-semibold mb-1">Dosimetría y Sílice: dos tipos de PDF</p>
          <p>
            <strong>Informe técnico</strong> (se sincroniza solo al guardar firmas; Previsualizar / Actualizar / Descargar): resumen del proyecto.
            <strong> Ficha de campo</strong> (<strong>Fichas de campo PDF</strong>): plantilla por trabajador de 2
            páginas (dosimetría o agentes químicos según el agente).
          </p>
        </div>
      )}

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

      </div>

      {/* Programación de evaluaciones por agente ocupacional — desplegable */}
      {proyectoId && !esMonitorista && (
        <div>
          <button
            type="button"
            onClick={() => setProgramacionAbierto((v) => !v)}
            className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#185FA5] dark:text-[#5a9fd4] hover:underline"
          >
            <IconChevronRight size={14} className={`transition-transform ${programacionAbierto ? 'rotate-90' : ''}`} />
            {programacionAbierto ? 'Ocultar' : 'Ver'} programar evaluaciones por agente ocupacional
          </button>

          {programacionAbierto && (
            <div className="mt-3">
              <ProgramacionEvaluaciones
                key={proyectoId}
                proyectoId={proyectoId}
                onGuardado={() => setAvanceRefreshKey((k) => k + 1)}
              />
            </div>
          )}
        </div>
      )}

      {/* Dashboard de avance de evaluaciones ocupacionales — desplegable */}
      {proyectoId && (
        <div>
          <button
            type="button"
            onClick={() => setAvanceAbierto((v) => !v)}
            className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#185FA5] dark:text-[#5a9fd4] hover:underline"
          >
            <IconChevronRight size={14} className={`transition-transform ${avanceAbierto ? 'rotate-90' : ''}`} />
            {avanceAbierto ? 'Ocultar' : 'Ver'} avance de evaluaciones ocupacionales
          </button>

          {avanceAbierto && (
            <div className="mt-3">
              <DashboardAvance proyectoId={proyectoId} key={`${proyectoId}-${avanceRefreshKey}`} />
            </div>
          )}
        </div>
      )}

      {/* Uso del sistema por proyecto — adopción real de la plataforma — desplegable */}
      <div>
        <button
          type="button"
          onClick={() => setUsoSistemaAbierto((v) => !v)}
          className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#185FA5] dark:text-[#5a9fd4] hover:underline"
        >
          <IconChevronRight size={14} className={`transition-transform ${usoSistemaAbierto ? 'rotate-90' : ''}`} />
          {usoSistemaAbierto ? 'Ocultar' : 'Ver'} uso del sistema por proyecto
        </button>

        {usoSistemaAbierto && (
          <div className="mt-3">
            <UsoSistemaPorProyecto />
          </div>
        )}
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
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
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
                className={`group relative flex flex-col rounded-2xl border p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(15,23,42,0.10)] ${cfg.borderColor} ${cfg.bgColor}`}
              >
                {/* Header de tarjeta */}
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="relative flex h-2.5 w-2.5 flex-shrink-0 items-center justify-center">
                      <span className={`absolute inline-flex h-full w-full rounded-full opacity-50 ${cfg.dotColor}`} />
                      <span className={`relative inline-flex h-2 w-2 rounded-full ${cfg.dotColor}`} />
                    </span>
                    <h3 className="text-[13px] font-semibold text-gray-800 dark:text-[#8ab4cc] truncate">
                      {item.agente.nombre}
                    </h3>
                  </div>
                  <span
                    className={`inline-flex items-center text-[10px] font-semibold px-2.5 py-0.5 rounded-full flex-shrink-0 ring-1 ring-inset ring-black/[0.06] dark:ring-white/[0.08] ${cfg.textColor} bg-white/70 dark:bg-black/25`}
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
                <div className="flex items-center gap-2 mb-4">
                  <span className="inline-flex items-center gap-1 rounded-md bg-white/70 dark:bg-black/20 px-2 py-1 text-[10.5px] text-gray-500 dark:text-[#5b7a8e] ring-1 ring-inset ring-black/[0.04] dark:ring-white/[0.06]">
                    <span className="font-bold text-gray-700 dark:text-[#7a9ab5]">{item.fichasCount}</span>
                    fichas
                  </span>
                  {item.informe && (
                    <span className="inline-flex items-center rounded-md bg-white/70 dark:bg-black/20 px-2 py-1 text-[10.5px] text-gray-500 dark:text-[#5b7a8e] ring-1 ring-inset ring-black/[0.04] dark:ring-white/[0.06]">
                      v<span className="font-bold text-gray-700 dark:text-[#7a9ab5]">{item.informe.versionActual}</span>
                    </span>
                  )}
                </div>

                {/* Acciones */}
                <div className="flex flex-wrap gap-2">
                  {cfg.canGenerate && (
                    <button
                      onClick={() => handleGenerar(item.agente.id)}
                      disabled={isBusy}
                      title="El informe se sincroniza solo al guardar firmas; usa este botón solo si necesitas forzar una actualización"
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#185FA5] text-white text-[11px] font-medium shadow-sm hover:bg-[#134a82] hover:shadow-[0_4px_12px_rgba(24,95,165,0.25)] transition-all duration-200 disabled:opacity-50 disabled:shadow-none"
                    >
                      {generando[item.agente.id] ? (
                        <IconLoader2 size={12} className="animate-spin" />
                      ) : (
                        <IconRefresh size={12} />
                      )}
                      Actualizar
                    </button>
                  )}

                  {cfg.canApprove && !esMonitorista && (() => {
                    const fichasCampo = item.fichasCampo ?? [];
                    const todasFichasAprobadas =
                      fichasCampo.length === 0 || fichasCampo.every((f) => f.aprobadaInforme);
                    return (
                      <button
                        onClick={() => handleAprobar(item.agente.id)}
                        disabled={isBusy || !todasFichasAprobadas}
                        title={
                          todasFichasAprobadas
                            ? undefined
                            : 'Todas las fichas de campo deben estar aprobadas antes de aprobar el informe'
                        }
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-medium shadow-sm hover:bg-emerald-700 hover:shadow-[0_4px_12px_rgba(5,150,105,0.25)] transition-all duration-200 disabled:opacity-50 disabled:shadow-none"
                      >
                        {aprobando[item.agente.id] ? (
                          <IconLoader2 size={12} className="animate-spin" />
                        ) : (
                          <IconCheck size={12} />
                        )}
                        Aprobar
                      </button>
                    );
                  })()}

                  {item.soportaFichaCampo && (
                    <button
                      type="button"
                      onClick={() =>
                        setFichasCampoAbierto((prev) => ({
                          ...prev,
                          [item.agente.id]: !prev[item.agente.id],
                        }))
                      }
                      className="group/fc flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-[#0B2341]/15 dark:border-[#5a8ab0]/30 bg-[#0B2341]/[0.04] dark:bg-[#0a1828] text-[11px] font-semibold text-[#0B2341] dark:text-[#8ab4cc] hover:bg-[#0B2341] hover:text-white hover:border-[#0B2341] dark:hover:bg-[#1a3a5c] dark:hover:text-white hover:shadow-[0_4px_14px_rgba(11,35,65,0.18)] transition-all duration-200 w-full justify-center mt-1"
                      title="Plantilla FICHA DE CAMPO por trabajador (distinto del informe técnico)"
                    >
                      <IconClipboardText size={13} stroke={2} />
                      Fichas de campo PDF
                      <IconChevronDown
                        size={12}
                        className={`transition-transform ${fichasCampoAbierto[item.agente.id] ? 'rotate-180' : ''}`}
                      />
                    </button>
                  )}
                </div>

                {item.soportaFichaCampo && fichasCampoAbierto[item.agente.id] && (
                  <div className="mt-3 pt-3 border-t border-[#0B2341]/15 dark:border-white/10 space-y-1.5">
                    {(item.fichasCampo?.length ?? 0) === 0 ? (
                      <p className="text-[10px] text-gray-500 dark:text-[#5b7a8e] px-1">
                        {item.plantillaFichaCampo === 'agentes_quimicos' ||
                        item.plantillaFichaCampo === 'humos_metalicos' ||
                        item.plantillaFichaCampo === 'gases' ||
                        item.plantillaFichaCampo === 'biologicos' ||
                        item.plantillaFichaCampo === 'estres_termico_calor' ||
                        item.plantillaFichaCampo === 'sonometria' ||
                        item.plantillaFichaCampo === 'iluminacion' ||
                        item.plantillaFichaCampo === 'radiacion_uv' ||
                        item.plantillaFichaCampo === 'factores_disergonomicos' ||
                        item.plantillaFichaCampo === 'factores_psicosociales' ||
                        item.plantillaFichaCampo === 'vibracion_mano_brazo' ||
                        item.plantillaFichaCampo === 'vibracion_cuerpo_completo'
                          ? `Sin fichas de campo. Registre evaluaciones en Campo → ${item.agente.nombre} y vuelva aquí para abrir el PDF.`
                          : 'Sin fichas de campo generadas. Cree el reporte en Campo → Dosimetría → Guardar y generar.'}
                      </p>
                    ) : (
                      <FichasCampoListado
                        fichasCampo={item.fichasCampo!}
                        plantillaFichaCampo={item.plantillaFichaCampo}
                        tieneInforme={!!item.informe}
                        puedeAprobarYEliminar={!esMonitorista}
                        onCambioAprobacion={() => {
                          void cargarAgentes(proyectoId);
                          setAvanceRefreshKey((k) => k + 1);
                        }}
                      />
                    )}
                  </div>
                )}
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
    </>
  );
}
