'use client';

import { useParams } from 'next/navigation';
import { useProgramaDeUrl } from '@/modules/espacios/useProgramaDeUrl';

/**
 * Raíz de /espacios/[codigo] (Fase 3, tarea 3): la app del espacio, en
 * (app)/, y su panel de configuración, en admin/. Lo único que hace es
 * alinear la sesión con el código de la URL antes de pintar nada (ver
 * useProgramaDeUrl); la marca, el menú y el tema los ponen los layouts de debajo.
 */
export default function EspacioCodigoLayout({ children }: { children: React.ReactNode }) {
  const { codigo } = useParams<{ codigo: string }>();
  const listo = useProgramaDeUrl(decodeURIComponent(codigo));
  if (!listo) return <div className="min-h-screen w-full" />;
  return <>{children}</>;
}
