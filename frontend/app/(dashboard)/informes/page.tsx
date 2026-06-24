'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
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
  IconClipboardText,
  IconExternalLink,
  IconCopy,
  IconTable,
  IconFileTypeDoc,
  IconChevronRight,
} from '@tabler/icons-react';
import { getApiUrl } from '@/lib/api-url';
import { urlFichaCampoPdf } from '@/lib/ficha-campo-pdf';
import { informesService } from '@/modules/informes/informes.service';
import type { AgenteConFichas, ProyectoResumen, ResultadosResponse } from '@/modules/informes/informes.types';
import DashboardAvance from './components/DashboardAvance';
import ProgramacionEvaluaciones from './components/ProgramacionEvaluaciones';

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

function fmtFechaCorta(fecha: string): string {
  if (!fecha) return '—';
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return fecha;
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtFechaHora(fecha: string): string {
  if (!fecha) return '—';
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return fecha;
  return d.toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function resultadosATsv(data: ResultadosResponse): string {
  const headers = [
    'N°',
    'Fecha',
    'Área',
    'Puesto',
    'Fuente de exposición',
    'Evaluado',
    'Mín',
    'Máx',
    'Pico',
    'TWA',
    'Unidad',
    'Límite',
    'Supera límite',
  ];
  const filas = data.filas.map((f) => [
    String(f.numero),
    fmtFechaCorta(f.fechaCampo),
    f.areaEvaluado ?? '—',
    f.puestoEvaluado ?? '—',
    f.fuenteExposicion,
    f.nombreEvaluado ?? '—',
    f.valorMin ?? '—',
    f.valorMax ?? '—',
    f.valorPico ?? '—',
    f.valorTwa ?? '—',
    f.unidad,
    f.limitePermisible ?? '—',
    f.superaLimite ? 'Sí' : 'No',
  ]);
  return [headers.join('\t'), ...filas.map((r) => r.join('\t'))].join('\n');
}

function getEstadoFichaBadge(estado: string): { label: string; className: string } {
  if (estado === 'aprobada') {
    return {
      label: 'Aprobada',
      className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
    };
  }
  if (estado === 'observado') {
    return {
      label: 'Observada',
      className: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
    };
  }
  if (estado === 'anulado') {
    return {
      label: 'Anulada',
      className: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
    };
  }
  return {
    label: 'Pendiente de revisión',
    className: 'bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-400',
  };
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
  const [resultadosAgenteId, setResultadosAgenteId] = useState<string>('');
  const [resultados, setResultados] = useState<ResultadosResponse | null>(null);
  const [resultadosListosKey, setResultadosListosKey] = useState<string | null>(null);
  const [copiadoOk, setCopiadoOk] = useState(false);
  const [mostrarDetalle, setMostrarDetalle] = useState(false);
  const [avanceRefreshKey, setAvanceRefreshKey] = useState(0);
  const previewEnCurso = useRef(false);

  const agentesConFichas = useMemo(
    () => agentes.filter((a) => a.fichasCount > 0),
    [agentes],
  );

  const resultadosAgenteIdEfectivo = useMemo(() => {
    if (agentesConFichas.length === 0) return '';
    if (resultadosAgenteId && agentesConFichas.some((a) => a.agente.id === resultadosAgenteId)) {
      return resultadosAgenteId;
    }
    return agentesConFichas[0].agente.id;
  }, [agentesConFichas, resultadosAgenteId]);

  const resultadosKey = proyectoId && resultadosAgenteIdEfectivo
    ? `${proyectoId}:${resultadosAgenteIdEfectivo}`
    : null;

  const resultadosVisibles = useMemo(() => {
    if (!resultadosKey || !resultados || resultadosListosKey !== resultadosKey) return null;
    if (resultados.proyecto.id !== proyectoId) return null;
    if (resultados.agente.id !== resultadosAgenteIdEfectivo) return null;
    return resultados;
  }, [resultadosKey, resultadosListosKey, resultados, proyectoId, resultadosAgenteIdEfectivo]);

  const loadingResultados = Boolean(resultadosKey && resultadosListosKey !== resultadosKey);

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

  useEffect(() => {
    if (!resultadosKey) return;

    let cancelled = false;
    const [pid, aid] = resultadosKey.split(':');

    void informesService
      .obtenerResultados(pid, aid)
      .then((data) => {
        if (!cancelled) setResultados(data);
      })
      .catch((e) => {
        if (!cancelled) setError(getErrorMessage(e));
      })
      .finally(() => {
        if (!cancelled) setResultadosListosKey(resultadosKey);
      });

    return () => { cancelled = true; };
  }, [resultadosKey]);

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

  const copiarResultados = async () => {
    if (!resultadosVisibles || resultadosVisibles.filas.length === 0) return;
    try {
      await navigator.clipboard.writeText(resultadosATsv(resultadosVisibles));
      setCopiadoOk(true);
      setTimeout(() => setCopiadoOk(false), 2000);
    } catch (e) {
      setError(getErrorMessage(e));
    }
  };

  const exportarFichasExcel = (scope: 'proyecto' | 'todos') => {
    const base = `${getApiUrl()}/monitoreo/fichas/export`;
    const url =
      scope === 'proyecto' && proyectoId
        ? `${base}?proyecto_id=${encodeURIComponent(proyectoId)}`
        : base;
    window.open(url, '_blank');
  };

  /* ═══════════════════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════════════════ */

  return (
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
            <strong>Informe técnico</strong> (Previsualizar / Generar / Descargar): resumen del proyecto.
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
            onChange={(e) => {
              setProyectoId(e.target.value);
              setResultadosAgenteId('');
              setResultadosListosKey(null);
            }}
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

      {/* Programación y dashboard de avance de evaluaciones ocupacionales */}
      {proyectoId && (
        <>
          <ProgramacionEvaluaciones
            key={proyectoId}
            proyectoId={proyectoId}
            onGuardado={() => setAvanceRefreshKey((k) => k + 1)}
          />
          <DashboardAvance proyectoId={proyectoId} key={`${proyectoId}-${avanceRefreshKey}`} />
        </>
      )}

      {/* Toggle: tabla detallada de resultados (HU-13), conservada sin cambios */}
      <button
        type="button"
        onClick={() => setMostrarDetalle((v) => !v)}
        className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#185FA5] dark:text-[#5a9fd4] hover:underline"
      >
        <IconChevronRight size={14} className={`transition-transform ${mostrarDetalle ? 'rotate-90' : ''}`} />
        {mostrarDetalle ? 'Ocultar' : 'Ver'} tabla detallada de resultados y exportaciones
      </button>

      {/* Resultados consolidados (HU-13) */}
      {mostrarDetalle && (
      <div className="rounded-xl border border-[#185FA5]/25 dark:border-[#185FA5]/35 bg-[#185FA5]/[0.04] dark:bg-[#185FA5]/10 px-4 py-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <IconTable size={18} className="text-[#185FA5] dark:text-[#5a9fd4]" />
              <p className="text-[12.5px] font-semibold text-[#0B2341] dark:text-[#8ab4cc]">
                Resultados — tabla para informe técnico
              </p>
            </div>
            <p className="text-[11px] text-gray-500 dark:text-[#5b7a8e] mt-1 max-w-2xl">
              Vista por agente (área → fecha). Excel exporta todas las fichas del proyecto (todos los agentes).
              Word y copiar tabla usan el agente seleccionado.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="relative">
              <select
                value={resultadosAgenteIdEfectivo}
                onChange={(e) => setResultadosAgenteId(e.target.value)}
                disabled={loading || agentesConFichas.length === 0}
                className="appearance-none pl-3 pr-9 py-2 rounded-lg border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] text-[11.5px] text-gray-700 dark:text-[#8ab4cc] min-w-[200px]"
              >
                {agentesConFichas.map((a) => (
                    <option key={a.agente.id} value={a.agente.id}>
                      {a.agente.nombre}
                    </option>
                  ))}
              </select>
              <IconChevronDown
                size={12}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
              />
            </div>
            <button
              type="button"
              onClick={() => void copiarResultados()}
              disabled={!resultadosVisibles?.filas.length || loadingResultados}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] text-[11.5px] font-medium text-gray-700 dark:text-[#8ab4cc] hover:bg-gray-50 dark:hover:bg-[#1a3a5c] transition-colors disabled:opacity-50"
            >
              <IconCopy size={14} />
              {copiadoOk ? 'Copiado' : 'Copiar tabla'}
            </button>
            <button
              type="button"
              onClick={() => exportarFichasExcel('proyecto')}
              disabled={!proyectoId || loadingProyectos}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-white dark:bg-[#0e1c2f] text-[11.5px] font-medium text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors disabled:opacity-50"
              title="Excel con todas las fichas del proyecto (todos los agentes)"
            >
              <IconDownload size={14} />
              Excel proyecto
            </button>
            <button
              type="button"
              onClick={() => exportarFichasExcel('todos')}
              disabled={loadingProyectos}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-white dark:bg-[#0e1c2f] text-[11.5px] font-medium text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors disabled:opacity-50"
              title="Excel con fichas de todos los proyectos"
            >
              <IconDownload size={14} />
              Excel todos
            </button>
            <button
              type="button"
              onClick={() =>
                resultadosAgenteIdEfectivo &&
                informesService.exportarResultadosWord(proyectoId, resultadosAgenteIdEfectivo)
              }
              disabled={!resultadosAgenteIdEfectivo || loadingResultados}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#185FA5] text-[11.5px] font-medium text-white hover:bg-[#134a82] transition-colors disabled:opacity-50"
            >
              <IconFileTypeDoc size={14} />
              Word
            </button>
          </div>
        </div>

        {loadingResultados && (
          <div className="flex items-center gap-2 py-8 justify-center text-gray-400 dark:text-[#5b7a8e] text-[12px]">
            <IconLoader2 size={16} className="animate-spin" />
            Cargando resultados...
          </div>
        )}

        {!loadingResultados && resultadosVisibles && resultadosVisibles.filas.length === 0 && (
          <p className="text-[11px] text-gray-500 dark:text-[#5b7a8e] py-4 text-center">
            No hay fichas de monitoreo para este agente en el proyecto seleccionado.
          </p>
        )}

        {!loadingResultados && resultadosVisibles && resultadosVisibles.filas.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-gray-200/80 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f]">
            <table className="w-full text-[10.5px] border-collapse min-w-[900px]">
              <thead>
                <tr className="bg-[#0B2341] text-white">
                  {['N°', 'Fecha', 'Área', 'Puesto', 'Fuente exposición', 'Evaluado', 'Mín', 'Máx', 'Pico', 'TWA', 'Un.', 'Lím.', 'Supera'].map(
                    (h) => (
                      <th key={h} className="px-2 py-2.5 font-semibold text-center whitespace-nowrap">
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {resultadosVisibles.filas.map((f) => (
                  <tr
                    key={f.id}
                    className={`border-t border-gray-100 dark:border-white/[0.05] ${
                      f.superaLimite
                        ? 'bg-red-50/80 dark:bg-red-950/20'
                        : f.numero % 2 === 0
                          ? 'bg-gray-50/50 dark:bg-[#0a1828]/50'
                          : ''
                    }`}
                  >
                    <td className="px-2 py-2 text-center font-medium">{f.numero}</td>
                    <td className="px-2 py-2 text-center whitespace-nowrap">{fmtFechaCorta(f.fechaCampo)}</td>
                    <td className="px-2 py-2">{f.areaEvaluado ?? '—'}</td>
                    <td className="px-2 py-2">{f.puestoEvaluado ?? '—'}</td>
                    <td className="px-2 py-2 max-w-[200px]">{f.fuenteExposicion}</td>
                    <td className="px-2 py-2">{f.nombreEvaluado ?? '—'}</td>
                    <td className="px-2 py-2 text-center">{f.valorMin ?? '—'}</td>
                    <td className="px-2 py-2 text-center">{f.valorMax ?? '—'}</td>
                    <td className="px-2 py-2 text-center">{f.valorPico ?? '—'}</td>
                    <td className="px-2 py-2 text-center">{f.valorTwa ?? '—'}</td>
                    <td className="px-2 py-2 text-center">{f.unidad}</td>
                    <td className="px-2 py-2 text-center">{f.limitePermisible ?? '—'}</td>
                    <td
                      className={`px-2 py-2 text-center font-semibold ${
                        f.superaLimite ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {f.superaLimite ? 'Sí' : 'No'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="px-3 py-2 border-t border-gray-100 dark:border-white/[0.05] text-[10px] text-gray-500 dark:text-[#5b7a8e] flex flex-wrap gap-x-4 gap-y-1">
              <span>
                <strong>{resultadosVisibles.totalFichas}</strong> evaluaciones
              </span>
              {resultadosVisibles.fichasSuperaLimite > 0 && (
                <span className="text-red-600 dark:text-red-400">
                  <strong>{resultadosVisibles.fichasSuperaLimite}</strong> superan el límite
                </span>
              )}
            </div>
          </div>
        )}
      </div>
      )}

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

                  {item.soportaFichaCampo && (
                    <button
                      type="button"
                      onClick={() =>
                        setFichasCampoAbierto((prev) => ({
                          ...prev,
                          [item.agente.id]: !prev[item.agente.id],
                        }))
                      }
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border-2 border-[#0B2341] dark:border-[#5a8ab0] bg-[#f4f6f8] dark:bg-[#0a1828] text-[11px] font-semibold text-[#0B2341] dark:text-[#8ab4cc] hover:bg-[#0B2341] hover:text-white dark:hover:bg-[#1a3a5c] dark:hover:text-white transition-colors w-full justify-center mt-1"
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
                      item.fichasCampo!.map((f) => {
                        const badge = getEstadoFichaBadge(f.estadoFicha);
                        return (
                          <a
                            key={f.id}
                            href={urlFichaCampoPdf(f.id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-white dark:bg-[#0e1c2f] border border-[#0B2341]/20 dark:border-white/10 text-[10px] text-gray-700 dark:text-[#8ab4cc] hover:border-[#0B2341] hover:bg-[#0B2341]/5 dark:hover:bg-[#1a3a5c]/40 transition-colors group"
                          >
                            <span className="min-w-0 truncate">
                              <span className="font-semibold text-[#0B2341] dark:text-white">
                                {f.nombreEvaluado ??
                                  f.puntoMonitoreo ??
                                  (item.plantillaFichaCampo === 'sonometria' ||
                                  item.plantillaFichaCampo === 'iluminacion'
                                    ? 'Área sin nombre'
                                    : 'Sin nombre')}
                              </span>
                              {f.dniEvaluado ? (
                                <span className="text-gray-400 dark:text-[#5b7a8e]"> · DNI {f.dniEvaluado}</span>
                              ) : null}
                              {f.codigoCadena ? (
                                <span className="text-gray-400 dark:text-[#5b7a8e]"> · {f.codigoCadena}</span>
                              ) : null}
                            </span>
                            <span className="flex items-center gap-2 shrink-0">
                              <span
                                className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                              <span className="text-gray-400 dark:text-[#5b7a8e] whitespace-nowrap">
                                {fmtFechaHora(f.createdAt)}
                              </span>
                              <span className="flex items-center gap-0.5 font-medium text-[#0B2341] dark:text-[#8ab4cc] group-hover:underline whitespace-nowrap underline">
                                Abrir PDF
                                <IconExternalLink size={11} />
                              </span>
                            </span>
                          </a>
                        );
                      })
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
  );
}
