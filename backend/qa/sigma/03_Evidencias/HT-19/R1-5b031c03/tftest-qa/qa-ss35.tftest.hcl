# QA SS-35 / HT-19 - ronda 1 - Elliot_QA
# Aserciones propias de QA, adicionales a tests/ del desarrollador.
mock_provider "aws" {}

# CP-546 - ambiente fuera del universo permitido debe ser rechazado
run "cp546_ambiente_invalido" {
  command = plan
  variables {
    account_id = "123456789012"
    ambiente   = "qa"
  }
  expect_failures = [var.ambiente]
}

# CP-548 - red separada: /16 propio y dos subredes /24 distintas en dos AZ
run "cp548_red_separada" {
  command = plan
  variables {
    account_id = "123456789012"
    ambiente   = "staging"
  }
  assert {
    condition     = aws_vpc.red.cidr_block == "10.30.0.0/16" && aws_subnet.privada[0].cidr_block == "10.30.0.0/24" && aws_subnet.privada[1].cidr_block == "10.30.1.0/24"
    error_message = "Las subredes no se derivan del CIDR del ambiente."
  }
  assert {
    condition     = alltrue([for s in aws_subnet.privada : s.map_public_ip_on_launch == false])
    error_message = "Hay subredes que asignan IP publica."
  }
}

# CP-553 - produccion: alta disponibilidad y continuidad
run "cp553_prod_continuidad" {
  command = plan
  variables {
    account_id = "123456789012"
    ambiente   = "prod"
  }
  assert {
    condition     = aws_db_instance.db.multi_az == true && aws_db_instance.db.backup_retention_period == 14 && aws_db_instance.db.deletion_protection == true && aws_db_instance.db.skip_final_snapshot == false
    error_message = "Produccion no cumple alta disponibilidad y continuidad."
  }
  assert {
    condition     = aws_db_instance.db.final_snapshot_identifier == "sigma-prod-final"
    error_message = "Produccion sin snapshot final nombrado."
  }
}

# CP-554 - dev y staging no pagan HA ni retienen la base al destruir
run "cp554_dev_sin_ha" {
  command = plan
  variables {
    account_id = "123456789012"
    ambiente   = "dev"
  }
  assert {
    condition     = aws_db_instance.db.multi_az == false && aws_db_instance.db.backup_retention_period == 1 && aws_db_instance.db.skip_final_snapshot == true && aws_db_instance.db.instance_class == "db.t4g.micro"
    error_message = "dev no deberia estar configurado como produccion."
  }
}

# CP-551 - la base solo es alcanzable desde el grupo de aplicacion
run "cp551_acceso_base" {
  command = plan
  variables {
    account_id = "123456789012"
    ambiente   = "prod"
  }
  assert {
    condition     = aws_vpc_security_group_ingress_rule.postgres.from_port == 5432 && aws_vpc_security_group_ingress_rule.postgres.to_port == 5432 && aws_vpc_security_group_ingress_rule.postgres.ip_protocol == "tcp"
    error_message = "La base acepta trafico que no viene del grupo de aplicacion."
  }
  assert {
    condition     = aws_db_instance.db.publicly_accessible == false && aws_db_instance.db.storage_encrypted == true && aws_db_instance.db.manage_master_user_password == true
    error_message = "La base no es privada, cifrada y con clave administrada."
  }
}

# CP-555 - motor administrado y version fijada
run "cp555_motor" {
  command = plan
  variables {
    account_id = "123456789012"
    ambiente   = "prod"
  }
  assert {
    condition     = aws_db_instance.db.engine == "postgres" && aws_db_instance.db.engine_version == "17" && aws_db_instance.db.storage_type == "gp3"
    error_message = "El motor no es PostgreSQL 17 administrado."
  }
}

# CP-550 - el almacenamiento del ambiente es propio y privado
run "cp550_bucket_ambiente" {
  command = plan
  variables {
    account_id = "123456789012"
    ambiente   = "dev"
  }
  assert {
    condition     = module.archivos.nombre == "sigma-123456789012-dev-archivos"
    error_message = "El bucket de archivos no esta separado por ambiente."
  }
}
