# Infraestructura como código (HT-19 · SS-35)

Terraform describe la infraestructura de AWS de Sigma en archivos, para crearla igual cuantas veces haga falta. Esta carpeta es el código de **desarrollo, staging y producción**. **Escribirlo y validarlo no toca AWS**; lo que crea recursos de verdad es `terraform apply`, y solo se corre con la autorización de DevSecOps (ver «Antes de aplicar»).

## Qué define

| Criterio de HT-19 | Dónde |
|---|---|
| Tres ambientes con Terraform (T01) | `envs/dev`, `envs/staging`, `envs/prod`: los mismos módulos con otros valores |
| Red, BD y almacenamiento separados (T02) | Una VPC por ambiente con rango propio (`10.10`, `10.20`, `10.30`), una base de datos y un bucket por ambiente; la BD solo acepta a la aplicación de su propio ambiente |
| PostgreSQL administrado con alta disponibilidad en producción (T03) | `modules/base_datos`: RDS PostgreSQL 14, cifrado, SSL obligatorio; `multi_az = true` solo en prod |
| Estado remoto con bloqueo y ambientes reproducibles (T04) | Estado en S3 con `use_lockfile`; `bootstrap/` crea ese bucket |

```
infra/terraform/
  bootstrap/            bucket del estado (se aplica una sola vez, con estado local)
  modules/red/          VPC, subredes públicas y privadas, grupos de seguridad
  modules/base_datos/   RDS PostgreSQL (alta disponibilidad con multi_az)
  modules/almacenamiento/  bucket privado, cifrado y con versiones
  envs/{dev,staging,prod}/ cada ambiente
```

| | dev | staging | prod |
|---|---|---|---|
| Red | 10.10.0.0/16 | 10.20.0.0/16 | 10.30.0.0/16 |
| Instancia de BD | db.t4g.micro | db.t4g.small | db.t4g.medium |
| Alta disponibilidad (multi_az) | no | no | **sí** |
| Protección contra borrado | no | no | **sí** (con copia final) |
| Respaldos automáticos | 1 día | 7 días | 14 días |

## Resultado de la validación (02/12/2026, sin conectarse a AWS)

- Terraform 1.10.5, proveedor `hashicorp/aws` 5.100.0.
- `terraform fmt -check` y `terraform validate`: correctos en `bootstrap` y en los tres ambientes.
- `terraform plan` sin credenciales reales: los tres ambientes planean **los mismos 19 recursos** (reproducibilidad); solo prod con `multi_az = true`, `deletion_protection = true` y 14 días de respaldos.
- CI: `.github/workflows/terraform.yml` repite `fmt` y `validate` en cada PR que toque `infra/`.

## Antes de aplicar (lo decide DevSecOps)

1. **Costo:** RDS cuesta mientras exista, y Multi-AZ duplica la instancia. Aplicar `staging` y `prod` por completo es un gasto mensual nuevo que hay que aprobar. Este código no estima el precio.
2. **Permisos:** quien aplica necesita permisos para crear VPC, RDS, S3 y Secrets Manager. El usuario `sigma-respaldos` solo escribe en su bucket y no sirve.
3. **Producción de hoy no cambia:** Sigma corre en un servidor Lightsail con PostgreSQL dentro. Este código crea la infraestructura nueva **al lado**; mover la aplicación a ella (y migrar los datos) es un trabajo aparte.
4. La contraseña del administrador de la BD la genera AWS y queda en Secrets Manager (`secreto_contrasena_arn`); nunca en el código.

## Cómo aplicarlo

Una sola vez, el bucket del estado:

```bash
cd infra/terraform/bootstrap
terraform init
terraform apply
```

Luego cada ambiente (empezar por `dev`):

```bash
cd infra/terraform/envs/dev
terraform init
terraform plan -out tfplan
terraform apply tfplan
```

El estado queda en `s3://ceneris-sigma-tfstate/<ambiente>/terraform.tfstate`. Si dos personas lanzan `apply` a la vez, la segunda recibe un error de bloqueo y espera.

## Verificar que un ambiente se reproduce (T04)

1. Aplicar `dev`. 2. Borrarlo con `terraform destroy`. 3. Aplicarlo otra vez. El segundo `apply` debe crear los mismos 19 recursos. No usar `destroy` en `prod`: tiene protección contra borrado.

## Probar la conmutación (failover) en producción

Solo en una ventana autorizada: en la consola de RDS, `sigma-prod` → Acciones → *Reiniciar* con «Reiniciar con conmutación por error». La zona de la base cambia y el endpoint sigue siendo el mismo.

## Qué falta (fuera de este PR)

- Conectar la aplicación a la RDS nueva y migrar los datos desde el PostgreSQL de Lightsail.
- Alarmas de CloudWatch y aplicar los ambientes (necesitan autorización de costo y permisos).
- Un VPC peering o una VPN solo si algún día los ambientes deben comunicarse; hoy no se conectan.
