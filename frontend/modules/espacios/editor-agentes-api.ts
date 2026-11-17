import { apiFetch } from "@/lib/api";
import type { ErrorEsquema, FormularioEsquema } from "./editor-agentes";

export type TipoReferencia = "puesto" | "area" | "fuente";

export interface AgenteEditor {
  id: string;
  clave: string;
  nombre: string;
  activo: boolean;
  clonadoDe: string | null;
  editable: boolean;
  versionActual: number;
}

export interface DetalleAgenteEditor extends AgenteEditor {
  descripcion: string | null;
  tipoReferencia: TipoReferencia;
  metaPuntosPorDia: number;
  formulario: FormularioEsquema | null;
}

export interface AgenteBiblioteca {
  clave: string;
  nombre: string;
  descripcion: string | null;
  tipoReferencia: TipoReferencia;
  metaPuntosPorDia: number;
  enEspacio: boolean;
  formulario: FormularioEsquema;
}

const base = (codigo: string) =>
  `/configuracion-espacio/${encodeURIComponent(codigo)}/editor-agentes`;

export const listarAgentesEditor = (codigo: string) =>
  apiFetch<AgenteEditor[]>(base(codigo));

export const bibliotecaAgentes = (codigo: string) =>
  apiFetch<AgenteBiblioteca[]>(`${base(codigo)}/biblioteca`);

export const obtenerAgenteEditor = (codigo: string, id: string) =>
  apiFetch<DetalleAgenteEditor>(`${base(codigo)}/${id}`);

export const validarFormularioAgente = (
  codigo: string,
  formulario: FormularioEsquema,
) =>
  apiFetch<{ valido: boolean; errores: ErrorEsquema[] }>(
    `${base(codigo)}/validar`,
    { method: "POST", body: { formulario } },
  );

export const crearAgenteEditor = (
  codigo: string,
  body: {
    nombre: string;
    tipoReferencia: TipoReferencia;
    metaPuntosPorDia: number;
    descripcion?: string;
  },
) =>
  apiFetch<{ id: string; clave: string; nombre: string }>(base(codigo), {
    method: "POST",
    body,
  });

export const clonarAgente = (
  codigo: string,
  body: { origen: string; nombre: string },
) =>
  apiFetch<{ id: string; clave: string; nombre: string }>(
    `${base(codigo)}/clonar`,
    { method: "POST", body },
  );

export const publicarFormularioAgente = (
  codigo: string,
  id: string,
  body: {
    versionActual: number;
    formulario: FormularioEsquema;
    descripcion?: string;
    metaPuntosPorDia?: number;
    motivo: string;
  },
) =>
  apiFetch<{ id: string; version: number; autor: string; fecha: string }>(
    `${base(codigo)}/${id}/publicar`,
    { method: "POST", body },
  );
