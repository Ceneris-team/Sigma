# CP-024 — Guardar avances y cerrar la jornada con evidencia completa

Versión: 2026-10-23. Sustituye «la jornada no se guarda sin el portador».
Historia: HU-SA86; decisión: [ADR 0115](../../../../docs/adr/0115-jornada-gases-borrador-y-cierre.md).
Estado de aprobación funcional: pendiente de QA/PO; no se atribuye aprobación humana.
Resultado técnico y comandos: ver evidencia HU-SA86 en `03_Evidencias`.

## Preparación

Supervisor con acceso al espacio y al módulo de análisis. Equipo con lecturas
de campo, una alarma baja y otra alta, pudiendo corresponder a gases distintos.
Mantener otro espacio con el mismo nombre de equipo para verificar aislamiento.

## Pasos y resultados esperados

1. Dejar portador vacío, guardar observaciones y una evacuación incompleta con
   «Guardar borrador». Se guarda como borrador, sin fecha de cierre.
2. Recargar. Se conservan exactamente los datos guardados, incluidas horas
   vacías; no se completan silenciosamente con las horas del detector.
3. Enviar por API otro avance que omita observaciones. Las conserva. Enviar
   null en un campo opcional lo limpia.
4. Solicitar cierre con portador null o espacios. Se rechaza y conserva el
   borrador. Repetir sin inicio/fin: se rechaza.
5. Completar portador y horas; mantener alarma alta sin evacuación. Se rechaza.
6. Declarar evacuación sin destinatario o sin cualquiera de sus dos horas.
   Se rechaza. Completar destinatario y horas.
7. Justificar solo el gas visible, manteniendo otro pendiente. Se rechaza.
8. Justificar todas las alarmas y cerrar. La respuesta y una nueva consulta
   muestran estado cerrada, versión nueva y fecha de cierre. Verificar en SQL,
   no solo en el chip de pantalla.
9. Intentar guardar encima de una jornada cerrada, incluso como borrador.
   Devuelve 409 sin alterar el cierre.
10. Modificar una justificación, lecturas o límites. El cierre afectado vuelve
    a borrador conservando datos, sin fecha de cierre y con versión nueva.
    Los cierres de otro espacio permanecen intactos.
11. Abrir dos sesiones sobre el mismo borrador. Guardar una y luego la otra
    con versión anterior: 409, sin pisar el primer cambio. El formulario
    conserva el texto ante errores de guardado.
12. En una jornada sin alarmas, cerrar con portador y horas, sin evacuación.
    Se permite. Fechas inexistentes, horas inválidas e inicio posterior a fin
    se rechazan también en borradores.

Verificar además rechazo de cierre sin portador por SQL directo (CHECK).
Las pruebas automatizadas viven en `qa-cp-registro.spec.ts`, bloque CP-024;
CP-025 y CP-066 verifican ahora cierre, mientras CP-065 conserva la regla horaria.

## Aceptación

La ejecución automatizada aprobada representa validación técnica. El nombre y
fecha de quien apruebe funcionalmente deben registrarse después de su revisión;
no se consideran cumplidos por generar este documento.
