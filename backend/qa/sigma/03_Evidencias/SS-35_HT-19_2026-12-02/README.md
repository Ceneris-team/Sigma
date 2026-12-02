# SS-35 · HT-19 — Infraestructura como código (Terraform)

Fecha: 2026-12-02. Alcance: código en `infra/terraform/` y workflow `terraform.yml`. **No se aplicó nada en AWS**; se validó sin conectarse.

Herramientas: Terraform 1.10.5 (hash SHA-256 verificado contra HashiCorp), proveedor hashicorp/aws 5.100.0.

| Verificación | Resultado |
|---|---|
| `terraform fmt -check -recursive` | Correcto |
| `terraform validate` en bootstrap, dev, staging y prod | Correcto en las 4 carpetas |
| `terraform plan` sin credenciales reales (`plan_dev.txt`, `plan_staging.txt`, `plan_prod.txt`) | Los 3 ambientes planean los mismos 19 recursos (reproducibles) |
| Separación (T02) | Redes 10.10 / 10.20 / 10.30; BD y bucket propios por ambiente; la BD solo acepta al grupo de la aplicación de su ambiente |
| Alta disponibilidad (T03) | Solo prod: `multi_az = true`, `deletion_protection = true`, respaldos 14 días |
| Estado remoto con bloqueo (T04) | Backend S3 con `use_lockfile = true`; `bootstrap/` crea el bucket del estado |

Pendiente de DevSecOps: aprobar el costo de RDS, dar permisos y aplicar (`terraform apply`); la prueba de conmutación (failover) y la recreación de un ambiente se hacen al aplicar. El plan de pruebas de QA (SS-263) las cubre.
