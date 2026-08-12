import { redirect } from 'next/navigation';

/**
 * Ruta heredada. "Firmas" era una pestaña del módulo de Cadenas que mostraba,
 * de solo lectura, el estado de captura de firmas físicas de San Martín
 * (colaborador / supervisor) — algo que Cerro Verde nunca usó.
 *
 * El flujo real de firma de CV es otro: el Administrador de Contrato revisa las
 * cadenas ya aprobadas por gabinete y decide con un clic cuáles firma, y su
 * imagen de firma (PNG/JPG, cargada en "Mi firma") se estampa en el PDF. Por
 * eso los enlaces viejos aterrizan ahí. Quien no tenga el rol verá el aviso de
 * permisos de esa propia bandeja.
 */
export default function FirmasCerroVerdePage() {
  redirect('/inicioCV/firmar-cadenas');
}
