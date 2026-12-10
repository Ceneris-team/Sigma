# SS-34 · SS-111 · CP-205 · Simulacro de RPO y RTO · 03/12/2026

QA (ronda 1, 02/12) pidió registrar la hora del incidente simulado, el último punto recuperado y la hora en que el servicio volvió a operar.

| Dato | Valor (UTC) |
|---|---|
| Incidente simulado | 21:11:50 |
| Último dato escrito antes del incidente | 21:11:40.4 |
| Último punto recuperado desde S3 | 21:09:39.8 |
| Copia disponible | 21:12:10 |
| **RPO** | **130 s** (meta ≤ 900 s) |
| **RTO** | **20 s** (meta ≤ 14400 s) |

- La carga se simuló con una tabla de marcas en la base `postgres` (no en `sigma_db`), borrada al terminar.
- El RTO es el de la base; no incluye detectar el incidente ni apuntar la aplicación a la copia (pasos manuales de minutos).
- Cambios: `scripts/respaldos/restaurar-prueba-s3.sh` imprime inicio, disponibilidad y último punto (`SQL_PUNTO`); el runbook documenta el simulacro.
- Credencial temporal de lectura creada para el simulacro y borrada: perfil del servidor (0 restantes) y usuario/política de IAM. Archivado sin fallas (`failed_count = 0`).

Archivos: `salida_simulacro_lightsail.txt` (salida completa y limpieza), `SS-34_simulacro.patch`.
