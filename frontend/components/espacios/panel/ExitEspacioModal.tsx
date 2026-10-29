'use client';

import { GlassButton } from '../ui/GlassButton';
import { GlassModal } from '../ui/GlassModal';

interface ExitEspacioModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  nombreEspacio: string;
}

export function ExitEspacioModal({ open, onClose, onConfirm, nombreEspacio }: ExitEspacioModalProps) {
  return (
    <GlassModal open={open} onClose={onClose} title="Salir del proyecto" tone="warning">
      <p className="text-sm text-[var(--lg-on-surface-variant)] mb-8">
        Vas a salir de <span className="text-[var(--lg-on-surface)] font-medium">{nombreEspacio}</span> y
        volver al selector de proyectos. Podrás volver a entrar cuando quieras.
      </p>
      <div className="flex gap-3">
        <GlassButton variant="danger" type="button" className="flex-1" onClick={onConfirm}>
          Salir del proyecto
        </GlassButton>
        <GlassButton variant="ghost" type="button" className="flex-1" onClick={onClose}>
          Cancelar
        </GlassButton>
      </div>
    </GlassModal>
  );
}
