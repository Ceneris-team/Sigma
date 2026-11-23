# HT-27-T02 · Procedimiento de recuperación de SIGMA

Subtarea: SIG-279 · Padre: SIG-53 · Fecha: 2026-11-23.
Estado: procedimiento preparado; recuperación operativa pendiente de ejecutar.
Metas exigidas por RNF-04: **RPO ≤ 15 minutos y RTO ≤ 4 horas**.
Este documento no acredita que existan respaldos ni que las metas se hayan cumplido.

## Alcance y fuentes del repositorio

Se recupera el servicio completo: PostgreSQL, archivos referenciados por la base,
configuración compatible, secretos accesibles, aplicación y trabajos pendientes.
`compose.yaml` declara PostgreSQL 18 y volúmenes separados para base, uploads,
Redis y secretos en el entorno local. No demuestra la topología productiva.
El runbook de secretos describe un despliegue con pm2 y AWS Secrets Manager:
esa descripción debe contrastarse con el inventario vigente antes del simulacro.

Fuentes: [RNF-04](../requerimientos/SIGMA_Requerimientos_v2.0.md),
[secretos](secretos-aws.md), [colas](cola-trabajos.md),
[Compose local](../../compose.yaml), [healthcheck](../../backend/docker/healthcheck.cjs).

## Información que SIG-278 debe entregar antes de ejecutar

DevSecOps completa y QA comprueba estos datos en el ticket del ejercicio.
Usar identificadores, nunca contraseñas, tokens ni URLs con credenciales.

| Dato obligatorio | Evidencia requerida |
|---|---|
| Servicio de BD, versión, extensiones y tamaño | Inventario comprobado del origen y destino compatible |
| Región origen y región de recuperación | Identificadores distintos y prueba de acceso desde destino |
| Motor de respaldo y ruta operativa de restauración | Consola/API o runbook probado del proveedor; responsable con acceso |
| Backup base, timeline y rango WAL disponible, o ventana PITR administrada | IDs, fecha UTC y resultado de verificación de la cadena |
| Cifrado del backup, WAL y archivos | Identificación de clave y comprobación de descifrado desde destino |
| Copia remota de archivos y su manifiesto/versiones | Fecha, versiones, hashes y cobertura de referencias de BD |
| Infraestructura, red, DNS, TLS y secretos en contingencia | Inventario y accesos verificados; DNS/TTL medido |
| Versión desplegable y migraciones correspondientes | SHA del código e imagen/artefacto disponible sin depender del servidor perdido |
| Punto coherente de recuperación | Momento recuperable conjuntamente por BD y archivos, comprobado con referencias y marcadores |
| Alertas y responsables de guardia | Contactos internos y canal operativo vigentes |

Si falta el backup, la cadena WAL, la clave, los archivos o un destino aislado,
registrar **BLOQUEADO por SIG-278**. No iniciar una restauración contra producción
ni presentar una descarga de fichas como respaldo de PostgreSQL.

## Preparación para sostener el RPO

SIG-278 debe proporcionar PITR administrado o backup físico base más archivado
continuo de WAL. Un `pg_dump` diario no sustituye esa cadena.
La copia usada para un desastre regional debe estar disponible y descifrable en
la otra región: medir el retraso remoto, no solo el éxito del backup local.

Objetivos operativos propuestos para configurar en SIG-278: revisar cada minuto
la continuidad y antigüedad del último punto recuperable; avisar al superar
5 minutos y escalar antes de 10. Son márgenes de operación propuestos, no una
configuración desplegada ni una garantía de RPO. Una frecuencia de envío de
5 minutos por sí sola no demuestra que el retraso total sea menor a 15.

Los archivos necesitan versiones/manifiestos compatibles con la BD recuperada.
Elegir un punto que no deje una ficha, firma, PDF o informe apuntando a un
archivo inexistente. Comprobar sus hashes, incluida la integridad de cadenas
firmadas. No elegir simplemente el menor de dos timestamps sin comprobar esa
coherencia. Los objetos borrados o sobrescritos deben poder recuperarse.

## Cómo medir

Todos los instantes se registran en ISO 8601 con zona horaria explícita.
Usar relojes sincronizados; conservar registros del proveedor y de la aplicación.

- **incidenteEn**: inicio de la interrupción del servicio. En el simulacro es el
  corte definido y registrado antes del ejercicio. No moverlo al inicio del restore.
- **puntoCoherenteEn**: último punto de datos útiles que se demuestra recuperado
  coherentemente en BD y archivos, con marcador transaccional y manifiesto.
  No es la fecha de descarga, creación del snapshot ni ejecución de la herramienta.
- **servicioRestablecidoEn**: instante en que el servicio previsto está disponible
  y QA terminó las comprobaciones funcionales. No basta con que PostgreSQL arranque.

`RPO = incidenteEn − puntoCoherenteEn`. Cumple si es ≤ 900 segundos.
`RTO = servicioRestablecidoEn − incidenteEn`. Cumple si es ≤ 14400 segundos.

En corrupción o borrado lógico se elige un punto anterior al evento dañino.
Documentar cuándo ocurrió el daño y cuándo se detectó. Si recuperar datos válidos
exige retroceder más de 15 minutos desde el inicio del incidente, registrar el
incumplimiento y la pérdida esperada; no reducir el RPO usando la hora de detección.
La fecha del último registro de negocio no demuestra RPO en una BD sin actividad:
usar marcadores de continuidad de SIG-278 y confirmar el último recuperado.

## Secuencia operativa y presupuesto de tiempo

Los tiempos son un presupuesto de planificación de 240 minutos, pendiente de
medir con volumen y condiciones reales. Toda espera, descarga, provisión, validación,
cambio de endpoint y propagación DNS cuenta dentro del RTO.

| Paso | Responsable | Máximo planificado | Acumulado |
|---|---|---:|---:|
| Declarar incidente, registrar inicio y contener escrituras | Operación / líder de incidente | 15 min | 15 min |
| Elegir punto coherente y verificar backups, claves y accesos | DevSecOps | 20 min | 35 min |
| Provisionar destino y recuperar PostgreSQL con PITR | DevSecOps | 75 min | 110 min |
| Recuperar archivos y configuración compatible | DevSecOps | 30 min | 140 min |
| Validar integridad, aislamiento y flujos de negocio | QA + Desarrollo | 45 min | 185 min |
| Habilitar servicio, comprobar acceso y reanudar integraciones | Operación + QA | 25 min | 210 min |
| Reserva para incidencias | Líder de incidente | 30 min | 240 min |

1. **Contener.** Registrar alcance y hora de interrupción; poner SIGMA en
   mantenimiento, detener escritores, cron, sincronizaciones y consumidores.
   Aislar la instancia dañada conservando sus discos/logs y la línea de tiempo.
   No reiniciar procesos de otros proyectos ni eliminar la instancia original.
2. **Seleccionar.** Registrar ID del respaldo, región, claves y ventana PITR.
   Elegir el objetivo sano y comprobar que existe una cadena recuperable hasta
   él. Verificar la disponibilidad de archivos y el manifiesto en la otra región.
   Calcular la pérdida prevista y escalar de inmediato si supera 15 minutos.
3. **Restaurar BD en destino nuevo.** Crear instancia o directorio vacío aislado.
   Para servicio administrado, ejecutar la operación PITR soportada por el
   proveedor con el punto/ID seleccionado, red restringida y cifrado en destino.
   Para PostgreSQL autogestionado, usar el motor de SIG-278 y sus instrucciones
   verificadas para restaurar el backup base y reproducir WAL hasta el objetivo.
   Confirmar versión/extensiones compatibles, timeline, finalización sin huecos
   y el marcador recuperado. No copiar un directorio de BD en uso ni restaurar
   sobre el origen. Registrar los identificadores de las operaciones y sus tiempos.
4. **Restaurar archivos.** Recuperar las versiones del manifiesto elegido en un
   volumen o prefijo nuevo. Comprobar hashes y que las referencias de BD existen.
   Restaurar configuración del commit recuperado y permisos de acceso a secretos.
   No reutilizar el secreto productivo de forma que el destino apunte a la BD original.
5. **Arrancar en aislamiento.** Desplegar el artefacto del SHA registrado con
   endpoint de la BD recuperada y archivos recuperados. Mantener desactivados
   correos, RRHH, notificaciones y workers hasta comprobar la recuperación.
   Redis: conservar/recuperar trabajos que no puedan reconstruirse; reconciliar
   completados y pendientes desde la BD y la auditoría antes de reintentarlos.
   No borrar las colas ni reenviar operaciones ya realizadas sin reconciliación.
   No ejecutar semillas de demo ni migraciones nuevas automáticamente.
6. **Validar.** Ejecutar los controles de la sección siguiente. Si falla uno,
   no registrar el servicio como restablecido. Conservar el fallo y corregirlo
   dentro del reloj del ejercicio o declarar incumplimiento.
7. **Habilitar y cerrar.** Para un incidente real, el líder autoriza el corte:
   asegurar que el origen no acepta escrituras, cambiar conexión/ruta/DNS según
   el inventario y comprobar desde el acceso real del usuario. Reanudar colas e
   integraciones de forma controlada. Registrar la hora final cuando QA confirme
   el servicio; calcular RPO/RTO y vigilar errores, conexiones y retrasos.

La prueba trimestral de SIG-280 reproduce estos pasos en entorno aislado y usa su
URL de contingencia; no cambia DNS ni secretos de producción. La fase equivalente
de habilitación también se mide. Registrar tamaño de datos, ancho de banda y
diferencias respecto a producción para no extrapolar un ejercicio pequeño.

## Controles antes de declarar recuperación

| Control | Evidencia mínima |
|---|---|
| BD recuperada y escribible | Marcador confirmado, IDs/versiones, consulta y transacción reversible en el destino |
| BD/archivos coherentes | Manifiesto, hashes y referencias sin archivos faltantes; datos críticos de todos los espacios incluidos |
| Salud técnica | `GET /health` o `GET /api/health` devuelve HTTP 200, `estado=ok` y `baseDatos=true` |
| Autenticación | Login con cuenta de prueba recuperada y acceso válido al perfil |
| Aislamiento | Usuario del espacio A no lee datos de B; permisos y organizaciones conservados |
| Flujo de negocio | Abrir ficha recuperada, descargar adjunto e informe, verificar hash de cadena firmada si existe |
| Configuración y secretos | Backend usa exclusivamente el destino; roles y descifrado verificados sin exponer valores |
| Colas e integraciones | Trabajos reconciliados y sin duplicación de envíos o escrituras externas |
| Ruta de servicio | Acceso desde el punto del usuario, TLS/DNS/proxy y operación de lectura/escritura controlada |
| Métricas | Instantes, RPO/RTO calculados, resultado de cada control y responsable |

## Reversión y escalamiento

Si falla antes de habilitar, mantener el destino aislado y el mantenimiento;
investigar o repetir desde otro punto sano. No alternar entre dos bases que
acepten escrituras. Después de habilitar y recibir nuevas escrituras, volver al
origen requiere otra decisión de recuperación y reconciliación: no basta con
revertir una URL. Escalar antes de agotar los 240 minutos; un incumplimiento
se registra aunque finalmente se recupere el servicio.

## Registro para SIG-280 y entregable #111

Copiar [la plantilla](../../scripts/recuperacion/evidencia.plantilla.json).
Completar únicamente con resultados medidos, referencias accesibles a QA,
regiones, responsables y logs saneados. Los booleanos son declaraciones del
operador respaldadas por esas referencias; el comprobador no las prueba solo.

Desde la raíz del repositorio:

```powershell
node scripts/recuperacion/verificar-evidencia.mjs ruta/al/registro.json
node --test scripts/recuperacion/verificar-evidencia.test.mjs
```

El primer comando es de solo lectura. Valida formato, secuencia temporal,
regiones distintas, evidencias declaradas y calcula las métricas sin redondear
para decidir. Devuelve 0 si el registro declara satisfacer los controles y metas,
1 si incumple y 2 si está incompleto o no se puede evaluar. Su éxito no sustituye
la revisión de logs ni demuestra una restauración ejecutada por esta tarea.
Las pruebas unitarias usan datos sintéticos y no constituyen evidencia #111.

Guardar en el repositorio solo el acta saneada y referencias a evidencias
protegidas, nunca dumps, datos personales, secretos ni el contenido de adjuntos.
El ejercicio trimestral debe registrar próxima fecha, propietario, incidencias
y acciones correctivas. SIG-281 verifica los tres CA del padre por separado.

## Criterios concretos para SIG-279

1. Procedimiento disponible con responsables, requisitos de SIG-278, recuperación
   coherente de BD y archivos, validaciones, habilitación y reversión.
2. RPO ≤ 15 min y RTO ≤ 4 h definidos con inicio/fin y fórmulas inequívocas.
3. Presupuesto de recuperación de 240 minutos y registro verificable entregados.
4. Simulacro y evidencia operativa se ejecutan en SIG-280. No cerrar los CA del
   padre por disponer únicamente de este documento.

Pendiente operativo: identificar proveedor y motor de backups reales, completar
el inventario, comprobar HT-19/SIG-278 y ejecutar el simulacro con QA.

Referencia técnica: [PostgreSQL 18, archivado continuo y PITR](https://www.postgresql.org/docs/18/continuous-archiving.html).

