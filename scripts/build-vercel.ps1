# Produce a clean, standalone static site. Keep it outside Git and OneDrive.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$base = Join-Path $env:LOCALAPPDATA "LeafLensAI"
$python = Join-Path $base "venv\Scripts\python.exe"
$id = [Guid]::NewGuid().ToString("N")
$site = Join-Path $base "sites\$id\leaflens"
$previousPythonPath = $env:PYTHONPATH
Push-Location -LiteralPath $root
try {
    $env:PYTHONPATH = Join-Path $base "deploy-tools"
    npm.cmd --prefix web run build:hosted -- --outDir "$site"
    if ($LASTEXITCODE -ne 0) { throw "Interface build failed" }
    & $python -m leaflens.export_web "$site"
    if ($LASTEXITCODE -ne 0) { throw "Model export failed" }
    Copy-Item -LiteralPath "scripts\vercel-static.json" -Destination (Join-Path $site "vercel.json")
    $files = Get-ChildItem -File -Recurse -Force -LiteralPath $site
    $bad = $files | Where-Object { $_.Extension -notin ".html",".svg",".js",".css",".wasm",".txt",".onnx",".bin",".json",".jpg" -or $_.Name.StartsWith(".") }
    if ($bad) { throw "Unexpected deployment file" }
    $bytes = ($files | Measure-Object -Property Length -Sum).Sum
    Write-Host "$($files.Count) files, $bytes bytes"
    Write-Host "Deploy only this folder"
    Write-Output $site
} finally {
    $env:PYTHONPATH = $previousPythonPath
    Pop-Location
}
