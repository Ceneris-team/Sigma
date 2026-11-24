"use client";

import { Suspense, type ReactNode } from "react";
import { AccesoAnalisisDatos } from "@/modules/monitoreo/AccesoAnalisisDatos";
import { PlantillaEsqueleto } from "@/components/fichas-plantilla/PlantillaPanelUi";
import { ModuloGasesProvider } from "./ModuloGases";
import { MarcoGases } from "./MarcoGases";

/**
 * HU-06: el módulo de gases tiene una ruta por pantalla (Panel, Importar,
 * Jornadas, Reportes, Configuración). Este layout las envuelve a todas: confirma
 * el acceso una sola vez, carga lo compartido (`ModuloGasesProvider`) y pinta
 * las pestañas, los filtros, la ayuda lateral y el asistente (`MarcoGases`).
 *
 * `useSearchParams()` (los filtros viven en la URL) necesita un Suspense por
 * encima o `next build` rompe el pre-render.
 */
export default function AnalisisDatosLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <AccesoAnalisisDatos>
      <Suspense fallback={<PlantillaEsqueleto filas={3} alto="h-28" />}>
        <ModuloGasesProvider>
          <MarcoGases>{children}</MarcoGases>
        </ModuloGasesProvider>
      </Suspense>
    </AccesoAnalisisDatos>
  );
}
