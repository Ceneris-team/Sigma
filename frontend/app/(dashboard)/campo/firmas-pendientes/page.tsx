'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch, ApiError } from '@/lib/api';
import { CapturaFirmasPanel } from '../components/CapturaFirmasPanel';
import { RevisionFichaModal } from '../components/RevisionFichaModal';
import { PrevisionOfflineModal } from '../components/PrevisionOfflineModal';
import {
  EVENTO_FICHAS_SINCRONIZADAS,
  obtenerResumenFichasPendientes,
  subscribeConnectivity,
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

function BadgeEstado({ estado }: { estado: FichaFirmaItem['estadoCaptura'] }) {
  if (estado === 'capturada') {
    return (
      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-400">
        Capturada
      </span>
    );
  }
  if (estado === 'parcial') {
    return (
      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-400">
        Parcial
      </span>
    );
  }
  return (
    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-400">
      Pendiente
    </span>
  );
}

function RevisionBadge({ estadoFicha }: { estadoFicha: string }) {
  if (estadoFicha === 'aprobada') {
    return (
      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400">
        ✓ Aprobada
      </span>
    );
  }
  if (estadoFicha === 'observado') {
    return (
      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-400">
        ⚠ Observada
      </span>
    );
  }
  if (estadoFicha === 'anulado') {
    return (
      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400">
        ✕ Anulada
      </span>
    );
  }
  return (
    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-400">
      Pendiente de revisión
    </span>
  );
}

function OrigenBadge({ creadaOffline }: { creadaOffline: boolean }) {
  return creadaOffline ? (
    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-400">
      🔌 Generada por modo offline
    </span>
  ) : (
    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-400">
      ☁ Generada por modo online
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
          ? 'Jefe SSOMAC / Supervisor'
          : 'SOMA';
  const ok = firma?.estadoFirma === 'capturada' && !!firma.firmaImagenUrl;
  return (
    <span
      className={`text-[10px] px-2 py-0.5 rounded ${
        ok
          ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
          : 'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-400'
      }`}
    >
      {label}: {ok ? 'Capturada' : 'Pendiente'}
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
}: {
  item: FichaFirmaItem;
  expandida: boolean;
  onToggle: () => void;
  onActualizado: () => void;
  onCompletado: () => void;
  onVerDetalle?: () => void;
}) {
  const esCapturada = item.estadoCaptura === 'capturada';
  return (
    <div
      className={`rounded-2xl border overflow-hidden ${
        esCapturada
          ? 'border-green-200 dark:border-green-700/40 bg-green-50/30 dark:bg-green-900/10'
          : 'border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f]'
      }`}
    >
      <button
        type="button"
        onClick={esCapturada ? onVerDetalle : onToggle}
        className="w-full text-left p-4 flex flex-wrap items-start justify-between gap-3 hover:bg-gray-50/80 dark:hover:bg-white/5"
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
        <span className="text-xs text-blue-600 dark:text-cyan-400 font-medium shrink-0">
          {esCapturada ? '👁 Ver detalle' : expandida ? '▲ Ocultar' : '▼ Completar firmas'}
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
}: {
  items: ResumenFichaPendiente[];
  sincronizadasRecientes: ResumenFichaPendiente[];
  mensaje: string | null;
  onAbrirFicha: (id: string) => void;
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
          <button
            type="button"
            key={item.id}
            onClick={() => onAbrirFicha(item.id)}
            className="w-full text-left rounded-2xl border border-amber-200 dark:border-amber-700/40 bg-amber-50/60 dark:bg-amber-900/10 p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-amber-50 dark:hover:bg-amber-900/20"
          >
            <div className="min-w-0">
              <p className="font-semibold text-[#0B2341] dark:text-white text-sm">{item.tipoAgente}</p>
              <p className="text-xs text-gray-600 dark:text-gray-400">{item.resumen}</p>
              {item.fechaCampo && (
                <p className="text-[10px] text-gray-400">Fecha campo: {item.fechaCampo}</p>
              )}
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-400 shrink-0">
              👁 Ver y sincronizar
            </span>
          </button>
        ))}
        {sincronizadasRecientes.map((item) => (
          <div
            key={item.id}
            className="rounded-2xl border border-green-200 dark:border-green-700/40 bg-green-50/40 dark:bg-green-900/10 p-4 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="font-semibold text-[#0B2341] dark:text-white text-sm">{item.tipoAgente}</p>
              <p className="text-xs text-gray-600 dark:text-gray-400">{item.resumen}</p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-400 shrink-0">
              ✓ Sincronizada en la base de datos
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
    { key: 'por-completar', label: 'Por completar', count: countPorCompletar },
    { key: 'capturadas', label: 'Capturadas', count: countCapturadas },
    { key: 'pendientes-sync', label: 'Pendientes de sincronizar', count: countPendientesSync },
  ];
  return (
    <div className="flex flex-wrap gap-2 mb-6">
      {opciones.map((o) => (
        <button
          key={o.key}
          type="button"
          onClick={() => onChange(o.key)}
          className={`text-xs font-semibold px-3.5 py-2 rounded-full border transition-colors ${
            tab === o.key
              ? 'bg-blue-600 text-white border-blue-600'
              : 'border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5'
          }`}
        >
          {o.label} ({o.count})
        </button>
      ))}
    </div>
  );
}

function FirmasPendientesContent() {
  const [data, setData] = useState<ListadoFirmasResponse | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandidaId, setExpandidaId] = useState<string | null>(null);
  const [pendientesLocales, setPendientesLocales] = useState<ResumenFichaPendiente[]>([]);
  const [sincronizadasRecientes, setSincronizadasRecientes] = useState<ResumenFichaPendiente[]>([]);
  const [mensajeSync, setMensajeSync] = useState<string | null>(null);
  const [apiOnline, setApiOnline] = useState(true);
  const [tab, setTab] = useState<TabFirmas>('por-completar');
  const [revisionFichaId, setRevisionFichaId] = useState<string | null>(null);
  const [previsionFichaId, setPrevisionFichaId] = useState<string | null>(null);
  const [filtroOrigen, setFiltroOrigen] = useState<'todas' | 'offline' | 'online'>('todas');
  const [filtroRevision, setFiltroRevision] = useState<'todas' | 'pendiente' | 'aprobada' | 'observado' | 'anulado'>('todas');

  const refrescarPendientesLocales = useCallback(() => {
    setPendientesLocales(obtenerResumenFichasPendientes());
  }, []);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const res = await apiFetch<ListadoFirmasResponse>('/monitoreo/fichas/firmas-pendientes');
      setData(res);
      setExpandidaId((prev) => {
        if (prev && res.pendientes.some((p) => p.fichaId === prev)) return prev;
        return null;
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error al cargar el listado');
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
    if (filtroOrigen === 'offline' && !item.creadaOffline) return false;
    if (filtroOrigen === 'online' && item.creadaOffline) return false;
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

  return (
    <div className="max-w-4xl mx-auto pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-[#0B2341] dark:text-white">
            Firmas pendientes de campo
          </h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Bandeja de firmas digitales por ficha y proyecto.
          </p>
        </div>
        <Link
          href="/campo"
          className="text-xs font-medium px-3 py-1.5 rounded-full border border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5"
        >
          ← Volver a campo
        </Link>
      </div>

      {error && !apiOnline && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700 dark:border-amber-700/40 dark:bg-amber-900/10 dark:text-amber-400">
          Modo offline: no se pudo conectar con el servidor. El listado se actualizará automáticamente cuando vuelva la conexión.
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
        />
      )}

      {cargando && <p className="text-sm text-gray-500 py-8 text-center">Cargando listado…</p>}

      {!cargando && data && (
        <>
          {tab === 'por-completar' && (
            <section>
              {data.pendientes.length === 0 ? (
                <p className="text-sm text-gray-500 rounded-xl border border-dashed p-6 text-center">
                  No hay firmas pendientes.
                </p>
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
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {tab === 'capturadas' && (
            <section>
              <div className="flex flex-wrap gap-2 mb-2">
                {([
                  { key: 'todas', label: 'Todas' },
                  { key: 'offline', label: '🔌 Offline' },
                  { key: 'online', label: '☁ Online' },
                ] as const).map((o) => (
                  <button
                    key={o.key}
                    type="button"
                    onClick={() => setFiltroOrigen(o.key)}
                    className={`text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${
                      filtroOrigen === o.key
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 mb-3">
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
              {capturadasFiltradas.length === 0 ? (
                <p className="text-sm text-gray-500 rounded-xl border border-dashed p-6 text-center">
                  No hay firmas capturadas todavía.
                </p>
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
            <p className="text-sm text-gray-500 rounded-xl border border-dashed p-6 text-center">
              No hay fichas pendientes de sincronizar.
            </p>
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
