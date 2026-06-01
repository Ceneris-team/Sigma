// frontend/modules/fichas/fichas.service.ts

import { apiFetch } from '@/lib/api';
import type {
  AgenteItem,
  FichaItem,
  EquipoAutocomplete,
  CrearFichaPayload,
  EditarFichaPayload,
  FirmaData,
  ProyectoItem,
  PersonalAutocomplete,
} from './fichas.types';

export const fichasService = {
  fetchAgentes(): Promise<AgenteItem[]> {
    return apiFetch<AgenteItem[]>('/fichas/agentes');
  },

  fetchFichasPorProyecto(proyectoId: string): Promise<FichaItem[]> {
    return apiFetch<FichaItem[]>(`/fichas/proyecto/${proyectoId}`);
  },

  fetchFichasPorProyectoYAgente(proyectoId: string, agenteId: string): Promise<FichaItem[]> {
    return apiFetch<FichaItem[]>(`/fichas/proyecto/${proyectoId}/agente/${agenteId}`);
  },

  fetchFicha(id: string): Promise<FichaItem> {
    return apiFetch<FichaItem>(`/fichas/${id}`);
  },

  crearFicha(data: CrearFichaPayload): Promise<FichaItem> {
    return apiFetch<FichaItem>('/fichas', {
      method: 'POST',
      body: data,
    });
  },

  editarFicha(id: string, data: EditarFichaPayload): Promise<FichaItem> {
    return apiFetch<FichaItem>(`/fichas/${id}`, {
      method: 'PATCH',
      body: data,
    });
  },

  importarCsv(fichaId: string, file: File): Promise<FichaItem> {
    const formData = new FormData();
    formData.append('archivo', file);
    return apiFetch<FichaItem>(`/fichas/${fichaId}/importar`, {
      method: 'POST',
      body: formData as unknown as Record<string, unknown>,
      isFormData: true,
    });
  },

  registrarFirma(fichaId: string, data: FirmaData): Promise<unknown> {
    return apiFetch(`/fichas/${fichaId}/firmas`, {
      method: 'POST',
      body: data,
    });
  },

  buscarEquipoPorSerie(numeroSerie: string): Promise<EquipoAutocomplete> {
    return apiFetch<EquipoAutocomplete>(`/equipos/buscar-serial/${encodeURIComponent(numeroSerie)}`);
  },

  fetchProyectos(): Promise<ProyectoItem[]> {
    return apiFetch<ProyectoItem[]>('/proyectos');
  },

  buscarPersonal(query: string): Promise<PersonalAutocomplete[]> {
    return apiFetch<PersonalAutocomplete[]>(`/personal/buscar?query=${encodeURIComponent(query)}`);
  },
};