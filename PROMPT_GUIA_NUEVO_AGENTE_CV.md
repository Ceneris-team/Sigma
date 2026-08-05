# Prompt-guía: replicar Dosimetría en un agente nuevo de Cerro Verde

Este archivo es una plantilla reutilizable, **no** un handoff de una sesión ya hecha. Úsalo así:

1. Abre un chat nuevo (uno por agente, para no arrastrar contexto de otros).
2. Copia todo el bloque de abajo (desde "## PROMPT" hasta el final) en tu primer mensaje.
3. Rellena los `{{...}}` antes de enviarlo: nombre del agente, y si aplica o no PDF de origen.
4. Adjunta al mismo mensaje el Excel del formato oficial esperado (y el PDF de ejemplo, si ese agente se autocompleta desde un reporte de equipo, como Dosimetría desde el Spartan 730).
5. Dale "una funcionalidad por tanda" — no lo apures a terminar todo de un tirón; el propio prompt se lo pide, pero tú también puedes cortar en cualquier punto y seguir en la siguiente sesión.

Agentes de CV que ya tienen pantalla pero **sin** el tratamiento completo (export propio, autocompletado, mapeo fino a Base de Datos) — candidatos naturales para pasar por este prompt en algún momento: **Arsénico, Humos Metálicos, Metales Pesados, Plomo, Ácido Sulfúrico (Neblina Ácida), Polvo Respirable y Sílice**. 


Agentes que hoy **no tienen pantalla CV en absoluto** (hay que construirla desde cero, el prompt también sirve): **Sonometría, Iluminación, Gases (CO/CO2)**. Confirma conmigo cuál sigue si no lo tienes claro — no hace falta ir en un orden fijo.

---

## PROMPT

Contexto del proyecto: seguimos construyendo el módulo de Cerro Verde (CV) dentro de la Plataforma San Martín (monorepo NestJS + Next.js, en `backend/` y `frontend/`). Ya está construido de punta a punta el flujo completo para el agente **Dosimetría** (y, con export propio, **Vibración CV**) — código de cadena, guardado con roles, revisión de gabinete, firma opcional del administrador de contrato, aparición en "Base de Datos", export a Excel y PDF en el formato oficial del cliente, fotos que se recuerdan en su posición al reabrir un borrador. Necesito que repliques **exactamente ese mismo patrón** para el agente **{{arsénico}}**.

Voy a adjuntar a este mensaje:
- El **Excel en el formato exacto** que debe producir la exportación de {{arsénico}} (columnas, orden, nombres — es un contrato auditado por el cliente, igual que con Dosimetría: no se reordena ni se renombra nada por iniciativa propia).
- {{"Un PDF de ejemplo real del que el formulario debe autocompletarse (como el Spartan 730 en Dosimetría)." SI APLICA, o bien "Este agente NO se autocompleta desde ningún PDF — todo se llena a mano, como Vibración CV." SI NO APLICA}}

### Antes de escribir una sola línea de código

1. Lee, en este orden, los handoffs que ya existen en la raíz del repo (nombres tipo `HANDOFF_YYYY-MM-DD-*.md`; lee los que encuentres, especialmente los más recientes — puede que haya alguno posterior a este prompt): `HANDOFF_2026-07-22...`, `HANDOFF_2026-07-27...`, `HANDOFF_2026-08-03...`, `HANDOFF_2026-08-05...`. Ahí está documentado con detalle cada bug ya resuelto, cada decisión del cliente confirmada, y por qué se hizo cada cosa como se hizo. No los ignores ni asumas que ya sabes lo que dicen.
2. **Regla de oro de este proyecto, ya probada muchas veces**: nunca asumas un mapeo de campo, una fórmula o un formato — contrástalo contra el Excel/PDF real que te adjunto y contra el código ya existente de Dosimetría/Vibración. Si algo no calza, falta información, o tienes que inventar un valor (el prefijo del código de cadena, de dónde sale un campo, cómo se llama una celda), **pregúntamelo explícitamente antes de seguir**. No adivines.
3. Trabaja **"una funcionalidad por tanda"**: guardado básico primero, luego código de cadena, luego (si aplica) autocompletado desde PDF, luego export Excel/PDF, luego Base de Datos. Confírmame cada tanda antes de pasar a la siguiente — no lo hagas todo de un jalón sin que yo lo revise.

### Backend — qué construir, usando como espejo los archivos reales de Dosimetría/Vibración/Polvo

- **Servicio de guardado** (`backend/src/modules/monitoreo/monitoreo-{{agente}}.service.ts`): espejo de `monitoreo-dosimetria.service.ts` si el agente necesita equipo con FK y prefill de proyecto/agente, o de `monitoreo-polvo.service.ts` si es más simple (equipo como texto libre en `datosAgente`, sin FK). Copia también el fix de estado ya aplicado en los tres servicios existentes: un "Guardar borrador" **nunca** debe retroceder el `estado` de una ficha que ya avanzó (completa/observado/aprobada) — solo "Guardar y generar reporte" puede promoverla. Busca `conservarEstadoActual` en cualquiera de los tres servicios existentes para copiar el patrón exacto.
- **Código de cadena de Cerro Verde**: usa `CodigosFichaService.generarCodigoCadenaCerroVerde(proyectoId, agenteId, prefijo, datosCerroVerde)` (en `backend/src/modules/monitoreo/codigos-ficha.service.ts`) — **no** reimplementes la lógica de correlativo/fecha, ya es compartida. El prefijo sale de `prefijoCadenaCerroVerde(nombreAgente)` en `backend/src/modules/monitoreo/prefijo-cadena-cv.util.ts`. Revisa ese archivo primero: si el agente ya tiene un prefijo ahí, úsalo tal cual; si no está, **pregúntame cuál usar** antes de inventarlo (hoy solo `DOS` y `VIBCC` están confirmados contra un documento real del cliente — el resto son convención razonable, no verificada). Una vez confirmado, agrégalo al mapa `PREFIJO_AGENTE_CV` de ese archivo.
- **Autocompletado desde PDF** (si aplica): servicio nuevo tipo `dosimetria-pdf.service.ts` (extracción) + endpoint `POST /monitoreo/{{agente}}/extraer-pdf`, cableado en el controller igual que `POST /monitoreo/dosimetria/extraer-pdf` / `POST /monitoreo/vibracion-cv/extraer-pdf`. Si el PDF trae el mismo valor por duplicado bajo dos criterios (como Slow/Fast o 8h/12h en Dosimetría), replica también el auto-llenado ya implementado ahí — no lo dejes en modo "el monitorista elige a mano" si el patrón real es el mismo. Antes de dar el mapeo de campos por bueno, verifícalo 1:1 contra el PDF real que te adjunté, campo por campo — no contra una suposición de cómo debería verse un reporte de ese instrumento.
- **Export Excel**: servicio nuevo tipo `dosimetria-export.service.ts`, endpoint `GET /monitoreo/fichas/:id/export/{{agente}}-excel`. Debe reproducir el Excel adjunto **exactamente** (mismas celdas, mismo formato, mismos textos fijos) — no un Excel "parecido". El código de cadena sale siempre de `f.codigoCadena` (la ficha), nunca de `datosAgente`.
- **Export PDF**: servicio nuevo tipo `dosimetria-pdf-export.service.ts`. Usa `FirmaAprobadorService.estamparFirmaSupervisor` / `.estamparFirmaRevision` (`backend/src/modules/monitoreo/firma-aprobador.service.ts`, ya generalizado — no dupliques esa lógica) para las firmas de gabinete y administrador de contrato, ancladas sobre las celdas "Supervisor Responsable" / "Responsable de la revisión" **del template real de este agente** — las coordenadas de Dosimetría y Vibración no sirven para otro layout, mídelas contra el PDF/Excel real adjunto. El Excel exportado **nunca** lleva firma (es una decisión ya confirmada por el cliente) — solo el PDF.
- **Endpoints**: agrégalos a `backend/src/modules/monitoreo/monitoreo.controller.ts` con el mismo patrón que los de Dosimetría (`prefill`, `extraer-pdf` si aplica, `POST fichas/{{agente}}`, `export/{{agente}}-excel`, `export/{{agente}}-pdf`), y registra los servicios nuevos en `backend/src/modules/monitoreo/monitoreo.module.ts`.
- **Fotos en su posición**: sigue el patrón `subirYLimpiar(file, nombre, limpiar)` + `fotoNombre` obligatorio en cada foto subida (ver §8.1 del handoff `2026-08-05` — seis pantallas se subieron sin esta etiqueta por descuido y quedó roto el emparejamiento; no repitas ese error) + el hook `useFotosGuardadas.ts` / prop `savedUrl` de `ImagePasteInput.tsx` para que la foto guardada se vea en su campo al reabrir el borrador.
- **Base de Datos**: revisa `backend/src/modules/monitoreo/base-datos.util.ts` (`COLUMNAS_BASE_DATOS` + `mapearFichaABaseDatos`). Si el bloque de columnas de este agente ("DATOS DE ...") ya existe ahí, complétalo con el mapeo real desde `datosAgente` de tu ficha nueva (con los mismos fallbacks defensivos que ya usa Dosimetría/Vibración — cada agente anida sus campos distinto). Si el bloque **no existe todavía**, avísame antes de inventarte nombres de columna — el orden y los encabezados son auditados por el cliente, hay que sacarlos del Excel real de "Base de Datos", no de este Excel de exportación individual.

### Frontend — qué construir

- Pantalla nueva en `frontend/app/(cerro-verde)/inicioCV/{{agente}}/page.tsx`, mismo patrón visual y de estado que `dosimetria/page.tsx`: `ColaboradorBuscador` por código SAP, input de PDF si aplica, `CandidatosPdf` para valores duplicados del PDF (o el auto-llenado directo si el patrón ya está resuelto, ver arriba), botones "Guardar borrador" / "Guardar y generar reporte", fotos en su posición.
- Si corresponde una entrada nueva en el menú, regístrala en `frontend/components/cerro-verde/CerroVerdeSidebar.tsx`.
- Cablea el export Excel/PDF de este agente en las funciones locales `esDosimetria` / `esVibracion` / `formatosExportables` (agrega tu propio `es{{Agente}}`) — **hay que tocarlas en los 5-6 lugares donde están duplicadas**, no solo en una: `frontend/components/cerro-verde/CadenasAprobadasTabContent.tsx`, `RevisionTabContent.tsx`, `InformesTabContent.tsx`, `CadenasRevisadasTabContent.tsx`, `frontend/app/(cerro-verde)/inicioCV/firmar-cadenas/page.tsx`, y `frontend/app/(cerro-verde)/inicioCV/base-datos/page.tsx`. Sí, está duplicado en vez de compartido — es el patrón actual del proyecto, no lo refactorices a una función compartida a menos que yo te lo pida aparte (fuera de alcance de esta tanda).
- Agrega las funciones de descarga correspondientes en `frontend/modules/monitoreo/export.api.ts` (mismo patrón que `descargarCadenaDosimetriaExcel/Pdf`).

### Pantalla previa "Condiciones Ambientales" (antes de abrir la ficha) — YA EXISTE, solo hay que conectarla

Esto **ya está construido** (implementado directamente para Dosimetría y Vibración CV, sin pasar por este prompt) — no lo reconstruyas, solo conecta el formulario de {{NOMBRE_DEL_AGENTE}} a lo que ya existe:

- Componente compartido: [`frontend/components/cerro-verde/CondicionesAmbientalesModal.tsx`](../frontend/components/cerro-verde/CondicionesAmbientalesModal.tsx). Se dispara desde `frontend/app/(cerro-verde)/inicioCV/nueva-ficha/page.tsx` al pulsar "Continuar", **solo para los agentes listados en `AGENTES_CON_CONDICIONES_AMBIENTALES`** (en `frontend/app/(cerro-verde)/inicioCV/cerro-verde-agentes.ts`). Campos: Fecha de registro, Temperatura, Presión, Humedad, Clima (select, catálogo `cv_condiciones_ambientales_clima`), Supervisor (select, reutiliza el catálogo `dosimetria_supervisor`).
- Al confirmar, `nueva-ficha/page.tsx` navega a `/inicioCV/{{agente}}?proyectoId=...&caFecha=...&caTemperatura=...&caPresion=...&caHumedad=...&caClima=...&caSupervisor=...` (función `irAFormulario`, ahí mismo).
- **Lo que tienes que hacer en la pantalla de {{NOMBRE_DEL_AGENTE}}** (mira `dosimetria/page.tsx` y `vibracion/page.tsx` como referencia exacta, ambos ya wireados):
  1. Agrega `{{agente}}` a `AGENTES_CON_CONDICIONES_AMBIENTALES` en `cerro-verde-agentes.ts` (si no lo haces, el paso previo nunca se muestra para este agente y todo lo demás de este punto no aplica).
  2. Lee `searchParams.get('caFecha')` / `'caSupervisor'` y úsalos como valor inicial de tus propios `fechaCampo` / `supervisor` (`useState(() => caFecha || fechaHoyLocal())`, `useState(() => caSupervisor)`) — **solo si tu formulario ya tiene un campo equivalente** con ese nombre; si tu campo se llama distinto, igual mapea al que corresponda semánticamente.
  3. Si tu formulario **ya tiene** Temperatura/Presión/Humedad/Clima visibles (como la familia de Polvo, ver `polvo/page.tsx`), prefill esos inputs igual que el punto anterior.
  4. Si tu formulario **no** tiene esos cuatro campos (como Dosimetría/Vibración), no los descartes: guárdalos igual, sin UI, dentro de `datosAgente.condicionesAmbientales = { temperatura, presion, humedad, clima }` al armar el DTO de guardado — copia literal el bloque que ya tienen `dosimetria/page.tsx` y `vibracion/page.tsx` (busca `condTemperatura` en cualquiera de los dos).
  5. **Importante**: rehidrata esos mismos valores en `useCargarBorrador` desde `d.condicionesAmbientales` (no solo desde los query params) — si no lo haces, la segunda vez que alguien reabra y guarde un borrador existente (llegando por el link de "Borradores", sin pasar de nuevo por el modal) el dato capturado la primera vez se pierde en silencio. Este es el bug más fácil de introducir aquí, verifícalo con un caso real: guarda borrador → recárgalo → guarda de nuevo → confirma que el dato sigue ahí.
- Si necesitas otro campo en el modal que hoy no existe (p. ej. algo específico de {{NOMBRE_DEL_AGENTE}}), o si el catálogo de Clima/Supervisor no tiene las opciones correctas para este agente, pregúntamelo — no modifiques `CondicionesAmbientalesModal.tsx` a la ligera, es compartido por todos los agentes que ya lo usan.

### Lo que NO hay que reconstruir

El flujo de aprobación de gabinete, la bandeja de firma del administrador de contrato, y la aparición en "Base de Datos" **ya son genéricos** por `estado` + `programaCodigo` de proyecto — en cuanto el guardado del agente nuevo siga el mismo patrón (`estado` borrador/completa/aprobada, `agenteId` real, ficha bajo un proyecto de programa CV), el agente entra solo a todos esos flujos sin tocar código adicional ahí. Verifícalo con datos reales, no lo reconstruyas ni le agregues un camino paralelo.

### Verificación antes de dar por terminado

- `npx tsc --noEmit` limpio en `backend/` y `frontend/` (el único error preexistente y ajeno es `equipos.service.hu04.spec.ts`, no es tuyo).
- Si hay PDF de origen: compara el mapeo de campos 1:1 contra el PDF real adjunto, no contra una suposición.
- Genera una ficha real de prueba (usa las cuentas de prueba de CV si existen, o dímelo y las creamos), guárdala, apruébala, expórtala a Excel y PDF, y compara contra los archivos que te adjunté — celda por celda si hace falta, no "se ve parecido".
- Si tocaste código de cadena o Base de Datos, confirma que **no** se generó ningún `GLO.SM...` para una ficha de programa CV (ya hubo un bug de esto — ver el handoff más reciente).
- Borra cualquier dato de prueba que hayas generado para verificar, igual que en las sesiones anteriores.
- No commitees nada salvo que yo te lo pida explícitamente.
