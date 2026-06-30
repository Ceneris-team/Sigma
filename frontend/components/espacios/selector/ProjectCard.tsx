import Image from 'next/image';
import { useEffect, useState } from 'react';
import { fetchResumenEspacio, type ResumenEspacio } from '@/modules/espacios/api';
import type { Espacio } from '@/modules/espacios/types';

interface ProjectCardProps {
  espacio: Espacio;
  offset: number;
  isActive: boolean;
  onClick: () => void;
}

const MAX_VISIBLE_OFFSET = 4;
const STEP_X = 320;
const STEP_ROTATE = 38;
const STEP_Z = 130;

export function ProjectCard({ espacio, offset, isActive, onClick }: ProjectCardProps) {
  const color = espacio.colorRgb;
  const [resumen, setResumen] = useState<ResumenEspacio>({ subproyectos: 0, agentesHigiene: 0 });

  useEffect(() => {
    let cancelado = false;
    fetchResumenEspacio(espacio.nombre).then((data) => {
      if (!cancelado) setResumen(data);
    });
    return () => {
      cancelado = true;
    };
  }, [espacio.nombre]);

  const absOffset = Math.abs(offset);
  const sign = Math.sign(offset);
  const hidden = absOffset > MAX_VISIBLE_OFFSET;

  const translateX = offset * STEP_X;
  const rotateY = isActive ? 0 : -sign * STEP_ROTATE;
  const translateZ = isActive ? 0 : -absOffset * STEP_Z;
  const scale = isActive ? 1 : Math.max(0.68, 1 - absOffset * 0.13);
  const opacity = hidden ? 0 : isActive ? 1 : Math.max(0.3, 1 - absOffset * 0.22);
  const zIndex = 100 - absOffset;

  return (
    <div
      className="carousel-item rounded-xl flex flex-col justify-between p-6 overflow-hidden group"
      style={{
        transform: `translate(-50%, -50%) translateX(${translateX}px) translateZ(${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`,
        opacity,
        zIndex,
        pointerEvents: hidden ? 'none' : 'auto',
        cursor: 'pointer',
        boxShadow: isActive
          ? `0 0 30px rgba(${color}, 0.35), inset 0 0 20px rgba(${color}, 0.12)`
          : `0 0 15px rgba(${color}, 0.15), inset 0 0 20px rgba(${color}, 0.08)`,
        border: `1px solid rgba(${color}, ${isActive ? 0.45 : 0.25})`,
      }}
      onClick={onClick}
      role="button"
      tabIndex={0}
      aria-current={isActive}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onClick();
      }}
    >
      <div
        className="absolute inset-0 opacity-50 pointer-events-none"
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
          {espacio.id === 'san-martin' ? (
            <Image src="/images/global_group.png" alt="" width={40} height={40} className="object-contain" />
          ) : (
            <span className="material-symbols-outlined">{espacio.icono}</span>
          )}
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
          <span>{`◈ ${resumen.subproyectos} subproyectos · ⚠ ${resumen.agentesHigiene} agentes de higiene`}</span>
        </div>
      </div>

      <div
        className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none"
        style={{ background: `rgba(${color}, 0.05)` }}
      />
    </div>
  );
}
