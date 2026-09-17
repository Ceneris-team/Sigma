'use client';

import { useEffect } from 'react';
import { instalarInterceptorPrograma } from '@/lib/programa-activo';

/**
 * Instala el interceptor que añade `X-Programa` a las peticiones al API.
 * Se monta una vez en el layout raíz; no renderiza nada.
 */
export function ProgramaActivoBoot() {
  useEffect(() => {
    instalarInterceptorPrograma();
  }, []);
  return null;
}
