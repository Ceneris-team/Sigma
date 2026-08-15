'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { getApiUrl } from '@/lib/api-url';

export interface FotoFicha {
  id: string;
  fotoUrl: string;
  fotoNombre: string | null;
  createdAt: string;
}

export function urlFotoFicha(fotoUrl: string): string {
  return `${getApiUrl()}${fotoUrl}`;
}

/**
 * Fotos ya guardadas de una ficha, para mostrarlas de vuelta EN el campo del
 * que salieron (Fotografía 1, Precalibración, cada bloque de "ambiente"...) en
 * vez de en una galería aparte sin distinguir cuál es cuál.
 */
export function useFotosGuardadas(fichaId: string | undefined) {
  const [fotos, setFotos] = useState<FotoFicha[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!fichaId) {
      setFotos([]);
      return;
    }
    setCargando(true);
    try {
      setFotos(await apiFetch<FotoFicha[]>(`/monitoreo/fichas/${fichaId}/fotos`));
      setError(null);
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudieron cargar las fotos guardadas.'));
    } finally {
      setCargando(false);
    }
  }, [fichaId]);

  // La carga va tras un `async` (mismo patrón que el resto de pantallas) para
  // no llamar a setState en el cuerpo del efecto: `react-hooks/set-state-in-effect`.
  useEffect(() => {
    void (async () => {
      await cargar();
    })();
  }, [cargar]);

  /** Primera foto que coincide con ese `fotoNombre` exacto (campos fijos:
   *  "Fotografía 1", "Foto de precalibración", etc.). */
  const porNombre = useCallback(
    (nombre: string): FotoFicha | undefined => fotos.find((f) => f.fotoNombre === nombre),
    [fotos],
  );

  const eliminar = useCallback(
    async (fotoId: string) => {
      if (!fichaId) return;
      setEliminandoId(fotoId);
      setError(null);
      try {
        await apiFetch(`/monitoreo/fichas/${fichaId}/fotos/${fotoId}`, { method: 'DELETE' });
        setFotos((prev) => prev.filter((f) => f.id !== fotoId));
      } catch (e) {
        setError(getErrorMessage(e, 'No se pudo eliminar la foto.'));
      } finally {
        setEliminandoId(null);
      }
    },
    [fichaId],
  );

  return { fotos, cargando, error, porNombre, eliminar, eliminandoId, recargar: cargar };
}
