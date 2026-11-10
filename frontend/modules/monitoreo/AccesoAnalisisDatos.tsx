'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { CvError, CvEsqueleto } from '@/components/cerro-verde/CvPanelUi';
import { puedeAbrirAnalisisDatos, type NavegacionGases } from './acceso-analisis-datos';

/** No monta el análisis ni importa lecturas hasta confirmar el acceso con el API. */
export function AccesoAnalisisDatos({ children }: { children: ReactNode }) {
  const { codigo } = useParams<{ codigo: string }>();
  const [acceso, setAcceso] = useState<{ codigo: string; permitido: boolean } | null>(null);

  useEffect(() => {
    let vigente = true;
    apiFetch<NavegacionGases>(`/configuracion-espacio/${encodeURIComponent(codigo)}/navegacion`)
      .then((n) => {
        if (vigente) setAcceso({ codigo, permitido: puedeAbrirAnalisisDatos(n, codigo) });
      })
      .catch(() => {
        if (vigente) setAcceso({ codigo, permitido: false });
      });
    return () => { vigente = false; };
  }, [codigo]);

  if (!acceso || acceso.codigo !== codigo) return <CvEsqueleto />;
  if (!acceso.permitido) return <CvError>No se pudo habilitar el análisis de gases. Comprueba que el módulo esté activo en este espacio y que tu rol tenga acceso.</CvError>;
  return children;
}
