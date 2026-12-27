# Run from the checkout. No installs, downloads, training or model changes.
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$python = Join-Path $env:LOCALAPPDATA "LeafLensAI\venv\Scripts\python.exe"
if (-not (Test-Path -LiteralPath $python)) {
    $python = Join-Path $repo ".venv\Scripts\python.exe"
}
if (-not (Test-Path -LiteralPath $python)) {
    throw "Python environment missing. See docs/deployment.md."
}
Push-Location -LiteralPath $repo
try {
    if (-not (Test-Path -LiteralPath "web\dist\index.html")) {
        npm.cmd --prefix web run build
        if ($LASTEXITCODE -ne 0) { throw "Could not build the interface. See docs/deployment.md." }
    }
    $env:TF_NUM_INTRAOP_THREADS = "2"
    $env:TF_NUM_INTEROP_THREADS = "1"
    $env:OMP_NUM_THREADS = "2"
    $env:OPENBLAS_NUM_THREADS = "1"
    Write-Host "After startup, open http://127.0.0.1:8000/ in your browser. Stop with Ctrl+C."
    & $python -m uvicorn leaflens.api:app --host 127.0.0.1 --port 8000
    if ($LASTEXITCODE -ne 0) { throw "Server exited with code $LASTEXITCODE." }
} finally {
    Pop-Location
}
