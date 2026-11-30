import customtkinter as ctk
from tkinter import filedialog, messagebox
import subprocess
import threading
import os
import time
import sys
import json
import re
import csv
import shutil
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor

try:
    import winsound
except ImportError:
    winsound = None

# --- CONFIGURAÇÕES TÉCNICAS UNIFICADAS (PEPSv5 + Panelv4 + Auto-Reinício 3h) ---
ctk.set_appearance_mode("Dark")
ctk.set_default_color_theme("blue")

TEMPO_ESPERA = 30
INTERVALO_AUTO_REINICIO_SEG = 3 * 60 * 60  # 3 horas (10.800 segundos)
ARQUIVO_PAINEIS_TOTENS = "config_paineis_totens.json"
ARQUIVO_PEPS = "config_peps.json"
ARQUIVO_AUDITORIA = "historico_auditoria.log"

# Paleta alinhada ao Painel Web NOC
BG_MAIN = "#060a13"
BG_SURFACE = "#0f172a"
BG_CARD = "#0b1220"
BG_SUBTLE = "#162033"
BORDER_COLOR = "#1e293b"
BORDER_CARD = "#263349"
TEXT_PRIMARY = "#f8fafc"
TEXT_MUTED = "#94a3b8"
ACCENT_BLUE = "#2563eb"
ACCENT_BLUE_HOVER = "#1d4ed8"


_BASE_DIR_CACHE = None


def base_dir_path():
    global _BASE_DIR_CACHE
    if _BASE_DIR_CACHE is not None:
        return _BASE_DIR_CACHE
    if getattr(sys, "frozen", False):
        exe_dir = os.path.dirname(sys.executable)
        try:
            test_file = os.path.join(exe_dir, ".write_test")
            with open(test_file, "w", encoding="utf-8") as f:
                f.write("1")
            os.remove(test_file)
            _BASE_DIR_CACHE = exe_dir
            return _BASE_DIR_CACHE
        except Exception:
            local_dir = os.path.join(os.environ.get("LOCALAPPDATA", os.path.expanduser("~")), "CentralPEPSPanel")
            os.makedirs(local_dir, exist_ok=True)
            for fname in (ARQUIVO_PAINEIS_TOTENS, ARQUIVO_PEPS):
                src = os.path.join(exe_dir, fname)
                dst = os.path.join(local_dir, fname)
                if os.path.exists(src) and not os.path.exists(dst):
                    try:
                        shutil.copy2(src, dst)
                    except Exception:
                        pass
            _BASE_DIR_CACHE = local_dir
            return _BASE_DIR_CACHE
    _BASE_DIR_CACHE = os.path.dirname(os.path.abspath(__file__))
    return _BASE_DIR_CACHE


DADOS_DEFAULT_PAINEIS_TOTENS = {
    "versao": "6.0-PAINEIS-TOTENS",
    "paineis": [{"host": "PAINEL-REC-01", "desc": "Recepção Central"}],
    "totens": [{"host": "TOTEM-ENT-01", "desc": "Portaria Principal"}],
}

DADOS_DEFAULT_PEPS = {
    "versao": "6.0-PEPS",
    "peps": [{"host": "PEPS-ENF-01", "desc": "Estação Enfermagem"}],
}

TEXTO_MANUAL = """📑 MANUAL DO USUÁRIO: CENTRAL PEPS & PAINÉIS UNIFICADA

1. IMPORTAÇÃO SEPARADA DE JSON (SEM CONFLITOS)
• Painéis & Totens: Salvo em 'config_paineis_totens.json' (exibe botões Z, A, V, R, X).
• PEPS: Salvo em 'config_peps.json' (exibe monitoramento compacto, sem botões de apoio).
• Mesmo que um mesmo host exista nos dois arquivos, cada painel mantém seu estado, latência e SLA independentes.

2. MONITORAMENTO AUTOMÁTICO (30s) & LATÊNCIA REAL
• Ping ICMP com leitura de latência real em milissegundos (<1ms / Xms) e média global no painel.
• 1 a 9 Falhas: O dispositivo sobe para o TOPO da seção com borda piscando em vermelho.
• 10 Falhas: Emite alerta sonoro (BEEP), pausa automaticamente e vai para o final da lista em âmbar.

3. BOTÕES DE AÇÃO (PAINÉIS E TOTENS)
[ Z ] - Zerar/Pausar | [ A ] - Ativar | [ V ] - VNC | [ R ] - Reset Remoto | [ X ] - Remover

4. REINÍCIO AUTOMÁTICO A CADA 3 HORAS & AUDITORIA
• A cada 3 horas (10.800s), o sistema para todos os serviços/tarefas ativos de forma controlada,
  salva os dados de disponibilidade, reinicia tudo logo em seguida e grava a auditoria em 'historico_auditoria.log'.
"""


def decodificar_saida_ping(raw_bytes):
    if not raw_bytes:
        return ""
    for enc in ("utf-8", "cp850", "cp1252", "latin-1"):
        try:
            return raw_bytes.decode(enc)
        except Exception:
            continue
    return raw_bytes.decode("latin-1", errors="ignore")


def extrair_latencia_ping(stdout_text, elapsed_ms):
    # 1. Trata caso sub-milissegundo explícito no Windows ("tempo<1ms" ou "time<1ms")
    if re.search(r"(?:tempo|time|zeit|temps)\s*<\s*1\s*ms", stdout_text, re.IGNORECASE):
        return "<1ms", 1

    # 2. Captura "tempo=12ms", "time=12.4 ms", "tempo = 8 ms", etc.
    m = re.search(
        r"(?:tempo|time|zeit|temps)\s*[=<]\s*(\d+(?:[.,]\d+)?)\s*ms",
        stdout_text,
        re.IGNORECASE,
    )
    if m:
        val = float(m.group(1).replace(",", "."))
        ms_int = max(1, int(round(val)))
        return f"{ms_int}ms", ms_int

    # 3. Captura linha de resumo ("Média = 12ms" / "Average = 12ms")
    m_avg = re.search(
        r"(?:M[eé]dia|Average|Moyenne)\s*=\s*(\d+)\s*ms",
        stdout_text,
        re.IGNORECASE,
    )
    if m_avg:
        ms_int = int(m_avg.group(1))
        if ms_int <= 0:
            return "<1ms", 1
        return f"{ms_int}ms", ms_int

    # 4. Fallback cronometrado para garantir que ping bem-sucedido nunca mostre 0ms
    ms_int = max(1, int(round(elapsed_ms)))
    return f"{ms_int}ms", ms_int


class AppGerenciadorUnificado(ctk.CTk):
    def __init__(self):
        super().__init__()
        self.title("Central unificada Peps e Paineis - By Wagner")
        self.geometry("1480x920")
        self.minsize(1160, 720)
        self.configure(fg_color=BG_MAIN)
        self._aplicar_icone_janela()

        self.total_execucoes = 0
        self.ciclos_reinicio = 0
        self.segundos_ate_reinicio = INTERVALO_AUTO_REINICIO_SEG
        self.segundos_ate_varredura = TEMPO_ESPERA
        self.reiniciando_sistema = False
        self.monitoramento_ativo = True
        self.varredura_em_andamento = False

        self.nav_atual = "painel"
        self.filtro_status = "all"
        self.secao_selecionada = "all"

        self.tarefas = [
            {"id": "icmp_paineis", "nome": "Monitoramento ICMP — Painéis", "intervalo": "30s", "ativo": True, "execucoes": 0},
            {"id": "icmp_totens", "nome": "Monitoramento ICMP — Totens", "intervalo": "30s", "ativo": True, "execucoes": 0},
            {"id": "sync_peps", "nome": "Sincronizador de Estações PEPS", "intervalo": "30s", "ativo": True, "execucoes": 0},
            {"id": "sla_auditoria", "nome": "Coletor de Métricas SLA & Auditoria", "intervalo": "30s", "ativo": True, "execucoes": 0},
        ]

        # Estados indexados por UID exclusivo: "grupo::secao::host"
        self.itens_por_uid = {}
        self.falhas_consecutivas = {}
        self.hosts_ativos = {}
        self.timestamps_queda = {}
        self.latencias_texto = {}
        self.latencias_num = {}
        self.historico_disponibilidade = {}

        # Widgets indexados por UID
        self.widgets_status = {}
        self.widgets_row = {}
        self.secoes = {}
        self.blink_state = False

        self.dados_paineis_totens = self.carregar_json_grupo("paineis_totens")
        self.dados_peps = self.carregar_json_grupo("peps")
        self.secoes = self.extrair_secoes_unificadas()
        self.inicializar_estados()

        self._construir_estrutura_ui()
        self.desenhar_lista_na_tela()
        self.atualizar_dashboard()

        self.salvar_auditoria("INFO", "Sistema unificado iniciado com JSONs separados. Auto-reinício configurado para 3 horas.")
        self.ciclo_piscar()
        threading.Thread(target=self.loop_monitoramento, daemon=True).start()
        threading.Thread(target=self.loop_auto_reinicio_3h, daemon=True).start()

    def _aplicar_icone_janela(self):
        candidatos = []
        if hasattr(sys, "_MEIPASS"):
            candidatos.append(os.path.join(sys._MEIPASS, "icone.ico"))
        if getattr(sys, "frozen", False):
            candidatos.append(os.path.join(os.path.dirname(sys.executable), "icone.ico"))
        candidatos.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), "icone.ico"))
        for caminho in candidatos:
            if os.path.exists(caminho):
                try:
                    self.iconbitmap(caminho)
                    break
                except Exception:
                    pass

    # ---------------- ESTRUTURA VISUAL ALINHADA AO PAINEL WEB ---------------- #
    def _construir_estrutura_ui(self):
        self.grid_columnconfigure(0, weight=0)
        self.grid_columnconfigure(1, weight=1)
        self.grid_rowconfigure(0, weight=1)

        # 1. SIDEBAR ESQUERDA
        self.sidebar = ctk.CTkFrame(self, width=225, fg_color=BG_SURFACE, corner_radius=0, border_width=1, border_color=BORDER_COLOR)
        self.sidebar.grid(row=0, column=0, sticky="nsew")
        self.sidebar.grid_propagate(False)
        self.sidebar.grid_rowconfigure(2, weight=1)

        brand_box = ctk.CTkFrame(self.sidebar, height=58, fg_color="transparent")
        brand_box.grid(row=0, column=0, sticky="ew", padx=16, pady=(8, 4))
        ctk.CTkLabel(
            brand_box,
            text="Central PEPS",
            font=("Segoe UI", 18, "bold"),
            text_color=TEXT_PRIMARY,
            anchor="w",
        ).pack(side="left", pady=8)

        ctk.CTkFrame(self.sidebar, height=1, fg_color=BORDER_COLOR).grid(row=0, column=0, sticky="sew")

        nav_frame = ctk.CTkFrame(self.sidebar, fg_color="transparent")
        nav_frame.grid(row=1, column=0, sticky="new", padx=10, pady=12)

        self.nav_buttons = {}
        nav_items = [
            ("painel", "Painel Central"),
            ("dispositivos", "Dispositivos & Hosts"),
            ("tarefas", "Tarefas & Serviços"),
            ("auditoria", "Ciclo 3h & Auditoria"),
            ("config", "JSON, SLA & Export"),
        ]
        for nav_id, label in nav_items:
            btn = ctk.CTkButton(
                nav_frame,
                text=label,
                anchor="w",
                height=36,
                corner_radius=8,
                font=("Segoe UI", 12, "bold"),
                command=lambda nid=nav_id: self.trocar_aba(nid),
            )
            btn.pack(fill="x", pady=2)
            self.nav_buttons[nav_id] = btn

        # Rodapé da Sidebar (Timer 3h + Manual)
        side_bottom = ctk.CTkFrame(self.sidebar, fg_color="transparent")
        side_bottom.grid(row=3, column=0, sticky="sew", padx=12, pady=12)

        timer_card = ctk.CTkFrame(side_bottom, fg_color=BG_CARD, border_width=1, border_color=BORDER_COLOR, corner_radius=10)
        timer_card.pack(fill="x", pady=(0, 8))
        ctk.CTkLabel(timer_card, text="Reinício 3h", font=("Segoe UI", 11), text_color=TEXT_MUTED, anchor="w").pack(fill="x", padx=12, pady=(8, 0))
        self.lbl_sidebar_timer = ctk.CTkLabel(timer_card, text="03:00:00", font=("Consolas", 16, "bold"), text_color=TEXT_PRIMARY, anchor="w")
        self.lbl_sidebar_timer.pack(fill="x", padx=12, pady=(2, 0))
        self.lbl_sidebar_cycles = ctk.CTkLabel(timer_card, text="0 ciclo(s) concluído(s)", font=("Segoe UI", 10), text_color=TEXT_MUTED, anchor="w")
        self.lbl_sidebar_cycles.pack(fill="x", padx=12, pady=(0, 8))

        ctk.CTkButton(
            side_bottom,
            text="Manual Operacional",
            height=32,
            corner_radius=8,
            fg_color=BG_SUBTLE,
            hover_color=BORDER_CARD,
            border_width=1,
            border_color=BORDER_COLOR,
            font=("Segoe UI", 11, "bold"),
            command=self.abrir_manual,
        ).pack(fill="x")

        ctk.CTkLabel(
            side_bottom,
            text="® by Wagner",
            font=("Segoe UI", 10),
            text_color="#64748b",
            anchor="w",
        ).pack(fill="x", padx=2, pady=(6, 0))

        # 2. ÁREA PRINCIPAL DIREITA
        self.main_area = ctk.CTkFrame(self, fg_color=BG_MAIN, corner_radius=0)
        self.main_area.grid(row=0, column=1, sticky="nsew")
        self.main_area.grid_columnconfigure(0, weight=1)
        self.main_area.grid_rowconfigure(1, weight=1)

        # Top Bar (Breadcrumb | Metadados | Botão Primário)
        self.topbar = ctk.CTkFrame(self.main_area, height=58, fg_color=BG_SURFACE, corner_radius=0, border_width=1, border_color=BORDER_COLOR)
        self.topbar.grid(row=0, column=0, sticky="ew")
        self.topbar.grid_propagate(False)

        self.lbl_breadcrumb = ctk.CTkLabel(
            self.topbar,
            text="Operações  /  Painel Central",
            font=("Segoe UI", 13, "bold"),
            text_color=TEXT_PRIMARY,
        )
        self.lbl_breadcrumb.pack(side="left", padx=20)

        self.btn_scan_now = ctk.CTkButton(
            self.topbar,
            text="Executar Varredura",
            height=34,
            corner_radius=8,
            fg_color=ACCENT_BLUE,
            hover_color=ACCENT_BLUE_HOVER,
            font=("Segoe UI", 12, "bold"),
            command=lambda: threading.Thread(target=self.executar_varredura_agora, daemon=True).start(),
        )
        self.btn_scan_now.pack(side="right", padx=20)

        self.lbl_topbar_meta = ctk.CTkLabel(
            self.topbar,
            text="Próx. varredura 30s  ·  Ciclo #0  ·  Latência média --ms",
            font=("Consolas", 11),
            text_color=TEXT_MUTED,
        )
        self.lbl_topbar_meta.pack(side="right", padx=16)

        # Container dinâmico de páginas
        self.content_container = ctk.CTkFrame(self.main_area, fg_color="transparent")
        self.content_container.grid(row=1, column=0, sticky="nsew", padx=18, pady=14)
        self.content_container.grid_columnconfigure(0, weight=1)
        self.content_container.grid_rowconfigure(0, weight=1)

        # Páginas empilhadas
        self.page_monitor = ctk.CTkFrame(self.content_container, fg_color="transparent")
        self.page_tarefas = ctk.CTkFrame(self.content_container, fg_color="transparent")
        self.page_auditoria = ctk.CTkFrame(self.content_container, fg_color="transparent")
        self.page_config = ctk.CTkFrame(self.content_container, fg_color="transparent")

        self._montar_pagina_monitor()
        self._montar_pagina_tarefas()
        self._montar_pagina_auditoria()
        self._montar_pagina_config()
        self.trocar_aba("painel")

    def _montar_pagina_monitor(self):
        self.page_monitor.grid_columnconfigure(0, weight=1)
        self.page_monitor.grid_rowconfigure(2, weight=1)

        # 4 KPI Cards Compactos
        kpi_row = ctk.CTkFrame(self.page_monitor, fg_color="transparent")
        kpi_row.grid(row=0, column=0, sticky="ew", pady=(0, 10))
        kpi_row.grid_columnconfigure((0, 1, 2, 3), weight=1, uniform="kpi")

        def make_kpi(col, title, val_color=TEXT_PRIMARY):
            card = ctk.CTkFrame(kpi_row, fg_color=BG_SURFACE, border_width=1, border_color=BORDER_COLOR, corner_radius=12)
            card.grid(row=0, column=col, padx=(0 if col == 0 else 6, 0 if col == 3 else 6), sticky="nsew")
            ctk.CTkLabel(card, text=title, font=("Segoe UI", 11), text_color=TEXT_MUTED, anchor="w").pack(fill="x", padx=14, pady=(10, 0))
            lbl_val = ctk.CTkLabel(card, text="0", font=("Segoe UI", 22, "bold"), text_color=val_color, anchor="w")
            lbl_val.pack(fill="x", padx=14, pady=(2, 0))
            lbl_sub = ctk.CTkLabel(card, text="-", font=("Segoe UI", 11), text_color=TEXT_MUTED, anchor="w")
            lbl_sub.pack(fill="x", padx=14, pady=(0, 10))
            return lbl_val, lbl_sub

        self.kpi_total_val, self.kpi_total_sub = make_kpi(0, "Total de Dispositivos")
        self.kpi_online_val, self.kpi_online_sub = make_kpi(1, "Online & Nominal", "#4ade80")
        self.kpi_alert_val, self.kpi_alert_sub = make_kpi(2, "Atenção / Offline", "#f87171")
        self.kpi_svc_val, self.kpi_svc_sub = make_kpi(3, "Serviços & Ciclo 3h", "#38bdf8")

        # Barra de Filtros e Ações Unificadas
        toolbar = ctk.CTkFrame(self.page_monitor, fg_color=BG_SURFACE, border_width=1, border_color=BORDER_COLOR, corner_radius=12)
        toolbar.grid(row=1, column=0, sticky="ew", pady=(0, 10))

        row_top = ctk.CTkFrame(toolbar, fg_color="transparent")
        row_top.pack(fill="x", padx=12, pady=(10, 6))

        self.entry_search = ctk.CTkEntry(
            row_top,
            placeholder_text="Filtrar por host ou descrição...",
            width=260,
            height=32,
            fg_color=BG_MAIN,
            border_color=BORDER_CARD,
        )
        self.entry_search.pack(side="left", padx=(0, 8))
        self.entry_search.bind("<KeyRelease>", lambda e: self.reordenar_listas())

        # Segmented Status Filters
        seg_box = ctk.CTkFrame(row_top, fg_color=BG_MAIN, border_width=1, border_color=BORDER_COLOR, corner_radius=8)
        seg_box.pack(side="left", padx=(0, 10))
        self.status_filter_btns = {}
        for fid, flabel in [("all", "Todos"), ("online", "Online"), ("alert", "Alertas"), ("offline", "Offline/Pausados")]:
            b = ctk.CTkButton(
                seg_box,
                text=flabel,
                height=26,
                width=70,
                corner_radius=6,
                font=("Segoe UI", 11, "bold"),
                command=lambda s=fid: self.definir_filtro_status(s),
            )
            b.pack(side="left", padx=2, pady=2)
            self.status_filter_btns[fid] = b

        # Botões de Ação à direita
        ctk.CTkButton(row_top, text="Reset Geral", height=30, width=96, corner_radius=8, fg_color="#dc2626", hover_color="#b91c1c", font=("Segoe UI", 11, "bold"), command=self.confirmar_reset_geral).pack(side="right", padx=(4, 0))
        ctk.CTkButton(row_top, text="Reiniciar Serviços", height=30, width=120, corner_radius=8, fg_color="#0c4a6e", hover_color="#075985", border_width=1, border_color="#0284c7", text_color="#7dd3fc", font=("Segoe UI", 11, "bold"), command=lambda: threading.Thread(target=self.executar_ciclo_reinicio, args=("Manual",), daemon=True).start()).pack(side="right", padx=4)
        ctk.CTkButton(row_top, text="Relatório SLA", height=30, width=102, corner_radius=8, fg_color=BG_SUBTLE, hover_color=BORDER_CARD, border_width=1, border_color=BORDER_CARD, text_color="#4ade80", font=("Segoe UI", 11, "bold"), command=self.gerar_relatorio_csv).pack(side="right", padx=4)
        ctk.CTkButton(row_top, text="Importar PEPS", height=30, width=106, corner_radius=8, fg_color=BG_SUBTLE, hover_color=BORDER_CARD, border_width=1, border_color=BORDER_CARD, text_color="#6ee7b7", font=("Segoe UI", 11, "bold"), command=lambda: self.importar_json_separado("peps")).pack(side="right", padx=4)
        ctk.CTkButton(row_top, text="Importar Painéis", height=30, width=116, corner_radius=8, fg_color=BG_SUBTLE, hover_color=BORDER_CARD, border_width=1, border_color=BORDER_CARD, text_color="#93c5fd", font=("Segoe UI", 11, "bold"), command=lambda: self.importar_json_separado("paineis_totens")).pack(side="right", padx=4)
        ctk.CTkButton(row_top, text="+ Host", height=30, width=72, corner_radius=8, fg_color=ACCENT_BLUE, hover_color=ACCENT_BLUE_HOVER, font=("Segoe UI", 11, "bold"), command=self.abrir_modal_adicionar_host).pack(side="right", padx=4)

        # Linha de Abas de Seção
        ctk.CTkFrame(toolbar, height=1, fg_color=BORDER_COLOR).pack(fill="x", padx=12)
        self.section_tabs_row = ctk.CTkFrame(toolbar, fg_color="transparent")
        self.section_tabs_row.pack(fill="x", padx=12, pady=6)

        # Área principal das seções (Cards)
        self.sections_container = ctk.CTkFrame(self.page_monitor, fg_color="transparent")
        self.sections_container.grid(row=2, column=0, sticky="nsew")

    def _montar_pagina_tarefas(self):
        self.page_tarefas.grid_columnconfigure((0, 1), weight=1, uniform="t")
        self.page_tarefas.grid_rowconfigure(0, weight=1)

        self.frm_tasks_list = ctk.CTkScrollableFrame(self.page_tarefas, label_text="SERVIÇOS & TAREFAS CENTRALIZADAS", fg_color=BG_SURFACE, border_width=1, border_color=BORDER_COLOR, corner_radius=12)
        self.frm_tasks_list.grid(row=0, column=0, padx=(0, 8), sticky="nsew")

        frm_audit_side = ctk.CTkFrame(self.page_tarefas, fg_color=BG_SURFACE, border_width=1, border_color=BORDER_COLOR, corner_radius=12)
        frm_audit_side.grid(row=0, column=1, padx=(8, 0), sticky="nsew")
        ctk.CTkLabel(frm_audit_side, text="Eventos Recentes de Serviços & Auditoria", font=("Segoe UI", 13, "bold"), text_color=TEXT_PRIMARY).pack(anchor="w", padx=14, pady=(12, 6))
        self.txt_auditoria_tarefas = ctk.CTkTextbox(frm_audit_side, font=("Consolas", 11), fg_color=BG_CARD, border_width=1, border_color=BORDER_COLOR)
        self.txt_auditoria_tarefas.pack(fill="both", expand=True, padx=12, pady=(0, 12))

    def _montar_pagina_auditoria(self):
        self.page_auditoria.grid_columnconfigure(0, weight=1)
        self.page_auditoria.grid_rowconfigure(1, weight=1)

        top_card = ctk.CTkFrame(self.page_auditoria, fg_color=BG_SURFACE, border_width=1, border_color=BORDER_COLOR, corner_radius=12)
        top_card.grid(row=0, column=0, sticky="ew", pady=(0, 10))
        self.lbl_audit_cycle_info = ctk.CTkLabel(
            top_card,
            text="Ciclo Automático de 3 Horas (10.800s) · Próximo reinício em 03:00:00",
            font=("Segoe UI", 14, "bold"),
            text_color=TEXT_PRIMARY,
        )
        self.lbl_audit_cycle_info.pack(side="left", padx=16, pady=14)
        ctk.CTkButton(
            top_card,
            text="Executar Parada & Reinício Agora",
            height=34,
            fg_color=ACCENT_BLUE,
            hover_color=ACCENT_BLUE_HOVER,
            font=("Segoe UI", 12, "bold"),
            command=lambda: threading.Thread(target=self.executar_ciclo_reinicio, args=("Disparo Manual (Aba Auditoria)",), daemon=True).start(),
        ).pack(side="right", padx=16, pady=10)

        log_card = ctk.CTkFrame(self.page_auditoria, fg_color=BG_SURFACE, border_width=1, border_color=BORDER_COLOR, corner_radius=12)
        log_card.grid(row=1, column=0, sticky="nsew")
        ctk.CTkLabel(log_card, text=f"Histórico de Auditoria Automática ({ARQUIVO_AUDITORIA})", font=("Segoe UI", 13, "bold"), text_color=TEXT_PRIMARY).pack(anchor="w", padx=16, pady=(12, 6))
        self.txt_auditoria = ctk.CTkTextbox(log_card, font=("Consolas", 11), fg_color=BG_CARD, border_width=1, border_color=BORDER_COLOR)
        self.txt_auditoria.pack(fill="both", expand=True, padx=14, pady=(0, 14))

    def _montar_pagina_config(self):
        self.page_config.grid_columnconfigure((0, 1), weight=1, uniform="cfg")
        self.page_config.grid_rowconfigure(1, weight=1)

        header = ctk.CTkFrame(self.page_config, fg_color=BG_SURFACE, border_width=1, border_color=BORDER_COLOR, corner_radius=12)
        header.grid(row=0, column=0, columnspan=2, sticky="ew", pady=(0, 10))
        ctk.CTkLabel(
            header,
            text="Importação Separada de JSON (Painéis & Totens vs. PEPS) & Exportação SLA",
            font=("Segoe UI", 14, "bold"),
            text_color=TEXT_PRIMARY,
        ).pack(side="left", padx=16, pady=12)
        ctk.CTkButton(header, text="Exportar SLA (.csv)", height=32, fg_color="#059669", hover_color="#047857", font=("Segoe UI", 11, "bold"), command=self.gerar_relatorio_csv).pack(side="right", padx=16, pady=10)

        self.cfg_card_pt = ctk.CTkFrame(self.page_config, fg_color=BG_SURFACE, border_width=1, border_color=BORDER_COLOR, corner_radius=12)
        self.cfg_card_pt.grid(row=1, column=0, padx=(0, 6), sticky="nsew")
        top_pt = ctk.CTkFrame(self.cfg_card_pt, fg_color="transparent")
        top_pt.pack(fill="x", padx=14, pady=10)
        ctk.CTkLabel(top_pt, text=f"1. Painéis & Totens ({ARQUIVO_PAINEIS_TOTENS})", font=("Segoe UI", 13, "bold")).pack(side="left")
        ctk.CTkButton(top_pt, text="Importar .json", height=28, width=110, fg_color=ACCENT_BLUE, command=lambda: self.importar_json_separado("paineis_totens")).pack(side="right")
        self.txt_json_pt = ctk.CTkTextbox(self.cfg_card_pt, font=("Consolas", 11), fg_color=BG_CARD, border_width=1, border_color=BORDER_COLOR)
        self.txt_json_pt.pack(fill="both", expand=True, padx=14, pady=(0, 14))

        self.cfg_card_peps = ctk.CTkFrame(self.page_config, fg_color=BG_SURFACE, border_width=1, border_color=BORDER_COLOR, corner_radius=12)
        self.cfg_card_peps.grid(row=1, column=1, padx=(6, 0), sticky="nsew")
        top_peps = ctk.CTkFrame(self.cfg_card_peps, fg_color="transparent")
        top_peps.pack(fill="x", padx=14, pady=10)
        ctk.CTkLabel(top_peps, text=f"2. Estações PEPS ({ARQUIVO_PEPS})", font=("Segoe UI", 13, "bold")).pack(side="left")
        ctk.CTkButton(top_peps, text="Importar .json", height=28, width=110, fg_color="#059669", command=lambda: self.importar_json_separado("peps")).pack(side="right")
        self.txt_json_peps = ctk.CTkTextbox(self.cfg_card_peps, font=("Consolas", 11), fg_color=BG_CARD, border_width=1, border_color=BORDER_COLOR)
        self.txt_json_peps.pack(fill="both", expand=True, padx=14, pady=(0, 14))

    def trocar_aba(self, nav_id):
        self.nav_atual = nav_id
        titulos = {
            "painel": "Operações  /  Painel Central",
            "dispositivos": "Operações  /  Dispositivos & Hosts",
            "tarefas": "Operações  /  Tarefas & Serviços",
            "auditoria": "Operações  /  Ciclo 3h & Auditoria",
            "config": "Operações  /  JSON, SLA & Export",
        }
        self.lbl_breadcrumb.configure(text=titulos.get(nav_id, "Painel Central"))

        for nid, btn in self.nav_buttons.items():
            if nid == nav_id:
                btn.configure(fg_color="#172554", text_color="#60a5fa", hover_color="#1e3a8a")
            else:
                btn.configure(fg_color="transparent", text_color=TEXT_MUTED, hover_color=BG_SUBTLE)

        for p in (self.page_monitor, self.page_tarefas, self.page_auditoria, self.page_config):
            p.grid_forget()

        if nav_id in ("painel", "dispositivos"):
            self.page_monitor.grid(row=0, column=0, sticky="nsew")
        elif nav_id == "tarefas":
            self.desenhar_aba_tarefas()
            self.atualizar_caixa_auditoria()
            self.page_tarefas.grid(row=0, column=0, sticky="nsew")
        elif nav_id == "auditoria":
            self.atualizar_caixa_auditoria()
            self.page_auditoria.grid(row=0, column=0, sticky="nsew")
        elif nav_id == "config":
            self.atualizar_editores_json()
            self.page_config.grid(row=0, column=0, sticky="nsew")

    def definir_filtro_status(self, status_id):
        self.filtro_status = status_id
        for fid, btn in self.status_filter_btns.items():
            if fid == status_id:
                btn.configure(fg_color=BG_SUBTLE, text_color=TEXT_PRIMARY)
            else:
                btn.configure(fg_color="transparent", text_color=TEXT_MUTED)
        self.reordenar_listas()

    def selecionar_secao_tab(self, sec_id):
        self.secao_selecionada = sec_id
        self.desenhar_lista_na_tela()
        self.reordenar_listas()

    # ---------------- JSON SEPARADO & ESTADOS ---------------- #
    def obter_caminho_json(self, grupo):
        pasta = base_dir_path()
        if grupo == "paineis_totens":
            candidatos = [os.path.join(pasta, ARQUIVO_PAINEIS_TOTENS), os.path.join(pasta, "config.json")]
        else:
            candidatos = [os.path.join(pasta, ARQUIVO_PEPS), os.path.join(pasta, "config_maquinas.json")]
        for c in candidatos:
            if os.path.exists(c):
                return c
        return candidatos[0]

    def carregar_json_grupo(self, grupo):
        caminho = self.obter_caminho_json(grupo)
        default = DADOS_DEFAULT_PAINEIS_TOTENS if grupo == "paineis_totens" else DADOS_DEFAULT_PEPS
        if not os.path.exists(caminho):
            try:
                with open(caminho, "w", encoding="utf-8") as f:
                    json.dump(default, f, indent=4, ensure_ascii=False)
            except Exception:
                pass
            return json.loads(json.dumps(default))
        try:
            with open(caminho, "r", encoding="utf-8-sig") as f:
                dados = json.load(f)
            if isinstance(dados, list):
                return {"peps" if grupo == "peps" else "paineis": dados}
            if isinstance(dados, dict):
                return dados
        except Exception as e:
            messagebox.showerror("Erro ao ler JSON", f"Erro em '{caminho}':\n{e}")
        return json.loads(json.dumps(default))

    def salvar_json_grupo(self, grupo, dados):
        caminho = os.path.join(base_dir_path(), ARQUIVO_PAINEIS_TOTENS if grupo == "paineis_totens" else ARQUIVO_PEPS)
        try:
            with open(caminho, "w", encoding="utf-8") as f:
                json.dump(dados, f, indent=4, ensure_ascii=False)
            return True
        except Exception as e:
            messagebox.showerror("Erro ao salvar JSON", f"Não foi possível salvar '{caminho}':\n{e}")
            return False

    def importar_json_separado(self, grupo):
        titulo = "Selecionar JSON de Painéis & Totens" if grupo == "paineis_totens" else "Selecionar JSON de PEPS"
        arquivo = filedialog.askopenfilename(title=titulo, filetypes=[("Arquivos JSON", "*.json"), ("Todos", "*.*")])
        if not arquivo:
            return
        try:
            with open(arquivo, "r", encoding="utf-8-sig") as f:
                dados = json.load(f)
            if isinstance(dados, list):
                dados = {"peps" if grupo == "peps" else "paineis": dados}
            if not isinstance(dados, dict):
                raise ValueError("O JSON deve ser um objeto com seções ou uma lista de hosts.")
            if grupo == "paineis_totens":
                self.dados_paineis_totens = dados
            else:
                self.dados_peps = dados
            self.salvar_json_grupo(grupo, dados)
            self.salvar_auditoria("CONFIG", f"JSON importado para '{grupo}': {os.path.basename(arquivo)}")
            self.secao_selecionada = "all"
            self.recarregar_sistema()
            messagebox.showinfo("Importação Concluída", f"Arquivo '{os.path.basename(arquivo)}' importado em '{grupo.upper()}' com sucesso!")
        except Exception as e:
            messagebox.showerror("Erro na Importação", f"Falha ao importar JSON:\n{e}")

    def atualizar_editores_json(self):
        if hasattr(self, "txt_json_pt"):
            self.txt_json_pt.configure(state="normal")
            self.txt_json_pt.delete("0.0", "end")
            self.txt_json_pt.insert("0.0", json.dumps(self.dados_paineis_totens, indent=2, ensure_ascii=False))
            self.txt_json_pt.configure(state="disabled")
        if hasattr(self, "txt_json_peps"):
            self.txt_json_peps.configure(state="normal")
            self.txt_json_peps.delete("0.0", "end")
            self.txt_json_peps.insert("0.0", json.dumps(self.dados_peps, indent=2, ensure_ascii=False))
            self.txt_json_peps.configure(state="disabled")

    def extrair_secoes_unificadas(self):
        secoes = {}
        for chave, valor in self.dados_paineis_totens.items():
            if chave.lower() != "versao" and isinstance(valor, list):
                sec_id = f"paineis_totens::{chave}"
                secoes[sec_id] = {
                    "grupo": "paineis_totens",
                    "chave_original": chave,
                    "titulo": chave.upper(),
                    "itens": [i for i in valor if isinstance(i, dict) and (i.get("host") or "").strip()],
                }
        for chave, valor in self.dados_peps.items():
            if chave.lower() != "versao" and isinstance(valor, list):
                sec_id = f"peps::{chave}"
                titulo = f"PEPS · {chave.upper()}" if "peps" not in chave.lower() else chave.upper()
                secoes[sec_id] = {
                    "grupo": "peps",
                    "chave_original": chave,
                    "titulo": titulo,
                    "itens": [i for i in valor if isinstance(i, dict) and (i.get("host") or "").strip()],
                }
        return secoes

    def inicializar_estados(self):
        uids_validos = set()
        for sec_id, info in self.secoes.items():
            for item in info["itens"]:
                h = (item.get("host") or "").strip()
                uid = f"{sec_id}::{h}"
                uids_validos.add(uid)
                self.itens_por_uid[uid] = {
                    "uid": uid,
                    "host": h,
                    "ip": (item.get("ip") or "").strip(),
                    "desc": item.get("desc") or "",
                    "grupo": info["grupo"],
                    "sec_id": sec_id,
                    "chave_original": info["chave_original"],
                }
                if uid not in self.falhas_consecutivas:
                    self.falhas_consecutivas[uid] = 0
                    self.hosts_ativos[uid] = True
                    self.timestamps_queda[uid] = None
                    self.latencias_texto[uid] = "Aguardando..."
                    self.latencias_num[uid] = None
                    self.historico_disponibilidade[uid] = {"online": 0, "offline": 0}

        for d in (
            self.itens_por_uid,
            self.falhas_consecutivas,
            self.hosts_ativos,
            self.timestamps_queda,
            self.latencias_texto,
            self.latencias_num,
            self.historico_disponibilidade,
        ):
            for k in list(d.keys()):
                if k not in uids_validos:
                    del d[k]

    # ---------------- CARDS COMPACTOS & DESENHO DE SEÇÕES ---------------- #
    def criar_card_host(self, container, uid, modo_grid=False, idx=0):
        meta = self.itens_por_uid[uid]
        h = meta["host"]
        ip = meta.get("ip", "")
        titulo_host = f"{h} · {ip}" if ip else h
        desc = meta["desc"] or "Sem descrição"
        eh_peps = meta["grupo"] == "peps"

        row = ctk.CTkFrame(container, fg_color=BG_CARD, border_width=1, border_color=BORDER_CARD, corner_radius=8)
        if modo_grid:
            row.grid(row=idx // 2, column=idx % 2, sticky="ew", padx=4, pady=2)
        else:
            row.pack(fill="x", pady=2, padx=4)
        self.widgets_row[uid] = row

        status_inicial, cor_inicial = self._texto_status_atual(uid)

        if eh_peps:
            # PEPS: linha super compacta sem botões de apoio
            line = ctk.CTkFrame(row, fg_color="transparent")
            line.pack(fill="x", padx=10, pady=4)
            ctk.CTkLabel(line, text=titulo_host, font=("Consolas", 11, "bold"), text_color=TEXT_PRIMARY, anchor="w").pack(side="left")
            ctk.CTkLabel(line, text=f" · {desc}", font=("Segoe UI", 11), text_color=TEXT_MUTED, anchor="w").pack(side="left", fill="x", expand=True, padx=(2, 8))
            lbl = ctk.CTkLabel(line, text=status_inicial, font=("Consolas", 11, "bold"), text_color=cor_inicial, anchor="e")
            lbl.pack(side="right")
            self.widgets_status[uid] = lbl
        else:
            # Painéis & Totens: card compacto de 2 linhas com leitura nítida e botões Z A V R X
            top = ctk.CTkFrame(row, fg_color="transparent")
            top.pack(fill="x", padx=10, pady=(4, 0))
            ctk.CTkLabel(top, text=titulo_host, font=("Consolas", 11, "bold"), text_color=TEXT_PRIMARY, anchor="w").pack(side="left")
            lbl = ctk.CTkLabel(top, text=status_inicial, font=("Consolas", 11, "bold"), text_color=cor_inicial, anchor="e")
            lbl.pack(side="right")
            self.widgets_status[uid] = lbl

            bot = ctk.CTkFrame(row, fg_color="transparent")
            bot.pack(fill="x", padx=10, pady=(1, 4))
            ctk.CTkLabel(bot, text=desc, font=("Segoe UI", 10), text_color=TEXT_MUTED, anchor="w").pack(side="left", fill="x", expand=True, padx=(0, 6))

            btn_s = {"width": 24, "height": 20, "corner_radius": 5, "text_color": "#0f172a", "font": ("Segoe UI", 10, "bold")}
            ctk.CTkButton(bot, text="X", fg_color="#fca5a5", hover_color="#f87171", command=lambda u=uid: self.remover_host(u), **btn_s).pack(side="right", padx=(2, 0))
            ctk.CTkButton(bot, text="R", fg_color="#cbd5e1", hover_color="#94a3b8", command=lambda u=uid: self.reset_individual(u), **btn_s).pack(side="right", padx=2)
            ctk.CTkButton(bot, text="V", fg_color="#7dd3fc", hover_color="#38bdf8", command=lambda u=uid: self.conectar_vnc(u), **btn_s).pack(side="right", padx=2)
            ctk.CTkButton(bot, text="A", fg_color="#86efac", hover_color="#4ade80", command=lambda u=uid: self.ativar_host(u), **btn_s).pack(side="right", padx=2)
            ctk.CTkButton(bot, text="Z", fg_color="#fdba74", hover_color="#fb923c", command=lambda u=uid: self.pausar_host(u), **btn_s).pack(side="right", padx=2)

    def _texto_status_atual(self, uid):
        ativo = self.hosts_ativos.get(uid, True)
        f = self.falhas_consecutivas.get(uid, 0)
        queda = self.timestamps_queda.get(uid)
        ts = time.strftime("%M:%S", time.gmtime(int(time.time() - queda))) if queda else "00:00"
        if not ativo and f >= 10:
            return f"Offline · {ts}", "#fbbf24"
        if not ativo:
            return "Pausado (Z)", TEXT_MUTED
        if 0 < f < 10:
            return f"Alerta {f}/10 · {ts}", "#f87171"
        lat = self.latencias_texto.get(uid, "Aguardando...")
        if lat == "Aguardando...":
            return "Aguardando...", TEXT_MUTED
        return f"Online · {lat}", "#4ade80"

    def _renderizar_tabs_secao(self):
        for w in self.section_tabs_row.winfo_children():
            w.destroy()

        ctk.CTkLabel(self.section_tabs_row, text="Seção:", font=("Segoe UI", 11, "bold"), text_color=TEXT_MUTED).pack(side="left", padx=(0, 8))
        total_hosts = len(self.itens_por_uid)

        def mk_tab(sid, text):
            ativo = self.secao_selecionada == sid
            ctk.CTkButton(
                self.section_tabs_row,
                text=text,
                height=26,
                width=70,
                corner_radius=6,
                fg_color="#f8fafc" if ativo else "transparent",
                text_color="#0f172a" if ativo else TEXT_MUTED,
                hover_color="#e2e8f0" if ativo else BG_SUBTLE,
                font=("Segoe UI", 11, "bold"),
                command=lambda s=sid: self.selecionar_secao_tab(s),
            ).pack(side="left", padx=2)

        mk_tab("all", f"Todas ({total_hosts})")
        for sec_id, info in self.secoes.items():
            mk_tab(sec_id, f"{info['titulo']} ({len(info['itens'])})")

    def desenhar_lista_na_tela(self):
        self.widgets_status.clear()
        self.widgets_row.clear()
        self._renderizar_tabs_secao()
        self.definir_filtro_status(self.filtro_status)

        for w in self.sections_container.winfo_children():
            w.destroy()

        # Limpa pesos residuais de abas anteriores para o card sempre expandir 100% da altura
        for c in range(4):
            self.sections_container.grid_columnconfigure(c, weight=0, uniform="")
        for r in range(10):
            self.sections_container.grid_rowconfigure(r, weight=0)

        self.secoes_modo_grid = {}

        lista_secoes = [
            (k, v) for k, v in self.secoes.items()
            if self.secao_selecionada == "all" or k == self.secao_selecionada
        ]
        if not lista_secoes:
            ctk.CTkLabel(self.sections_container, text="Nenhum dispositivo cadastrado.", text_color=TEXT_MUTED).pack(pady=40)
            return

        # Máximo 2 colunas lado a lado para leitura completa sem cortar texto
        num_cols = min(2, len(lista_secoes))
        num_rows = (len(lista_secoes) + 1) // 2
        for c in range(num_cols):
            self.sections_container.grid_columnconfigure(c, weight=1, uniform="sec_col" if num_cols == 2 else "")
        for r in range(num_rows):
            self.sections_container.grid_rowconfigure(r, weight=1)

        for idx, (sec_id, info) in enumerate(lista_secoes):
            r = idx // 2
            c = idx % 2
            colspan = 2 if (len(lista_secoes) > 1 and len(lista_secoes) % 2 == 1 and idx == len(lista_secoes) - 1) else 1
            usar_grid_interno = (len(lista_secoes) == 1) or (colspan == 2)
            self.secoes_modo_grid[sec_id] = usar_grid_interno

            panel = ctk.CTkFrame(self.sections_container, fg_color=BG_SURFACE, border_width=1, border_color=BORDER_COLOR, corner_radius=12)
            panel.grid(row=r, column=c, columnspan=colspan, padx=(0 if c == 0 else 5, 0 if (c == 1 or num_cols == 1 or colspan == 2) else 5), pady=(0 if r == 0 else 5, 5), sticky="nsew")
            panel.grid_columnconfigure(0, weight=1)
            panel.grid_rowconfigure(1, weight=1)

            hdr = ctk.CTkFrame(panel, fg_color="transparent")
            hdr.grid(row=0, column=0, sticky="ew", padx=12, pady=(8, 4))
            ctk.CTkLabel(hdr, text=f"{info['titulo']} · {len(info['itens'])} hosts", font=("Segoe UI", 12, "bold"), text_color=TEXT_PRIMARY).pack(side="left")

            if info["grupo"] == "paineis_totens":
                ctk.CTkButton(
                    hdr,
                    text=f"Reset {info['titulo']}",
                    height=24,
                    width=100,
                    corner_radius=6,
                    fg_color=BG_SUBTLE,
                    hover_color=BORDER_CARD,
                    border_width=1,
                    border_color=BORDER_CARD,
                    font=("Segoe UI", 10, "bold"),
                    command=lambda s=sec_id, n=info["titulo"], l=info["itens"]: self.confirmar_reset_grupo(s, n, l),
                ).pack(side="right")

            scroll = ctk.CTkScrollableFrame(panel, fg_color="transparent", corner_radius=8)
            scroll.grid(row=1, column=0, sticky="nsew", padx=6, pady=(0, 6))
            if usar_grid_interno:
                scroll.grid_columnconfigure((0, 1), weight=1, uniform="inner_col")

            for i_idx, item in enumerate(info["itens"]):
                uid = f"{sec_id}::{(item.get('host') or '').strip()}"
                self.criar_card_host(scroll, uid, modo_grid=usar_grid_interno, idx=i_idx)

    def desenhar_aba_tarefas(self):
        for w in self.frm_tasks_list.winfo_children():
            w.destroy()
        for t in self.tarefas:
            card = ctk.CTkFrame(self.frm_tasks_list, fg_color=BG_CARD, border_width=1, border_color=BORDER_CARD, corner_radius=10)
            card.pack(fill="x", pady=4, padx=6)
            status_txt = "EM EXECUÇÃO" if t["ativo"] else "PARADO"
            status_col = "#4ade80" if t["ativo"] else "#fbbf24"
            ctk.CTkLabel(card, text=t["nome"], font=("Segoe UI", 12, "bold"), text_color=TEXT_PRIMARY, anchor="w").pack(side="left", padx=12, pady=10)
            ctk.CTkLabel(card, text=f"{status_txt} · {t['execucoes']} exec.", font=("Consolas", 11, "bold"), text_color=status_col).pack(side="right", padx=12)

    def atualizar_caixa_auditoria(self):
        caminho = os.path.join(base_dir_path(), ARQUIVO_AUDITORIA)
        conteudo = ""
        if os.path.exists(caminho):
            try:
                with open(caminho, "r", encoding="utf-8") as f:
                    linhas = f.readlines()[-120:]
                conteudo = "".join(reversed(linhas))
            except Exception:
                pass
        for box_name in ("txt_auditoria", "txt_auditoria_tarefas"):
            box = getattr(self, box_name, None)
            if box is not None:
                box.configure(state="normal")
                box.delete("0.0", "end")
                box.insert("0.0", conteudo or "Nenhum registro gravado ainda.")
                box.configure(state="disabled")

    # ---------------- MOTOR DE REINÍCIO 3H & MONITORAMENTO ---------------- #
    def loop_auto_reinicio_3h(self):
        while True:
            time.sleep(1)
            if not self.reiniciando_sistema:
                self.segundos_ate_reinicio -= 1
                h, rem = divmod(max(0, self.segundos_ate_reinicio), 3600)
                m, s = divmod(rem, 60)
                relogio = f"{h:02d}:{m:02d}:{s:02d}"
                ativos = sum(1 for t in self.tarefas if t["ativo"])
                self.after(0, lambda r=relogio, a=ativos: self._atualizar_timers_ui(r, a))
                if self.segundos_ate_reinicio <= 0:
                    self.executar_ciclo_reinicio("Agendamento automático 3 horas")

    def _atualizar_timers_ui(self, relogio, ativos):
        self.lbl_sidebar_timer.configure(text=relogio)
        self.lbl_sidebar_cycles.configure(text=f"{self.ciclos_reinicio} ciclo(s) concluído(s)")
        self.kpi_svc_val.configure(text=f"{ativos}/{len(self.tarefas)}")
        self.kpi_svc_sub.configure(text=f"Auto-reinício em {relogio}")
        if hasattr(self, "lbl_audit_cycle_info"):
            self.lbl_audit_cycle_info.configure(text=f"Ciclo Automático de 3 Horas (10.800s) · Próximo reinício em {relogio}")

    def executar_ciclo_reinicio(self, origem="Agendamento 3 horas"):
        if self.reiniciando_sistema:
            return
        self.reiniciando_sistema = True
        self.ciclos_reinicio += 1
        cid = self.ciclos_reinicio

        self.salvar_auditoria("AUTO_RESTART", f"Ciclo #{cid} ({origem}): Parando todos os serviços...")
        self.monitoramento_ativo = False
        for t in self.tarefas:
            t["ativo"] = False
        self.after(0, lambda: self.lbl_sidebar_timer.configure(text="PARANDO...", text_color="#fbbf24"))
        self.after(0, self.desenhar_aba_tarefas)
        time.sleep(2)

        self.salvar_auditoria("AUTO_RESTART", f"Ciclo #{cid}: Todos os serviços parados. Reiniciando imediatamente...")
        self.after(0, lambda: self.lbl_sidebar_timer.configure(text="REINICIANDO", text_color="#38bdf8"))
        for uid in list(self.hosts_ativos.keys()):
            if not self.hosts_ativos[uid] and self.falhas_consecutivas.get(uid, 0) >= 10:
                self.hosts_ativos[uid] = True
                self.falhas_consecutivas[uid] = 0
                self.timestamps_queda[uid] = None
        time.sleep(1.5)

        for t in self.tarefas:
            t["ativo"] = True
            t["execucoes"] += 1
        self.monitoramento_ativo = True
        self.segundos_ate_reinicio = INTERVALO_AUTO_REINICIO_SEG
        self.reiniciando_sistema = False
        self.salvar_auditoria("SUCCESS", f"Ciclo #{cid} concluído. Serviços reiniciados e auditoria gravada.")
        self.after(0, lambda: self.lbl_sidebar_timer.configure(text="03:00:00", text_color=TEXT_PRIMARY))
        self.after(0, self.desenhar_aba_tarefas)
        threading.Thread(target=self.executar_varredura_agora, daemon=True).start()

    def executar_varredura_agora(self):
        if self.varredura_em_andamento or not self.monitoramento_ativo or self.reiniciando_sistema:
            return
        self.varredura_em_andamento = True
        try:
            ativos = [uid for uid, ativo in list(self.hosts_ativos.items()) if ativo]
            if ativos:
                with ThreadPoolExecutor(max_workers=35) as ex:
                    ex.map(self.ping_single_uid, ativos)
            self.total_execucoes += 1
            for t in self.tarefas:
                if t["ativo"]:
                    t["execucoes"] += 1
            self.after(0, self.desenhar_aba_tarefas)
            self.after(0, self.atualizar_dashboard)
        finally:
            self.varredura_em_andamento = False

    def loop_monitoramento(self):
        while True:
            self.executar_varredura_agora()
            for s in range(TEMPO_ESPERA, 0, -1):
                self.segundos_ate_varredura = s
                self.after(0, lambda seg=s: self._atualizar_topbar_meta(seg))
                time.sleep(1)

    def _media_latencia(self):
        vals = [v for v in self.latencias_num.values() if isinstance(v, (int, float)) and v > 0]
        if not vals:
            return "--"
        return str(int(round(sum(vals) / len(vals))))

    def _atualizar_topbar_meta(self, seg):
        media = self._media_latencia()
        self.lbl_topbar_meta.configure(
            text=f"Próx. varredura {seg}s  ·  Ciclo #{self.total_execucoes}  ·  Latência média {media}ms"
        )

    def ping_single_uid(self, uid):
        if not self.hosts_ativos.get(uid, True) or not self.monitoramento_ativo:
            return
        meta = self.itens_por_uid.get(uid)
        if not meta:
            return
        host = meta["host"]
        try:
            flags = 0x08000000 if os.name == "nt" else 0
            param = "-n" if os.name == "nt" else "-c"
            timeout_args = ["-w", "800"] if os.name == "nt" else ["-W", "1"]
            t0 = time.perf_counter()
            res = subprocess.run(
                ["ping", param, "1", *timeout_args, host],
                capture_output=True,
                creationflags=flags,
            )
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            sucesso = res.returncode == 0
            lat_txt = "--"
            lat_num = None
            if sucesso:
                stdout_str = decodificar_saida_ping(res.stdout) + "\n" + decodificar_saida_ping(res.stderr)
                lat_txt, lat_num = extrair_latencia_ping(stdout_str, elapsed_ms)
            self.after(0, lambda u=uid, ok=sucesso, lt=lat_txt, ln=lat_num: self.atualizar_ui_status(u, ok, lt, ln))
        except Exception:
            pass

    def atualizar_ui_status(self, uid, sucesso, lat_txt, lat_num):
        if uid not in self.widgets_status or not self.hosts_ativos.get(uid, True):
            return
        meta = self.itens_por_uid.get(uid, {})
        host = meta.get("host", uid)
        lbl = self.widgets_status.get(uid)
        row = self.widgets_row.get(uid)

        if sucesso:
            self.falhas_consecutivas[uid] = 0
            self.timestamps_queda[uid] = None
            self.latencias_texto[uid] = lat_txt
            self.latencias_num[uid] = lat_num
            self.historico_disponibilidade[uid]["online"] += 1
            if lbl:
                lbl.configure(text=f"Online · {lat_txt}", text_color="#4ade80")
            if row:
                row.configure(border_color=BORDER_CARD, border_width=1)
        else:
            self.falhas_consecutivas[uid] += 1
            self.latencias_num[uid] = None
            f = self.falhas_consecutivas[uid]
            self.historico_disponibilidade[uid]["offline"] += 1
            if self.timestamps_queda[uid] is None:
                self.timestamps_queda[uid] = time.time()
            ts = time.strftime("%M:%S", time.gmtime(int(time.time() - self.timestamps_queda[uid])))
            if f >= 10:
                self.hosts_ativos[uid] = False
                if winsound:
                    winsound.Beep(1000, 500)
                self.salvar_auditoria("CRITICAL", f"{host} ({meta.get('grupo', '')}) atingiu 10 falhas e foi pausado.")
                if lbl:
                    lbl.configure(text=f"Offline · {ts}", text_color="#fbbf24")
                if row:
                    row.configure(border_color="#f59e0b", border_width=1)
            else:
                if lbl:
                    lbl.configure(text=f"Alerta {f}/10 · {ts}", text_color="#f87171")
        self.reordenar_listas()
        self.atualizar_dashboard()

    def reordenar_listas(self):
        query = self.entry_search.get().strip().lower()
        for sec_id, info in self.secoes.items():
            usar_grid = getattr(self, "secoes_modo_grid", {}).get(sec_id, False)

            def sort_logic(item):
                h = (item.get("host") or "").strip()
                uid = f"{sec_id}::{h}"
                f = self.falhas_consecutivas.get(uid, 0)
                a = self.hosts_ativos.get(uid, True)
                if 0 < f < 10 and a:
                    return 0
                if a and f == 0:
                    return 1
                return 2

            vis_idx = 0
            for item in sorted(info["itens"], key=sort_logic):
                h = (item.get("host") or "").strip()
                uid = f"{sec_id}::{h}"
                desc = (item.get("desc") or "").lower()
                row = self.widgets_row.get(uid)
                if not row:
                    continue

                f = self.falhas_consecutivas.get(uid, 0)
                a = self.hosts_ativos.get(uid, True)
                passa_busca = not query or query in h.lower() or query in desc
                passa_status = True
                if self.filtro_status == "online":
                    passa_status = a and f == 0
                elif self.filtro_status == "alert":
                    passa_status = a and 0 < f < 10
                elif self.filtro_status == "offline":
                    passa_status = not a

                if usar_grid:
                    row.grid_forget()
                else:
                    row.pack_forget()

                if passa_busca and passa_status:
                    if usar_grid:
                        row.grid(row=vis_idx // 2, column=vis_idx % 2, sticky="ew", padx=4, pady=2)
                        vis_idx += 1
                    else:
                        row.pack(fill="x", pady=2, padx=4)

    def ciclo_piscar(self):
        self.blink_state = not self.blink_state
        for uid, f in list(self.falhas_consecutivas.items()):
            if 0 < f < 10 and self.hosts_ativos.get(uid, True):
                row = self.widgets_row.get(uid)
                if row:
                    row.configure(border_color="#ef4444" if self.blink_state else BORDER_CARD)
        self.after(500, self.ciclo_piscar)

    # ---------------- AÇÕES OPERACIONAIS ---------------- #
    def pausar_host(self, uid):
        meta = self.itens_por_uid[uid]
        self.hosts_ativos[uid] = False
        self.falhas_consecutivas[uid] = 0
        self.latencias_num[uid] = None
        lbl = self.widgets_status.get(uid)
        row = self.widgets_row.get(uid)
        if lbl:
            lbl.configure(text="Pausado (Z)", text_color=TEXT_MUTED)
        if row:
            row.configure(border_color="#64748b", border_width=1)
        self.salvar_auditoria("INFO", f"Host pausado manualmente: {meta['host']}")
        self.reordenar_listas()
        self.atualizar_dashboard()

    def ativar_host(self, uid):
        meta = self.itens_por_uid[uid]
        self.hosts_ativos[uid] = True
        self.falhas_consecutivas[uid] = 0
        lbl = self.widgets_status.get(uid)
        if lbl:
            lbl.configure(text="Verificando...", text_color=TEXT_MUTED)
        self.salvar_auditoria("INFO", f"Host reativado: {meta['host']}")
        self.reordenar_listas()
        self.atualizar_dashboard()
        threading.Thread(target=self.ping_single_uid, args=(uid,), daemon=True).start()

    def remover_host(self, uid):
        meta = self.itens_por_uid[uid]
        host = meta["host"]
        chave = meta["chave_original"]
        if not messagebox.askyesno("Remover", f"Remover {host} de {chave.upper()}?"):
            return
        if chave in self.dados_paineis_totens and isinstance(self.dados_paineis_totens[chave], list):
            self.dados_paineis_totens[chave] = [i for i in self.dados_paineis_totens[chave] if i.get("host") != host]
            self.salvar_json_grupo("paineis_totens", self.dados_paineis_totens)
        self.salvar_auditoria("CONFIG", f"Host {host} removido de {chave}.")
        self.recarregar_sistema()

    def abrir_modal_adicionar_host(self):
        win = ctk.CTkToplevel(self)
        win.title("Adicionar Dispositivo")
        win.geometry("420x320")
        win.configure(fg_color=BG_SURFACE)
        win.attributes("-topmost", True)

        ctk.CTkLabel(win, text="Destino JSON:", font=("Segoe UI", 12, "bold")).pack(anchor="w", padx=20, pady=(16, 4))
        opt_grupo = ctk.CTkOptionMenu(win, values=["paineis", "totens", "peps"], fg_color=BG_SUBTLE)
        opt_grupo.pack(fill="x", padx=20)

        ctk.CTkLabel(win, text="Hostname / IP:", font=("Segoe UI", 12, "bold")).pack(anchor="w", padx=20, pady=(12, 4))
        ent_host = ctk.CTkEntry(win, placeholder_text="Ex: PAINEL-PS-02")
        ent_host.pack(fill="x", padx=20)

        ctk.CTkLabel(win, text="Descrição / Local:", font=("Segoe UI", 12, "bold")).pack(anchor="w", padx=20, pady=(12, 4))
        ent_desc = ctk.CTkEntry(win, placeholder_text="Ex: Pronto Socorro Adulto")
        ent_desc.pack(fill="x", padx=20)

        def salvar():
            sec = opt_grupo.get()
            h = ent_host.get().strip().upper()
            d = ent_desc.get().strip() or "Dispositivo Hospitalar"
            if not h:
                messagebox.showwarning("Aviso", "Informe o Hostname ou IP.")
                return
            if sec == "peps":
                self.dados_peps.setdefault("peps", []).append({"host": h, "desc": d})
                self.salvar_json_grupo("peps", self.dados_peps)
            else:
                self.dados_paineis_totens.setdefault(sec, []).append({"host": h, "desc": d})
                self.salvar_json_grupo("paineis_totens", self.dados_paineis_totens)
            self.salvar_auditoria("CONFIG", f"Host '{h}' adicionado em '{sec}'.")
            win.destroy()
            self.recarregar_sistema()

        ctk.CTkButton(win, text="Salvar no JSON", height=34, fg_color=ACCENT_BLUE, font=("Segoe UI", 12, "bold"), command=salvar).pack(fill="x", padx=20, pady=20)

    def conectar_vnc(self, uid):
        host = self.itens_por_uid[uid]["host"]
        caminhos = ["vncviewer.exe", r"C:\Program Files\uvnc bvba\UltraVNC\vncviewer.exe", r"C:\Program Files\UltraVNC\vncviewer.exe"]
        binario = next((c for c in caminhos if os.path.exists(c) or shutil.which(c)), None)
        if binario:
            self.salvar_auditoria("VNC", f"Conexão VNC aberta para {host}")
            subprocess.Popen([binario, host])
        else:
            messagebox.showerror("VNC", "UltraVNC Viewer não encontrado.")

    def reset_individual(self, uid):
        host = self.itens_por_uid[uid]["host"]
        if messagebox.askyesno("Confirmar", f"Reiniciar {host}?"):
            self.salvar_auditoria("RESET", f"Reset individual enviado para {host}")
            subprocess.Popen(f"shutdown /r /m \\\\{host} /t 0 /f", shell=True)

    def confirmar_reset_grupo(self, sec_id, nome, lista):
        if messagebox.askyesno("Confirmar Grupo", f"Reiniciar todos de {nome}?"):
            self.salvar_auditoria("RESET", f"Reset em grupo disparado para {nome}")
            for item in lista:
                subprocess.Popen(f"shutdown /r /m \\\\{item.get('host')} /t 0 /f", shell=True)

    def confirmar_reset_geral(self):
        if messagebox.askyesno("AVISO CRÍTICO", "Reiniciar TODOS os dispositivos de Painéis e Totens?"):
            self.salvar_auditoria("CRITICAL", "RESET GERAL disparado para todas as estações.")
            for meta in self.itens_por_uid.values():
                if meta["grupo"] == "paineis_totens":
                    subprocess.Popen(f"shutdown /r /m \\\\{meta['host']} /t 0 /f", shell=True)

    def recarregar_sistema(self):
        self.dados_paineis_totens = self.carregar_json_grupo("paineis_totens")
        self.dados_peps = self.carregar_json_grupo("peps")
        self.secoes = self.extrair_secoes_unificadas()
        self.inicializar_estados()
        self.desenhar_lista_na_tela()
        self.reordenar_listas()
        self.atualizar_dashboard()
        self.atualizar_editores_json()
        self.salvar_auditoria("CONFIG", "JSONs separados recarregados.")
        threading.Thread(target=self.executar_varredura_agora, daemon=True).start()

    def atualizar_dashboard(self):
        uids = list(self.itens_por_uid.keys())
        total = len(uids)
        online = sum(1 for u in uids if self.falhas_consecutivas.get(u, 0) == 0 and self.hosts_ativos.get(u, True))
        alerta = sum(1 for u in uids if 0 < self.falhas_consecutivas.get(u, 0) < 10 and self.hosts_ativos.get(u, True))
        offline = sum(1 for u in uids if not self.hosts_ativos.get(u, True) and self.falhas_consecutivas.get(u, 0) >= 10)
        pausado = sum(1 for u in uids if not self.hosts_ativos.get(u, True) and self.falhas_consecutivas.get(u, 0) == 0)

        tot_on = sum(d["online"] for d in self.historico_disponibilidade.values())
        tot_off = sum(d["offline"] for d in self.historico_disponibilidade.values())
        sla_pct = (tot_on / (tot_on + tot_off) * 100) if (tot_on + tot_off) > 0 else 100.0
        media = self._media_latencia()

        self.kpi_total_val.configure(text=str(total))
        self.kpi_total_sub.configure(text=f"{len(self.secoes)} seções ativas · SLA {sla_pct:.1f}%")
        self.kpi_online_val.configure(text=str(online))
        self.kpi_online_sub.configure(text=f"Latência média {media}ms")
        self.kpi_alert_val.configure(text=str(alerta + offline))
        self.kpi_alert_sub.configure(text=f"{alerta} alerta · {offline} offline · {pausado} pausado")
        self._atualizar_topbar_meta(self.segundos_ate_varredura)

    def salvar_auditoria(self, nivel, msg):
        try:
            caminho = os.path.join(base_dir_path(), ARQUIVO_AUDITORIA)
            with open(caminho, "a", encoding="utf-8") as f:
                f.write(f"[{datetime.now().strftime('%d/%m/%Y %H:%M:%S')}] [{nivel}] {msg}\n")
            self.after(0, self.atualizar_caixa_auditoria)
        except Exception:
            pass

    def gerar_relatorio_csv(self):
        nome = f"Relatorio_SLA_{datetime.now().strftime('%Y%m%d_%H%M')}.csv"
        caminho = os.path.join(base_dir_path(), nome)
        with open(caminho, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f, delimiter=";")
            w.writerow(["Origem", "Secao", "Host", "Latencia", "Online", "Offline", "% Disponibilidade"])
            for uid, d in self.historico_disponibilidade.items():
                meta = self.itens_por_uid.get(uid, {})
                tot = d["online"] + d["offline"]
                pct = (d["online"] / tot * 100) if tot > 0 else 100.0
                w.writerow([meta.get("grupo", ""), meta.get("chave_original", ""), meta.get("host", uid), self.latencias_texto.get(uid, "--"), d["online"], d["offline"], f"{pct:.2f}%"])
        messagebox.showinfo("SLA CSV", f"Relatório salvo em:\n{caminho}")

    def abrir_manual(self):
        win = ctk.CTkToplevel(self)
        win.title("Manual Operacional")
        win.geometry("660x540")
        win.configure(fg_color=BG_SURFACE)
        win.attributes("-topmost", True)
        txt = ctk.CTkTextbox(win, width=620, height=440, fg_color=BG_CARD)
        txt.pack(padx=20, pady=15)
        txt.insert("0.0", TEXTO_MANUAL)
        txt.configure(state="disabled")
        ctk.CTkButton(win, text="Fechar", fg_color=ACCENT_BLUE, command=win.destroy).pack(pady=8)


if __name__ == "__main__":
    try:
        AppGerenciadorUnificado().mainloop()
    except Exception:
        import traceback
        erro = traceback.format_exc()
        try:
            with open(os.path.join(base_dir_path(), "erro_execucao.log"), "w", encoding="utf-8") as f:
                f.write(erro)
        except Exception:
            pass
        if os.name == "nt":
            import ctypes
            ctypes.windll.user32.MessageBoxW(0, erro, "Erro ao iniciar Central PEPS & Painéis", 0x10)
        else:
            print(erro)
