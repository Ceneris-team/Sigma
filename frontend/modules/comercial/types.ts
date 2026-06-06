export interface ProyectoComercialItem {
  id: string;
  codigo: string | null;
  nombre: string;
  clienteRazonSocial: string;
  sedeNombre: string;
  fechaInicio: string;
  fechaFin: string;
  estado: string;
  alertaFacturacion: boolean;
  alcanceDefinido?: boolean;
}

export interface AgenteMonitoreo {
  id: string;
  nombre: string;
  descripcion: string | null;
  tipoReferencia?: 'puesto' | 'area' | 'fuente';
}

export interface AlcanceServicio {
  definido: boolean;
  tipoMonitoreo: string | null;
  cantidadPuntos: number | null;
  entregablesEsperados: string | null;
  agentes: { id: string; nombre: string }[];
  updatedAt: string | null;
}

export interface GuardarAlcancePayload {
  tipoMonitoreo: string;
  agenteIds: string[];
  cantidadPuntos: number;
  entregablesEsperados: string;
}

export const TIPOS_MONITOREO = [
  'Ocupacional',
  'Ambiental',
  'Higiene industrial',
  'Dosimetría',
  'Monitoreo continuo',
  'Monitoreo puntual',
] as const;
