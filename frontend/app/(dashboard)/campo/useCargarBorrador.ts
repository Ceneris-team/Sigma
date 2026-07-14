'use client';

import { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';

/**
 * Ficha tal como la devuelve `GET /monitoreo/fichas/:id` (fila cruda de
 * `fichas_monitoreo`). Solo se tipan las columnas que los formularios de campo
 * necesitan para rehidratarse; el resto llega igual pero no se consume aquí.
 */
export interface FichaGuardada {
  id: string;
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
 * `onCargar` DEBE ser estable (envolver en `useCallback`); solo referenciar
 * setters de `useState` (que ya son estables).
 */
export function useCargarBorrador(onCargar: (ficha: FichaGuardada) => void): void {
  const searchParams = useSearchParams();
  const fichaIdParam = searchParams.get('ficha_id');
  const cargadoRef = useRef(false);

  useEffect(() => {
    if (!fichaIdParam || cargadoRef.current) return;
    cargadoRef.current = true;
    let cancelled = false;
    apiFetch<FichaGuardada>(`/monitoreo/fichas/${fichaIdParam}`)
      .then((ficha) => {
        if (!cancelled) onCargar(ficha);
      })
      .catch(() => {
        // Permite reintentar en un re-render si la primera carga falló.
        cargadoRef.current = false;
      });
    return () => {
      cancelled = true;
    };
  }, [fichaIdParam, onCargar]);
}
