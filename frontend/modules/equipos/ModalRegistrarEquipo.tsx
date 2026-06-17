'use client';

import { useState, useEffect } from 'react';
import {
  IconX,
  IconLoader2,
  IconAlertTriangle,
  IconDeviceFloppy,
  IconTool,
} from '@tabler/icons-react';
import type { TipoUbicacion } from './types';
import { UBICACION_OPTS } from './constants';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// ── Tipos ─────────────────────────────────────────────────────────────────────
interface TipoEquipo {
  id: string;
  nombre: string;
}

interface RegistrarEquipoForm {
  tipoEquipoId: string;
  numeroSerie: string;
  nombreModelo: string;
  marca: string;
  estadoOperatividad: string;
  ubicacion: TipoUbicacion;
}

interface Props {
  onClose: () => void;
  onRegistrado: () => void;
}

const OPERATIVIDAD_OPTS = [
  { value: 'operativo',          label: 'Operativo' },
  { value: 'inoperativo',        label: 'Inoperativo' },
  { value: 'en_mantenimiento',   label: 'En mantenimiento' },
  { value: 'pendiente_revision', label: 'Pendiente de revisión' },
];

// ── Helpers ───────────────────────────────────────────────────────────────────
function Field({
  label,
  required,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[11.5px] font-medium text-gray-600 dark:text-[#5a7a95]">
        {label} {required && <span className="text-red-400">*</span>}
      </label>
      {children}
      {error && (
        <span className="text-[11px] text-red-500 dark:text-red-400">{error}</span>
      )}
    </div>
  );
}

function inputCls(hasError: boolean) {
  return `w-full px-3 py-2 rounded-lg text-[13px] border outline-none transition-colors
    text-gray-700 dark:text-[#7a9ab5]
    placeholder:text-gray-300 dark:placeholder:text-[#2a4a62]
    ${hasError
      ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 focus:border-red-400'
      : 'border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] focus:border-[#185FA5] dark:focus:border-[#5ba3d9]'
    }`;
}

// ── Componente principal ──────────────────────────────────────────────────────
export function ModalRegistrarEquipo({ onClose, onRegistrado }: Props) {
  const [tipos, setTipos]       = useState<TipoEquipo[]>([]);
  const [loadingTipos, setLoadingTipos] = useState(true);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const [errors, setErrors]     = useState<Partial<Record<keyof RegistrarEquipoForm, string>>>({});

  const [form, setForm] = useState<RegistrarEquipoForm>({
    tipoEquipoId:       '',
    numeroSerie:        '',
    nombreModelo:       '',
    marca:              '',
    estadoOperatividad: 'operativo',
    ubicacion:          'en_oficina',
  });

  // Cargar tipos de equipo al abrir el modal
  useEffect(() => {
    fetch(`${API}/equipos/tipos`)
      .then((r) => r.json())
      .then((data) => setTipos(Array.isArray(data) ? data : []))
      .catch(() => setError('Error al cargar tipos de equipo'))
      .finally(() => setLoadingTipos(false));
  }, []);

  const set = (k: keyof RegistrarEquipoForm, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: '' }));
    setError(null);
  };

  const validate = (): boolean => {
    const e: Partial<Record<keyof RegistrarEquipoForm, string>> = {};
    if (!form.tipoEquipoId)       e.tipoEquipoId  = 'Selecciona un tipo de equipo';
    if (!form.numeroSerie.trim()) e.numeroSerie   = 'El número de serie es obligatorio';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`${API}/equipos`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipoEquipoId:       form.tipoEquipoId,
          numeroSerie:        form.numeroSerie.trim(),
          nombreModelo:       form.nombreModelo.trim() || undefined,
          marca:              form.marca.trim() || undefined,
          estadoOperatividad: form.estadoOperatividad,
          ubicacion:          form.ubicacion,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(
          Array.isArray(data.message)
            ? data.message.join(' · ')
            : data.message ?? 'Error al registrar el equipo',
        );
      }

      onRegistrado();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error inesperado');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-lg bg-white dark:bg-[#0e1c2f] border border-black/[0.08] dark:border-white/[0.07] rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">

      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-black/[0.07] dark:border-white/[0.07]">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#185FA5]/10 dark:bg-[#185FA5]/20 flex items-center justify-center">
            <IconTool size={16} className="text-[#185FA5] dark:text-[#5ba3d9]" />
          </div>
          <div>
            <h2 className="text-[15px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
              Registrar equipo
            </h2>
            <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
              Nuevo equipo de monitoreo
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-[#3d5a72] hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
        >
          <IconX size={15} />
        </button>
      </div>

      {/* Formulario */}
      <div className="px-6 py-5 flex flex-col gap-4">

        {/* Tipo de equipo */}
        <Field label="Tipo de equipo" required error={errors.tipoEquipoId}>
          {loadingTipos ? (
            <div className="flex items-center gap-2 text-[13px] text-gray-400 dark:text-[#3d5a72] py-2">
              <IconLoader2 size={14} className="animate-spin" /> Cargando tipos...
            </div>
          ) : (
            <select
              value={form.tipoEquipoId}
              onChange={(e) => set('tipoEquipoId', e.target.value)}
              className={inputCls(!!errors.tipoEquipoId)}
            >
              <option value="">Selecciona un tipo...</option>
              {tipos.map((t) => (
                <option key={t.id} value={t.id}>{t.nombre}</option>
              ))}
            </select>
          )}
        </Field>

        {/* Número de serie */}
        <Field label="Número de serie" required error={errors.numeroSerie}>
          <input
            type="text"
            placeholder="Ej: SN-2024-0001"
            value={form.numeroSerie}
            onChange={(e) => set('numeroSerie', e.target.value)}
            className={inputCls(!!errors.numeroSerie)}
            autoFocus
          />
        </Field>

        {/* Modelo y Marca en grid */}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Modelo" error={errors.nombreModelo}>
            <input
              type="text"
              placeholder="Ej: Quest 2400"
              value={form.nombreModelo}
              onChange={(e) => set('nombreModelo', e.target.value)}
              className={inputCls(!!errors.nombreModelo)}
            />
          </Field>
          <Field label="Marca" error={errors.marca}>
            <input
              type="text"
              placeholder="Ej: 3M, Casella"
              value={form.marca}
              onChange={(e) => set('marca', e.target.value)}
              className={inputCls(!!errors.marca)}
            />
          </Field>
        </div>

        {/* Estado operatividad */}
        <Field label="Estado operativo" error={errors.estadoOperatividad}>
          <select
            value={form.estadoOperatividad}
            onChange={(e) => set('estadoOperatividad', e.target.value)}
            className={inputCls(!!errors.estadoOperatividad)}
          >
            {OPERATIVIDAD_OPTS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </Field>

        {/* Ubicación física */}
        <Field label="Ubicación" required error={errors.ubicacion}>
          <select
            value={form.ubicacion}
            onChange={(e) => set('ubicacion', e.target.value)}
            className={inputCls(!!errors.ubicacion)}
          >
            {UBICACION_OPTS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </Field>

        {/* Info de calibración */}
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/50 text-[12px] text-amber-700 dark:text-amber-400 flex items-start gap-2">
          <IconAlertTriangle size={14} className="flex-shrink-0 mt-0.5" />
          <span>
            El equipo quedará en estado <strong>Sin certificado</strong>. 
            Deberás cargar el certificado de calibración para habilitarlo operativamente.
          </span>
        </div>

        {/* Error general */}
        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[12px] text-red-600 dark:text-red-400 flex items-start gap-2">
            <IconAlertTriangle size={14} className="flex-shrink-0 mt-0.5" />
            {error}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-black/[0.07] dark:border-white/[0.07] bg-gray-50/50 dark:bg-[#0a1828]">
        <button
          onClick={onClose}
          className="px-4 py-2 rounded-lg text-[13px] text-gray-500 dark:text-[#3d5a72] hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors"
        >
          Cancelar
        </button>
        <button
          onClick={handleSubmit}
          disabled={loading || loadingTipos}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[13px] font-medium hover:bg-[#145089] transition-colors disabled:opacity-60"
        >
          {loading
            ? <><IconLoader2 size={13} className="animate-spin" /> Registrando...</>
            : <><IconDeviceFloppy size={13} /> Registrar equipo</>
          }
        </button>
      </div>
    </div>
  );
}
