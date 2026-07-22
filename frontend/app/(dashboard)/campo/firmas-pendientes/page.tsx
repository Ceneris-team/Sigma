'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  IconSignature,
  IconCircleCheck,
  IconProgressCheck,
  IconPencil,
  IconClock,
  IconCheck,
  IconAlertTriangle,
  IconX,
  IconWifiOff,
  IconCloud,
  IconCloudCheck,
  IconEye,
  IconChevronDown,
  IconInbox,
  IconTrash,
  IconLoader2,
} from '@tabler/icons-react';
import { apiFetch, ApiError, getErrorMessage } from '@/lib/api';
import { CampoInformesTabs } from '@/components/campo/CampoInformesTabs';
import { CapturaFirmasPanel } from '../components/CapturaFirmasPanel';
import { RevisionFichaModal } from '../components/RevisionFichaModal';
import { PrevisionOfflineModal } from '../components/PrevisionOfflineModal';
import {
  CACHE_KEYS,
  eliminarFichaPendientePorId,
  EVENTO_FICHAS_SINCRONIZADAS,
  obtenerResumenFichasPendientes,
  readCatalogoCache,
  subscribeConnectivity,
  writeCatalogoCache,
  type ResumenFichaPendiente,
} from '../campo-offline';

interface FirmaRolResumen {
  estadoFirma: string;
  nombreFirmante: string | null;
  firmadoEn: string | null;
  firmaImagenUrl: string | null;
}

interface FichaFirmaItem {
  fichaId: string;
  fechaCampo: string;
  horaInicio: string;
  horaFin: string;
  dniEvaluado: string;
  nombreEvaluado: string;
  estadoFicha: string;
  fichaCreada: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  agenteNombre: string;
  firmas: Record<string, FirmaRolResumen>;
  estadoCaptura: 'pendiente' | 'parcial' | 'capturada';
  creadaOffline: boolean;
}

interface ListadoFirmasResponse {
  pendientes: FichaFirmaItem[];
  capturadas: FichaFirmaItem[];
}

function fmtFecha(iso: string): string {
  return new Date(iso).toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function fmtHora(t: string): string {
  return t?.slice(0, 5) ?? '—';
}

const BADGE_BASE =
  'inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full ring-1 ring-inset';

function BadgeEstado({ estado }: { estado: FichaFirmaItem['estadoCaptura'] }) {
  if (estado === 'capturada') {
    return (
      <span className={`${BADGE_BASE} bg-emerald-100 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-900/40 dark:text-emerald-400 dark:ring-emerald-400/20`}>
        <IconCircleCheck size={12} stroke={2.2} /> Capturada
      </span>
    );
  }
  if (estado === 'parcial') {
    return (
      <span className={`${BADGE_BASE} bg-amber-100 text-amber-700 ring-amber-600/15 dark:bg-amber-900/40 dark:text-amber-400 dark:ring-amber-400/20`}>
        <IconProgressCheck size={12} stroke={2.2} /> Parcial
      </span>
    );
  }
  return (
    <span className={`${BADGE_BASE} bg-orange-100 text-orange-700 ring-orange-600/15 dark:bg-orange-900/40 dark:text-orange-400 dark:ring-orange-400/20`}>
      <IconPencil size={12} stroke={2.2} /> Firmas pendientes
    </span>
  );
}

function RevisionBadge({ estadoFicha }: { estadoFicha: string }) {
  if (estadoFicha === 'aprobada') {
    return (
      <span className={`${BADGE_BASE} bg-emerald-600 text-white ring-emerald-700/30 shadow-sm dark:bg-emerald-700`}>
        <IconCheck size={12} stroke={2.6} /> Aprobada
      </span>
    );
  }
  if (estadoFicha === 'observado') {
    return (
      <span className={`${BADGE_BASE} bg-amber-100 text-amber-700 ring-amber-600/15 dark:bg-amber-900/40 dark:text-amber-400`}>
        <IconAlertTriangle size={12} stroke={2.2} /> Observada
      </span>
    );
  }
  if (estadoFicha === 'anulado') {
    return (
      <span className={`${BADGE_BASE} bg-red-100 text-red-700 ring-red-600/15 dark:bg-red-900/40 dark:text-red-400`}>
        <IconX size={12} stroke={2.6} /> Anulada
      </span>
    );
  }
  return (
    <span className={`${BADGE_BASE} bg-gray-100 text-gray-500 ring-gray-400/15 dark:bg-white/10 dark:text-gray-400`}>
      <IconClock size={12} stroke={2.2} /> Pendiente de revisión
    </span>
  );
}

function OrigenBadge({ creadaOffline }: { creadaOffline: boolean }) {
  const base =
    'inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ring-1 ring-inset';
  return creadaOffline ? (
    <span className={`${base} bg-amber-100 text-amber-700 ring-amber-600/15 dark:bg-amber-900/40 dark:text-amber-400`}>
      <IconWifiOff size={11} stroke={2.2} /> Generada offline
    </span>
  ) : (
    <span className={`${base} bg-sky-100 text-sky-700 ring-sky-600/15 dark:bg-sky-900/40 dark:text-sky-400`}>
      <IconCloud size={11} stroke={2.2} /> Generada online
    </span>
  );
}

function RolBadge({ rol, firma }: { rol: string; firma?: FirmaRolResumen }) {
  const label =
    rol === 'trabajador_evaluado'
      ? 'Trabajador'
      : rol === 'monitorista'
        ? 'Monitorista'
        : rol === 'cliente'
          ? 'Jefe SSOMAC / Representante SM'
          : 'SOMA';
  const ok = firma?.estadoFirma === 'capturada' && !!firma.firmaImagenUrl;
  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md ring-1 ring-inset ${
        ok
          ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-900/30 dark:text-emerald-400 dark:ring-emerald-400/15'
          : 'bg-gray-50 text-gray-500 ring-gray-300/50 dark:bg-white/5 dark:text-gray-400 dark:ring-white/10'
      }`}
    >
      {ok ? <IconCheck size={10} stroke={2.6} /> : <IconClock size={10} stroke={2.2} />}
      <span className="font-semibold">{label}</span>
      <span className="opacity-70">· {ok ? 'Capturada' : 'Pendiente'}</span>
    </span>
  );
}

function FichaCard({
  item,
  expandida,
  onToggle,
  onActualizado,
  onCompletado,
  onVerDetalle,
  onEliminar,
  eliminando,
}: {
  item: FichaFirmaItem;
  expandida: boolean;
  onToggle: () => void;
  onActualizado: () => void;
  onCompletado: () => void;
  onVerDetalle?: () => void;
  /** Solo se ofrece en la bandeja de firmas pendientes (aún no capturadas). */
  onEliminar?: () => void;
  eliminando?: boolean;
}) {
  const esCapturada = item.estadoCaptura === 'capturada';
  const acento = esCapturada
    ? 'before:bg-emerald-400'
    : item.estadoCaptura === 'parcial'
      ? 'before:bg-amber-400'
      : 'before:bg-orange-400';
  return (
    <div
      className={`group relative rounded-2xl border overflow-hidden transition-all duration-200 hover:shadow-[0_8px_24px_rgba(15,23,42,0.08)] before:absolute before:inset-y-0 before:left-0 before:w-1 ${acento} ${
        esCapturada
          ? 'border-emerald-200 dark:border-emerald-700/40 bg-emerald-50/30 dark:bg-emerald-900/10'
          : 'border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f]'
      }`}
    >
      {onEliminar && (
        <button
          type="button"
          onClick={onEliminar}
          disabled={eliminando}
          title="Eliminar ficha"
          className="absolute right-3 top-3 z-10 p-1.5 rounded-md text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
        >
          {eliminando ? <IconLoader2 size={14} className="animate-spin" /> : <IconTrash size={14} />}
        </button>
      )}
      <button
        type="button"
        onClick={esCapturada ? onVerDetalle : onToggle}
        className="w-full text-left p-4 pl-5 pr-11 flex flex-wrap items-start justify-between gap-3 hover:bg-gray-50/80 dark:hover:bg-white/5 transition-colors"
      >
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#0B2341] dark:text-white text-sm">
              {item.proyectoCodigo ? `${item.proyectoCodigo} — ` : ''}
              {item.proyectoNombre}
            </span>
            <BadgeEstado estado={item.estadoCaptura} />
            {esCapturada && <RevisionBadge estadoFicha={item.estadoFicha} />}
            <OrigenBadge creadaOffline={item.creadaOffline} />
          </div>
          <p className="text-xs text-gray-600 dark:text-gray-400">
            Evaluado: {item.nombreEvaluado} · DNI {item.dniEvaluado}
          </p>
          <p className="text-xs text-gray-500">Agente: {item.agenteNombre}</p>
          <p className="text-xs text-gray-500">
            Fecha campo: {item.fechaCampo} · {fmtHora(item.horaInicio)} – {fmtHora(item.horaFin)}
          </p>
          <p className="text-[10px] text-gray-400">Registrada: {fmtFecha(item.fichaCreada)}</p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            <RolBadge rol="trabajador_evaluado" firma={item.firmas.trabajador_evaluado} />
            {(item.firmas.monitorista ||
              item.agenteNombre.toLowerCase().includes('sílice') ||
              item.agenteNombre.toLowerCase().includes('silice') ||
              item.agenteNombre.toLowerCase().includes('partículas respirables') ||
              item.agenteNombre.toLowerCase().includes('particulas respirables') ||
              item.agenteNombre.toLowerCase().includes('partículas inhalables') ||
              item.agenteNombre.toLowerCase().includes('particulas inhalables') ||
              item.agenteNombre.toLowerCase().includes('humos') ||
              item.agenteNombre.toLowerCase().includes('gases') ||
              item.agenteNombre.toLowerCase().includes('cov') ||
              item.agenteNombre.toLowerCase().includes('biolog') ||
              item.agenteNombre.toLowerCase().includes('estres') ||
              item.agenteNombre.toLowerCase().includes('termico') ||
              item.agenteNombre.toLowerCase().includes('sonomet')) && (
              <RolBadge rol="monitorista" firma={item.firmas.monitorista} />
            )}
            {item.firmas.cliente
              ? <RolBadge rol="cliente" firma={item.firmas.cliente} />
              : <RolBadge rol="soma" firma={item.firmas.soma} />
            }
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 px-2.5 py-1.5 rounded-lg transition-colors ${
            esCapturada
              ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-100/60 dark:bg-emerald-900/20'
              : 'text-blue-700 dark:text-cyan-400 bg-blue-50 dark:bg-cyan-900/20 group-hover:bg-blue-100 dark:group-hover:bg-cyan-900/30'
          }`}
        >
          {esCapturada ? (
            <>
              <IconEye size={14} stroke={2.2} /> Ver detalle
            </>
          ) : (
            <>
              <IconChevronDown
                size={14}
                stroke={2.4}
                className={`transition-transform duration-200 ${expandida ? 'rotate-180' : ''}`}
              />
              {expandida ? 'Ocultar' : 'Completar firmas'}
            </>
          )}
        </span>
      </button>
      {expandida && !esCapturada && (
        <div className="border-t border-gray-100 dark:border-white/10 px-4 pb-4 pt-2">
          <CapturaFirmasPanel
            fichaId={item.fichaId}
            compact
            onActualizado={onActualizado}
            onCompletado={onCompletado}
          />
        </div>
      )}
    </div>
  );
}

function PendientesSincronizarSection({
  items,
  sincronizadasRecientes,
  mensaje,
  onAbrirFicha,
  onEliminar,
  eliminandoId,
}: {
  items: ResumenFichaPendiente[];
  sincronizadasRecientes: ResumenFichaPendiente[];
  mensaje: string | null;
  onAbrirFicha: (id: string) => void;
  onEliminar: (id: string) => void;
  eliminandoId: string | null;
}) {
  if (items.length === 0 && sincronizadasRecientes.length === 0) return null;
  return (
    <section className="mb-8">
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
        Toque una ficha para revisar los campos y firmas antes de sincronizarla con la base de datos.
      </p>
      {mensaje && (
        <div className="mb-3 rounded-xl border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-800 dark:border-green-700/40 dark:bg-green-900/20 dark:text-green-400">
          {mensaje}
        </div>
      )}
      <div className="space-y-2">
        {items.map((item) => (
          <div
            key={item.id}
            className="group relative rounded-2xl border border-amber-200 dark:border-amber-700/40 bg-amber-50/60 dark:bg-amber-900/10 overflow-hidden transition-all duration-200 hover:shadow-[0_8px_24px_rgba(15,23,42,0.08)] hover:bg-amber-50 dark:hover:bg-amber-900/20 before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-amber-400"
          >
            <button
              type="button"
              onClick={() => onEliminar(item.id)}
              disabled={eliminandoId === item.id}
              title="Eliminar ficha"
              className="absolute right-3 top-3 z-10 p-1.5 rounded-md text-red-500 hover:bg-red-100 dark:hover:bg-red-900/20 disabled:opacity-50"
            >
              {eliminandoId === item.id ? (
                <IconLoader2 size={14} className="animate-spin" />
              ) : (
                <IconTrash size={14} />
              )}
            </button>
            <button
              type="button"
              onClick={() => onAbrirFicha(item.id)}
              className="w-full text-left p-4 pl-5 pr-11 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="font-semibold text-[#0B2341] dark:text-white text-sm">{item.tipoAgente}</p>
                <p className="text-xs text-gray-600 dark:text-gray-400">{item.resumen}</p>
                {item.fechaCampo && (
                  <p className="text-[10px] text-gray-400 mt-0.5">Fecha campo: {item.fechaCampo}</p>
                )}
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-400 shrink-0 ring-1 ring-inset ring-amber-600/15 group-hover:bg-amber-200/80 transition-colors">
                <IconEye size={14} stroke={2.2} /> Ver y sincronizar
              </span>
            </button>
          </div>
        ))}
        {sincronizadasRecientes.map((item) => (
          <div
            key={item.id}
            className="relative rounded-2xl border border-emerald-200 dark:border-emerald-700/40 bg-emerald-50/40 dark:bg-emerald-900/10 p-4 pl-5 flex flex-wrap items-center justify-between gap-3 overflow-hidden before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-emerald-400"
          >
            <div className="min-w-0">
              <p className="font-semibold text-[#0B2341] dark:text-white text-sm">{item.tipoAgente}</p>
              <p className="text-xs text-gray-600 dark:text-gray-400">{item.resumen}</p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400 shrink-0 ring-1 ring-inset ring-emerald-600/15">
              <IconCloudCheck size={14} stroke={2.2} /> Sincronizada en la base de datos
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

type TabFirmas = 'por-completar' | 'capturadas' | 'pendientes-sync';

function SelectorTabsFirmas({
  tab,
  onChange,
  countPorCompletar,
  countCapturadas,
  countPendientesSync,
}: {
  tab: TabFirmas;
  onChange: (t: TabFirmas) => void;
  countPorCompletar: number;
  countCapturadas: number;
  countPendientesSync: number;
}) {
  const opciones: { key: TabFirmas; label: string; count: number }[] = [
    { key: 'por-completar', label: 'Firmas pendientes', count: countPorCompletar },
    { key: 'capturadas', label: 'Capturadas', count: countCapturadas },
    { key: 'pendientes-sync', label: 'Pendientes de sincronizar', count: countPendientesSync },
  ];
  return (
    <div className="flex flex-wrap gap-2 mb-6">
      {opciones.map((o) => {
        const activo = tab === o.key;
        return (
          <button
            key={o.key}
            type="button"
            onClick={() => onChange(o.key)}
            className={`inline-flex items-center gap-2 text-xs font-semibold px-4 py-2 rounded-full border transition-all duration-200 ${
              activo
                ? 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-600/25'
                : 'bg-white dark:bg-[#0e1c2f] border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:border-blue-300 hover:text-blue-700 dark:hover:bg-white/5'
            }`}
          >
            {o.label}
            <span
              className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold tabular-nums ${
                activo
                  ? 'bg-white/25 text-white'
                  : 'bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-300'
              }`}
            >
              {o.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function FirmasPendientesContent() {
  const searchParams = useSearchParams();
  const [data, setData] = useState<ListadoFirmasResponse | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [datosDesactualizados, setDatosDesactualizados] = useState(false);
  const [expandidaId, setExpandidaId] = useState<string | null>(null);
  const [pendientesLocales, setPendientesLocales] = useState<ResumenFichaPendiente[]>([]);
  const [sincronizadasRecientes, setSincronizadasRecientes] = useState<ResumenFichaPendiente[]>([]);
  const [mensajeSync, setMensajeSync] = useState<string | null>(null);
  const [apiOnline, setApiOnline] = useState(true);
  const [tab, setTab] = useState<TabFirmas>('por-completar');
  const [revisionFichaId, setRevisionFichaId] = useState<string | null>(null);
  const [previsionFichaId, setPrevisionFichaId] = useState<string | null>(null);
  const [filtroRevision, setFiltroRevision] = useState<'todas' | 'pendiente' | 'aprobada' | 'observado' | 'anulado'>('todas');
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [eliminandoTodas, setEliminandoTodas] = useState(false);
  const [eliminandoLocalId, setEliminandoLocalId] = useState<string | null>(null);

  const fichaIdUrl = searchParams.get('ficha_id');
  const fichaIdUrlAplicadoRef = useRef<string | null>(null);

  useEffect(() => {
    if (!fichaIdUrl) return;
    if (fichaIdUrlAplicadoRef.current === fichaIdUrl) return;
    fichaIdUrlAplicadoRef.current = fichaIdUrl;
    queueMicrotask(() => {
      setTab('capturadas');
      setFiltroRevision('todas');
      setRevisionFichaId(fichaIdUrl);
    });
  }, [fichaIdUrl]);

  // Tab inicial vía query param (?tab=pendientes-sync), usado al llegar tras
  // guardar una ficha offline para mostrar directamente las fichas locales.
  const tabUrl = searchParams.get('tab');
  const tabUrlAplicadoRef = useRef(false);

  useEffect(() => {
    if (tabUrlAplicadoRef.current) return;
    if (tabUrl !== 'por-completar' && tabUrl !== 'capturadas' && tabUrl !== 'pendientes-sync') return;
    tabUrlAplicadoRef.current = true;
    queueMicrotask(() => setTab(tabUrl));
  }, [tabUrl]);

  const refrescarPendientesLocales = useCallback(() => {
    setPendientesLocales(obtenerResumenFichasPendientes());
  }, []);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const res = await apiFetch<ListadoFirmasResponse>('/monitoreo/fichas/firmas-pendientes');
      setData(res);
      writeCatalogoCache(CACHE_KEYS.firmasListado, res);
      setDatosDesactualizados(false);
      setExpandidaId((prev) => {
        if (prev && res.pendientes.some((p) => p.fichaId === prev)) return prev;
        return null;
      });
    } catch (e) {
      // Sin conexión: mostrar el último listado cacheado en vez de dejar la
      // pantalla vacía con el banner de error.
      const cache = readCatalogoCache<ListadoFirmasResponse>(CACHE_KEYS.firmasListado);
      if (cache) {
        setData(cache);
        setDatosDesactualizados(true);
      } else {
        setError(e instanceof ApiError ? e.message : 'Error al cargar el listado');
      }
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    let estabaOffline = false;
    const unsubscribe = subscribeConnectivity((online) => {
      setApiOnline(online);
      if (online && estabaOffline) void cargar();
      estabaOffline = !online;
    });
    return unsubscribe;
  }, [cargar]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void cargar();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [cargar]);

  useEffect(() => {
    const timer = window.setTimeout(refrescarPendientesLocales, 0);
    const onSync = () => {
      refrescarPendientesLocales();
      void cargar();
    };
    window.addEventListener(EVENTO_FICHAS_SINCRONIZADAS, onSync);
    window.addEventListener('storage', refrescarPendientesLocales);
    return () => {
      window.removeEventListener(EVENTO_FICHAS_SINCRONIZADAS, onSync);
      window.removeEventListener('storage', refrescarPendientesLocales);
    };
  }, [cargar, refrescarPendientesLocales]);

  const handleCompletado = async () => {
    setExpandidaId(null);
    await cargar();
  };

  const eliminarFicha = async (fichaId: string) => {
    if (!window.confirm('¿Eliminar esta ficha de campo? Esta acción no se puede deshacer.')) return;
    setEliminandoId(fichaId);
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}`, { method: 'DELETE' });
      await cargar();
    } catch (e) {
      setError(getErrorMessage(e, 'Error al eliminar la ficha'));
    } finally {
      setEliminandoId(null);
    }
  };

  const eliminarFichaLocal = (id: string) => {
    if (!window.confirm('¿Eliminar esta ficha guardada en este dispositivo? Esta acción no se puede deshacer.')) {
      return;
    }
    setEliminandoLocalId(id);
    try {
      eliminarFichaPendientePorId(id);
      refrescarPendientesLocales();
    } finally {
      setEliminandoLocalId(null);
    }
  };

  const handleFichaSincronizada = async () => {
    const item = pendientesLocales.find((p) => p.id === previsionFichaId);
    setPrevisionFichaId(null);
    refrescarPendientesLocales();
    if (item) {
      setSincronizadasRecientes((prev) => [item, ...prev]);
    }
    setMensajeSync('1 ficha sincronizada exitosamente.');
    await cargar();
  };

  const capturadasFiltradas = (data?.capturadas ?? []).filter((item) => {
    if (filtroRevision === 'pendiente') {
      return !['aprobada', 'observado', 'anulado'].includes(item.estadoFicha);
    }
    if (filtroRevision !== 'todas') {
      return item.estadoFicha === filtroRevision;
    }
    return true;
  });

  const conteoRevision = (data?.capturadas ?? []).reduce(
    (acc, item) => {
      if (item.estadoFicha === 'aprobada') acc.aprobada += 1;
      else if (item.estadoFicha === 'observado') acc.observado += 1;
      else if (item.estadoFicha === 'anulado') acc.anulado += 1;
      else acc.pendiente += 1;
      return acc;
    },
    { pendiente: 0, aprobada: 0, observado: 0, anulado: 0 },
  );

  // Borra únicamente las fichas visibles bajo el filtro de revisión activo
  // (Todas / Pendiente / Aprobadas / Observadas / Anuladas), no toda la bandeja.
  const eliminarTodasCapturadas = async () => {
    const items = capturadasFiltradas;
    if (items.length === 0) return;
    if (
      !window.confirm(
        `¿Eliminar las ${items.length} ficha${items.length !== 1 ? 's' : ''} capturada${items.length !== 1 ? 's' : ''} mostradas con el filtro actual? Esta acción no se puede deshacer.`,
      )
    ) {
      return;
    }
    setEliminandoTodas(true);
    try {
      const resultados = await Promise.allSettled(
        items.map((item) => apiFetch(`/monitoreo/fichas/${item.fichaId}`, { method: 'DELETE' })),
      );
      const fallidas = resultados.filter((r) => r.status === 'rejected').length;
      if (fallidas > 0) {
        setError(`No se pudieron eliminar ${fallidas} de ${items.length} fichas.`);
      }
      await cargar();
    } finally {
      setEliminandoTodas(false);
    }
  };

  return (
    <>
      <CampoInformesTabs pendientesCount={data?.pendientes.length} />
      <div className="max-w-4xl mx-auto pb-10">
      <div className="mb-6 flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:bg-cyan-500/15 dark:text-cyan-400">
          <IconSignature size={22} stroke={2} />
        </span>
        <div>
          <h1 className="text-xl font-bold text-[#0B2341] dark:text-white tracking-tight">
            Firmas pendientes de campo
          </h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            Bandeja de firmas digitales por ficha y proyecto.
          </p>
        </div>
      </div>

      {datosDesactualizados && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700 dark:border-amber-700/40 dark:bg-amber-900/10 dark:text-amber-400">
          Modo offline: mostrando el último listado guardado en este dispositivo. Puede estar desactualizado; se refrescará automáticamente cuando vuelva la conexión.
        </div>
      )}

      {error && !apiOnline && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700 dark:border-amber-700/40 dark:bg-amber-900/10 dark:text-amber-400">
          Modo offline: no se pudo conectar con el servidor y no hay listado guardado en este dispositivo todavía. Abra esta página con conexión al menos una vez.
        </div>
      )}

      {error && apiOnline && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <SelectorTabsFirmas
        tab={tab}
        onChange={setTab}
        countPorCompletar={data?.pendientes.length ?? 0}
        countCapturadas={data?.capturadas.length ?? 0}
        countPendientesSync={pendientesLocales.length}
      />

      {tab === 'pendientes-sync' && (
        <PendientesSincronizarSection
          items={pendientesLocales}
          sincronizadasRecientes={sincronizadasRecientes}
          mensaje={mensajeSync}
          onAbrirFicha={(id) => setPrevisionFichaId(id)}
          onEliminar={eliminarFichaLocal}
          eliminandoId={eliminandoLocalId}
        />
      )}

      {cargando && <p className="text-sm text-gray-500 py-8 text-center">Cargando listado…</p>}

      {!cargando && data && (
        <>
          {tab === 'por-completar' && (
            <section>
              {data.pendientes.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-gray-200 dark:border-white/10 p-10 text-center">
                  <IconCircleCheck size={34} className="text-emerald-300 dark:text-emerald-700" stroke={1.6} />
                  <p className="text-sm text-gray-500 dark:text-gray-400">No hay firmas pendientes.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {data.pendientes.map((item) => (
                    <FichaCard
                      key={item.fichaId}
                      item={item}
                      expandida={expandidaId === item.fichaId}
                      onToggle={() =>
                        setExpandidaId((id) => (id === item.fichaId ? null : item.fichaId))
                      }
                      onActualizado={() => void cargar()}
                      onCompletado={() => void handleCompletado()}
                      onEliminar={() => void eliminarFicha(item.fichaId)}
                      eliminando={eliminandoId === item.fichaId}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {tab === 'capturadas' && (
            <section>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex flex-wrap gap-2">
                  {([
                    { key: 'todas', label: 'Todas', count: data?.capturadas.length ?? 0 },
                    { key: 'pendiente', label: 'Pendiente de revisión', count: conteoRevision.pendiente },
                    { key: 'aprobada', label: '✓ Aprobadas', count: conteoRevision.aprobada },
                    { key: 'observado', label: '⚠ Observadas', count: conteoRevision.observado },
                    { key: 'anulado', label: '✕ Anuladas', count: conteoRevision.anulado },
                  ] as const).map((o) => (
                    <button
                      key={o.key}
                      type="button"
                      onClick={() => setFiltroRevision(o.key)}
                      className={`text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${
                        filtroRevision === o.key
                          ? 'bg-[#185FA5] text-white border-[#185FA5]'
                          : 'border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5'
                      }`}
                    >
                      {o.label} ({o.count})
                    </button>
                  ))}
                </div>
                {capturadasFiltradas.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void eliminarTodasCapturadas()}
                    disabled={eliminandoTodas}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border border-red-200 dark:border-red-700/40 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50 transition-colors"
                  >
                    {eliminandoTodas ? (
                      <IconLoader2 size={14} className="animate-spin" />
                    ) : (
                      <IconTrash size={14} />
                    )}
                    Eliminar todas ({capturadasFiltradas.length})
                  </button>
                )}
              </div>
              {capturadasFiltradas.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-gray-200 dark:border-white/10 p-10 text-center">
                  <IconInbox size={34} className="text-gray-300 dark:text-[#3d5a72]" stroke={1.6} />
                  <p className="text-sm text-gray-500 dark:text-gray-400">No hay firmas capturadas todavía.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {capturadasFiltradas.map((item) => (
                    <FichaCard
                      key={item.fichaId}
                      item={item}
                      expandida={false}
                      onToggle={() => {}}
                      onActualizado={() => void cargar()}
                      onCompletado={() => {}}
                      onVerDetalle={() => setRevisionFichaId(item.fichaId)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {tab === 'pendientes-sync' && pendientesLocales.length === 0 && sincronizadasRecientes.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-gray-200 dark:border-white/10 p-10 text-center">
              <IconCloudCheck size={34} className="text-gray-300 dark:text-[#3d5a72]" stroke={1.6} />
              <p className="text-sm text-gray-500 dark:text-gray-400">No hay fichas pendientes de sincronizar.</p>
            </div>
          )}
        </>
      )}

      <RevisionFichaModal
        fichaId={revisionFichaId}
        onClose={() => setRevisionFichaId(null)}
        onActualizado={() => void cargar()}
      />

      <PrevisionOfflineModal
        fichaId={previsionFichaId}
        onClose={() => setPrevisionFichaId(null)}
        onSincronizado={() => void handleFichaSincronizada()}
      />
      </div>
    </>
  );
}

export default function FirmasPendientesPage() {
  return (
    <Suspense
      fallback={
        <p className="text-sm text-gray-500 py-12 text-center max-w-4xl mx-auto">
          Cargando firmas pendientes…
        </p>
      }
    >
      <FirmasPendientesContent />
    </Suspense>
  );
}
