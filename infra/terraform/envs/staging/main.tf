# Ambiente staging de Sigma (HT-19). Los tres ambientes usan los mismos módulos
# y solo cambian los valores de este archivo.

terraform {
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.80"
    }
  }

  # Estado remoto con bloqueo (HT-19-T04). El backend no admite variables, por
  # eso el bucket va escrito. use_lockfile crea un archivo de bloqueo en S3 y
  # evita que dos personas apliquen cambios a la vez. El bucket se crea una sola
  # vez con ../../bootstrap.
  backend "s3" {
    bucket       = "ceneris-sigma-tfstate"
    key          = "staging/terraform.tfstate"
    region       = "us-east-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region = "us-east-1"

  default_tags {
    tags = {
      Proyecto = "sigma"
      Ambiente = "staging"
      Gestion  = "terraform"
    }
  }
}

module "red" {
  source   = "../../modules/red"
  ambiente = "staging"
  # Rango propio: los ambientes nunca comparten red.
  cidr_vpc = "10.20.0.0/16"
  zonas    = ["us-east-1a", "us-east-1b"]
}

module "base_datos" {
  source                   = "../../modules/base_datos"
  ambiente                 = "staging"
  subredes_privadas        = module.red.subredes_privadas
  sg_bd_id                 = module.red.sg_bd_id
  multi_az                 = false
  clase_instancia          = "db.t4g.small"
  almacenamiento_gb        = 20
  retencion_respaldos_dias = 7
  proteccion_borrado       = false
}

module "almacenamiento" {
  source   = "../../modules/almacenamiento"
  ambiente = "staging"
}

output "base_datos_endpoint" {
  value = module.base_datos.endpoint
}

output "base_datos_multi_az" {
  value = module.base_datos.multi_az
}

output "bucket_archivos" {
  value = module.almacenamiento.bucket
}
