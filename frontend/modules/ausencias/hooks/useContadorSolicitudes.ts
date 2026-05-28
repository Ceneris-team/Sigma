'use client';

import { useState, useEffect, useCallback } from 'react';
import { ausenciasService } from '@/modules/ausencias/ausencias.service';
import { useAuth } from '@/modules/auth/hooks/useAuth';

export function useContadorSolicitudes() {
  const { usuario } = useAuth();
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const fetchCount = useCallback(async () => {
    const rol = usuario?.rol?.nombre;
    if (rol !== 'lider_proyecto' && rol !== 'administrador') return;
    setLoading(true);
    try {
      const c = await ausenciasService.contarPendientes();
      setCount(c);
    } catch {
      setCount(0);
    } finally {
      setLoading(false);
    }
  }, [usuario?.rol?.nombre]);

  useEffect(() => {
    queueMicrotask(() => {
      void fetchCount();
    });
    const interval = setInterval(() => {
      void fetchCount();
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchCount]);

  return { count, loading, refetch: fetchCount };
}
