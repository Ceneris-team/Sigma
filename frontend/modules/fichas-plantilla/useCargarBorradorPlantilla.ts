'use client';

import { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import type { FichaGuardada } from '@/app/(espacios)/espacios/[codigo]/(app)/campo/useCargarBorrador';
import { aplicarSnapshotVersionPlantilla } from '@/modules/monitoreo/snapshot-version-plantilla';
import { esIdLocal, obtenerPendientePlantilla } from './plantilla-offline';

export type { FichaGuardada };
export { hhmm } from '@/app/(espacios)/espacios/[codigo]/(app)/campo/useCargarBorrador';

/**
 * Igual que `useCargarBorrador` (San Martín) pero además sabe rehidratar los
 * borradores que quedaron en la cola local por falta de conexión, cuyo
 * `ficha_id` es un id `local-…` que el backend no conoce.
 *
 * Es un hook aparte y no un parche sobre el de campo a propósito: San Martín
 * comparte ese archivo y no debe cambiarle el comportamiento.
 */
export function useCargarBorradorPlantilla(onCargar: (ficha: FichaGuardada) => void): void {
  const searchParams = useSearchParams();
  const fichaIdParam = searchParams.get('ficha_id');
  // `?version=campo|oficina` (Visualizar → Versiones): el formulario debe
  // rehidratarse con el snapshot congelado de esa etapa
  // (`fichas_monitoreo.datos_agente_campo` / `…_oficina`), no con
  // `datosAgente`, que es la versión viva. Sin este intercambio las tres
  // versiones se veían idénticas: la de campo mostraba los datos que oficina
  // (o gabinete) agregó después — p. ej. "Supervisor responsable" y
  // "Responsable de la revisión" salían llenos en la versión de campo aunque
  // el monitorista de campo nunca los hubiera tocado.
  //
  // Para `gabinete` no hace falta swap: esa versión SÍ es `datosAgente` tal
  // cual. Es la misma regla que ya aplicaba `useCargarBorrador` (San Martín),
  // que solo usan 2 de las 14 pantallas CV — las otras 12 pasaban por aquí y
  // se quedaban sin ella.
  const version = searchParams.get('version');
  const cargadoRef = useRef(false);
  const onCargarRef = useRef(onCargar);
  useEffect(() => {
    onCargarRef.current = onCargar;
  });

  useEffect(() => {
    if (!fichaIdParam || cargadoRef.current) return;
    cargadoRef.current = true;

    // Borrador que nunca llegó al servidor: está entero en el dispositivo
    // (cifrado en IndexedDB, HU-27).
    if (esIdLocal(fichaIdParam)) {
      void obtenerPendientePlantilla(fichaIdParam)
        .catch(() => null)
        .then((pendiente) => {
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
        });
      return;
    }

    apiFetch<FichaGuardada>(`/monitoreo/fichas/${fichaIdParam}`)
      .then((ficha) => {
        const snapshot =
          version === 'campo'
            ? ficha.datosAgenteCampo
            : version === 'oficina'
              ? ficha.datosAgenteOficina
              : null;
        onCargarRef.current(snapshot ? aplicarSnapshotVersionPlantilla(ficha, snapshot) : ficha);
      })
      .catch(() => {
        cargadoRef.current = false;
      });
    // `version` sale de la URL igual que `ficha_id` y no cambia sin que la
    // pantalla se vuelva a montar; se omite de las dependencias a propósito,
    // igual que en el hook de San Martín.
  }, [fichaIdParam]);
}
