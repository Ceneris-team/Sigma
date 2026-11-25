import { apiFetch } from "@/lib/api";

export const alertas = {
  calibracion: "Vencimiento de calibración",
  emo: "Vencimiento de EMO",
  ficha_observada: "Ficha observada",
  ficha_aprobada: "Ficha aprobada",
  ficha_excedencia: "Excedencia de LMP al aprobar",
} as const;
export type Evento = keyof typeof alertas;
export const eventos = Object.keys(alertas) as Evento[];
export const canales = { correo: "Correo", push: "Push" } as const;
export type Canal = keyof typeof canales;
export const opcionesCanal = Object.keys(canales) as Canal[];
export type Preferencias = Record<Evento, Canal[]>;
export type Plantilla = { titulo: string; mensaje: string };
export type Regla = {
  canales: Canal[];
  destinatarios: string[];
  autorFicha: boolean;
  plantillas: Record<Canal, Plantilla>;
};
export type Configuracion = {
  reglas: Record<Evento, Regla>;
  miembros: { id: string; nombre: string }[];
};
export type Envio = {
  id: string;
  evento: Evento;
  canal: Canal;
  estado:
    | "pendiente"
    | "en_proceso"
    | "aceptado"
    | "rebotado"
    | "error"
    | "omitido"
    | "sin_confirmar";
  detalle: string | null;
  titulo: string;
  creadoEn: string;
  enviadoEn: string | null;
  rebotadoEn: string | null;
  nombres: string | null;
  apellidos: string | null;
};

const api = "/notificaciones-organizacion";
const organizacion = (codigo: string) => `${api}/${encodeURIComponent(codigo)}`;

export const consultarConfiguracion = (codigo: string) =>
  apiFetch<Configuracion>(`${organizacion(codigo)}/configuracion`);
export const guardarRegla = (codigo: string, evento: Evento, regla: Regla) =>
  apiFetch<Regla>(`${organizacion(codigo)}/configuracion/${evento}`, {
    method: "PUT",
    body: regla,
  });
export const consultarHistorial = (codigo: string) =>
  apiFetch<Envio[]>(`${organizacion(codigo)}/historial`);
export const consultarPreferencias = () =>
  apiFetch<Preferencias>(`${api}/mis-preferencias`);
export const guardarPreferencia = (evento: Evento, canales: Canal[]) =>
  apiFetch<{ canales: Canal[] }>(`${api}/mis-preferencias/${evento}`, {
    method: "PUT",
    body: { canales },
  });

export function alternar<T>(lista: T[], valor: T) {
  return lista.includes(valor)
    ? lista.filter((elemento) => elemento !== valor)
    : [...lista, valor];
}
