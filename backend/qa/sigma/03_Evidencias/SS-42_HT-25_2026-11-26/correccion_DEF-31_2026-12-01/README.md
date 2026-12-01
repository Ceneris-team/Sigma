# SS-42 · Corrección de SS-280 (DEF-31 / CP-269) · 01/12/2026

**Defecto:** `docs/adr/SIGMA_ADR006RLSTenant_v1.0.md` no describía lo integrado en develop (DoD: documentación actualizada; CA-4).

**Corrección (solo documentación, base develop `d5a41f8e`):**
- **Despliegue:** los pasos usaban `npm run db:migrate -- <archivo>` solo para 0127, 0128, 0135 y 0136. Con un argumento el runner ejecuta únicamente ese archivo (`scripts/run-migrations.ts`), así que quedaban sin aplicar 0129–0134 y 0137–0146 (16 migraciones, 14 tablas nuevas; y 0121–0126 si la base está en 0120). Ahora: `npm run db:migrate` sin argumento (aplica todo lo pendiente, en orden) y luego `db:rol-app`, con respaldo previo y nota del reverso.
- **Tabla de usos de `comoPlataforma`:** de 7 categorías a las 18 llamadas reales: se agregan consulta pública de integridad (cadenas de custodia), notificaciones (rebote SMTP y recorrido de organizaciones), panel de Ceneris del owner (4 usos) y rol vigente de la sesión (HU-20).
- **Estado y cifras:** «implementada en la rama jorge» pasa a «integrada en develop» (`f3f85583`, `146a8677`); 83 tablas con `tenant_id` (las cifras 69/71/73 quedan como históricas de su fecha); ticket SS-42 / SS-267 además de SIG-845; producción sigue en 0120 y sin RLS (OBS-160).

**Retest CP-269** (`cp269_adr_vs_codigo.py`): compara el ADR con el código de develop. Antes: ver `CP-269_1_antes_develop.txt`; con la corrección 12/12 (`CP-269_2_despues_correccion.txt`).

No hay cambios de código; las pruebas de RLS no se ven afectadas.
