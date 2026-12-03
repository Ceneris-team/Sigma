# SS-41 · Corrección de SS-279 (DEF-30 / CP-260) · 01/12/2026

**Defecto:** `docs/ht-20-organizaciones-tenant.md` (líneas 144 a 151) decía que la migración aborta por el dosímetro 21609 y que falta decidir, pero la 0117 ya está aplicada en producción (DoD: documentación actualizada).

**Corrección (solo documentación, base develop `d5a41f8e`):**
- El párrafo cuenta lo que ocurrió en el ensayo (el cruce existía y la migración abortaba) y lo separa del estado actual.
- Nueva sección «Estado actual en producción» con la consulta de solo lectura del 26/11: 0117 aplicada, 3 organizaciones, 63/63 tablas con `tenant_id`, 91 relaciones, 0 fichas cruzadas, 21609 en San Martín, CV con 1 proyecto, 2 fichas y 0 equipos.
- **La decisión sobre las 2 fichas de CV y quién la tomó no consta** en el repositorio ni en la consulta; el documento lo dice y deja el pendiente al PO (OBS-170). No se inventó un responsable.
- La frase «no se ejecutó la migración en producción» del ensayo local remite a la nueva sección.

**Retest CP-260:** ver `CP-260_retest.txt` (el documento ya no afirma que la migración aborta ni que falta decidir; las cifras coinciden con la consulta de producción).

No hay cambios de código.
