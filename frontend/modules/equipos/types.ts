// frontend/modules/equipos/types.ts

export type EstadoCalibracion =
  | 'vigente'
  | 'por_vencer'
  | 'vencida'
  | 'sin_certificado';

export type EstadoOperatividad =
  | 'operativo'
  | 'inoperativo'
  | 'en_mantenimiento'
  | 'pendiente_revision';

export interface TipoEquipo {
  id: string;
  nombre: string;
}

export interface CertificadoVigente {
  id:                string;
  numeroCertificado: string;
  laboratorio:       string;
  fechaEmision:      string;  // ← agregar esta línea
  fechaVencimiento:  string;
  archivoPdfUrl:     string;
}

export interface CertificadoHistorial {
  id: string;
  numeroCertificado: string;
  laboratorio: string;
  fechaEmision: string;
  fechaVencimiento: string;
  archivoPdfUrl: string;
  archivoPdfNombre: string | null;
  vigente: boolean;
  createdAt: string;
}

export interface Equipo {
  id: string;
  numeroSerie: string;
  nombreModelo: string | null;
  marca: string | null;
  tipo: TipoEquipo;
  estadoCalibracion: EstadoCalibracion;
  estadoOperatividad: EstadoOperatividad;
  ubicacion: string;
  fechaProximaCalibracion: string | null;
  fechaRetornoEstimada: string | null;
  proyectoNombre: string | null;
  certificadoVigente: CertificadoVigente | null;
}

export interface EquipoDetalle extends Equipo {
  tipoEquipoId: string;
  activo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ResumenCalibracion {
  vigente:         number;
  por_vencer:      number;
  vencida:         number;
  sin_certificado: number;
  total:           number;
}