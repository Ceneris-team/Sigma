import { UnprocessableEntityException } from '@nestjs/common';

/**
 * Segmentos fijos que cuelgan de /espacios/[codigo] en el frontend y NO son
 * de un módulo (Fase 3, tarea 3). La app de un espacio monta cada módulo en
 * /espacios/[codigo]/[ruta_base]; si un módulo tuviera ruta_base 'admin' se
 * comería el panel del owner, que es justo desde donde se arreglaría.
 *
 * - admin: el panel de configuración del espacio.
 * - las secciones del panel: en esa posición son su URL de antes de la
 *   Fase 3, y el proxy del frontend las redirige a admin/.
 *
 * Esta es la lista que manda. La aplican el CHECK
 * `modulos_ruta_base_no_reservada` (drizzle/0097: los módulos se dan de alta
 * por migración) y `validarRutaBase`, para cualquier alta o edición que se
 * haga desde el API. Tiene dos copias que un test mantiene iguales: la del
 * CHECK y la del frontend (frontend/lib/rutas-espacio.ts), que la necesita
 * para saber qué URLs viejas redirigir.
 */
export const SEGMENTOS_RESERVADOS = [
  'admin',
  'configuracion',
  'detalles',
  'monitoristas-lideres',
  'notificaciones',
  'subproyectos',
  'usuarios',
] as const;

/** 422 si el primer segmento de `rutaBase` está reservado. */
export function validarRutaBase(rutaBase: string | null | undefined): void {
  if (!rutaBase) return;
  const primero = rutaBase.replace(/^\/+/, '').split('/')[0].toLowerCase();
  if ((SEGMENTOS_RESERVADOS as readonly string[]).includes(primero)) {
    throw new UnprocessableEntityException(
      `La ruta "${rutaBase}" no puede ser la de un módulo: "${primero}" es un segmento reservado de /espacios/[codigo] ` +
        `(${SEGMENTOS_RESERVADOS.join(', ')}).`,
    );
  }
}
