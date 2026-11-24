# HT-42 — Esquemas versionados de agentes de higiene

Fecha: 2026-11-24. Padre: SIG-67. Subtareas: SIG-334 a SIG-337.

## Entregable

El directorio `backend/src/modules/agentes/esquemas/` contiene documentos JSON
Schema Draft-07 autocontenidos y un motor que valida las definiciones, calcula
derivados y comprueba los datos. El catálogo admite dosimetría, vibración y
polvo, revisión `1.0.0`. No depende de servicios externos ni de una base de datos.

| Archivo | Función |
|---|---|
| `contrato-v1.schema.json` | Metacontrato: JSON Schema estándar y extensión `x-sigma` |
| `dosimetria-1.0.0.schema.json` | Ruido personal: calibración, respuesta, ponderación, dosis y mediciones |
| `vibracion-1.0.0.schema.json` | Cuerpo completo / mano-brazo, equipo, asiento, amortiguación y herramienta |
| `polvo-1.0.0.schema.json` | Personal / ambiental, cassette, bomba, calibración de caudal y volumen |
| `motor-esquema.ts` | Validación del contrato y datos, visibilidad y cálculos |
| `catalogo.ts` | Resolución exacta de agente y revisión; entrega copias aisladas |
| `motor-esquema.spec.ts` | Evidencia automatizada positiva y negativa |

## Semántica del contrato

Las `properties` son los campos; `title` y `description` admiten las etiquetas y
ayudas estándar. `required`, `enum`, `minimum`, `maximum`, patrones y `if/then`
definen validaciones. `additionalProperties: false` detecta claves desconocidas.
No hay conversión automática de texto a número, borrado de propiedades ni valores
por defecto. La evaluación es de ficha completa; no sustituye la validación
parcial de borradores del editor existente.

`x-sigma` declara:

- `contrato: 1`, `agente` y `revision` semántica `MAJOR.MINOR.PATCH`.
- `secciones`: orden, títulos y campos; `cuando: {campo, valor}` muestra una
  sección solo ante coincidencia exacta. Una condición no activa con selector ausente.
- `fotos`: campo de evidencias, JPG/PNG, hasta 15 MiB por foto y 10 fotos en las
  tres configuraciones. Cada evidencia contiene identificador, MIME, bytes y
  descripción. Los límites declarados coinciden con el JSON Schema del campo.
- `condicionesAmbientales`: temperatura en °C, humedad relativa en % y presión
  en hPa. Son opcionales en estas definiciones; si se informan, se comprueban sus
  rangos de captura. No son umbrales de exposición.
- `calculos`: destino, operación, entradas numéricas o nombres de campo y
  condición opcional. Se comprueban referencias, orden, unicidad y tipo numérico.

Una sección oculta no borra datos: conserva valores compatibles al cambiar de
modo. Las obligaciones condicionales se expresan por separado en `allOf` con
`if/then`, incluidos los `required` del selector para evitar activaciones falsas.
El consumidor no debe tratar la visibilidad como autorización ni validación.

## Reglas comprobadas por agente

| Agente | Condición | Resultado |
|---|---|---|
| Dosimetría | `operaEquipo = si` | Exige `numeroEquipo` y muestra su sección |
| Dosimetría | `operaEquipo = no` | Permite omitir número de equipo |
| Vibración | `tipoVibracion = Cuerpo Completo` y opera equipo | Exige amortiguación y estado de asiento |
| Vibración | `tipoVibracion = Mano - Brazo` | Exige herramienta y muestra la sección correspondiente |
| Polvo | `tipoMuestreo = Personal` | Exige nombre, registro y régimen |
| Polvo | `tipoMuestreo = Ambiental` | Exige `No Aplica` en nombre, registro y régimen |

Los nombres de campos parten de las fichas actuales: catálogo de completitud
`ficha-campos-agente.schema.ts`, formularios de dosimetría y `campo/vibracion/page.tsx`
(tipo de vibración, asiento y amortiguación). Las variantes anteriores tienen
estructuras y tipos distintos; estos documentos definen un contrato canónico
para el motor y no se anuncian como sustitutos completos de todos sus campos.
En polvo, por ejemplo, la pantalla anterior conserva tablas en
`resultadosEvaluacion.muestreo`; este contrato describe una muestra y su cálculo.
Su futura adopción requiere mapear filas, unidades y calibraciones explícitamente.

Para polvo se calcula `flujoPromedio = (flujoPre + flujoPost) / 2` (L/min),
`volumenLitros = flujoPromedio × tiempoMuestreo` (min), y
`volumenM3 = volumenLitros / 1000`. Caso de referencia: 2 y 2.2 L/min durante
480 min producen 2.1 L/min, 1008 L y 1.008 m³. No se calcula concentración sin
masa analítica, ni se añade una fórmula normativa de dosis o vibración.

## Uso y versionado

```ts
import { motorAgente } from './catalogo';
const motor = motorAgente('polvo', '1.0.0');
const resultado = motor.evaluar(datosCanonicos);
// resultado: { valido, datos (con derivados), errores: [{ruta, regla, mensaje}] }
const secciones = motor.seccionesVisibles(datosCanonicos);
```

Para agregar un agente, crear su JSON con identidad propia y registrarlo en
`catalogo.ts`. Pasar `validarEsquema` y pruebas positivas/negativas antes de
publicarlo. Para probar un documento externo al catálogo usar `compilarAgente`.
No se descargan `$ref` remotos. El contrato acepta referencias locales.

No editar revisiones publicadas. Cambiar reglas o unidades exige otra revisión;
un cambio incompatible del lenguaje exige otro metacontrato. Conservar siempre
la revisión y el documento en el snapshot de la ficha, siguiendo HU-26, cuando
se conecte el motor al flujo de publicación. Una revisión desconocida falla.

## Comprobación y trazabilidad

Ejecutar desde `backend`:

```powershell
npm run test:ht42
npm run typecheck
```

| Subtarea / criterio | Evidencia |
|---|---|
| T01 / campos, secciones, fotos, ambiente y cálculos | Metacontrato v1 y tres documentos Draft-07 compilables |
| T02 / CA2 | Pruebas de opera equipo, ambas variantes de vibración y polvo ambiental |
| T03 / CA1 | Tres agentes con datos sintéticos representativos, casos válidos e inválidos |
| T03 / CA3 | ADR-008 registrado en `docs/adr` |
| T04 / revisión integrada | Suite del motor, comprobación de tipos y regresión del editor existente |

Las pruebas incluyen rango y tipo de dato, selector ausente, campos desconocidos,
fotos, revisión inexistente, copias aisladas, recálculo sin confiar en derivados
del cliente, dependencias cíclicas, operación no admitida y resultados no finitos.
No acreditan despliegue, migración del editor ni aceptación funcional en campo.

## Resultados locales — 2026-11-24

Base de trabajo: HEAD `c01fcb88`, con modificaciones locales anteriores de HT-44
conservadas. Los archivos de HT-42 aún no forman parte de ese commit.

- Suite HT-42 y regresión de `formulario-esquema` / `datos-ficha-esquema`:
  **72 pruebas correctas en 3 suites**, incluidas 24 del nuevo contrato.
- `npm run typecheck`: correcto.
- `npm run build`: correcto. Se verificó que los cuatro JSON se incluyen en
  `dist/src/modules/agentes/esquemas/` y que las tres identidades se cargan
  utilizando el catálogo compilado.
- ESLint sobre `src/modules/agentes/esquemas/*.ts`: sin errores ni advertencias.
- Lockfile comprobado con `npm install --offline --package-lock-only --ignore-scripts`.

La evidencia corresponde a ejecución local de datos sintéticos; no a una
validación en producción ni a una revisión firmada por el responsable de Higiene.
