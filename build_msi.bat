@echo off
cd /d "%~dp0"
title Gerador de Instalador MSI - Central unificada Peps e Paineis
echo ========================================================
echo   Gerando instalador .MSI com cx_Freeze...
echo ========================================================
echo.

if not exist "setup_msi.py" (
    echo [ERRO] Arquivo "setup_msi.py" nao encontrado nesta pasta!
    echo Pasta atual: "%CD%"
    pause
    exit /b 1
)

if not exist "Central_PEPS_Panel_Unificado.py" (
    echo [ERRO] Arquivo "Central_PEPS_Panel_Unificado.py" nao encontrado nesta pasta!
    echo Pasta atual: "%CD%"
    pause
    exit /b 1
)

if exist "build" rmdir /s /q "build"

python -m pip install --upgrade pip cx_Freeze customtkinter
if errorlevel 1 (
    echo [ERRO] Falha ao instalar dependencias. Verifique se o Python esta no PATH.
    pause
    exit /b 1
)

python setup_msi.py bdist_msi
if errorlevel 1 (
    echo [ERRO] Falha ao gerar o arquivo .MSI.
    pause
    exit /b 1
)

echo.
echo ========================================================
echo   Concluido! O arquivo .MSI foi salvo na pasta "dist".
echo ========================================================
pause
