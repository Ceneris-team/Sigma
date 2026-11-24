import { apiFetch } from "@/lib/api";
export type NormaLmp = {
  id: string;
  codigo: string;
  version: string;
  agenteClave: string;
  parametro: string;
  campo: string;
  unidad: string;
  comparador: "maximo" | "minimo";
  valor: string;
  fuente: string;
  activo: boolean;
};
export type ConfigLmp = {
  id: string;
  agenteId: string;
  normaId: string;
  campo: string;
  valor: string;
  activo: boolean;
};
export type ConfiguracionLmp = {
  agentes: { id: string; nombre: string; clave: string; activo: boolean }[];
  proyectos: { id: string; nombre: string }[];
  configuraciones: ConfigLmp[];
};
export type FilaLmp = {
  id: string;
  fichaId: string;
  codigo: string | null;
  fecha: string;
  agente: string;
  proyecto: string;
  estado: string;
  aprobadoEn: string;
  detalle: {
    parametro: string;
    resultado: string | null;
    valor: string;
    unidad: string;
    unidadResultado: string;
    fuente: string;
    codigo: string;
    version: string;
    comparador: string;
  };
};
export type ReporteLmp = { filas: FilaLmp[]; pagina: number; hayMas: boolean };
export const consultarNormas = () => apiFetch<NormaLmp[]>("/lmp/normas");
export const consultarConfiguracion = () =>
  apiFetch<ConfiguracionLmp>("/lmp/configuracion");
export const configurar = (
  agente: string,
  body: { normaId: string; valor: number; activo: boolean },
) => apiFetch<ConfigLmp>("/lmp/agentes/" + agente, { method: "PUT", body });
export const crearNorma = (
  body: Omit<NormaLmp, "id" | "activo" | "valor"> & { valor: number },
) => apiFetch<NormaLmp>("/lmp/normas", { method: "POST", body });
export const estadoNorma = (id: string, activo: boolean) =>
  apiFetch<NormaLmp>("/lmp/normas/" + id, {
    method: "PATCH",
    body: { activo },
  });
export const consultarReporte = (filtros: Record<string, string | number>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(filtros))
    if (v !== "") q.set(k, String(v));
  return apiFetch<ReporteLmp>("/lmp/reporte?" + q.toString());
};
