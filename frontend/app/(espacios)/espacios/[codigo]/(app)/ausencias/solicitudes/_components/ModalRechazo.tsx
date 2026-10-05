'use client';

import { useState } from 'react';
import { IconX, IconAlertCircle } from '@tabler/icons-react';

interface ModalRechazoProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (motivo: string) => void;
  loading?: boolean;
  titulo?: string;
}

export default function ModalRechazo({
  open,
  onClose,
  onConfirm,
  loading = false,
  titulo = 'Rechazar solicitud',
}: ModalRechazoProps) {
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const handleConfirm = () => {
    const trimmed = motivo.trim();
    if (!trimmed) {
      setError('El motivo del rechazo es obligatorio.');
      return;
    }
    if (trimmed.length > 500) {
      setError('El motivo no puede exceder los 500 caracteres.');
      return;
    }
    setError('');
    onConfirm(trimmed);
  };

  const handleClose = () => {
    setMotivo('');
    setError('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white dark:bg-[#0e1c2f] rounded-xl shadow-xl w-full max-w-lg mx-4 border border-gray-200 dark:border-white/[0.07]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-white/[0.07]">
          <h3 className="text-[15px] font-semibold text-[#1a2b3c] dark:text-[#7a9ab5]">{titulo}</h3>
          <button onClick={handleClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
            <IconX size={18} />
          </button>
        </div>

        <div className="px-5 py-4">
          <p className="text-[13px] text-gray-600 dark:text-[#7a9ab5] mb-3">
            Debes indicar el motivo del rechazo. Esta información será enviada al trabajador por correo.
          </p>

          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Ej: El proyecto tiene entrega urgente en esas fechas y no hay reemplazo disponible."
            rows={4}
            className="w-full rounded-lg border border-gray-200 dark:border-white/[0.1] bg-white dark:bg-[#0e1c2f] px-3 py-2 text-[13px] text-[#1a2b3c] dark:text-[#7a9ab5] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#185FA5]/30 resize-none"
            maxLength={500}
            disabled={loading}
          />

          <div className="flex items-center justify-between mt-2">
            <span className="text-[11px] text-gray-400">{motivo.length}/500</span>
            {error && (
              <span className="flex items-center gap-1 text-[11px] text-red-500">
                <IconAlertCircle size={12} /> {error}
              </span>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 px-5 py-4 border-t border-gray-100 dark:border-white/[0.07]">
          <button
            onClick={handleClose}
            disabled={loading}
            className="px-4 py-2 rounded-lg text-[13px] font-medium text-gray-600 dark:text-[#7a9ab5] hover:bg-gray-50 dark:hover:bg-white/[0.05] transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            onClick={handleConfirm}
            disabled={loading}
            className="px-4 py-2 rounded-lg text-[13px] font-medium text-white bg-red-500 hover:bg-red-600 transition-colors disabled:opacity-50"
          >
            {loading ? 'Procesando...' : 'Confirmar rechazo'}
          </button>
        </div>
      </div>
    </div>
  );
}
