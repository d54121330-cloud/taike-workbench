@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if exist "%~dp0python\python.exe" (
  set "TAIKE_PY=%~dp0python\python.exe"
) else (
  set "TAIKE_PY=python"
)
"%TAIKE_PY%" -X utf8 -B -c "import program_updater; r=program_updater.update_program(); print('已是最新版。' if not r['count'] else '已更新 %d 個檔案。' % r['count'])"
echo.
echo 更新完成後，請關閉工作台（如果開著）再重新雙擊「啟動離線工作台.cmd」。
pause
