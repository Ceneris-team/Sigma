'use client';

import { useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '@/lib/api';
import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import { ESTADOS_DISPONIBLES, ESTADO_LABEL } from '@/modules/espacios/constants';
import type { EstadoEspacio } from '@/modules/espacios/types';
import { GlassButton } from '../../ui/GlassButton';
import { GlassCard } from '../../ui/GlassCard';
import { GlassField } from '../../ui/GlassInput';

const TOAST_DURATION_MS = 3000;

type Toast = { type: 'success' | 'error'; message: string };

export function ConfiguracionTab() {
  const { espacio, actualizar } = useEspacioContext();
  const [imagenUrl, setImagenUrl] = useState<string | null>(espacio.imagenUrl ?? null);
  const [estado, setEstado] = useState<EstadoEspacio>(espacio.estado);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImagenUrl(reader.result as string);
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await actualizar({ imagenUrl, estado });
      setToast({ type: 'success', message: 'Cambios aplicados correctamente' });
    } catch (err) {
      setToast({ type: 'error', message: getErrorMessage(err, 'No se pudieron guardar los cambios') });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto w-full px-4">
      <header className="mb-8">
        <p className="text-xs font-semibold text-[var(--lg-primary)] mb-1 tracking-widest uppercase">
          {espacio.nombre}
        </p>
        <h2 className="text-4xl font-bold text-[var(--lg-on-surface)] leading-none">Configuración</h2>
      </header>

      <GlassCard className="max-w-xl">
        <form className="space-y-6" onSubmit={handleSubmit}>
          <GlassField label="Ícono del proyecto">
            <div className="flex flex-col gap-3 py-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="relative w-full aspect-video rounded-xl overflow-hidden border border-white/10 bg-white/5 shadow-lg cursor-pointer flex items-center justify-center hover:border-[var(--lg-primary-fixed-dim)]/60 hover:shadow-xl transition-all duration-300 group"
              >
                {imagenUrl ? (
                  <img
                    src={imagenUrl}
                    alt={espacio.nombre}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-[var(--lg-on-surface-variant)]">
                    <span className="material-symbols-outlined text-4xl">add_photo_alternate</span>
                    <span className="text-sm">Subir imagen de portada</span>
                  </div>
                )}
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center gap-2">
                  <span className="material-symbols-outlined text-xl text-white">edit</span>
                  <span className="text-sm font-medium text-white">Cambiar imagen</span>
                </div>
              </button>
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
              <p className="text-xs text-[var(--lg-on-surface-variant)] text-center">
                Se mostrará como portada en la tarjeta del proyecto.
              </p>
            </div>
          </GlassField>

          <GlassField label="Estado del proyecto">
            <select
              value={estado}
              onChange={(e) => setEstado(e.target.value as EstadoEspacio)}
              className="w-full bg-white/5 border-b border-white/10 rounded-t-md px-4 py-3 text-[var(--lg-on-surface)] focus:outline-none focus:border-[var(--lg-primary-fixed-dim)] focus:bg-white/10 transition-colors text-base"
            >
              {ESTADOS_DISPONIBLES.map((valor) => (
                <option
                  key={valor}
                  value={valor}
                  className="bg-[var(--lg-surface-container-high)] text-[var(--lg-on-surface)]"
                >
                  {ESTADO_LABEL[valor]}
                </option>
              ))}
            </select>
          </GlassField>

          <GlassButton type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar cambios'}
          </GlassButton>
        </form>
      </GlassCard>

      <div
        role="status"
        aria-live="polite"
        className={`fixed top-24 right-6 z-50 flex items-center gap-3 rounded-xl border px-4 py-3 shadow-2xl transition-all duration-300 ease-out bg-[var(--lg-surface-container-high)] ${
          toast?.type === 'error' ? 'border-red-500/30' : 'border-[var(--lg-primary)]/30'
        } ${toast ? 'opacity-100 translate-y-0' : 'pointer-events-none opacity-0 -translate-y-2'}`}
      >
        {toast?.type === 'error' ? (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-500/20 text-red-400">
            <span className="material-symbols-outlined text-base">close</span>
          </span>
        ) : (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
            <span className="material-symbols-outlined text-base">check</span>
          </span>
        )}
        <span className="text-sm font-medium text-[var(--lg-on-surface)]">{toast?.message}</span>
      </div>
    </div>
  );
}
