'use client';

import type { FocusEvent } from 'react';
import { MODULO_LABEL, MODULOS_DISPONIBLES } from '@/modules/espacios/constants';
import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import { useSubproyectosEspacio, useUsuariosEspacio } from '@/modules/espacios/hooks';
import type { ModuloEspacioId } from '@/modules/espacios/types';
import { GlassCard } from '../../ui/GlassCard';

const ESTADO_LABEL: Record<string, string> = {
  en_planificacion: 'En planificación',
  activo: 'Activo',
  reprogramado: 'Reprogramado',
  completado: 'Completado',
  cerrado: 'Cerrado',
};

export function DetallesTab() {
  const { espacio, actualizar } = useEspacioContext();
  const { usuarios: usuariosEspacio } = useUsuariosEspacio(espacio.id);
  const { subproyectos, loading: cargandoSubproyectos } = useSubproyectosEspacio(espacio.nombre);

  const lideres = usuariosEspacio.filter((u) => u.rol === 'lider');

  function toggleModulo(id: ModuloEspacioId) {
    const modulos = espacio.modulos.includes(id)
      ? espacio.modulos.filter((m) => m !== id)
      : [...espacio.modulos, id];
    actualizar({ modulos });
  }

  function guardarNombre(e: FocusEvent<HTMLInputElement>) {
    const valor = e.target.value.trim();
    if (valor && valor !== espacio.nombre) actualizar({ nombre: valor });
    else e.target.value = espacio.nombre;
  }

  function guardarCodigo(e: FocusEvent<HTMLInputElement>) {
    const valor = e.target.value.trim();
    if (valor && valor !== espacio.codigo) actualizar({ codigo: valor });
    else e.target.value = espacio.codigo;
  }

  return (
    <div className="max-w-3xl mx-auto px-6 md:px-8">
      <header className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[var(--lg-primary)] mb-1 tracking-widest uppercase">
            {espacio.nombre}
          </p>
          <h2 className="text-4xl font-bold text-[var(--lg-on-surface)] neon-text-glow leading-none">
            Detalles del Proyecto
          </h2>
        </div>
      </header>

      <div className="flex flex-col gap-10">
          <GlassCard className="flex-1">
            <h3 className="text-lg font-medium text-[var(--lg-on-surface)] mb-6 border-b border-[var(--lg-outline-variant)] pb-4">
              Información General
            </h3>
            <div className="space-y-7">
              <div>
                <label className="text-xs font-medium text-[var(--lg-on-surface-variant)] block mb-1">
                  Nombre del Proyecto
                </label>
                <input
                  key={`nombre-${espacio.id}-${espacio.nombre}`}
                  defaultValue={espacio.nombre}
                  onBlur={guardarNombre}
                  className="w-full text-[var(--lg-on-surface)] font-medium bg-[var(--lg-surface-container-high)] border border-[var(--lg-outline-variant)] rounded-lg px-3 py-2 focus:outline-none focus:border-[var(--lg-primary)]"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--lg-on-surface-variant)] block mb-1">
                  Código de Proyecto
                </label>
                <input
                  key={`codigo-${espacio.id}-${espacio.codigo}`}
                  defaultValue={espacio.codigo}
                  onBlur={guardarCodigo}
                  className="w-full text-[var(--lg-primary)] font-medium bg-[var(--lg-surface-container-high)] border border-[var(--lg-outline-variant)] rounded-lg px-3 py-2 focus:outline-none focus:border-[var(--lg-primary)]"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--lg-on-surface-variant)] block mb-1">
                  Responsable Principal
                </label>
                {lideres.length === 0 ? (
                  <div className="flex items-center gap-3 bg-[var(--lg-surface-container-high)] border border-[var(--lg-outline-variant)] rounded-lg px-3 py-2">
                    <div className="w-8 h-8 rounded-full bg-[var(--lg-surface-container-highest)] flex items-center justify-center text-[var(--lg-primary)] font-bold text-sm">
                      —
                    </div>
                    <span className="text-[var(--lg-on-surface)]">Sin asignar</span>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {lideres.map((lider) => (
                      <div
                        key={lider.id}
                        className="flex items-center gap-3 bg-[var(--lg-surface-container-high)] border border-[var(--lg-outline-variant)] rounded-lg px-3 py-2"
                      >
                        <div className="w-8 h-8 rounded-full bg-[var(--lg-surface-container-highest)] flex items-center justify-center text-[var(--lg-primary)] font-bold text-sm">
                          {lider.nombre.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[var(--lg-on-surface)] leading-tight truncate">{lider.nombre}</p>
                          <p className="text-xs text-[var(--lg-on-surface-variant)] truncate">{lider.email}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {espacio.ubicacion && (
                <div>
                  <label className="text-xs font-medium text-[var(--lg-on-surface-variant)] block mb-1">
                    Ubicación
                  </label>
                  <div className="text-[var(--lg-on-surface)] flex items-center gap-2 bg-[var(--lg-surface-container-high)] border border-[var(--lg-outline-variant)] rounded-lg px-3 py-2">
                    <span className="material-symbols-outlined text-[var(--lg-primary)] text-sm">location_on</span>
                    {espacio.ubicacion}
                  </div>
                </div>
              )}
            </div>
          </GlassCard>

          <GlassCard>
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-medium text-[var(--lg-on-surface)]">Módulos Activos</h3>
            </div>
            <div className="flex flex-wrap gap-4 max-h-[220px] overflow-y-auto pr-1">
              {MODULOS_DISPONIBLES.map((modulo) => {
                const activo = espacio.modulos.includes(modulo.id);
                return (
                  <button
                    key={modulo.id}
                    onClick={() => toggleModulo(modulo.id)}
                    className={`px-3 py-1.5 rounded-full text-sm flex items-center gap-2 transition-colors ${
                      activo
                        ? 'bg-[var(--lg-primary)]/10 border border-[var(--lg-primary)]/30 text-[var(--lg-primary)]'
                        : 'bg-[var(--lg-surface-bright)] border border-[var(--lg-outline-variant)] text-[var(--lg-on-surface-variant)] hover:bg-[var(--lg-surface-container-highest)] hover:text-[var(--lg-on-surface)]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">{modulo.icono}</span>
                    {MODULO_LABEL[modulo.id]}
                  </button>
                );
              })}
            </div>
          </GlassCard>

          <GlassCard className="!p-0 overflow-hidden">
            <h3 className="text-lg font-medium text-[var(--lg-on-surface)] px-6 pt-6 pb-4">Subproyectos</h3>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-[var(--lg-on-surface-variant)] border-y border-white/10">
                  <th className="px-6 py-3 font-semibold">Nombre</th>
                  <th className="px-6 py-3 font-semibold">Código</th>
                  <th className="px-6 py-3 font-semibold">Sede</th>
                  <th className="px-6 py-3 font-semibold">Inicio</th>
                  <th className="px-6 py-3 font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody>
                {!cargandoSubproyectos && subproyectos.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-[var(--lg-on-surface-variant)]">
                      Este proyecto aún no tiene subproyectos.
                    </td>
                  </tr>
                )}
                {subproyectos.map((sub) => (
                  <tr key={sub.id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                    <td className="px-6 py-4 text-[var(--lg-on-surface)]">{sub.nombre}</td>
                    <td className="px-6 py-4 text-[var(--lg-primary)] font-medium">{sub.codigo}</td>
                    <td className="px-6 py-4 text-[var(--lg-on-surface-variant)]">{sub.sedeNombre}</td>
                    <td className="px-6 py-4 text-[var(--lg-on-surface-variant)]">
                      {sub.fechaInicio ? new Date(sub.fechaInicio).toLocaleDateString('es-PE') : '—'}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`px-3 py-1.5 rounded-full text-xs border inline-flex items-center gap-1 ${
                          sub.estado === 'activo'
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                            : 'bg-[var(--lg-surface-bright)] border-[var(--lg-outline-variant)] text-[var(--lg-on-surface-variant)]'
                        }`}
                      >
                        {ESTADO_LABEL[sub.estado] ?? sub.estado}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </GlassCard>
      </div>
    </div>
  );
}
