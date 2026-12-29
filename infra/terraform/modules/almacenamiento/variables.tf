variable "ambiente" {
  type = string
}

variable "prefijo" {
  description = "Prefijo global único para el nombre del bucket."
  type        = string
  default     = "ceneris-sigma"
}
