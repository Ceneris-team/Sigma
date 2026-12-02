# SS-34 · HT-18 · Respaldos con PITR: diseño y ensayo · 01/12/2026

**Hecho (sin tocar producción):**
- SS-110 (T02): metas de recuperación y diseño de respaldo en `docs/runbooks/respaldos-ht18.md` (RPO ≤ 900 s, RTO ≤ 14 400 s, del SAD).
- SS-111 (T03, parte local): `scripts/respaldos/ensayo-pitr.sh` restaura a un punto en el tiempo en un clúster desechable.
  Resultado (`ensayo-pitr_resultado.txt`): recupera lo anterior al momento objetivo, **no** lo posterior, RTO 8,3 s, 0 fallas.

**Pendiente (necesita a Fabio / AWS):** SS-109 (T01) activar `archive_mode` y el archivado cifrado en otra región en el servidor, y repetir la restauración allí.

El ensayo es local y pequeño (22 MB); no sustituye la prueba en producción. El RPO de peor caso es `archive_timeout`.
