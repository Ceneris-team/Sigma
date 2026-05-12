// frontend/modules/equipos/hooks.ts
'use client';

import { useSyncExternalStore, useCallback, useState } from 'react';
import { equiposService } from './equipos.service';
import type { Equipo } from './types';

// ── Store global de equipos (mismo patrón que proyectoStore) ──────────────────
type EquiposState = {
  equipos: Equipo[];
  loading: boolean;
  error: string | null;
};

const equiposStore = (() => {
  let state: EquiposState = { equipos: [], loading: false, error: null };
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

  const refresh = async (params?: {
    estadoCalibracion?: string;
    estadoOperatividad?: string;
    busqueda?: string;
  }) => {
    setState({ loading: true, error: null });
    try {
      const data = await equiposService.listar(params);
      setState({ equipos: Array.isArray(data) ? data : [], loading: false });
    } catch (e) {
      setState({ loading: false, error: 'Error al cargar equipos' });
      console.error(e);
    }
  };

  return { getSnapshot, subscribe, refresh };
})();

export function useEquipos() {
  const { equipos, loading, error } = useSyncExternalStore(
    equiposStore.subscribe,
    equiposStore.getSnapshot,
    equiposStore.getSnapshot,
  );

  const refresh = useCallback(
    (params?: { estadoCalibracion?: string; estadoOperatividad?: string; busqueda?: string }) =>
      equiposStore.refresh(params),
    [],
  );

  return { equipos, loading, error, refresh };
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