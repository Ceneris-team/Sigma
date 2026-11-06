# Brief comercial SIGMA

Actualizado: 5 de noviembre de 2026. Referencia de continuidad para futuras ediciones del brochure.

## Objetivo
Vender SIGMA a nuevos clientes y sumar proveedores de equipos, laboratorios y software para explorar integraciones.

## Disponible hoy
SIGMA digitaliza el monitoreo ocupacional desde campo hasta revisión y emisión de informes. Caso concreto: Minsur, módulo Análisis de gases; importa archivos de detectores compatibles, muestra lecturas, exposición y alarmas, y permite exportar resultados. La compatibilidad y los formatos dependen de la implementación.

## Siguiente versión
Centro de importaciones de equipos, Excel, CSV y sistemas externos. Cada fuente tendría campos, unidades, validaciones y límites propios. Los datos alimentarían indicadores, gráficos e informes dentro de SIGMA. API propia para intercambiar datos y Power BI opcional para tableros corporativos. Aplicaciones: gases e higiene ocupacional, agua y ambiente, salud ocupacional, resultados de laboratorio y análisis de sangre. Presentar todo como propuesta, con alcance por definir.

## Ejemplo a explorar
Recibir EMO autorizados desde el sistema de origen y consultarlos junto con registros de exposición. Informe: primero higiene y ambiente; después salud ocupacional. Filtros por sede, turno, periodo o grupo etario. Usar mockups identificados y datos ficticios, sin atribuir efectos médicos a la exposición.

## Reglas del brochure
- Conservar formato y orden de secciones del original: presentación; funcionalidades; beneficios; recorrido del sistema; tecnología y capacidades; por qué Ceneris; siguiente versión; cierre comercial.
- Portada blanca, título exacto «Monitoreo ocupacional del campo al informe» y captura original del login de SIGMA base en mayor tamaño.
- Cuatro beneficios: menos digitación, datos centralizados, más trazabilidad y entregables listos. Los íconos van solo dentro de la captura del login; la fila aparte de la portada se quitó el 05/11.
- Explicación breve por función importante. Lo propuesto va solo en «07. Siguiente versión», después de «06. ¿Por qué Ceneris?». No usar «Próximas capacidades» ni «De la fuente de datos al informe»: el usuario los quitó el 05/11.
- Mostrar Power BI con mockup de tablero.
- Cierre: solo la frase de invitación y la tabla de contacto. El 05/11 el usuario quitó los bloques «Para clientes», «Para proveedores» y «El primer paso», aunque el ingeniero pedía invitar a clientes y proveedores.
- Secciones 05 y 06 según la plantilla: tabla de 7 filas y lista de 5 puntos, solo con datos comprobados del sistema. El alcance de soporte, mantenimiento y capacitación se acuerda por proyecto.
- No incluir «Documento base editable» ni «Reemplazar los campos entre corchetes antes de compartir». No dejar campos entre corchetes ni inventar contactos.

## Entregable de referencia
`output/pdf/Brochure_Comercial_SIGMA_Ceneris_v12.pdf` (7 páginas). Se genera con `tmp/brochure-v12/build_brochure_v12.py`.

Imágenes vigentes, en `output/mockups/`:
- Portada: `SIGMA_Login_Brochure_v2.png`, con `@sigma.pe` y `******` en los campos y el logo de Cervesoft reducido.
- Imagen 1: `SIGMA_Inicio_Brochure.png`.
- 07. Siguiente versión: `SIGMA_Salud_Brochure.png`, con la carga de EMO y el informe de Power BI.

## Contacto del cierre
- Sitio web: https://sigma.ceneris.com/login?next=%2Fcampo
- Correo: desarrollo@ceneris.com
- Teléfono y Demostración: filas vacías por decisión del usuario.

## Corrección de mockups
- Presentar primero los mockups en el chat para revisión; incorporarlos al PDF solo cuando el usuario lo indique.
- Mostrar pantallas completas de SIGMA con navegación y estilo coherentes, Power BI integrado, filtros y gráficos detallados, como una implementación real.
- El informe de salud ocupacional debe mostrar primero el resultado de la carga y los datos recibidos; después los gráficos derivados de esos datos.
- Usar datos ficticios e identificar la propuesta. La consulta conjunta de EMO y exposición no implica causalidad ni interpretación clínica.
