@echo off
rem Production launcher: no reload, one worker (the in-memory auth rate limiter
rem is per process), proxy headers enabled for a local reverse proxy.
setlocal
set "ROOT=%~dp0.."
set "PYTHON=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not exist "%PYTHON%" set "PYTHON=python"
if "%CALC_HOST%"=="" set "CALC_HOST=127.0.0.1"
if "%CALC_PORT%"=="" set "CALC_PORT=8000"
pushd "%ROOT%"
"%PYTHON%" -m uvicorn api.main:app --host %CALC_HOST% --port %CALC_PORT% --workers 1 --proxy-headers --forwarded-allow-ips="127.0.0.1"
popd
exit /b %ERRORLEVEL%
