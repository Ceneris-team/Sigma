'use client';

import { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { aplicarSnapshotVersionPlantilla } from '@/modules/monitoreo/snapshot-version-plantilla';

/**
 * Ficha tal como la devuelve `GET /monitoreo/fichas/:id` (fila cruda de
 * `fichas_monitoreo`). Solo se tipan las columnas que los formularios de campo
 * necesitan para rehidratarse; el resto llega igual pero no se consume aquí.
 */
export interface FichaGuardada {
  id: string;
  versionEdicion?: number;
  proyectoId: string;
  agenteId: string;
  equipoId: string | null;
  personalId: string | null;
  fechaCampo: string;
  horaInicio: string | null;
  horaFin: string | null;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  puestoEvaluado: string | null;
  areaEvaluado: string | null;
  puntoMonitoreo: string | null;
  codigoCadena: string | null;
  notasCampo: string | null;
  valorMin: string | null;
  valorMax: string | null;
  valorPico: string | null;
  valorTwa: string | null;
  datosAgente: Record<string, unknown> | null;
  /** Snapshots congelados (Cerro Verde, ver `fichas_monitoreo.datos_agente_campo`/
   *  `datos_agente_oficina`), usados por `?version=campo|oficina` más abajo. */
  datosAgenteCampo?: Record<string, unknown> | null;
  datosAgenteOficina?: Record<string, unknown> | null;
  [key: string]: unknown;
}

/** Normaliza "07:00:00" → "07:00" para los `<input type="time">`. */
export function hhmm(hora: string | null | undefined): string {
  if (!hora) return '';
  return String(hora).slice(0, 5);
}

/**
 * Al abrir un formulario de campo con `?ficha_id=…` (edición de un borrador
 * desde la lista de Borradores), carga la ficha existente y llama a `onCargar`
 * para que el formulario rehidrate su estado. Sin esto, cada "Guardar borrador"
 * creaba una ficha nueva en vez de actualizar la existente (duplicados).
 *
 * `onCargar` solo debe referenciar setters de `useState` (que ya son estables).
 * No hace falta envolverlo en `useCallback`: el hook lo guarda en un ref y el
 * efecto depende únicamente de `ficha_id`. Antes, al depender de `onCargar`
 * (recreado en cada render), un re-render disparaba el cleanup y marcaba
 * `cancelled = true` ANTES de que respondiera la petición, por lo que `onCargar`
 * nunca se ejecutaba y el formulario quedaba sin rehidratar.
 */
export function useCargarBorrador(onCargar: (ficha: FichaGuardada) => void): void {
  const searchParams = useSearchParams();
  const fichaIdParam = searchParams.get('ficha_id');
  // `?version=campo|oficina` (ver RevisionPanel → "Visualizar" → Versiones):
  // el formulario debe rehidratarse con el snapshot congelado de esa etapa,
  // no con `datosAgente` (la versión actual/en vivo). No hace falta swap para
  // `gabinete`: esa versión SÍ es `datosAgente` tal cual.
  const version = searchParams.get('version');
  const cargadoRef = useRef(false);
  const onCargarRef = useRef(onCargar);
  // Mantiene el callback más reciente sin que el efecto de carga dependa de él.
  useEffect(() => {
    onCargarRef.current = onCargar;
  });

  useEffect(() => {
    if (!fichaIdParam || cargadoRef.current) return;
    cargadoRef.current = true;
    // Sin flag `cancelled`/cleanup: bajo React StrictMode el efecto se monta,
    // limpia y remonta; un cleanup que cancele abortaría la única petición
    // (el guard `cargadoRef` evita el re-fetch) y el formulario nunca se
    // rehidrataría. `onCargar` solo invoca setters idempotentes, así que es
    // seguro ejecutarlo cuando la respuesta llegue.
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
        // Permite reintentar en un re-render si la primera carga falló.
        cargadoRef.current = false;
      });
  }, [fichaIdParam]);
}
