export const TipoUbicacion = {
  EN_OFICINA:        'en_oficina',
  ASIGNADO_PROYECTO: 'asignado_proyecto',
  EN_MANTENIMIENTO:  'en_mantenimiento',
  EXTRAVIADO:        'extraviado',
} as const;

export type TipoUbicacion = (typeof TipoUbicacion)[keyof typeof TipoUbicacion];

export const TIPOS_UBICACION: TipoUbicacion[] = Object.values(TipoUbicacion);
