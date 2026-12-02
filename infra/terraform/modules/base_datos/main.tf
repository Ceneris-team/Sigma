# PostgreSQL administrado (HT-19-T03). En producción multi_az = true crea una
# réplica de reserva en otra zona y la conmutación es automática (failover).
# La contraseña la genera y guarda AWS en Secrets Manager: no pasa por el
# código ni por el estado de Terraform en texto.

resource "aws_db_subnet_group" "esta" {
  name       = "sigma-${var.ambiente}"
  subnet_ids = var.subredes_privadas
}

resource "aws_db_parameter_group" "esta" {
  name   = "sigma-${var.ambiente}-pg${var.version_motor}"
  family = "postgres${var.version_motor}"

  parameter {
    name  = "rds.force_ssl"
    value = "1"
  }
}

resource "aws_db_instance" "esta" {
  identifier     = "sigma-${var.ambiente}"
  engine         = "postgres"
  engine_version = var.version_motor
  instance_class = var.clase_instancia

  db_name  = "sigma_db"
  username = "sigma_admin"

  manage_master_user_password = true

  allocated_storage     = var.almacenamiento_gb
  max_allocated_storage = var.almacenamiento_maximo_gb
  storage_type          = "gp3"
  storage_encrypted     = true

  multi_az               = var.multi_az
  db_subnet_group_name   = aws_db_subnet_group.esta.name
  vpc_security_group_ids = [var.sg_bd_id]
  parameter_group_name   = aws_db_parameter_group.esta.name
  publicly_accessible    = false

  backup_retention_period         = var.retencion_respaldos_dias
  copy_tags_to_snapshot           = true
  enabled_cloudwatch_logs_exports = ["postgresql"]
  auto_minor_version_upgrade      = true

  deletion_protection       = var.proteccion_borrado
  skip_final_snapshot       = !var.proteccion_borrado
  final_snapshot_identifier = var.proteccion_borrado ? "sigma-${var.ambiente}-final" : null
}
