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
  listaAbierta: boolean;
  sugerencias: EquipoCatalogoSerie[];
  cargandoLista: boolean;
  validando: boolean;
  error: string;
  onSerieChange: (v: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  onSeleccionar: (serie: string) => void;
}

export function SerieBuscador({
  titulo,
  requerido,
  serie,
  marca,
  modelo,
  estadoCal,
  listaAbierta,
  sugerencias,
  cargandoLista,
  validando,
  error,
  onSerieChange,
  onFocus,
  onBlur,
  onSeleccionar,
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
          onFocus={onFocus}
          onBlur={onBlur}
          placeholder="Serie, marca o modelo — seleccione de la lista"
          className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]"
        />
        {(validando || cargandoLista) && (
          <IconLoader2 size={14} className="absolute right-2 top-2.5 animate-spin text-gray-400" />
        )}
      </div>
      {listaAbierta && serie.trim() && (
        <div className="rounded-lg border border-black/[0.08] dark:border-white/[0.08] overflow-hidden bg-white dark:bg-[#0a1828]">
          <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 bg-gray-50 dark:bg-[#0e1c2f]">
            Series encontradas ({sugerencias.length})
          </p>
          <ul className="max-h-32 overflow-y-auto divide-y divide-black/[0.05] dark:divide-white/[0.05]">
            {cargandoLista ? (
              <li className="px-3 py-2 text-[11px] text-gray-500">Buscando…</li>
            ) : sugerencias.length === 0 ? (
              <li className="px-3 py-2 text-[11px] text-gray-500">Sin coincidencias</li>
            ) : (
              sugerencias.map((eq) => (
                <li key={eq.id}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSeleccionar(eq.numeroSerie);
                    }}
                    className="w-full text-left px-3 py-2 text-[12px] hover:bg-blue-50 dark:hover:bg-blue-900/20"
                  >
                    <span className="font-mono font-semibold text-[#185FA5]">{eq.numeroSerie}</span>
                    <span className="ml-2 text-gray-500 dark:text-gray-400">
                      {[eq.marca, eq.modelo].filter(Boolean).join(' ')}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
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
