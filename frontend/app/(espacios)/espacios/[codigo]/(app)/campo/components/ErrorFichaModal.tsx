'use client';

import { useCallback, useState } from 'react';
import { IconAlertTriangle, IconExclamationCircle, IconX } from '@tabler/icons-react';

/**
 * Tipo de error mostrado al operario cuando el guardado no puede continuar.
 * - `validacion`: falta información obligatoria en el formulario (color ámbar).
 *   No es un fallo del sistema, es un aviso de "hay algo por completar".
 * - `error`: fallo real (red caída, servidor rechazó, error inesperado). Rojo.
 */
type TipoErrorFicha = 'validacion' | 'error';

interface EstadoErrorFicha {
  mensaje: string;
  tipo: TipoErrorFicha;
}

interface ErrorFichaModalProps {
  estado: EstadoErrorFicha | null;
  onCerrar: () => void;
}

function ErrorFichaModal({ estado, onCerrar }: ErrorFichaModalProps) {
  if (!estado) return null;

  const esValidacion = estado.tipo === 'validacion';
  const titulo = esValidacion ? 'Falta información' : 'No se pudo continuar';
  const subtitulo = esValidacion
    ? 'Complete lo indicado y vuelva a intentarlo.'
    : 'Revise el mensaje y vuelva a intentar.';

  const colorContenedor = esValidacion
    ? 'border-amber-200 bg-white dark:bg-project-panel dark:border-amber-700/50'
    : 'border-red-200 bg-white dark:bg-project-panel dark:border-red-700/50';
  const colorIconoFondo = esValidacion
    ? 'bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400'
    : 'bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-400';
  const colorBoton = esValidacion
    ? 'bg-amber-500 hover:bg-amber-600 text-white'
    : 'bg-red-500 hover:bg-red-600 text-white';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onCerrar}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`relative w-full max-w-md rounded-2xl border shadow-xl ${colorContenedor}`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onCerrar}
          className="absolute right-3 top-3 rounded-md p-1.5 text-gray-400 hover:bg-black/[0.05] dark:hover:bg-white/10"
          aria-label="Cerrar"
        >
          <IconX size={16} />
        </button>
        <div className="p-6">
          <div className="flex items-start gap-3">
            <span
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${colorIconoFondo}`}
            >
              {esValidacion ? (
                <IconAlertTriangle size={22} stroke={2} />
              ) : (
                <IconExclamationCircle size={22} stroke={2} />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-bold text-[#0B2341] dark:text-white">{titulo}</h2>
              <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">{subtitulo}</p>
              <p className="mt-3 whitespace-pre-line text-[13px] leading-snug text-gray-800 dark:text-gray-200">
                {estado.mensaje}
              </p>
            </div>
          </div>
          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={onCerrar}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[13px] font-semibold ${colorBoton}`}
            >
              Entendido
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Hook único para mostrar mensajes bloqueantes previos al guardado (validación
 * o error real) como modal. Reemplaza al banner rojo inline: para el operario
 * es más difícil ignorar/perderse un modal que un banner arriba de un formulario
 * largo con scroll.
 *
 * Uso:
 *   const { mostrarErrorValidacion, mostrarError, modalError } = useErrorFichaModal();
 *   mostrarErrorValidacion('Indique la fecha de campo.');
 *   mostrarError('No se pudo guardar la ficha.');
 *   // Render:  {modalError}
 */
export function useErrorFichaModal() {
  const [estado, setEstado] = useState<EstadoErrorFicha | null>(null);

  const mostrarErrorValidacion = useCallback((mensaje: string) => {
    if (!mensaje) return;
    setEstado({ mensaje, tipo: 'validacion' });
  }, []);

  const mostrarError = useCallback((mensaje: string) => {
    if (!mensaje) return;
    setEstado({ mensaje, tipo: 'error' });
  }, []);

  const cerrarError = useCallback(() => setEstado(null), []);

  const modalError = <ErrorFichaModal estado={estado} onCerrar={cerrarError} />;

  return {
    mostrarErrorValidacion,
    mostrarError,
    cerrarError,
    modalError,
    hayError: !!estado,
  };
}
