'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  IconLoader2,
  IconAlertCircle,
  IconChevronDown,
  IconRefresh,
  IconChevronRight,
} from '@tabler/icons-react';
import { CampoInformesTabs } from '@/components/campo/CampoInformesTabs';
import { informesService } from '@/modules/informes/informes.service';
import type { AgenteConFichas, ConteoEstadosFicha, ProyectoResumen } from '@/modules/informes/informes.types';
import DashboardAvance from './components/DashboardAvance';
import ProgramacionEvaluaciones from './components/ProgramacionEvaluaciones';
import { AgentesFichasPanel } from './components/AgentesFichasPanel';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_MONITORISTA } from '@/modules/auth/monitorista-access';

const CONTEO_ESTADOS_VACIO: ConteoEstadosFicha = {
  pendiente: 0,
  aprobada: 0,
  observada: 0,
  anulada: 0,
};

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

  const [avanceRefreshKey, setAvanceRefreshKey] = useState(0);
  // Ambos paneles arrancan plegados: al entrar a Informes lo primero que se ve
  // es el resumen de fichas por estado, no los tableros desglosados.
  const [programacionAbierto, setProgramacionAbierto] = useState(false);
  const [avanceAbierto, setAvanceAbierto] = useState(false);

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

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center gap-2 py-16 text-gray-400 dark:text-[#3d5a72] text-[13px]">
            <IconLoader2 size={18} className="animate-spin" />
            Cargando agentes...
          </div>
        )}

        {/* Fichas de campo por agente de higiene — barra de resumen + grid + drill-down */}
        {!loading && proyectoId && (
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
    </>
  );
}
