'use client';

import type { UsuarioEspacio } from '@/modules/espacios/types';
import { GlassButton } from '../ui/GlassButton';
import { GlassModal } from '../ui/GlassModal';

interface EliminarUsuarioModalProps {
  open: boolean;
  usuario: UsuarioEspacio | null;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export function EliminarUsuarioModal({ open, usuario, onClose, onConfirm }: EliminarUsuarioModalProps) {
  const bajaLogica = usuario?.rol === 'monitorista' || usuario?.rol === 'supervisor';
  async function handleConfirm() {
    await onConfirm();
    onClose();
  }

  return (
    <GlassModal open={open} onClose={onClose} title={bajaLogica ? 'Desactivar usuario' : 'Eliminar usuario'} tone="danger">
      <p className="text-sm text-[var(--lg-on-surface-variant)] mb-8">
        ¿Deseas {bajaLogica ? 'desactivar' : 'eliminar'} a{' '}
        <span className="text-[var(--lg-on-surface)] font-medium">{usuario?.nombre}</span>?{' '}
        {bajaLogica ? 'Sus fichas y referencias se conservarán.' : 'Esta acción es permanente.'}
      </p>
      <div className="flex gap-3">
        <GlassButton variant="ghost" type="button" className="flex-1" onClick={onClose}>
          Cancelar
        </GlassButton>
        <GlassButton variant="danger" type="button" className="flex-1" onClick={handleConfirm}>
          {bajaLogica ? 'Desactivar' : 'Eliminar'}
        </GlassButton>
      </div>
    </GlassModal>
  );
}
