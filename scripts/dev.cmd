@echo off
setlocal
set "ROOT=%~dp0.."
set "PYTHON=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not exist "%PYTHON%" set "PYTHON=python"
pushd "%ROOT%"
if not exist "web\dist\index.html" (
  echo Frontend non construit. Lancez scripts\build-web.cmd avant le mode production.
)
"%PYTHON%" -m uvicorn api.main:app --host 127.0.0.1 --port 8000
popd
exit /b %ERRORLEVEL%
