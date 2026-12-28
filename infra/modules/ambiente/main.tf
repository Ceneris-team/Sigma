variable "account_id" { type = string }
variable "ambiente" {
  type = string
  validation {
    condition     = contains(["dev", "staging", "prod"], var.ambiente)
    error_message = "Ambiente desconocido."
  }
}
locals {
  prefijo = "sigma-${var.ambiente}"
  prod    = var.ambiente == "prod"
  cidr    = lookup({ dev = "10.20.0.0/16", staging = "10.30.0.0/16", prod = "10.40.0.0/16" }, var.ambiente, null)
}

resource "aws_vpc" "red" {
  cidr_block           = local.cidr
  enable_dns_hostnames = true
  enable_dns_support   = true
  tags                 = { Name = local.prefijo }
}
resource "aws_subnet" "privada" {
  count                   = 2
  vpc_id                  = aws_vpc.red.id
  cidr_block              = cidrsubnet(local.cidr, 8, count.index)
  availability_zone       = ["us-east-1a", "us-east-1b"][count.index]
  map_public_ip_on_launch = false
}
resource "aws_security_group" "app" {
  name   = "${local.prefijo}-app"
  vpc_id = aws_vpc.red.id
}
resource "aws_security_group" "db" {
  name   = "${local.prefijo}-db"
  vpc_id = aws_vpc.red.id
}
resource "aws_vpc_security_group_ingress_rule" "postgres" {
  security_group_id            = aws_security_group.db.id
  referenced_security_group_id = aws_security_group.app.id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}
resource "aws_vpc_security_group_egress_rule" "app" {
  security_group_id            = aws_security_group.app.id
  referenced_security_group_id = aws_security_group.db.id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}
resource "aws_db_subnet_group" "db" {
  name       = local.prefijo
  subnet_ids = aws_subnet.privada[*].id
}
resource "aws_db_instance" "db" {
  identifier                  = local.prefijo
  db_name                     = "sigma_${var.ambiente}"
  engine                      = "postgres"
  engine_version              = "17"
  instance_class              = local.prod ? "db.m6g.large" : "db.t4g.micro"
  allocated_storage           = 20
  storage_type                = "gp3"
  storage_encrypted           = true
  username                    = "sigma_admin"
  manage_master_user_password = true
  publicly_accessible         = false
  db_subnet_group_name        = aws_db_subnet_group.db.name
  vpc_security_group_ids      = [aws_security_group.db.id]
  multi_az                    = local.prod
  backup_retention_period     = local.prod ? 14 : 1
  deletion_protection         = local.prod
  skip_final_snapshot         = !local.prod
  final_snapshot_identifier   = local.prod ? "${local.prefijo}-final" : null
}
module "archivos" {
  source = "../bucket"
  nombre = "sigma-${var.account_id}-${var.ambiente}-archivos"
}
output "recursos" {
  value = {
    red       = aws_vpc.red.id
    subredes  = aws_subnet.privada[*].id
    grupo_app = aws_security_group.app.id
    base      = aws_db_instance.db.identifier
    endpoint  = aws_db_instance.db.endpoint
    bucket    = module.archivos.nombre
  }
}
