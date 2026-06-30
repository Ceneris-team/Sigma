import type { Espacio } from '@/modules/espacios/types';

interface ProjectCardProps {
  espacio: Espacio;
  angle: number;
  radius: number;
  onClick: () => void;
}

export function ProjectCard({ espacio, angle, radius, onClick }: ProjectCardProps) {
  const color = espacio.colorRgb;

  return (
    <div
      className="carousel-item rounded-xl cursor-pointer flex flex-col justify-between p-6 overflow-hidden group"
      style={{
        transform: `rotateY(${angle}deg) translateZ(${radius}px)`,
        boxShadow: `0 0 15px rgba(${color}, 0.2), inset 0 0 20px rgba(${color}, 0.1)`,
        border: `1px solid rgba(${color}, 0.3)`,
      }}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onClick();
      }}
    >
      <div
        className="absolute inset-0 opacity-50"
        style={{ background: `linear-gradient(to bottom right, rgba(${color},0.1), transparent)` }}
      />

      <div className="relative z-10 flex justify-between items-start">
        <div
          className="w-12 h-12 rounded-lg bg-[var(--lg-surface)]/80 flex items-center justify-center group-hover:scale-110 transition-transform"
          style={{
            border: `1px solid rgba(${color}, 0.5)`,
            color: `rgb(${color})`,
            boxShadow: `0 0 10px rgba(${color}, 0.5)`,
          }}
        >
          <span className="material-symbols-outlined">{espacio.icono}</span>
        </div>
        <span className="px-2 py-1 bg-[var(--lg-surface-container-highest)]/80 rounded text-[10px] uppercase tracking-wider text-[var(--lg-on-surface-variant)] font-bold border border-white/5">
          {espacio.estado === 'activo' ? 'Activo' : 'Inactivo'}
        </span>
      </div>

      <div className="relative z-10 mt-auto">
        <h3 className="text-xl font-medium text-[var(--lg-on-surface)] mb-2 drop-shadow-md transition-colors">
          {espacio.nombre}
        </h3>
        <div className="flex items-center gap-2 text-[var(--lg-on-surface-variant)] text-sm">
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: `rgb(${color})`, boxShadow: `0 0 5px rgb(${color})` }}
          />
          <span>Sistema Operativo</span>
        </div>
      </div>

      <div
        className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none"
        style={{ background: `rgba(${color}, 0.05)` }}
      />
    </div>
  );
}
