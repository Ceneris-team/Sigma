# Handoff — Flujo de borradores/revisión y paridad Cerro Verde (2026-07-22)

Este documento resume todo el trabajo hecho en una sesión larga de Claude Code sobre este repo, para que otra IA (o el mismo Claude en una sesión nueva) pueda continuar sin releer todo el historial de chat.

**Estado del repo al momento de escribir esto:** todo lo descrito aquí ya está commiteado en la rama `develop`, commit `53467db "feat: borrador"`. `git status` está limpio. No hay nada pendiente de commitear.

---

## 1. Contexto del proyecto (SIGMA)

- **Stack**: backend NestJS + Drizzle ORM sobre PostgreSQL (`backend/`), frontend Next.js App Router (`frontend/`).
- **Dos programas/clientes que NO deben mezclarse nunca**: San Martín (SM) y Cerro Verde (CV).
  - Rutas de San Martín viven bajo el grupo de rutas `frontend/app/(dashboard)/...`.
  - Rutas de Cerro Verde viven bajo el grupo de rutas `frontend/app/(cerro-verde)/inicioCV/...`.
  - Cada usuario tiene un `programaId` (columna en `usuarios`, ahora también viaja en el JWT — ver §3). Un usuario de Cerro Verde no debe ver ni actuar sobre datos de San Martín y viceversa.
- **Dominio de este trabajo**: el ciclo de vida de una "ficha de monitoreo" (ficha de campo que un monitorista llena para un agente de higiene ocupacional: dosimetría, vibración, polvo, arsénico, humos metálicos, plomo, neblina ácida, metales pesados).
  - Estado de una ficha (`fichas_monitoreo.estado`): `borrador → completa/sincronizada/con_incidencia → (revisión) → aprobada | observado | anulado`.
  - `historial_ficha` registra las acciones de revisión (`aprobada`, `observada`, `anulada`, y ahora `enviada` — ver §3).
  - El permiso `campo:fichas_revisar` gatea quién puede aprobar/observar/anular (gabinete, líder_proyecto, administrador).

## 2. Documento origen de esta sesión

La sesión arrancó pegando un documento de planificación (`prompt_claude_code_borradores_aprobacion.md`, no forma parte del repo, era solo contexto pegado en el chat) que describía implementar en Cerro Verde el mismo flujo borrador→revisión→aprobación que ya existía en San Martín. A partir de ahí, el usuario fue pidiendo fixes y features incrementales sobre esa base (ver §4).

## 3. Conceptos de arquitectura clave que hay que entender antes de tocar este código

### 3.1 Autenticación y el decorator `@Public()`

- `MonitoreoController` (`backend/src/modules/monitoreo/monitoreo.controller.ts`) tiene `@Public()` a **nivel de clase**. Esto hace que TODOS sus métodos salten el `JwtAuthGuard` global, salvo que se override a nivel de método.
- `Reflector.getAllAndOverride` usa la metadata de **método** por encima de la de **clase**. Por eso se creó el decorator `RequiereAuth()`:
  ```ts
  // backend/src/modules/auth/decorators/public.decorator.ts
  export const RequiereAuth = () => SetMetadata(IS_PUBLIC_KEY, false);
  ```
  Se usa junto con `@UseGuards(JwtAuthGuard)` en un método puntual, para forzar sesión real dentro de un controller que por defecto es público.
- **Auth por cookie**: el JWT vive en una cookie HttpOnly `sigma_token`. El helper del frontend `apiFetch` (`frontend/lib/api.ts`) siempre manda `credentials: 'include'`, así que cualquier usuario ya logueado manda su cookie en cada request automáticamente. Esto implica que agregar `@RequiereAuth()` a un endpoint antes público es **transparente** para usuarios ya logueados: no rompe nada del lado del frontend, solo empieza a exigir que exista sesión.
- **Bug crítico encontrado y corregido esta sesión**: los endpoints de creación de ficha (`POST /monitoreo/fichas/dosimetria`, `/vibracion-cv`, `/polvo`) eran `@Public()` sin override, por lo que `req.user` era siempre `undefined` y el campo `creadoPor` de la ficha se guardaba **siempre null**. Esto hacía que CUALQUIER lógica de "el dueño puede..." fuera imposible de aplicar, sin importar cuánto se arreglara en el service. Se corrigió agregando `@RequiereAuth() @UseGuards(JwtAuthGuard)` a esos 3 endpoints. **Verificado end-to-end** (ver §6): ahora `creado_por` se guarda correctamente.
  - Ojo: si en el futuro se agregan más endpoints de creación/guardado de fichas de otros agentes (o se descubre que falta alguno, p. ej. Neblina Ácida — ver §7), hay que revisar si también necesitan este mismo fix.

### 3.2 `MonitoristaScopeGuard`

- `backend/src/modules/auth/guards/monitorista-scope.guard.ts`, registrado como `APP_GUARD` global. Es **independiente** de `@Public()`: decodifica el JWT manualmente y, si `rolNombre === 'monitorista'`, solo permite acceder a una whitelist hardcodeada de rutas (`RUTAS_PERMITIDAS_MONITORISTA`) menos una lista de exclusiones (`RUTAS_EXCLUIDAS_MONITORISTA`) reservadas a líder/admin.
- Esta sesión se **eliminó** la exclusión `{ methods: ['DELETE'], pattern: /^\/monitoreo\/fichas\/[^/]+$/ }` que bloqueaba a CUALQUIER monitorista de borrar CUALQUIER ficha (de ahí el mensaje de error "solo el líder de campo puede eliminarlo" que reportó el usuario). Ahora el monitorista sí puede llegar a la ruta `DELETE /monitoreo/fichas/:id`, pero la restricción real de "solo puedes borrar lo tuyo" se mueve al **service** (ver §3.3), que es un control más preciso (dueño + estado) que el blanket-block anterior.

### 3.3 `MonitoreoService.eliminarFicha` — ownership + estado

`fichas_monitoreo` NO tiene soft-delete (a diferencia de `personal`/`equipos`/`proyectos`, que sí usan un flag `activo`). El borrado de fichas es un DELETE real, así que el control de quién puede borrar se hace enteramente en el service:

```ts
// backend/src/modules/monitoreo/monitoreo.service.ts
async eliminarFicha(fichaId: string, usuarioId: string | null, rolNombre: string) {
  // ... busca la ficha (id, estado, creadoPor)
  const esSupervisor = ['administrador', 'lider_proyecto'].includes(rolNombre);
  if (!esSupervisor) {
    if (ficha.creadoPor !== usuarioId) {
      throw new ForbiddenException('Solo puedes eliminar fichas que hayas creado tú.');
    }
    if (!['borrador', 'observado'].includes(ficha.estado)) {
      throw new ForbiddenException('Solo se pueden eliminar fichas en borrador u observadas. Esta ya fue aprobada.');
    }
  }
  await this.db.delete(fichasMonitoreo).where(eq(fichasMonitoreo.id, fichaId));
  return { eliminada: true, id: fichaId };
}
```

Reglas: `administrador` y `lider_proyecto` pueden borrar cualquier ficha sin restricción. Cualquier otro rol (monitorista) solo puede borrar fichas que él mismo creó (`creadoPor === usuarioId`) y que sigan en `borrador` u `observado` — nunca una ya `aprobada`.

### 3.4 `MonitoreoService.listarBorradores` — scoping por dueño

```ts
async listarBorradores(proyectoId?, agenteId?, usuarioId?, rolNombre?) {
  const condiciones = [inArray(fichasMonitoreo.estado, ['borrador', 'observado'])];
  if (proyectoId) condiciones.push(eq(fichasMonitoreo.proyectoId, proyectoId));
  if (agenteId) condiciones.push(eq(fichasMonitoreo.agenteId, agenteId));
  if (usuarioId && !['administrador', 'lider_proyecto'].includes(rolNombre ?? '')) {
    condiciones.push(eq(fichasMonitoreo.creadoPor, usuarioId));
  }
  // ...
}
```

Cada monitorista ve solo sus propios borradores; `administrador`/`lider_proyecto` ven los de todos (para supervisar avance del equipo).

### 3.5 Aislamiento por programa (San Martín vs Cerro Verde)

- El JWT ahora incluye `programaId` y `programaCodigo` (antes no viajaban — se agregaron en `auth.service.ts` y `jwt-payload.interface.ts` esta sesión).
- `programa-scope.helper.ts` (nuevo archivo) centraliza la regla: `administrador` (o un usuario sin `programaId`) no tiene restricción; cualquier otro rol solo puede actuar sobre datos de su propio programa.
  ```ts
  export function puedeActuarEnPrograma(rolNombre, usuarioProgramaId, fichaProgramaId): boolean {
    if (rolNombre === 'administrador' || usuarioProgramaId === null) return true;
    return usuarioProgramaId === fichaProgramaId;
  }
  ```
- `permisos-ficha.helper.ts` (`puedeAprobar`/`puedeObservar`/`puedeAnular`/`puedeReabrir`) se reescribió para usar este helper en vez de devolver siempre `true`.
- El mismo patrón de aislamiento se aplicó a **Equipos** (ver §4.3): un usuario de Cerro Verde no debe ver equipos asignados a proyectos de San Martín. Equipos sin proyecto asignado (pool general) se muestran a todos.

### 3.6 Patrón soft-delete vs hard-delete

- `personal.activo`, `equipos.activo`, `proyectos.activo` (columna nueva agregada esta sesión, con enum `tipoCambioProyecto` extendido con `'eliminacion'` para el historial) → soft-delete: se marca `activo = false`, nunca se borra la fila, para no perder historial de jornadas/EMOs/habilitaciones/fichas asociadas.
- `fichas_monitoreo` → hard-delete real (no tiene columna `activo`), protegido por la lógica de ownership+estado descrita en §3.3.

### 3.7 Fotos de fichas (`ficha_fotos`)

- Tabla plana, **sin** columna de "slot" o "tipo": `id, fichaId, proyectoId, fechaCampo, fotoUrl, fotoNombre, orden, incluirInforme, subidoPor, createdAt`. No hay forma de saber de qué campo del formulario vino cada foto — todas son una lista sin diferenciar por ficha.
- Servidas como estáticos: backend expone `/uploads/...` vía `app.useStaticAssets`; el frontend arma la URL completa como `${API_URL}${fotoUrl}`.
- Endpoints (`monitoreo.controller.ts` ~línea 808 en adelante): `GET/POST /monitoreo/fichas/:id/fotos`, `PATCH/DELETE /monitoreo/fichas/:id/fotos/:fotoId`. Estos quedaron **públicos** (no se les agregó `@RequiereAuth()`) — no era parte del alcance de esta sesión, y `subidoPor` no participa en ninguna lógica de scoping actual.

---

## 4. Trabajo hecho, en orden cronológico

### 4.1 Fix de validación horaInicio/horaFin al guardar borrador
Bug reportado con captura de pantalla: guardar un borrador de ficha lanzaba un error de validación de regex sobre horaInicio/horaFin sin mostrar nada en los logs de back/front. (Detalle exacto del fix no capturado en este resumen porque quedó en la parte más antigua de la conversación ya comprimida — si hace falta el detalle, buscar en el historial git anterior a esta sesión o revisar los DTOs `Guardar*Dto` en `backend/src/modules/monitoreo/dto/`.)

### 4.2 Flujo de "continuar donde quedé" (resume de borrador) — 8 pantallas de agente CV
Problema: al guardar un borrador solo aparecía un botón "Guardar" y un mensaje de éxito, sin ningún módulo para retomarlo después.

Se implementó:
- **Hook compartido** `useCargarBorrador` (`frontend/app/(dashboard)/campo/useCargarBorrador.ts`, reusado también en CV): lee `?ficha_id=` de la URL, hace `GET /monitoreo/fichas/:id`, llama a un callback `onCargar(ficha)` una sola vez.
- Wireado en las 8 pantallas de agente de Cerro Verde: `dosimetria`, `vibracion`, `polvo`, `arsenico`, `humos-metalicos`, `plomo`, `neblina-acida`, `metales-pesados` (todas bajo `frontend/app/(cerro-verde)/inicioCV/`). Cada una tiene una lógica de `onCargar` distinta porque el shape de `datosAgente` (el objeto que se manda en el POST) es diferente por agente: algunos planos (dosimetría, vibración, polvo) y otros anidados con sub-objetos (`informacionTecnica`, `resultadosEvaluacion`, `condicionesAmbientales`, `protectorRespiratorio` en arsénico/humos-metálicos/plomo/neblina-ácida/metales-pesados).
- **Pestaña "Borradores"** nueva en Cerro Verde: `frontend/components/cerro-verde/BorradoresTabContent.tsx`. Lista via `GET /monitoreo/fichas/borradores`, filtra client-side a proyectos CV, tiene botón **Editar** (navega a `/inicioCV/{slug}?proyectoId=X&ficha_id=Y`) y **Eliminar** (llama `DELETE /monitoreo/fichas/:id`). El componente automáticamente se benefició de los fixes de scoping del backend (§3.3, §3.4) sin necesitar cambios adicionales, porque `apiFetch` ya manda la cookie de auth.
- También se creó `RevisionTabContent.tsx` y se ajustó `RevisionFichaModal.tsx` (San Martín) como parte de este mismo trabajo de paridad de revisión — revisar esos archivos si hace falta más detalle, no se llegó a documentar en profundidad en esta sesión porque no fue el foco de las últimas correcciones.

### 4.3 Equipos accesible desde Cerro Verde (con aislamiento)
Bug: al entrar a "Equipos" desde CV, redirigía fuera del shell de CV hacia una vista de San Martín. Se decidió (tras confirmarlo con el usuario) reusar la página `/equipos` existente en vez de duplicarla, pero con aislamiento estricto de datos:
- `EquiposController.listar` pasó de `@Public()` a `@RequiereAuth() + @UseGuards(JwtAuthGuard)`.
- `EquiposService.listar` ahora recibe `rolNombre` y `usuarioProgramaId`, y filtra: si el equipo tiene `proyectoAsignadoId`, ese proyecto debe pertenecer al mismo programa que el usuario (o el equipo no tiene proyecto asignado = pool general visible para todos). `administrador` sin restricción.
- Se agregó `CerroVerdeSidebar.tsx` link y ajustes en `FichasCampoTabs.tsx`, `inicioCV/layout.tsx`, `inicioCV/equipos/page.tsx`.

### 4.4 Botones de eliminar: Personal, Equipos, Proyectos (Cerro Verde)
- **Personal**: nuevo endpoint `DELETE /personal/cerro-verde/:id` → `PersonalService.eliminarCerroVerde` (soft-delete: marca `activo = false`, además cierra asignaciones abiertas en `proyecto_personal` poniendo `fechaDesasignacion = hoy`).
- **Proyectos**: se agregó columna `proyectos.activo` (migración `backend/drizzle/0051_proyectos_activo.sql`), endpoint `DELETE /proyectos/:id` → `ProyectosService.eliminarProyecto` (soft-delete + registro en `proyectosHistorial` con `tipoCambio: 'eliminacion'`). Se ajustaron TODOS los queries de listado de proyectos (`listar`, y los dos queries de "completado/cerrado" y "en_planificacion/activo/reprogramado") para excluir `activo = false`.
  - **Bug encontrado y corregido en el camino**: un proyecto CV ya eliminado seguía apareciendo en el selector de "crear ficha" porque `listarProyectos(programaCodigo)` no filtraba por `activo`. Corregido.
- **Equipos**: ya tenía soft-delete previamente (`equipos.activo`), no requirió cambios nuevos para el botón de eliminar en sí (el trabajo aquí fue el aislamiento por programa de §4.3).

### 4.5 (Esta sesión, la más reciente — el pedido explícito del usuario) Fix de guardado de imágenes + scoping de borradores + permiso de borrado propio

Pedido textual del usuario:
> "cuando guardo la cadena, no se guardan algunos datos, quiero que se guarden TODOS los datos, TODOS, incluido las imagenes porque estaba probando y no se guardan, además quiero que solo el borrador sea visto por la persona que está haciendo la cadena y que pueda eliminarlo si quiere, porque me salía que solamente el lider de campo podía borrarlo"

Se hicieron 4 cosas:

**a) Fix del bug real de imágenes no guardadas (Dosimetría)**
En `frontend/app/(cerro-verde)/inicioCV/dosimetria/page.tsx`, la función `subirFotos` armaba una lista `pendientes` de archivos a subir pero se le olvidaba incluir `fotoPrecalibracion` y `fotoPostcalibracion`. Se agregaron esas dos líneas. **Importante**: se intentó aplicar el mismo fix a `vibracion/page.tsx` por error (copy-paste), pero Vibración NO tiene esos campos (confirmado con grep de `useState<File`, solo tiene `fotoRegistro1`, `fotoRegistro2`, `fotoGraficoHistorico`) — se revirtió ese cambio en Vibración tras que `npx tsc --noEmit` lo marcara como variable no declarada. Las otras 6 pantallas (`polvo`, `arsenico`, `humos-metalicos`, `plomo`, `neblina-acida`, `metales-pesados`) ya incluían correctamente precalibración/postcalibración en su lista — no necesitaban este fix.

**b) Componente de galería "fotos ya guardadas"** (confirmación visual de que las fotos SÍ persistieron)
Nuevo archivo `frontend/components/cerro-verde/FotosGuardadasFicha.tsx`: dado un `fichaId`, hace `GET /monitoreo/fichas/:id/fotos`, muestra thumbnails, permite eliminar cada una (`DELETE /monitoreo/fichas/:id/fotos/:fotoId`) con confirmación. Se importó y renderizó en las 8 pantallas de agente CV, justo debajo de los mensajes de error/éxito.

**c) `creadoPor` siempre null → fix de auth en 3 endpoints de creación** (descubierto durante la verificación, no pedido explícitamente pero bloqueante para (d))
Ver §3.1. Se agregó `@RequiereAuth() @UseGuards(JwtAuthGuard)` a:
- `POST /monitoreo/fichas/dosimetria` (`guardarFichaDosimetria`)
- `POST /monitoreo/fichas/vibracion-cv` (`guardarFichaVibracionCv`)
- `POST /monitoreo/fichas/polvo` (`guardarFichaPolvo`)

**d) Permiso de borrado propio + scoping de borradores**
Ver §3.2, §3.3, §3.4 para el detalle técnico. En resumen: se quitó el blanket-block de `MonitoristaScopeGuard` sobre `DELETE /monitoreo/fichas/:id`, se agregó la lógica de ownership+estado en `MonitoreoService.eliminarFicha`, y se agregó el filtro por `creadoPor` en `MonitoreoService.listarBorradores` (con bypass para admin/líder_proyecto).

---

## 5. Archivos tocados (resumen — ver `git show 53467db --stat` para la lista completa con conteos)

**Backend:**
- `backend/drizzle/0049_revision_ficha_permisos.sql`, `0050_fix_proyectos_historial_snapshot.sql`, `0051_proyectos_activo.sql` — migraciones
- `backend/scripts/run-migrations.ts`
- `backend/src/db/schema/enums.ts` — `tipoCambioProyecto` +`'eliminacion'`
- `backend/src/db/schema/monitoreo.ts` — check constraint de `historial_ficha.accion` +`'enviada'`
- `backend/src/db/schema/proyectos.ts` — +columna `activo`
- `backend/src/modules/auth/auth.service.ts` — JWT incluye `programaId`/`programaCodigo`
- `backend/src/modules/auth/decorators/public.decorator.ts` — +`RequiereAuth()`
- `backend/src/modules/auth/guards/monitorista-scope.guard.ts` — quita blanket-block de DELETE fichas
- `backend/src/modules/auth/jwt-payload.interface.ts` — +campos programa
- `backend/src/modules/equipos/equipos.controller.ts`, `equipos.service.ts` — aislamiento por programa
- `backend/src/modules/monitoreo/dto/guardar-ficha-iluminacion.dto.ts`
- `backend/src/modules/monitoreo/monitoreo.controller.ts` — RequiereAuth en 3 endpoints de creación + eliminarFicha + listarBorradores
- `backend/src/modules/monitoreo/monitoreo.module.ts` — +`PushNotificationsModule`
- `backend/src/modules/monitoreo/monitoreo.service.ts` — `eliminarFicha`, `listarBorradores`, `listarProyectos` (filtro activo)
- `backend/src/modules/monitoreo/permisos-ficha.helper.ts` — usa scoping por programa
- `backend/src/modules/monitoreo/programa-scope.helper.ts` — **nuevo**
- `backend/src/modules/personal/personal.controller.ts`, `personal.service.ts` — DELETE cerro-verde
- `backend/src/modules/proyectos/proyectos.controller.ts`, `proyectos.service.ts` — DELETE + filtro activo

**Frontend:**
- `frontend/app/(cerro-verde)/inicioCV/{arsenico,dosimetria,equipos,humos-metalicos,metales-pesados,neblina-acida,nueva-ficha,personal,plomo,polvo,proyectos,vibracion}/page.tsx`
- `frontend/app/(cerro-verde)/inicioCV/layout.tsx`
- `frontend/app/(dashboard)/campo/borradores/page.tsx` — **nuevo**
- `frontend/app/(dashboard)/campo/components/RevisionFichaModal.tsx`
- `frontend/app/(dashboard)/equipos/page.tsx`
- `frontend/components/cerro-verde/BorradoresTabContent.tsx` — **nuevo**
- `frontend/components/cerro-verde/CerroVerdeSidebar.tsx`
- `frontend/components/cerro-verde/FichasCampoTabs.tsx`
- `frontend/components/cerro-verde/FotosGuardadasFicha.tsx` — **nuevo**
- `frontend/components/cerro-verde/RevisionTabContent.tsx` — **nuevo**
- `frontend/modules/proyectos/personal-cerro-verde.api.ts`, `programa.api.ts`

## 6. Verificación hecha en esta última sesión (probado con tokens JWT sintéticos para monitorista1/monitorista2, firmados con el `JWT_SECRET` real pero `sub` apuntando a usuarios reales existentes en BD)

Todo lo siguiente se probó contra el backend corriendo localmente (`npm run start:dev`) con requests `curl` directos, y se confirmó en base de datos con consultas `node -e` usando el paquete `pg`:

1. ✅ Crear ficha como monitorista1 → `creado_por` en BD queda correctamente seteado al UUID de monitorista1 (antes quedaba `null`).
2. ✅ `GET /monitoreo/fichas/borradores` como monitorista1 → solo devuelve sus propias fichas (count 1, la suya).
3. ✅ `GET /monitoreo/fichas/borradores` como monitorista2 → count 0 (no ve la de monitorista1).
4. ✅ `DELETE /monitoreo/fichas/:id` de la ficha de monitorista1, ejecutado por monitorista2 → 403 "Solo puedes eliminar fichas que hayas creado tú."
5. ✅ `DELETE /monitoreo/fichas/:id` de su propia ficha, ejecutado por monitorista1 → 200, eliminada.
6. ✅ Ficha propia marcada `estado = 'aprobada'` en BD (simulando que ya pasó revisión) → `DELETE` por su propio creador (monitorista1) → 403 "Solo se pueden eliminar fichas en borrador u observadas. Esta ya fue aprobada."
7. ✅ Subida de foto (`POST /monitoreo/fichas/:id/fotos`, multipart) → 201, se guarda en `uploads/monitoreo-fotos/`.
8. ✅ `GET /monitoreo/fichas/:id/fotos` → devuelve la foto recién subida.
9. ✅ El archivo servido en `/uploads/monitoreo-fotos/<archivo>.png` → 200, tamaño correcto.

Todos los datos de prueba (fichas sintéticas, foto de prueba, tokens temporales) fueron eliminados/limpiados al finalizar. El proceso `node` del backend de verificación (que corría en background para estas pruebas) fue detenido (`taskkill`).

**No se hizo verificación visual en navegador real** (Playwright/browser tool) de esta última tanda de cambios — toda la verificación fue vía API directa + inspección de BD. Si se requiere verificación de UI (que la galería se vea bien, que el botón eliminar en la pestaña Borradores funcione desde el navegador, etc.), es un paso pendiente.

## 7. Cosas encontradas pero NO corregidas (fuera de alcance, solo reportadas al usuario)

1. **`POST /monitoreo/fichas/neblina-acida` no existe en el backend (404)**. La pantalla de Neblina Ácida en el frontend intenta guardar contra un endpoint que no está implementado. Esto es un bug preexistente, no introducido por esta sesión, y el usuario no ha pedido que se arregle todavía.
2. **Hang de hidratación en reload duro de `/inicioCV/nueva-ficha`**. Si se navega a esa URL vía navegación client-side (click dentro de la app) funciona bien; si se hace un F5 / reload directo del navegador en esa URL, la página se queda colgada en hidratación. Reportado como posible bug preexistente no relacionado con los cambios de esta sesión, no corregido.

## 8. Siguiente paso sugerido si se continúa esta línea de trabajo

- Si el usuario reporta que algo similar pasa en otro agente (además de dosimetría), repetir el proceso de `grep -n "useState<File"` + revisar `subirFotos` para ese archivo específico antes de aplicar cualquier fix — **no asumir que todos los agentes tienen los mismos campos** (ese fue el error cometido con Vibración en esta sesión).
- Si se decide arreglar Neblina Ácida (ítem 1 de §7), hay que crear el endpoint de guardado en el backend (posiblemente reusando el patrón de `guardarFichaPolvo` ya que comparten estructura genérica de "polvo"), y agregar `@RequiereAuth()` igual que se hizo con dosimetría/vibración-cv/polvo si aplica.
- Antes de dar por buena cualquier afirmación de este documento, verificar contra el código actual — este documento es un snapshot de 2026-07-22, el código puede haber cambiado desde entonces.
