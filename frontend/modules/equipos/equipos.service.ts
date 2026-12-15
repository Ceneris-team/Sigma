// frontend/modules/equipos/equipos.service.ts

import type { Equipo, EquipoDetalle, CertificadoHistorial, ResumenCalibracion, TipoEquipo, TipoUbicacion, HistorialEstadoRow } from './types';

// En el navegador usamos el proxy /api de Next.js para conservar la cookie HttpOnly.
// En SSR usamos la URL absoluta configurada en env.
const API = typeof window === 'undefined'
  ? (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001')
  : '/api';

export interface UltimoUsoData {
  id: string;
  responsableNombre: string;
  proyectoNombre: string;
  clienteNombre: string;
  sedeMineraNombre: string;
  fechaAsignacion: string;
  fechaDevolucion: string | null;
  observacionDevolucion: string | null;
  mensaje?: string;
}

export interface HistorialUsoRow {
  id: string;
  responsableNombre: string;
  proyectoNombre: string;
  clienteNombre: string;
  sedeMineraNombre: string;
  fechaAsignacion: string;
  fechaDevolucion: string | null;
  observacionDevolucion: string | null;
}

export interface HistorialUsosResponse {
  data: HistorialUsoRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export const equiposService = {

  listar: async (params?: {
    estadoCalibracion?: string;
    estadoOperatividad?: string;
    busqueda?: string;
    tipoEquipoId?: string;
    ubicacion?: TipoUbicacion;
    certificado?: string;
    page?: number;
    limit?: number;
  }): Promise<{ data: Equipo[]; total: number; page: number; limit: number; totalPages: number }> => {
    const qs = new URLSearchParams();
    if (params?.estadoCalibracion) qs.set('estadoCalibracion', params.estadoCalibracion);
    if (params?.estadoOperatividad) qs.set('estadoOperatividad', params.estadoOperatividad);
    if (params?.busqueda) qs.set('busqueda', params.busqueda);
    if (params?.tipoEquipoId) qs.set('tipoEquipoId', params.tipoEquipoId);
    if (params?.ubicacion) qs.set('ubicacion', params.ubicacion);
    if (params?.certificado) qs.set('certificado', params.certificado);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));

    const res = await fetch(`${API}/equipos?${qs.toString()}`, { credentials: 'include' });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      detail = Array.isArray(err.message) ? err.message.join(' · ') : (err.message ?? detail);
    } catch { /* respuesta no JSON */ }
    throw new Error(`Error al cargar equipos: ${detail}`);
  }
  return res.json();
},

  listarTipos: async (): Promise<TipoEquipo[]> => {
    const res = await fetch(`${API}/equipos/tipos`, { credentials: 'include' });
    if (!res.ok) throw new Error('Error al cargar tipos de equipo');
    return res.json();
  },

  obtenerPorId: async (id: string): Promise<EquipoDetalle> => {
    const res = await fetch(`${API}/equipos/${id}`, { credentials: 'include' });
    if (!res.ok) throw new Error('Equipo no encontrado');
    return res.json();
  },

  getHistorial: async (equipoId: string): Promise<CertificadoHistorial[]> => {
    const res = await fetch(`${API}/equipos/${equipoId}/certificados`, { credentials: 'include' });
    if (!res.ok) throw new Error('Error al cargar historial');
    return res.json();
  },

  crearEquipo: async (data: {
    tipoEquipoId: string;
    numeroSerie: string;
    nombreModelo?: string;
    marca?: string;
    estadoOperatividad?: string;
    ubicacion?: TipoUbicacion;
  }): Promise<EquipoDetalle> => {
    const res = await fetch(`${API}/equipos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(
        Array.isArray(err.message)
          ? err.message.join(' · ')
          : err.message ?? 'Error al registrar el equipo',
      );
    }
    return res.json();
  },

  cargarCertificado: async (
    equipoId: string,
    data: {
      archivo: File;
      numeroCertificado: string;
      laboratorio: string;
      fechaEmision: string;
      fechaVencimiento: string;
    },
  ): Promise<EquipoDetalle> => {
    const formData = new FormData();
    formData.append('archivo', data.archivo);
    formData.append('numeroCertificado', data.numeroCertificado);
    formData.append('laboratorio', data.laboratorio);
    formData.append('fechaEmision', data.fechaEmision);
    formData.append('fechaVencimiento', data.fechaVencimiento);
    const res = await fetch(`${API}/equipos/${equipoId}/certificados`, {
      method: 'POST',
      credentials: 'include',
      body: formData,
    });
    if (!res.ok) {
      let message = 'Error al cargar el certificado';
      try {
        const contentType = res.headers.get('content-type') ?? '';
        if (contentType.includes('application/json')) {
          const err = await res.json();
          message = Array.isArray(err.message)
            ? err.message.join(' · ')
            : err.message ?? `Error ${res.status}`;
        } else {
          const text = await res.text();
          message = text ? `Error ${res.status}: ${text.slice(0, 200)}` : `Error ${res.status}`;
        }
      } catch {
        message = `Error ${res.status}`;
      }
      throw new Error(message);
    }
    return res.json();
  },
  getResumen: async (): Promise<ResumenCalibracion> => {
    const res = await fetch(`${API}/equipos/calibracion/resumen`, { credentials: 'include' });
    if (!res.ok) throw new Error('Error al cargar resumen');
    return res.json();
  },

  getUltimoUso: async (equipoId: string): Promise<UltimoUsoData> => {
    const res = await fetch(`${API}/equipos/${equipoId}/ultimo-uso`, { credentials: 'include' });
    if (!res.ok) throw new Error('Error al cargar último uso');
    return res.json();
  },

  getHistorialUsos: async (equipoId: string, params?: { page?: number; limit?: number; desde?: string; hasta?: string; proyecto?: string }): Promise<HistorialUsosResponse> => {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.desde) qs.set('desde', params.desde);
    if (params?.hasta) qs.set('hasta', params.hasta);
    if (params?.proyecto) qs.set('proyecto', params.proyecto);
    const res = await fetch(`${API}/equipos/${equipoId}/historial-usos?${qs.toString()}`, { credentials: 'include' });
    if (!res.ok) throw new Error('Error al cargar historial de usos');
    return res.json();
  },

  getHistorialEstado: async (equipoId: string): Promise<{ data: HistorialEstadoRow[] }> => {
    const res = await fetch(`${API}/equipos/${equipoId}/historial-estado`, { credentials: 'include' });
    if (!res.ok) throw new Error('Error al cargar historial de estado');
    return res.json();
  },

  actualizarEstado: async (
    equipoId: string,
    data: { estadoOperatividad?: string; estadoCalibracion?: string; ubicacion?: string; motivo?: string },
  ): Promise<EquipoDetalle> => {
    const res = await fetch(`${API}/equipos/${equipoId}/estado`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({})) as { message?: string };
      throw new Error(err.message ?? 'Error al actualizar estado');
    }
    return res.json();
  },

  exportar: async (params?: {
    estadoCalibracion?: string;
    estadoOperatividad?: string;
    busqueda?: string;
    tipoEquipoId?: string;
    ubicacion?: TipoUbicacion;
    certificado?: string;
  }): Promise<Blob> => {
    const qs = new URLSearchParams();
    if (params?.estadoCalibracion) qs.set('estadoCalibracion', params.estadoCalibracion);
    if (params?.estadoOperatividad) qs.set('estadoOperatividad', params.estadoOperatividad);
    if (params?.busqueda) qs.set('busqueda', params.busqueda);
    if (params?.tipoEquipoId) qs.set('tipoEquipoId', params.tipoEquipoId);
    if (params?.ubicacion) qs.set('ubicacion', params.ubicacion);
    if (params?.certificado) qs.set('certificado', params.certificado);

    const query = qs.toString();
    const res = await fetch(`${API}/equipos/exportar${query ? `?${query}` : ''}`, { credentials: 'include' });
    if (!res.ok) throw new Error('Error al exportar equipos');
    return res.blob();
  },

  importar: async (archivo: File): Promise<{ creados: number; omitidos: number; vacias: number; errores: string[]; detalles: { fila: number; numeroSerie: string; estado: string; mensaje?: string }[] }> => {
    const formData = new FormData();
    formData.append('archivo', archivo);
    const res = await fetch(`${API}/equipos/importar`, {
      method: 'POST',
      credentials: 'include',
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({})) as { message?: string };
      throw new Error(err.message ?? 'Error al importar equipos');
    }
    return res.json();
  },

  eliminar: async (equipoId: string): Promise<{ message: string }> => {
    const res = await fetch(`${API}/equipos/${equipoId}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({})) as { message?: string };
      throw new Error(err.message ?? 'Error al eliminar el equipo');
    }
    return res.json();
  },

  registrarDevolucion: async (asignacionId: string, data: { estadoDevolucion: string; observacionDevolucion?: string }): Promise<Record<string, unknown>> => {
    const res = await fetch(`${API}/proyectos/equipos/${asignacionId}/devolver`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message ?? 'Error al registrar devolución');
    }
    return res.json();
  },
};
