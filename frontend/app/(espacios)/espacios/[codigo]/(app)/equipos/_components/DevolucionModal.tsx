'use client';

import { useState } from 'react';
import {
  IconX,
  IconLoader2,
  IconAlertTriangle,
} from '@tabler/icons-react';
import { equiposService } from '@/modules/equipos/equipos.service';

interface DevolucionModalProps {
  asignacionId: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function DevolucionModal({ asignacionId, onClose, onSuccess }: DevolucionModalProps) {
  const [estado, setEstado] = useState<'devuelto_operativo' | 'devuelto_con_observaciones'>('devuelto_operativo');
  const [observacion, setObservacion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (estado === 'devuelto_con_observaciones' && !observacion.trim()) {
      setError('La observación es obligatoria cuando el equipo se devuelve con observaciones.');
      return;
    }
    if (observacion.length > 500) {
      setError('La observación no puede superar los 500 caracteres.');
      return;
    }

    setLoading(true);
    try {
      await equiposService.registrarDevolucion(asignacionId, {
        estadoDevolucion: estado,
        ...(estado === 'devuelto_con_observaciones' ? { observacionDevolucion: observacion.trim() } : {}),
      });
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al registrar la devolución');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/30 dark:bg-black/50" onClick={onClose} />
      <div className="relative bg-white dark:bg-project-panel rounded-2xl shadow-2xl w-full max-w-lg m-4 p-6">
        {/* Cabecera */}
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[15px] font-semibold text-gray-800 dark:text-project-label">
            Registrar devolución de equipo
          </h2>
          <button onClick={onClose} className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors">
            <IconX size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Estado devolución */}
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-project-muted uppercase tracking-wide mb-2">
              Estado de devolución
            </label>
            <div className="flex gap-3">
              <label className={`flex-1 cursor-pointer rounded-xl border p-3 transition-colors ${
                estado === 'devuelto_operativo'
                  ? 'border-green-300 dark:border-green-700 bg-green-50 dark:bg-green-950/20'
                  : 'border-black/[0.07] dark:border-white/[0.07] hover:bg-gray-50 dark:hover:bg-white/[0.02]'
              }`}>
                <input
                  type="radio"
                  name="estado"
                  value="devuelto_operativo"
                  checked={estado === 'devuelto_operativo'}
                  onChange={() => setEstado('devuelto_operativo')}
                  className="sr-only"
                />
                <div className="flex items-center gap-2">
                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                    estado === 'devuelto_operativo' ? 'border-green-500' : 'border-gray-300 dark:border-gray-600'
                  }`}>
                    {estado === 'devuelto_operativo' && <div className="w-2 h-2 rounded-full bg-green-500" />}
                  </div>
                  <div>
                    <p className="text-[12px] font-medium text-gray-700 dark:text-project-muted">Operativo</p>
                    <p className="text-[10px] text-gray-400 dark:text-project-muted">Sin daños ni observaciones</p>
                  </div>
                </div>
              </label>

              <label className={`flex-1 cursor-pointer rounded-xl border p-3 transition-colors ${
                estado === 'devuelto_con_observaciones'
                  ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/20'
                  : 'border-black/[0.07] dark:border-white/[0.07] hover:bg-gray-50 dark:hover:bg-white/[0.02]'
              }`}>
                <input
                  type="radio"
                  name="estado"
                  value="devuelto_con_observaciones"
                  checked={estado === 'devuelto_con_observaciones'}
                  onChange={() => setEstado('devuelto_con_observaciones')}
                  className="sr-only"
                />
                <div className="flex items-center gap-2">
                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                    estado === 'devuelto_con_observaciones' ? 'border-amber-500' : 'border-gray-300 dark:border-gray-600'
                  }`}>
                    {estado === 'devuelto_con_observaciones' && <div className="w-2 h-2 rounded-full bg-amber-500" />}
                  </div>
                  <div>
                    <p className="text-[12px] font-medium text-gray-700 dark:text-project-muted">Con observaciones</p>
                    <p className="text-[10px] text-gray-400 dark:text-project-muted">Requiere descripción</p>
                  </div>
                </div>
              </label>
            </div>
          </div>

          {/* Observación condicional */}
          {estado === 'devuelto_con_observaciones' && (
            <div>
              <label className="block text-[11px] font-medium text-gray-500 dark:text-project-muted uppercase tracking-wide mb-1.5">
                Observación <span className="text-red-500">*</span>
              </label>
              <textarea
                value={observacion}
                onChange={(e) => setObservacion(e.target.value)}
                maxLength={500}
                rows={4}
                placeholder="Describa las observaciones de la devolución..."
                className="w-full text-[12px] px-3 py-2 rounded-lg border border-black/[0.1] dark:border-white/[0.1] bg-transparent dark:text-project-label resize-none focus:outline-none focus:ring-2 focus:ring-project/30"
              />
              <p className="text-[10px] text-gray-400 dark:text-project-muted mt-1 text-right">
                {observacion.length}/500
              </p>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800/40 p-3">
              <IconAlertTriangle size={14} className="text-red-500 flex-shrink-0 mt-0.5" />
              <p className="text-[11px] text-red-700 dark:text-red-400">{error}</p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-[12px] font-medium text-gray-500 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-3.5 py-2 rounded-lg text-[12px] font-medium bg-project text-on-project hover:bg-project-hover transition-colors disabled:opacity-60 flex items-center gap-1.5"
            >
              {loading && <IconLoader2 size={13} className="animate-spin" />}
              Registrar devolución
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
