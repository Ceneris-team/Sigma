# Plantilla local de SAD de SIGMA

Versión 1.0 · 2026-11-23 · HT-93 / SIG-57.
Adaptación local de la [plantilla de arquitectura](SIGMA_PlantillaArquitectura_v1.0.md)
y del [estándar documental](SIGMA_EstandarDocumental_v1.0.md).
No acredita equivalencia con las diez secciones del catálogo externo, no recibido.

Nombre: `SIGMA_SAD_vX.Y.md`. Carpeta de trabajo: `docs/arquitectura/`.
Metadatos: versión, fecha, estado, historia, referencias declaradas #51–53,
revisores por rol, commit completo y huellas de las fuentes locales modificadas.
No incluir secretos, datos personales, aprobaciones ni mediciones supuestas.

## 1. Propósito, alcance y control documental

Objetivo, interesados, método, fuentes, línea base y límites de la inspección.
Distinguir documento emitido, implementación local y despliegue comprobado.

## 2. Contexto del sistema y restricciones

Usuarios, integraciones, límites del producto, requisitos y dependencias.
Incluir diagrama de contexto y tabla explicativa.

## 3. Vista lógica y comportamiento

Contenedores/componentes, responsabilidades, contratos y flujos relevantes.
Distinguir módulos lógicos de procesos desplegados.

## 4. Vista de despliegue y operación

Topología observada, puertos, persistencia, configuración, CI/CD y recuperación.
Separar Compose local, referencia histórica del servidor y objetivo futuro.

## 5. Vista de datos e integración

Propiedad por tenant, entidades, transacciones, archivos y consistencia.
Diagrama de datos, tabla de entidades e integración con el modelo de seguridad.

## 6. Vista de seguridad y privacidad

Autenticación, autorización, RLS, confianza, secretos, archivos y auditoría.
Identificar acceso de plataforma, datos sensibles y controles pendientes.

## 7. Stack, versiones y justificación

Tecnología, rango declarado, versión resuelta, evidencia y razón de uso.
No confundir lockfile, imagen mutable, entorno del redactor y producción.

## 8. Escenarios medibles de calidad

Fuente, estímulo, entorno, respuesta, métrica, umbral, método y evidencia.
Separar metas del backlog, propuestas y resultados; incluir RPO y RTO.

## 9. Decisiones, deuda técnica y riesgos

Enlazar ADRs, estados y deuda. Anotar discrepancias entre documentación histórica
y código sin inventar aceptación de decisiones ni cerrar deuda sin evidencia.

## 10. Evolución, trazabilidad y comprobación de criterios

Versiones y cambios, actualización por fase, matriz de CA, pendientes y cierre.
La v1.0 elaborada hoy no demuestra una entrega histórica en S1.
La versión final exige aprobación real, catálogo cotejado y evidencias.

