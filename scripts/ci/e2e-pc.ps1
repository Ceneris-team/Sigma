# SIG-456: pasos compartidos del staging efímero en el runner Windows del PC.
[CmdletBinding()]
param(
    [Parameter(Mandatory, Position = 0)]
    [ValidateSet('verificar', 'construir', 'arrancar', 'semilla', 'diagnostico', 'publicar', 'detener')]
    [string]$Paso
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($PSVersionTable.PSVersion.Major -lt 7) { throw 'Ejecutar con PowerShell 7 (pwsh).' }
$PSNativeCommandUseErrorActionPreference = $true
$raiz = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
if ($env:COMPOSE_PROJECT_NAME -notmatch '^ht52-[a-z0-9-]+$') {
    throw 'Falta un proyecto Compose exclusivo ht52-<ejecucion>. No se modifica la composición local.'
}
$env:COMPOSE_FILE = 'compose.yaml;e2e/compose.ci.yaml'
$env:SIGMA_API_PORT = '43001'
$env:SIGMA_WEB_PORT = '43002'
Push-Location $raiz
try {
    switch ($Paso) {
        'verificar' {
            foreach ($nombre in 'docker', 'node', 'git') { $null = Get-Command $nombre -ErrorAction Stop }
            $tipo = & docker info --format '{{.OSType}}'
            if ($LASTEXITCODE -ne 0 -or $tipo -ne 'linux') { throw 'Docker Desktop debe estar iniciado con contenedores Linux.' }
            $version = & node -p 'process.versions.node'
            if ([int]($version.Split('.')[0]) -lt 24) { throw 'Se requiere Node.js 24 o posterior.' }
            & docker compose config --quiet
            if ($LASTEXITCODE -ne 0) { throw 'Composición inválida.' }
            Write-Output "Runner Windows listo: Node $version; Docker Linux; puertos 43001/43002."
        }
        'construir' {
            # En serie para limitar el consumo de memoria del PC. Cache solo en Docker local.
            & docker compose build backend 2>&1 | Out-Host
            if ($LASTEXITCODE -ne 0) { throw 'Falló la construcción del backend.' }
            & docker compose build frontend 2>&1 | Out-Host
            if ($LASTEXITCODE -ne 0) { throw 'Falló la construcción del frontend.' }
        }
        'arrancar' {
            & docker compose up -d --no-build --wait --wait-timeout 300 2>&1 | Out-Host
            if ($LASTEXITCODE -ne 0) { throw 'Staging no alcanzó el estado saludable.' }
        }
        'semilla' {
            if (-not $env:E2E_CLAVE) { throw 'Falta la credencial efímera E2E_CLAVE.' }
            & docker compose exec -T -e E2E_CLAVE backend node docker/runtime-env.cjs node e2e/semilla.cjs 2>&1 | Out-Host
            if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar la base de staging.' }
            & node e2e/verificar-entorno.mjs 2>&1 | Out-Host
            if ($LASTEXITCODE -ne 0) { throw 'La precondición HTTP de login/sesión no pasó; no se ejecuta la suite.' }
        }
        'publicar' {
            # Fuera de _work: checkout puede limpiar el siguiente job sin borrar la evidencia.
            $carpeta = Join-Path $env:LOCALAPPDATA "SIGMA/e2e-reportes/$env:COMPOSE_PROJECT_NAME"
            $null = New-Item -ItemType Directory -Path $carpeta -Force
            $reporte = if ($env:E2E_REPORTE_DIR) { Join-Path 'e2e' $env:E2E_REPORTE_DIR } else { 'e2e/reporte' }
            if (Test-Path -LiteralPath $reporte) { Copy-Item -LiteralPath $reporte -Destination (Join-Path $carpeta 'reporte') -Recurse -Force }
            if (Test-Path -LiteralPath 'e2e/test-results') { Copy-Item -LiteralPath 'e2e/test-results' -Destination $carpeta -Recurse -Force }
            $rutaResumen = Join-Path $reporte 'resumen.md'
            $resumen = if (Test-Path -LiteralPath $rutaResumen) {
                Get-Content -LiteralPath $rutaResumen -Raw
            } else { 'HT-52: sin reporte de pruebas; revisar los logs del job.' }
            $resumen += "`n`nReportes completos conservados en el PC: ``$carpeta``.`nNo se suben artefactos ni cache a GitHub salvo solicitud manual explícita.`n"
            if ($env:GITHUB_STEP_SUMMARY) {
                $resumen | Out-File -LiteralPath $env:GITHUB_STEP_SUMMARY -Append -Encoding utf8
            }
            Write-Output $resumen
        }
        'diagnostico' {
            $reporte = if ($env:E2E_REPORTE_DIR) { Join-Path 'e2e' $env:E2E_REPORTE_DIR } else { 'e2e/reporte' }
            $null = New-Item -ItemType Directory -Path $reporte -Force
            & docker compose logs --no-color --tail 120 bootstrap backend frontend postgres 2>&1 |
                Out-File -LiteralPath (Join-Path $reporte 'servicios.log') -Encoding utf8
            & docker compose ps -a --format json |
                Out-File -LiteralPath (Join-Path $reporte 'servicios.json') -Encoding utf8
            Write-Output "Diagnóstico de los servicios guardado en $reporte."
        }
        'detener' {
            & docker compose down --volumes --remove-orphans 2>&1 | Out-Host
            if ($LASTEXITCODE -ne 0) { throw 'No se pudo limpiar el staging de esta ejecución.' }
        }
    }
} finally { Pop-Location }
