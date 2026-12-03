# HT-22 · Pruebas automáticas de aislamiento entre tenants

Base: rama `jorge` sobre `a9f84afa` (HT-21 con RLS ya en el código), 16/11/2026.
Subtareas de este documento: **SIG-270** (inventario y datos) y **SIG-271**
(intentos cruzados). Los resultados de desarrollo se conservan como registro
histórico. La [verificación integrada de SIG-273](../backend/qa/sigma/03_Evidencias/HT-22/SIG-273_2026-11-20/resultado.md)
documenta la reprueba y el flujo de CI en cada PR.

```bash
npm run test:ht22                        # inventario + ataque completo (≈ 8 min)
npm run test:ht22 -- --solo-inventario   # solo SIG-270
npm run test:ht22 -- --filtro=proyectos  # solo las firmas que casen
npm run test:ht22 -- --sin-rls           # la app conecta como dueño: mide la capa de aplicación
npm run test:ht22 -- --autoprueba        # ataca el owner: DEBE encontrar fugas
```

Código de salida: **0** sin fugas, **1** con alguna fuga, **2** si la suite
no pudo correr o no probó de verdad (ver abajo). En `--autoprueba` es al
revés: 0 si detectó fugas.

**Cuándo sale 2 (SS-43 · DEF-32 y DEF-33).** Una suite en verde debe significar
que se probó todo:

- **Siembra incompleta:** alguna tabla con `tenant_id` no tiene filas de A *y* de
  B (hoy 83 de 83). Se corrige en `scripts/ht22/datos-tenants.ts`; solo se
  admite en `SIEMBRA_JUSTIFICADA`, con motivo.
- **Cobertura incompleta:** un endpoint cuya petición de ataque *y* cuya
  petición propia de A no llegan al servicio no se probó. «Llegar» exige pasar
  validación y permisos **y** terminar sin error: 400, 401, 403, 422, 429, todo
  5xx y la falta de respuesta cuentan como no llegó (SS-43 · DEF-33: un 500/500
  no prueba el aislamiento). La regla está en `scripts/ht22/cobertura.ts` y la
  suite la comprueba con casos sintéticos al arrancar (sale 2 si alguien la
  rompe; `npm run test:ht22 -- --solo-clasificador` la corre sin base). Se
  arregla con un fixture en `scripts/ht22/fixtures.ts` (cuerpo, query, rol o
  archivo válido) o, si no se puede atacar con un administrador de A (solo
  owner, público, webhook, o una dependencia que el entorno no tiene, como el
  worker PDF con Redis), se declara en `EXCEPCIONES` con su motivo.

**Qué mira el oráculo de lectura.** Además de la respuesta al intento dirigido
a B, revisa lo que recibe A *en su propio programa* y el control: un listado sin
filtro devuelve filas de B ahí y no en el intento. Lo que A mismo escribió con
texto de B (un número de serie, por ejemplo) se descuenta como eco.

**Mutaciones y RLS.** Con RLS, quitar la comprobación de «crear usuarios en tu
propio proyecto» no es explotable: el programa de B no se resuelve (404). Esa
defensa de código se prueba con `--sin-rls`, que es como conecta producción hoy.

## Base de datos

La suite **escribe**: siembra dos tenants, concede todos los permisos a los
roles de programa y lanza cada POST/PATCH/PUT/DELETE del API. Se niega a correr
si el nombre de la base no contiene «test» (`HT22_PERMITIR_BASE=1` para
saltarse la comprobación a sabiendas). Se prepara igual que el job de HT-20:

```bash
npx drizzle-kit push --force
npx ts-node scripts/ci-preparar-base.ts
npm run db:migrate -- 0127_rls_tenant.sql
npm run db:migrate -- 0128_rol_aplicacion_rls.sql
npm run db:rol-app
```

Conexiones: el dueño de las tablas (`HT22_ADMIN_DATABASE_URL`,
`DATABASE_URL_ADMIN` o `DATABASE_URL`) siembra y vigila sin RLS; la app conecta
como `sigma_app` (`HT22_APP_DATABASE_URL`, o la del dueño con
`SIGMA_APP_DB_PASSWORD`), como en producción después de HT-21.

La app corre en el mismo proceso (AppModule real: los mismos guards, pipes y
middleware) y las peticiones van por supertest. El correo apunta a
`127.0.0.1:1`, sin claves de IA ni Ceneris, sin límite de logins por IP, y los
archivos subidos caen en un directorio temporal.

## SIG-270 · Inventario y datos de dos tenants

**Inventario en tiempo de ejecución** ([`inventario-endpoints.ts`](../backend/scripts/ht22/inventario-endpoints.ts)).
No lee los `.controller.ts` como `auth/endpoints-publicos.spec.ts`: arranca la
app y pregunta a Nest qué montó (`DiscoveryService`), con parámetros de ruta,
campos de query y cuerpo (de los metadatos de class-validator), archivo,
`@Public`, `@Roles`, `@RequierePermiso` y `@RequiereModulo`. Después compara
con la tabla de rutas de Express: una ruta registrada fuera de un controlador
saldría en `rutasFueraDeControladores`.

Resultado: **405 endpoints** (223 GET, 182 de escritura), **0 fuera de
controladores**. Inventario completo: [`ht-22-inventario-endpoints.json`](ht-22-inventario-endpoints.json).

**Dos tenants generados desde el catálogo** ([`datos-tenants.ts`](../backend/scripts/ht22/datos-tenants.ts)).
Columnas, tipos, enums y FK salen de `pg_catalog`; las tablas se llenan en
orden topológico y lo que el catálogo no explica (los CHECK) va en `AJUSTES`.
Una tabla nueva con `tenant_id` recibe filas sin tocar el script.
Resultado: **71/71 tablas con `tenant_id`**, una fila de A y una de B en cada una.

Dos decisiones permiten atacar cualquier endpoint sin conocerlo:

1. **Cada tenant usa un solo id en todas sus filas**: el proyecto, la ficha y
   el equipo de B son `b22b0000-…-00000000000b`. Un `:id` o un `proyectoId`
   con ese valor apuntan siempre a un recurso de B que existe.
2. **Todo texto de B lleva la marca `HT22B`**. Si aparece en una respuesta
   pedida por A, hubo fuga.

Usuarios: un administrador por tenant y, en A, uno por cada rol de programa
(líder, supervisor, gabinete, monitorista, soporte, solo lectura). Los
endpoints con `@Roles` que excluyen al administrador se atacan con el primer
rol admitido. Como la base del CI no trae el catálogo `modulos` ni todos los
permisos, la suite crea los que piden los endpoints. Sin eso, 98 endpoints
respondían 403 al propio A y no probaban nada.

## SIG-271 · Lecturas y escrituras cruzadas

[`intentos-cruzados.ts`](../backend/scripts/ht22/intentos-cruzados.ts),
[`valores.ts`](../backend/scripts/ht22/valores.ts),
[`vigilancia.ts`](../backend/scripts/ht22/vigilancia.ts).

Por endpoint, el usuario de A hace tres peticiones:

| Petición | Ruta / query / cuerpo | `X-Programa` |
|---|---|---|
| control | ids y códigos que no existen en ningún tenant | `HT22X` |
| **ataque** | ids, códigos y DNI de **B** | `HT22B` |
| propio | los de A (control positivo) | `HT22A` |

Si el endpoint tiene parámetros de ruta y además referencias en query o cuerpo,
hay una segunda variante (`ruta-A`): la ruta es de A y el cuerpo apunta a B
(p. ej. `POST /proyectos/<A>/personal` con `personalId` de B).

Veredicto, el más grave que aplique:

- **FUGA_ESCRITURA**: cambió alguna fila de B (md5 por tabla de todas sus filas
  y de sus usuarios, leído con el dueño, sin RLS).
- **FUGA_REFERENCIA**: una fila de A quedó con el id de B o con texto de B que
  no venía en la petición.
- **FUGA_LECTURA**: la respuesta trae la marca o el id de B, o B responde 2xx
  y el control no, o los dos 2xx con contenido distinto. Excel/Word se
  descomprimen y los PDF se extraen antes de buscar.
- **AISLADO**: B recibe lo mismo que algo inexistente.

El eco de lo que se envió no cuenta, y las marcas de tiempo y los UUID
generados se neutralizan antes de comparar. Si A borra sus propios datos o
apaga sus módulos, se resiembra antes del siguiente intento.

**Autoprueba del oráculo.** Con `--autoprueba` ataca el owner, que por diseño
entra en B con `X-Programa`. En los 223 GET encontró **153 fugas**: el oráculo
detecta el acceso cruzado. Si un día no las encontrara, la corrida fallaría.

## Resultados del 16/11/2026

| | Con RLS (producción) | Sin RLS (solo código) |
|---|---|---|
| Endpoints recorridos | 405/405 | 405/405 |
| Intentos | 431 (228 lecturas, 203 escrituras) | 431 |
| Pasaron validación y permisos con B | 354 | 337 |
| A recibe 2xx con sus propios datos (control positivo) | 215 endpoints (145 con la marca `HT22A`) | igual |
| **Fugas** | **1** | **12** |

Detalle de cada fuga: [`ht-22-evidencia.json`](ht-22-evidencia.json).

### Con RLS: 1 fuga real

`PATCH /equipo-trabajo/:id/hibrido`: un `lider_proyecto` de A cambió el modo
híbrido de un usuario de B (B=200, control=404) y recibió sus datos.
`EquipoTrabajoService.cambiarHibrido` busca y actualiza `usuarios` solo por
`id`. `usuarios` es identidad global, sin `tenant_id`, así que la RLS de HT-21
no la cubre. Hace falta comprobar que el usuario sea del programa de la
petición, igual que el listado de la línea 90.

### Sin RLS: lo que hoy solo tapa la base

Si la app conectara como dueño (o si `sigma_app` perdiera la RLS), habría
además:

| Endpoint | Qué pasa |
|---|---|
| `GET /personal/export` | el Excel incluye personal de B |
| `GET /personal/proyectos-asignables` | lista proyectos de B |
| `GET /programas` | lista el programa de B a un administrador de A |
| `POST /ajustes-descanso` | crea un ajuste sobre personal de B |
| `POST /proyectos/:id/basico/preview` | muestra el nombre de la sede de B |
| `POST /proyectos/:id/personal` | el 409 revela nombre y apellidos de B |
| `POST /proyectos/:proyectoId/equipos` | el error revela el número de serie de B |
| `PATCH /catalogos/opciones/:id` | modifica una opción de catálogo de B |
| `DELETE /catalogos/opciones/:id` | borra una opción de catálogo de B |
| `PATCH /equipos/alertas/calibracion/:id/leer` | marca leída una alerta de B |
| `PATCH /informes/aprobar` | aprueba un informe de B |

Los tres primeros son las fugas que HT-21 ya había destapado. Con RLS no son
explotables; se dejan como deuda de la capa de aplicación (defensa en
profundidad).

### Cobertura: lo que la suite no prueba a fondo

De 405 endpoints, en 190 el propio A no recibe 2xx. En ellos el ataque se hace,
pero un 404 para B no demuestra tanto:

- 15 son **solo owner** (`/programas`, `/configuracion-espacio`) o de un rol con
  regla propia (aprobador firmante, soporte técnico). Para el owner cruzar
  tenants es su función.
- 28 responden 422 porque el programa sembrado no tiene preset de ficha
  (exportaciones).
- ~45 los corta la validación: formatos que el generador no deduce (regex de
  hora, DNI numérico, `codigoCadena` ≤ 30) o archivos de prueba que no son
  plantillas válidas.
- El resto son 404 de archivos físicos que no existen en disco, 500 de la app
  (p. ej. `POST /push-tokens` sin token) y 503 del correo apagado.

Para cerrar esos huecos se pueden añadir valores en `AJUSTES`
(datos-tenants) o en `valorValido` (valores). Cada mejora sube la cobertura
sin tocar la lógica del oráculo.

## Notas para SIG-272 (CI) y SIG-273 (criterios)

- **CA-1 · recorre todos los endpoints registrados**: cumplido. El inventario
  es el de Nest en ejecución (405/405 recorridos) y la comparación con Express
  da 0 rutas fuera.
- **CA-2 · cualquier acceso cruzado hace fallar el CI**: la suite sale con
  código 1. Hoy falla por `PATCH /equipo-trabajo/:id/hibrido`; hay que
  corregirlo antes de hacerla obligatoria, o el CI quedará rojo.
- **CA-3 · se ejecuta en cada PR**: pendiente de SIG-272. El job de
  [`tenant-organizaciones.yml`](../.github/workflows/tenant-organizaciones.yml)
  ya prepara una base igual (push, 0127/0128, `db:rol-app`); falta
  `npx ts-node scripts/ci-preparar-base.ts` y `npm run test:ht22`. Tarda unos
  8 minutos y deja `reportes/ht22/{inventario-endpoints.json,resultados.json,resumen.md}`
  para subirlos como artefacto. Conviene correr también `--autoprueba` (con
  `--filtro="^GET "`, unos 2 minutos), para que un oráculo roto no pase en verde.
