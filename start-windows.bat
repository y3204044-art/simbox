@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "dist" (
  echo בונה את הממשק בפעם הראשונה...
  call npm run build
)
echo מפעיל את נטסטיק האב...
start "" http://127.0.0.1:4177
node server/index.js
