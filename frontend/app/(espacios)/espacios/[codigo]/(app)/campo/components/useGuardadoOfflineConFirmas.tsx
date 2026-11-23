'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { GuardadoOfflineModal } from './GuardadoOfflineModal';
import {
  construirFichaOfflinePendiente,
  guardarFichaPendiente,
  type FirmaOfflineCapturada,
  type FotoOfflineCapturada,
} from '../campo-offline';

interface PendienteState {
  payload: Record<string, unknown>;
  endpoint: string;
  fotos?: FotoOfflineCapturada[];
}

/**
 * Maneja el flujo de guardado offline con elección de firmas: al llamar a
 * `iniciarGuardadoOffline`, se abre el modal de decisión ("capturar firmas
 * ahora" o "dejar pendiente"). Recién al resolverse esa decisión se guarda la
 * ficha cifrada en el dispositivo (con las firmas capturadas, si las hubo) y
 * se redirige a Sincronización Offline. Se sube sola al volver la conexión
 * (HU-27, OBS-57).
 */
export function useGuardadoOfflineConFirmas(labelCliente?: string) {
  const router = useRouter();
  const [pendiente, setPendiente] = useState<PendienteState | null>(null);
  const [errorGuardado, setErrorGuardado] = useState<string | null>(null);

  const iniciarGuardadoOffline = useCallback(
    (payload: Record<string, unknown>, endpoint: string, fotos?: FotoOfflineCapturada[]) => {
      setErrorGuardado(null);
      setPendiente({ payload, endpoint, fotos });
    },
    [],
  );

  const [guardando, setGuardando] = useState(false);

  const finalizar = useCallback(
    async (firmas: FirmaOfflineCapturada[]) => {
      if (!pendiente || guardando) return;
      setGuardando(true);
      const resultado = await guardarFichaPendiente(
        construirFichaOfflinePendiente(pendiente.payload, pendiente.endpoint, firmas, pendiente.fotos),
      );
      setGuardando(false);
      if (!resultado.ok) {
        setErrorGuardado(
          /NO se/.test(resultado.error) ? resultado.error : `${resultado.error} La ficha NO se ha guardado.`,
        );
        return;
      }
      setPendiente(null);
      // Aterrizar en "Sincronización Offline": la ficha recién guardada vive en
      // el dispositivo (cifrada), no en la API (que además está caída offline).
      // Con la ruta del espacio (OBS-56): '/campo/sincronizacion' a secas no está
      // en la caché del Service Worker y sin red mostraba "Sin conexión".
      router.push(enEspacio('/campo/sincronizacion'));
    },
    [pendiente, router, guardando],
  );

  const modal = (
    <GuardadoOfflineModal
      open={!!pendiente}
      hasColaborador={!!pendiente?.payload.dniEvaluado}
      nombreEvaluado={pendiente?.payload.nombreEvaluado as string | undefined}
      dniEvaluado={pendiente?.payload.dniEvaluado as string | undefined}
      labelCliente={labelCliente}
      errorGuardado={errorGuardado}
      guardando={guardando}
      onFinalizar={(firmas) => void finalizar(firmas)}
    />
  );

  return { iniciarGuardadoOffline, modalOffline: modal };
}
