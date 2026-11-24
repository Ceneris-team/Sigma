# HU-23 · Reprueba de CP-040 (OBS-16 y OBS-17)

- Historia: SIG-744 · HU-23 Ver vista de flota con solo excepciones
- Subtarea: SIG-804 (consulta y filtro de detectores con excepciones)
- Fecha: 24/11/2026 · Ejecutó: Jorge Luis Sacayco Rojas (QA)
- Rama y commit probados: `qa_jorge` `b3dffa50` (incluye `origin/develop` `e3fc68cf`)
- Commit de la corrección: `98f036fe` (serujos, 20/11/2026, «fix: integrar correcciones de QA y flujos de sincronización y firma»). El mensaje no cita SIG-804.
- Entorno: local, Jest con `DATABASE_URL` (sigma_db)

## Qué se corrigió

Archivo `backend/src/modules/analisis-gases/flota-gases.ts`, función `sqlFlota` (antes estaba en `monitoreo/`; HT-09 lo movió).

| Observación | Antes | Ahora |
|---|---|---|
| OBS-16 | `e.numero_serie = d.equipo` | `LEFT JOIN LATERAL` con `lower(btrim(e.numero_serie)) = lower(btrim(d.equipo))`, `ORDER BY (e.numero_serie = d.equipo) DESC, e.numero_serie COLLATE "C", e.id` y `LIMIT 1` |
| OBS-17 | `ELSE e.estado_calibracion::text` | Con `fecha_proxima_calibracion`: vencida si es menor que `hasta`, por_vencer si es menor o igual que `hasta + 30` y vigente si es mayor. Sin fecha: `e.estado_calibracion::text` |

`backend/docs/hu23-flota.md` documenta las dos reglas (coincidencia sin distinguir mayúsculas ni espacios, una sola fila por detector y la fecha manda sobre el estado guardado).

## Resultado

`npx jest src/modules/analisis-gases/qa-hu23-flota.spec.ts`: **47 de 47 aprobadas**, 0 omitidas (`jest-qa-hu23.json`). Bloque CP-HU23-07: 10 de 10.

| Prueba | Estado |
|---|---|
| OBS-16 · la serie del inventario coincide sin distinguir mayúsculas ni espacios exteriores | Aprobada |
| OBS-16 · con varias coincidencias devuelve una sola fila y prioriza la serie exacta | Aprobada |
| OBS-17 · la fecha renovada prevalece sobre el estado vencido guardado | Aprobada |
| OBS-17 · conserva el estado guardado cuando el inventario no tiene fecha | Aprobada |
| OBS-17 · para el vencimiento 2026-10-31 el estado es por_vencer | Aprobada |
| OBS-17 · para el vencimiento 2026-11-01 el estado es vigente | Aprobada |

Además, `flota-gases.spec.ts` y `qa-hu23-flota.spec.ts` juntas: 60 de 60.

Las pruebas OBS-16/OBS-17 las reescribió el desarrollador en `98f036fe` (antes fijaban el comportamiento viejo). QA las revisó: cubren los pasos de reproducción de las dos observaciones y el borde de los 30 días.

## Mutaciones

Se revirtió cada parte de la corrección en el código y se corrió `-t "CP-HU23-07"`. El archivo quedó restaurado (`git status` limpio).

| Mutación | Cambio | Pruebas que fallan | Archivo |
|---|---|---|---|
| M1 | Serie exacta en el inventario | 1: OBS-16 sin distinguir mayúsculas | `mutacion-M1-serie-exacta.json` |
| M2 | Estado guardado manda sobre la fecha | 5: los dos bordes del último día y las tres OBS-17 con fecha | `mutacion-M2-estado-guardado.json` |
| M3 | Sin `LIMIT 1` | 1: OBS-16 con varias coincidencias | `mutacion-M3-sin-limit.json` |

Las tres mutaciones se detectan.

## Veredicto

CP-040 aprobado en la reprueba. OBS-16 y OBS-17 cerradas. Las ramas `origin/jorge` y `origin/qa/correcciones` todavía tienen la versión anterior de `flota-gases.ts`.
