# ADR-001 · Aislamiento por programa y evolución hacia RLS

Versión: 1.0. Fecha: 2026-10-27. Historia: HT-28 / SIG-38.
Estado de decisión: **propuesta, pendiente de aprobación de arquitectura**.
**Sustituida por [ADR-006](SIGMA_ADR006RLSTenant_v1.0.md)** (HT-21, 2026-11-16), que
la implementa. Desde HT-20 el aislamiento es obligatorio y `TENANCY_ESTRICTA`
ya no habilita el modo compartido. El resto del documento describe la línea
base auditada en HT-28.
Implementación: filtros y contexto en la aplicación; RLS no identificado en el código inspeccionado.
Revisión: Arquitecto de Software y responsable de base de datos, por confirmar.
Línea base: `4409cb1d542d1a27a7dc9ed3e089ff1d9c61ada8`.
Plantilla: [plantilla local provisional](../01_Plantillas_y_Estandares/SIGMA_PlantillaADR_v1.0.md).

## Contexto

Las entidades se aíslan por programa mediante el contexto de petición y consultas
que filtran `programa_id`. `ProgramaContextoMiddleware` verifica el JWT; el owner
puede elegir espacio por cabecera y los demás usan el programa del token.
`filtroPrograma` conserva un modo histórico compartido cuando `TENANCY_ESTRICTA`
está apagada; activada exige igualdad de programa y falla cerrado sin contexto.
Hay también consultas con igualdad explícita, como las de gases.

No se encontraron instrucciones `CREATE POLICY`, `ENABLE ROW LEVEL SECURITY`
ni `FORCE ROW LEVEL SECURITY` en `backend/src` y `backend/drizzle` de esta línea
base. No se inspeccionaron roles, políticas ni variables de una base desplegada.
No se puede afirmar que la protección actual esté aplicada por PostgreSQL.

Existen dos accesos a PostgreSQL: el proveedor inyectado basado en `postgres`
y el cliente global basado en `pg.Pool`. El contexto de AsyncLocalStorage no se
convierte automáticamente en contexto de sesión de ninguna de esas conexiones.

## Opciones

1. Mantener únicamente filtros de aplicación. Reutiliza el diseño existente,
   pero cada consulta o proceso nuevo puede omitir un filtro.
2. Añadir RLS como defensa adicional. Requiere definir propiedad de todas las
   filas, roles de conexión, contexto por transacción y un protocolo común para
   ambos pools y los procesos fuera de una petición.
3. Separar esquema o base por programa. Aumenta el aislamiento operativo, pero
   multiplica migraciones, conexiones, respaldos y operaciones transversales.

Esta comparación se reconstruye para HT-28; no acredita una evaluación histórica.

## Decisión

Proponer la opción 2 conservando la autorización de aplicación. Antes de
implementarla, inventariar tablas y filas históricas compartidas y validar el
tratamiento de catálogos globales, owner, tareas programadas y migraciones.

El prototipo deberá establecer el programa con alcance de transacción, nunca
dejarlo persistente en una conexión reutilizada, y usar un rol de aplicación
que no eluda las políticas. Debe comprobarse cómo afecta la propiedad de las
tablas y si corresponde forzar las políticas. El trabajo transversal requiere
un acceso operativo explícito, limitado y auditable, separado del acceso normal.

No se incorpora RLS ni se activa `TENANCY_ESTRICTA` con este documento. Tampoco
se declara que el modo histórico sea apto para todos los entornos multiempresa.

## Consecuencias

- Se reduce la dependencia de que cada consulta recuerde el filtro, si el diseño
  se implementa y verifica correctamente.
- Se mantienen JWT, permisos y módulo habilitado: RLS no sustituye esas reglas.
- Hay coste de migrar propiedad de datos y adaptar transacciones en ambos clientes.
- Un contexto incorrecto puede ocultar datos legítimos; un rol privilegiado puede
  anular la protección esperada. Ambas situaciones exigen pruebas explícitas.
- Hasta aprobar y ejecutar el cambio continúan las deudas DT-004 y DT-005 del
  [registro](../deuda-tecnica/SIGMA_RegistroDeudaTecnica_v1.0.md).

## Evidencia y límites

- [Contexto, filtros y bandera](../../backend/src/common/programa-contexto.ts):
  `programaActual`, `filtroPrograma`, `programaIdParaNuevo`.
- [Resolución del programa](../../backend/src/modules/programas/programa-contexto.middleware.ts): `resolver`.
- [Proveedor PostgreSQL](../../backend/src/db/drizzle.module.ts) y
  [cliente global](../../backend/src/db/client.ts).
- [Control de módulos](../../backend/src/common/guards/modulo-activo.guard.ts).

## Verificación y revisión

Antes de aceptar: probar dos programas con identificadores cruzados; contexto
ausente; lecturas y escrituras; reutilización de conexiones A→B; rollback;
owner; procesos programados y los dos pools. Verificar permisos reales del rol
de aplicación en una base de prueba. Revisar al modificar la estrategia de
tenencia, incorporar un nuevo cliente de BD o habilitar otro programa real.
