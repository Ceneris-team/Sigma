import { redirect } from 'next/navigation';

/**
 * Informes dejó de ser un módulo propio: se reunió dentro de "Cadenas" como la
 * pestaña a la derecha de "Revisión" (ver `FichasCampoTabs`). Esta ruta queda
 * solo como redirección para no romper enlaces ya compartidos.
 */
export default function InformesCerroVerdePage() {
  redirect('/inicioCV/nueva-ficha?tab=informes');
}
