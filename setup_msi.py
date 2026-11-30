import os
import sys
import customtkinter
from cx_Freeze import Executable, setup

# Localiza automaticamente a pasta de temas/ativos do CustomTkinter
ctk_path = os.path.dirname(customtkinter.__file__)

include_files = [
    (ctk_path, "customtkinter"),
]

# Inclui os JSONs separados caso existam na pasta do projeto
for arquivo_json in ("config_paineis_totens.json", "config_peps.json"):
    if os.path.exists(arquivo_json):
        include_files.append((arquivo_json, arquivo_json))

build_exe_options = {
    "include_msvcr": True,
    "packages": [
        "customtkinter",
        "tkinter",
        "json",
        "csv",
        "subprocess",
        "threading",
        "concurrent.futures",
    ],
    "include_files": include_files,
    "excludes": [
        "PySide6",
        "PySide2",
        "PyQt5",
        "PyQt6",
        "shiboken6",
        "shiboken2",
        "PIL.ImageQt",
        "wx",
        "matplotlib",
        "numpy",
        "scipy",
        "pandas",
        "pytest",
        "unittest",
        "test",
    ],
}

# Tabela de atalhos para Área de Trabalho e Menu Iniciar no instalador MSI
shortcut_table = [
    (
        "DesktopShortcut",
        "DesktopFolder",
        "Central PEPS e Paineis",
        "TARGETDIR",
        "[TARGETDIR]CentralPEPSPanel.exe",
        None,
        "Painel Centralizado de Monitoramento Hospitalar",
        None,
        None,
        None,
        None,
        "TARGETDIR",
    ),
    (
        "StartMenuShortcut",
        "ProgramMenuFolder",
        "Central PEPS e Paineis",
        "TARGETDIR",
        "[TARGETDIR]CentralPEPSPanel.exe",
        None,
        "Painel Centralizado de Monitoramento Hospitalar",
        None,
        None,
        None,
        None,
        "TARGETDIR",
    ),
]

bdist_msi_options = {
    "upgrade_code": "{8B6F4C2A-9D31-4E5B-A1C2-7F8E9D0A1B2C}",
    "add_to_path": False,
    "initial_target_dir": r"[ProgramFiles64Folder]\CentralPEPSPanel",
    "data": {"Shortcut": shortcut_table},
}

base = "gui" if sys.platform == "win32" else None

executables = [
    Executable(
        script="Central_PEPS_Panel_Unificado.py",
        base=base,
        target_name="CentralPEPSPanel.exe",
        # icon="icone.ico",  # Opcional: descomente se possuir um arquivo icone.ico
    )
]

setup(
    name="Central PEPS e Paineis",
    version="6.0.0",
    description="Gerenciador Hospitalar Centralizado (Paineis, Totens e PEPS)",
    author="Wagner & Elias",
    packages=[],
    py_modules=[],
    options={
        "build_exe": build_exe_options,
        "bdist_msi": bdist_msi_options,
    },
    executables=executables,
)
