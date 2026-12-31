'use client';

import { useEffect, useRef, useState } from 'react';

export interface CustomSelectOption {
  value: string;
  label: string;
}

/** Opción de acción fija al pie del desplegable (p. ej. "Crear nuevo…").
 *  No es un valor seleccionable: no entra al <select> nativo ni a `onChange`. */
export interface CustomSelectAction {
  label: string;
  onSelect: () => void;
  /** Texto cuando no hay opciones (reemplaza "Sin opciones disponibles"). */
  textoVacio?: string;
}

interface CustomSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: CustomSelectOption[];
  placeholder?: string;
  required?: boolean;
  form?: string;
  disabled?: boolean;
  className?: string;
  action?: CustomSelectAction;
}

/**
 * Select estilizado puramente visual. Envuelve un <select> nativo oculto
 * (mismo value/onChange/required/form) para preservar validación HTML5 y
 * accesibilidad; la lista desplegable visible es decorativa y reenvía la
 * selección al mismo onChange recibido por props.
 */
export function CustomSelect({
  value,
  onChange,
  options,
  placeholder = 'Seleccionar...',
  required,
  form,
  disabled,
  className = '',
  action,
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selected = options.find((o) => o.value === value);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        form={form}
        tabIndex={-1}
        aria-hidden="true"
        className="absolute inset-0 h-full w-full opacity-0 pointer-events-none"
      >
        <option value="" />
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>

      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={`w-full flex items-center justify-between border-[1.5px] rounded-xl px-4 h-12 text-sm bg-white dark:bg-project-input/50 transition-all duration-200 outline-none ${
          open
            ? 'border-project shadow-[0_0_0_3px_color-mix(in_srgb,_var(--lg-primary)_15%,_transparent)]'
            : 'border-[#CBD5E1] dark:border-white/10 hover:border-project/50'
        } text-gray-800 dark:text-white disabled:opacity-60 disabled:cursor-not-allowed`}
      >
        <span className={selected ? '' : 'text-[#94A3B8] italic'}>{selected ? selected.label : placeholder}</span>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--lg-primary)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open && (
        <ul className="absolute z-20 mt-1.5 w-full bg-white dark:bg-project-input rounded-xl shadow-[0_8px_32px_rgba(30,58,95,0.15)] py-1.5 max-h-64 overflow-auto animate-dropdown-open">
          {options.length === 0 && (
            <li className="px-4 py-2 text-xs text-gray-400">{action?.textoVacio ?? 'Sin opciones disponibles'}</li>
          )}
          {options.map((o) => {
            const isSelected = o.value === value;
            return (
              <li key={o.value}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center gap-2 text-left px-4 py-2.5 text-sm transition-colors duration-100 ${
                    isSelected
                      ? 'bg-project/10 text-project font-medium'
                      : 'text-gray-700 dark:text-gray-200 hover:bg-project/10 hover:text-project'
                  }`}
                >
                  <span className="w-4 shrink-0 text-project">{isSelected ? '✓' : ''}</span>
                  {o.label}
                </button>
              </li>
            );
          })}
          {action && (
            <li className={options.length > 0 ? 'mt-1.5 pt-1.5 border-t border-gray-100 dark:border-white/10' : ''}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  action.onSelect();
                }}
                className="w-full flex items-center gap-2 text-left px-4 py-2.5 text-sm font-semibold text-project transition-colors duration-100 hover:bg-project/10 dark:hover:bg-white/[0.06]"
              >
                <span className="w-4 shrink-0 text-center">＋</span>
                {action.label}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
