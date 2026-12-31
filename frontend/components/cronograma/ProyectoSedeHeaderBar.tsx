'use client';

import { useEffect, useState } from 'react';
import { SedeCatalogoHeaderSelect } from './SedeCatalogoHeaderSelect';
import { fetchSedesCatalogo, type SedeMineraAdmin } from '@/modules/sedes/sedes.api';
import { getApiUrl } from '@/lib/api-url';

const API = getApiUrl();

interface ProyectoSedeApi {
  estado: string;
  sedeMineraId?: string;
  sede?: {
    id: string;
    nombre: string;
    headcount?: number;
    diasTraslado?: number;
    diasInduccion?: number;
  };
}

interface ProyectoSedeHeaderBarProps {
  proyectoId: string;
  label?: string;
  /** En fichas de campo la sede es la del proyecto y no se puede cambiar. */
  soloLectura?: boolean;
  onActualizado?: (sede: ProyectoSedeApi['sede']) => void;
}

function aplicarProyectoSede(data: ProyectoSedeApi) {
  const id = data.sede?.id ?? data.sedeMineraId ?? '';
  return { sedeId: id, estado: data.estado ?? '', sede: data.sede };
}

const SEDE_CACHE_KEY = 'campo_cache_v1_sede_proyecto';

type SedeCacheEntry = { sedeId: string; sedeNombre: string; estado: string };

function readSedeCache(): Record<string, SedeCacheEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(SEDE_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, SedeCacheEntry>) : {};
  } catch {
    return {};
  }
}

function writeSedeCache(proyectoId: string, entry: SedeCacheEntry): void {
  if (typeof window === 'undefined') return;
  try {
    const map = readSedeCache();
    map[proyectoId] = entry;
    localStorage.setItem(SEDE_CACHE_KEY, JSON.stringify(map));
  } catch {
    /* quota / modo privado */
  }
}

export function ProyectoSedeHeaderBar({
  proyectoId,
  label = 'Sede San Martín',
  soloLectura = false,
  onActualizado,
}: ProyectoSedeHeaderBarProps) {
  const [sedesCatalogo, setSedesCatalogo] = useState<SedeMineraAdmin[]>([]);
  const [sedeId, setSedeId] = useState('');
  const [sedeNombre, setSedeNombre] = useState('');
  const [proyectoEstado, setProyectoEstado] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');

  useEffect(() => {
    if (soloLectura) return;
    void fetchSedesCatalogo().then(setSedesCatalogo).catch(() => setSedesCatalogo([]));
  }, [soloLectura]);

  useEffect(() => {
    if (!proyectoId) return;

    let cancelled = false;

    void (async () => {
      try {
        const res = await fetch(`${API}/proyectos/${proyectoId}`, { credentials: 'include' });
        if (!res.ok) throw new Error('No se pudo cargar la sede del proyecto.');
        const data = (await res.json()) as ProyectoSedeApi;
        if (cancelled) return;
        const next = aplicarProyectoSede(data);
        setSedeId(next.sedeId);
        setSedeNombre(next.sede?.nombre ?? '');
        setProyectoEstado(next.estado);
        setError('');
        writeSedeCache(proyectoId, {
          sedeId: next.sedeId,
          sedeNombre: next.sede?.nombre ?? '',
          estado: next.estado,
        });
        onActualizado?.(next.sede);
      } catch (e) {
        if (cancelled) return;
        const cached = readSedeCache()[proyectoId];
        if (cached) {
          setSedeId(cached.sedeId);
          setSedeNombre(cached.sedeNombre);
          setProyectoEstado(cached.estado);
          setError('');
          return;
        }
        setError(e instanceof Error ? e.message : 'Error al cargar sede.');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [proyectoId, onActualizado]);

  const sedeEditable = proyectoEstado && !['completado', 'cerrado'].includes(proyectoEstado);

  const handleCambioSede = async (nuevaSedeId: string) => {
    if (!nuevaSedeId || nuevaSedeId === sedeId) return;
    setGuardando(true);
    setError('');
    setExito('');
    try {
      const res = await fetch(`${API}/proyectos/${proyectoId}/sede`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sedeMineraId: nuevaSedeId }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { message?: string | string[] };
        setError(
          Array.isArray(err.message) ? err.message.join(' · ') : err.message ?? 'Error al cambiar sede.',
        );
        return;
      }
      const data = (await res.json()) as ProyectoSedeApi;
      const next = aplicarProyectoSede(data);
      setSedeId(next.sedeId);
      onActualizado?.(next.sede);
      setExito('Sede actualizada. Se aplicaron headcount, traslado e inducción (macro Excel).');
      window.setTimeout(() => setExito(''), 4000);
    } catch {
      setError('No se pudo conectar con el servidor.');
    } finally {
      setGuardando(false);
    }
  };

  if (soloLectura) {
    return (
      <div className="space-y-1">
        <label className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-500 block">
          {label}
        </label>
        <p className="px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-project-input/60 text-gray-700 dark:text-gray-300">
          {sedeNombre || '—'}
        </p>
        <p className="text-[10px] text-gray-400 dark:text-project-muted">
          Sede asignada al proyecto (no editable en ficha de campo).
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <SedeCatalogoHeaderSelect
        sedeId={sedeId}
        sedes={sedesCatalogo}
        onChange={(id) => void handleCambioSede(id)}
        disabled={!sedeEditable}
        loading={guardando}
        label={label}
      />
      {exito && (
        <p className="text-[10px] text-green-600 dark:text-green-400">{exito}</p>
      )}
      {error && (
        <p className="text-[10px] text-red-600 dark:text-red-400">{error}</p>
      )}
      {!sedeEditable && proyectoEstado && (
        <p className="text-[10px] text-gray-400 dark:text-project-muted">
          Proyecto {proyectoEstado}: la sede no se puede modificar.
        </p>
      )}
    </div>
  );
}
