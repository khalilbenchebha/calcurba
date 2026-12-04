@echo off
setlocal
set "ROOT=%~dp0.."
set "NODE_DIR=%LOCALAPPDATA%\Programs\nodejs"
if exist "%NODE_DIR%\npm.cmd" set "PATH=%NODE_DIR%;%PATH%"
if not exist "%ROOT%\web\node_modules" (
  pushd "%ROOT%\web"
  call npm install --no-audit --no-fund
  if errorlevel 1 goto :error
  popd
)
pushd "%ROOT%\web"
call npm run typecheck
if errorlevel 1 goto :error
popd
exit /b 0
:error
popd
exit /b 1
