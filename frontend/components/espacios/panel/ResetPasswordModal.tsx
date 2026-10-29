'use client';

import { useState } from 'react';
import { IconEye, IconEyeOff } from '@tabler/icons-react';
import type { UsuarioEspacio } from '@/modules/espacios/types';
import { GlassButton } from '../ui/GlassButton';
import { GlassField, GlassInput } from '../ui/GlassInput';
import { GlassModal } from '../ui/GlassModal';

interface ResetPasswordModalProps {
  open: boolean;
  usuario: UsuarioEspacio | null;
  onClose: () => void;
  onReset: (usuarioId: string, contrasena: string) => Promise<unknown>;
}

export function ResetPasswordModal({ open, usuario, onClose, onReset }: ResetPasswordModalProps) {
  const [contrasena, setContrasena] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [verContrasena, setVerContrasena] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleClose() {
    setContrasena('');
    setConfirmar('');
    setVerContrasena(false);
    setError(null);
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (contrasena.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (contrasena !== confirmar) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setSaving(true);
    try {
      await onReset(usuario!.id, contrasena);
      handleClose();
    } catch {
      setError('No se pudo restablecer la contraseña. Intenta nuevamente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <GlassModal open={open} onClose={handleClose} title="Restablecer contraseña" tone="warning">
      {usuario && (
        <p className="text-sm text-[var(--lg-on-surface-variant)] mb-6">
          Nueva contraseña para{' '}
          <span className="text-[var(--lg-on-surface)] font-medium">{usuario.nombre}</span>
        </p>
      )}
      <form className="space-y-5" onSubmit={handleSubmit}>
        <GlassField label="Nueva contraseña">
          <div className="relative">
            <GlassInput
              type={verContrasena ? 'text' : 'password'}
              value={contrasena}
              onChange={(e) => setContrasena(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              className="pr-12"
              required
            />
            <button
              type="button"
              onClick={() => setVerContrasena((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors"
              tabIndex={-1}
            >
              {verContrasena ? <IconEyeOff size={18} /> : <IconEye size={18} />}
            </button>
          </div>
        </GlassField>
        <GlassField label="Confirmar contraseña">
          <GlassInput
            type={verContrasena ? 'text' : 'password'}
            value={confirmar}
            onChange={(e) => setConfirmar(e.target.value)}
            placeholder="Repite la contraseña"
            required
          />
        </GlassField>
        {error && (
          <p className="text-sm text-[var(--lg-error)]">{error}</p>
        )}
        <div className="flex gap-3 pt-1">
          <GlassButton variant="ghost" type="button" className="flex-1" onClick={handleClose}>
            Cancelar
          </GlassButton>
          <GlassButton type="submit" className="flex-1" disabled={saving}>
            {saving ? 'Guardando…' : 'Restablecer'}
          </GlassButton>
        </div>
      </form>
    </GlassModal>
  );
}
