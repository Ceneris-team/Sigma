# SS-44 · Corrección de SS-276 (DEF-27) y SS-277 (DEF-28) · 01/12/2026

Base: develop `d5a41f8e`. Ambiente: local, PostgreSQL 18 desechable, API como `sigma_app` (RLS), web de develop en Edge.

## SS-276 · DEF-27 · invitación aceptada en una organización suspendida
**Causa:** `invitaciones.service.ts` solo excluía `estado = 'inactivo'`; la suspensión vive en `suspendida_en` (0133).
**Corrección:** `consultar`, `aceptar` y `emitir`/`reenviar` rechazan una organización suspendida.
**Hallazgo adicional:** `POST /auth/invitaciones/consultar` corría sin contexto de tenant y, con RLS, respondía 400 a toda invitación (la página del enlace nunca mostraba la invitación). Ahora ubica el token como plataforma y consulta con el tenant de la invitación, igual que `aceptar`.

| Caso | develop (antes) | Con la corrección |
|---|---|---|
| F27-1 Consultar con B activa | ❌ 400 | ✅ 200 |
| F27-3 Consultar con B suspendida | 400 | ✅ 400 |
| F27-4 **CP-240** Aceptar con B suspendida | ❌ 204, crea la cuenta y gasta la invitación | ✅ 400, sin cuenta, invitación intacta |
| F27-5 Emitir con B suspendida | ❌ se intenta enviar (503 por correo local) | ✅ 400 «mientras esté suspendida» |
| F27-7 Reactivada, la misma invitación se acepta | ❌ 400 (ya estaba gastada) | ✅ 204 |
| F27-8 La cuenta nueva entra | 200 | ✅ 200 |

## SS-277 · DEF-28 · «Basico» sin tilde
**Corrección:** `etiquetaPlan()` usa un mapa (basico → Básico, estandar → Estándar, profesional → Profesional). Lo usan la tabla, el filtro, el diálogo, la auditoría y el aviso del MRR.
**CP-237:** filtro, tabla y diálogo muestran «Básico»; ningún «Basico» en la pantalla (4/4, capturas).

## Regresión
Jest de usuarios, organizaciones y auth: 86 pasan, 0 fallan. `tsc` del frontend: 0 errores; backend: los mismos 15 errores previos en specs ajenos. ESLint sin hallazgos.
