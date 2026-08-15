'use client';

import { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import type { FichaGuardada } from '@/app/(dashboard)/campo/useCargarBorrador';
import { esIdLocal, obtenerPendienteCv } from './cv-offline';

export type { FichaGuardada };
export { hhmm } from '@/app/(dashboard)/campo/useCargarBorrador';

/**
 * Igual que `useCargarBorrador` (San Martín) pero además sabe rehidratar los
 * borradores que quedaron en la cola local por falta de conexión, cuyo
 * `ficha_id` es un id `local-…` que el backend no conoce.
 *
 * Es un hook aparte y no un parche sobre el de campo a propósito: San Martín
 * comparte ese archivo y no debe cambiarle el comportamiento.
 */
export function useCargarBorradorCv(onCargar: (ficha: FichaGuardada) => void): void {
  const searchParams = useSearchParams();
  const fichaIdParam = searchParams.get('ficha_id');
  const cargadoRef = useRef(false);
  const onCargarRef = useRef(onCargar);
  useEffect(() => {
    onCargarRef.current = onCargar;
  });

  useEffect(() => {
    if (!fichaIdParam || cargadoRef.current) return;
    cargadoRef.current = true;

    // Borrador que nunca llegó al servidor: está entero en localStorage.
    if (esIdLocal(fichaIdParam)) {
      const pendiente = obtenerPendienteCv(fichaIdParam);
      if (!pendiente) {
        cargadoRef.current = false;
        return;
      }
      const dto = pendiente.dto as Record<string, unknown>;
      onCargarRef.current({
        ...dto,
        id: pendiente.idLocal,
        estado: 'borrador',
      } as unknown as FichaGuardada);
      return;
    }

    apiFetch<FichaGuardada>(`/monitoreo/fichas/${fichaIdParam}`)
      .then((ficha) => onCargarRef.current(ficha))
      .catch(() => {
        cargadoRef.current = false;
      });
  }, [fichaIdParam]);
}
