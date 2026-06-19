'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch, ApiError } from '@/lib/api';
import { CapturaFirmasPanel } from '../components/CapturaFirmasPanel';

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
}: {
  item: FichaFirmaItem;
  expandida: boolean;
  onToggle: () => void;
  onActualizado: () => void;
  onCompletado: () => void;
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
        onClick={onToggle}
        disabled={esCapturada}
        className="w-full text-left p-4 flex flex-wrap items-start justify-between gap-3 hover:bg-gray-50/80 dark:hover:bg-white/5 disabled:cursor-default"
      >
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#0B2341] dark:text-white text-sm">
              {item.proyectoCodigo ? `${item.proyectoCodigo} — ` : ''}
              {item.proyectoNombre}
            </span>
            <BadgeEstado estado={item.estadoCaptura} />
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
        {!esCapturada && (
          <span className="text-xs text-blue-600 dark:text-cyan-400 font-medium shrink-0">
            {expandida ? '▲ Ocultar' : '▼ Completar firmas'}
          </span>
        )}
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

function FirmasPendientesContent() {
  const [data, setData] = useState<ListadoFirmasResponse | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandidaId, setExpandidaId] = useState<string | null>(null);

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
    const timer = window.setTimeout(() => {
      void cargar();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [cargar]);

  const handleCompletado = async () => {
    setExpandidaId(null);
    await cargar();
  };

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

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {cargando && <p className="text-sm text-gray-500 py-8 text-center">Cargando listado…</p>}

      {!cargando && data && (
        <>
          <section className="mb-8">
            <h2 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-3">
              Por completar ({data.pendientes.length})
            </h2>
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

          {data.capturadas.length > 0 && (
            <section>
              <h2 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-3">
                Capturadas ({data.capturadas.length})
              </h2>
              <div className="space-y-3">
                {data.capturadas.map((item) => (
                  <FichaCard
                    key={item.fichaId}
                    item={item}
                    expandida={false}
                    onToggle={() => {}}
                    onActualizado={() => void cargar()}
                    onCompletado={() => {}}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}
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
