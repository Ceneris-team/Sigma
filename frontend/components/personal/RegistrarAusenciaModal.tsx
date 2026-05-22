'use client';

import { useState } from 'react';
import {
  IconX,
  IconLoader2,
  IconAlertTriangle,
  IconCalendar,
  IconBeach,
  IconUserOff,
} from '@tabler/icons-react';
import { ausenciasService } from '../../modules/ausencias/ausencias.service';

interface RegistrarAusenciaModalProps {
  personalId: string;
  nombreCompleto: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function RegistrarAusenciaModal({ personalId, nombreCompleto, onClose, onSuccess }: RegistrarAusenciaModalProps) {
  const [tipo, setTipo] = useState<'permiso' | 'vacaciones'>('vacaciones');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [motivo, setMotivo] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!fechaInicio || !fechaFin) {
      setError('Debe seleccionar las fechas de inicio y fin.');
      return;
    }
    if (new Date(fechaFin) < new Date(fechaInicio)) {
      setError('La fecha de fin debe ser mayor o igual a la fecha de inicio.');
      return;
    }

    setLoading(true);
    try {
      await ausenciasService.crear({
        personalId,
        tipo,
        fechaInicio,
        fechaFin,
        motivo: motivo.trim() || undefined,
      });
      onSuccess();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error al registrar la ausencia');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/30 dark:bg-black/50" onClick={onClose} />
      <div className="relative bg-white dark:bg-[#0e1c2f] rounded-2xl shadow-2xl w-full max-w-md m-4 p-6">
        {/* Cabecera */}
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-[15px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
              Registrar ausencia
            </h2>
            <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
              {nombreCompleto}
            </p>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-[#3d5a72] hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors">
            <IconX size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Tipo de ausencia */}
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#5a7a95] uppercase tracking-wide mb-2">
              Tipo de ausencia
            </label>
            <div className="flex gap-3">
              <label className={`flex-1 cursor-pointer rounded-xl border p-3 transition-colors ${
                tipo === 'vacaciones'
                  ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/20'
                  : 'border-black/[0.07] dark:border-white/[0.07] hover:bg-gray-50 dark:hover:bg-white/[0.02]'
              }`}>
                <input type="radio" name="tipo" value="vacaciones" checked={tipo === 'vacaciones'} onChange={() => setTipo('vacaciones')} className="sr-only" />
                <div className="flex items-center gap-2">
                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${tipo === 'vacaciones' ? 'border-amber-500' : 'border-gray-300 dark:border-gray-600'}`}>
                    {tipo === 'vacaciones' && <div className="w-2 h-2 rounded-full bg-amber-500" />}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <IconBeach size={14} className="text-amber-600 dark:text-amber-400" />
                    <p className="text-[12px] font-medium text-gray-700 dark:text-[#7a9ab5]">Vacaciones</p>
                  </div>
                </div>
              </label>

              <label className={`flex-1 cursor-pointer rounded-xl border p-3 transition-colors ${
                tipo === 'permiso'
                  ? 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/20'
                  : 'border-black/[0.07] dark:border-white/[0.07] hover:bg-gray-50 dark:hover:bg-white/[0.02]'
              }`}>
                <input type="radio" name="tipo" value="permiso" checked={tipo === 'permiso'} onChange={() => setTipo('permiso')} className="sr-only" />
                <div className="flex items-center gap-2">
                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${tipo === 'permiso' ? 'border-blue-500' : 'border-gray-300 dark:border-gray-600'}`}>
                    {tipo === 'permiso' && <div className="w-2 h-2 rounded-full bg-blue-500" />}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <IconUserOff size={14} className="text-blue-600 dark:text-blue-400" />
                    <p className="text-[12px] font-medium text-gray-700 dark:text-[#7a9ab5]">Permiso</p>
                  </div>
                </div>
              </label>
            </div>
          </div>

          {/* Fechas */}
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#5a7a95] uppercase tracking-wide mb-2">
              <IconCalendar size={12} className="inline mr-1" />
              Período
            </label>
            <div className="flex items-center gap-3">
              <input
                type="date"
                value={fechaInicio}
                onChange={(e) => setFechaInicio(e.target.value)}
                className="flex-1 text-[12px] px-3 py-2 rounded-lg border border-black/[0.1] dark:border-white/[0.1] bg-transparent dark:text-[#8ab4cc] focus:outline-none focus:ring-2 focus:ring-[#185FA5]/30"
              />
              <span className="text-[11px] text-gray-400">a</span>
              <input
                type="date"
                value={fechaFin}
                onChange={(e) => setFechaFin(e.target.value)}
                className="flex-1 text-[12px] px-3 py-2 rounded-lg border border-black/[0.1] dark:border-white/[0.1] bg-transparent dark:text-[#8ab4cc] focus:outline-none focus:ring-2 focus:ring-[#185FA5]/30"
              />
            </div>
          </div>

          {/* Justificación */}
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#5a7a95] uppercase tracking-wide mb-1.5">
              Justificación <span className="text-gray-300 font-normal">(opcional)</span>
            </label>
            <textarea
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Ingrese una justificación si lo considera necesario..."
              className="w-full text-[12px] px-3 py-2 rounded-lg border border-black/[0.1] dark:border-white/[0.1] bg-transparent dark:text-[#8ab4cc] resize-none focus:outline-none focus:ring-2 focus:ring-[#185FA5]/30"
            />
            <p className="text-[10px] text-gray-400 dark:text-[#3d5a72] mt-1 text-right">
              {motivo.length}/500
            </p>
          </div>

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
              className="px-3.5 py-2 rounded-lg text-[12px] font-medium text-gray-500 dark:text-[#5a7a95] hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-3.5 py-2 rounded-lg text-[12px] font-medium bg-[#185FA5] text-white hover:bg-[#145089] transition-colors disabled:opacity-60 flex items-center gap-1.5"
            >
              {loading && <IconLoader2 size={13} className="animate-spin" />}
              Registrar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
