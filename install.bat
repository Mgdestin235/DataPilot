@echo off
title Installation de DataPilot
cd /d "%~dp0"
echo ============================================
echo    Installation de DataPilot
echo ============================================
echo.

rem --- 1. Trouver ou installer Python ---
set "PY=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if exist "%PY%" goto deps

where python >nul 2>&1
if %errorlevel%==0 (
    set "PY=python"
    goto deps
)

echo Python introuvable : installation de Python 3.12 via winget...
winget install -e --id Python.Python.3.12 --scope user --silent --accept-package-agreements --accept-source-agreements
set "PY=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not exist "%PY%" (
    echo ECHEC : Python n'a pas pu etre installe automatiquement.
    echo Installez-le depuis https://www.python.org/downloads/ puis relancez ce script.
    pause
    exit /b 1
)

:deps
echo.
echo Installation des dependances (cela peut prendre plusieurs minutes)...
"%PY%" -m pip install --timeout 300 --retries 5 -r requirements.txt
if errorlevel 1 (
    echo.
    echo ECHEC du telechargement des dependances - verifiez votre connexion
    echo internet puis relancez ce script : il reprendra ou il s'est arrete.
    pause
    exit /b 1
)

rem --- 2. Raccourci sur le bureau ---
echo.
echo Creation du raccourci sur le bureau...
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\DataPilot.lnk'); $s.TargetPath='%~dp0Lancer_DataPilot.bat'; $s.WorkingDirectory='%~dp0'; $s.IconLocation='%SystemRoot%\System32\shell32.dll,21'; $s.Save()"

echo.
echo ============================================
echo  Installation terminee !
echo  Double-cliquez sur le raccourci "DataPilot"
echo  de votre bureau pour lancer l'application.
echo ============================================
pause
