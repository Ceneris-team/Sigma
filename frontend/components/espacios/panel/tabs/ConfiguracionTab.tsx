'use client';

import { useRef, useState } from 'react';
import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import { ESTADOS_DISPONIBLES, ESTADO_LABEL } from '@/modules/espacios/constants';
import type { EstadoEspacio } from '@/modules/espacios/types';
import { GlassButton } from '../../ui/GlassButton';
import { GlassCard } from '../../ui/GlassCard';
import { GlassField } from '../../ui/GlassInput';

export function ConfiguracionTab() {
  const { espacio, actualizar } = useEspacioContext();
  const [imagenUrl, setImagenUrl] = useState<string | null>(espacio.imagenUrl ?? null);
  const [estado, setEstado] = useState<EstadoEspacio>(espacio.estado);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImagenUrl(reader.result as string);
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await actualizar({ imagenUrl, estado });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <header className="mb-8">
        <p className="text-xs font-semibold text-[var(--lg-primary)] mb-1 tracking-widest uppercase">
          {espacio.nombre}
        </p>
        <h2 className="text-4xl font-bold text-[var(--lg-on-surface)] leading-none">Configuración</h2>
      </header>

      <GlassCard className="max-w-xl">
        <form className="space-y-6" onSubmit={handleSubmit}>
          <GlassField label="Ícono del proyecto">
            <div className="flex flex-col items-center gap-3 py-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="relative w-28 h-28 rounded-full overflow-hidden border-2 border-dashed border-white/15 bg-white/5 flex items-center justify-center hover:border-[var(--lg-primary-fixed-dim)] transition-colors group"
              >
                {imagenUrl ? (
                  <img src={imagenUrl} alt={espacio.nombre} className="w-full h-full object-cover" />
                ) : (
                  <span className="material-symbols-outlined text-4xl text-[var(--lg-on-surface-variant)]">
                    add_photo_alternate
                  </span>
                )}
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <span className="material-symbols-outlined text-2xl text-white">edit</span>
                </div>
              </button>
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
              <p className="text-xs text-[var(--lg-on-surface-variant)] text-center">
                Se mostrará centrado en la tarjeta del proyecto.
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
    </div>
  );
}
