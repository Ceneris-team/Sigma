'use client';

import { useEffect, useRef, useState } from 'react';
import { IconSearch, IconX } from '@tabler/icons-react';
import { RosterPersonalProyecto } from '../campo-offline';
import { filtrarTrabajadores, useTrabajadoresProyecto } from './useTrabajadoresProyecto';

const ROSTER_VACIO: RosterPersonalProyecto[] = [];

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-900 dark:text-gray-100';

export interface DniTrabajadorResult {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
  area: string | null;
}

interface NombreTrabajadorBuscadorProps {
  proyectoId: string;
  nombre: string;
  onNombreChange: (nombre: string) => void;
  onSeleccionar: (trabajador: DniTrabajadorResult) => void;
  onLimpiar: () => void;
  errorNombre?: string;
  requerido?: boolean;
  label?: string;
  roster?: RosterPersonalProyecto[];
}

export function NombreTrabajadorBuscador({
  proyectoId,
  nombre,
  onNombreChange,
  onSeleccionar,
  onLimpiar,
  errorNombre,
  requerido = true,
  label = 'Nombre del trabajador o DNI',
  roster = ROSTER_VACIO,
}: NombreTrabajadorBuscadorProps) {
  const personalProyecto = useTrabajadoresProyecto(proyectoId);
  const personalDisponible = personalProyecto.completada || personalProyecto.roster.length > 0
    ? personalProyecto.roster : roster;
  const [abierto, setAbierto] = useState(false);
  const [sugerencias, setSugerencias] = useState<RosterPersonalProyecto[]>([]);
  const [proyectoDeSugerencias, setProyectoDeSugerencias] = useState('');
  const [seleccionado, setSeleccionado] = useState<{ proyectoId: string; trabajador: RosterPersonalProyecto } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  // Evita que el efecto reabra el dropdown inmediatamente después de seleccionar
  const acabaDeSeleccionar = useRef(false);
  // Solo abrir el dropdown si el usuario escribió; no cuando el `nombre` llega
  // precargado (edición de borrador o prefill por DNI), donde ya se sobreentiende.
  const usuarioEscribio = useRef(false);

  useEffect(() => {
    if (!proyectoId || !nombre.trim()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSugerencias([]);
       
      setAbierto(false);
      return;
    }

    // Si acabamos de seleccionar, ignorar esta ejecución del efecto
    if (acabaDeSeleccionar.current) {
      acabaDeSeleccionar.current = false;
      return;
    }

    // Si el nombre coincide exactamente con el trabajador ya seleccionado
    // (ocurre cuando el padre re-renderiza por otro campo), no reabrir
    if (seleccionado?.proyectoId === proyectoId) {
      const nomSeleccionado = `${seleccionado.trabajador.apellidos} ${seleccionado.trabajador.nombres}`.trim().toLowerCase();
      if (nombre.trim().toLowerCase() === nomSeleccionado) {
        return;
      }
    }

    const filtradas = filtrarTrabajadores(personalDisponible, nombre);

    setProyectoDeSugerencias(proyectoId);
    setSugerencias(filtradas.slice(0, 15));
    setAbierto(usuarioEscribio.current);
  }, [nombre, personalDisponible, seleccionado, proyectoId]);

  // Cerrar menú al hacer click fuera
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setAbierto(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSeleccionar = (trabajador: RosterPersonalProyecto) => {
    acabaDeSeleccionar.current = true;
    setSeleccionado({ proyectoId, trabajador });
    setSugerencias([]);
    setAbierto(false);
    onNombreChange(`${trabajador.apellidos} ${trabajador.nombres}`.trim());
    onSeleccionar({
      id: trabajador.id,
      dni: trabajador.dni,
      nombres: trabajador.nombres,
      apellidos: trabajador.apellidos,
      cargo: trabajador.cargo ?? null,
      area: trabajador.area ?? null,
    });
  };

  const handleLimpiar = () => {
    usuarioEscribio.current = false;
    acabaDeSeleccionar.current = false;
    setSeleccionado(null);
    setSugerencias([]);
    setAbierto(false);
    onNombreChange('');
    onLimpiar();
  };

  return (
    <div ref={ref} className="sm:col-span-2 relative">
      <label className="text-[10.5px] text-gray-500 block mb-1">
        {label}
        {requerido ? ' *' : ''}
      </label>
      {!proyectoId && (
        <p className="text-[10px] text-amber-600 dark:text-amber-400 mb-1">
          Seleccione el proyecto antes de ingresar el nombre.
        </p>
      )}
      <div className="relative">
        <IconSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
        <input
          value={nombre}
          disabled={!proyectoId}
          onChange={(e) => {
            // Si el usuario escribe manualmente, limpiar la selección previa
            usuarioEscribio.current = true;
            if (seleccionado) setSeleccionado(null);
            const val = e.target.value;
            // Al editar el nombre, invalidar los datos del trabajador anterior.
            onLimpiar();
            onNombreChange(val);
            if (!val) handleLimpiar();
          }}
          onFocus={() => {
            if (nombre.trim() && proyectoDeSugerencias === proyectoId && sugerencias.length > 0 && seleccionado?.proyectoId !== proyectoId) setAbierto(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setAbierto(false);
            if (e.key === 'Enter' && abierto && proyectoDeSugerencias === proyectoId && sugerencias.length > 0) {
              e.preventDefault();
              handleSeleccionar(sugerencias[0]);
            }
          }}
          placeholder="Ingrese nombre, apellido o DNI del trabajador"
          className={`${inputCls} pl-8 pr-8`}
        />
        {nombre && (
          <button
            onClick={handleLimpiar}
            type="button"
            className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            <IconX size={14} />
          </button>
        )}
      </div>

      {proyectoId && personalProyecto.cargando && <p className="text-[11px] text-gray-500 mt-1" role="status">Cargando trabajadores del proyecto…</p>}
      {proyectoId && personalProyecto.error && <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1" role="status">{personalProyecto.error}</p>}

      {/* Dropdown de sugerencias */}
      {abierto && proyectoDeSugerencias === proyectoId && sugerencias.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 max-h-64 overflow-y-auto bg-white dark:bg-[#0e1c2f] border border-black/[0.1] dark:border-white/[0.08] rounded-lg shadow-lg z-50">
          {sugerencias.map((trabajador) => (
            <button
              key={trabajador.id}
              onMouseDown={(e) => {
                // Usar onMouseDown con preventDefault para que el click no dispare
                // el handler de "click fuera" antes de procesar la selección
                e.preventDefault();
                handleSeleccionar(trabajador);
              }}
              type="button"
              className="w-full text-left px-3 py-2.5 text-[12px] hover:bg-blue-50 dark:hover:bg-blue-950/30 border-b border-black/[0.05] dark:border-white/[0.05] last:border-b-0 transition-colors"
            >
              <div className="font-medium text-gray-800 dark:text-gray-200">
                {trabajador.apellidos} {trabajador.nombres}
              </div>
              <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                DNI: {trabajador.dni} · {trabajador.cargo || '—'} · {trabajador.area || '—'}
              </div>
            </button>
          ))}
        </div>
      )}

      {abierto && proyectoDeSugerencias === proyectoId && sugerencias.length === 0 && nombre.trim() && !personalProyecto.cargando && !personalProyecto.error && (
        <div className="absolute top-full left-0 right-0 mt-1 px-3 py-2 text-[11px] text-gray-500 dark:text-gray-400 bg-white dark:bg-[#0e1c2f] border border-black/[0.1] dark:border-white/[0.08] rounded-lg z-50">
          No se encontraron trabajadores para esta búsqueda en el proyecto seleccionado.
        </div>
      )}

      {errorNombre && <p className="text-[10px] text-red-500 mt-1">{errorNombre}</p>}
    </div>
  );
}
