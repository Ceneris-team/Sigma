'use client';

import { useEffect } from 'react';
import { instalarInterceptorPrograma, sincronizarCookiePrograma } from '@/lib/programa-activo';

/**
 * Instala el interceptor que añade `X-Programa` a las peticiones al API y
 * alinea la cookie del espacio activo que lee el proxy.
 * Se monta una vez en el layout raíz; no renderiza nada.
 */
export function ProgramaActivoBoot() {
  useEffect(() => {
    instalarInterceptorPrograma();
    sincronizarCookiePrograma();
  }, []);
  return null;
}
