# Bucket del estado remoto de Terraform (HT-19-T04). Se aplica UNA sola vez, con
# estado local, antes que cualquier ambiente. Es lo único que Terraform no puede
# crear con su propio estado remoto (el huevo y la gallina).

terraform {
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.80"
    }
  }
}

provider "aws" {
  region = "us-east-1"

  default_tags {
    tags = {
      Proyecto = "sigma"
      Gestion  = "terraform"
    }
  }
}

resource "aws_s3_bucket" "estado" {
  bucket = "ceneris-sigma-tfstate"

  # El estado describe toda la infraestructura: no se borra por accidente.
  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_public_access_block" "estado" {
  bucket                  = aws_s3_bucket.estado.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "estado" {
  bucket = aws_s3_bucket.estado.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "estado" {
  bucket = aws_s3_bucket.estado.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

output "bucket_estado" {
  value = aws_s3_bucket.estado.bucket
}
