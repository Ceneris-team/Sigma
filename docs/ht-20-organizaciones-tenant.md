# HT-20 · Organización y pertenencia obligatoria

La reprueba de SIG-245 incluye las seis tablas de originales y retención
incorporadas por 0126. El verificador incluye las tablas añadidas después de
0117, comprueba las claves de pertenencia y marca tablas con `programa_id` o
`tenant_id` fuera del inventario. La migración 0137 conserva el archivo original
y su tenant cuando se elimina la importación vinculada.

Base de implementación: `develop`, commit `0cd641b0`, contrastado con
`origin/develop` mediante fetch el 28/10/2026. La auditoría antigua de main
no se tomó como descripción del código actual. Las migraciones 0087 y 0089
ya repartían los catálogos de SM y CV; faltaban la raíz y las restricciones.

## Modelo y alcance

`organizaciones` contiene `id`, `nombre`, `plan`, `estado`, `configuracion` y
fechas. El plan inicial es `estandar` (identificador técnico, sin implicar
condiciones comerciales). La configuración es un objeto JSON y el estado
conserva los valores del espacio: activo, inactivo, en_construccion y completado.

Cada programa existente, incluidos Minsur y los demos, se convierte en una
organización **con el mismo UUID**. `programas` continúa como extensión del
espacio para mantener URLs, JWT, módulos y presets. Su `tenant_id` debe ser
igual a su `id`; las altas crean automáticamente la organización, y los cambios
de nombre/estado del espacio actualizan esa raíz preservando plan y configuración.
La respuesta del API de programas incluye `tenantId`.
Las organizaciones nuevas reciben copias propias de los doce regímenes estándar
de 0029. Al retirar un demo, su raíz queda inactiva y conserva las referencias
históricas que aún le pertenecen.

Las **61 tablas de negocio** están enumeradas en
[`tenant-manifest.ts`](../backend/src/db/tenant-manifest.ts). Incluye proyectos,
alcances, catálogos, personal, SAP, cronogramas, equipos, fichas, cadenas,
informes, gases, notificaciones y configuración/membresías de cada espacio.
Las dos tablas `proyecto_alcance_*`, que antes solo estaban en SQL, también
quedan declaradas en Drizzle.

Son globales las identidades (`usuarios`), sesiones y dispositivos de acceso,
RBAC, auditoría de acciones de plataforma y las definiciones técnicas de módulos,
dependencias y presets. Las membresías `usuario_programa_rol` sí tienen tenant.
No se asigna arbitrariamente una identidad owner a SM.

Cada tabla del inventario tiene `tenant_id NOT NULL`, índice por tenant y FK a
organizaciones. Hay 88 relaciones de pertenencia protegidas mediante claves
compuestas `(referencia, tenant_id)`. El tenant de una fila es inmutable: para
mover información entre clientes hace falta un procedimiento explícito fuera
del flujo de edición habitual.

Los triggers derivan el tenant de padres verificados para mantener las altas
existentes y las tareas que escriben SQL. Una raíz sin padres debe enviar su
tenant o el alias de programa. Drizzle permite omitir tenant en descendientes;
su default de inserción es NULL provisional, resuelto **antes** de comprobar
NOT NULL. No existe un tenant por defecto ni se almacena contexto en conexiones
de los pools. Las claves compuestas conservan la protección aunque se omita
la validación de un servicio o se escriba SQL directamente.

## Backfill y conflictos

La migración [`0117`](../backend/drizzle/0117_organizaciones_tenant.sql) usa una
única transacción y bloquea las tablas durante la conversión. Es repetible.

- Conserva las pertenencias existentes y las reglas de 0087: agentes según su
  catálogo histórico, opciones de CV, tipos de equipos históricos de SM,
  clientes/sedes por sus proyectos y SM para los que carecen de referencias.
- Personal histórico sin origen usa primero sus referencias inequívocas a
  proyectos. Si varias organizaciones lo usan, se detiene la migración. Sin
  referencias usa el programa marcado `personal_sin_programa` por 0102; luego
  su origen pasa a ser obligatorio. Si no hay dueño y existen filas por asignar,
  la migración falla.
- El padrón SAP legado pertenece a CV y los equipos fuente de TARMA a SM.
  Cotizaciones históricas sin ningún vínculo pertenecen a SM.
- Los regímenes laborales compartidos se copian por organización y cada día de
  cronograma se reencamina a su copia. DNI y código SAP pasan a ser únicos
  dentro del tenant, permitiendo la misma identificación en clientes distintos.
- Los demás descendientes heredan el dueño de su proyecto, ficha, equipo u otro
  padre. No cambian sus identificadores ni se borran registros.

Una referencia entre clientes, un padre inexistente o una pertenencia sin resolver
aborta toda la conversión. El mensaje identifica tabla/columna; corregir con
evidencia de negocio y volver a ejecutar. La migración no elige un cliente para
un registro compartido conflictivo. Los catálogos que eran parciales por NULL
dejan de permitir ese caso.

`TENANCY_ESTRICTA=false` ya no habilita el comportamiento compartido. Sin
contexto las lecturas fallan cerrado y las altas de raíces de negocio se rechazan.
Los importadores de personal y SAP, la exportación de SAP, el catálogo de
regímenes y el equipo lógico «No aplica» usan el tenant de la petición.

## Aplicación y comprobación

Aplicar primero la cadena vigente de `develop` hasta 0116. Desplegar 0117 con
el backend detenido o en una ventana de mantenimiento: toma bloqueos exclusivos.
El runner incluye esta migración y no la marca como aplicada al hacer bootstrap
de una base histórica. Para aplicar solamente esta migración, con la conexión
del entorno ya configurada:

```powershell
Set-Location backend
npm run db:migrate -- 0117_organizaciones_tenant.sql
npm run db:verificar:organizaciones
```

El verificador abre una transacción de solo lectura: comprueba columnas,
índices, organizaciones válidas y todas las referencias de pertenencia.
Para revertir una conversión ya confirmada se necesita restaurar el respaldo
previo junto con el backend anterior; no hay un down que vuelva a compartir
filas ni que fusione las copias de regímenes.

## Evidencia reproducible

Sobre una **base desechable vacía**, crear el esquema actual con
`npx drizzle-kit push --force` y definir `HT20_TEST_DATABASE_URL` apuntando a
esa base. `npm run test:ht20` exige el nombre de una base de pruebas y verifica
que ninguna tabla de negocio contenga datos antes de reconstruir las columnas
legadas. No usa DATABASE_URL ni carga .env como conexión de respaldo.

Comprueba rollback sin cambios parciales ante un cliente compartido SM/CV,
backfill, regímenes, repetición, clientes/demos nuevos, altas reales con Drizzle,
ausencia de dueño, organización inexistente, referencias cruzadas, cambio de
tenant, claves compuestas con el trigger deshabilitado, unicidad de DNI y
validación/conservación de metadatos. El workflow
[`tenant-organizaciones.yml`](../.github/workflows/tenant-organizaciones.yml)
lo ejecuta con PostgreSQL 18, verificación independiente y pruebas de contexto,
permisos, importación y análisis.

Comprobación local: esquema desde cero, 14 grupos de integración, 144 pruebas
de regresión y verificación de 61 tablas/88 relaciones en PostgreSQL 18 temporal.
Esa comprobación no ejecutó la
migración en una base compartida o de producción (ver «Estado actual en
producción» al final). La dependencia de catálogo HT-29 no
tiene evidencia de cierre en el repositorio inspeccionado; este cambio no
declara su cierre ni incorpora RLS.

## Ensayo con la base local existente

La conexión local `sigma_db` estaba en 0072. Se creó el respaldo privado
`backend/local-backups/antes-ht20-2026-10-28.dump`, excluido de Git, y se
restauró en un PostgreSQL temporal independiente. La base original no se cambió.

En la copia se ensayaron las actualizaciones hasta 0116. Había tablas antiguas
ausentes pese a su tracking: regímenes, oportunidades y headcounts. Se
restituyeron solamente en la copia usando las migraciones 0029 de regímenes,
0031, 0032, 0033 de headcounts y 0034 de importaciones. La 0014 de alcances,
omitida del runner anterior, ahora está incluida y es repetible.

El ensayo detectó una persona sin origen cuyo único proyecto era de CV;
el backfill por referencia inequívoca resuelve ese caso. También detectó un
conflicto de negocio: el dosímetro **21609**, registrado en SM, se usaba en
**dos fichas de CV**. En ese ensayo la migración abortaba y revertía ante ese
cruce, y no se cambió la pertenencia de esas fichas por suposición.

## Estado actual en producción (consulta de solo lectura del 26/11/2026)

El conflicto ya no detiene la migración. Una consulta de solo lectura a
`sigma_db` en producción (QA de SS-41, SS-266) muestra:

- La migración `0117_organizaciones_tenant.sql` **está aplicada**. Hay 3
  organizaciones: Cerro Verde, MINSUR y San Martín.
- 63 de 63 tablas con `tenant_id` obligatorio e indexado, ninguna con
  `programa_id` que admita vacío y 91 relaciones que exigen la misma organización.
- **0 fichas** pertenecen a un proyecto de otra organización.
- El dosímetro **21609** es un equipo de **San Martín**. Cerro Verde tiene 1
  proyecto, 2 fichas y 0 equipos.

**Decisión sobre las 2 fichas de CV: no consta.** El repositorio y esa consulta
no registran qué se hizo con ellas ni quién lo decidió (OBS-170 del QA de SS-41).
El resultado verificable es el de arriba, pero no se debe suponer que Cerro Verde
tiene su propio registro del instrumento. **Pendiente:** el PO registra aquí qué
se decidió con esas 2 fichas y quién lo decidió.
