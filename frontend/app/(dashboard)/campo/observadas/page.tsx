import { redirect } from 'next/navigation';

/** Ruta histórica: Observadas ahora es una vista del módulo Seguimiento. */
export default function ObservadasRedirectPage() {
  redirect('/campo/seguimiento?vista=observadas');
}
