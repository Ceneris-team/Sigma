export class ClienteResumenDto {
  id: string;
  razonSocial: string;
  ruc: string | null;
}

export class SedeResumenDto {
  id: string;
  nombre: string;
  ubicacion: string | null;
  headcount: number;
  diasTraslado: number;
  diasInduccion: number;
}

export class ProyectoResponseDto {
  id: string;
  codigo: string | null;
  nombre: string;
  sedeMineraId: string;
  headcount: number;
  cliente: ClienteResumenDto;
  sede: SedeResumenDto | null;
  tipoServicio: string | null;
  fechaInicio: string;
  fechaFin: string;
  estado: string;
  alertaFacturacion: boolean;
  sustentoDocUrl: string | null;
  sustentoDocNombre: string | null;
  encargadoPersonalId: string | null;
  puntajeLider: number | null;
  puntajeLiderRegistradoEn: string | null;
  puntajeLiderComentario: string | null;
  puntajeLiderRegistradoPor: string | null;
  creadoPor: string | null;
  createdAt: string;
  updatedAt: string;
}

export class ProyectoListItemDto {
  id: string;
  codigo: string | null;
  nombre: string;
  clienteRazonSocial: string;
  sedeNombre: string;
  fechaInicio: string;
  fechaFin: string;
  estado: string;
  alertaFacturacion: boolean;
}

export class ProyectoCompletadoListItemDto {
  id: string;
  codigo: string | null;
  nombre: string;
  clienteRazonSocial: string;
  sedeNombre: string;
  sedeUbicacion: string | null;
  tipoServicio: string | null;
  fechaInicio: string;
  fechaFin: string;
  estado: string;
  alertaFacturacion: boolean;
  encargadoPersonalId: string | null;
  liderNombres: string | null;
  liderApellidos: string | null;
  puntajeLider: number | null;
  puntajeLiderComentario: string | null;
  puntajeLiderRegistradoEn: string | null;
}