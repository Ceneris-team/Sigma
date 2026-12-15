// frontend/modules/equipos/hooks.ts
'use client';

import { useSyncExternalStore, useCallback, useState, useEffect } from 'react';
import type { Equipo, ResumenCalibracion, AlertaCalibracion, TipoAlertaCalibracion } from './types';
import { equiposService } from './equipos.service';

/**
 * Recalcula el tipo de alerta (por_vencer/vencida) comparando `fechaVencimiento` con la fecha
 * actual, en vez de confiar en el campo `tipoAlerta` persistido en el momento en que se generó
 * la alerta — ese valor queda desactualizado si pasan días sin que corra el cron de calibración.
 */
export function tipoAlertaEfectivo(alerta: AlertaCalibracion): TipoAlertaCalibracion {
  if (!alerta.fechaVencimiento) return alerta.tipoAlerta;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const venc = new Date(alerta.fechaVencimiento + 'T00:00:00');
  return venc.getTime() < hoy.getTime() ? 'vencida' : 'por_vencer';
}


// ── Store global de equipos (mismo patrón que proyectoStore) ──────────────────
type EquiposState = {
  equipos: Equipo[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  loading: boolean;
  error: string | null;
};

const equiposStore = (() => {
  let state: EquiposState = { equipos: [], total: 0, page: 1, limit: 20, totalPages: 0, loading: false, error: null };
  let ultimaPeticion = 0;
  let ultimosParams: Parameters<typeof equiposService.listar>[0];
  const listeners = new Set<() => void>();

  const getSnapshot = () => state;
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  };
  const setState = (next: Partial<EquiposState>) => {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  };

  const refresh = async (params?: Parameters<typeof equiposService.listar>[0]) => {
    const peticion = ++ultimaPeticion;
    if (params !== undefined) ultimosParams = params;
    setState({ loading: true, error: null });
    try {
      const resultado = await equiposService.listar(ultimosParams);
      if (peticion !== ultimaPeticion) return;
      if (resultado.totalPages > 0 && resultado.page > resultado.totalPages) {
        await refresh({ ...ultimosParams, page: resultado.totalPages });
        return;
      }
      setState({ equipos: Array.isArray(resultado.data) ? resultado.data : [], total: resultado.total,
        page: resultado.page, limit: resultado.limit, totalPages: resultado.totalPages, loading: false });
    } catch (e) {
      if (peticion !== ultimaPeticion) return;
      setState({ loading: false, error: 'Error al cargar equipos' });
      console.error(e);
    }
  };

  return { getSnapshot, subscribe, refresh };
})();

export function useEquipos() {
  const { equipos, total, page, limit, totalPages, loading, error } = useSyncExternalStore(
    equiposStore.subscribe,
    equiposStore.getSnapshot,
    equiposStore.getSnapshot,
  );

  const refresh = useCallback(
    (params?: Parameters<typeof equiposService.listar>[0]) => equiposStore.refresh(params),
    [],
  );

  return { equipos, total, page, limit, totalPages, loading, error, refresh };
}

// ── Hook para cargar un certificado ──────────────────────────────────────────
export function useCargarCertificado() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(
    async (
      equipoId: string,
      data: {
        archivo: File;
        numeroCertificado: string;
        laboratorio: string;
        fechaEmision: string;
        fechaVencimiento: string;
      },
    ) => {
      setLoading(true);
      setError(null);
      try {
        const result = await equiposService.cargarCertificado(equipoId, data);
        // Refrescar el store para que la lista refleje el nuevo estado
        await equiposStore.refresh();
        return result;
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Error inesperado');
        return null;
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  return { cargar, loading, error, setError };
}

export function useResumenCalibracion() {
  const [resumen, setResumen] = useState<ResumenCalibracion | null>(null);
  const [loading, setLoading] = useState(true);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const data = await equiposService.getResumen();
      setResumen(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void cargar(); }, [cargar]);

  return { resumen, loading, recargar: cargar };
}

export function useAlertasCalibracion() {
  const [alertas, setAlertas]   = useState<AlertaCalibracion[]>([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'}/equipos/alertas/calibracion`,
        { credentials: 'include' },
      );
      if (!res.ok) throw new Error('Error al obtener alertas de calibración.');
      const data = await res.json();
      setAlertas(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error desconocido.');
    } finally {
      setLoading(false);
    }
  }, []);

  const marcarLeida = useCallback(async (alertaId: string) => {
    try {
      await fetch(
        `${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'}/equipos/alertas/calibracion/${alertaId}/leer`,
        { method: 'PATCH', credentials: 'include' },
      );
      // Actualizar estado local sin refetch completo
      setAlertas(prev =>
        prev.map(a => a.id === alertaId ? { ...a, leida: true, leidaEn: new Date().toISOString() } : a),
      );
    } catch {
      // silencioso — el estado visual ya cambió, el backend reintentará en el próximo cron
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void cargar(); }, [cargar]);

  // Derivados — calculados en el hook para no repetirlos en cada componente.
  // Se recalcula el tipo de alerta desde fechaVencimiento (no se confía en el campo
  // persistido `tipoAlerta`, que puede quedar desactualizado si el cron diario no corrió).
  const noLeidas  = alertas.filter(a => !a.leida);
  const porVencer = alertas.filter(a => tipoAlertaEfectivo(a) === 'por_vencer' && !a.leida);
  const vencidas  = alertas.filter(a => tipoAlertaEfectivo(a) === 'vencida'    && !a.leida);

  return { alertas, noLeidas, porVencer, vencidas, loading, error, cargar, marcarLeida };
}
