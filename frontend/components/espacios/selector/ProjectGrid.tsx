'use client';

import { IconLayoutGrid, IconList, IconSearch, IconX } from '@tabler/icons-react';
import { flushSync } from 'react-dom';
import styles from './Projects.module.css';
import { useRef, useState } from 'react';
import type { Espacio } from '@/modules/espacios/types';
import { ProjectCard } from './ProjectCard';

interface ProjectGridProps {
  espacios: Espacio[];
  onSelect: (espacio: Espacio) => void;
  /** Eliminar un entorno demo (solo las tarjetas demo muestran el botón). */
  onDelete?: (espacio: Espacio) => void;
}

export function ProjectGrid({ espacios, onSelect, onDelete }: ProjectGridProps) {
  const [query, setQuery] = useState('');
  const [list, setList] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const term = normalize(query.trim());
  const results = espacios.filter(({ nombre, codigo }) =>
    [nombre, codigo].some(value => normalize(value).includes(term)),
  );

  function clearSearch() {
    setQuery('');
    search.current?.focus();
  }

  function changeView(next: boolean) {
    if (next === list) return;
    if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.startViewTransition(() => flushSync(() => setList(next)));
    } else {
      setList(next);
    }
  }

  return (
    <>
      <div className={styles.tools}>
        <div className={styles.search}>
          <IconSearch size={19} aria-hidden="true" />
          <input ref={search} type="search" aria-label="Buscar proyecto" placeholder="Buscar proyecto"
            value={query} onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Escape') clearSearch();
            }} />
          {query && (
            <button type="button" onClick={clearSearch} aria-label="Limpiar búsqueda" title="Limpiar búsqueda (Esc)">
              <IconX size={18} aria-hidden="true" />
            </button>
          )}
        </div>
        <p aria-live="polite">{results.length} {results.length === 1 ? 'proyecto' : 'proyectos'}</p>
        <div className={styles.switcher} role="group" aria-label="Vista de proyectos">
          <button type="button" aria-label="Cuadrícula" aria-pressed={!list} onClick={() => changeView(false)}>
            <IconLayoutGrid size={19} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Lista" aria-pressed={list} onClick={() => changeView(true)}>
            <IconList size={21} aria-hidden="true" />
          </button>
        </div>
      </div>
      {!espacios.length ? (
        <p className={styles.empty}>Aún no hay proyectos. Crea el primero para empezar.</p>
      ) : !results.length && (
        <p className={styles.empty} role="status">No hay proyectos que coincidan con la búsqueda.</p>
      )}
      <div className={list ? styles.list : styles.grid}>
        {results.map(espacio => (
          <ProjectCard key={espacio.id} espacio={espacio} onClick={() => onSelect(espacio)} onDelete={onDelete} />
        ))}
      </div>
    </>
  );
}

function normalize(value: string) {
  return value.toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '');
}
