variable "ambiente" {
  description = "Nombre del ambiente: dev, staging o prod."
  type        = string
}

variable "cidr_vpc" {
  description = "Rango de la red del ambiente. Debe ser distinto en cada ambiente para que nunca se solapen."
  type        = string
}

variable "zonas" {
  description = "Dos zonas de disponibilidad. La base de datos con alta disponibilidad necesita dos."
  type        = list(string)

  validation {
    condition     = length(var.zonas) == 2
    error_message = "Se necesitan exactamente dos zonas de disponibilidad."
  }
}
