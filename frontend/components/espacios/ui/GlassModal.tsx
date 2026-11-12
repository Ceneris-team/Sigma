'use client';

import type { ReactNode } from 'react';
import './dialog.css';

interface GlassModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  maxWidthClassName?: string;
  tone?: 'neutral' | 'danger' | 'warning' | 'info' | 'success';
}

export function GlassModal({ open, onClose, title, children, maxWidthClassName = 'max-w-md', tone = 'neutral' }: GlassModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[500] flex items-center justify-center bg-black/60 backdrop-blur-sm transition-opacity duration-300"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog" aria-modal="true" aria-label={title} data-tone={tone}
        className={`sigma-dialog w-full ${maxWidthClassName} mx-4 border rounded-xl shadow-2xl relative overflow-hidden max-h-[90vh] overflow-y-auto`}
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
