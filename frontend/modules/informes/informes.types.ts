export interface AgenteConFichas {
  agente: {
    id: string;
    nombre: string;
    descripcion: string | null;
  };
  fichasCount: number;
  informe: {
    id: string;
    estado: 'borrador' | 'en_revision' | 'aprobado';
    versionActual: number;
  } | null;
}

export interface ProyectoResumen {
  id: string;
  nombre: string;
}

export interface AgentesResponse {
  proyecto: ProyectoResumen;
  agentes: AgenteConFichas[];
}

export interface GenerarInformeResponse {
  mensaje: string;
  informeId: string;
  versionId: string;
  version: number;
  archivoNombre: string;
  totalFichas: number;
}

export interface AprobarInformeResponse {
  mensaje: string;
  informeId: string;
  versionId: string;
}

export interface InformeItem {
  id: string;
  titulo: string;
  tipoInforme: string;
  estado: 'borrador' | 'en_revision' | 'aprobado';
  versionActual: number;
  aprobadoPor: string | null;
  aprobadoEn: string | null;
  generadoPor: string | null;
  createdAt: string;
  updatedAt: string;
  versiones: InformeVersion[];
}

export interface InformeVersion {
  id: string;
  informeId: string;
  numeroVersion: number;
  archivoUrl: string;
  archivoNombre: string;
  formato: string;
  estado: 'borrador' | 'aprobado';
  notasRevision: string | null;
  generadoPor: string | null;
  aprobadoPor: string | null;
  aprobadoEn: string | null;
  createdAt: string;
}
