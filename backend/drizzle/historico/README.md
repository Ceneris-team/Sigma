# Migraciones fuera de la cadena (HT-29)

Ninguno de estos archivos lo ejecuta `npm run db:migrate`. Se sacaron de
`backend/drizzle/` porque compartían prefijo con otra migración y no estaban en
la lista ordenada (`src/db/migraciones.ts`). Se conservan como referencia.

| Archivo | Por qué quedó fuera |
| --- | --- |
| `0002_sprint2_hu04_hu15.sql` | Script manual del Sprint 2. Sus tablas ya las crea `0003_eminent_the_hunter.sql` (diff de drizzle-kit); sus funciones no están en las bases con datos. Además fallaba en una base vacía: usa un valor de enum en la misma transacción en que lo crea. |
| `0004_tipo_ubicacion_equipo.sql` | Conversión del enum `ubicacion_equipo`, ya cubierta por `0007_historial_estado_equipos.sql`. Solo la usa `npm run db:migrate:ubicacion`. |
| `0006_overconfident_reaper.sql`, `0007_shocking_chat.sql` | Diffs del journal de drizzle-kit; su contenido lo reparten `0006_puntos_totales_monitoreo`, `0006b_hu10_ref_externa_rrhh`, `0010`, `0011`, `0012` y `0021`. |
| `0015_agentes_ruido_iluminacion.sql`, `0027_catalogo_17_agentes.sql`, `0028_catalogo_agentes_higiene.sql` | Semillas del catálogo de agentes, reemplazadas por `npm run db:seed:agentes`. |
| `0111_renombrar_analisis_de_gases.sql` (+ `.down.sql`) | Copia idéntica de `0118_renombrar_analisis_de_gases.sql`. |
