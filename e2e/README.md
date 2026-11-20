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

## Staging (HT-52-T03)

`E2E_BASE_URL=https://…` apunta al frontend de staging; en ese caso no se siembra la base.
Los datos y usuarios de staging los prepara T03.
