'use client';

import { MODULO_LABEL, MODULOS_DISPONIBLES } from '@/modules/espacios/constants';
import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import type { ModuloEspacioId } from '@/modules/espacios/types';
import { GlassCard } from '../../ui/GlassCard';

export function DetallesTab() {
  const { espacio, actualizar } = useEspacioContext();

  function toggleModulo(id: ModuloEspacioId) {
    const modulos = espacio.modulos.includes(id)
      ? espacio.modulos.filter((m) => m !== id)
      : [...espacio.modulos, id];
    actualizar({ modulos });
  }

  return (
    <div>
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

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        <GlassCard className="col-span-1 md:col-span-8 relative overflow-hidden group !p-6">
          {espacio.imagenUrl && (
            <div className="absolute inset-0 z-0 opacity-20 transition-opacity duration-300 group-hover:opacity-40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={espacio.imagenUrl} alt="" className="w-full h-full object-cover" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--lg-surface)] via-[var(--lg-surface)]/80 to-transparent z-10" />
          <div className="relative z-20 flex flex-col h-full min-h-[300px] justify-between">
            <div className="flex justify-between items-start">
              <div className="bg-black/40 backdrop-blur-md border border-white/10 rounded-lg px-4 py-2 inline-flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[var(--lg-primary-fixed-dim)] shadow-[0_0_8px_#00dce5] animate-pulse" />
                <span className="text-xs font-semibold">{espacio.estado === 'activo' ? 'Activo' : 'Inactivo'}</span>
              </div>
            </div>
            <div className="border-2 border-dashed border-white/20 rounded-xl p-8 flex flex-col items-center justify-center text-center bg-black/20 backdrop-blur-sm hover:border-[var(--lg-primary-fixed-dim)]/50 transition-colors cursor-pointer mt-auto">
              <span className="material-symbols-outlined text-4xl text-[var(--lg-on-surface-variant)] mb-2">
                cloud_upload
              </span>
              <p className="text-base text-[var(--lg-on-surface)] mb-1">Arrastra y suelta una nueva foto de portada</p>
              <p className="text-sm text-[var(--lg-on-surface-variant)]">PNG, JPG hasta 5MB</p>
            </div>
          </div>
        </GlassCard>

        <div className="col-span-1 md:col-span-4 flex flex-col gap-6">
          <GlassCard className="flex-1">
            <h3 className="text-lg font-medium text-[var(--lg-on-surface)] mb-6 border-b border-white/10 pb-4">
              Información General
            </h3>
            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-[var(--lg-on-surface-variant)] block mb-1">
                  Código de Proyecto
                </label>
                <div className="text-[var(--lg-primary)] bg-black/20 border border-white/5 rounded px-3 py-2">
                  {espacio.codigo}
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--lg-on-surface-variant)] block mb-1">
                  Responsable Principal
                </label>
                <div className="flex items-center gap-3 bg-black/20 border border-white/5 rounded px-3 py-2">
                  <div className="w-8 h-8 rounded-full bg-[var(--lg-surface-bright)] flex items-center justify-center text-[var(--lg-primary)] font-bold text-sm">
                    {(espacio.responsable ?? '—').slice(0, 2).toUpperCase()}
                  </div>
                  <span className="text-[var(--lg-on-surface)]">{espacio.responsable ?? 'Sin asignar'}</span>
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--lg-on-surface-variant)] block mb-1">
                  Ubicación
                </label>
                <div className="text-[var(--lg-on-surface)] flex items-center gap-2 bg-black/20 border border-white/5 rounded px-3 py-2">
                  <span className="material-symbols-outlined text-[var(--lg-primary)] text-sm">location_on</span>
                  {espacio.ubicacion ?? 'Sin definir'}
                </div>
              </div>
            </div>
          </GlassCard>

          <GlassCard>
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-medium text-[var(--lg-on-surface)]">Módulos Activos</h3>
            </div>
            <div className="flex flex-wrap gap-2">
              {MODULOS_DISPONIBLES.map((modulo) => {
                const activo = espacio.modulos.includes(modulo.id);
                return (
                  <button
                    key={modulo.id}
                    onClick={() => toggleModulo(modulo.id)}
                    className={`px-3 py-1.5 rounded-full text-sm flex items-center gap-2 transition-colors ${
                      activo
                        ? 'bg-[var(--lg-primary)]/10 border border-[var(--lg-primary)]/30 text-[var(--lg-primary)]'
                        : 'bg-[var(--lg-surface-bright)] border border-white/10 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:border-white/30'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">{modulo.icono}</span>
                    {MODULO_LABEL[modulo.id]}
                  </button>
                );
              })}
            </div>
          </GlassCard>
        </div>
      </div>
    </div>
  );
}
