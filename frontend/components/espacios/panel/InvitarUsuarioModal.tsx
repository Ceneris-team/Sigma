'use client';

import { useState, type FormEvent } from 'react';
import { invitarUsuarioEspacio } from '@/modules/espacios/api';
import { ROL_LABEL } from '@/modules/espacios/constants';
import { GlassButton } from '../ui/GlassButton';
import { GlassInput, GlassLabel } from '../ui/GlassInput';
import { GlassModal } from '../ui/GlassModal';

const ROLES = ['administrador', 'lider', 'supervisor', 'gabinete', 'monitorista', 'aprobador_firmante'] as const;

export function InvitarUsuarioModal({
  espacioId,
  onClose,
  onSent,
}: {
  espacioId: string;
  onClose: () => void;
  onSent: (email: string) => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (enviando) return;
    const form = new FormData(e.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const rol = ROLES.find((opcion) => opcion === form.get('rol'));
    if (!rol) return;

    setEnviando(true);
    setError(null);
    try {
      await invitarUsuarioEspacio(espacioId, { email, rol });
      onSent(email);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar la invitación');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <GlassModal open onClose={() => { if (!enviando) onClose(); }} title="Invitar usuario">
      <form className="space-y-5" onSubmit={enviar} aria-busy={enviando}>
        <p className="text-sm text-[var(--lg-on-surface-variant)]">
          El enlace de invitación vence en 72 horas y se puede usar una vez.
        </p>
        {error && <p role="alert" className="text-sm text-[var(--lg-error)]">{error}</p>}
        <div>
          <GlassLabel htmlFor="invitacion-email">Correo electrónico</GlassLabel>
          <GlassInput id="invitacion-email" name="email" type="email" maxLength={150} required />
        </div>
        <div>
          <GlassLabel htmlFor="invitacion-rol">Rol</GlassLabel>
          <select
            id="invitacion-rol"
            name="rol"
            defaultValue=""
            required
            className="w-full rounded-md border border-white/10 bg-[var(--lg-surface-container)] px-4 py-3 text-[var(--lg-on-surface)]"
          >
            <option value="" disabled>Seleccionar rol</option>
            {ROLES.map((rol) => <option key={rol} value={rol}>{ROL_LABEL[rol]}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <GlassButton type="button" variant="ghost" disabled={enviando} onClick={onClose}>Cancelar</GlassButton>
          <GlassButton type="submit" disabled={enviando}>
            {enviando ? 'Enviando…' : 'Enviar invitación'}
          </GlassButton>
        </div>
      </form>
    </GlassModal>
  );
}
