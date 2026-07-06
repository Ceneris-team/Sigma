'use client';

import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { getAgentVisual } from './agentIcons';

export interface AgentPickerOption {
  id: string;
  nombre: string;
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
 * Selector visual de Agente de Higiene: envuelve un <select> nativo oculto
 * (preserva required/accesibilidad) y muestra un grid de agente-cards en
 * vez de una lista plana. Reenvía la selección al mismo onChange recibido
 * por props — no contiene lógica de negocio propia.
 *
 * El panel se renderiza en document.body via portal + position:fixed para
 * evitar que se corte o salga fuera del viewport.
 */
export function AgentPicker({
  value,
  onChange,
  options,
  placeholder = 'Seleccionar agente...',
  required,
  disabled,
  className = '',
}: AgentPickerProps) {
  const [open, setOpen] = useState(false);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [panelStyle, setPanelStyle] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const calcPanelPos = () => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    setPanelStyle({ top: rect.bottom + 6, left: rect.left, width: rect.width });
  };

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        !containerRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('resize', calcPanelPos);
    window.addEventListener('scroll', calcPanelPos, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('resize', calcPanelPos);
      window.removeEventListener('scroll', calcPanelPos, true);
    };
  }, [open]);

  const selected = options.find((o) => o.id === value);

  const handleToggle = () => {
    if (!open) calcPanelPos();
    setOpen((v) => !v);
  };

  const handleSelect = (id: string) => {
    setFlashId(id);
    onChange(id);
    setTimeout(() => {
      setOpen(false);
      setFlashId(null);
    }, 150);
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        tabIndex={-1}
        aria-hidden="true"
        className="absolute inset-0 h-full w-full opacity-0 pointer-events-none"
      >
        <option value="" />
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nombre}
          </option>
        ))}
      </select>

      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        className={`w-full flex items-center justify-between border-[1.5px] rounded-xl px-4 h-12 text-sm bg-white dark:bg-slate-900/50 transition-all duration-200 outline-none ${
          open
            ? 'border-[#2563EB] shadow-[0_0_0_3px_rgba(37,99,235,0.15)]'
            : 'border-[#CBD5E1] dark:border-white/10 hover:border-[#2563EB]/50'
        } text-gray-800 dark:text-white disabled:opacity-60 disabled:cursor-not-allowed`}
      >
        <span className={selected ? 'flex items-center gap-2' : 'text-[#94A3B8] italic'}>
          {selected ? (
            <>
              {(() => {
                const { Icon, color } = getAgentVisual(
                  selected.nombre,
                  options.findIndex((o) => o.id === selected.id),
                );
                return (
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md p-1"
                    style={{ backgroundColor: color }}
                  >
                    <Icon />
                  </span>
                );
              })()}
              {selected.nombre}
            </>
          ) : (
            placeholder
          )}
        </span>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#2563EB"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open &&
        panelStyle &&
        createPortal(
          <div
            ref={panelRef}
            style={{
              position: 'fixed',
              top: panelStyle.top,
              left: panelStyle.left,
              width: panelStyle.width,
              zIndex: 9999,
            }}
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-white/[0.06] shadow-[0_12px_40px_rgba(30,58,95,0.18)] p-3 max-h-80 overflow-auto animate-dropdown-open"
          >
            {options.length === 0 ? (
              <p className="px-2 py-2 text-xs text-gray-400">Sin agentes disponibles</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {options.map((o, i) => {
                  const isSelected = o.id === value;
                  const isFlashing = flashId === o.id;
                  const { Icon, color } = getAgentVisual(o.nombre, i);
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => handleSelect(o.id)}
                      style={{ '--i': i } as React.CSSProperties}
                      className={`relative flex min-h-[112px] flex-col items-center justify-center gap-2 rounded-xl border p-3 text-center transition-all duration-150 animate-agent-card-in ${
                        isFlashing
                          ? 'border-[#2563EB] bg-[#DBEAFE] scale-[0.97]'
                          : isSelected
                            ? 'border-[#2563EB] bg-[#EFF6FF] ring-2 ring-[#2563EB]/30 shadow-[0_6px_20px_rgba(37,99,235,0.22)] dark:bg-[#2563EB]/10'
                            : 'border-slate-200/80 bg-gradient-to-b from-white to-slate-50/60 hover:-translate-y-1 hover:border-[#93C5FD] hover:shadow-[0_8px_24px_rgba(37,99,235,0.14)] dark:border-white/10 dark:from-slate-900 dark:to-slate-900'
                      }`}
                    >
                      {isSelected && (
                        <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#2563EB] text-[10px] font-bold text-white shadow-sm">
                          ✓
                        </span>
                      )}
                      <span
                        className={`flex h-10 w-10 items-center justify-center rounded-xl p-2 shadow-md ${isSelected ? 'ring-2 ring-white/50' : ''}`}
                        style={{ backgroundColor: color }}
                      >
                        <Icon />
                      </span>
                      <span className={`text-[13px] leading-tight text-[#1E3A5F] dark:text-[#8ab4cc] ${isSelected ? 'font-bold' : 'font-semibold'}`}>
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
          </div>,
          document.body,
        )}
    </div>
  );
}
