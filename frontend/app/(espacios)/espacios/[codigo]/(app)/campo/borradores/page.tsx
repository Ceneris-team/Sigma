import { redirect } from 'next/navigation';
import { rutaEspacio } from '@/lib/rutas-espacio';

/** Ruta histórica: Borradores ahora es una vista del módulo Seguimiento. */
export default async function BorradoresRedirectPage({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  redirect(rutaEspacio(decodeURIComponent(codigo), '/campo/seguimiento?vista=borradores'));
}
