import { pgEnum } from "drizzle-orm/pg-core"

export const disponibilidadPersonal = pgEnum("disponibilidad_personal", ['disponible', 'asignado', 'gabinete', 'descanso', 'vacaciones', 'ausente', 'inactivo'])
export const estadoAptitud = pgEnum("estado_aptitud", ['apto', 'apto_con_restricciones', 'no_apto'])
export const estadoAusencia = pgEnum("estado_ausencia", ['pendiente', 'aprobado_lider', 'pendiente_rrhh', 'aprobada', 'rechazada'])
export const estadoCalibracion = pgEnum("estado_calibracion", ['vigente', 'por_vencer', 'vencida', 'sin_certificado'])
export const estadoEmo = pgEnum("estado_emo", ['vigente', 'por_vencer', 'vencido'])
export const estadoFicha = pgEnum("estado_ficha", ['borrador', 'completa', 'sincronizada', 'con_incidencia', 'aprobada', 'observado', 'anulado', 'pendiente_oficina'])
export const estadoInforme = pgEnum("estado_informe", ['borrador', 'en_revision', 'aprobado'])
export const estadoOperatividad = pgEnum("estado_operatividad", ['operativo', 'inoperativo', 'en_mantenimiento', 'pendiente_revision'])
/** Motor técnico de exportación de un preset de ficha (0098). Describe un motor, no un cliente. */
export const motorExport = pgEnum("motor_export", ['pdf_descriptor', 'excel_plantilla'])
export const estadoEspacio = pgEnum("estado_espacio", ['activo', 'completado', 'inactivo', 'en_construccion'])
export const estadoProyecto =pgEnum("estado_proyecto", ['en_planificacion', 'activo', 'reprogramado', 'completado', 'cerrado'])
export const estadoSync = pgEnum("estado_sync", ['pendiente', 'procesado', 'error', 'descartado'])
export const fuenteEmo = pgEnum("fuente_emo", ['manual', 'sistema_externo'])
export const rolFirmante = pgEnum("rol_firmante", ['trabajador_evaluado', 'soma', 'monitorista', 'cliente'])
export const tipoAusencia = pgEnum("tipo_ausencia", ['permiso', 'enfermedad', 'vacaciones', 'emergencia'])
export const tipoBloqueCronograma = pgEnum("tipo_bloque_cronograma", ['traslado', 'induccion', 'campo', 'gabinete'])
export const tipoCambioProyecto = pgEnum("tipo_cambio_proyecto", ['edicion_basica', 'reprogramacion', 'cambio_estado', 'reactivacion', 'eliminacion'])
export const tipoDiaCronograma = pgEnum("tipo_dia_cronograma", ['campo', 'traslado', 'induccion', 'gabinete', 'descanso'])
export const tipoInforme = pgEnum("tipo_informe", ['tecnico_campo', 'reporte_mensual'])
export const ubicacionEquipo = pgEnum("ubicacion_equipo", [
  'OFICINA',
  'LABORATORIO',
  'ALMACEN',
  'PLANTA',
  'CAMPO',
  'CLIENTE',
  'REMOTO',
])
export const estadoDevolucionEquipo = pgEnum("estado_devolucion_equipo", ['devuelto_operativo', 'devuelto_con_observaciones'])
export const estadoHabilitacion = pgEnum("estado_habilitacion", ['vigente', 'por_vencer', 'vencida', 'sin_documento'])
export const tipoAlertaVencimiento = pgEnum("tipo_alerta_vencimiento", ['30_dias', '15_dias', 'vencida', 'por_vencer'])
export const fuenteAusencia = pgEnum("fuente_ausencia", ['manual', 'sync_rrhh'])
export const estadoOportunidadComercial = pgEnum("estado_oportunidad_comercial", ['en_cotizacion', 'aprobado', 'rechazado'])
