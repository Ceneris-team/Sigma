mock_provider "aws" {}
run "dev" {
  command = plan
  variables {
    account_id = "123456789012"
    ambiente   = "dev"
  }
  assert {
    condition     = aws_vpc.red.cidr_block == "10.20.0.0/16" && module.archivos.nombre == "sigma-123456789012-dev-archivos" && aws_db_instance.db.db_name == "sigma_dev"
    error_message = "Se mezclan recursos de ambientes."
  }
  assert {
    condition     = aws_db_instance.db.engine == "postgres" && aws_db_instance.db.multi_az == false && aws_db_instance.db.deletion_protection == false && length(distinct(aws_subnet.privada[*].availability_zone)) == 2
    error_message = "Configuración de disponibilidad incorrecta."
  }
  assert {
    condition     = !aws_db_instance.db.publicly_accessible && aws_db_instance.db.storage_encrypted && aws_db_instance.db.manage_master_user_password && aws_vpc_security_group_ingress_rule.postgres.to_port == 5432
    error_message = "PostgreSQL debe ser privado y cifrado."
  }
}
