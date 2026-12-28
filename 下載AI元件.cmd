@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if exist "%~dp0python\python.exe" (
  set "TAIKE_PY=%~dp0python\python.exe"
) else (
  set "TAIKE_PY=python"
)
"%TAIKE_PY%" -X utf8 -B "%~dp0first_setup.py" --ask
echo.
pause
