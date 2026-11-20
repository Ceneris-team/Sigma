# Cola de trabajos asíncronos (HT-34)

Estado: T01 (BullMQ/Redis con reintentos y cola de fallos). La traslación de PDF/Excel,
importaciones y alertas (T02), el centro de descargas (T03) y la migración de los cron
con su documentación de operación (T04) amplían este documento.

Código: `backend/src/modules/cola-trabajos/`.

## Cómo elige el motor

| `REDIS_URL` | Motor | Durable | Uso |
|---|---|---|---|
| definida (`redis://` o `rediss://`) | BullMQ sobre Redis | Sí | Compose local, producción con Redis |
| ausente | En línea, en memoria del proceso | No: un reinicio pierde lo pendiente | Desarrollo sin Redis, servidor actual con pm2 |

En producción una `REDIS_URL` mal escrita impide arrancar el API (`validarEntorno`); su
ausencia no, pero el log avisa al iniciar: `Cola de trabajos EN LÍNEA (sin REDIS_URL)`.
El valor de la URL nunca se imprime porque puede llevar la contraseña.

## Variables

| Variable | Defecto | Efecto |
|---|---|---|
| `COLA_TRABAJOS_INTENTOS` | 5 | Intentos totales, incluido el primero (1–50) |
| `COLA_TRABAJOS_ESPERA_MS` | 5000 | Base del backoff exponencial: 5 s, 10 s, 20 s, 40 s… |
| `COLA_TRABAJOS_CONCURRENCIA` | 2 | Trabajos simultáneos por proceso |
| `COLA_TRABAJOS_PREFIJO` | `sigma` | Prefijo de las claves en Redis |

## Colas en Redis

- `sigma:trabajos`: cola principal. Completados se borran a las 24 h; fallidos se
  conservan 14 días.
- `sigma:trabajos-fallidos`: cola de fallos (dead-letter). Recibe el trabajo cuando
  agota sus intentos o cuando el procesador lanza `ErrorPermanente` (payload inválido,
  versión desconocida, tipo sin procesador), que no se reintenta. Guarda sobre, error,
  intentos y fecha durante 14 días. Nadie la consume: se revisa y se reintenta con
  `ColaTrabajosService.reintentarFallido(id)`, que reinicia los intentos.

## Contrato de un trabajo (ADR-004)

Cada sobre lleva `tipo`, `version`, `programaId`, `usuarioId`, `claveIdempotencia` y
`datos`. El id del trabajo sale de tipo + clave: encolar dos veces lo mismo no lo
duplica. El procesador corre fuera de la petición y no hereda el programa del
AsyncLocalStorage; debe resolverlo con `programaId`. Los procesadores deben tolerar una
segunda ejecución: no se garantiza «exactamente una vez».

## Redis caído

`encolar`, `estado` y las consultas de fallidos responden `ColaNoDisponibleError` en
3 s como máximo; la petición HTTP no se cuelga. El API arranca aunque Redis no
responda y el worker se reconecta solo. El log de error de conexión sale una vez por
minuto.

## Pruebas

```powershell
npx jest src/modules/cola-trabajos
```

Contra Redis real (se omiten sin la variable; usan un prefijo aleatorio y lo borran):

```powershell
$env:REDIS_URL_PRUEBAS = 'redis://127.0.0.1:6379/15'; npx jest src/modules/cola-trabajos
```
