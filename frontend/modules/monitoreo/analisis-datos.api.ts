import { apiFetch } from '@/lib/api';

// Espejo de `backend/src/modules/monitoreo/analisis-datos.service.ts`.

export interface ConteoPorClave {
  clave: string;
  total: number;
}

export interface ConteoPorAgente {
  agente: string;
  total: number;
  aprobadas: number;
  excedencias: number;
}

export interface ConteoPorMes {
  /** `YYYY-MM`. */
  mes: string;
  total: number;
  aprobadas: number;
}

export interface AnalisisDatos {
  totales: {
    cadenas: number;
    aprobadas: number;
    enRevision: number;
    observadas: number;
    borradores: number;
    anuladas: number;
    excedencias: number;
    trabajadores: number;
    agentes: number;
    proyectos: number;
  };
  porEstado: ConteoPorClave[];
  porAgente: ConteoPorAgente[];
  porMes: ConteoPorMes[];
  porSuperintendencia: ConteoPorClave[];
  porMonitorista: ConteoPorClave[];
  porProyecto: ConteoPorClave[];
  rango: { desde: string | null; hasta: string | null };
}

export function obtenerAnalisisDatos(): Promise<AnalisisDatos> {
  return apiFetch<AnalisisDatos>('/monitoreo/analisis-datos');
}
