/** Helper centralizado de permisos sobre el flujo de revisión de fichas.
 *  Hoy no hay roles implementados: todas las acciones devuelven true.
 *  Cuando el sistema de roles esté listo en main, solo se modifica este archivo. */

export function puedeAprobar(usuarioId: string | null): boolean {
  void usuarioId;
  return true;
}

export function puedeObservar(usuarioId: string | null): boolean {
  void usuarioId;
  return true;
}

export function puedeAnular(usuarioId: string | null): boolean {
  void usuarioId;
  return true;
}

export function puedeReabrir(usuarioId: string | null): boolean {
  void usuarioId;
  return true;
}
