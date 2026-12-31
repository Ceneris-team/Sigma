'use client';

import { useMemo, useState } from 'react';
import {
  IconChevronLeft,
  IconRefresh,
  IconLoader2,
  IconCheck,
  IconClipboardText,
  IconChevronDown,
  IconEye,
  IconDownload,
  IconClock,
  IconCircleCheck,
  IconPencil,
  IconBan,
  IconStack2,
  IconFileAnalytics,
  IconReportAnalytics,
} from '@tabler/icons-react';
import { informesService } from '@/modules/informes/informes.service';
import type { AgenteConFichas, ConteoEstadosFicha } from '@/modules/informes/informes.types';
import { getAgentVisual } from '@/components/campo/agentIcons';
import { ORDEN_VISUAL_AGENTES } from '@/components/campo/AgentPicker';
import { FichasCampoListado } from './FichasCampoListado';

function rangoVisualAgente(nombre: string): number {
  const i = ORDEN_VISUAL_AGENTES.indexOf(nombre);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
}

/* ═══════════════════════════════════════════════════════════════════════════
   Utilidades
   ═══════════════════════════════════════════════════════════════════════════ */

function getErrorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Error inesperado';
}

function nombrePdfPrevisualizacion(nombreAgente: string): string {
  const slug = nombreAgente
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 80);
  return `previsualizacion-${slug || 'informe'}.pdf`;
}

/** Fichas "enviadas" que se muestran en el contador de la tarjeta (excluye anuladas). */
function totalEnviadas(c: ConteoEstadosFicha): number {
  return c.pendiente + c.aprobada + c.observada;
}

/* ═══════════════════════════════════════════════════════════════════════════
   Barra de resumen por estado (Pendientes / Observadas / Anuladas / Aprobadas)
   ═══════════════════════════════════════════════════════════════════════════ */

interface ChipDef {
  key: keyof ConteoEstadosFicha | 'total';
  label: string;
  valor: number;
  Icon: typeof IconClock;
  /** clases de color (texto + fondo + borde + icono) en claro y oscuro */
  wrap: string;
  iconCls: string;
}

function ResumenEstadosBar({ totales }: { totales: ConteoEstadosFicha }) {
  const total = totalEnviadas(totales) + totales.anulada;
  const chips: ChipDef[] = [
    {
      key: 'total',
      label: 'Enviadas',
      valor: total,
      Icon: IconStack2,
      wrap: 'border-project/20 bg-project/[0.06] dark:border-project/30 dark:bg-project/10',
      iconCls: 'text-project',
    },
    {
      key: 'pendiente',
      label: 'Pendientes',
      valor: totales.pendiente,
      Icon: IconClock,
      wrap: 'border-sky-200 bg-sky-50/70 dark:border-sky-500/25 dark:bg-sky-950/20',
      iconCls: 'text-sky-600 dark:text-sky-400',
    },
    {
      key: 'observada',
      label: 'Observadas',
      valor: totales.observada,
      Icon: IconPencil,
      wrap: 'border-amber-200 bg-amber-50/70 dark:border-amber-500/25 dark:bg-amber-950/20',
      iconCls: 'text-amber-600 dark:text-amber-400',
    },
    {
      key: 'anulada',
      label: 'Anuladas',
      valor: totales.anulada,
      Icon: IconBan,
      wrap: 'border-red-200 bg-red-50/70 dark:border-red-500/25 dark:bg-red-950/20',
      iconCls: 'text-red-600 dark:text-red-400',
    },
    {
      key: 'aprobada',
      label: 'Aprobadas',
      valor: totales.aprobada,
      Icon: IconCircleCheck,
      wrap: 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/25 dark:bg-emerald-950/20',
      iconCls: 'text-emerald-600 dark:text-emerald-400',
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
      {chips.map((chip, i) => (
        <div
          key={chip.key}
          style={{ ['--i' as string]: i }}
          className={`animate-agent-card-in flex items-center gap-3 rounded-xl border px-3.5 py-3 transition-all duration-200 hover:-translate-y-0.5 ${chip.wrap}`}
        >
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/70 dark:bg-black/25 ${chip.iconCls}`}>
            <chip.Icon size={18} stroke={1.9} />
          </span>
          <div className="min-w-0">
            <p className="text-[18px] font-bold leading-none text-gray-800 dark:text-white tabular-nums">
              {chip.valor}
            </p>
            <p className="text-[10.5px] font-medium text-gray-500 dark:text-project-muted mt-0.5 truncate">
              {chip.label}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Estado del informe técnico del agente (para el drill-down)
   ═══════════════════════════════════════════════════════════════════════════ */

function getInformeConfig(item: AgenteConFichas) {
  const enviadas = totalEnviadas(item.conteoEstados);
  if (enviadas === 0) {
    return { label: 'Sin fichas', dot: 'bg-gray-300 dark:bg-gray-600', canGenerate: false, canApprove: false, canDownload: false };
  }
  if (!item.informe) {
    return { label: 'Pendiente de generar', dot: 'bg-amber-400', canGenerate: true, canApprove: false, canDownload: false };
  }
  const fichasCampo = item.fichasCampo ?? [];
  const todasAprobadas = fichasCampo.length === 0 || fichasCampo.every((f) => f.aprobadaInforme);
  if (item.informe.estado === 'aprobado' && todasAprobadas) {
    return { label: 'Aprobado', dot: 'bg-emerald-500', canGenerate: true, canApprove: false, canDownload: true };
  }
  return { label: 'En revisión', dot: 'bg-blue-500', canGenerate: true, canApprove: !todasAprobadas ? false : true, canDownload: true };
}

/* ═══════════════════════════════════════════════════════════════════════════
   Tarjeta de agente (grid) — estilo Cerro Verde en paleta San Martín
   ═══════════════════════════════════════════════════════════════════════════ */

interface RippleData {
  id: number;
  x: number;
  y: number;
  size: number;
}

function AgenteCard({
  item,
  index,
  numero,
  onSelect,
}: {
  item: AgenteConFichas;
  index: number;
  numero: number;
  onSelect: () => void;
}) {
  const [ripples, setRipples] = useState<RippleData[]>([]);
  const { Icon, color } = getAgentVisual(item.agente.nombre, index);
  const enviadas = totalEnviadas(item.conteoEstados);
  const { observada, anulada } = item.conteoEstados;

  const lanzarRipple = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const ripple: RippleData = {
      id: Date.now(),
      x: e.clientX - rect.left - size / 2,
      y: e.clientY - rect.top - size / 2,
      size,
    };
    setRipples((prev) => [...prev, ripple]);
    setTimeout(() => setRipples((prev) => prev.filter((r) => r.id !== ripple.id)), 500);
  };

  return (
    <button
      type="button"
      onClick={onSelect}
      onMouseDown={lanzarRipple}
      style={{ ['--i' as string]: index }}
      className="group animate-agent-card-in relative flex flex-col items-center justify-start gap-2 overflow-hidden rounded-2xl border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-project-panel pt-7 pb-3.5 px-3 min-h-[148px] text-center shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-all duration-300 ease-out hover:-translate-y-1 hover:border-project/40 dark:hover:border-project/40 hover:shadow-[0_14px_34px_color-mix(in_srgb,_var(--lg-primary)_14%,_transparent)]"
    >
      {ripples.map((r) => (
        <span
          key={r.id}
          className="card-ripple"
          style={{ left: r.x, top: r.y, width: r.size, height: r.size, background: 'color-mix(in srgb, var(--lg-primary) 30%, transparent)' }}
        />
      ))}

      {/* Ribbon superior: distingue estas tarjetas (informe) de las de fichas de campo */}
      <span
        className="absolute inset-x-0 top-0 flex items-center justify-between px-2 py-1 text-[9.5px] font-semibold uppercase tracking-wide"
        style={{
          background: `linear-gradient(90deg, ${color}22, ${color}0f)`,
          color,
        }}
      >
        <span className="flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-white/80 dark:bg-black/40 px-1 text-[10px] font-bold tabular-nums shadow-sm">
          {numero}
        </span>
        <span className="flex items-center gap-1 opacity-90">
          <IconReportAnalytics size={11} stroke={2.2} />
          Informe
        </span>
      </span>

      {/* Badges de observadas / anuladas justo debajo del ribbon */}
      {(observada > 0 || anulada > 0) && (
        <div className="absolute right-1.5 top-[22px] flex gap-1">
          {observada > 0 && (
            <span className="flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[9.5px] font-bold text-white shadow-sm" title={`${observada} observada(s)`}>
              {observada}
            </span>
          )}
          {anulada > 0 && (
            <span className="flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[9.5px] font-bold text-white shadow-sm" title={`${anulada} anulada(s)`}>
              {anulada}
            </span>
          )}
        </div>
      )}

      <span
        className="flex h-11 w-11 items-center justify-center rounded-xl transition-transform duration-300 ease-out group-hover:scale-110"
        style={{
          background: `linear-gradient(145deg, ${color}, ${color}cc)`,
          boxShadow: `0 6px 16px ${color}40`,
        }}
      >
        <span className="h-[22px] w-[22px] [&>svg]:h-[22px] [&>svg]:w-[22px]">
          <Icon />
        </span>
      </span>

      <span className="text-[12.5px] font-semibold leading-tight text-gray-700 dark:text-project-label line-clamp-2">
        {item.agente.nombre}
      </span>

      <span
        className={`inline-flex items-center justify-center rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
          enviadas > 0
            ? 'bg-project/10 text-project dark:bg-project/15'
            : 'bg-gray-100 text-gray-400 dark:bg-white/5 dark:text-project-muted'
        }`}
      >
        {enviadas} ficha{enviadas === 1 ? '' : 's'}
      </span>
    </button>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Panel principal: grid de agentes + drill-down
   ═══════════════════════════════════════════════════════════════════════════ */

export function AgentesFichasPanel({
  proyectoId,
  agentes,
  totalesEstados,
  esMonitorista,
  onRecargar,
  onError,
}: {
  proyectoId: string;
  agentes: AgenteConFichas[];
  totalesEstados: ConteoEstadosFicha;
  esMonitorista: boolean;
  onRecargar: () => void | Promise<void>;
  onError: (mensaje: string) => void;
}) {
  const [agenteSelId, setAgenteSelId] = useState<string | null>(null);
  const [generando, setGenerando] = useState<Record<string, boolean>>({});
  const [previsualizando, setPrevisualizando] = useState<Record<string, boolean>>({});
  const [descargando, setDescargando] = useState<Record<string, boolean>>({});
  const [aprobando, setAprobando] = useState<Record<string, boolean>>({});
  const [fichasPdfAbierto, setFichasPdfAbierto] = useState(false);

  const agenteSel = useMemo(
    () => agentes.find((a) => a.agente.id === agenteSelId) ?? null,
    [agentes, agenteSelId],
  );

  const agentesOrdenados = useMemo(
    () =>
      [...agentes].sort(
        (a, b) => rangoVisualAgente(a.agente.nombre) - rangoVisualAgente(b.agente.nombre),
      ),
    [agentes],
  );

  /* ── Acciones sobre el informe técnico ────────────────────────────── */

  const handleGenerar = async (agenteId: string) => {
    setGenerando((p) => ({ ...p, [agenteId]: true }));
    try {
      await informesService.generar({ proyectoId, agenteId });
      await onRecargar();
    } catch (e) {
      onError(getErrorMessage(e));
    } finally {
      setGenerando((p) => ({ ...p, [agenteId]: false }));
    }
  };

  const handlePrevisualizar = async (agenteId: string) => {
    if (previsualizando[agenteId]) return;
    setPrevisualizando((p) => ({ ...p, [agenteId]: true }));
    try {
      const nombre = agenteSel?.agente.nombre ?? 'informe';
      await informesService.previsualizarDescarga({ proyectoId, agenteId }, nombrePdfPrevisualizacion(nombre));
    } catch (e) {
      onError(getErrorMessage(e));
    } finally {
      setPrevisualizando((p) => ({ ...p, [agenteId]: false }));
    }
  };

  const handleDescargar = async (agenteId: string) => {
    const item = agentes.find((a) => a.agente.id === agenteId);
    if (!item?.informe) return;
    setDescargando((p) => ({ ...p, [agenteId]: true }));
    try {
      const informesData = await informesService.listarPorProyecto(proyectoId);
      const informe = informesData.find((i) => i.id === item.informe!.id);
      const ultimaVersion = informe?.versiones[0];
      if (!ultimaVersion) {
        onError('No se encontró versión para descargar');
        return;
      }
      await informesService.descargar(ultimaVersion.id, ultimaVersion.archivoNombre);
    } catch (e) {
      onError(getErrorMessage(e));
    } finally {
      setDescargando((p) => ({ ...p, [agenteId]: false }));
    }
  };

  const handleAprobar = async (agenteId: string) => {
    const item = agentes.find((a) => a.agente.id === agenteId);
    if (!item?.informe) return;
    setAprobando((p) => ({ ...p, [agenteId]: true }));
    try {
      const informesData = await informesService.listarPorProyecto(proyectoId);
      const informe = informesData.find((i) => i.id === item.informe!.id);
      const ultimaVersion = informe?.versiones.find((v: { estado: string }) => v.estado === 'borrador');
      if (!ultimaVersion) {
        onError('No hay versión pendiente de aprobación');
        return;
      }
      await informesService.aprobar({ versionId: ultimaVersion.id });
      await onRecargar();
    } catch (e) {
      onError(getErrorMessage(e));
    } finally {
      setAprobando((p) => ({ ...p, [agenteId]: false }));
    }
  };

  /* ── Vista de grid ────────────────────────────────────────────────── */

  if (!agenteSel) {
    return (
      <div className="flex flex-col gap-5">
        <ResumenEstadosBar totales={totalesEstados} />

        <div>
          <div className="mb-3">
            <h2 className="text-[14px] font-semibold text-gray-800 dark:text-project-label">
              Fichas de campo por agente de higiene
            </h2>
            <p className="text-[11.5px] text-gray-400 dark:text-project-muted mt-0.5">
              Seleccione un agente para ver el listado de fichas, su estado y el monitorista que evaluó.
            </p>
          </div>

          {agentes.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-gray-400 dark:text-project-muted">
              <IconFileAnalytics size={38} className="mb-3 opacity-40" />
              <p className="text-[13px]">No hay agentes configurados</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {agentesOrdenados.map((item, index) => (
                <AgenteCard
                  key={item.agente.id}
                  item={item}
                  index={index}
                  numero={index + 1}
                  onSelect={() => {
                    setFichasPdfAbierto(false);
                    setAgenteSelId(item.agente.id);
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ── Vista de drill-down (un agente) ──────────────────────────────── */

  const cfg = getInformeConfig(agenteSel);
  const { Icon, color } = getAgentVisual(
    agenteSel.agente.nombre,
    agentes.findIndex((a) => a.agente.id === agenteSel.agente.id),
  );
  // Sin proyecto (espacio sin subproyectos aún) se muestra el catálogo de
  // agentes, pero no hay informe que generar, previsualizar ni aprobar.
  const isBusy =
    !proyectoId ||
    generando[agenteSel.agente.id] ||
    previsualizando[agenteSel.agente.id] ||
    descargando[agenteSel.agente.id] ||
    aprobando[agenteSel.agente.id];
  const fichas = agenteSel.fichasCampo ?? [];

  return (
    <div className="flex flex-col gap-5 animate-fade-in">
      {/* Encabezado del agente */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setAgenteSelId(null)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200 dark:border-white/[0.08] text-gray-500 dark:text-project-muted hover:bg-gray-50 dark:hover:bg-project/10 hover:text-project transition-colors"
            aria-label="Volver a agentes"
          >
            <IconChevronLeft size={17} />
          </button>
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
            style={{ background: `linear-gradient(145deg, ${color}, ${color}cc)`, boxShadow: `0 6px 16px ${color}40` }}
          >
            <span className="h-[22px] w-[22px] [&>svg]:h-[22px] [&>svg]:w-[22px]">
              <Icon />
            </span>
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold text-[#0B2341] dark:text-white truncate">
              {agenteSel.agente.nombre}
            </h2>
            <p className="flex items-center gap-1.5 text-[11.5px] text-gray-500 dark:text-project-muted">
              <span className={`inline-block h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
              {cfg.label} · {totalEnviadas(agenteSel.conteoEstados)} ficha
              {totalEnviadas(agenteSel.conteoEstados) === 1 ? '' : 's'} enviada
              {totalEnviadas(agenteSel.conteoEstados) === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        {/* Acciones del informe técnico */}
        <div className="flex flex-wrap items-center gap-2">
          {cfg.canGenerate && (
            <button
              onClick={() => handleGenerar(agenteSel.agente.id)}
              disabled={isBusy}
              title="El informe se sincroniza al guardar firmas; usa este botón para forzar una actualización"
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-project text-on-project text-[11.5px] font-medium shadow-sm hover:bg-project-hover hover:shadow-[0_4px_12px_color-mix(in_srgb,_var(--lg-primary)_25%,_transparent)] transition-all disabled:opacity-50 disabled:shadow-none"
            >
              {generando[agenteSel.agente.id] ? (
                <IconLoader2 size={13} className="animate-spin" />
              ) : (
                <IconRefresh size={13} />
              )}
              Actualizar informe
            </button>
          )}

          {cfg.canGenerate && (
            <button
              onClick={() => handlePrevisualizar(agenteSel.agente.id)}
              disabled={isBusy}
              title="Descargar un PDF de previsualización del informe técnico"
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-white/[0.08] text-[11.5px] font-medium text-gray-600 dark:text-project-label hover:bg-gray-50 dark:hover:bg-project/10 transition-colors disabled:opacity-50"
            >
              {previsualizando[agenteSel.agente.id] ? (
                <IconLoader2 size={13} className="animate-spin" />
              ) : (
                <IconEye size={13} />
              )}
              Previsualizar
            </button>
          )}

          {cfg.canDownload && (
            <button
              onClick={() => handleDescargar(agenteSel.agente.id)}
              disabled={isBusy}
              title="Descargar la última versión del informe técnico"
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-white/[0.08] text-[11.5px] font-medium text-gray-600 dark:text-project-label hover:bg-gray-50 dark:hover:bg-project/10 transition-colors disabled:opacity-50"
            >
              {descargando[agenteSel.agente.id] ? (
                <IconLoader2 size={13} className="animate-spin" />
              ) : (
                <IconDownload size={13} />
              )}
              Descargar
            </button>
          )}

          {cfg.canApprove && !esMonitorista && (
            <button
              onClick={() => handleAprobar(agenteSel.agente.id)}
              disabled={isBusy}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11.5px] font-medium shadow-sm hover:bg-emerald-700 hover:shadow-[0_4px_12px_rgba(5,150,105,0.25)] transition-all disabled:opacity-50 disabled:shadow-none"
            >
              {aprobando[agenteSel.agente.id] ? (
                <IconLoader2 size={13} className="animate-spin" />
              ) : (
                <IconCheck size={13} />
              )}
              Aprobar informe
            </button>
          )}

          {agenteSel.soportaFichaCampo && (
            <button
              type="button"
              onClick={() => setFichasPdfAbierto((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#0B2341]/15 dark:border-[#5a8ab0]/30 bg-[#0B2341]/[0.04] dark:bg-project-input text-[11.5px] font-semibold text-[#0B2341] dark:text-project-label hover:bg-[#0B2341] hover:text-white dark:hover:bg-project/10 dark:hover:text-white transition-all"
              title="Plantilla FICHA DE CAMPO por trabajador (distinta del informe técnico)"
            >
              <IconClipboardText size={14} stroke={2} />
              Fichas de campo PDF
              <IconChevronDown size={12} className={`transition-transform ${fichasPdfAbierto ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {agenteSel.soportaFichaCampo && fichasPdfAbierto && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/20 px-3.5 py-2.5 text-[11.5px] text-amber-900 dark:text-amber-200/90">
          Cada nombre de trabajador en la tabla es un enlace: ábrelo para ver su
          <strong> ficha de campo en PDF</strong> (plantilla de 2 páginas por trabajador) y revisarla.
        </div>
      )}

      {/* Listado de fichas del agente */}
      <div className="rounded-2xl border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-project-panel p-4 animate-slide-up-fade">
        {fichas.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center text-gray-400 dark:text-project-muted">
            <IconFileAnalytics size={34} className="mb-2.5 opacity-40" />
            <p className="text-[12.5px]">
              Aún no hay fichas enviadas para {agenteSel.agente.nombre}.
            </p>
            <p className="text-[11px] mt-1">
              Cuando un monitorista registre y envíe una ficha de este agente, aparecerá aquí.
            </p>
          </div>
        ) : (
          <FichasCampoListado
            fichasCampo={fichas}
            plantillaFichaCampo={agenteSel.plantillaFichaCampo}
            tieneInforme={!!agenteSel.informe}
            puedeAprobarYEliminar={!esMonitorista}
            onCambioAprobacion={() => void onRecargar()}
          />
        )}
      </div>
    </div>
  );
}
