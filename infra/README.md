# HT-19 · SS-35 · Infraestructura de SIGMA

La región elegida es us-east-1. Confirmar la disponibilidad de las dos zonas, las clases de RDS, PostgreSQL 17, los rangos IP y el presupuesto antes de aplicar. Se crean recursos nuevos. La migración de datos, el cómputo de la aplicación y el cambio de tráfico de producción requieren un plan independiente.

| Raíz | VPC | PostgreSQL | Estado S3 |
|---|---|---|---|
| dev | 10.20.0.0/16 | sigma_dev, una zona | sigma/dev/terraform.tfstate |
| staging | 10.30.0.0/16 | sigma_staging, una zona | sigma/staging/terraform.tfstate |
| prod | 10.40.0.0/16 | sigma_prod, Multi-AZ, 14 días de respaldo y protección de borrado | sigma/prod/terraform.tfstate |

Cada VPC contiene dos subredes privadas. Asociar el grupo de aplicación de la salida recursos a las cargas autorizadas para conectar a RDS por TCP 5432. El grupo solo permite esa salida. Para acceder a S3 desde esas subredes se necesitarán conectividad y permisos de la aplicación. La contraseña maestra queda administrada por RDS en Secrets Manager. Usar una identidad de aplicación de privilegios limitados. El bucket de archivos de cada ambiente es privado, cifrado y versionado.

## Inicialización y ejecución controlada

Usar Terraform 1.11.4 y una sesión temporal AWS aprobada. Revisar la cuenta con AWS CLI. Usar una cuenta por ambiente cuando sea posible. Ejecutar desde la raíz del repositorio en PowerShell. Las operaciones apply crean recursos facturables y requieren revisar el plan antes de ejecutarlas.

1. Una vez por cuenta, crear el bucket de estado desde una estación de administración cifrada. Custodiar el estado inicial de bootstrap en almacenamiento administrativo cifrado y con control de acceso. No repetir bootstrap desde un checkout sin su estado.

```powershell
$env:TF_VAR_account_id = Read-Host 'ID de la cuenta aprobada'
if ((aws sts get-caller-identity --query Account --output text) -ne $env:TF_VAR_account_id) { throw 'Cuenta incorrecta' }
terraform -chdir=infra/bootstrap init -lockfile=readonly
terraform -chdir=infra/bootstrap plan -out=bootstrap.tfplan
terraform -chdir=infra/bootstrap apply bootstrap.tfplan
```

2. Separar los roles de operación. Limitar ListBucket al prefijo del ambiente, GetObject y PutObject a su clave y al fichero .tflock, DeleteObject únicamente al bloqueo. Restringir también el acceso a cada bucket de archivos. Las políticas de los operadores se administran en la cuenta de destino. Mantener el workspace default.

3. Repetir por separado para dev, staging y prod con su sesión y cuenta verificadas. Detenerse ante errores, sustituciones o borrados inesperados. No publicar planes, secretos ni estados como evidencia.

```powershell
$ambiente = 'dev'
$dir = "infra/$ambiente"
$bucket = "sigma-$env:TF_VAR_account_id-tfstate"
terraform "-chdir=$dir" init -lockfile=readonly "-backend-config=bucket=$bucket"
terraform "-chdir=$dir" plan -lock-timeout=60s -out=cambio.tfplan
terraform "-chdir=$dir" apply cambio.tfplan
terraform "-chdir=$dir" plan -detailed-exitcode -lock-timeout=60s
```

4. Registrar el SHA y la salida del segundo plan por ambiente. Código 0 indica ausencia de cambios, 1 error y 2 diferencias. En desarrollo, mientras un apply interactivo espera confirmación, lanzar desde otro checkout inicializado un plan con -lock-timeout=5s para la misma clave. Debe fallar por bloqueo. Cancelar el apply y comprobar que el plan vuelve a funcionar. Nunca forzar el desbloqueo de un proceso activo. Verificar en RDS la propiedad MultiAZ de sigma-prod y adjuntar evidencia sin credenciales.

## Evidencia local de desarrollo

Al actualizar AWS, ejecutar `terraform -chdir=infra/bootstrap providers lock -platform=linux_amd64 -platform=windows_amd64`. Verificar la firma, sincronizar los cinco archivos de bloqueo mientras compartan las mismas dependencias y revisar las huellas de ambas plataformas en `infra/ht19.test.mjs`. CI mantiene `-lockfile=readonly`.

| Criterio | Prueba | Resultado |
|---|---|---|
| SS-112 | terraform fmt -check -recursive infra y validate tras init -backend=false | Formato correcto y cinco configuraciones válidas, incluidas las tres raíces |
| SS-113 | tests/dev, staging y prod en modules/ambiente y node --test infra/ht19.test.mjs | Tres planes simulados y cuatro pruebas de configuración aprobadas |
| SS-114 | assert de PostgreSQL y Multi-AZ en tests/prod.tftest.hcl | Plan simulado aprobado |
| Estado remoto y reproducción | Pruebas de claves distintas, cifrado, versiones y use_lockfile | Configuración aprobada. Contención real del bloqueo y segundo plan pendientes en AWS |

El workflow de PR ejecuta estas comprobaciones sin acceso a la nube. La HT modifica infraestructura y no tiene pantalla. Falta evidencia de ejecución en AWS, CI remoto, revisión del PR y aprobación de QA.
