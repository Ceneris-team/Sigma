export type RolFirmante = 'trabajador_evaluado' | 'soma' | 'monitorista';
export type EstadoFicha = 'borrador' | 'completa' | 'sincronizada' | 'con_incidencia';

export interface FichaItem {
  id: string;
  proyectoId: string;
  personalId: string;
  equipoId: string;
  agenteId: string;
  fechaCampo: string;
  horaInicio: string;
  horaFin: string;
  dniEvaluado: string;
  nombreEvaluado: string;
  puestoEvaluado: string | null;
  areaEvaluado: string | null;
  valorMin: string | null;
  valorMax: string | null;
  valorPico: string | null;
  valorTwa: string | null;
  unidad: string;
  limitePermisible: string | null;
  superaLimite: boolean;
  puntoMonitoreo: string | null;
  estado: EstadoFicha;
  notasCampo: string | null;
  creadoPor: string | null;
  createdAt: string;
  updatedAt: string;
  proyecto?: {
    id: string;
    codigo: string;
    nombre: string;
  };
  agente?: {
    id: string;
    nombre: string;
    descripcion: string | null;
  };
  personal?: {
    id: string;
    dni: string;
    nombres: string;
    apellidos: string;
    cargo: string | null;
  };
  equipo?: {
    id: string;
    numeroSerie: string;
    marca: string | null;
    nombreModelo: string | null;
  };
}

export interface FichaConFirmas extends FichaItem {
  firmas: FichaFirma[];
}

export interface FichaFirma {
  id: string;
  fichaId: string;
  rolFirmante: RolFirmante;
  nombreFirmante: string | null;
  dniFirmante: string | null;
  firmaImagenUrl: string | null;
  estadoFirma: string;
  firmadoEn: string | null;
}

export interface CrearFichaDto {
  proyectoId: string;
  agenteId: string;
  personalId?: string;
  equipoId: string;
  fechaCampo: string;
  horaInicio: string;
  horaFin: string;
  dniEvaluado: string;
  nombreEvaluado?: string;
  puestoEvaluado?: string;
  areaEvaluado?: string;
  valorMin?: number;
  valorMax?: number;
  valorPico?: number;
  valorTwa?: number;
  unidad: string;
  limitePermisible?: number;
  superaLimite?: boolean;
  puntoMonitoreo?: string;
  notasCampo?: string;
}

export interface EditarFichaDto {
  fechaCampo?: string;
  horaInicio?: string;
  horaFin?: string;
  puestoEvaluado?: string;
  areaEvaluado?: string;
  valorMin?: number;
  valorMax?: number;
  valorPico?: number;
  valorTwa?: number;
  unidad?: string;
  limitePermisible?: number;
  superaLimite?: boolean;
  puntoMonitoreo?: string;
  notasCampo?: string;
  estado?: EstadoFicha;
}

export interface ImportarDataDto {
  archivo: Express.Multer.File;
}

export interface CsvParseResult {
  valorMin: number | null;
  valorMax: number | null;
  valorPico: number | null;
  valorTwa: number | null;
  unidad: string | null;
  limitePermisible: number | null;
  fecha: string | null;
  horaInicio: string | null;
  horaFin: string | null;
  columnasNoReconocidas: string[];
}

export interface RegistrarFirmaDto {
  rolFirmante: RolFirmante;
  nombreFirmante?: string;
  dniFirmante?: string;
  imagenBase64?: string;
}

export interface AgenteMonitoreo {
  id: string;
  nombre: string;
  descripcion: string | null;
  metaPuntosPorDia: string | null;
}
