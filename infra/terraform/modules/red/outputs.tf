output "vpc_id" {
  value = aws_vpc.esta.id
}

output "subredes_privadas" {
  value = aws_subnet.privada[*].id
}

output "subredes_publicas" {
  value = aws_subnet.publica[*].id
}

output "sg_app_id" {
  value = aws_security_group.app.id
}

output "sg_bd_id" {
  value = aws_security_group.bd.id
}
