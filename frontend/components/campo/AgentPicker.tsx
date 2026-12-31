'use client';

import { useMemo, useState } from 'react';
import { getAgentVisual } from './agentIcons';

export interface AgentPickerOption {
  id: string;
  nombre: string;
}

/**
 * Orden visual del listado de agentes (solo presentación; los nombres y
 * estados siguen viniendo de `options` sin modificarse). Los agentes que
 * no figuren aquí se muestran al final, en su orden original.
 */
export const ORDEN_VISUAL_AGENTES = [
  'Dosimetría',
  'Sonometría',
  'Vibración Mano Brazo',
  'Vibración Cuerpo Completo',
  'Estrés Térmico por Frío',
  'Estrés Térmico por Calor',
  'Radiación UV',
  'Iluminación',
  'Partículas Inhalables',
  'Partículas Respirables',
  'Sílice',
  'Gases',
  'COV',
  'Humos Metálicos',
  'Biológicos',
  'F. Disergonómicos',
  'F. Psicosociales',
  'Confort Térmico',
];

function rangoVisual(nombre: string): number {
  const i = ORDEN_VISUAL_AGENTES.indexOf(nombre);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
}

interface AgentPickerProps {
  value: string;
  onChange: (value: string) => void;
  options: AgentPickerOption[];
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
}

/**
 * Selector de Agente de Higiene: grid de tarjetas siempre visible,
 * numeradas según el orden del catálogo — misma estructura que el
 * selector de agentes de Cerro Verde (grid + badge de estado), pero con
 * la paleta propia de San Martín (azul) y consumiendo el catálogo de
 * agentes propio de este proyecto vía `options`.
 * Envuelve un <select> nativo oculto (preserva required/accesibilidad) y
 * reenvía la selección al mismo onChange recibido por props — no
 * contiene lógica de negocio propia.
 */
export function AgentPicker({
  value,
  onChange,
  options,
  required,
  disabled,
  className = '',
}: AgentPickerProps) {
  const [flashId, setFlashId] = useState<string | null>(null);

  const ordenadas = useMemo(
    () => [...options].sort((a, b) => rangoVisual(a.nombre) - rangoVisual(b.nombre)),
    [options],
  );

  const handleSelect = (id: string) => {
    if (disabled) return;
    setFlashId(id);
    onChange(id === value ? '' : id);
    setTimeout(() => setFlashId(null), 150);
  };

  return (
    <div className={className}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        tabIndex={-1}
        aria-hidden="true"
        className="absolute h-px w-px overflow-hidden opacity-0"
      >
        <option value="" />
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nombre}
          </option>
        ))}
      </select>

      {ordenadas.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] px-4 py-6 text-center text-sm text-gray-400 dark:text-project-muted">
          Sin agentes disponibles.
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
          {ordenadas.map((o, i) => {
            const isSelected = o.id === value;
            const isFlashing = flashId === o.id;
            const numero = i + 1;
            const { Icon, color } = getAgentVisual(o.nombre, i);
            return (
              <button
                key={o.id}
                type="button"
                disabled={disabled}
                onClick={() => handleSelect(o.id)}
                className={`relative flex min-h-[112px] flex-col items-center justify-center gap-2 rounded-xl border p-3 text-center transition-all duration-150 animate-agent-card-in disabled:opacity-60 disabled:cursor-not-allowed ${
                  isFlashing
                    ? 'border-project bg-project/10 scale-[0.97]'
                    : isSelected
                      ? 'border-project bg-project/10 ring-2 ring-project/30 shadow-[0_6px_20px_color-mix(in_srgb,_var(--lg-primary)_22%,_transparent)] dark:bg-project/10'
                      : 'border-slate-200/80 bg-gradient-to-b from-white to-slate-50/60 hover:-translate-y-1 hover:border-project/40 hover:shadow-[0_8px_24px_color-mix(in_srgb,_var(--lg-primary)_14%,_transparent)] dark:border-white/10 dark:from-project-panel dark:to-project-panel'
                }`}
              >
                <span className="absolute left-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 text-[10px] font-bold tabular-nums text-[#64748B] dark:bg-white/10 dark:text-slate-300">
                  {numero}
                </span>
                {isSelected && (
                  <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-project text-[10px] font-bold text-on-project shadow-sm">
                    ✓
                  </span>
                )}
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-xl p-2 shadow-md ${isSelected ? 'ring-2 ring-white/50' : ''}`}
                  style={{ backgroundColor: color }}
                >
                  <Icon />
                </span>
                <span className={`text-[13px] leading-tight text-[#1E3A5F] dark:text-project-label ${isSelected ? 'font-bold' : 'font-semibold'}`}>
                  {o.nombre}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-100 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:border-emerald-800/40 dark:bg-emerald-900/30 dark:text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Disponible
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
