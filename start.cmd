@echo off
chcp 65001 >nul
cd /d "%~dp0"

where py >nul 2>&1
if not errorlevel 1 (
  py -3 server.py %*
  goto :done
)

where python >nul 2>&1
if not errorlevel 1 (
  python server.py %*
  goto :done
)

echo 未检测到 Python 3，请先安装 Python 3.10 或更高版本：https://www.python.org/downloads/
pause
exit /b 1

:done
if errorlevel 1 (
  pause
  exit /b 1
)
