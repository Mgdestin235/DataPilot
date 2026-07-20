@echo off
title DataPilot - Mode telephone (Android)
cd /d "%~dp0"

set "PY=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not exist "%PY%" set "PY=python"

"%PY%" telephone_info.py

"%PY%" -m streamlit run app.py --server.headless true --server.address 0.0.0.0 --browser.gatherUsageStats false
pause
