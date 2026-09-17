import { useEffect, useState } from 'react';
import { esEspacioEliminable, fetchResumenEspacio, type ResumenEspacio } from '@/modules/espacios/api';
import { ESTADO_COLOR, ESTADO_LABEL } from '@/modules/espacios/constants';
import type { Espacio } from '@/modules/espacios/types';

interface ProjectCardProps {
  espacio: Espacio;
  offset: number;
  isActive: boolean;
  onClick: () => void;
  /** Solo se invoca desde tarjetas eliminables: SM y CV no tienen botón de eliminar. */
  onDelete?: (espacio: Espacio) => void;
}

const MAX_VISIBLE_OFFSET = 4;
const STEP_X = 320;
const STEP_ROTATE = 38;
const STEP_Z = 130;

export function ProjectCard({ espacio, offset, isActive, onClick, onDelete }: ProjectCardProps) {
  const color = espacio.colorRgb;
  const [resumen, setResumen] = useState<ResumenEspacio>({ subproyectos: 0, agentesHigiene: 0 });

  useEffect(() => {
    let cancelado = false;
    fetchResumenEspacio(espacio.nombre, espacio.programaCodigo).then((data) => {
      if (!cancelado) setResumen(data);
    });
    return () => {
      cancelado = true;
    };
  }, [espacio.nombre, espacio.programaCodigo]);

  const estadoColor = ESTADO_COLOR[espacio.estado];
  const estadoLabel = ESTADO_LABEL[espacio.estado];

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
      className="carousel-item rounded-xl flex flex-col overflow-hidden group"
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
      {/* Fondo: imagen de portada a pantalla completa de la tarjeta */}
      <div className="absolute inset-0 z-0 overflow-hidden">
        {espacio.imagenUrl ? (
          <img
            src={espacio.imagenUrl}
            alt={espacio.nombre}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
          />
        ) : (
          <div
            className="absolute inset-0"
            style={{ background: `linear-gradient(135deg, rgba(${color},0.35), rgba(${color},0.05))` }}
          />
        )}
      </div>

      {/* Overlay oscuro: transparente arriba, sólido abajo, para legibilidad del texto */}
      <div
        className="absolute inset-0 z-[5] pointer-events-none"
        style={{ background: 'linear-gradient(to bottom, rgba(0,0,0,0) 35%, rgba(0,0,0,0.55) 70%, rgba(0,0,0,0.88) 100%)' }}
      />
      <div
        className="absolute inset-0 z-[5] opacity-50 pointer-events-none"
        style={{ background: `linear-gradient(to bottom right, rgba(${color},0.1), transparent)` }}
      />

      {espacio.esDemo && (
        <div className="absolute top-4 left-4 z-20">
          <span
            className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] uppercase tracking-wider font-bold border shadow-sm backdrop-blur-md"
            style={{
              background: 'rgba(250, 204, 21, 0.22)',
              borderColor: 'rgba(250, 204, 21, 0.6)',
              color: 'rgb(250, 204, 21)',
            }}
            title={`Entorno de prueba: réplica de ${espacio.plantillaCodigo ?? 'la plantilla'} sin sus datos`}
          >
            <span className="material-symbols-outlined text-[12px]">science</span>
            Demo
          </span>
        </div>
      )}

      <div className="absolute top-4 right-4 z-20">
        <span
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] uppercase tracking-wider font-bold border shadow-sm backdrop-blur-md"
          style={{
            background: `rgba(${estadoColor}, 0.22)`,
            borderColor: `rgba(${estadoColor}, 0.55)`,
            color: `rgb(${estadoColor})`,
            boxShadow: `0 2px 8px rgba(0, 0, 0, 0.35)`,
          }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ background: `rgb(${estadoColor})`, boxShadow: `0 0 6px rgba(${estadoColor}, 0.8)` }}
          />
          {estadoLabel}
        </span>
      </div>

      <div className="relative z-10 flex flex-1 flex-col justify-end gap-2 px-6 pb-6 pt-3">
        <h3 className="text-xl font-medium text-[var(--lg-on-surface)] drop-shadow-md transition-colors">
          {espacio.nombre}
        </h3>
        <div className="flex items-center gap-2 text-[var(--lg-on-surface-variant)] text-sm">
          <span>{`◈ ${resumen.subproyectos} subproyectos · ⚠ ${resumen.agentesHigiene} agentes de higiene`}</span>
        </div>
      </div>

      {/* Eliminar: solo espacios de prueba. San Martín y Cerro Verde son permanentes
          y nunca reciben este botón. Se muestra en la tarjeta activa para no
          borrar por accidente una de las laterales. */}
      {onDelete && isActive && esEspacioEliminable(espacio) && (
        <button
          type="button"
          aria-label={`Eliminar ${espacio.nombre}`}
          title="Eliminar este espacio de prueba"
          className="absolute bottom-5 right-5 z-30 w-9 h-9 rounded-full flex items-center justify-center border backdrop-blur-md transition-all duration-200 hover:scale-110"
          style={{
            background: 'rgba(0, 0, 0, 0.45)',
            borderColor: 'rgba(255, 255, 255, 0.15)',
            color: 'var(--lg-error)',
          }}
          onClick={(e) => {
            e.stopPropagation();
            onDelete(espacio);
          }}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <span className="material-symbols-outlined text-[20px]">delete</span>
        </button>
      )}

      <div
        className="absolute inset-0 z-[15] opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none"
        style={{ background: `rgba(${color}, 0.05)` }}
      />
    </div>
  );
}
