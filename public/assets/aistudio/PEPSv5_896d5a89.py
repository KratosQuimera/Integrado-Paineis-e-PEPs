import customtkinter as ctk
from tkinter import messagebox
import subprocess
import threading
import os
import time
import sys
import winsound
import json
import re
import csv
import shutil
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor

# --- CONFIGURAÇÕES TÉCNICAS ---
ctk.set_appearance_mode("Dark")
ctk.set_default_color_theme("blue")
FONT_SIZE = 12
TEMPO_ESPERA = 30
ARQUIVO_CONFIG = "config_maquinas.json"


def base_dir_path():
    if getattr(sys, "frozen", False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))


def resource_path(relative_path):
    try:
        base_path = sys._MEIPASS
    except Exception:
        base_path = base_dir_path()
    return os.path.join(base_path, relative_path)


# --- TEXTO DO MANUAL ---
TEXTO_MANUAL = """📑 MANUAL DO USUÁRIO: GERENCIADOR HOSPITALAR PRO

1. MONITORAMENTO AUTOMÁTICO
O sistema testa a conexão de todos os hosts a cada 30 segundos.

2. LÓGICA DE ALERTAS E PAUSA
• 1 a 9 Falhas: O dispositivo pula para o TOPO e a borda fica PISCANDO em vermelho.
• 10 Falhas: O sistema emite um BEEP, PAUSA o host automaticamente e o joga para o FINAL da lista com borda AMARELA.

3. BOTÕES DE AÇÃO (Fonte Preta para melhor visão)
[ Z ] - Zerar/Pausar: Interrompe o monitoramento manual e limpa alertas.
[ A ] - Ativar: Retoma o monitoramento de um host pausado.
[ V ] - VNC: Abre o UltraVNC Viewer para suporte remoto.
[ R ] - Reset: Reinicia o Windows do dispositivo remotamente.
[ X ] - Remover: Remove o equipamento do JSON e recarrega a lista.

4. RECURSOS ESPECIAIS
• Remover Item (Rodapé): Permite selecionar vários painéis/totens de uma só vez para remover do JSON.
• Relatório SLA: Gera um arquivo CSV com a disponibilidade da rede.
• Recarregar JSON: Atualiza a lista sem precisar fechar o programa.
• Dashboard: Resumo rápido da saúde da rede no topo da tela.

--------------------------------------------------
DESENVOLVIDO POR: BY WAGNER
"""

# --- DADOS PADRÃO ---
DADOS_DEFAULT = {
    "paineis": [{"host": "PAINEL_EXEMPLO", "desc": "Painel de Teste"}],
    "totens": [{"host": "TOTEM_EXEMPLO", "desc": "Totem de Teste"}]
}


class AppGerenciador(ctk.CTk):
    def __init__(self):
        super().__init__()

        self.title("Gerenciador Hospitalar Pro - By Wagner")
        self.geometry("1450x950")

        # Variáveis de Controle
        self.total_execucoes = 0
        self.falhas_consecutivas = {}
        self.hosts_ativos = {}
        self.timestamps_queda = {}
        self.historico_disponibilidade = {}
        self.descricoes_hosts = {}
        self.widgets_status = {}
        self.widgets_row = {}
        self.frames_secoes = {}
        self.secoes = {}
        self.caminho_config_atual = None
        self.blink_state = False

        # Carregar Dados
        self.dados_maquinas = self.carregar_config()
        self.secoes = self.extrair_secoes(self.dados_maquinas)
        self.inicializar_estados()

        # --- LAYOUT PRINCIPAL ---
        num_cols = max(1, len(self.secoes))
        self.grid_columnconfigure(tuple(range(num_cols)), weight=1)
        self.grid_rowconfigure(2, weight=1)

        # 0. Barra de Busca
        self.search_frame = ctk.CTkFrame(self, fg_color="transparent")
        self.search_frame.grid(row=0, column=0, columnspan=num_cols, padx=20, pady=(10, 0), sticky="ew")
        self.entry_search = ctk.CTkEntry(
            self.search_frame,
            placeholder_text="Filtrar por host ou descrição...",
            width=320,
            height=30
        )
        self.entry_search.pack(side="left")
        self.entry_search.bind("<KeyRelease>", self.filtrar_cards)

        # 1. Dashboard
        self.stats_frame = ctk.CTkFrame(self, height=70, fg_color="#212121", corner_radius=15)
        self.stats_frame.grid(row=1, column=0, columnspan=num_cols, padx=20, pady=10, sticky="ew")

        self.lbl_stats_total = ctk.CTkLabel(self.stats_frame, text="Total: 0", font=("Arial", 14, "bold"))
        self.lbl_stats_total.pack(side="left", expand=True)
        self.lbl_stats_online = ctk.CTkLabel(self.stats_frame, text="Online: 0", text_color="#4CAF50", font=("Arial", 14, "bold"))
        self.lbl_stats_online.pack(side="left", expand=True)
        self.lbl_stats_offline = ctk.CTkLabel(self.stats_frame, text="Atenção/Offline: 0", text_color="#F44336", font=("Arial", 14, "bold"))
        self.lbl_stats_offline.pack(side="left", expand=True)

        # 2. Listagens (dinâmicas conforme as chaves do JSON)
        self.container_listas = ctk.CTkFrame(self, fg_color="transparent")
        self.container_listas.grid(row=2, column=0, columnspan=num_cols, padx=10, pady=5, sticky="nsew")
        self.container_listas.grid_rowconfigure(0, weight=1)

        # 3. Rodapé de Botões
        self.footer_frame = ctk.CTkFrame(self, fg_color="transparent")
        self.footer_frame.grid(row=3, column=0, columnspan=num_cols, pady=10, padx=20, sticky="ew")

        self.desenhar_lista_na_tela()
        self.montar_rodape()
        self.atualizar_dashboard()

        # 4. Barra de Informações Final
        self.info_bar = ctk.CTkFrame(self, height=30, fg_color="transparent")
        self.info_bar.grid(row=4, column=0, columnspan=num_cols, sticky="ew")
        ctk.CTkLabel(self.info_bar, text="BY WAGNER & ELIAS", font=("Arial", 10, "bold"), text_color="#e5b80b").pack(side="left", padx=20)
        self.lbl_ciclo = ctk.CTkLabel(self.info_bar, text="Iniciando...", font=("Arial", 10), text_color="gray")
        self.lbl_ciclo.pack(side="right", padx=20)

        # Iniciar Processos
        self.salvar_log("Sistema iniciado.")
        self.ciclo_piscar()
        threading.Thread(target=self.loop_monitoramento, daemon=True).start()

    def obter_icone_secao(self, nome_secao):
        chave = nome_secao.strip().lower()
        if "painel" in chave or "paineis" in chave:
            return "📺"
        if "totem" in chave or "totens" in chave:
            return "🖥️"
        return "💻"

    def obter_caminho_config(self):
        pasta_app = base_dir_path()
        candidatos = [
            os.path.join(pasta_app, ARQUIVO_CONFIG),
            os.path.join(os.getcwd(), ARQUIVO_CONFIG),
            os.path.join(pasta_app, "config.json"),
            os.path.join(os.getcwd(), "config.json"),
        ]
        for caminho in candidatos:
            if os.path.exists(caminho):
                return caminho
        return os.path.join(pasta_app, ARQUIVO_CONFIG)

    def carregar_config(self):
        arquivo = self.obter_caminho_config()
        self.caminho_config_atual = arquivo
        if not os.path.exists(arquivo):
            try:
                with open(arquivo, "w", encoding="utf-8") as f:
                    json.dump(DADOS_DEFAULT, f, indent=4, ensure_ascii=False)
            except Exception:
                pass
            return json.loads(json.dumps(DADOS_DEFAULT))
        try:
            with open(arquivo, "r", encoding="utf-8-sig") as f:
                dados = json.load(f)
            if not isinstance(dados, dict):
                raise ValueError("O arquivo JSON deve conter um objeto principal com as seções.")
            return dados
        except Exception as e:
            messagebox.showerror("Erro ao ler JSON", f"Erro ao carregar '{arquivo}':\n\n{e}")
            return json.loads(json.dumps(DADOS_DEFAULT))

    def salvar_config(self, dados):
        caminho = self.caminho_config_atual or self.obter_caminho_config()
        try:
            with open(caminho, "w", encoding="utf-8") as f:
                json.dump(dados, f, indent=4, ensure_ascii=False)
            return True
        except Exception as e:
            messagebox.showerror("Erro ao salvar JSON", f"Não foi possível salvar '{caminho}':\n\n{e}")
            return False

    def extrair_secoes(self, dados):
        secoes = {}
        for chave, valor in dados.items():
            if chave.lower() != "versao" and isinstance(valor, list):
                itens_validos = [
                    item for item in valor
                    if isinstance(item, dict) and (item.get("host") or "").strip()
                ]
                secoes[chave] = itens_validos
        if not secoes:
            secoes["maquinas"] = []
        return secoes

    def obter_todos_itens(self):
        todos = []
        for lista in self.secoes.values():
            todos.extend(lista)
        return todos

    def inicializar_estados(self):
        itens = self.obter_todos_itens()
        hosts_atuais = {(item.get("host") or "").strip() for item in itens}

        for d in (
            self.falhas_consecutivas,
            self.hosts_ativos,
            self.timestamps_queda,
            self.historico_disponibilidade,
            self.descricoes_hosts,
        ):
            for chave in list(d.keys()):
                if chave not in hosts_atuais:
                    del d[chave]

        for item in itens:
            h = (item.get("host") or "").strip()
            self.descricoes_hosts[h] = item.get("desc") or ""
            if h not in self.falhas_consecutivas:
                self.falhas_consecutivas[h] = 0
                self.hosts_ativos[h] = True
                self.timestamps_queda[h] = None
                self.historico_disponibilidade[h] = {"online": 0, "offline": 0}

    def criar_secao_container(self, titulo, coluna):
        frame = ctk.CTkScrollableFrame(self.container_listas, label_text=titulo, corner_radius=12)
        frame.grid(row=0, column=coluna, padx=10, pady=0, sticky="nsew")
        return frame

    def desenhar_lista_na_tela(self):
        for widget in self.container_listas.winfo_children():
            widget.destroy()
        self.frames_secoes.clear()
        self.widgets_status.clear()
        self.widgets_row.clear()

        total_cols = max(1, len(self.secoes))
        self.container_listas.grid_columnconfigure(tuple(range(total_cols)), weight=1)

        for idx, (nome_secao, lista) in enumerate(self.secoes.items()):
            icone = self.obter_icone_secao(nome_secao)
            frame = self.criar_secao_container(f"{icone} {nome_secao.upper()}", idx)
            self.frames_secoes[nome_secao] = frame
            self.repopular_frames(frame, lista, nome_secao)

    def repopular_frames(self, container, dados, nome_secao):
        icone = self.obter_icone_secao(nome_secao)
        for item in dados:
            h = (item.get("host") or "").strip()
            desc = item.get("desc") or ""

            row = ctk.CTkFrame(container, fg_color="#1a1a1a", border_width=1, border_color="#333333", corner_radius=15)
            row.pack(fill="x", pady=2, padx=5)
            self.widgets_row[h] = row

            # 1. Host (Esquerda)
            ctk.CTkLabel(row, text=f"{icone} {h}", font=("Arial", 12, "bold"), width=135, anchor="w").pack(side="left", padx=10, pady=5)

            # 2. Botões (Direita - empacotados antes da descrição para o Z nunca esmagar)
            btn_s = {"width": 32, "height": 28, "text_color": "black", "font": ("Arial", 10, "bold"), "cursor": "hand2"}
            ctk.CTkButton(row, text="X", fg_color="#ef9a9a", hover_color="#e57373", command=lambda s=nome_secao, x=h: self.remover_host_individual(s, x), **btn_s).pack(side="right", padx=(2, 6))
            ctk.CTkButton(row, text="R", fg_color="#cfd8dc", command=lambda x=h: self.reset_individual(x), **btn_s).pack(side="right", padx=2)
            ctk.CTkButton(row, text="V", fg_color="#b2ebf2", command=lambda x=h: self.conectar_vnc(x), **btn_s).pack(side="right", padx=2)
            ctk.CTkButton(row, text="A", fg_color="#c8e6c9", command=lambda x=h: self.ativar_host(x), **btn_s).pack(side="right", padx=2)
            ctk.CTkButton(row, text="Z", fg_color="#ffccbc", command=lambda x=h: self.pausar_host(x), **btn_s).pack(side="right", padx=2)

            # 3. Status (À esquerda dos botões)
            lbl_status = ctk.CTkLabel(row, text="Aguardando...", font=("Arial", 11, "bold"), width=125, anchor="e")
            lbl_status.pack(side="right", padx=5)
            self.widgets_status[h] = lbl_status

            # 4. Descrição (Preenche o espaço restante no meio)
            ctk.CTkLabel(row, text=desc, font=("Arial", 11), text_color="#bbbbbb", anchor="w").pack(side="left", padx=5, fill="x", expand=True)

    def montar_rodape(self):
        for widget in self.footer_frame.winfo_children():
            widget.destroy()

        btn_f = {"text_color": "black", "font": ("Arial", 12, "bold"), "height": 40, "cursor": "hand2"}

        for nome_secao, lista in self.secoes.items():
            ctk.CTkButton(
                self.footer_frame,
                text=f"Reset {nome_secao.capitalize()}",
                fg_color="#1f538d",
                command=lambda n=nome_secao.upper(), l=lista: self.confirmar_reset_grupo(n, l),
                **btn_f
            ).pack(side="left", padx=5, expand=True, fill="x")

        ctk.CTkButton(self.footer_frame, text="RESET GERAL (TUDO)", fg_color="#d32f2f", command=self.confirmar_reset_geral, **btn_f).pack(side="left", padx=5, expand=True, fill="x")
        ctk.CTkButton(self.footer_frame, text="Remover Item", fg_color="#ef9a9a", width=130, command=self.abrir_janela_remover, **btn_f).pack(side="left", padx=5)
        ctk.CTkButton(self.footer_frame, text="Relatório SLA", fg_color="#c8e6c9", width=120, command=self.gerar_relatorio_csv, **btn_f).pack(side="left", padx=5)
        ctk.CTkButton(self.footer_frame, text="Recarregar JSON", fg_color="#e5b80b", width=140, command=self.recarregar_sistema, **btn_f).pack(side="left", padx=5)
        ctk.CTkButton(self.footer_frame, text="Ajuda", fg_color="#b2ebf2", width=80, command=self.abrir_manual, **btn_f).pack(side="left", padx=5)

    def remover_host_individual(self, secao, host):
        if not messagebox.askyesno(
            "Confirmar Remoção",
            f"Deseja remover '{host}' da seção '{secao.upper()}'?\n\nO arquivo JSON será atualizado e recarregado."
        ):
            return

        if secao in self.dados_maquinas and isinstance(self.dados_maquinas[secao], list):
            self.dados_maquinas[secao] = [
                item for item in self.dados_maquinas[secao]
                if not (isinstance(item, dict) and (item.get("host") or "").strip() == host)
            ]

        if self.salvar_config(self.dados_maquinas):
            self.salvar_log(f"REMOVIDO: Host '{host}' removido de '{secao}' no JSON.")
            self.recarregar_sistema()

    def abrir_janela_remover(self):
        win = ctk.CTkToplevel(self)
        win.title("Remover Painel / Totem do JSON")
        win.geometry("620x560")
        win.attributes("-topmost", True)
        win.grab_set()

        ctk.CTkLabel(
            win,
            text="Selecione os itens que deseja remover do JSON:",
            font=("Arial", 14, "bold")
        ).pack(padx=15, pady=(15, 5), anchor="w")

        entry_filtro = ctk.CTkEntry(win, placeholder_text="Buscar host ou descrição...", height=30)
        entry_filtro.pack(padx=15, pady=5, fill="x")

        scroll = ctk.CTkScrollableFrame(win)
        scroll.pack(padx=15, pady=10, fill="both", expand=True)

        checkboxes = []

        def popular_checks(filtro=""):
            for w in scroll.winfo_children():
                w.destroy()
            checkboxes.clear()

            termo = filtro.strip().lower()
            for secao, lista in self.secoes.items():
                itens_filtrados = [
                    item for item in lista
                    if not termo
                    or termo in (item.get("host") or "").lower()
                    or termo in (item.get("desc") or "").lower()
                ]
                if not itens_filtrados:
                    continue

                icone = self.obter_icone_secao(secao)
                ctk.CTkLabel(
                    scroll,
                    text=f"{icone} {secao.upper()}",
                    font=("Arial", 12, "bold"),
                    text_color="#3b8ed0"
                ).pack(anchor="w", padx=5, pady=(10, 2))

                for item in itens_filtrados:
                    h = (item.get("host") or "").strip()
                    desc = item.get("desc") or ""
                    var = ctk.BooleanVar(value=False)
                    chk = ctk.CTkCheckBox(
                        scroll,
                        text=f"{icone} {h}  —  {desc}" if desc else f"{icone} {h}",
                        variable=var,
                        font=("Arial", 12)
                    )
                    chk.pack(anchor="w", padx=15, pady=3)
                    checkboxes.append((secao, h, var))

        popular_checks()
        entry_filtro.bind("<KeyRelease>", lambda e: popular_checks(entry_filtro.get()))

        btn_frame = ctk.CTkFrame(win, fg_color="transparent")
        btn_frame.pack(padx=15, pady=15, fill="x")

        def confirmar_remocao():
            selecionados = [(secao, h) for secao, h, var in checkboxes if var.get()]
            if not selecionados:
                messagebox.showwarning("Atenção", "Selecione pelo menos um item para remover.", parent=win)
                return

            lista_nomes = "\n".join(f"• {h} ({s.upper()})" for s, h in selecionados[:15])
            if len(selecionados) > 15:
                lista_nomes += f"\n... e mais {len(selecionados) - 15} item(ns)."

            if not messagebox.askyesno(
                "Confirmar Remoção",
                f"Remover {len(selecionados)} item(ns) do JSON?\n\n{lista_nomes}",
                parent=win
            ):
                return

            por_secao = {}
            for secao, h in selecionados:
                por_secao.setdefault(secao, set()).add(h)

            for secao, hosts_remover in por_secao.items():
                if secao in self.dados_maquinas and isinstance(self.dados_maquinas[secao], list):
                    self.dados_maquinas[secao] = [
                        item for item in self.dados_maquinas[secao]
                        if not (isinstance(item, dict) and (item.get("host") or "").strip() in hosts_remover)
                    ]

            if self.salvar_config(self.dados_maquinas):
                for secao, h in selecionados:
                    self.salvar_log(f"REMOVIDO: Host '{h}' removido de '{secao}' no JSON.")
                win.destroy()
                self.recarregar_sistema()
                messagebox.showinfo("Concluído", f"{len(selecionados)} item(ns) removido(s) e JSON recarregado.")

        ctk.CTkButton(btn_frame, text="Cancelar", fg_color="#555555", command=win.destroy).pack(side="left", expand=True, fill="x", padx=5)
        ctk.CTkButton(btn_frame, text="Remover Selecionados", fg_color="#d32f2f", hover_color="#b71c1c", command=confirmar_remocao).pack(side="left", expand=True, fill="x", padx=5)

    def conectar_vnc(self, host):
        """Busca vncviewer.exe em locais comuns e abre conexão"""
        caminhos_vnc = [
            "vncviewer.exe",
            r"C:\Program Files\uvnc bvba\UltraVNC\vncviewer.exe",
            r"C:\Program Files (x86)\uvnc bvba\UltraVNC\vncviewer.exe",
            r"C:\Program Files\UltraVNC\vncviewer.exe"
        ]
        vnc_bin = next((c for c in caminhos_vnc if os.path.exists(c) or shutil.which(c)), None)

        if vnc_bin:
            self.salvar_log(f"VNC: Iniciando conexão para {host}")
            subprocess.Popen([vnc_bin, host])
        else:
            messagebox.showerror("Erro VNC", "Não foi possível encontrar o 'vncviewer.exe'.\nCertifique-se de que o UltraVNC está instalado.")

    def filtrar_cards(self, event=None):
        self.reordenar_listas()

    def reordenar_listas(self):
        query = self.entry_search.get().strip().lower() if hasattr(self, "entry_search") else ""

        for dados in self.secoes.values():
            def sort_logic(item):
                h = (item.get("host") or "").strip()
                f = self.falhas_consecutivas.get(h, 0)
                a = self.hosts_ativos.get(h, True)
                if 0 < f < 10 and a:
                    return 0  # Topo (Alerta)
                if a and f == 0:
                    return 1  # Meio (Online)
                return 2      # Fundo (Offline/Pausado)

            dados_ordenados = sorted(dados, key=sort_logic)
            for item in dados_ordenados:
                h = (item.get("host") or "").strip()
                if h in self.widgets_row:
                    self.widgets_row[h].pack_forget()
                    desc = self.descricoes_hosts.get(h, "").lower()
                    if not query or query in h.lower() or query in desc:
                        self.widgets_row[h].pack(fill="x", pady=2, padx=5)

    def atualizar_ui_status(self, host, sucesso, ms):
        if host not in self.widgets_status:
            return
        if not self.hosts_ativos.get(host, True):
            return

        widget = self.widgets_status[host]
        row = self.widgets_row[host]
        mudou = False

        if sucesso:
            if self.falhas_consecutivas[host] > 0 or not self.hosts_ativos[host]:
                mudou = True
            self.falhas_consecutivas[host] = 0
            self.hosts_ativos[host] = True
            self.timestamps_queda[host] = None
            self.historico_disponibilidade[host]["online"] += 1
            widget.configure(text=f"Online - {ms}ms", text_color="#4CAF50")
            row.configure(border_color="#4CAF50", border_width=1)
        else:
            if self.falhas_consecutivas[host] == 0:
                mudou = True
            self.falhas_consecutivas[host] += 1
            f = self.falhas_consecutivas[host]
            self.historico_disponibilidade[host]["offline"] += 1
            if self.timestamps_queda[host] is None:
                self.timestamps_queda[host] = time.time()
            ts = time.strftime("%M:%S", time.gmtime(int(time.time() - self.timestamps_queda[host])))

            if f >= 10:
                if self.hosts_ativos[host]:
                    self.hosts_ativos[host] = False
                    mudou = True
                    winsound.Beep(1000, 500)
                    self.salvar_log(f"ALERTA CRÍTICO: {host} atingiu 10 falhas e foi pausado.")
                widget.configure(text=f"OFFLINE {ts}", text_color="#fbc02d")
                row.configure(border_color="#fbc02d", border_width=2)
            else:
                widget.configure(text=f"Alerta {f}/10 ({ts})", text_color="#F44336")

        if mudou:
            self.reordenar_listas()
        self.atualizar_dashboard()

    def ping_single_host(self, host):
        if not self.hosts_ativos.get(host, True):
            return
        try:
            flags = 0x08000000 if os.name == "nt" else 0
            res = subprocess.run(
                ["ping", "-n", "1", "-w", "800", host],
                capture_output=True,
                text=True,
                creationflags=flags
            )
            ms = "0"
            if res.returncode == 0:
                match = re.search(r"tempo[=< ](\d+)ms|time[=< ](\d+)ms", res.stdout, re.IGNORECASE)
                if match:
                    ms = match.group(1) or match.group(2)
            self.after(0, lambda h=host, ok=(res.returncode == 0), lat=ms: self.atualizar_ui_status(h, ok, lat))
        except Exception:
            pass

    def loop_monitoramento(self):
        while True:
            hosts_ativos_lista = [
                (item.get("host") or "").strip()
                for item in self.obter_todos_itens()
                if self.hosts_ativos.get((item.get("host") or "").strip(), True)
            ]
            if hosts_ativos_lista:
                with ThreadPoolExecutor(max_workers=30) as ex:
                    ex.map(self.ping_single_host, hosts_ativos_lista)
            self.total_execucoes += 1
            for s in range(TEMPO_ESPERA, 0, -1):
                self.after(0, lambda seg=s, c=self.total_execucoes: self.lbl_ciclo.configure(
                    text=f"Próxima varredura em {seg}s | Ciclo: {c}"
                ))
                time.sleep(1)

    def ciclo_piscar(self):
        self.blink_state = not self.blink_state
        for h, f in list(self.falhas_consecutivas.items()):
            if 0 < f < 10 and self.hosts_ativos.get(h, True):
                color = "#F44336" if self.blink_state else "#1a1a1a"
                if h in self.widgets_row:
                    self.widgets_row[h].configure(border_color=color)
        self.after(500, self.ciclo_piscar)

    def recarregar_sistema(self):
        self.dados_maquinas = self.carregar_config()
        self.secoes = self.extrair_secoes(self.dados_maquinas)
        self.inicializar_estados()
        self.desenhar_lista_na_tela()
        self.montar_rodape()
        self.reordenar_listas()
        self.atualizar_dashboard()
        self.salvar_log("Configuração JSON recarregada.")

    def pausar_host(self, host):
        self.hosts_ativos[host] = False
        self.falhas_consecutivas[host] = 0
        self.timestamps_queda[host] = None
        if host in self.widgets_status:
            self.widgets_status[host].configure(text="PAUSADO", text_color="#fbc02d")
        if host in self.widgets_row:
            self.widgets_row[host].configure(border_color="#fbc02d", border_width=2)
        self.reordenar_listas()
        self.atualizar_dashboard()
        self.salvar_log(f"Host pausado manualmente: {host}")

    def ativar_host(self, host):
        self.hosts_ativos[host] = True
        self.falhas_consecutivas[host] = 0
        self.timestamps_queda[host] = None
        if host in self.widgets_status:
            self.widgets_status[host].configure(text="Reativado...", text_color="gray")
        if host in self.widgets_row:
            self.widgets_row[host].configure(border_color="#333333", border_width=1)
        self.reordenar_listas()
        self.atualizar_dashboard()
        self.salvar_log(f"Host reativado: {host}")

    def atualizar_dashboard(self):
        hosts = [(item.get("host") or "").strip() for item in self.obter_todos_itens()]
        total = len(hosts)
        online = sum(
            1 for h in hosts
            if self.falhas_consecutivas.get(h, 0) == 0 and self.hosts_ativos.get(h, True)
        )
        self.lbl_stats_total.configure(text=f"Total: {total}")
        self.lbl_stats_online.configure(text=f"Online: {online}")
        self.lbl_stats_offline.configure(text=f"Atenção/Offline: {total - online}")

    def salvar_log(self, msg):
        try:
            caminho_log = os.path.join(base_dir_path(), "historico.log")
            with open(caminho_log, "a", encoding="utf-8") as f:
                f.write(f"[{datetime.now().strftime('%d/%m/%Y %H:%M:%S')}] {msg}\n")
        except Exception:
            pass

    def gerar_relatorio_csv(self):
        nome = f"Relatorio_SLA_{datetime.now().strftime('%Y%m%d_%H%M')}.csv"
        caminho_csv = os.path.join(base_dir_path(), nome)
        with open(caminho_csv, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f, delimiter=";")
            w.writerow(["Host", "Online", "Offline", "% Disponibilidade"])
            for h, d in self.historico_disponibilidade.items():
                total = d["online"] + d["offline"]
                p = (d["online"] / total * 100) if total > 0 else 0
                w.writerow([h, d["online"], d["offline"], f"{p:.2f}%"])
        messagebox.showinfo("CSV", f"Gerado em:\n{caminho_csv}")

    def executar_shutdown(self, host):
        self.salvar_log(f"RESET: Comando enviado para {host}")
        flags = 0x08000000 if os.name == "nt" else 0
        subprocess.run(f"shutdown /r /m \\\\{host} /t 0 /f", shell=True, creationflags=flags)

    def reset_individual(self, host):
        if messagebox.askyesno("Confirmar", f"Reiniciar {host}?"):
            threading.Thread(target=self.executar_shutdown, args=(host,), daemon=True).start()

    def confirmar_reset_grupo(self, nome, lista):
        if messagebox.askyesno("AVISO", f"Reiniciar TODOS de {nome}?"):
            for item in lista:
                threading.Thread(target=self.executar_shutdown, args=((item.get("host") or "").strip(),), daemon=True).start()

    def confirmar_reset_geral(self):
        if messagebox.askyesno("AVISO CRÍTICO", "Reiniciar TUDO?", icon="warning"):
            for item in self.obter_todos_itens():
                threading.Thread(target=self.executar_shutdown, args=((item.get("host") or "").strip(),), daemon=True).start()

    def abrir_manual(self):
        win = ctk.CTkToplevel(self)
        win.title("Manual")
        win.geometry("600x650")
        win.attributes("-topmost", True)
        txt = ctk.CTkTextbox(win, width=550, height=500)
        txt.pack(padx=20, pady=20)
        txt.insert("0.0", TEXTO_MANUAL)
        txt.configure(state="disabled")
        ctk.CTkButton(win, text="Fechar", command=win.destroy).pack(pady=10)


if __name__ == "__main__":
    try:
        AppGerenciador().mainloop()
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
            ctypes.windll.user32.MessageBoxW(0, erro, "Erro ao iniciar PEPSv5", 0x10)
        else:
            print(erro)