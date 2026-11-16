'use client';

import { useEffect } from 'react';
import {
  CLAVE_EXPIRACION_ACCESO,
  margenRefrescoMs,
  leerExpiracionAcceso,
  refrescarSesion,
} from '@/lib/sesion-refresco';

const REINTENTO_SIN_RED_MS = 30_000;
/** Reparte los refrescos de varias pestañas para que no coincidan. */
const DISPERSION_MS = 15_000;

/**
 * Renueva el JWT de acceso antes de que caduque mientras la app está abierta
 * (HU-19, SIG-227).
 *
 * `apiFetch` ya renueva al recibir un 401, pero muchas pantallas aún usan
 * `fetch` directo; sin esto, a los 15 minutos esas peticiones fallarían. Si el
 * refresco es rechazado (sesión cerrada en otro dispositivo, vencida), no hace
 * nada: la siguiente petición con `apiFetch` lleva al login.
 */
export function useRefrescoSesion(): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let activo = true;

    const ejecutar = async () => {
      if (!activo) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        timer = setTimeout(ejecutar, REINTENTO_SIN_RED_MS);
        return;
      }
      const r = await refrescarSesion({ soloSiVence: true });
      if (!activo) return;
      if (r === 'ok') programar();
      else if (r === 'sin-red') timer = setTimeout(ejecutar, REINTENTO_SIN_RED_MS);
    };

    const programar = () => {
      clearTimeout(timer);
      const expira = leerExpiracionAcceso();
      if (!expira) return;
      const espera = expira - Date.now() - margenRefrescoMs() + Math.random() * Math.min(DISPERSION_MS, margenRefrescoMs() / 3);
      timer = setTimeout(ejecutar, Math.max(0, espera));
    };

    // Al volver a la pestaña (los temporizadores en segundo plano se retrasan)
    // o al recuperar la red, si el acceso está por vencer se renueva ya.
    const alVolver = () => {
      if (document.visibilityState !== 'visible') return;
      const expira = leerExpiracionAcceso();
      if (expira && expira - Date.now() < margenRefrescoMs()) void ejecutar();
      else programar();
    };
    // Otra pestaña renovó: su vencimiento nuevo vale también para esta.
    const alCambiarStorage = (e: StorageEvent) => {
      if (e.key === CLAVE_EXPIRACION_ACCESO) programar();
    };

    programar();
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('online', alVolver);
    window.addEventListener('storage', alCambiarStorage);
    return () => {
      activo = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('online', alVolver);
      window.removeEventListener('storage', alCambiarStorage);
    };
  }, []);
}
