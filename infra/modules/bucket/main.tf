terraform {
  required_version = ">= 1.11.4, < 2.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "5.100.0"
    }
  }
}

variable "nombre" { type = string }
resource "aws_s3_bucket" "privado" {
  bucket        = var.nombre
  force_destroy = false
  lifecycle { prevent_destroy = true }
}
resource "aws_s3_bucket_public_access_block" "privado" {
  bucket                  = aws_s3_bucket.privado.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_versioning" "privado" {
  bucket = aws_s3_bucket.privado.id
  versioning_configuration { status = "Enabled" }
}
resource "aws_s3_bucket_server_side_encryption_configuration" "privado" {
  bucket = aws_s3_bucket.privado.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}
output "nombre" { value = aws_s3_bucket.privado.bucket }
