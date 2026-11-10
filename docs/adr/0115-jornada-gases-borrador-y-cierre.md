# ADR 0115: guardado parcial y cierre de jornadas de gases

Fecha: 2026-10-23. Historia: HU-SA86. Dependencia funcional: HU-04.
Estado: decisión implementada; aceptación funcional del responsable pendiente.

## Contexto

El código revisado exigía el trabajador para cualquier guardado, incluso un
avance de campo. La pantalla infería «Completa» de los campos y alarmas, pero
`gas_registro_seguridad` no tenía estado de cierre. CP-024 ya era una prueba
normal que impedía guardar sin portador; la referencia histórica a `it.failing`
no describe el repositorio inspeccionado.

## Decisión

Una jornada pertenece a `(programa_id, equipo, fecha)` y comprende todos sus
gases. `monitorista` conserva su nombre técnico por compatibilidad y significa
el trabajador que portó el detector; el acompañante es opcional.

`PUT /monitoreo/analisis-datos/seguridad` admite `estado: borrador | cerrada`.
Omitir estado guarda un borrador y nunca cierra automáticamente. Se fusionan
los campos enviados con el registro previo: omitir conserva; `null` borra un
campo opcional y `false` conserva explícitamente una evacuación no declarada.
Los borradores admiten portador ausente y evacuación/comunicación incompletas.
Las fechas y horas deben ser válidas y, si existen ambas horas de jornada,
inicio no puede superar fin, también en borrador (regla existente HU-19).

Para cerrar se exige portador no vacío, inicio y fin, lecturas de campo del día
y todas las alarmas de todos los gases justificadas con texto no vacío. Una
alarma alta exige declarar evacuación, destinatario y ambas horas. Declarar
evacuación voluntariamente exige los mismos datos, aun sin alarma alta. No se
exige inventar evacuación ni comunicación en una jornada sin esa obligación.
Las alarmas se atribuyen al día de su inicio, conforme al modelo existente;
el cálculo del cierre conserva la continuidad del equipo entre medianoches.
Si el listado de alarmas se trunca se rechaza el cierre.

El estado y `cerrado_en` se persisten en PostgreSQL. Un CHECK protege estado,
portador, horas y comunicación; las condiciones que dependen del cálculo de
alarmas se verifican en el servicio, no pueden inferirse de un CHECK de fila.
Los registros anteriores se migran a borrador sin borrar información ni
inventar cierres. No se cambia el enum genérico `estado_ficha`: esta jornada
no es una ficha de monitoreo.

Una jornada cerrada rechaza posteriores guardados de registro con HTTP 409.
Cambios de lecturas o justificaciones reabren los cierres del equipo; cambios
de umbrales reabren los del programa. La invalidación es deliberadamente
conservadora porque cambiar lecturas puede unir o separar episodios de fechas
distintas. Conserva todos los datos declarados y exige un nuevo cierre.
No se implementa una reapertura manual ni se congelan límites históricos.

## Concurrencia y fallos

Guardado y cierre usan transacción y bloqueo asesor por identidad de jornada,
incluido el primer INSERT. La pantalla envía `version` (null para creación);
una versión obsoleta recibe 409 sin sobrescribir datos. La versión aumenta con
cada guardado y con invalidaciones de un cierre. Clientes anteriores que
omitan versión mantienen compatibilidad y última escritura prevalece en los
campos enviados; deben actualizarse para obtener protección contra ediciones
obsoletas. No se usa la fecha formateada como versión, porque pierde precisión.

El cierre toma bloqueos SHARE de lecturas, umbrales y justificaciones hasta
confirmar la transacción. Así una importación concurrente espera y luego
invalida el cierre, o termina antes y es incluida en la validación. Estos
bloqueos afectan las escrituras de otros programas durante el cierre: es el
coste de esta solución. Se limita la espera a 5 s y cada sentencia a 30 s;
timeout o deadlock devuelve 409 para reintentar conservando el formulario.
Si el volumen o la carga hacen frecuentes esos conflictos, sustituir por
versionado de evidencias por equipo con protocolo común a todos los escritores.
Los triggers de lecturas trabajan por sentencia y equipo, no por cada fila
importada, para no multiplicar actualizaciones en cargas masivas.

La interfaz distingue guardar borrador/cerrar, impide editar campos durante
el guardado y muestra el estado persistido. Guardar una justificación recarga
el registro para reflejar su posible reapertura. La API vuelve a validar
siempre; ocultar o habilitar un botón no constituye una regla de negocio.

## Despliegue y verificación

1. Aplicar `npm run db:migrate -- 0115_gas_jornada_cierre.sql` desde backend,
   con copia de seguridad y el procedimiento habitual del entorno.
2. Desplegar backend y frontend juntos. Un frontend anterior solo guardará
   borradores porque no envía cierre explícito; coordinar el cambio.
3. Ejecutar CP-024, CP-025, CP-065, CP-066 y regresiones de registro/informe.
4. Confirmar con QA el comportamiento visible, permisos y aceptación funcional.

La migración es repetible y está registrada en el runner, incluido su listado
de migraciones pendientes al inicializar una base existente. No se debe retirar
solo la columna al revertir: primero revertir aplicación y triggers; conservar
los datos de cierre hasta decidir su tratamiento. No se ejecutó en producción.

La exportación PDF existente continúa disponible para registros parciales.
Cerrar asegura el registro; bloquear toda exportación de borradores o añadir
un flujo de aprobación del informe requiere una decisión adicional.
