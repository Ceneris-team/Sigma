'use client';

import { useState } from 'react';

interface AgregarFilasLoteProps {
  onAgregar: (cantidad: number) => void;
  max?: number;
  etiqueta?: string;
}

/** Control para agregar N filas de golpe a una tabla (en vez de una por una). */
export function AgregarFilasLote({ onAgregar, max = 200, etiqueta = 'filas' }: AgregarFilasLoteProps) {
  const [cantidad, setCantidad] = useState('1');

  const agregar = () => {
    const n = Math.min(Math.max(parseInt(cantidad, 10) || 0, 1), max);
    if (n < 1) return;
    onAgregar(n);
    setCantidad('1');
  };

  return (
    <div className="flex items-center justify-end gap-2 pt-1">
      <label className="flex items-center gap-1.5 text-[10px] text-gray-500 dark:text-gray-400">
        Cantidad de {etiqueta} a agregar
        <input
          type="number"
          min={1}
          max={max}
          value={cantidad}
          onChange={(e) => setCantidad(e.target.value)}
          className="w-16 px-2 py-1 rounded-lg text-[11px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100"
        />
      </label>
      <button
        type="button"
        onClick={agregar}
        className="px-3 py-1.5 rounded-lg text-[11px] font-semibold border border-blue-600 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20"
      >
        + Agregar filas
      </button>
    </div>
  );
}
