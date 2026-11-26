import {
  entradaMenu,
  moduloDeRuta,
  type MotorExport,
  type SubItemNav,
} from "./modulos-rutas";

export interface EstadoNavegacion {
  motor: MotorExport;
  modulosActivos: string[];
  modulos: {
    clave: string;
    etiqueta: string;
    icono: string | null;
    orden: number;
  }[];
}

export interface ItemMenuTenant {
  clave: string;
  label: string;
  icono: string;
  href: string;
  subItems?: SubItemNav[];
}

/** Misma decisión para menú y enlaces secundarios: encendido y visible para el rol. */
export function rutaVisibleParaTenant(
  estado: EstadoNavegacion,
  ruta: string,
): boolean {
  const modulo = moduloDeRuta(ruta.split(/[?#]/)[0]);
  return (
    !!modulo &&
    estado.modulosActivos.includes(modulo) &&
    estado.modulos.some((m) => m.clave === modulo)
  );
}

export function construirMenuTenant(
  estado: EstadoNavegacion,
): ItemMenuTenant[] {
  const usados = new Set<string>();
  return [...estado.modulos]
    .sort((a, b) => a.orden - b.orden)
    .flatMap((m) => {
      if (!estado.modulosActivos.includes(m.clave) || usados.has(m.clave))
        return [];
      usados.add(m.clave);
      const entrada = entradaMenu(m.clave, estado.motor);
      if (!entrada) return [];
      return [
        {
          clave: m.clave,
          label: m.etiqueta,
          icono: m.icono ?? "apps",
          href: entrada.href,
          subItems: entrada.subItems?.filter((s) =>
            rutaVisibleParaTenant(estado, s.href),
          ),
        },
      ];
    });
}
