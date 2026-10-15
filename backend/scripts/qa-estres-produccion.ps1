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

  Todos los usuarios virtuales comparten la cuenta que se da (QA_EMAIL); no se
  crean cuentas. Todo es lectura salvo el propio inicio de sesion.

  Al terminar copia los resultados de reportes\ a
  qa\sigma\03_Evidencias\estres_k6_remoto_<fecha>_<fase>\.
#>
param(
  [ValidateSet('ensayo', 'completa', 'login')]
  [string]$Fase = 'ensayo',
  [string]$Base = 'https://sigma.ceneris.com/api',
  [string]$Programa = 'MINSUR'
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

$comun = @("--base=$Base", '--si-no-es-local', "--programa=$Programa")
switch ($Fase) {
  'ensayo'   { $extra = @('--rafagas=0', '--escalones=10', '--segundos=10', '--repeticiones=3') }
  'completa' { $extra = @('--rafagas=10,25,50', '--escalones=10,25,50,75,100,150,200,300,400,500,750,1000', '--segundos=60') }
  'login'    { $extra = @('--rafagas=10,25,50', '--escalones=10', '--segundos=20', '--repeticiones=5') }
}

$inicio = Get-Date
Write-Host ''
Write-Host "Fase: $Fase  |  Destino: $Base  |  Programa: $Programa" -ForegroundColor Cyan
Write-Host "Inicio: $($inicio.ToString('dd/MM/yyyy HH:mm:ss')) (anotalo para las graficas de Lightsail)" -ForegroundColor Cyan
Write-Host ''

& node scripts/qa-estres-k6.mjs @comun @extra
$codigo = $LASTEXITCODE
$fin = Get-Date

# Evidencias
$carpeta = Join-Path $backend ("qa\sigma\03_Evidencias\estres_k6_remoto_{0}_{1}" -f $inicio.ToString('yyyy-MM-dd_HHmm'), $Fase)
New-Item -ItemType Directory -Force $carpeta | Out-Null
$archivos = @{
  'estres-k6.json'    = 'estres-k6.json'
  'estres-k6.html'    = 'reporte-ejecucion.html'
  'k6-resumen.json'   = 'k6-resumen.json'
  'k6-resumen.txt'    = 'k6-resumen.txt'
  'k6-dashboard.html' = 'k6-dashboard.html'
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
if ($codigo -ne 0) {
  Write-Host 'k6 termino con umbrales incumplidos o cortado por p95 > 10 s: es lo esperado al buscar el quiebre.' -ForegroundColor Yellow
}
