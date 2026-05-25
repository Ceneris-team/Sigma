// frontend/modules/equipos/types.ts
export type TipoAlertaCalibracion = 'por_vencer' | 'vencida';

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

export type TipoUbicacion =
  | 'OFICINA'
  | 'LABORATORIO'
  | 'ALMACEN'
  | 'PLANTA'
  | 'CAMPO'
  | 'CLIENTE'
  | 'REMOTO';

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
  ubicacion: TipoUbicacion;
  fechaProximaCalibracion: string | null;
  certificadoVigente: CertificadoVigente | null;
}

export interface EquipoDetalle extends Equipo {
  tipoEquipoId: string;
  activo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HistorialEstadoRow {
  id:                    string;
  operatividadAnterior:  string | null;
  operatividadNueva:     string | null;
  ubicacionAnterior:     string | null;
  ubicacionNueva:        string | null;
  motivo:                string | null;
  createdAt:             string;
  registradoPorNombre:   string | null;
}

export interface ResumenCalibracion {
  vigente:         number;
  por_vencer:      number;
  vencida:         number;
  sin_certificado: number;
  total:           number;
}

export interface AlertaCalibracion {
  id:                string;
  tipoAlerta:        TipoAlertaCalibracion;
  enviadaEn:         string;
  leida:             boolean;
  leidaEn:           string | null;
  // datos del equipo (join en el backend)
  equipoId:          string;
  numeroSerie:       string;
  nombreModelo:      string | null;
  estadoCalibracion: string;
  tipoEquipo:        string;
  fechaVencimiento:  string | null;
}