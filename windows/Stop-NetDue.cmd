@echo off
setlocal
title NetDue - Local preview
python -I -B "%~dp0runtime\launcher.py" --stop
if errorlevel 1 (
  echo Keep the entire package together. NetDue needs Python 3.11 or newer on PATH.
  pause
  exit /b 1
)
endlocal
