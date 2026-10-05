import { apiFetch, ApiError } from '@/lib/api';
import { getApiUrl } from '@/lib/api-url';
import { esAgenteSanMartin } from '@/app/(espacios)/espacios/[codigo]/(app)/campo/ficha-campo.config';
import type {
  AgentesResponse,
  GenerarInformeResponse,
  AprobarInformeResponse,
  InformeItem,
  InformeVersion,
  ResultadosResponse,
  AvanceResponse,
  ProgramadosResponse,
  UsoProyecto,
} from './informes.types';

/**
 * `agentes_monitoreo` es una tabla COMPARTIDA por San Martín y Cerro Verde.
 * Desde la migración 0071 el backend ya filtra estos endpoints por
 * `catalogo_san_martin`, así que este filtro es la segunda barrera: cubre el
 * rato en que el frontend va desplegado y el backend todavía no, y mantiene la
 * misma regla que el selector de /campo, que sí depende de ella porque
 * `GET /monitoreo/agentes` se deja sin filtrar para Cerro Verde.
 */
function soloAgentesSanMartin<T>(lista: T[], nombreDe: (item: T) => string): T[] {
  return lista.filter((item) => esAgenteSanMartin(nombreDe(item)));
}

function toError(err: unknown): Error {
  if (err instanceof ApiError) return new Error(err.message);
  if (err instanceof Error) return err;
  return new Error('Error de conexión con el servidor');
}

function descargarBlob(blob: Blob, fileName: string): void {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

export const informesService = {
  /* ── Listar proyectos ─────────────────────────────────────────────── */
  listarProyectos: async (): Promise<{ id: string; nombre: string; codigo: string | null }[]> => {
    try {
      return await apiFetch('/proyectos');
    } catch (e) {
      throw toError(e);
    }
  },

  /* ── Catálogo de agentes del espacio, sin proyecto (cero fichas) ──── */
  listarAgentesCatalogo: async (): Promise<Pick<AgentesResponse, 'agentes' | 'totalesEstados'>> => {
    try {
      const res: AgentesResponse = await apiFetch('/informes/agentes');
      return { ...res, agentes: soloAgentesSanMartin(res.agentes, (a) => a.agente.nombre) };
    } catch (e) {
      throw toError(e);
    }
  },

  /* ── Listar agentes con fichas por proyecto ───────────────────────── */
  listarAgentesConFichas: async (proyectoId: string): Promise<AgentesResponse> => {
    try {
      const res: AgentesResponse = await apiFetch(`/informes/proyecto/${proyectoId}/agentes`);
      return { ...res, agentes: soloAgentesSanMartin(res.agentes, (a) => a.agente.nombre) };
    } catch (e) {
      throw toError(e);
    }
  },

  /* ── Listar informes por proyecto ─────────────────────────────────── */
  listarPorProyecto: async (proyectoId: string): Promise<InformeItem[]> => {
    try {
      return await apiFetch(`/informes/proyecto/${proyectoId}`);
    } catch (e) {
      throw toError(e);
    }
  },

  /* ── Generar informe PDF ──────────────────────────────────────────── */
  generar: async (data: { proyectoId: string; agenteId: string; notasRevision?: string }): Promise<GenerarInformeResponse> => {
    try {
      return await apiFetch('/informes/generar', { method: 'POST', body: data });
    } catch (e) {
      throw toError(e);
    }
  },

  /* ── Previsualizar informe PDF (devuelve blob) ────────────────────── */
  previsualizar: async (data: { proyectoId: string; agenteId: string }): Promise<Blob> => {
    try {
      const res = await fetch(`${getApiUrl()}/informes/previsualizar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new ApiError(res.status, errBody?.message ?? 'Error del servidor');
      }
      const raw = await res.blob();
      if (raw.type === 'application/pdf') return raw;
      return new Blob([await raw.arrayBuffer()], { type: 'application/pdf' });
    } catch (e) {
      throw toError(e);
    }
  },

  /** Genera el borrador y lo descarga (sin abrir visor ni pestaña nueva). */
  previsualizarDescarga: async (
    data: { proyectoId: string; agenteId: string },
    fileName: string,
  ): Promise<void> => {
    const blob = await informesService.previsualizar(data);
    descargarBlob(blob, fileName);
  },

  /* ── Aprobar informe ──────────────────────────────────────────────── */
  aprobar: async (data: { versionId: string; notasRevision?: string }): Promise<AprobarInformeResponse> => {
    try {
      return await apiFetch('/informes/aprobar', { method: 'PATCH', body: data });
    } catch (e) {
      throw toError(e);
    }
  },

  /* ── Aprobación de ficha dentro de Informes (independiente por ficha) ── */
  aprobarFichaInforme: async (fichaId: string): Promise<void> => {
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/aprobar-informe`, { method: 'PATCH' });
    } catch (e) {
      throw toError(e);
    }
  },

  quitarAprobacionFichaInforme: async (fichaId: string): Promise<void> => {
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/quitar-aprobado-informe`, { method: 'PATCH' });
    } catch (e) {
      throw toError(e);
    }
  },

  /* ── Eliminar ficha de campo ──────────────────────────────────────── */
  eliminarFicha: async (fichaId: string): Promise<void> => {
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}`, { method: 'DELETE' });
    } catch (e) {
      throw toError(e);
    }
  },

  /* ── Descargar versión PDF ────────────────────────────────────────── */
  descargar: async (versionId: string, fileName: string): Promise<void> => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'}/informes/version/${versionId}/descargar`, {
        method: 'GET',
        credentials: 'include',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new ApiError(res.status, data?.message ?? 'Error del servidor');
      }
      const blob = await res.blob();
      descargarBlob(blob, fileName);
    } catch (e) {
      throw toError(e);
    }
  },

  /* ── Obtener versión (metadata) ───────────────────────────────────── */
  obtenerVersion: async (versionId: string): Promise<InformeVersion & { informe: InformeItem }> => {
    try {
      return await apiFetch(`/informes/version/${versionId}`);
    } catch (e) {
      throw toError(e);
    }
  },

  /* ── Resultados consolidados (HU-13) ──────────────────────────────── */
  obtenerResultados: async (proyectoId: string, agenteId: string): Promise<ResultadosResponse> => {
    try {
      return await apiFetch(`/informes/proyecto/${proyectoId}/agente/${agenteId}/resultados`);
    } catch (e) {
      throw toError(e);
    }
  },

  exportarResultadosWord: (proyectoId: string, agenteId: string): void => {
    const url = `${getApiUrl()}/informes/proyecto/${proyectoId}/agente/${agenteId}/resultados/export/word`;
    window.open(url, '_blank');
  },

  /* ── Programación de evaluaciones (Programado) ────────────────────── */
  listarProgramados: async (proyectoId: string): Promise<ProgramadosResponse> => {
    try {
      const res: ProgramadosResponse = await apiFetch(`/informes/proyecto/${proyectoId}/programados`);
      return { ...res, agentes: soloAgentesSanMartin(res.agentes, (a) => a.agenteNombre) };
    } catch (e) {
      throw toError(e);
    }
  },

  guardarProgramados: async (
    proyectoId: string,
    items: { agenteId: string; cantidadProgramada: number }[],
  ): Promise<ProgramadosResponse> => {
    try {
      const res: ProgramadosResponse = await apiFetch(`/informes/proyecto/${proyectoId}/programados`, {
        method: 'PATCH',
        body: { items },
      });
      return { ...res, agentes: soloAgentesSanMartin(res.agentes, (a) => a.agenteNombre) };
    } catch (e) {
      throw toError(e);
    }
  },

  /* ── Uso del sistema por proyecto (adopción) ──────────────────────── */
  obtenerUsoPorProyecto: async (): Promise<UsoProyecto[]> => {
    try {
      return await apiFetch('/informes/uso-por-proyecto');
    } catch (e) {
      throw toError(e);
    }
  },

  /* ── Dashboard de avance de evaluaciones ocupacionales ────────────── */
  obtenerAvance: async (proyectoId: string): Promise<AvanceResponse> => {
    try {
      const res: AvanceResponse = await apiFetch(`/informes/proyecto/${proyectoId}/avance`);
      return { ...res, agentes: soloAgentesSanMartin(res.agentes, (a) => a.agenteNombre) };
    } catch (e) {
      throw toError(e);
    }
  },

  exportarAvanceExcel: async (proyectoId: string, fileName: string): Promise<void> => {
    try {
      const res = await fetch(`${getApiUrl()}/informes/proyecto/${proyectoId}/avance/export`, {
        method: 'GET',
        credentials: 'include',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new ApiError(res.status, data?.message ?? 'Error del servidor');
      }
      const blob = await res.blob();
      descargarBlob(blob, fileName);
    } catch (e) {
      throw toError(e);
    }
  },
};
