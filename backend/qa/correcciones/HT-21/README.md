# HT-21 · Corrección de DEF-HT21-01

Fecha: 20/11/2026, entorno local, PostgreSQL 18.4. Rama: `qa/correcciones`.
Base de código: `81f75029`; HT-21 original: `f3f85583`.
La rama de correcciones era antecesora de `jorge` y se adelantó hasta esa base,
sin crear commits ni publicar cambios. Se conservaron los cambios locales ajenos.

## Corrección entregada

- `0135_retencion_vista_rls.sql`: la vista `retencion_recursos_vivos` usa
  `security_invoker=true`. Conserva definición, dueño, permisos y datos.
- `0136_completar_politicas_rls.sql`: activa RLS y completa las políticas tenant
  y plataforma ausentes en tablas con `tenant_id`. La copia local tenía tres
  tablas sin RLS: `agente_definicion_versiones`, `invitaciones_organizacion` y
  `plantillas_entregables`. Las políticas existentes se conservan.
- Ambas migraciones están registradas en la cadena y excluidas de la adopción
  automática como migraciones antiguas del bootstrap.
- El verificador inspecciona vistas de `public` que dependen directa o
  indirectamente de tablas tenant, aunque no expongan `tenant_id`.
- `test:ht21` incluye las vistas en las comprobaciones sin contexto y plataforma,
  y la vista de retención en el control positivo por tenant de ambos pools.
- `qa-ht21-vistas.ts` prueba el defecto real, un tenant sin recursos, acceso de
  plataforma, el regreso a contexto vacío y la detección de vistas indirectas.
  Reproduce deliberadamente la configuración insegura dentro de una transacción
  que siempre revierte. Requiere conexión de migraciones y recursos en la vista.
- CI reconstruye las tablas de retención, vista y triggers mediante las
  migraciones reales antes de aplicar RLS y ejecutar los controles.
- ADR-006 actualizado: decisión de la vista, tablas globales de HT-14 (OBS-63),
  commit original (OBS-64), evidencia nueva y límites. El test sigue aceptando
  42501 o 23503 como rechazo de INSERT (OBS-65).

## Resultados y evidencia

| Comprobación | Resultado | Archivo |
|---|---|---|
| Verificador ampliado antes de corregir | Detecta la vista y tres tablas sin RLS | `01-antes.txt` |
| HT-21 sobre copia local | 16 comprobaciones aprobadas, 73 tablas y una vista; 0 filas sin contexto de 30 415 filas de tablas | `02-despues.txt` |
| Vista con datos locales | Sin contexto 0; tenants con 2 y 645 recursos propios, 0 ajenos; tenant sin recursos 0; plataforma 647 | `03-vistas.txt` |
| Control negativo y vistas indirectas | Detecta la fuga original de 647 filas y la vista encadenada sin `tenant_id`; rollback de controles | `03-vistas.txt` |
| Integridad de la copia local | Falla por datos huérfanos que también existen en la base original | `04-verificador.txt`, `08-integridad-base-original.txt` |
| Regresión Jest seleccionada | 60 aprobadas, 1 fallida, 6 suites; detalle debajo | `05-jest.txt` |
| Retención con configuración original de la vista | 10 aprobadas, la misma prueba fallida | `06-retencion-configuracion-original.txt` |
| Simulación local del flujo de CI desde base vacía | HT-20, migraciones, 16 comprobaciones HT-21, vista real y verificador aprobados; 67 tablas tenant, 58 filas y un recurso en la vista | `07-ci-base-vacia.txt` |
| TypeScript, ESLint de los tres scripts y Prettier | Aprobados | `09-estaticos.txt` |

El número de tablas difiere porque `test:ht20` reconstruye el esquema legado y
el workflow repone las seis tablas de retención. La prueba local cubre las 73
tablas existentes en la copia completa; no se presenta la simulación como
prueba de todas las migraciones del producto ni como ejecución remota en GitHub.

## Observaciones y límites

- **COR-HT21-OBS-01 (datos locales):** el verificador detecta 234 filas huérfanas
  de `gas_lectura_fuentes` y 696 de `regimenes_laborales`; también detecta 234
  referencias fuera de organización para cada relación de fuentes con lecturas
  e importaciones. Se confirmó por consultas de solo lectura sobre la base local
  original. No se borraron ni corrigieron esos datos. La restauración de su copia
  no pudo recrear seis claves foráneas por estas inconsistencias; por eso esta
  copia sirve para probar RLS, pero no demuestra integridad referencial completa.
- **COR-HT21-OBS-02 (retención):**
  `retencion.integration.spec.ts`, caso «no permite que la regla de fichas elimine
  fotos con otra retención; procesa primero las dependencias», espera 2 eliminados
  y recibe 1. Se reproduce en la misma copia con la configuración original de la
  vista y con la corregida. No se modificó el módulo ni se corrigió este resultado.
  Esa comparación aísla el cambio de la vista; no equivale a ejecutar todo el
  commit base en otro checkout. No se da la regresión por aprobada completa.
- No se repitieron API, k6, despliegue, ni toda la suite Jest. Tampoco se cambió
  OBS-HT21-01 (owner, JWT y `X-Programa`). Las excepciones globales de HT-14 se
  documentan y no se altera su autorización.
- Se usaron dos bases desechables locales; se eliminaron al terminar. La base
  original y producción no recibieron migraciones ni escrituras de prueba.
- Este registro es una verificación de desarrollo. No sustituye el retest de
  SIG-845 ni cambia estados en Jira.

## Aplicación y retest

Desde `backend`, en el entorno de QA y con `DATABASE_URL_ADMIN` configurada
mediante su mecanismo habitual de secretos (dueño de las tablas, PostgreSQL >= 15):

```bash
npm run db:migrate -- 0135_retencion_vista_rls.sql
npm run db:migrate -- 0136_completar_politicas_rls.sql
npm run test:ht21
npx ts-node scripts/qa-ht21-vistas.ts
npm run db:verificar:organizaciones
```

`test:ht21` requiere el login `sigma_app` habilitado y `SIGMA_APP_DB_PASSWORD` o
`HT21_APP_DATABASE_URL`. La prueba de vistas requiere datos; se niega a aprobar
una vista vacía. El verificador completo incluye HT-20: si encuentra datos
huérfanos, se registra el fallo y se resuelve o acuerda su tratamiento por separado.

Para cerrar DEF-HT21-01, QA debe confirmar sin contexto 0, tenant sin recursos 0,
cada tenant solo sus propios recursos y plataforma el total, y adjuntar sus
resultados de la versión integrada. SIG-258 a SIG-261 quedan con corrección
entregada; SIG-845 y el paso de HT-21 a Listo requieren ese retest y la resolución
de cualquier observación bloqueante de su entorno. La versión de entrega se identifica
por el commit de esta corrección en el historial de `qa/correcciones`.
