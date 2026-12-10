@echo off
rem 3D Animation Studio launcher: builds once, starts the local server and opens it as an app window.
rem   Studio.bat          -> opens the Studio
rem When the code is newer than the last build, it rebuilds and restarts the server automatically.
cd /d "%~dp0"
set "URL=http://localhost:3210/"
if not exist node_modules call npm install
rem Code changed since the last build? Drop the old build and stop the old server (it would keep serving old code).
powershell -NoProfile -Command "$b='.next\BUILD_ID'; if(!(Test-Path $b)){exit 0}; $t=(Get-Item $b).LastWriteTime; $new=Get-ChildItem app,components,hooks,lib,store,types,public -Recurse -File -ErrorAction SilentlyContinue | Where-Object {$_.LastWriteTime -gt $t} | Select-Object -First 1; if($new){Remove-Item $b; Get-NetTCPConnection -LocalPort 3210 -State Listen -ErrorAction SilentlyContinue | ForEach-Object {Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue}}"
if not exist .next\BUILD_ID call npm run build
rem Start the server only if it is not already running.
powershell -NoProfile -Command "try{(Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 http://localhost:3210/)|Out-Null;exit 0}catch{exit 1}" >nul 2>&1
if errorlevel 1 (
  start "3D Studio server" /min cmd /c "npx next start -p 3210"
  timeout /t 4 /nobreak >nul
)
start "" msedge --app=%URL% || start "" %URL%
