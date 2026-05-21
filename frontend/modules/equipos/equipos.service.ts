// frontend/modules/equipos/equipos.service.ts

import type { Equipo, EquipoDetalle, CertificadoHistorial, ResumenCalibracion, TipoEquipo, TipoUbicacion } from './types';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export const equiposService = {

  listar: async (params?: {
    estadoCalibracion?: string;
    estadoOperatividad?: string;
    busqueda?: string;
    tipoEquipoId?: string;
    ubicacion?: TipoUbicacion;
  }): Promise<{ data: Equipo[]; total: number; page: number; limit: number; totalPages: number }> => {
    const qs = new URLSearchParams();
    if (params?.estadoCalibracion) qs.set('estadoCalibracion', params.estadoCalibracion);
    if (params?.estadoOperatividad) qs.set('estadoOperatividad', params.estadoOperatividad);
    if (params?.busqueda) qs.set('busqueda', params.busqueda);
    if (params?.tipoEquipoId) qs.set('tipoEquipoId', params.tipoEquipoId);
    if (params?.ubicacion) qs.set('ubicacion', params.ubicacion);

    const res = await fetch(`${API}/equipos?${qs.toString()}`);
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
    const res = await fetch(`${API}/equipos/tipos`);
    if (!res.ok) throw new Error('Error al cargar tipos de equipo');
    return res.json();
  },

  obtenerPorId: async (id: string): Promise<EquipoDetalle> => {
    const res = await fetch(`${API}/equipos/${id}`);
    if (!res.ok) throw new Error('Equipo no encontrado');
    return res.json();
  },

  getHistorial: async (equipoId: string): Promise<CertificadoHistorial[]> => {
    const res = await fetch(`${API}/equipos/${equipoId}/certificados`);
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
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(
        Array.isArray(err.message)
          ? err.message.join(' · ')
          : err.message ?? 'Error al cargar el certificado',
      );
    }
    return res.json();
  },
  getResumen: async (): Promise<ResumenCalibracion> => {
    const res = await fetch(`${API}/equipos/calibracion/resumen`);
    if (!res.ok) throw new Error('Error al cargar resumen');
    return res.json();
  },
};