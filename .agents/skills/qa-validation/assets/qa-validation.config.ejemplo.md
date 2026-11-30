# qa-validation.config.md (copiar a la raíz del repo y editar)

Precedencia: invocación > este archivo > valores por defecto de la skill.

```yaml
sello: "Creado por Elliot_QA | Aseguramiento de Calidad"
responsable_qa: "Elliot_QA"
rama_integracion: "develop"      # vacío = autodetectar
reintentos_flaky: 3
raiz_qa: "backend/qa/"
alcance: ""                      # vacío = por tablero (SIG → sigma, MIN → minsur)
tableros:
  SIG: sigma
  MIN: minsur
estados_jira: ["Por hacer", "Revisión", "En curso", "En testeo", "Bloqueado", "Listo", "Terminado"]
nivel: ""                        # vacío = por SP (1–2 Ligero, 3–5 Estándar, 8–13 Completo)
sprint: ""
```
