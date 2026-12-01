# SS-44 · Corrección de SS-278 (OBS-105, OBS-106, OBS-168) · 01/12/2026

Base: develop `d5a41f8e`. Local: API como `sigma_app` (RLS) y web de develop en Edge (390 px y 1440 px).

| CA | Antes (develop) | Con la corrección |
|---|---|---|
| CA-01 a 390 px sin desplazamiento horizontal y acciones usables | ❌ la página mide 732 px; «Cambiar plan» queda en x=732 | ✅ 390 px; cada organización es una tarjeta con sus acciones visibles |
| CA-02 el administrador no ve filtros ni aviso duplicado | ❌ ve título, filtros y 2 «Acceso denegado» | ✅ sale a su espacio; 0 filtros, 0 avisos |
| CA-03 Escape cierra cualquier modal del panel | ❌ no cierra el diálogo ni el historial | ✅ cierra y el foco vuelve al botón que lo abrió |

**Causa de OBS-106:** el contenedor de la tabla tenía `overflow-x-auto` pero no `position: relative`; los textos ocultos (`sr-only`, absolutos) de la tabla no se recortaban y ensanchaban la página. Se agregó `relative` y, en celular, cada fila pasa a tarjeta (misma estructura HTML, solo CSS).
**OBS-105:** la página decide por rol antes de pedir datos; quien no es owner va a su inicio.
**OBS-168:** `GlassModal` cierra con Escape (solo el modal de arriba si hay varios) y devuelve el foco al origen. Lo usan 10 pantallas: se verificó «Nuevo usuario» (Escape, clic fuera y foco).

Resultados: antes 2/9 reales (el A-5 del log «antes» salió OK por un error de la prueba: el foco estaba en el body, cuyo texto contiene «Cambiar plan»; el script ya exige que sea el botón), con la corrección 9/9; regresión de otros modales 4/4. Escritorio (1440 px) sin cambios (captura). `eslint` y `tsc` del frontend sin errores; `node --test` del frontend 71/71.
