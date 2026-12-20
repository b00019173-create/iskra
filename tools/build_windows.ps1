# Сборка версии для Windows: готовая папка «Искра для Windows»
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
# Распакованный Electron: переменная ELECTRON_DIR или node_modules (npm install electron)
$electron = if ($env:ELECTRON_DIR) { $env:ELECTRON_DIR } else { Join-Path $root 'node_modules\electron\dist' }
if (-not (Test-Path $electron)) { throw 'Не найден Electron: задайте ELECTRON_DIR или выполните npm install electron' }
$out = Join-Path $root 'Искра для Windows'
$app = Join-Path $out 'resources\app'
if (-not (Test-Path $out)) { Copy-Item $electron $out -Recurse }
if (Test-Path (Join-Path $out 'electron.exe')) { Move-Item (Join-Path $out 'electron.exe') (Join-Path $out 'Искра.exe') -Force }
$def = Join-Path $out 'resources\default_app.asar'
if (Test-Path $def) { Remove-Item $def }
New-Item -ItemType Directory -Force $app, (Join-Path $out 'resources\ffmpeg') | Out-Null
robocopy (Join-Path $root 'www') (Join-Path $app 'www') /MIR /NJH /NJS /NFL /NDL | Out-Null
Copy-Item (Join-Path $root 'desktop\*') $app -Force
$ff = Join-Path $out 'resources\ffmpeg\ffmpeg.exe'
if (-not (Test-Path $ff)) { Copy-Item (Get-Command ffmpeg).Source $ff }
"Готово: $out"
exit 0
