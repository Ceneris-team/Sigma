<#
  Corrida de la prueba de estres con k6 contra el servidor desplegado.
  Se lanza desde la PC de QA, nunca desde el propio servidor.

    cd backend
    powershell -ExecutionPolicy Bypass -File scripts\qa-estres-produccion.ps1 -Fase ensayo
    powershell -ExecutionPolicy Bypass -File scripts\qa-estres-produccion.ps1 -Fase completa
    powershell -ExecutionPolicy Bypass -File scripts\qa-estres-produccion.ps1 -Fase login

  Fases:
    ensayo    ~1 min. Comprueba URL, credenciales y rutas antes de cargar el servidor.
    completa  ~20 min. Linea base, rafagas de 10/25/50 logins y rampa de 10 a 1000
              usuarios sin pausa (escalones de 60 s) para encontrar el quiebre.
              k6 corta solo si un escalon pasa de 10 s de p95.
    login     ~3 min. Solo las rafagas de login (para repetir la meta 2c despues
              de desplegar la correccion de SIG:DEF-01).

    saas-ensayo  ~2 min. Sondea que tiene cada programa de -Programas y hace
              correr 6 usuarios mezclados durante 60 s.
    saas      ~20 min. LA PRUEBA DE USO REAL: los programas de -Programas a la
              vez, cada usuario con el flujo de su programa (navegar, guardar
              fichas, PDF, Excel, reporte, importar) y 10 s de lectura entre
              pantallas, en escalones de 10 a 600 usuarios virtuales (≈ 30 a
              1,800 reales). Ver scripts/k6/saas-mixto.k6.js.
    saas-pantallas  ~12 min (5 de sondeo). La misma prueba con 5, 25 y 50 usuarios virtuales
              (~15, 75 y 150 reales): separa por pantalla cuanto tarda el servidor
              y cuanto la descarga, y cuantos KB pesa cada respuesta.
              -Programas MINSUR,SM,CV (si un codigo no existe,
              el script lista los que hay).

  Diagnostico (opcional, una operacion a la vez):
    pesadas-ensayo  ~1 min. Sondea que operaciones pesadas tiene el programa
              y hace cada una con 1 usuario durante 10 s.
    pesadas   ~10 min por programa. Cada operacion pesada (crear ficha, PDF de
              ficha, Excel de fichas, reporte PDF, importar export de Crowcon)
              con 1, 5, 10 y 20 usuarios a la vez y sin pausa, 30 s cada una.
              Usar -Programa con el codigo de San Martin o Cerro Verde (si el
              codigo no existe, el script lista los que hay).

  Todos los usuarios virtuales comparten la cuenta que se da (QA_EMAIL); no se
  crean cuentas. La navegacion es solo lectura. Las fases pesadas ESCRIBEN:
  crean fichas en borrador marcadas con «[QA-ESTRES]» en notasCampo, y suben
  importaciones que se borran en seguida.

  Al terminar copia los resultados de reportes\ a
  qa\sigma\03_Evidencias\estres_k6_remoto_<fecha>_<fase>_<programa>\.
#>
param(
  [ValidateSet('ensayo', 'completa', 'login', 'saas-ensayo', 'saas', 'saas-pantallas', 'pesadas-ensayo', 'pesadas')]
  [string]$Fase = 'ensayo',
  [string]$Base = 'https://sigma.ceneris.com/api',
  [string]$Programa = 'MINSUR',
  # Para las fases saas: los programas que usan SIGMA a la vez, separados por coma.
  [string]$Programas = 'MINSUR'
)

$ErrorActionPreference = 'Stop'
$backend = Split-Path -Parent $PSScriptRoot
Set-Location $backend

# Credenciales: solo en esta sesion de PowerShell, nunca en disco.
if (-not $env:QA_EMAIL) { $env:QA_EMAIL = Read-Host 'Correo de la cuenta de QA' }
if (-not $env:QA_PASSWORD) {
  $segura = Read-Host 'Contrasena' -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura)
  try { $env:QA_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

# Fases que lanzan k6 directo (sin el orquestador de Node): script, variables y prefijo de archivos.
$directo = $null
$comun = @("--base=$Base", '--si-no-es-local', "--programa=$Programa")
switch ($Fase) {
  'ensayo'         { $extra = @('--rafagas=0', '--escalones=10', '--segundos=10', '--repeticiones=3') }
  'completa'       { $extra = @('--rafagas=10,25,50', '--escalones=10,25,50,75,100,150,200,300,400,500,750,1000', '--segundos=60') }
  'login'          { $extra = @('--rafagas=10,25,50', '--escalones=10', '--segundos=20', '--repeticiones=5') }
  'saas-ensayo'    { $directo = @{ script = 'saas-mixto'; prefijo = 'k6-saas'; env = @{ PROGRAMAS = $Programas; ESCALONES = '6'; SEGUNDOS = '60' } } }
  'saas-pantallas' { $directo = @{ script = 'saas-mixto'; prefijo = 'k6-saas'; env = @{ PROGRAMAS = $Programas; ESCALONES = '5,25,50'; SEGUNDOS = '120' } } }
  'saas'           { $directo = @{ script = 'saas-mixto'; prefijo = 'k6-saas'; env = @{ PROGRAMAS = $Programas } } }
  'pesadas-ensayo' { $directo = @{ script = 'operaciones-pesadas'; prefijo = "k6-pesadas-$Programa"; env = @{ PROGRAMA = $Programa; CONCURRENCIA = '1'; SEGUNDOS = '10' } } }
  'pesadas'        { $directo = @{ script = 'operaciones-pesadas'; prefijo = "k6-pesadas-$Programa"; env = @{ PROGRAMA = $Programa; CONCURRENCIA = '1,5,10,20'; SEGUNDOS = '30' } } }
}
$etiqueta = if ($Fase -like 'saas*') { $Programas -replace ',', '+' } else { $Programa }

$inicio = Get-Date
Write-Host ''
Write-Host "Fase: $Fase  |  Destino: $Base  |  Programa(s): $etiqueta" -ForegroundColor Cyan
Write-Host "Inicio: $($inicio.ToString('dd/MM/yyyy HH:mm:ss')) (anotalo para las graficas de Lightsail)" -ForegroundColor Cyan
Write-Host ''

if ($directo) {
  $k6 = (Get-Command k6 -ErrorAction SilentlyContinue).Source
  if (-not $k6) { $k6 = 'C:\Program Files\k6\k6.exe' }
  New-Item -ItemType Directory -Force (Join-Path $backend 'reportes') | Out-Null
  $p = $directo.prefijo
  $vars = $directo.env + @{
    BASE = $Base; SUMMARY = "reportes/$p.json"
    K6_WEB_DASHBOARD = 'true'; K6_WEB_DASHBOARD_OPEN = 'false'; K6_WEB_DASHBOARD_EXPORT = "reportes/$p-dashboard.html"
  }
  foreach ($k in $vars.Keys) { Set-Item "Env:$k" $vars[$k] }
  # Los avisos de cada peticion fallida pueden ser miles: a un archivo aparte
  # (k6 lo continua en vez de reescribirlo: se borra el de la corrida anterior).
  Remove-Item "reportes/$p-avisos.txt" -ErrorAction SilentlyContinue
  & $k6 run --log-output "file=reportes/$p-avisos.txt" "scripts/k6/$($directo.script).k6.js"
  $codigo = $LASTEXITCODE
  foreach ($k in $vars.Keys) { Remove-Item "Env:$k" -ErrorAction SilentlyContinue }
  # Lo que el sondeo encontro en cada programa sale como aviso: mostrarlo aqui.
  if (Test-Path "reportes/$p-avisos.txt") {
    Get-Content "reportes/$p-avisos.txt" | Where-Object { $_ -match 'level=info|Operaciones omitidas|Sondeo lento|abort' } | Select-Object -First 20 | ForEach-Object { Write-Host $_ }
  }
} else {
  & node scripts/qa-estres-k6.mjs @comun @extra
  $codigo = $LASTEXITCODE
}
$fin = Get-Date

# Evidencias
$carpeta = Join-Path $backend ("qa\sigma\03_Evidencias\estres_k6_remoto_{0}_{1}_{2}" -f $inicio.ToString('yyyy-MM-dd_HHmm'), $Fase, $etiqueta)
New-Item -ItemType Directory -Force $carpeta | Out-Null
if ($directo) {
  $archivos = @{
    "$p.json"           = 'k6-resumen.json'
    "$p.txt"            = 'k6-resumen.txt'
    "$p-dashboard.html" = 'k6-dashboard.html'
    "$p-avisos.txt"     = 'avisos-k6.txt'
  }
} else {
  $archivos = @{
    'estres-k6.json'    = 'estres-k6.json'
    'estres-k6.html'    = 'reporte-ejecucion.html'
    'k6-resumen.json'   = 'k6-resumen.json'
    'k6-resumen.txt'    = 'k6-resumen.txt'
    'k6-dashboard.html' = 'k6-dashboard.html'
  }
}
foreach ($origen in $archivos.Keys) {
  $ruta = Join-Path $backend "reportes\$origen"
  if ((Test-Path $ruta) -and (Get-Item $ruta).LastWriteTime -ge $inicio) {
    Copy-Item $ruta (Join-Path $carpeta $archivos[$origen]) -Force
  }
}
@(
  "Fase: $Fase"
  "Destino: $Base"
  "Programa: $Programa"
  "Cuenta: $($env:QA_EMAIL)"
  "Inicio: $($inicio.ToString('yyyy-MM-dd HH:mm:ss'))"
  "Fin: $($fin.ToString('yyyy-MM-dd HH:mm:ss'))"
  "Codigo de salida de k6: $codigo"
) | Set-Content -Encoding utf8 (Join-Path $carpeta 'corrida.txt')

Write-Host ''
Write-Host "Fin: $($fin.ToString('dd/MM/yyyy HH:mm:ss'))  ($([int]($fin - $inicio).TotalMinutes) min)" -ForegroundColor Cyan
Write-Host "Evidencias en: $carpeta" -ForegroundColor Green
if ($directo -and $codigo -eq 99) {
  Write-Host 'Algun escalon paso de 1 % de errores o del p95 limite (tabla de arriba): es parte de lo que se mide.' -ForegroundColor Yellow
} elseif ($codigo -eq 1) {
  Write-Host 'Hay pruebas fallidas (lista de arriba). En el ensayo es lo esperado; en la completa, el escalon que falla es el punto de quiebre.' -ForegroundColor Yellow
} elseif ($codigo -ne 0) {
  Write-Host "La corrida no termino bien (codigo $codigo): revisar el mensaje de arriba." -ForegroundColor Red
}
if ($directo) {
  # La API no borra fichas (solo las anula): la limpieza es por SQL en el servidor.
  Write-Host ''
  Write-Host 'LIMPIEZA OBLIGATORIA: esta fase crea fichas [QA-ESTRES] (y puede dejar importaciones QA-ESTRES-* si alguna se corto).' -ForegroundColor Yellow
  Write-Host 'En el servidor, desde /var/www/sigma/backend:' -ForegroundColor Yellow
  Write-Host "  psql -v ON_ERROR_STOP=1 `"`$(grep '^DATABASE_URL' .env | cut -d= -f2- | tr -d '\`"')`" -c `"BEGIN; DELETE FROM fichas_monitoreo WHERE notas_campo LIKE '[QA-ESTRES]%'; DELETE FROM gas_importaciones WHERE nombre_archivo LIKE 'QA-ESTRES-%'; COMMIT;`""
}
