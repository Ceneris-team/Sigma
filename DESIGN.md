# SIGMA · Lumina Glass

La administración utiliza la dirección A. El piloto está en Usuarios. Las pantallas operativas pueden adoptar el sistema de forma gradual. La portada conserva su identidad comercial.

## Color y tema

El modo día o noche es una preferencia del navegador gestionada por ThemeContext. El acento pertenece al proyecto. Solo el owner puede persistirlo en la configuración del espacio. La vista previa se descarta al cancelar, pulsar Escape o cerrar el selector. El cambio de modo conserva el RGB guardado.

La fuente de la paleta es `frontend/modules/theme/acento.ts`. Cada entrada identifica el RGB persistido y los tonos de lectura para día y noche. Violeta usa #74428A y #E6B6EF. Verde petróleo usa #006B62 y #62DCC9. Evitar usar el RGB de la muestra directamente para textos. Los estados de error, los roles y los permisos son independientes del acento.

## Marco y componentes

Los valores compartidos viven en `frontend/components/espacios/theme/lumina-glass.css`. El marco `.lg-admin` resuelve fondo, superficie, borde, tinta y profundidad. Usar `.lg-action` para acciones secundarias y añadir `.lg-primary` para la acción principal. La altura mínima de control es 44 px. Los radios de controles y tarjetas son 12 y 18 px.

El encabezado mide 66 px. El lateral de 245 px identifica el proyecto y muestra solo las secciones disponibles. A 1000 px o menos, pasa a un menú y el encabezado conserva el nombre del proyecto. El título de página describe la tarea. El texto base usa Segoe UI o la sans serif del sistema, a 15 px con interlineado de 1,5. En Usuarios el título es de 36 px en escritorio y 28 px en móvil.

## Acceso al proyecto

Usuarios abre en personas. Los roles de organización tienen su propia sección. Con una lista vacía, la invitación se presenta junto a la explicación. Con datos, pasa al encabezado. La importación y exportación están agrupadas en Excel. Las invitaciones existentes conservan sus acciones. El cambio de rol requiere elegir el destino y guardar.

Antes de extender un patrón, comprobar día y noche, los acentos violeta y verde petróleo, teclado, foco, contenido largo, carga, vacío, error y registros. Verificar navegación y permisos del perfil que realiza la tarea.

## Operación

El marco de Operación lee el RGB del proyecto desde la navegación del espacio. Administración y Operación comparten `variablesAcento`. El color corporativo solo actúa como respaldo si falta el color del proyecto. Los diálogos que usan portales se montan en `operacion-portales` para heredar el tema sin cambiar el documento completo.

En Tailwind usar `bg-project text-on-project` para el botón principal, `hover:bg-project-hover` para su interacción y `text-project`, `border-project`, `ring-project` o `accent-project` para controles. Las selecciones suaves admiten `bg-project/10`. Los fondos nocturnos usan `dark:bg-project-panel` y `dark:bg-project-input`. Reservar `dark:text-project-muted` para textos secundarios y `dark:text-project-label` para etiquetas de lectura.

La personalización identifica el proyecto y las acciones. Mantener separados los colores de vencimiento y disponibilidad, las categorías de agentes, las series comparativas y las alertas. No trasladar colores de interfaz a plantillas de archivos o informes exportados.
