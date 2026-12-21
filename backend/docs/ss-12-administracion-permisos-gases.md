# SS-12 — Administración de permisos de gases

Se incorpora la pantalla `/espacios/{codigo}/analisis-datos/configuracion/permisos`, con un acceso en Configuración visible al owner.

- Muestra los usuarios del espacio, su rol y si pueden editar umbrales y justificaciones.
- Permite activar o retirar `campo:gases_configurar` de un rol editable, conservando sus demás permisos. La acción afecta a todos los usuarios de ese rol.
- Permite asignar a cada usuario un rol activo de su misma plantilla funcional. Para excepciones individuales se crea una variante y se asigna solo a esa persona.
- Incluye el panel existente para crear variantes y consultar la auditoría. Después de crear una variante, se actualizan las listas con «Actualizar permisos».

Reutiliza los endpoints de `roles-tenant`; no se crean permisos paralelos ni autorizaciones locales en el navegador. El backend valida pertenencia, plantilla, rol protegido y permisos delegables. Los servicios existentes auditan las modificaciones y resuelven el perfil vigente en cada petición.

El owner mantiene su acceso. El administrador base permanece protegido por el contrato de HU-20. Una plantilla que no tiene `gases_configurar` no permite concederlo desde esta pantalla; cambiar la plantilla funcional sigue siendo una operación de Administración de usuarios.

La presentación de los módulos por plan se actualiza a etiquetas con icono y retirada, más una lista de módulos disponibles para agregar. Inicio y los demás módulos core siguen bloqueados. Los cambios se guardan con el botón existente y conservan la validación de dependencias en el backend; no alteran el plan contratado.

## Verificación

- Typecheck y ESLint de los componentes modificados.
- `roles-tenant.spec.ts`: alcance por tenant, asignación compatible, protección de bases, auditoría y permisos vigentes.
- `analisis-datos-permiso-unico.spec.ts`: permiso único y autor obligatorio; comprobación SQL idempotente de la migración en una base aislada local.

Pendiente de retest visual del flujo completo y de CI/PR del SHA publicado. Este documento no constituye aprobación de QA.
