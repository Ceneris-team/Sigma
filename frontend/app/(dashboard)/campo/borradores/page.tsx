import { redirect } from 'next/navigation';

/** Ruta histórica: Borradores ahora es una vista del módulo Seguimiento. */
export default function BorradoresRedirectPage() {
  redirect('/campo/seguimiento?vista=borradores');
}
