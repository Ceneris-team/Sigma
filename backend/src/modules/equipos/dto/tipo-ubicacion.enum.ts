export const TipoUbicacion = {
  OFICINA:       'OFICINA',
  LABORATORIO:   'LABORATORIO',
  ALMACEN:       'ALMACEN',
  PLANTA:        'PLANTA',
  CAMPO:         'CAMPO',
  CLIENTE:       'CLIENTE',
  REMOTO:        'REMOTO',
} as const;

export type TipoUbicacion = (typeof TipoUbicacion)[keyof typeof TipoUbicacion];

export const TIPOS_UBICACION: TipoUbicacion[] = Object.values(TipoUbicacion);
