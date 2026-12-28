terraform {
  required_version = ">= 1.11.4, < 2.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "5.100.0"
    }
  }
}
variable "account_id" {
  type = string
  validation {
    condition     = can(regex("^[0-9]{12}$", var.account_id))
    error_message = "Indica la cuenta AWS de destino."
  }
}
provider "aws" {
  region              = "us-east-1"
  allowed_account_ids = [var.account_id]
}

module "estado" {
  source = "../modules/bucket"
  nombre = "sigma-${var.account_id}-tfstate"
}
output "bucket" { value = module.estado.nombre }
