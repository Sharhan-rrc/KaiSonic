@echo off
setlocal
cd /d "%~dp0"
if exist "src-tauri\target\debug\kaisonic.exe" (
 start "" "%~dp0src-tauri\target\debug\kaisonic.exe"
) else (
 echo KaiSonic has not been built. Run Build KaiSonic.cmd first.
 pause
 exit /b 1
)
