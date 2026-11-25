'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { PlantillaError, PlantillaEsqueleto } from '@/components/fichas-plantilla/PlantillaPanelUi';
import { puedeAbrirAnalisisDatos, type NavegacionGases } from './acceso-analisis-datos';

const GasesSoloLectura = createContext(false);

export function useGasesSoloLectura() {
  return useContext(GasesSoloLectura);
}

/** No monta el análisis ni importa lecturas hasta confirmar el acceso con el API. */
export function AccesoAnalisisDatos({ children }: { children: ReactNode }) {
  const { codigo } = useParams<{ codigo: string }>();
  const [acceso, setAcceso] = useState<{ codigo: string; permitido: boolean; soloLectura: boolean } | null>(null);

  useEffect(() => {
    let vigente = true;
    apiFetch<NavegacionGases>(`/configuracion-espacio/${encodeURIComponent(codigo)}/navegacion`)
      .then((n) => {
        if (vigente) setAcceso({
          codigo,
          permitido: puedeAbrirAnalisisDatos(n, codigo),
          soloLectura: n.accesoGases === 'solo_lectura',
        });
      })
      .catch(() => {
        if (vigente) setAcceso({ codigo, permitido: false, soloLectura: false });
      });
    return () => { vigente = false; };
  }, [codigo]);

  if (!acceso || acceso.codigo !== codigo) return <PlantillaEsqueleto />;
  if (!acceso.permitido) return <PlantillaError>No se pudo habilitar el análisis de gases. Comprueba que el módulo esté activo en este espacio y que tu rol tenga acceso.</PlantillaError>;
  return (
    <GasesSoloLectura.Provider value={acceso.soloLectura}>
      {acceso.soloLectura && (
        <p role="status" className="mb-4 rounded-xl border border-[var(--lg-overlay-border)] p-3 text-sm">
          El complemento de gases está en solo lectura. Puedes consultar y descargar los datos existentes.
        </p>
      )}
      {children}
    </GasesSoloLectura.Provider>
  );
}
