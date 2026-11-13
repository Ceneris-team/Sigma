# HU-29 · Validación y evidencias

10 de noviembre de 2026 · Ccasani · SIG-105.

## Criterios

| Criterio | Resultado local | Comprobación |
|---|---|---|
| CA1 Plantillas por tenant/agente con herencia de base | Aprobado | Base compartida, ajuste parcial por agente, actualización heredada y restablecimiento sin borrar historial. |
| CA2 Vista previa con datos de ejemplo | Aprobado | PDF real con aviso de datos ficticios; no crea revisiones. Visor integrado comprobado en la interfaz. |
| CA3 Versión de plantilla en cada PDF emitido | Aprobado | Cadena e informe reales con versión visible, metadatos y snapshot; la descarga del informe mantiene su SHA256 tras editar la base. |
| CA4 Omisión configurable de vacíos | Aprobado | Con y sin omisión; se conservan cero y No; se ocultan campos ausentes y secciones vacías. |

La evidencia local se conserva en `evidencias`; la ejecución remota aprobada se conserva por separado en `evidencias/ci`.

## CI remoto aprobado

[Contenedores HT-30 · ejecución 42901283145](https://github.com/Ceneris-team/Sigma/actions/runs/42901283145) terminó con **success** sobre el commit funcional `59848b22051694c7333aafddada34974c942ac28`.

Se construyeron backend y frontend, pasaron las **28 pruebas específicas**, las doce comprobaciones iniciales de la composición y los **15 escenarios de integración HU-29**. Trivy detectó cero secretos en ambas imágenes. El workflow separado de [escaneo del historial](https://github.com/Ceneris-team/Sigma/actions/runs/42901283156) también terminó correctamente sobre ese commit.

El [reporte remoto de HU-29](evidencias/ci/hu29-integracion.json) registra el commit, la URL y las huellas SHA256 de las fuentes. Se verificó que cada huella coincide con el archivo de ese commit en Git y que la ejecución no tenía cambios de trabajo. [ejecucion.json](evidencias/ci/ejecucion.json) conserva el estado de cada paso; los PDFs ficticios, el smoke y los dos escaneos se adjuntan en la misma carpeta. Los cambios documentales posteriores no se presentan como una nueva ejecución de la aplicación.

Los cuatro criterios de la tabla anterior quedaron **aprobados localmente y en CI**. HT-44 mantiene su alcance arquitectónico independiente. No se modificó el estado de Jira.

## Pruebas ejecutadas

- **28 pruebas específicas de modelo/PDF:** herencia, esquema cerrado, orden, valores válidos, secciones ocultas, texto legal largo, paginación, versión visible y metadatos.
- **15 escenarios de integración HTTP/BD:** permisos por rol, 401 sin sesión, 403 entre administradores, cabecera de tenant falsificada, 404 para agente ajeno, validación 400, preview sin persistencia, edición concurrente, herencia, emisión de informe/cadena, descarga estable, compatibilidad con informes históricos, descarga ajena, restricciones inmutables y restablecimiento.
- **730 pruebas de regresión aprobadas, cero fallidas:** ejecución sin DATABASE_URL, con SQL y fuentes frontend montados. **327 omitidas**, que no se contabilizan como aprobadas. La integración propia de HU-29 sí usa PostgreSQL real en la demo.
- **Cinco pruebas existentes del frontend aprobadas.** Backend y frontend construidos con Docker; tipado del frontend y lint de archivos nuevos aprobados.
- **Trivy:** cero secretos detectados en filesystem y configuración de las dos imágenes finales. Este resultado corresponde a las reglas ejecutadas, no garantiza ausencia absoluta.
- **Revisión visual:** selección de agente, edición, preview antes de guardar, guardado con nueva versión y visualización del PDF producido por el servidor.

## Defectos encontrados y atendidos

| Hallazgo | Tratamiento |
|---|---|
| Informes del mismo proyecto/agente/día compartían nombre de archivo | Nuevo nombre único por emisión; ya no se sobrescribe el archivo de una versión anterior. |
| Descargar o sincronizar regeneraba un informe con la configuración/datos actuales | Las emisiones con snapshot se descargan estables y no se sustituyen durante sincronización automática; se requiere generar otra versión. |
| Consulta de metadatos/descarga de versión no verificaba el espacio del informe | Se valida el proyecto del programa antes de devolver metadatos o archivo. Prueba con administrador del otro tenant. |
| El visor PDF nativo aparecía vacío en un navegador sin soporte de PDFs incrustados | Se integró el visor PDF.js existente, con navegación de páginas y enlace alternativo al archivo. |
| El analizador PDF antiguo no leía correctamente Buffer de Node moderno | Pruebas con Uint8Array y salida PDF compatible sin object streams. |
| Primera regresión en imagen de construcción no incluía SQL ni frontend requeridos por pruebas antiguas | Se repitió con esas fuentes montadas; cero fallos. Las pruebas dependientes de otros entornos quedan expresamente omitidas. |

No se identificaron defectos funcionales abiertos de los cuatro criterios en el entorno probado. El worker y el rendimiento de HT-44 siguen siendo un alcance separado, descrito en la guía.
