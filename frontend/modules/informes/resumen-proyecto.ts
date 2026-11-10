'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { reportesCampoService } from '@/modules/reportes-campo/reportes-campo.service';
import type { MonitoristaAvanceItem } from '@/modules/reportes-campo/types';
import { informesService } from './informes.service';
import type { AvanceResponse } from './informes.types';

const DIA_MS = 86_400_000;
/** Antes de este avance esperado todavía es normal que un agente no tenga evaluaciones completadas. */
const ESPERADO_MINIMO_ATENCION = 15;
/** Misma tolerancia con la que reportes-campo marca a un monitorista como retrasado. */
const TOLERANCIA_RETRASO = 10;

function aFecha(iso: string): Date {
  return new Date(`${iso.slice(0, 10)}T00:00:00`);
}

function inicioDelDia(fecha: Date): Date {
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
}

function diasEntre(desde: Date, hasta: Date): number {
  return Math.round((hasta.getTime() - desde.getTime()) / DIA_MS);
}

export function sumarDias(fecha: Date, dias: number): Date {
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + dias);
}

export function fmtDiaMes(fecha: Date): string {
  return fecha.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }).replace('.', '');
}

/** "4 días": tiempo desde una fecha, sin decimales. */
export function diasTranscurridos(iso: string, ahora = new Date()): number {
  return Math.max(0, Math.floor((ahora.getTime() - new Date(iso).getTime()) / DIA_MS));
}

function textoDias(dias: number): string {
  return dias === 1 ? '1 día' : `${dias} días`;
}

// ── Plazo y proyección ────────────────────────────────────────────────────────

export interface Plazo {
  inicio: Date;
  fin: Date;
  hoy: Date;
  /** Día del plazo, sin pasar del último. */
  diaActual: number;
  /** Días desde el inicio; a diferencia de `diaActual`, sigue contando tras el cierre. */
  diaHoy: number;
  diasTotales: number;
  /** Negativo cuando la fecha de cierre ya pasó. */
  diasRestantes: number;
  /** Porcentaje de avance que corresponde a la fecha de hoy. */
  esperado: number;
}

export function calcularPlazo(fechaInicio: string, fechaFin: string, ahora = new Date()): Plazo {
  const inicio = aFecha(fechaInicio);
  const fin = aFecha(fechaFin);
  const hoy = inicioDelDia(ahora);
  const diasTotales = Math.max(1, diasEntre(inicio, fin));
  const diaHoy = Math.max(0, diasEntre(inicio, hoy));
  const diaActual = Math.min(diasTotales, diaHoy);
  return {
    inicio,
    fin,
    hoy,
    diaActual,
    diaHoy,
    diasTotales,
    diasRestantes: diasEntre(hoy, fin),
    esperado: Math.round((diaActual / diasTotales) * 100),
  };
}

export interface ProyeccionCierre {
  fecha: Date;
  /** Días respecto al cierre programado; positivo significa que se atrasa. */
  desvio: number;
}

/** Cierre al ritmo actual. Sin evaluaciones completadas aún no hay ritmo del que partir. */
export function proyectarCierre(plazo: Plazo, completadas: number, programado: number): ProyeccionCierre | null {
  const transcurridos = diasEntre(plazo.inicio, plazo.hoy);
  if (completadas <= 0 || completadas >= programado || transcurridos <= 0) return null;
  const fecha = sumarDias(plazo.hoy, Math.ceil(((programado - completadas) * transcurridos) / completadas));
  return { fecha, desvio: diasEntre(plazo.fin, fecha) };
}

export function completadasDe(avance: AvanceResponse): number {
  const { aprobadas, porRevisar } = avance.totales.evaluaciones;
  return aprobadas + porRevisar;
}

// ── Monitoristas ──────────────────────────────────────────────────────────────

export type EstadoMonitorista = 'completado' | 'en_progreso' | 'retrasado';

export interface AvanceMonitorista {
  personalId: string;
  nombre: string;
  iniciales: string;
  porcentaje: number;
  estado: EstadoMonitorista;
}

/** Igual que el avance del proyecto: solo cuentan las fichas completadas, no los borradores. */
export function avanceDeMonitoristas(monitoristas: MonitoristaAvanceItem[], esperado: number): AvanceMonitorista[] {
  return monitoristas
    .filter((m) => m.actividadesPlanificadas > 0)
    .map((m) => {
      const porcentaje = Math.min(100, Math.round((m.fichasCompletas / m.actividadesPlanificadas) * 100));
      const estado: EstadoMonitorista =
        porcentaje >= 100 ? 'completado' : porcentaje < esperado - TOLERANCIA_RETRASO ? 'retrasado' : 'en_progreso';
      const nombre = `${m.nombres.split(' ')[0]} ${m.apellidos.split(' ')[0]}`;
      return {
        personalId: m.personalId,
        nombre,
        iniciales: `${m.nombres[0] ?? ''}${m.apellidos[0] ?? ''}`.toUpperCase(),
        porcentaje,
        estado,
      };
    })
    .sort((a, b) => a.porcentaje - b.porcentaje || a.nombre.localeCompare(b.nombre));
}

// ── Pendientes ────────────────────────────────────────────────────────────────

export interface Pendiente {
  clave: string;
  tipo: 'ficha' | 'agente' | 'revision' | 'persona';
  nivel: 'alto' | 'medio';
  titulo: string;
  detalle: string;
  accion: string;
  /** Relativo al espacio. */
  href: string;
}

function pendientesObservadas(avance: AvanceResponse): Pendiente[] {
  const { observadas } = avance.pendientes;
  const [primera] = observadas;
  if (!primera) return [];
  const dias = diasTranscurridos(primera.desde);
  const hace = dias === 0 ? 'hoy' : `hace ${textoDias(dias)}`;
  return [
    {
      clave: 'observadas',
      tipo: 'ficha',
      nivel: 'alto',
      titulo:
        observadas.length === 1
          ? `Ficha de ${primera.agenteNombre} observada sin corregir`
          : `${observadas.length} fichas observadas sin corregir`,
      detalle: observadas.length === 1 ? `Observada ${hace}` : `La más antigua se observó ${hace}`,
      accion: 'Ver observadas',
      href: '/campo/seguimiento?vista=observadas',
    },
  ];
}

function pendientesAgentes(avance: AvanceResponse, plazo: Plazo): Pendiente[] {
  if (plazo.esperado <= ESPERADO_MINIMO_ATENCION) return [];
  return avance.agentes
    .filter((a) => a.evaluaciones.aprobadas + a.evaluaciones.porRevisar === 0)
    .map((a) => {
      const { enBorrador, observadas, porIniciar } = a.evaluaciones;
      const etapas = [
        enBorrador > 0 ? `${enBorrador} en borrador` : '',
        observadas > 0 ? `${observadas} observadas` : '',
        porIniciar > 0 ? `${porIniciar} por iniciar` : '',
      ].filter(Boolean);
      return {
        clave: `agente-${a.agenteId}`,
        tipo: 'agente',
        nivel: 'alto',
        titulo: `${a.agenteNombre} sin evaluaciones completadas`,
        detalle: `0 de ${a.programado} · ${etapas.join(', ')}`,
        accion: 'Ver fichas',
        href: '/campo',
      };
    });
}

function pendienteRevision(avance: AvanceResponse): Pendiente[] {
  const { cantidad, desde } = avance.pendientes.porRevisar;
  if (cantidad === 0) return [];
  const dias = desde ? diasTranscurridos(desde) : 0;
  return [
    {
      clave: 'revision',
      tipo: 'revision',
      nivel: 'medio',
      titulo: cantidad === 1 ? '1 ficha espera revisión' : `${cantidad} fichas esperan revisión`,
      detalle: dias === 0 ? 'Llegaron hoy a la bandeja' : `La más antigua lleva ${textoDias(dias)} en la bandeja`,
      accion: 'Revisar',
      href: `/informes?proyecto_id=${avance.proyecto.id}`,
    },
  ];
}

function pendientesMonitoristas(monitoristas: AvanceMonitorista[], plazo: Plazo): Pendiente[] {
  return monitoristas
    .filter((m) => m.estado === 'retrasado')
    .map((m) => ({
      clave: `monitorista-${m.personalId}`,
      tipo: 'persona',
      nivel: 'medio',
      titulo: `${m.nombre} por debajo del avance esperado`,
      detalle: `${m.porcentaje}% frente al ${plazo.esperado}% esperado hoy`,
      accion: 'Ver detalle',
      href: '/campo/seguimiento',
    }));
}

/** Lo que el equipo debe atender en el proyecto, de lo más urgente a lo menos urgente. */
export function construirPendientes(avance: AvanceResponse, monitoristas: MonitoristaAvanceItem[]): Pendiente[] {
  const plazo = calcularPlazo(avance.proyecto.fechaInicio, avance.proyecto.fechaFin);
  return [
    ...pendientesObservadas(avance),
    ...pendientesAgentes(avance, plazo),
    ...pendienteRevision(avance),
    ...pendientesMonitoristas(avanceDeMonitoristas(monitoristas, plazo.esperado), plazo),
  ];
}

// ── Datos del proyecto en pantalla ────────────────────────────────────────────

/** Proyecto elegido en Inicio: la campana de la barra superior debe contar el mismo. */
let proyectoElegido: string | null = null;
const oyentes = new Set<() => void>();

function suscribir(oyente: () => void) {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

function leerElegido() {
  return proyectoElegido;
}

interface DatosProyecto {
  proyectoId: string;
  avance: AvanceResponse | null;
  monitoristas: MonitoristaAvanceItem[];
  error: string | null;
}

export interface ResumenProyecto {
  proyectos: { id: string; nombre: string }[];
  proyectoId: string;
  elegirProyecto: (id: string) => void;
  avance: AvanceResponse | null;
  monitoristas: MonitoristaAvanceItem[];
  loading: boolean;
  error: string | null;
}

function mensajeDe(e: unknown): string {
  return e instanceof Error ? e.message : 'Error inesperado';
}

/** `recarga`: al cambiar, vuelve a pedir los datos del proyecto. Con `activo` en false no pide nada. */
export function useResumenProyecto(activo: boolean, recarga?: string): ResumenProyecto {
  const elegido = useSyncExternalStore(suscribir, leerElegido, () => null);
  const [proyectos, setProyectos] = useState<{ id: string; nombre: string }[] | null>(null);
  const [errorLista, setErrorLista] = useState<string | null>(null);
  const [datos, setDatos] = useState<DatosProyecto | null>(null);

  useEffect(() => {
    if (!activo) return;
    let cancelado = false;
    informesService
      .listarProyectos()
      .then((lista) => {
        if (!cancelado) setProyectos(lista);
      })
      .catch((e) => {
        if (!cancelado) setErrorLista(mensajeDe(e));
      });
    return () => {
      cancelado = true;
    };
  }, [activo]);

  const lista = proyectos ?? [];
  const proyectoId = lista.some((p) => p.id === elegido) ? (elegido as string) : (lista[0]?.id ?? '');

  useEffect(() => {
    if (!activo || !proyectoId) return;
    let cancelado = false;
    Promise.all([
      informesService.obtenerAvance(proyectoId),
      // El detalle por monitorista es un extra: sin él, el resto del resumen sigue sirviendo.
      reportesCampoService.obtenerAvanceMonitoristas(proyectoId).catch(() => null),
    ])
      .then(([avance, equipo]) => {
        if (!cancelado) setDatos({ proyectoId, avance, monitoristas: equipo?.monitoristas ?? [], error: null });
      })
      .catch((e) => {
        if (!cancelado) setDatos({ proyectoId, avance: null, monitoristas: [], error: mensajeDe(e) });
      });
    return () => {
      cancelado = true;
    };
  }, [activo, proyectoId, recarga]);

  const elegirProyecto = useCallback((id: string) => {
    proyectoElegido = id;
    oyentes.forEach((oyente) => oyente());
  }, []);

  const vigentes = datos?.proyectoId === proyectoId ? datos : null;
  return {
    proyectos: lista,
    proyectoId,
    elegirProyecto,
    avance: vigentes?.avance ?? null,
    monitoristas: vigentes?.monitoristas ?? [],
    loading: errorLista === null && (proyectos === null || (proyectoId !== '' && vigentes === null)),
    error: errorLista ?? vigentes?.error ?? null,
  };
}
