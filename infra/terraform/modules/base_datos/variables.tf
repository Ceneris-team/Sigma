variable "ambiente" {
  type = string
}

variable "subredes_privadas" {
  description = "Subredes privadas (dos zonas) donde vive la base de datos."
  type        = list(string)
}

variable "sg_bd_id" {
  description = "Grupo de seguridad que solo acepta a la aplicacion."
  type        = string
}

variable "multi_az" {
  description = "Alta disponibilidad: una copia de reserva en otra zona que toma el control sola (solo producción)."
  type        = bool
  default     = false
}

variable "clase_instancia" {
  type    = string
  default = "db.t4g.micro"
}

variable "almacenamiento_gb" {
  type    = number
  default = 20
}

variable "almacenamiento_maximo_gb" {
  description = "Tope al que puede crecer solo el disco."
  type        = number
  default     = 100
}

variable "retencion_respaldos_dias" {
  type    = number
  default = 7
}

variable "proteccion_borrado" {
  description = "Impide borrar la base por error (y obliga a una copia final)."
  type        = bool
  default     = false
}

variable "version_motor" {
  description = "Versión mayor de PostgreSQL. Producción hoy usa la 14."
  type        = string
  default     = "14"
}
