# Matriz de trazabilidad · flujos críticos (#61) ↔ escenarios E2E

Generada por `npm run matriz` desde `reporte/resultados.json` (corrida del 23/11/2026, 4:26:14 p. m.). No editar a mano.
Diagramas: [docs/arquitectura/SIGMA_DiagramasSecuencia_v1.0.md](../docs/arquitectura/SIGMA_DiagramasSecuencia_v1.0.md). Pasos: [pasos.json](pasos.json).

MINSUR sigue los flujos de SM y CV (decisión del 20/11/2026): no tiene escenarios propios.

## Resumen

| Escenarios OK | Fallas previstas (defecto abierto) | Fallas | Omitidos | Pasos sin escenario |
|---|---|---|---|---|
| 30 | 1 | 0 | 0 | 0 |

«Escenarios OK» cuenta también la falla prevista de una prueba marcada `test.fail` (defecto abierto).

## F1 · Login y sesión

| Paso | Qué ocurre | SM | CV |
|---|---|---|---|
| F1.1 | Login con correo y clave<br><sub>POST /auth/login → 200 + cookies sigma_token y sigma_refresh (HttpOnly)</sub> | ✓<br>`f1-login.spec.ts:9` | ✓<br>`f1-login.spec.ts:9` |
| F1.2 | Redirección al espacio del usuario<br><sub>/espacios/{codigo}/…</sub> | ✓<br>`f1-login.spec.ts:9` | ✓<br>`f1-login.spec.ts:9` |
| F1.3 | Petición autenticada con la cookie<br><sub>GET /auth/me → 200</sub> | ✓<br>`f1-login.spec.ts:9` | ✓<br>`f1-login.spec.ts:9` |
| F1.4 | Sin sesión: rechazo y vuelta al login<br><sub>GET /auth/me → 401; página → /login</sub> | ✓<br>`f1-login.spec.ts:25` | ✓<br>`f1-login.spec.ts:25` |
| F1.5 | Clave errónea: no abre sesión<br><sub>POST /auth/login → 401, sin cookies</sub> | ✓<br>`f1-login.spec.ts:32` | ✓<br>`f1-login.spec.ts:32` |
| F1.6 | Rotación del refresh<br><sub>POST /auth/refresh → 200, refresh nuevo</sub> | ✓<br>`f1-login.spec.ts:46` | ✓<br>`f1-login.spec.ts:46` |
| F1.7 | Reúso del refresh viejo fuera de la gracia de 30 s<br><sub>POST /auth/refresh → 401 y cierre de la sesión completa</sub> | ✓<br>`f1-login.spec.ts:46` | ✓<br>`f1-login.spec.ts:46` |
| F1.8 | Cerrar sesión invalida el token<br><sub>POST /auth/logout; GET /auth/me con el token viejo → 401</sub> | ✓<br>`f1-login.spec.ts:69` | ✓<br>`f1-login.spec.ts:69` |

## F2 · Ficha de campo en línea

| Paso | Qué ocurre | SM | CV |
|---|---|---|---|
| F2.1 | Abrir el formulario del agente con el proyecto<br><sub>SM: GET /monitoreo/proyectos, /agentes, /equipos?proyecto_id · CV: Cadenas → agente → condiciones ambientales</sub> | ✓<br>`f2-ficha-online.spec.ts:25` | ✓<br>`f2-ficha-online.spec.ts:105` |
| F2.2 | Validación de obligatorios antes de llamar al API<br><sub>SM: «Guardar y firmar» sin área no envía nada</sub> | ✓<br>`f2-ficha-online.spec.ts:25` | N/A — En campo CV no hay validación previa: la estricta ocurre al GENERAR REPORTE en oficina (F4.1). |
| F2.3 | Guardar borrador<br><sub>SM: POST /monitoreo/fichas/iluminacion (accion=borrador) · CV: POST /monitoreo/fichas/polvo (accion=borrador) → estado borrador</sub> | ✓<br>`f2-ficha-online.spec.ts:39` | ✓<br>`f2-ficha-online.spec.ts:105` |
| F2.4 | Entregar la ficha para su siguiente etapa<br><sub>SM: accion=firmas → /campo/firmas/:id · CV: accion=pasar_revision → estado pendiente_oficina</sub> | ✓<br>`f2-ficha-online.spec.ts:52` | ✓<br>`f2-ficha-online.spec.ts:118` |

## F3 · Ficha sin conexión

| Paso | Qué ocurre | SM | CV |
|---|---|---|---|
| F3.1 | Con red, el formulario precarga catálogos en el dispositivo<br><sub>SM: proyecto, equipos y padrón · CV: proyecto y condiciones</sub> | ✓<br>`f3-ficha-offline.spec.ts:86` | ✓<br>`f3-ficha-offline.spec.ts:181` |
| F3.2 | Se pierde la red<br><sub>evento offline; la app pasa a modo sin conexión</sub> | ✓<br>`f3-ficha-offline.spec.ts:86` | ✓<br>`f3-ficha-offline.spec.ts:181` |
| F3.3 | Guardar en el dispositivo (IndexedDB cifrado), sin ningún POST<br><sub>SM: campo-sm-fichas, conserva la acción, «enviar sola» opcional · CV: campo-cv-fichas, fuerza borrador</sub> | ✓<br>`f3-ficha-offline.spec.ts:86` | ✓<br>`f3-ficha-offline.spec.ts:181` |
| F3.4 | Vuelve la red y arranca la subida automática<br><sub>IndicadorOffline: SM sube las marcadas «lista»; CV sube todo lo no rechazado</sub> | ✓<br>`f3-ficha-offline.spec.ts:86` | ✓<br>`f3-ficha-offline.spec.ts:181` |
| F3.5 | Subida por pasos y salida del dispositivo<br><sub>POST endpoint del agente con Idempotency-Key <id>:ficha → PATCH /fichas/:id/marcar-origen-offline → firmas (SM) y fotos</sub> | ✓<br>`f3-ficha-offline.spec.ts:86` | ✓<br>`f3-ficha-offline.spec.ts:181` |
| F3.6 | Corte después de que el servidor procesó: el reintento no duplica<br><sub>Reintento con la misma Idempotency-Key → mismo fichaId</sub> | ✓<br>`f3-ficha-offline.spec.ts:116` | ✓<br>`f3-ficha-offline.spec.ts:208` |

## F4 · Aprobación u observación

| Paso | Qué ocurre | SM | CV |
|---|---|---|---|
| F4.1 | La ficha llega a la bandeja del revisor<br><sub>SM: Informes › proyecto › agente · CV: Por completar › Completar › GENERAR REPORTE (POST /fichas/polvo accion=generar → completa) › Revisión</sub> | ✓<br>`f456-sm-revision-firma-pdf.spec.ts:83` | ✓<br>`f456-cv-revision-firma-pdf.spec.ts:37` |
| F4.2 | El revisor abre la ficha<br><sub>SM: modal con el PDF (GET /fichas/:id/ficha-campo/pdf) · CV: Revisar (modo=revision)</sub> | ✓<br>`f456-sm-revision-firma-pdf.spec.ts:83` | ✓<br>`f456-cv-revision-firma-pdf.spec.ts:37` |
| F4.3 | Observar con un motivo<br><sub>PATCH /fichas/:id/observar {comentario} → observado</sub> | ✓<br>`f456-sm-revision-firma-pdf.spec.ts:83` | ⚠ Defecto abierto<br>`f456-cv-revision-firma-pdf.spec.ts:67` |
| F4.4 | El monitorista ve la observación y reenvía<br><sub>Seguimiento › Observadas › Reenviar → PATCH /fichas/:id/enviar-revision → completa</sub> | ✓<br>`f456-sm-revision-firma-pdf.spec.ts:83` | N/A — Sin F4.3 en la pantalla de CV no hay cadena observada que reenviar (OBS-HT52-01). |
| F4.5 | Aprobar<br><sub>PATCH /fichas/:id/aprobar → aprobada</sub> | ✓<br>`f456-sm-revision-firma-pdf.spec.ts:83` | ✓<br>`f456-cv-revision-firma-pdf.spec.ts:37` |
| F4.6 | Un rol sin campo.fichas_revisar no aprueba ni observa<br><sub>PATCH /aprobar y /observar → 403</sub> | ✓<br>`f456-sm-revision-firma-pdf.spec.ts:122` | ✓<br>`f456-cv-revision-firma-pdf.spec.ts:92` |

## F5 · Firma

| Paso | Qué ocurre | SM | CV |
|---|---|---|---|
| F5.1 | Abrir la pantalla de firma<br><sub>SM: GET /fichas/:id/firmas/contexto · CV: GET /fichas/aprobadas-para-firmar</sub> | ✓<br>`f456-sm-revision-firma-pdf.spec.ts:45` | ✓<br>`f456-cv-revision-firma-pdf.spec.ts:107` |
| F5.2 | Registrar la firma<br><sub>SM: POST /fichas/:id/firmas (imagen del Jefe SSOMAC) · CV: PATCH /fichas/:id/firma-final</sub> | ✓<br>`f456-sm-revision-firma-pdf.spec.ts:45` | ✓<br>`f456-cv-revision-firma-pdf.spec.ts:107` |
| F5.3 | Efecto de la firma<br><sub>SM: ficha completa → POST /fichas/:id/enviar-a-informes → completa · CV: la fila queda firmada (Quitar firma)</sub> | ✓<br>`f456-sm-revision-firma-pdf.spec.ts:45` | ✓<br>`f456-cv-revision-firma-pdf.spec.ts:107` |
| F5.4 | Regla que impide cerrar<br><sub>SM: con obligatorios vacíos la ficha sigue en Borradores · CV: otro rol → 403</sub> | ✓<br>`f456-sm-revision-firma-pdf.spec.ts:56` | ✓<br>`f456-cv-revision-firma-pdf.spec.ts:127` |

## F6 · PDF y exportación

| Paso | Qué ocurre | SM | CV |
|---|---|---|---|
| F6.1 | Generar el documento desde la pantalla<br><sub>SM: GET /fichas/:id/ficha-campo/pdf · CV: GET /fichas/:id/export/iluminacion-cv-pdf y -excel</sub> | ✓<br>`f456-sm-revision-firma-pdf.spec.ts:136` | ✓<br>`f456-cv-revision-firma-pdf.spec.ts:136` |
| F6.2 | El archivo es válido<br><sub>PDF empieza con %PDF-; Excel es un .xlsx (zip PK)</sub> | ✓<br>`f456-sm-revision-firma-pdf.spec.ts:136` | ✓<br>`f456-cv-revision-firma-pdf.spec.ts:136` |
| F6.3 | Sin sesión no se descarga<br><sub>→ 401</sub> | ✓<br>`f456-sm-revision-firma-pdf.spec.ts:136` | ✓<br>`f456-cv-revision-firma-pdf.spec.ts:136` |

## Escenarios

| Espacio | Escenario | Pasos | Resultado |
|---|---|---|---|
| SM | [SM] F1.1–F1.3 · el login entrega las dos cookies HttpOnly y lleva al espacio | F1.1, F1.2, F1.3 | pasó |
| SM | [SM] F1.4 · sin sesión el API responde 401 y la página vuelve al login | F1.4 | pasó |
| SM | [SM] F1.5 · una clave errónea responde 401 y no abre sesión | F1.5 | pasó |
| SM | [SM] F1.6–F1.7 · el refresh rota y el refresh viejo, fuera de la gracia, cierra la sesión | F1.6, F1.7 | pasó |
| SM | [SM] F1.8 · cerrar sesión invalida el token en el servidor | F1.8 | pasó |
| CV | [CV] F1.1–F1.3 · el login entrega las dos cookies HttpOnly y lleva al espacio | F1.1, F1.2, F1.3 | pasó |
| CV | [CV] F1.4 · sin sesión el API responde 401 y la página vuelve al login | F1.4 | pasó |
| CV | [CV] F1.5 · una clave errónea responde 401 y no abre sesión | F1.5 | pasó |
| CV | [CV] F1.6–F1.7 · el refresh rota y el refresh viejo, fuera de la gracia, cierra la sesión | F1.6, F1.7 | pasó |
| CV | [CV] F1.8 · cerrar sesión invalida el token en el servidor | F1.8 | pasó |
| SM | [SM] F2.1–F2.2 · sin área ni zona «Guardar y firmar» se frena en el navegador | F2.1, F2.2 | pasó |
| SM | [SM] F2.3 · «Guardar borrador» crea la ficha en borrador | F2.3 | pasó |
| SM | [SM] F2.4 · «Guardar y firmar» crea la ficha y abre la pantalla de firmas | F2.4 | pasó |
| CV | [CV] F2.1, F2.3 · «Guardar borrador» crea la cadena en borrador y lleva a Borradores | F2.1, F2.3 | pasó |
| CV | [CV] F2.4 · «Pasar a revisión» deja la cadena en la cola de oficina | F2.4 | pasó |
| SM | [SM] F3.1–F3.5 · sin red queda en el dispositivo y, al volver, sube sola con su origen offline | F3.1, F3.2, F3.3, F3.4, F3.5 | pasó |
| SM | [SM] F3.6 · un corte después de crear la ficha no la duplica al reintentar | F3.6 | pasó |
| CV | [CV] F3.1–F3.5 · sin red se fuerza borrador, queda en el dispositivo y sube sola al volver | F3.1, F3.2, F3.3, F3.4, F3.5 | pasó |
| CV | [CV] F3.6 · un corte después de crear la cadena no la duplica al reintentar | F3.6 | pasó |
| CV | [CV] F4.1, F4.2, F4.5 · oficina completa y genera el reporte; gabinete la abre y aprueba la cadena | F4.1, F4.2, F4.5 | pasó |
| CV | [CV] F4.3 · gabinete puede observar la cadena con un motivo | F4.3 | falla prevista |
| CV | [CV] F4.6 · el monitorista no puede aprobar ni observar (403) | F4.6 | pasó |
| CV | [CV] F5.1–F5.3 · el aprobador firmante firma la cadena aprobada | F5.1, F5.2, F5.3 | pasó |
| CV | [CV] F5.4 · quien no es aprobador firmante no puede firmar (403) | F5.4 | pasó |
| CV | [CV] F6.1–F6.3 · la cadena firmada se exporta en PDF y Excel, y sin sesión no | F6.1, F6.2, F6.3 | pasó |
| SM | [SM] F5.1–F5.3 · firmar y enviar a Informes deja la ficha pendiente de revisión | F5.1, F5.2, F5.3 | pasó |
| SM | [SM] F5.4 · con datos obligatorios vacíos la firma se guarda pero la ficha sigue en Borradores | F5.4 | pasó |
| SM | [SM] F4.1–F4.5 · el supervisor observa, el monitorista reenvía y el supervisor aprueba | F4.1, F4.2, F4.3, F4.4, F4.5 | pasó |
| SM | [SM] F4.6 · el monitorista no puede aprobar su propia ficha (403) | F4.6 | pasó |
| SM | [SM] F6.1–F6.3 · el PDF se genera para la ficha y exige sesión | F6.1, F6.2, F6.3 | pasó |
