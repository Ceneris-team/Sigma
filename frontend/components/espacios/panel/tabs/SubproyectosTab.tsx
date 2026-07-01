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
  const { subproyectos, loading: cargandoSubproyectos } = useSubproyectosEspacio(espacio.nombre);

  return (
    <div className="max-w-3xl mx-auto px-6 md:px-8">
      <header className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[var(--lg-primary)] mb-1 tracking-widest uppercase">
            {espacio.nombre}
          </p>
          <h2 className="text-4xl font-bold text-[var(--lg-on-surface)] neon-text-glow leading-none">
            Subproyectos
          </h2>
        </div>
      </header>

      <GlassCard className="!p-0 overflow-hidden">
        <h3 className="text-lg font-medium text-[var(--lg-on-surface)] px-6 pt-6 pb-4">
          Listado de Subproyectos
        </h3>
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
            {cargandoSubproyectos && (
              <tr>
                <td colSpan={5} className="px-6 py-8 text-center text-[var(--lg-on-surface-variant)]">
                  Cargando subproyectos...
                </td>
              </tr>
            )}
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
  );
}
