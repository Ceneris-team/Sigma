// frontend/modules/fichas/fichas.types.ts

export type AgenteItem = {
  id: string;
  nombre: string;
  descripcion: string | null;
};

export type FichaItem = {
  id: string;
  proyectoId: string;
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
  estado: string;
  notasCampo: string | null;
  agenteNombre?: string;
  proyectoNombre?: string;
  equipoNumeroSerie?: string;
};

export type EquipoAutocomplete = {
  id: string;
  numeroSerie: string;
  nombreModelo: string | null;
  marca: string | null;
  tipoEquipo: string;
  estadoCalibracion: string;
  certificado: {
    numeroCertificado: string;
    fechaCalibracion: string;
    fechaVencimiento: string;
  } | null;
};

export type CrearFichaPayload = {
  proyectoId: string;
  agenteId: string;
  equipoId?: string;
  fechaCampo: string;
  horaInicio: string;
  horaFin: string;
  dniEvaluado: string;
  nombreEvaluado: string;
  puestoEvaluado?: string;
  areaEvaluado?: string;
  valorMin?: number;
  valorMax?: number;
  valorPico?: number;
  valorTwa?: number;
  unidad: string;
  limitePermisible?: number;
  puntoMonitoreo?: string;
  notasCampo?: string;
};

export type EditarFichaPayload = Partial<CrearFichaPayload & { superaLimite: boolean }>;

export type FirmaData = {
  tipoFirma: string;
  nombreFirmante: string;
  dniFirmante: string;
  cargoFirmante?: string;
  fechaFirma?: string;
};

export type PersonalAutocomplete = {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
};

export type ProyectoItem = {
  id: string;
  codigo: string | null;
  nombre: string;
};