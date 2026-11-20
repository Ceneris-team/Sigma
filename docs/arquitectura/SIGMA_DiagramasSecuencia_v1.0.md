# Diagramas de secuencia de los flujos críticos · #61

Versión 1.0 · 20/11/2026 · HT-52 (SIG-97), subtarea T02: enlazar los escenarios E2E con los
flujos críticos de secuencia. Criterio del padre: «Cubre los flujos de los diagramas de
secuencia (#61)».

Los diagramas salen del código de la rama `jorge` (base `e31d15a2`), recorrido en la app
local con los usuarios E2E. Cada paso lleva un ID (`F4.3`). La suite Playwright de
[`e2e/`](../../e2e) titula cada escenario con su espacio y los pasos que cubre, y
[`e2e/MATRIZ.md`](../../e2e/MATRIZ.md) cruza paso × espacio con el resultado de la última
corrida. El catálogo de pasos vive en [`e2e/pasos.json`](../../e2e/pasos.json): las tablas de
abajo son su versión legible.

**Espacios.** San Martín (SM, motor PDF) y Cerro Verde (CV, motor Excel/cadenas). Donde se
separan, el diagrama abre un `alt`. **MINSUR** sigue los flujos de SM y CV y no tiene
escenarios propios (decisión del 20/11/2026).

**Agente de referencia.** Iluminación, porque existe en los dos motores
(`campo/iluminacion/FormularioSM` e `IluminacionCampoForm` / `FormularioCV`).

| Flujo | Qué cubre | Escenarios |
|---|---|---|
| [F1](#f1--login-y-sesión) | Login, refresh rotativo, cierre de sesión | `e2e/flujos/f1-login.spec.ts` |
| [F2](#f2--ficha-de-campo-en-línea) | Ficha o cadena con red | `f2-ficha-online.spec.ts` |
| [F3](#f3--ficha-sin-conexión) | Ficha sin red y sincronización | `f3-ficha-offline.spec.ts` |
| [F4](#f4--aprobación-u-observación) | Revisión: observar, reenviar, aprobar | `f456-sm-…`, `f456-cv-…` |
| [F5](#f5--firma) | Firma de la ficha (SM) y firma final (CV) | `f456-sm-…`, `f456-cv-…` |
| [F6](#f6--pdf-y-exportación) | PDF de la ficha y exportación oficial | `f456-sm-…`, `f456-cv-…` |

---

## F1 · Login y sesión

Igual en SM y CV. Detalle de tokens y sesiones en
[SIGMA_ModeloAuthNAuthZ_v1.0 §1.2](SIGMA_ModeloAuthNAuthZ_v1.0.md).

```mermaid
sequenceDiagram
  participant U as Usuario
  participant N as Navegador (Next :3002)
  participant B as API Nest (/api → :3001)
  participant D as PostgreSQL
  U->>N: correo + clave
  N->>B: F1.1 POST /auth/login
  B->>D: usuario, bloqueo, membresía del espacio
  B-->>N: 200 + sigma_token (JWT 15 min) + sigma_refresh (HttpOnly)
  N-->>U: F1.2 /espacios/{codigo}/…
  N->>B: F1.3 GET /auth/me (cookie)
  B-->>N: 200
  Note over N,B: F1.4 sin cookie → 401 y la página vuelve a /login
  Note over N,B: F1.5 clave errónea → 401, sin cookies (cuenta en bloqueo-login)
  N->>B: F1.6 POST /auth/refresh
  B->>D: rota token_hash
  B-->>N: refresh nuevo
  N->>B: F1.7 POST /auth/refresh con el refresh VIEJO (> 30 s)
  B->>D: reúso detectado → revoca la sesión completa
  B-->>N: 401 (también el refresh nuevo deja de servir)
  N->>B: F1.8 POST /auth/logout
  B-->>N: el token anterior responde 401
```

| Paso | Qué ocurre | API / evidencia |
|---|---|---|
| F1.1 | Login | `POST /auth/login` → 200 y dos cookies HttpOnly |
| F1.2 | Llega a su espacio | `/espacios/{codigo}/…` |
| F1.3 | Petición autenticada | `GET /auth/me` → 200 |
| F1.4 | Sin sesión | `GET /auth/me` → 401; la página vuelve a `/login` |
| F1.5 | Clave errónea | `POST /auth/login` → 401, sin cookies |
| F1.6 | Rotación del refresh | `POST /auth/refresh` → refresh distinto |
| F1.7 | Reúso del refresh viejo | → 401 y cierre de la sesión completa |
| F1.8 | Cerrar sesión | `POST /auth/logout`; el token viejo → 401 |

## F2 · Ficha de campo en línea

```mermaid
sequenceDiagram
  participant M as Monitorista
  participant N as Navegador
  participant B as API
  participant D as PostgreSQL
  alt SM (motor PDF)
    M->>N: F2.1 /campo/iluminacion?proyecto_id=…
    N->>B: GET /monitoreo/proyectos, /agentes, /equipos?proyecto_id
    Note over N: el luxómetro calibrado del proyecto se elige solo
    M->>N: F2.2 «Guardar y firmar» sin área
    Note over N: se frena en el navegador, no llama al API
    M->>N: F2.3 «Guardar borrador»
    N->>B: POST /monitoreo/fichas/iluminacion {accion: borrador}
    B->>D: ficha en borrador
    M->>N: F2.4 «Guardar y firmar»
    N->>B: POST /monitoreo/fichas/iluminacion {accion: firmas}
    B-->>N: fichaId
    N-->>M: /campo/firmas/{fichaId} (continúa en F5)
  else CV (motor Excel, cadenas)
    M->>N: F2.1 Cadenas › Iluminación › condiciones ambientales del día
    N-->>M: /campo/iluminacion?proyectoId=…&caFecha=…
    M->>N: F2.3 «GUARDAR BORRADOR»
    N->>B: POST /monitoreo/fichas/polvo {accion: borrador}
    B->>D: cadena en borrador (código de cadena asignado)
    M->>N: F2.4 «PASAR A REVISIÓN»
    N->>B: POST /monitoreo/fichas/polvo {accion: pasar_revision}
    B->>D: estado pendiente_oficina (cola «Por completar»)
  end
```

| Paso | Qué ocurre | SM | CV |
|---|---|---|---|
| F2.1 | Abrir el formulario con el proyecto | GET proyectos, agentes, equipos | Cadenas › agente › condiciones ambientales |
| F2.2 | Validación previa | Área y zona obligatorias antes de llamar al API | **N/A**: en campo no hay validación previa; la estricta ocurre al GENERAR REPORTE (F4.1) |
| F2.3 | Borrador | `POST /fichas/iluminacion` → `borrador` | `POST /fichas/polvo` → `borrador` |
| F2.4 | Entrega | `accion=firmas` → pantalla de firmas | `accion=pasar_revision` → `pendiente_oficina` |

CV guarda todos sus agentes clásicos por `POST /monitoreo/fichas/polvo`, con el `agenteId`
de iluminación; no es un error de la prueba.

## F3 · Ficha sin conexión

Dos colas distintas en el navegador (ADR-004, deuda DT-006). Ambas cifran en IndexedDB
(HU-27), suben por pasos con `Idempotency-Key` y retoman donde se cortó.

```mermaid
sequenceDiagram
  participant M as Monitorista
  participant N as Navegador
  participant I as IndexedDB cifrado
  participant B as API
  M->>N: F3.1 abre el formulario con red (precarga catálogos)
  Note over N: F3.2 se pierde la red (evento offline)
  alt SM · campo-offline.ts
    M->>N: F3.3 «Guardar y firmar» → modal de firmas offline
    N->>I: campo-sm-fichas {accion, envio: lista|revision, firmas, fotos}
  else CV · cv-offline.ts
    M->>N: F3.3 «PASAR A REVISIÓN» o «GUARDAR BORRADOR»
    N->>I: campo-cv-fichas {dto, endpoint, fotos} (siempre borrador)
  end
  Note over N: ningún POST sale sin red
  Note over N: F3.4 vuelve la red → IndicadorOffline
  alt SM
    N->>B: F3.5 POST /fichas/iluminacion (solo envio=lista) Idempotency-Key {id}:ficha
  else CV
    N->>B: F3.5 POST /fichas/polvo {accion: borrador} Idempotency-Key local-…:ficha
  end
  B-->>N: fichaId
  N->>B: PATCH /fichas/{id}/marcar-origen-offline
  N->>B: firmas (SM) y fotos, cada una con su clave
  N->>I: la ficha sale del dispositivo
  Note over N,B: F3.6 si la respuesta se pierde, el reintento con la misma clave devuelve el mismo fichaId
```

| Paso | Qué ocurre | SM | CV |
|---|---|---|---|
| F3.1 | Precarga con red | proyecto, equipos, padrón | proyecto y condiciones |
| F3.2 | Sin red | modo sin conexión | modo sin conexión |
| F3.3 | Guarda en el dispositivo | conserva la acción; «enviar sola» opcional | fuerza `borrador` |
| F3.4 | Vuelve la red | sube solo lo marcado «lista» | sube todo salvo lo rechazado |
| F3.5 | Subida | `POST /fichas/iluminacion` + origen offline | `POST /fichas/polvo` (sin el id local) + origen offline |
| F3.6 | Idempotencia | misma clave → mismo `fichaId` | misma clave → mismo `fichaId` |

## F4 · Aprobación u observación

```mermaid
sequenceDiagram
  participant M as Monitorista
  participant R as Revisor (supervisor / gabinete)
  participant N as Navegador
  participant B as API
  alt SM
    R->>N: F4.1 Informes › proyecto › Iluminación
    R->>N: F4.2 abre la ficha
    N->>B: GET /fichas/{id}/ficha-campo/pdf (modal con el PDF)
    R->>N: F4.3 «✎ Observar» + comentario
    N->>B: PATCH /fichas/{id}/observar → observado
    M->>N: F4.4 Seguimiento › Observadas › «Reenviar»
    N->>B: PATCH /fichas/{id}/enviar-revision → completa
    R->>N: F4.5 «✓ Aprobar ficha»
    N->>B: PATCH /fichas/{id}/aprobar → aprobada
  else CV
    R->>N: F4.1 Seguimiento › Por completar › «Completar» › «GENERAR REPORTE»
    N->>B: POST /fichas/polvo {accion: generar} (validación estricta) → completa
    R->>N: F4.2 Revisión › «Revisar» (modo=revision)
    Note over R,N: F4.3 sin control para observar (OBS-HT52-01) · F4.4 no aplica
    R->>N: F4.5 «APROBAR CADENA»
    N->>B: PATCH /fichas/{id}/aprobar → aprobada
  end
  Note over N,B: F4.6 rol sin campo.fichas_revisar → 403 en /aprobar y /observar
```

| Paso | Qué ocurre | SM | CV |
|---|---|---|---|
| F4.1 | Llega a la bandeja | Informes › agente | Por completar › GENERAR REPORTE › Revisión |
| F4.2 | El revisor la abre | modal con el PDF | formulario en `modo=revision` |
| F4.3 | Observar con motivo | `PATCH /observar` | **Defecto abierto OBS-HT52-01** |
| F4.4 | Reenvío tras observación | `PATCH /enviar-revision` | **N/A** (no hay observación en CV) |
| F4.5 | Aprobar | `PATCH /aprobar` | `PATCH /aprobar` |
| F4.6 | Sin permiso | 403 | 403 |

## F5 · Firma

```mermaid
sequenceDiagram
  participant M as Monitorista
  participant A as Aprobador firmante (CV)
  participant N as Navegador
  participant B as API
  alt SM · firmas de cierre de la ficha
    M->>N: F5.1 /campo/firmas/{id}
    N->>B: GET /fichas/{id}/firmas/contexto
    M->>N: F5.2 imagen del Jefe SSOMAC + «Guardar firmas»
    N->>B: POST /fichas/{id}/firmas
    alt ficha completa
      N-->>M: «Ficha completa» › «Enviar a Informes»
      N->>B: F5.3 POST /fichas/{id}/enviar-a-informes → completa
    else faltan datos obligatorios
      N-->>M: F5.4 «Firma guardada — ficha en Borradores» + lista de faltantes
    end
  else CV · firma final de la cadena aprobada
    A->>N: F5.1 Cadenas por firmar
    N->>B: GET /fichas/aprobadas-para-firmar
    A->>N: F5.2 «Firmar»
    N->>B: PATCH /fichas/{id}/firma-final
    N-->>A: F5.3 la fila pasa a «Quitar firma»
    Note over N,B: F5.4 otro rol → 403 (solo aprobador_firmante)
  end
```

## F6 · PDF y exportación

```mermaid
sequenceDiagram
  participant R as Revisor / aprobador
  participant N as Navegador
  participant B as API
  alt SM
    R->>N: F6.1 abre la ficha en Informes
    N->>B: GET /fichas/{id}/ficha-campo/pdf (no-store, se regenera)
  else CV
    R->>N: F6.1 Cadenas por firmar › «PDF» / «Excel»
    N->>B: GET /fichas/{id}/export/iluminacion-cv-pdf | -excel
  end
  B-->>N: F6.2 %PDF-… / .xlsx (zip)
  Note over N,B: F6.3 sin sesión → 401
```

Fuera de alcance de esta versión: el **informe técnico** de SM (Previsualizar / Actualizar /
Descargar por agente), que HT-34-T02 trasladará a trabajos en segundo plano. Se agregará
como F6.4 cuando exista la cola de trabajos.

---

## Observaciones de la corrida

| ID | Flujo | Observación | Estado |
|---|---|---|---|
| OBS-HT52-01 | F4.3 CV | La pestaña «Revisión» de CV dice «apruébelas u obsérvelas con un motivo», pero la pantalla de revisión solo ofrece EDITAR y APROBAR CADENA. `PATCH /observar` existe y ninguna pantalla de CV lo llama. | Abierta: prueba marcada `test.fail`; pasa a verde cuando exista el control. Decide el PO si CV debe observar. |
| OBS-HT52-02 | F2.4 SM | Con la fecha vacía, «Guardar y firmar» llega al API y muestra en inglés `fechaCampo must be a valid ISO 8601 date string`; no se valida antes en el navegador como el área. | Abierta, sin escenario (UX). |
| OBS-HT52-03 | F4.1 CV | Las bandejas de CV muestran la fecha un día antes (cadena del 20/11 sale 19/11). Ya registrada en HT-43 (`fmtFechaCv`). | Abierta, preexistente. |
| OBS-HT52-04 | F4.2 SM | El modal de revisión marca la firma del monitorista como «OBLIGATORIA — Pendiente de firma», mientras la pantalla de firmas dice que todas las firmas son opcionales. | Abierta, para el PO. |

## Mantenimiento

- Un flujo nuevo o un paso nuevo se agrega primero en `e2e/pasos.json` y en este documento.
- `npm run matriz` falla (código 1) si un paso aplicable a un espacio no tiene escenario o si
  un escenario falla; un `test.fail` que empieza a pasar aparece como «pasó: quitar test.fail».
- Ejecución en CI contra staging y publicación del reporte: HT-52-T03 y T04.
