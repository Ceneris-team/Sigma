'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useParams, usePathname } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { rutaRelativa } from '@/lib/modulos-rutas';
import type { PermisosMap } from '@/types/auth.types';
import { PlantillaError, PlantillaEsqueleto } from '@/components/fichas-plantilla/PlantillaPanelUi';
import { puedeAbrirAnalisisDatos, type NavegacionGases } from './acceso-analisis-datos';

const PermisosGases = createContext({ soloConsulta: false, puedeImportar: false });

export function useSoloConsultaGases() {
  return useContext(PermisosGases).soloConsulta;
}

export function usePuedeImportarGases() {
  return useContext(PermisosGases).puedeImportar;
}

/** No monta el análisis ni importa lecturas hasta confirmar el acceso con el API. */
export function AccesoAnalisisDatos({ children }: { children: ReactNode }) {
  const { codigo } = useParams<{ codigo: string }>();
  const ruta = rutaRelativa(usePathname());
  const [acceso, setAcceso] = useState<{ codigo: string; permitido: boolean; soloConsulta: boolean; puedeImportar: boolean } | null>(null);

  useEffect(() => {
    let vigente = true;
    Promise.all([
      apiFetch<NavegacionGases>(`/configuracion-espacio/${encodeURIComponent(codigo)}/navegacion`),
      apiFetch<PermisosMap>('/auth/permisos'),
    ])
      .then(([n, permisos]) => {
        const puedeRevisar = permisos.campo?.includes('fichas_revisar') === true;
        const puedeImportar = puedeRevisar || permisos.campo?.includes('gases_importar') === true;
        const soloConsulta = !puedeRevisar && (puedeImportar || permisos.campo?.includes('gases_consultar') === true);
        if (vigente) setAcceso({ codigo, permitido: puedeAbrirAnalisisDatos(n, codigo), soloConsulta, puedeImportar });
      })
      .catch(() => {
        if (vigente) setAcceso({ codigo, permitido: false, soloConsulta: false, puedeImportar: false });
      });
    return () => { vigente = false; };
  }, [codigo]);

  if (!acceso || acceso.codigo !== codigo) return <PlantillaEsqueleto />;
  if (!acceso.permitido) return <PlantillaError>No se pudo habilitar el análisis de gases. Comprueba que el módulo esté activo en este espacio y que tu rol tenga acceso.</PlantillaError>;
  if (acceso.soloConsulta && ruta !== '/analisis-datos' && ruta !== '/analisis-datos/jornadas'
    && !(acceso.puedeImportar && ruta === '/analisis-datos/importar')) {
    return <PlantillaError>Tu permiso de consulta permite abrir Panel y Jornadas.</PlantillaError>;
  }
  return <PermisosGases.Provider value={acceso}>{children}</PermisosGases.Provider>;
}
