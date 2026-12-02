output "endpoint" {
  value = aws_db_instance.esta.address
}

output "multi_az" {
  value = aws_db_instance.esta.multi_az
}

output "secreto_contrasena_arn" {
  description = "Secreto de AWS con la contraseña del usuario administrador."
  value       = aws_db_instance.esta.master_user_secret[0].secret_arn
}
