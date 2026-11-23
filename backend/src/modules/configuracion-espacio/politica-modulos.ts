/** HT-25: contrato por tenant y plan; los permisos de rol se evalúan después. */
export interface ModuloPlan {
  clave: string;
  esCore: boolean;
}
export interface DependenciaPlan {
  moduloClave: string;
  requiereClave: string;
}

/** null = tenant anterior sin política. Con política, un plan ausente no concede extras. */
export function permitidosDelPlan(
  configuracion: Record<string, unknown>,
  plan: string,
): string[] | null {
  if (!Object.prototype.hasOwnProperty.call(configuracion, 'modulosPorPlan'))
    return null;
  const mapa = configuracion.modulosPorPlan;
  if (!mapa || typeof mapa !== 'object' || Array.isArray(mapa)) return [];
  const valor = Object.prototype.hasOwnProperty.call(mapa, plan)
    ? (mapa as Record<string, unknown>)[plan]
    : undefined;
  return Array.isArray(valor) && valor.every((v) => typeof v === 'string')
    ? valor
    : [];
}

export function modulosEfectivos(
  solicitados: Iterable<string>,
  permitidos: readonly string[] | null,
  catalogo: ModuloPlan[],
  dependencias: DependenciaPlan[],
): Set<string> {
  const conocidos = new Set(catalogo.map((m) => m.clave));
  const base = new Set(catalogo.filter((m) => m.esCore).map((m) => m.clave));
  const plan =
    permitidos === null ? conocidos : new Set([...base, ...permitidos]);
  const efectivos = new Set(
    [...solicitados].filter((c) => conocidos.has(c) && plan.has(c)),
  );
  // Cierre transitivo: un módulo no funciona si su dependencia quedó fuera del contrato.
  let cambio = true;
  while (cambio) {
    cambio = false;
    for (const d of dependencias) {
      if (efectivos.has(d.moduloClave) && !efectivos.has(d.requiereClave)) {
        efectivos.delete(d.moduloClave);
        cambio = true;
      }
    }
  }
  return efectivos;
}
