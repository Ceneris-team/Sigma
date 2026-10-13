'use client';

import { useEffect, useState } from 'react';
import { listarCatalogo } from './api';
import { CAT_GENERAL } from './campos-catalogo';

/**
 * Catálogo del "Responsable de la revisión" (el Administrador de Contrato que
 * autoriza la cadena). Es la misma persona para todas las cadenas de Cerro
 * Verde, así que vive en el grupo General (ver `campos-catalogo.ts`).
 * Administrable desde `/espacios/[codigo]/catalogos`.
 */
export const CAMPO_RESPONSABLE_REVISION = CAT_GENERAL.RESPONSABLE_REVISION;

/**
 * Catálogo del "Supervisor Responsable" (Supervisor de Ceneris) — el mismo
 * que `CondicionesAmbientalesModal` usa para prellenar `caSupervisorCeneris`
 * (comparten lista por pedido explícito del cliente, ver migración 0069).
 */
export const CAMPO_SUPERVISOR_RESPONSABLE = CAT_GENERAL.SUPERVISOR_RESPONSABLE;

/**
 * Valores activos de un catálogo, para las pantallas de agente que no cargan
 * el mapa completo de catálogos.
 *
 * `respaldo` es la lista que la pantalla traía hardcodeada antes de que el
 * campo fuera administrable: se usa **solo** mientras el catálogo no tenga
 * ninguna opción cargada (o si la petición falla, p. ej. sin sesión o sin
 * red). Así el formulario nunca se queda con un desplegable vacío por un
 * problema de red o por un catálogo que el supervisor todavía no tocó, y en
 * cuanto haya opciones en BD manda la BD.
 */
export function useOpcionesCatalogo(campo: string, respaldo: readonly string[] = []): string[] {
  const [opciones, setOpciones] = useState<string[]>([]);

  useEffect(() => {
    let vivo = true;
    listarCatalogo(campo)
      .then((filas) => {
        if (vivo) setOpciones(filas.filter((f) => f.activo).map((f) => f.valor));
      })
      .catch(() => {
        /* sin sesión o sin catálogo: se queda con el respaldo, no se rompe nada */
      });
    return () => {
      vivo = false;
    };
  }, [campo]);

  return opciones.length ? opciones : [...respaldo];
}
