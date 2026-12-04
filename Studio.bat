@echo off
rem 3D Animation Studio launcher: builds once, starts the local server and opens it as an app window.
rem   Studio.bat          -> opens the Studio
rem   Studio.bat chizma   -> opens straight into the Chizma Sahna section
rem After changing the code, delete .next\BUILD_ID (or run "npm run build") so the next launch rebuilds.
cd /d "%~dp0"
set "URL=http://localhost:3210/"
if /i "%~1"=="chizma" set "URL=http://localhost:3210/#chizma-sahna"
if not exist node_modules call npm install
if not exist .next\BUILD_ID call npm run build
rem Start the server only if it is not already running.
powershell -NoProfile -Command "try{(Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 http://localhost:3210/)|Out-Null;exit 0}catch{exit 1}" >nul 2>&1
if errorlevel 1 (
  start "3D Studio server" /min cmd /c "npx next start -p 3210"
  timeout /t 4 /nobreak >nul
)
start "" msedge --app=%URL% || start "" %URL%
