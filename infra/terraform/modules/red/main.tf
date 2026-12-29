# Red de un ambiente (HT-19-T02): una VPC propia, subredes públicas para la
# aplicación y subredes privadas para la base de datos. No hay NAT ni
# conexiones entre ambientes: cada VPC es independiente.

resource "aws_vpc" "esta" {
  cidr_block           = var.cidr_vpc
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = { Name = "sigma-${var.ambiente}" }
}

resource "aws_internet_gateway" "esta" {
  vpc_id = aws_vpc.esta.id
  tags   = { Name = "sigma-${var.ambiente}" }
}

resource "aws_subnet" "publica" {
  count                   = 2
  vpc_id                  = aws_vpc.esta.id
  availability_zone       = var.zonas[count.index]
  cidr_block              = cidrsubnet(var.cidr_vpc, 8, count.index)
  map_public_ip_on_launch = true
  tags                    = { Name = "sigma-${var.ambiente}-publica-${count.index + 1}" }
}

resource "aws_subnet" "privada" {
  count             = 2
  vpc_id            = aws_vpc.esta.id
  availability_zone = var.zonas[count.index]
  cidr_block        = cidrsubnet(var.cidr_vpc, 8, count.index + 10)
  tags              = { Name = "sigma-${var.ambiente}-privada-${count.index + 1}" }
}

resource "aws_route_table" "publica" {
  vpc_id = aws_vpc.esta.id
  tags   = { Name = "sigma-${var.ambiente}-publica" }

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.esta.id
  }
}

resource "aws_route_table_association" "publica" {
  count          = 2
  subnet_id      = aws_subnet.publica[count.index].id
  route_table_id = aws_route_table.publica.id
}

# La subred privada usa la tabla de rutas principal de la VPC, que solo enruta
# dentro de la propia red: no sale a internet.

resource "aws_security_group" "app" {
  name        = "sigma-${var.ambiente}-app"
  description = "Servidores de la aplicacion de ${var.ambiente}"
  vpc_id      = aws_vpc.esta.id

  ingress {
    description = "HTTPS"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    description = "Salida libre"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "bd" {
  name        = "sigma-${var.ambiente}-bd"
  description = "PostgreSQL de ${var.ambiente}: solo acepta a la aplicacion de su ambiente"
  vpc_id      = aws_vpc.esta.id

  ingress {
    description     = "PostgreSQL desde la aplicacion"
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.app.id]
  }
}
