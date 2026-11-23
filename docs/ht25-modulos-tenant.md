# HT-25 · Flags por tenant y plan

SIG-282, SIG-283 y SIG-284 · 2026-11-23.

## Regla

El catálogo sigue siendo `modulos`; no hay otra lista de módulos en el navegador.
Los flags de cada espacio siguen en `programa_modulos`.
El contrato por tenant y plan se guarda en
`organizaciones.configuracion.modulosPorPlan[plan]`, usando el plan contratado
en `organizaciones.plan`. Una política pertenece a una organización; no redefine
el contrato de todas las organizaciones que tengan el mismo nombre de plan.

El permiso efectivo es la intersección de:
módulo encendido en el espacio + módulo permitido para el plan de su organización
+ dependencias disponibles + permisos y visibilidad del rol.
Los módulos base del catálogo no pueden retirarse del contrato.
Los controles de permisos específicos del endpoint se conservan.

Sin la propiedad `modulosPorPlan`, los tenants anteriores conservan sus flags:
no se inventan restricciones comerciales ni se apaga su operación.
Al guardar desde el panel queda una lista explícita. Desde ese momento, cambiar
a un plan sin entrada en esa política no concede módulos opcionales.
Una política malformada tampoco concede módulos opcionales.
Configurar el contrato explícito es parte de la puesta en marcha de cada tenant.

## Backoffice

En Detalles del proyecto, el owner dispone de “Módulos por tenant y plan”.
Puede seleccionar uno de los planes ya configurados en la plataforma y guardar
sus módulos. Esto no cambia el plan contratado ni sus cupos de usuarios.
La lista se valida contra el catálogo, los módulos base y sus dependencias.
La selección comercial concreta debe ser la acordada para cada tenant.

- `GET /configuracion-espacio/:codigo/politica-modulos`: owner o administrador
  del espacio. Devuelve plan actual, listas por plan y módulos efectivos.
- `PUT /configuracion-espacio/:codigo/politica-modulos`: solo owner.
  Recibe `{ plan, permitidos: string[] }`.
- Los endpoints existentes de flags del espacio permanecen disponibles:
  `PATCH :codigo/modulos/:clave` y `PUT :codigo/modulos`.
  Activar un módulo nuevo fuera del contrato devuelve 403.
- Guardar el contrato registra actor, plan, valores anteriores y posteriores
  en `auditoria_acciones`, dentro de la misma transacción.
- Actualizar un plan bloquea la fila de organización y conserva el resto de
  su configuración. No borra los flags del espacio: al ampliar un contrato
  vuelven a evaluarse junto con sus dependencias.

El backoffice solo ofrece los módulos vigentes del catálogo. “Personal” incluye
EMOs; los endpoints compartidos conservan su regla de acceso por cualquiera de
los módulos declarados. La migración 0104 retiró Comercial; esta entrega no
recrea funcionalidades retiradas ni inventa un módulo SAP.

## Aplicación sin desplegar

El guard global y la navegación consultan el mismo evaluador.
No se cachean los módulos efectivos de autorización: la siguiente petición,
también desde otro proceso backend, consulta el estado persistido.
Un endpoint con módulo requerido sin contexto de espacio devuelve 403 para
evitar eludir la comprobación omitiendo el tenant.

Al guardar un flag o contrato, el menú montado se vuelve a pedir y sus
suscriptores reciben el cambio. Una respuesta antigua en curso no puede
sobrescribir la configuración nueva.
Otras pestañas/sesiones online revisan al recuperar foco y cada 15 segundos
mientras son visibles. La caché de rutas del proxy conserva su TTL de 5 segundos
y se invalida desde la pestaña que guarda.
La copia offline sirve para navegación sin red y no autoriza llamadas al backend.

La caché de visibilidad por rol sigue siendo la existente; su TTL no se usa para
autorizar módulos por plan. Los flags no dependen de compilar, reiniciar, variables
de entorno ni localStorage. El catálogo de planes y cupos ya existente conserva
su configuración; esta tarea añade el contrato de módulos, no nuevos precios.

## Comprobación de desarrollo

Desde backend:

```powershell
node node_modules/jest/bin/jest.js --runTestsByPath src/modules/configuracion-espacio/politica-modulos.spec.ts src/common/guards/modulo-activo.guard.spec.ts src/modules/configuracion-espacio/reglas-configuracion.spec.ts src/modules/auth/endpoints-publicos.spec.ts --runInBand --reporters=default
npm run typecheck
```

Desde frontend:

```powershell
node --test modules/espacios/useEspacioActivo.test.mjs lib/navegacion-offline.test.mjs
npm run typecheck
```

Resultado: 52 pruebas backend y 9 frontend aprobadas.
Las comprobaciones de tipos de ambos proyectos finalizaron sin errores.

La prueba `politica-modulos.integration.spec.ts` está preparada para PostgreSQL
local, en un esquema aleatorio sin copiar datos de negocio. Comprueba persistencia,
auditoría, aislamiento de contratos, bloqueo por rol, dependencias y lectura
desde dos instancias del servicio sin reinicio.
Su ejecución en este entorno quedó **bloqueada por EACCES** al conectar con
localhost:5432: los seis casos no se acreditan como aprobados.
Requiere las migraciones vigentes en la BD local de pruebas.
No usa una base remota.

## Revisión funcional para QA

1. En dos organizaciones de prueba, guardar contratos distintos para el mismo plan.
2. Comprobar que el contrato de A no afecta al menú ni a las llamadas de B.
3. Con módulo contratado y encendido, verificar el acceso de un rol autorizado.
4. Retirarlo del contrato; la llamada directa debe devolver 403 y el menú online
   debe actualizarse según los intervalos descritos. Repetir desde otro proceso.
5. Un administrador no puede ampliar el contrato ni activar un extra excluido.
6. Reactivar el contrato y comprobar acceso sin reiniciar ni desplegar.
7. Validar dependencias, auditoría, persistencia tras reinicio y otras pestañas.
8. Registrar evidencia funcional y de BD antes de cerrar la historia.

Estado: implementación y verificaciones unitarias completadas; verificación de
persistencia real y recorrido visual del backoffice pendientes.

