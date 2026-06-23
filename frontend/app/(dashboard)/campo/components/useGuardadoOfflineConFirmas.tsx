'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { GuardadoOfflineModal } from './GuardadoOfflineModal';
import { construirFichaOfflinePendiente, guardarFichaPendiente, type FirmaOfflineCapturada } from '../campo-offline';

interface PendienteState {
  payload: Record<string, unknown>;
  endpoint: string;
}

/**
 * Maneja el flujo de guardado offline con elección de firmas: al llamar a
 * `iniciarGuardadoOffline`, se abre el modal de decisión ("capturar firmas
 * ahora" o "dejar pendiente"). Recién al resolverse esa decisión se guarda la
 * ficha en localStorage (con las firmas capturadas, si las hubo) y se
 * redirige a Firmas pendientes.
 */
export function useGuardadoOfflineConFirmas(labelCliente?: string) {
  const router = useRouter();
  const [pendiente, setPendiente] = useState<PendienteState | null>(null);
  const [errorGuardado, setErrorGuardado] = useState<string | null>(null);

  const iniciarGuardadoOffline = useCallback((payload: Record<string, unknown>, endpoint: string) => {
    setErrorGuardado(null);
    setPendiente({ payload, endpoint });
  }, []);

  const finalizar = useCallback(
    (firmas: FirmaOfflineCapturada[]) => {
      if (!pendiente) return;
      const guardadoOk = guardarFichaPendiente(
        construirFichaOfflinePendiente(pendiente.payload, pendiente.endpoint, firmas),
      );
      if (!guardadoOk) {
        setErrorGuardado(
          'No se pudo guardar la ficha en este dispositivo (almacenamiento local lleno o modo privado). ' +
            'La ficha NO se ha guardado. Libere espacio o intente desde otro navegador antes de reintentar.',
        );
        return;
      }
      setPendiente(null);
      router.push('/campo/firmas-pendientes');
    },
    [pendiente, router],
  );

  const modal = (
    <GuardadoOfflineModal
      open={!!pendiente}
      hasColaborador={!!pendiente?.payload.dniEvaluado}
      nombreEvaluado={pendiente?.payload.nombreEvaluado as string | undefined}
      dniEvaluado={pendiente?.payload.dniEvaluado as string | undefined}
      labelCliente={labelCliente}
      errorGuardado={errorGuardado}
      onFinalizar={finalizar}
    />
  );

  return { iniciarGuardadoOffline, modalOffline: modal };
}
