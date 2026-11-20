export const API_PLANTILLAS_PDF = '/monitoreo/plantillas-extraccion-pdf';

export type ReglaExtraccionPdf = { campo: string; rotulo: string; lineaSiguiente: boolean };
export type ConfiguracionPlantillaPdf = {
  agenteId: string;
  marca: string;
  modelo: string;
  identificadores: string[];
  separadorDecimal: '.' | ',';
  reglas: ReglaExtraccionPdf[];
  activa: boolean;
};
export type PlantillaPdf = ConfiguracionPlantillaPdf & { id: string };
export type ExtraccionPdf = {
  plantilla: Pick<PlantillaPdf, 'id' | 'marca' | 'modelo'>;
  valores: Record<string, unknown>;
  advertencias: { campo: string; mensaje: string }[];
};
