'use client';

import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  IconLoader2,
  IconAlertCircle,
  IconChartBar,
  IconChevronDown,
  IconRefresh,
  IconChevronRight,
  IconBuildingFactory2,
} from '@tabler/icons-react';
import { CampoInformesTabs } from '@/components/campo/CampoInformesTabs';
import { informesService } from '@/modules/informes/informes.service';
import { reportesCampoService } from '@/modules/reportes-campo/reportes-campo.service';
import type { AgenteConFichas, ConteoEstadosFicha, ProyectoResumen } from '@/modules/informes/informes.types';
import type { AvanceMonitoristasResponse } from '@/modules/reportes-campo/types';
import DashboardAvance from './components/DashboardAvance';
import ProgramacionEvaluaciones from './components/ProgramacionEvaluaciones';
import { AgentesFichasPanel } from './components/AgentesFichasPanel';
import CrearProyectoModal from '@/components/proyectos/CrearProyectoModal';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_MONITORISTA } from '@/modules/auth/monitorista-access';

const CONTEO_ESTADOS_VACIO: ConteoEstadosFicha = {
  pendiente: 0,
  aprobada: 0,
  observada: 0,
  anulada: 0,
};

/** Valor del <select> de proyecto que abre el modal de "Crear nuevo proyecto". */
const OPCION_NUEVO_PROYECTO = '__nuevo__';

function getErrorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Error inesperado';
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
  const [totalesEstados, setTotalesEstados] = useState<ConteoEstadosFicha>(CONTEO_ESTADOS_VACIO);
  const [loading, setLoading] = useState(false);
  const [loadingProyectos, setLoadingProyectos] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [datosAvanceMonitoristas, setDatosAvanceMonitoristas] = useState<AvanceMonitoristasResponse | null>(null);
  const [avanceRefreshKey, setAvanceRefreshKey] = useState(0);
  // Ambos paneles arrancan plegados: al entrar a Informes lo primero que se ve
  // es el resumen de fichas por estado, no los tableros desglosados.
  const [programacionAbierto, setProgramacionAbierto] = useState(false);
  const [avanceAbierto, setAvanceAbierto] = useState(false);

  // Modal "Crear nuevo proyecto" (opción del desplegable de proyecto). Se
  // monta por portal, igual que en Cronograma.
  const [modalCrearOpen, setModalCrearOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  /** Carga el listado de proyectos del espacio y selecciona `preferido` (o el
   *  de la URL, o el primero). Sin proyectos, muestra el catálogo de agentes.
   *  No enciende `loadingProyectos` (arranca en true; quien recarga lo pone). */
  const cargarProyectos = useCallback(async (preferido?: string) => {
    try {
      const lista = await informesService.listarProyectos();
      setProyectos(lista);
      const pidUrl = new URLSearchParams(window.location.search).get('proyecto_id');
      const candidato = [preferido, pidUrl].find((id) => id && lista.some((p) => p.id === id));
      if (candidato) {
        setProyectoId(candidato);
      } else if (lista.length > 0) {
        setProyectoId(lista[0].id);
      } else {
        // Espacio sin proyectos (p. ej. un demo recién creado): se muestra
        // igualmente el catálogo de agentes del espacio, con cero fichas.
        const data = await informesService.listarAgentesCatalogo();
        setAgentes(data.agentes);
        setTotalesEstados(data.totalesEstados ?? CONTEO_ESTADOS_VACIO);
      }
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setLoadingProyectos(false);
    }
  }, []);

  /* Cargar proyectos al montar */
  useEffect(() => {
    void (async () => {
      await cargarProyectos();
    })();
  }, [cargarProyectos]);

  const handleCambioProyecto = (valor: string) => {
    if (valor === OPCION_NUEVO_PROYECTO) {
      setModalCrearOpen(true);
      return; // el <select> es controlado: se queda en el proyecto actual
    }
    setProyectoId(valor);
  };

  const handleProyectoCreado = (id: string) => {
    setModalCrearOpen(false);
    setLoadingProyectos(true);
    void cargarProyectos(id);
  };

  const cargarAgentes = useCallback(async (pid: string) => {
    if (!pid) return;
    setLoading(true);
    setError(null);
    try {
      const data = await informesService.listarAgentesConFichas(pid);
      setAgentes(data.agentes);
      setTotalesEstados(data.totalesEstados ?? CONTEO_ESTADOS_VACIO);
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
        setTotalesEstados(data.totalesEstados ?? CONTEO_ESTADOS_VACIO);
      } catch (e) {
        if (cancelled) return;
        setError(getErrorMessage(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    reportesCampoService
      .obtenerAvanceMonitoristas(proyectoId)
      .then((res) => {
        if (!cancelled) setDatosAvanceMonitoristas(res);
      })
      .catch(() => {
        if (!cancelled) setDatosAvanceMonitoristas(null);
      });

    return () => {
      cancelled = true;
    };
  }, [proyectoId]);

  /** Refresca el listado de agentes y el tablero de avance tras una acción. */
  const recargarTodo = useCallback(async () => {
    await cargarAgentes(proyectoId);
    setAvanceRefreshKey((k) => k + 1);
  }, [cargarAgentes, proyectoId]);

  /* ═══════════════════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════════════════ */

  return (
    <>
      <CampoInformesTabs proyectoId={proyectoId} />
      <div className="flex flex-col gap-6">
        {/* Header */}
        <div>
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-project-label">
            Informes Técnicos
          </h1>
          <p className="text-[12px] text-gray-400 dark:text-project-muted mt-0.5">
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
        <div className="flex flex-wrap items-center gap-3">
          <div className="group relative flex items-center gap-3 rounded-xl border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-project-panel pl-3 pr-3 py-2 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-project/40 dark:hover:border-project/40 hover:shadow-[0_6px_18px_color-mix(in_srgb,_var(--lg-primary)_10%,_transparent)] focus-within:border-project/60 focus-within:ring-2 focus-within:ring-project/20 transition-all min-w-[320px]">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white shadow-sm"
              style={{ background: 'var(--lg-primary)', color: 'var(--lg-on-primary)' }}
            >
              <IconBuildingFactory2 size={18} stroke={1.9} />
            </span>
            <div className="flex flex-col leading-tight min-w-0 flex-1">
              <span className="text-[9.5px] font-semibold uppercase tracking-wide text-gray-400 dark:text-project-muted">
                Proyecto
              </span>
              <div className="relative">
                <select
                  value={proyectoId}
                  onChange={(e) => handleCambioProyecto(e.target.value)}
                  disabled={loadingProyectos}
                  className="appearance-none w-full bg-transparent pr-6 py-0.5 text-[13px] font-semibold text-[#0B2341] dark:text-project-label focus:outline-none cursor-pointer disabled:cursor-not-allowed truncate"
                >
                  {proyectos.length === 0 && (
                    <option value="" disabled className="bg-white dark:bg-project-panel text-gray-400">
                      {loadingProyectos ? 'Cargando…' : 'Sin proyectos en este espacio'}
                    </option>
                  )}
                  {proyectos.map((p) => (
                    <option key={p.id} value={p.id} className="bg-white dark:bg-project-panel text-gray-700 dark:text-project-label">
                      {p.nombre}
                    </option>
                  ))}
                  {!esMonitorista && (
                    <option
                      value={OPCION_NUEVO_PROYECTO}
                      className="bg-white dark:bg-project-panel text-project font-semibold"
                    >
                      ＋ Crear nuevo proyecto…
                    </option>
                  )}
                </select>
                <IconChevronDown
                  size={14}
                  className="absolute right-0 top-1/2 -translate-y-1/2 text-project pointer-events-none transition-transform group-hover:translate-y-[-30%]"
                />
              </div>
            </div>
          </div>

          {datosAvanceMonitoristas != null && (() => {
            const hoy = new Date();
            hoy.setHours(0, 0, 0, 0);
            const inicio = new Date(datosAvanceMonitoristas.proyecto.fechaInicio + 'T00:00:00');
            const noIniciado = hoy < inicio;
            return (
              <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-500/20 bg-gradient-to-r from-blue-50/80 to-white dark:from-blue-950/20 dark:to-[#0e1c2f] shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                <IconChartBar size={15} className="text-project shrink-0" />
                <div className="leading-tight">
                  <p className="text-[9px] font-semibold uppercase tracking-wide text-gray-400 dark:text-project-muted">
                    Avance esperado
                  </p>
                  {noIniciado ? (
                    <p className="text-[12px] font-bold text-gray-500 dark:text-project-muted">
                      No iniciado
                    </p>
                  ) : (
                    <p className="text-[14px] font-bold text-[#0B2341] dark:text-project-label tabular-nums">
                      {datosAvanceMonitoristas.avanceEsperadoProyecto}%
                    </p>
                  )}
                </div>
              </div>
            );
          })()}

          <button
            onClick={() => cargarAgentes(proyectoId)}
            disabled={loading}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-project-panel text-[12px] font-medium text-gray-600 dark:text-project-muted hover:border-project/40 hover:text-project hover:bg-project/[0.04] dark:hover:bg-project/10 transition-all disabled:opacity-50 shadow-[0_1px_3px_rgba(15,23,42,0.04)]"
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
              className="flex items-center gap-1.5 text-[11.5px] font-medium text-project hover:underline"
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
              className="flex items-center gap-1.5 text-[11.5px] font-medium text-project hover:underline"
            >
              <IconChevronRight size={14} className={`transition-transform ${avanceAbierto ? 'rotate-90' : ''}`} />
              {avanceAbierto ? 'Ocultar' : 'Ver'} avance de evaluaciones ocupacionales
            </button>

            {avanceAbierto && (
              <div className="mt-3">
                <DashboardAvance
                  proyectoId={proyectoId}
                  key={`${proyectoId}-${avanceRefreshKey}`}
                  monitoristas={datosAvanceMonitoristas?.monitoristas}
                />
              </div>
            )}
          </div>
        )}

        {/* Sin proyectos en este espacio (p. ej. un demo recién creado): se
            lista igual el catálogo de agentes, sin fichas ni informes. */}
        {!loadingProyectos && proyectos.length === 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-dashed border-gray-200 dark:border-white/[0.1] bg-white dark:bg-project-panel px-4 py-2.5 text-[12px] text-gray-500 dark:text-project-muted">
            <IconBuildingFactory2 size={15} stroke={1.8} className="shrink-0 text-gray-400 dark:text-project-muted" />
            <span>
              Este espacio aún no tiene proyectos en ejecución. Las fichas e informes se registran por
              proyecto:{' '}
              {esMonitorista ? (
                'pide a un supervisor que cree uno para empezar a llenar estos agentes.'
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setModalCrearOpen(true)}
                    className="font-semibold text-project underline-offset-2 hover:underline"
                  >
                    crea un nuevo proyecto
                  </button>{' '}
                  para empezar a llenar estos agentes.
                </>
              )}
            </span>
          </div>
        )}

        {/* Loading */}
        {(loading || loadingProyectos) && (
          <div className="flex items-center justify-center gap-2 py-16 text-gray-400 dark:text-project-muted text-[13px]">
            <IconLoader2 size={18} className="animate-spin" />
            Cargando agentes...
          </div>
        )}

        {/* Fichas de campo por agente de higiene — barra de resumen + grid + drill-down */}
        {!loading && !loadingProyectos && (proyectoId || proyectos.length === 0) && (
          <AgentesFichasPanel
            proyectoId={proyectoId}
            agentes={agentes}
            totalesEstados={totalesEstados}
            esMonitorista={esMonitorista}
            onRecargar={recargarTodo}
            onError={setError}
          />
        )}
      </div>

      {/* Portal: overlay + modal "Crear nuevo proyecto" */}
      {mounted && modalCrearOpen && createPortal(
        <>
          <div
            className="fixed inset-0 bg-black/30 dark:bg-black/50 backdrop-blur-sm z-40"
            onClick={() => setModalCrearOpen(false)}
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <CrearProyectoModal
              onClose={() => setModalCrearOpen(false)}
              onCreado={handleProyectoCreado}
            />
          </div>
        </>,
        document.getElementById('operacion-portales') ?? document.body,
      )}
    </>
  );
}
