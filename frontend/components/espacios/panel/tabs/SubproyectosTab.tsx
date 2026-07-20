'use client';

import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import { useSubproyectosEspacio } from '@/modules/espacios/hooks';
import { GlassCard } from '../../ui/GlassCard';

const ESTADO_LABEL: Record<string, string> = {
  en_planificacion: 'En planificación',
  activo: 'Activo',
  reprogramado: 'Reprogramado',
  completado: 'Completado',
  cerrado: 'Cerrado',
};

export function SubproyectosTab() {
  const { espacio } = useEspacioContext();
  const { subproyectos, loading: cargandoSubproyectos } = useSubproyectosEspacio(espacio.id, espacio.nombre);

  return (
    <div className="max-w-6xl mx-auto px-6 md:px-10">
      <header className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[var(--lg-primary)] mb-1 tracking-widest uppercase">
            {espacio.nombre}
          </p>
          <h2 className="text-4xl font-bold text-[var(--lg-on-surface)] neon-text-glow leading-none">
            Subproyectos
          </h2>
        </div>
        <p className="text-sm text-[var(--lg-on-surface-variant)]">
          {!cargandoSubproyectos && `${subproyectos.length} subproyecto${subproyectos.length !== 1 ? 's' : ''}`}
        </p>
      </header>

      <GlassCard className="!p-0 overflow-hidden">
        <div className="px-8 pt-7 pb-5 border-b border-white/10">
          <h3 className="text-base font-semibold text-[var(--lg-on-surface)]">
            Listado de Subproyectos
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-[var(--lg-on-surface-variant)] bg-white/[0.03]">
                <th className="px-8 py-4 font-semibold">Nombre</th>
                <th className="px-6 py-4 font-semibold whitespace-nowrap">Código</th>
                <th className="px-6 py-4 font-semibold">Sede</th>
                <th className="px-6 py-4 font-semibold whitespace-nowrap">Inicio</th>
                <th className="px-8 py-4 font-semibold">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {cargandoSubproyectos && (
                <tr>
                  <td colSpan={5} className="px-8 py-14 text-center text-[var(--lg-on-surface-variant)]">
                    Cargando subproyectos...
                  </td>
                </tr>
              )}
              {!cargandoSubproyectos && subproyectos.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-8 py-14 text-center text-[var(--lg-on-surface-variant)]">
                    Este proyecto aún no tiene subproyectos.
                  </td>
                </tr>
              )}
              {subproyectos.map((sub) => (
                <tr key={sub.id} className="hover:bg-white/[0.04] transition-colors">
                  <td className="px-8 py-5 text-[var(--lg-on-surface)] font-medium max-w-xs">
                    {sub.nombre}
                  </td>
                  <td className="px-6 py-5 text-[var(--lg-primary)] font-semibold whitespace-nowrap">
                    {sub.codigo}
                  </td>
                  <td className="px-6 py-5 text-[var(--lg-on-surface-variant)] whitespace-nowrap">
                    {sub.sedeNombre}
                  </td>
                  <td className="px-6 py-5 text-[var(--lg-on-surface-variant)] whitespace-nowrap">
                    {sub.fechaInicio ? new Date(sub.fechaInicio).toLocaleDateString('es-PE') : '—'}
                  </td>
                  <td className="px-8 py-5">
                    <span
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border inline-flex items-center gap-1.5 whitespace-nowrap ${
                        sub.estado === 'activo'
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                          : sub.estado === 'en_planificacion'
                          ? 'bg-blue-500/10 border-blue-500/30 text-blue-400'
                          : sub.estado === 'reprogramado'
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                          : sub.estado === 'completado'
                          ? 'bg-purple-500/10 border-purple-500/30 text-purple-400'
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
        </div>
      </GlassCard>
    </div>
  );
}
