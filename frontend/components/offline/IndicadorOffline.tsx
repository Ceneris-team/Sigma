'use client';

/**
 * HU-27: sincronización en segundo plano + indicador global de pendientes.
 *
 * Va en la barra superior del shell, así que corre en CUALQUIER pantalla de la
 * app (antes la subida solo ocurría si el monitorista entraba a la pantalla de
 * sincronización o a Borradores):
 *  - San Martín: al volver la conexión sube SOLAS todas las fichas, salvo las
 *    que el servidor rechazó y siguen sin corregir (OBS-57).
 *  - Cerro Verde: sube la cola, salvo las que el servidor rechazó por sus datos.
 *
 * El indicador muestra cuántas fichas del dispositivo faltan por subir y si
 * alguna falló, y lleva a la pantalla de sincronización del espacio.
 *
 * Cada cola se atiende solo en su familia de espacio (`motor`): la de Cerro
 * Verde sube con la cabecera X-Programa del espacio activo, así que subirla
 * desde un espacio San Martín la mandaría al programa equivocado.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconAlertTriangle, IconCloudUpload } from '@tabler/icons-react';
import {
  contarFichasPendientes,
  EVENTO_FICHAS_SINCRONIZADAS,
  iniciarSincronizacionAutomaticaGlobal,
  subscribeConnectivity,
  suscribirFichasPendientes,
} from '@/app/(espacios)/espacios/[codigo]/(app)/campo/campo-offline';
import {
  contarPendientesPlantillaDetalle,
  sincronizarPendientesPlantilla,
  suscribirPendientesPlantilla,
} from '@/modules/fichas-plantilla/plantilla-offline';
import { solicitarPersistenciaOffline } from '@/lib/offline/almacen-offline';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const REINTENTO_PLANTILLA_MS = 2 * 60 * 1000;

/** Subida automática de la cola de Cerro Verde: al volver la red y, con red,
 *  como mucho cada REINTENTO_PLANTILLA_MS si quedó algo por un fallo del servidor. */
function iniciarSincronizacionAutomaticaPlantilla(): () => void {
  let estabaOnline = false;
  let ultimoIntento = 0;
  const intentar = () => {
    ultimoIntento = Date.now();
    void contarPendientesPlantillaDetalle()
      .then((c) => (c.total > 0 ? sincronizarPendientesPlantilla({ automatica: true }) : null))
      .catch(() => {});
  };
  return subscribeConnectivity((online) => {
    if (online && (!estabaOnline || Date.now() - ultimoIntento > REINTENTO_PLANTILLA_MS)) intentar();
    estabaOnline = online;
  });
}

interface Conteo {
  total: number;
  listas: number;
  conError: number;
}

export function IndicadorOffline({ motor }: { motor: string | null | undefined }) {
  const [conteo, setConteo] = useState<Conteo>({ total: 0, listas: 0, conError: 0 });
  // null mientras el espacio no se resolvió: no se sube nada a ciegas.
  const familia = motor === 'excel_plantilla' || motor === 'pdf_descriptor' ? motor : null;

  useEffect(() => {
    void solicitarPersistenciaOffline();
  }, []);

  // Subida en segundo plano de la cola de esta familia de espacio.
  useEffect(() => {
    if (familia === 'pdf_descriptor') return iniciarSincronizacionAutomaticaGlobal();
    if (familia === 'excel_plantilla') return iniciarSincronizacionAutomaticaPlantilla();
  }, [familia]);

  useEffect(() => {
    if (!familia) return;
    let vivo = true;
    const recontar = () => {
      const contar =
        familia === 'excel_plantilla'
          ? contarPendientesPlantillaDetalle().then((c) => ({ ...c, listas: 0 }))
          : contarFichasPendientes();
      void contar
        .catch(() => ({ total: 0, listas: 0, conError: 0 }))
        .then((c) => {
          if (vivo) setConteo(c);
        });
    };
    const timer = window.setTimeout(recontar, 0);
    const desuscribir = familia === 'excel_plantilla' ? suscribirPendientesPlantilla(recontar) : suscribirFichasPendientes(recontar);
    window.addEventListener(EVENTO_FICHAS_SINCRONIZADAS, recontar);
    return () => {
      vivo = false;
      window.clearTimeout(timer);
      desuscribir();
      window.removeEventListener(EVENTO_FICHAS_SINCRONIZADAS, recontar);
    };
  }, [familia]);

  if (!familia || conteo.total === 0) return null;

  const destino = enEspacio(familia === 'excel_plantilla' ? '/cadenas?vista=sincronizacion' : '/campo/sincronizacion');
  const detalle = [
    conteo.listas > 0 ? `${conteo.listas} se subirá${conteo.listas === 1 ? '' : 'n'} sola${conteo.listas === 1 ? '' : 's'} al volver la conexión` : null,
    conteo.conError > 0 ? `${conteo.conError} con error` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      href={destino}
      title={detalle || 'Fichas guardadas en este dispositivo, pendientes de subir al servidor'}
      className={`inline-flex items-center gap-2 h-10 px-3 rounded-lg border text-xs font-semibold transition-colors ${
        conteo.conError > 0
          ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-700/50 dark:bg-red-900/20 dark:text-red-300'
          : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-300'
      }`}
    >
      {conteo.conError > 0 ? <IconAlertTriangle size={16} /> : <IconCloudUpload size={16} />}
      <span>
        {conteo.total} ficha{conteo.total === 1 ? '' : 's'} sin sincronizar
      </span>
    </Link>
  );
}
