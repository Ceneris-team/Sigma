'use client';

import { useEffect, useState } from 'react';
import { listarCatalogo } from './api';

/**
 * Catálogo del "Responsable de la revisión" (el Administrador de Contrato que
 * autoriza la cadena). Nació con Dosimetría, pero es la misma persona para
 * todos los agentes de Cerro Verde, así que se reutiliza tal cual en vez de
 * duplicarlo con otro prefijo — mismo criterio con el que
 * `CondicionesAmbientalesModal` reutiliza `dosimetria_supervisor`.
 * Administrable desde `/inicioCV/catalogos`.
 */
export const CAMPO_RESPONSABLE_REVISION = 'dosimetria_responsable_revision';

/**
 * Valores activos de un catálogo, para las pantallas de agente que no cargan
 * el mapa completo de catálogos (las 6 de la familia de Polvo). Mismo patrón
 * que `useControlesImplementados`, pero parametrizado por campo.
 *
 * Si la petición falla devuelve una lista vacía: el `<select>` queda solo con
 * "Seleccione...", nunca rompe el formulario.
 */
export function useOpcionesCatalogo(campo: string): string[] {
  const [opciones, setOpciones] = useState<string[]>([]);

  useEffect(() => {
    let vivo = true;
    listarCatalogo(campo)
      .then((filas) => {
        if (vivo) setOpciones(filas.filter((f) => f.activo).map((f) => f.valor));
      })
      .catch(() => {
        /* sin sesión o sin catálogo: el select queda vacío, no se rompe nada */
      });
    return () => {
      vivo = false;
    };
  }, [campo]);

  return opciones;
}
