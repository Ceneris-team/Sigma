# HU-04 · Importar exportaciones de Hanwei

SIG-745 · subtareas SIG-807 a SIG-810. Estado al 24/11/2026.

Fuente del mapeo: un export real (`s4.xls`, 9 MB, 60 240 filas, un equipo, del
16/06/2025 al 28/10/2025). El archivo no se guarda en el repositorio.

## 1. Mapeo del archivo (SIG-807)

Excel 97-2003 (BIFF, `.xls`), una hoja, formato largo: una fila por canal y por
minuto, de la más nueva a la más antigua. **Todas las celdas son texto.**

| Columna | Contenido | Cómo se usa |
|---|---|---|
| `Serial Number` | `,` en todas las filas | No se usa: no identifica al equipo |
| `Operator` | `5␁␂210000` en todas las filas | No se usa |
| `Location` | `00000` en todas las filas | No se usa |
| `Channel` | 0 a 5 | Solo para reconocer el formato |
| `Gas` | CO, SO2, LEL, NO, NO2; vacío en el canal 5 | Gas de la lectura |
| `Unit` | `ppm`, `%LEL`; vacío en el canal 5 | Unidad de la lectura |
| `Alarm` | Normal, Low, High, STEL, TWA, OL | Evento de la lectura: `Alarma <estado>`. Normal no es evento |
| `Value` | `0`, `212`, `15,4` (coma decimal) | Valor |
| `Date` | `28/10/2025 14:20:56`, `28/10/2025 9:48:52` | Hora local del detector, día/mes/año |

Particularidades encontradas y qué hace el parser:

| Qué trae el archivo | Filas | Qué se hace |
|---|---|---|
| Canal 5 sin gas ni unidad, siempre en 0 | 10 040 | Se ignora; no cuenta como omitida |
| Un minuto fechado en 2026 y otro en 2027 entre las 8:40 y las 8:42 del 10/07/2025 | 12 (10 con gas) | Se omite por romper el orden del archivo y se avisa. No se corrige la fecha |
| Filas idénticas (gas, hora y valor) | 3 | Es una sola lectura |
| Alarma OL con valor 0 | 2 | Se guarda como viene y se avisa |
| Alarma High, STEL o TWA con valor 0 | varias | Se guarda como viene. El equipo mantiene la alarma tras bajar el gas |

Resultado con el export real: 50 187 lecturas y 10 omitidas.

Además se contempla, aunque el ejemplo no lo trae:

- Un `.xls` admite 65 536 filas por hoja: se leen todas las hojas, repitan o no
  el encabezado.
- Fecha con el mes primero, solo si el archivo lo demuestra (algún segundo
  número mayor que 12 y ningún primero). Si es ambiguo se lee día/mes.
- Días u horas que no existen (31/06, 25:00): se omite la fila, para que no
  tumbe la importación entera.

## 2. Qué se implementó (SIG-808 y SIG-809)

- `analisis-datos-parser-hanwei.ts`, registrado en `PARSERS` (HT-88). No cambia
  la lógica de análisis ni los parsers de Blackline y Crowcon.
- El API acepta `.xls` y guarda el original como `application/vnd.ms-excel`.
- El detector se elige del catálogo o se registra por su serie al importar,
  igual que en Crowcon.
- CA-3: si el formato no se reconoce, el mensaje nombra las columnas esperadas
  y las que faltan.
- Pantalla Importar: Hanwei deja de estar en «Próximamente». La identificación
  del detector ya no pregunta por una marca concreta sino por si el archivo
  trae la serie. El resultado del lote muestra también los avisos del archivo.
- `xlsx` pasa de `devDependencies` a `dependencies` en el backend: la imagen de
  producción instala con `--omit=dev` y sin el cambio la API no arrancaría.

### Rendimiento de la importación

El export real (50 187 lecturas) no terminaba de importarse: más de 5 minutos sin
respuesta. No era del parser, que tarda 3 s; ningún export anterior tenía ese tamaño.

| Causa | Corrección |
|---|---|
| La clave foránea `(id, tenant_id)` de HT-20 usaba el índice que solo tenía `tenant_id` | Migración `0147`: el índice pasa a `(tenant_id, id)` |
| `marcarColaDeBump` buscaba los bumps una vez por lectura cuando la tabla aún no tenía estadísticas | `AS MATERIALIZED`: se calculan una vez. El resultado es el mismo |

Medido en bases recién migradas, con dos importaciones seguidas en organizaciones
distintas: 58 s y 82 s. Lo que queda es el disparador de HT-20, que valida fila por
fila. Si hace falta bajar más, habría que importar en segundo plano (cola de HT-34).

## 3. Supuestos por confirmar

Se avanzó con lo razonable. Si la respuesta es otra, el cambio es local.

| # | Supuesto | A quién preguntar | Si no es así, dónde se cambia |
|---|---|---|---|
| 1 | La serie se escribe o se elige al importar | Gabinete | `serieEnArchivo` y `EQUIPO` en el parser |
| 2 | **CA-2 no aplica a este export**: no trae límites, solo el estado de alarma | PO | El parser devuelve `limites`; el resto ya existe |
| 3 | El canal sin gas se ignora | Gabinete | `parsearXlsHanwei` |
| 4 | OL con valor 0 es la autoprueba del encendido. Los 2 casos son la primera lectura tras un hueco, con todos los canales en alarma a la vez | Ingeniería | Marcarla como prueba o excluirla |
| 5 | Las lecturas con fecha fuera de secuencia se omiten y no se corrigen | Gabinete | `fueraDeSecuencia` |
| 6 | **Posibles pruebas con gas patrón contadas como exposición.** El 01/07 y el 08/08/2025 el SO2 se queda entre 6,7 y 7,5 ppm unos 5 y 11 min y vuelve a 0, y el 08/08 el CO marca 212 ppm un momento. El export no marca las pruebas | Ingeniería | Marcar `esPrueba` si hay cómo reconocerlas |
| 7 | NO, NO2 y LEL no están en la norma SSOst0026 cargada: nacen sin límites | PO | Se configuran por espacio (HU-03) |
| 8 | Solo se lee `.xls`. Si alguien lo guarda como `.xlsx` va al parser de Blackline y se rechaza | Gabinete | `acepta` del parser |

Solo se dispuso de un export, de un equipo.

Fuera de esta HU: «Resultado por gas» pinta en verde «OK» un gas que no tiene límites.
El NO2 llegó a 15,4 ppm con alarma High del equipo y sale «OK».

## 4. Pruebas (SIG-810)

`hu04-hanwei.spec.ts` arma los `.xls` en memoria: válidos, incompletos y de
formato no admitido. `analisis-datos-detectar-export.contrato.spec.ts` comprueba
que la pantalla y el API reconocen lo mismo.

```powershell
cd backend
npx jest hu04-hanwei analisis-datos-parsers detectar-export
```
