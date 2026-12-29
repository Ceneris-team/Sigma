import { IconArrowRight, IconFlask, IconFolders, IconTrash } from '@tabler/icons-react';
import styles from './Projects.module.css';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import { esEspacioEliminable, fetchResumenEspacio, type ResumenEspacio } from '@/modules/espacios/api';
import { ESTADO_COLOR, ESTADO_LABEL } from '@/modules/espacios/constants';
import type { Espacio } from '@/modules/espacios/types';

interface ProjectCardProps {
  espacio: Espacio;
  onClick: () => void;
  /** Solo se invoca desde tarjetas eliminables: los programas reales no tienen botón de eliminar. */
  onDelete?: (espacio: Espacio) => void;
}

export function ProjectCard({ espacio, onClick, onDelete }: ProjectCardProps) {
  const [resumen, setResumen] = useState<ResumenEspacio | null>(null);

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

  return (
    <article className={styles.card} style={{ viewTransitionName: `project-${espacio.id}` }}>
      <button type="button" onClick={onClick} className={styles.open}
        onPointerMove={event => {
          if (event.pointerType !== 'mouse') return;
          const button = event.currentTarget;
          const bounds = button.getBoundingClientRect();
          button.style.setProperty('--spot-x', `${event.clientX - bounds.left}px`);
          button.style.setProperty('--spot-y', `${event.clientY - bounds.top}px`);
        }}>
        <span className={styles.photo} style={{ backgroundColor: `rgb(${espacio.colorRgb})` }}>
          {espacio.imagenUrl && <Image src={espacio.imagenUrl} alt="" fill unoptimized />}
        </span>
        <span className={styles.status}>
          <span style={{ backgroundColor: `rgb(${estadoColor})` }} />
          {estadoLabel}
        </span>
        <span className={styles.details}>
          <span className={styles.name}>{espacio.nombre}</span>
          <span className={styles.metrics}>
            <span>
              <IconFolders size={17} aria-hidden="true" />
              {resumen?.subproyectos ?? '…'} {resumen?.subproyectos === 1 ? 'subproyecto' : 'subproyectos'}
            </span>
            <span>
              <IconFlask size={17} aria-hidden="true" />
              {resumen?.agentesHigiene ?? '…'} {resumen?.agentesHigiene === 1 ? 'agente' : 'agentes'} de higiene
            </span>
          </span>
        </span>
        <span className={styles.action}>
          Abrir proyecto <IconArrowRight size={21} aria-hidden="true" />
        </span>
      </button>
      {onDelete && esEspacioEliminable(espacio) && (
        <button type="button" aria-label={`Eliminar ${espacio.nombre}`} title="Eliminar este espacio de prueba"
          className={styles.remove} onClick={() => onDelete(espacio)}>
          <IconTrash size={18} aria-hidden="true" />
        </button>
      )}
    </article>
  );
}
