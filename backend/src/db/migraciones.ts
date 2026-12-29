/**
 * HT-29: orden único y determinista de las migraciones SQL de `backend/drizzle`.
 *
 * Esta lista es la única fuente de verdad: `npm run db:migrate` la recorre en
 * este orden y `npm run db:verificar-migraciones` (paso del CI) comprueba que
 * coincide con los archivos del directorio. Reglas:
 *
 *   - Cada migración tiene un prefijo único `NNNN_` (cuatro dígitos).
 *   - El orden de ejecución es el orden alfabético de los nombres; una
 *     migración nueva toma el siguiente número libre y va al final.
 *   - Los prefijos con letra (`0005b_`) existen solo para los 14 archivos que
 *     compartían número con otro (ver RENOMBRADAS); no se crean nuevos.
 *   - `NNNN_x.down.sql` es la reversión manual de `NNNN_x.sql` y no se ejecuta.
 *   - `seed_*.sql` son datos de prueba, no migraciones.
 *   - `drizzle/historico/` guarda archivos que ninguna cadena ejecuta.
 */

/**
 * Esquema base (era drizzle-kit). Solo se ejecuta sobre una base vacía; en una
 * base que ya tiene tablas se registra como aplicado sin ejecutarse.
 */
export const MIGRACIONES_BASE: readonly string[] = [
  '0000_greedy_cable.sql', // esquema inicial (introspección), antes comentado
  '0001_backfill_estado_activo.sql',
  '0003_eminent_the_hunter.sql',
];

/** Migraciones manuales idempotentes, en orden de ejecución. */
export const MIGRACIONES: readonly string[] = [
  '0004_hu11_alertas_emo.sql', // tabla alertas_emo (HU-11)
  '0005_migrate_alertas_vencimiento.sql',
  '0005b_hu09_trigger_descanso.sql', // jornadas_campo.notas + trigger descanso
  '0006_puntos_totales_monitoreo.sql',
  '0006b_hu10_ref_externa_rrhh.sql',
  '0007_historial_estado_equipos.sql', // enum ubicacion + trigger (omite historial legacy)
  '0008_seed_tipos_habilitacion.sql',
  '0009_fix_trigger_ubicacion_equipo.sql',
  '0010_jornadas_campo_notas.sql',
  '0011_proyecto_sustentos.sql',
  '0012_encargado_proyecto.sql',
  '0013_agentes_dosimetria_sonometria_silice.sql',
  '0014_proyecto_alcance_servicio.sql',
  '0016_ficha_campo_digital.sql',
  '0017_tipo_referencia_y_puntaje_lider.sql',
  '0018_cadenas_custodia.sql',
  '0019_horas_extra.sql',
  '0020_push_ausencias_tempranas.sql',
  '0021_personal_area_nombre.sql',
  '0022_sedes_headcount_mensual.sql',
  '0023_desactivar_sedes_extra.sql',
  '0024_proyecto_dias_traslado_induccion.sql',
  '0025_traslado_dias_individuales.sql',
  '0025b_reasignar_sedes_proyectos_activos.sql',
  '0026_ficha_codigo_cadena.sql',
  '0027_proyecto_headcount.sql',
  '0028_proyecto_dias_gabinete.sql',
  '0029_personal_campos_rrhh.sql',
  '0029b_dias_descanso_regimenes.sql',
  '0030_backfill_personal_area_nombre.sql',
  '0031_oportunidades_comerciales.sql',
  '0032_cotizacion_conversion.sql',
  '0033_hu49_reprogramaciones.sql', // HU-49: enum cambio_estado, snapshot_original, índice
  '0033b_proyecto_headcounts.sql',
  '0034_proyecto_headcounts_import_info.sql',
  '0035_add_cliente_role.sql', // enum rol_firmante + valor 'cliente'
  '0036_contadores_codigo_ficha.sql', // contador atómico para código de evaluación de fichas
  '0037_cadenas_custodia_codigo_varchar30.sql', // codigo cadena podía superar varchar(20)
  '0038_ficha_archivos_equipo_incluir_grafica.sql', // toggle opcional para mostrar gráfico CSV en el PDF
  '0039_estado_ficha_aprobada.sql', // enum estado_ficha + valor 'aprobada' (revisión del monitorista)
  '0040_evaluaciones_programadas.sql', // tabla de programación de evaluaciones por agente/proyecto (dashboard de avance)
  '0041_historial_ficha.sql', // enum estado_ficha + 'observado'/'anulado' y tabla historial_ficha (revisión simplificada)
  '0042_ficha_aprobacion_informe.sql', // aprobación por ficha dentro de Informes, independiente del flujo de revisión QA/firmas
  '0045_programas.sql', // tabla programas (San Martín, Cerro Verde, etc.) + proyectos.programa_id + backfill
  '0046_programa_cerro_verde.sql', // programa 'Cerro Verde' (codigo CV): segundo espacio/programa
  '0047_ficha_monitoreo_equipo_opcional.sql', // fichas_monitoreo.equipo_id pasa a opcional (Dosimetría Cerro Verde no usa inventario de equipos)
  '0048_usuarios_programa.sql', // usuarios.programa_id (SM/CV) + backfill a SM: usuarios por espacio y redirect de login por programa
  '0049_personal_programa_origen.sql', // personal.programa_origen_id: distingue el origen para no perder al personal sin proyecto asignado
  '0049b_revision_ficha_permisos.sql', // historial_ficha admite accion 'enviada' + permiso campo.fichas_revisar (gabinete/lider_proyecto/administrador)
  '0050_fix_proyectos_historial_snapshot.sql', // repara bases donde 0033 quedó marcada aplicada sin crear snapshot_original (fallaba "Crear proyecto" en Cerro Verde)
  '0051_proyectos_activo.sql', // proyectos.activo (soft-delete, mismo patrón que equipos/personal)
  '0052_equipos_fuente_vibracion.sql', // catálogo de equipos fuente de vibración (TARMA) para autocompletar ficha VCC
  '0052b_catalogo_opciones.sql', // tabla catalogo_opciones + semilla de los <select> de Dosimetría CV
  '0053_codigo_cadena_cerro_verde.sql', // fichas_monitoreo.codigo_cadena a varchar(300) para el formato largo de CV
  '0054_cadenas_custodia_codigo_largo.sql', // cadenas_custodia.codigo a varchar(300), mismo motivo que 0053
  '0055_historial_ficha_editada.sql', // historial_ficha admite accion 'editada' (correcciones del revisor)
  '0056_catalogo_controles_implementados.sql', // catálogo cv_control_implementado (bloque de controles cuando no opera equipo)
  '0057_personal_sap.sql', // tabla personal_sap: listado SAP de referencia para validar (no autocompletar) la superintendencia de la cadena
  '0058_agentes_cerro_verde_faltantes.sql', // agentes reales para polvo/arsénico/plomo/neblina ácida/metales pesados (CV), con los nombres oficiales del cliente
  '0059_usuarios_firma.sql', // usuarios.firma_imagen_url: firma propia del gabinetista (luego admin. de contrato) para el PDF exportado
  '0060_rol_administrador_contrato.sql', // rol "Administrador de Contrato" (único usuario) + historial_ficha admite accion 'firmada'
  '0061_base_datos_overrides.sql', // fichas_monitoreo.base_datos_overrides: correcciones manuales por columna en el módulo "Base de Datos"
  '0062_catalogo_clima_condiciones_ambientales.sql', // catálogo 'cv_condiciones_ambientales_clima' para el paso previo "Condiciones ambientales"
  '0063_agente_gases_voc_blackline.sql', // agente real 'Gases VOC Blackline' (CV): ficha propia, separada de COV
  '0063b_fichas_completado_campo_oficina.sql', // trazabilidad campo→oficina: datos_agente_campo/oficina, completado_por, fecha_completado
  '0064_estado_pendiente_oficina.sql', // nuevo estado 'pendiente_oficina': cola compartida de "Por completar" para oficina
  '0065_rbac_constraints_faltantes.sql', // índices únicos que la siembra de RBAC necesita para sus ON CONFLICT
  '0066_rol_supervisor_y_usuarios_hibrido.sql', // rol 'supervisor' + usuarios.hibrido (módulo "Equipo de trabajo" de CV)
  '0066b_agente_gases_so2_h2s.sql', // agente real 'Gases SO2 y H2S' (CV): ficha propia, lectura directa con detector portátil
  '0067_usuarios_hibrido_asignacion.sql', // quién activó el modo híbrido y cuándo (lista de híbridos de "Equipo de trabajo")
  '0067b_agente_acido_inorganico_volatil.sql', // agente real 'Ácido Inorgánico Volátil' (CV): ficha propia, muestreo con bomba y cassette de cuarzo
  '0068_usuarios_hibrido_vigencia.sql', // duración elegida (X días/semanas/meses/años) y fecha de vencimiento del híbrido
  '0068b_catalogo_supervisor_ceneris.sql', // catálogo propio 'cv_condiciones_ambientales_supervisor_ceneris', separado de 'dosimetria_supervisor_responsable'
  '0069_merge_catalogo_supervisor_ceneris.sql', // revierte 0068: vuelven a compartir catálogo 'dosimetria_supervisor_responsable' (pedido del cliente)
  '0070_catalogos_por_cadena.sql', // catálogos de las 14 cadenas: renombra a 'cv_*' los compartidos y siembra los que estaban hardcodeados en cada page.tsx
  '0071_catalogo_agentes_san_martin.sql', // agentes_monitoreo.catalogo_san_martin: marca las filas del catálogo de SM (las de CV dejan de aparecer en /campo, /informes y /metas-monitoreo)
  '0072_catalogo_jornada_sin_duplicados.sql', // 'cv_jornada_laboral': quita '8 horas'/'12 horas' (duplicados por mayúsculas de 0070) y normaliza el valor ya guardado en las fichas
  '0073_programas_demo_tenancy.sql', // programas.es_demo/plantilla_codigo + programa_id en agentes/tipos_equipo/equipos/clientes/sedes/catalogo_opciones con UNIQUE por programa (entornos demo aislados)
  '0074_gas_lecturas.sql', // "Análisis de datos" (CV): lecturas de detectores de gases importadas del Excel Blackline + umbrales editables por gas
  '0075_gas_lecturas_origen.sql', // origen del export en gas_importaciones/gas_lecturas ('blackline' | 'crowcon')
  '0076_gas_justificaciones.sql', // justificación escrita por hora de una serie (equipo + gas) en "Análisis de datos"
  '0077_gas_lecturas_evento.sql', // evento/es_prueba/stel_equipo/twa_equipo en gas_lecturas + jornada_horas en gas_importaciones (ráfagas de 10 s, alarmas y calibración del export Blackline)
  '0078_gas_umbrales_equipo.sql', // límites que trae el export de Blackline (Low/High/TWA Limit) guardados aparte de los vigentes en gas_umbrales
  '0079_gas_umbrales_setpoints.sql', // setpoints oficiales SSOst0026 §6.1.5.A: alarma alta (evacuación) + holgura + procedencia, y siembra de los gases del estándar que faltaban
  '0080_gas_lectura_fuentes.sql', // tabla puente lectura ↔ archivo: conserva de qué export salió cada lectura cuando varios traen la misma
  '0081_gas_registro_seguridad.sql', // lo que pide SSOst0026 y no está en el export: hora de inicio/fin, acompañante y evacuación
  '0082_gas_analisis_ia.sql', // caché del análisis redactado por la IA: una llamada de pago por serie, no por clic
  '0083_gas_importaciones_tipo.sql', // qué export de Blackline era cada archivo: sin eso no se puede decir qué falta por subir
  '0084_gas_registro_seguridad_monitorista.sql', // quién llevó el detector, aparte de quién acompañó: en Cerro Verde va el trabajador solo y sin este campo la jornada no se podía cerrar
  '0085_gas_alarma_justificaciones.sql', // justificar la alarma concreta (su tramo exacto) y no la hora que la contiene, que es lo que pide el informe
  '0086_gas_lecturas_eventos.sql', // todos los Event Type de cada lectura: con uno solo se perdía el "High threshold ended" que marca el fin de la alarma
  '0087_tenancy_backfill_catalogos.sql', // cada fila de los catálogos pasa a tener dueño: sin esto, SM y CV siguen viendo lo mismo y un MINSUR nuevo nacería viendo los datos de SM
  '0088_agentes_clave.sql', // el identificador del agente deja de ser su nombre: así se le puede cambiar la etiqueta sin romper los esquemas de ficha ni los descriptores de plantilla
  '0089_agentes_copia_cerro_verde.sql', // Cerro Verde deja de compartir fila con San Martín en los 6 agentes que ambos usaban, COV incluido, que el plan no había detectado
  '0090_usuario_programa_rol.sql', // el rol deja de ser global: la misma persona puede ser gabinetista en Cerro Verde y líder en San Martín
  '0091_usuarios_permisos_version.sql', // un cambio de rol dejaba de notarse hasta 8 horas, lo que dura el JWT; el contador invalida el token viejo en la siguiente petición
  '0092_modulos_catalogo.sql', // catálogo único de módulos (SM y CV) y sus dependencias reales: hasta aquí eran 6 ids en el localStorage que no filtraban nada
  '0093_programas_configuracion.sql', // preset de ficha (SM ⇒ PDF, CV ⇒ Excel) e icono/color/portada/estado del espacio, que vivían en el navegador
  '0094_programa_modulos.sql', // qué módulos tiene encendidos cada programa y cuáles ve cada rol, sembrado con lo que hoy muestran los dos menús
  '0095_programa_agentes.sql', // qué agentes de su catálogo usa cada programa y en qué orden
  '0096_notificaciones_espacio.sql', // «nueva ficha registrada» vivía en el localStorage del monitorista y el owner nunca la veía: pasa a la BD y la crea un trigger al insertar la ficha
  '0097_modulos_segmentos_reservados.sql', // la app pasa a /espacios/[codigo]/[ruta_base]: ningún módulo puede usar 'admin' (se comería el panel) ni las secciones del panel; admin_monitoristas pasa a 'monitoristas'
  '0098_presets_ficha.sql', // el preset de ficha deja de ser un enum con nombres de cliente: tabla presets_ficha con su motor de exportación, y programas.preset_ficha_id
  '0099_formato_codigo_proyecto.sql', // fuera el CHECK '^SM-…' de proyectos.codigo: cada programa tiene su plantilla de código y su correlativo
  '0100_modulo_subproyectos.sql', // subproyectos pasa a ser un módulo que se puede apagar, con las dependencias de cronograma, metas y comercial
  '0101_rol_aprobador_firmante.sql', // administrador_contrato se renombra a aprobador_firmante; el nombre viejo queda como alias para los JWT en circulación
  '0102_programas_personal_sin_programa.sql', // el dueño del personal sin programa de origen (planilla histórica) pasa a ser una columna de programas en vez de un código cableado
  '0103_quitar_modulos_emergencias_horas_extra_ausencias.sql', // se retiran del catálogo emergencias, horas_extra y ausencias; los datos quedan intactos
  '0104_quitar_modulo_comercial.sql', // se retira comercial del catálogo; las tablas de oportunidades quedan intactas
  '0105_unificar_admin_monitoristas_en_personal.sql', // Administrar monitoristas deja de ser un módulo aparte: es una pantalla de Personal
  '0106_permiso_umbrales_editar.sql', // editar un límite de gas deja de heredar el permiso de consulta: campo.umbrales_editar, para administrador y líder (DEF-01)
  '0107_presets_ficha_san_martin_cerro_verde.sql', // los presets se llaman San Martín (PDF) y Cerro Verde (Excel), en ese orden
  '0108_quitar_emos.sql', // los EMOs son de otra plataforma: fuera sus tablas, tipos, función y permisos (irreversible: borra datos)
  '0109_permiso_gases_configurar.sql', // SIG-29: permiso de configuración para umbrales y justificaciones
  '0110_auditoria_acciones_inmutable.sql', // el trigger que impide corregir o borrar la auditoría existía en las bases, pero no en el repo
  '0111_navegacion_roles_actuales.sql', // los roles creados después de 0094 necesitan su matriz de navegación; sin ella el administrador recibe 404 al configurar límites
  '0112_analisis_datos_solo_minsur.sql', // por ahora solo MINSUR puede entrar al análisis alimentado por archivos importados
  '0113_minsur_referencia_gases_primera_importacion.sql', // completa solo gases importados sin límites, conservando configuraciones manuales
  '0114_programas_ia_habilitada.sql', // la IA externa se habilita explícitamente por programa; por defecto usa reglas
  '0115_gas_jornada_cierre.sql',
  '0116_catalogo_detectores.sql',
  '0116b_gas_archivos_originales.sql', // HU-05: originales binarios y auditoría de eliminación
  '0117_organizaciones_tenant.sql', // HT-20: organización raíz, backfill y pertenencia obligatoria
  '0117b_retencion_legal.sql', // HU-SA65: políticas, purga auditada y legal hold
  '0118_renombrar_analisis_de_gases.sql', // el nombre visible del módulo pasa a "Análisis de gases"; clave, ruta y tablas no cambian
  '0119_idempotencia_solicitudes.sql', // HU-27: Idempotency-Key para que el sync offline no duplique fichas ni fotos al reintentar
  '0120_exportacion_excel_por_agente.sql', // HU-35: columnas por agente y cola de exportaciones Excel asíncronas
  '0121_gas_tolerancia_deriva.sql', // HU-12: tolerancia de la deriva de cero por gas, editable en Configuración
  '0121b_plantillas_entregables.sql', // HU-29: herencia, revisiones y snapshot por PDF
  '0122_quitar_trigger_bloqueo_login.sql', // HU-15: el trigger heredado de sigma_schema.sql fijaba 30 min y pisaba la política configurable
  '0123_sesiones_refresh_rotativo.sql', // HU-19: sesiones con refresh rotativo, cierre en todos los dispositivos y recuperación por correo
  '0124_invitaciones_organizacion.sql', // SIG-378: invitaciones de un uso con vigencia de 72 horas
  '0125_revocar_invitaciones.sql', // SIG-380: revocación de invitaciones
  '0126_tenant_archivos_retencion.sql', // HT-14 B-02: tenant_id en gas_archivos_originales y retencion_*
  '0127_rls_tenant.sql', // HT-21 SIG-258: RLS y política tenant_aislamiento en todas las tablas con tenant_id
  '0128_rol_aplicacion_rls.sql', // HT-21 SIG-259: rol sigma_app sin BYPASSRLS y rol sigma_plataforma
  '0129_programa_norma_gases.sql', // HU-34 SIG-298: la norma con que nacen los límites de gases es configuración del espacio, no un if de MINSUR
  '0130_migrar_gases_cv_a_minsur.sql', // HU-34 SIG-299: los datos de gases de la copia de CV pasan a MINSUR, con trazabilidad en gas_migracion_espacio
  '0131_versiones_agente_ficha.sql', // HU-26: definición versionada y ficha inmutable
  '0132_editor_agentes.sql', // HU-28: formulario diseñado en el editor visual, versionado con HU-26
  '0133_organizaciones_suspension.sql', // HU-46 SIG-595: el owner suspende o reactiva una organización; columnas propias para que el trigger de 0117 no la pise
  '0134_organizaciones_actividad.sql', // HU-46 SIG-596: historial de activa/plan por organización para MRR, churn y activos por mes
  '0135_retencion_vista_rls.sql', // HT-21 DEF-HT21-01: la vista de retención respeta RLS del invocador
  '0136_completar_politicas_rls.sql', // HT-21: cubre tablas posteriores o aplicadas fuera de orden
  '0137_originales_fk_tenant.sql', // SIG-245: conserva el original al desvincular la importación
  '0138_conflictos_sync_fichas.sql', // SIG-96: versiones de edición y resolución de conflictos
  '0139_integridad_cadenas_custodia.sql', // SIG-92: PDF firmado y código de verificación
  '0140_plantillas_extraccion_pdf.sql', // SIG-150: configuración de extracción por equipo
  '0141_exportaciones_excel_fk_agente_tenant.sql', // HU-35 OBS-44: agente del mismo espacio
  '0142_notificaciones_organizacion.sql', // SIG-147: notificaciones de la organización
  '0143_roles_tenant.sql', // HU-20: roles propios por organización
  '0144_hu03_fuente_o2.sql', // SIG-275: aclarar fuente O2 sin alterar límites
  '0145_visibilidad_catalogos_maestros.sql', // SIG-85: administración de datos maestros
  '0146_lmp_excedencias.sql', // HU-42: normas, configuración y evaluación al aprobar
  '0147_ss12_retirar_permiso_umbrales_editar.sql', // SS-12 / DEF-36: permiso único de configuración
  '0148_ss17_fuente_o2_lenguaje_claro.sql', // SS-17 / DEF-43: cita pública sin códigos de QA
  '0149_ss31_cuotas_seguridad_archivos.sql', // SS-31: metadatos de subidas y cuarentena con RLS
  '0150_ss57_motor_calculos.sql', // HT-33: fórmulas declarativas versionadas
  '0151_ss307_consulta_gases.sql', // HU-15: consulta de gases sin revisión de fichas
  '0152_ss21_importar_gases.sql',
  '0153_ss31_reservas.sql',
];

/** Cadena completa que ejecuta `db:migrate` sobre una base vacía. */
export const CADENA_MIGRACIONES: readonly string[] = [
  ...MIGRACIONES_BASE,
  ...MIGRACIONES,
];

/**
 * HT-29: nombre anterior → nombre actual de los archivos que compartían
 * prefijo. El segundo de cada par, en el orden en que ya se ejecutaban, recibe
 * la letra `b`. `db:migrate` traslada el registro de `_manual_migrations` al
 * nombre nuevo, así que una base existente no vuelve a ejecutarlos.
 */
export const RENOMBRADAS: Readonly<Record<string, string>> = {
  '0005_hu09_trigger_descanso.sql': '0005b_hu09_trigger_descanso.sql',
  '0006_hu10_ref_externa_rrhh.sql': '0006b_hu10_ref_externa_rrhh.sql',
  '0025_reasignar_sedes_proyectos_activos.sql':
    '0025b_reasignar_sedes_proyectos_activos.sql',
  '0029_dias_descanso_regimenes.sql': '0029b_dias_descanso_regimenes.sql',
  '0033_proyecto_headcounts.sql': '0033b_proyecto_headcounts.sql',
  '0049_revision_ficha_permisos.sql': '0049b_revision_ficha_permisos.sql',
  '0052_catalogo_opciones.sql': '0052b_catalogo_opciones.sql',
  '0063_fichas_completado_campo_oficina.sql':
    '0063b_fichas_completado_campo_oficina.sql',
  '0066_agente_gases_so2_h2s.sql': '0066b_agente_gases_so2_h2s.sql',
  '0067_agente_acido_inorganico_volatil.sql':
    '0067b_agente_acido_inorganico_volatil.sql',
  '0068_catalogo_supervisor_ceneris.sql':
    '0068b_catalogo_supervisor_ceneris.sql',
  '0116_gas_archivos_originales.sql': '0116b_gas_archivos_originales.sql',
  '0117_retencion_legal.sql': '0117b_retencion_legal.sql',
  '0121_plantillas_entregables.sql': '0121b_plantillas_entregables.sql',
  // SS-33 (DEF-23): renumeradas después de HT-29 sin pasar por esta tabla.
  // Mismo contenido (en 0132 cambia solo un comentario); una base que las
  // corrió con el nombre anterior no debe ejecutarlas otra vez.
  '0111_renombrar_analisis_de_gases.sql':
    '0118_renombrar_analisis_de_gases.sql',
  '0122_versiones_agente_ficha.sql': '0131_versiones_agente_ficha.sql',
  '0129_editor_agentes.sql': '0132_editor_agentes.sql',
};

/** `0005b_hu09_trigger_descanso.sql` → `hu09_trigger_descanso.sql`. */
export function descripcionMigracion(archivo: string): string {
  return archivo.replace(/^\d{4}[a-z]?_/, '');
}

/**
 * SS-33 (DEF-23): registros de `_manual_migrations` con un nombre que ya no
 * está en la cadena ni en RENOMBRADAS, pero cuya descripción coincide con una
 * migración actual. Casi seguro es una migración renumerada sin registrar:
 * `db:migrate` la volvería a ejecutar con el nombre nuevo.
 */
export function renombradasSinRegistrar(
  registrados: readonly string[],
  cadena: readonly string[] = CADENA_MIGRACIONES,
  renombradas: Readonly<Record<string, string>> = RENOMBRADAS,
): { registro: string; actual: string }[] {
  const enCadena = new Set(cadena);
  const porDescripcion = new Map(
    cadena.map((f) => [descripcionMigracion(f), f] as const),
  );
  return registrados
    .filter((r) => !enCadena.has(r) && !(r in renombradas))
    .map((r) => ({
      registro: r,
      actual: porDescripcion.get(descripcionMigracion(r)),
    }))
    .filter((x): x is { registro: string; actual: string } => !!x.actual);
}

const NOMBRE = /^(\d{4})([a-z]?)_[a-z0-9_]+\.sql$/;

/** Archivos de `drizzle/` que son migraciones (ni reversiones ni semillas). */
export function esMigracion(archivo: string): boolean {
  return (
    archivo.endsWith('.sql') &&
    !archivo.endsWith('.down.sql') &&
    !archivo.startsWith('seed_')
  );
}

/** `0005b_hu09.sql` → `0005b`; `null` si el nombre no sigue la convención. */
export function prefijoMigracion(archivo: string): string | null {
  const m = NOMBRE.exec(archivo);
  return m ? m[1] + m[2] : null;
}

/**
 * Devuelve los problemas de numeración y orden; lista vacía si todo cumple.
 * `archivos` son los nombres de primer nivel de `backend/drizzle`.
 */
export function verificarMigraciones(
  archivos: readonly string[],
  cadena: readonly string[] = CADENA_MIGRACIONES,
  renombradas: Readonly<Record<string, string>> = RENOMBRADAS,
): string[] {
  const errores: string[] = [];
  // SS-33 (DEF-24): `.SQL` o `.Sql` no cuentan como migración y db:migrate
  // nunca las ejecutaría; se rechazan en vez de ignorarlas.
  for (const archivo of archivos) {
    if (/\.sql$/i.test(archivo) && !archivo.endsWith('.sql')) {
      errores.push(
        `${archivo}: la extensión debe ser .sql en minúsculas; así db:migrate nunca la ejecutaría.`,
      );
    }
  }
  const migraciones = archivos.filter(esMigracion).sort();
  const conLetra = new Set(Object.values(renombradas));
  const porPrefijo = new Map<string, string[]>();
  let mayor = 0;

  for (const archivo of migraciones) {
    const prefijo = prefijoMigracion(archivo);
    if (!prefijo) {
      errores.push(
        `${archivo}: el nombre debe ser NNNN_descripcion.sql (cuatro dígitos, minúsculas y guion bajo).`,
      );
      continue;
    }
    mayor = Math.max(mayor, Number(prefijo.slice(0, 4)));
    porPrefijo.set(prefijo, [...(porPrefijo.get(prefijo) ?? []), archivo]);
    if (prefijo.length > 4 && !conLetra.has(archivo)) {
      errores.push(
        `${archivo}: los prefijos con letra son solo de los archivos renombrados en HT-29; usa un número nuevo.`,
      );
    }
  }

  const siguiente = String(mayor + 1).padStart(4, '0');
  for (const [prefijo, grupo] of porPrefijo) {
    if (grupo.length > 1) {
      errores.push(
        `Prefijo ${prefijo} repetido: ${grupo.join(', ')}. Renombra la nueva con el siguiente número libre (${siguiente}).`,
      );
    }
  }

  const enCadena = new Set(cadena);
  const repetidasEnCadena = cadena.filter((f, i) => cadena.indexOf(f) !== i);
  for (const f of new Set(repetidasEnCadena)) {
    errores.push(`${f} figura más de una vez en la lista de migraciones.`);
  }
  for (const f of migraciones) {
    if (!enCadena.has(f)) {
      errores.push(
        `${f} no está en la lista de src/db/migraciones.ts: db:migrate nunca la ejecutaría.`,
      );
    }
  }
  const existentes = new Set(migraciones);
  for (const f of cadena) {
    if (!existentes.has(f)) {
      errores.push(`${f} está en la lista pero no existe en drizzle/.`);
    }
  }
  const ordenada = [...cadena].sort();
  const desorden = cadena.findIndex((f, i) => f !== ordenada[i]);
  if (desorden >= 0) {
    errores.push(
      `La lista no sigue el orden alfabético desde ${cadena[desorden]} (se esperaba ${ordenada[desorden]}).`,
    );
  }

  for (const down of archivos.filter((a) => a.endsWith('.down.sql'))) {
    const up = down.replace(/\.down\.sql$/, '.sql');
    if (!existentes.has(up)) {
      errores.push(`${down} no tiene su migración ${up}.`);
    }
  }
  return errores;
}
