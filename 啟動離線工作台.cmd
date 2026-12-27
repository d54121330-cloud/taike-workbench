@echo off
setlocal
cd /d "%~dp0"
set "TAIKE_PYW=%LOCALAPPDATA%\Microsoft\WindowsApps\pythonw.exe"
if exist "%TAIKE_PYW%" (
  start "" "%TAIKE_PYW%" "%~dp0start_workbench.py"
  exit /b 0
)
where pythonw >nul 2>nul
if %errorlevel%==0 (
  start "" pythonw "%~dp0start_workbench.py"
  exit /b 0
)
echo Python runtime not found. Please install Python 3 or contact support.
pause
exit /b 1
