# Resumen ejecutivo del proyecto — Módulo Cerro Verde (SIGMA)

**Insumo para redactar el acta de cierre.** Documento consolidado a partir de los 11 handoffs de sesión del repositorio (`HANDOFF_2026-07-22` a `HANDOFF_2026-08-21`) más el trabajo posterior. Periodo cubierto: **22 de julio de 2026 – 31 de agosto de 2026**.

---

## 1. Contexto y alcance

**Cliente:** Sociedad Minera Cerro Verde S.A.A. (SMCV), atendida por **Ceneris** / San Martín Contratistas Generales.

**Producto:** SIGMA, plataforma de gestión operativa. El proyecto consistió en construir el **módulo completo de Cerro Verde**, un programa nuevo dentro de la plataforma, aislado del programa preexistente de San Martín.

**Dominio funcional:** digitalización de las *cadenas de custodia de monitoreo de higiene ocupacional*. Cada "cadena" es una ficha de campo que documenta la medición de un agente ocupacional (ruido, polvo, gases, vibración, iluminación, metales, etc.) sobre un colaborador o un área, y que termina siendo un documento auditado que se entrega al cliente en Excel y PDF.

**Punto de partida:** el proceso era 100 % manual en archivos Excel del cliente. No existía ningún módulo de Cerro Verde en la plataforma.

**Principio rector del proyecto** (regla acordada y repetida en todas las sesiones): *el formato oficial del cliente manda*. Ningún mapeo de datos, fórmula o condición de negocio se dio por válido sin contrastarlo contra un Excel o PDF real emitido por Cerro Verde. Esta regla detectó decenas de suposiciones incorrectas a lo largo del proyecto.

---

## 2. Arquitectura y stack

| Capa | Tecnología |
|---|---|
| Backend | NestJS + Drizzle ORM |
| Base de datos | PostgreSQL |
| Frontend | Next.js (App Router) |
| Generación Excel | ExcelJS (sobre plantillas reales del cliente) |
| Generación PDF | PDFKit (motor propio de render Excel→PDF) |
| Extracción de PDF | pdf-parse, pdf-lib, poppler-utils (`pdftoppm`, `pdftotext`) |
| Procesamiento de imagen | sharp |
| Autenticación | JWT en cookie HttpOnly |

**Aislamiento entre programas:** San Martín (SM) y Cerro Verde (CV) conviven en la misma plataforma sin mezclarse. Rutas separadas (`/(dashboard)` vs `/(cerro-verde)/inicioCV`), `programaId` en el JWT, y un helper central (`programa-scope.helper.ts`) que impide que un usuario de un programa vea o actúe sobre datos del otro. Se aplicó también a Equipos, Personal y Proyectos.

---

## 3. Los 14 agentes de monitoreo digitalizados

Cada agente exigió: formulario web propio, validaciones, código de cadena con su prefijo oficial, plantilla Excel derivada del formato real, servicio de export a Excel, servicio de export a PDF, y conexión al flujo de revisión y firma.

| # | Agente | Formato oficial | Autocompletado desde PDF | Export Excel | Export PDF |
|---|---|---|---|---|---|
| 1 | Dosimetría (ruido) | CEN.DS-01.1 | Sí (Larson Davis Spartan 730) | Sí | Sí |
| 2 | Vibración Cuerpo Completo / Mano-Brazo | CEN.VB-01 | Sí (Larson Davis HVM200) | Sí | Sí |
| 3 | Polvo Respirable y Sílice | CEN.DS-01.1 | No aplica | Sí | Sí |
| 4 | Arsénico | CEN.DS-01.1 | No aplica | Sí | Sí |
| 5 | Humos Metálicos | CEN.DS-01.1 | No aplica | Sí | Sí |
| 6 | Plomo | CEN.DS-01.1 | No aplica | Sí | Sí |
| 7 | Ácido Sulfúrico (Neblinas Ácidas) | 46 columnas | No aplica | Sí | Sí |
| 8 | Metales Pesados | Cadena de área | No aplica | Sí | Sí |
| 9 | Iluminación | CEN.SN-01 | No aplica | Sí | Sí |
| 10 | Sonometría | Por punto | No aplica | Sí | Sí |
| 11 | Gases VOC (con bomba) | CEN.DS-01.1 | No aplica | Sí | Sí |
| 12 | Gases VOC Blackline (lectura directa) | CEN.GAS-01.1 | No aplica | Sí | Sí |
| 13 | Gases SO2 y H2S | Lectura directa | No aplica | Sí | Sí |
| 14 | Ácido Inorgánico Volátil | 46 columnas | No aplica | Sí | Sí |

**Tipos de cadena soportados:**
- **Por colaborador** (exposición personal): la mayoría.
- **Por área/punto sin trabajador asociado**: Metales Pesados, Iluminación y Sonometría. Requirió relajar las validaciones de DNI/nombre y una variante propia del código de cadena.
- **Monitoreo por punto múltiple** (hasta 40 puntos por cadena): Iluminación y Sonometría, con plantillas Excel de filas dinámicas que se revelan según cuántos puntos traiga la ficha.

---

## 4. Flujo de trabajo implementado

El flujo se rediseñó por completo según lo definido por la ingeniera Jenny (SMCV), reemplazando la adaptación inicial del flujo de San Martín.

```
Monitorista de campo         Monitorista de oficina      Gabinetista        Administrador de Contrato
      (llena ~70%)                (completa ~30%)         (revisa)              (firma final)
          │                             │                     │                       │
      borrador ──── pasar a ──── pendiente_oficina ─── completa ──── aprobada ──── firmada
                    revisión                          (generar)      (aprobar)     (opcional)
```

**Características clave:**
- **Campo vs. oficina se decide por orden de acción**, no por un rol fijo del usuario. Cualquier monitorista puede completar la cadena de otro; el mismo puede iniciar y generar si quiere.
- **Snapshots congelados por etapa**: se guarda una copia completa de la versión de campo y de la versión de oficina, incluyendo tanto el JSON del agente como las columnas propias de la ficha (colaborador, horas, valores medidos, notas). Permite auditar quién puso qué y en qué momento.
- **No existe "Observar"** (devolver a corregir) en Cerro Verde: el gabinetista solo puede aprobar, o editar y luego aprobar. Toda edición queda registrada con autor y fecha.
- **La aprobación se hace en la ficha completa**, no en un modal aparte: el gabinetista abre la misma pantalla del monitorista en modo revisión.
- **Visor de versiones históricas** de solo lectura, con línea de tiempo de las tres etapas (campo / oficina / gabinete).

---

## 5. Roles y permisos

Se crearon y configuraron los siguientes roles específicos del módulo:

| Rol | Función | Alcance |
|---|---|---|
| **Monitorista** | Llena las cadenas en campo y en oficina | Ve Fichas y Seguimiento; sus propios borradores |
| **Gabinete** | Revisa, edita y aprueba todas las cadenas | Solo Revisión y Aprobadas; no crea cadenas |
| **Administrador de Contrato** | Firma final antes de que la cadena salga al cliente | Bandeja propia de cadenas por firmar |
| **Supervisor** | Administra los catálogos del sistema | Único rol con gestión de catálogos |
| **Líder de Proyecto** | Supervisión general | Equipo de trabajo |
| **Owner** | Superusuario de la plataforma | Acceso total |

**Modo híbrido (reasignación temporal):** un monitorista puede ser reasignado temporalmente a gabinete por un plazo definido (días, semanas, meses o años). El sistema suspende sus permisos de campo y le otorga los de gabinete mientras dura, y lo revierte automáticamente al vencer el plazo mediante un proceso programado. Queda registrado quién hizo la reasignación y cuándo. **Es un solo sentido**: un gabinetista no se reasigna a monitorista.

---

## 6. Módulos construidos

### 6.1 Cadenas (`/inicioCV/nueva-ficha`)
Centro de operación del monitorista. Selector de 14 agentes, condiciones ambientales capturadas una vez al día por usuario, y pestañas de Fichas, Seguimiento (borradores, por completar, revisadas, sincronización) y Revisión, con visibilidad filtrada por rol.

### 6.2 Personal (`/inicioCV/personal`)
Roster de colaboradores de Cerro Verde. Incluye la **importación del listado SAP de RRHH** (5 402 colaboradores), que además de guardar el listado de referencia crea o actualiza los registros reales de personal utilizables en cualquier cadena. Búsqueda de colaborador **por código SAP**, que es como los identifican en campo.

### 6.3 Catálogos (`/inicioCV/catalogos`)
Administración de todas las listas desplegables del sistema, restringida al rol supervisor. Organizada por cadena (14 secciones) más un grupo General para los conceptos compartidos. **39 catálogos, 169 desplegables conectados.** Antes de este módulo, cambiar una opción exigía modificar código y desplegar.

### 6.4 Base de Datos (`/inicioCV/base-datos`)
Réplica exacta del Excel consolidado auditado que usa el cliente: **65 columnas en el orden y con los nombres exactos del archivo original** (requisito contractual explícito: "eso estará auditado"). Se alimenta de las cadenas ya aprobadas en SIGMA, con capacidad de corregir campos puntuales sin alterar la ficha original, y exportación completa a Excel.

### 6.5 Cadenas por firmar (`/inicioCV/firmar-cadenas`)
Bandeja del Administrador de Contrato con todas las cadenas aprobadas por gabinete, para decidir una por una cuáles firma.

### 6.6 Mi firma (`/inicioCV/mi-firma`)
Carga de la imagen de firma (escaneo o sello físico con nombre, título y colegiatura integrados), que se estampa únicamente en el PDF.

### 6.7 Equipo de trabajo (`/inicioCV/equipo`)
Composición de la cuadrilla: monitoristas, gabinetistas y reasignaciones temporales vigentes, con su trazabilidad y fecha de vencimiento.

### 6.8 Informes (`/inicioCV/informes`)
Consolidado de cadenas aprobadas por agente, con exportación.

---

## 7. Exportación de documentos (el núcleo técnico del proyecto)

**Enfoque adoptado:** no se redibujó ningún formato. Se parte del **Excel real emitido por el cliente**, se vacían las celdas de dato conservando estilos, fórmulas, combinaciones y logo, y el servicio rellena las celdas. Resultado: el documento generado es indistinguible del formato oficial.

**Motor propio de render Excel→PDF** (`HojaExcelPdfService`): recibe el mismo libro ya rellenado y lo dibuja con PDFKit respetando celdas combinadas, colores (incluidos los colores de tema de Excel), fuentes, alineación, bordes y anclas de imagen. Consecuencia de diseño importante: **el PDF no duplica el mapeo de datos ni el layout** — si cambia la plantilla Excel, el PDF la sigue automáticamente.

**Logros específicos:**
- 14 plantillas Excel construidas y verificadas celda por celda contra los archivos reales del cliente (Dosimetría: 47/47 celdas exactas; Vibración: 54/55).
- Tamaño de página del PDF **calculado dinámicamente a partir del contenido real** para los agentes de monitoreo por punto, en lugar de un papel fijo — elimina las franjas en blanco laterales.
- Fotografías insertadas automáticamente en su posición correcta dentro del formato, gracias al etiquetado de cada foto por campo de origen.
- Firmas estampadas únicamente en el PDF (el Excel nunca lleva firma, por decisión del cliente), respetando la proporción real de la imagen.

---

## 8. Autocompletado desde reportes de equipos

Se implementó la extracción automática de datos desde los reportes PDF que emiten los propios instrumentos de medición, eliminando transcripción manual:

- **Dosimetría** (Larson Davis Spartan 730): 12 campos extraídos por etiqueta de texto. Maneja correctamente los reportes con "Resultados Modificados" (data cortada), tomando siempre el bloque recalculado. Además compone una imagen con las tablas del reporte y el gráfico, replicando lo que el cliente pega manualmente en su Excel.
- **Vibración** (Larson Davis HVM200): 10 campos, incluida la hora de fin que se calcula sumando duración a la hora de inicio, y el gráfico de la página 2 rasterizado.

**Hallazgo relevante:** el "autocompletado" que existía previamente en ambos agentes era una función simulada con valores fijos que ignoraba el archivo subido. Se reemplazó por extracción real.

**Criterio de seguridad aplicado:** donde el reporte trae un valor por partida doble, el sistema no adivina — o aplica la regla del cliente (p. ej. elegir la columna de 12h u 8h según la jornada) o deja el campo manual. Nunca se inventaron datos de seguridad ocupacional.

---

## 9. Integración con SAP

Importación del listado de RRHH (Registro, Apellidos y Nombres, Posición, Gerencia General, Gerencia, Superintendencia) con **5 402 colaboradores**.

**Decisión de diseño confirmada por el cliente:** el listado SAP sirve para **validar**, nunca para autocompletar a ciegas. Un colaborador puede estar apoyando otra área el día de la evaluación, así que la superintendencia real la escribe el monitorista; el dato SAP se muestra al lado y se marca en rojo si no coincide, para que investigue. Esa validación vive solo en la ficha de campo, nunca en el documento final.

**Entregable adicional (agosto 2026):** botón de *Descargar formato*, que entrega la plantilla Excel precargada con el listado vigente, para que RRHH corrija áreas, cargos y superintendencias y la vuelva a subir sin rearmar el archivo.

---

## 10. Trazabilidad y auditoría

- **Código de cadena** con el formato oficial del cliente, con prefijo verificado por agente contra cadenas reales emitidas y correlativo diario.
- **Historial por ficha**: cada acción (enviada, editada, aprobada, firmada) queda registrada con autor y fecha.
- **Snapshots por etapa**: versión de campo y versión de oficina congeladas e inalterables.
- **Responsable de la Evaluación** fijado automáticamente al monitorista de campo que creó la cadena, sin posibilidad de edición por nadie.
- **Firmas** con identidad verificada: se estampa la firma de quien realmente aprobó o firmó, no la de quien exporta el documento.

---

## 11. Base de datos

**24 migraciones** específicas del módulo Cerro Verde (0049 a 0072), incluyendo:

- Tablas nuevas: `catalogo_opciones`, `personal_sap`.
- Columnas nuevas: estado `pendiente_oficina`, snapshots campo/oficina, firma de usuario, overrides de Base de Datos, campos de modo híbrido con vigencia.
- Roles nuevos: `administrador_contrato`, `supervisor`.
- Agentes nuevos registrados en el catálogo maestro.
- Ampliación de campos que resultaron insuficientes para el formato de Cerro Verde (el código de cadena de CV es mucho más largo que el de San Martín).

---

## 12. Cifras del proyecto

| Concepto | Cantidad |
|---|---|
| Agentes de monitoreo digitalizados | 14 |
| Formularios web construidos | 14 |
| Plantillas Excel oficiales replicadas | 15 |
| Servicios de exportación (Excel + PDF) | 28 |
| Módulos de la plataforma | 8 |
| Roles configurados | 6 |
| Migraciones de base de datos | 24 |
| Catálogos administrables | 39 |
| Desplegables conectados a catálogo | 169 |
| Colaboradores importados desde SAP | 5 402 |
| Columnas del módulo Base de Datos | 65 |
| Sesiones de desarrollo documentadas | 11 handoffs |

---

## 13. Problemas críticos detectados y resueltos

Selección de los hallazgos de mayor impacto, todos encontrados por verificación contra datos y archivos reales:

1. **Cadenas de Dosimetría que nunca llegaban a gabinete.** Una función heredada del flujo de San Martín revertía a borrador cualquier cadena de Cerro Verde recién generada, porque exigía firmas que en CV no existen. Las cadenas desaparecían en silencio.

2. **Excel exportado que Excel no podía abrir.** Las plantillas de Iluminación y Sonometría arrastraban referencias a un libro externo inexistente y reglas de formato heredadas, lo que producía el diálogo de recuperación de contenido. Llevaba nueve días sin detectarse porque nadie había abierto el archivo real en Excel.

3. **Fuga de privacidad en plantillas.** Se encontraron y purgaron fotografías reales de trabajadores de Cerro Verde embebidas en plantillas del repositorio (una de ellas con 6 MB de fotos huérfanas).

4. **Fotografías que no se guardaban ni se identificaban.** Seis de las ocho pantallas nunca etiquetaban las fotos al subirlas, lo que hacía imposible ubicarlas en el formato de salida. Además, cada guardado duplicaba las fotos hasta agotar el límite.

5. **Plantilla de Neblina Ácida obsoleta.** El cliente había migrado su formato oficial de 50 a 46 columnas y el export nunca se actualizó: llevaba tiempo generando archivos con las celdas desplazadas.

6. **Cinco agentes que no podían guardar fichas.** Arsénico, Plomo, Neblina Ácida, Metales Pesados y Polvo no tenían registro en el catálogo maestro de agentes; el guardado fallaba siempre.

7. **Estado del formulario que retrocedía.** Guardar como borrador una ficha ya aprobada la devolvía a borrador en silencio, sacándola de la bandeja de revisión.

8. **Campos calculados que eran texto libre.** "Desviación en Lux" y "Estado" (SI CUMPLE / NO CUMPLE) de Iluminación se tecleaban a mano cuando en el formato oficial son el resultado de una fórmula.

9. **Visor de versiones que mostraba siempre la versión viva.** Doce de las catorce pantallas nunca mostraron realmente el snapshot de campo: las tres etapas mostraban lo mismo.

---

## 14. Trabajo del cierre (agosto 2026)

Últimas entregas incorporadas:

- **Modo híbrido convertido en reasignación real**: de sumar accesos a suspender el rol propio y otorgar el complementario por un plazo, en un solo sentido (monitorista → gabinetista).
- **Campo de fotografía unificado** en las cinco cadenas que aún usaban el mecanismo antiguo: caja para pegar con Ctrl+V y botón explícito de subir imagen, con miniatura y gestión de la foto ya guardada.
- **Depuración del catálogo de Jornada Laboral**: eliminación de opciones duplicadas por mayúsculas, con normalización previa de las fichas ya guardadas para no perder el dato.
- **Descarga del formato de personal SAP** precargado con el listado vigente.
- **Corrección del estampado de firmas**: las firmas se deformaban al estirarse al recuadro; ahora conservan su proporción real y se dimensionan según la celda completa, en las 14 cadenas.

---

## 15. Metodología de trabajo aplicada

- **Verificación contra archivos reales del cliente** antes de dar por válido cualquier mapeo, fórmula o condición de negocio. Esta regla, aplicada sistemáticamente, es la que detectó la mayoría de los hallazgos de la sección 13.
- **Una funcionalidad por tanda**, confirmada con el cliente antes de pasar a la siguiente.
- **Documentación de continuidad**: 11 handoffs que registran no solo qué se construyó, sino por qué, qué se descartó, qué decisiones tomó el cliente y qué trampas técnicas se encontraron.
- **Prompt-guía reutilizable** (`PROMPT_GUIA_NUEVO_AGENTE_CV.md`) que estandariza la incorporación de un agente nuevo, replicando el patrón completo ya validado.
- **Decisiones del cliente registradas explícitamente** en cada sesión, con su justificación, para que ninguna quede solo en la memoria de una conversación.

---

## 16. Puntos abiertos declarados

Se dejan documentados con transparencia:

1. **Despliegue de migraciones en producción**: varias migraciones se aplicaron solo en el entorno local.
2. **`poppler-utils` en el servidor de producción**: sin este paquete, el autocompletado de gráficos desde PDF no opera en producción (degrada a carga manual, no rompe el sistema).
3. **Usuario con rol supervisor**: debe crearse antes de que alguien intente administrar catálogos.
4. **Hoja "Octavas" de Sonometría** (análisis espectral por bandas de frecuencia): no se captura hoy en ningún punto del sistema. Requiere definición del cliente sobre si es necesaria.
5. **Duplicados restantes en catálogos generales** (régimen, tipo de protector, filtros, calibrador, ciclón): quedan a criterio del cliente, ahora corregibles desde la interfaz sin tocar código.
6. **Fotografías no versionadas**: los snapshots de etapa cubren los datos, no los archivos de imagen.
7. **Modo offline** no implementado en dos de los catorce agentes.

---

## 17. Estado de cierre

El módulo Cerro Verde queda **operativo de punta a punta** para los 14 agentes de monitoreo:

- Captura digital en campo, con soporte offline en la mayoría de agentes.
- Autocompletado desde los reportes de los instrumentos donde el formato lo permite.
- Flujo de revisión y aprobación con trazabilidad completa por etapa.
- Firmas digitales de gabinete y administración de contrato.
- Exportación a Excel y PDF en el formato oficial auditado del cliente.
- Consolidado auditable en el módulo Base de Datos.
- Administración autónoma de catálogos por parte del cliente, sin dependencia del equipo de desarrollo.

---

*Documento generado el 31 de agosto de 2026 a partir de la documentación técnica del repositorio.*
