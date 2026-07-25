'use client';

import { useState } from 'react';
import type { EditarUsuarioEspacioInput, UsuarioEspacio } from '@/modules/espacios/types';
import { GlassButton } from '../ui/GlassButton';
import { GlassField, GlassInput } from '../ui/GlassInput';
import { GlassModal } from '../ui/GlassModal';

interface UsuarioEditModalProps {
  open: boolean;
  usuario: UsuarioEspacio | null;
  onClose: () => void;
  onEdit: (usuarioId: string, input: EditarUsuarioEspacioInput) => Promise<unknown>;
}

export function UsuarioEditModal({ open, usuario, onClose, onEdit }: UsuarioEditModalProps) {
  const [form, setForm] = useState<EditarUsuarioEspacioInput>({ apellidos: '', nombres: '', email: '' });
  const [saving, setSaving] = useState(false);
  const [usuarioPrevio, setUsuarioPrevio] = useState<UsuarioEspacio | null>(null);

  if (usuario !== usuarioPrevio) {
    setUsuarioPrevio(usuario);
    if (usuario) {
      setForm({ apellidos: usuario.apellidos ?? '', nombres: usuario.nombres ?? '', email: usuario.email });
    }
  }

  function handleClose() {
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.apellidos.trim() || !form.nombres.trim() || !form.email.trim()) return;
    setSaving(true);
    try {
      await onEdit(usuario!.id, form);
      handleClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <GlassModal open={open} onClose={handleClose} title="Editar usuario">
      <form className="space-y-6" onSubmit={handleSubmit}>
        <GlassField label="Apellidos">
          <GlassInput
            value={form.apellidos}
            onChange={(e) => setForm((p) => ({ ...p, apellidos: e.target.value }))}
            placeholder="Ej. López García"
            required
          />
        </GlassField>
        <GlassField label="Nombres">
          <GlassInput
            value={form.nombres}
            onChange={(e) => setForm((p) => ({ ...p, nombres: e.target.value }))}
            placeholder="Ej. María"
            required
          />
        </GlassField>
        <GlassField label="Email">
          <GlassInput
            type="email"
            value={form.email}
            onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
            placeholder="maria.lopez@sigma.pe"
            required
          />
        </GlassField>
        <GlassButton type="submit" className="w-full" disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar cambios'}
        </GlassButton>
      </form>
    </GlassModal>
  );
}
