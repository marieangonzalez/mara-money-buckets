$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$taskDockerCandidates = @(
  "$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin",
  "$env:ProgramFiles\Docker\Docker\resources\bin"
)
foreach ($taskDockerPath in $taskDockerCandidates) {
  if (Test-Path -LiteralPath (Join-Path $taskDockerPath 'docker.exe')) {
    $env:PATH = $taskDockerPath + ';' + $env:PATH
    break
  }
}
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw 'Falta instalar Docker Desktop.'
}
docker info --format '{{.ServerVersion}}'
if ($LASTEXITCODE -ne 0) { throw 'Abre Docker Desktop y completa los requisitos de Windows antes de continuar.' }
if (-not (Test-Path -LiteralPath 'node_modules/supabase/dist/supabase.js')) {
  npm ci --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw 'No se pudieron instalar las herramientas de prueba.' }
}
$env:DO_NOT_TRACK = '1'
if (-not $env:TEST_BROWSER) {
  foreach ($taskBrowserPath in @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe")) {
    if (Test-Path -LiteralPath $taskBrowserPath) { $env:TEST_BROWSER = $taskBrowserPath; break }
  }
}
npm start
if ($LASTEXITCODE -ne 0) { throw 'No se pudo iniciar Supabase local. Producción no fue modificada.' }
npm test
if ($LASTEXITCODE -ne 0) { throw 'Las pruebas locales no pasaron. No publicar.' }
