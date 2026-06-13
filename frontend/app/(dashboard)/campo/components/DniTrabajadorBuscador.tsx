'use client';

import { useEffect, useState } from 'react';
import { IconLoader2 } from '@tabler/icons-react';
import { apiFetch } from '@/lib/api';

const DNI_MAX_DIGITOS = 8;

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]';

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
  fechaCampo?: string;
  dni: string;
  onDniChange: (dni: string) => void;
  onSeleccionar: (persona: DniTrabajadorResult) => void;
  onLimpiar: () => void;
  errorDni?: string;
  buscando?: boolean;
  requerido?: boolean;
  label?: string;
}

export function DniTrabajadorBuscador({
  proyectoId,
  fechaCampo,
  dni,
  onDniChange,
  onSeleccionar,
  onLimpiar,
  errorDni,
  buscando = false,
  requerido = true,
  label = 'DNI trabajador',
}: DniTrabajadorBuscadorProps) {
  const [listaAbierta, setListaAbierta] = useState(false);
  const [sugerencias, setSugerencias] = useState<DniTrabajadorResult[]>([]);
  const [cargandoLista, setCargandoLista] = useState(false);

  useEffect(() => {
    if (!listaAbierta || !dni.trim() || !proyectoId) {
      return;
    }
    const timer = window.setTimeout(() => {
      setCargandoLista(true);
      const qs = new URLSearchParams({ q: dni.trim(), proyecto_id: proyectoId });
      if (fechaCampo?.trim()) qs.set('fecha_campo', fechaCampo.trim());
      void apiFetch<DniTrabajadorResult[]>(`/monitoreo/personal/buscar?${qs}`)
        .then(setSugerencias)
        .catch(() => setSugerencias([]))
        .finally(() => setCargandoLista(false));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [dni, listaAbierta, proyectoId, fechaCampo]);

  return (
    <div className="sm:col-span-2">
      <label className="text-[10.5px] text-gray-500 block mb-1">
        {label}
        {requerido ? ' *' : ''}
      </label>
      {!proyectoId && (
        <p className="text-[10px] text-amber-600 dark:text-amber-400 mb-1">
          Seleccione el proyecto para buscar trabajadores asignados a ese proyecto.
        </p>
      )}
      <div className="relative">
        <input
          value={dni}
          disabled={!proyectoId}
          onChange={(e) => {
            const val = e.target.value.replace(/\D/g, '').slice(0, DNI_MAX_DIGITOS);
            onDniChange(val);
            setListaAbierta(true);
            if (!val) {
              onLimpiar();
              setSugerencias([]);
            }
          }}
          onFocus={() => setListaAbierta(true)}
          onBlur={() => window.setTimeout(() => setListaAbierta(false), 200)}
          placeholder="Escriba y seleccione de la lista"
          maxLength={DNI_MAX_DIGITOS}
          className={inputCls}
        />
        {(buscando || cargandoLista) && (
          <IconLoader2 size={14} className="absolute right-2 top-2.5 animate-spin text-gray-400" />
        )}
      </div>
      {errorDni && <p className="text-[10px] text-red-500 mt-1">{errorDni}</p>}
      {proyectoId && listaAbierta && dni.trim() && (
        <div className="mt-2 rounded-lg border border-black/[0.08] dark:border-white/[0.08] overflow-hidden bg-white dark:bg-[#0a1828]">
          <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 bg-gray-50 dark:bg-[#0e1c2f]">
            DNIs del proyecto ({sugerencias.length})
          </p>
          <ul className="max-h-36 overflow-y-auto divide-y divide-black/[0.05] dark:divide-white/[0.05]">
            {cargandoLista ? (
              <li className="px-3 py-2 text-[11px] text-gray-500">Buscando…</li>
            ) : sugerencias.length === 0 ? (
              <li className="px-3 py-2 text-[11px] text-gray-500">
                Sin coincidencias en el personal asignado al proyecto
              </li>
            ) : (
              sugerencias.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onDniChange(p.dni);
                      setListaAbierta(false);
                      onSeleccionar(p);
                    }}
                    className="w-full text-left px-3 py-2 text-[12px] hover:bg-blue-50 dark:hover:bg-blue-900/20"
                  >
                    <span className="font-mono font-semibold text-[#185FA5]">{p.dni}</span>
                    <span className="ml-2 text-gray-600 dark:text-gray-400">
                      {p.nombreCompleto ?? `${p.nombres} ${p.apellidos}`}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
