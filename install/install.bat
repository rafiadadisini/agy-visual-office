@echo off
REM Meneruskan eksekusi instalasi Windows ke skrip PowerShell dan mengembalikan kode keluarnya.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
exit /b %ERRORLEVEL%
