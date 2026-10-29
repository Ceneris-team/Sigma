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
  async function handleConfirm() {
    await onConfirm();
    onClose();
  }

  return (
    <GlassModal open={open} onClose={onClose} title="Eliminar usuario" tone="danger">
      <p className="text-sm text-[var(--lg-on-surface-variant)] mb-8">
        ¿Estás seguro de que deseas eliminar a{' '}
        <span className="text-[var(--lg-on-surface)] font-medium">{usuario?.nombre}</span>? Esta
        acción no se puede deshacer.
      </p>
      <div className="flex gap-3">
        <GlassButton variant="ghost" type="button" className="flex-1" onClick={onClose}>
          Cancelar
        </GlassButton>
        <GlassButton variant="danger" type="button" className="flex-1" onClick={handleConfirm}>
          Eliminar
        </GlassButton>
      </div>
    </GlassModal>
  );
}
