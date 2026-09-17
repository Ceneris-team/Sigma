'use client';

import { useState } from 'react';
import type { Espacio } from '@/modules/espacios/types';
import { ProjectCard } from './ProjectCard';

interface ProjectCarouselProps {
  espacios: Espacio[];
  onSelect: (espacio: Espacio) => void;
  /** Eliminar un entorno demo (solo las tarjetas demo muestran el botón). */
  onDelete?: (espacio: Espacio) => void;
}

export function ProjectCarousel({ espacios, onSelect, onDelete }: ProjectCarouselProps) {
  const [rawIndex, setRawIndex] = useState(0);

  if (espacios.length === 0) {
    return (
      <div className="text-center text-[var(--lg-on-surface-variant)]">
        No hay espacios todavía. Crea el primero con el botón inferior derecho.
      </div>
    );
  }

  // Al eliminar la última tarjeta el índice guardado puede quedar fuera de rango.
  const activeIndex = Math.min(rawIndex, espacios.length - 1);
  const isFirst = activeIndex === 0;
  const isLast = activeIndex === espacios.length - 1;

  function goPrev() {
    setRawIndex(Math.max(0, activeIndex - 1));
  }

  function goNext() {
    setRawIndex(Math.min(espacios.length - 1, activeIndex + 1));
  }

  function handleCardClick(index: number, espacio: Espacio) {
    if (index === activeIndex) {
      onSelect(espacio);
    } else {
      setRawIndex(index);
    }
  }

  // Renderizamos la tarjeta activa al final para que quede por encima en el
  // orden de pintado real del navegador: dentro de un contenedor con
  // transform-style: preserve-3d, el z-index inline no siempre se respeta de
  // forma consistente frente al orden del DOM, lo que puede hacer que una
  // tarjeta secundaria intercepte el clic de la tarjeta activa (o viceversa).
  const renderOrder = espacios
    .map((espacio, i) => ({ espacio, i }))
    .sort((a, b) => Number(a.i === activeIndex) - Number(b.i === activeIndex));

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
        {renderOrder.map(({ espacio, i }) => (
          <ProjectCard
            key={espacio.id}
            espacio={espacio}
            offset={i - activeIndex}
            isActive={i === activeIndex}
            onClick={() => handleCardClick(i, espacio)}
            onDelete={onDelete}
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
