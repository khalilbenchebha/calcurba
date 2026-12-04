@echo off
setlocal
set "PYTHON=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not exist "%PYTHON%" set "PYTHON=python"

"%PYTHON%" -m ruff check .
if errorlevel 1 exit /b %ERRORLEVEL%

"%PYTHON%" -m mypy engine ai api reporting
if errorlevel 1 exit /b %ERRORLEVEL%

"%PYTHON%" -m pytest -q
exit /b %ERRORLEVEL%
