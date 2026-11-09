'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { cachearPantallaActual, registrarServiceWorker } from '@/lib/offline/service-worker';

/** HU-27: registra el Service Worker (solo producción) y guarda la pantalla de
 *  campo actual para poder reabrirla sin conexión. Va en el layout raíz para
 *  cubrir también el login (que tiene modo offline propio). */
export function RegistroServiceWorker() {
  const pathname = usePathname();

  useEffect(() => {
    void registrarServiceWorker();
  }, []);

  useEffect(() => {
    cachearPantallaActual();
  }, [pathname]);

  return null;
}
