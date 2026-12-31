'use client';

import { IconLink } from '@tabler/icons-react';

const PLANTILLA_ACCENT = 'var(--lg-primary)';

export default function CadenaMultiplePage() {
  return (
    <div className="mx-auto w-full max-w-4xl flex flex-col gap-8">
      {/* Hero */}
      <div className="flex items-start gap-4">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            border: '1px solid color-mix(in srgb, var(--lg-primary) 45%, transparent)',
            color: PLANTILLA_ACCENT,
            boxShadow: '0 0 24px color-mix(in srgb, var(--lg-primary) 25%, transparent)',
            background: 'color-mix(in srgb, var(--lg-primary) 6%, transparent)',
          }}
        >
          <IconLink size={26} />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold text-[var(--lg-on-surface)] leading-tight">
            Cadena múltiple
          </h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mt-1">
            Generación de cadenas de custodia para varias muestras
          </p>
        </div>
      </div>

      <section className="glass-card rounded-2xl p-8 flex flex-col items-center justify-center text-center gap-3 min-h-[220px]">
        <span
          className="flex h-12 w-12 items-center justify-center rounded-xl"
          style={{
            color: PLANTILLA_ACCENT,
            background: 'color-mix(in srgb, var(--lg-primary) 10%, transparent)',
            border: '1px solid color-mix(in srgb, var(--lg-primary) 30%, transparent)',
          }}
        >
          <IconLink size={22} />
        </span>
        <p className="text-sm font-medium text-[var(--lg-on-surface)]">
          Módulo en construcción
        </p>
        <p className="text-[13px] text-[var(--lg-on-surface-variant)] max-w-md">
          La cadena de custodia múltiple se habilitará próximamente,
          siguiendo el mismo flujo que San Martín una vez definido el alcance por agente.
        </p>
      </section>
    </div>
  );
}
