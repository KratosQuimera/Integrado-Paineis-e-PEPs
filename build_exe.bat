@echo off
cd /d "%~dp0"
title Gerador de Executavel (.EXE) - Central PEPS e Paineis
echo ========================================================
echo   Gerando executavel unico (.EXE) com PyInstaller...
echo ========================================================
echo.

if not exist "Central_PEPS_Panel_Unificado.py" (
    echo [ERRO] Arquivo "Central_PEPS_Panel_Unificado.py" nao encontrado nesta pasta!
    echo Pasta atual: "%CD%"
    pause
    exit /b 1
)

python -m pip install --upgrade pip pyinstaller customtkinter
if errorlevel 1 (
    echo [ERRO] Falha ao instalar PyInstaller ou CustomTkinter.
    pause
    exit /b 1
)

set ICON_ARGS=
if exist "icone.ico" (
    set ICON_ARGS=--icon="icone.ico" --add-data "icone.ico;."
)

python -m PyInstaller --noconfirm --onefile --windowed --collect-all customtkinter %ICON_ARGS% --name "CentralPEPSPanel" Central_PEPS_Panel_Unificado.py
if errorlevel 1 (
    echo [ERRO] Falha ao gerar o arquivo .EXE.
    pause
    exit /b 1
)

echo.
echo ========================================================
echo   Concluido! O arquivo "CentralPEPSPanel.exe" foi salvo
echo   dentro da pasta "dist\".
echo ========================================================
pause
