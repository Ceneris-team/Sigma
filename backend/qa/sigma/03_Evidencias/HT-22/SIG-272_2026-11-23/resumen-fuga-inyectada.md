# HT-22 · Intentos cruzados entre tenants

- **generado**: 2026-11-23T19:01:53.311Z
- **modo**: rls
- **base**: sigma_ht22_ci_test
- **endpointsInventariados**: 432
- **endpointsProbados**: 1
- **rutasFueraDeControladores**: []
- **rutasSinPrueba**: []
- **intentos**: 1
- **intentosLectura**: 0
- **intentosEscritura**: 1
- **endpointsQueLlegaronAlServicio**: 1
- **estadosConB**: {"200":1}
- **fugas**: 1
- **endpointsDondeAVeSusDatos**: 1
- **endpointsDondeAResponde2xx**: 1

## Fugas (1)

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `PATCH /equipo-trabajo/:id/hibrido` | B | 200 | 404 | FUGA_ESCRITURA | cambió B en: usuarios |

## Todos los intentos

| Endpoint | Variante | B | Control | Veredicto | Motivo |
|---|---|---|---|---|---|
| `PATCH /equipo-trabajo/:id/hibrido` | B | 200 | 404 | FUGA_ESCRITURA | cambió B en: usuarios |
