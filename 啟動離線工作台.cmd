@echo off
setlocal
cd /d "%~dp0"
if exist "%~dp0python\pythonw.exe" (
  start "" "%~dp0python\pythonw.exe" "%~dp0start_workbench.py"
  exit /b 0
)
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
echo Python runtime not found. Please use the complete package from Releases or install Python 3.
pause
exit /b 1
