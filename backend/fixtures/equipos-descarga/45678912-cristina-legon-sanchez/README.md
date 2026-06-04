# Archivos de descarga del equipo (pruebas locales)

No se publican en la web. Use estos `.xlsx` para simular la carga en **Carga de data** como en producción.

| Archivo | Uso |
|---------|-----|
| `ESN05-01_medicion-ok.xlsx` | TWA 81.5 — dentro del límite 85 |
| `ESN05-01_medicion-alerta-limite.xlsx` | TWA 89.3 — supera límite (alerta gabinete) |

**Ficha en SIGMA:** Cristina Julia Legon Sanchez (45678912) · serie **ESN05-01** · Zona de carga- nivel 5.

Regenerar:

```bash
cd backend
npx ts-node scripts/generar-xlsx-cristina-fixtures.ts
```
