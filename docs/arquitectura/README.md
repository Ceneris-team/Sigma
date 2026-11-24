# Arquitectura de SIGMA · HT-14

Vistas de arquitectura de HT-14 (código anterior HU-DOC15). Línea base común:
`2bcd28305b6f89aff0c616dedcc49a4f3deeae52`. Plantilla:
[SIGMA_PlantillaArquitectura_v1.0](../01_Plantillas_y_Estandares/SIGMA_PlantillaArquitectura_v1.0.md).

| Subtarea | Catálogo (declarado) | Documento |
|---|---|---|
| SIG-254 | #63 | [Modelo conceptual multi-tenant](SIGMA_ModeloConceptual_v1.0.md) |
| SIG-255 | #64 | [Mapa de integraciones](SIGMA_MapaIntegraciones_v1.0.md) |
| SIG-256 | #65 | [Modelo de autenticación y autorización](SIGMA_ModeloAuthNAuthZ_v1.0.md) |
| SIG-257 | #66 | [DFD y datos sensibles](SIGMA_DFDDatosSensibles_v1.0.md) |
| HT-52-T02 | #61 | [Diagramas de secuencia de los flujos críticos](SIGMA_DiagramasSecuencia_v1.0.md) (enlazados con la suite E2E de `e2e/`) |

SIG-844 (validación de criterios, evidencias y defectos) la ejecuta QA por separado.

## Hallazgos

| ID | Hallazgo | Estado | Documento |
|---|---|---|---|
| I-01 / A-03 / F-08 | `POST /ausencias/sync` buscaba el DNI sin filtrar por organización. | **Corregido**: `programaCodigo` opcional, 409 si el DNI es ambiguo, `idExternoRrhh` por trabajador. | Mapa de integraciones |
| B-02 | `gas_archivos_originales` y `retencion_*` sin `tenant_id`. | **Corregido**: migración 0126 (aplicada en local; falta producción). | Modelo conceptual |
| F-10 | Documentos de ausencias y habilitaciones sin descarga autorizada. | **Corregido** en descarga (`personal:editar` + organización activa). La carga no existe porque el módulo se retiró (0103): decisión de Producto. | DFD |
| A-01 | RLS no implementado (ADR-001 propuesto). | **Implementado en código** por HT-21 ([ADR-006](../adr/SIGMA_ADR006RLSTenant_v1.0.md)): migraciones 0127 y 0128, sin desplegar en producción. | AuthN/AuthZ |
| A-02 | SSO no implementado. | Abierto: alcance de RF-72 / SIG-143. | AuthN/AuthZ |

## Observaciones

- **OBS-HT14-01** · El catálogo de entregables y la plantilla oficial no se han recibido:
  la carpeta `docs/arquitectura`, el prefijo `SIGMA` y los números #63–66 son
  organización local, pendiente de cotejo con el CSV original.

## SAD consolidado — HT-93

[SIGMA_SAD_v1.0](SIGMA_SAD_v1.0.md) reúne contexto, vistas, stack, calidad,
ADRs y deuda sobre el commit ac8725fe y las huellas del árbol local inspeccionado.
No reemplaza las líneas base históricas anteriores ni acredita producción.
CA4 (S1/fases/final) y el cotejo del catálogo #51–53 siguen pendientes.
