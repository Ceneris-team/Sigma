'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { IconArrowLeft, IconClipboardPlus } from '@tabler/icons-react';

export default function InicioCerroVerdePage() {
  const router = useRouter();

  return (
    <div className="min-h-screen w-full flex flex-col">
      <header className="h-16 flex items-center justify-between px-6 bg-[var(--lg-surface)]/50 backdrop-blur-xl border-b border-white/5">
        <button
          onClick={() => router.push('/seleccionar-espacio')}
          className="flex items-center gap-2 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors text-sm"
        >
          <IconArrowLeft size={18} />
          Volver
        </button>
        <span className="font-bold text-xl text-[var(--lg-primary)] tracking-tight">
          Proyecto Cerro Verde
        </span>
      </header>

      <main className="flex-1 p-8">
        <h1 className="text-2xl font-semibold text-[var(--lg-on-surface)] mb-1">Inicio</h1>
        <p className="text-sm text-[var(--lg-on-surface-variant)] mb-8">
          Resumen operativo — Proyecto Cerro Verde
        </p>

        <Link
          href="/inicioCV/nueva-ficha"
          className="glass-card rounded-xl p-6 flex items-center gap-4 max-w-md hover:scale-[1.02] transition-transform group"
        >
          <div
            className="w-12 h-12 rounded-lg flex items-center justify-center shrink-0"
            style={{
              border: '1px solid rgba(255, 225, 108, 0.5)',
              color: 'rgb(255, 225, 108)',
              boxShadow: '0 0 10px rgba(255, 225, 108, 0.4)',
            }}
          >
            <IconClipboardPlus size={24} />
          </div>
          <div>
            <h2 className="text-base font-medium text-[var(--lg-on-surface)]">Generar nueva ficha</h2>
            <p className="text-xs text-[var(--lg-on-surface-variant)] mt-0.5">
              Registrar una ficha de campo para Cerro Verde
            </p>
          </div>
        </Link>
      </main>
    </div>
  );
}
