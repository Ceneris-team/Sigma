# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-30T15:06:30.553Z
- **modo**: rls
- **base**: sigma_ss43_test
- **endpointsInventariados**: 459
- **endpointsProbados**: 1
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 1
- **intentosLectura**: 0
- **intentosEscritura**: 1
- **endpointsQueLlegaronAlServicio**: 1
- **estadosConB**: {"204":1}
- **fugas**: 1
- **endpointsDondeAVeSusDatos**: 0
- **endpointsDondeAResponde2xx**: 1

## Fugas (1)

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `DELETE /usuarios/:id` | B | 204 | 404 | FUGA_ESCRITURA | cambió B en: notificaciones_espacio, retencion_bloqueos, usuario_programa_rol, usuarios |

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `DELETE /usuarios/:id` | B | 204 | 404 | FUGA_ESCRITURA | cambió B en: notificaciones_espacio, retencion_bloqueos, usuario_programa_rol, usuarios |
