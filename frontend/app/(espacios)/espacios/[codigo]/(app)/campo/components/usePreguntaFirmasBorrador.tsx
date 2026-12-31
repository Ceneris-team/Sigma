'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Ventana emergente que aparece al guardar un borrador desde un formulario de
 * campo: pregunta si se desean completar las firmas de monitoristas en ese
 * momento.
 *
 *  - "Sí" → lleva al apartado de firmas de la misma ficha, donde se elige el
 *    monitorista y se captura su firma (la firma del jefe SSOMAC / representante
 *    ya vive en ese mismo panel).
 *  - "No" → la ficha queda en el módulo de Borradores con las firmas pendientes.
 *
 * En ambos casos la ficha se guardó con estado Borrador; el backend la pasa a
 * Pendiente automáticamente cuando no falte ningún campo ni firma.
 */
export function usePreguntaFirmasBorrador() {
  const router = useRouter();
  const [fichaId, setFichaId] = useState<string | null>(null);

  const preguntarFirmasBorrador = useCallback((id: string) => {
    setFichaId(id);
  }, []);

  const irAFirmas = useCallback(() => {
    if (!fichaId) return;
    setFichaId(null);
    router.push(`/campo/firmas/${fichaId}`);
  }, [fichaId, router]);

  const irABorradores = useCallback(() => {
    setFichaId(null);
    router.push('/campo/seguimiento?vista=borradores');
  }, [router]);

  const modalFirmasBorrador = fichaId ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm" aria-hidden="true" />

      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full max-w-md rounded-2xl bg-white dark:bg-project-panel border border-gray-200 dark:border-white/10 shadow-xl p-6 text-center space-y-4"
      >
        <p className="text-3xl">✍️</p>
        <h2 className="text-base font-bold text-[#0B2341] dark:text-white">
          Borrador guardado
        </h2>
        <p className="text-[13px] text-gray-600 dark:text-gray-300">
          ¿Desea completar las firmas de monitoristas ahora?
        </p>

        <div className="flex flex-col sm:flex-row gap-2 justify-center pt-1">
          <button
            type="button"
            onClick={irAFirmas}
            className="px-5 py-2.5 rounded-lg bg-project text-on-project text-[13px] font-semibold hover:bg-project-hover transition-colors"
          >
            Sí
          </button>
          <button
            type="button"
            onClick={irABorradores}
            className="px-5 py-2.5 rounded-lg border border-gray-200 dark:border-white/10 text-gray-700 dark:text-gray-300 text-[13px] font-medium hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
          >
            No
          </button>
        </div>

        <p className="text-[11px] text-gray-400 dark:text-project-muted">
          Si elige &laquo;No&raquo;, la ficha queda en Borradores con las firmas pendientes.
        </p>
      </div>
    </div>
  ) : null;

  return { preguntarFirmasBorrador, modalFirmasBorrador };
}
