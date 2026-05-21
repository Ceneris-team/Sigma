/** UUID temporal usado mientras auth JWT no esté conectado en todos los módulos */
export const USUARIO_PLACEHOLDER_ID = '00000000-0000-0000-0000-000000000000';

export function esUsuarioPlaceholder(id: string | null | undefined): boolean {
  return !id || id === USUARIO_PLACEHOLDER_ID;
}
