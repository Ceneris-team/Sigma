# Equipos en fichas: calibración informativa

Cambio solicitado el 15/12/2026: permitir registrar fichas de campo con equipos
independientemente de su estado de calibración, conservando el estado real.

## Comportamiento

| Calibración | Selección y registro de ficha | Información mostrada |
| --- | --- | --- |
| Vigente | Permitidos | Estado vigente |
| Por vencer | Permitidos | Estado y aviso de próximo vencimiento |
| Vencida | Permitidos | Estado y aviso de calibración vencida |
| Sin certificado | Permitidos | Estado y aviso de certificado no registrado |

El selector compartido ya no descarta equipos por calibración. Los demás
formularios con búsqueda de serie ya devolvían el estado sin bloquearlo.
Dosimetría tampoco rechaza generar una ficha por calibración vencida o ausente.
El catálogo del proyecto devuelve todos sus equipos, sin el anterior límite de 100.
Se permite asignar al proyecto equipos vencidos o sin certificado para que puedan
aparecer en los selectores de las fichas.

No se cambian certificados, fechas ni estados del inventario. La selección no acredita
una calibración vigente. Se conservan el aislamiento del espacio y las categorías
de equipos. La ampliación posterior para SM permite seleccionar su inventario activo
sin exigir asignación previa ni un estado de operatividad concreto, conservando los
estados visibles. Los demás espacios mantienen sus reglas de asignación y operatividad.
Los equipos desactivados y los de otros espacios no se incluyen. Ver
`fichas-inventario-san-martin.md` para la regla final y su verificación.

## Validación reproducible

Desde `backend`:

```powershell
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/modules/equipos/equipos-calibracion-campo.spec.ts src/modules/equipos/equipos.service.spec.ts src/modules/equipos/equipos.service.hu04.spec.ts --reporters=default
npm.cmd run typecheck
npm.cmd run build
```

Desde `frontend`:

```powershell
npm.cmd test
node node_modules/eslint/bin/eslint.js "app/(espacios)/espacios/[codigo]/(app)/campo/components/EquipoSelector.tsx" modules/equipos/calibracion-campo.test.mjs
```

Las pruebas cubren los cuatro estados de calibración, selección y estado visible,
asignación sin modificar calibración, generación en Dosimetría, un catálogo de
112 equipos y conservación de los rechazos por tipo, operatividad y asignación.
Utilizan datos sintéticos y una base simulada; no se ha modificado producción.

Resultado local: 36/36 pruebas de backend y 28/28 de frontend aprobadas; sin
omisiones. Compilación y tipos de backend aprobados. ESLint de los nuevos tests
y del selector modificado aprobado sin errores ni advertencias.

El código fuente del frontend pasó una comprobación de tipos separada que excluye
`.next` y `.next-*`, por los validadores antiguos de otras ramas presentes localmente.
La compilación de frontend y la ejecución completa de CI deben confirmarse en el
entorno de despliegue/CI. Esto no constituye aprobación de QA ni evidencia de uso real.

## Publicación aislada en Ubuntu

Después de guardar y subir el commit, sustituir `SHA_DEL_FIX` por su hash completo
o abreviado. Aplicar sobre la rama desplegada actual, con árbol versionado limpio.
No ejecutar `git pull origin main` si existen otros cambios pendientes que no se desean publicar.

```bash
cd /var/www/sigma
git status --short
git fetch origin main
git show --stat SHA_DEL_FIX
git cherry-pick SHA_DEL_FIX &&
cd backend &&
npm run build &&
cd ../frontend &&
npm run build &&
pm2 restart sigma-backend sigma-frontend
```

No hay migraciones, importaciones ni nuevas dependencias para este cambio.
Si el cherry-pick presenta conflictos, detener el despliegue y resolverlos antes
de compilar; no omitir las compilaciones ni reiniciar tras un error.

## Comprobación después de publicar

1. Entrar en San Martín y seleccionar un proyecto con equipos operativos asignados.
2. Verificar que aparecen los equipos vencidos y sin certificado del tipo requerido.
3. Seleccionarlos y comprobar que su estado y aviso siguen visibles.
4. Guardar y generar una ficha de Dosimetría con equipo y calibrador en esos estados.
5. Repetir la selección desde otras fichas que usan el selector compartido.
6. Comprobar que el inventario conserva los estados y certificados originales.
7. Adjuntar SHA, resultados de CI y capturas reales del retest al ticket correspondiente.
