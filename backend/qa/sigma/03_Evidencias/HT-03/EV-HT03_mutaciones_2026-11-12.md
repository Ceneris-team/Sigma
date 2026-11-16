# HT-03 · Ronda 2 · Mutaciones y revisión estática (CA1, CA2, CA3)

Fecha: 12/11/2026. Rama `jorge`, commit `50becfd4`. Ejecutó: QA (SIG-830).
Suites: `qa-ht03-acceso-espacio.spec.ts` + `ht03-pagina-acceso.spec.ts` +
`modulo-activo.guard.spec.ts` (151 pruebas, base y frontend locales).
Cada mutación se aplicó con `sed`, se corrió la suite y se restauró con
`git checkout`; al final `git status` solo muestra esta carpeta.

| ID | Mutación | Fallidas | Aprobadas | Pruebas que la detectan | CA |
|---|---|---|---|---|---|
| M1 | Se comenta `@RequiereModuloEnEspacio('analisis_datos')` del controlador | 88 | 63 | 28 «ninguna ruta sin el módulo», 28 CV, 28 SM, 4 de acceso por API | 1 y 4 |
| M2 | `programaId()` vuelve a caer a `'CV'` si no hay espacio | 2 | 149 | «no contiene el código 'CV'», «sin espacio responde 404 en vez de caer a CV» | 2 |
| M3 | `proxy.ts` sirve siempre la página (`return NextResponse.next()`) | 2 | 149 | «/espacios/CV/… y /espacios/SM/… se reescriben a la página 404» | 3 |
| M4 | Se desactiva el 503 cuando falla la comprobación (vuelve el fallo abierto de OBS-12) | 3 | 148 | «no abre gases si falla la comprobación: red / 500 / respuesta inválida» | 3 (OBS-12) |

Resultado: las cuatro mutaciones se detectan. M1 confirma que la suite
recorre las **28 rutas** actuales del controlador (eran 19 el 23/10; las
nuevas vienen de HU-12, HU-22 y HU-23).

JSON de Jest por mutación: `EV-HT03_mutacion-M1-decorador_2026-11-12.json`,
`…-M2-cv-fijo…`, `…-M3-proxy-abre…`, `…-M4-falla-abierto…`.

## Revisión estática de CA2

```
grep -nE "'CV'|\"CV\"|codigoProgramaEfectivo" backend/src/modules/monitoreo/analisis-datos*.ts (sin specs)
```

Sin coincidencias. `programaId()` toma el espacio de la petición
(`programaActual()`) y sin espacio rechaza con 404.
