'use client';

import { useEffect, useRef, useState } from 'react';
import { IconLoader2 } from '@tabler/icons-react';
import { filtrarEquiposProyectoLocal, type EquipoProyectoCache } from '../campo-offline';

const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-project-input/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';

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
  /** ID del proyecto para buscar en el caché local */
  proyectoId?: string;
  /** Fragmento del tipoNombre (normalizado) para filtrar sugerencias, ej: 'dosimet', 'calibr', 'vibr' */
  filtroTipo?: string;
  /** Callback al seleccionar desde el dropdown; llama directamente al buscar del padre con la serie correcta */
  onSerieSelect?: (serie: string) => void;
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
  proyectoId,
  filtroTipo,
  onSerieSelect,
}: SerieBuscadorProps) {
  const [abierto, setAbierto] = useState(false);
  const [sugerencias, setSugerencias] = useState<EquipoProyectoCache[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  const acabaDeSeleccionar = useRef(false);

  useEffect(() => {
    if (!proyectoId || !serie.trim()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSugerencias([]);
       
      setAbierto(false);
      return;
    }

    if (acabaDeSeleccionar.current) {
      acabaDeSeleccionar.current = false;
      return;
    }

    let resultados = filtrarEquiposProyectoLocal(proyectoId, serie, 15);
    if (filtroTipo) {
      const ft = filtroTipo.toLowerCase();
      resultados = resultados.filter((e) =>
        e.tipoNombre
          .toLowerCase()
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '')
          .includes(ft),
      );
    }

    setSugerencias(resultados);
    setAbierto(resultados.length > 0);
  }, [serie, proyectoId, filtroTipo]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setAbierto(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSeleccionar = (equipo: EquipoProyectoCache) => {
    acabaDeSeleccionar.current = true;
    setSugerencias([]);
    setAbierto(false);
    onSerieChange(equipo.numeroSerie);
    onSerieSelect?.(equipo.numeroSerie);
  };

  return (
    <div ref={ref} className="space-y-1.5 relative">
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
              setAbierto(false);
              onBlur();
            }
          }}
          placeholder="Escanear o escribir número de serie"
          className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100"
        />
        {validando && (
          <IconLoader2 size={14} className="absolute right-2 top-2.5 animate-spin text-gray-400" />
        )}
      </div>

      {abierto && sugerencias.length > 0 && (
        <div className="absolute top-[calc(1.5rem+2.5rem)] left-0 right-0 max-h-52 overflow-y-auto bg-white dark:bg-project-panel border border-black/[0.1] dark:border-white/[0.08] rounded-lg shadow-lg z-50">
          {sugerencias.map((equipo) => (
            <button
              key={equipo.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleSeleccionar(equipo);
              }}
              className="w-full text-left px-3 py-2.5 text-[12px] hover:bg-blue-50 dark:hover:bg-blue-950/30 border-b border-black/[0.05] dark:border-white/[0.05] last:border-b-0 transition-colors"
            >
              <div className="font-medium text-gray-800 dark:text-gray-200">
                {equipo.numeroSerie}
              </div>
              <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                {[equipo.marca, equipo.modelo].filter(Boolean).join(' · ') || '—'} · {equipo.tipoNombre}
              </div>
            </button>
          ))}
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
