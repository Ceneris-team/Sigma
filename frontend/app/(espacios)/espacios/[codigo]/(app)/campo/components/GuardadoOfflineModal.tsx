'use client';

import { useState } from 'react';
import { CapturaFirmasOfflinePanel } from './CapturaFirmasOfflinePanel';
import type { FirmaOfflineCapturada } from '../campo-offline';

export interface GuardadoOfflineModalProps {
  open: boolean;
  hasColaborador: boolean;
  nombreEvaluado?: string;
  dniEvaluado?: string;
  labelCliente?: string;
  errorGuardado?: string | null;
  guardando?: boolean;
  onFinalizar: (firmas: FirmaOfflineCapturada[]) => void;
}

/**
 * La ficha guardada sin conexión se sube sola al volver la conexión (HU-27,
 * OBS-57: el PO eligió que todas se sincronicen en segundo plano; antes había
 * que marcarla como revisada).
 */
const AVISO_ENVIO = (
  <p className="rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 px-4 py-3 text-left text-xs text-gray-600 dark:text-gray-400">
    <span className="font-semibold text-[#0B2341] dark:text-white">Se enviará sola al volver la conexión.</span> Llega al
    servidor como borrador; hasta entonces queda cifrada en este dispositivo y puede revisarla en Sincronización Offline.
  </p>
);

export function GuardadoOfflineModal({
  open,
  hasColaborador,
  nombreEvaluado,
  dniEvaluado,
  labelCliente,
  errorGuardado,
  guardando = false,
  onFinalizar,
}: GuardadoOfflineModalProps) {
  const [paso, setPaso] = useState<'decision' | 'captura'>('decision');
  if (!open) return null;

  const finalizar = (firmas: FirmaOfflineCapturada[]) => {
    if (guardando) return;
    onFinalizar(firmas);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-project-panel rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl">
        {errorGuardado && (
          <div className="mb-4 rounded-xl border border-red-300 bg-red-50 dark:bg-red-900/20 dark:border-red-700/50 px-4 py-3 text-sm text-red-700 dark:text-red-400">
            ⚠️ {errorGuardado}
          </div>
        )}
        {paso === 'decision' ? (
          <div className="space-y-4 text-center py-4">
            <p className="text-3xl">📡</p>
            <h2 className="text-lg font-bold text-[#0B2341] dark:text-white">Sin conexión — guardar la ficha en este dispositivo</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400 max-w-md mx-auto">
              ¿Desea capturar las firmas ahora mientras las personas siguen presentes, o dejarlas pendientes para
              completarlas después cuando vuelva la conexión?
            </p>
            <div className="max-w-md mx-auto">{AVISO_ENVIO}</div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <button
                type="button"
                onClick={() => setPaso('captura')}
                className="px-5 py-3 rounded-xl bg-project text-on-project font-bold text-sm hover:bg-project-hover"
              >
                ✍️ Capturar firmas ahora
              </button>
              <button
                type="button"
                onClick={() => finalizar([])}
                disabled={guardando}
                className="px-5 py-3 rounded-xl border-2 border-amber-500 text-amber-700 dark:text-amber-400 font-semibold text-sm disabled:opacity-50"
              >
                {guardando ? 'Guardando…' : 'Dejar firmas pendientes'}
              </button>
            </div>
          </div>
        ) : (
          <>
          <div className="mb-4">{AVISO_ENVIO}</div>
          <CapturaFirmasOfflinePanel
            hasColaborador={hasColaborador}
            nombreEvaluado={nombreEvaluado}
            dniEvaluado={dniEvaluado}
            labelCliente={labelCliente}
            onFinalizar={finalizar}
          />
          </>
        )}
      </div>
    </div>
  );
}
