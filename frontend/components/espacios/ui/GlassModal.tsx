'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import './dialog.css';

interface GlassModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  maxWidthClassName?: string;
  tone?: 'neutral' | 'danger' | 'warning' | 'info' | 'success';
}

// SS-278 (OBS-168): los modales abiertos, del más antiguo al más reciente. Escape
// cierra solo el de arriba y no todos los apilados a la vez.
const modalesAbiertos: symbol[] = [];

export function GlassModal({ open, onClose, title, children, maxWidthClassName = 'max-w-md', tone = 'neutral' }: GlassModalProps) {
  const dialogoRef = useRef<HTMLDivElement>(null);
  // onClose suele ser una función nueva en cada render; así el efecto no se
  // repite (y no devuelve el foco) mientras el modal sigue abierto.
  const alCerrar = useRef(onClose);
  useEffect(() => {
    alCerrar.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const id = Symbol('modal');
    modalesAbiertos.push(id);
    // Al cerrar, el foco vuelve al elemento que abrió el modal.
    const origen = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialogo = dialogoRef.current;
    if (dialogo && !dialogo.contains(document.activeElement)) dialogo.focus();
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || modalesAbiertos[modalesAbiertos.length - 1] !== id) return;
      e.preventDefault();
      alCerrar.current();
    };
    document.addEventListener('keydown', alPulsar);
    return () => {
      document.removeEventListener('keydown', alPulsar);
      const i = modalesAbiertos.indexOf(id);
      if (i >= 0) modalesAbiertos.splice(i, 1);
      if (origen?.isConnected) origen.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[500] flex items-center justify-center bg-black/60 backdrop-blur-sm transition-opacity duration-300"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogoRef} tabIndex={-1}
        role="dialog" aria-modal="true" aria-label={title} data-tone={tone}
        className={`sigma-dialog w-full ${maxWidthClassName} mx-4 border rounded-xl shadow-2xl relative overflow-hidden max-h-[90vh] overflow-y-auto focus:outline-none`}
      >
        <div className="absolute -top-32 -left-32 w-64 h-64 bg-[var(--lg-primary-fixed-dim)]/20 rounded-full blur-[80px] pointer-events-none" />
        <div className="p-8 relative z-10">
          <div className="flex justify-between items-center mb-8">
            <h2 className="text-2xl font-semibold text-[var(--lg-primary)]">{title}</h2>
            <button
              className="text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-primary)] transition-colors"
              onClick={onClose}
              aria-label="Cerrar"
            >
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
