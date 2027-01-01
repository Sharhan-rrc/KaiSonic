@echo off
setlocal
cd /d "%~dp0"
if exist ".runtime\rustup\toolchains\stable-x86_64-pc-windows-gnu\bin\cargo.exe" (
 set "CARGO_HOME=%~dp0.runtime\cargo"
 set "RUSTUP_HOME=%~dp0.runtime\rustup"
 set "PATH=%~dp0.runtime\rustup\toolchains\stable-x86_64-pc-windows-gnu\bin;%~dp0.runtime\mingw64\bin;%PATH%"
)
if not exist ".runtime\tmp" mkdir ".runtime\tmp"
set "TEMP=%~dp0.runtime\tmp"
set "TMP=%TEMP%"
set CARGO_INCREMENTAL=0
set CARGO_BUILD_JOBS=4
call npm run build || exit /b 1
if /i "%~1"=="test" (
 cargo test --locked --manifest-path src-tauri\Cargo.toml
 if errorlevel 1 exit /b 1
 exit /b 0
)
set "BUILD_DIR=debug"
set "BUILD_FLAGS="
if /i "%~1"=="release" (
 set "BUILD_DIR=release"
 set "BUILD_FLAGS=--release"
)
cargo build --locked %BUILD_FLAGS% --manifest-path src-tauri\Cargo.toml
if errorlevel 1 exit /b 1
for /d %%D in (".runtime\vendor\webview2-com-sys-*") do if exist "%%D\x64\WebView2Loader.dll" copy /y "%%D\x64\WebView2Loader.dll" "src-tauri\target\%BUILD_DIR%\WebView2Loader.dll" >nul
