'use client';

import { useState } from 'react';
import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import { GlassButton } from '../../ui/GlassButton';
import { GlassCard } from '../../ui/GlassCard';
import { GlassField, GlassInput } from '../../ui/GlassInput';

export function ConfiguracionTab() {
  const { espacio, actualizar } = useEspacioContext();
  const [imagenUrl, setImagenUrl] = useState(espacio.imagenUrl ?? '');
  const [ubicacion, setUbicacion] = useState(espacio.ubicacion ?? '');
  const [responsable, setResponsable] = useState(espacio.responsable ?? '');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await actualizar({
        imagenUrl: imagenUrl.trim() || null,
        ubicacion: ubicacion.trim() || null,
        responsable: responsable.trim() || null,
      });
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
          <GlassField label="URL de imagen de portada">
            <GlassInput
              value={imagenUrl}
              onChange={(e) => setImagenUrl(e.target.value)}
              placeholder="https://…"
            />
          </GlassField>
          <GlassField label="Ubicación">
            <GlassInput value={ubicacion} onChange={(e) => setUbicacion(e.target.value)} placeholder="Región, sector" />
          </GlassField>
          <GlassField label="Responsable principal">
            <GlassInput
              value={responsable}
              onChange={(e) => setResponsable(e.target.value)}
              placeholder="Nombre del responsable"
            />
          </GlassField>
          <GlassButton type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar cambios'}
          </GlassButton>
        </form>
      </GlassCard>
    </div>
  );
}
