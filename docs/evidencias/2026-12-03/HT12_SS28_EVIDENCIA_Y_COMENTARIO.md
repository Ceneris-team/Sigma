# HT-12 / SS-28 — Evidencia de prevención e inventario de archivos sensibles

**Fecha de verificación:** 03/12/2026, Lima. **Desarrollo:** Josmer Jauregui. **Rama:** develop.

**Base del checkout:** `08dc59cc0df5c7274a07aed85c3e2b7e468b1e04`. Los cambios de documentación/evidencia de esta entrega están pendientes de publicación. No se ha reescrito ni publicado el historial compartido.

## Comentario para pegar en Jira

> Adjunto la evidencia de HT-12 / SS-28. El árbol de HEAD pasa el control de uploads privados. El inventario revisó 1.378 commits y 92 referencias locales; siguen detectándose siete rutas históricas y cinco blobs, por lo que el estado es PURGA_PENDIENTE. Aprobaron 13 pruebas del control; el hook real quedó omitido en la repetición por una restricción del sandbox Windows y debe comprobarse en CI Linux. Falta coordinar la purga, validar la custodia y registrar al responsable de datos, además de PR/CI y revisión de QA. La HT debe mantenerse En corrección; no se declara eliminada la información del historial.

## Criterios y resultados

| Criterio | Evidencia | Resultado observado | Estado |
|---|---|---|---|
| Identificar firmas y documentos sensibles y preparar traslado | Auditor, inventario y procedimiento de resguardo | Siete rutas históricas, cinco blobs y candidatos externos identificados sin publicar sus contenidos | Inventario disponible; clasificación/custodia pendientes |
| Eliminar del árbol y del historial mediante purga controlada | `--arbol` e inventario de referencias locales | Árbol de HEAD limpio; blobs históricos todavía presentes | **Parcial: purga pendiente** |
| Ignore y bloqueo pre-commit | Reglas y `ht12.test.mjs` | 13 pruebas aprobadas; una omitida por restricción del entorno | Hook real pendiente de CI Linux |
| Verificar commits y registrar incidente con responsable | Auditoría local y registro del incidente | 1.378 commits revisados; incidente documentado | Falta responsable confirmado, purga y verificación posterior |

## Salida sanitizada del control del árbol

Comando ejecutado desde la raíz:

```powershell
node scripts/seguridad/ht12.mjs --arbol
```

Resultado observado, salida 0:

```text
HT-12: PASA: sin contenido privado en el alcance revisado.
```

Este resultado se refiere al árbol de HEAD y no certifica eliminación de objetos históricos.

## Salida sanitizada del inventario

Comando ejecutado:

```powershell
node scripts/seguridad/ht12.mjs --inventario
```

Resultado observado:

```json
{
  "ticket": "SS-28",
  "commitsRevisados": 1378,
  "referencias": 92,
  "rutas": 7,
  "blobs": 5,
  "candidatosFueraUploads": 684,
  "commitsConArchivos": 21,
  "estado": "PURGA_PENDIENTE",
  "alcance": "Todos los commits alcanzables desde las referencias LOCALES disponibles; no certifica forks, cachés o referencias remotas no descargadas."
}
```

El inventario devuelve 0 cuando consigue revisar el historial: **no equivale a una purga aprobada**. Las 684 rutas externas son candidatos por clasificar, no filtraciones confirmadas. Se omiten nombres, rutas personales, blobs concretos y contenidos del inventario privado.

## Pruebas de prevención

`scripts/seguridad/ht12.test.mjs`: 13 aprobadas, 0 fallidas y 1 omitida en la repetición local. Cubren archivos forzados con `git add -f`, marcador vacío, variantes de rutas, renombrados, clones superficiales, resguardo y detección de blobs históricos bajo otros nombres.

La primera ejecución del hook real falló porque el sandbox Windows impidió arrancar `sh.exe` (`NtCreateDirectoryObject`, acceso denegado). La repetición utilizó `HT12_OMITIR_HOOK_INTEGRACION=1`; se registra como **omitida**, no aprobada. El workflow `proteccion-uploads.yml` conserva la ejecución completa en Linux, sin esa omisión.

## Retest y cierre pendientes

- [ ] Confirmar al responsable de datos y al administrador que ejecutará la purga.
- [ ] Clasificar el alcance y verificar custodia, integridad, permisos y restauración del resguardo autorizado.
- [ ] Coordinar la ventana, el espejo completo y la purga de objetos sensibles, incluidas copias con otros nombres.
- [ ] Verificar todos los commits/referencias del resultado contra el inventario anterior y tratar copias externas, cachés y forks que correspondan.
- [ ] Adjuntar evidencia sanitizada de antes/después, incidente validado y veredicto de QA.
- [ ] Vincular PR revisado y CI del SHA final, con el hook real aprobado en Linux.

**Estado de cierre:** En corrección; no se ha acreditado la purga completa.

Referencias: [registro de incidente](../../seguridad/incidente-ss28.md), [procedimiento de purga](../../runbooks/purga-git-ht12.md). Los inventarios privados deben mantenerse fuera de Git y de adjuntos públicos.
