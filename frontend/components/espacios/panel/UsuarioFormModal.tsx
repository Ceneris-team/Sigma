'use client';

import { useState } from 'react';
import { ROL_LABEL } from '@/modules/espacios/constants';
import type { CrearUsuarioEspacioInput, RolUsuarioEspacio } from '@/modules/espacios/types';
import { GlassButton } from '../ui/GlassButton';
import { GlassField, GlassInput } from '../ui/GlassInput';
import { GlassModal } from '../ui/GlassModal';

interface UsuarioFormModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: CrearUsuarioEspacioInput) => Promise<unknown>;
}

const ESTADO_INICIAL: CrearUsuarioEspacioInput = {
  nombre: '',
  email: '',
  contrasena: '',
  rol: 'monitorista',
};

export function UsuarioFormModal({ open, onClose, onCreate }: UsuarioFormModalProps) {
  const [form, setForm] = useState(ESTADO_INICIAL);
  const [saving, setSaving] = useState(false);

  function handleClose() {
    setForm(ESTADO_INICIAL);
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.nombre.trim() || !form.email.trim()) return;
    setSaving(true);
    try {
      await onCreate(form);
      handleClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <GlassModal open={open} onClose={handleClose} title="Nuevo usuario">
      <form className="space-y-6" onSubmit={handleSubmit}>
        <GlassField label="Nombre completo">
          <GlassInput
            value={form.nombre}
            onChange={(e) => setForm((p) => ({ ...p, nombre: e.target.value }))}
            placeholder="Ej. María López"
            required
          />
        </GlassField>
        <GlassField label="Email">
          <GlassInput
            type="email"
            value={form.email}
            onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
            placeholder="maria.lopez@sigma.com"
            required
          />
        </GlassField>
        <GlassField label="Contraseña">
          <GlassInput
            type="password"
            value={form.contrasena}
            onChange={(e) => setForm((p) => ({ ...p, contrasena: e.target.value }))}
            placeholder="Contraseña"
            required
          />
        </GlassField>
        <GlassField label="Rol">
          <div className="flex gap-2">
            {(Object.keys(ROL_LABEL) as RolUsuarioEspacio[]).map((rol) => (
              <button
                type="button"
                key={rol}
                onClick={() => setForm((p) => ({ ...p, rol }))}
                className={`px-4 py-2 rounded-lg text-sm flex-1 transition-colors ${
                  form.rol === rol
                    ? 'bg-[var(--lg-primary)]/10 border border-[var(--lg-primary)]/30 text-[var(--lg-primary)]'
                    : 'bg-white/5 border border-white/10 text-[var(--lg-on-surface-variant)] hover:border-white/30'
                }`}
              >
                {ROL_LABEL[rol]}
              </button>
            ))}
          </div>
        </GlassField>
        <GlassButton type="submit" className="w-full" disabled={saving}>
          {saving ? 'Guardando…' : 'Añadir usuario'}
        </GlassButton>
      </form>
    </GlassModal>
  );
}
