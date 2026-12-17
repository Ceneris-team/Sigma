/** Flags del espacio y visibilidad efectiva del rol, devueltos por navegación. */
export interface NavegacionGases {
  codigo: string;
  modulosActivos: string[];
  modulos: { clave: string }[];
}

export function puedeAbrirAnalisisDatos(navegacion: NavegacionGases, codigo: string): boolean {
  return navegacion?.codigo === codigo.toUpperCase()
    && Array.isArray(navegacion.modulosActivos)
    && navegacion.modulosActivos.includes('analisis_datos')
    && Array.isArray(navegacion.modulos)
    && navegacion.modulos.some((m) => m?.clave === 'analisis_datos');
}
