'use client';

import { IconLoader2 } from '@tabler/icons-react';

const DNI_MAX_DIGITOS = 8;

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100';

export interface DniTrabajadorResult {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
  nombreCompleto?: string;
}

interface DniTrabajadorBuscadorProps {
  proyectoId: string;
  dni: string;
  onDniChange: (dni: string) => void;
  onBuscar: (dni: string) => void;
  onLimpiar: () => void;
  errorDni?: string;
  buscando?: boolean;
  requerido?: boolean;
  label?: string;
}

export function DniTrabajadorBuscador({
  proyectoId,
  dni,
  onDniChange,
  onBuscar,
  onLimpiar,
  errorDni,
  buscando = false,
  requerido = true,
  label = 'DNI trabajador',
}: DniTrabajadorBuscadorProps) {
  return (
    <div className="sm:col-span-2">
      <label className="text-[10.5px] text-gray-500 block mb-1">
        {label}
        {requerido ? ' *' : ''}
      </label>
      {!proyectoId && (
        <p className="text-[10px] text-amber-600 dark:text-amber-400 mb-1">
          Seleccione el proyecto antes de ingresar el DNI.
        </p>
      )}
      <div className="relative">
        <input
          value={dni}
          disabled={!proyectoId}
          onChange={(e) => {
            const val = e.target.value.replace(/\D/g, '').slice(0, DNI_MAX_DIGITOS);
            onDniChange(val);
            if (!val) onLimpiar();
          }}
          onBlur={() => {
            if (dni.trim() && proyectoId) onBuscar(dni.trim());
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && dni.trim() && proyectoId) {
              e.preventDefault();
              onBuscar(dni.trim());
            }
          }}
          placeholder="Ingrese el DNI del trabajador"
          maxLength={DNI_MAX_DIGITOS}
          className={inputCls}
        />
        {buscando && (
          <IconLoader2 size={14} className="absolute right-2 top-2.5 animate-spin text-gray-400" />
        )}
      </div>
      {errorDni && <p className="text-[10px] text-red-500 mt-1">{errorDni}</p>}
    </div>
  );
}
