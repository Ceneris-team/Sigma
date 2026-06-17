'use client';

import { IconLoader2 } from '@tabler/icons-react';

const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';

export interface EquipoCatalogoSerie {
  id: string;
  numeroSerie: string;
  marca: string | null;
  modelo: string | null;
  tipoNombre: string;
  estadoCalibracion: string;
}

export interface SerieBuscadorProps {
  titulo: string;
  requerido?: boolean;
  serie: string;
  marca: string;
  modelo: string;
  estadoCal: string;
  validando: boolean;
  error: string;
  onSerieChange: (v: string) => void;
  onBlur: () => void;
}

export function SerieBuscador({
  titulo,
  requerido,
  serie,
  marca,
  modelo,
  estadoCal,
  validando,
  error,
  onSerieChange,
  onBlur,
}: SerieBuscadorProps) {
  return (
    <div className="space-y-1.5">
      <label className="text-[10.5px] text-gray-500 block">
        {titulo}
        {requerido && ' *'}
      </label>
      <div className="relative">
        <input
          value={serie}
          onChange={(e) => onSerieChange(e.target.value)}
          onBlur={onBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && serie.trim()) {
              e.preventDefault();
              onBlur();
            }
          }}
          placeholder="Escanear o escribir número de serie"
          className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]"
        />
        {validando && (
          <IconLoader2 size={14} className="absolute right-2 top-2.5 animate-spin text-gray-400" />
        )}
      </div>
      {error && (
        <p className={`text-[10px] ${error.includes('Seleccione') ? 'text-amber-600' : 'text-red-500'}`}>
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 pt-1">
        <div>
          <label className="text-[10px] text-gray-400 block mb-0.5">Marca</label>
          <input type="text" readOnly value={marca} placeholder="—" className={inputReadonly} />
        </div>
        <div>
          <label className="text-[10px] text-gray-400 block mb-0.5">Modelo</label>
          <input type="text" readOnly value={modelo} placeholder="—" className={inputReadonly} />
        </div>
        <div className="col-span-2">
          <label className="text-[10px] text-gray-400 block mb-0.5">Estado de calibración</label>
          <input type="text" readOnly value={estadoCal} placeholder="—" className={inputReadonly} />
        </div>
      </div>
    </div>
  );
}
