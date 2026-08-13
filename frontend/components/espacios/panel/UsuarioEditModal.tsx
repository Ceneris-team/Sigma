'use client';

import { useState } from 'react';
import type { EditarUsuarioEspacioInput, UsuarioEspacio } from '@/modules/espacios/types';
import { GlassButton } from '../ui/GlassButton';
import { GlassField, GlassInput } from '../ui/GlassInput';
import { GlassModal } from '../ui/GlassModal';
import { PersonalVinculableSelect } from './PersonalVinculableSelect';

interface UsuarioEditModalProps {
  open: boolean;
  usuario: UsuarioEspacio | null;
  onClose: () => void;
  onEdit: (usuarioId: string, input: EditarUsuarioEspacioInput) => Promise<unknown>;
}

export function UsuarioEditModal({ open, usuario, onClose, onEdit }: UsuarioEditModalProps) {
  const [form, setForm] = useState({
    apellidos: '',
    nombres: '',
    email: '',
    personalId: null as string | null,
    personalNombre: null as string | null,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usuarioPrevio, setUsuarioPrevio] = useState<UsuarioEspacio | null>(null);

  if (usuario !== usuarioPrevio) {
    setUsuarioPrevio(usuario);
    setError(null);
    if (usuario) {
      setForm({
        apellidos: usuario.apellidos ?? '',
        nombres: usuario.nombres ?? '',
        email: usuario.email,
        personalId: usuario.personalId ?? null,
        personalNombre: usuario.personalNombre ?? null,
      });
    }
  }

  // El monitorista es quien firma fichas de campo: sin ficha de planilla no se
  // le puede asignar al equipo de un proyecto, así que aquí también es obligatoria.
  const requierePersonal = usuario?.rol === 'monitorista';
  const faltaPersonal = requierePersonal && !form.personalId;

  function handleClose() {
    setError(null);
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.apellidos.trim() || !form.nombres.trim() || !form.email.trim()) return;
    if (faltaPersonal) return;
    setSaving(true);
    setError(null);
    try {
      await onEdit(usuario!.id, {
        apellidos: form.apellidos,
        nombres: form.nombres,
        email: form.email,
        personalId: form.personalId,
      });
      handleClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo editar el usuario');
    } finally {
      setSaving(false);
    }
  }

  return (
    <GlassModal open={open} onClose={handleClose} title="Editar usuario">
      <form className="space-y-6" onSubmit={handleSubmit}>
        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}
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
        {requierePersonal && (
          <GlassField label="Trabajador de planilla">
            <PersonalVinculableSelect
              value={form.personalId}
              valueLabel={form.personalNombre}
              disabled={saving}
              onChange={(personalId, personalNombre) =>
                setForm((p) => ({ ...p, personalId, personalNombre }))
              }
            />
            <p className="mt-2 text-xs text-[var(--lg-on-surface-variant)]">
              Obligatorio para monitoristas: es lo que permite asignarlo al equipo de un proyecto
              desde Cronograma. Si no aparece, regístrelo antes en Personal → Ver personal →
              Importar Excel.
            </p>
          </GlassField>
        )}
        <GlassButton type="submit" className="w-full" disabled={saving || faltaPersonal}>
          {saving ? 'Guardando…' : 'Guardar cambios'}
        </GlassButton>
      </form>
    </GlassModal>
  );
}
