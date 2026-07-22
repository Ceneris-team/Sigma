import { puedeActuarEnPrograma } from './programa-scope.helper';

/** Helper centralizado de permisos sobre el flujo de revisión de fichas.
 *  El permiso `campo.fichas_revisar` (aprobar/observar/anular) ya lo exige el
 *  guard del controller (`PermisosGuard` + `@RequierePermiso`); estas funciones
 *  cubren específicamente el aislamiento por programa (San Martín / Cerro Verde). */

export interface ContextoRevisionFicha {
  rolNombre: string;
  usuarioProgramaId: string | null;
  fichaProgramaId: string | null;
}

export function puedeAprobar(ctx: ContextoRevisionFicha): boolean {
  return puedeActuarEnPrograma(
    ctx.rolNombre,
    ctx.usuarioProgramaId,
    ctx.fichaProgramaId,
  );
}

export function puedeObservar(ctx: ContextoRevisionFicha): boolean {
  return puedeActuarEnPrograma(
    ctx.rolNombre,
    ctx.usuarioProgramaId,
    ctx.fichaProgramaId,
  );
}

export function puedeAnular(ctx: ContextoRevisionFicha): boolean {
  return puedeActuarEnPrograma(
    ctx.rolNombre,
    ctx.usuarioProgramaId,
    ctx.fichaProgramaId,
  );
}

export function puedeReabrir(ctx: ContextoRevisionFicha): boolean {
  return puedeActuarEnPrograma(
    ctx.rolNombre,
    ctx.usuarioProgramaId,
    ctx.fichaProgramaId,
  );
}
