'use client';

import { useEffect, useRef, useState } from 'react';
import { fetchPersonalVinculable } from '@/modules/espacios/usuarios-api';
import type { PersonalVinculable } from '@/modules/espacios/types';
import { GlassInput } from '../ui/GlassInput';

interface PersonalVinculableSelectProps {
  /** `personal.id` enlazado, o null si todavía no se eligió ninguno. */
  value: string | null;
  /** Etiqueta del enlace ya guardado, para no tener que buscarlo de nuevo al abrir. */
  valueLabel?: string | null;
  onChange: (personalId: string | null, nombre: string | null) => void;
  disabled?: boolean;
}

/**
 * Buscador de trabajadores de planilla (`personal`) para enlazar a una cuenta.
 * El backend acota a 50 resultados, así que se busca por texto en vez de
 * volcar toda la planilla en un `<select>`.
 */
export function PersonalVinculableSelect({
  value,
  valueLabel,
  onChange,
  disabled,
}: PersonalVinculableSelectProps) {
  const [busqueda, setBusqueda] = useState('');
  const [resultados, setResultados] = useState<PersonalVinculable[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [etiqueta, setEtiqueta] = useState<string | null>(valueLabel ?? null);
  const pedidoRef = useRef(0);

  // Refleja el enlace que llega desde fuera (p. ej. al abrir el modal de edición
  // con un usuario distinto) sin pisar lo que el usuario acaba de elegir.
  const [labelPrevio, setLabelPrevio] = useState(valueLabel ?? null);
  if ((valueLabel ?? null) !== labelPrevio) {
    setLabelPrevio(valueLabel ?? null);
    setEtiqueta(valueLabel ?? null);
  }

  useEffect(() => {
    if (value) return; // ya hay uno elegido: no hace falta la lista
    const pedido = ++pedidoRef.current;
    const timer = window.setTimeout(() => {
      setCargando(true);
      setError(null);
      fetchPersonalVinculable(busqueda)
        .then((items) => {
          if (pedido !== pedidoRef.current) return; // llegó tarde: hay una búsqueda más nueva
          setResultados(items);
        })
        .catch((e: unknown) => {
          if (pedido !== pedidoRef.current) return;
          setError(e instanceof Error ? e.message : 'No se pudo cargar el personal de planilla');
        })
        .finally(() => {
          if (pedido === pedidoRef.current) setCargando(false);
        });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [busqueda, value]);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/5 px-4 py-3">
        <span className="text-sm text-[var(--lg-on-surface)] truncate">
          {etiqueta ?? 'Trabajador enlazado'}
        </span>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            onChange(null, null);
            setEtiqueta(null);
            setBusqueda('');
          }}
          className="shrink-0 text-xs font-semibold text-[var(--lg-primary)] hover:underline disabled:opacity-50"
        >
          Cambiar
        </button>
      </div>
    );
  }

  return (
    <div>
      <GlassInput
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
        placeholder="Buscar por DNI, nombres o apellidos…"
        disabled={disabled}
        autoComplete="off"
      />
      {error && <p className="mt-2 text-xs text-red-300">{error}</p>}
      <div className="mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-white/10 bg-[var(--lg-surface-container)]">
        {cargando && (
          <p className="px-4 py-3 text-xs text-[var(--lg-on-surface-variant)]">Buscando…</p>
        )}
        {!cargando && resultados.length === 0 && !error && (
          <p className="px-4 py-3 text-xs text-[var(--lg-on-surface-variant)]">
            {busqueda.trim()
              ? 'Sin coincidencias en planilla.'
              : 'No hay trabajadores de planilla activos.'}
          </p>
        )}
        {resultados.map((p) => {
          const ocupado = !!p.usuarioVinculado;
          return (
            <button
              type="button"
              key={p.id}
              disabled={disabled || ocupado}
              onClick={() => {
                onChange(p.id, p.nombre);
                setEtiqueta(p.nombre);
              }}
              className={`w-full text-left px-4 py-2.5 transition-colors ${
                ocupado
                  ? 'opacity-45 cursor-not-allowed'
                  : 'hover:bg-white/5 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)]'
              }`}
            >
              <span className="block text-sm truncate">{p.nombre}</span>
              <span className="block text-[11px] text-[var(--lg-on-surface-variant)] truncate">
                DNI {p.dni}
                {p.cargo ? ` · ${p.cargo}` : ''}
                {ocupado ? ` · ya enlazado a ${p.usuarioVinculado}` : ''}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
