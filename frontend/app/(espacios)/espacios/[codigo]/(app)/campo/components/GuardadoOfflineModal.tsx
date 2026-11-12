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
  /** `envioAutomatico`: el monitorista ya revisó la ficha y quiere que se suba
   *  sola al volver la conexión (HU-27, opción B). */
  onFinalizar: (firmas: FirmaOfflineCapturada[], envioAutomatico: boolean) => void;
}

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
  // Por defecto NO: la ficha queda para revisión manual, como hasta ahora.
  const [envioAutomatico, setEnvioAutomatico] = useState(false);
  if (!open) return null;

  const finalizar = (firmas: FirmaOfflineCapturada[]) => {
    if (guardando) return;
    onFinalizar(firmas, envioAutomatico);
  };

  const opcionEnvio = (
    <label className="flex items-start gap-3 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 px-4 py-3 text-left text-sm text-gray-700 dark:text-gray-300 cursor-pointer">
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 shrink-0"
        checked={envioAutomatico}
        onChange={(e) => setEnvioAutomatico(e.target.checked)}
      />
      <span>
        <span className="font-semibold text-[#0B2341] dark:text-white">Ya revisé la ficha: enviarla sola al volver la conexión</span>
        <span className="block text-xs text-gray-500 dark:text-gray-400 mt-0.5">
          Si no lo marca, la ficha queda en Sincronización Offline para revisarla y enviarla a mano. En ambos casos
          llega al servidor como borrador.
        </span>
      </span>
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#0e1c2f] rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-xl">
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
            <div className="max-w-md mx-auto">{opcionEnvio}</div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <button
                type="button"
                onClick={() => setPaso('captura')}
                className="px-5 py-3 rounded-xl bg-blue-600 text-white font-bold text-sm hover:bg-blue-700"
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
          <div className="mb-4">{opcionEnvio}</div>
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
