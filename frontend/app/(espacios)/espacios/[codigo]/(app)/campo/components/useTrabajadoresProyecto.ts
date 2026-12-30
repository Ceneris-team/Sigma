'use client';

import { useEffect, useState } from 'react';
import { ApiError, apiFetch, getErrorMessage } from '@/lib/api';
import { cacheRosterProyecto, getRosterProyectoCached, type RosterPersonalProyecto } from '../campo-offline';

const VACIO: RosterPersonalProyecto[] = [];

export function useTrabajadoresProyecto(proyectoId: string) {
  const [consulta, setConsulta] = useState({ proyectoId: '', roster: VACIO, cargando: false, error: '', completada: false });

  useEffect(() => {
    if (!proyectoId) return;
    let vigente = true;
    const guardados = getRosterProyectoCached(proyectoId);
    // El personal se carga independientemente del catálogo de equipos.
    void (async () => {
      setConsulta({ proyectoId, roster: guardados, cargando: true, error: '', completada: false });
      try {
        const roster = await apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${encodeURIComponent(proyectoId)}`);
        if (!vigente) return;
        cacheRosterProyecto(proyectoId, roster);
        setConsulta({ proyectoId, roster, cargando: false, error: '', completada: true });
      } catch (error) {
        if (!vigente) return;
        const sinConexion = error instanceof ApiError && error.status === 0;
        setConsulta({ proyectoId, roster: sinConexion ? guardados : VACIO, cargando: false,
          error: sinConexion && guardados.length > 0 ? 'Sin conexión: se muestra el personal guardado del proyecto.'
            : getErrorMessage(error, 'No se pudo cargar el personal del proyecto.'), completada: true });
      }
    })();
    return () => { vigente = false; };
  }, [proyectoId]);

  return consulta.proyectoId === proyectoId ? consulta
    : { proyectoId, roster: VACIO, cargando: !!proyectoId, error: '', completada: false };
}

function normalizarBusqueda(valor: string): string {
  return valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function filtrarTrabajadores(roster: RosterPersonalProyecto[], consulta: string): RosterPersonalProyecto[] {
  const palabras = normalizarBusqueda(consulta).split(/\s+/).filter(Boolean);
  if (!palabras.length) return [];
  return roster.filter(persona => {
    const nombreYDni = normalizarBusqueda(`${persona.nombres ?? ''} ${persona.apellidos ?? ''} ${persona.dni ?? ''}`);
    return palabras.every(palabra => nombreYDni.includes(palabra));
  }).slice(0, 15);
}
