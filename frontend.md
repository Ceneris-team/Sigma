# SIGMA · Plan de frontend

El objetivo es que cada persona reconozca el proyecto activo durante todo el recorrido, desde Administración hasta Operación. La dirección aprobada es **A · Lumina Glass**, con un color configurable por proyecto. Las reglas de componentes, contraste y navegación están en [DESIGN.md](DESIGN.md).

## Implementado en esta entrega

- **Identidad del proyecto.** El owner puede previsualizar, cancelar o guardar uno de ocho acentos, incluido verde petróleo. El color se guarda en el proyecto. La preferencia de día o noche pertenece al navegador. Ambos modos usan tonos de la misma paleta.
- **Administración.** El menú se pliega en pantallas estrechas. Usuarios abre en la lista de personas. Los roles de la organización tienen una sección propia. La invitación se mantiene visible en el estado vacío, Excel agrupa importación y exportación, y el cambio de rol exige confirmar el destino.
- **Operación.** El menú, las acciones principales, las pestañas, los controles y los diálogos comparten el acento. El alcance incluye Inicio, Cronograma, Personal, Equipos, Metas, Fichas de campo, Seguimiento, Sincronización, Informes, Catálogos, Firmas, Cadenas, Equipo de trabajo, Base de datos, preferencias y controles de Análisis de datos.
- **Estados y documentos.** Los colores de alerta, disponibilidad y clasificación mantienen su significado. El cambio visual no modifica permisos, flujos de aprobación ni plantillas de exportación.

## Siguientes entregas propuestas

| Orden | Trabajo | Criterio de aceptación |
|---|---|---|
| 1 | Completar la validación por proyecto y perfil | Guardar el acento en un proyecto de prueba, recargar, entrar en Operación y comprobarlo con otra cuenta autorizada. Cambiar de proyecto y comprobar que cada uno mantiene su color. Probar Análisis de datos con el módulo habilitado y preferencias con membresía activa. |
| 2 | Corregir el selector y los indicadores de Organizaciones | Diferenciar un cero real de una consulta fallida, ofrecer reintento y asegurar que cifras y explicaciones sean legibles en ambos temas. |
| 3 | Unificar navegación y contexto | Mostrar el proyecto una vez en el marco, aclarar la diferencia entre proyecto y subproyecto, y evitar fotos de otros clientes o atajos a funciones en construcción. |
| 4 | Adaptar las vistas con más datos | Probar listas pobladas, nombres largos, permisos, tablas y diálogos de Personal, Equipos y Cadenas. A 390 px, todas las acciones deben ser alcanzables sin desplazar horizontalmente la página. |
| 5 | Consolidar formularios de campo | Compartir los controles comunes, conservar unidades y reglas por agente y comprobar recuperación de borradores, errores de validación, desconexión y reintentos en un entorno aislado. |
| 6 | Automatizar regresiones | Cubrir navegación por teclado, foco, contraste, cambios de proyecto y ambos temas. Comparar vistas de escritorio, tablet y móvil antes de retirar estilos anteriores. |

## Verificación y límites

La revisión local cubrió 31 rutas en los dos temas con verde petróleo simulado y escrituras bloqueadas. Se revisaron estados disponibles con el perfil owner en San Martín y Cerro Verde. Análisis de datos devolvió 404. En Mis notificaciones faltó una membresía activa para probar los controles. Faltan pruebas de persistencia real entre cuentas, registros poblados y recorridos completos con otros perfiles.

Para repetir las comprobaciones desde `frontend/` con las dependencias instaladas:

```sh
npm run typecheck
node --test --test-concurrency=1 modules/theme/acento.test.mjs modules/espacios/useEspacioActivo.test.mjs modules/campo/ficha-dinamica.test.mjs modules/campo/validar-datos-ficha.test.mjs
```
