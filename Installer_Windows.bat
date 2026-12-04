@echo off
chcp 65001 >nul
title Installation AquaSol
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0outils\installer_windows.ps1"
