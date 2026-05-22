'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  IconChevronDown,
  IconFileText,
  IconHistory,
  IconSearch,
  IconShieldCheck,
  IconShieldX,
  IconUser,
} from '@tabler/icons-react';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import {
  fetchHabilitacionesPorPersonal,
  fetchTrabajadoresActivos,
} from '@/modules/personal/habilitaciones.api';
import type {
  EstadoHabilitacion,
  HabilitacionDocumento,
  HabilitacionesPorPersonal,
  SedeHabilitaciones,
} from '@/modules/personal/habilitaciones.types';
import type { PersonalItem } from '@/modules/personal/types';

const ESTADO_BADGE: Record<
  EstadoHabilitacion,
  { label: string; cls: string }
> = {
  vigente: {
    label: 'Vigente',
    cls: 'bg-green-50 text-green-700 dark:bg-green-950/50 dark:text-green-400',
  },
  por_vencer: {
    label: 'Por vencer',
    cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400',
  },
  vencida: {
    label: 'Vencida',
    cls: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-400',
  },
  sin_documento: {
    label: 'Sin documento',
    cls: 'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-400',
  },
};

function fmtFecha(f: string | null) {
  if (!f) return '—';
  const [y, m, d] = f.split('-');
  return `${d}/${m}/${y}`;
}

export default function HabilitacionesPorPersonaPage() {
  const { tienePermiso } = useAuth();
  const puedeGestionar = tienePermiso('habilitaciones', 'gestionar');

  const [trabajadores, setTrabajadores] = useState<PersonalItem[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<HabilitacionesPorPersonal | null>(null);
  const [loadingLista, setLoadingLista] = useState(true);
  const [loadingDetalle, setLoadingDetalle] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historialVisible, setHistorialVisible] = useState<Record<string, boolean>>({});
  const [sedesAbiertas, setSedesAbiertas] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingLista(true);
      setError(null);
      try {
        const lista = await fetchTrabajadoresActivos();
        if (cancelled) return;
        setTrabajadores(lista);
        if (lista.length > 0) setSelectedId((prev) => prev ?? lista[0].id);
      } catch {
        if (!cancelled) setError('No se pudo cargar el listado de trabajadores.');
      } finally {
        if (!cancelled) setLoadingLista(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const cargarDetalle = useCallback(async (id: string) => {
    setLoadingDetalle(true);
    setError(null);
    try {
      const data = await fetchHabilitacionesPorPersonal(id);
      setDetalle(data);
      const abiertas: Record<string, boolean> = {};
      data.sedes.forEach((s, i) => { abiertas[s.sedeMineraId] = i === 0; });
      setSedesAbiertas(abiertas);
      setHistorialVisible({});
    } catch {
      setError('No se pudieron cargar las habilitaciones del trabajador.');
      setDetalle(null);
    } finally {
      setLoadingDetalle(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    (async () => {
      await cargarDetalle(selectedId);
      if (cancelled) return;
    })();
    return () => { cancelled = true; };
  }, [selectedId, cargarDetalle]);

  const filtrados = trabajadores.filter((t) => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return true;
    const nombre = `${t.nombres} ${t.apellidos}`.toLowerCase();
    return nombre.includes(q) || t.dni.includes(q) || (t.cargo ?? '').toLowerCase().includes(q);
  });

  const toggleSede = (id: string) => {
    setSedesAbiertas((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleHistorial = (id: string) => {
    setHistorialVisible((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="flex flex-col gap-4 h-[calc(100vh-7rem)] min-h-[520px]">
      <div>
        <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
          Habilitaciones por persona
        </h1>
        <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
          Consulta de habilitaciones técnicas y de seguridad por sede minera (HU-08)
          {puedeGestionar ? '' : ' — solo lectura'}
        </p>
      </div>

      {error && (
        <p className="text-[12px] text-red-600 dark:text-red-400 px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/30">
          {error}
        </p>
      )}

      <div className="flex flex-1 gap-4 min-h-0">
        {/* Panel izquierdo */}
        <aside className="w-[280px] shrink-0 flex flex-col bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">
          <div className="p-3 border-b border-black/[0.06] dark:border-white/[0.06]">
            <div className="relative">
              <IconSearch size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                placeholder="Buscar por nombre o DNI..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="w-full pl-8 pr-2 py-1.5 text-[12px] rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-gray-50 dark:bg-white/[0.04] text-gray-800 dark:text-[#8ab4cc] outline-none focus:ring-1 focus:ring-[#185FA5]/40"
              />
            </div>
          </div>
          <ul className="flex-1 overflow-y-auto p-2 space-y-1">
            {loadingLista ? (
              <li className="text-[12px] text-gray-400 p-3 animate-pulse">Cargando...</li>
            ) : filtrados.length === 0 ? (
              <li className="text-[12px] text-gray-400 p-3">Sin resultados</li>
            ) : (
              filtrados.map((t) => {
                const activo = t.id === selectedId;
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(t.id)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors ${
                        activo
                          ? 'bg-[#185FA5]/10 border border-[#185FA5]/25 dark:bg-[#185FA5]/20'
                          : 'hover:bg-gray-50 dark:hover:bg-white/[0.04] border border-transparent'
                      }`}
                    >
                      <p className="text-[13px] font-medium text-gray-800 dark:text-[#8ab4cc] truncate">
                        {t.nombres} {t.apellidos}
                      </p>
                      <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
                        DNI {t.dni}
                      </p>
                      <p className="text-[11px] text-gray-500 dark:text-[#5a7a94] mt-0.5 truncate">
                        {t.cargo ?? 'Sin cargo'}
                      </p>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </aside>

        {/* Panel derecho */}
        <main className="flex-1 min-w-0 flex flex-col bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">
          {!selectedId ? (
            <div className="flex-1 flex items-center justify-center text-[13px] text-gray-400">
              Seleccione un trabajador
            </div>
          ) : loadingDetalle && !detalle ? (
            <div className="flex-1 flex items-center justify-center text-[13px] text-gray-400 animate-pulse">
              Cargando habilitaciones...
            </div>
          ) : detalle ? (
            <div className="flex flex-col flex-1 min-h-0 overflow-y-auto">
              <header className="p-4 border-b border-black/[0.06] dark:border-white/[0.06]">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#185FA5]/10 flex items-center justify-center">
                    <IconUser size={20} className="text-[#185FA5] dark:text-[#5ba3d9]" />
                  </div>
                  <div>
                    <h2 className="text-[16px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
                      {detalle.trabajador.nombres} {detalle.trabajador.apellidos}
                    </h2>
                    <p className="text-[12px] text-gray-400 dark:text-[#3d5a72]">
                      DNI {detalle.trabajador.dni} · {detalle.trabajador.cargo ?? 'Sin cargo'}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
                  <TarjetaResumen label="Vigentes" valor={detalle.resumen.vigentes} color="blue" />
                  <TarjetaResumen label="Por vencer" valor={detalle.resumen.porVencer} color="amber" />
                  <TarjetaResumen label="Vencidas" valor={detalle.resumen.vencidas} color="red" />
                  <TarjetaResumen label="Sedes aptas" valor={detalle.resumen.sedesAptas} color="green" />
                </div>
              </header>

              <section className="p-4 flex-1">
                <h3 className="text-[13px] font-medium text-gray-700 dark:text-[#7a9ab5] mb-3">
                  Habilitaciones por sede minera
                </h3>
                {detalle.sedes.length === 0 ? (
                  <p className="text-[12px] text-gray-400">No hay sedes con requisitos configurados.</p>
                ) : (
                  <div className="space-y-2">
                    {detalle.sedes.map((sede) => (
                      <AcordeonSede
                        key={sede.sedeMineraId}
                        sede={sede}
                        abierto={!!sedesAbiertas[sede.sedeMineraId]}
                        mostrarHistorial={!!historialVisible[sede.sedeMineraId]}
                        onToggle={() => toggleSede(sede.sedeMineraId)}
                        onToggleHistorial={() => toggleHistorial(sede.sedeMineraId)}
                      />
                    ))}
                  </div>
                )}
              </section>
            </div>
          ) : null}
        </main>
      </div>
    </div>
  );
}

function TarjetaResumen({
  label,
  valor,
  color,
}: {
  label: string;
  valor: number;
  color: 'blue' | 'amber' | 'red' | 'green';
}) {
  const bg: Record<string, string> = {
    blue: 'bg-blue-50 dark:bg-blue-950/30 border-blue-200/50 dark:border-blue-800/40',
    amber: 'bg-amber-50 dark:bg-amber-950/30 border-amber-200/50',
    red: 'bg-red-50 dark:bg-red-950/30 border-red-200/50',
    green: 'bg-green-50 dark:bg-green-950/30 border-green-200/50',
  };
  const num: Record<string, string> = {
    blue: 'text-[#185FA5] dark:text-[#5ba3d9]',
    amber: 'text-amber-700 dark:text-amber-400',
    red: 'text-red-700 dark:text-red-400',
    green: 'text-green-700 dark:text-green-400',
  };
  return (
    <div className={`rounded-lg border px-3 py-2 ${bg[color]}`}>
      <p className="text-[11px] text-gray-500 dark:text-[#5a7a94]">{label}</p>
      <p className={`text-[20px] font-semibold tabular-nums ${num[color]}`}>{valor}</p>
    </div>
  );
}

function AcordeonSede({
  sede,
  abierto,
  mostrarHistorial,
  onToggle,
  onToggleHistorial,
}: {
  sede: SedeHabilitaciones;
  abierto: boolean;
  mostrarHistorial: boolean;
  onToggle: () => void;
  onToggleHistorial: () => void;
}) {
  return (
    <div className="border border-black/[0.07] dark:border-white/[0.07] rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-gray-50 dark:hover:bg-white/[0.03]"
      >
        <IconChevronDown
          size={16}
          className={`shrink-0 text-gray-400 transition-transform ${abierto ? 'rotate-180' : ''}`}
        />
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-medium text-gray-800 dark:text-[#8ab4cc] truncate">
            {sede.sedeNombre}
          </p>
          <p className="text-[11px] text-gray-400">
            {sede.habilitacionesActivas} habilitación(es) activa(s)
            {sede.ubicacion ? ` · ${sede.ubicacion}` : ''}
          </p>
        </div>
        {sede.aptoParaIngreso ? (
          <span className="flex items-center gap-1 text-[11px] font-medium text-green-700 dark:text-green-400 shrink-0">
            <IconShieldCheck size={14} /> Apto para ingreso
          </span>
        ) : (
          <span className="flex items-center gap-1 text-[11px] font-medium text-red-600 dark:text-red-400 shrink-0 max-w-[45%] truncate" title={sede.motivoNoApto ?? ''}>
            <IconShieldX size={14} /> No apto para ingreso
          </span>
        )}
      </button>

      {abierto && (
        <div className="px-3 pb-3 border-t border-black/[0.05] dark:border-white/[0.05]">
          {!sede.aptoParaIngreso && sede.motivoNoApto && (
            <p className="text-[11px] text-red-600 dark:text-red-400 mt-2 mb-2">
              {sede.motivoNoApto}
            </p>
          )}
          <div className="space-y-2 mt-2">
            {sede.activas.map((doc) => (
              <DocumentoCard key={doc.id} doc={doc} archivado={false} />
            ))}
          </div>
          <button
            type="button"
            onClick={onToggleHistorial}
            className="mt-3 flex items-center gap-1.5 text-[11px] text-[#185FA5] dark:text-[#5ba3d9] hover:underline"
          >
            <IconHistory size={14} />
            {mostrarHistorial ? 'Ocultar historial' : 'Mostrar historial'}
          </button>
          {mostrarHistorial && (
            <div className="mt-2 space-y-2 opacity-80">
              {sede.historial.length === 0 ? (
                <p className="text-[11px] text-gray-400">Sin documentos archivados.</p>
              ) : (
                sede.historial.map((doc) => (
                  <DocumentoCard key={doc.id} doc={doc} archivado />
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DocumentoCard({
  doc,
  archivado,
}: {
  doc: HabilitacionDocumento;
  archivado: boolean;
}) {
  const badge = ESTADO_BADGE[doc.estado];

  return (
    <div
      className={`flex gap-3 p-3 rounded-lg border ${
        archivado
          ? 'border-dashed border-gray-200 dark:border-white/10 bg-gray-50/50 dark:bg-white/[0.02]'
          : 'border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-[#0a1628]'
      }`}
    >
      <div className="w-8 h-8 rounded bg-gray-100 dark:bg-white/10 flex items-center justify-center shrink-0">
        <IconFileText size={16} className="text-gray-500" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="text-[12px] font-medium text-gray-800 dark:text-[#8ab4cc]">
            {doc.nombreDocumento}
            {archivado && (
              <span className="ml-2 text-[10px] text-gray-400 font-normal">(archivado)</span>
            )}
          </p>
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${badge.cls}`}>
            {badge.label}
          </span>
        </div>
        <p className="text-[11px] text-gray-400 mt-1">
          Reg. {doc.numeroRegistro} · Emisión {fmtFecha(doc.fechaEmision)} · Vence {fmtFecha(doc.fechaVencimiento)}
        </p>
      </div>
    </div>
  );
}
