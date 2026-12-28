# QA SS-35 / HT-19 - ronda 1 - Elliot_QA
# Comprobaciones que se ESPERA que fallen: documentan los riesgos R-5 (OBS).
mock_provider "aws" {}

# QA - riesgo R-5: produccion sin autoescalado de almacenamiento
run "qa_prod_almacenamiento" {
  command = plan
  variables {
    account_id = "123456789012"
    ambiente   = "prod"
  }
  assert {
    condition     = aws_db_instance.db.max_allocated_storage > aws_db_instance.db.allocated_storage
    error_message = "Produccion no tiene autoescalado de almacenamiento (max_allocated_storage)."
  }
}

# QA - riesgo R-5: produccion sin etiquetas que permitan separar costo por ambiente
run "qa_prod_etiquetas" {
  command = plan
  variables {
    account_id = "123456789012"
    ambiente   = "prod"
  }
  assert {
    condition     = length(aws_db_instance.db.tags) > 0
    error_message = "La base de produccion no lleva etiquetas de ambiente."
  }
}
