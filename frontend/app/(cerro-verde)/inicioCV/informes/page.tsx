'use client';

import { InformesTabContent } from '@/components/cerro-verde/InformesTabContent';

/**
 * Módulo Informes: cadenas autorizadas por el gabinetista, listas para exportar.
 * Antes esta ruta redirigía a `/inicioCV/nueva-ficha?tab=informes`; ahora Informes es
 * un módulo propio del sidebar y ya no existe esa pestaña.
 *
 * El acceso real lo gatea el backend (`campo:fichas_revisar` en `aprobadas-por-mi`);
 * el sidebar solo oculta el enlace para los demás roles.
 */
export default function InformesCerroVerdePage() {
  return <InformesTabContent />;
}
