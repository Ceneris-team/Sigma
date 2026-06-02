export class AgenteAlcanceDto {
  id: string;
  nombre: string;
}

export class AlcanceServicioResponseDto {
  definido: boolean;
  tipoMonitoreo: string | null;
  cantidadPuntos: number | null;
  entregablesEsperados: string | null;
  agentes: AgenteAlcanceDto[];
  updatedAt: string | null;
}
