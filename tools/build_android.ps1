# Сборка APK для телефона
$root = Split-Path $PSScriptRoot -Parent
# Нужны JDK 17 (JAVA_HOME) и Android SDK (ANDROID_HOME)
robocopy "$root\www" "$root\android\app\src\main\assets\www" /MIR /NJH /NJS /NFL /NDL | Out-Null
Push-Location "$root\android"; & .\gradlew.bat assembleRelease --console=plain -q; $c = $LASTEXITCODE; Pop-Location
if ($c) { exit $c }
New-Item -ItemType Directory -Force "$root\APK" | Out-Null
Copy-Item "$root\android\app\build\outputs\apk\release\app-release.apk" "$root\APK\Iskra.apk" -Force
Get-Item "$root\APK\Iskra.apk" | Select-Object FullName, Length
exit 0