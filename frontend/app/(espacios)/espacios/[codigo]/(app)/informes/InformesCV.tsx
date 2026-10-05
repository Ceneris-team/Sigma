'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useRutaEspacio } from '@/modules/espacios/useRutaEspacio';

/**
 * Informes dejó de ser un módulo propio en CV: se reunió dentro de "Cadenas"
 * como la pestaña a la derecha de "Revisión" (ver `FichasCampoTabs`). Esta
 * pantalla queda solo como redirección para no romper enlaces ya compartidos.
 */
export default function InformesCerroVerdePage() {
  const router = useRouter();
  const ruta = useRutaEspacio();
  useEffect(() => {
    router.replace(ruta('/cadenas?tab=informes'));
  }, [router, ruta]);
  return null;
}
