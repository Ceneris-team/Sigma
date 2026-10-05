'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  IconArrowLeft,
  IconCalendar,
  IconCircleCheck,
  IconAlertTriangle,
  IconCircleX,
  IconLoader2,
  IconSearch,
} from '@tabler/icons-react';
import { fetchDisponibilidadPeriodo, fetchSedes } from '@/modules/personal/api';
import type {
  CategoriaDisponibilidadPeriodo,
  PersonalDisponibilidadPeriodoItem,
} from '@/modules/personal/disponibilidad.types';
import { lineasNovedadesPersonal } from '@/modules/personal/calendario-ausencias';
import type { AusenciaItem } from '@/modules/ausencias/ausencias.types';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

type FiltroResumen = 'todos' | CategoriaDisponibilidadPeriodo;
import type { SedeMinera } from '@/modules/personal/types';

function hoyISO() {
  return new Date().toISOString().split('T')[0];
}

function sumarDias(iso: string, dias: number) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + dias);
  return d.toISOString().split('T')[0];
}

function fmt(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const CATEGORIA_CFG = {
  disponible: {
    label: 'Disponible',
    icon: IconCircleCheck,
    pill: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
  },
  advertencia: {
    label: 'Con advertencia',
    icon: IconAlertTriangle,
    pill: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
  },
  no_disponible: {
    label: 'No disponible',
    icon: IconCircleX,
    pill: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  },
} as const;

export default function DisponibilidadPeriodoPage() {
  const [desde, setDesde] = useState(hoyISO);
  const [hasta, setHasta] = useState(sumarDias(hoyISO(), 30));
  const [sedeId, setSedeId] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [sedes, setSedes] = useState<SedeMinera[]>([]);
  const [resultado, setResultado] = useState<Awaited<
    ReturnType<typeof fetchDisponibilidadPeriodo>
  > | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtroResumen, setFiltroResumen] = useState<FiltroResumen>('todos');

  useEffect(() => {
    const t = window.setTimeout(() => {
      void fetchSedes()
        .then(setSedes)
        .catch(() => setSedes([]));
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  const consultar = useCallback(async () => {
    if (!desde || !hasta) {
      setError('Indique fecha desde y hasta.');
      return;
    }
    if (hasta < desde) {
      setError('La fecha hasta no puede ser anterior a la fecha desde.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchDisponibilidadPeriodo({
        desde,
        hasta,
        sedeId: sedeId || undefined,
      });
      setResultado(res);
      setFiltroResumen('todos');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al consultar disponibilidad');
      setResultado(null);
    } finally {
      setLoading(false);
    }
  }, [desde, hasta, sedeId]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void consultar();
    }, 0);
    return () => window.clearTimeout(t);
  }, [consultar]);

  const toggleFiltroResumen = (filtro: FiltroResumen) => {
    setFiltroResumen((prev) => (prev === filtro ? 'todos' : filtro));
  };

  const filtrados = useMemo(() => {
    if (!resultado) return [];
    let lista = resultado.data;
    if (filtroResumen !== 'todos') {
      lista = lista.filter((p) => p.categoria === filtroResumen);
    }
    const q = busqueda.trim().toLowerCase();
    if (!q) return lista;
    return lista.filter((p) => {
      const apellidoNombre = `${p.apellidos} ${p.nombres}`.toLowerCase();
      const nombreApellido = `${p.nombres} ${p.apellidos}`.toLowerCase();
      return (
        apellidoNombre.includes(q) ||
        nombreApellido.includes(q) ||
        p.dni.includes(q) ||
        (p.cargo?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [resultado, busqueda, filtroResumen]);

  return (
    <div className="max-w-5xl mx-auto pb-10">
      <Link
        href={enEspacio("/personal")}
        className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-[#185FA5] mb-4"
      >
        <IconArrowLeft size={14} /> Personal
      </Link>

      <div className="mb-6">
        <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
          Disponibilidad por periodo
        </h1>
        <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
          Anticipa vacaciones, descansos y asignaciones que coinciden con evaluaciones o subida a
          proyecto.
        </p>
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] p-4 mb-5">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="text-[10px] uppercase text-gray-400 font-medium">Desde</label>
            <input
              type="date"
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm dark:bg-[#0e1c2f] dark:border-white/10"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase text-gray-400 font-medium">Hasta</label>
            <input
              type="date"
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm dark:bg-[#0e1c2f] dark:border-white/10"
            />
          </div>
          <div>
            <label className="text-[10px] uppercase text-gray-400 font-medium">Sede</label>
            <select
              value={sedeId}
              onChange={(e) => setSedeId(e.target.value)}
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm dark:bg-[#0e1c2f] dark:border-white/10"
            >
              <option value="">Todas las sedes</option>
              {sedes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col justify-end">
            <button
              type="button"
              onClick={() => void consultar()}
              disabled={loading}
              className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-sm font-medium disabled:opacity-60"
            >
              {loading ? (
                <IconLoader2 size={16} className="animate-spin" />
              ) : (
                <IconCalendar size={16} />
              )}
              Consultar
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {resultado && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2">
            <ResumenCard
              label="Total"
              value={resultado.resumen.total}
              active={filtroResumen === 'todos'}
              onClick={() => toggleFiltroResumen('todos')}
            />
            <ResumenCard
              label="Disponibles"
              value={resultado.resumen.disponibles}
              tone="green"
              active={filtroResumen === 'disponible'}
              onClick={() => toggleFiltroResumen('disponible')}
            />
            <ResumenCard
              label="Advertencias"
              value={resultado.resumen.conAdvertencia}
              tone="amber"
              active={filtroResumen === 'advertencia'}
              onClick={() => toggleFiltroResumen('advertencia')}
            />
            <ResumenCard
              label="No disponibles"
              value={resultado.resumen.noDisponibles}
              tone="red"
              active={filtroResumen === 'no_disponible'}
              onClick={() => toggleFiltroResumen('no_disponible')}
            />
          </div>
          <p className="text-xs text-gray-500 mb-3">
            Periodo: {fmt(resultado.periodo.desde)} – {fmt(resultado.periodo.hasta)}
            {filtroResumen !== 'todos' && (
              <span className="ml-2 text-[#185FA5] dark:text-[#5ba3d9] font-medium">
                · Filtrando: {CATEGORIA_CFG[filtroResumen].label}
                <button
                  type="button"
                  onClick={() => setFiltroResumen('todos')}
                  className="ml-1 underline hover:no-underline"
                >
                  (quitar)
                </button>
              </span>
            )}
          </p>

          <div className="relative mb-3 max-w-sm">
            <IconSearch
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              placeholder="Buscar por nombre, DNI o cargo…"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="w-full pl-8 pr-3 py-2 rounded-lg border text-sm dark:bg-[#0e1c2f] dark:border-white/10"
            />
          </div>

          {loading ? (
            <p className="text-sm text-gray-500 py-12 text-center flex items-center justify-center gap-2">
              <IconLoader2 className="animate-spin" size={18} /> Consultando…
            </p>
          ) : filtrados.length === 0 ? (
            <p className="text-sm text-gray-500 py-12 text-center border border-dashed rounded-xl">
              {filtroResumen !== 'todos'
                ? `No hay trabajadores en «${CATEGORIA_CFG[filtroResumen].label}» con los criterios actuales.`
                : 'No hay trabajadores que coincidan con el filtro.'}
            </p>
          ) : (
            <div className="space-y-2">
              {filtrados.map((p) => (
                <FilaPersonal key={p.personalId} item={p} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ResumenCard({
  label,
  value,
  tone,
  active,
  onClick,
}: {
  label: string;
  value: number;
  tone?: 'green' | 'amber' | 'red';
  active?: boolean;
  onClick: () => void;
}) {
  const base =
    tone === 'green'
      ? 'border-green-200 dark:border-green-800/40'
      : tone === 'amber'
        ? 'border-amber-200 dark:border-amber-800/40'
        : tone === 'red'
          ? 'border-red-200 dark:border-red-800/40'
          : 'border-gray-200 dark:border-white/10';

  const activeRing =
    tone === 'green'
      ? 'ring-2 ring-green-500/50 border-green-500 dark:border-green-500'
      : tone === 'amber'
        ? 'ring-2 ring-amber-500/50 border-amber-500 dark:border-amber-500'
        : tone === 'red'
          ? 'ring-2 ring-red-500/50 border-red-500 dark:border-red-500'
          : 'ring-2 ring-[#185FA5]/50 border-[#185FA5] dark:border-[#5ba3d9]';

  return (
    <button
      type="button"
      onClick={onClick}
      title={`Filtrar por ${label.toLowerCase()}`}
      className={`
        w-full text-left rounded-lg border bg-white dark:bg-[#0e1c2f] px-3 py-2
        transition-all cursor-pointer hover:shadow-sm hover:scale-[1.02]
        ${active ? activeRing : base}
      `}
    >
      <p className="text-[10px] text-gray-400 uppercase">{label}</p>
      <p className="text-lg font-bold text-[#0B2341] dark:text-white">{value}</p>
    </button>
  );
}

function filaNovedadesDesdeItem(item: PersonalDisponibilidadPeriodoItem): string[] {
  const ausencias: AusenciaItem[] = item.ausenciasEnPeriodo.map((a, i) => ({
    id: `periodo-${item.personalId}-${i}`,
    tipo: a.tipo,
    fechaInicio: a.fechaInicio,
    fechaFin: a.fechaFin,
    estado: a.estado,
    motivo: null,
  }));
  const asignaciones = item.proyectosSolapados.map((p) => ({
    proyectoId: p.proyectoId,
    proyectoNombre: p.nombre,
    fechaInicio: p.fechaInicio,
    fechaFin: p.fechaFin,
  }));
  const lineas = lineasNovedadesPersonal(ausencias, asignaciones);
  if (item.descansoProyectado) {
    const { fechaInicio, fechaFin } = item.descansoProyectado;
    lineas.push(`Descanso proyectado (${fechaInicio.split('T')[0]} – ${fechaFin.split('T')[0]})`);
  }
  return lineas;
}

function FilaPersonal({ item }: { item: PersonalDisponibilidadPeriodoItem }) {
  const cfg = CATEGORIA_CFG[item.categoria];
  const Icon = cfg.icon;
  const novedades = filaNovedadesDesdeItem(item);

  return (
    <div className="rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link
            href={enEspacio(`/personal/${item.personalId}`)}
            className="font-semibold text-sm text-[#185FA5] dark:text-[#5ba3d9] hover:underline"
          >
            {item.apellidos}, {item.nombres}
          </Link>
          <p className="text-xs text-gray-500 mt-0.5">
            DNI {item.dni}
            {item.cargo ? ` · ${item.cargo}` : ''}
            {item.sedeNombre ? ` · ${item.sedeNombre}` : ''}
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full ${cfg.pill}`}
        >
          <Icon size={14} />
          {cfg.label}
        </span>
      </div>
      {novedades.length > 0 && (
        <ul className="mt-2 space-y-1">
          {novedades.map((linea, i) => (
            <li
              key={`${i}-${linea}`}
              className="text-xs text-gray-600 dark:text-gray-400 flex gap-1.5"
            >
              <span className="text-gray-300 shrink-0">•</span>
              <span>{linea}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
