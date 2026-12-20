param([string]$js,[string]$dir,[int]$sec=100,[string[]]$extra=@())
$exe=Get-ChildItem (Join-Path (Split-Path $PSScriptRoot -Parent) '*\*.exe') | Select-Object -First 1 -Expand FullName
$p=Start-Process $exe -ArgumentList (@('--script',"`"$js`"")+$extra) -RedirectStandardOutput "$dir\out.txt" -RedirectStandardError "$dir\err.txt" -PassThru
$null=$p.Handle; $p.WaitForExit($sec*1000)|Out-Null; if(-not $p.HasExited){'TIMEOUT'; Stop-Process -Id $p.Id -Force}
Get-Content "$dir\out.txt" -Encoding UTF8; Get-Content "$dir\err.txt" -Encoding UTF8 -Tail 6