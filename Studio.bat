@echo off
rem 3D Animation Studio launcher: builds once, starts the local server and opens it as an app window.
cd /d "%~dp0"
if not exist node_modules call npm install
if not exist .next\BUILD_ID call npm run build
start "" /min cmd /c "npx next start -p 3210"
timeout /t 4 /nobreak >nul
start "" msedge --app=http://localhost:3210 || start http://localhost:3210
