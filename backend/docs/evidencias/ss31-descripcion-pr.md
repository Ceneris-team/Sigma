# Título

feat(SS-31): controlar cuotas y seguridad de archivos subidos

# Descripción del PR

Implementa HU-26: las subidas del espacio se comprueban contra cuotas de archivo,
solicitud y almacenamiento de la organización antes del procesamiento. Un archivo
detectado por ClamAV cancela el lote y queda en cuarentena privada; si el motor no
responde, se rechaza la subida con 503. El bloqueo por tenant evita consumir dos
veces el mismo cupo con solicitudes simultáneas.

Administración → Configuración muestra consumo, disponibles, desglose y archivos
aislados. El owner configura las cuotas con auditoría y el administrador consulta
solo su organización. Se conserva la autorización de las rutas de subida y
descarga existentes. La protección cubre multipart y firmas, logos y gráficos JSON.

Incluye la migración 0149 con RLS, configuración de ClamAV y volumen privado en
Compose, documentación de operación y el workflow `Archivos seguros SS-31` con
ClamAV/PostgreSQL reales y reportes de evidencia. Los harnesses de otras historias
reciben un doble explícito de almacenamiento; sus controles de acceso y aserciones
de negocio se conservan.

## Validación local

- 35 pruebas de SS-31: aprobadas, sin omisiones.
- 217 pruebas de regresión seleccionada: aprobadas.
- 126 pruebas frontend: aprobadas.
- Prueba independiente del verificador con doble explícito: aprobada.
- Lint de archivos nuevos y builds de backend/frontend: aprobados.
- Migración 0149 y consulta del consumo en MINSUR: verificadas en base local.

La evidencia reproducible está en `backend/docs/evidencias/ss31-validacion-local.md`.
La guía y matriz de retest están en `backend/docs/ss-31-cuotas-seguridad-archivos.md`.

## Pendientes para aprobar

- Confirmar los checks de este PR, incluido `Archivos seguros SS-31`, con su SHA.
- Obtener una revisión aprobada y adjuntar el enlace al ticket SS-31.
- Adjuntar captura del panel y validar los criterios con QA/PO.
- La comprobación local del ClamAV real está bloqueada por el arranque de Docker;
  el reporte local actual dice `NO_APROBADO` y no constituye evidencia de éxito.

## Comentario sugerido para Jira

Se implementaron las cuotas de subida, el escaneo obligatorio con ClamAV, la
cuarentena privada y la consulta del almacenamiento por organización de HU-26 /
SS-31. En local aprobaron 35 pruebas propias, 217 de regresión y 126 de frontend,
además de lint y builds. La migración 0149 se aplicó solo en la base local.

Se adjunta la guía de retest y la evidencia local. El workflow de archivos seguros
comprobará el motor real y la cuarentena en CI. Sigue pendiente vincular el PR,
su revisión y la ejecución de CI del SHA final, así como la aprobación de QA. No
se solicita cerrar la historia mientras falten esas evidencias.
