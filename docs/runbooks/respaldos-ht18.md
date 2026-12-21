# HT-18 · Respaldos con PITR y prueba de restauración

Tarea: SS-34 (HT-18). Subtareas: SS-109 (T01), SS-110 (T02), SS-111 (T03), QA SS-262.
Fecha: 2026-12-01. Estado: **archivado continuo y respaldo base ACTIVOS en producción desde el 01/12/2026 (22:02 UTC), con autorización de DevSecOps; la restauración de prueba desde el bucket se hizo el 02/12/2026 (SS-111) y el simulacro de RPO/RTO el 03/12/2026: RPO 2 min 10 s y RTO 20 s; falta la alerta de archivado.**

## Metas (SAD · Q-03 y Q-04 · RNF-04)

| Meta | Valor | Cómo se mide |
|---|---|---|
| RPO | **≤ 900 s (15 min)** | `incidente − último commit recuperado` |
| RTO | **≤ 14 400 s (4 h)** | `servicio restablecido − incidente`, con reloj completo |

El procedimiento de recuperación del servicio completo es el [runbook HT-27](recuperacion-ht27.md).
Este documento cubre lo que HT-27 pide a HT-18: el respaldo continuo y su prueba.

## Diseño propuesto (HT-18-T01 y T02) — no aplicado

Un `pg_dump` diario **no** cumple un RPO de 15 min. Se usa respaldo físico base + archivado continuo de WAL:

| Parámetro | Valor propuesto | Por qué |
|---|---|---|
| `wal_level` | `replica` | Necesario para archivar |
| `archive_mode` | `on` (**requiere reiniciar PostgreSQL**) | Activa el archivado |
| `archive_timeout` | `300` (s) | Cierra el segmento cada 5 min aunque haya poco tráfico: acota la pérdida a ~5 min (RPO ≤ 900 s con margen) |
| `archive_command` | sube el segmento a S3 y falla si no se pudo subir | Un WAL no archivado no cuenta como respaldado |
| Respaldo base | `pg_basebackup --checkpoint=fast`, semanal (o diario) | Sin `--checkpoint=fast` espera hasta ~4,5 min por un checkpoint repartido |
| Cifrado | SSE-KMS del bucket (clave propia) | El respaldo está cifrado en reposo; probar el descifrado desde la región de destino |
| Otra región | Replicación entre regiones del bucket | Pérdida regional: medir el retraso de la copia remota, no solo el éxito local |
| Retención | 14 días de PITR + 1 base mensual por 6 meses | A confirmar con el PO |
| Vigilancia | Alerta a los 5 min sin WAL nuevo; escalar a los 10 | Margen operativo de HT-27, no una garantía |

Particularidades del servidor actual (una instancia Lightsail):
- El PITR es **por clúster**: el mismo respaldo cubre `sigma_db`, `eter_db`, `almacen` y CENERIS v2. Restaurar a un punto en el tiempo los retrocede **todos**.
- Los archivos (uploads, PDF) **no** están en el respaldo SQL: hay que versionarlos y respaldarlos aparte, con un punto coherente con la base (ver HT-27).

### Lo que falta para aplicarlo (decide Fabio / DevSecOps)
1. Un bucket en otra región, clave KMS y un usuario o rol IAM con permisos mínimos de escritura en ese bucket.
2. Una ventana de mantenimiento para reiniciar PostgreSQL (activar `archive_mode`).
3. Espacio en disco para el WAL mientras no se pueda subir.
4. Visto bueno para cambiar `postgresql.conf` del servidor de producción.

## Ensayo de recuperación (HT-18-T03) — hecho en un clúster desechable

`bash scripts/respaldos/ensayo-pitr.sh` levanta un PostgreSQL privado con archivado, hace un respaldo base,
escribe datos antes y después de un momento objetivo, simula la caída del servidor y restaura a ese momento.
No toca ninguna base existente. Resultado del 01/12/2026 (PostgreSQL 18.4, 200 000 filas, 22 MB):

| Comprobación | Resultado |
|---|---|
| Recupera lo anterior al momento objetivo (1 000 de 1 000) | ✅ |
| **No** aparece lo posterior (0 de 500): es PITR de verdad | ✅ |
| El servicio restaurado acepta escrituras | ✅ |
| RTO medido | 8,3 s (≤ 14 400 s) |
| RPO medido | 0,7 s en el ensayo; **de peor caso ≈ `archive_timeout`** (60 s en el ensayo, 300 s propuestos) |

**Límites:** es un ensayo local y pequeño. El RTO real depende del tamaño de producción, de la descarga desde la otra
región y del tiempo de aprovisionar un servidor; **hay que repetir la prueba en producción** y cada trimestre.
Un RPO de 0,7 s no es el RPO de producción: el peor caso lo fija `archive_timeout` más el retraso de la copia remota.

## Restauración (resumen)
1. Aprovisionar o elegir el destino aislado; no restaurar sobre producción.
2. Descargar y descifrar el respaldo base y el WAL; copiar el base al directorio de datos.
3. Crear `recovery.signal` y configurar `restore_command` y `recovery_target_time` (UTC).
4. Arrancar, esperar a que salga de recuperación y ejecutar las pruebas funcionales.
5. Registrar UTC de incidente, punto recuperado y servicio restablecido (plantilla de HT-27).

## Infraestructura creada en AWS (01/12/2026)

| Recurso | Valor |
|---|---|
| Bucket | `ceneris-sigma-respaldos-prod`, región **us-east-2 (Ohio)**; el servidor está en us-east-1 (Virginia) |
| Configuración del bucket | Sin acceso público, control de versiones **activado**, cifrado SSE-S3 |
| Usuario IAM | `sigma-respaldos`, sin acceso a la consola |
| Política | `sigma-respaldos-escritura`: **solo escribir** (`PutObject`, `AbortMultipartUpload`) y listar en ese bucket. No lee ni borra: si la clave se filtra, las copias no se pueden destruir |
| Clave de acceso | Guardada en el almacén de secretos de Ceneris. **Nunca en el repositorio** |

Para **restaurar** hace falta una credencial de **lectura** distinta (la de un administrador o una política `GetObject` aparte).

## Pasos en el servidor — requieren autorización y una ventana

Scripts: [`archivar-wal.sh`](../../scripts/respaldos/archivar-wal.sh), [`respaldo-base.sh`](../../scripts/respaldos/respaldo-base.sh), [`probar-s3.sh`](../../scripts/respaldos/probar-s3.sh).

**Antes:** autorización de DevSecOps, un respaldo normal (`pg_dumpall`) guardado aparte, y comprobar el disco (`df -h`; la instancia tiene 80 GB y el WAL se acumula si S3 falla).

1. Instalar AWS CLI v2 si no está (`aws --version`).
2. Guardar la clave en `/var/lib/postgresql/.aws/credentials` (perfil `default`), propietario `postgres`, permisos `600`.
3. Copiar los scripts a `/opt/sigma-respaldos/` (propietario `postgres`, `chmod 750`) y crear `respaldos.env` (permisos `600`) con `SIGMA_RESPALDOS_BUCKET=ceneris-sigma-respaldos-prod` y `AWS_SHARED_CREDENTIALS_FILE=/var/lib/postgresql/.aws/credentials`.
4. **Probar sin reiniciar nada:** `sudo -u postgres /opt/sigma-respaldos/probar-s3.sh`. Debe decir `OK: se escribió s3://…`.
5. En `postgresql.conf`: `archive_mode = on`, `archive_timeout = 300`, `archive_command = '/opt/sigma-respaldos/archivar-wal.sh %p %f'` (`wal_level` ya es `replica` desde PostgreSQL 10). **Cambiar `archive_mode` exige reiniciar PostgreSQL una vez** (unos segundos): hacerlo en la ventana acordada.
6. Comprobar que archiva: `SELECT last_archived_wal, failed_count, last_failed_wal FROM pg_stat_archiver;` (`failed_count` no debe crecer) y que aparecen objetos en `wal/`.
7. Respaldo base inicial: `sudo -u postgres /opt/sigma-respaldos/respaldo-base.sh`, y programarlo en cron (semanal).
8. Alerta: avisar si `now() - last_archived_time` supera 5 minutos y escalar a los 10 (HT-27).
9. Prueba de restauración con una credencial de lectura, en un directorio y un puerto aparte, y registrar RPO y RTO.

**Reversa:** `archive_mode = off` y reiniciar. Los objetos ya subidos quedan en el bucket.


## Resultado en producción (01/12/2026)

Servidor: Lightsail Ubuntu, **PostgreSQL 14.24**, clúster `postgresql@14-main`, `/etc/postgresql/14/main`. Bases: `sigma_db` 68 MB, `eter_db` 16 MB, `almacen` 12 MB.

| Paso | Resultado |
|---|---|
| Respaldo normal previo (`pg_dumpall`) | 1,3 MB, `gzip -t` correcto, 3 bases y 167 tablas con datos |
| Escritura de prueba a S3 con el usuario de solo escritura | Correcta (`pruebas/…`) |
| Configuración | `conf.d/archivado-sigma.conf`: `archive_mode=on`, `archive_timeout=300`, `archive_command` al script. Validada con `pg_reload_conf()` (`pending_restart = t`) |
| Reinicio de `postgresql@14-main` | ~3 s; Sigma sigue funcionando; las conexiones (13) reconectaron |
| Archivado | `pg_stat_archiver`: `failed_count = 0`; `000000010000000000000043.gz` (16 KB) presente en `s3://ceneris-sigma-respaldos-prod/wal/` (us-east-2) |
| Respaldo base | 18,3 MB en `base/base-20261201T220402Z.tar.gz` (4 s) |
| Programación | `/etc/cron.d/sigma-respaldos`: domingo 08:00 UTC (03:00 Lima) |

**Notas de operación:**
- Los comodines sobre `/opt/sigma-respaldos` deben ir dentro de `sudo bash -c '…'`: la carpeta es de `postgres` y el usuario `ubuntu` no la puede leer.
- La terminal web de Lightsail rompe los bloques de varias líneas al pegar (mete líneas en blanco, y un `#!` que no es la primera línea invalida el script): se instalan los archivos con `echo '<base64>' | base64 -d | sudo -u postgres tee …`.
- AWS CLI instalado: 1.22 (v1). Sirve para `aws s3 cp - s3://…` con `--sse AES256`.

## Restauración de prueba desde S3 (SS-111 · 02/12/2026)

Se restauró en el propio servidor, en una carpeta y un puerto aparte (5433, solo socket, `archive_mode=off`), con `scripts/respaldos/restaurar-prueba-s3.sh` y una credencial de **solo lectura** temporal (política `sigma-respaldos-lectura-temporal`, perfil `[restauracion]`). No toca el clúster de producción ni sube nada al bucket.

| Verificación | Resultado |
|---|---|
| Respaldo base usado | `base-20261201T220402Z.tar.gz`, descargado y extraído en 2,5 s |
| Recuperación | Reprodujo los WAL del bucket, salió de recuperación y quedó disponible |
| Bases restauradas | `almacen`, `eter_db`, `postgres`, `sigma_db` |
| `sigma_db` | 83 tablas (iguales a producción) y 22 usuarios (iguales a producción) |
| Escritura | La copia restaurada escribe con normalidad |
| **RTO medido** | **14,1 s** (descargar + restaurar + disponible), contra el objetivo de 14400 s (4 h) |

Después de la prueba se eliminaron el perfil `[restauracion]` del servidor, el usuario IAM `sigma-restauracion-temporal` y su política. El archivado siguió sin fallas (`failed_count = 0`).

Alcance de la prueba: se restauró hasta el último WAL archivado, sin elegir un instante; el punto en el tiempo se probó en el ensayo local (`ensayo-pitr.sh`). Los avisos `could not change directory to "/home/ubuntu"` y `A lone zero block` son inofensivos. La restauración se repite cada trimestre (HT-18-T03): se crea otra credencial de lectura temporal y se borra al terminar.

## Simulacro de RPO y RTO (SS-111 · CP-205 · 03/12/2026)

Mide las metas desde un incidente simulado. Para no tocar los datos de Sigma, la carga se simula con una tabla de marcas de tiempo en la base `postgres` del servidor (`drill_ht18`, borrada al terminar): una fila cada 10 s durante 8 minutos. En el instante del incidente se dejan de escribir filas y se restaura desde S3 en el clúster aparte (5433), como si el servidor se hubiera perdido. `restaurar-prueba-s3.sh` imprime la hora de inicio, la hora en que la copia queda disponible y, con `SQL_PUNTO`, el último dato recuperado.

```bash
sudo -u postgres psql -d postgres -c "create table if not exists drill_ht18 (id serial primary key, ts timestamptz not null default clock_timestamp())"
sudo -u postgres env PGTZ=UTC bash -c 'cd /tmp; for i in $(seq 1 48); do psql -qAt -d postgres -c "insert into drill_ht18 default values"; sleep 10; done; echo "INCIDENTE (UTC): $(date -u +%FT%TZ)"; SQL_PUNTO="select max(ts) from drill_ht18" /opt/sigma-respaldos/restaurar-prueba-s3.sh'
sudo -u postgres psql -d postgres -c "drop table drill_ht18"
```

| Dato | Valor (UTC) |
|---|---|
| Incidente simulado | 2026-12-03 21:11:50 |
| Último dato escrito antes del incidente | 21:11:40.4 |
| Último punto recuperado desde S3 | 21:09:39.8 |
| Copia disponible (fuera de recuperación) | 21:12:10 |
| **RPO** = incidente − último punto recuperado | **130 s (2 min 10 s)** frente a 900 s |
| **RTO** = copia disponible − incidente | **20 s** frente a 14400 s |

Verificación de la copia: 4 bases, 83 tablas y 22 usuarios en `sigma_db` iguales a producción, y admite escritura.

Cómo leerlo: se perdieron los 2 minutos de escrituras que aún estaban en el WAL sin archivar; con `archive_timeout = 300` el peor caso es de unos 5 minutos, dentro de los 15. El RTO es el de la base: no incluye detectar el incidente ni apuntar la aplicación a la copia (cambiar `DATABASE_URL` y reiniciar), pasos manuales de minutos que caben con holgura en las 4 h. La credencial de lectura temporal se creó para el simulacro y se borró al terminar.

**Pendiente:** alerta de archivado (HT-27). Con la base sin cambios no se genera WAL, así que «5 minutos sin WAL» daría falsas alarmas: conviene alertar por `failed_count > 0` o por un WAL pendiente que no sube.
