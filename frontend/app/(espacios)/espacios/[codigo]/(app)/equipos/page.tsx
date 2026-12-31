'use client';

import { Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ModalRegistrarEquipo } from '@/modules/equipos/ModalRegistrarEquipo';
import { useEquipos, useCargarCertificado, useResumenCalibracion } from '@/modules/equipos/hooks';
import { createPortal } from 'react-dom';
import {
  IconTool,
  IconSearch,
  IconUpload,
  IconLoader2,
  IconFileCheck,
  IconAlertTriangle,
  IconX,
  IconClock,
  IconCircleCheck,
  IconCircleX,
  IconHistory,
  IconDownload,
  IconChevronDown,
  IconPlus,
  IconDotsVertical,
  IconFileUpload,
  IconFileDownload,
  IconTrash,
  IconEdit,
} from '@tabler/icons-react';

import { equiposService } from '@/modules/equipos/equipos.service';
import type { Equipo, EstadoCalibracion, EstadoOperatividad, CertificadoHistorial, TipoUbicacion } from '@/modules/equipos/types';
import { UBICACION_OPTS, UBICACION_LABEL, UBICACION_COLOR } from '@/modules/equipos/constants';
import { PanelDetalle } from './_components/PanelDetalle';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_MONITORISTA, ROL_OWNER } from '@/modules/auth/monitorista-access';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { getApiUrl } from '@/lib/api-url';

// ── Helpers visuales ──────────────────────────────────────────────────────────

const CALIBRACION_CONFIG: Record<EstadoCalibracion, {
  label: string;
  color: string;
  icon: React.ReactNode;
}> = {
  vigente: {
    label: 'Vigente',
    color: 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400',
    icon: <IconCircleCheck size={11} />,
  },
  por_vencer: {
    label: 'Por vencer',
    color: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
    icon: <IconClock size={11} />,
  },
  vencida: {
    label: 'Vencida',
    color: 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400',
    icon: <IconCircleX size={11} />,
  },
  sin_certificado: {
    label: 'Sin certificado',
    color: 'bg-gray-100 text-gray-500 dark:bg-white/[0.05] dark:text-gray-500',
    icon: <IconFileCheck size={11} />,
  },
};

const OPERATIVIDAD_COLOR: Record<string, string> = {
  operativo:           'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400',
  inoperativo:         'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400',
  en_mantenimiento:    'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
  pendiente_revision:  'bg-gray-100 text-gray-500 dark:bg-white/[0.05] dark:text-gray-500',
};

const OPERATIVIDAD_LABEL: Record<string, string> = {
  operativo:          'Operativo',
  inoperativo:        'Inoperativo',
  en_mantenimiento:   'En mantenimiento',
  pendiente_revision: 'Pendiente revisión',
};

function formatFecha(fecha: string) {
  return new Date(fecha + 'T00:00:00').toLocaleDateString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

function useIsMounted() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

function equiposPath(params: URLSearchParams) {
  const qs = params.toString();
  return qs ? enEspacio(`/equipos?${qs}`) : enEspacio('/equipos');
}

// ── Página ────────────────────────────────────────────────────────────────────
export function EquiposPageContent() {
  const router = useRouter();
  const { usuario } = useAuth();
  const esMonitorista = usuario?.rol?.nombre === ROL_MONITORISTA;
  // La Líder de Proyecto puede exportar el listado de calibración; owner y
  // administrador también tienen acceso por su rol de supervisión global.
  const puedeExportar = ['lider_proyecto', 'administrador', ROL_OWNER].includes(
    usuario?.rol?.nombre ?? '',
  );
  const searchParams = useSearchParams();
  const equipoIdUrl = searchParams.get('equipoId');
  const qFromUrl = searchParams.get('q');
  const mounted = useIsMounted();
  const { equipos, total, page: paginaCargada, limit: limiteCargado, totalPages, loading, error: errorEquipos, refresh } = useEquipos();
  const [tipos, setTipos] = useState<{ id: string; nombre: string }[]>([]);
  const [filtroTipo, setFiltroTipo] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [qUrlAplicado, setQUrlAplicado] = useState('');
  const [filtroCalib, setFiltroCalib]         = useState('');
  const [filtroOper, setFiltroOper]           = useState('');
  const [filtroUbicacion, setFiltroUbicacion] = useState<TipoUbicacion | ''>('');
  const [filtroCertificado, setFiltroCertificado] = useState<'' | 'con' | 'sin'>('');
  const filtros = useMemo(() => ({
    ...(filtroCalib && { estadoCalibracion: filtroCalib }),
    ...(filtroOper && { estadoOperatividad: filtroOper }),
    ...(filtroTipo && { tipoEquipoId: filtroTipo }),
    ...(filtroUbicacion && { ubicacion: filtroUbicacion }),
    ...(filtroCertificado && { certificado: filtroCertificado }),
    ...(busqueda.trim() && { busqueda: busqueda.trim() }),
  }), [filtroCalib, filtroOper, filtroTipo, filtroUbicacion, filtroCertificado, busqueda]);
  const firmaFiltros = JSON.stringify(filtros);
  const hayFiltros = Object.keys(filtros).length > 0;
  const [paginacion, setPaginacion] = useState({ filtros: firmaFiltros, pagina: 1 });
  // Un filtro nuevo empieza en la primera página, sin heredar la del filtro anterior.
  const pagina = paginacion.filtros === firmaFiltros ? paginacion.pagina : 1;
  const [equipoSeleccionado, setEquipoSelec]  = useState<Equipo | null>(null);
  const [modalTipo, setModalTipo]             = useState<'cargar' | 'historial' | null>(null);
  const [modalRegistrar, setModalRegistrar] = useState(false);
  const [modalImportar, setModalImportar] = useState(false);
  const [modalEditarEstados, setModalEditarEstados] = useState(false);
  const [modalEliminar, setModalEliminar] = useState(false);
  const [equipoAccion, setEquipoAccion] = useState<Equipo | null>(null);
  const [equipoFetchadoUrl, setEquipoFetchadoUrl] = useState<Equipo | null>(null);

  useEffect(() => {
    fetch(`${getApiUrl()}/equipos/tipos`)
      .then(r => r.ok ? r.json() : [])
      .then(data => setTipos(Array.isArray(data) ? data : []))
      .catch(console.error);
  }, []);

  const equipoDesdeLista = useMemo(
    () => (equipoIdUrl ? equipos.find((e) => e.id === equipoIdUrl) ?? null : null),
    [equipoIdUrl, equipos],
  );

  const equipoPanel = useMemo(() => {
    // Sin equipoId (p. ej. solo ?q= desde alertas): no abrir panel
    if (!equipoIdUrl) return null;
    if (equipoDesdeLista) return equipoDesdeLista;
    if (equipoFetchadoUrl?.id === equipoIdUrl) return equipoFetchadoUrl;
    return null;
  }, [equipoIdUrl, equipoDesdeLista, equipoFetchadoUrl]);

  const qUrl = qFromUrl?.trim() ?? '';

  // Rellenar buscador al llegar con ?q=; no borrar si la URL pierde q sin acción del usuario
  if (qUrl !== qUrlAplicado) {
    setQUrlAplicado(qUrl);
    if (qUrl) setBusqueda(qUrl);
  }

  useEffect(() => {
    const t = setTimeout(() => {
      void refresh({ ...filtros, page: pagina, limit: 20 });
    }, 300);
    return () => clearTimeout(t);
  }, [filtros, pagina, refresh]);

  // Cargar equipo por ID para el panel si no está en la lista filtrada
  useEffect(() => {
    if (!equipoIdUrl || equipoDesdeLista || loading) return;

    let cancelled = false;
    void equiposService
      .obtenerPorId(equipoIdUrl)
      .then((det) => {
        if (!cancelled) setEquipoFetchadoUrl(det);
      })
      .catch(() => {
        if (!cancelled) setEquipoFetchadoUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [equipoIdUrl, equipoDesdeLista, loading]);

  const abrirCargar = (e: Equipo) => { setEquipoSelec(e); setModalTipo('cargar'); };
  const abrirHistorial = (e: Equipo) => { setEquipoSelec(e); setModalTipo('historial'); };
  const cerrarModal = () => { setEquipoSelec(null); setModalTipo(null); };
  const abrirPanel = (e: Equipo) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('equipoId', e.id);
    router.replace(equiposPath(params), { scroll: false });
  };
  const cerrarPanel = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('equipoId');
    router.replace(equiposPath(params), { scroll: false });
    setEquipoFetchadoUrl(null);
  };

  const handleCertificadoCargado = () => {
    cerrarModal();
    void refresh();
    void recargarResumen();
  };

  const limpiarFiltros = () => {
    setBusqueda('');
    setFiltroCalib('');
    setFiltroOper('');
    setFiltroTipo('');
    setFiltroUbicacion('');
    setFiltroCertificado('');
    setPaginacion({ filtros: '{}', pagina: 1 });
    const params = new URLSearchParams(searchParams.toString());
    params.delete('q');
    router.replace(equiposPath(params), { scroll: false });
  };

  const handleExportar = async (todo = true) => {
    if (!todo && total === 0) {
      alert('No hay equipos para exportar.');
      return;
    }
    try {
      // Sin filtros exporta todo el espacio actual; el backend mantiene su aislamiento.
      // La exportación filtrada incluye todas las páginas que coinciden con los filtros.
      const blob = await equiposService.exportar(todo ? undefined : filtros);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `equipos_${todo ? 'todos' : 'filtrados'}_${new Date().toISOString().split('T')[0]}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error al exportar equipos');
    }
  };

  const handleImportarExitoso = () => {
    limpiarFiltros();
    void refresh({ page: 1, limit: 20 });
    void recargarResumen();
  };

  const handleEstadoActualizado = () => {
    setModalEditarEstados(false);
    setEquipoAccion(null);
    void refresh();
    void recargarResumen();
  };

  const handleEliminado = () => {
    setModalEliminar(false);
    setEquipoAccion(null);
    if (equipoPanel?.id === equipoAccion?.id) {
      cerrarPanel();
    }
    void refresh();
    void recargarResumen();
  };

  // Contadores para las tarjetas de resumen
const { resumen: totales, recargar: recargarResumen } = useResumenCalibracion();

  const modalAbierto = !!modalTipo;

  return (
    <>
      <div className={`transition-all duration-200 ${modalAbierto ? 'blur-sm pointer-events-none select-none' : ''}`}>

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="text-[18px] font-semibold text-gray-800 dark:text-project-label">
              Equipos de monitoreo
            </h1>
            <p className="text-[12px] text-gray-400 dark:text-project-muted mt-0.5">
              Estado de calibración y operatividad
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {puedeExportar && hayFiltros && (
              <button
                onClick={() => void handleExportar(false)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] border border-black/[0.08] dark:border-white/[0.07] text-gray-600 dark:text-project-muted hover:bg-gray-50 dark:hover:bg-white/[0.04] transition-colors font-medium"
              >
                <IconFileDownload size={13} /> Exportar filtrados
              </button>
            )}
            {puedeExportar && (
              <button
                onClick={() => void handleExportar(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] border border-black/[0.08] dark:border-white/[0.07] text-gray-600 dark:text-project-muted hover:bg-gray-50 dark:hover:bg-white/[0.04] transition-colors font-medium"
              >
                <IconFileDownload size={13} /> Exportar todo
              </button>
            )}
            {!esMonitorista && (
              <button
                onClick={() => setModalImportar(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] border border-black/[0.08] dark:border-white/[0.07] text-gray-600 dark:text-project-muted hover:bg-gray-50 dark:hover:bg-white/[0.04] transition-colors font-medium"
              >
                <IconFileUpload size={13} /> Importar
              </button>
            )}
            {!esMonitorista && (
              <button
                onClick={() => setModalRegistrar(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] bg-project text-on-project hover:bg-project-hover transition-colors font-medium"
              >
                <IconPlus size={13} /> Registrar equipo
              </button>
            )}
          </div>
        </div>

        {/* Tarjetas de resumen */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
          <button
            onClick={limpiarFiltros}
            aria-pressed={!hayFiltros}
            className={`p-3 rounded-xl border text-left transition-all ${!hayFiltros ? 'border-project bg-project/10' : 'border-black/[0.07] dark:border-white/[0.07] bg-white dark:bg-project-panel hover:border-black/[0.12]'}`}
          >
            <div className="text-[22px] font-semibold text-gray-800 dark:text-project-label">{totales?.total ?? '-'}</div>
            <div className="flex items-center gap-1 text-[11px] font-medium mt-1 text-project dark:text-project-label"><IconTool size={11} /> Todos los equipos</div>
          </button>
          {(Object.entries(CALIBRACION_CONFIG) as [EstadoCalibracion, typeof CALIBRACION_CONFIG[EstadoCalibracion]][]).map(([key, cfg]) => (
            <button
              key={key}
              onClick={() => setFiltroCalib(filtroCalib === key ? '' : key)}
              aria-pressed={filtroCalib === key}
              className={`
                p-3 rounded-xl border text-left transition-all
                ${filtroCalib === key
                  ? 'border-project bg-project/10'
                  : 'border-black/[0.07] dark:border-white/[0.07] bg-white dark:bg-project-panel hover:border-black/[0.12] dark:hover:border-white/[0.12]'
                }
              `}
            >
              <div className="text-[22px] font-semibold text-gray-800 dark:text-project-label">
                {totales?.[key] ?? '—'}
              </div>
              <div className={`flex items-center gap-1 text-[11px] font-medium mt-1 ${cfg.color} w-fit px-2 py-[2px] rounded-full`}>
                {cfg.icon} {cfg.label}
              </div>
            </button>
          ))}
        </div>

        {/* Barra de filtros */}
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="relative flex-1">
            <IconSearch size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-project-muted" />
            <input
              type="text"
              placeholder="Buscar por número de serie o modelo..."
              value={busqueda}
              onChange={e => setBusqueda(e.target.value)}
              className="w-full pl-8 pr-3 py-2 rounded-lg text-[13px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-panel text-gray-700 dark:text-project-muted placeholder:text-gray-300 dark:placeholder:text-project-muted outline-none focus:border-project transition-colors"
            />
          </div>
          <div className="relative">
            <select
              value={filtroOper}
              onChange={e => setFiltroOper(e.target.value)}
              className="appearance-none pl-3 pr-8 py-2 rounded-lg text-[13px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-panel text-gray-600 dark:text-project-muted outline-none focus:border-project transition-colors cursor-pointer"
            >
              <option value="">Todas</option>
              <option value="operativo">Operativo</option>
              <option value="inoperativo">Inoperativo</option>
              <option value="en_mantenimiento">En mantenimiento</option>
              <option value="pendiente_revision">Pendiente revisión</option>
            </select>
            <IconChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
          <div className="relative">
            <select
              value={filtroTipo}
              onChange={e => setFiltroTipo(e.target.value)}
              className="appearance-none pl-3 pr-8 py-2 rounded-lg text-[13px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-panel text-gray-600 dark:text-project-muted outline-none focus:border-project transition-colors cursor-pointer"
            >
              <option value="">Tipo de equipo</option>
              {tipos.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}
            </select>
            <IconChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
          <div className="relative">
            <select
              value={filtroUbicacion}
              onChange={e => setFiltroUbicacion(e.target.value as TipoUbicacion | '')}
              className="appearance-none pl-3 pr-8 py-2 rounded-lg text-[13px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-panel text-gray-600 dark:text-project-muted outline-none focus:border-project transition-colors cursor-pointer"
            >
              <option value="">Ubicación</option>
              {UBICACION_OPTS.map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            <IconChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
          <div className="relative">
            <select
              value={filtroCertificado}
              onChange={e => setFiltroCertificado(e.target.value as '' | 'con' | 'sin')}
              className="appearance-none pl-3 pr-8 py-2 rounded-lg text-[13px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-panel text-gray-600 dark:text-project-muted outline-none focus:border-project transition-colors cursor-pointer"
            >
              <option value="">Certificado: todos</option>
              <option value="con">Con certificado</option>
              <option value="sin">Sin certificado</option>
            </select>
            <IconChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
          {(busqueda || filtroCalib || filtroOper || filtroTipo || filtroUbicacion || filtroCertificado) && (
            <button
              onClick={limpiarFiltros}
              className="flex items-center gap-1 px-3 py-2 rounded-lg text-[12px] text-gray-400 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors border border-black/[0.07] dark:border-white/[0.07]"
            >
              <IconX size={12} /> Ver todos
            </button>
          )}
        </div>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-[12px] text-gray-600 dark:text-project-muted" aria-live="polite">
          <p>{loading ? 'Actualizando inventario…' : errorEquipos ? 'No se pudo actualizar el inventario.' : `Mostrando ${total ? (paginaCargada - 1) * limiteCargado + 1 : 0}–${Math.min(paginaCargada * limiteCargado, total)} de ${total} equipos${hayFiltros ? ' con los filtros seleccionados' : ' del espacio'}.`}</p>
          {filtroCalib && <p className="font-medium">Filtro de calibración: {CALIBRACION_CONFIG[filtroCalib as EstadoCalibracion]?.label}. Pulsa «Todos los equipos» para quitar los filtros.</p>}
        </div>
        {hayFiltros && <p className="mb-4 text-[12px] text-gray-500 dark:text-gray-400">«Exportar todo» descarga el inventario completo de este espacio. «Exportar filtrados» conserva los filtros seleccionados.</p>}

        {/* Lista */}
        {errorEquipos ? (
          <p role="alert" className="p-4 text-sm text-red-600">{errorEquipos}</p>
        ) : loading ? (
          <div className="flex items-center justify-center h-48 text-gray-400 dark:text-project-muted">
            <IconLoader2 size={20} className="animate-spin mr-2" /> Cargando equipos...
          </div>
        ) : equipos.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 gap-2 text-gray-400 dark:text-project-muted">
            <IconTool size={36} className="opacity-30" />
            {(busqueda || filtroCalib || filtroOper || filtroTipo || filtroUbicacion || filtroCertificado) ? (
              <p className="text-[13px]">No se encontraron equipos con esos filtros.</p>
            ) : (
              <p className="text-[13px] text-center max-w-xs">
                No hay equipos registrados. Por favor, solicite a Soporte Técnico agregar equipos al sistema.
              </p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2">
            {equipos.map(e => (
              <EquipoCard
                key={e.id}
                equipo={e}
                puedeCargarCertificado={!esMonitorista}
                esMonitorista={esMonitorista}
                onVerDetalle={() => abrirPanel(e)}
                onCargar={() => abrirCargar(e)}
                onHistorial={() => abrirHistorial(e)}
                onEditarEstados={() => { setEquipoAccion(e); setModalEditarEstados(true); }}
                onEliminar={() => { setEquipoAccion(e); setModalEliminar(true); }}
              />
            ))}
          </div>
        )}
        {!loading && !errorEquipos && totalPages > 1 && (
          <nav aria-label="Páginas del inventario" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[13px] text-gray-600 dark:text-project-muted">
            <span>Página {paginaCargada} de {totalPages}</span>
            <div className="flex gap-2">
              <button disabled={paginaCargada <= 1} onClick={() => setPaginacion({ filtros: firmaFiltros, pagina: paginaCargada - 1 })} className="px-3 py-2 rounded-lg border border-black/[0.1] dark:border-white/[0.08] disabled:opacity-40">Anterior</button>
              <button disabled={paginaCargada >= totalPages} onClick={() => setPaginacion({ filtros: firmaFiltros, pagina: paginaCargada + 1 })} className="px-3 py-2 rounded-lg border border-black/[0.1] dark:border-white/[0.08] disabled:opacity-40">Siguiente</button>
            </div>
          </nav>
        )}
      </div>

      {/* Portales */}
      {mounted && modalTipo === 'cargar' && equipoSeleccionado && createPortal(
        <>
          <div className="fixed inset-0 bg-black/30 dark:bg-black/50 backdrop-blur-sm z-40" onClick={cerrarModal} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <ModalCargarCertificado
              equipo={equipoSeleccionado}
              onClose={cerrarModal}
              onCargado={handleCertificadoCargado}
            />
          </div>
        </>,
        document.getElementById('operacion-portales') ?? document.body,
      )}

      {mounted && modalTipo === 'historial' && equipoSeleccionado && createPortal(
        <>
          <div className="fixed inset-0 bg-black/30 dark:bg-black/50 backdrop-blur-sm z-40" onClick={cerrarModal} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <ModalHistorial equipo={equipoSeleccionado} onClose={cerrarModal} />
          </div>
        </>,
        document.getElementById('operacion-portales') ?? document.body,
      )}

      {mounted && modalRegistrar && createPortal(
        <>
          <div className="fixed inset-0 bg-black/30 dark:bg-black/50 backdrop-blur-sm z-40" onClick={() => setModalRegistrar(false)} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <ModalRegistrarEquipo
              onClose={() => setModalRegistrar(false)}
              onRegistrado={() => {
                setModalRegistrar(false);
                void refresh({ ...filtros, page: pagina, limit: 20 });
                void recargarResumen();
              }}
            />
          </div>
        </>,
        document.getElementById('operacion-portales') ?? document.body,
      )}
      {mounted && modalImportar && createPortal(
        <>
          <div className="fixed inset-0 bg-black/30 dark:bg-black/50 backdrop-blur-sm z-40" onClick={() => setModalImportar(false)} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <ModalImportarEquipos onClose={() => setModalImportar(false)} onImportado={handleImportarExitoso} />
          </div>
        </>,
        document.getElementById('operacion-portales') ?? document.body,
      )}

      {mounted && modalEditarEstados && equipoAccion && createPortal(
        <>
          <div className="fixed inset-0 bg-black/30 dark:bg-black/50 backdrop-blur-sm z-40" onClick={() => setModalEditarEstados(false)} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <ModalEditarEstados
              equipo={equipoAccion}
              onClose={() => setModalEditarEstados(false)}
              onActualizado={handleEstadoActualizado}
            />
          </div>
        </>,
        document.getElementById('operacion-portales') ?? document.body,
      )}

      {mounted && modalEliminar && equipoAccion && createPortal(
        <>
          <div className="fixed inset-0 bg-black/30 dark:bg-black/50 backdrop-blur-sm z-40" onClick={() => setModalEliminar(false)} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <ModalEliminarEquipo
              equipo={equipoAccion}
              onClose={() => setModalEliminar(false)}
              onEliminado={handleEliminado}
            />
          </div>
        </>,
        document.getElementById('operacion-portales') ?? document.body,
      )}

      <PanelDetalle
        equipo={equipoPanel}
        onClose={cerrarPanel}
      />
    </>
  );
}

export function EquiposPageFallback() {
  return (
    <div className="flex items-center justify-center h-48 text-gray-400 dark:text-project-muted">
      <IconLoader2 size={20} className="animate-spin mr-2" /> Cargando equipos...
    </div>
  );
}

export default function EquiposPage() {
  return (
    <Suspense fallback={<EquiposPageFallback />}>
      <EquiposPageContent />
    </Suspense>
  );
}

// ── Tarjeta de equipo ─────────────────────────────────────────────────────────
function EquipoCard({
  equipo: e,
  puedeCargarCertificado = true,
  onVerDetalle,
  onCargar,
  onHistorial,
  onEditarEstados,
  onEliminar,
}: {
  equipo: Equipo;
  puedeCargarCertificado?: boolean;
  esMonitorista?: boolean;
  onVerDetalle: () => void;
  onCargar: () => void;
  onHistorial: () => void;
  onEditarEstados: () => void;
  onEliminar: () => void;
}) {
  const calib = CALIBRACION_CONFIG[e.estadoCalibracion];
  const [menuAbierto, setMenuAbierto] = useState(false);

  return (
    <div
      onClick={onVerDetalle}
      className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-4 flex items-center gap-4 cursor-pointer hover:border-black/[0.12] dark:hover:border-white/[0.12] hover:shadow-sm transition-all"
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1 flex-wrap">
          <span className="text-[10px] font-medium text-gray-400 dark:text-project-muted bg-gray-50 dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.06] px-2 py-[2px] rounded-full">
            {e.tipo.nombre}
          </span>
          <span className={`flex items-center gap-1 text-[10px] font-medium px-2 py-[2px] rounded-full ${calib.color}`}>
            {calib.icon} {calib.label}
          </span>
          <span className={`text-[10px] font-medium px-2 py-[2px] rounded-full ${OPERATIVIDAD_COLOR[e.estadoOperatividad]}`}>
            {OPERATIVIDAD_LABEL[e.estadoOperatividad]}
          </span>
          <span className={`text-[10px] font-medium px-2 py-[2px] rounded-full ${UBICACION_COLOR[e.ubicacion]}`}>
            {UBICACION_LABEL[e.ubicacion]}
          </span>
        </div>
        <h3 className="text-[14px] font-medium text-gray-800 dark:text-project-label">
          {e.numeroSerie}
          {e.nombreModelo && (
            <span className="text-gray-400 dark:text-project-muted font-normal ml-2">
              {e.nombreModelo}
            </span>
          )}
        </h3>
        {e.marca && (
          <p className="text-[12px] text-gray-400 dark:text-project-muted mt-0.5">{e.marca}</p>
        )}
        {e.fechaProximaCalibracion && (
          <p className="text-[11px] text-gray-400 dark:text-project-muted mt-1">
            Próxima calibración: {formatFecha(e.fechaProximaCalibracion)}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        <button
          onClick={evt => { evt.stopPropagation(); onHistorial(); }}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] text-gray-500 dark:text-project-muted border border-black/[0.08] dark:border-white/[0.07] hover:bg-gray-50 dark:hover:bg-white/[0.04] transition-colors"
        >
          <IconHistory size={13} /> Historial
        </button>
        {puedeCargarCertificado && (
          <button
            onClick={evt => { evt.stopPropagation(); onCargar(); }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] bg-project text-on-project hover:bg-project-hover transition-colors font-medium"
          >
            <IconUpload size={13} /> Cargar certificado
          </button>
        )}
        <div className="relative">
          <button
            onClick={evt => { evt.stopPropagation(); setMenuAbierto(v => !v); }}
            className="flex items-center justify-center w-8 h-8 rounded-lg text-gray-500 dark:text-project-muted border border-black/[0.08] dark:border-white/[0.07] hover:bg-gray-50 dark:hover:bg-white/[0.04] transition-colors"
            title="Acciones"
          >
            <IconDotsVertical size={14} />
          </button>
          {menuAbierto && (
            <>
              <div
                className="fixed inset-0 z-10"
                onClick={evt => { evt.stopPropagation(); setMenuAbierto(false); }}
              />
              <div className="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-project-panel border border-black/[0.08] dark:border-white/[0.07] rounded-lg shadow-lg z-20 py-1">
                <button
                  onClick={evt => { evt.stopPropagation(); setMenuAbierto(false); onEditarEstados(); }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-[12px] text-gray-700 dark:text-project-muted hover:bg-gray-50 dark:hover:bg-white/[0.04] transition-colors text-left"
                >
                  <IconEdit size={13} /> Editar estados
                </button>
                <button
                  onClick={evt => { evt.stopPropagation(); setMenuAbierto(false); onEliminar(); }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-[12px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/20 transition-colors text-left"
                >
                  <IconTrash size={13} /> Eliminar
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Modal cargar certificado ──────────────────────────────────────────────────
function ModalCargarCertificado({
  equipo,
  onClose,
  onCargado,
}: {
  equipo: Equipo;
  onClose: () => void;
  onCargado: () => void;
}) {
  const { cargar, loading, error, setError } = useCargarCertificado();
  const [form, setForm] = useState({
    numeroCertificado: '',
    laboratorio: '',
    fechaEmision: '',
    fechaVencimiento: '',
  });
  const [archivo, setArchivo]   = useState<File | null>(null);
  const [errors, setErrors]     = useState<Record<string, string>>({});
  const [dragOver, setDragOver] = useState(false);

  const set = (k: string, v: string) => {
    setForm(f => ({ ...f, [k]: v }));
    setErrors(e => ({ ...e, [k]: '' }));
    setError(null);
  };

  const handleArchivo = (file: File) => {
    if (file.type !== 'application/pdf') {
      setErrors(e => ({ ...e, archivo: 'Solo se aceptan archivos PDF' }));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrors(e => ({ ...e, archivo: 'El archivo no puede superar 10 MB' }));
      return;
    }
    setArchivo(file);
    setErrors(e => ({ ...e, archivo: '' }));
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (!archivo)                          e.archivo            = 'El archivo PDF es obligatorio';
    if (!form.numeroCertificado.trim())    e.numeroCertificado  = 'Campo obligatorio';
    if (!form.laboratorio.trim())          e.laboratorio        = 'Campo obligatorio';
    if (!form.fechaEmision)                e.fechaEmision       = 'Campo obligatorio';
    if (!form.fechaVencimiento)            e.fechaVencimiento   = 'Campo obligatorio';
    if (form.fechaEmision && form.fechaVencimiento && form.fechaVencimiento <= form.fechaEmision)
      e.fechaVencimiento = 'Debe ser posterior a la fecha de emisión';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate() || !archivo) return;
    const result = await cargar(equipo.id, { archivo, ...form });
    if (result) onCargado();
  };

  return (
    <div className="w-full max-w-lg bg-white dark:bg-project-panel border border-black/[0.08] dark:border-white/[0.07] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-black/[0.07] dark:border-white/[0.07]">
        <div>
          <h2 className="text-[15px] font-semibold text-gray-800 dark:text-project-label">
            Cargar certificado de calibración
          </h2>
          <p className="text-[11px] text-gray-400 dark:text-project-muted mt-0.5">
            {equipo.numeroSerie} — {equipo.tipo.nombre}
          </p>
        </div>
        <button
          onClick={onClose}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
        >
          <IconX size={15} />
        </button>
      </div>

      {/* Formulario */}
      <div className="px-6 py-5 flex flex-col gap-4">

        {/* Drop zone PDF */}
        <div>
          <label className="text-[11.5px] font-medium text-gray-600 dark:text-project-muted mb-1 block">
            Archivo PDF <span className="text-red-400">*</span>
            <span className="text-gray-300 dark:text-project-muted font-normal ml-1">(máx. 10 MB)</span>
          </label>
          <div
            onDragOver={e => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={e => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) handleArchivo(f); }}
            className={`
              relative border-2 border-dashed rounded-xl p-5 text-center transition-colors cursor-pointer
              ${dragOver
                ? 'border-project bg-project/10'
                : errors.archivo
                  ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/20'
                  : archivo
                    ? 'border-green-300 dark:border-green-800 bg-green-50 dark:bg-green-950/20'
                    : 'border-black/[0.1] dark:border-white/[0.08] hover:border-project'
              }
            `}
            onClick={() => document.getElementById('pdf-input')?.click()}
          >
            <input
              id="pdf-input"
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={e => { const f = e.target.files?.[0]; if (f) handleArchivo(f); }}
            />
            {archivo ? (
              <div className="flex items-center justify-center gap-2 text-green-600 dark:text-green-400">
                <IconFileCheck size={18} />
                <span className="text-[13px] font-medium truncate max-w-xs">{archivo.name}</span>
                <button
                  onClick={e => { e.stopPropagation(); setArchivo(null); }}
                  className="text-gray-400 hover:text-red-500 transition-colors ml-1"
                >
                  <IconX size={14} />
                </button>
              </div>
            ) : (
              <div className="text-gray-400 dark:text-project-muted">
                <IconUpload size={20} className="mx-auto mb-1 opacity-50" />
                <p className="text-[12px]">Arrastrá el PDF aquí o hacé clic para seleccionarlo</p>
              </div>
            )}
          </div>
          {errors.archivo && (
            <span className="text-[11px] text-red-500 dark:text-red-400 mt-0.5 block">{errors.archivo}</span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Número de certificado" required error={errors.numeroCertificado}>
            <input
              type="text" placeholder="CAL-2026-XXX-0001"
              value={form.numeroCertificado}
              onChange={e => set('numeroCertificado', e.target.value)}
              className={inputCls(!!errors.numeroCertificado)}
            />
          </Field>
          <Field label="Laboratorio" required error={errors.laboratorio}>
            <input
              type="text" placeholder="SGS del Perú S.A.C."
              value={form.laboratorio}
              onChange={e => set('laboratorio', e.target.value)}
              className={inputCls(!!errors.laboratorio)}
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Fecha de emisión" required error={errors.fechaEmision}>
            <input
              type="date" value={form.fechaEmision}
              onChange={e => set('fechaEmision', e.target.value)}
              className={inputCls(!!errors.fechaEmision)}
            />
          </Field>
          <Field label="Fecha de vencimiento" required error={errors.fechaVencimiento}>
            <input
              type="date" value={form.fechaVencimiento}
              onChange={e => set('fechaVencimiento', e.target.value)}
              className={inputCls(!!errors.fechaVencimiento)}
            />
          </Field>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[12px] text-red-600 dark:text-red-400 flex items-start gap-2">
            <IconAlertTriangle size={14} className="flex-shrink-0 mt-0.5" />
            {error}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-black/[0.07] dark:border-white/[0.07] bg-gray-50/50 dark:bg-project-input">
        <button
          onClick={onClose}
          className="px-4 py-2 rounded-lg text-[13px] text-gray-500 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
        >
          Cancelar
        </button>
        <button
          onClick={handleSubmit}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-project text-on-project text-[13px] font-medium hover:bg-project-hover transition-colors disabled:opacity-60"
        >
          {loading && <IconLoader2 size={13} className="animate-spin" />}
          {loading ? 'Registrando...' : 'Registrar certificado y habilitar equipo'}
        </button>
      </div>
    </div>
  );
}

// ── Modal historial ───────────────────────────────────────────────────────────
function ModalHistorial({ equipo, onClose }: { equipo: Equipo; onClose: () => void }) {
  const [historial, setHistorial] = useState<CertificadoHistorial[]>([]);
  const [loading, setLoading]     = useState(true);

  useEffect(() => {
    equiposService.getHistorial(equipo.id)
      .then(setHistorial)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [equipo.id]);

  return (
    <div className="w-full max-w-lg bg-white dark:bg-project-panel border border-black/[0.08] dark:border-white/[0.07] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
      <div className="flex items-center justify-between px-6 py-4 border-b border-black/[0.07] dark:border-white/[0.07]">
        <div>
          <h2 className="text-[15px] font-semibold text-gray-800 dark:text-project-label">
            Historial de certificados
          </h2>
          <p className="text-[11px] text-gray-400 dark:text-project-muted mt-0.5">
            {equipo.numeroSerie} — {equipo.tipo.nombre}
          </p>
        </div>
        <button
          onClick={onClose}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
        >
          <IconX size={15} />
        </button>
      </div>

      <div className="px-6 py-4 max-h-[400px] overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center h-24 text-gray-400">
            <IconLoader2 size={18} className="animate-spin mr-2" /> Cargando...
          </div>
        ) : historial.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-24 text-gray-400 dark:text-project-muted">
            <IconHistory size={28} className="opacity-30 mb-2" />
            <p className="text-[13px]">Sin certificados registrados</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {[...historial].sort((a, b) => (a.vigente === b.vigente ? 0 : a.vigente ? -1 : 1)).map(c => (
              <div
                key={c.id}
                className={`p-3 rounded-xl border transition-colors ${
                  c.vigente
                    ? 'border-green-200 dark:border-green-800 bg-green-50/50 dark:bg-green-950/20'
                    : 'border-black/[0.07] dark:border-white/[0.07] bg-gray-50/50 dark:bg-white/[0.02]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[12px] font-medium text-gray-800 dark:text-project-label">
                        {c.numeroCertificado}
                      </span>
                      {c.vigente && (
                        <span className="text-[10px] font-medium px-2 py-[1px] rounded-full bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-400">
                          Vigente
                        </span>
                      )}
                      {!c.vigente && (
                        <span className="text-[10px] font-medium px-2 py-[1px] rounded-full bg-gray-100 text-gray-500 dark:bg-white/[0.05] dark:text-gray-500">
                          Historial
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-400 dark:text-project-muted">{c.laboratorio}</p>
                    <p className="text-[11px] text-gray-400 dark:text-project-muted mt-0.5">
                      {formatFecha(c.fechaEmision)} → {formatFecha(c.fechaVencimiento)}
                    </p>
                  </div>
                  <a
                    href={`${getApiUrl()}${c.archivoPdfUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={e => e.stopPropagation()}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] text-project border border-project/20 dark:border-project/20 hover:bg-project/10 transition-colors flex-shrink-0"
                  >
                    <IconDownload size={12} /> PDF
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex justify-end px-6 py-4 border-t border-black/[0.07] dark:border-white/[0.07] bg-gray-50/50 dark:bg-project-input">
        <button
          onClick={onClose}
          className="px-4 py-2 rounded-lg text-[13px] text-gray-500 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
        >
          Cerrar
        </button>
      </div>
    </div>
  );
}

// ── Modal importar equipos ───────────────────────────────────────────────────
function ModalImportarEquipos({ onClose, onImportado }: { onClose: () => void; onImportado: () => void }) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resultado, setResultado] = useState<{ creados: number; omitidos: number; vacias: number; errores: string[]; detalles: { fila: number; numeroSerie: string; estado: string; mensaje?: string }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleArchivo = (file: File) => {
    if (!file.name.match(/\.(xlsx|xls|csv)$/i)) {
      setError('Solo se aceptan archivos Excel (.xlsx, .xls) o CSV.');
      return;
    }
    setArchivo(file);
    setError(null);
    setResultado(null);
  };

  const handleSubmit = async () => {
    if (!archivo) {
      setError('Selecciona un archivo primero.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await equiposService.importar(archivo);
      setResultado(res);
      // Refrescar también si todos ya existían; el resultado permanece visible.
      onImportado();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al importar');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-lg bg-white dark:bg-project-panel border border-black/[0.08] dark:border-white/[0.07] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
      <div className="flex items-center justify-between px-6 py-4 border-b border-black/[0.07] dark:border-white/[0.07]">
        <div>
          <h2 className="text-[15px] font-semibold text-gray-800 dark:text-project-label">Importar equipos</h2>
          <p className="text-[11px] text-gray-400 dark:text-project-muted mt-0.5">Los equipos con número de serie ya existente se omitirán.</p>
        </div>
        <button onClick={onClose} className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors">
          <IconX size={15} />
        </button>
      </div>

      <div className="px-6 py-5 flex flex-col gap-4">
        <div
          onDragOver={e => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={e => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) handleArchivo(f); }}
          onClick={() => document.getElementById('import-equipo-input')?.click()}
          className={`
            relative border-2 border-dashed rounded-xl p-5 text-center transition-colors cursor-pointer
            ${dragOver
              ? 'border-project bg-project/10'
              : error && !archivo
                ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/20'
                : archivo
                  ? 'border-green-300 dark:border-green-800 bg-green-50 dark:bg-green-950/20'
                  : 'border-black/[0.1] dark:border-white/[0.08] hover:border-project'
            }
          `}
        >
          <input
            id="import-equipo-input"
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={e => { const f = e.target.files?.[0]; if (f) handleArchivo(f); }}
          />
          {archivo ? (
            <div className="flex items-center justify-center gap-2 text-green-600 dark:text-green-400">
              <IconFileCheck size={18} />
              <span className="text-[13px] font-medium truncate max-w-xs">{archivo.name}</span>
              <button
                onClick={e => { e.stopPropagation(); setArchivo(null); setResultado(null); }}
                className="text-gray-400 hover:text-red-500 transition-colors ml-1"
              >
                <IconX size={14} />
              </button>
            </div>
          ) : (
            <div className="text-gray-400 dark:text-project-muted">
              <IconFileUpload size={20} className="mx-auto mb-1 opacity-50" />
              <p className="text-[12px]">Arrastrá un Excel aquí o hacé clic para seleccionarlo</p>
            </div>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[12px] text-red-600 dark:text-red-400 flex items-start gap-2">
            <IconAlertTriangle size={14} className="flex-shrink-0 mt-0.5" /> {error}
          </div>
        )}

        {resultado && (
          <div className="p-3 rounded-lg bg-gray-50 dark:bg-white/[0.03] border border-black/[0.07] dark:border-white/[0.07] text-[12px]">
            <p className="text-green-700 dark:text-green-400 font-medium">Creados: {resultado.creados}</p>
            <p className="text-amber-700 dark:text-amber-400 font-medium">Omitidos: {resultado.omitidos}</p>
            <p className="text-gray-600 dark:text-gray-400 font-medium">Filas vacías: {resultado.vacias ?? 0}</p>
            {resultado.omitidos > 0 && <p className="mt-2 text-gray-600 dark:text-gray-400">Las series omitidas ya están registradas; no se crean duplicados ni se actualizan sus datos. El inventario se actualizó sin filtros para mostrar también los equipos sin certificado.</p>}
            {resultado.errores.length > 0 && (
              <div className="mt-2 max-h-32 overflow-y-auto">
                <p className="text-red-600 dark:text-red-400 font-medium mb-1">Errores:</p>
                {resultado.errores.map((err, i) => (
                  <p key={i} className="text-red-500 dark:text-red-400 text-[11px]">• {err}</p>
                ))}
              </div>
            )}
            {resultado.detalles && resultado.detalles.length > 0 && (
              <div className="mt-2 max-h-40 overflow-y-auto border-t border-black/[0.07] dark:border-white/[0.07] pt-2">
                <p className="text-gray-700 dark:text-gray-300 font-medium mb-1">Detalle por fila:</p>
                {resultado.detalles.map((d, i) => (
                  <p key={i} className="text-[11px]">
                    <span className="text-gray-500">Fila {d.fila}:</span>{' '}
                    <span className={d.estado === 'creado' ? 'text-green-600 dark:text-green-400' : d.estado.startsWith('omitido') ? 'text-amber-600 dark:text-amber-400' : 'text-red-500 dark:text-red-400'}>
                      {d.estado === 'creado' ? 'creado' : d.estado === 'omitido_bd' ? 'ya existe' : d.estado === 'omitido_duplicado_excel' ? 'duplicado en Excel' : d.estado === 'error_tipo' ? 'error tipo' : 'error insertar'}
                    </span>{' '}
                    <span className="text-gray-600 dark:text-gray-400">{d.numeroSerie}{d.mensaje ? ` — ${d.mensaje}` : ''}</span>
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-black/[0.07] dark:border-white/[0.07] bg-gray-50/50 dark:bg-project-input">
        {resultado && <button onClick={onClose} className="px-4 py-2 rounded-lg text-[13px] text-project dark:text-project-label border border-project/30">Ver inventario completo</button>}
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-[13px] text-gray-500 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors">
          Cerrar
        </button>
        <button
          onClick={handleSubmit}
          disabled={loading || !archivo}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-project text-on-project text-[13px] font-medium hover:bg-project-hover transition-colors disabled:opacity-60"
        >
          {loading && <IconLoader2 size={13} className="animate-spin" />}
          {loading ? 'Importando...' : 'Importar'}
        </button>
      </div>
    </div>
  );
}

// ── Modal editar estados ─────────────────────────────────────────────────────
function ModalEditarEstados({ equipo, onClose, onActualizado }: { equipo: Equipo; onClose: () => void; onActualizado: () => void }) {
  const [estadoCalibracion, setEstadoCalibracion] = useState(equipo.estadoCalibracion);
  const [estadoOperatividad, setEstadoOperatividad] = useState(equipo.estadoOperatividad);
  const [ubicacion, setUbicacion] = useState(equipo.ubicacion);
  const [motivo, setMotivo] = useState('');
  const [confirmar, setConfirmar] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!motivo.trim()) {
      setError('Debes indicar un motivo para el cambio.');
      return;
    }
    if (!confirmar) {
      setError('Confirmá que estás seguro de realizar este cambio.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await equiposService.actualizarEstado(equipo.id, {
        estadoCalibracion,
        estadoOperatividad,
        ubicacion,
        motivo,
      });
      onActualizado();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al actualizar');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md bg-white dark:bg-project-panel border border-black/[0.08] dark:border-white/[0.07] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
      <div className="flex items-center justify-between px-6 py-4 border-b border-black/[0.07] dark:border-white/[0.07]">
        <div>
          <h2 className="text-[15px] font-semibold text-gray-800 dark:text-project-label">Editar estados del equipo</h2>
          <p className="text-[11px] text-gray-400 dark:text-project-muted mt-0.5">{equipo.numeroSerie} — {equipo.tipo.nombre}</p>
        </div>
        <button onClick={onClose} className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors">
          <IconX size={15} />
        </button>
      </div>

      <div className="px-6 py-5 flex flex-col gap-4">
        <Field label="Estado de calibración" required>
          <select value={estadoCalibracion} onChange={e => setEstadoCalibracion(e.target.value as EstadoCalibracion)} className={inputCls(false)}>
            <option value="vigente">Vigente</option>
            <option value="por_vencer">Por vencer</option>
            <option value="vencida">Vencida</option>
            <option value="sin_certificado">Sin certificado</option>
          </select>
        </Field>

        <Field label="Estado de operatividad" required>
          <select value={estadoOperatividad} onChange={e => setEstadoOperatividad(e.target.value as EstadoOperatividad)} className={inputCls(false)}>
            <option value="operativo">Operativo</option>
            <option value="inoperativo">Inoperativo</option>
            <option value="en_mantenimiento">En mantenimiento</option>
            <option value="pendiente_revision">Pendiente revisión</option>
          </select>
        </Field>

        <Field label="Ubicación" required>
          <select value={ubicacion} onChange={e => setUbicacion(e.target.value as TipoUbicacion)} className={inputCls(false)}>
            {UBICACION_OPTS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>

        <Field label="Motivo del cambio" required error={error && !motivo.trim() ? 'Campo obligatorio' : undefined}>
          <textarea
            value={motivo}
            onChange={e => setMotivo(e.target.value)}
            rows={3}
            placeholder="¿Por qué se cambia el estado?"
            className={inputCls(false)}
          />
        </Field>

        <label className="flex items-start gap-2 text-[12px] text-gray-600 dark:text-project-muted cursor-pointer">
          <input type="checkbox" checked={confirmar} onChange={e => setConfirmar(e.target.checked)} className="mt-0.5" />
          <span>Estoy seguro de modificar manualmente el estado de este equipo.</span>
        </label>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[12px] text-red-600 dark:text-red-400 flex items-start gap-2">
            <IconAlertTriangle size={14} className="flex-shrink-0 mt-0.5" /> {error}
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-black/[0.07] dark:border-white/[0.07] bg-gray-50/50 dark:bg-project-input">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-[13px] text-gray-500 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors">
          Cancelar
        </button>
        <button
          onClick={handleSubmit}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-project text-on-project text-[13px] font-medium hover:bg-project-hover transition-colors disabled:opacity-60"
        >
          {loading && <IconLoader2 size={13} className="animate-spin" />}
          {loading ? 'Guardando...' : 'Guardar cambios'}
        </button>
      </div>
    </div>
  );
}

// ── Modal eliminar equipo ────────────────────────────────────────────────────
function ModalEliminarEquipo({ equipo, onClose, onEliminado }: { equipo: Equipo; onClose: () => void; onEliminado: () => void }) {
  const [confirmacion, setConfirmacion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (confirmacion.trim() !== equipo.numeroSerie) {
      setError(`Escribí exactamente "${equipo.numeroSerie}" para confirmar.`);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await equiposService.eliminar(equipo.id);
      onEliminado();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al eliminar');
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md bg-white dark:bg-project-panel border border-black/[0.08] dark:border-white/[0.07] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
      <div className="flex items-center justify-between px-6 py-4 border-b border-black/[0.07] dark:border-white/[0.07]">
        <div>
          <h2 className="text-[15px] font-semibold text-red-600 dark:text-red-400">Eliminar equipo</h2>
          <p className="text-[11px] text-gray-400 dark:text-project-muted mt-0.5">{equipo.numeroSerie}</p>
        </div>
        <button onClick={onClose} className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors">
          <IconX size={15} />
        </button>
      </div>

      <div className="px-6 py-5 flex flex-col gap-4">
        <p className="text-[13px] text-gray-700 dark:text-project-muted">
          Esta acción no se puede deshacer. Para confirmar, escribí el número de serie del equipo.
        </p>

        <Field label={`Escribí "${equipo.numeroSerie}"`} required error={error ?? undefined}>
          <input
            type="text"
            value={confirmacion}
            onChange={e => setConfirmacion(e.target.value)}
            className={inputCls(!!error)}
          />
        </Field>
      </div>

      <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-black/[0.07] dark:border-white/[0.07] bg-gray-50/50 dark:bg-project-input">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-[13px] text-gray-500 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors">
          Cancelar
        </button>
        <button
          onClick={handleSubmit}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-[13px] font-medium hover:bg-red-700 transition-colors disabled:opacity-60"
        >
          {loading && <IconLoader2 size={13} className="animate-spin" />}
          {loading ? 'Eliminando...' : 'Eliminar definitivamente'}
        </button>
      </div>
    </div>
  );
}

// ── Helpers compartidos ───────────────────────────────────────────────────────
function Field({ label, required, error, children }: {
  label: string; required?: boolean; error?: string; children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[11.5px] font-medium text-gray-600 dark:text-project-muted">
        {label} {required && <span className="text-red-400">*</span>}
      </label>
      {children}
      {error && <span className="text-[11px] text-red-500 dark:text-red-400">{error}</span>}
    </div>
  );
}

function inputCls(hasError: boolean) {
  return `
    w-full px-3 py-2 rounded-lg text-[13px] border outline-none transition-colors
    text-gray-700 dark:text-project-muted
    placeholder:text-gray-300 dark:placeholder:text-project-muted
    ${hasError
      ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 focus:border-red-400'
      : 'border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input focus:border-project'
    }
  `;
}
