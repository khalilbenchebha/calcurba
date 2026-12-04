@echo off
rem Online SQLite backup (safe while the API is running).
rem Usage: scripts\backup.cmd [--db path] [--out file]
setlocal
set "ROOT=%~dp0.."
set "PYTHON=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not exist "%PYTHON%" set "PYTHON=python"
pushd "%ROOT%"
"%PYTHON%" -m api.backup %*
popd
exit /b %ERRORLEVEL%
