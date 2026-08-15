'use client';

import { useState } from 'react';
import { IconLoader2, IconX } from '@tabler/icons-react';
import { crearPersonal } from '@/modules/personal/api';
import type { CrearPersonalPayload, SedeMinera } from '@/modules/personal/types';
import { getErrorMessage } from '@/lib/api';

interface NuevoPersonalModalProps {
  open: boolean;
  sedes: SedeMinera[];
  onClose: () => void;
  /** Se llama tras crear, para que la vista recargue listado y resumen. */
  onCreado: (mensaje: string) => void | Promise<void>;
}

const ESTADO_INICIAL = {
  dni: '',
  nombres: '',
  apellidos: '',
  cargo: '',
  areaNombre: '',
  subAreaNombre: '',
  codSap: '',
  fechaIngreso: '',
  sedeId: '',
};

const inputCls =
  'w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-[13px] bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white focus:outline-none focus:border-[#185FA5]';
const labelCls = 'block text-[11px] font-medium text-gray-600 dark:text-[#8ab4cc] mb-1';

export default function NuevoPersonalModal({
  open,
  sedes,
  onClose,
  onCreado,
}: NuevoPersonalModalProps) {
  const [form, setForm] = useState(ESTADO_INICIAL);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const set = (campo: keyof typeof ESTADO_INICIAL, valor: string) =>
    setForm((p) => ({ ...p, [campo]: valor }));

  const dniValido = /^\d{7,15}$/.test(form.dni.trim());
  const puedeGuardar =
    dniValido && !!form.nombres.trim() && !!form.apellidos.trim() && !guardando;

  const cerrar = () => {
    setForm(ESTADO_INICIAL);
    setError('');
    onClose();
  };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!puedeGuardar) return;
    setGuardando(true);
    setError('');
    try {
      // Los opcionales vacíos no se mandan: el DTO los valida solo si vienen.
      const payload: CrearPersonalPayload = {
        dni: form.dni.trim(),
        nombres: form.nombres.trim(),
        apellidos: form.apellidos.trim(),
      };
      if (form.cargo.trim()) payload.cargo = form.cargo.trim();
      if (form.areaNombre.trim()) payload.areaNombre = form.areaNombre.trim();
      if (form.subAreaNombre.trim()) payload.subAreaNombre = form.subAreaNombre.trim();
      if (form.codSap.trim()) payload.codSap = form.codSap.trim();
      if (form.fechaIngreso) payload.fechaIngreso = form.fechaIngreso;
      if (form.sedeId) payload.sedeId = form.sedeId;

      const creado = await crearPersonal(payload);
      const nombre = `${creado.apellidos}, ${creado.nombres}`;
      setForm(ESTADO_INICIAL);
      onClose();
      await onCreado(
        creado.reactivado
          ? `${nombre} ya existía dado de baja y se reactivó con los datos nuevos.`
          : `${nombre} quedó registrado en planilla.`,
      );
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo registrar al trabajador'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Cerrar"
        onClick={cerrar}
        className="absolute inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm cursor-default"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-nuevo-personal"
        className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/10 shadow-xl"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-white/10">
          <div>
            <h2
              id="titulo-nuevo-personal"
              className="text-[15px] font-semibold text-gray-800 dark:text-[#8ab4cc]"
            >
              Registrar trabajador
            </h2>
            <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
              Alta individual, sin pasar por la importación masiva de Excel.
            </p>
          </div>
          <button
            type="button"
            onClick={cerrar}
            className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-white/6 transition-colors"
            aria-label="Cerrar"
          >
            <IconX size={16} />
          </button>
        </div>

        <form onSubmit={(e) => void guardar(e)} className="px-5 py-4 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700 dark:border-red-700/40 dark:bg-red-900/20 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="np-dni">
                DNI <span className="text-red-500">*</span>
              </label>
              <input
                id="np-dni"
                value={form.dni}
                onChange={(e) => set('dni', e.target.value.replace(/\D/g, ''))}
                placeholder="46330283"
                inputMode="numeric"
                maxLength={15}
                className={inputCls}
                required
              />
              {form.dni.trim() && !dniValido && (
                <p className="mt-1 text-[10px] text-red-600 dark:text-red-400">
                  Debe tener entre 7 y 15 dígitos.
                </p>
              )}
            </div>
            <div>
              <label className={labelCls} htmlFor="np-codsap">
                Código SAP
              </label>
              <input
                id="np-codsap"
                value={form.codSap}
                onChange={(e) => set('codSap', e.target.value)}
                placeholder="Opcional"
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className={labelCls} htmlFor="np-apellidos">
              Apellidos <span className="text-red-500">*</span>
            </label>
            <input
              id="np-apellidos"
              value={form.apellidos}
              onChange={(e) => set('apellidos', e.target.value)}
              placeholder="Ej. ALEGRE RUIZ"
              className={inputCls}
              required
            />
          </div>

          <div>
            <label className={labelCls} htmlFor="np-nombres">
              Nombres <span className="text-red-500">*</span>
            </label>
            <input
              id="np-nombres"
              value={form.nombres}
              onChange={(e) => set('nombres', e.target.value)}
              placeholder="Ej. HUMBERTO"
              className={inputCls}
              required
            />
          </div>

          <div>
            <label className={labelCls} htmlFor="np-cargo">
              Cargo
            </label>
            <input
              id="np-cargo"
              value={form.cargo}
              onChange={(e) => set('cargo', e.target.value)}
              placeholder="Ej. Monitorista de campo"
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="np-area">
                Área
              </label>
              <input
                id="np-area"
                value={form.areaNombre}
                onChange={(e) => set('areaNombre', e.target.value)}
                placeholder="Opcional"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="np-subarea">
                Sub área
              </label>
              <input
                id="np-subarea"
                value={form.subAreaNombre}
                onChange={(e) => set('subAreaNombre', e.target.value)}
                placeholder="Opcional"
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="np-ingreso">
                Fecha de ingreso
              </label>
              <input
                id="np-ingreso"
                type="date"
                value={form.fechaIngreso}
                onChange={(e) => set('fechaIngreso', e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls} htmlFor="np-sede">
                Sede
              </label>
              <select
                id="np-sede"
                value={form.sedeId}
                onChange={(e) => set('sedeId', e.target.value)}
                className={inputCls}
              >
                <option value="">Sin sede</option>
                {sedes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-[11px] text-gray-500 dark:text-[#3d5a72]">
            Queda como disponible. Para asignarlo a un proyecto necesitará además un EMO vigente,
            que llega por la sincronización de EMOs.
          </p>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={cerrar}
              disabled={guardando}
              className="px-4 py-2 rounded-lg text-[12px] font-medium border border-gray-300 dark:border-white/10 text-gray-600 dark:text-gray-300 disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!puedeGuardar}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] font-medium bg-[#185FA5] text-white hover:bg-[#134a85] disabled:opacity-60 transition-colors"
            >
              {guardando && <IconLoader2 size={14} className="animate-spin" />}
              {guardando ? 'Guardando…' : 'Registrar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
