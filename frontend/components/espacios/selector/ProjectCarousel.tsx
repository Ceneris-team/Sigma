'use client';

import { useState } from 'react';
import type { Espacio } from '@/modules/espacios/types';
import { ProjectCard } from './ProjectCard';

interface ProjectCarouselProps {
  espacios: Espacio[];
  onSelect: (espacio: Espacio) => void;
}

export function ProjectCarousel({ espacios, onSelect }: ProjectCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  if (espacios.length === 0) {
    return (
      <div className="text-center text-[var(--lg-on-surface-variant)]">
        No hay espacios todavía. Crea el primero con el botón inferior derecho.
      </div>
    );
  }

  const isFirst = activeIndex === 0;
  const isLast = activeIndex === espacios.length - 1;

  function goPrev() {
    setActiveIndex((i) => Math.max(0, i - 1));
  }

  function goNext() {
    setActiveIndex((i) => Math.min(espacios.length - 1, i + 1));
  }

  function handleCardClick(index: number, espacio: Espacio) {
    if (index === activeIndex) {
      onSelect(espacio);
    } else {
      setActiveIndex(index);
    }
  }

  return (
    <div className="carousel-container w-full h-full flex items-center justify-center relative">
      <button
        type="button"
        aria-label="Proyecto anterior"
        disabled={isFirst}
        onClick={goPrev}
        className="carousel-nav-btn left-6 md:left-12"
      >
        <span className="material-symbols-outlined">chevron_left</span>
      </button>

      <div className="carousel">
        {espacios.map((espacio, i) => (
          <ProjectCard
            key={espacio.id}
            espacio={espacio}
            offset={i - activeIndex}
            isActive={i === activeIndex}
            onClick={() => handleCardClick(i, espacio)}
          />
        ))}
      </div>

      <button
        type="button"
        aria-label="Proyecto siguiente"
        disabled={isLast}
        onClick={goNext}
        className="carousel-nav-btn right-6 md:right-12"
      >
        <span className="material-symbols-outlined">chevron_right</span>
      </button>
    </div>
  );
}
