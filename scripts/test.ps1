# Test the deterministic engine with the local Python installation.
$ErrorActionPreference = "Stop"

$python = Join-Path $env:LOCALAPPDATA "Programs\Python\Python312\python.exe"
if (-not (Test-Path $python)) {
    $python = "python"
}

& $python -m pytest -q
exit $LASTEXITCODE
