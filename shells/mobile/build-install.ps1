# Build and install Android shell

$ErrorActionPreference = "Stop"

# ไปที่ mobile root
cd "$PSScriptRoot"

Write-Host "=== Building shim ==="
npm run build:shim

Write-Host "=== Cleaning Android build ==="
cd android
.\gradlew.bat clean

Write-Host "=== Building APK ==="
.\gradlew.bat assembleDebug

Write-Host "=== Installing APK ==="
cd app\build\outputs\apk\debug

adb install -r app-debug.apk

Write-Host "=== Done ==="

cd ../../../../../..