/**
 * Paleta e identidad visual de los roles — fuente única.
 *
 * Antes cada pantalla inventaba su propio tinte (el badge de `UsuariosTab` usaba
 * variables del tema, así que "monitorista" y "administrador" salían idénticos).
 * Aquí cada rol tiene SU color, y todos los roles del sistema tienen uno: si
 * mañana aparece un rol nuevo en la tabla `roles` y no está en este mapa, cae en
 * `ROL_COLOR_FALLBACK` en vez de heredar el de otro.
 *
 * Ojo con las dos nomenclaturas que conviven en el frontend:
 *  - la de la tabla `roles` / JWT: 'lider_proyecto', 'gabinete'…
 *  - la del panel de espacios (`RolUsuarioEspacio`): 'lider', 'gabinete'…
 * `colorDeRol()` acepta las dos.
 */

import type { CSSProperties } from 'react';

export interface RolVisual {
  /** Color base del rol (hex). */
  color: string;
  /** Etiqueta legible, la misma que muestra el panel de usuarios. */
  etiqueta: string;
  /** Icono de Material Symbols para las tarjetas del equipo. */
  icono: string;
}

/** Clave = nombre del rol en la tabla `roles`. */
export const ROLES_VISUAL: Record<string, RolVisual> = {
  monitorista: { color: '#22D3EE', etiqueta: 'Monitorista', icono: 'travel_explore' },
  gabinete: { color: '#A3E635', etiqueta: 'Gabinete', icono: 'analytics' },
  lider_proyecto: { color: '#F472B6', etiqueta: 'Líder de Proyecto', icono: 'flag' },
  supervisor: { color: '#FB923C', etiqueta: 'Supervisor', icono: 'supervisor_account' },
  administrador: { color: '#A78BFA', etiqueta: 'Administrador', icono: 'admin_panel_settings' },
  administrador_contrato: { color: '#FBBF24', etiqueta: 'Administrador de Contrato', icono: 'shield_person' },
  owner: { color: '#94A3B8', etiqueta: 'Owner', icono: 'workspace_premium' },
  soporte_tecnico: { color: '#2DD4BF', etiqueta: 'Soporte Técnico', icono: 'build' },
  solo_lectura: { color: '#64748B', etiqueta: 'Solo Lectura', icono: 'visibility' },
};

/** Marca de un monitorista en modo híbrido: prestado temporalmente a gabinete
 *  (un solo sentido, nunca al revés), no ambos a la vez. No es un rol de la
 *  tabla `roles`: es una condición que se pinta encima del rol con el que
 *  trabaja ahora, en verde pasto — distinto del verde limón del gabinetista,
 *  con el que comparte columna vecina. */
export const HIBRIDO_VISUAL: RolVisual = {
  color: '#4CAF50',
  etiqueta: 'Híbrido',
  icono: 'swap_horiz',
};

export const ROL_COLOR_FALLBACK = '#94A3B8';

/** Nombres del panel de espacios → nombres de la tabla `roles`. */
const ALIAS_ROL: Record<string, string> = {
  lider: 'lider_proyecto',
};

export function normalizarRol(rol: string | null | undefined): string {
  const clave = (rol ?? '').toLowerCase();
  return ALIAS_ROL[clave] ?? clave;
}

export function visualDeRol(rol: string | null | undefined): RolVisual {
  return (
    ROLES_VISUAL[normalizarRol(rol)] ?? {
      color: ROL_COLOR_FALLBACK,
      etiqueta: rol ?? 'Sin rol',
      icono: 'person',
    }
  );
}

export function colorDeRol(rol: string | null | undefined): string {
  return visualDeRol(rol).color;
}

/**
 * Estilo de "pastilla" (badge) para un rol: texto en el color del rol, fondo y
 * borde derivados del mismo hex con alfa. Se usa con `style={...}` porque los
 * colores son datos, no clases de Tailwind conocidas en build time.
 */
export function estiloBadgeRol(rol: string | null | undefined): CSSProperties {
  const color = colorDeRol(rol);
  return {
    color,
    background: `${color}1A`, // ~10% de opacidad
    border: `1px solid ${color}4D`, // ~30%
  };
}
