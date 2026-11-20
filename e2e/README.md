# Suite E2E de los flujos críticos (HT-52)

Playwright sobre los seis flujos de
[docs/arquitectura/SIGMA_DiagramasSecuencia_v1.0.md](../docs/arquitectura/SIGMA_DiagramasSecuencia_v1.0.md)
(#61), en San Martín (SM) y Cerro Verde (CV). MINSUR sigue esos mismos flujos.

| Archivo | Flujo |
|---|---|
| `flujos/f1-login.spec.ts` | F1 login, refresh rotativo, logout |
| `flujos/f2-ficha-online.spec.ts` | F2 ficha / cadena en línea |
| `flujos/f3-ficha-offline.spec.ts` | F3 sin conexión, subida automática e idempotencia |
| `flujos/f456-sm-revision-firma-pdf.spec.ts` | F4–F6 en SM |
| `flujos/f456-cv-revision-firma-pdf.spec.ts` | F4–F6 en CV |

Cada escenario se titula `[SM] F4.1–F4.5 · …`: espacio y pasos del diagrama que cubre.
`npm run matriz` lee esos títulos y el JSON de la corrida y genera [MATRIZ.md](MATRIZ.md).

## Correr en local

1. Backend **sin** `--watch` en :3001 (`npm run start` en `backend/`, o la configuración
   `backend-e2e` de `.claude/launch.json`) y frontend en :3002 (`frontend-qa`).
2. `e2e/.env.local` con `E2E_CLAVE=<clave de 12+ caracteres>` (ignorado por git).
3. Una vez: `npm install` en `e2e/`. Usa Playwright 1.56.1 (1.49 se cuelga en Node 24) y el
   Edge instalado (`E2E_CANAL=chrome` para Chrome).

```powershell
cd e2e; npm test
```

```powershell
cd e2e; npm run matriz
```

`npm test` resiembra la base local antes de empezar (`semilla.cjs`: proyecto «E2E HT-52 SM/CV»,
monitorista, supervisor, aprobador firmante de CV y un luxómetro calibrado). Solo corre si
`DATABASE_URL` apunta a localhost. `E2E_SIN_SEMILLA=1` la salta; `npm run limpiar` borra
todo lo sembrado y las fichas creadas por la suite.

Reporte HTML en `reporte/html`, JSON en `reporte/resultados.json` (ambos ignorados por git).

## Convenciones

- Cada actor (monitorista, supervisor, aprobador) usa su propio contexto de navegador: si se
  cambia de usuario por API en el mismo contexto, quedan en `localStorage` los permisos del
  anterior y la pantalla se comporta como si fuera el otro rol.
- La precondición de un flujo se arma por API (`lib/sigma.ts`); el flujo bajo prueba se
  recorre por la pantalla y cada paso espera la respuesta de su endpoint (`paso()`).
- Un defecto abierto se deja como `test.fail(…)` con su ID (OBS-HT52-01): la corrida sigue
  verde y la matriz lo muestra como «Defecto abierto»; cuando se corrija, la prueba pasa,
  Playwright la marca como inesperada y hay que quitar el `test.fail`.

## CI contra staging efímero (HT-52-T03)

No hay un staging aparte: producción hace de staging y es la única instancia
(`docs/runbooks/secretos-aws.md`). Como la suite escribe (crea fichas, aprueba, firma,
resiembra), el workflow [`.github/workflows/e2e.yml`](../.github/workflows/e2e.yml) levanta en
cada corrida un **staging efímero** con la composición de HT-30:

1. Construye las imágenes de backend y frontend (misma caché que «Contenedores HT-30»).
2. `docker compose up --wait`: app en :3000, API, PostgreSQL, Redis y la semilla ficticia
   (SM, CV y MINSUR con sus motores PDF/Excel).
3. Genera una clave efímera enmascarada y corre `semilla.cjs` **dentro** de Compose
   (`docker compose run backend node /e2e/semilla.cjs`), contra el host fijo `postgres` de la
   demo. La semilla se niega a cualquier otro destino.
4. `npx playwright test` con Chromium (`E2E_CANAL=chromium`, `E2E_SIN_SEMILLA=1`).
5. `node matriz.mjs`: la matriz va al resumen del job y falla si hay pasos sin escenario.
6. Publica como artefacto `e2e-ht52-<run>` el reporte HTML, el JSON, la matriz y las trazas
   de los fallos (30 días). Con un fallo, vuelca los registros de la composición.
7. `docker compose down -v`: no queda nada.

Corre en cada pull request, en push a `main`, `develop` y `jorge`, y a mano
(`workflow_dispatch`).

Para reproducirlo en local sin chocar con los servidores de desarrollo:

```powershell
$env:SIGMA_WEB_PORT='3010'; $env:SIGMA_API_PORT='3011'; docker compose -p sigma-e2e up -d --wait
```

```powershell
docker compose -p sigma-e2e run --rm --no-deps -v "${PWD}/e2e:/e2e:ro" -e E2E_CLAVE -e E2E_BACKEND_DIR=/app backend node /e2e/semilla.cjs
```

```powershell
cd e2e; $env:E2E_BASE_URL='http://localhost:3010'; $env:E2E_SIN_SEMILLA='1'; npx playwright test
```
