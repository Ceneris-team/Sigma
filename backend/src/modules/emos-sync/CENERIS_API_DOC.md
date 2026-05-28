# CENERIS-DB — Documentación de Integración (HT-03)

## Tipo de conexión

**PostgreSQL directo** — No es una API REST. Se conecta directamente a la base de datos PostgreSQL de Django en Render usando `pg.Pool` (pool de máximo 3 conexiones, SSL habilitado).

```
Host: dpg-d4djp80gjchc73e10mog-a.virginia-postgres.render.com
Base de datos: ceneris_db_w52d
Acceso: solo lectura
SSL: { rejectUnauthorized: false }
```

---

## Tablas utilizadas

### `recursoshumanos_trabajador` (149 registros)

| Campo             | Tipo    | Uso en SIGMA              |
|-------------------|---------|---------------------------|
| id                | int     | `trabajador_externo_id`   |
| dni               | varchar | clave de cruce con SIGMA  |
| nombres           | text    | staging / personal        |
| apellido_paterno  | text    | staging / personal        |
| apellido_materno  | text    | staging                   |
| cargo             | text    | staging                   |
| activo            | bool    | filtro: `activo = true`   |
| sede_id           | int     | descartado                |
| empresa_id        | int     | descartado                |
| area_id           | int     | descartado                |
| fecha_ingreso     | date    | descartado                |
| fecha_cese        | date    | descartado                |
| sexo              | char    | descartado                |
| email             | text    | descartado                |
| telefono          | text    | descartado                |
| aptitud_actual    | text    | descartado (ver calidad_emo) |

### `calidad_emo` (175 registros)

| Campo                       | Tipo    | Uso en SIGMA              |
|-----------------------------|---------|---------------------------|
| id                          | int     | `ref_externa_id` en emos  |
| trabajador_id               | int     | JOIN con trabajador       |
| aptitud                     | text    | `emos.aptitud`            |
| fecha_vencimiento           | date    | `emos.fecha_vencimiento`  |
| tipo_emo                    | text    | `emos.tipo_emo`           |
| estado                      | text    | staging únicamente        |
| restriccion                 | text    | `emos.restricciones`      |
| archivo_pdf                 | text    | `emos.archivo_pdf_url`    |
| confirmado_por_habilitador  | bool    | **DESCARTADO — privacidad** |
| proyecto_id                 | int     | **DESCARTADO**            |
| empresa_id                  | int     | **DESCARTADO**            |

---

## Campos descartados por privacidad

Los siguientes campos **nunca** salen de `emos_staging` y **nunca** llegan a la tabla `emos`:

- `confirmado_por_habilitador` — dato de gestión interna de Ceneris
- `proyecto_id`, `empresa_id` — contexto organizacional de Ceneris
- `fecha_ingreso`, `fecha_cese`, `sexo`, `email`, `telefono` — datos personales

El campo `datos_clinicos_json` en `emos_staging` existe como contenedor de cuarentena pero **nunca** se mapea a `emos`.

---

## Lógica de cruce

```
ceneris-db.recursoshumanos_trabajador.dni
        ↕  (coincidencia exacta)
sigma_db.personal.dni
```

Si el DNI del trabajador en ceneris-db no existe en `sigma.personal`, el registro se descarta en staging con `motivo_descarte = 'Personal no encontrado en SIGMA'`.

---

## Campos mapeados al schema SIGMA

| ceneris-db                     | sigma_db (emos)        |
|--------------------------------|------------------------|
| calidad_emo.id                 | ref_externa_id         |
| calidad_emo.aptitud            | aptitud                |
| calidad_emo.fecha_vencimiento  | fecha_vencimiento      |
| calidad_emo.tipo_emo           | tipo_emo               |
| calidad_emo.restriccion        | restricciones          |
| calidad_emo.archivo_pdf        | archivo_pdf_url        |
| — (no existe en ceneris-db)    | fecha_emision = NULL   |

`fuente_origen` se establece siempre como `'sistema_externo'` para registros provenientes de esta integración.

---

## Comportamiento offline

Si `getEstadoConexion()` retorna `false` (ceneris-db no responde en 5 segundos):

1. El ciclo de sync se aborta inmediatamente.
2. Se registra en `emos_sync_log` con `estado = 'offline'` y `observaciones = 'OFFLINE: ceneris-db no disponible'`.
3. Los registros existentes en `emos` **no se modifican** — se mantiene la última data conocida.
4. El endpoint `getEstadoSync()` expone `online: false` para que el dashboard lo refleje.

---

## Frecuencia de sincronización

Cron: `0 */6 * * *` — cada 6 horas (00:00, 06:00, 12:00, 18:00 UTC).
