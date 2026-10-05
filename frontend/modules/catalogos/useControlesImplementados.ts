'use client';

import { useEffect, useState } from 'react';
import { listarCatalogo } from './api';

/** Campo del catálogo compartido por todos los agentes de la familia (sin prefijo de agente). */
export const CAMPO_CONTROLES_IMPLEMENTADOS = 'cv_control_implementado';

/**
 * Opciones de "Verificación de controles implementados" (colectores de polvo,
 * conectores de agua en fajas, campanas extractoras…). Es un hook aparte para que
 * las 6 pantallas de agente que aún no cargan catálogos puedan usarlo con una sola
 * línea, sin tocar su efecto de carga inicial.
 *
 * Si la petición falla se devuelve una lista vacía: el campo del formulario es de
 * texto libre, así que el monitorista puede escribir el control igualmente.
 */
export function useControlesImplementados(): string[] {
  const [opciones, setOpciones] = useState<string[]>([]);

  useEffect(() => {
    let vivo = true;
    listarCatalogo(CAMPO_CONTROLES_IMPLEMENTADOS)
      .then((filas) => {
        if (vivo) setOpciones(filas.filter((f) => f.activo).map((f) => f.valor));
      })
      .catch(() => {
        /* sin sesión o sin catálogo: el campo sigue siendo escribible a mano */
      });
    return () => {
      vivo = false;
    };
  }, []);

  return opciones;
}
