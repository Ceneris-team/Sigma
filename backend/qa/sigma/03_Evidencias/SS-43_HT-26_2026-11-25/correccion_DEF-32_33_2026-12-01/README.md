# SS-43 · Corrección de SS-282 (DEF-32) y SS-283 (DEF-33) · 01/12/2026

Base: develop `d5a41f8e`. PostgreSQL 18 desechable, app como `sigma_app` (RLS), mismos pasos del workflow (`db:migrate`, `db:rol-app`, `test:ht22`).

## DEF-32 · 4 de 83 tablas sin datos y salida 0
| | develop | con la corrección |
|---|---|---|
| Tablas sembradas | 79/83, salida 0 (`logs/01`) | **83/83**, salida 0 (`logs/04`) |
| Una tabla imposible de sembrar | salida 0 | **salida 2** «SIEMBRA INCOMPLETA» (`logs/03`) |

Causa: `roles_tenant` violaba su CHECK de nombre; `lmp_configuraciones` no tenía norma global a la que apuntar; las otras dos dependían de ellas. Además una tabla solo cuenta si tiene filas de A **y** de B. El rol propio se asigna a la «persona» del tenant y no al atacante (si no, el administrador pierde permisos y todo da 403).

## DEF-33 · fugas reales sin detectar en usuarios
Causas y arreglos: (1) el oráculo solo miraba la respuesta al ataque, ahora también la de A en su propio programa y la del control; (2) 65 endpoints no llegaban al servicio (400/403 también para A): el generador respeta ahora @Matches/@MaxLength/@Min/@Max y los @ValidateIf obligatorios, hay `fixtures.ts` por endpoint (cuerpos, rol, Excel, CSV, PDF válido, imágenes) y la siembra usa DNI numérico y una alarma de gases real; (3) la suite **sale 2** si un endpoint no llega al servicio ni con los recursos de A y no está en `EXCEPCIONES` con su motivo (`logs/02`).

| | develop | con la corrección |
|---|---|---|
| Endpoints que llegan al servicio | 390/459 | **432/459** |
| Sin cobertura | 65 sin justificar | **0 sin justificar**; 19 en `EXCEPCIONES` (solo owner, públicos, webhooks) |
| M1b · listado de usuarios sin filtro | salida 0 | **salida 1** (`logs/11`) |
| M3 · edición como owner | salida 0 | **salida 1** «cambió B en: usuarios» (`logs/12`) |
| M2 · alta sin la comprobación de programa | salida 0 | con RLS **salida 0, correcto**: no es explotable (el programa de B no se resuelve, 404) (`logs/13`); con `--sin-rls`, como conecta producción hoy: **salida 1** «cambió B en: usuarios» (`logs/14`, 13 fugas vs 12 del control `logs/15`) |
| Sin mutaciones | salida 0 | salida 0 (`logs/10`) |
| `--autoprueba` | | salida 0, detecta al owner (`logs/05`) |
| `--sin-rls` | | salida 1: las fugas de OBS-181 (`logs/06`) |

**Para el retest de CP-277:** M2 se repite con `npm run test:ht22 -- --sin-rls`. Con RLS esa mutación no filtra datos, así que salida 0 es lo correcto.

Hallazgos del camino: `pdf-parse` lee mal PDFs menores de 4 KB (pool de buffers de Node), por eso el PDF de prueba pesa más; los usuarios creados por la suite quedan entre corridas, por eso los correos llevan un código de corrida.
`eslint` sin errores en los 7 archivos tocados. Solo cambian scripts de prueba y `docs/ht-22-aislamiento-tenants.md`; no hay cambios en `src/`.
