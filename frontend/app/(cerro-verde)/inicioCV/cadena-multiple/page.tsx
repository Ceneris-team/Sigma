'use client';

import { IconLink } from '@tabler/icons-react';

const CV_ACCENT = 'rgb(255, 225, 108)';

export default function CadenaMultipleCerroVerdePage() {
  return (
    <div className="mx-auto w-full max-w-4xl flex flex-col gap-8">
      {/* Hero */}
      <div className="flex items-start gap-4">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            border: '1px solid rgba(255, 225, 108, 0.45)',
            color: CV_ACCENT,
            boxShadow: '0 0 24px rgba(255, 225, 108, 0.25)',
            background: 'rgba(255, 225, 108, 0.06)',
          }}
        >
          <IconLink size={26} />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
            Cadena múltiple
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
            Generación de cadenas de custodia para varias muestras — Cerro Verde
          </p>
        </div>
      </div>

      <section className="glass-card rounded-2xl p-8 flex flex-col items-center justify-center text-center gap-3 min-h-[220px]">
        <span
          className="flex h-12 w-12 items-center justify-center rounded-xl"
          style={{
            color: CV_ACCENT,
            background: 'rgba(255, 225, 108, 0.10)',
            border: '1px solid rgba(255, 225, 108, 0.30)',
          }}
        >
          <IconLink size={22} />
        </span>
        <p className="text-sm font-medium text-[var(--lg-on-surface)]">
          Módulo en construcción
        </p>
        <p className="text-[13px] text-[var(--lg-on-surface-variant)] max-w-md">
          La cadena de custodia múltiple para Cerro Verde se habilitará próximamente,
          siguiendo el mismo flujo que San Martín una vez definido el alcance por agente.
        </p>
      </section>
    </div>
  );
}
