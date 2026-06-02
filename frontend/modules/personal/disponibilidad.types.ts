export type CategoriaDisponibilidadPeriodo = 'disponible' | 'advertencia' | 'no_disponible';

export interface PersonalDisponibilidadPeriodoItem {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  sedeNombre: string | null;
  disponibilidadActual: string;
  categoria: CategoriaDisponibilidadPeriodo;
  disponibleEnPeriodo: boolean;
  motivos: string[];
  ausenciasEnPeriodo: Array<{
    tipo: string;
    estado: string;
    fechaInicio: string;
    fechaFin: string;
  }>;
  descansoProyectado: { fechaInicio: string; fechaFin: string } | null;
  proyectosSolapados: Array<{
    proyectoId: string;
    nombre: string;
    fechaInicio: string;
    fechaFin: string;
  }>;
}

export interface DisponibilidadPeriodoResponse {
  periodo: { desde: string; hasta: string };
  resumen: {
    total: number;
    disponibles: number;
    conAdvertencia: number;
    noDisponibles: number;
  };
  data: PersonalDisponibilidadPeriodoItem[];
}
