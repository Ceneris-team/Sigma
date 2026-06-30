import { ICONOS_DISPONIBLES } from '@/modules/espacios/constants';
import type { IconoEspacio } from '@/modules/espacios/types';

interface IconPickerProps {
  value: IconoEspacio;
  onChange: (icono: IconoEspacio) => void;
}

export function IconPicker({ value, onChange }: IconPickerProps) {
  return (
    <div className="grid grid-cols-4 gap-4">
      {ICONOS_DISPONIBLES.map((icono) => {
        const selected = icono === value;
        return (
          <button
            type="button"
            key={icono}
            onClick={() => onChange(icono)}
            className={`aspect-square rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
              selected
                ? 'border border-[var(--lg-primary-fixed-dim)] bg-[var(--lg-primary-fixed-dim)]/10 text-[var(--lg-primary-fixed-dim)]'
                : 'border border-white/10 bg-white/5 hover:border-white/30 text-[var(--lg-on-surface-variant)]'
            }`}
          >
            <span className="material-symbols-outlined">{icono}</span>
          </button>
        );
      })}
    </div>
  );
}
