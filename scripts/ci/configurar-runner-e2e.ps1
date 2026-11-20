# SIG-456. Instala el runner oficial fuera del repositorio; registro con token temporal.
[CmdletBinding()]
param(
    [string]$Directorio = (Join-Path $env:LOCALAPPDATA 'SIGMA/actions-runner-e2e'),
    [switch]$SoloPreparar,
    [switch]$Iniciar
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$ProgressPreference = 'SilentlyContinue'
if ($PSVersionTable.PSVersion.Major -lt 7) { throw 'Ejecutar con PowerShell 7 (pwsh).' }
$PSNativeCommandUseErrorActionPreference = $true
if (-not [Environment]::Is64BitOperatingSystem -or -not $IsWindows) { throw 'Este instalador requiere Windows x64.' }
foreach ($nombre in 'node', 'git', 'docker', 'pwsh') { $null = Get-Command $nombre -ErrorAction Stop }
$destino = [IO.Path]::GetFullPath($Directorio)
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
if ($destino.StartsWith($repo + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -or $destino -eq $repo) {
    throw 'El runner y sus credenciales deben quedar fuera del repositorio.'
}
$null = New-Item -ItemType Directory -Path $destino -Force
$configurado = Test-Path -LiteralPath (Join-Path $destino '.runner')
if (-not (Test-Path -LiteralPath (Join-Path $destino 'bin/Runner.Listener.exe'))) {
    $release = Invoke-RestMethod -Uri 'https://api.github.com/repos/actions/runner/releases/latest' -Headers @{Accept='application/vnd.github+json'}
    $asset = @($release.assets | Where-Object { $_.name -match '^actions-runner-win-x64-.*\.zip$' })
    if ($asset.Count -ne 1 -or $asset[0].digest -notmatch '^sha256:([a-f0-9]{64})$') {
        throw 'No se encontró un paquete oficial Windows x64 con huella SHA-256.'
    }
    $huella = $Matches[1]
    $zip = Join-Path $destino $asset[0].name
    Write-Output "Descargando runner oficial $($release.tag_name)..."
    Invoke-WebRequest -Uri $asset[0].browser_download_url -OutFile $zip
    if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant() -ne $huella) {
        throw 'La huella del paquete no coincide. No se extrae ni ejecuta.'
    }
    Expand-Archive -LiteralPath $zip -DestinationPath $destino -Force
    @{version=$release.tag_name; sha256=$huella; origen=$asset[0].browser_download_url} |
        ConvertTo-Json | Set-Content -LiteralPath (Join-Path $destino 'paquete-verificado.json') -Encoding utf8
}
Write-Output "Runner instalado y verificado en: $destino"
if ($SoloPreparar) {
    Write-Output 'Pendiente: registrar este PC con el token temporal de Settings > Actions > Runners > New self-hosted runner.'
    return
}
Push-Location $destino
try {
    if (-not $configurado) {
        Write-Output 'Un administrador de Ceneris-team/Sigma debe generar el token temporal de registro (no un PAT).'
        $secreto = Read-Host 'Pega el token temporal aquí; la entrada queda oculta' -AsSecureString
        $puntero = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secreto)
        try {
            $tokenRegistro = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($puntero)
            if ([string]::IsNullOrWhiteSpace($tokenRegistro)) { throw 'No se proporcionó token de registro.' }
            $nombre = "$env:COMPUTERNAME-sigma-e2e"
            & ./config.cmd --unattended --url https://github.com/Ceneris-team/Sigma --token $tokenRegistro --name $nombre --labels sigma-e2e --work _work
            if ($LASTEXITCODE -ne 0) { throw 'GitHub no aceptó el registro. Comprobar token y permisos con el administrador.' }
        } finally {
            $tokenRegistro = $null
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($puntero)
            $secreto.Dispose()
        }
    }
    if ($Iniciar) {
        $listener = Join-Path $destino 'bin/Runner.Listener.exe'
        $activo = @(Get-CimInstance Win32_Process -Filter "Name='Runner.Listener.exe'" | Where-Object { $_.ExecutablePath -eq $listener })
        if ($activo.Count -eq 0) {
            $proceso = Start-Process -FilePath $env:ComSpec -ArgumentList @('/d', '/c', 'run.cmd') -WorkingDirectory $destino -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $destino 'runner-salida.log') -RedirectStandardError (Join-Path $destino 'runner-error.log')
            Write-Output "Runner iniciado en segundo plano (proceso $($proceso.Id)). Logs en $destino."
        } else { Write-Output 'El runner ya está iniciado.' }
    } else { Write-Output "Registrado. Para iniciarlo: Set-Location '$destino'; ./run.cmd" }
} finally { Pop-Location }
