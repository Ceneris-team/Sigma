'use client';

import { useState } from 'react';
import type { Espacio } from '@/modules/espacios/types';
import { ProjectCard } from './ProjectCard';

interface ProjectCarouselProps {
  espacios: Espacio[];
  onSelect: (espacio: Espacio) => void;
}

export function ProjectCarousel({ espacios, onSelect }: ProjectCarouselProps) {
  const [paused, setPaused] = useState(false);

  if (espacios.length === 0) {
    return (
      <div className="text-center text-[var(--lg-on-surface-variant)]">
        No hay espacios todavía. Crea el primero con el botón inferior derecho.
      </div>
    );
  }

  // Más cards → radio mayor, para que no se encimen.
  const radius = Math.max(420, espacios.length * 90);

  return (
    <div className="carousel-container w-full h-full flex items-center justify-center">
      <div
        className={`carousel ${paused ? 'paused' : ''}`}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        {espacios.map((espacio, i) => (
          <ProjectCard
            key={espacio.id}
            espacio={espacio}
            angle={(i * 360) / espacios.length}
            radius={radius}
            onClick={() => onSelect(espacio)}
          />
        ))}
      </div>
    </div>
  );
}
