'use client';

import { createPortal } from 'react-dom';

/**
 * Confirmación tras "Pasar a revisión" o "Generar reporte" en cualquiera de
 * las 8 pantallas de agente CV. Antes, al terminar cualquiera de esas dos
 * acciones el monitorista se quedaba en la misma ficha viendo el siguiente
 * botón del flujo (p. ej. "Generar reporte" tras pasar a revisión, o de
 * vuelta "Pasar a revisión" tras generar) — confuso, parecía que la cadena
 * seguía pendiente de la misma acción. Ahora se corta el flujo con un aviso
 * explícito y, al aceptar, se vuelve a la lista de Cadenas.
 */
export function CadenaResultadoModal({
  abierto,
  titulo,
  mensaje,
  onAceptar,
}: {
  abierto: boolean;
  titulo: string;
  mensaje: string;
  onAceptar: () => void;
}) {
  if (!abierto) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl text-center">
        <div
          className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full"
          style={{ background: 'rgba(212,84,30,0.12)' }}
        >
          <span className="material-symbols-outlined text-2xl" style={{ color: 'var(--lg-primary)' }}>
            check_circle
          </span>
        </div>
        <h2 className="text-lg font-bold text-gray-900">{titulo}</h2>
        <p className="mt-2 text-sm text-gray-600">{mensaje}</p>
        <button
          type="button"
          onClick={onAceptar}
          className="mt-5 w-full rounded-lg py-2.5 text-sm font-bold text-white transition-colors hover:brightness-110"
          style={{ background: 'var(--lg-primary)', color: 'var(--lg-on-primary)' }}
        >
          ACEPTAR
        </button>
      </div>
    </div>,
    document.getElementById('operacion-portales') ?? document.body,
  );
}
