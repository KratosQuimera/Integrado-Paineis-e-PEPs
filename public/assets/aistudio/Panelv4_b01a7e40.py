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
import socket
import csv
import shutil  # Necessário para localizar o executável do VNC
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor

# --- CONFIGURAÇÕES TÉCNICAS ---
ctk.set_appearance_mode("Dark")
ctk.set_default_color_theme("blue")
FONT_SIZE = 12      
TEMPO_ESPERA = 30  

def resource_path(relative_path):
    try:
        base_path = sys._MEIPASS
    except Exception:
        base_path = os.path.abspath(".")
    return os.path.join(base_path, relative_path)

# --- TEXTO DO MANUAL ---
TEXTO_MANUAL = """📑 MANUAL DO USUÁRIO: GERENCIADOR HOSPITALAR PRO

1. MONITORAMENTO AUTOMÁTICO
O sistema testa a conexão de todos os hosts a cada 30 segundos.

2. LOGICA DE ALERTAS E PAUSA
• 1 a 9 Falhas: O dispositivo pula para o TOPO e a borda fica PISCANDO em vermelho.
• 10 Falhas: O sistema emite um BEEP, PAUSA o host automaticamente e o joga para o FINAL da lista com borda AMARELA.

3. BOTÕES DE AÇÃO (Fonte Preta para melhor visão)
[ V ] - VNC: Abre o UltraVNC Viewer para suporte remoto.
[ A ] - Ativar: Retoma o monitoramento de um host pausado.
[ Z ] - Zerar/Pausar: Interrompe o monitoramento manual e limpa alertas.
[ R ] - Reset: Reinicia o Windows do dispositivo remotamente.

4. RECURSOS ESPECIAIS
• Relatório SLA: Gera um arquivo CSV com a disponibilidade da rede.
• Dashboard: Resumo rápido da saúde da rede no topo da tela.

--------------------------------------------------
DESENVOLVIDO POR: BY WAGNER & ELIAS
"""

# --- DADOS PADRÃO ---
DADOS_DEFAULT = {
    "paineis": [{"host": "PAINEL_EXEMPLO", "desc": "Painel de Teste"}],
    "totens": [{"host": "TOTEM_EXEMPLO", "desc": "Totem de Teste"}]
}

class AppGerenciador(ctk.CTk):
    def __init__(self):
        super().__init__()

        self.title("Gerenciador Hospitalar Pro - By Wagner & Elias")
        self.geometry("1450x950")
        
        # Variáveis de Controle
        self.total_execucoes = 0
        self.falhas_consecutivas = {}
        self.hosts_ativos = {}
        self.timestamps_queda = {}
        self.historico_disponibilidade = {}
        self.widgets_status = {}
        self.widgets_row = {}
        self.blink_state = False
        
        # Carregar Dados
        self.dados_maquinas = self.carregar_config()
        self.inicializar_estados()

        # --- LAYOUT PRINCIPAL ---
        self.grid_columnconfigure((0, 1), weight=1)
        self.grid_rowconfigure(2, weight=1)

        # 1. Dashboard
        self.stats_frame = ctk.CTkFrame(self, height=70, fg_color="#212121", corner_radius=15)
        self.stats_frame.grid(row=1, column=0, columnspan=2, padx=20, pady=10, sticky="ew")
        
        self.lbl_stats_total = ctk.CTkLabel(self.stats_frame, text="Total: 0", font=("Arial", 14, "bold"))
        self.lbl_stats_total.pack(side="left", expand=True)
        self.lbl_stats_online = ctk.CTkLabel(self.stats_frame, text="Online: 0", text_color="#4CAF50", font=("Arial", 14, "bold"))
        self.lbl_stats_online.pack(side="left", expand=True)
        self.lbl_stats_offline = ctk.CTkLabel(self.stats_frame, text="Atenção/Offline: 0", text_color="#F44336", font=("Arial", 14, "bold"))
        self.lbl_stats_offline.pack(side="left", expand=True)

        # 2. Listagens
        self.frame_paineis = self.criar_secao_container("PAINEIS", 0)
        self.frame_totens = self.criar_secao_container("TOTENS", 1)
        self.desenhar_lista_na_tela()

        # 3. Rodapé de Botões
        self.footer_frame = ctk.CTkFrame(self, fg_color="transparent")
        self.footer_frame.grid(row=3, column=0, columnspan=2, pady=10, padx=20, sticky="ew")

        btn_f = {"text_color": "black", "font": ("Arial", 12, "bold"), "height": 40, "cursor": "hand2"}
        
        ctk.CTkButton(self.footer_frame, text="Reset Paineis", fg_color="#1f538d", command=lambda: self.confirmar_reset_grupo("PAINEIS", self.dados_maquinas["paineis"]), **btn_f).pack(side="left", padx=5, expand=True, fill="x")
        ctk.CTkButton(self.footer_frame, text="Reset Totens", fg_color="#1f538d", command=lambda: self.confirmar_reset_grupo("TOTENS", self.dados_maquinas["totens"]), **btn_f).pack(side="left", padx=5, expand=True, fill="x")
        ctk.CTkButton(self.footer_frame, text="RESET GERAL (TUDO)", fg_color="#d32f2f", command=self.confirmar_reset_geral, **btn_f).pack(side="left", padx=5, expand=True, fill="x")
        
        ctk.CTkButton(self.footer_frame, text="Relatório SLA", fg_color="#c8e6c9", width=120, command=self.gerar_relatorio_csv, **btn_f).pack(side="left", padx=5)
        ctk.CTkButton(self.footer_frame, text="Recarregar JSON", fg_color="#e5b80b", width=140, command=self.recarregar_sistema, **btn_f).pack(side="left", padx=5)
        ctk.CTkButton(self.footer_frame, text="Ajuda", fg_color="#b2ebf2", width=80, command=self.abrir_manual, **btn_f).pack(side="left", padx=5)

        # 4. Barra de Informações Final
        self.info_bar = ctk.CTkFrame(self, height=30, fg_color="transparent")
        self.info_bar.grid(row=4, column=0, columnspan=2, sticky="ew")
        ctk.CTkLabel(self.info_bar, text="BY WAGNER & ELIAS", font=("Arial", 10, "bold"), text_color="#e5b80b").pack(side="left", padx=20)
        self.lbl_ciclo = ctk.CTkLabel(self.info_bar, text="Iniciando...", font=("Arial", 10), text_color="gray")
        self.lbl_ciclo.pack(side="right", padx=20)

        # Iniciar Processos
        self.salvar_log("Sistema iniciado.")
        self.ciclo_piscar()
        threading.Thread(target=self.loop_monitoramento, daemon=True).start()

    def carregar_config(self):
        arquivo = "config.json"
        if not os.path.exists(arquivo):
            with open(arquivo, "w", encoding="utf-8") as f: json.dump(DADOS_DEFAULT, f, indent=4)
            return DADOS_DEFAULT
        try:
            with open(arquivo, "r", encoding="utf-8") as f: return json.load(f)
        except: return DADOS_DEFAULT

    def inicializar_estados(self):
        todos = self.dados_maquinas["paineis"] + self.dados_maquinas["totens"]
        for item in todos:
            h = item["host"]
            if h not in self.falhas_consecutivas:
                self.falhas_consecutivas[h] = 0
                self.hosts_ativos[h] = True
                self.timestamps_queda[h] = None
                self.historico_disponibilidade[h] = {"online": 0, "offline": 0}

    def criar_secao_container(self, titulo, coluna):
        frame = ctk.CTkScrollableFrame(self, label_text=titulo, corner_radius=12)
        frame.grid(row=2, column=coluna, padx=10, pady=5, sticky="nsew")
        return frame

    def desenhar_lista_na_tela(self):
        for widget in self.frame_paineis.winfo_children(): widget.destroy()
        for widget in self.frame_totens.winfo_children(): widget.destroy()
        self.widgets_status.clear()
        self.widgets_row.clear()
        self.repopular_frames(self.frame_paineis, self.dados_maquinas["paineis"])
        self.repopular_frames(self.frame_totens, self.dados_maquinas["totens"])

    def repopular_frames(self, container, dados):
        for item in dados:
            h = item["host"]
            row = ctk.CTkFrame(container, fg_color="#1a1a1a", border_width=1, border_color="#333333", corner_radius=15)
            row.pack(fill="x", pady=2, padx=5)
            self.widgets_row[h] = row

            ctk.CTkLabel(row, text=h, font=("Arial", 12, "bold"), width=110, anchor="w").pack(side="left", padx=10, pady=5)
            ctk.CTkLabel(row, text=item["desc"], font=("Arial", 11), text_color="#bbbbbb", anchor="w", width=200).pack(side="left", padx=5)
            
            lbl_status = ctk.CTkLabel(row, text="Aguardando...", font=("Arial", 11, "bold"), width=150)
            lbl_status.pack(side="left", padx=5)
            self.widgets_status[h] = lbl_status

            # BOTÕES DE AÇÃO (R, V, A, Z)
            btn_s = {"width": 35, "height": 28, "text_color": "black", "font": ("Arial", 10, "bold"), "cursor": "hand2"}
            ctk.CTkButton(row, text="R", fg_color="#cfd8dc", command=lambda x=h: self.reset_individual(x), **btn_s).pack(side="right", padx=2)
            ctk.CTkButton(row, text="V", fg_color="#b2ebf2", command=lambda x=h: self.conectar_vnc(x), **btn_s).pack(side="right", padx=2)
            ctk.CTkButton(row, text="A", fg_color="#c8e6c9", command=lambda x=h: self.ativar_host(x), **btn_s).pack(side="right", padx=1)
            ctk.CTkButton(row, text="Z", fg_color="#ffccbc", command=lambda x=h: self.pausar_host(x), **btn_s).pack(side="right", padx=1)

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

    def reordenar_listas(self):
        for dados in [self.dados_maquinas["paineis"], self.dados_maquinas["totens"]]:
            def sort_logic(item):
                h = item["host"]
                f = self.falhas_consecutivas.get(h, 0)
                a = self.hosts_ativos.get(h, True)
                if 0 < f < 10 and a: return 0 # Topo (Alerta)
                if a and f == 0: return 1     # Meio (Online)
                return 2                      # Fundo (Offline/Pausado)
            
            dados_ordenados = sorted(dados, key=sort_logic)
            for item in dados_ordenados:
                h = item["host"]
                if h in self.widgets_row:
                    self.widgets_row[h].pack_forget()
                    self.widgets_row[h].pack(fill="x", pady=2, padx=5)

    def atualizar_ui_status(self, host, sucesso, ms):
        if host not in self.widgets_status: return
        widget = self.widgets_status[host]; row = self.widgets_row[host]; mudou = False

        if sucesso:
            if self.falhas_consecutivas[host] > 0 or not self.hosts_ativos[host]: mudou = True
            self.falhas_consecutivas[host] = 0; self.hosts_ativos[host] = True; self.timestamps_queda[host] = None
            self.historico_disponibilidade[host]["online"] += 1
            widget.configure(text=f"Online - {ms}ms", text_color="#4CAF50")
            row.configure(border_color="#4CAF50", border_width=1)
        else:
            if self.falhas_consecutivas[host] == 0: mudou = True
            self.falhas_consecutivas[host] += 1; f = self.falhas_consecutivas[host]
            self.historico_disponibilidade[host]["offline"] += 1
            if self.timestamps_queda[host] is None: self.timestamps_queda[host] = time.time()
            ts = time.strftime('%M:%S', time.gmtime(int(time.time() - self.timestamps_queda[host])))

            if f >= 10:
                if self.hosts_ativos[host]:
                    self.hosts_ativos[host] = False; mudou = True; winsound.Beep(1000, 500)
                widget.configure(text=f"OFFLINE {ts}", text_color="#fbc02d")
                row.configure(border_color="#fbc02d", border_width=2)
            else:
                widget.configure(text=f"Alerta {f}/10 ({ts})", text_color="#F44336")
        
        if mudou: self.reordenar_listas(); self.atualizar_dashboard()

    def ping_single_host(self, host):
        try:
            res = subprocess.run(["ping", "-n", "1", "-w", "800", host], capture_output=True, text=True, creationflags=0x08000000)
            ms = "0"
            if res.returncode == 0:
                match = re.search(r"tempo[=<](\d+)ms", res.stdout)
                if match: ms = match.group(1)
            self.after(0, lambda: self.atualizar_ui_status(host, res.returncode == 0, ms))
        except: pass

    def loop_monitoramento(self):
        while True:
            todos = self.dados_maquinas["paineis"] + self.dados_maquinas["totens"]
            with ThreadPoolExecutor(max_workers=30) as ex: ex.map(self.ping_single_host, [h["host"] for h in todos])
            self.total_execucoes += 1
            self.after(0, lambda: self.lbl_ciclo.configure(text=f"Próxima varredura em {TEMPO_ESPERA}s | Ciclo: {self.total_execucoes}"))
            time.sleep(TEMPO_ESPERA)

    def ciclo_piscar(self):
        self.blink_state = not self.blink_state
        for h, f in self.falhas_consecutivas.items():
            if 0 < f < 10 and self.hosts_ativos.get(h, True):
                color = "#F44336" if self.blink_state else "#1a1a1a"
                if h in self.widgets_row: self.widgets_row[h].configure(border_color=color)
        self.after(500, self.ciclo_piscar)

    def recarregar_sistema(self):
        self.dados_maquinas = self.carregar_config(); self.inicializar_estados(); self.desenhar_lista_na_tela()
        self.reordenar_listas(); self.atualizar_dashboard()

    def pausar_host(self, host):
        self.hosts_ativos[host] = False; self.falhas_consecutivas[host] = 0
        self.widgets_status[host].configure(text="PAUSADO", text_color="black")
        self.widgets_row[host].configure(border_color="#fbc02d"); self.reordenar_listas()

    def ativar_host(self, host): self.hosts_ativos[host] = True; self.reordenar_listas()

    def atualizar_dashboard(self):
        total = len(self.falhas_consecutivas); online = sum(1 for h in self.falhas_consecutivas if self.falhas_consecutivas[h] == 0 and self.hosts_ativos[h])
        self.lbl_stats_total.configure(text=f"Total: {total}"); self.lbl_stats_online.configure(text=f"Online: {online}"); self.lbl_stats_offline.configure(text=f"Atenção: {total - online}")

    def salvar_log(self, msg):
        try:
            with open("historico.log", "a", encoding="utf-8") as f:
                f.write(f"[{datetime.now().strftime('%d/%m/%Y %H:%M:%S')}] {msg}\n")
        except: pass

    def gerar_relatorio_csv(self):
        nome = f"Relatorio_SLA_{datetime.now().strftime('%Y%m%d_%H%M')}.csv"
        with open(nome, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f); w.writerow(["Host", "Online", "Offline", "% Disponibilidade"])
            for h, d in self.historico_disponibilidade.items():
                total = d["online"] + d["offline"]
                p = (d["online"] / total * 100) if total > 0 else 0
                w.writerow([h, d["online"], d["offline"], f"{p:.2f}%"])
        messagebox.showinfo("CSV", f"Gerado: {nome}")

    def executar_shutdown(self, host):
        self.salvar_log(f"RESET: Comando enviado para {host}")
        subprocess.run(f"shutdown /r /m \\\\{host} /t 0 /f", shell=True, creationflags=0x08000000)

    def reset_individual(self, host):
        if messagebox.askyesno("Confirmar", f"Reiniciar {host}?"):
            threading.Thread(target=self.executar_shutdown, args=(host,), daemon=True).start()

    def confirmar_reset_grupo(self, nome, lista):
        if messagebox.askyesno("AVISO", f"Reiniciar TODOS de {nome}?"):
            for item in lista: threading.Thread(target=self.executar_shutdown, args=(item["host"],), daemon=True).start()

    def confirmar_reset_geral(self):
        if messagebox.askyesno("AVISO CRÍTICO", "Reiniciar TUDO?", icon='warning'):
            for item in (self.dados_maquinas["paineis"] + self.dados_maquinas["totens"]):
                threading.Thread(target=self.executar_shutdown, args=(item["host"],), daemon=True).start()

    def abrir_manual(self):
        win = ctk.CTkToplevel(self); win.title("Manual"); win.geometry("600x650"); win.attributes("-topmost", True)
        txt = ctk.CTkTextbox(win, width=550, height=500); txt.pack(padx=20, pady=20)
        txt.insert("0.0", TEXTO_MANUAL); txt.configure(state="disabled")
        ctk.CTkButton(win, text="Fechar", command=win.destroy).pack(pady=10)

if __name__ == "__main__":
    AppGerenciador().mainloop()