'use client';

import { useState } from 'react';
import { IconLoader2, IconCircleCheck, IconAlertTriangle, IconAdjustments } from '@tabler/icons-react';
import { apiFetch, ApiError } from '@/lib/api';
import type { CreateAjusteDescansoPayload } from '@/modules/personal/types';

interface RegistrarAjusteFormProps {
  personalId: string;
  token?: string;
  onAjusteRegistrado: () => void;
}

export default function RegistrarAjusteForm({ personalId, token, onAjusteRegistrado }: RegistrarAjusteFormProps) {
  const [tipo, setTipo] = useState<'agregar' | 'descontar'>('agregar');
  const [dias, setDias] = useState('');
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [ok, setOk] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(dias);
    if (!dias || isNaN(amount) || amount <= 0 || !motivo.trim()) return;

    setGuardando(true);
    setError('');
    setOk(false);

    const payload: CreateAjusteDescansoPayload = {
      personalId,
      delta: tipo === 'agregar' ? amount : -amount,
      motivo: motivo.trim(),
    };

    try {
      await apiFetch('/ajustes-descanso', { method: 'POST', token, body: payload });
      setOk(true);
      setDias('');
      setMotivo('');
      onAjusteRegistrado();
      setTimeout(() => setOk(false), 5000);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error al registrar el ajuste.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-project-panel overflow-hidden">
      <div className="px-5 py-3.5 border-b border-black/[0.04] dark:border-white/[0.04] flex items-center gap-2">
        <IconAdjustments size={15} className="text-violet-500" />
        <h3 className="text-[13px] font-semibold text-gray-700 dark:text-project-label">
          Nuevo ajuste manual
        </h3>
      </div>

      <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#5a8ca8] mb-1">
              Tipo
            </label>
            <select
              value={tipo}
              onChange={(e) => setTipo(e.target.value as 'agregar' | 'descontar')}
              className="w-full h-8 px-2.5 rounded-lg border border-black/8 dark:border-white/8 bg-transparent text-[12px] text-gray-700 dark:text-project-label focus:outline-none focus:ring-1 focus:ring-project"
            >
              <option value="agregar">+ Agregar días</option>
              <option value="descontar">− Descontar días</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-gray-500 dark:text-[#5a8ca8] mb-1">
              Cantidad (días)
            </label>
            <input
              type="number"
              min="0.5"
              step="0.5"
              value={dias}
              onChange={(e) => setDias(e.target.value)}
              placeholder="0.5"
              required
              className="w-full h-8 px-2.5 rounded-lg border border-black/8 dark:border-white/8 bg-transparent text-[12px] text-gray-700 dark:text-project-label focus:outline-none focus:ring-1 focus:ring-project placeholder:text-gray-300 dark:placeholder:text-[#1e3a50]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-gray-500 dark:text-[#5a8ca8] mb-1">
            Motivo <span className="text-red-400">*</span>
          </label>
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            rows={2}
            placeholder="Describe el motivo del ajuste..."
            required
            className="w-full px-2.5 py-1.5 rounded-lg border border-black/8 dark:border-white/8 bg-transparent text-[12px] text-gray-700 dark:text-project-label resize-none focus:outline-none focus:ring-1 focus:ring-project placeholder:text-gray-300 dark:placeholder:text-[#1e3a50]"
          />
        </div>

        {error && (
          <p className="flex items-center gap-1.5 text-[11px] text-red-600 dark:text-red-400">
            <IconAlertTriangle size={12} /> {error}
          </p>
        )}

        {ok && (
          <p className="flex items-center gap-1.5 text-[11px] text-green-600 dark:text-green-400">
            <IconCircleCheck size={13} /> Ajuste registrado correctamente
          </p>
        )}

        <button
          type="submit"
          disabled={guardando || !dias || !motivo.trim()}
          className="w-full h-8 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[12px] font-semibold transition-colors flex items-center justify-center gap-1.5"
        >
          {guardando ? <IconLoader2 size={13} className="animate-spin" /> : null}
          {guardando ? 'Registrando...' : 'Registrar ajuste'}
        </button>
      </form>
    </div>
  );
}
