# Ejecuta el mismo staging y la suite, sin GitHub ni registro de runner.
# Los resultados se identifican como locales: no acreditan el criterio de CI.
[CmdletBinding()]
param([switch]$SinConstruir)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($PSVersionTable.PSVersion.Major -lt 7) { throw 'Ejecutar con PowerShell 7 (pwsh).' }
$PSNativeCommandUseErrorActionPreference = $true
$raiz = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$id = "ht52-local-$(Get-Date -Format yyyyMMdd-HHmmss)-$PID"
$env:COMPOSE_PROJECT_NAME = $id
$env:CI = 'true'
$env:E2E_BASE_URL = 'http://127.0.0.1:43002'
$env:E2E_ENTORNO = 'staging-local-compose'
$env:E2E_PUBLICACION = 'pc'
$env:E2E_SIN_SEMILLA = '1'
$env:E2E_IMAGE_TAG = 'local'
$env:E2E_REPORTE_DIR = "reporte/$id"
$env:E2E_CLAVE = & node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))"
if ($LASTEXITCODE -ne 0) { throw 'No se pudo generar la credencial efímera.' }
# No simular una ejecución de Actions si el script se invoca en una terminal local.
if ($env:GITHUB_ACTIONS -eq 'true') { throw 'Este script es solo para terminal local. En CI se usa e2e.yml.' }
$carpeta = Join-Path $raiz "e2e/$env:E2E_REPORTE_DIR"
$null = New-Item -ItemType Directory -Path $carpeta -Force
$log = Join-Path $carpeta 'ejecucion.log'
$resultado = 1
$ubicacion = $PSScriptRoot
Push-Location $raiz
try {
    Start-Transcript -LiteralPath $log | Out-Null
    Write-Output "HT-52: ejecución LOCAL $id. No acredita CI."
    & "$ubicacion/e2e-pc.ps1" verificar
    Push-Location e2e
    try {
        & npm.cmd ci 2>&1 | Out-Host
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo instalar la suite.' }
        & npx.cmd playwright install chromium 2>&1 | Out-Host
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo instalar Chromium.' }
    } finally { Pop-Location }
    if (-not $SinConstruir) { & "$ubicacion/e2e-pc.ps1" construir }
    & "$ubicacion/e2e-pc.ps1" arrancar
    & "$ubicacion/e2e-pc.ps1" semilla
    Push-Location e2e
    try {
        # Conservar códigos no cero y seguir para producir matriz e informe.
        $PSNativeCommandUseErrorActionPreference = $false
        & npm.cmd test 2>&1 | Out-Host
        $pruebas = $LASTEXITCODE
        & npm.cmd run matriz 2>&1 | Out-Host
        $matriz = $LASTEXITCODE
        & npm.cmd run reporte 2>&1 | Out-Host
        $reporte = $LASTEXITCODE
        if ($pruebas -eq 0 -and $matriz -eq 0 -and $reporte -eq 0) { $resultado = 0 }
        Write-Output "Códigos: Playwright=$pruebas; matriz=$matriz; reporte=$reporte."
    } finally { $PSNativeCommandUseErrorActionPreference = $true; Pop-Location }
} catch {
    Write-Output "Bloqueo de la ejecución local: $($_.Exception.Message)"
    try { & "$ubicacion/e2e-pc.ps1" diagnostico } catch { Write-Output 'No se pudo recopilar el diagnóstico de Docker.' }
    # Directorio único: nunca reutiliza JSON de otra ejecución si falló el arranque.
    Push-Location e2e
    try { $PSNativeCommandUseErrorActionPreference = $false; & npm.cmd run reporte 2>&1 | Out-Host }
    finally { $PSNativeCommandUseErrorActionPreference = $true; Pop-Location }
} finally {
    try { & "$ubicacion/e2e-pc.ps1" diagnostico } catch { Write-Output 'Diagnóstico final de Docker no disponible.' }
    try { & "$ubicacion/e2e-pc.ps1" detener } catch { Write-Output "Limpieza pendiente: $($_.Exception.Message)"; $resultado = 1 }
    Stop-Transcript -ErrorAction SilentlyContinue | Out-Null
    try { & "$ubicacion/e2e-pc.ps1" publicar } catch { Write-Output "No se pudo copiar la evidencia: $($_.Exception.Message)"; $resultado = 1 }
    $env:E2E_CLAVE = $null
    Pop-Location
}
Write-Output "Informe local: $(Join-Path $carpeta 'SIGMA_ReporteE2E_v1.0.html')"
exit $resultado
