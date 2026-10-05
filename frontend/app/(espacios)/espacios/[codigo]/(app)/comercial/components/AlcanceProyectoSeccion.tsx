'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconLoader2 } from '@tabler/icons-react';
import { comercialService } from '@/modules/comercial/comercial.service';
import type { AlcanceServicio } from '@/modules/comercial/types';
import { AlcanceServicioVista } from './AlcanceServicioVista';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

interface Props {
  proyectoId: string;
  /** Ruta base para editar alcance (por defecto Comercial). */
  editarHref?: string;
}

/**
 * Bloque reutilizable: muestra el mensaje AC cuando no hay alcance
 * o el resumen cuando ya está definido. Usar en detalle de proyecto (Cronograma, etc.).
 */
export function AlcanceProyectoSeccion({
  proyectoId,
  editarHref,
}: Props) {
  const [alcance, setAlcance] = useState<AlcanceServicio | null>(null);
  const [loading, setLoading] = useState(true);

  const hrefEditar = editarHref ?? enEspacio(`/comercial/${proyectoId}`);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void comercialService
        .obtenerAlcance(proyectoId)
        .then((data) => {
          if (!cancelled) setAlcance(data);
        })
        .catch(() => {
          if (!cancelled) {
            setAlcance({
              definido: false,
              tipoMonitoreo: null,
              cantidadPuntos: null,
              entregablesEsperados: null,
              agentes: [],
              updatedAt: null,
            });
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [proyectoId]);

  if (loading) {
    return (
      <p className="text-xs text-gray-400 flex items-center gap-2 py-4">
        <IconLoader2 size={14} className="animate-spin" /> Cargando alcance…
      </p>
    );
  }

  if (!alcance) return null;

  return (
    <div className="mb-5">
      <div className="flex items-center justify-between px-1 mb-2">
        <p className="text-[11px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide">
          Alcance del servicio
        </p>
        <Link
          href={hrefEditar}
          className="text-[11px] text-[#185FA5] dark:text-[#5ba3d9] hover:underline"
        >
          {alcance.definido ? 'Editar en Comercial →' : 'Definir alcance →'}
        </Link>
      </div>
      <AlcanceServicioVista alcance={alcance} />
    </div>
  );
}
