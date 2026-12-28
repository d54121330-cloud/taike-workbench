@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if not exist "%~dp0ai\model.gguf" (
  if not exist "%~dp0本機資料\略過AI下載.txt" (
    if exist "%~dp0python\python.exe" (
      "%~dp0python\python.exe" -X utf8 -B "%~dp0first_setup.py"
    ) else (
      python -X utf8 -B "%~dp0first_setup.py"
    )
    if errorlevel 1 (
      echo AI download failed. Check network and double-click again.
      pause
      exit /b 1
    )
  )
)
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
